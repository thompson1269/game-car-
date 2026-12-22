# Apex Drive open-world blueprint

## Goal

Build an original Japanese-inspired driving world for Apex Drive. The first playable region covers 1,280 × 1,280 meters and connects a compact city, farmland, a coastal road and a mountain pass. Players can drive between regions without selecting another track or entering a loading screen. Existing Night District and Pine Ridge races remain available.

The reference is the variety and driving feel of a horizon-style racer. Use original geography, road layouts, names, signage and artwork. A browser can deliver a convincing PBR world with a carefully managed detail budget. The first release targets desktop browsers and keyboard or gamepad play.

## Starting point

The project already uses TypeScript, Vite and Three.js 0.184. Its WebGL renderer, generated race worlds, driving physics and UI currently share `src/main.ts`. The car profiles, drivetrain, engine audio and music live in separate modules. The existing game loads licensed car and nature models and uses instancing for scenery.

Extract the shared driving and rendering pieces in small steps. Keep the current race mode working while adding a separate free-roam entry point. Move the DOM menus and HUD to React DOM once the shared game loop has a stable interface. The simulation and renderer remain independent of React.

## World and coordinates

- Use meters, seconds and radians throughout the new world. World +Y is up, +X is east and +Z is south. Vehicles face local +Z.
- Divide the square world into a 5 × 5 grid of 256-meter tiles. Tile coordinates run from 0 through 4 on each axis. The northwest corner in X/Z coordinates is (-640, -640).
- Place the city in the west, farmland near the center, a coast on the east and mountain passes in the north. Connect the regions with a continuous road graph and at least one loop through all four.
- Generate a deterministic base height from the world seed, global X/Z coordinates and region masks. Build coastline and mountain shapes from those same global coordinates. Sample 65 × 65 heights per tile at 4-meter spacing so adjacent tiles share edge samples.
- Blend materials by slope, elevation and region. Place trees, rocks, crops and buildings with seeded rules and exclusion masks around roads, water and each other.
- Keep authoritative terrain and road sampling available to physics. Render meshes sample the same functions and road profiles. Tile boundaries never create separate height origins.

Use seeded integer-hash value noise with smooth interpolation for broad hills and smaller variations. Combine regional masks with the noise to form the northern mountains and eastern coastline. Keep the city plateau near 12 meters and the sea at 0 meters. Bake the seed and generation version into the manifest so later changes can preserve existing worlds.

## World generation and streaming

1. Load a versioned world manifest and the road graph at startup. Build a spatial index for road segments and static colliders.
2. Generate a tile's terrain, road segments and placement transforms in a worker. Return typed arrays and placement records. Load shared model and texture assets through a reference-counted cache.
3. Keep high detail within one tile of the player, and low detail out to two tiles. Prioritize the direction of travel and prefetch the next tile before crossing its boundary.
4. Track each tile as absent, queued, loading, ready or retiring. Cancel obsolete requests when possible and discard late results for tiles no longer wanted. Retain recently used tiles for three seconds to prevent rapid unloading at an edge.
5. Keep a low-detail terrain and collision representation available ahead of the player. If a tile is late, use that representation until detailed content arrives. Never allow the car to enter a tile without a valid ground surface.
6. Dispose tile-owned geometry and instance buffers on retirement. Release shared materials and textures only after their last user releases them. Bound the cache by a measured memory budget.

Use one instanced batch per compatible prop, material and tile. Create lower-detail meshes for distant buildings and vegetation. Frustum-cull tile groups and use distance fog to blend the far edge. A generated city block should reserve space for sidewalks, entrances and junctions before placing buildings.

## Roads and editor

Represent roads as a graph of shared junction nodes and edges. Edges carry centerline control points, width, lane count and road class. Endpoints reference node IDs so junction edits propagate to every connected edge.

```ts
type Vec3 = [number, number, number]
type RoadClass = "city" | "country" | "coast" | "mountain"

interface RoadNode {
  id: string
  position: Vec3
}

interface RoadEdge {
  id: string
  from: string
  to: string
  points: Vec3[] // Interior control points, ordered from `from` to `to`
  roadClass: RoadClass
  width: number
  lanes: 2 | 4
}

interface WorldManifest {
  version: 1
  seed: number
  tileSize: 256
  origin: [number, number]
  tilesPerAxis: 5
  roads: { nodes: RoadNode[]; edges: RoadEdge[] }
}
```

Use a centripetal spline for each horizontal centerline and an authored elevation profile. Sample road distance every 4 meters for geometry, navigation and collision. Start with 12-meter two-lane roads and 16-meter four-lane roads. Check grades against 8% for city and country roads and 12% for mountain roads. Report sharp curvature and crossing edges that lack a junction.

Generate a road ribbon, lane markings, curbs or shoulders and optional guardrails from the shared samples. Flatten terrain to the road elevation within the road width, then blend to the natural terrain over 12 meters. At junctions, generate a shared surface from the connected road edges and apply one junction elevation. Split geometry at tile boundaries while reusing the same edge samples on both sides.

