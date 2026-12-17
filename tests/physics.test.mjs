import test from 'node:test';
import assert from 'node:assert/strict';
import { SymplecticEngine, computeSystemInvariants } from '../src/physics/integrator.js';
import { getPresetById, makeBody } from '../src/physics/presets.js';

function makeEccentricTwoBody() {
  const M = 1.0;
  const m = 0.01;
  const rApo = 1.6;
  const ecc = 0.55;
  const mu = M + m;
  const vApo = Math.sqrt((mu / rApo) * (1 - ecc));
  return [
    makeBody({ name: 'Star', type: 'star', mass: M, x: -(m / mu) * rApo, y: 0, vx: 0, vy: -(m / mu) * vApo }),
    makeBody({ name: 'Planet', type: 'planet', mass: m, x: (M / mu) * rApo, y: 0, vx: 0, vy: (M / mu) * vApo }),
  ];
}

test('Yoshida 4th-order conserves energy to < 1e-8 and angular momentum to < 1e-12', () => {
  const engine = new SymplecticEngine();
  const bodies = makeEccentricTwoBody();
  const initial = computeSystemInvariants(bodies, 0);

  const dt = 0.004;
  for (let i = 0; i < 2000; i++) {
    engine.step(bodies, null, dt, { method: 'yoshida4', softening: 0 });
  }

  const final = computeSystemInvariants(bodies, 0);
  const relEnergyDrift = Math.abs(final.E - initial.E) / Math.abs(initial.E);
  const angMomDrift = Math.abs(final.L - initial.L);

  assert.ok(relEnergyDrift < 1e-8, `Expected relEnergyDrift < 1e-8, got ${relEnergyDrift}`);
  assert.ok(angMomDrift < 1e-12, `Expected angMomDrift < 1e-12, got ${angMomDrift}`);
});

test('Yoshida 4th-order is algebraically time-reversible under dt -> -dt', () => {
  const engine = new SymplecticEngine();
  const fig8 = getPresetById('figure8').build();
  const bodies = fig8.bodies;
  const snapshot = bodies.map((b) => ({ x: b.x, y: b.y, vx: b.vx, vy: b.vy }));

  const steps = 800;
  const dt = 0.004;
  for (let i = 0; i < steps; i++) {
    engine.step(bodies, null, dt, { method: 'yoshida4', softening: 1e-6 });
  }
  for (let i = 0; i < steps; i++) {
    engine.step(bodies, null, -dt, { method: 'yoshida4', softening: 1e-6 });
  }

  for (let i = 0; i < bodies.length; i++) {
    const posErr = Math.hypot(bodies[i].x - snapshot[i].x, bodies[i].y - snapshot[i].y);
    const velErr = Math.hypot(bodies[i].vx - snapshot[i].vx, bodies[i].vy - snapshot[i].vy);
    assert.ok(posErr < 1e-10, `Body ${i} position reversibility error too large: ${posErr}`);
    assert.ok(velErr < 1e-10, `Body ${i} velocity reversibility error too large: ${velErr}`);
  }
});

test('Yoshida 4th-order exhibits O(dt^4) convergence and vastly outperforms Forward Euler', () => {
  const runEnergyError = (method, dt, totalT) => {
    const engine = new SymplecticEngine();
    const bodies = makeEccentricTwoBody();
    const e0 = computeSystemInvariants(bodies, 0).E;
    const n = Math.round(totalT / dt);
    let maxErr = 0;
    for (let i = 0; i < n; i++) {
      engine.step(bodies, null, dt, { method, softening: 0 });
      const err = Math.abs(computeSystemInvariants(bodies, 0).E - e0) / Math.abs(e0);
      if (err > maxErr) maxErr = err;
    }
    return maxErr;
  };

  const yoshCoarse = runEnergyError('yoshida4', 0.02, 4.0);
  const yoshFine = runEnergyError('yoshida4', 0.01, 4.0);
  const eulerFine = runEnergyError('euler', 0.01, 4.0);

  // Halving dt should reduce 4th-order error by roughly 2^4 = 16x
  const orderRatio = yoshCoarse / yoshFine;
  assert.ok(orderRatio > 12 && orderRatio < 20, `Expected ~16x 4th-order error drop, got ${orderRatio.toFixed(2)}x`);
  assert.ok(eulerFine / yoshFine > 1e4, `Expected Yoshida to beat Euler by > 10,000x, got ${(eulerFine / yoshFine).toFixed(0)}x`);
});
