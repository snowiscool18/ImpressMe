import { G, DEFAULT_SOFTENING, YOSHIDA_C, YOSHIDA_D } from './constants.js';

/**
 * Compute pairwise gravitational accelerations for massive bodies and
 * one-way gravitational accelerations for lightweight/test particles.
 *
 * Complexity: O(N^2) for N massive bodies, O(N * M) for M particles.
 */
export function computeAccelerations(bodies, particles, ax, ay, pax, pay, softening = DEFAULT_SOFTENING) {
  const n = bodies.length;
  const eps2 = softening * softening;

  for (let i = 0; i < n; i++) {
    ax[i] = 0;
    ay[i] = 0;
  }

  for (let i = 0; i < n; i++) {
    const bi = bodies[i];
    const xi = bi.x;
    const yi = bi.y;
    const mi = bi.mass;

    for (let j = i + 1; j < n; j++) {
      const bj = bodies[j];
      const dx = bj.x - xi;
      const dy = bj.y - yi;
      const r2 = dx * dx + dy * dy + eps2;
      const invR = 1 / Math.sqrt(r2);
      const invR3 = invR * invR * invR;
      const f = G * invR3;

      const fx = dx * f;
      const fy = dy * f;

      ax[i] += fx * bj.mass;
      ay[i] += fy * bj.mass;
      ax[j] -= fx * mi;
      ay[j] -= fy * mi;
    }
  }

  if (particles && particles.length > 0) {
    const m = particles.length;
    // Slightly larger softening for ring/debris particles to prevent slingshot spikes
    const peps2 = Math.max(eps2, 1e-4);
    for (let p = 0; p < m; p++) {
      const part = particles[p];
      let fx = 0;
      let fy = 0;
      const px = part.x;
      const py = part.y;

      for (let i = 0; i < n; i++) {
        const bi = bodies[i];
        const dx = bi.x - px;
        const dy = bi.y - py;
        const r2 = dx * dx + dy * dy + peps2;
        const invR = 1 / Math.sqrt(r2);
        const f = G * bi.mass * invR * invR * invR;
        fx += dx * f;
        fy += dy * f;
      }

      pax[p] = fx;
      pay[p] = fy;
    }
  }
}

/**
 * Optional post-Newtonian quadrupole gravitational-wave radiation reaction
 * applied between the two dominant compact bodies in inspiral scenarios.
 * Returns instantaneous quadrupole wave emission metadata for visualization.
 */
function applyGWRadiation(bodies, dt, gwStrength, ax, ay) {
  if (!gwStrength || bodies.length < 2) return null;

  // Identify two most massive compact/star bodies
  let i1 = 0;
  let i2 = 1;
  if (bodies[1].mass > bodies[0].mass) {
    i1 = 1;
    i2 = 0;
  }
  for (let i = 2; i < bodies.length; i++) {
    if (bodies[i].mass > bodies[i1].mass) {
      i2 = i1;
      i1 = i;
    } else if (bodies[i].mass > bodies[i2].mass) {
      i2 = i;
    }
  }

  const b1 = bodies[i1];
  const b2 = bodies[i2];
  const dx = b2.x - b1.x;
  const dy = b2.y - b1.y;
  const r2 = dx * dx + dy * dy + 1e-4;
  const r = Math.sqrt(r2);
  const dvx = b2.vx - b1.vx;
  const dvy = b2.vy - b1.vy;

  const M = b1.mass + b2.mass;
  const mu = (b1.mass * b2.mass) / M;

  // Peters-Mathews scaling: damping rate proportional to M^2 * mu / r^4
  const damping = Math.min(0.6, (gwStrength * M * mu) / (r2 * r2 + 0.015));

  // Dissipate relative kinetic energy along relative velocity
  const relSpeed = Math.hypot(dvx, dvy);
  const scale = damping * Math.sign(dt);
  if (relSpeed > 1e-6) {
    ax[i1] += (dvx * scale * b2.mass) / M;
    ay[i1] += (dvy * scale * b2.mass) / M;
    ax[i2] -= (dvx * scale * b1.mass) / M;
    ay[i2] -= (dvy * scale * b1.mass) / M;
  }

  const omega = (dx * dvy - dy * dvx) / r2;
  const strainAmp = Math.min(1.8, (mu * Math.pow(Math.abs(omega), 1.33) * r * r) * 0.45);
  return {
    cx: (b1.x * b1.mass + b2.x * b2.mass) / M,
    cy: (b1.y * b1.mass + b2.y * b2.mass) / M,
    omega,
    phase: Math.atan2(dy, dx),
    separation: r,
    strainAmp,
  };
}

