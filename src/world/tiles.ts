import { Color } from "three";
import { hash, noise, smooth, TILE_SIZE, WORLD_MIN, worldModel, type WorldModel } from "./world";

export type PropKind = "building" | "cityBlock" | "farmhouse" | "plaza" | "streetTree" | "bridge" | "pine" | "sakura" | "grass" | "lamp" | "field" | "rock" | "torii" | "lighthouse" | "tower";
export interface Placement {
  kind: PropKind; x: number; y: number; z: number;
  sx: number; sy: number; sz: number; yaw: number; color: number;
}
export interface TileData {
  x: number; z: number; detail: "high" | "low"; resolution: number;
  positions: Float32Array; colors: Float32Array; placements: Placement[];
}
const palette = [0x537d3c, 0x77994b, 0x81985c, 0x566c45, 0x77806b, 0x93958a, 0xe4ebec, 0xc4b58e, 0x92938d, 0x777b79].map(c => new Color(c));
const crops = [0x8ea951, 0x719546, 0x9aa955, 0x618d4c, 0x9eaa63];

export function regionName(x: number, z: number): string {
  if (x > 375 && z > -260) return "Shiosai Coast";
  if (z < -260) return "Kitsune Mountain Pass";
  if (x < -235 && z > 115) return "Hoshikawa City";
  return "Mizuno Farmlands";
}

