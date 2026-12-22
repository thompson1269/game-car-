import { cars, type CarSpec } from "./cars";

const SHIFT_DURATION = 0.09;

export class Drivetrain {
  private spec: CarSpec = cars["gr-gt"];
  gear = 1;
  rpm = this.spec.idleRpm;
  private shiftBlip = 0;
  private shiftCut = 0;
  private limiterPhase = 0;

  reset(spec: CarSpec = cars["gr-gt"]): void {
    this.spec = spec;
    this.gear = 1;
    this.rpm = spec.idleRpm;
    this.shiftBlip = 0;
    this.shiftCut = 0;
    this.limiterPhase = 0;
  }

  get maxForwardSpeed(): number {
    return this.spec.gearLimitsKmh[Math.max(0, this.gear - 1)] / 3.6;
  }

  shiftUp(): boolean {
    if (this.gear < 1 || this.gear >= this.spec.gearLimitsKmh.length) return false;
    this.gear += 1;
    this.shiftCut = SHIFT_DURATION;
    this.shiftBlip = 0;
    return true;
  }

  shiftDown(): boolean {
    if (this.gear <= 1) return false;
    this.gear -= 1;
    this.shiftCut = SHIFT_DURATION;
    this.shiftBlip = 0.18;
    return true;
  }

  accelerationScale(speed: number): number {
    const gearIndex = Math.max(0, this.gear - 1);
    const speedKmh = Math.max(0, speed * 3.6);
    const bogSpeed = gearIndex === 0 ? 0 : this.spec.gearLimitsKmh[gearIndex - 1] * 0.65;
    const bog = bogSpeed > 0 ? Math.min(1, Math.max(0.32, speedKmh / bogSpeed)) : 1;
    const shiftPower = this.shiftCut > 0 ? 0.18 : 1;
    return this.spec.acceleration * this.spec.gearPower[gearIndex] * bog * shiftPower;
  }

  update(speed: number, throttle: boolean, delta: number): void {
    if (speed < -0.3) this.gear = -1;
    else if (this.gear < 0) this.gear = 1;

    this.shiftCut = Math.max(0, this.shiftCut - delta);
    this.shiftBlip = Math.max(0, this.shiftBlip - delta);
    const speedKmh = Math.abs(speed * 3.6);
    const gearLimit = this.gear < 0 ? 43.2 * this.spec.speedScale : this.spec.gearLimitsKmh[this.gear - 1];
    const progress = Math.min(1, speedKmh / gearLimit);
    const throttleRevs = throttle ? (1 - progress) * 850 : 0;
    const blipRevs = 1300 * (this.shiftBlip / 0.18);
    let target = Math.min(this.spec.redlineRpm, this.spec.idleRpm + progress * (this.spec.redlineRpm - this.spec.idleRpm) + throttleRevs + blipRevs);
    if (throttle && progress >= 0.985) {
      this.limiterPhase = (this.limiterPhase + delta * 28) % (Math.PI * 2);
      target = this.spec.redlineRpm - 200 + Math.sin(this.limiterPhase) * 180;
    } else {
      this.limiterPhase = 0;
    }
    this.rpm += (target - this.rpm) * (1 - Math.exp(-(throttle || this.shiftBlip > 0 ? 11 : 7) * delta));
  }
}