/**
 * Reusable scratch buffers avoid per-substep garbage collection at 60fps.
 */
export class SymplecticEngine {
  constructor() {
    this._ax = new Float64Array(64);
    this._ay = new Float64Array(64);
    this._pax = new Float64Array(1024);
    this._pay = new Float64Array(1024);
  }

  _ensureBuffers(nBodies, nParticles) {
    if (this._ax.length < nBodies) {
      const next = Math.max(nBodies * 2, 64);
      this._ax = new Float64Array(next);
      this._ay = new Float64Array(next);
    }
    if (this._pax.length < nParticles) {
      const next = Math.max(nParticles * 2, 1024);
      this._pax = new Float64Array(next);
      this._pay = new Float64Array(next);
    }
  }

  /**
   * Advance the N-body system by one step `dt` using the selected numerical scheme:
   *  - 'yoshida4': 4th-order time-reversible symplectic integrator (default)
   *  - 'verlet':   2nd-order Velocity Verlet symplectic integrator
   *  - 'euler':    1st-order non-symplectic forward Euler (for live educational contrast)
   */
  step(bodies, particles, dt, options = {}) {
    const method = options.method || 'yoshida4';
    const softening = options.softening ?? DEFAULT_SOFTENING;
    const gwStrength = options.gwStrength || 0;

    const n = bodies.length;
    const m = particles ? particles.length : 0;
    this._ensureBuffers(n, m);

    const ax = this._ax;
    const ay = this._ay;
    const pax = this._pax;
    const pay = this._pay;
    let gwInfo = null;

    if (method === 'yoshida4') {
      // Drift c1 -> Kick d1 -> Drift c2 -> Kick d2 -> Drift c3 -> Kick d3 -> Drift c4
      for (let s = 0; s < 3; s++) {
        const cdt = YOSHIDA_C[s] * dt;
        for (let i = 0; i < n; i++) {
          bodies[i].x += bodies[i].vx * cdt;
          bodies[i].y += bodies[i].vy * cdt;
        }
        for (let p = 0; p < m; p++) {
          particles[p].x += particles[p].vx * cdt;
          particles[p].y += particles[p].vy * cdt;
        }

        computeAccelerations(bodies, particles, ax, ay, pax, pay, softening);
        if (gwStrength > 0) {
          gwInfo = applyGWRadiation(bodies, dt, gwStrength, ax, ay);
        }

        const ddt = YOSHIDA_D[s] * dt;
        for (let i = 0; i < n; i++) {
          bodies[i].vx += ax[i] * ddt;
          bodies[i].vy += ay[i] * ddt;
        }
        for (let p = 0; p < m; p++) {
          particles[p].vx += pax[p] * ddt;
          particles[p].vy += pay[p] * ddt;
        }
      }

      const c4dt = YOSHIDA_C[3] * dt;
      for (let i = 0; i < n; i++) {
        bodies[i].x += bodies[i].vx * c4dt;
        bodies[i].y += bodies[i].vy * c4dt;
      }
      for (let p = 0; p < m; p++) {
        particles[p].x += particles[p].vx * c4dt;
        particles[p].y += particles[p].vy * c4dt;
      }
    } else if (method === 'verlet') {
      // Leapfrog / Velocity Verlet (Drift-Kick-Drift form, symmetric & time-reversible)
      const halfDt = 0.5 * dt;
      for (let i = 0; i < n; i++) {
        bodies[i].x += bodies[i].vx * halfDt;
        bodies[i].y += bodies[i].vy * halfDt;
      }
      for (let p = 0; p < m; p++) {
        particles[p].x += particles[p].vx * halfDt;
        particles[p].y += particles[p].vy * halfDt;
      }

      computeAccelerations(bodies, particles, ax, ay, pax, pay, softening);
      if (gwStrength > 0) {
        gwInfo = applyGWRadiation(bodies, dt, gwStrength, ax, ay);
      }

      for (let i = 0; i < n; i++) {
        bodies[i].vx += ax[i] * dt;
        bodies[i].vy += ay[i] * dt;
        bodies[i].x += bodies[i].vx * halfDt;
        bodies[i].y += bodies[i].vy * halfDt;
      }
      for (let p = 0; p < m; p++) {
        particles[p].vx += pax[p] * dt;
        particles[p].vy += pay[p] * dt;
        particles[p].x += particles[p].vx * halfDt;
        particles[p].y += particles[p].vy * halfDt;
      }
    } else {
      // Naive 1st-order Forward Euler (non-symplectic; gains secular energy error)
      computeAccelerations(bodies, particles, ax, ay, pax, pay, softening);
      if (gwStrength > 0) {
        gwInfo = applyGWRadiation(bodies, dt, gwStrength, ax, ay);
      }

      for (let i = 0; i < n; i++) {
        bodies[i].x += bodies[i].vx * dt;
        bodies[i].y += bodies[i].vy * dt;
        bodies[i].vx += ax[i] * dt;
        bodies[i].vy += ay[i] * dt;
      }
      for (let p = 0; p < m; p++) {
        particles[p].x += particles[p].vx * dt;
        particles[p].y += particles[p].vy * dt;
        particles[p].vx += pax[p] * dt;
        particles[p].vy += pay[p] * dt;
      }
    }

    return gwInfo;
  }
}

