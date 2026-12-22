import * as THREE from "three";
import "./style.css";
import { Drivetrain } from "./drivetrain";
import { EngineAudio } from "./engine-audio";
import { MusicPlayer } from "./music-player";
import { cars, isCarId, opponentRoster, type CarId } from "./cars";
import { OpenWorldView } from "./world/render-world";
import { addCityBuildingInstances, addNightCitySetPieces, loadCityBuildingModel, loadNightCityAssets, type NightCityAsset } from "./world/city-assets";
import { MapDisplay } from "./world/map-display";
import { roadPoint } from "./world/navigation";
import { worldModel } from "./world/world";
import { stepRoamVehicle, type RoamState } from "./simulation/roam-vehicle";
import { TrafficSystem } from "./traffic/traffic";
import { createGameRenderer } from "./render/renderer";
import { getGltfLoader } from "./render/gltf";
import { PerformanceDisplay } from "./render/performance";
import { createLightingEnvironment } from "./render/environment-light";
import { getGraphics, subscribeGraphics, type GraphicsQuality } from "./render/graphics-settings";
import { createLightingPipeline, type LightingPipeline } from "./render/lighting-pipeline";
import { mountUi } from "./ui/app";
import { publishUi } from "./ui/state";

async function boot(): Promise<void> {
mountUi();

type TrackId = "city" | "backroads" | "moonrise";
type ScreenState = "menu" | "race" | "paused" | "finish" | "map";
type Quality = "balanced" | "performance";

// Slow travel through the world while keeping the dashboard and steering responsive.
const RACE_TRAVEL_SCALE = 0.65;

interface TrackDefinition {
  id: TrackId;
  name: string;
  shortName: string;
  kind: "city" | "country";
  points: THREE.Vector3[];
  roadWidth: number;
  laps: number;
  sky: number;
  fog: number;
}

interface Vehicle {
  root: THREE.Group;
  visual: THREE.Group;
  speed: number;
  yaw: number;
  progress: number;
  color: number;
  carId: CarId;
  finished: boolean;
}

interface TreePlacement {
  position: THREE.Vector3;
  yaw: number;
  scale: number;
  tint: THREE.Color;
}

interface NaturePlacement extends TreePlacement {
  assetName: string;
}

const trackDefinitions: Record<TrackId, TrackDefinition> = {
  city: {
    id: "city",
    name: "Night District",
    shortName: "NIGHT DISTRICT",
    kind: "city",
    points: [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(80, 0, 5),
      new THREE.Vector3(138, 0, 45),
      new THREE.Vector3(146, 0, 126),
      new THREE.Vector3(108, 0, 172),
      new THREE.Vector3(12, 0, 180),
      new THREE.Vector3(-93, 0, 170),
      new THREE.Vector3(-143, 0, 130),
      new THREE.Vector3(-151, 0, 43),
      new THREE.Vector3(-105, 0, 1),
    ],
    roadWidth: 16,
    laps: 3,
    sky: 0x101b2b,
    fog: 0x192640,
  },
  backroads: {
    id: "backroads",
    name: "Pine Ridge",
    shortName: "PINE RIDGE",
    kind: "country",
    points: [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(17, 0, 72),
      new THREE.Vector3(77, 0, 124),
      new THREE.Vector3(151, 0, 97),
      new THREE.Vector3(176, 0, 29),
      new THREE.Vector3(144, 0, -48),
      new THREE.Vector3(73, 0, -58),
      new THREE.Vector3(10, 0, -118),
      new THREE.Vector3(-72, 0, -156),
      new THREE.Vector3(-154, 0, -119),
      new THREE.Vector3(-179, 0, -48),
      new THREE.Vector3(-137, 0, 15),
      new THREE.Vector3(-63, 0, 32),
    ],
    roadWidth: 14,
    laps: 3,
    sky: 0x8ebde0,
    fog: 0xb5cbd2,
  },
  moonrise: {
    id: "moonrise",
    name: "Moonrise Valley",
    shortName: "MOONRISE VALLEY",
    kind: "country",
    points: [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(45, 0, 85),
      new THREE.Vector3(112, 0, 145),
      new THREE.Vector3(195, 0, 162),
      new THREE.Vector3(248, 0, 118),
      new THREE.Vector3(265, 0, 35),
      new THREE.Vector3(238, 0, -52),
      new THREE.Vector3(165, 0, -98),
      new THREE.Vector3(78, 0, -125),
      new THREE.Vector3(-15, 0, -142),
      new THREE.Vector3(-108, 0, -128),
      new THREE.Vector3(-182, 0, -82),
      new THREE.Vector3(-228, 0, -15),
      new THREE.Vector3(-238, 0, 68),
      new THREE.Vector3(-195, 0, 138),
      new THREE.Vector3(-118, 0, 175),
      new THREE.Vector3(-32, 0, 182),
      new THREE.Vector3(42, 0, 155),
      new THREE.Vector3(85, 0, 92),
      new THREE.Vector3(52, 0, 28),
    ],
    roadWidth: 15,
    laps: 2,
    sky: 0xffa8c5,
    fog: 0xffb5d8,
  },
};

const { canvas, renderer, backend } = await createGameRenderer(document.querySelector<HTMLCanvasElement>("#game-canvas")!);
const performanceDisplay = new URLSearchParams(location.search).get("stats") === "1" ? new PerformanceDisplay(backend) : null;
const loading = document.querySelector<HTMLDivElement>("#loading")!;
const loadingCopy = document.querySelector<HTMLSpanElement>("#loading-copy")!;
const menu = document.querySelector<HTMLElement>("#menu")!;
const hud = document.querySelector<HTMLElement>("#hud")!;
const pauseScreen = document.querySelector<HTMLElement>("#pause-screen")!;
const finishScreen = document.querySelector<HTMLElement>("#finish-screen")!;
const startButton = document.querySelector<HTMLButtonElement>("#start-button")!;
const toast = document.querySelector<HTMLDivElement>("#toast")!;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 1500);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.32;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
document.documentElement.dataset.renderer = backend;

const clock = new THREE.Timer();
clock.connect(document);
const world = new THREE.Group();
scene.add(world);
const yAxis = new THREE.Vector3(0, 1, 0);
const forwardAxis = new THREE.Vector3(0, 0, 1);
const reusableObject = new THREE.Object3D();
const tempVector = new THREE.Vector3();
const cameraLookTarget = new THREE.Vector3();
const desiredCameraPosition = new THREE.Vector3();
const keys = new Set<string>();
const statusLine = document.querySelector<HTMLDivElement>("#hud-message")!;
const speedReadout = document.querySelector<HTMLElement>("#hud-speed")!;
const rpmReadout = document.querySelector<HTMLElement>("#hud-rpm")!;
const gearReadout = document.querySelector<HTMLElement>("#hud-gear")!;
const rpmArc = document.querySelector<SVGPathElement>("#hud-rpm-arc")!;
const rpmNeedle = document.querySelector<SVGLineElement>("#hud-rpm-needle")!;
const revHud = document.querySelector<HTMLElement>("#rev-hud")!;
const revShiftLights = Array.from(document.querySelectorAll<HTMLElement>(".rev-shift-light"));
const soundButton = document.querySelector<HTMLButtonElement>("#sound-button")!;
const drivetrain = new Drivetrain();
const engineAudio = new EngineAudio();
const music = new MusicPlayer();
const timeReadout = document.querySelector<HTMLElement>("#hud-time")!;
const lapReadout = document.querySelector<HTMLElement>("#hud-lap")!;
const positionReadout = document.querySelector<HTMLElement>("#hud-position")!;
const progressFill = document.querySelector<HTMLElement>("#progress-fill")!;
const carStatus = document.querySelector<HTMLElement>("#car-status")!;

function readSelectedCar(): CarId {
  try {
    const saved = localStorage.getItem("apex-selected-car");
    if (isCarId(saved)) return saved;
  } catch {
    // The default car remains available when storage is blocked.
  }
  return "gr-gt";
}

let quality: Quality = "balanced";
let selectedCar: CarId = readSelectedCar();
let carsReady = false;
let civicLoadFailed = false;
let currentState: ScreenState = "menu";
let selectedTrack: TrackDefinition = trackDefinitions.city;
let currentCurve = new THREE.CatmullRomCurve3(selectedTrack.points, true, "catmullrom", 0.18);
let player: Vehicle | null = null;
let opponents: Vehicle[] = [];
const carModels: Record<CarId, THREE.Group | null> = { "gr-gt": null, civic: null };
let fallbackModel = false;
let raceStarted = false;
let freeRoam = false;
let openWorldView: OpenWorldView | null = null;
let traffic: TrafficSystem | null = null;
let menuWorldPreview = false;
let previewVehicle: THREE.Group | null = null;
let natureReady = false;
let cityBuildingModel: THREE.Group | null = null;
let cityBuildingLoad: Promise<THREE.Group> | null = null;
let activeNightCityAssets: NightCityAsset[] | null = null;
let raceStarting = false;
let roamStarting = false;
const previewFocus = new THREE.Vector3(-555, 13, 360);
let mapDisplay: MapDisplay | null = null;
let roamState: RoamState | null = null;
let previousRoamState: RoamState | null = null;
let simulationAccumulator = 0;
let cameraOrbit = 0;
let cameraHeight = 0;
let cameraDistance = 11;
let draggingCamera = false;
let gamepadButtons: boolean[] = [];
const roamButton = document.querySelector<HTMLButtonElement>("#roam-button")!;
const mapScreen = document.querySelector<HTMLElement>("#map-screen")!;
let countdown = 3;
let countdownElapsed = 0;
let raceTime = 0;
let lap = 1;
let nextCheckpoint = 1;
let totalCheckpoints = 8;
let lastTrackId: TrackId = "city";
let toastTimer = 0;
let uiTimer = 0;
let menuPreviewYaw = 0;
let worldRadius = 800;
let averageFrame = 1 / 60;
let renderScale = 1;
let baseRenderScale = 1;
let performanceCheckElapsed = 0;
let routeSamples: THREE.Vector3[] = [];
let currentWorldGround: THREE.Mesh | null = null;
const natureTreeNames = ["tree_oak_01", "tree_oak_08", "tree_oak_16", "tree_spruce_03", "tree_spruce_35", "tree_spruce_70", "tree_sakura_03", "tree_sakura_09", "tree_sakura_17"];
const natureGrassNames = ["grass_meadow_01", "grass_meadow_09", "grass_meadow_19", "grass_dry_02", "grass_dry_12", "grass_dry_20", "grass_reed_01", "grass_reed_32", "grass_reed_71"];
const natureShrubNames = ["shrub_azalea_02", "shrub_azalea_12", "shrub_boxwood_03", "shrub_boxwood_15", "shrub_juniper_02", "shrub_juniper_14"];
let natureAssetMeshes = new Map<string, THREE.Mesh>();
let activeNatureRoot: THREE.Group | null = null;
let activeNaturePlacements: NaturePlacement[] = [];
let cityEnvironmentMap: THREE.DataTexture | null = null;
let countryEnvironmentMap: THREE.DataTexture | null = null;
let moonriseEnvironmentMap: THREE.DataTexture | null = null;
let lightingPipeline: LightingPipeline | null = null;
let lightingRequest = 0;
let lightingKey = "";
let appliedQuality: GraphicsQuality | null = null;

const courseLength = () => currentCurve.getLength();

function syncUi(): void {
  publishUi({
    screen: currentState, freeRoam, car: selectedCar, track: selectedTrack.id, ready: carsReady,
    civicAvailable: !civicLoadFailed, carStatus: carStatus.textContent ?? "",
  });
}

