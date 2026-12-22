import { after, test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

const server = await createServer({
  appType: "custom",
  server: { middlewareMode: true, hmr: false, ws: false },
  configFile: false,
  optimizeDeps: { noDiscovery: true, include: [] },
  logLevel: "error",
});
after(() => server.close());
const { cars, isCarId, opponentRoster } = await server.ssrLoadModule("/src/cars.ts");
const { Drivetrain } = await server.ssrLoadModule("/src/drivetrain.ts");

test("the Civic has half the Toyota's speed and acceleration", () => {
  const toyota = cars["gr-gt"];
  const civic = cars.civic;
  assert.equal(civic.gearLimitsKmh.at(-1), toyota.gearLimitsKmh.at(-1) / 2);
  assert.equal(civic.speedScale, 0.5);
  assert.equal(civic.acceleration, 0.5);
  assert.equal(civic.gearLimitsKmh.length, 6);
  for (const spec of Object.values(cars)) {
    assert.equal(spec.gearPower.length, spec.gearLimitsKmh.length);
    assert.ok(spec.gearLimitsKmh.every((limit, i, limits) => i === 0 || limit > limits[i - 1]));
  }
});

test("manual shifts respect each car's limits and reset correctly", () => {
  const drive = new Drivetrain();
  for (const spec of Object.values(cars)) {
    drive.reset(spec);
    assert.equal(drive.gear, 1);
    assert.equal(drive.rpm, spec.idleRpm);
    assert.equal(drive.shiftDown(), false);
    for (let gear = 1; gear < spec.gearLimitsKmh.length; gear++) assert.equal(drive.shiftUp(), true);
    assert.equal(drive.shiftUp(), false);
    assert.equal(drive.maxForwardSpeed * 3.6, spec.gearLimitsKmh.at(-1));
    assert.equal(drive.shiftDown(), true);
    drive.update(drive.maxForwardSpeed, true, 1);
    assert.ok(drive.rpm <= spec.redlineRpm);
  }
  drive.reset(cars["gr-gt"]);
  assert.equal(drive.gear, 1);
  assert.equal(drive.rpm, 900);
});

test("first-gear acceleration and the mixed grid use the selected profiles", () => {
  const drive = new Drivetrain();
  drive.reset(cars["gr-gt"]);
  const toyotaPower = drive.accelerationScale(0);
  drive.reset(cars.civic);
  assert.equal(drive.accelerationScale(0), toyotaPower / 2);
  assert.deepEqual(opponentRoster, ["gr-gt", "gr-gt", "civic"]);
  assert.equal(isCarId("civic"), true);
  assert.equal(isCarId("unknown"), false);
});
