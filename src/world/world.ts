import { CatmullRomCurve3, Vector3 } from "three";
import { defaultManifest, type RoadEdge, type Vec3, type WorldManifest } from "./manifest";

export const WORLD_MIN = -640;
export const WORLD_MAX = 640;
export const TILE_SIZE = 256;
export const TILE_COUNT = 5;
const CELL = 32;
const SEARCH = 34;

export const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
export function smooth(a: number, b: number, v: number): number {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}
export function hash(x: number, z: number, seed = 621904): number {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263) ^ seed;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function noise(x: number, z: number, seed: number): number {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = smooth(0, 1, x - ix), fz = smooth(0, 1, z - iz);
  const a = hash(ix, iz, seed), b = hash(ix + 1, iz, seed);
  const c = hash(ix, iz + 1, seed), d = hash(ix + 1, iz + 1, seed);
  return (a + (b - a) * fx) * (1 - fz) + (c + (d - c) * fx) * fz;
}
export interface RoadSample { x: number; y: number; z: number; dx: number; dz: number; distance: number }
export interface SampledRoad { edge: RoadEdge; samples: RoadSample[]; length: number }
interface Segment { road: SampledRoad; index: number }
export interface RoadProjection {
  road: SampledRoad; index: number; fraction: number; distance: number;
  x: number; y: number; z: number; dx: number; dz: number; along: number;
}
export interface WorldSample {
  height: number;
  normal: Vec3;
  surface: "asphalt" | "gravel" | "grass" | "snow" | "water";
  roadId?: string;
}

export class WorldModel {
  readonly roads: SampledRoad[] = [];
  readonly nodes = new Map<string, Vec3>();
  private readonly cells = new Map<string, Segment[]>();
  readonly manifest: WorldManifest;

  constructor(manifest: WorldManifest = defaultManifest) {
    this.manifest = manifest;
    for (const n of manifest.roads.nodes) this.nodes.set(n.id, n.position);
    for (const edge of manifest.roads.edges) {
      const points = [this.nodes.get(edge.from)!, ...edge.points, this.nodes.get(edge.to)!];
      const curve = new CatmullRomCurve3(points.map(p => new Vector3(...p)), false, "centripetal");
      const length = curve.getLength();
      const vectors = curve.getSpacedPoints(Math.max(2, Math.ceil(length / 4)));
      let distance = 0;
      const samples = vectors.map((p, i) => {
        if (i) distance += p.distanceTo(vectors[i - 1]);
        const a = vectors[Math.max(0, i - 1)], b = vectors[Math.min(vectors.length - 1, i + 1)];
        const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
        return { x: p.x, y: p.y, z: p.z, dx: (b.x - a.x) / l, dz: (b.z - a.z) / l, distance };
      });
      const road = { edge, samples, length: distance };
      this.roads.push(road);
      for (let i = 0; i < samples.length - 1; i++) {
        const a = samples[i], b = samples[i + 1];
        for (let z = Math.floor((Math.min(a.z, b.z) - SEARCH) / CELL); z <= Math.floor((Math.max(a.z, b.z) + SEARCH) / CELL); z++) {
          for (let x = Math.floor((Math.min(a.x, b.x) - SEARCH) / CELL); x <= Math.floor((Math.max(a.x, b.x) + SEARCH) / CELL); x++) {
            const key = `${x},${z}`;
            const list = this.cells.get(key) ?? [];
            list.push({ road, index: i });
            this.cells.set(key, list);
          }
        }
      }
    }
  }

  nearestRoad(x: number, z: number, global = false): RoadProjection | null {
    let best = Infinity, bestRoad: SampledRoad | undefined, bestIndex = 0, fraction = 0;
    const examine = (road: SampledRoad, i: number) => {
      const a = road.samples[i], b = road.samples[i + 1];
      const dx = b.x - a.x, dz = b.z - a.z;
      const t = clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1), 0, 1);
      const d = (x - a.x - dx * t) ** 2 + (z - a.z - dz * t) ** 2;
      if (d < best) { best = d; bestRoad = road; bestIndex = i; fraction = t; }
    };
    if (global) {
      for (const road of this.roads) for (let i = 0; i < road.samples.length - 1; i++) examine(road, i);
    } else {
      for (const s of this.cells.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`) ?? []) examine(s.road, s.index);
      if (best > SEARCH * SEARCH) return null;
    }
    if (!bestRoad) return null;
    const road: SampledRoad = bestRoad;
    const a = road.samples[bestIndex], b = road.samples[bestIndex + 1], t = fraction;
    const dx = a.dx + (b.dx - a.dx) * t, dz = a.dz + (b.dz - a.dz) * t;
    const l = Math.hypot(dx, dz) || 1;
    return { road, index: bestIndex, fraction: t, distance: Math.sqrt(best),
      x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t,
      dx: dx / l, dz: dz / l, along: a.distance + (b.distance - a.distance) * t };
  }

  coastX(z: number): number { return 535 + 30 * Math.sin(z / 145) + 18 * Math.sin(z / 67); }
  naturalHeight(x: number, z: number): number {
    const seed = this.manifest.seed;
    const hills = noise(x / 145, z / 145, seed) * 5 + noise(x / 49, z / 49, seed + 31) * 1.6;
    let y = 9 + hills;
    const mountain = smooth(-180, -550, z);
    const ridge = 0.45 + 0.55 * (1 - Math.abs(noise(x / 125, z / 130, seed + 71) * 2 - 1));
    y += mountain * mountain * (48 + 76 * ridge + 20 * noise(x / 42, z / 42, seed + 2));
    const city = (1 - smooth(-225, -155, x)) * smooth(100, 175, z);
    y = y * (1 - city) + 12 * city;
    const shore = this.coastX(z) - x;
    const land = smooth(-50, 90, shore);
    const headland = 12 * Math.exp(-((x - 486) ** 2 / 650 + (z + 155) ** 2 / 1100));
    return -8 + (y + 8) * land + headland;
  }
  height(x: number, z: number, road = this.nearestRoad(x, z)): number {
    const natural = this.naturalHeight(x, z);
    if (!road) return natural;
    const half = road.road.edge.width / 2;
    const blend = 1 - smooth(half + 1.5, half + 15, road.distance);
    return natural * (1 - blend) + road.y * blend;
  }
  sample(x: number, z: number): WorldSample {
    const road = this.nearestRoad(x, z);
    const height = this.height(x, z, road);
    const nx = this.height(x - 0.6, z) - this.height(x + 0.6, z);
    const nz = this.height(x, z - 0.6) - this.height(x, z + 0.6);
    const length = Math.hypot(nx, 1.2, nz);
    let surface: WorldSample["surface"] = height < 0 ? "water" : height > 72 ? "snow" : "grass";
    if (road && road.distance <= road.road.edge.width / 2) surface = "asphalt";
    else if (road && road.distance <= road.road.edge.width / 2 + 2) surface = "gravel";
    return { height, normal: [nx / length, 1.2 / length, nz / length], surface, roadId: road?.road.edge.id };
  }
}

export const worldModel = new WorldModel();

export function tileAt(x: number, z: number): [number, number] {
  return [clamp(Math.floor((x - WORLD_MIN) / TILE_SIZE), 0, 4), clamp(Math.floor((z - WORLD_MIN) / TILE_SIZE), 0, 4)];
}