function seededRandom(seed: number): () => number {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

function makeCanvasTexture(draw: (ctx: CanvasRenderingContext2D, width: number, height: number) => void): THREE.CanvasTexture {
  const canvasElement = document.createElement("canvas");
  canvasElement.width = 256;
  canvasElement.height = 256;
  const context = canvasElement.getContext("2d");
  if (!context) throw new Error("Canvas 2D context unavailable");
  draw(context, 256, 256);
  const texture = new THREE.CanvasTexture(canvasElement);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

function createAsphaltTexture(): THREE.CanvasTexture {
  return makeCanvasTexture((ctx, width, height) => {
    ctx.fillStyle = "#393d3d";
    ctx.fillRect(0, 0, width, height);
    const random = seededRandom(118);
    for (let index = 0; index < 2600; index += 1) {
      const shade = Math.floor(52 + random() * 37);
      ctx.fillStyle = "rgba(" + shade + "," + shade + "," + shade + "," + (0.14 + random() * 0.3) + ")";
      const size = 0.5 + random() * 2.2;
      ctx.fillRect(random() * width, random() * height, size, size * (0.5 + random()));
    }
    for (let index = 0; index < 24; index += 1) {
      ctx.strokeStyle = "rgba(7,10,10," + (0.08 + random() * 0.11) + ")";
      ctx.lineWidth = 1 + random() * 2;
      ctx.beginPath();
      const x = random() * width;
      ctx.moveTo(x, 0);
      ctx.lineTo(x + (random() - 0.5) * 6, height);
      ctx.stroke();
    }
  });
}

function createGrassTexture(trackId?: TrackId): THREE.CanvasTexture {
  const texture = makeCanvasTexture((ctx, width, height) => {
    const base = ctx.createLinearGradient(0, 0, width, height);

    if (trackId === "moonrise") {
      // Pink-tinted grass for sunset
      base.addColorStop(0, "#7a5b6d");
      base.addColorStop(0.52, "#6d5563");
      base.addColorStop(1, "#856374");
    } else {
      base.addColorStop(0, "#428346");
      base.addColorStop(0.52, "#367d43");
      base.addColorStop(1, "#4b914d");
    }
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, width, height);

    const random = seededRandom(28419);
    for (let index = 0; index < 190; index += 1) {
      const radius = 3 + random() * 16;
      const x = random() * width;
      const y = random() * height;
      const patch = ctx.createRadialGradient(x, y, 0, x, y, radius);
      if (trackId === "moonrise") {
        patch.addColorStop(0, random() > 0.5 ? "rgba(85,45,66,.33)" : "rgba(145,95,115,.20)");
        patch.addColorStop(1, "rgba(92,55,75,0)");
      } else {
        patch.addColorStop(0, random() > 0.5 ? "rgba(26,75,36,.33)" : "rgba(140,167,66,.20)");
        patch.addColorStop(1, "rgba(42,101,51,0)");
      }
      ctx.fillStyle = patch;
      ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    }

    const grainColors = trackId === "moonrise"
      ? ["#5b3a4d", "#6d4558", "#7a5265", "#8a6273", "#9a7585"]
      : ["#1f5b32", "#276838", "#44864a", "#608b43", "#b0a24d"];

    for (let index = 0; index < 3300; index += 1) {
      ctx.globalAlpha = 0.14 + random() * 0.34;
      ctx.fillStyle = grainColors[Math.floor(random() * grainColors.length)];
      const size = 0.7 + random() * 1.8;
      ctx.fillRect(random() * width, random() * height, size, size * (0.6 + random() * 1.5));
    }

    for (let index = 0; index < 750; index += 1) {
      ctx.globalAlpha = 0.15 + random() * 0.32;
      ctx.strokeStyle = grainColors[Math.floor(random() * grainColors.length)];
      ctx.lineWidth = 0.6 + random() * 1.1;
      const x = random() * width;
      const y = random() * height;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (random() - 0.5) * 4, y - 2 - random() * 6);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  });
  texture.repeat.set(38, 38);
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

function createWindowTexture(): THREE.CanvasTexture {
  return makeCanvasTexture((ctx, width, height) => {
    ctx.fillStyle = "#263139";
    ctx.fillRect(0, 0, width, height);
    const random = seededRandom(882);
    for (let y = 8; y < height; y += 20) {
      for (let x = 8; x < width; x += 19) {
        const lit = random() > 0.34;
        ctx.fillStyle = lit ? (random() > 0.58 ? "#e4ce9c" : "#9abac2") : "#182126";
        ctx.fillRect(x, y, 9, 12);
        ctx.fillStyle = "rgba(255,255,255,.12)";
        ctx.fillRect(x, y, 9, 1);
      }
    }
  });
}

function createWindowEmissionTexture(): THREE.CanvasTexture {
  return makeCanvasTexture((ctx, width, height) => {
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, width, height);
    const random = seededRandom(882);
    for (let y = 8; y < height; y += 20) {
      for (let x = 8; x < width; x += 19) {
        const lit = random() > 0.34;
        if (!lit) continue;
        ctx.fillStyle = random() > 0.58 ? "#43dfff" : "#9c72ff";
        ctx.fillRect(x, y, 9, 12);
      }
    }
  });
}

function makeRibbon(curve: THREE.CatmullRomCurve3, width: number, material: THREE.Material, divisions = 420, y = 0.04): THREE.Mesh {
  const points = curve.getSpacedPoints(divisions);
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let distance = 0;
  for (let index = 0; index < points.length; index += 1) {
    const point = points[index];
    const tangent = curve.getTangentAt(index / divisions).normalize();
    const side = new THREE.Vector3(tangent.z, 0, -tangent.x).normalize();
    const left = point.clone().addScaledVector(side, -width / 2);
    const right = point.clone().addScaledVector(side, width / 2);
    left.y = y;
    right.y = y;
    positions.push(left.x, left.y, left.z, right.x, right.y, right.z);
    if (index > 0) distance += point.distanceTo(points[index - 1]);
    uvs.push(0, distance / 12, 1, distance / 12);
    if (index < points.length - 1) {
      const base = index * 2;
      indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  return mesh;
}

function createTrackCurve(track: TrackDefinition): THREE.CatmullRomCurve3 {
  return new THREE.CatmullRomCurve3(track.points, true, "catmullrom", 0.18);
}

function addLaneMarkings(group: THREE.Group, curve: THREE.CatmullRomCurve3, width: number, city: boolean): void {
  const edgeMaterial = new THREE.MeshStandardMaterial({
    color: city ? 0xe6e4dc : 0xdadfce,
    roughness: 0.8,
    emissive: city ? 0x1b2928 : 0x141a13,
    emissiveIntensity: 0.18,
  });
  const edgeWidth = new THREE.MeshStandardMaterial({ color: city ? 0x959590 : 0xa5a79a, roughness: 0.95 });
  group.add(makeRibbon(curve, 0.22, edgeMaterial, 420, 0.075));
  const edgeCurve = (sign: number) => {
    const pts = curve.getSpacedPoints(420).map((point, index) => {
      const tangent = curve.getTangentAt(index / 420);
      return point.clone().add(new THREE.Vector3(tangent.z, 0, -tangent.x).normalize().multiplyScalar(sign * (width / 2 - 0.55)));
    });
    return new THREE.CatmullRomCurve3(pts, true, "catmullrom", 0.1);
  };
  group.add(makeRibbon(edgeCurve(-1), 0.2, edgeWidth, 420, 0.11));
  group.add(makeRibbon(edgeCurve(1), 0.2, edgeWidth, 420, 0.11));

  const dashCount = 52;
  const dashMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.14, 0.035, 4.3),
    new THREE.MeshStandardMaterial({ color: city ? 0xf2cd65 : 0xe4d88e, roughness: 0.7, emissive: 0x4b3b10, emissiveIntensity: 0.14 }),
    dashCount,
  );
  const start = new THREE.Vector3();
  for (let index = 0; index < dashCount; index += 1) {
    const t = (index + 0.18) / dashCount;
    const point = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t).normalize();
    start.set(point.x, 0.095, point.z);
    reusableObject.position.copy(start);
    reusableObject.scale.set(1, 1, 1);
    reusableObject.quaternion.setFromUnitVectors(forwardAxis, tangent);
    reusableObject.updateMatrix();
    dashMesh.setMatrixAt(index, reusableObject.matrix);
  }
  dashMesh.instanceMatrix.needsUpdate = true;
  dashMesh.receiveShadow = true;
  group.add(dashMesh);
}

function addStartLine(group: THREE.Group, curve: THREE.CatmullRomCurve3, width: number): void {
  const point = curve.getPointAt(0);
  const tangent = curve.getTangentAt(0).normalize();
  const angle = Math.atan2(tangent.x, tangent.z);
  const square = new THREE.BoxGeometry(width / 8, 0.055, 1.5);
  const black = new THREE.MeshStandardMaterial({ color: 0x111514, roughness: 0.86 });
  const white = new THREE.MeshStandardMaterial({ color: 0xe9ece4, roughness: 0.82 });
  for (let index = 0; index < 8; index += 1) {
    const mesh = new THREE.Mesh(square, index % 2 === 0 ? black : white);
    mesh.position.set(point.x + Math.sin(angle) * (index - 3.5) * width / 8, 0.12, point.z - Math.cos(angle) * (index - 3.5) * width / 8);
    mesh.rotation.y = angle;
    group.add(mesh);
  }
}

function addCheckpointGate(group: THREE.Group, curve: THREE.CatmullRomCurve3, width: number, t: number, index: number): void {
  if (index === 0) return;
  const point = curve.getPointAt(t);
  const tangent = curve.getTangentAt(t).normalize();
  const angle = Math.atan2(tangent.x, tangent.z);
  const gate = new THREE.Group();
  const postGeometry = new THREE.CylinderGeometry(0.12, 0.16, 3.4, 8);
  const postMaterial = new THREE.MeshStandardMaterial({ color: 0xa8e5d4, emissive: 0x3dbe9e, emissiveIntensity: 0.35, roughness: 0.4 });
  const headerMaterial = new THREE.MeshStandardMaterial({ color: 0xc8f1db, emissive: 0x278468, emissiveIntensity: 0.55, roughness: 0.45 });
  for (const side of [-1, 1]) {
    const post = new THREE.Mesh(postGeometry, postMaterial);
    post.position.set(side * (width / 2 - 0.45), 1.7, 0);
    post.castShadow = true;
    gate.add(post);
  }
  const header = new THREE.Mesh(new THREE.BoxGeometry(width - 0.8, 0.17, 0.23), headerMaterial);
  header.position.y = 3.35;
  gate.add(header);
  gate.position.set(point.x, 0, point.z);
  gate.rotation.y = angle;
  gate.userData.checkpointIndex = index;
  group.add(gate);
}

function makeFacadeTexture(): THREE.CanvasTexture {
  return createWindowTexture();
}

function addCityEnvironment(group: THREE.Group, curve: THREE.CatmullRomCurve3): void {
  const random = seededRandom(2046);
  const samples = curve.getSpacedPoints(42);
  if (cityBuildingModel) {
    const placements: import("./world/tiles").Placement[] = [];
    const blockSamples = curve.getSpacedPoints(16);
    for (let index = 0; index < blockSamples.length - 1; index++) {
      const point = blockSamples[index];
      const tangent = curve.getTangentAt(index / (blockSamples.length - 1)).normalize();
      const side = new THREE.Vector3(tangent.z, 0, -tangent.x).normalize();
      for (const sign of [-1, 1]) {
        const position = point.clone().addScaledVector(side, sign * (trackDefinitions.city.roadWidth / 2 + 14));
        placements.push({
          kind: "cityBlock", x: position.x, y: 0.02, z: position.z,
          sx: 23.5, sy: 33, sz: 44.1,
          yaw: Math.atan2(tangent.x, tangent.z), color: 0xffffff,
        });
      }
    }
    addCityBuildingInstances(group, cityBuildingModel, placements, getGraphics().shadows);
  } else {
    const facade = makeFacadeTexture();
    const windows = createWindowEmissionTexture();
    facade.wrapS = facade.wrapT = THREE.RepeatWrapping;
    facade.repeat.set(1, 1.5);
    windows.wrapS = windows.wrapT = THREE.RepeatWrapping;
    windows.repeat.set(1, 1.5);
    const buildingMaterial = new THREE.MeshStandardMaterial({
      map: facade,
      emissiveMap: windows,
      emissive: 0xffffff,
      emissiveIntensity: 0.95,
      roughness: 0.93,
      metalness: 0.02,
    });
    const box = new THREE.BoxGeometry(1, 1, 1);
    const count = 88;
    const buildings = new THREE.InstancedMesh(box, buildingMaterial, count);
    const colors = [0x849093, 0x686e70, 0x9a9285, 0x7e8583, 0x56666a];
    let built = 0;
    for (let index = 0; index < samples.length && built < count; index += 1) {
      const point = samples[index];
      const tangent = curve.getTangentAt(index / (samples.length - 1)).normalize();
      const side = new THREE.Vector3(tangent.z, 0, -tangent.x).normalize();
      for (const sign of [-1, 1]) {
        if (built >= count) break;
        const laneOffset = 42 + random() * 36;
        const position = point.clone().addScaledVector(side, sign * laneOffset);
        const height = 12 + random() * 48;
        const width = 13 + random() * 17;
        const depth = 12 + random() * 20;
        reusableObject.position.set(position.x, height / 2 - 0.4, position.z);
        reusableObject.rotation.set(0, Math.atan2(tangent.x, tangent.z) + (random() - 0.5) * 0.26, 0);
        reusableObject.scale.set(width, height, depth);
        reusableObject.updateMatrix();
        buildings.setMatrixAt(built, reusableObject.matrix);
        buildings.setColorAt(built, new THREE.Color(colors[Math.floor(random() * colors.length)]));
        built += 1;
      }
    }
    buildings.count = built;
    buildings.instanceMatrix.needsUpdate = true;
    buildings.castShadow = true;
    buildings.receiveShadow = true;
    group.add(buildings);
  }

  const poleGeometry = new THREE.CylinderGeometry(0.07, 0.12, 7, 6);
  const poleMaterial = new THREE.MeshStandardMaterial({ color: 0x33403f, metalness: 0.6, roughness: 0.45 });
  const poles = new THREE.InstancedMesh(poleGeometry, poleMaterial, 38);
  const bulbs = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.45, 8, 8),
    new THREE.MeshStandardMaterial({ color: 0x72e9ff, emissive: 0x1cbbff, emissiveIntensity: 2.1, roughness: 0.28 }),
    38,
  );
  const lampSamples = curve.getSpacedPoints(38);
  for (let index = 0; index < 38; index += 1) {
    const t = (index + 0.2) / 38;
    const point = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t);
    const side = new THREE.Vector3(tangent.z, 0, -tangent.x).normalize();
    const position = point.clone().addScaledVector(side, (index % 2 === 0 ? 1 : -1) * (trackDefinitions.city.roadWidth / 2 + 3));
    reusableObject.position.set(position.x, 3.5, position.z);
    reusableObject.rotation.set(0, 0, 0);
    reusableObject.scale.set(1, 1, 1);
    reusableObject.updateMatrix();
    poles.setMatrixAt(index, reusableObject.matrix);
    reusableObject.position.set(position.x, 7, position.z);
    reusableObject.scale.set(1, 0.8, 1);
    reusableObject.updateMatrix();
    bulbs.setMatrixAt(index, reusableObject.matrix);
  }
  poles.instanceMatrix.needsUpdate = true;
  bulbs.instanceMatrix.needsUpdate = true;
  poles.castShadow = true;
  group.add(poles, bulbs);

  const blockMaterial = new THREE.MeshStandardMaterial({ color: 0x3e4c4b, roughness: 0.87 });
  const sidewalkGeometry = new THREE.BoxGeometry(1, 0.5, 1);
  const sidewalks = new THREE.InstancedMesh(sidewalkGeometry, blockMaterial, 84);
  for (let index = 0; index < samples.length && index * 2 + 1 < 84; index += 1) {
    const point = samples[index];
    const tangent = curve.getTangentAt(index / (samples.length - 1)).normalize();
    const side = new THREE.Vector3(tangent.z, 0, -tangent.x).normalize();
    for (const sign of [-1, 1]) {
      const p = point.clone().addScaledVector(side, sign * (trackDefinitions.city.roadWidth / 2 + 1.2));
      reusableObject.position.set(p.x, -0.02, p.z);
      reusableObject.rotation.y = Math.atan2(tangent.x, tangent.z);
      reusableObject.scale.set(5.7, 0.5, 9);
      reusableObject.updateMatrix();
      sidewalks.setMatrixAt(index * 2 + (sign === 1 ? 1 : 0), reusableObject.matrix);
    }
  }
  sidewalks.instanceMatrix.needsUpdate = true;
  sidewalks.castShadow = true;
  sidewalks.receiveShadow = true;
  group.add(sidewalks);
  addNatureScatter(group, curve, "city");
}

