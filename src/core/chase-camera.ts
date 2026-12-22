import * as THREE from "three";

export interface ChaseCameraConfig {
  distance: number; // Distance behind vehicle
  height: number; // Height above vehicle
  lookAhead: number; // How far ahead to look
  stiffness: number; // Camera follow stiffness (0-1)
  damping: number; // Camera movement damping (0-1)
  fov: number; // Field of view
}

export class ChaseCamera {
  private camera: THREE.PerspectiveCamera;
  private target: THREE.Object3D | null = null;
  private config: ChaseCameraConfig;
  
  private currentPosition = new THREE.Vector3();
  private currentLookAt = new THREE.Vector3();
  private velocity = new THREE.Vector3();
  private lookVelocity = new THREE.Vector3();

  constructor(camera: THREE.PerspectiveCamera, config: Partial<ChaseCameraConfig> = {}) {
    this.camera = camera;
    this.config = {
      distance: config.distance ?? 12,
      height: config.height ?? 4.5,
      lookAhead: config.lookAhead ?? 8,
      stiffness: config.stiffness ?? 0.08,
      damping: config.damping ?? 0.25,
      fov: config.fov ?? 70,
    };

    this.camera.fov = this.config.fov;
    this.camera.updateProjectionMatrix();
  }

  /**
   * Set the vehicle to follow
   */
  setTarget(target: THREE.Object3D): void {
    this.target = target;
    
    // Initialize camera position to avoid jarring on first frame
    if (this.target) {
      this.currentPosition.copy(this.target.position);
      this.currentPosition.y += this.config.height;
      this.currentLookAt.copy(this.target.position);
      
      this.camera.position.copy(this.currentPosition);
      this.camera.lookAt(this.currentLookAt);
    }
  }

  /**
   * Update camera position and orientation
   */
  update(delta: number, vehicleSpeed: number = 0): void {
    if (!this.target) return;

    // Calculate ideal camera position (behind vehicle)
    const targetPosition = this.target.position.clone();
    const targetRotation = this.target.rotation.y;
    
    // Dynamic distance based on speed
    const speedFactor = Math.min(1, vehicleSpeed / 100);
    const dynamicDistance = this.config.distance + speedFactor * 6;
    const dynamicHeight = this.config.height + speedFactor * 2;
    
    const idealPosition = new THREE.Vector3(
      targetPosition.x - Math.sin(targetRotation) * dynamicDistance,
      targetPosition.y + dynamicHeight,
      targetPosition.z - Math.cos(targetRotation) * dynamicDistance,
    );

    // Calculate ideal look-at point (ahead of vehicle)
    const idealLookAt = new THREE.Vector3(
      targetPosition.x + Math.sin(targetRotation) * this.config.lookAhead,
      targetPosition.y + 1.2,
      targetPosition.z + Math.cos(targetRotation) * this.config.lookAhead,
    );

    // Smooth camera position with spring physics
    const positionDelta = idealPosition.clone().sub(this.currentPosition);
    const force = positionDelta.multiplyScalar(this.config.stiffness);
    
    this.velocity.add(force);
    this.velocity.multiplyScalar(1 - this.config.damping);
    this.currentPosition.add(this.velocity.clone().multiplyScalar(delta * 60));

    // Smooth look-at with spring physics
    const lookDelta = idealLookAt.clone().sub(this.currentLookAt);
    const lookForce = lookDelta.multiplyScalar(this.config.stiffness);
    
    this.lookVelocity.add(lookForce);
    this.lookVelocity.multiplyScalar(1 - this.config.damping);
    this.currentLookAt.add(this.lookVelocity.clone().multiplyScalar(delta * 60));

    // Apply to camera
    this.camera.position.copy(this.currentPosition);
    this.camera.lookAt(this.currentLookAt);
  }

  /**
   * Adjust camera settings
   */
  setConfig(config: Partial<ChaseCameraConfig>): void {
    Object.assign(this.config, config);
    
    if (config.fov !== undefined) {
      this.camera.fov = config.fov;
      this.camera.updateProjectionMatrix();
    }
  }

  /**
   * Get current camera configuration
   */
  getConfig(): ChaseCameraConfig {
    return { ...this.config };
  }

  /**
   * Reset camera to immediate position (no smoothing)
   */
  reset(): void {
    if (!this.target) return;
    
    this.velocity.set(0, 0, 0);
    this.lookVelocity.set(0, 0, 0);
    
    const targetRotation = this.target.rotation.y;
    
    this.currentPosition.set(
      this.target.position.x - Math.sin(targetRotation) * this.config.distance,
      this.target.position.y + this.config.height,
      this.target.position.z - Math.cos(targetRotation) * this.config.distance,
    );
    
    this.currentLookAt.copy(this.target.position);
    this.currentLookAt.y += 1.2;
    
    this.camera.position.copy(this.currentPosition);
    this.camera.lookAt(this.currentLookAt);
  }
}