Start the first loop with these junctions in world meters. The intermediate control points shape each edge around the terrain.

| Junction | X, Y, Z | Region |
| --- | --- | --- |
| A | -380, 12, 180 | City start |
| B | -210, 15, 20 | City edge |
| C | 30, 18, -30 | Farmland |
| D | 395, 7, 90 | Coast |
| E | 330, 18, -250 | Coastal foothills |
| F | 0, 55, -430 | Mountain pass |
| G | -320, 33, -350 | Mountain foothills |

Connect A–B–C–D–E–F–G–A and add B–G and C–E as secondary links. Validate sampled grades after spline interpolation. Move control points or adjust elevations when an edge exceeds its road-class limit.

Use these initial interior points and road classes. The city edge has four lanes and the other edges have two.

| Edge | Interior point (X, Y, Z) | Class |
| --- | --- | --- |
| A–B | -315, 13, 112 | city |
| B–C | -90, 16, -8 | country |
| C–D | 210, 12, 5 | country |
| D–E | 405, 12, -70 | coast |
| E–F | 175, 36, -365 | mountain |
| F–G | -160, 44, -440 | mountain |
| G–A | -425, 22, -90 | country |
| B–G | -282, 24, -180 | mountain |
| C–E | 180, 18, -155 | country |

Build a local editor at `tools/road-editor`. It opens the manifest, shows the terrain and road graph, and supports selecting nodes, adding edges, dragging control points, editing elevation and width, and connecting junctions. Show grade and curvature warnings in the viewport. Support undo and redo through edit commands, a drive-through preview, and JSON import and download. Export the same versioned format used by the game. Keep the editor out of the production game entry point.

Use the road graph for GPS. Snap the player and destination to their nearest edges, run A* using edge length as cost, and display the resulting route as a minimap polyline. Recalculate when the player leaves the route by more than 40 meters. Show an unavailable-route message when no connected path exists.

## Rendering

Use Three.js `WebGPURenderer` through an asynchronous renderer adapter. Await initialization before starting the frame loop. Allow the renderer's WebGL 2 backend and explicitly retry with `forceWebGL` if WebGPU initialization fails. Show a clear graphics-support message if both fail. The existing WebGL renderer remains in the race mode during migration.

Use standard PBR materials for roads, buildings and vegetation. Use physical clearcoat for car paint, separate glass and emissive lights. Build custom terrain and wet-road shading with Three.js TSL nodes where standard materials are insufficient. Move existing canvas textures through the adapter and replace calls that depend on WebGL-only renderer capabilities.

- Use a shared environment map for car reflections and a small set of regional reflection probes. Blend probe contributions as the car moves.
- Use a directional sun, sky fill and a camera-centered shadow region. Limit shadow updates and distance by quality setting.
- Animate sun direction, sky color and fog over a 20-minute day. Blend weather over 60 seconds between clear, rain and snow. Rain raises road wetness and lowers roughness. Snow coverage follows elevation and region.
- Add a restrained bloom pass for headlights and city signs after the base render is stable. Use reflections and material response as the baseline. Screen-space reflections can be explored after the WebGL 2 path meets its frame budget.
- Expose Balanced and Performance presets. Balanced uses full nearby detail and shadows. Performance reduces render scale, shadow distance, vegetation density and traffic count.