function disposeGroupChildren(group: THREE.Group): void {
  for (const child of [...group.children]) {
    child.traverse((object) => {
      if (!(object instanceof THREE.Mesh || object instanceof THREE.InstancedMesh)) return;
      object.geometry.dispose();
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of materials) {
        if (material.map) material.map.dispose();
        material.dispose();
      }
    });
    group.remove(child);
  }
}

function populateProceduralTrees(root: THREE.Group, placements: TreePlacement[]): void {
  const capacity = placements.length;
  const trunk = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.2, 0.36, 4.2, 7),
    new THREE.MeshStandardMaterial({ color: 0x5c4933, roughness: 1 }),
    capacity,
  );
  const canopy = new THREE.InstancedMesh(
    new THREE.ConeGeometry(2.25, 7.8, 9),
    new THREE.MeshStandardMaterial({ color: 0x315c3a, roughness: 1 }),
    capacity,
  );
  const canopyLight = new THREE.InstancedMesh(
    new THREE.ConeGeometry(1.6, 5.8, 9),
    new THREE.MeshStandardMaterial({ color: 0x557b43, roughness: 1 }),
    capacity,
  );
  placements.forEach((placement, index) => {
    const { x, z } = placement.position;
    const scale = placement.scale;
    reusableObject.position.set(x, 2.1 * scale - 0.38, z);
    reusableObject.rotation.set(0, placement.yaw, 0);
    reusableObject.scale.setScalar(scale);
    reusableObject.updateMatrix();
    trunk.setMatrixAt(index, reusableObject.matrix);
    reusableObject.position.y = 5.5 * scale - 0.38;
    reusableObject.updateMatrix();
    canopy.setMatrixAt(index, reusableObject.matrix);
    reusableObject.position.y = 7.6 * scale - 0.38;
    reusableObject.updateMatrix();
    canopyLight.setMatrixAt(index, reusableObject.matrix);
    canopy.setColorAt(index, placement.tint);
    canopyLight.setColorAt(index, placement.tint.clone().multiplyScalar(1.16));
  });
  for (const mesh of [trunk, canopy, canopyLight]) {
    mesh.instanceMatrix.needsUpdate = true;
    mesh.castShadow = quality === "balanced";
  }
  if (canopy.instanceColor) canopy.instanceColor.needsUpdate = true;
  if (canopyLight.instanceColor) canopyLight.instanceColor.needsUpdate = true;
  root.add(trunk, canopy, canopyLight);
}

function populateNaturePack(root: THREE.Group, placements: NaturePlacement[]): void {
  disposeGroupChildren(root);
  if (natureAssetMeshes.size === 0 || placements.length === 0) return;

  const placementsByAsset = new Map<string, NaturePlacement[]>();
  for (const placement of placements) {
    const items = placementsByAsset.get(placement.assetName) ?? [];
    items.push(placement);
    placementsByAsset.set(placement.assetName, items);
  }

  for (const [assetName, assetPlacements] of placementsByAsset) {
    const source = natureAssetMeshes.get(assetName);
    if (!source) continue;
    source.updateWorldMatrix(true, false);
    const geometry = source.geometry.clone();
    geometry.computeBoundingBox();
    const modelHeight = Math.max(0.01, geometry.boundingBox?.getSize(new THREE.Vector3()).y ?? 1);
    const targetHeight = assetName.startsWith("tree_") ? 12.5 : assetName.startsWith("shrub_") ? 2.6 : 1.1;
    const modelScale = targetHeight / modelHeight;
    const materials = Array.isArray(source.material)
      ? source.material.map((material) => material.clone())
      : source.material.clone();
    const instances = new THREE.InstancedMesh(geometry, materials, assetPlacements.length);
    for (let index = 0; index < assetPlacements.length; index += 1) {
      const placement = assetPlacements[index];
      const rotation = new THREE.Quaternion().setFromAxisAngle(yAxis, placement.yaw);
      const scale = modelScale * placement.scale;
      const matrix = new THREE.Matrix4().compose(
        new THREE.Vector3(placement.position.x, -0.4, placement.position.z),
        rotation,
        new THREE.Vector3(scale, scale, scale),
      );
      instances.setMatrixAt(index, matrix.multiply(source.matrixWorld));
      instances.setColorAt(index, placement.tint);
    }
    instances.instanceMatrix.needsUpdate = true;
    if (instances.instanceColor) instances.instanceColor.needsUpdate = true;
    instances.castShadow = assetName.startsWith("tree_") && quality === "balanced";
    instances.receiveShadow = false;
    instances.computeBoundingSphere();
    root.add(instances);
  }
}

function createNaturePlacement(assetName: string, position: THREE.Vector3, yaw: number, scale: number, random: () => number): NaturePlacement {
  return {
    assetName,
    position,
    yaw,
    scale,
    tint: new THREE.Color(0.86 + random() * 0.14, 0.87 + random() * 0.13, 0.84 + random() * 0.16),
  };
}

function addNatureScatter(group: THREE.Group, curve: THREE.CatmullRomCurve3, kind: "city" | "country"): void {
  const random = seededRandom(kind === "city" ? 88123 : selectedTrack.id === "moonrise" ? 95827 : 71839);
  const placements: NaturePlacement[] = [];

  const isMoonrise = selectedTrack.id === "moonrise";
  const treeCount = kind === "city" ? 40 : isMoonrise ? 320 : 156;
  const grassCount = kind === "city" ? 220 : isMoonrise ? 4800 : 2600;
  const shrubCount = kind === "city" ? 24 : isMoonrise ? 125 : 54;
  const clearance = selectedTrack.roadWidth / 2 + 1.8;

  const placeFamily = (count: number, names: string[], offsetMin: number, offsetMax: number, scaleMin: number, scaleMax: number) => {
    let placed = 0;
    let attempts = 0;
    while (placed < count && attempts < count * 10) {
      attempts += 1;
      const t = random();
      const point = curve.getPointAt(t);
      const tangent = curve.getTangentAt(t).normalize();
      const side = new THREE.Vector3(tangent.z, 0, -tangent.x).normalize();
      const sign = random() > 0.5 ? 1 : -1;
      const position = point.addScaledVector(side, sign * (offsetMin + random() * (offsetMax - offsetMin)));
      let closestDistanceSquared = Infinity;
      for (const roadPoint of routeSamples) {
        const dx = position.x - roadPoint.x;
        const dz = position.z - roadPoint.z;
        closestDistanceSquared = Math.min(closestDistanceSquared, dx * dx + dz * dz);
      }
      if (closestDistanceSquared < clearance * clearance) continue;
      const assetName = names[Math.floor(random() * names.length)];
      placements.push(createNaturePlacement(assetName, position.clone(), random() * Math.PI * 2, scaleMin + random() * (scaleMax - scaleMin), random));
      placed += 1;
    }
  };

  if (kind === "city") {
    placeFamily(treeCount, natureTreeNames, 24, 56, 0.56, 0.92);
  } else if (isMoonrise) {
    // Dense nature for moonrise - trees closer and further out
    placeFamily(treeCount, natureTreeNames, 28, 185, 0.65, 1.35);
  } else {
    placeFamily(treeCount, natureTreeNames, 39, 151, 0.7, 1.26);
  }

  placeFamily(grassCount, natureGrassNames, kind === "city" ? 10.5 : isMoonrise ? 8.5 : 9, kind === "city" ? 16 : isMoonrise ? 85 : 58, 0.74, 1.5);
  placeFamily(shrubCount, natureShrubNames, kind === "city" ? 14 : isMoonrise ? 12 : 16, kind === "city" ? 22 : isMoonrise ? 68 : 48, 0.72, 1.25);

  activeNatureRoot = new THREE.Group();
  activeNatureRoot.name = kind + "-nature-pack-scatter";
  activeNaturePlacements = placements;
  group.add(activeNatureRoot);
  if (natureAssetMeshes.size > 0) populateNaturePack(activeNatureRoot, placements);
  else if (kind === "country") populateProceduralTrees(activeNatureRoot, placements.filter((placement) => placement.assetName.startsWith("tree_")));
}

async function loadNatureLibrary(): Promise<void> {
  try {
    const gltf = await (await getGltfLoader(renderer)).loadAsync("/models/nature-pack-selected.glb");
    const assets = new Map<string, THREE.Mesh>();
    gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse((object) => {
      if (object instanceof THREE.Mesh && object.name) assets.set(object.name, object);
    });
    natureAssetMeshes = assets;
    if (activeNatureRoot?.parent === world) populateNaturePack(activeNatureRoot, activeNaturePlacements);
  } catch (error) {
    console.warn("Low-poly nature pack failed to load; using the local tree fallback.", error);
  } finally {
    natureReady = true;
    if (carsReady && currentState === "menu") buildMenuWorld();
  }
}

