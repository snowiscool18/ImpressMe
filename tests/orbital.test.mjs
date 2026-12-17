import test from 'node:test';
import assert from 'node:assert/strict';
import { G } from '../src/physics/constants.js';
import {
  computeLagrangePoints,
  computeOsculatingElements,
  computeRocheLimit,
  resolveInteractions,
} from '../src/physics/orbital.js';
import { makeBody } from '../src/physics/presets.js';

test('Newton-Raphson L1-L5 Lagrange points satisfy exact co-rotating force equilibrium (< 1e-10)', () => {
  const massRatios = [0.001, 0.0185, 0.28];

  for (const mu of massRatios) {
    const M = 2.0;
    const m2 = M * mu;
    const m1 = M * (1 - mu);
    const R = 1.7;
    const omega = Math.sqrt((G * M) / (R * R * R));

    const b1 = makeBody({ name: 'P1', type: 'star', mass: m1, x: -mu * R, y: 0, vx: 0, vy: -omega * mu * R });
    const b2 = makeBody({ name: 'P2', type: 'giant', mass: m2, x: (1 - mu) * R, y: 0, vx: 0, vy: omega * (1 - mu) * R });

    const lag = computeLagrangePoints([b1, b2]);
    assert.ok(lag && lag.points.length === 5);

    for (const pt of lag.points) {
      // Net acceleration in co-rotating frame: a_grav1 + a_grav2 + omega^2 * (r - r_bary) == 0
      const dx1 = b1.x - pt.x;
      const dy1 = b1.y - pt.y;
      const r1 = Math.hypot(dx1, dy1);

      const dx2 = b2.x - pt.x;
      const dy2 = b2.y - pt.y;
      const r2 = Math.hypot(dx2, dy2);

      const ax = (G * m1 * dx1) / (r1 ** 3) + (G * m2 * dx2) / (r2 ** 3) + omega * omega * (pt.x - lag.barycenter.x);
      const ay = (G * m1 * dy1) / (r1 ** 3) + (G * m2 * dy2) / (r2 ** 3) + omega * omega * (pt.y - lag.barycenter.y);
      const residual = Math.hypot(ax, ay);

      assert.ok(residual < 1e-10, `Residual acceleration at ${pt.label} (mu=${mu}) too high: ${residual}`);
    }

    // Routh stability criterion mu < 0.0385208965
    const expectedStable = mu < 0.0385208965;
    assert.equal(lag.points[3].stable, expectedStable);
    assert.equal(lag.points[4].stable, expectedStable);
  }
});

test('Osculating Keplerian element solver recovers exact eccentricity, semi-major axis, and period', () => {
  const M = 2.0;
  const m = 0.002;
  const mu = G * (M + m);
  const aTarget = 1.5;
  const eTarget = 0.6;
  const rPeri = aTarget * (1 - eTarget);
  const vPeri = Math.sqrt((mu * (1 + eTarget)) / rPeri);

  const star = makeBody({ name: 'Sol', type: 'star', mass: M, x: 0, y: 0, vx: 0, vy: 0 });
  const comet = makeBody({ name: 'Comet', type: 'planet', mass: m, x: rPeri, y: 0, vx: 0, vy: vPeri });

  const elem = computeOsculatingElements(comet, [star, comet]);
  assert.ok(elem);
  assert.ok(Math.abs(elem.eccentricity - eTarget) < 1e-12);
  assert.ok(Math.abs(elem.semiMajorAxis - aTarget) < 1e-12);
  const expectedPeriod = 2 * Math.PI * Math.sqrt((aTarget ** 3) / mu);
  assert.ok(Math.abs(elem.period - expectedPeriod) < 1e-12);
  assert.equal(elem.bound, true);
});

test('Physical mergers conserve total mass and linear momentum exactly', () => {
  const a = makeBody({ name: 'A', type: 'star', mass: 1.4, radius: 0.08, x: 0, y: 0, vx: 0.3, vy: -0.2 });
  const b = makeBody({ name: 'B', type: 'planet', mass: 0.2, radius: 0.05, x: 0.05, y: 0.01, vx: -0.9, vy: 0.7 });
  const bodies = [a, b];
  const particles = [];

  const px0 = a.mass * a.vx + b.mass * b.vx;
  const py0 = a.mass * a.vy + b.mass * b.vy;
  const m0 = a.mass + b.mass;

  const events = resolveInteractions(bodies, particles, { allowMergers: true, allowRoche: false });
  assert.equal(events.length, 1);
  assert.equal(events[0].kind, 'merger');
  assert.equal(bodies.length, 1);
  assert.ok(Math.abs(bodies[0].mass - m0) < 1e-12);
  assert.ok(Math.abs(bodies[0].mass * bodies[0].vx - px0) < 1e-12);
  assert.ok(Math.abs(bodies[0].mass * bodies[0].vy - py0) < 1e-12);
});

test('Roche limit shreds approaching planet into debris stream before direct impact', () => {
  const star = makeBody({ name: 'Star', type: 'star', mass: 2.0, radius: 0.08, density: 1.41, x: 0, y: 0, vx: 0, vy: 0 });
  const moon = makeBody({ name: 'Moon', type: 'planet', mass: 0.005, radius: 0.02, density: 1.2, x: 0.14, y: 0, vx: 0, vy: 3.5 });

  const roche = computeRocheLimit(star, moon);
  assert.ok(roche > 0.14, `Expected moon at 0.14 to be inside Roche limit ${roche}`);

  const bodies = [star, moon];
  const particles = [];
  const events = resolveInteractions(bodies, particles, { allowMergers: true, allowRoche: true });

  assert.equal(events.length, 1);
  assert.equal(events[0].kind, 'roche');
  assert.equal(bodies.length, 1);
  assert.ok(particles.length >= 24, `Expected tidal debris particles, got ${particles.length}`);
});
