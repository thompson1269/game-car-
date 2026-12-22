# Open World Racing Game - Developer Guide

## 🌏 Project Overview

Building a Forza Horizon 6-inspired open-world racing game in the browser using **Three.js**, **WebGPU**, and **TypeScript**. The goal is to create a seamless Japanese-themed world with multiple biomes, realistic graphics, and smooth performance.

---

## 📋 What's Been Built So Far

### ✅ Core Racing System
- Three.js rendering engine with WebGPU support
- Car physics with manual transmission
- Engine audio system
- Music player with procedural scores
- Three distinct racing tracks (City, Pine Ridge, Moonrise Valley)

### ✅ Open World Foundation (NEW)
- **Chunk-based streaming system** (`src/world/chunk-manager.ts`)
  - Loads/unloads 500m chunks based on player distance
  - LOD (Level of Detail) system with 4 levels
  - Budget-limited loading (max 2 chunks per frame)
  - Automatic memory management

- **Road generation system** (`src/world/road-builder.ts`)
  - Spline-based road creation
  - Lane markings (center dashes, edge lines)
  - Guardrails and road props
  - Support for multiple road types (highway, street, mountain pass)

- **Chase camera system** (`src/core/chase-camera.ts`)
  - Smooth spring-based camera following
  - Speed-adaptive distance and height
  - Look-ahead for better driving feel

---

## 🗺️ World Architecture

### Chunk System

The world is divided into a grid of **500m x 500m chunks**:

```
┌─────┬─────┬─────┬─────┬─────┐
│ A1  │ A2  │ A3  │ A4  │ A5  │
├─────┼─────┼─────┼─────┼─────┤
│ B1  │ B2  │ B3  │ B4  │ B5  │
├─────┼─────┼─────┼─────┼─────┤
│ C1  │ C2  │ C3🚗│ C4  │ C5  │  ← Player in C3
├─────┼─────┼─────┼─────┼─────┤
│ D1  │ D2  │ D3  │ D4  │ D5  │
├─────┼─────┼─────┼─────┼─────┤
│ E1  │ E2  │ E3  │ E4  │ E5  │
└─────┴─────┴─────┴─────┴─────┘
```

**Loading Strategy:**
- **0-1000m**: LOD 0 (Full detail)
- **1000-1500m**: LOD 1 (High detail)
- **1500-2000m**: LOD 2 (Medium detail)
- **2000m+**: LOD 3 (Low detail)
- **3000m+**: Unloaded

### Road Network

Roads are created from **spline curves** (smooth paths):

```typescript
const mountainRoad: RoadSpline = {
  id: "touge-01",
  points: [
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(100, 50, 200),
    new THREE.Vector3(200, 100, 300),
    // ... more control points
  ],
  width: 14,
  type: "mountain-pass",
  divisions: 300, // Smoothness
};
```

**Automatic Features:**
- Asphalt surface with proper UVs
- Center lane dashes
- Edge lines
- Guardrails (for highways/mountain roads)
- Collision mesh

---

## 🎮 How to Use the New Systems

### Starting the Dev Server

```bash
npm install
npm run dev
```

The game will run on `http://localhost:5174`

### Integrating Open World Mode

To add open-world free roam to your existing game, you'll need to:

1. **Create a new world mode** in `src/main.ts`:

```typescript
import { ChunkManager } from "./world/chunk-manager";
import { RoadBuilder } from "./world/road-builder";
import { ChaseCamera } from "./core/chase-camera";

// In your game initialization:
const chunkManager = new ChunkManager(scene, {
  chunkSize: 500,
  loadRadius: 2000,
  unloadRadius: 3000,
  maxLoadPerFrame: 2,
});

// Generate test road network
const roadSplines = RoadBuilder.generateTestNetwork();
const roadNetwork = RoadBuilder.buildRoadNetwork(roadSplines);
scene.add(roadNetwork);

// Setup chase camera
const chaseCamera = new ChaseCamera(camera, {
  distance: 12,
  height: 4.5,
  lookAhead: 8,
  stiffness: 0.08,
  damping: 0.25,
});

chaseCamera.setTarget(player.root);

// In your game loop:
function update(delta: number) {
  // Update world streaming
  chunkManager.update(player.root.position);
  
  // Update chase camera
  chaseCamera.update(delta, player.speed);
  
  // ... rest of your game logic
}
```

2. **Add mode selection** to your menu (Race Mode vs Free Roam)

3. **Modify UI** to show minimap and compass for free roam

---

## 🛣️ Creating Custom Roads

### Example: Tokyo Highway Loop

```typescript
const tokyoHighway: RoadSpline = {
  id: "tokyo-loop",
  points: [
    new THREE.Vector3(-500, 10, -500),
    new THREE.Vector3(-300, 15, 500),
    new THREE.Vector3(300, 20, 600),
    new THREE.Vector3(500, 15, 0),
    new THREE.Vector3(300, 10, -600),
    new THREE.Vector3(-300, 5, -600),
  ],
  width: 18, // Wide highway
  type: "highway",
  divisions: 400,
};

const segment = RoadBuilder.buildRoad(tokyoHighway, asphaltTexture);
scene.add(segment.mesh);
```

### Example: Mountain Touge

