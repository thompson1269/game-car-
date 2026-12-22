import worldData from "./japan.json";

export type Vec3 = [number, number, number];
export type RoadClass = "city" | "country" | "coast" | "mountain";

export interface RoadNode { id: string; position: Vec3 }
export interface RoadEdge {
  id: string;
  from: string;
  to: string;
  points: Vec3[];
  roadClass: RoadClass;
  width: number;
  lanes: 2 | 4;
}
export interface WorldManifest {
  version: 1;
  seed: number;
  tileSize: 256;
  origin: [number, number];
  tilesPerAxis: 5;
  roads: { nodes: RoadNode[]; edges: RoadEdge[] };
}

export const defaultManifest = worldData as unknown as WorldManifest;

export function validateManifest(value: unknown): value is WorldManifest {
  if (!value || typeof value !== "object") return false;
  const m = value as WorldManifest;
  const validPoint = (p: unknown): p is Vec3 => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite) &&
    p[0] >= -640 && p[0] <= 640 && p[2] >= -640 && p[2] <= 640 && p[1] >= -50 && p[1] <= 500;
  if (m.version !== 1 || m.tileSize !== 256 || m.tilesPerAxis !== 5 || !Number.isInteger(m.seed) ||
      !Array.isArray(m.origin) || m.origin[0] !== -640 || m.origin[1] !== -640 ||
      !Array.isArray(m.roads?.nodes) || !Array.isArray(m.roads?.edges)) return false;
  const ids = new Set<string>();
  for (const n of m.roads.nodes) {
    if (!n || typeof n.id !== "string" || ids.has(n.id) || !validPoint(n.position)) return false;
    ids.add(n.id);
  }
  const edgeIds = new Set<string>();
  return ids.size > 1 && m.roads.edges.length > 0 && m.roads.edges.every(e => {
    if (!e || typeof e.id !== "string" || edgeIds.has(e.id) || !ids.has(e.from) || !ids.has(e.to) || e.from === e.to ||
        !Array.isArray(e.points) || !e.points.every(validPoint) || !["city", "country", "coast", "mountain"].includes(e.roadClass) ||
        !Number.isFinite(e.width) || e.width < 4 || e.width > 30 || ![2, 4].includes(e.lanes)) return false;
    edgeIds.add(e.id);
    return true;
  });
}
