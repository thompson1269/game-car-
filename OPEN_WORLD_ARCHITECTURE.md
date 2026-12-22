# Open World Racing Game Architecture
## Forza Horizon 6-Inspired Browser Game

### Overview
Building a Japanese-inspired open-world racing game using Three.js, WebGPU, and TypeScript with:
- Seamless open world (10+ km²)
- Multiple biomes (city, countryside, mountains, coast)
- Advanced graphics (PBR, reflections, weather)
- World streaming for performance
- Realistic car physics

---

## Technical Stack

### Core Technologies
- **Three.js r184** - 3D rendering engine
- **WebGPU Renderer** - Modern GPU API (WebGL 2 fallback)
- **TypeScript** - Type-safe development
- **Vite** - Fast build system
- **Rapier3D** (future) - Physics engine

### Asset Pipeline
- **Blender** - 3D modeling and world creation
- **GLTF/GLB** - 3D model format
- **KTX2** - Texture compression
- **Sharp** - Image processing
- **gltf-transform** - Asset optimization

---

## World Architecture

### 1. Terrain System

```
world/
├── terrain/
│   ├── heightmaps/           # Elevation data
│   │   ├── mountains.png
│   │   ├── city-flat.png
│   │   └── coastal.png
│   ├── splatmaps/            # Texture blending
│   │   └── terrain-splat.png
│   └── materials/            # Ground textures
│       ├── grass.jpg
│       ├── dirt.jpg
│       ├── rock.jpg
│       ├── snow.jpg
│       └── sand.jpg
```

**Features:**
- Heightmap-based terrain (1024x1024+ resolution)
- Multi-layer texture splatting
- LOD terrain chunks (4 levels)
- Collision mesh generation

### 2. Road Network System

```
world/
├── roads/
│   ├── splines/              # Road paths
│   │   ├── highway-01.json
│   │   ├── mountain-pass-01.json
│   │   └── city-street-grid.json
│   ├── materials/
│   │   ├── asphalt-dry.jpg
│   │   ├── asphalt-wet.jpg
│   │   └── concrete.jpg
│   └── props/
│       ├── guardrail.glb
│       ├── street-light.glb
│       ├── road-sign.glb
│       └── traffic-light.glb
```

**Road Generation:**
- Spline-based path system
- Automatic mesh generation from curves
- Lane markings, curbs, shoulders
- Bridges and tunnels
- Dynamic collision generation

### 3. City/Buildings System

```
world/
├── city/
│   ├── buildings/
│   │   ├── modular/
│   │   │   ├── skyscraper-base.glb
│   │   │   ├── skyscraper-mid.glb
│   │   │   ├── skyscraper-top.glb
│   │   │   ├── shop-front.glb
│   │   │   └── apartment-block.glb
│   │   └── unique/
│   │       ├── tokyo-tower.glb
│   │       └── shibuya-crossing.glb
│   ├── props/
│   │   ├── streetlight.glb
│   │   ├── traffic-light.glb
│   │   ├── vending-machine.glb
│   │   └── billboard.glb
│   └── materials/
│       ├── building-windows.jpg
│       ├── neon-emissive.jpg
│       └── concrete-facade.jpg
```

**City Features:**
- Modular building system
- Procedural placement
- Window/facade materials with emissive maps
- Street furniture and props
- Neon lighting for night scenes

### 4. Nature/Vegetation System

```
world/
├── nature/
│   ├── trees/
│   │   ├── cherry-blossom.glb
│   │   ├── pine-tree.glb
│   │   ├── maple-tree.glb
│   │   └── bamboo.glb
│   ├── grass/
│   │   └── grass-patches.glb
│   ├── rocks/
│   │   └── rock-formations.glb
│   └── foliage/
│       ├── bushes.glb
│       └── ferns.glb
```

**Nature Features:**
- Instanced rendering (1000s of objects)
- Multiple LOD levels
- Wind animation (vertex shader)
- Seasonal variations
- Biome-specific placement

---

## World Streaming System

### Chunk Grid Architecture

