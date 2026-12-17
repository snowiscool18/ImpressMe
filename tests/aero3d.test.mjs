import test from 'node:test';
import assert from 'node:assert/strict';
import { v3, quat } from '../src/game3d/math3d.js';
import {
  WORLD3D,
  createPlanetSystem3D,
  stepOrbitingPlanet3D,
  computePlaneGravity3D,
  sampleAirfield3D,
  evaluatePlaneForces3D,
  stepPlane3D,
} from '../src/game3d/aero3d.js';
import { AeroGameEngine3D } from '../src/game3d/engine3d.js';

test('3D inclined Euler two-fixed-center Figure-8 closes to < 1e-10 while sweeping in full 3D (X, Y, Z)', () => {
  const planets = createPlanetSystem3D();
  const p0 = { ...planets[2].pos };
  const v0 = { ...planets[2].vel };

  const period = WORLD3D.orbitPeriod / WORLD3D.orbitTimeScale;
  const steps = 16000;
  const dt = period / steps;
  let maxAbsY = 0;
  let visitedLeft = false;
  let visitedRight = false;

  for (let i = 0; i < steps; i++) {
    stepOrbitingPlanet3D(planets, dt);
    maxAbsY = Math.max(maxAbsY, Math.abs(planets[2].pos.y));
    if (planets[2].pos.x < -1.5) visitedLeft = true;
    if (planets[2].pos.x > 1.5) visitedRight = true;
  }

  // Two fixed planets stay anchored in 3D
  assert.equal(planets[0].pos.x, -WORLD3D.fixedHalfSep);
  assert.equal(planets[1].pos.x, WORLD3D.fixedHalfSep);
  assert.ok(visitedLeft && visitedRight, 'Orbiter must weave around both fixed planets');
  assert.ok(maxAbsY > 0.3, `Expected true 3D elevation sweep, got maxAbsY=${maxAbsY}`);

  const err = Math.hypot(
    planets[2].pos.x - p0.x,
    planets[2].pos.y - p0.y,
    planets[2].pos.z - p0.z,
    planets[2].vel.x - v0.x,
    planets[2].vel.y - v0.y,
    planets[2].vel.z - v0.z
  );
  assert.ok(err < 1e-10, `Expected 3D Figure-8 closure < 1e-10, got ${err}`);
});

test('3D plane gravity combines pulls from both fixed planets and the orbiting 3D planet', () => {
  const planets = createPlanetSystem3D();
  const samplePos = { x: 0, y: 0.75, z: 0 };
  const g0 = computePlaneGravity3D(samplePos, planets, 1.0);
  assert.ok(Math.abs(g0.x) < 1e-12);
  assert.ok(g0.y < -0.5);

  for (let i = 0; i < 120; i++) stepOrbitingPlanet3D(planets, 0.01);
  const g1 = computePlaneGravity3D(samplePos, planets, 1.0);
  assert.ok(g1.x > 0.04 && g1.z > 0.04, `Expected 3D pull from orbiting planet, got (${g1.x}, ${g1.y}, ${g1.z})`);
});