/**
 * Compute exact physical invariants of the massive N-body system:
 *  - Kinetic energy K
 *  - Gravitational potential energy U
 *  - Total Hamiltonian energy E = K + U
 *  - Total angular momentum L_z about the barycenter
 *  - Barycenter position & velocity
 *  - Virial ratio 2K / |U|
 */
export function computeSystemInvariants(bodies, softening = DEFAULT_SOFTENING) {
  const n = bodies.length;
  const eps2 = softening * softening;
  let totalMass = 0;
  let cx = 0;
  let cy = 0;
  let cvx = 0;
  let cvy = 0;

  for (let i = 0; i < n; i++) {
    const b = bodies[i];
    totalMass += b.mass;
    cx += b.x * b.mass;
    cy += b.y * b.mass;
    cvx += b.vx * b.mass;
    cvy += b.vy * b.mass;
  }

  if (totalMass > 0) {
    cx /= totalMass;
    cy /= totalMass;
    cvx /= totalMass;
    cvy /= totalMass;
  }

  let K = 0;
  let U = 0;
  let L = 0;

  for (let i = 0; i < n; i++) {
    const bi = bodies[i];
    const rx = bi.x - cx;
    const ry = bi.y - cy;
    const vx = bi.vx - cvx;
    const vy = bi.vy - cvy;

    K += 0.5 * bi.mass * (bi.vx * bi.vx + bi.vy * bi.vy);
    L += bi.mass * (rx * vy - ry * vx);

    for (let j = i + 1; j < n; j++) {
      const bj = bodies[j];
      const dx = bj.x - bi.x;
      const dy = bj.y - bi.y;
      const r = Math.sqrt(dx * dx + dy * dy + eps2);
      U -= (G * bi.mass * bj.mass) / r;
    }
  }

  const E = K + U;
  const virial = Math.abs(U) > 1e-12 ? (2 * K) / Math.abs(U) : 0;

  return {
    totalMass,
    barycenter: { x: cx, y: cy, vx: cvx, vy: cvy },
    K,
    U,
    E,
    L,
    virial,
  };
}
