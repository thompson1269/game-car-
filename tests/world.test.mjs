import { after, test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

const server = await createServer({
  appType: "custom", configFile: false, optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false, ws: false }, logLevel: "error",
});
after(() => server.close());
const { worldModel: world, WorldModel, TILE_COUNT } = await server.ssrLoadModule("/src/world/world.ts");
const { defaultManifest, validateManifest } = await server.ssrLoadModule("/src/world/manifest.ts");
const { generateTile } = await server.ssrLoadModule("/src/world/tiles.ts");
const { findRoute, distanceToRoute, roadPoint } = await server.ssrLoadModule("/src/world/navigation.ts");
const { validateRoads } = await server.ssrLoadModule("/src/world/validation.ts");
const { CollisionGrid } = await server.ssrLoadModule("/src/world/collisions.ts");
const { stepRoamVehicle } = await server.ssrLoadModule("/src/simulation/roam-vehicle.ts");
const { Drivetrain } = await server.ssrLoadModule("/src/drivetrain.ts");
const { cars } = await server.ssrLoadModule("/src/cars.ts");

test("the world manifest is valid, connected and has no unmarked crossings or steep roads", () => {
  assert.equal(validateManifest(defaultManifest), true);
  assert.equal(validateManifest({ ...defaultManifest, version: 9 }), false);
  const found = new Set([defaultManifest.roads.nodes[0].id]);
  for (let i = 0; i < world.nodes.size; i++) for (const r of world.roads) {
    if (found.has(r.edge.from) || found.has(r.edge.to)) { found.add(r.edge.from); found.add(r.edge.to); }
  }
  assert.equal(found.size, world.nodes.size);
  assert.deepEqual(validateRoads(world).filter(w => /Grade|Crosses/.test(w.message)), []);
  for (const r of world.roads) for (const p of r.samples) {
    assert.ok(Math.abs(world.height(p.x, p.z) - p.y) < 0.35, r.edge.id + " road contact");
  }
});

test("tile generation is deterministic and adjacent high-detail edges match", () => {
  const a = generateTile(1, 2, "high"), again = generateTile(1, 2, "high");
  const b = generateTile(2, 2, "high");
  assert.deepEqual(a.positions, again.positions);
  assert.deepEqual(a.colors, again.colors);
  assert.deepEqual(a.placements, again.placements);
  for (let z = 0; z < a.resolution; z++) {
    const left = (z * a.resolution + a.resolution - 1) * 3, right = z * b.resolution * 3;
    assert.deepEqual(a.positions.slice(left, left + 3), b.positions.slice(right, right + 3));
  }
  const alternate = new WorldModel({ ...defaultManifest, seed: defaultManifest.seed + 1 });
  assert.notEqual(world.naturalHeight(130, 190), alternate.naturalHeight(130, 190));
  assert.equal(TILE_COUNT, 5);
});

test("GPS connects city, coast and mountain roads and handles same-edge routes", () => {
  const start = { x: world.nodes.get("S0_2")[0], z: world.nodes.get("S0_2")[2] };
  const end = { x: world.nodes.get("R")[0], z: world.nodes.get("R")[2] };
  const route = findRoute(world, start, end);
  assert.ok(route && route.distance > 500 && route.points.length > 100);
  assert.ok(distanceToRoute(start, route) < 1);
  assert.ok(distanceToRoute({ x: 600, z: 600 }, route) > 40);
  const road = world.roads[0], a = roadPoint(road, 10), b = roadPoint(road, 40);
  assert.ok(Math.abs(findRoute(world, a, b).distance - 30) < 0.01);
});

test("free-roam steering, acceleration and swept collisions work", () => {
  const grid = new CollisionGrid();
  grid.add({ kind: "building", x: 0, z: 0, sx: 4, sy: 10, sz: 4, yaw: 0, y: 12, color: 0 });
  const hit = grid.resolve(-6, 0, 6, 0);
  assert.equal(hit.hit, true);
  assert.ok(hit.x < -2);
  const drive = new Drivetrain(); drive.reset(cars["gr-gt"]);
  const r = world.roads.find(r => r.edge.id === "A-B"), p = roadPoint(r, 30);
  const state = { x: p.x, z: p.z, y: p.y + 0.05, yaw: Math.atan2(p.dx, p.dz), speed: 10, pitch: 0, roll: 0 };
  const next = stepRoamVehicle(state, { throttle: 1, brake: 0, steer: 1, handbrake: false }, 1 / 60, cars["gr-gt"], drive, world, new CollisionGrid());
  assert.ok(next.speed > state.speed);
  assert.ok(next.yaw > state.yaw);
  assert.ok(Math.abs(next.y - world.height(next.x, next.z) - 0.05) < 0.001);
});