```
World divided into 500m x 500m chunks

[A1][A2][A3][A4][A5]
[B1][B2][B3][B4][B5]
[C1][C2][C3][C4][C5]  <- Player in C3
[D1][D2][D3][D4][D5]
[E1][E2][E3][E4][E5]
```

**Loading Strategy:**
- **Immediate (Full Detail)**: Current chunk + 8 neighbors
- **High Detail**: 2 chunks away (LOD 1)
- **Medium Detail**: 3 chunks away (LOD 2)
- **Low Detail**: 4+ chunks away (LOD 3)
- **Unloaded**: 6+ chunks away

### Chunk Data Structure

```typescript
interface WorldChunk {
  id: string;              // "chunk_x50_z50"
  bounds: Box3;            // Spatial bounds
  terrain: TerrainData;
  roads: RoadSegment[];
  buildings: BuildingInstance[];
  vegetation: VegetationCluster[];
  props: PropInstance[];
  lodLevel: 0 | 1 | 2 | 3;
  loaded: boolean;
  priority: number;        // Distance-based loading priority
}

interface StreamingManager {
  loadRadius: number;      // 2000m
  unloadRadius: number;    // 3000m
  maxLoadPerFrame: number; // Budget: 2 chunks/frame
  activeChunks: Map<string, WorldChunk>;
  loadQueue: PriorityQueue<string>;
}
```

---

## Graphics & Rendering

### PBR Material System

```typescript
interface CarPaintMaterial {
  baseColor: Color;
  metalness: 1.0;          // Fully metallic
  roughness: 0.1;          // Glossy paint
  clearcoat: 1.0;          // Clear coat layer
  clearcoatRoughness: 0.05;
  envMapIntensity: 1.5;
  normalMap: Texture;
}

interface RoadMaterial {
  baseColor: Color;
  roughness: 0.8;
  normalMap: Texture;
  aoMap: Texture;
  wetness: 0.0;            // 0 = dry, 1 = wet
}
```

### Lighting Setup

**City (Night):**
- Directional moon light (0x829fdf, intensity: 1.5)
- Hemisphere light (sky: 0x5177b0, ground: 0x101321)
- Point lights for street lamps
- Spot lights for car headlights
- Emissive materials for neon signs

**Countryside (Day):**
- Directional sun (0xfff0d6, intensity: 3.0)
- Hemisphere light (sky: 0xc7e7ff, ground: 0x3e5738)
- Shadow cascade (2048x2048)
- Volumetric fog

**Mountains (Sunset):**
- Directional sun (0xffb8a3, intensity: 2.8, low angle)
- Pink/purple fill lights
- Enhanced atmospheric fog

### Post-Processing

```typescript
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
composer.addPass(new SSRPass(scene, camera));      // Screen-space reflections
composer.addPass(new SSAOPass(scene, camera));     // Ambient occlusion
composer.addPass(new BloomPass(1.5, 0.4, 0.85));   // Glow/bloom
composer.addPass(new ToneMappingPass());           // HDR tone mapping
```

---

## Project Structure

```
src/
├── core/
│   ├── engine.ts              # Main game loop
│   ├── camera-controller.ts   # Chase camera
│   └── input-manager.ts       # Keyboard/gamepad
│
├── world/
│   ├── streaming/
│   │   ├── chunk-manager.ts
│   │   ├── lod-manager.ts
│   │   └── asset-loader.ts
│   ├── terrain/
│   │   ├── terrain-generator.ts
│   │   ├── heightmap-loader.ts
│   │   └── texture-splatting.ts
│   ├── roads/
│   │   ├── road-builder.ts
│   │   ├── spline-generator.ts
│   │   └── road-network.ts
│   ├── city/
│   │   ├── building-placer.ts
│   │   ├── modular-buildings.ts
│   │   └── street-generator.ts
│   └── nature/
│       ├── vegetation-scatter.ts
│       ├── instanced-trees.ts
│       └── grass-system.ts
│
├── vehicles/
│   ├── vehicle.ts             # Base vehicle class
│   ├── physics.ts             # Car physics
│   ├── suspension.ts          # Suspension simulation
│   └── wheel.ts               # Wheel/tire physics
│
├── rendering/
│   ├── material-library.ts
│   ├── shader-library.ts
│   ├── post-processing.ts
│   └── weather-system.ts
│
├── ui/
│   ├── hud.ts
│   ├── minimap.ts
│   └── menus.ts
│
└── main.ts                    # Entry point
```