```typescript
const tougePass: RoadSpline = {
  id: "mount-haruna",
  points: [
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(50, 20, 80),
    new THREE.Vector3(120, 50, 100),
    new THREE.Vector3(200, 90, 80),
    new THREE.Vector3(250, 130, 20),
    new THREE.Vector3(280, 180, -50),
  ],
  width: 12, // Narrow mountain road
  type: "mountain-pass",
  divisions: 350,
};

const segment = RoadBuilder.buildRoad(tougePass, asphaltTexture);
scene.add(segment.mesh);
```

---

## 🎨 Graphics Settings

### Current Rendering Setup

**Renderer:**
- WebGPU with WebGL 2 fallback
- Shadow mapping (2048x2048)
- Tone mapping (ACES Filmic)
- Anisotropic filtering

**Materials:**
- PBR (Physically Based Rendering)
- Metalness/Roughness workflow
- Normal maps, AO maps
- Emissive materials (neon lights)

**Post-Processing** (future):
- Screen-space reflections (SSR)
- Bloom
- Ambient occlusion (SSAO)
- Motion blur

---

## 📊 Performance Metrics

### Target Performance (RTX 3090)
- **FPS**: 60+ fps (16.67ms frame time)
- **Draw Calls**: <5000 per frame
- **Visible Triangles**: <5M
- **VRAM Usage**: <4GB

### Optimization Techniques
1. **Frustum Culling**: Automatically skip objects outside camera view
2. **LOD System**: Reduce detail for distant objects
3. **Instanced Rendering**: Reuse geometry for trees, grass, props
4. **Texture Compression**: KTX2 format (75% smaller)
5. **Chunk Streaming**: Only load nearby world sections

---

## 🗂️ Project Structure (Updated)

```
src/
├── core/
│   ├── chase-camera.ts        # 🆕 Smooth chase camera
│   └── engine.ts              # (future) Main game loop
│
├── world/                     # 🆕 Open world systems
│   ├── chunk-manager.ts       # World streaming
│   ├── road-builder.ts        # Road generation
│   ├── terrain-generator.ts   # (future) Heightmap terrain
│   └── city-builder.ts        # (future) Building placement
│
├── vehicles/
│   ├── vehicle.ts             # (exists) Base vehicle
│   ├── drivetrain.ts          # ✅ Manual transmission
│   └── physics.ts             # (future) Advanced physics
│
├── rendering/
│   └── post-processing.ts     # (future) Visual effects
│
└── main.ts                    # ✅ Current entry point
```

---

## 🚀 Next Steps

### Phase 1: Complete World Foundation (Current)
- [x] Chunk streaming system
- [x] Road generation
- [x] Chase camera
- [ ] Terrain with heightmaps
- [ ] Collision detection with roads
- [ ] Minimap UI

### Phase 2: City & Buildings
- [ ] Modular building system
- [ ] Procedural city layout
- [ ] Street lights and props
- [ ] Window materials (emissive)
- [ ] Tokyo-inspired landmarks

### Phase 3: Nature & Environment
- [ ] Instanced tree system
- [ ] Grass rendering
- [ ] Rock formations
- [ ] Cherry blossom effects
- [ ] Coastal scenery

### Phase 4: Advanced Graphics
- [ ] Screen-space reflections
- [ ] Wet road materials
- [ ] Dynamic weather
- [ ] Day/night cycle
- [ ] Volumetric fog

### Phase 5: Gameplay Features
- [ ] Traffic AI
- [ ] GPS navigation
- [ ] Photo mode
- [ ] Multiple vehicles
- [ ] Drift scoring

---

## 🎯 Immediate Next Task

**Goal**: Create a playable 2km x 2km test world with:
1. Terrain with height variation
2. A complete road network (highway + side roads)
3. Working chunk streaming
4. Chase camera following the car
5. Basic collision with terrain

**To implement this:**

```typescript
// 1. Generate terrain chunks
// 2. Create interconnected road network
// 3. Spawn player vehicle
// 4. Enable free-roam mode
```

---

## 📚 Resources

### Documentation
- [Three.js Docs](https://threejs.org/docs/)
- [WebGPU Fundamentals](https://webgpufundamentals.org/)
- [Open World Architecture](./OPEN_WORLD_ARCHITECTURE.md)

### Asset Sources
- [Polyhaven](https://polyhaven.com/) - Free PBR textures
- [Sketchfab](https://sketchfab.com/) - 3D models (CC license)
- [Kenney.nl](https://kenney.nl/) - Game assets

### Optimization Guides
- [Three.js Performance Tips](https://discoverthreejs.com/tips-and-tricks/)
- [Web Game Optimization](https://web.dev/fast/)

---

## 🤝 Contributing

This is an evolving architecture. As new systems are built, update:
1. This README with usage examples
2. `OPEN_WORLD_ARCHITECTURE.md` with technical details
3. Code comments for complex systems

---

## 🎮 Controls (Free Roam Mode)

**Keyboard:**
- `W` / `↑` - Accelerate
- `S` / `↓` - Brake/Reverse
- `A` / `←` - Steer Left
- `D` / `→` - Steer Right
- `Space` - Handbrake
- `Q` / `E` - Shift Gears
- `M` - Toggle Map
- `C` - Change Camera

**Future:**
- Gamepad support
- Photo mode (F12)
- Rewind feature

---

Built with ❤️ using Three.js and WebGPU
