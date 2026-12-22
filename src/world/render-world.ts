import * as THREE from "three";
import { CollisionGrid } from "./collisions";
import { generateTile, type Placement, type TileData } from "./tiles";
import { addCityBuildingInstances } from "./city-assets";
import { clamp, hash, TILE_COUNT, TILE_SIZE, tileAt, WORLD_MIN, worldModel, type RoadSample } from "./world";
import { roadPoint } from "./navigation";

type Material = THREE.Material | THREE.Material[];
type Shape = "box" | "cylinder" | "cone" | "crown" | "roof" | "grass" | "pineModel" | "sakuraModel" | "grassModel" | "pineLod" | "sakuraLod";
interface TileView { low: THREE.Group; high?: THREE.Group; generation: number; lastNear: number }
interface QuadBatch { positions: number[]; uvs: number[]; indices: number[] }
const quadBatch = (): QuadBatch => ({ positions: [], uvs: [], indices: [] });
const up = new THREE.Vector3(0, 1, 0);

function quad(batch: QuadBatch, a: number[], b: number[], c: number[], d: number[], u = 1, v = 1): void {
  const n = batch.positions.length / 3;
  batch.positions.push(...a, ...b, ...c, ...d);
  batch.uvs.push(0, 0, u, 0, 0, v, u, v);
  batch.indices.push(n, n + 1, n + 2, n + 2, n + 1, n + 3);
}
function geometry(batch: QuadBatch): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(batch.positions, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(batch.uvs, 2));
  g.setIndex(batch.indices);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}
function canvasTexture(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  draw(canvas.getContext("2d")!);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}
function grainTexture(base: number, seed: number): THREE.CanvasTexture {
  return canvasTexture(128, 128, ctx => {
    const image = ctx.createImageData(128, 128);
    for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
      const k = (y * 128 + x) * 4, v = clamp(base + (hash(x, y, seed) - 0.5) * 33, 0, 255);
      image.data[k] = image.data[k + 1] = image.data[k + 2] = v;
      image.data[k + 3] = 255;
    }
    ctx.putImageData(image, 0, 0);
  });
}
function facadeTexture(emission = false, style = 0): THREE.CanvasTexture {
  return canvasTexture(256, 512, ctx => {
    ctx.fillStyle = emission ? "#000" : style === 1 ? "#768b94" : style === 2 ? "#b6b5aa" : "#9aa7ab";
    ctx.fillRect(0, 0, 256, 512);
    for (let y = 0; y < 12; y++) for (let x = 0; x < 6; x++) {
      const r = hash(x, y, 71);
      const px = x * 42.667 + 5, py = y * 42.667 + 6;
      ctx.fillStyle = emission ? (r > 0.72 ? "#bd9c68" : "#090d13") :
        r > 0.7 ? "#607984" : r > 0.25 ? "#435c68" : "#354952";
      const width = style === 1 ? 39 : style === 2 ? 25 : 32;
      ctx.fillRect(px, py, width, style === 1 ? 37 : 30);
      if (!emission) {
        ctx.fillStyle = "rgba(207,225,232,.25)";
        ctx.fillRect(px + 2, py + 2, 27, 3);
        ctx.fillStyle = "#73848a";
        ctx.fillRect(px + 15, py, 2, 30);
      }
    }
  });
}
function shopTexture(japanese: string, english: string, background: string): THREE.CanvasTexture {
  return canvasTexture(256, 128, ctx => {
    ctx.fillStyle = background; ctx.fillRect(0, 0, 256, 128);
    ctx.strokeStyle = "rgba(255,255,235,.7)"; ctx.lineWidth = 3; ctx.strokeRect(5, 5, 246, 118);
    ctx.textAlign = "center"; ctx.fillStyle = "#fff6dc";
    ctx.font = "bold 42px sans-serif"; ctx.fillText(japanese, 128, 57);
    ctx.font = "bold 19px sans-serif"; ctx.fillText(english, 128, 90);
  });
}