---

## Performance Targets

### GPU Budget (RTX 3090)
- **Target FPS**: 60 fps (16.67ms frame time)
- **Draw calls**: < 5000 per frame
- **Triangles**: < 5M visible triangles
- **Texture memory**: < 4GB VRAM

### Optimization Techniques
1. **Frustum Culling**: Skip objects outside camera view
2. **Occlusion Culling**: Skip objects behind buildings/terrain
3. **LOD System**: 4 levels of detail per object
4. **Instanced Rendering**: Trees, grass, props, street lights
5. **Texture Atlases**: Combine small textures
6. **KTX2 Compression**: 75% smaller textures
7. **Mesh Compression**: Draco or meshoptimizer

---

## Development Phases

### Phase 1: Foundation (Week 1-2)
- [x] Basic Three.js setup
- [ ] WebGPU renderer integration
- [ ] Camera controller
- [ ] Input system
- [ ] Basic terrain with heightmap
- [ ] Simple car with physics

### Phase 2: World Generation (Week 3-4)
- [ ] Chunk-based streaming system
- [ ] Road network generator
- [ ] Terrain texture splatting
- [ ] LOD system
- [ ] Basic collision detection

### Phase 3: City & Buildings (Week 5-6)
- [ ] Modular building system
- [ ] Procedural city layout
- [ ] Street props and lighting
- [ ] Window materials with emission
- [ ] Traffic lights and signs

### Phase 4: Advanced Graphics (Week 7-8)
- [ ] PBR materials for everything
- [ ] Screen-space reflections
- [ ] Ambient occlusion
- [ ] Bloom and HDR
- [ ] Car paint shader
- [ ] Wet road materials

### Phase 5: Nature & Details (Week 9-10)
- [ ] Instanced vegetation
- [ ] Wind animation
- [ ] Seasonal variations
- [ ] Rock formations
- [ ] Coastal elements

### Phase 6: Weather & Atmosphere (Week 11-12)
- [ ] Dynamic time of day
- [ ] Weather system (rain, fog, snow)
- [ ] Volumetric fog
- [ ] Atmospheric scattering
- [ ] Particles (rain drops, snow)

### Phase 7: Polish & Content (Week 13-14)
- [ ] More biomes
- [ ] Unique landmarks
- [ ] Additional vehicles
- [ ] Sound design
- [ ] UI/UX refinement

---

## Immediate Next Steps

1. **Create terrain system** with heightmap support
2. **Build road generator** from spline curves
3. **Implement chunk streaming** for large world
4. **Add PBR materials** for realistic surfaces
5. **Create modular city system**
6. **Integrate advanced lighting**

---

## Resources & References

### Three.js Examples
- [WebGPU Renderer](https://threejs.org/examples/?q=webgpu#webgpu_postprocessing)
- [Terrain with LOD](https://threejs.org/examples/#webgl_geometry_terrain)
- [Instanced Rendering](https://threejs.org/examples/#webgl_instancing_performance)

### Asset Sources
- **Polyhaven** - Free PBR textures
- **Sketchfab** - 3D models (CC licensed)
- **Turbosquid** - Premium models
- **Kenney.nl** - Game assets

### Optimization Guides
- [Three.js Performance Tips](https://discoverthreejs.com/tips-and-tricks/)
- [WebGPU Best Practices](https://toji.dev/webgpu-best-practices/)
- [Open World Streaming](https://www.gamedeveloper.com/design/open-world-game-development)

---

This architecture provides a solid foundation for building a Forza Horizon-style open world racing game in the browser. The key is starting small with a 1-2 km² test area, getting the graphics and feel right, then expanding to the full world.
