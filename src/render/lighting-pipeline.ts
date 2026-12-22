import type * as THREE from "three";
import type { WebGPURenderer } from "three/webgpu";
import type { GraphicsSettings } from "./graphics-settings";
import type { GameRenderer } from "./renderer";

export interface LightingPipeline {
  render(): void;
  resize(): void;
  refresh(): void;
  dispose(): void;
}

export async function createLightingPipeline(renderer: GameRenderer, scene: THREE.Scene, camera: THREE.Camera,
    settings: GraphicsSettings): Promise<LightingPipeline> {
  if ("isWebGLRenderer" in renderer && renderer.isWebGLRenderer) {
    const { createWebglLighting } = await import("./lighting-webgl");
    return createWebglLighting(renderer as THREE.WebGLRenderer, scene, camera, settings);
  }
  const { createNodeLighting } = await import("./lighting-nodes");
  return createNodeLighting(renderer as WebGPURenderer, scene, camera, settings);
}