function addCountryEnvironment(group: THREE.Group, curve: THREE.CatmullRomCurve3): void {
  const random = seededRandom(48391);
  addNatureScatter(group, curve, "country");

  const offsetCurve = (sign: number, offset: number) => {
    const points = curve.getSpacedPoints(320).map((point, index) => {
      const tangent = curve.getTangentAt(index / 320).normalize();
      return point.clone().add(new THREE.Vector3(tangent.z, 0, -tangent.x).normalize().multiplyScalar(sign * offset));
    });
    return new THREE.CatmullRomCurve3(points, true, "catmullrom", 0.08);
  };
  const railMaterial = new THREE.MeshStandardMaterial({ color: 0x8d9b98, metalness: 0.72, roughness: 0.35 });
  for (const sign of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.TubeGeometry(offsetCurve(sign, 7.7), 320, 0.13, 5, true), railMaterial);
    rail.position.y = 0.78;
    rail.castShadow = true;
    group.add(rail);
  }

  const hillMaterial = new THREE.MeshStandardMaterial({ color: 0x708c65, roughness: 1 });
  const hillGeometry = new THREE.SphereGeometry(1, 16, 10);
  const hills = new THREE.InstancedMesh(hillGeometry, hillMaterial, 28);
  const points = curve.getSpacedPoints(34);
  const routeCenter = new THREE.Box3().setFromPoints(routeSamples).getCenter(new THREE.Vector3());
  const outward = new THREE.Vector3();
  const hillScale = new THREE.Vector3();
  let placedHills = 0;
  const distanceToRoadSquared = (position: THREE.Vector3): number => {
    let closest = Infinity;
    for (let index = 1; index < routeSamples.length; index += 1) {
      const start = routeSamples[index - 1];
      const end = routeSamples[index];
      const dx = end.x - start.x;
      const dz = end.z - start.z;
      const lengthSquared = dx * dx + dz * dz;
      const t = lengthSquared > 0
        ? THREE.MathUtils.clamp(((position.x - start.x) * dx + (position.z - start.z) * dz) / lengthSquared, 0, 1)
        : 0;
      const distanceX = position.x - (start.x + t * dx);
      const distanceZ = position.z - (start.z + t * dz);
      closest = Math.min(closest, distanceX * distanceX + distanceZ * distanceZ);
    }
    return closest;
  };
  for (let index = 0; index < 28; index += 1) {
    const point = points[Math.floor(index * points.length / 28)];
    const tangent = curve.getTangentAt(index / 28);
    const side = new THREE.Vector3(tangent.z, 0, -tangent.x).normalize();
    const direction = index % 2 === 0 ? 1 : -1;
    const position = point.clone().addScaledVector(side, direction * (370 + random() * 190));
    hillScale.set(90 + random() * 54, 27 + random() * 25, 95 + random() * 62);
    // A hill can reach the road even when its center is far from the track.
    const clearance = Math.max(hillScale.x, hillScale.z) + selectedTrack.roadWidth / 2 + 10;
    outward.set(position.x - routeCenter.x, 0, position.z - routeCenter.z);
    if (outward.lengthSq() < 0.01) outward.copy(side).multiplyScalar(direction);
    outward.normalize();
    for (let attempt = 0; attempt < 32 && distanceToRoadSquared(position) < clearance * clearance; attempt += 1) {
      position.addScaledVector(outward, 32);
    }
    if (distanceToRoadSquared(position) < clearance * clearance) continue;
    reusableObject.position.set(position.x, -33 + random() * 7, position.z);
    reusableObject.rotation.set(0, random() * Math.PI, 0);
    reusableObject.scale.copy(hillScale);
    reusableObject.updateMatrix();
    hills.setMatrixAt(placedHills, reusableObject.matrix);
    hills.setColorAt(placedHills, new THREE.Color().setHSL(0.31 + random() * 0.05, 0.2 + random() * 0.18, 0.35 + random() * 0.12));
    placedHills += 1;
  }
  hills.count = placedHills;
  hills.instanceMatrix.needsUpdate = true;
  if (hills.instanceColor) hills.instanceColor.needsUpdate = true;
  hills.receiveShadow = true;
  group.add(hills);

  const signCanvas = document.createElement("canvas");
  signCanvas.width = 256;
  signCanvas.height = 128;
  const signContext = signCanvas.getContext("2d");
  if (signContext) {
    signContext.fillStyle = "#213c34";
    signContext.fillRect(0, 0, 256, 128);
    signContext.strokeStyle = "#d4f466";
    signContext.lineWidth = 5;
    signContext.strokeRect(5, 5, 246, 118);
    signContext.fillStyle = "#edf1df";
    signContext.font = "bold 29px Arial";
    signContext.fillText(selectedTrack.id === "moonrise" ? "MOONRISE VALLEY" : "PINE RIDGE", 22, 57);
    signContext.font = "17px monospace";
    signContext.fillStyle = "#d4f466";
    signContext.fillText("NEXT CHECKPOINT  →", 22, 93);
  }
  if (signContext) {
    const signTexture = new THREE.CanvasTexture(signCanvas);
    signTexture.colorSpace = THREE.SRGBColorSpace;
    const signMaterial = new THREE.MeshBasicMaterial({ map: signTexture, side: THREE.DoubleSide });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(5.5, 2.75), signMaterial);
    const point = curve.getPointAt(0.24);
    sign.position.set(point.x + 11, 4.4, point.z);
    sign.rotation.y = Math.PI * 0.1;
    group.add(sign);
    const support = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, 4, 7), new THREE.MeshStandardMaterial({ color: 0x47544a }));
    support.position.set(point.x + 11, 2, point.z);
    group.add(support);
  }
}

function createEnvironmentMap(kind: "city" | "country", trackId?: TrackId): THREE.DataTexture {
  return createLightingEnvironment(kind === "city" ? "city" : trackId === "moonrise" ? "sunset" : "day");
}
function addWorldLights(track: TrackDefinition): void {
  if (track.kind === "city") {
    cityEnvironmentMap ??= createEnvironmentMap("city");
    scene.environment = cityEnvironmentMap;
    scene.environmentIntensity = 1.8 * getGraphics().ambient;
    renderer.toneMappingExposure = 1.32;
  } else if (track.id === "moonrise") {
    moonriseEnvironmentMap ??= createEnvironmentMap("country", "moonrise");
    scene.environment = moonriseEnvironmentMap;
    scene.environmentIntensity = 1.4 * getGraphics().ambient;
    renderer.toneMappingExposure = 1.55;
  } else {
    countryEnvironmentMap ??= createEnvironmentMap("country");
    scene.environment = countryEnvironmentMap;
    scene.environmentIntensity = 0.96 * getGraphics().ambient;
    renderer.toneMappingExposure = 1.28;
  }

  scene.background = new THREE.Color(track.sky);
  scene.fog = new THREE.Fog(track.fog, track.kind === "city" ? 210 : track.id === "moonrise" ? 280 : 330, track.kind === "city" ? 620 : track.id === "moonrise" ? 850 : 980);

  const hemisphere = new THREE.HemisphereLight(
    track.kind === "city" ? 0x5177b0 : track.id === "moonrise" ? 0xffc4e8 : 0xc7e7ff,
    track.kind === "city" ? 0x101321 : track.id === "moonrise" ? 0x6b4968 : 0x3e5738,
    track.kind === "city" ? 1.45 : track.id === "moonrise" ? 1.95 : 1.75,
  );
  hemisphere.name = "environment-hemisphere";
  hemisphere.userData.baseIntensity = hemisphere.intensity;
  hemisphere.intensity *= getGraphics().ambient;
  scene.add(hemisphere);

  const sun = new THREE.DirectionalLight(
    track.kind === "city" ? 0x829fdf : track.id === "moonrise" ? 0xffb8a3 : 0xfff0d6,
    track.kind === "city" ? 1.35 : track.id === "moonrise" ? 2.8 : 3.0,
  );
  sun.name = "environment-sun";

  if (track.id === "moonrise") {
    // Position sun for sunset effect (low on horizon)
    sun.position.set(-195, 48, -125);
  } else {
    sun.position.set(-85, 125, 56);
  }

  sun.castShadow = getGraphics().shadows;
  const shadowSize = quality === "balanced" ? 2048 : 1024;
  const shadowSpan = track.kind === "city" ? 205 : track.id === "moonrise" ? 320 : 260;
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  sun.shadow.camera.left = -shadowSpan;
  sun.shadow.camera.right = shadowSpan;
  sun.shadow.camera.top = shadowSpan;
  sun.shadow.camera.bottom = -shadowSpan;
  sun.shadow.bias = -0.00016;
  sun.shadow.normalBias = 0.035;
  sun.shadow.radius = 4;
  sun.shadow.camera.updateProjectionMatrix();
  scene.add(sun);

  if (track.kind === "city") {
    const fill = new THREE.DirectionalLight(0x5b82da, 1.9);
    fill.name = "environment-city-fill";
    fill.position.set(-25, 38, -90);
    scene.add(fill);
    const neonPalette = [0x22dcff, 0x4486ff, 0xa65dff];
    for (let index = 0; index < 12; index += 1) {
      const t = (index + 0.5) / 12;
      const point = currentCurve.getPointAt(t);
      const tangent = currentCurve.getTangentAt(t).normalize();
      const side = new THREE.Vector3(tangent.z, 0, -tangent.x).normalize();
      const sign = index % 2 === 0 ? 1 : -1;
      const position = point.addScaledVector(side, sign * (track.roadWidth / 2 + 4));
      const neon = new THREE.PointLight(neonPalette[index % neonPalette.length], 140, 50, 2);
      neon.name = "environment-neon-" + index;
      neon.position.set(position.x, 4.4, position.z);
      neon.castShadow = false;
      scene.add(neon);
    }
  } else if (track.id === "moonrise") {
    // Add pink/purple ambient fill lights for sunset atmosphere
    const pinkFill = new THREE.DirectionalLight(0xffa3c9, 1.2);
    pinkFill.name = "environment-moonrise-fill";
    pinkFill.position.set(85, 65, 95);
    scene.add(pinkFill);

    const purpleFill = new THREE.DirectionalLight(0xc89fff, 0.65);
    purpleFill.name = "environment-moonrise-purple";
    purpleFill.position.set(-45, 42, -85);
    scene.add(purpleFill);
  } else {
    const skyFill = new THREE.DirectionalLight(0x9dc9ff, 0.42);
    skyFill.name = "environment-country-fill";
    skyFill.position.set(90, 48, -105);
    scene.add(skyFill);
  }
}

function removeWorldLights(): void {
  for (const child of [...scene.children]) {
    if (child.name.startsWith("environment-")) scene.remove(child);
  }
}

function disposeSceneAssets(roots: Iterable<THREE.Object3D>): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  for (const root of roots) root.traverse((object) => {
    if (!(object instanceof THREE.Mesh || object instanceof THREE.InstancedMesh)) return;
    geometries.add(object.geometry);
    const list = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of list) {
      materials.add(material);
      for (const value of Object.values(material)) if (value instanceof THREE.Texture) textures.add(value);
    }
  });
  for (const geometry of geometries) geometry.dispose();
  for (const texture of textures) texture.dispose();
  for (const material of materials) material.dispose();
}

function disposeNightCityAssets(): void {
  if (!activeNightCityAssets) return;
  disposeSceneAssets(activeNightCityAssets.map(asset => asset.root));
  activeNightCityAssets = null;
}

function disposeCityBuildingModel(): void {
  if (!cityBuildingModel) return;
  disposeSceneAssets([cityBuildingModel]);
  cityBuildingModel = null;
}

function ensureCityBuildingModel(): Promise<THREE.Group> {
  if (cityBuildingModel) return Promise.resolve(cityBuildingModel);
  if (!cityBuildingLoad) {
    cityBuildingLoad = loadCityBuildingModel(renderer)
      .then((model) => {
        cityBuildingModel = model;
        return model;
      })
      .finally(() => { cityBuildingLoad = null; });
  }
  return cityBuildingLoad;
}

function clearWorld(keepNightCityAssets = false, keepCityBuildingModel = false): void {
  if (previewVehicle) { releaseCarPaint(previewVehicle); previewVehicle.removeFromParent(); previewVehicle = null; }
  menuWorldPreview = false;
  traffic?.dispose();
  traffic = null;
  openWorldView?.dispose();
  openWorldView = null;
  activeNatureRoot = null;
  activeNaturePlacements = [];
  world.traverse((object) => {
    if (!(object instanceof THREE.Mesh || object instanceof THREE.InstancedMesh)) return;
    if (object.userData.sharedCityAsset) return;
    if (object.geometry) object.geometry.dispose();
    if (object.userData.sharedCityMaterial) return;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) {
      if (material.map) material.map.dispose();
      material.dispose();
    }
  });
  for (const child of [...world.children]) world.remove(child);
  if (!keepNightCityAssets) disposeNightCityAssets();
  if (!keepCityBuildingModel) disposeCityBuildingModel();
  currentWorldGround = null;
  removeWorldLights();
}

function buildWorld(track: TrackDefinition): void {
  clearWorld(track.kind === "city", track.kind === "city");
  selectedTrack = track;
  currentCurve = createTrackCurve(track);
  routeSamples = currentCurve.getSpacedPoints(128);
  const groundMaterial = track.kind === "country"
    ? new THREE.MeshStandardMaterial({ map: createGrassTexture(track.id), roughness: 0.98, metalness: 0 })
    : new THREE.MeshStandardMaterial({ color: 0x303a3a, roughness: 0.96, metalness: 0 });
  currentWorldGround = new THREE.Mesh(
    new THREE.PlaneGeometry(1500, 1500),
    groundMaterial,
  );
  currentWorldGround.rotation.x = -Math.PI / 2;
  currentWorldGround.position.y = -0.42;
  currentWorldGround.receiveShadow = true;
  world.add(currentWorldGround);

  const asphalt = new THREE.MeshStandardMaterial({
    map: createAsphaltTexture(),
    color: track.kind === "city" ? 0xb9bdb8 : 0xc1c7bf,
    roughness: track.kind === "city" ? 0.32 : 0.8,
    metalness: track.kind === "city" ? 0.22 : 0.06,
  });
  const trackMesh = makeRibbon(currentCurve, track.roadWidth, asphalt, 520, 0);
  trackMesh.userData.reflective = track.kind === "city";
  trackMesh.position.y = 0.045;
  trackMesh.receiveShadow = true;
  world.add(trackMesh);
  addLaneMarkings(world, currentCurve, track.roadWidth, track.kind === "city");
  addStartLine(world, currentCurve, track.roadWidth);
  totalCheckpoints = 8;
  for (let index = 1; index < totalCheckpoints; index += 1) {
    addCheckpointGate(world, currentCurve, track.roadWidth, index / totalCheckpoints, index);
  }
  if (track.kind === "city") addCityEnvironment(world, currentCurve);
  else addCountryEnvironment(world, currentCurve);
  addWorldLights(track);

  worldRadius = track.kind === "city" ? 480 : track.id === "moonrise" ? 920 : 760;
  const spawn = currentCurve.getPointAt(0.02);
  const tangent = currentCurve.getTangentAt(0.02).normalize();
  const initialYaw = Math.atan2(tangent.x, tangent.z);
  camera.position.set(spawn.x - Math.sin(initialYaw) * 13, 7, spawn.z - Math.cos(initialYaw) * 13);
  camera.lookAt(spawn.x, 1.2, spawn.z);
  camera.far = worldRadius * 2;
  camera.updateProjectionMatrix();
  refreshSceneShadows();
  lightingPipeline?.refresh();
}

