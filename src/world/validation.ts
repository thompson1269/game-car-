import type { WorldModel } from "./world";

export interface RoadWarning { edgeId: string; message: string }
export function validateRoads(model: WorldModel): RoadWarning[] {
  const warnings: RoadWarning[] = [];
  for (const r of model.roads) {
    let grade = 0, minRadius = Infinity;
    for (let i = 1; i < r.samples.length; i++) {
      const a = r.samples[i - 1], b = r.samples[i];
      grade = Math.max(grade, Math.abs(b.y - a.y) / (Math.hypot(b.x - a.x, b.z - a.z) || 1));
      if (i + 1 >= r.samples.length) continue;
      const c = r.samples[i + 1];
      const ab = Math.hypot(a.x - b.x, a.z - b.z), bc = Math.hypot(b.x - c.x, b.z - c.z);
      const ac = Math.hypot(a.x - c.x, a.z - c.z);
      const cross = Math.abs((b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x));
      if (cross > 0.0001) minRadius = Math.min(minRadius, ab * bc * ac / (2 * cross));
    }
    const limit = r.edge.roadClass === "mountain" ? 0.12 : 0.08;
    if (grade > limit + 0.0005) warnings.push({ edgeId: r.edge.id, message: "Grade " + (grade * 100).toFixed(1) + "% exceeds " + limit * 100 + "%" });
    if (minRadius < 12) warnings.push({ edgeId: r.edge.id, message: "Tight curve · radius " + minRadius.toFixed(1) + " m" });
  }
  for (let i = 0; i < model.roads.length; i++) for (let j = i + 1; j < model.roads.length; j++) {
    const r = model.roads[i], s = model.roads[j];
    if ([r.edge.from, r.edge.to].some(n => n === s.edge.from || n === s.edge.to)) continue;
    let crossing = false;
    for (let k = 1; k < r.samples.length && !crossing; k++) for (let l = 1; l < s.samples.length; l++) {
      const a = r.samples[k - 1], b = r.samples[k], c = s.samples[l - 1], d = s.samples[l];
      const u = b.x - a.x, v = b.z - a.z, p = d.x - c.x, q = d.z - c.z, det = u * q - v * p;
      if (Math.abs(det) < 0.00001) continue;
      const t = ((c.x - a.x) * q - (c.z - a.z) * p) / det;
      const f = ((c.x - a.x) * v - (c.z - a.z) * u) / det;
      if (t > 0 && t < 1 && f > 0 && f < 1) {
        const vertical = Math.abs(a.y + (b.y - a.y) * t - c.y - (d.y - c.y) * f);
        if (vertical < 5) crossing = true;
      }
    }
    if (crossing) warnings.push({ edgeId: r.edge.id, message: "Crosses " + s.edge.id + " without a junction" });
  }
  return warnings;
}
