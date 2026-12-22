const GEAR_LIMITS = [56, 94, 143, 198, 260, 333, 450];
const GEAR_POWER = [1, 0.98, 0.95, 0.92, 0.89, 0.86, 0.83];
const IDLE_RPM = 900;
const REDLINE_RPM = 6800;
const SHIFT_DURATION = 0.09;

export class Drivetrain {
  gear = 1;
  rpm = IDLE_RPM;
  private shiftBlip = 0;
  private shiftCut = 0;
  private limiterPhase = 0;

  reset(): void {
    this.gear = 1;
    this.rpm = IDLE_RPM;
    this.shiftBlip = 0;
    this.shiftCut = 0;
    this.limiterPhase = 0;
  }

  get maxForwardSpeed(): number {
    return GEAR_LIMITS[Math.max(0, this.gear - 1)] / 3.6;
  }

  shiftUp(): boolean {
    if (this.gear < 1 || this.gear >= GEAR_LIMITS.length) return false;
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
    const bogSpeed = gearIndex === 0 ? 0 : GEAR_LIMITS[gearIndex - 1] * 0.65;
    const bog = bogSpeed > 0 ? Math.min(1, Math.max(0.32, speedKmh / bogSpeed)) : 1;
    const shiftPower = this.shiftCut > 0 ? 0.18 : 1;
    return GEAR_POWER[gearIndex] * bog * shiftPower;
  }

  update(speed: number, throttle: boolean, delta: number): void {
    // Reverse is engaged by braking past a stop, as before. Forward gears stay manual.
    if (speed < -0.3) this.gear = -1;
    else if (this.gear < 0) this.gear = 1;

    this.shiftCut = Math.max(0, this.shiftCut - delta);
    this.shiftBlip = Math.max(0, this.shiftBlip - delta);
    const speedKmh = Math.abs(speed) * 3.6;
    const gearLimit = this.gear < 0 ? 43.2 : GEAR_LIMITS[this.gear - 1];
    const progress = Math.min(1, speedKmh / gearLimit);
    const throttleRevs = throttle ? (1 - progress) * 850 : 0;
    const blipRevs = 1300 * (this.shiftBlip / 0.18);
    let target = Math.min(REDLINE_RPM, IDLE_RPM + progress * (REDLINE_RPM - IDLE_RPM) + throttleRevs + blipRevs);
    if (throttle && progress >= 0.985) {
      this.limiterPhase = (this.limiterPhase + delta * 28) % (Math.PI * 2);
      target = 6600 + Math.sin(this.limiterPhase) * 180;
    } else {
      this.limiterPhase = 0;
    }
    this.rpm += (target - this.rpm) * (1 - Math.exp(-(throttle || this.shiftBlip > 0 ? 11 : 7) * delta));
  }
}
