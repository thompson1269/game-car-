import * as THREE from "three";

export interface WorldChunk {
  id: string;
  position: THREE.Vector2; // Grid position (x, z)
  bounds: THREE.Box3;
  terrain?: THREE.Mesh;
  roads: THREE.Group;
  buildings: THREE.Group;
  vegetation: THREE.Group;
  props: THREE.Group;
  lodLevel: 0 | 1 | 2 | 3;
  loaded: boolean;
  loading: boolean;
  distance: number; // Distance from player
}

export interface ChunkManagerConfig {
  chunkSize: number; // Size in world units (e.g., 500m)
  loadRadius: number; // Load chunks within this radius (e.g., 2000m)
  unloadRadius: number; // Unload chunks beyond this radius (e.g., 3000m)
  maxLoadPerFrame: number; // Max chunks to load per frame (budget)
}

export class ChunkManager {
  private chunks = new Map<string, WorldChunk>();
  private scene: THREE.Scene;
  private config: ChunkManagerConfig;
  private playerPosition = new THREE.Vector3();
  private chunkRoot = new THREE.Group();

  constructor(scene: THREE.Scene, config: Partial<ChunkManagerConfig> = {}) {
    this.scene = scene;
    this.config = {
      chunkSize: config.chunkSize ?? 500,
      loadRadius: config.loadRadius ?? 2000,
      unloadRadius: config.unloadRadius ?? 3000,
      maxLoadPerFrame: config.maxLoadPerFrame ?? 2,
    };

    this.chunkRoot.name = "world-chunks";
    this.scene.add(this.chunkRoot);
  }

  /**
   * Update chunk streaming based on player position
   */
  update(playerPosition: THREE.Vector3): void {
    this.playerPosition.copy(playerPosition);

    // Update distances for all loaded chunks
    for (const chunk of this.chunks.values()) {
      chunk.distance = this.getChunkDistance(chunk.position);
    }

    // Unload distant chunks
    this.unloadDistantChunks();

    // Determine which chunks should be loaded
    const requiredChunks = this.getRequiredChunks();

    // Load new chunks (with budget limit)
    let loadedThisFrame = 0;
    for (const chunkId of requiredChunks) {
      if (loadedThisFrame >= this.config.maxLoadPerFrame) break;
      
      if (!this.chunks.has(chunkId)) {
        const gridPos = this.chunkIdToGridPos(chunkId);
        this.createChunk(gridPos);
        loadedThisFrame++;
      }
    }

    // Update LOD levels for visible chunks
    this.updateLODLevels();
  }

  /**
   * Get chunk ID from grid position
   */
  private gridPosToChunkId(x: number, z: number): string {
    return `chunk_${x}_${z}`;
  }

  /**
   * Get grid position from chunk ID
   */
  private chunkIdToGridPos(chunkId: string): THREE.Vector2 {
    const parts = chunkId.split("_");
    return new THREE.Vector2(parseInt(parts[1]), parseInt(parts[2]));
  }

  /**
   * Get chunk grid position from world position
   */
  private worldToChunkGrid(worldPos: THREE.Vector3): THREE.Vector2 {
    return new THREE.Vector2(
      Math.floor(worldPos.x / this.config.chunkSize),
      Math.floor(worldPos.z / this.config.chunkSize),
    );
  }

  /**
   * Get distance from player to chunk center
   */
  private getChunkDistance(gridPos: THREE.Vector2): number {
    const chunkCenterX = (gridPos.x + 0.5) * this.config.chunkSize;
    const chunkCenterZ = (gridPos.y + 0.5) * this.config.chunkSize;
    
    const dx = chunkCenterX - this.playerPosition.x;
    const dz = chunkCenterZ - this.playerPosition.z;
    
    return Math.sqrt(dx * dx + dz * dz);
  }

  /**
   * Get all chunks that should be loaded based on player position
   */
  private getRequiredChunks(): Set<string> {
    const required = new Set<string>();
    const playerChunk = this.worldToChunkGrid(this.playerPosition);
    const loadRadiusChunks = Math.ceil(this.config.loadRadius / this.config.chunkSize);

    for (let x = -loadRadiusChunks; x <= loadRadiusChunks; x++) {
      for (let z = -loadRadiusChunks; z <= loadRadiusChunks; z++) {
        const chunkX = playerChunk.x + x;
        const chunkZ = playerChunk.y + z;
        const chunkId = this.gridPosToChunkId(chunkX, chunkZ);
        
        const gridPos = new THREE.Vector2(chunkX, chunkZ);
        const distance = this.getChunkDistance(gridPos);
        
        if (distance <= this.config.loadRadius) {
          required.add(chunkId);
        }
      }
    }

    return required;
  }

  /**
   * Create a new chunk at the specified grid position
   */
  private createChunk(gridPos: THREE.Vector2): void {
    const chunkId = this.gridPosToChunkId(gridPos.x, gridPos.y);
    
    const worldX = gridPos.x * this.config.chunkSize;
    const worldZ = gridPos.y * this.config.chunkSize;
    
    const bounds = new THREE.Box3(
      new THREE.Vector3(worldX, -100, worldZ),
      new THREE.Vector3(worldX + this.config.chunkSize, 500, worldZ + this.config.chunkSize),
    );

    const chunk: WorldChunk = {
      id: chunkId,
      position: gridPos,
      bounds,
      roads: new THREE.Group(),
      buildings: new THREE.Group(),
      vegetation: new THREE.Group(),
      props: new THREE.Group(),
      lodLevel: 0,
      loaded: false,
      loading: true,
      distance: this.getChunkDistance(gridPos),
    };

    chunk.roads.name = `${chunkId}_roads`;
    chunk.buildings.name = `${chunkId}_buildings`;
    chunk.vegetation.name = `${chunkId}_vegetation`;
    chunk.props.name = `${chunkId}_props`;

    this.chunks.set(chunkId, chunk);

    // Load chunk content asynchronously
    this.loadChunkContent(chunk);
  }

