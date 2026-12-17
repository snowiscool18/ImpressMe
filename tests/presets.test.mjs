import test from 'node:test';
import assert from 'node:assert/strict';
import { SymplecticEngine } from '../src/physics/integrator.js';
import { getPresetById } from '../src/physics/presets.js';

test('Chenciner-Montgomery Figure-8 completes an exact periodic orbit after T = 6.32591398', () => {
  const preset = getPresetById('figure8');
  const { bodies } = preset.build();
  const initial = bodies.map((b) => ({ x: b.x, y: b.y }));

  const T = 6.32591398;
  const steps = 2000;
  const dt = T / steps;
  const engine = new SymplecticEngine();

  for (let i = 0; i < steps; i++) {
    engine.step(bodies, null, dt, { method: 'yoshida4', softening: 0 });
  }

  for (let i = 0; i < bodies.length; i++) {
    const err = Math.hypot(bodies[i].x - initial[i].x, bodies[i].y - initial[i].y);
    assert.ok(err < 2e-3, `Figure-8 body ${i} failed periodicity check: err=${err}`);
  }
});

test('Suvakov-Dmitrasinovic Moth I (I.B.1) closes to < 1e-5 after exact period T = 14.8943055130031', () => {
  const preset = getPresetById('moth1');
  const { bodies } = preset.build();
  const initial = bodies.map((b) => ({ x: b.x, y: b.y }));

  const T = 14.8943055130031;
  const steps = 24000;
  const dt = T / steps;
  const engine = new SymplecticEngine();

  for (let i = 0; i < steps; i++) {
    engine.step(bodies, null, dt, { method: 'yoshida4', softening: 0 });
  }

  for (let i = 0; i < bodies.length; i++) {
    const err = Math.hypot(bodies[i].x - initial[i].x, bodies[i].y - initial[i].y);
    assert.ok(err < 1e-5, `Moth I body ${i} failed periodicity check: err=${err}`);
  }
});

test('Chaos Twin probes exhibit genuine exponential Lyapunov divergence from 1e-5', () => {
  const preset = getPresetById('chaos');
  const { bodies } = preset.build();
  const alpha = bodies.find((b) => b.tracerTag === 'alpha');
  const beta = bodies.find((b) => b.tracerTag === 'beta');
  const d0 = Math.hypot(alpha.x - beta.x, alpha.y - beta.y);
  assert.ok(Math.abs(d0 - 1e-5) < 1e-9);

  const engine = new SymplecticEngine();
  for (let i = 0; i < 2600; i++) {
    engine.step(bodies, null, 0.004, { method: 'yoshida4', softening: preset.softening });
  }

  const dFinal = Math.hypot(alpha.x - beta.x, alpha.y - beta.y);
  assert.ok(dFinal / d0 > 1e3, `Expected >1000x chaotic divergence, got ${(dFinal / d0).toFixed(1)}x`);
});

test('Lagrange Trojans remain stably trapped around orbital radius over multiple orbits', () => {
  const preset = getPresetById('trojans');
  const { bodies, particles } = preset.build();
  const engine = new SymplecticEngine();

  for (let i = 0; i < 1200; i++) {
    engine.step(bodies, particles, 0.005, { method: 'yoshida4', softening: preset.softening });
  }

  let trapped = 0;
  for (const p of particles) {
    const r = Math.hypot(p.x - bodies[0].x, p.y - bodies[0].y);
    if (r > 1.2 && r < 2.2) trapped += 1;
  }
  assert.ok(trapped / particles.length > 0.95, `Expected >95% Trojans stably librating, got ${trapped}/${particles.length}`);
});

test('Binary GW inspiral strictly decreases orbital separation under quadrupole damping', () => {
  const preset = getPresetById('inspiral');
  const { bodies } = preset.build();
  const r0 = Math.hypot(bodies[1].x - bodies[0].x, bodies[1].y - bodies[0].y);
  const engine = new SymplecticEngine();

  for (let i = 0; i < 800; i++) {
    engine.step(bodies, null, 0.004, {
      method: 'yoshida4',
      softening: preset.softening,
      gwStrength: preset.gwStrength,
    });
  }

  const r1 = Math.hypot(bodies[1].x - bodies[0].x, bodies[1].y - bodies[0].y);
  assert.ok(r1 < r0 * 0.92, `Expected inspiral shrinkage from ${r0.toFixed(3)}, got ${r1.toFixed(3)}`);
});
