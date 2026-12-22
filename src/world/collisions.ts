import { clamp } from "./world";
import type { Placement } from "./tiles";

interface Box { minX: number; maxX: number; minZ: number; maxZ: number }
export class CollisionGrid {
  private cells = new Map<string, Box[]>();
  add(p: Placement): void {
    if (!["building", "cityBlock", "farmhouse", "tower", "lighthouse", "torii", "bridge"].includes(p.kind)) return;
    if (p.kind === "torii" || p.kind === "bridge") {
      for (const side of [-1, 1]) {
        const offset = side * (p.kind === "bridge" ? 9 : 8);
        this.insert(p.x + Math.cos(p.yaw) * offset, p.z - Math.sin(p.yaw) * offset, 0.7, 0.7);
      }
    } else {
      const rectangular = p.kind === "building" || p.kind === "cityBlock" || p.kind === "farmhouse";
      const sx = rectangular ? p.sx / 2 + 0.6 : p.kind === "tower" ? 9 : 4;
      const sz = rectangular ? p.sz / 2 + 0.6 : sx;
      this.insert(p.x, p.z, sx, sz);
    }
  }
  private insert(x: number, z: number, sx: number, sz: number): void {
    const b = { minX: x - sx, maxX: x + sx, minZ: z - sz, maxZ: z + sz };
    for (let iz = Math.floor((b.minZ - 3) / 32); iz <= Math.floor((b.maxZ + 3) / 32); iz++) {
      for (let ix = Math.floor((b.minX - 3) / 32); ix <= Math.floor((b.maxX + 3) / 32); ix++) {
        const key = `${ix},${iz}`, list = this.cells.get(key) ?? [];
        list.push(b); this.cells.set(key, list);
      }
    }
  }
  resolve(oldX: number, oldZ: number, x: number, z: number, radius = 1.05): { x: number; z: number; hit: boolean } {
    // The simulation steps at 60 Hz. Subdivide long sweeps for fast cars.
    const steps = Math.max(1, Math.ceil(Math.hypot(x - oldX, z - oldZ) / 0.7));
    const dx = (x - oldX) / steps, dz = (z - oldZ) / steps;
    let px = oldX, pz = oldZ, hit = false;
    for (let i = 0; i < steps; i++) {
      px += dx; pz += dz;
      for (const b of this.cells.get(`${Math.floor(px / 32)},${Math.floor(pz / 32)}`) ?? []) {
        const cx = clamp(px, b.minX, b.maxX), cz = clamp(pz, b.minZ, b.maxZ);
        let nx = px - cx, nz = pz - cz, d = Math.hypot(nx, nz);
        if (d >= radius) continue;
        if (d < 0.0001) {
          const sides = [px - b.minX, b.maxX - px, pz - b.minZ, b.maxZ - pz];
          const side = sides.indexOf(Math.min(...sides));
          nx = side === 0 ? -1 : side === 1 ? 1 : 0;
          nz = side === 2 ? -1 : side === 3 ? 1 : 0;
          px += nx * (sides[side] + radius); pz += nz * (sides[side] + radius);
        } else {
          px += nx / d * (radius - d); pz += nz / d * (radius - d);
        }
        hit = true;
      }
    }
    return { x: px, z: pz, hit };
  }
}