function clusteredTree(source: THREE.BufferGeometry, divisions = 6): THREE.BufferGeometry {
  source.computeBoundingBox();
  const bounds = source.boundingBox!, size = bounds.getSize(new THREE.Vector3());
  const p = source.getAttribute("position"), c = source.getAttribute("color"), normal = source.getAttribute("normal");
  const cells = new Map<string, number>(), remap = new Uint32Array(p.count);
  const vertices: { p: THREE.Vector3; c: THREE.Vector3; n: THREE.Vector3; count: number }[] = [];
  for (let i = 0; i < p.count; i++) {
    const key = [
      Math.round((p.getX(i) - bounds.min.x) / (size.x || 1) * divisions),
      Math.round((p.getY(i) - bounds.min.y) / (size.y || 1) * divisions),
      Math.round((p.getZ(i) - bounds.min.z) / (size.z || 1) * divisions),
    ].join(",");
    let index = cells.get(key);
    if (index === undefined) {
      index = vertices.length; cells.set(key, index);
      vertices.push({ p: new THREE.Vector3(), c: new THREE.Vector3(), n: new THREE.Vector3(), count: 0 });
    }
    const v = vertices[index]; remap[i] = index; v.count++;
    v.p.add(new THREE.Vector3(p.getX(i), p.getY(i), p.getZ(i)));
    if (c) v.c.add(new THREE.Vector3(c.getX(i), c.getY(i), c.getZ(i)));
    if (normal) v.n.add(new THREE.Vector3(normal.getX(i), normal.getY(i), normal.getZ(i)));
  }
  const positions: number[] = [], colors: number[] = [], normals: number[] = [], indices: number[] = [];
  for (const v of vertices) {
    v.p.divideScalar(v.count).toArray(positions, positions.length);
    v.c.divideScalar(v.count).toArray(colors, colors.length);
    v.n.normalize().toArray(normals, normals.length);
  }
  const seen = new Set<string>(), original = source.getIndex(), count = original?.count ?? p.count;
  for (let i = 0; i < count; i += 3) {
    const a = remap[original ? original.getX(i) : i], b = remap[original ? original.getX(i + 1) : i + 1];
    const d = remap[original ? original.getX(i + 2) : i + 2];
    if (a === b || b === d || a === d) continue;
    const key = [a, b, d].sort((x, y) => x - y).join(",");
    if (seen.has(key)) continue;
    seen.add(key); indices.push(a, b, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  g.setIndex(indices); g.computeBoundingSphere();
  return g;
}

class Instances {
  private batches = new Map<string, { shape: Shape; material: string; matrices: THREE.Matrix4[]; colors: THREE.Color[] }>();
  private dummy = new THREE.Object3D();
  add(shape: Shape, material: string, x: number, y: number, z: number, sx: number, sy: number, sz: number,
      color: number, yaw = 0, rotation?: THREE.Quaternion): void {
    const key = shape + ":" + material;
    let batch = this.batches.get(key);
    if (!batch) { batch = { shape, material, matrices: [], colors: [] }; this.batches.set(key, batch); }
    this.dummy.position.set(x, y, z);
    this.dummy.scale.set(sx, sy, sz);
    if (rotation) this.dummy.quaternion.copy(rotation); else this.dummy.rotation.set(0, yaw, 0);
    this.dummy.updateMatrix();
    batch.matrices.push(this.dummy.matrix.clone());
    batch.colors.push(new THREE.Color(color));
  }
  beam(material: string, a: THREE.Vector3, b: THREE.Vector3, width: number, color: number): void {
    const delta = b.clone().sub(a), length = delta.length();
    const q = new THREE.Quaternion().setFromUnitVectors(up, delta.normalize());
    const c = a.clone().add(b).multiplyScalar(0.5);
    this.add("box", material, c.x, c.y, c.z, width, length, width, color, 0, q);
  }
  finish(group: THREE.Group, shapes: Record<Shape, THREE.BufferGeometry>, materials: Record<string, Material>, shadows: boolean, grassVisible = shadows): void {
    for (const batch of this.batches.values()) {
      const mesh = new THREE.InstancedMesh(shapes[batch.shape], materials[batch.material], batch.matrices.length);
      batch.matrices.forEach((m, i) => { mesh.setMatrixAt(i, m); mesh.setColorAt(i, batch.colors[i]); });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.castShadow = shadows && batch.shape !== "grass" && batch.shape !== "grassModel";
      mesh.userData.worldShadow = batch.shape !== "grass" && batch.shape !== "grassModel";
      mesh.userData.worldGrass = batch.shape === "grass" || batch.shape === "grassModel";
      if (mesh.userData.worldGrass) mesh.visible = grassVisible;
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      group.add(mesh);
    }
  }
}

export class OpenWorldView {
  readonly root = new THREE.Group();
  readonly collisions = new CollisionGrid();
  private resources = new Set<{ dispose(): void }>();
  private tiles = new Map<string, TileView>();
  private worker: Worker | null = null;
  private busy = false;
  private disposed = false;
  private generation = 0;
  private tileStarted = 0;
  lastTileMs: number | undefined;
  private shapes: Record<Shape, THREE.BufferGeometry>;
  private materials: Record<string, Material>;
  private sky: THREE.Mesh;
  private water: THREE.Mesh;
  private weatherParticles: THREE.Points;
  private clouds: THREE.InstancedMesh | null = null;
  private weatherPositions: Float32Array;
  private weatherLevel = 0;
  private elapsed = 0;
  private weather: "auto" | "clear" | "rain" | "snow" = "auto";
  private skyColors: THREE.Color[] = [new THREE.Color(0x8dbbd8), new THREE.Color(0x273653), new THREE.Color(0x8294a6)];
  private tempColor = new THREE.Color();
  private sun: THREE.DirectionalLight;
  private hemi: THREE.HemisphereLight;
  private ambientScale = 1;
  private shadowsEnabled = true;
  private natureModels = new Set<Shape>();

  constructor(private scene: THREE.Scene, private balanced: boolean, natureAssets?: ReadonlyMap<string, THREE.Mesh>,
    private cityBuildingModel?: THREE.Object3D) {
    this.shadowsEnabled = balanced;
    const own = <T extends { dispose(): void }>(v: T): T => { this.resources.add(v); return v; };
    const grass = new THREE.BufferGeometry();
    const gp: number[] = [];
    for (let i = 0; i < 7; i++) {
      const a = i * 2.399, x = Math.sin(a) * 0.17, z = Math.cos(a) * 0.17;
      const h = 0.35 + hash(i, 3) * 0.38;
      gp.push(x - 0.045, 0, z, x + 0.045, 0, z, x * 2.5, h, z * 2.5);
    }
    grass.setAttribute("position", new THREE.Float32BufferAttribute(gp, 3));
    grass.computeVertexNormals();
    const roof = new THREE.BufferGeometry();
    roof.setAttribute("position", new THREE.Float32BufferAttribute([
      -0.5,-0.5,-0.5, 0,-0.5,-0.5, 0,0.5,-0.5, -0.5,-0.5,-0.5, 0,0.5,-0.5, -0.5,-0.5,0.5,
      -0.5,-0.5,0.5, 0,0.5,-0.5, 0,0.5,0.5, 0.5,-0.5,-0.5, 0.5,-0.5,0.5, 0,0.5,-0.5,
      0,0.5,-0.5, 0.5,-0.5,0.5, 0,0.5,0.5, -0.5,-0.5,0.5, 0,0.5,0.5, 0.5,-0.5,0.5,
      -0.5,-0.5,-0.5, 0.5,-0.5,-0.5, 0,0.5,-0.5,
    ], 3));
    roof.computeVertexNormals();
    this.shapes = {
      box: own(new THREE.BoxGeometry(1, 1, 1)),
      cylinder: own(new THREE.CylinderGeometry(0.5, 0.5, 1, 8)),
      cone: own(new THREE.ConeGeometry(0.5, 1, 8)),
      crown: own(new THREE.IcosahedronGeometry(0.5, 1)),
      grass: own(grass),
      roof: own(roof),
      pineModel: own(new THREE.ConeGeometry(0.5, 1, 8)),
      sakuraModel: own(new THREE.IcosahedronGeometry(0.5, 1)),
      grassModel: own(new THREE.BufferGeometry()),
      pineLod: own(new THREE.BufferGeometry()),
      sakuraLod: own(new THREE.BufferGeometry()),
    };
    const terrainTex = own(grainTexture(231, 33));
    const asphaltTex = own(grainTexture(150, 11));
    const facade = own(facadeTexture()), emission = own(facadeTexture(true));
    const fieldTex = own(canvasTexture(128, 128, ctx => {
      ctx.fillStyle = "#d3d3d3"; ctx.fillRect(0, 0, 128, 128);
      for (let i = 0; i < 32; i++) {
        ctx.fillStyle = i % 2 ? "#e8e8e8" : "#b0b0b0";
        ctx.fillRect(i * 4, 0, 2, 128);
      }
    }));
    const paving = own(canvasTexture(256, 256, ctx => {
      ctx.fillStyle = "#aaa9a2"; ctx.fillRect(0, 0, 256, 256);
      for (let y = 0; y < 12; y++) for (let x = 0; x < 12; x++) {
        const shade = 166 + Math.floor(hash(x, y, 42) * 17);
        ctx.fillStyle = "rgb(" + shade + "," + shade + "," + (shade - 4) + ")";
        ctx.fillRect(x * 21.333 + 1, y * 21.333 + 1, 19.5, 19.5);
      }
    }));
    const shops: [string, string, string][] = [
      ["星川", "HOSHIKAWA", "#17384a"], ["珈琲", "COFFEE", "#673c29"],
      ["市場", "MARKET", "#276252"], ["整備", "GARAGE", "#743833"], ["食堂", "DINING", "#62456b"],
    ];
    this.materials = {
      solid: own(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86, side: THREE.DoubleSide })),
      metal: own(new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.58, roughness: 0.36 })),
      glow: own(new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffd09a, emissiveIntensity: 0.65, roughness: 0.5 })),
      facade: own(new THREE.MeshStandardMaterial({ color: 0xffffff, map: facade, emissive: 0xffdfa6, emissiveMap: emission, emissiveIntensity: 0.28, roughness: 0.68 })),
      facadeGlass: own(new THREE.MeshStandardMaterial({ color: 0xffffff, map: own(facadeTexture(false, 1)), emissive: 0xffdfa6, emissiveMap: emission, emissiveIntensity: 0.22, metalness: 0.22, roughness: 0.35 })),
      facadeConcrete: own(new THREE.MeshStandardMaterial({ color: 0xffffff, map: own(facadeTexture(false, 2)), emissive: 0xffdfa6, emissiveMap: emission, emissiveIntensity: 0.18, roughness: 0.84 })),
      paving: own(new THREE.MeshStandardMaterial({ color: 0xffffff, map: paving, roughness: 0.94 })),
      terrain: own(new THREE.MeshStandardMaterial({ vertexColors: true, map: terrainTex, roughness: 1, side: THREE.DoubleSide })),
      road: own(new THREE.MeshStandardMaterial({ color: 0x777e82, map: asphaltTex, roughness: 0.68, metalness: 0.18, side: THREE.DoubleSide })),
      shoulder: own(new THREE.MeshStandardMaterial({ color: 0x98968a, roughness: 0.94, side: THREE.DoubleSide })),
      white: own(new THREE.MeshStandardMaterial({ color: 0xf2eee0, roughness: 0.8, side: THREE.DoubleSide })),
      yellow: own(new THREE.MeshStandardMaterial({ color: 0xf4bf4d, roughness: 0.8, side: THREE.DoubleSide })),
      field: own(new THREE.MeshStandardMaterial({ color: 0xffffff, map: fieldTex, roughness: 0.93, side: THREE.DoubleSide })),
      fieldColor: own(new THREE.MeshStandardMaterial({ color: 0xffffff, map: fieldTex, vertexColors: true, roughness: 0.93, side: THREE.DoubleSide })),
      sign: own(new THREE.MeshStandardMaterial({ map: own(canvasTexture(256, 128, ctx => {
        ctx.fillStyle = "#17384a"; ctx.fillRect(0, 0, 256, 128);
        ctx.strokeStyle = "#e2efec"; ctx.lineWidth = 4; ctx.strokeRect(5, 5, 246, 118);
        ctx.textAlign = "center"; ctx.fillStyle = "#f4f2df";
        ctx.font = "bold 42px sans-serif"; ctx.fillText("星川", 128, 57);
        ctx.font = "bold 19px sans-serif"; ctx.fillText("HOSHIKAWA", 128, 89);
      })), emissive: 0x183447, emissiveIntensity: 0.45, roughness: 0.6 })),
      foliage: own(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, side: THREE.DoubleSide })),
    };
    shops.forEach(([jp, en, bg], i) => {
      this.materials["shop" + i] = own(new THREE.MeshStandardMaterial({
        map: own(shopTexture(jp, en, bg)), emissive: 0x322b22, emissiveIntensity: 0.38, roughness: 0.68,
      }));
    });
    if (natureAssets) {
      const templates: [Shape, string, number][] = [
        ["pineModel", "tree_spruce_03", 9],
        ["sakuraModel", "tree_sakura_03", 7.5],
        ["grassModel", "grass_meadow_01", 0.65],
      ];
      for (const [shape, name, height] of templates) {
        const source = natureAssets.get(name);
        if (!source) continue;
        source.updateWorldMatrix(true, false);
        const g = source.geometry.clone().applyMatrix4(source.matrixWorld);
        g.computeBoundingBox();
        const b = g.boundingBox!, size = b.getSize(new THREE.Vector3()), center = b.getCenter(new THREE.Vector3());
        if (size.y < 0.00001) { g.dispose(); continue; }
        g.translate(-center.x, -b.min.y, -center.z);
        g.scale(height / size.y, height / size.y, height / size.y);
        this.shapes[shape] = own(g);
        const mats = Array.isArray(source.material) ? source.material : [source.material];
        const copies = mats.map(m => own(m.clone()));
        this.materials[shape] = copies.length === 1 ? copies[0] : copies;
        this.natureModels.add(shape);
        if (shape === "pineModel" || shape === "sakuraModel") {
          const lod = shape === "pineModel" ? "pineLod" : "sakuraLod";
          this.shapes[lod] = own(clusteredTree(g));
          this.materials[lod] = this.materials[shape];
        }
      }
    }
    this.sun = new THREE.DirectionalLight(0xffedce, 3);
    this.sun.name = "open-world-sun";
    this.sun.castShadow = balanced;
    this.sun.shadow.mapSize.set(2048, 2048);
    Object.assign(this.sun.shadow.camera, { left: -145, right: 145, top: 145, bottom: -145, near: 1, far: 650 });
    this.sun.shadow.camera.updateProjectionMatrix();
    this.sun.shadow.bias = -0.00015;
    this.sun.shadow.normalBias = 0.045;
    this.sun.shadow.radius = 4;
    this.hemi = new THREE.HemisphereLight(0xc7e8ff, 0x62734c, 1.65);
    this.root.add(this.sun, this.sun.target, this.hemi);
    const skyGeometry = own(new THREE.SphereGeometry(1100, 32, 20));
    const skyColors = new Float32Array(skyGeometry.attributes.position.count * 3);
    const top = new THREE.Color(0x4e92c6), horizon = new THREE.Color(0xc7deea), below = new THREE.Color(0xb1c4c9);
    const p = skyGeometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i) / 1100;
      const c = y >= 0 ? horizon.clone().lerp(top, Math.min(1, y * 1.9)) : horizon.clone().lerp(below, Math.min(1, -y * 2));
      skyColors.set([c.r, c.g, c.b], i * 3);
    }
    skyGeometry.setAttribute("color", new THREE.BufferAttribute(skyColors, 3));
    this.sky = new THREE.Mesh(skyGeometry, own(new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false })));
    this.sky.renderOrder = -10;
    this.root.add(this.sky);
    const waterTex = own(grainTexture(220, 881));
    waterTex.repeat.set(110, 110);
    this.water = new THREE.Mesh(own(new THREE.PlaneGeometry(7000, 7000)), own(new THREE.MeshStandardMaterial({
      color: 0x398a9d, map: waterTex, roughness: 0.19, metalness: 0.42,
    })));
    this.water.rotation.x = -Math.PI / 2;
    this.water.position.y = 0;
    this.water.receiveShadow = true;
    this.water.userData.reflective = true;
    this.root.add(this.water);
    this.weatherPositions = new Float32Array(700 * 3);
    for (let i = 0; i < 700; i++) {
      this.weatherPositions[i * 3] = (hash(i, 1) - 0.5) * 65;
      this.weatherPositions[i * 3 + 1] = hash(i, 2) * 35;
      this.weatherPositions[i * 3 + 2] = (hash(i, 3) - 0.5) * 65;
    }
    const weatherGeometry = own(new THREE.BufferGeometry());
    weatherGeometry.setAttribute("position", new THREE.BufferAttribute(this.weatherPositions, 3));
    this.weatherParticles = new THREE.Points(weatherGeometry, own(new THREE.PointsMaterial({ color: 0xe2efff, size: 0.075, transparent: true, opacity: 0, depthWrite: false })));
    this.weatherParticles.frustumCulled = false;
    this.root.add(this.weatherParticles);
    this.makeHorizon(own);
    this.makeRoads(own);
    for (let z = 0; z < TILE_COUNT; z++) for (let x = 0; x < TILE_COUNT; x++) {
      const data = generateTile(x, z, "low");
      for (const p of data.placements) this.collisions.add(p);
      const low = this.makeTile(data);
      this.root.add(low);
      this.tiles.set(x + "," + z, { low, generation: 0, lastNear: 0 });
    }
    try {
      this.worker = new Worker(new URL("./tile-worker.ts", import.meta.url), { type: "module" });
      this.worker.onmessage = (e: MessageEvent<{ tile: TileData; generation: number }>) => {
        this.busy = false;
        this.lastTileMs = performance.now() - this.tileStarted;
        if (this.disposed) return;
        const { tile, generation } = e.data;
        const view = this.tiles.get(tile.x + "," + tile.z);
        if (!view || view.generation !== generation || this.elapsed - view.lastNear > 3) return;
        if (view.high) this.removeTile(view.high);
        view.high = this.makeTile(tile); view.low.visible = false;
        this.root.add(view.high);
      };
      this.worker.onerror = () => { this.worker?.terminate(); this.worker = null; this.busy = false; };
    } catch { this.worker = null; }
    this.scene.add(this.root);
  }

  private makeHorizon(own: <T extends { dispose(): void }>(v: T) => T): void {
    // A distant volcanic peak gives the north a recognizable skyline.
    const g = new THREE.PlaneGeometry(620, 540, 48, 42);
    g.rotateX(-Math.PI / 2);
    const p = g.attributes.position, colors = new Float32Array(p.count * 3);
    const rock = new THREE.Color(0x68736c), snow = new THREE.Color(0xe2e9e8);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      const r = Math.sqrt((x / 310) ** 2 + (z / 270) ** 2);
      const ridge = 0.9 + hash(Math.round(x / 12), Math.round(z / 12), 87) * 0.12;
      const h = Math.max(0, 1 - r) ** 1.15 * 255 * ridge - 7;
      p.setY(i, h);
      const c = rock.clone().lerp(snow, clamp((h - 135) / 40, 0, 1));
      colors.set([c.r, c.g, c.b], i * 3);
    }
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3)); g.computeVertexNormals();
    const peak = new THREE.Mesh(own(g), own(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 })));
    peak.position.set(40, 0, -920);
    this.root.add(peak);
    const cloudTexture = own(canvasTexture(256, 128, ctx => {
      for (let i = 0; i < 28; i++) {
        const x = 20 + hash(i, 21) * 216, y = 46 + hash(i, 22) * 33;
        const radius = 12 + hash(i, 23) * 35;
        const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
        gradient.addColorStop(0, "rgba(255,255,255,.42)");
        gradient.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = gradient; ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
      }
    }));
    const clouds = new THREE.InstancedMesh(
      own(new THREE.PlaneGeometry(1, 1)),
      own(new THREE.MeshBasicMaterial({ map: cloudTexture, color: 0xf7f9f7, transparent: true, opacity: 0.7, depthWrite: false, side: THREE.DoubleSide })),
      45,
    );
    const o = new THREE.Object3D();
    for (let i = 0; i < 45; i++) {
      const cluster = Math.floor(i / 3), part = i % 3;
      o.position.set((hash(cluster, 12) - 0.5) * 2400 + part * 40, 150 + hash(cluster, 13) * 180,
        (hash(cluster, 14) - 0.5) * 2400);
      o.scale.set(100 + hash(i, 4) * 105, 25 + hash(i, 5) * 19, 1);
      o.updateMatrix(); clouds.setMatrixAt(i, o.matrix);
    }
    this.clouds = clouds;
    this.root.add(clouds);
  }

  private makeRoads(own: <T extends { dispose(): void }>(v: T) => T): void {
    const batches = new Map<string, QuadBatch>();
    const batch = (tile: string, mat: string) => {
      const key = tile + ":" + mat;
      if (!batches.has(key)) batches.set(key, quadBatch());
      return batches.get(key)!;
    };
    const roadside = new Instances();
    const edgePoint = (p: RoadSample, offset: number, y: number): number[] =>
      [p.x + p.dz * offset, p.y + y, p.z - p.dx * offset];
    const strip = (b: QuadBatch, a: RoadSample, c: RoadSample, left: number, right: number, y: number, scale: number) => {
      quad(b, edgePoint(a, left, y), edgePoint(c, left, y), edgePoint(a, right, y), edgePoint(c, right, y),
        Math.max(0.1, (c.distance - a.distance) / scale), Math.max(0.1, (right - left) / scale));
    };
    const junctionRadius = new Map<string, number>();
    for (const r of worldModel.roads) {
      for (const n of [r.edge.from, r.edge.to]) junctionRadius.set(n, Math.max(junctionRadius.get(n) ?? 0, r.edge.width / 2 + 1.4));
    }
    for (const road of worldModel.roads) {
      const half = road.edge.width / 2;
      for (let i = 0; i < road.samples.length - 1; i++) {
        const a = road.samples[i], b = road.samples[i + 1];
        const [tx, tz] = tileAt((a.x + b.x) / 2, (a.z + b.z) / 2), key = tx + "," + tz;
        strip(batch(key, "shoulder"), a, b, -half - 1.25, half + 1.25, 0.055, 5);
        strip(batch(key, "road"), a, b, -half, half, 0.15, 3);
        const clear = a.distance > (junctionRadius.get(road.edge.from) ?? 8) + 2 &&
          road.length - b.distance > (junctionRadius.get(road.edge.to) ?? 8) + 2;
        if (clear) {
          strip(batch(key, "white"), a, b, -half + 0.25, -half + 0.43, 0.185, 1);
          strip(batch(key, "white"), a, b, half - 0.43, half - 0.25, 0.185, 1);
          if (Math.floor(a.distance / 5) % 2 === 0) {
            strip(batch(key, "yellow"), a, b, -0.11, 0.11, 0.19, 1);
            if (road.edge.lanes === 4) for (const s of [-1, 1])
              strip(batch(key, "white"), a, b, s * half / 2 - 0.09, s * half / 2 + 0.09, 0.19, 1);
          }
        }
        if (clear && (road.edge.roadClass === "mountain" || road.edge.roadClass === "coast") && i % 2 === 0) {
          const c = road.samples[Math.min(i + 2, road.samples.length - 1)];
          for (const s of [-1, 1]) {
            const offset = s * (half + 0.9);
            const aa = edgePoint(a, offset, 0.75), bb = edgePoint(c, offset, 0.75);
            roadside.beam("metal", new THREE.Vector3(...aa), new THREE.Vector3(...bb), 0.18, 0xa8b2ae);
            roadside.add("box", "metal", aa[0], aa[1] - 0.38, aa[2], 0.13, 0.8, 0.13, 0x8c9999);
          }
        }
      }
      if (road.edge.roadClass === "city" && road.length > 40) {
        for (const atEnd of [false, true]) {
          const endpoint = atEnd ? road.edge.to : road.edge.from;
          const radius = junctionRadius.get(endpoint) ?? 8;
          const d0 = atEnd ? road.length - radius - 4.5 : radius + 1.5;
          const d1 = d0 + 3;
          const a = { ...roadPoint(road, d0), distance: d0 }, b = { ...roadPoint(road, d1), distance: d1 };
          const [tx, tz] = tileAt(a.x, a.z), key = tx + "," + tz;
          for (let lateral = -half + 0.7; lateral < half - 0.6; lateral += 1.15)
            strip(batch(key, "white"), a, b, lateral, Math.min(lateral + 0.55, half - 0.3), 0.195, 1);
          const approach = roadPoint(road, atEnd ? road.length - radius - 7 : radius + 7);
          const dir = atEnd ? 1 : -1, dx = approach.dx * dir, dz = approach.dz * dir;
          const yaw = Math.atan2(dx, dz), sideX = dz, sideZ = -dx;
          const x = approach.x + sideX * (half + 1.1), z = approach.z + sideZ * (half + 1.1);
          roadside.add("cylinder", "metal", x, approach.y + 2.8, z, 0.19, 5.6, 0.19, 0x66716e);
          const arm = new THREE.Vector3(x - sideX * 1.3, approach.y + 5.4, z - sideZ * 1.3);
          roadside.beam("metal", new THREE.Vector3(x, approach.y + 5.4, z), arm, 0.14, 0x76827d);
          roadside.add("box", "solid", arm.x, arm.y - 0.2, arm.z, 1.25, 0.42, 0.3, 0x283734, yaw);
          for (let lens = 0; lens < 3; lens++) {
            const offset = (lens - 1) * 0.36;
            roadside.add("crown", lens === 0 ? "glow" : "solid", arm.x + sideX * offset - dx * 0.16,
              arm.y - 0.2, arm.z + sideZ * offset - dz * 0.16, 0.24, 0.24, 0.14,
              lens === 0 ? 0x60db87 : lens === 1 ? 0x886d3a : 0x71463a, yaw);
          }
        }
      }
    }
    for (const [key, b] of batches) {
      if (!b.indices.length) continue;
      const mat = key.split(":")[1];
      const mesh = new THREE.Mesh(own(geometry(b)), this.materials[mat]);
      mesh.userData.reflective = mat === "road";
      mesh.receiveShadow = true; this.root.add(mesh);
    }
    const disc = own(new THREE.CylinderGeometry(1, 1, 0.025, 20));
    const junctions = new THREE.InstancedMesh(disc, this.materials.road, junctionRadius.size);
    const o = new THREE.Object3D();
    let i = 0;
    for (const [id, radius] of junctionRadius) {
      const n = worldModel.nodes.get(id)!;
      o.position.set(n[0], n[1] + 0.175, n[2]); o.scale.set(radius, 1, radius);
      o.updateMatrix(); junctions.setMatrixAt(i++, o.matrix);
    }
    junctions.instanceMatrix.needsUpdate = true; junctions.receiveShadow = true;
    junctions.userData.reflective = true;
    this.root.add(junctions);
    const rails = new THREE.Group();
    roadside.finish(rails, this.shapes, this.materials, false);
    this.root.add(rails);
  }

  private makeTile(data: TileData): THREE.Group {
    const group = new THREE.Group();
    const n = data.resolution, positions = Array.from(data.positions), colors = Array.from(data.colors);
    const uv: number[] = [], indices: number[] = [];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = (j * n + i) * 3;
      uv.push(positions[k] / 10, positions[k + 2] / 10);
      if (i < n - 1 && j < n - 1) {
        const a = j * n + i;
        indices.push(a, a + n, a + 1, a + 1, a + n, a + n + 1);
      }
    }
    // Skirts hide the small height differences between adjacent detail levels.
    const border: number[] = [];
    for (let i = 0; i < n; i++) border.push(i);
    for (let j = 1; j < n; j++) border.push(j * n + n - 1);
    for (let i = n - 2; i >= 0; i--) border.push((n - 1) * n + i);
    for (let j = n - 2; j > 0; j--) border.push(j * n);
    const start = positions.length / 3;
    for (const i of border) {
      positions.push(data.positions[i * 3], data.positions[i * 3 + 1] - 5, data.positions[i * 3 + 2]);
      colors.push(data.colors[i * 3], data.colors[i * 3 + 1], data.colors[i * 3 + 2]);
      uv.push(data.positions[i * 3] / 10, data.positions[i * 3 + 2] / 10);
    }
    for (let j = 0; j < border.length; j++) {
      const k = (j + 1) % border.length;
      indices.push(border[j], start + j, border[k], border[k], start + j, start + k);
    }
    const ground = new THREE.BufferGeometry();
    ground.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    ground.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    ground.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    ground.setIndex(indices); ground.computeVertexNormals(); ground.computeBoundingSphere();
    const terrain = new THREE.Mesh(ground, this.materials.terrain);
    terrain.receiveShadow = true; group.add(terrain);
    const instances = new Instances(), fields = quadBatch(), fieldColors: number[] = [];
    const add = (shape: Shape, mat: string, p: Placement, x: number, y: number, z: number,
      sx: number, sy: number, sz: number, color: number) => {
      const c = Math.cos(p.yaw), s = Math.sin(p.yaw);
      instances.add(shape, mat, p.x + x * c + z * s, p.y + y, p.z - x * s + z * c, sx, sy, sz, color, p.yaw);
    };
    const detailedCityBlocks: Placement[] = [];
    for (const p of data.placements) {
      const part = (shape: Shape, mat: string, x: number, y: number, z: number, sx: number, sy: number, sz: number, color: number) =>
        add(shape, mat, p, x, y, z, sx, sy, sz, color);
      switch (p.kind) {
        case "building": {
          const style = hash(Math.floor(p.x), Math.floor(p.z), 60);
          const facade = p.sy > 32 ? "facadeGlass" : style < 0.5 ? "facadeConcrete" : "facade";
          part("box", "solid", 0, 0.23, 0, p.sx + 1.2, 0.5, p.sz + 1.2, 0x999a91);
          part("box", facade, 0, p.sy / 2 + 0.45, 0, p.sx, p.sy, p.sz, p.color);
          part("box", "solid", 0, p.sy + 0.55, 0, p.sx + 0.35, 0.55, p.sz + 0.35, 0x596267);
          part("box", "metal", 1, p.sy + 1.4, 1, p.sx * 0.29, 1.35, p.sz * 0.23, 0x7d8888);
          part("box", "solid", 0, 1.7, 0, p.sx + 0.14, 2.6, p.sz + 0.14, 0x3c5054);
          const shop = "shop" + Math.floor(style * 5);
          for (const s of [-1, 1]) {
            part("box", shop, 0, 3.3, s * (p.sz / 2 + 0.16), Math.min(5.2, p.sx * 0.7), 1.35, 0.24, 0xffffff);
            part("box", "solid", 0, 2.55, s * (p.sz / 2 + 0.45), p.sx * 0.86, 0.15, 0.9, 0x778a80);
          }
          if (p.sy > 30) {
            part("box", "metal", 0, p.sy + 2, 0, p.sx * 0.5, 2.4, p.sz * 0.46, 0x707b7d);
            for (const s of [-1, 1])
              part("box", "solid", s * (p.sx / 2 - 0.3), p.sy / 2 + 0.45, 0, 0.28, p.sy, p.sz + 0.25, 0xa3aaa6);
          }
          break;
        }
        case "cityBlock": {
          if (data.detail === "high" && this.cityBuildingModel) {
            detailedCityBlocks.push(p);
            break;
          }
          const facade = hash(Math.floor(p.x), Math.floor(p.z), 60) > 0.5 ? "facadeConcrete" : "facade";
          part("box", "solid", 0, 0.24, 0, p.sx + 1, 0.48, p.sz + 1, 0x999a91);
          part("box", facade, 0, p.sy / 2 + 0.45, 0, p.sx, p.sy, p.sz, p.color);
          part("box", "metal", 0, p.sy + 0.7, 0, p.sx * 0.88, 0.55, p.sz * 0.9, 0x596267);
          break;
        }
        case "plaza":
          part("box", "paving", 0, 0.02, 0, p.sx, 0.12, p.sz, p.color);
          break;
        case "farmhouse":
          part("box", "solid", 0, 0.2, 0, 11, 0.5, 14, 0x777970);
          part("box", "solid", 0, 2.8, 0, p.sx, 5, p.sz, p.color);
          part("roof", "solid", 0, 6.25, 0, p.sx + 1.8, 3.1, p.sz + 1.8, 0x40545d);
          part("box", "solid", 0, 7.85, 0, 0.28, 0.24, p.sz + 2, 0x62717a);
          for (const s of [-1, 1]) {
            part("box", "solid", 0, 2.15, s * (p.sz / 2 + 0.05), p.sx * 0.85, 2.5, 0.15, 0x615342);
            for (let x = -3.5; x <= 3.5; x += 1.15)
              part("box", "solid", x, 2.2, s * (p.sz / 2 + 0.15), 0.13, 2.7, 0.15, 0xb49b70);
          }
          break;
        case "streetTree":
          part("box", "solid", 0, 0.23, 0, 2.3, 0.46, 2.3, 0x73776a);
          part("cylinder", "solid", 0, 1.65, 0, 0.23, 2.9, 0.23, 0x66533b);
          part("crown", "foliage", 0, 3.3, 0, 3.3, 3.1, 3.3, p.color);
          break;
        case "bridge":
          for (const s of [-1, 1]) {
            part("box", "metal", s * 9, 3.25, 0, 0.5, 6.5, 1.2, 0x70817e);
            part("box", "solid", s * 9, 0.25, 0, 1.5, 0.5, 2, 0x92968a);
            for (let step = 0; step < 13; step++)
              part("box", "solid", s * 9, 0.25 + step * 0.48, -5.8 + step * 0.88, 1.9, 0.25, 1.05, 0x92998f);
          }
          part("box", "metal", 0, 6.4, 0, 19, 0.5, 2.3, 0x778483);
          for (const s of [-1, 1]) {
            part("box", "metal", 0, 7.5, s * 1.05, 19, 0.12, 0.12, 0x9aa7a2);
            for (let x = -9; x <= 9; x += 1.5)
              part("box", "metal", x, 7, s * 1.05, 0.09, 1.15, 0.09, 0x8a9691);
          }
          part("box", "sign", 0, 6.35, -1.3, 5.5, 1.2, 0.22, 0xffffff);
          break;
        case "pine": {
          const s = p.sx;
          if (data.detail === "high" && this.natureModels.has("pineModel")) {
            const close = (worldModel.nearestRoad(p.x, p.z)?.distance ?? 99) < 15 && hash(Math.floor(p.x), Math.floor(p.z)) < 0.4;
            const shape = close ? "pineModel" : "pineLod";
            part(shape, shape, 0, -0.2, 0, s, s, s, 0xffffff);
            break;
          }
          part("cylinder", "solid", 0, 2.2 * s, 0, 0.53 * s, 4.4 * s, 0.53 * s, 0x68513b);
          part("cone", "foliage", 0, 5.0 * s, 0, 5.1 * s, 7.2 * s, 5.1 * s, p.color);
          part("cone", "foliage", 0, 7.5 * s, 0, 3.6 * s, 5.5 * s, 3.6 * s, 0x557e44);
          break;
        }
        case "sakura": {
          const s = p.sx;
          if (data.detail === "high" && this.natureModels.has("sakuraModel")) {
            const close = (worldModel.nearestRoad(p.x, p.z)?.distance ?? 99) < 15 && hash(Math.floor(p.x), Math.floor(p.z)) < 0.4;
            const shape = close ? "sakuraModel" : "sakuraLod";
            part(shape, shape, 0, -0.2, 0, s, s, s, 0xffffff);
            break;
          }
          part("cylinder", "solid", 0, 2.5 * s, 0, 0.62 * s, 5 * s, 0.62 * s, 0x624b40);
          part("crown", "foliage", 0, 5.7 * s, 0, 5.5 * s, 3.7 * s, 5.5 * s, p.color);
          part("crown", "foliage", -2 * s, 5.2 * s, 0.6 * s, 3.8 * s, 3 * s, 3.8 * s, 0xd994aa);
          part("crown", "foliage", 1.9 * s, 5.7 * s, -0.6 * s, 3.8 * s, 3 * s, 3.8 * s, 0xf5c2cd);
          break;
        }
        case "grass":
          if (this.natureModels.has("grassModel") && hash(Math.floor(p.x), Math.floor(p.z), 44) < 0.3)
            part("grassModel", "grassModel", 0, 0, 0, p.sx, p.sy, p.sz, 0xffffff);
          else part("grass", "foliage", 0, 0, 0, p.sx, p.sy, p.sz, p.color);
          break;
        case "rock":
          part("crown", "solid", 0, 0.25, 0, p.sx * 2, p.sy * 1.5, p.sz * 2, p.color);
          break;
        case "lamp":
          part("cylinder", "metal", 0, 3.2, 0, 0.19, 6.4, 0.19, 0x687579);
          part("box", "metal", 0.75, 6.35, 0, 1.7, 0.14, 0.16, 0x687579);
          part("box", "glow", 1.46, 6.25, 0, 0.62, 0.15, 0.32, 0xffe4ab);
          break;
        case "field": {
          const divisions = 5;
          const color = new THREE.Color(p.color);
          for (let j = 0; j < divisions; j++) for (let i = 0; i < divisions; i++) {
            const n = fields.positions.length / 3;
            for (const [di, dj] of [[0, 0], [0, 1], [1, 0], [1, 1]]) {
              const u = (i + di) / divisions, v = (j + dj) / divisions;
              const x = p.x + (u - 0.5) * p.sx, z = p.z + (v - 0.5) * p.sz;
              fields.positions.push(x, worldModel.height(x, z) + 0.09, z);
              fields.uvs.push(u, v);
              fieldColors.push(color.r, color.g, color.b);
            }
            fields.indices.push(n, n + 1, n + 2, n + 2, n + 1, n + 3);
          }
          break;
        }
        case "torii":
          for (const s of [-1, 1]) {
            part("cylinder", "solid", s * 8, 0.35, 0, 1.6, 0.7, 1.6, 0x42443d);
            part("cylinder", "solid", s * 8, 4.4, 0, 0.92, 8.1, 0.92, 0xb94329);
          }
          part("box", "solid", 0, 6.8, 0, 20, 0.55, 0.7, 0xc34b2e);
          part("box", "solid", 0, 8.6, 0, 22, 0.8, 0.95, 0xc34b2e);
          part("box", "solid", 0, 9.1, 0, 23, 0.32, 1.08, 0x343d39);
          part("box", "solid", 0, 7.6, 0, 0.62, 1.5, 0.68, 0xa8422b);
          break;
        case "lighthouse":
          part("cylinder", "solid", 0, 0.4, 0, 8, 0.8, 8, 0x888c82);
          for (let i = 0; i < 5; i++) part("cylinder", "solid", 0, 2.5 + i * 3.4, 0, 5.4 - i * 0.32, 3.4, 5.4 - i * 0.32, i % 2 ? 0xc7553e : 0xe4dfce);
          part("cylinder", "metal", 0, 18.9, 0, 6.2, 0.4, 6.2, 0x6d7777);
          part("cylinder", "glow", 0, 20.2, 0, 3.4, 2.4, 3.4, 0xffe2a0);
          part("cone", "solid", 0, 22, 0, 5.2, 1.6, 5.2, 0xa44234);
          break;
        case "tower": {
          part("box", "solid", 0, 0.16, 0, 20, 0.4, 20, 0x9c9b8d);
          const local = (x: number, y: number, z: number) => new THREE.Vector3(p.x + x, p.y + y, p.z + z);
          for (let level = 0; level < 5; level++) {
            const y0 = level * 8 + 0.4, y1 = (level + 1) * 8 + 0.4;
            const r0 = 8 - level * 1.22, r1 = 8 - (level + 1) * 1.22;
            for (let s = 0; s < 4; s++) {
              const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
              const a = corners[s], b = corners[(s + 1) % 4];
              instances.beam("solid", local(a[0] * r0, y0, a[1] * r0), local(a[0] * r1, y1, a[1] * r1), 0.48, 0xd95b39);
              instances.beam("solid", local(a[0] * r0, y0, a[1] * r0), local(b[0] * r1, y1, b[1] * r1), 0.2, 0xce603e);
            }
          }
          part("box", "solid", 0, 33, 0, 7, 2.5, 7, 0xe4dfc9);
          part("cylinder", "solid", 0, 46, 0, 0.7, 13, 0.7, 0xd95b39);
          part("crown", "glow", 0, 52.5, 0, 1.0, 1.0, 1.0, 0xff6845);
          break;
        }
      }
    }
    instances.finish(group, this.shapes, this.materials, this.shadowsEnabled, this.balanced);
    if (this.cityBuildingModel) addCityBuildingInstances(group, this.cityBuildingModel, detailedCityBlocks, this.shadowsEnabled);
    if (fields.indices.length) {
      const g = geometry(fields);
      g.setAttribute("color", new THREE.Float32BufferAttribute(fieldColors, 3));
      const mesh = new THREE.Mesh(g, this.materials.fieldColor);
      mesh.receiveShadow = true; group.add(mesh);
    }
    return group;
  }

  private removeTile(group: THREE.Group): void {
    group.removeFromParent();
    group.traverse(o => {
      if (o instanceof THREE.InstancedMesh) {
        o.dispose();
        if (o.userData.cityAssetGeometry) o.geometry.dispose();
      }
      else if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
  }

  setWeather(weather: "auto" | "clear" | "rain" | "snow"): void { this.weather = weather; }

  setBalanced(balanced: boolean): void {
    this.balanced = balanced;
    this.root.traverse(o => { if (o.userData.worldGrass) o.visible = balanced; });
  }

  setLighting(ambient: number, shadows: boolean): void {
    this.ambientScale = ambient;
    if (this.shadowsEnabled === shadows) return;
    this.shadowsEnabled = shadows;
    this.sun.castShadow = shadows;
    this.root.traverse(o => {
      if (!(o instanceof THREE.InstancedMesh)) return;
      if (o.userData.worldShadow !== undefined) o.castShadow = shadows && o.userData.worldShadow;
      if (o.userData.worldGrass) o.visible = this.balanced;
    });
  }

  update(delta: number, position: THREE.Vector3, camera: THREE.Camera): void {
    if (this.disposed) return;
    this.elapsed += Math.min(delta, 0.1);
    const [tx, tz] = tileAt(position.x, position.z);
    let next: { x: number; z: number; view: TileView; distance: number } | undefined;
    for (let z = 0; z < TILE_COUNT; z++) for (let x = 0; x < TILE_COUNT; x++) {
      const view = this.tiles.get(x + "," + z)!;
      const near = Math.max(Math.abs(x - tx), Math.abs(z - tz)) <= (this.balanced ? 1 : 0);
      if (near) {
        view.lastNear = this.elapsed;
        const d = Math.hypot(x - tx, z - tz);
        if (!view.high && (!next || d < next.distance)) next = { x, z, view, distance: d };
      } else if (this.elapsed - view.lastNear > 3) {
        if (view.high) { this.removeTile(view.high); view.high = undefined; view.low.visible = true; }
        view.generation++;
      }
    }
    if (next && !this.busy) {
      const { x, z, view } = next;
      const generation = ++this.generation;
      view.generation = generation;
      this.busy = true;
      this.tileStarted = performance.now();
      if (this.worker) this.worker.postMessage({ x, z, generation });
      else {
        const data = generateTile(x, z, "high");
        view.high = this.makeTile(data); view.low.visible = false;
        this.root.add(view.high); this.busy = false; this.lastTileMs = performance.now() - this.tileStarted;
      }
    }
    this.sky.position.copy(camera.position);
    if (this.clouds) {
      const matrix = new THREE.Matrix4(), pos = new THREE.Vector3(), scale = new THREE.Vector3(), q = new THREE.Quaternion();
      for (let i = 0; i < this.clouds.count; i++) {
        const cluster = Math.floor(i / 3), part = i % 3;
        pos.set((hash(cluster, 12) - 0.5) * 2400 + part * 40, 150 + hash(cluster, 13) * 180,
          (hash(cluster, 14) - 0.5) * 2400);
        scale.set(100 + hash(i, 4) * 105, 25 + hash(i, 5) * 19, 1);
        camera.getWorldQuaternion(q);
        matrix.compose(pos, q, scale);
        this.clouds.setMatrixAt(i, matrix);
      }
      this.clouds.instanceMatrix.needsUpdate = true;
    }
    const day = (this.elapsed / 1200 + 0.22) % 1;
    const daylight = clamp(Math.sin(day * Math.PI * 2) * 1.5 + 0.25, 0.09, 1);
    const phase = this.elapsed % 360;
    const autoWeather = phase < 100 ? 0 : phase < 160 ? (phase - 100) / 60 : phase < 230 ? 1 : phase < 290 ? (290 - phase) / 60 : 0;
    const target = this.weather === "clear" ? 0 : this.weather === "auto" ? autoWeather : 1;
    this.weatherLevel = THREE.MathUtils.damp(this.weatherLevel, target, 0.8, delta);
    const snow = this.weather === "snow" || this.weather === "auto" && position.y > 67;
    const angle = day * Math.PI * 2;
    this.sun.position.set(position.x + Math.cos(angle) * 210, position.y + 100 + daylight * 155, position.z + 120);
    this.sun.target.position.set(position.x, position.y, position.z);
    this.sun.color.set(daylight > 0.5 ? 0xffedce : 0xffbe8a);
    this.sun.intensity = (1.1 + 2.1 * daylight) * (1 - this.weatherLevel * 0.42);
    this.hemi.intensity = (0.6 + 1.15 * daylight) * this.ambientScale;
    this.tempColor.copy(this.skyColors[1]).lerp(this.skyColors[0], daylight).lerp(this.skyColors[2], this.weatherLevel * 0.65);
    this.scene.background = this.tempColor.clone();
    if (!(this.scene.fog instanceof THREE.Fog)) this.scene.fog = new THREE.Fog(this.tempColor, 190, 1100);
    this.scene.fog.color.copy(this.tempColor);
    this.scene.fog.near = 190 - this.weatherLevel * 90;
    this.scene.fog.far = 1100 - this.weatherLevel * 420;
    (this.sky.material as THREE.MeshBasicMaterial).color.setScalar(0.56 + 0.44 * daylight);
    const road = this.materials.road as THREE.MeshStandardMaterial;
    road.roughness = 0.68 - this.weatherLevel * 0.46;
    road.metalness = 0.18 + this.weatherLevel * 0.24;
    this.weatherParticles.position.set(camera.position.x, camera.position.y - 12, camera.position.z);
    const pm = this.weatherParticles.material as THREE.PointsMaterial;
    pm.opacity = this.weatherLevel * (snow ? 0.72 : 0.36);
    pm.size = snow ? 0.18 : 0.055;
    this.weatherParticles.visible = this.weatherLevel > 0.01;
    if (this.weatherParticles.visible) {
      for (let i = 0; i < this.weatherPositions.length / 3; i++) {
        this.weatherPositions[i * 3 + 1] -= delta * (snow ? 3 : 22);
        this.weatherPositions[i * 3] += delta * (snow ? 0.7 : 2.5);
        if (this.weatherPositions[i * 3 + 1] < -15) this.weatherPositions[i * 3 + 1] = 35;
      }
      this.weatherParticles.geometry.attributes.position.needsUpdate = true;
    }
  }

  dispose(): void {
    this.disposed = true;
    this.worker?.terminate(); this.worker = null;
    this.root.removeFromParent();
    for (const view of this.tiles.values()) {
      this.removeTile(view.low);
      if (view.high) this.removeTile(view.high);
    }
    this.tiles.clear();
    this.root.traverse(o => { if (o instanceof THREE.InstancedMesh) o.dispose(); });
    this.sun.shadow.map?.dispose();
    for (const resource of this.resources) resource.dispose();
    this.resources.clear();
  }
}
