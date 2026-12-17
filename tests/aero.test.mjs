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

test('All 3 orbiting planets (Vesper Figure-8 + small planets Lyra & Nyx) close exact Euler Newtonian orbits (< 1e-10) while 2 stay fixed', () => {
  const planets = createPlanetSystem();
  assert.equal(planets.length, 5, 'Expected 2 fixed planets + 1 Figure-8 orbiter + 2 orbiting small planets');

  const verifyOrbit = (planetIdx, exactPeriod, checkFigure8 = false) => {
    const sys = createPlanetSystem();
    const p = sys[planetIdx];
    const x0 = p.x;
    const y0 = p.y;
    const vx0 = p.vx;
    const vy0 = p.vy;

    const totalSimTime = exactPeriod / SYSTEM_CONFIG.orbitTimeScale;
    const steps = 16000;
    const dt = totalSimTime / steps;

    let visitedLeft = false;
    let visitedRight = false;
    let visitedTop = false;
    let visitedBottom = false;

    for (let i = 0; i < steps; i++) {
      stepOrbitingPlanet(sys, dt);
      if (p.x < -1.5) visitedLeft = true;
      if (p.x > 1.5) visitedRight = true;
      if (p.y > 0.7) visitedTop = true;
      if (p.y < -0.7) visitedBottom = true;
    }

    // Two fixed planets never move
    assert.equal(sys[0].x, -SYSTEM_CONFIG.fixedHalfSeparation);
    assert.equal(sys[0].y, 0);
    assert.equal(sys[1].x, SYSTEM_CONFIG.fixedHalfSeparation);
    assert.equal(sys[1].y, 0);

    if (checkFigure8) {
      assert.ok(visitedLeft && visitedRight, 'Expected Vesper to loop around both fixed planets');
    } else {
      assert.ok(visitedLeft && visitedRight && visitedTop && visitedBottom, `Expected ${p.id} to encircle both fixed planets`);
    }

    const closureErr = Math.hypot(p.x - x0, p.y - y0, p.vx - vx0, p.vy - vy0);
    assert.ok(closureErr < 1e-10, `Expected ${p.id} Euler orbit closure < 1e-10, got ${closureErr}`);
  };

  verifyOrbit(2, SYSTEM_CONFIG.orbitExactPeriod, true);
  verifyOrbit(3, SYSTEM_CONFIG.lyraExactPeriod, false);
  verifyOrbit(4, SYSTEM_CONFIG.nyxExactPeriod, false);
});

