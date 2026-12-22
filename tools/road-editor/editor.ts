import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import "./editor.css";
import { defaultManifest, validateManifest, type RoadClass, type RoadEdge, type Vec3, type WorldManifest } from "../../src/world/manifest";
import { WorldModel, clamp, WORLD_MIN, WORLD_MAX } from "../../src/world/world";
import { roadPoint } from "../../src/world/navigation";
import { validateRoads } from "../../src/world/validation";

type Selection = { kind: "node" | "edge" | "point"; id: string; index?: number } | null;
type Mode = "select" | "node" | "connect";
const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const plan = element<HTMLCanvasElement>("plan"), viewport = element<HTMLDivElement>("viewport");
const inspector = element<HTMLDivElement>("selection"), warnings = element<HTMLDivElement>("warnings");
const copy = <T>(v: T): T => structuredClone(v);
let manifest = copy(defaultManifest), model = new WorldModel(manifest);
let history: WorldManifest[] = [copy(manifest)], historyIndex = 0;
let selection: Selection = null, mode: Mode = "select", connectFrom: string | null = null;
let drag: { selection: NonNullable<Selection>; changed: boolean } | null = null;
let preview = false, previewDistance = 0, previewRoad = model.roads[0];
let mapScale = 1, mapLeft = 0, mapTop = 0;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x99b8c8);
scene.fog = new THREE.Fog(0x99b8c8, 800, 2000);
const camera = new THREE.PerspectiveCamera(54, 1, 0.5, 2600);
camera.position.set(700, 760, 820);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.outputColorSpace = THREE.SRGBColorSpace;
viewport.append(renderer.domElement);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 12, 0); controls.enableDamping = true; controls.maxDistance = 1900; controls.update();
scene.add(new THREE.HemisphereLight(0xd8ecff, 0x637653, 1.7));
const sun = new THREE.DirectionalLight(0xffedce, 2.5);
sun.position.set(-200, 600, 250); scene.add(sun);
let worldGroup = new THREE.Group(); scene.add(worldGroup);
let terrainImage = document.createElement("canvas");

