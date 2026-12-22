import * as THREE from "three";
import type { WebGPURenderer } from "three/webgpu";

export type GameRenderer = THREE.WebGLRenderer | WebGPURenderer;
export interface RendererResult { renderer: GameRenderer; canvas: HTMLCanvasElement; backend: string }

export async function createGameRenderer(original: HTMLCanvasElement): Promise<RendererResult> {
  let canvas = original;
  const freshCanvas = () => {
    const next = canvas.cloneNode(false) as HTMLCanvasElement;
    canvas.replaceWith(next);
    canvas = next;
  };
  const preference = new URLSearchParams(location.search).get("renderer");
  if (preference !== "legacy") {
    try {
      const { WebGPURenderer } = await import("three/webgpu");
      const canTryGpu = "gpu" in navigator && preference !== "webgl";
      if (canTryGpu) {
        let gpu: WebGPURenderer | null = null;
        try {
          gpu = new WebGPURenderer({ canvas, antialias: true, alpha: false });
          await gpu.init();
          // Three.js can fall back internally if no GPU adapter is available.
          const backend = "isWebGPUBackend" in gpu.backend ? "WebGPU" : "WebGL 2";
          return { renderer: gpu, canvas, backend };
        } catch (error) {
          console.warn("WebGPU initialization failed, trying WebGL 2.", error);
          gpu?.dispose();
          freshCanvas();
        }
      }
      let webgl: WebGPURenderer | null = null;
      try {
        webgl = new WebGPURenderer({ canvas, antialias: true, alpha: false, forceWebGL: true });
        await webgl.init();
        return { renderer: webgl, canvas, backend: "WebGL 2" };
      } catch (error) {
        console.warn("The WebGL 2 renderer could not initialize.", error);
        webgl?.dispose();
        freshCanvas();
      }
    } catch (error) {
      console.warn("The modern renderer could not load.", error);
    }
  }
  // Keep the original renderer available on browsers with older graphics drivers.
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: "high-performance" });
  return { renderer, canvas, backend: "WebGL 2" };
}