function makeFallbackCar(color: number): THREE.Group {
  const group = new THREE.Group();
  const paint = new THREE.MeshPhysicalMaterial({ color, metalness: 0.7, roughness: 0.25, clearcoat: 0.85 });
  const darkPaint = new THREE.MeshStandardMaterial({ color: 0x101719, roughness: 0.28, metalness: 0.2 });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x8ba4a4, metalness: 0.2, roughness: 0.12, transparent: true, opacity: 0.72 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(2, 0.7, 4.55), paint);
  body.position.y = 0.75;
  body.castShadow = true;
  group.add(body);
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.62, 1.9), glass);
  cabin.position.set(0, 1.34, -0.15);
  cabin.castShadow = true;
  group.add(cabin);
  const hood = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.22, 1.1), paint);
  hood.position.set(0, 1.13, 1.37);
  hood.castShadow = true;
  group.add(hood);
  const wing = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.12, 0.3), darkPaint);
  wing.position.set(0, 1.45, -2.13);
  group.add(wing);
  const wheelGeometry = new THREE.CylinderGeometry(0.43, 0.43, 0.32, 16);
  const wheelMaterial = new THREE.MeshStandardMaterial({ color: 0x101112, roughness: 0.78 });
  for (const x of [-0.98, 0.98]) {
    for (const z of [-1.42, 1.42]) {
      const wheel = new THREE.Mesh(wheelGeometry, wheelMaterial);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(x, 0.48, z);
      wheel.castShadow = true;
      group.add(wheel);
    }
  }
  const lightMaterial = new THREE.MeshStandardMaterial({ color: 0xfff2cb, emissive: 0xffd890, emissiveIntensity: 1 });
  for (const x of [-0.65, 0.65]) {
    const light = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.16, 0.08), lightMaterial);
    light.position.set(x, 0.83, 2.28);
    group.add(light);
  }
  return group;
}

function normalizeModel(model: THREE.Group): THREE.Group {
  model.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(model);
  const size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  const horizontalLength = Math.max(size.x, size.z);
  const scale = horizontalLength > 0 ? 4.9 / horizontalLength : 1;
  model.position.x -= center.x;
  model.position.z -= center.z;
  model.position.y -= bounds.min.y;
  model.scale.multiplyScalar(scale);
  if (size.x > size.z * 1.18) model.rotation.y = -Math.PI / 2;
  model.position.multiplyScalar(scale);
  model.traverse((object) => {
    if (object instanceof THREE.Mesh) {
      object.castShadow = true;
      object.receiveShadow = true;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of materials) {
        if ("roughness" in material && typeof material.roughness === "number") {
          material.roughness = Math.max(0.24, material.roughness);
        }
        if ("metalness" in material && typeof material.metalness === "number") {
          material.metalness = Math.min(0.62, material.metalness);
        }
      }
    }
  });
  return model;
}

function normalizeCivicModel(model: THREE.Group): THREE.Group {
  model.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(model);
  const size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  const pivot = new THREE.Group();
  model.position.sub(new THREE.Vector3(center.x, bounds.min.y, center.z));
  pivot.add(model);
  pivot.scale.setScalar(4.9 / Math.max(size.x, size.z));
  // The supplied model faces -X. Our vehicles face +Z.
  pivot.rotation.y = Math.PI / 2;
  model.traverse((object) => {
    if (object instanceof THREE.Mesh) {
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      object.castShadow = materials.every((material) => !material.transparent);
      object.receiveShadow = true;
    }
  });
  return pivot;
}

function createCarVisual(carId: CarId, color: number, isPlayer: boolean): THREE.Group {
  const visual = new THREE.Group();
  const model = carModels[carId];
  if (model) {
    const clone = model.clone(true);
    clone.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      const name = object.name.toLowerCase();
      if (carId === "gr-gt" && (name.includes("body") || name.includes("shell") || name.includes("bonnet"))) {
        const source = Array.isArray(object.material) ? object.material : [object.material];
        object.material = source.map((material) => {
          const copy = material.clone();
          copy.userData.apexOwnedPaint = true;
          if ("color" in copy) {
            if (isPlayer) copy.color.set(color);
            else copy.color.multiply(new THREE.Color(color));
          }
          return copy;
        });
        if (source.length === 1) object.material = object.material[0];
      }
    });
    visual.add(clone);
  } else {
    visual.add(makeFallbackCar(color));
  }
  return visual;
}

function createVehicle(carId: CarId, color: number, isPlayer: boolean, progress = 0): Vehicle {
  const root = new THREE.Group();
  const visual = createCarVisual(carId, color, isPlayer);
  root.add(visual);
  if (isPlayer) {
    for (const x of [-0.62, 0.62]) {
      const headlight = new THREE.SpotLight(0xdcecff, 30, 58, Math.PI / 7, 0.62, 1.6);
      headlight.position.set(x, 1.05, 2.18);
      headlight.castShadow = false;
      headlight.target.position.set(x * 0.75, 0.25, 33);
      root.add(headlight, headlight.target);
    }
  }
  world.add(root);
  return { root, visual, speed: 0, yaw: 0, progress, color, carId, finished: false };
}

function updateCarPicker(): void {
  document.querySelectorAll<HTMLButtonElement>("[data-car]").forEach((button) => {
    const id = button.dataset.car;
    button.classList.toggle("selected", id === selectedCar);
    button.setAttribute("aria-pressed", String(id === selectedCar));
    button.disabled = !carsReady || (id === "civic" && civicLoadFailed);
  });
  const message = civicLoadFailed
    ? "Honda Civic could not load. Reload to try again."
    : fallbackModel
      ? "Toyota model unavailable. A fallback vehicle is active."
      : selectedCar === "civic" ? "Supplied Civic sedan · Type R–inspired tuning" : "";
  carStatus.textContent = message;
  carStatus.hidden = !message;
  syncUi();
}

function selectCar(id: CarId): void {
  if (!carsReady || (id === "civic" && civicLoadFailed)) return;
  selectedCar = id;
  try {
    localStorage.setItem("apex-selected-car", id);
  } catch {
    // The current selection still works without storage.
  }
  updateCarPicker();
  if (menuWorldPreview) refreshPreviewCar();
}

async function loadToyotaModel(): Promise<THREE.Group> {
  const { USDLoader } = await import("three/addons/loaders/USDLoader.js");
  const model = await new USDLoader().loadAsync("/models/Toyota_GR_GT.usdz");
  return normalizeModel(model);
}

async function loadCivicModel(): Promise<THREE.Group> {
  const gltf = await (await getGltfLoader(renderer)).loadAsync("/models/Honda_Civic.glb");
  return normalizeCivicModel(gltf.scene);
}

async function loadCarModels(): Promise<void> {
  const [toyota, civic] = await Promise.allSettled([loadToyotaModel(), loadCivicModel()]);
  if (toyota.status === "fulfilled") {
    carModels["gr-gt"] = toyota.value;
  } else {
    fallbackModel = true;
    console.warn("Toyota model failed to load; using the fallback vehicle.", toyota.reason);
  }
  if (civic.status === "fulfilled") {
    carModels.civic = civic.value;
  } else {
    civicLoadFailed = true;
    console.warn("Honda Civic model failed to load.", civic.reason);
    if (selectedCar === "civic") selectedCar = "gr-gt";
  }
  carsReady = true;
  updateCarPicker();
  if (natureReady && currentState === "menu") buildMenuWorld();
  loadingCopy.textContent = "Cars ready";
  startButton.disabled = false;
  roamButton.disabled = false;
  window.setTimeout(() => loading.classList.add("done"), 320);
}

function formatTime(seconds: number): string {
  const safe = Math.max(0, seconds);
  const minutes = Math.floor(safe / 60);
  const remaining = safe - minutes * 60;
  return String(minutes).padStart(2, "0") + ":" + remaining.toFixed(2).padStart(5, "0");
}

function ordinal(value: number): string {
  if (value % 100 >= 11 && value % 100 <= 13) return value + "TH";
  if (value % 10 === 1) return value + "ST";
  if (value % 10 === 2) return value + "ND";
  if (value % 10 === 3) return value + "RD";
  return value + "TH";
}

function showToast(message: string): void {
  toast.textContent = message;
  toast.classList.remove("hidden");
  toastTimer = 2.2;
}

function refreshSceneShadows(): void {
  const enabled = getGraphics().shadows;
  for (const child of scene.children) {
    if (child instanceof THREE.DirectionalLight && child.name === "environment-sun") child.castShadow = enabled;
  }
  scene.traverse(child => {
    if (!(child instanceof THREE.Mesh)) return;
    child.userData.shadowEligible ??= child.castShadow;
    child.castShadow = enabled && child.userData.shadowEligible;
  });
}

function setLightingStatus(status: "loading" | "active" | "off" | "unavailable"): void {
  document.documentElement.dataset.lighting = status;
  window.dispatchEvent(new Event("apex-lighting-status"));
}

function applyGraphics(): void {
  const settings = getGraphics();
  quality = settings.quality === "performance" ? "performance" : "balanced";
  if (settings.quality !== appliedQuality) {
    traffic?.setBalanced(quality === "balanced" && settings.shadows);
    openWorldView?.setBalanced(quality === "balanced");
    appliedQuality = settings.quality;
    baseRenderScale = Math.min(window.devicePixelRatio || 1,
      settings.quality === "cinematic" ? 1.35 : settings.quality === "balanced" ? 1 : 0.85);
    renderScale = baseRenderScale;
    performanceCheckElapsed = 0;
    renderer.setPixelRatio(renderScale);
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    lightingPipeline?.resize();
  }
  renderer.shadowMap.enabled = settings.shadows;
  refreshSceneShadows();
  openWorldView?.setLighting(settings.ambient, settings.shadows);
  scene.environmentIntensity = (openWorldView ? 1.05 : selectedTrack.kind === "city" ? 1.8 : selectedTrack.id === "moonrise" ? 1.4 : 0.96) * settings.ambient;
  const shadowSize = settings.quality === "cinematic" ? 2048 : 1024;
  for (const child of scene.children) {
    if (child instanceof THREE.HemisphereLight && child.name === "environment-hemisphere")
      child.intensity = (child.userData.baseIntensity ?? 1) * settings.ambient;
    if (!(child instanceof THREE.DirectionalLight) || child.name !== "environment-sun") continue;
    child.castShadow = settings.shadows;
    if (child.shadow.mapSize.width !== shadowSize || child.shadow.mapSize.height !== shadowSize) {
      child.shadow.map?.dispose();
      child.shadow.map = null;
      child.shadow.mapSize.set(shadowSize, shadowSize);
      child.shadow.needsUpdate = true;
    }
  }
  const key = settings.rtx ? [settings.quality, settings.reflections, settings.bloom].join(":") : "off";
  if (key === lightingKey) return;
  lightingKey = key;
  const request = ++lightingRequest;
  lightingPipeline?.dispose();
  lightingPipeline = null;
  setLightingStatus(settings.rtx ? "loading" : "off");
  if (!settings.rtx) return;
  void createLightingPipeline(renderer, scene, camera, settings).then(pipeline => {
    if (request !== lightingRequest) { pipeline.dispose(); return; }
    lightingPipeline = pipeline;
    setLightingStatus("active");
  }).catch(error => {
    if (request !== lightingRequest) return;
    console.warn("Screen-space lighting could not start. Using standard lighting.", error);
    setLightingStatus("unavailable");
  });
}

function clearVehicles(): void {
  if (player) { releaseCarPaint(player.root); world.remove(player.root); }
  for (const opponent of opponents) { releaseCarPaint(opponent.root); world.remove(opponent.root); }
  player = null;
  opponents = [];
}

function releaseCarPaint(root: THREE.Object3D): void {
  root.traverse(o => {
    if (!(o instanceof THREE.Mesh)) return;
    for (const material of Array.isArray(o.material) ? o.material : [o.material])
      if (material.userData.apexOwnedPaint) material.dispose();
  });
}

function refreshPreviewCar(): void {
  if (previewVehicle) { releaseCarPaint(previewVehicle); previewVehicle.removeFromParent(); }
  const road = worldModel.roads.find(r => r.edge.id === "S0_2-S1_2") ?? worldModel.roads[0];
  const p = roadPoint(road, Math.min(24, road.length / 2));
  previewVehicle = createCarVisual(selectedCar, 0xe6e9e1, true);
  previewVehicle.position.set(p.x, p.y + 0.05, p.z);
  previewVehicle.rotation.y = Math.atan2(p.dx, p.dz);
  scene.add(previewVehicle);
  previewFocus.set(p.x, p.y + 1, p.z);
}