test('6-DOF 3D aerodynamic lift is strictly orthogonal to 3D relative airflow and drag opposes it', () => {
  const planets = createPlanetSystem3D();
  const vel = { x: 1.2, y: 0.2, z: -0.6 };
  const qBase = quat.lookRotation(vel, { x: 0, y: 1, z: 0 });
  // Pitch nose up by +15 deg in body frame (+X axis)
  const qPitched = quat.mul(qBase, quat.fromAxisAngle(1, 0, 0, (15 * Math.PI) / 180));

  const plane = {
    pos: { x: 0.1, y: 1.8, z: 0.2 },
    vel,
    quat: qPitched,
    omega: { x: 0, y: 0, z: 0 },
    throttle: 0.85,
    boost: 1,
    flightTime: 0,
  };

  const res = evaluatePlaneForces3D(plane, planets, { pitch: 0, roll: 0, yaw: 0, boost: false, airbrake: false });
  const air = sampleAirfield3D(plane.pos, planets, 1.0);
  const vRel = v3.sub(plane.vel, air.wind);

  const liftDotV = v3.dot(res.telemetry.lift, vRel);
  const dragDotV = v3.dot(res.telemetry.drag, vRel);

  assert.ok(Math.abs(liftDotV) < 1e-11, `3D Lift must be orthogonal to 3D airflow, dot=${liftDotV}`);
  assert.ok(dragDotV < -0.5, `3D Drag must oppose 3D airflow, dot=${dragDotV}`);
  assert.ok(res.telemetry.lift.mag > 0.5, `Expected strong 3D lift at +15 deg AoA, got ${res.telemetry.lift.mag}`);
  assert.ok(res.telemetry.alphaDeg > 13 && res.telemetry.alphaDeg < 17);
});

test('3D quaternion flight preserves unit norm across 360-degree pitch loops and barrel rolls with weathercock stability', () => {
  const planets = createPlanetSystem3D();
  const plane = {
    pos: { x: 0, y: 2.2, z: 0 },
    vel: { x: 0, y: 0, z: -1.5 },
    quat: quat.identity(),
    omega: { x: 0, y: 0, z: 0 },
    throttle: 0.85,
    boost: 1,
    elevDeflect: 0,
    aileronDeflect: 0,
    airbrakeDeploy: 0,
    flightTime: 0,
  };

  // Perform aggressive simultaneous pitch + roll maneuver (zero gravity to isolate aero)
  for (let i = 0; i < 120; i++) {
    stepPlane3D(plane, planets, { pitch: 1, roll: 1, yaw: 0, boost: false, airbrake: false }, 0.015, {
      airDensity: 1.0,
      gravityScale: 0,
    });
  }
  const qNorm = Math.hypot(plane.quat.x, plane.quat.y, plane.quat.z, plane.quat.w);
  assert.ok(Math.abs(qNorm - 1.0) < 1e-6, `Quaternion drifted from unit norm: ${qNorm}`);

  // Release stick inside open airspace -> weathercock stability realigns nose to 3D airflow
  plane.pos = { x: 0, y: 2.0, z: 0 };
  let tel = null;
  for (let i = 0; i < 140; i++) {
    tel = stepPlane3D(plane, planets, { pitch: 0, roll: 0, yaw: 0, boost: false, airbrake: false }, 0.015, {
      airDensity: 1.0,
      gravityScale: 0,
    });
  }
  assert.ok(Math.abs(tel.alphaDeg) < 2 && Math.abs(tel.betaDeg) < 2, `Expected weathercock realignment, got alpha=${tel.alphaDeg}, beta=${tel.betaDeg}`);
});

test('3D universal air fills space, compresses near planets, carries 3D Vesper wake, and 3D gates score cleanly', () => {
  const game = new AeroGameEngine3D();
  game.reset('playing');
  for (let i = 0; i < 30; i++) {
    game.update(0.02, { pitch: 0, roll: 0, yaw: 0, boost: false, airbrake: false });
  }

  const deepAir = sampleAirfield3D({ x: 3.1, y: 1.9, z: 2.2 }, game.planets, 1.0);
  const planetAir = sampleAirfield3D({ x: -1.05 + 0.31, y: 0, z: 0 }, game.planets, 1.0);
  assert.ok(deepAir.rho >= 0.99);
  assert.ok(planetAir.rho > deepAir.rho * 1.4);

  // Fly straight through the 3D active gate
  game.plane.pos = { ...game.activeGate.pos };
  const events = game.update(0.016, { pitch: 0, roll: 0, yaw: 0, boost: false, airbrake: false });
  assert.ok(events.some((e) => e.kind === 'gate'));
  assert.equal(game.gatesCleared, 1);
  assert.equal(game.combo, 2);
});
