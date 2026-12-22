export type CarId = "gr-gt" | "civic";

export interface CarSpec {
  id: CarId;
  name: string;
  gearLimitsKmh: readonly number[];
  gearPower: readonly number[];
  speedScale: number;
  acceleration: number;
  idleRpm: number;
  redlineRpm: number;
}

export const cars: Record<CarId, CarSpec> = {
  "gr-gt": {
    id: "gr-gt",
    name: "Toyota GR GT",
    gearLimitsKmh: [56, 94, 143, 198, 260, 333, 450],
    gearPower: [1, 0.98, 0.95, 0.92, 0.89, 0.86, 0.83],
    speedScale: 1,
    acceleration: 1,
    idleRpm: 900,
    redlineRpm: 6800,
  },
  civic: {
    id: "civic",
    name: "Honda Civic",
    gearLimitsKmh: [38, 68, 100, 135, 177, 225],
    gearPower: [1, 0.98, 0.95, 0.92, 0.89, 0.86],
    speedScale: 0.5,
    acceleration: 0.5,
    idleRpm: 850,
    redlineRpm: 7000,
  },
};

export const opponentRoster: readonly CarId[] = ["gr-gt", "gr-gt", "civic"];

export function isCarId(value: unknown): value is CarId {
  return value === "gr-gt" || value === "civic";
}
