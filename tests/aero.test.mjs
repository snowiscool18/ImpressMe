import test from 'node:test';
import assert from 'node:assert/strict';
import { SYSTEM_CONFIG } from '../src/game/constants.js';
import {
  createPlanetSystem,
  stepOrbitingPlanet,
  computePlaneGravity,
  sampleAirfield,
  computeAeroCoefficients,
  evaluatePlaneForces,
  stepPlane,
} from '../src/game/aero-physics.js';
import { AeroGameEngine } from '../src/game/game-engine.js';

test('Orbiting 3rd planet closes an exact Euler two-fixed-center Figure-8 (< 1e-10) while two planets stay fixed', () => {
  const planets = createPlanetSystem();
  const x0 = planets[2].x;
  const y0 = planets[2].y;
  const vx0 = planets[2].vx;
  const vy0 = planets[2].vy;

  const totalSimTime = SYSTEM_CONFIG.orbitExactPeriod / SYSTEM_CONFIG.orbitTimeScale;
  const steps = 16000;
  const dt = totalSimTime / steps;

  let visitedLeft = false;
  let visitedRight = false;
  for (let i = 0; i < steps; i++) {
    stepOrbitingPlanet(planets, dt);
    if (planets[2].x < -1.5) visitedLeft = true;
    if (planets[2].x > 1.5) visitedRight = true;
  }

  // Two fixed planets never move
  assert.equal(planets[0].x, -SYSTEM_CONFIG.fixedHalfSeparation);
  assert.equal(planets[0].y, 0);
  assert.equal(planets[1].x, SYSTEM_CONFIG.fixedHalfSeparation);
  assert.equal(planets[1].y, 0);

  // Orbiting 3rd planet loops around both fixed planets and returns cleanly
  assert.ok(visitedLeft && visitedRight, 'Expected orbiting planet to loop around both fixed planets');
  const closureErr = Math.hypot(planets[2].x - x0, planets[2].y - y0, planets[2].vx - vx0, planets[2].vy - vy0);
  assert.ok(closureErr < 1e-10, `Expected Euler Figure-8 closure < 1e-10, got ${closureErr}`);
});

test('Plane gravity sums contributions from ALL THREE planets including the moving 3rd planet', () => {
  const planets = createPlanetSystem();
  // At (0, 0.7), fixed A and B cancel horizontally, while planet C at (0,0) pulls purely -y
  const gInitial = computePlaneGravity(0, 0.7, planets, 1.0);
  assert.ok(Math.abs(gInitial.gx) < 1e-12);
  assert.ok(gInitial.gy < -0.5);

  // Advance orbiting 3rd planet into the +x, +y quadrant -> plane feels net +x pull from planet C!
  for (let i = 0; i < 120; i++) stepOrbitingPlanet(planets, 0.01);
  assert.ok(planets[2].x > 0.3);
  const gMoved = computePlaneGravity(0, 0.7, planets, 1.0);
  assert.ok(gMoved.gx > 0.05, `Expected moving planet C to pull plane toward +x, got gx=${gMoved.gx}`);
});

test('Aerodynamic lift is strictly perpendicular to relative airflow and drag opposes airflow', () => {
  const planets = createPlanetSystem();
  const plane = {
    x: 0.2,
    y: 1.8,
    vx: 1.4,
    vy: 0.3,
    angle: Math.atan2(0.3, 1.4) + 0.24, // +13.7 deg positive angle of attack
    omega: 0,
    throttle: 0.8,
    boost: 1,
    flightTime: 0,
  };

  const res = evaluatePlaneForces(plane, planets, { steer: 0, throttleUp: false, airbrake: false, boost: false });
  const tel = res.telemetry;
  const air = sampleAirfield(plane.x, plane.y, planets, 1.0);
  const vrx = plane.vx - air.wx;
  const vry = plane.vy - air.wy;

  const liftDotV = tel.lift.x * vrx + tel.lift.y * vry;
  const dragDotV = tel.drag.x * vrx + tel.drag.y * vry;

  assert.ok(Math.abs(liftDotV) < 1e-11, `Lift must be orthogonal to relative airflow, dot=${liftDotV}`);
  assert.ok(dragDotV < -0.5, `Drag must oppose relative airflow, dot=${dragDotV}`);
  assert.ok(tel.lift.mag > 0.5, `Expected substantial lift at +13.7 deg AoA, got ${tel.lift.mag}`);
});

test('Airfoil stalls above 26 deg AoA and weathercock stability realigns nose in zero-G universal air', () => {
  const preStall = computeAeroCoefficients((20 * Math.PI) / 180);
  const postStall = computeAeroCoefficients((38 * Math.PI) / 180);
  assert.equal(preStall.stalled, false);
  assert.equal(postStall.stalled, true);
  assert.ok(postStall.cd > preStall.cd, 'Stall must increase drag');

  // Weathercock stability test in universal zero-G air (gravityScale = 0)
  const planets = createPlanetSystem();
  const plane = {
    x: 0,
    y: 2.5,
    vx: 1.5,
    vy: 0,
    angle: 0.32, // Nose offset +18.3 deg from velocity
    omega: 0,
    throttle: 0.8,
    boost: 1,
    elevatorDeflect: 0,
    airbrakeDeploy: 0,
    flightTime: 0,
  };

  let lastTel = null;
  for (let i = 0; i < 160; i++) {
    lastTel = stepPlane(plane, planets, { steer: 0, throttleUp: false, airbrake: false, boost: false }, 0.01, {
      airDensity: 1.0,
      gravityScale: 0,
    });
  }
  assert.ok(Math.abs(lastTel.alpha) < 0.06, `Expected weathercock tail stability to reduce AoA to ~0, got ${lastTel.alpha}`);
});

test('Universal air permeates the entire arena, compresses near planets, and carries orbiting planet wake', () => {
  const planets = createPlanetSystem();
  for (let i = 0; i < 60; i++) {
    stepOrbitingPlanet(planets, 0.02);
    planets[2].wakeHistory.push({ x: planets[2].x, y: planets[2].y, vx: planets[2].vx, vy: planets[2].vy });
  }

  const deepSpace = sampleAirfield(3.0, 2.0, planets, 1.0);
  const nearFixed = sampleAirfield(-1.05 + 0.3, 0, planets, 1.0);
  const tailNode = planets[2].wakeHistory[planets[2].wakeHistory.length - 4];
  const inWake = sampleAirfield(tailNode.x, tailNode.y, planets, 1.0);

  assert.ok(deepSpace.rho >= 0.99, `Universal air must exist everywhere, got rho=${deepSpace.rho}`);
  assert.ok(nearFixed.rho > deepSpace.rho * 1.4, 'Air should compress inside planet atmospheric shell');
  assert.ok(inWake.wakeStrength > 0.25, `Expected measurable slipstream wake behind orbiting planet, got ${inWake.wakeStrength}`);
});

test('AeroGameEngine awards score, combo, and time bonus upon flying through active Chrono-Gate', () => {
  const game = new AeroGameEngine();
  game.reset('playing');
  const gate = game.activeGate;
  game.plane.x = gate.x;
  game.plane.y = gate.y;

  const events = game.update(0.016, { steer: 0, throttleUp: false, airbrake: false, boost: false });
  assert.ok(events.some((e) => e.kind === 'gate'), 'Expected gate capture event');
  assert.equal(game.gatesCleared, 1);
  assert.equal(game.combo, 2);
  assert.ok(game.score > 100);
});