  /**
   * Load chunk content (terrain, roads, buildings, etc.)
   */
  private async loadChunkContent(chunk: WorldChunk): Promise<void> {
    // This will be filled in with actual generation logic
    // For now, create placeholder terrain
    
    const terrainGeometry = new THREE.PlaneGeometry(
      this.config.chunkSize,
      this.config.chunkSize,
      32,
      32,
    );
    terrainGeometry.rotateX(-Math.PI / 2);
    
    // Add some variation to terrain height
    const positionAttribute = terrainGeometry.getAttribute("position");
    for (let i = 0; i < positionAttribute.count; i++) {
      const x = positionAttribute.getX(i);
      const z = positionAttribute.getZ(i);
      const height = Math.sin(x * 0.01) * 10 + Math.cos(z * 0.01) * 10;
      positionAttribute.setY(i, height);
    }
    terrainGeometry.computeVertexNormals();

    const terrainMaterial = new THREE.MeshStandardMaterial({
      color: 0x4a7c59,
      roughness: 0.98,
      metalness: 0,
    });

    const terrain = new THREE.Mesh(terrainGeometry, terrainMaterial);
    terrain.receiveShadow = true;
    
    const worldX = chunk.position.x * this.config.chunkSize + this.config.chunkSize / 2;
    const worldZ = chunk.position.y * this.config.chunkSize + this.config.chunkSize / 2;
    terrain.position.set(worldX, 0, worldZ);

    chunk.terrain = terrain;
    this.chunkRoot.add(terrain);
    this.chunkRoot.add(chunk.roads);
    this.chunkRoot.add(chunk.buildings);
    this.chunkRoot.add(chunk.vegetation);
    this.chunkRoot.add(chunk.props);

    chunk.loaded = true;
    chunk.loading = false;
  }

  /**
   * Unload chunks that are too far from the player
   */
  private unloadDistantChunks(): void {
    const toUnload: string[] = [];

    for (const [chunkId, chunk] of this.chunks) {
      if (chunk.distance > this.config.unloadRadius) {
        toUnload.push(chunkId);
      }
    }

    for (const chunkId of toUnload) {
      this.unloadChunk(chunkId);
    }
  }

  /**
   * Unload a specific chunk and free its resources
   */
  private unloadChunk(chunkId: string): void {
    const chunk = this.chunks.get(chunkId);
    if (!chunk) return;

    // Remove from scene
    if (chunk.terrain) {
      this.chunkRoot.remove(chunk.terrain);
      chunk.terrain.geometry.dispose();
      if (Array.isArray(chunk.terrain.material)) {
        chunk.terrain.material.forEach((m) => m.dispose());
      } else {
        chunk.terrain.material.dispose();
      }
    }

    this.chunkRoot.remove(chunk.roads);
    this.chunkRoot.remove(chunk.buildings);
    this.chunkRoot.remove(chunk.vegetation);
    this.chunkRoot.remove(chunk.props);

    // Dispose of geometries and materials in groups
    this.disposeGroup(chunk.roads);
    this.disposeGroup(chunk.buildings);
    this.disposeGroup(chunk.vegetation);
    this.disposeGroup(chunk.props);

    this.chunks.delete(chunkId);
  }

  /**
   * Dispose of all geometries and materials in a group
   */
  private disposeGroup(group: THREE.Group): void {
    group.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.geometry.dispose();
        if (Array.isArray(object.material)) {
          object.material.forEach((m) => m.dispose());
        } else {
          object.material.dispose();
        }
      }
    });
    group.clear();
  }

  /**
   * Update LOD levels based on distance
   */
  private updateLODLevels(): void {
    for (const chunk of this.chunks.values()) {
      let newLod: 0 | 1 | 2 | 3 = 0;

      if (chunk.distance > 2000) newLod = 3;
      else if (chunk.distance > 1500) newLod = 2;
      else if (chunk.distance > 1000) newLod = 1;
      else newLod = 0;

      if (newLod !== chunk.lodLevel) {
        chunk.lodLevel = newLod;
        // Apply LOD changes (future implementation)
      }
    }
  }

  /**
   * Get all currently loaded chunks
   */
  getLoadedChunks(): WorldChunk[] {
    return Array.from(this.chunks.values()).filter((c) => c.loaded);
  }

  /**
   * Get chunk at world position
   */
  getChunkAtPosition(worldPos: THREE.Vector3): WorldChunk | undefined {
    const gridPos = this.worldToChunkGrid(worldPos);
    const chunkId = this.gridPosToChunkId(gridPos.x, gridPos.y);
    return this.chunks.get(chunkId);
  }

  /**
   * Dispose of all chunks and cleanup
   */
  dispose(): void {
    for (const chunkId of Array.from(this.chunks.keys())) {
      this.unloadChunk(chunkId);
    }
    this.scene.remove(this.chunkRoot);
  }
}