async function buildMenuWorld(): Promise<void> {
  if (menuWorldPreview || !carsReady || raceStarting || roamStarting) return;
  if (!cityBuildingModel) {
    try {
      await ensureCityBuildingModel();
    } catch (error) {
      console.warn("The supplied city block model failed to load for the preview; using procedural buildings.", error);
    }
  }
  if (menuWorldPreview || !carsReady || raceStarting || roamStarting) return;
  clearWorld(false, true);
  countryEnvironmentMap ??= createEnvironmentMap("country");
  scene.environment = countryEnvironmentMap;
  scene.environmentIntensity = 1.05 * getGraphics().ambient;
  renderer.toneMappingExposure = 1.12;
  openWorldView = new OpenWorldView(scene, quality === "balanced", natureAssetMeshes, cityBuildingModel ?? undefined);
  openWorldView.setLighting(getGraphics().ambient, getGraphics().shadows);
  mapDisplay ??= new MapDisplay();
  menuWorldPreview = true;
  refreshPreviewCar();
  lightingPipeline?.refresh();
  camera.far = 2200; camera.updateProjectionMatrix();
}

async function startRace(trackId: TrackId): Promise<void> {
  if (raceStarting) return;
  raceStarting = true;
  startButton.disabled = true;
  const startLabel = startButton.querySelector("span");
  try {
    if (trackId === "city" && !cityBuildingModel) {
      if (startLabel) startLabel.textContent = "LOADING CITY";
      showToast("LOADING CITY BLOCKS");
      try {
        await ensureCityBuildingModel();
      } catch (error) {
        console.warn("The supplied city block model failed to load; using the procedural city fallback.", error);
      }
    }
    if (trackId === "city" && !activeNightCityAssets) {
      if (startLabel) startLabel.textContent = "LOADING CITY";
      showToast("LOADING CITY SCENERY");
      try {
        activeNightCityAssets = await loadNightCityAssets(renderer);
      } catch (error) {
        console.warn("Night District scene assets failed to load; using the city block fallback.", error);
        activeNightCityAssets = [];
      }
    }
  freeRoam = false;
  roamState = previousRoamState = null;
  simulationAccumulator = 0;
  cameraOrbit = cameraHeight = 0;
  cameraDistance = 11;
  hud.classList.remove("free-roam");
  engineAudio.setCar(selectedCar);
  engineAudio.start();
  engineAudio.playIgnition();
  music.start(trackId, engineAudio.audioContext);
  updateSoundButton();
  drivetrain.reset(cars[selectedCar]);
  lastTrackId = trackId;
  selectedTrack = trackDefinitions[trackId];
  clearVehicles();
  buildWorld(selectedTrack);
  if (trackId === "city" && activeNightCityAssets) addNightCitySetPieces(world, currentCurve, activeNightCityAssets);
  const playerPoint = currentCurve.getPointAt(0.018);
  const playerTangent = currentCurve.getTangentAt(0.018).normalize();
  const playerYaw = Math.atan2(playerTangent.x, playerTangent.z);
  player = createVehicle(selectedCar, 0xe6e9e1, true, 0.018);
  player.root.position.copy(playerPoint);
  player.root.position.y = 0.04;
  player.root.rotation.y = playerYaw;
  player.yaw = playerYaw;

  const colors = [0x79d3c7, 0xe5a94f, 0xd4776a];
  opponents = colors.map((color, index) => {
    const progress = -0.014 * (index + 1);
    const carId = civicLoadFailed ? "gr-gt" : opponentRoster[index];
    const opponent = createVehicle(carId, color, false, progress);
    positionOpponent(opponent, index);
    return opponent;
  });

  raceTime = 0;
  raceStarted = false;
  countdown = 3;
  countdownElapsed = 0;
  lap = 1;
  nextCheckpoint = 1;
  statusLine.textContent = "GET READY";
  document.querySelector<HTMLElement>("#hud-track")!.textContent = selectedTrack.shortName;
  lapReadout.textContent = "LAP 1 / " + selectedTrack.laps;
  speedReadout.textContent = "000";
  rpmReadout.textContent = String(cars[selectedCar].idleRpm);
  gearReadout.textContent = "1";
  timeReadout.textContent = "00:00.00";
  progressFill.style.width = "0%";
  pauseScreen.classList.add("hidden");
  finishScreen.classList.add("hidden");
  menu.classList.add("leaving");
  hud.classList.remove("hidden");
  currentState = "race";
  syncUi();
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  keys.clear();
  showToast(fallbackModel && selectedCar === "gr-gt" ? "GR GT FALLBACK MODEL ACTIVE" : cars[selectedCar].name.toUpperCase() + " READY");
  } catch (error) {
    console.error("Race setup failed.", error);
    showToast("SCENE SETUP FAILED");
  } finally {
    raceStarting = false;
    startButton.disabled = false;
    if (startLabel) startLabel.textContent = "START RACE";
  }
}

async function startFreeRoam(): Promise<void> {
  if (!carsReady || roamStarting) return;
  roamStarting = true;
  roamButton.disabled = true;
  try {
    if (!cityBuildingModel) {
      showToast("LOADING CITY BLOCKS");
      await ensureCityBuildingModel();
    }
  } catch (error) {
    console.warn("The supplied city block model failed to load; using the procedural city fallback.", error);
  } finally {
    roamStarting = false;
    roamButton.disabled = false;
  }
  clearVehicles();
  if (!menuWorldPreview) clearWorld(false, true);
  else {
    openWorldView?.dispose();
    openWorldView = null;
  }
  if (previewVehicle) { releaseCarPaint(previewVehicle); previewVehicle.removeFromParent(); previewVehicle = null; }
  menuWorldPreview = false;
  freeRoam = true;
  simulationAccumulator = 0;
  cameraOrbit = cameraHeight = 0;
  cameraDistance = 11;
  engineAudio.setCar(selectedCar);
  engineAudio.start();
  engineAudio.playIgnition();
  music.start("backroads", engineAudio.audioContext);
  drivetrain.reset(cars[selectedCar]);
  countryEnvironmentMap ??= createEnvironmentMap("country");
  scene.environment = countryEnvironmentMap;
  scene.environmentIntensity = 1.05 * getGraphics().ambient;
  renderer.toneMappingExposure = 1.12;
  openWorldView = new OpenWorldView(scene, quality === "balanced", natureAssetMeshes, cityBuildingModel ?? undefined);
  openWorldView.setLighting(getGraphics().ambient, getGraphics().shadows);
  const weather = document.querySelector<HTMLSelectElement>("#weather-select")!.value;
  if (weather === "auto" || weather === "clear" || weather === "rain" || weather === "snow") openWorldView.setWeather(weather);
  traffic = new TrafficSystem(worldModel, quality === "balanced" && getGraphics().shadows, engineAudio.audioContext);
  scene.add(traffic.root);
  lightingPipeline?.refresh();
  const road = worldModel.roads.find(r => r.edge.id === "S0_2-S1_2") ?? worldModel.roads[0];
  const spawn = roadPoint(road, 24);
  const yaw = Math.atan2(spawn.dx, spawn.dz);
  roamState = { x: spawn.x, z: spawn.z, y: spawn.y + 0.05, yaw, speed: 0, pitch: 0, roll: 0 };
  previousRoamState = { ...roamState };
  player = createVehicle(selectedCar, 0xe6e9e1, true);
  player.root.rotation.order = "YXZ";
  player.root.position.set(spawn.x, spawn.y + 0.05, spawn.z);
  player.root.rotation.y = yaw;
  player.yaw = yaw;
  mapDisplay ??= new MapDisplay();
  mapDisplay.clear();
  mapDisplay.update(spawn.x, spawn.z, yaw, 0.1);
  camera.position.set(spawn.x - Math.sin(yaw) * 12, spawn.y + 6, spawn.z - Math.cos(yaw) * 12);
  camera.far = 2200;
  camera.updateProjectionMatrix();
  raceStarted = true;
  raceTime = 0;
  uiTimer = 0;
  statusLine.textContent = "";
  document.querySelector<HTMLElement>("#hud-track")!.textContent = "JAPAN FREE ROAM";
  speedReadout.textContent = "000";
  hud.classList.add("free-roam");
  hud.classList.remove("hidden");
  pauseScreen.classList.add("hidden");
  finishScreen.classList.add("hidden");
  mapScreen.classList.add("hidden");
  menu.classList.add("leaving");
  currentState = "race";
  syncUi();
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  keys.clear();
  updateSoundButton();
  showToast("M — WORLD MAP");
}

function openMap(): void {
  if (!freeRoam || currentState !== "race" || !mapDisplay) return;
  currentState = "map";
  syncUi();
  music.pause();
  engineAudio.stop();
  traffic?.silence();
  keys.clear();
  mapScreen.classList.remove("hidden");
  mapDisplay.open();
  document.querySelector<HTMLCanvasElement>("#world-map-canvas")!.focus();
}

function closeMap(): void {
  if (currentState !== "map") return;
  currentState = "race";
  syncUi();
  mapScreen.classList.add("hidden");
  engineAudio.start();
  music.resume(engineAudio.audioContext);
  keys.clear();
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
}

function positionOpponent(opponent: Vehicle, index: number): void {
  const trackLength = courseLength();
  const progress = ((opponent.progress % 1) + 1) % 1;
  const point = currentCurve.getPointAt(progress);
  const tangent = currentCurve.getTangentAt(progress).normalize();
  const side = new THREE.Vector3(tangent.z, 0, -tangent.x).normalize();
  point.addScaledVector(side, (index - 1) * 3.2);
  opponent.root.position.set(point.x, 0.04, point.z);
  opponent.yaw = Math.atan2(tangent.x, tangent.z);
  opponent.root.rotation.y = opponent.yaw;
  opponent.speed = opponent.carId === "civic" ? 0 : trackLength * 0.036;
}

function restartRace(): void {
  if (freeRoam) startFreeRoam();
  else startRace(lastTrackId);
}

function pauseRace(): void {
  if (currentState !== "race") return;
  currentState = "paused";
  syncUi();
  music.pause();
  engineAudio.stop();
  traffic?.silence();
  keys.clear();
  pauseScreen.classList.remove("hidden");
}

function resumeRace(): void {
  if (currentState !== "paused") return;
  currentState = "race";
  syncUi();
  engineAudio.start();
  music.resume(engineAudio.audioContext);
  pauseScreen.classList.add("hidden");
  keys.clear();
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
}

function showMenu(): void {
  currentState = "menu";
  music.stop();
  engineAudio.stop();
  keys.clear();
  clearVehicles();
  if (freeRoam) {
    freeRoam = false;
    roamState = previousRoamState = null;
    hud.classList.remove("free-roam");
    mapScreen.classList.add("hidden");
  }
  toast.classList.add("hidden");
  toastTimer = 0;
  menu.classList.remove("leaving");
  hud.classList.add("hidden");
  pauseScreen.classList.add("hidden");
  finishScreen.classList.add("hidden");
  scene.background = new THREE.Color(0x14201c);
  scene.fog = new THREE.Fog(0x14201c, 190, 620);
  if (natureReady) buildMenuWorld();
  else buildWorld(selectedTrack);
  syncUi();
}

function currentRaceProgress(): number {
  const checkpointFraction = nextCheckpoint === 0
    ? (totalCheckpoints - 1) / totalCheckpoints
    : (nextCheckpoint - 1) / totalCheckpoints;
  return Math.min(selectedTrack.laps, Math.max(0, (lap - 1) + checkpointFraction));
}

function opponentRaceProgress(opponent: Vehicle): number {
  return Math.max(0, opponent.progress);
}

function updatePositionReadout(): void {
  if (!player) return;
  const progress = currentRaceProgress();
  let position = 1;
  for (const opponent of opponents) {
    if (opponentRaceProgress(opponent) > progress) position += 1;
  }
  positionReadout.textContent = ordinal(position) + " / " + (opponents.length + 1);
  const visibleProgress = raceStarted ? Math.min(100, (progress / selectedTrack.laps) * 100) : 0;
  progressFill.style.width = visibleProgress + "%";
}

function finishRace(): void {
  currentState = "finish";
  syncUi();
  music.stop();
  engineAudio.stop();
  keys.clear();
  hud.classList.add("hidden");
  finishScreen.classList.remove("hidden");
  const finishPos = positionReadout.textContent.split(" / ")[0];
  document.querySelector<HTMLElement>("#finish-position")!.textContent = finishPos;
  document.querySelector<HTMLElement>("#finish-time")!.textContent = formatTime(raceTime);
  document.querySelector<HTMLElement>("#finish-title")!.innerHTML = finishPos === "1ST" ? "Race<br /><em>won.</em>" : "Race<br /><em>complete.</em>";
}

