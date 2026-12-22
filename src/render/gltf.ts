import type { GameRenderer } from "./renderer";
import type { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

let shared: Promise<GLTFLoader> | null = null;
export function getGltfLoader(renderer: GameRenderer): Promise<GLTFLoader> {
  shared ??= (async () => {
    const [{ GLTFLoader }, { KTX2Loader }, { MeshoptDecoder }] = await Promise.all([
      import("three/addons/loaders/GLTFLoader.js"),
      import("three/addons/loaders/KTX2Loader.js"),
      import("three/addons/libs/meshopt_decoder.module.js"),
    ]);
    const textures = new KTX2Loader()
      .setTranscoderPath(import.meta.env.BASE_URL + "basis/")
      .setWorkerLimit(2)
      .detectSupport(renderer);
    return new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).setKTX2Loader(textures);
  })();
  return shared;
}
