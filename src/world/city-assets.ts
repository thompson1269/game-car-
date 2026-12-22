import * as THREE from "three";
import { getGltfLoader } from "../render/gltf";
import type { GameRenderer } from "../render/renderer";
import type { Placement } from "./tiles";

export interface NightCityAsset {
  id: "road" | "tokyo" | "japanese-street" | "skyline";
  root: THREE.Object3D;
}

const up = new THREE.Vector3(0, 1, 0);

interface OptimizedAssetManifest {
  files?: Array<{ file?: string; format?: string }>;
}

async function loadManifestGlb(
  loader: Awaited<ReturnType<typeof getGltfLoader>>,
  base: string,
  manifestName: string,
): Promise<THREE.Group> {
  const response = await fetch(`${base}${manifestName}.manifest.json`);
  if (!response.ok) throw new Error(`Could not load ${manifestName} asset manifest.`);
  const manifest = await response.json() as OptimizedAssetManifest;
  const file = manifest.files?.find((entry) => entry.format === "webp" && entry.file?.endsWith(".glb"))?.file;
  if (!file) throw new Error(`${manifestName} manifest has no WebP GLB.`);
  return (await loader.loadAsync(base + file)).scene;
}

export async function loadCityBuildingModel(renderer: GameRenderer): Promise<THREE.Group> {
  const loader = await getGltfLoader(renderer);
  const scene = await loadManifestGlb(loader, "/models/city/", "city-building");
  scene.name = "soho-city-block-template";
  scene.updateMatrixWorld(true);
  return scene;
}

export async function loadNightCityAssets(renderer: GameRenderer): Promise<NightCityAsset[]> {
  const base = "/models/city/";
  const gltfLoader = await getGltfLoader(renderer);
  const loadGltf = async (id: "road" | "tokyo", manifestName: string): Promise<NightCityAsset> => {
    const root = await loadManifestGlb(gltfLoader, base, manifestName);
    return { id, root };
  };

  const [road, tokyo, street, skyline] = await Promise.allSettled([
    loadGltf("road", "city-road"),
    loadGltf("tokyo", "tokyo-city"),
    (async () => {
      const { USDLoader } = await import("three/addons/loaders/USDLoader.js");
      return { id: "japanese-street" as const, root: await new USDLoader().loadAsync(base + "japanese-night-street.usdz") };
    })(),
    (async () => {
      const [{ MTLLoader }, { OBJLoader }] = await Promise.all([
        import("three/addons/loaders/MTLLoader.js"),
        import("three/addons/loaders/OBJLoader.js"),
      ]);
      const [mtlResponse, objResponse] = await Promise.all([
        fetch(base + "night-skyline.mtl"),
        fetch(base + "night-skyline.obj"),
      ]);
      if (!mtlResponse.ok || !objResponse.ok) throw new Error("Night skyline files could not be fetched.");
      const materials = new MTLLoader().setResourcePath(base).parse(await mtlResponse.text(), base);
      materials.preload();
      const root = new OBJLoader().setMaterials(materials).parse(await objResponse.text());
      return { id: "skyline" as const, root };
    })(),
  ]);
  const assets: NightCityAsset[] = [];
  for (const result of [road, tokyo, street, skyline]) {
    if (result.status === "fulfilled") assets.push(result.value);
    else console.warn("A Night District city asset failed to load.", result.reason);
  }
  return assets;
}

export function addCityBuildingInstances(
  group: THREE.Group,
  template: THREE.Object3D,
  placements: readonly Placement[],
  castShadow: boolean,
): void {
  if (placements.length === 0) return;
  template.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(template);
  const size = bounds.getSize(new THREE.Vector3());
  if (bounds.isEmpty() || size.x < 0.01 || size.y < 0.01 || size.z < 0.01) return;
  const center = bounds.getCenter(new THREE.Vector3());
  const base = new THREE.Matrix4().makeTranslation(-center.x, -bounds.min.y, -center.z);

  template.traverse((source) => {
    if (!(source instanceof THREE.Mesh)) return;
    const geometry = source.geometry.clone().applyMatrix4(source.matrixWorld);
    const instances = new THREE.InstancedMesh(geometry, source.material, placements.length);
    const scale = new THREE.Vector3();
    const position = new THREE.Vector3();
    const rotation = new THREE.Quaternion();
    const matrix = new THREE.Matrix4();
    for (let i = 0; i < placements.length; i++) {
      const placement = placements[i];
      scale.set(placement.sx / size.x, placement.sy / size.y, placement.sz / size.z);
      position.set(placement.x, placement.y, placement.z);
      rotation.setFromAxisAngle(up, placement.yaw);
      matrix.compose(position, rotation, scale).multiply(base);
      instances.setMatrixAt(i, matrix);
    }
    instances.instanceMatrix.needsUpdate = true;
    instances.castShadow = castShadow;
    instances.receiveShadow = true;
    instances.userData.worldShadow = true;
    instances.userData.cityAssetGeometry = true;
    instances.userData.sharedCityMaterial = true;
    instances.computeBoundingSphere();
    group.add(instances);
  });
}

export function addNightCitySetPieces(
  group: THREE.Group,
  curve: THREE.CatmullRomCurve3,
  assets: readonly NightCityAsset[],
): void {
  const targetById: Record<NightCityAsset["id"], { t: number; side: number; offset: number; span: number }> = {
    tokyo: { t: 0.22, side: 1, offset: 520, span: 220 },
    skyline: { t: 0.73, side: -1, offset: 410, span: 240 },
    "japanese-street": { t: 0.48, side: 1, offset: 145, span: 115 },
    road: { t: 0.91, side: -1, offset: 270, span: 100 },
  };

  for (const asset of assets) {
    asset.root.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(asset.root);
    if (bounds.isEmpty()) continue;
    const size = bounds.getSize(new THREE.Vector3());
    const largest = Math.max(size.x, size.z);
    if (largest < 0.01) continue;
    const target = targetById[asset.id];
    const point = curve.getPointAt(target.t);
    const tangent = curve.getTangentAt(target.t).normalize();
    const side = new THREE.Vector3(tangent.z, 0, -tangent.x).normalize();
    const position = point.addScaledVector(side, target.side * target.offset);
    const yaw = Math.atan2(tangent.x, tangent.z) + (asset.id === "tokyo" || asset.id === "skyline" ? Math.PI / 2 : 0);
    const wrapper = new THREE.Group();
    wrapper.name = `city-setpiece-${asset.id}`;
    wrapper.position.set(position.x, 0, position.z);
    wrapper.rotation.y = yaw;
    wrapper.scale.setScalar(target.span / largest);
    const model = asset.root.clone(true);
    const center = bounds.getCenter(new THREE.Vector3());
    model.position.set(-center.x, -bounds.min.y, -center.z);
    model.traverse((object) => {
      if (!(object instanceof THREE.Mesh || object instanceof THREE.InstancedMesh)) return;
      object.castShadow = false;
      object.receiveShadow = false;
      object.userData.sharedCityAsset = true;
    });
    wrapper.add(model);
    group.add(wrapper);
  }
}