function nearestPoint(position: THREE.Vector3): { distance: number; t: number; point: THREE.Vector3 } {
  let bestDistanceSquared = Infinity;
  let bestT = 0;
  let bestPoint = routeSamples[0] ?? currentCurve.getPointAt(0);
  const sampleCount = routeSamples.length;
  for (let index = 0; index < sampleCount; index += 1) {
    const point = routeSamples[index];
    const dx = point.x - position.x;
    const dz = point.z - position.z;
    const distanceSquared = dx * dx + dz * dz;
    if (distanceSquared < bestDistanceSquared) {
      bestDistanceSquared = distanceSquared;
      bestT = index / Math.max(1, sampleCount - 1);
      bestPoint = point;
    }
  }
  return { distance: Math.sqrt(bestDistanceSquared), t: bestT, point: bestPoint };
}

function resetPlayer(): void {
  if (!player) return;
  if (freeRoam && roamState) {
    const road = worldModel.nearestRoad(roamState.x, roamState.z, true);
    if (!road) return;
    roamState = { x: road.x, z: road.z, y: road.y + 0.05, yaw: Math.atan2(road.dx, road.dz), speed: 0, pitch: 0, roll: 0 };
    previousRoamState = { ...roamState };
    showToast("BACK ON THE ROAD");
    return;
  }
  const nearest = nearestPoint(player.root.position);
  const tangent = currentCurve.getTangentAt(nearest.t).normalize();
  player.root.position.copy(nearest.point);
  player.root.position.y = 0.04;
  player.yaw = Math.atan2(tangent.x, tangent.z);
  player.root.rotation.y = player.yaw;
  player.speed = Math.max(0, player.speed * 0.28);
  showToast("BACK ON THE LINE");
}

function updateRoamPlayer(delta: number, pad: Gamepad | null): void {
  if (!roamState || !player || !openWorldView) return;
  if (keys.has("KeyR")) { keys.delete("KeyR"); resetPlayer(); }
  const axis = pad?.axes[0] ?? 0;
  const stick = Math.abs(axis) < 0.15 ? 0 : -Math.sign(axis) * (Math.abs(axis) - 0.15) / 0.85;
  const steer = (keys.has("KeyA") || keys.has("ArrowLeft") ? 1 : 0) -
    (keys.has("KeyD") || keys.has("ArrowRight") ? 1 : 0) + stick;
  const throttle = keys.has("KeyW") || keys.has("ArrowUp") ? 1 : pad?.buttons[7]?.value ?? 0;
  const brake = keys.has("KeyS") || keys.has("ArrowDown") ? 1 : pad?.buttons[6]?.value ?? 0;
  const handbrake = keys.has("Space") || !!pad?.buttons[0]?.pressed;
  previousRoamState = { ...roamState };
  roamState = stepRoamVehicle(roamState, { throttle, brake, steer, handbrake }, delta,
    cars[player.carId], drivetrain, worldModel, openWorldView.collisions);
  traffic?.update(delta, roamState.x, roamState.z, roamState.yaw);
  const contact = traffic?.resolvePlayer(roamState.x, roamState.z);
  if (contact?.hit) {
    roamState.x = contact.x; roamState.z = contact.z;
    roamState.y = worldModel.height(contact.x, contact.z) + 0.05;
    roamState.speed *= 0.35;
  }
  player.speed = roamState.speed;
  player.yaw = roamState.yaw;
  drivetrain.update(player.speed, throttle > 0 && brake === 0, delta);
}

function renderRoamPose(alpha: number): void {
  if (!player || !roamState || !previousRoamState) return;
  const a = previousRoamState, b = roamState;
  const mix = (x: number, y: number) => x + (y - x) * alpha;
  player.root.position.set(mix(a.x, b.x), mix(a.y, b.y), mix(a.z, b.z));
  player.root.rotation.set(mix(a.pitch, b.pitch), mix(a.yaw, b.yaw), mix(a.roll, b.roll), "YXZ");
}

function readGamepad(): Gamepad | null {
  let pad: Gamepad | null = null;
  try { pad = navigator.getGamepads?.().find(p => p?.connected) ?? null; }
  catch { return null; }
  if (!pad) { gamepadButtons = []; return null; }
  const pressed = Array.from(pad.buttons, b => b.pressed);
  const edge = (index: number) => pressed[index] && !gamepadButtons[index];
  if (currentState === "race" && raceStarted) {
    if (edge(5)) drivetrain.shiftUp();
    if (edge(4) && drivetrain.shiftDown()) engineAudio.downshift();
    if (edge(8) && freeRoam) openMap();
    else if (edge(9)) pauseRace();
  } else if (currentState === "map" && (edge(8) || edge(9))) closeMap();
  else if (currentState === "paused" && edge(9)) resumeRace();
  gamepadButtons = pressed;
  return pad;
}

function updatePlayer(delta: number, pad: Gamepad | null): void {
  if (!player) return;
  const spec = cars[player.carId];
  const throttle = keys.has("KeyW") || keys.has("ArrowUp") ? 1 : pad?.buttons[7]?.value ?? 0;
  const brake = keys.has("KeyS") || keys.has("ArrowDown") ? 1 : pad?.buttons[6]?.value ?? 0;
  const steerLeft = keys.has("KeyA") || keys.has("ArrowLeft");
  const steerRight = keys.has("KeyD") || keys.has("ArrowRight");
  const handbrake = keys.has("Space") || !!pad?.buttons[0]?.pressed;
  // With the car facing +Z, positive yaw turns left in the chase camera.
  const axis = pad?.axes[0] ?? 0;
  const stick = Math.abs(axis) < 0.15 ? 0 : -Math.sign(axis) * (Math.abs(axis) - 0.15) / 0.85;
  const steering = (steerLeft ? 1 : 0) - (steerRight ? 1 : 0) + stick;
  const nearest = nearestPoint(player.root.position);
  const onRoad = nearest.distance <= selectedTrack.roadWidth / 2 + 1.25;
  const roadTopSpeed = (handbrake ? 40 : (onRoad ? 125 : 78)) * spec.speedScale;
  const topSpeed = Math.min(roadTopSpeed, drivetrain.maxForwardSpeed);
  if (throttle) {
    if (player.speed < topSpeed) {
      const power = handbrake ? 18 * spec.acceleration : 52 * drivetrain.accelerationScale(player.speed);
      player.speed = Math.min(topSpeed, player.speed + delta * power * throttle);
    } else if (player.speed > topSpeed) {
      const engineBraking = player.speed > drivetrain.maxForwardSpeed
        ? 18 + Math.min(32, (player.speed - drivetrain.maxForwardSpeed) * 0.8)
        : 30;
      player.speed = Math.max(topSpeed, player.speed - delta * engineBraking);
    }
  } else {
    player.speed *= Math.pow(onRoad ? 0.9992 : 0.997, delta * 60);
    if (player.speed > drivetrain.maxForwardSpeed) {
      const engineBraking = 18 + Math.min(32, (player.speed - drivetrain.maxForwardSpeed) * 0.8);
      player.speed = Math.max(drivetrain.maxForwardSpeed, player.speed - delta * engineBraking);
    }
  }
  if (brake) {
    if (player.speed > 0.5) player.speed = Math.max(0, player.speed - delta * (handbrake ? 33 : 30) * brake);
    else player.speed = Math.max(-12 * spec.speedScale, player.speed - delta * 10 * spec.acceleration * brake);
  }
  const speedFactor = 0.22 + Math.min(1, Math.abs(player.speed) / (35 * spec.speedScale)) * 0.82;
  const steeringSpeedScale = 1 - Math.min(1, Math.abs(player.speed) / (125 * spec.speedScale)) * 0.38;
  const travelDirection = player.speed < -0.3 ? -1 : 1;
  player.yaw += steering * delta * 1.9 * speedFactor * steeringSpeedScale * travelDirection * (handbrake ? 1.18 : 1);
  if (handbrake && Math.abs(player.speed) > 12 && Math.abs(steering) > 0) {
    player.yaw += steering * delta * 0.35 * travelDirection;
  }
  const travel = player.speed * delta * RACE_TRAVEL_SCALE;
  player.root.position.x += Math.sin(player.yaw) * travel;
  player.root.position.z += Math.cos(player.yaw) * travel;
  player.root.position.y = 0.045 + Math.sin(raceTime * 17) * Math.min(0.035, Math.abs(player.speed) * 0.0008);
  player.root.rotation.y = player.yaw;
  player.visual.rotation.z = THREE.MathUtils.damp(player.visual.rotation.z, steering * Math.min(0.075, Math.abs(player.speed) * 0.0025), 8, delta);
  player.visual.rotation.x = THREE.MathUtils.damp(player.visual.rotation.x, handbrake && Math.abs(steering) > 0 ? -steering * 0.025 : 0, 5, delta);

  if (!onRoad && nearest.distance > 70) resetPlayer();
  else if (nearest.distance > selectedTrack.roadWidth * 0.53 && Math.abs(player.speed) < 2.2 && raceStarted) {
    if (Math.random() < delta * 0.18) showToast("R — RESET TO ROAD");
  }
  if (keys.has("KeyR")) {
    keys.delete("KeyR");
    resetPlayer();
  }

  const nextT = nextCheckpoint / totalCheckpoints;
  const nextGate = currentCurve.getPointAt(nextT);
  if (player.root.position.distanceTo(nextGate) < 11.4) {
    if (nextCheckpoint === 0) {
      if (lap >= selectedTrack.laps) {
        lap = selectedTrack.laps;
        finishRace();
        return;
      }
      lap += 1;
      nextCheckpoint = 1;
      showToast("LAP " + lap);
    } else if (nextCheckpoint < totalCheckpoints - 1) {
      nextCheckpoint += 1;
    } else {
      nextCheckpoint = 0;
    }
  }
}

function updateOpponents(delta: number): void {
  const trackLength = courseLength();
  opponents.forEach((opponent, index) => {
    const variation = 0.9 + Math.sin(raceTime * 0.32 + index * 2.1) * 0.045;
    const baseSpeed = trackLength * (0.0345 + index * 0.00065) * variation * cars[opponent.carId].speedScale;
    opponent.speed = opponent.carId === "civic" ? Math.min(baseSpeed, opponent.speed + 26 * delta) : baseSpeed;
    opponent.progress += (opponent.speed / trackLength) * delta * RACE_TRAVEL_SCALE;
    const progress = ((opponent.progress % 1) + 1) % 1;
    const point = currentCurve.getPointAt(progress);
    const tangent = currentCurve.getTangentAt(progress).normalize();
    const side = new THREE.Vector3(tangent.z, 0, -tangent.x).normalize();
    point.addScaledVector(side, (index - 1) * 3.2);
    opponent.root.position.set(point.x, 0.035 + Math.sin(raceTime * 11 + index) * 0.018, point.z);
    opponent.yaw = Math.atan2(tangent.x, tangent.z);
    opponent.root.rotation.y = opponent.yaw;
    opponent.visual.rotation.z = Math.sin(raceTime * 0.65 + index) * 0.018;
  });
}

function updateCamera(delta: number): void {
  if (menuWorldPreview && !player) {
    menuPreviewYaw += delta * 0.15;
    camera.position.set(previewFocus.x - 13 + Math.sin(menuPreviewYaw) * 1.6,
      previewFocus.y + 5.4 + Math.cos(menuPreviewYaw * 0.7) * 0.5,
      previewFocus.z + 8.5 + Math.cos(menuPreviewYaw) * 1.5);
    camera.lookAt(previewFocus.x + 8, previewFocus.y + 0.8, previewFocus.z - 8);
    return;
  }
  if (!player) {
    const radius = 315;
    menuPreviewYaw += delta * 0.055;
    camera.position.set(Math.sin(menuPreviewYaw) * radius, 120, Math.cos(menuPreviewYaw) * radius);
    camera.lookAt(0, 10, 68);
    return;
  }
  const angle = player.yaw + (freeRoam ? cameraOrbit : 0);
  const forward = new THREE.Vector3(Math.sin(angle), 0, Math.cos(angle));
  const speedRatio = Math.min(1, Math.abs(player.speed) / 125);
  desiredCameraPosition.copy(player.root.position).addScaledVector(forward, -(freeRoam ? cameraDistance : 11) - speedRatio * 2.2);
  desiredCameraPosition.y += 5.6 + speedRatio * 0.35 + (freeRoam ? cameraHeight : 0);
  if (freeRoam) desiredCameraPosition.y = Math.max(desiredCameraPosition.y,
    worldModel.height(desiredCameraPosition.x, desiredCameraPosition.z) + 1.8);
  camera.position.lerp(desiredCameraPosition, 1 - Math.exp(-delta * 3.7));
  cameraLookTarget.copy(player.root.position).addScaledVector(
    freeRoam ? new THREE.Vector3(Math.sin(player.yaw), 0, Math.cos(player.yaw)) : forward, 4.4 + speedRatio * 1.8);
  cameraLookTarget.y += 1.4;
  camera.lookAt(cameraLookTarget);
  camera.fov = THREE.MathUtils.damp(camera.fov, 62 + Math.min(15, Math.abs(player.speed) * 0.12), 2.8, delta);
  camera.updateProjectionMatrix();
}

