import * as THREE from "three";
import { roadPoint } from "../world/navigation";
import { hash, type SampledRoad, type WorldModel } from "../world/world";

interface TrafficCar {
  road: SampledRoad; distance: number; direction: 1 | -1; speed: number; cruise: number;
  x: number; y: number; z: number; yaw: number; color: number; type: 0 | 1; lane: number;
}
const colors = [0xcbd1cd, 0x7d909b, 0xd4c3a5, 0x555e65, 0xa34b3a, 0x8a8e7c, 0xe0ddd2];

export class TrafficSystem {
  readonly root = new THREE.Group();
  private cars: TrafficCar[] = [];
  private meshes: Record<string, THREE.InstancedMesh> = {};
  private resources: { dispose(): void }[] = [];
  private serial = 0;
  private count: number;
  private adjacency = new Map<string, SampledRoad[]>();
  private dummy = new THREE.Object3D();
  private local = new THREE.Object3D();
  private matrix = new THREE.Matrix4();
  private voices: { oscillator: OscillatorNode; gain: GainNode; pan: StereoPannerNode }[] = [];

  constructor(private model: WorldModel, balanced: boolean, private audio: AudioContext | null) {
    this.count = balanced ? 12 : 6;
    for (const road of model.roads) for (const id of [road.edge.from, road.edge.to]) {
      const list = this.adjacency.get(id) ?? [];
      list.push(road); this.adjacency.set(id, list);
    }
    const box = new THREE.BoxGeometry(1, 1, 1);
    const wheel = new THREE.CylinderGeometry(0.5, 0.5, 1, 8);
    wheel.rotateZ(Math.PI / 2);
    const body = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.38, roughness: 0.3 });
    const glass = new THREE.MeshStandardMaterial({ color: 0x263d49, metalness: 0.3, roughness: 0.2 });
    const tire = new THREE.MeshStandardMaterial({ color: 0x202324, roughness: 1 });
    const lights = new THREE.MeshStandardMaterial({ color: 0xf2e5c8, emissive: 0xffe1a3, emissiveIntensity: 0.3 });
    const tail = new THREE.MeshStandardMaterial({ color: 0xb33426, emissive: 0x8e1e12, emissiveIntensity: 0.35 });
    this.resources.push(box, wheel, body, glass, tire, lights, tail);
    for (const [name, geometry, material, multiplier] of [
      ["body", box, body, 2], ["glass", box, glass, 1], ["roof", box, body, 1],
      ["wheel", wheel, tire, 4], ["front", box, lights, 2], ["tail", box, tail, 2],
    ] as const) {
      const m = new THREE.InstancedMesh(geometry, material, 12 * multiplier);
      m.frustumCulled = false; m.castShadow = balanced; m.receiveShadow = true;
      this.meshes[name] = m; this.root.add(m);
    }
  }
  private random(): number { return hash(this.serial++, 7182, 346); }
  setBalanced(balanced: boolean): void {
    this.count = balanced ? 12 : 6;
    if (this.cars.length > this.count) this.cars.length = this.count;
    for (const m of Object.values(this.meshes)) m.castShadow = balanced;
  }
  private spawn(x: number, z: number, yaw: number): void {
    const candidates: { road: SampledRoad; d: number; weight: number }[] = [];
    for (const road of this.model.roads) for (let i = 3; i < road.samples.length - 3; i += 8) {
      const p = road.samples[i], d = Math.hypot(p.x - x, p.z - z);
      if (d < 40 || d > 220) continue;
      const forward = (p.x - x) * Math.sin(yaw) + (p.z - z) * Math.cos(yaw);
      candidates.push({ road, d: p.distance, weight: forward > 0 && d < 120 ? 3 : 1 });
    }
    if (!candidates.length) return;
    for (let attempt = 0; attempt < 12 && this.cars.length < this.count; attempt++) {
      const candidate = candidates[Math.floor(this.random() * candidates.length)];
      const direction = this.random() > 0.5 ? 1 : -1;
      const p = roadPoint(candidate.road, candidate.d);
      if (this.cars.some(c => Math.hypot(c.x - p.x, c.z - p.z) < 13)) continue;
      const cruise = 9 + this.random() * 8;
      this.cars.push({ road: candidate.road, distance: candidate.d, direction, speed: cruise, cruise,
        x: p.x, y: p.y, z: p.z, yaw: 0, color: colors[Math.floor(this.random() * colors.length)],
        type: this.random() < 0.5 ? 0 : 1, lane: this.random() < 0.5 ? 0 : 1 });
    }
  }
  update(dt: number, playerX: number, playerZ: number, playerYaw: number): void {
    this.cars = this.cars.filter(c => Math.hypot(c.x - playerX, c.z - playerZ) < 350);
    if (this.cars.length < this.count) this.spawn(playerX, playerZ, playerYaw);
    for (const car of this.cars) {
      let target = car.cruise;
      const remaining = car.direction > 0 ? car.road.length - car.distance : car.distance;
      if (remaining < 12) target = Math.min(target, 7 + remaining * 0.35);
      for (const other of this.cars) {
        if (other === car || other.road !== car.road || other.direction !== car.direction) continue;
        const gap = (other.distance - car.distance) * car.direction;
        if (gap > 0 && gap < 13) target = Math.min(target, Math.max(0, other.speed + (gap - 8) * 0.8));
      }
      const playerGap = Math.hypot(car.x - playerX, car.z - playerZ);
      if (playerGap < 9) target = Math.min(target, Math.max(0, (playerGap - 4) * 1.4));
      car.speed += Math.max(-12 * dt, Math.min(4 * dt, target - car.speed));
      car.distance += car.direction * car.speed * dt;
      if (car.distance < 0 || car.distance > car.road.length) {
        const node = car.direction > 0 ? car.road.edge.to : car.road.edge.from;
        const choices = (this.adjacency.get(node) ?? []).filter(r => r !== car.road);
        const next = choices[Math.floor(this.random() * choices.length)] ?? car.road;
        car.road = next; car.direction = next.edge.from === node ? 1 : -1;
        car.distance = car.direction > 0 ? Math.min(1, next.length) : Math.max(0, next.length - 1);
      }
      const p = roadPoint(car.road, car.distance), dir = car.direction;
      const lane = car.road.edge.width * (car.road.edge.lanes === 4 ? (car.lane ? 0.34 : 0.13) : 0.24);
      car.x = p.x + p.dz * dir * lane; car.z = p.z - p.dx * dir * lane;
      car.y = p.y + 0.13; car.yaw = Math.atan2(p.dx * dir, p.dz * dir);
    }
  }
  render(): void {
    let body = 0, glass = 0, roof = 0, wheel = 0, front = 0, tail = 0;
    const color = new THREE.Color();
    for (const c of this.cars) {
      this.dummy.position.set(c.x, c.y, c.z);
      this.dummy.rotation.set(0, c.yaw, 0); this.dummy.updateMatrix();
      const part = (name: string, i: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, tint?: number) => {
        this.local.position.set(x, y, z); this.local.scale.set(sx, sy, sz); this.local.updateMatrix();
        this.matrix.multiplyMatrices(this.dummy.matrix, this.local.matrix);
        this.meshes[name].setMatrixAt(i, this.matrix);
        if (tint !== undefined) this.meshes[name].setColorAt(i, color.set(tint));
      };
      const length = c.type ? 4.45 : 4.7;
      part("body", body++, 0, 0.58, 0, 1.82, 0.62, length, c.color);
      part("body", body++, 0, 0.89, 0.2, 1.72, 0.2, length * 0.88, c.color);
      part("glass", glass++, 0, 1.17, -0.28, 1.52, 0.55, 2.15);
      part("roof", roof++, 0, 1.46, -0.33, 1.47, 0.12, 1.62, c.color);
      for (const x of [-0.9, 0.9]) for (const z of [-1.38, 1.38])
        part("wheel", wheel++, x, 0.38, z, 0.25, 0.69, 0.69);
      for (const x of [-0.59, 0.59]) {
        part("front", front++, x, 0.72, length / 2 + 0.01, 0.5, 0.18, 0.05);
        part("tail", tail++, x, 0.72, -length / 2 - 0.01, 0.5, 0.16, 0.05);
      }
    }
    for (const [name, count] of Object.entries({ body, glass, roof, wheel, front, tail })) {
      const m = this.meshes[name]; m.count = count; m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }
  resolvePlayer(x: number, z: number): { x: number; z: number; hit: boolean } {
    let hit = false;
    for (const c of this.cars) {
      const dx = x - c.x, dz = z - c.z, d = Math.hypot(dx, dz);
      if (d >= 2.7) continue;
      const nx = d > 0.001 ? dx / d : 1, nz = d > 0.001 ? dz / d : 0;
      x = c.x + nx * 2.7; z = c.z + nz * 2.7; hit = true;
    }
    return { x, z, hit };
  }
  silence(): void {
    for (const v of this.voices) v.gain.gain.value = 0;
  }
  updateAudio(x: number, z: number, yaw: number): void {
    if (!this.audio || this.audio.state !== "running") {
      for (const v of this.voices) v.gain.gain.value = 0;
      return;
    }
    const ctx = this.audio;
    if (!this.voices.length) for (let i = 0; i < 2; i++) {
      const oscillator = ctx.createOscillator(), gain = ctx.createGain(), pan = ctx.createStereoPanner();
      oscillator.type = "triangle"; gain.gain.value = 0;
      oscillator.connect(gain).connect(pan).connect(ctx.destination); oscillator.start();
      this.voices.push({ oscillator, gain, pan });
    }
    const nearest = this.cars.map(c => ({ c, d: Math.hypot(c.x - x, c.z - z) })).sort((a, b) => a.d - b.d);
    this.voices.forEach((v, i) => {
      const n = nearest[i], t = ctx.currentTime;
      const gain = n ? Math.max(0, 1 - n.d / 38) ** 2 * 0.025 : 0;
      v.gain.gain.setTargetAtTime(gain, t, 0.12);
      if (!n) return;
      v.oscillator.frequency.setTargetAtTime(42 + n.c.speed * 2.8, t, 0.12);
      const side = ((n.c.x - x) * Math.cos(yaw) - (n.c.z - z) * Math.sin(yaw)) / Math.max(1, n.d);
      v.pan.pan.setTargetAtTime(Math.max(-1, Math.min(1, -side)), t, 0.12);
    });
  }
  dispose(): void {
    this.root.removeFromParent();
    for (const m of Object.values(this.meshes)) m.dispose();
    for (const r of this.resources) r.dispose();
    for (const v of this.voices) { v.oscillator.stop(); v.oscillator.disconnect(); v.gain.disconnect(); v.pan.disconnect(); }
    this.voices = [];
  }
}