WebGPU support varies by browser and device. The [Three.js renderer documentation](https://threejs.org/docs/pages/WebGPURenderer.html) describes initialization and fallback behavior. The [TSL documentation](https://threejs.org/docs/pages/TSL.html) covers the node system used for custom materials.

## Driving and game loop

Run simulation at a fixed 60 Hz with an accumulator. Clamp a long frame to 100 ms, execute at most six simulation steps per frame, and interpolate transforms for rendering. Pause when the tab is hidden. Update the HUD and minimap at 10 Hz.

Extract the existing car profiles and drivetrain into a shared simulation module. In free roam, use meters per second for world motion and convert to km/h for the HUD. Keep the existing race travel scale in the legacy race adapter so the current races retain their feel. Tune free-roam acceleration and steering through repeatable tests.

Use a kinematic bicycle model with speed-dependent steering, braking, handbrake and surface grip. Sample road height and slope for the vehicle pose. Test swept vehicle bounds against nearby static colliders using a spatial grid. Resolve contact along the surface normal and reduce speed on impact. Reset to the last valid road position if the vehicle leaves the playable world.

Start with 12 ambient traffic cars in Balanced and six in Performance. Traffic follows lane paths from the road graph, slows for intersections and maintains a gap to the car ahead. Spawn and retire traffic outside the immediate camera area. Free-roam traffic and race opponents use the same visual car catalog.

Map keyboard controls to the existing W/A/S/D, arrows, Q/E, Space, R and Esc bindings. Use standard gamepad triggers for acceleration and braking, the left stick for steering and shoulder buttons for shifting. Apply a 0.15 stick dead zone. Mouse drag orbits the camera and the wheel adjusts distance. Release input on focus loss.

Reuse the engine and music audio systems. Add distance and direction to nearby traffic sounds, with a small active voice limit. Drive engine pitch from RPM and load. Fade audio when pausing or changing modes.

## Assets and delivery

Store source assets separately from generated runtime files. Record each asset's creator, source URL, license and modifications in a credits manifest. Use original, CC0 or suitably licensed assets for the new world. Preserve the existing car and tree credits.

Use GLB for static meshes and cars. Build the existing glTF Transform pipeline into a repeatable asset command that removes unused objects, deduplicates materials and applies Meshopt compression. Generate two or three levels of detail for large props. Use KTX2 textures for large repeated materials, with color-space settings appropriate to each texture. Initialize the KTX2 loader after the renderer and detect supported formats. Keep a PNG or WebP fallback for assets that need it.

Publish a manifest with asset paths, bounds, detail levels and credits. Use content-hashed filenames for generated assets and deploy the static build on Vercel. Load the first tile and car before enabling free roam. Fetch surrounding tiles in the background. Show progress and offer a retry when a required asset fails.

## Proposed folders

```text
src/
  app/                 entry point, modes and application state
  ui/                  React menus, HUD, minimap and settings
  render/              renderer adapter, lighting, materials and effects
  simulation/          fixed-step loop, vehicles and collisions
  world/               coordinates, terrain, roads and spatial indexes
  streaming/           tile scheduling, worker messages and asset cache
  traffic/             lane following and traffic lifecycle
  audio/               engine profiles, music and positional audio
  content/             typed manifests and credits
  workers/             terrain and placement generation
tools/road-editor/      local editor entry point and export
scripts/               asset conversion and world validation
public/world/          runtime manifests and tile assets
tests/                 simulation, generation and browser checks
```

Keep module boundaries explicit. Simulation consumes input and a world-sampling interface and returns vehicle state. Rendering consumes state and ready tile data. UI receives snapshots and sends commands for pause, mode changes and settings.

```ts
interface WorldSample {
  height: number
  normal: [number, number, number]
  surface: "asphalt" | "gravel" | "grass" | "snow" | "water"
  roadId?: string
}

interface WorldSampler {
  sample(x: number, z: number): WorldSample
}

interface TileRequest {
  x: number
  z: number
  detail: "high" | "low"
  generation: number
}

interface TileResult extends TileRequest {
  terrainPositions: Float32Array
  terrainIndices: Uint32Array
  placements: { assetId: string; transforms: Float32Array }[]
}
```

The streaming scheduler owns request generations and ignores stale worker results. Each placement transform uses 16 floats in column-major order. The renderer builds instance batches from these arrays. Physics samples the same global terrain and road functions used by the worker.

## Delivery milestones

1. **Shared foundation** — Extract the fixed-step loop, car simulation and input mapping. Run both existing races and their car-selection tests.
2. **World slice** — Generate a small city-to-country road segment with shared height sampling, tile boundaries and a drivable car. Verify road contact and uninterrupted crossings.
3. **Renderer migration** — Add WebGPU initialization and WebGL 2 fallback. Match the existing scene's car materials, lighting and shadows on both backends before enabling the new world.
4. **Complete region** — Build the 5 × 5 world, coastal and mountain routes, tile streaming, instanced scenery, the editor and GPS. Add traffic after road connectivity tests pass.
5. **Atmosphere and polish** — Add weather, the day cycle, audio placement and quality presets. Tune reflections and bloom against measured frame times.
6. **Release** — Test the static production build on desktop browsers. Add a Free Roam menu entry and keep the two existing races available.

## Acceptance and performance

- Generate the same terrain and placements twice from one seed. Compare tile edge heights and road positions on both sides of every boundary.
- Drive the full loop through all regions. Check road grades, intersection connections, collision surfaces, GPS rerouting and reset behavior.
- Test both cars, manual shifting, pause, music, gamepad disconnect and keyboard focus loss. Verify traffic respects lanes and intersections.
- Capture matching views on WebGPU and WebGL 2. Check paint, glass, road wetness, shadows, sky and text for missing materials or effects.
- Target 60 FPS at 1080p on a measured desktop GPU. Start with a 16.7 ms frame budget, roughly 6 ms for CPU work and 12 ms for GPU work with overlap. Record median and 95th-percentile frame times on named test hardware.
- Track draw calls, triangles, tile load time and estimated GPU memory. Start with 600 draw calls and 1.5 million visible triangles as upper budgets, then tune from measurements. Reduce quality automatically after sustained slow frames and restore it gradually.
- Test a slow tile response and a missing optional asset. The car stays on a valid surface, the game remains responsive and the UI offers a retry for required content.
