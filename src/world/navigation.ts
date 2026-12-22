import { type RoadProjection, type SampledRoad, type WorldModel, clamp } from "./world";

export interface MapPoint { x: number; z: number }
export function roadPoint(road: SampledRoad, distance: number): MapPoint & { y: number; dx: number; dz: number } {
  const s = road.samples;
  const d = clamp(distance, 0, road.length);
  let lo = 0, hi = s.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (s[mid].distance < d) lo = mid; else hi = mid;
  }
  const a = s[lo], b = s[hi], t = (d - a.distance) / (b.distance - a.distance || 1);
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t,
    dx: a.dx + (b.dx - a.dx) * t, dz: a.dz + (b.dz - a.dz) * t };
}

interface Link { to: string; cost: number; road: SampledRoad; start: number; end: number }
export interface Route { points: MapPoint[]; distance: number; destination: MapPoint }

export function findRoute(model: WorldModel, start: MapPoint, destination: MapPoint): Route | null {
  const a = model.nearestRoad(start.x, start.z, true), b = model.nearestRoad(destination.x, destination.z, true);
  if (!a || !b) return null;
  const links = new Map<string, Link[]>();
  const add = (from: string, to: string, road: SampledRoad, start: number, end: number) => {
    const list = links.get(from) ?? [];
    list.push({ to, road, start, end, cost: Math.abs(end - start) });
    links.set(from, list);
  };
  const both = (from: string, to: string, road: SampledRoad, start: number, end: number) => {
    add(from, to, road, start, end); add(to, from, road, end, start);
  };
  for (const road of model.roads) both(road.edge.from, road.edge.to, road, 0, road.length);
  for (const [id, projection] of [["@start", a], ["@end", b]] as const) {
    const r = projection.road;
    both(id, r.edge.from, r, projection.along, 0);
    both(id, r.edge.to, r, projection.along, r.length);
  }
  if (a.road === b.road) both("@start", "@end", a.road, a.along, b.along);
  const position = (id: string): MapPoint => id === "@start" ? a : id === "@end" ? b :
    { x: model.nodes.get(id)![0], z: model.nodes.get(id)![2] };
  const heuristic = (id: string) => { const p = position(id); return Math.hypot(p.x - b.x, p.z - b.z); };
  const open = new Set(["@start"]), cost = new Map([["@start", 0]]);
  const previous = new Map<string, { from: string; link: Link }>();
  while (open.size) {
    let current = "", best = Infinity;
    for (const id of open) {
      const score = cost.get(id)! + heuristic(id);
      if (score < best) { best = score; current = id; }
    }
    if (current === "@end") break;
    open.delete(current);
    for (const link of links.get(current) ?? []) {
      const next = cost.get(current)! + link.cost;
      if (next < (cost.get(link.to) ?? Infinity)) {
        cost.set(link.to, next); previous.set(link.to, { from: current, link }); open.add(link.to);
      }
    }
  }
  if (!cost.has("@end")) return null;
  const path: Link[] = [];
  for (let id = "@end"; id !== "@start";) {
    const step = previous.get(id);
    if (!step) return null;
    path.push(step.link); id = step.from;
  }
  path.reverse();
  const points: MapPoint[] = [];
  for (const link of path) {
    const direction = Math.sign(link.end - link.start) || 1;
    const count = Math.max(1, Math.ceil(link.cost / 4));
    for (let i = points.length ? 1 : 0; i <= count; i++) {
      const p = roadPoint(link.road, link.start + direction * link.cost * i / count);
      points.push({ x: p.x, z: p.z });
    }
  }
  return { points, distance: cost.get("@end")!, destination: { x: b.x, z: b.z } };
}

export function distanceToRoute(point: MapPoint, route: Route): number {
  let best = Infinity;
  for (let i = 1; i < route.points.length; i++) {
    const a = route.points[i - 1], b = route.points[i], dx = b.x - a.x, dz = b.z - a.z;
    const t = clamp(((point.x - a.x) * dx + (point.z - a.z) * dz) / (dx * dx + dz * dz || 1), 0, 1);
    best = Math.min(best, Math.hypot(point.x - a.x - dx * t, point.z - a.z - dz * t));
  }
  return best;
}