function updateHud(delta: number): void {
  if (toastTimer > 0) {
    toastTimer -= delta;
    if (toastTimer <= 0) toast.classList.add("hidden");
  }
  if (!player || currentState !== "race") return;
  if (freeRoam && roamState) {
    raceTime += delta;
    mapDisplay?.update(roamState.x, roamState.z, roamState.yaw, delta);
    return;
  }
  if (!raceStarted) {
    countdownElapsed += delta;
    const value = 3 - Math.floor(countdownElapsed);
    if (value > 0) statusLine.textContent = "RACE STARTS IN " + value;
    else if (countdownElapsed < 3.5) statusLine.textContent = "GO!";
    else {
      raceStarted = true;
      statusLine.textContent = "";
    }
  } else {
    raceTime += delta;
  }
  timeReadout.textContent = formatTime(raceTime);
  lapReadout.textContent = "LAP " + lap + " / " + selectedTrack.laps;
  updatePositionReadout();
  uiTimer += delta;
  if (uiTimer > 0.1) {
    uiTimer = 0;
    const targetIndex = (nextCheckpoint % totalCheckpoints) + 1;
    statusLine.textContent = raceStarted ? "CHECKPOINT " + targetIndex + " / " + totalCheckpoints : statusLine.textContent;
  }
}

function updateRevHud(): void {
  const spec = cars[selectedCar];
  const rpmRatio = THREE.MathUtils.clamp((drivetrain.rpm - spec.idleRpm) / (spec.redlineRpm - spec.idleRpm), 0, 1);
  rpmReadout.textContent = (Math.round(drivetrain.rpm / 100) * 100).toLocaleString("en-US");
  gearReadout.textContent = drivetrain.gear < 0 ? "R" : String(drivetrain.gear);
  rpmArc.style.strokeDashoffset = String(191.64 * (1 - rpmRatio));
  rpmNeedle.style.transform = "rotate(" + (-90 + rpmRatio * 180) + "deg)";
  revHud.setAttribute("aria-label", Math.round(drivetrain.rpm) + " RPM, gear " + gearReadout.textContent);
  revHud.classList.toggle("near-redline", rpmRatio >= 0.88);
  const lightsOn = Math.round(rpmRatio * revShiftLights.length);
  revShiftLights.forEach((light, index) => light.classList.toggle("lit", index < lightsOn));
}

function updateSoundButton(): void {
  soundButton.disabled = !engineAudio.supported;
  soundButton.setAttribute("aria-pressed", String(engineAudio.muted));
  soundButton.title = !engineAudio.supported ? "Audio unavailable" : engineAudio.muted ? "Unmute engine sound" : "Mute engine sound";
}

function updateMusicControls(): void {
  const { volume, muted, status } = music.settings;
  document.querySelectorAll<HTMLButtonElement>("[data-music-toggle]").forEach((button) => {
    button.textContent = muted ? "Music off" : "Music on";
    button.setAttribute("aria-pressed", String(!muted));
    button.disabled = !engineAudio.supported;
  });
  document.querySelectorAll<HTMLInputElement>("[data-music-volume]").forEach((input) => {
    input.value = String(volume);
    input.disabled = !engineAudio.supported;
  });
  document.querySelectorAll<HTMLOutputElement>("[data-music-value]").forEach((output) => {
    output.value = `${volume}%`;
  });
  document.querySelectorAll<HTMLElement>("[data-music-status]").forEach((label) => {
    label.hidden = status !== "unavailable";
  });
}

function setSelectedTrack(id: TrackId): void {
  document.querySelectorAll<HTMLButtonElement>(".race-card").forEach((card) => {
    card.classList.toggle("selected", card.dataset.track === id);
  });
  selectedTrack = trackDefinitions[id];
  syncUi();
}

function renderFrame(): void {
  const frameStart = performanceDisplay ? performance.now() : 0;
  requestAnimationFrame(renderFrame);
  clock.update();
  const rawDelta = Math.min(clock.getDelta(), 1);
  const delta = Math.min(rawDelta, 0.05);
  const pad = readGamepad();
  averageFrame += (Math.min(rawDelta, 0.2) - averageFrame) * 0.075;
  performanceCheckElapsed += rawDelta;
  if (performanceCheckElapsed >= 1.5) {
    performanceCheckElapsed = 0;
    if (averageFrame > 1 / 48 && renderScale > 0.76) {
      renderScale = Math.max(0.76, renderScale - 0.12);
      renderer.setPixelRatio(renderScale);
      lightingPipeline?.resize();
    } else if (averageFrame < 1 / 58 && renderScale < baseRenderScale) {
      renderScale = Math.min(baseRenderScale, renderScale + 0.04);
      renderer.setPixelRatio(renderScale);
      lightingPipeline?.resize();
    }
  }
  if (currentState === "race" && player) {
    updateHud(Math.min(rawDelta, 0.1));
    if (raceStarted) {
      const step = 1 / 60;
      simulationAccumulator = Math.min(0.1, simulationAccumulator + Math.min(rawDelta, 0.1));
      while (simulationAccumulator + 1e-9 >= step && currentState === "race") {
        if (freeRoam) updateRoamPlayer(step, pad);
        else updatePlayer(step, pad);
        if (currentState !== "race") break;
        if (!freeRoam) {
          const throttleHeld = (keys.has("KeyW") || keys.has("ArrowUp") || (pad?.buttons[7]?.value ?? 0) > 0.05) &&
            !keys.has("KeyS") && !keys.has("ArrowDown") && (pad?.buttons[6]?.value ?? 0) < 0.05;
          drivetrain.update(player.speed, throttleHeld, step);
          updateOpponents(step);
        }
        simulationAccumulator -= step;
      }
      if (freeRoam) renderRoamPose(Math.max(0, simulationAccumulator / step));
    }
    if (currentState === "race" && player) {
      const throttleHeld = raceStarted && (keys.has("KeyW") || keys.has("ArrowUp") || (pad?.buttons[7]?.value ?? 0) > 0.05) &&
        !keys.has("KeyS") && !keys.has("ArrowDown") && (pad?.buttons[6]?.value ?? 0) < 0.05;
      speedReadout.textContent = String(Math.round(Math.abs(player.speed) * 3.6)).padStart(3, "0");
      updateRevHud();
      engineAudio.update(drivetrain.rpm, throttleHeld, player.speed);
    }
  } else if (currentState === "menu" && !menuWorldPreview) {
    const previewTarget = new THREE.Vector3(0, 16, 55);
    camera.position.x = THREE.MathUtils.damp(camera.position.x, 230 * Math.sin(menuPreviewYaw), 0.5, delta);
    camera.position.y = THREE.MathUtils.damp(camera.position.y, 90, 0.5, delta);
    camera.position.z = THREE.MathUtils.damp(camera.position.z, 260 * Math.cos(menuPreviewYaw), 0.5, delta);
    camera.lookAt(previewTarget);
  } else if (currentState === "paused" && player) {
    updateCamera(delta);
  }
  updateCamera(delta);
  if (menuWorldPreview && openWorldView && currentState === "menu") openWorldView.update(delta, previewFocus, camera);
  if (freeRoam && openWorldView && player && currentState === "race")
    openWorldView.update(delta, player.root.position, camera);
  if (freeRoam && traffic && player && currentState === "race") {
    traffic.render();
    traffic.updateAudio(player.root.position.x, player.root.position.z, player.yaw);
  }
  if (lightingPipeline) {
    try { lightingPipeline.render(); }
    catch (error) {
      console.warn("Screen-space lighting failed. Using standard lighting.", error);
      lightingPipeline.dispose();
      lightingPipeline = null;
      setLightingStatus("unavailable");
      renderer.render(scene, camera);
    }
  } else renderer.render(scene, camera);
  performanceDisplay?.record(rawDelta, performance.now() - frameStart, renderer, scene, openWorldView?.lastTileMs);
}

function handleResize(): void {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(renderScale);
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  lightingPipeline?.resize();
}

document.querySelectorAll<HTMLButtonElement>(".race-card").forEach((card) => {
  card.addEventListener("click", () => setSelectedTrack(card.dataset.track as TrackId));
});
document.querySelectorAll<HTMLButtonElement>(".car-card").forEach((card) => {
  card.addEventListener("click", () => {
    if (isCarId(card.dataset.car)) selectCar(card.dataset.car);
  });
});
startButton.addEventListener("click", () => {
  if (!startButton.disabled) startRace(selectedTrack.id);
});
roamButton.addEventListener("click", startFreeRoam);
document.querySelector<HTMLButtonElement>("#roam-map-button")!.addEventListener("click", openMap);
document.querySelector<HTMLButtonElement>("#close-map")!.addEventListener("click", closeMap);
document.querySelector<HTMLSelectElement>("#weather-select")!.addEventListener("change", event => {
  const value = (event.currentTarget as HTMLSelectElement).value;
  if (value === "auto" || value === "clear" || value === "rain" || value === "snow") openWorldView?.setWeather(value);
});
canvas.addEventListener("pointerdown", event => {
  if (!freeRoam || currentState !== "race" || event.button !== 0) return;
  draggingCamera = true;
  canvas.setPointerCapture(event.pointerId);
});
canvas.addEventListener("pointermove", event => {
  if (!draggingCamera || currentState !== "race") return;
  cameraOrbit -= event.movementX * 0.008;
  cameraHeight = THREE.MathUtils.clamp(cameraHeight + event.movementY * 0.045, -2.5, 9);
});
const stopCameraDrag = () => { draggingCamera = false; };
canvas.addEventListener("pointerup", stopCameraDrag);
canvas.addEventListener("pointercancel", stopCameraDrag);
canvas.addEventListener("wheel", event => {
  if (!freeRoam || currentState !== "race") return;
  event.preventDefault();
  cameraDistance = THREE.MathUtils.clamp(cameraDistance + event.deltaY * 0.012, 6, 23);
}, { passive: false });
document.querySelector<HTMLButtonElement>("#pause-button")!.addEventListener("click", pauseRace);
soundButton.addEventListener("click", (event) => {
  engineAudio.toggleMute();
  updateSoundButton();
  if (event.detail > 0) soundButton.blur();
});
document.querySelectorAll<HTMLButtonElement>("[data-music-toggle]").forEach((button) => {
  button.addEventListener("click", () => {
    music.toggleMute();
    updateMusicControls();
  });
});
document.querySelectorAll<HTMLInputElement>("[data-music-volume]").forEach((input) => {
  input.addEventListener("input", () => {
    music.setVolume(Number(input.value));
    updateMusicControls();
  });
});
document.querySelector<HTMLButtonElement>("#resume-button")!.addEventListener("click", resumeRace);
document.querySelector<HTMLButtonElement>("#restart-button")!.addEventListener("click", restartRace);
document.querySelector<HTMLButtonElement>("#menu-button")!.addEventListener("click", showMenu);
document.querySelector<HTMLButtonElement>("#again-button")!.addEventListener("click", restartRace);
document.querySelector<HTMLButtonElement>("#change-race-button")!.addEventListener("click", showMenu);
window.addEventListener("resize", handleResize);
window.addEventListener("keydown", (event) => {
  if (document.querySelector("dialog[data-graphics-dialog][open]")) return;
  if (event.code === "KeyM" && !event.repeat && freeRoam) {
    event.preventDefault();
    if (currentState === "map") closeMap();
    else if (currentState === "race") openMap();
    return;
  }
  if (event.code === "Escape" && currentState === "map") {
    event.preventDefault(); closeMap(); return;
  }
  if (event.code === "Space" && event.target instanceof HTMLElement && event.target.closest("button, select")) return;
  if (currentState === "race" && raceStarted && (event.code === "KeyQ" || event.code === "KeyE")) {
    event.preventDefault();
    if (!event.repeat) {
      if (event.code === "KeyQ") drivetrain.shiftUp();
      else if (drivetrain.shiftDown()) engineAudio.downshift();
    }
    return;
  }
  if (currentState === "race" && ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(event.code)) event.preventDefault();
  if (event.code === "Escape") {
    if (currentState === "race") pauseRace();
    else if (currentState === "paused") resumeRace();
    return;
  }
  if (currentState === "race") keys.add(event.code);
});
window.addEventListener("keyup", (event) => keys.delete(event.code));
window.addEventListener("blur", () => { keys.clear(); draggingCamera = false; gamepadButtons = []; });
document.addEventListener("visibilitychange", () => {
  if (document.hidden && currentState === "race") pauseRace();
});

applyGraphics();
subscribeGraphics(applyGraphics);
updateSoundButton();
music.onStatusChange = updateMusicControls;
updateMusicControls();
updateCarPicker();
buildWorld(trackDefinitions.city);
void loadCarModels();
void loadNatureLibrary();
requestAnimationFrame(() => {
  renderFrame();
});
}

void boot().catch(error => {
  console.error("Game initialization failed.", error);
  const loading = document.querySelector<HTMLElement>("#loading")!;
  loading.classList.remove("done");
  const copy = document.querySelector<HTMLElement>("#loading-copy")!;
  copy.textContent = "Graphics could not start. Enable WebGL 2 or WebGPU and try again.";
  const retry = document.createElement("button");
  retry.className = "secondary-button";
  retry.textContent = "RETRY";
  retry.addEventListener("click", () => location.reload());
  loading.append(retry);
});