function pointFor(s: Selection): Vec3 | null {
  if (!s) return null;
  if (s.kind === "node") return manifest.roads.nodes.find(n => n.id === s.id)?.position ?? null;
  if (s.kind === "point") return manifest.roads.edges.find(e => e.id === s.id)?.points[s.index!] ?? null;
  return null;
}
function edgeFor(s: Selection): RoadEdge | undefined {
  return s && s.kind !== "node" ? manifest.roads.edges.find(e => e.id === s.id) : undefined;
}
function id(prefix: string): string {
  const used = new Set([...manifest.roads.nodes.map(n => n.id), ...manifest.roads.edges.map(e => e.id)]);
  let i = 1; while (used.has(prefix + i)) i++;
  return prefix + i;
}
function disposeGroup(group: THREE.Group): void {
  group.traverse(o => {
    if (!(o instanceof THREE.Mesh || o instanceof THREE.Line)) return;
    o.geometry.dispose();
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) m.dispose();
  });
  group.removeFromParent();
}
function rebuildScene(): void {
  disposeGroup(worldGroup);
  worldGroup = new THREE.Group(); scene.add(worldGroup);
  const n = 161, positions = new Float32Array(n * n * 3), colors = new Float32Array(n * n * 3), indices: number[] = [];
  const green = new THREE.Color(0x688e50), stone = new THREE.Color(0x87897c), snow = new THREE.Color(0xdce5e7), sand = new THREE.Color(0xb5a984);
  const color = new THREE.Color();
  for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
    const wx = WORLD_MIN + x * 8, wz = WORLD_MIN + z * 8, h = model.height(wx, wz);
    const i = (z * n + x) * 3;
    positions.set([wx, h - 0.15, wz], i);
    color.copy(green).lerp(stone, clamp((h - 45) / 35, 0, 1)).lerp(snow, clamp((h - 72) / 25, 0, 1));
    if (h < 3) color.copy(sand).lerp(new THREE.Color(0x3d8196), clamp(-h / 5, 0, 1));
    colors.set([color.r, color.g, color.b], i);
    if (x < n - 1 && z < n - 1) { const a = z * n + x; indices.push(a, a + n, a + 1, a + 1, a + n, a + n + 1); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3)); g.setIndex(indices); g.computeVertexNormals();
  worldGroup.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 })));
  for (const r of model.roads) {
    const p: number[] = [], idx: number[] = [];
    for (let i = 0; i < r.samples.length; i++) {
      const s = r.samples[i], w = r.edge.width / 2;
      p.push(s.x - s.dz * w, s.y + 0.25, s.z + s.dx * w, s.x + s.dz * w, s.y + 0.25, s.z - s.dx * w);
      if (i) { const a = (i - 1) * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); geo.setIndex(idx); geo.computeVertexNormals();
    const selected = selection?.kind !== "node" && selection?.id === r.edge.id;
    worldGroup.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: selected ? 0xd5f568 : 0x495256, side: THREE.DoubleSide })));
  }
  addHandles();
}
function addHandles(): void {
  const handle = (p: Vec3, selected: boolean, radius: number) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(radius, 8, 6), new THREE.MeshBasicMaterial({ color: selected ? 0xffd85e : 0xe8f2dc }));
    m.position.set(p[0], p[1] + 2, p[2]); worldGroup.add(m);
  };
  for (const n of manifest.roads.nodes) handle(n.position, selection?.kind === "node" && selection.id === n.id, 2);
  const edge = edgeFor(selection);
  edge?.points.forEach((p, i) => handle(p, selection?.kind === "point" && selection.index === i, 1.7));
}
function rebuild(): void {
  model = new WorldModel(manifest);
  if (!model.roads.some(r => r.edge.id === previewRoad?.edge.id)) previewRoad = model.roads[0];
  else previewRoad = model.roads.find(r => r.edge.id === previewRoad.edge.id)!;
  paintTerrain(); rebuildScene(); drawPlan(); showSelection(); showWarnings(); updateHistory();
}
function commit(): void {
  if (!validateManifest(manifest)) { manifest = copy(history[historyIndex]); selection = null; }
  else {
    history.splice(historyIndex + 1); history.push(copy(manifest));
    if (history.length > 60) history.shift();
    historyIndex = history.length - 1;
  }
  rebuild();
}
function updateHistory(): void {
  element<HTMLButtonElement>("undo").disabled = historyIndex <= 0;
  element<HTMLButtonElement>("redo").disabled = historyIndex >= history.length - 1;
}
function undo(delta: number): void {
  const next = historyIndex + delta;
  if (next < 0 || next >= history.length) return;
  historyIndex = next; manifest = copy(history[historyIndex]); selection = null; preview = false; controls.enabled = true; rebuild();
  element<HTMLButtonElement>("preview").textContent = "Drive preview";
}
function paintTerrain(): void {
  const n = 320;
  terrainImage = document.createElement("canvas"); terrainImage.width = terrainImage.height = n;
  const ctx = terrainImage.getContext("2d")!, img = ctx.createImageData(n, n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = WORLD_MIN + i * 1280 / n, z = WORLD_MIN + j * 1280 / n, h = model.height(x, z);
    const light = clamp(0.88 + (model.height(x - 3, z - 3) - h) * 0.07, 0.65, 1.18);
    const c = h < 0 ? [54, 109, 130] : h > 78 ? [203, 214, 207] : h > 48 ? [112, 131, 113] : [88, 128, 80];
    const k = (j * n + i) * 4;
    img.data[k] = c[0] * light; img.data[k + 1] = c[1] * light; img.data[k + 2] = c[2] * light; img.data[k + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}
function drawPlan(): void {
  const rect = plan.getBoundingClientRect(), dpr = Math.min(devicePixelRatio, 2);
  plan.width = Math.max(1, rect.width * dpr); plan.height = Math.max(1, rect.height * dpr);
  const ctx = plan.getContext("2d")!;
  const size = Math.min(plan.width, plan.height) - 20 * dpr;
  mapScale = size / 1280; mapLeft = (plan.width - size) / 2; mapTop = (plan.height - size) / 2;
  const px = (x: number) => mapLeft + (x - WORLD_MIN) * mapScale;
  const pz = (z: number) => mapTop + (z - WORLD_MIN) * mapScale;
  ctx.fillStyle = "#17231d"; ctx.fillRect(0, 0, plan.width, plan.height);
  ctx.drawImage(terrainImage, mapLeft, mapTop, size, size);
  ctx.strokeStyle = "rgba(255,255,255,.15)"; ctx.lineWidth = dpr;
  for (let i = 0; i <= 5; i++) {
    const x = mapLeft + size * i / 5, y = mapTop + size * i / 5;
    ctx.beginPath(); ctx.moveTo(x, mapTop); ctx.lineTo(x, mapTop + size); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(mapLeft, y); ctx.lineTo(mapLeft + size, y); ctx.stroke();
  }
  for (const r of model.roads) {
    const selected = selection?.kind !== "node" && selection?.id === r.edge.id;
    ctx.beginPath(); r.samples.forEach((p, i) => i ? ctx.lineTo(px(p.x), pz(p.z)) : ctx.moveTo(px(p.x), pz(p.z)));
    ctx.strokeStyle = selected ? "#e0fc78" : "#e6dfc6"; ctx.lineWidth = selected ? 3 * dpr : 1.5 * dpr; ctx.stroke();
  }
  const handle = (p: Vec3, active: boolean) => {
    ctx.beginPath(); ctx.arc(px(p[0]), pz(p[2]), (active ? 5.5 : 3.3) * dpr, 0, Math.PI * 2);
    ctx.fillStyle = active ? "#ffce59" : "#f0f5de"; ctx.fill(); ctx.strokeStyle = "#25382c"; ctx.stroke();
  };
  for (const n of manifest.roads.nodes) handle(n.position, selection?.kind === "node" && selection.id === n.id || connectFrom === n.id);
  edgeFor(selection)?.points.forEach((p, i) => handle(p, selection?.kind === "point" && selection.index === i));
  if (drag) {
    const p = pointFor(drag.selection);
    if (p) handle(p, true);
  }
}
function mapPosition(e: PointerEvent): { x: number; z: number; px: number; py: number } {
  const r = plan.getBoundingClientRect(), px = (e.clientX - r.left) * plan.width / r.width, py = (e.clientY - r.top) * plan.height / r.height;
  return { x: clamp(WORLD_MIN + (px - mapLeft) / mapScale, WORLD_MIN, WORLD_MAX),
    z: clamp(WORLD_MIN + (py - mapTop) / mapScale, WORLD_MIN, WORLD_MAX), px, py };
}
function pick(x: number, z: number): Selection {
  const tolerance = 9 * Math.min(devicePixelRatio, 2) / mapScale;
  let best = tolerance, hit: Selection = null;
  for (const n of manifest.roads.nodes) {
    const d = Math.hypot(x - n.position[0], z - n.position[2]);
    if (d < best) { best = d; hit = { kind: "node", id: n.id }; }
  }
  const e = edgeFor(selection);
  e?.points.forEach((p, i) => {
    const d = Math.hypot(x - p[0], z - p[2]);
    if (d < best) { best = d; hit = { kind: "point", id: e.id, index: i }; }
  });
  if (hit) return hit;
  const road = model.nearestRoad(x, z, true);
  return road && road.distance < tolerance ? { kind: "edge", id: road.road.edge.id } : null;
}
function inputField(label: string, value: number, onChange: (v: number) => void, step = 1): void {
  const row = document.createElement("label"), input = document.createElement("input");
  row.append(label); input.type = "number"; input.step = String(step); input.value = String(Math.round(value * 100) / 100);
  input.addEventListener("change", () => { const v = Number(input.value); if (Number.isFinite(v)) { onChange(v); commit(); } });
  row.append(input); inspector.append(row);
}
function button(label: string, action: () => void): void {
  const b = document.createElement("button"); b.textContent = label; b.addEventListener("click", action); inspector.append(b);
}
function showSelection(): void {
  inspector.replaceChildren();
  if (!selection) { inspector.textContent = "Nothing selected"; return; }
  const title = document.createElement("strong"); title.textContent = selection.kind + " · " + selection.id; inspector.append(title);
  const point = pointFor(selection);
  if (point) {
    inputField("X", point[0], v => point[0] = clamp(v, -640, 640));
    inputField("Elevation", point[1], v => point[1] = clamp(v, -50, 500), 0.5);
    inputField("Z", point[2], v => point[2] = clamp(v, -640, 640));
  }
  const edge = edgeFor(selection);
  if (edge) {
    inputField("Width", edge.width, v => edge.width = clamp(v, 4, 30), 0.5);
    const row = document.createElement("label"), select = document.createElement("select"); row.append("Road class");
    for (const name of ["city", "country", "coast", "mountain"] as RoadClass[]) {
      const o = document.createElement("option"); o.value = o.textContent = name; select.append(o);
    }
    select.value = edge.roadClass; select.onchange = () => { edge.roadClass = select.value as RoadClass; commit(); };
    row.append(select); inspector.append(row);
    const laneRow = document.createElement("label"), lanes = document.createElement("select");
    laneRow.append("Lanes");
    for (const count of [2, 4]) {
      const o = document.createElement("option"); o.value = o.textContent = String(count); lanes.append(o);
    }
    lanes.value = String(edge.lanes);
    lanes.onchange = () => { edge.lanes = Number(lanes.value) as 2 | 4; commit(); };
    laneRow.append(lanes); inspector.append(laneRow);
    button("Add control point", () => {
      const r = model.roads.find(r => r.edge.id === edge.id)!;
      const p = roadPoint(r, r.length / 2);
      edge.points.splice(Math.floor(edge.points.length / 2), 0, [p.x, p.y, p.z]); commit();
    });
    button("Split at midpoint", () => {
      const r = model.roads.find(r => r.edge.id === edge.id)!;
      const p = roadPoint(r, r.length / 2), node = id("N"), newEdge = id("E"), to = edge.to;
      const first: Vec3[] = [], second: Vec3[] = [];
      for (const c of edge.points) {
        let best = Infinity, distance = 0;
        for (const s of r.samples) { const d = Math.hypot(s.x - c[0], s.z - c[2]); if (d < best) { best = d; distance = s.distance; } }
        (distance < r.length / 2 ? first : second).push(c);
      }
      manifest.roads.nodes.push({ id: node, position: [p.x, p.y, p.z] });
      edge.to = node; edge.points = first;
      manifest.roads.edges.push({ ...edge, id: newEdge, from: node, to, points: second });
      selection = { kind: "node", id: node }; commit();
    });
    if (selection.kind === "point") button("Remove control point", () => { edge.points.splice(selection!.index!, 1); selection = { kind: "edge", id: edge.id }; commit(); });
  }
  if (selection.kind === "node" || selection.kind === "edge") button("Delete selection", () => {
    const s = selection!;
    if (s.kind === "node") {
      manifest.roads.nodes = manifest.roads.nodes.filter(n => n.id !== s.id);
      manifest.roads.edges = manifest.roads.edges.filter(e => e.from !== s.id && e.to !== s.id);
    } else manifest.roads.edges = manifest.roads.edges.filter(e => e.id !== s.id);
    selection = null; commit();
  });
}
function showWarnings(): void {
  const list = validateRoads(model);
  element("summary").textContent = manifest.roads.nodes.length + " nodes · " + model.roads.length + " roads · " + list.length + " warnings";
  warnings.replaceChildren();
  for (const w of list.slice(0, 60)) {
    const b = document.createElement("button"); b.textContent = w.edgeId + " · " + w.message;
    b.onclick = () => { selection = { kind: "edge", id: w.edgeId }; rebuildScene(); drawPlan(); showSelection(); };
    warnings.append(b);
  }
}

function select(s: Selection): void {
  selection = s;
  const edge = edgeFor(s);
  if (edge) previewRoad = model.roads.find(r => r.edge.id === edge.id)!;
  rebuildScene(); drawPlan(); showSelection();
}
function setMode(next: Mode): void {
  mode = next; connectFrom = null;
  document.querySelectorAll<HTMLButtonElement>("[data-mode]").forEach(b => b.classList.toggle("active", b.dataset.mode === next));
  element("hint").textContent = next === "node" ? "Click the map to place a junction." :
    next === "connect" ? "Click two junctions to connect them." : "Select a node, control point or road.";
  drawPlan();
}
document.querySelectorAll<HTMLButtonElement>("[data-mode]").forEach(b =>
  b.addEventListener("click", () => setMode(b.dataset.mode as Mode)));
plan.addEventListener("pointerdown", e => {
  const p = mapPosition(e), hit = pick(p.x, p.z);
  if (mode === "node") {
    const node = id("N");
    manifest.roads.nodes.push({ id: node, position: [p.x, model.height(p.x, p.z), p.z] });
    selection = { kind: "node", id: node }; commit(); setMode("select"); return;
  }
  if (mode === "connect") {
    if (hit?.kind !== "node") return;
    if (!connectFrom) {
      connectFrom = hit.id; selection = hit;
      element("hint").textContent = "Select the destination junction."; drawPlan(); return;
    }
    if (hit.id === connectFrom) return;
    if (!manifest.roads.edges.some(r => r.from === connectFrom && r.to === hit.id || r.to === connectFrom && r.from === hit.id)) {
      const edgeId = id("E");
      manifest.roads.edges.push({ id: edgeId, from: connectFrom, to: hit.id, points: [], roadClass: "country", width: 12, lanes: 2 });
      selection = { kind: "edge", id: edgeId }; commit();
    }
    setMode("select"); return;
  }
  select(hit);
  if (hit && (hit.kind === "node" || hit.kind === "point")) {
    drag = { selection: hit, changed: false };
    plan.setPointerCapture(e.pointerId);
  }
});
plan.addEventListener("pointermove", e => {
  if (!drag) return;
  const p = mapPosition(e), point = pointFor(drag.selection);
  if (!point) return;
  point[0] = p.x; point[2] = p.z; drag.changed = true; drawPlan();
});
function endDrag(): void {
  if (!drag) return;
  const changed = drag.changed; drag = null;
  if (changed) commit(); else drawPlan();
}
plan.addEventListener("pointerup", endDrag);
plan.addEventListener("pointercancel", endDrag);
element("undo").onclick = () => undo(-1);
element("redo").onclick = () => undo(1);
element("import").onclick = () => element<HTMLInputElement>("file").click();
element<HTMLInputElement>("file").onchange = async event => {
  const input = event.currentTarget as HTMLInputElement, file = input.files?.[0];
  if (!file) return;
  try {
    const parsed: unknown = JSON.parse(await file.text());
    if (!validateManifest(parsed)) throw new Error("Invalid world manifest.");
    manifest = copy(parsed); selection = null; preview = false; controls.enabled = true;
    element("preview").textContent = "Drive preview"; commit();
  } catch (error) { element("hint").textContent = error instanceof Error ? error.message : "Import failed."; }
  input.value = "";
};
element("export").onclick = () => {
  const blob = new Blob([JSON.stringify(manifest, null, 2) + "\n"], { type: "application/json" });
  const url = URL.createObjectURL(blob), link = document.createElement("a");
  link.href = url; link.download = "japan.json"; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
element("preview").onclick = () => {
  preview = !preview; previewDistance = 0;
  const edge = edgeFor(selection);
  previewRoad = model.roads.find(r => r.edge.id === edge?.id) ?? previewRoad ?? model.roads[0];
  controls.enabled = !preview;
  element("preview").textContent = preview ? "Stop preview" : "Drive preview";
};
window.addEventListener("keydown", e => {
  if ((e.target as HTMLElement).matches("input,select")) return;
  if ((e.ctrlKey || e.metaKey) && e.code === "KeyZ") { e.preventDefault(); undo(e.shiftKey ? 1 : -1); }
  if ((e.ctrlKey || e.metaKey) && e.code === "KeyY") { e.preventDefault(); undo(1); }
});
function resize(): void {
  const r = viewport.getBoundingClientRect();
  if (r.width && r.height) {
    renderer.setSize(r.width, r.height, false); camera.aspect = r.width / r.height; camera.updateProjectionMatrix();
  }
  drawPlan();
}
new ResizeObserver(resize).observe(viewport);
new ResizeObserver(drawPlan).observe(plan);
let last = performance.now();
function frame(now: number): void {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (preview && previewRoad) {
    previewDistance = (previewDistance + dt * 18) % Math.max(1, previewRoad.length);
    const p = roadPoint(previewRoad, previewDistance);
    const next = roadPoint(previewRoad, Math.min(previewRoad.length, previewDistance + 15));
    camera.position.set(p.x - p.dx * 9, p.y + 5, p.z - p.dz * 9);
    camera.lookAt(next.x, next.y + 1.5, next.z);
  } else controls.update();
  renderer.render(scene, camera);
}
rebuild(); resize(); requestAnimationFrame(frame);