export function generateTile(tx: number, tz: number, detail: "high" | "low", model: WorldModel = worldModel): TileData {
  const x0 = WORLD_MIN + tx * TILE_SIZE, z0 = WORLD_MIN + tz * TILE_SIZE;
  const resolution = detail === "high" ? 65 : 33;
  const positions = new Float32Array(resolution * resolution * 3);
  const colors = new Float32Array(positions.length);
  const color = new Color();
  for (let j = 0; j < resolution; j++) for (let i = 0; i < resolution; i++) {
    const x = x0 + i * TILE_SIZE / (resolution - 1), z = z0 + j * TILE_SIZE / (resolution - 1);
    const y = model.height(x, z);
    const variation = noise(x / 12, z / 12, model.manifest.seed);
    const mix = noise(x / 65, z / 65, model.manifest.seed + 9);
    color.copy(palette[0]).lerp(palette[1], mix * 0.85).lerp(palette[2], variation * 0.22);
    color.lerp(palette[3], smooth(-145, -320, z) * 0.88);
    color.lerp(palette[4], smooth(38, 67, y) * 0.8);
    color.lerp(palette[5], smooth(58, 82, y));
    color.lerp(palette[6], smooth(72, 98, y));
    color.lerp(palette[7], 1 - smooth(1.2, 4, y));
    const city = (1 - smooth(-252, -218, x)) * smooth(145, 185, z);
    color.lerp(palette[9], city);
    color.multiplyScalar(0.87 + variation * 0.18);
    const k = (j * resolution + i) * 3;
    positions.set([x, y - 0.14, z], k);
    colors.set([color.r, color.g, color.b], k);
  }
  const placements: Placement[] = [];
  const owns = (x: number, z: number) => x >= x0 && x < x0 + TILE_SIZE && z >= z0 && z < z0 + TILE_SIZE;
  const add = (kind: PropKind, x: number, z: number, sx: number, sy: number, sz: number, color: number, yaw = 0, y = model.height(x, z)) => {
    if (owns(x, z)) placements.push({ kind, x, y, z, sx, sy, sz, color, yaw });
  };
  const clear = (x: number, z: number, radius: number) => {
    const road = model.nearestRoad(x, z);
    return !road || road.distance > road.road.edge.width / 2 + radius;
  };
  const seed = model.manifest.seed;
  const farmhouses = [[-145, 115], [-75, 200], [125, 115], [235, 220], [315, 465], [10, 445], [-155, 560]]
    .filter(([x, z]) => clear(x, z, 12) && model.height(x, z) > 3);
  for (const [x, z] of farmhouses) add("farmhouse", x, z, 10, 5.3, 13, 0xd4c6a9);
  // Replace the individual box towers with the supplied Soho city block model.
  const xs = [-590, -500, -410, -320, -235], zs = [180, 270, 360, 450, 540, 610];
  for (let ix = 0; ix < xs.length - 1; ix++) for (let iz = 0; iz < zs.length - 1; iz++) {
    const cx = (xs[ix] + xs[ix + 1]) / 2, cz = (zs[iz] + zs[iz + 1]) / 2;
    if (ix < 3) {
      add("plaza", cx, cz, xs[ix + 1] - xs[ix] - 15, 0.12, zs[iz + 1] - zs[iz] - 15, 0x9c9f99, 0, 12.02);
      for (const side of [-1, 1]) {
        const x = cx + side * 31;
        if (clear(x, cz, 3)) add("streetTree", x, cz, 0.46, 0.46, 0.46, 0x72965e, hash(ix, iz) * 6, 12.12);
      }
    }
    const blockId = ix * 100 + iz;
    if (clear(cx, cz, 27) && hash(blockId, 0, seed + 20) > 0.08)
      add("cityBlock", cx, cz, 23.5, 33, 44.1, 0x9c9f99, hash(blockId, 1, seed + 20) > 0.5 ? Math.PI : 0, 12.02);
  }
  // Irrigated plots, oriented along the valley floor.
  for (let ix = 0; ix < 11; ix++) for (let iz = 0; iz < 10; iz++) {
    const x = -195 + ix * 46, z = 75 + iz * 54;
    if (x > 310 || z > 605 || !clear(x, z, 26) || model.height(x, z) < 3 ||
        farmhouses.some(([fx, fz]) => Math.abs(fx - x) < 25 && Math.abs(fz - z) < 29)) continue;
    const r = hash(ix, iz, seed + 81);
    add("field", x, z, 35, 0.16, 43, crops[Math.floor(r * crops.length)]);
  }
  // Forests and roadside groves. Low detail keeps a stable subset of trees.
  const step = 13;
  for (let ix = Math.floor(x0 / step) - 1; ix <= Math.ceil((x0 + TILE_SIZE) / step); ix++) {
    for (let iz = Math.floor(z0 / step) - 1; iz <= Math.ceil((z0 + TILE_SIZE) / step); iz++) {
      const r = (n: number) => hash(ix * 7 + n, iz, seed + 143);
      const x = (ix + r(1) * 0.82) * step, z = (iz + r(2) * 0.82) * step;
      if (!owns(x, z) || x < -235 && z > 145 || model.height(x, z) < 2 || !clear(x, z, 4)) continue;
      const forest = z < -200 || x < -455 || x > 450;
      const roadside = (model.nearestRoad(x, z)?.distance ?? 99) < 22;
      if (r(3) > (forest ? 0.83 : roadside ? 0.48 : 0.065)) continue;
      if (detail === "low" && r(4) > 0.44) continue;
      const blossom = (roadside && r(5) > 0.55) || r(5) > 0.96;
      const scale = 0.7 + r(6) * 0.65;
      add(blossom ? "sakura" : "pine", x, z, scale, scale, scale, blossom ? 0xf0aebc : 0x477642, r(7) * Math.PI * 2);
      if (detail === "high" && r(4) < 0.055) add("rock", x + 2, z + 1, 1.1, 0.8, 1.3, 0x72776c, r(1) * 6);
    }
  }
  if (detail === "high") {
    const grassStep = 5;
    for (let ix = Math.floor(x0 / grassStep); ix <= Math.ceil((x0 + TILE_SIZE) / grassStep); ix++) {
      for (let iz = Math.floor(z0 / grassStep); iz <= Math.ceil((z0 + TILE_SIZE) / grassStep); iz++) {
        const r = hash(ix, iz, seed + 250);
        if (r > 0.42) continue;
        const x = (ix + r) * grassStep, z = (iz + hash(iz, ix, seed + 251)) * grassStep;
        if (!owns(x, z) || x < -235 && z > 145 || model.height(x, z) < 2 || !clear(x, z, 0.8)) continue;
        add("grass", x, z, 0.7 + r, 0.6 + r, 0.7 + r, r < 0.2 ? 0x81a64e : 0x658b42, r * 18);
      }
    }
  }
  for (const road of model.roads) {
    if (road.edge.roadClass !== "city" && road.edge.roadClass !== "coast") continue;
    for (let i = 4; i < road.samples.length - 3; i += 7) {
      const p = road.samples[i], sign = i % 2 ? 1 : -1;
      const x = p.x + p.dz * sign * (road.edge.width / 2 + 1.6);
      const z = p.z - p.dx * sign * (road.edge.width / 2 + 1.6);
      add("lamp", x, z, 1, 1, 1, 0x555e61, Math.atan2(p.dx, p.dz) + (sign > 0 ? -Math.PI / 2 : Math.PI / 2));
    }
  }
  const pass = model.nearestRoad(-235, -255, true);
  if (pass) add("torii", pass.x, pass.z, 1, 1, 1, 0xc44729, Math.atan2(pass.dx, pass.dz), pass.y + 0.15);
  add("lighthouse", 486, -155, 1, 1, 1, 0xf0ede3);
  add("tower", -455, 315, 1, 1, 1, 0xd65b39);
  add("bridge", -535, 360, 1, 1, 1, 0x8b9694, Math.PI / 2, 12.15);
  return { x: tx, z: tz, detail, resolution, positions, colors, placements };
}