test('Plane gravity sums contributions from ALL FIVE planets including Vesper and both small planets (Lyra & Nyx)', () => {
  const planets = createPlanetSystem();

  // Compare full 5-planet gravity against subsets excluding each orbiting body to prove every planet pulls the plane
  const probeX = 0.15;
  const probeY = 0.65;
  const gAll = computePlaneGravity(probeX, probeY, planets, 1.0);
  assert.ok(gAll.mag > 0.5, `Expected strong combined 5-planet gravity, got ${gAll.mag}`);

  for (let i = 0; i < planets.length; i++) {
    const withoutOne = planets.filter((_, idx) => idx !== i);
    const gWithout = computePlaneGravity(probeX, probeY, withoutOne, 1.0);
    const delta = Math.hypot(gAll.gx - gWithout.gx, gAll.gy - gWithout.gy);
    assert.ok(delta > 0.015, `Expected planet ${planets[i].id} to contribute non-zero gravity, got delta=${delta}`);
  }

  // Advance orbiting planets and verify dynamic gravity shifts with Vesper, Lyra, and Nyx motion
  for (let i = 0; i < 120; i++) stepOrbitingPlanet(planets, 0.01);
  assert.ok(planets[2].x > 0.3, 'Vesper should advance into +x');
  assert.ok(planets[3].y > 0.3, 'Lyra should advance along its clockwise halo');
  assert.ok(planets[4].y > 0.3, 'Nyx should advance along its counter-clockwise halo');

  const gMoved = computePlaneGravity(0, 0.7, planets, 1.0);
  const gStart = computePlaneGravity(0, 0.7, createPlanetSystem(), 1.0);
  const shift = Math.hypot(gMoved.gx - gStart.gx, gMoved.gy - gStart.gy);
  assert.ok(shift > 0.1, `Expected moving orbiting planets to shift gravity field, got shift=${shift}`);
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

test('Universal air permeates the entire arena, compresses near all 5 planets, and carries orbiting planet wakes', () => {
  const planets = createPlanetSystem();
  for (let i = 0; i < 60; i++) {
    stepOrbitingPlanet(planets, 0.02);
    for (let idx = 2; idx < planets.length; idx++) {
      planets[idx].wakeHistory.push({
        x: planets[idx].x,
        y: planets[idx].y,
        vx: planets[idx].vx,
        vy: planets[idx].vy,
      });
    }
  }

  const deepSpace = sampleAirfield(3.0, 2.0, planets, 1.0);
  const nearFixed = sampleAirfield(-1.05 + 0.3, 0, planets, 1.0);
  const nearLyra = sampleAirfield(planets[3].x + 0.16, planets[3].y, planets, 1.0);
  const tailVesper = planets[2].wakeHistory[planets[2].wakeHistory.length - 4];
  const inVesperWake = sampleAirfield(tailVesper.x, tailVesper.y, planets, 1.0);
  const tailNyx = planets[4].wakeHistory[planets[4].wakeHistory.length - 4];
  const inNyxWake = sampleAirfield(tailNyx.x, tailNyx.y, planets, 1.0);

  assert.ok(deepSpace.rho >= 0.99, `Universal air must exist everywhere, got rho=${deepSpace.rho}`);
  assert.ok(nearFixed.rho > deepSpace.rho * 1.4, 'Air should compress inside fixed planet atmospheric shell');
  assert.ok(nearLyra.rho > deepSpace.rho * 1.25, 'Air should compress inside small planet atmospheric shell');
  assert.ok(inVesperWake.wakeStrength > 0.25, `Expected measurable slipstream wake behind Vesper, got ${inVesperWake.wakeStrength}`);
  assert.ok(inNyxWake.wakeStrength > 0.2, `Expected measurable slipstream wake behind Nyx, got ${inNyxWake.wakeStrength}`);
});

test('AeroGameEngine awards score, combo, and time bonus upon flying through active Chrono-Gate with 5 planets active', () => {
  const game = new AeroGameEngine();
  assert.equal(game.planets.length, 5);
  assert.equal(game.orbitalTracks.length, 3, 'Expected 3 pre-seeded closed orbital reference tracks');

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

test('Aircraft executes crisp high-G turns without choking turn rate or stalling under normal cruise/boost steer', () => {
  const planets = createPlanetSystem();
  const plane = {
    x: 0,
    y: 0,
    vx: 1.43,
    vy: 0,
    angle: 0,
    omega: 0,
    throttle: 0.78,
    boost: 1,
    elevatorDeflect: 0,
    airbrakeDeploy: 0,
    flightTime: 0,
  };

  let totalTurn = 0;
  let prevHdg = 0;
  let t90 = null;
  let lastTel = null;

  for (let i = 1; i <= 180; i++) {
    lastTel = stepPlane(plane, planets, { steer: 1, throttleUp: false, airbrake: false, boost: false }, 0.01, {
      airDensity: 1.0,
      gravityScale: 0,
    });
    const hdg = Math.atan2(plane.vy, plane.vx);
    let dH = hdg - prevHdg;
    while (dH > Math.PI) dH -= Math.PI * 2;
    while (dH < -Math.PI) dH += Math.PI * 2;
    totalTurn += dH;
    prevHdg = hdg;
    if (t90 === null && totalTurn >= Math.PI / 2) t90 = i * 0.01;
  }

  const v = Math.hypot(plane.vx, plane.vy);
  const turnRate = (lastTel.lift.mag + lastTel.thrust.mag * Math.sin(Math.abs(lastTel.alpha))) / Math.max(0.01, v);
  const turnRadius = v / Math.max(0.01, turnRate);

  assert.ok(t90 !== null && t90 < 0.85, `Expected 90-deg turn in < 0.85s, got ${t90}`);
  assert.ok(turnRadius < 0.55, `Expected tight aerobatic turn radius < 0.55, got ${turnRadius}`);
  assert.equal(lastTel.stalled, false, 'Normal cruise turn should stay attached below stall angle');
});

test('Gravity defaults to 1.5x and thrust defaults to 50%, hitting 0% or 100% in 2.0s of hold and locking on release', () => {
  const game = new AeroGameEngine();
  assert.equal(game.tuning.gravityScale, 1.5, 'Expected default gravityScale to start at 1.5x');

  game.reset('playing');
  assert.equal(Math.round(game.plane.throttle * 100), 50, 'Expected default thrust to start at 50%');

  // Holding Down for exactly 2.0s drops 50% -> 0% (25%/s)
  for (let i = 0; i < 100; i++) {
    game.update(0.02, { steer: 0, throttleDelta: 0, throttleUp: false, throttleDown: true, airbrake: false, boost: false, fire: false });
  }
  assert.equal(Math.round(game.plane.throttle * 100), 0, 'Holding Down for 2.0s from 50% must reach 0%');
  assert.equal(game.telemetry.thrust.mag, 0, 'At 0% thrust, engine thrust must be strictly 0');

  // Releasing stays locked at 0%
  for (let i = 0; i < 30; i++) {
    game.update(0.016, { steer: 0, throttleDelta: 0, throttleUp: false, throttleDown: false, airbrake: false, boost: false, fire: false });
  }
  assert.equal(Math.round(game.plane.throttle * 100), 0);

  // Reset to 50% -> holding Boost/Up for exactly 2.0s ramps 50% -> 100% (25%/s)
  game.reset('playing');
  for (let i = 0; i < 100; i++) {
    game.update(0.02, { steer: 0, throttleDelta: 0, throttleUp: true, throttleDown: false, airbrake: false, boost: false, fire: false });
  }
  assert.equal(Math.round(game.plane.throttle * 100), 100, 'Holding Boost/Up for 2.0s from 50% must reach 100%');

  // Releasing stays locked at 100%
  for (let i = 0; i < 30; i++) {
    game.update(0.016, { steer: 0, throttleDelta: 0, throttleUp: false, throttleDown: false, airbrake: false, boost: false, fire: false });
  }
  assert.equal(Math.round(game.plane.throttle * 100), 100);
});

test('Hostile chaser pursues player, locks on, fires gravity-curved bolts, respects planet cover, and can be wrecked on planets', async () => {
  const { hasClearLineOfSight, spawnChaserBolt, stepChaserBolts } = await import('../src/game/chaser-ai.js');
  const game = new AeroGameEngine();
  game.reset('playing');
  assert.ok(game.chaser && game.chaser.alive, 'Chaser should spawn alive');

  // 1. Planet occlusion test: Solis at (-1.05, 0) blocks LOS between (-1.8, 0) and (-0.2, 0)
  assert.equal(hasClearLineOfSight(-1.8, 0, -0.2, 0, game.planets), false, 'Solis must block line of sight');
  assert.equal(hasClearLineOfSight(-1.8, 1.2, -0.2, 1.2, game.planets), true, 'Open space must have clear LOS');

  // 2. Position chaser directly behind player in open space with grace/cooldown cleared -> must lock & fire!
  game.plane.x = 0.2;
  game.plane.y = 1.35;
  game.plane.vx = 1.2;
  game.plane.vy = 0;
  game.plane.angle = 0;
  game.plane.invulnTimer = 0;

  game.chaser.x = -0.7;
  game.chaser.y = 1.35;
  game.chaser.vx = 1.2;
  game.chaser.vy = 0;
  game.chaser.angle = 0;
  game.chaser.graceTimer = 0;
  game.chaser.fireCooldown = 0;

  let fired = false;
  for (let i = 0; i < 45; i++) {
    const evs = game.update(0.02, { steer: 0, throttleDelta: 0, throttleUp: false, throttleDown: false, airbrake: false, boost: false, fire: false });
    if (evs.some((e) => e.kind === 'chaserShot')) fired = true;
  }
  assert.ok(fired, 'Chaser must lock on and fire bolts when aligned behind player');

  // 3. Tracer bolts curve under 5-planet gravity and explode when hitting a planet crust
  const planets = createPlanetSystem();
  const bolt = spawnChaserBolt({ x: -1.8, y: 0, vx: 0, vy: 0, angle: 0 });
  bolt.vy = 0; // fired straight toward Solis at (-1.05, 0)
  const bolts = [bolt];
  let planetHit = false;
  for (let i = 0; i < 60; i++) {
    const evs = stepChaserBolts(bolts, planets, null, 0.01, { gravityScale: 1.5 });
    if (evs.some((e) => e.kind === 'boltPlanet')) {
      planetHit = true;
      break;
    }
  }
  assert.ok(planetHit, 'Tracer bolt fired into a planet must be blocked by the planet crust');

  // 4. Luring chaser into a planet wrecks it and awards bonus score
  game.chaser.alive = true;
  game.chaser.x = game.planets[0].x;
  game.chaser.y = game.planets[0].y;
  const prevScore = game.score;
  const killEvs = game.update(0.016, { steer: 0, throttleDelta: 0, throttleUp: false, throttleDown: false, airbrake: false, boost: false, fire: false });
  assert.ok(killEvs.some((e) => e.kind === 'chaserKill'), 'Expected chaserKill event on planet impact');
  assert.equal(game.chaser.alive, false);
  assert.ok(game.score >= prevScore + 500, 'Expected bonus score for wrecking the chaser');
});

test('Pressing Space fires player cannon bolts that damage and shoot down the hostile chaser', () => {
  const game = new AeroGameEngine();
  game.reset('playing');

  // Place player directly behind chaser in open space aiming straight at it
  game.plane.x = -0.6;
  game.plane.y = 1.45;
  game.plane.vx = 1.0;
  game.plane.vy = 0;
  game.plane.angle = 0;

  game.chaser.x = 0.05;
  game.chaser.y = 1.45;
  game.chaser.vx = 1.0;
  game.chaser.vy = 0;
  game.chaser.angle = 0;

  let shotCount = 0;
  let damagedCount = 0;
  let killed = false;

  for (let i = 0; i < 65; i++) {
    // Keep planes aligned horizontally for deterministic multi-hit shot verification
    game.plane.angle = 0;
    game.chaser.y = game.plane.y;
    game.chaser.x = game.plane.x + 0.55;
    const evs = game.update(0.02, { steer: 0, throttleDelta: 0, throttleUp: false, throttleDown: false, airbrake: false, boost: false, fire: true });
    for (const ev of evs) {
      if (ev.kind === 'playerShot') shotCount += 1;
      if (ev.kind === 'chaserDamaged') damagedCount += 1;
      if (ev.kind === 'chaserKill') killed = true;
    }
    if (killed) break;
  }

  assert.ok(shotCount >= 3, `Expected player cannon to fire >= 3 bolts, got ${shotCount}`);
  assert.ok(damagedCount >= 2, `Expected >= 2 chaser damage hits before destruction, got ${damagedCount}`);
  assert.equal(killed, true, 'Expected 3 player cannon hits to shoot down the hostile chaser');
  assert.equal(game.chaserKills, 1);
  assert.ok(game.score >= 500);
});
