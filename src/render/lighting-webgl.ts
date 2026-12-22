import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { GTAOPass } from "three/addons/postprocessing/GTAOPass.js";
import { SSRPass } from "three/addons/postprocessing/SSRPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import type { GraphicsSettings } from "./graphics-settings";
import type { LightingPipeline } from "./lighting-pipeline";

export function createWebglLighting(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera,
    settings: GraphicsSettings): LightingPipeline {
  const composer = new EffectComposer(renderer);
  const reflection = settings.reflections
    ? new SSRPass({ renderer, scene, camera, selects: [], groundReflector: null }) : null;
  const refresh = () => {
    if (!reflection) return;
    const meshes: THREE.Mesh[] = [];
    scene.traverse(object => {
      if (object instanceof THREE.Mesh && object.userData.reflective) meshes.push(object);
    });
    reflection.selects = meshes;
  };
  if (reflection) {
    reflection.resolutionScale = 0.45;
    reflection.opacity = 0.32;
    reflection.maxDistance = 24;
    reflection.thickness = 0.25;
    reflection.blur = false;
    composer.addPass(reflection);
    refresh();
  } else composer.addPass(new RenderPass(scene, camera));
  const occlusion = new GTAOPass(scene, camera);
  occlusion.blendIntensity = 0.7;
  occlusion.updateGtaoMaterial({ radius: 0.85, thickness: 0.7, samples: 8, scale: 1.2 });
  composer.addPass(occlusion);
  if (settings.bloom) composer.addPass(new UnrealBloomPass(new THREE.Vector2(1, 1), 0.2, 0.4, 1.15));
  composer.addPass(new OutputPass());
  const resize = () => {
    const size = renderer.getSize(new THREE.Vector2());
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(size.x, size.y);
  };
  resize();
  return {
    render: () => composer.render(), resize, refresh,
    dispose: () => { for (const pass of composer.passes) pass.dispose(); composer.dispose(); },
  };
}
