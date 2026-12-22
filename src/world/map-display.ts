import { distanceToRoute, findRoute, type MapPoint, type Route } from "./navigation";
import { clamp, hash, smooth, noise, WORLD_MIN, WORLD_MAX, worldModel } from "./world";
import { regionName } from "./tiles";

const landmarks = [
  { x: -455, z: 315, label: "Hoshikawa", symbol: "◆" },
  { x: 30, z: 110, label: "Mizuno Fields", symbol: "●" },
  { x: 486, z: -155, label: "Shiosai Light", symbol: "★" },
  { x: 0, z: -430, label: "Kitsune Pass", symbol: "▲" },
];
const span = WORLD_MAX - WORLD_MIN;

export class MapDisplay {
  private base: HTMLCanvasElement;
  private route: Route | null = null;
  private destination: MapPoint | null = null;
  private lastCheck = 0;
  private cursor: MapPoint = { x: 0, z: 0 };
  private player: MapPoint = { x: 0, z: 0 };
  private yaw = 0;
  private mini: HTMLCanvasElement;
  private full: HTMLCanvasElement;
  private info: HTMLElement;
  private region: HTMLElement;

  constructor() {
    this.mini = document.querySelector<HTMLCanvasElement>("#roam-minimap")!;
    this.full = document.querySelector<HTMLCanvasElement>("#world-map-canvas")!;
    this.info = document.querySelector<HTMLElement>("#map-route-info")!;
    this.region = document.querySelector<HTMLElement>("#roam-region")!;
    this.base = document.createElement("canvas");
    this.base.width = this.base.height = 640;
    this.paintBase();
    this.full.addEventListener("pointerdown", e => {
      const r = this.full.getBoundingClientRect();
      this.cursor = { x: WORLD_MIN + clamp((e.clientX - r.left) / r.width, 0, 1) * span,
        z: WORLD_MIN + clamp((e.clientY - r.top) / r.height, 0, 1) * span };
      this.setDestination(this.cursor);
    });
    this.full.addEventListener("keydown", e => {
      const directions: Record<string, [number, number]> = { ArrowLeft: [-20, 0], ArrowRight: [20, 0], ArrowUp: [0, -20], ArrowDown: [0, 20] };
      if (directions[e.key]) {
        e.preventDefault();
        const [dx, dz] = directions[e.key];
        this.cursor.x = clamp(this.cursor.x + dx, WORLD_MIN, WORLD_MAX);
        this.cursor.z = clamp(this.cursor.z + dz, WORLD_MIN, WORLD_MAX);
        this.drawFull(true);
      } else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); this.setDestination(this.cursor); }
    });
    document.querySelector<HTMLButtonElement>("#clear-route")!.addEventListener("click", () => this.clear());
  }

  private paintBase(): void {
    const ctx = this.base.getContext("2d")!, n = this.base.width;
    const image = ctx.createImageData(n, n);
    // A 2-meter sample grid gives the overview its terrain shading.
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const wx = WORLD_MIN + x / n * span, wz = WORLD_MIN + y / n * span;
      const h = worldModel.naturalHeight(wx, wz);
      let rgb = [101, 139, 80];
      const blend = (target: number[], amount: number) => {
        rgb = rgb.map((v, i) => v + (target[i] - v) * amount);
      };
      blend([62, 103, 80], smooth(-130, -320, wz));
      blend([155, 165, 149], smooth(48, 78, h));
      blend([210, 218, 210], smooth(70, 100, h));
      blend([174, 161, 121], 1 - smooth(1, 4, h));
      blend([50, 100, 120], 1 - smooth(-2, 1, h));
      blend([102, 111, 119], (1 - smooth(-252, -218, wx)) * smooth(145, 185, wz));
      const variation = 0.94 + noise(wx / 32, wz / 32, 83) * 0.12;
      const slope = worldModel.naturalHeight(wx - 3, wz - 3) - h;
      const light = clamp(1 + slope * 0.07, 0.73, 1.17);
      const i = (y * n + x) * 4;
      image.data[i] = rgb[0] * light * variation; image.data[i + 1] = rgb[1] * light * variation;
      image.data[i + 2] = rgb[2] * light * variation; image.data[i + 3] = 255;
    }
    ctx.putImageData(image, 0, 0);
    const coord = (v: number) => (v - WORLD_MIN) / span * n;
    // Crop boundaries and forest symbols remain visible at overview scale.
    for (let ix = 0; ix < 11; ix++) for (let iz = 0; iz < 10; iz++) {
      const x = -195 + ix * 46, z = 75 + iz * 54, road = worldModel.nearestRoad(x, z);
      if (x > 310 || z > 605 || road && road.distance <= road.road.edge.width / 2 + 26) continue;
      ctx.fillStyle = ["#839b54", "#92a75e", "#769450", "#a0aa67"][Math.floor(hash(ix, iz, 621985) * 4)];
      ctx.globalAlpha = 0.72;
      const left = coord(x - 17.5), top = coord(z - 21.5), w = 35 / span * n, h = 43 / span * n;
      ctx.fillRect(left, top, w, h);
      ctx.strokeStyle = "#526f43"; ctx.lineWidth = 0.6; ctx.strokeRect(left, top, w, h);
      ctx.globalAlpha = 1;
    }
    ctx.fillStyle = "rgba(30,75,51,.26)";
    for (let ix = -55; ix < 55; ix++) for (let iz = -55; iz < -15; iz++) {
      const x = ix * 12 + hash(ix, iz, 11) * 9, z = iz * 12 + hash(ix, iz, 12) * 9;
      if (x < WORLD_MIN || x > WORLD_MAX || z < WORLD_MIN) continue;
      ctx.fillRect(coord(x), coord(z), 1.4, 1.4);
    }
    // Contours are drawn from the same terrain used by the driving surface.
    const cells = 80, step = span / cells, heights = new Float32Array((cells + 1) ** 2);
    for (let z = 0; z <= cells; z++) for (let x = 0; x <= cells; x++)
      heights[z * (cells + 1) + x] = worldModel.naturalHeight(WORLD_MIN + x * step, WORLD_MIN + z * step);
    ctx.strokeStyle = "rgba(54,73,53,.19)"; ctx.lineWidth = 0.7;
    for (let level = 20; level <= 140; level += 10) {
      ctx.beginPath();
      for (let z = 0; z < cells; z++) for (let x = 0; x < cells; x++) {
        const stride = cells + 1;
        const h = [heights[z * stride + x], heights[z * stride + x + 1],
          heights[(z + 1) * stride + x + 1], heights[(z + 1) * stride + x]];
        const corners = [[x, z], [x + 1, z], [x + 1, z + 1], [x, z + 1]], hits: number[][] = [];
        for (let side = 0; side < 4; side++) {
          const next = (side + 1) % 4;
          if ((h[side] < level) === (h[next] < level)) continue;
          const t = (level - h[side]) / (h[next] - h[side]);
          hits.push([(corners[side][0] + (corners[next][0] - corners[side][0]) * t) * n / cells,
            (corners[side][1] + (corners[next][1] - corners[side][1]) * t) * n / cells]);
        }
        if (hits.length >= 2) { ctx.moveTo(hits[0][0], hits[0][1]); ctx.lineTo(hits[1][0], hits[1][1]); }
        if (hits.length === 4) { ctx.moveTo(hits[2][0], hits[2][1]); ctx.lineTo(hits[3][0], hits[3][1]); }
      }
      ctx.stroke();
    }
    ctx.lineCap = ctx.lineJoin = "round";
    for (const road of worldModel.roads) {
      ctx.beginPath();
      road.samples.forEach((p, i) => i ? ctx.lineTo(coord(p.x), coord(p.z)) : ctx.moveTo(coord(p.x), coord(p.z)));
      ctx.strokeStyle = "#3f4848"; ctx.lineWidth = road.edge.width > 12 ? 5 : 3.5; ctx.stroke();
      ctx.strokeStyle = "#ded7bd"; ctx.lineWidth = road.edge.width > 12 ? 2.6 : 1.7; ctx.stroke();
    }
    for (const l of landmarks) {
      const x = coord(l.x), y = coord(l.z);
      ctx.fillStyle = "#182b29"; ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#e1f478"; ctx.font = "bold 9px sans-serif"; ctx.textAlign = "center";
      ctx.fillText(l.symbol, x, y + 3);
      ctx.fillStyle = "#f4f4e9"; ctx.strokeStyle = "#263831"; ctx.lineWidth = 3;
      ctx.strokeText(l.label, x, y - 8); ctx.fillText(l.label, x, y - 8);
    }
  }
  private pixel(v: number, size: number): number { return (v - WORLD_MIN) / span * size; }
  private draw(ctx: CanvasRenderingContext2D, size: number, mini: boolean, cursor = false): void {
    ctx.clearRect(0, 0, size, size);
    if (mini) {
      const range = 320, sx = this.pixel(this.player.x - range / 2, this.base.width);
      const sy = this.pixel(this.player.z - range / 2, this.base.height), sw = range / span * this.base.width;
      ctx.fillStyle = "#345461"; ctx.fillRect(0, 0, size, size);
      ctx.drawImage(this.base, sx, sy, sw, sw, 0, 0, size, size);
      ctx.save(); ctx.beginPath(); ctx.rect(0, 0, size, size); ctx.clip();
      const px = (x: number) => (x - this.player.x + range / 2) / range * size;
      const pz = (z: number) => (z - this.player.z + range / 2) / range * size;
      this.drawRoute(ctx, px, pz, 3);
      this.drawCar(ctx, size / 2, size / 2, mini ? 6 : 9);
      ctx.restore();
    } else {
      ctx.drawImage(this.base, 0, 0, size, size);
      const p = (v: number) => this.pixel(v, size);
      this.drawRoute(ctx, p, p, 4);
      this.drawCar(ctx, p(this.player.x), p(this.player.z), 8);
      if (cursor) {
        ctx.strokeStyle = "#fff"; ctx.lineWidth = 2; ctx.beginPath();
        ctx.arc(p(this.cursor.x), p(this.cursor.z), 8, 0, Math.PI * 2); ctx.stroke();
      }
    }
  }
  private drawRoute(ctx: CanvasRenderingContext2D, px: (x: number) => number, pz: (z: number) => number, width: number): void {
    if (!this.route?.points.length) return;
    ctx.beginPath();
    this.route.points.forEach((p, i) => i ? ctx.lineTo(px(p.x), pz(p.z)) : ctx.moveTo(px(p.x), pz(p.z)));
    ctx.strokeStyle = "#273d24"; ctx.lineWidth = width + 2; ctx.stroke();
    ctx.strokeStyle = "#d5f568"; ctx.lineWidth = width; ctx.stroke();
    const d = this.route.destination;
    ctx.fillStyle = "#d5f568"; ctx.beginPath(); ctx.arc(px(d.x), pz(d.z), width + 2, 0, Math.PI * 2); ctx.fill();
  }
  private drawCar(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
    ctx.save(); ctx.translate(x, y);
    // Map north is up and vehicle yaw zero points south.
    ctx.rotate(-this.yaw);
    ctx.beginPath(); ctx.moveTo(0, size); ctx.lineTo(-size * 0.7, -size * 0.7);
    ctx.lineTo(0, -size * 0.28); ctx.lineTo(size * 0.7, -size * 0.7); ctx.closePath();
    ctx.fillStyle = "#fff"; ctx.strokeStyle = "#1b2c2a"; ctx.lineWidth = 2; ctx.fill(); ctx.stroke(); ctx.restore();
  }
  private setDestination(p: MapPoint): void {
    const route = findRoute(worldModel, this.player, p);
    if (!route) { this.info.textContent = "No connected route available."; return; }
    this.destination = route.destination; this.route = route;
    this.info.textContent = "Route set · " + (route.distance / 1000).toFixed(2) + " km";
    this.drawFull(false); this.drawMini();
  }
  clear(): void {
    this.route = null; this.destination = null;
    this.info.textContent = "Select a road to set a destination.";
    this.drawFull(false); this.drawMini();
  }
  update(x: number, z: number, yaw: number, delta: number): void {
    this.player = { x, z }; this.yaw = yaw; this.lastCheck += delta;
    if (this.lastCheck < 0.1) return;
    this.lastCheck = 0;
    this.region.textContent = regionName(x, z);
    if (this.destination && Math.hypot(x - this.destination.x, z - this.destination.z) < 12) this.clear();
    else if (this.route && this.destination && distanceToRoute(this.player, this.route) > 40)
      this.setDestination(this.destination);
    this.drawMini();
  }
  drawMini(): void { this.draw(this.mini.getContext("2d")!, this.mini.width, true); }
  drawFull(cursor = false): void { this.draw(this.full.getContext("2d")!, this.full.width, false, cursor); }
  open(): void {
    this.cursor = { ...this.player };
    this.drawFull();
  }
}
