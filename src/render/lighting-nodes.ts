import type { Scene, Camera } from "three";
import { RenderPipeline, type WebGPURenderer } from "three/webgpu";
import { materialMetalness, mrt, normalView, output, pass, vec4 } from "three/tsl";
import { ao } from "three/addons/tsl/display/GTAONode.js";
import { ssr } from "three/addons/tsl/display/SSRNode.js";
import { bloom } from "three/addons/tsl/display/BloomNode.js";
import type { GraphicsSettings } from "./graphics-settings";
import type { LightingPipeline } from "./lighting-pipeline";

export function createNodeLighting(renderer: WebGPURenderer, scene: Scene, camera: Camera, settings: GraphicsSettings): LightingPipeline {
  const pipeline = new RenderPipeline(renderer);
  const scenePass = pass(scene, camera, { samples: settings.quality === "cinematic" ? 4 : 0 });
  scenePass.setMRT(mrt({ output, normal: normalView, metal: materialMetalness }));
  const color = scenePass.getTextureNode("output");
  const depth = scenePass.getTextureNode("depth");
  const normal = scenePass.getTextureNode("normal");
  const metal = scenePass.getTextureNode("metal");
  const occlusion = ao(depth, normal, camera);
  occlusion.resolutionScale = 0.5;
  occlusion.radius.value = 0.85;
  occlusion.thickness.value = 0.7;
  occlusion.scale.value = 1.2;
  occlusion.samples.value = settings.quality === "cinematic" ? 16 : 8;
  const shaded = color.rgb.mul(occlusion.getTextureNode().r.mul(0.72).add(0.28));
  const reflection = settings.reflections ? ssr(color, depth, normal, metal, null, camera) : null;
  if (reflection) {
    reflection.resolutionScale = 0.45;
    reflection.quality.value = 0.35;
    reflection.maxDistance.value = 24;
    reflection.thickness.value = 0.25;
    reflection.opacity.value = 0.55;
  }
  const lit = reflection ? shaded.add(reflection.getTextureNode().rgb) : shaded;
  const glow = settings.bloom ? bloom(color, 0.2, 0.4, 1.15) : null;
  pipeline.outputNode = vec4(glow ? lit.add(glow.rgb) : lit, 1);
  return {
    render: () => pipeline.render(),
    resize: () => {},
    refresh: () => {},
    dispose: () => {
      pipeline.dispose();
      scenePass.dispose();
      occlusion.dispose();
      reflection?.dispose();
      glow?.dispose();
    },
  };
}
