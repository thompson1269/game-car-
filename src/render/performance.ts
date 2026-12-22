import * as THREE from "three";
import type { GameRenderer } from "./renderer";

export class PerformanceDisplay {
  private panel: HTMLPreElement;
  private frames: number[] = [];
  private elapsed = 0;
  private cpu = 0;
  private cpuFrames = 0;
  private memoryEstimate = 0;
  private memoryElapsed = 0;
  constructor(private backend: string) {
    this.panel = document.createElement("pre");
    Object.assign(this.panel.style, {
      position: "fixed", bottom: "12px", right: "12px", zIndex: "12", margin: "0",
      background: "rgba(7,14,11,.86)", color: "#d5f568", padding: "9px 12px",
      font: "11px/1.5 Consolas, monospace", pointerEvents: "none",
    });
    this.panel.setAttribute("aria-label", "Graphics performance");
    document.body.append(this.panel);
  }
  record(delta: number, cpuMs: number, renderer: GameRenderer, scene: THREE.Scene, tileMs?: number): void {
    if (delta > 0 && delta < 1) {
      this.frames.push(delta * 1000);
      if (this.frames.length > 240) this.frames.shift();
    }
    this.cpu += cpuMs; this.cpuFrames++; this.elapsed += delta; this.memoryElapsed += delta;
    if (this.elapsed < 1 || !this.frames.length) return;
    const sorted = [...this.frames].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length * 0.5)];
    const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))];
    const render = renderer.info.render as unknown as { calls: number; drawCalls?: number; triangles: number };
    const memory = renderer.info.memory as unknown as { total?: number };
    if (memory.total !== undefined) this.memoryEstimate = memory.total;
    else if (this.memoryElapsed > 5 || !this.memoryEstimate) {
      this.memoryEstimate = this.estimateMemory(scene); this.memoryElapsed = 0;
    }
    this.panel.textContent = [
      this.backend + " · " + (1000 / median).toFixed(1) + " FPS",
      "Frame " + median.toFixed(1) + " ms · p95 " + p95.toFixed(1) + " ms",
      "CPU submission " + (this.cpu / this.cpuFrames).toFixed(1) + " ms",
      "Draws " + (render.drawCalls ?? render.calls) + " · Triangles " + render.triangles.toLocaleString(),
      "Memory estimate " + (this.memoryEstimate / 1048576).toFixed(0) + " MiB",
      "Tile load " + (tileMs === undefined ? "—" : tileMs.toFixed(0) + " ms"),
    ].join("\n");
    this.elapsed = 0; this.cpu = 0; this.cpuFrames = 0;
  }
  private estimateMemory(scene: THREE.Scene): number {
    const geometries = new Set<THREE.BufferGeometry>(), textures = new Set<THREE.Texture>();
    let bytes = 0;
    const material = (m: THREE.Material) => {
      for (const v of Object.values(m)) if (v instanceof THREE.Texture) textures.add(v);
    };
    scene.traverse(o => {
      if (!(o instanceof THREE.Mesh || o instanceof THREE.Line || o instanceof THREE.Points)) return;
      geometries.add(o.geometry);
      if (o instanceof THREE.InstancedMesh) bytes += o.instanceMatrix.array.byteLength + (o.instanceColor?.array.byteLength ?? 0);
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) material(m);
    });
    if (scene.environment) textures.add(scene.environment);
    for (const g of geometries) {
      if (g.index) bytes += g.index.array.byteLength;
      for (const a of Object.values(g.attributes)) bytes += a.array.byteLength;
    }
    for (const t of textures) {
      const image = t.image as { width?: number; height?: number } | undefined;
      bytes += (image?.width ?? 0) * (image?.height ?? 0) * 4 * (t.generateMipmaps ? 1.33 : 1);
    }
    return bytes;
  }
}
