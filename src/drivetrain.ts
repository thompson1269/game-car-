const GEAR_LIMITS = [56, 94, 143, 198, 260, 333, 450];
const IDLE_RPM = 900;
const REDLINE_RPM = 6800;

export class Drivetrain {
  gear = 1;
  rpm = IDLE_RPM;
  private shiftBlip = 0;

  reset(): void {
    this.gear = 1;
    this.rpm = IDLE_RPM;
    this.shiftBlip = 0;
  }

  /** Returns true once when a forward gear downshift occurs. */
  update(speed: number, throttle: boolean, delta: number): boolean {
    const speedKmh = Math.abs(speed) * 3.6;
    const previousGear = this.gear;
    if (speed < -0.3) {
      this.gear = -1;
    } else {
      if (this.gear < 1) this.gear = 1;
      while (this.gear < GEAR_LIMITS.length && speedKmh > GEAR_LIMITS[this.gear - 1]) this.gear += 1;
      while (this.gear > 1 && speedKmh < GEAR_LIMITS[this.gear - 2] * 0.9) this.gear -= 1;
    }

    const downshift = previousGear > 1 && this.gear > 0 && this.gear < previousGear && speedKmh > 8;
    if (downshift) this.shiftBlip = 0.18;
    this.shiftBlip = Math.max(0, this.shiftBlip - delta);

    const gearIndex = Math.max(0, this.gear - 1);
    const gearEnd = this.gear < 0 ? 43 : GEAR_LIMITS[gearIndex];
    const gearStart = gearIndex === 0 ? 0 : GEAR_LIMITS[gearIndex - 1] * 0.72;
    const progress = Math.min(1, Math.max(0, (speedKmh - gearStart) / (gearEnd - gearStart)));
    const throttleRevs = throttle ? (1 - progress) * 850 : 0;
    const blipRevs = 1300 * (this.shiftBlip / 0.18);
    const target = Math.min(REDLINE_RPM, IDLE_RPM + progress * (REDLINE_RPM - IDLE_RPM) + throttleRevs + blipRevs);
    this.rpm += (target - this.rpm) * (1 - Math.exp(-(throttle || this.shiftBlip > 0 ? 11 : 7) * delta));
    return downshift;
  }
}
