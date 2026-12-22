import type { CarSpec } from "../cars";
import type { Drivetrain } from "../drivetrain";
import type { CollisionGrid } from "../world/collisions";
import { clamp, WORLD_MAX, WORLD_MIN, type WorldModel } from "../world/world";

export interface RoamState { x: number; z: number; y: number; yaw: number; speed: number; pitch: number; roll: number }
export interface DriveInput { throttle: number; brake: number; steer: number; handbrake: boolean }

export function stepRoamVehicle(
  state: RoamState, input: DriveInput, dt: number, spec: CarSpec, drive: Drivetrain,
  world: WorldModel, collisions: CollisionGrid,
): RoamState {
  const road = world.nearestRoad(state.x, state.z);
  const onRoad = !!road && road.distance <= road.road.edge.width / 2;
  const grip = onRoad ? 1 : 0.62;
  let speed = state.speed;
  if (input.brake > 0) {
    if (speed > 0.4) speed = Math.max(0, speed - dt * 30 * input.brake);
    else speed = Math.max(-12 * spec.speedScale, speed - dt * 10 * spec.acceleration * input.brake);
  } else if (input.throttle > 0) {
    const limit = Math.min(drive.maxForwardSpeed, (onRoad ? 125 : 48) * spec.speedScale);
    if (speed < limit) speed = Math.min(limit, speed + dt * 52 * drive.accelerationScale(speed) * input.throttle);
    else speed = Math.max(limit, speed - 22 * dt);
  } else {
    speed *= Math.pow(onRoad ? 0.9992 : 0.994, dt * 60);
    if (speed > drive.maxForwardSpeed) speed = Math.max(drive.maxForwardSpeed, speed - 20 * dt);
  }
  if (input.handbrake) speed *= Math.pow(0.985, dt * 60);
  const wheelbase = 2.75;
  const steeringAngle = clamp(input.steer, -1, 1) * 0.54 / (1 + Math.abs(speed) / 15);
  const yaw = state.yaw + speed / wheelbase * Math.tan(steeringAngle) * dt * grip * (input.handbrake ? 1.3 : 1);
  const x = state.x + Math.sin(yaw) * speed * dt, z = state.z + Math.cos(yaw) * speed * dt;
  const hit = collisions.resolve(state.x, state.z, x, z);
  if (hit.hit) speed *= 0.28;
  const nx = clamp(hit.x, WORLD_MIN + 3, WORLD_MAX - 3), nz = clamp(hit.z, WORLD_MIN + 3, WORLD_MAX - 3);
  const sample = world.sample(nx, nz);
  if (sample.surface === "water" || nx !== hit.x || nz !== hit.z) {
    const nearest = world.nearestRoad(state.x, state.z, true);
    if (nearest) return { x: nearest.x, z: nearest.z, y: nearest.y + 0.05,
      yaw: Math.atan2(nearest.dx, nearest.dz), speed: 0, pitch: 0, roll: 0 };
    return { ...state, speed: 0 };
  }
  const forwardSlope = -(sample.normal[0] * Math.sin(yaw) + sample.normal[2] * Math.cos(yaw)) / sample.normal[1];
  const sideSlope = -(sample.normal[0] * Math.cos(yaw) - sample.normal[2] * Math.sin(yaw)) / sample.normal[1];
  const damp = 1 - Math.exp(-dt * 9);
  const pitch = -Math.atan(forwardSlope);
  const roll = Math.atan(sideSlope) * 0.55 + input.steer * Math.min(0.065, Math.abs(speed) * 0.002);
  return { x: nx, z: nz, y: sample.height + 0.05, yaw, speed,
    pitch: state.pitch + (pitch - state.pitch) * damp, roll: state.roll + (roll - state.roll) * damp };
}
