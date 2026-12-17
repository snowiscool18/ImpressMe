import { G, DEFAULT_SOFTENING, radiusFromMass } from './constants.js';
import { SymplecticEngine } from './integrator.js';

/**
 * Find the dominant gravitational attractor for a given position (and optional excluded body id).
 */
export function findDominantAttractor(bodies, x, y, excludeId = null) {
  let best = null;
  let bestScore = -1;

  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i];
    if (b.id === excludeId) continue;
    const dx = b.x - x;
    const dy = b.y - y;
    const r2 = dx * dx + dy * dy + 1e-6;
    // Dominance proportional to gravitational acceleration G*M / r^2
    const score = b.mass / r2;
    if (score > bestScore) {
      bestScore = score;
      best = b;
    }
  }
  return best;
}

/**
 * Compute exact instantaneous circular orbital velocity vector around the dominant attractor
 * (or system barycenter for multi-star circumbinary placements).
 */
export function computeCircularVelocity(bodies, x, y, clockwise = false) {
  if (!bodies || bodies.length === 0) return { vx: 0, vy: 0, attractor: null };

  const primary = findDominantAttractor(bodies, x, y);
  if (!primary) return { vx: 0, vy: 0, attractor: null };

  // Compute system barycenter to see if placement is far outside a central binary/cluster
  let totalMass = 0;
  let cx = 0;
  let cy = 0;
  let cvx = 0;
  let cvy = 0;
  for (const b of bodies) {
    totalMass += b.mass;
    cx += b.x * b.mass;
    cy += b.y * b.mass;
    cvx += b.vx * b.mass;
    cvy += b.vy * b.mass;
  }
  cx /= totalMass;
  cy /= totalMass;
  cvx /= totalMass;
  cvy /= totalMass;

  // Determine spread of the massive bodies
  let maxDist = 0;
  for (const b of bodies) {
    if (b.mass > totalMass * 0.1) {
      maxDist = Math.max(maxDist, Math.hypot(b.x - cx, b.y - cy));
    }
  }
  const distToBary = Math.hypot(x - cx, y - cy);

  let ax;
  let ay;
  let avx;
  let avy;
  let mu;
  if (distToBary > maxDist * 1.9 && maxDist > 0.05) {
    ax = cx;
    ay = cy;
    avx = cvx;
    avy = cvy;
    mu = G * totalMass;
  } else {
    ax = primary.x;
    ay = primary.y;
    avx = primary.vx;
    avy = primary.vy;
    mu = G * primary.mass;
  }

  const dx = x - ax;
  const dy = y - ay;
  const r = Math.max(0.06, Math.hypot(dx, dy));
  const vMag = Math.sqrt(mu / r);
  const dir = clockwise ? -1 : 1;

  return {
    vx: avx + dir * (-dy / r) * vMag,
    vy: avy + dir * (dx / r) * vMag,
    attractor: primary,
  };
}

/**
 * Compute osculating two-body Keplerian orbital elements for a body relative to
 * its dominant gravitational attractor.
 */
export function computeOsculatingElements(body, bodies) {
  const primary = findDominantAttractor(bodies, body.x, body.y, body.id);
  if (!primary) return null;

  const mu = G * (primary.mass + body.mass);
  const rx = body.x - primary.x;
  const ry = body.y - primary.y;
  const vx = body.vx - primary.vx;
  const vy = body.vy - primary.vy;

  const r = Math.hypot(rx, ry);
  const v2 = vx * vx + vy * vy;
  if (r < 1e-8) return null;

  // Specific orbital energy epsilon = v^2 / 2 - mu / r
  const energy = 0.5 * v2 - mu / r;
  // Specific angular momentum h = r x v
  const h = rx * vy - ry * vx;

  // Eccentricity vector: e = ((v x h) / mu) - r_hat
  // In 2D with h = (0, 0, h_z): v x h = (vy * h, -vx * h)
  const ex = (vy * h) / mu - rx / r;
  const ey = (-vx * h) / mu - ry / r;
  const eccentricity = Math.hypot(ex, ey);

  const semiMajorAxis = Math.abs(energy) > 1e-9 ? -mu / (2 * energy) : Infinity;
  const period =
    energy < -1e-9 && Number.isFinite(semiMajorAxis) && semiMajorAxis > 0
      ? 2 * Math.PI * Math.sqrt((semiMajorAxis * semiMajorAxis * semiMajorAxis) / mu)
      : Infinity;

  const periapsis = Number.isFinite(semiMajorAxis)
    ? semiMajorAxis * (1 - eccentricity)
    : (h * h) / (mu * (1 + eccentricity));

  return {
    primaryId: primary.id,
    primaryName: primary.name,
    distance: r,
    speed: Math.sqrt(v2),
    energy,
    angularMomentum: h,
    eccentricity,
    semiMajorAxis,
    period,
    periapsis,
    bound: energy < 0,
  };
}

/**
 * Solve the exact restricted 3-body collinear quintic equation via Newton-Raphson
 * to find all five Lagrange equilibrium points (L1, L2, L3, L4, L5) for the two
 * most massive bodies in the system.
 */
export function computeLagrangePoints(bodies) {
  if (!bodies || bodies.length < 2) return null;

  // Pick the two most massive bodies
  let m1 = bodies[0];
  let m2 = bodies[1];
  if (m2.mass > m1.mass) {
    [m1, m2] = [m2, m1];
  }
  for (let i = 2; i < bodies.length; i++) {
    if (bodies[i].mass > m1.mass) {
      m2 = m1;
      m1 = bodies[i];
    } else if (bodies[i].mass > m2.mass) {
      m2 = bodies[i];
    }
  }

  const total = m1.mass + m2.mass;
  if (total <= 0) return null;
  const mu = m2.mass / total;

  const dx = m2.x - m1.x;
  const dy = m2.y - m1.y;
  const R = Math.hypot(dx, dy);
  if (R < 1e-6) return null;

  // Barycenter of the primary pair
  const bx = (m1.x * m1.mass + m2.x * m2.mass) / total;
  const by = (m1.y * m1.mass + m2.y * m2.mass) / total;

  // Pair orbital angular momentum sign determines L4 (leading) vs L5 (trailing)
  const rvx = m2.vx - m1.vx;
  const rvy = m2.vy - m1.vy;
  const angSign = dx * rvy - dy * rvx >= 0 ? 1 : -1;

  const ux = dx / R;
  const uy = dy / R;
  const wx = -uy * angSign;
  const wy = ux * angSign;

  // Dimensionless collinear acceleration along xi-axis:
  // f(xi) = xi - (1 - mu)*(xi + mu)/|xi + mu|^3 - mu*(xi - 1 + mu)/|xi - 1 + mu|^3 = 0
  const solveCollinear = (initialGuess, minBound, maxBound) => {
    let xi = initialGuess;
    for (let iter = 0; iter < 40; iter++) {
      const a = xi + mu;
      const b = xi - (1 - mu);
      const absA = Math.abs(a);
      const absB = Math.abs(b);
      if (absA < 1e-12 || absB < 1e-12) break;

      const sA = Math.sign(a);
      const sB = Math.sign(b);

      const f = xi - ((1 - mu) * sA) / (absA * absA) - (mu * sB) / (absB * absB);
      const df = 1 + (2 * (1 - mu)) / (absA * absA * absA) + (2 * mu) / (absB * absB * absB);

      const step = f / df;
      xi -= step;
      if (minBound !== null && xi <= minBound) xi = 0.5 * (xi + step + minBound);
      if (maxBound !== null && xi >= maxBound) xi = 0.5 * (xi + step + maxBound);

      if (Math.abs(step) < 1e-13) break;
    }
    return xi;
  };

  const hill = Math.cbrt(mu / 3);
  const xi1 = solveCollinear(1 - mu - hill, -mu + 1e-7, 1 - mu - 1e-7);
  const xi2 = solveCollinear(1 - mu + hill, 1 - mu + 1e-7, null);
  const xi3 = solveCollinear(-1 - (5 / 12) * mu, null, -mu - 1e-7);

  const toWorld = (xi, eta) => ({
    x: bx + R * (xi * ux + eta * wx),
    y: by + R * (xi * uy + eta * wy),
  });

  const sqrt3Over2 = Math.sqrt(3) / 2;

  return {
    primaryIds: [m1.id, m2.id],
    mu,
    separation: R,
    barycenter: { x: bx, y: by },
    angle: Math.atan2(uy, ux),
    omega: (dx * rvy - dy * rvx) / (R * R),
    points: [
      { label: 'L1', ...toWorld(xi1, 0), stable: false },
      { label: 'L2', ...toWorld(xi2, 0), stable: false },
      { label: 'L3', ...toWorld(xi3, 0), stable: false },
      { label: 'L4', ...toWorld(0.5 - mu, sqrt3Over2), stable: mu < 0.0385208965 },
      { label: 'L5', ...toWorld(0.5 - mu, -sqrt3Over2), stable: mu < 0.0385208965 },
    ],
  };
}

/**
 * Compute fluid Roche limit radius of a secondary body orbiting a primary:
 *   d_R = 2.44 * R_M * (rho_M / rho_m)^(1/3)
 * Scaled gently for visual clarity in normalized coordinates.
 */
export function computeRocheLimit(primary, secondary) {
  const rhoM = primary.density || 1.4;
  const rhom = secondary.density || 5.0;
  return 2.44 * primary.radius * Math.cbrt(rhoM / rhom);
}

/**
 * Check for physical collisions (inelastic momentum-conserving mergers) and
 * Roche-limit tidal disruptions (shattering an approaching lower-mass body
 * into a co-orbiting stream of luminous debris particles).
 */
export function resolveInteractions(bodies, particles, options = {}) {
  const allowMergers = options.allowMergers ?? true;
  const allowRoche = options.allowRoche ?? true;
  const maxParticles = options.maxParticles ?? 900;
  const events = [];

  if (!allowMergers && !allowRoche) return events;

  const removed = new Set();

  for (let i = 0; i < bodies.length; i++) {
    if (removed.has(i)) continue;
    for (let j = i + 1; j < bodies.length; j++) {
      if (removed.has(j)) continue;

      const bi = bodies[i];
      const bj = bodies[j];
      const dx = bj.x - bi.x;
      const dy = bj.y - bi.y;
      const dist = Math.hypot(dx, dy);

      const bigIdx = bi.mass >= bj.mass ? i : j;
      const smallIdx = bi.mass >= bj.mass ? j : i;
      const big = bodies[bigIdx];
      const small = bodies[smallIdx];

      // 1. Direct physical merger
      const mergeDist = (big.radius + small.radius) * 0.78;
      if (allowMergers && dist < mergeDist) {
        const newMass = big.mass + small.mass;
        const nx = (big.x * big.mass + small.x * small.mass) / newMass;
        const ny = (big.y * big.mass + small.y * small.mass) / newMass;
        const nvx = (big.vx * big.mass + small.vx * small.mass) / newMass;
        const nvy = (big.vy * big.mass + small.vy * small.mass) / newMass;

        big.x = nx;
        big.y = ny;
        big.vx = nvx;
        big.vy = nvy;
        big.mass = newMass;
        big.radius = radiusFromMass(newMass, big.type);

        // Emit merger ejecta sparks
        const ejectaCount = Math.min(36, Math.max(0, maxParticles - particles.length));
        for (let k = 0; k < ejectaCount; k++) {
          const angle = (k / ejectaCount) * Math.PI * 2 + Math.random() * 0.3;
          const spd = 0.25 + Math.random() * 0.75;
          particles.push({
            x: nx + Math.cos(angle) * big.radius * 1.15,
            y: ny + Math.sin(angle) * big.radius * 1.15,
            vx: nvx + Math.cos(angle) * spd,
            vy: nvy + Math.sin(angle) * spd,
            color: small.color,
            size: 1.2 + Math.random() * 1.4,
            alpha: 0.95,
            life: 1.0,
            decay: 0.0022 + Math.random() * 0.002,
          });
        }

        events.push({
          kind: 'merger',
          x: nx,
          y: ny,
          mass: newMass,
          survivorId: big.id,
          absorbedId: small.id,
          color: big.color,
          intensity: Math.min(1.5, Math.sqrt(small.mass / Math.max(0.05, big.mass)) + 0.35),
        });

        removed.add(smallIdx);
        continue;
      }

      // 2. Roche-limit tidal shredding for lower-mass non-compact bodies near a star or singularity
      if (
        allowRoche &&
        !small.noRoche &&
        !small.isCompact &&
        big.mass > small.mass * 12 &&
        (big.isStar || big.isCompact)
      ) {
        const roche = computeRocheLimit(big, small);
        if (dist < roche && dist > mergeDist * 1.05) {
          // Shred the smaller body into a tidal stream along the stretch axis
          const ux = (small.x - big.x) / dist;
          const uy = (small.y - big.y) / dist;
          const tx = -uy;
          const ty = ux;

          const count = Math.min(72, Math.max(24, maxParticles - particles.length));
          // Make room if particle pool is full by dropping oldest decaying fragments
          if (particles.length + count > maxParticles) {
            particles.splice(0, Math.min(particles.length, particles.length + count - maxParticles));
          }

          for (let k = 0; k < count; k++) {
            const frac = (k / (count - 1)) * 2 - 1; // [-1, 1] along tidal stretch
            const spread = small.radius * 1.6;
            const px = small.x + ux * frac * spread + tx * (Math.random() - 0.5) * small.radius * 0.8;
            const py = small.y + uy * frac * spread + ty * (Math.random() - 0.5) * small.radius * 0.8;

            // Differential Keplerian shear velocity across the disrupted body
            const shear = frac * 0.09;
            const pvx = small.vx + tx * shear + (Math.random() - 0.5) * 0.04;
            const pvy = small.vy + ty * shear + (Math.random() - 0.5) * 0.04;

            particles.push({
              x: px,
              y: py,
              vx: pvx,
              vy: pvy,
              color: small.color,
              size: 1.1 + Math.random() * 1.4,
              alpha: 0.9,
              life: 1.0,
              decay: 0.00045 + Math.random() * 0.0005,
            });
          }

          events.push({
            kind: 'roche',
            x: small.x,
            y: small.y,
            primaryId: big.id,
            shreddedId: small.id,
            color: small.color,
            mass: small.mass,
          });

          removed.add(smallIdx);
        }
      }
    }
  }

  if (removed.size > 0) {
    const indices = Array.from(removed).sort((a, b) => b - a);
    for (const idx of indices) {
      bodies.splice(idx, 1);
    }
  }

  return events;
}

/**
 * Predict future trajectory for a candidate body being launched via click-and-drag.
 * Runs a fast isolated symplectic rollout so the user sees exact gravitational curves,
 * slingshots, bound ellipses, escape hyperbolas, and Roche/collision danger in real time.
 */
export function predictTrajectory(bodies, candidate, steps = 300, dt = 0.012, softening = DEFAULT_SOFTENING) {
  const simBodies = bodies.map((b) => ({
    id: b.id,
    x: b.x,
    y: b.y,
    vx: b.vx,
    vy: b.vy,
    mass: b.mass,
    radius: b.radius,
    density: b.density,
    isStar: b.isStar,
    isCompact: b.isCompact,
  }));

  const candIdx = simBodies.length;
  simBodies.push({
    id: '__candidate__',
    x: candidate.x,
    y: candidate.y,
    vx: candidate.vx,
    vy: candidate.vy,
    mass: candidate.mass,
    radius: candidate.radius,
    density: candidate.density,
    isStar: candidate.isStar,
    isCompact: candidate.isCompact,
  });

  const engine = new SymplecticEngine();
  const points = [{ x: candidate.x, y: candidate.y }];
  let outcome = 'bound';

  // Determine initial bound state vs dominant attractor
  const initialElements = computeOsculatingElements(simBodies[candIdx], simBodies);
  if (initialElements && !initialElements.bound) {
    outcome = 'escape';
  }

  for (let s = 0; s < steps; s++) {
    engine.step(simBodies, null, dt, { method: 'verlet', softening });
    const c = simBodies[candIdx];

    if (s % 2 === 0) {
      points.push({ x: c.x, y: c.y });
    }

    // Detect imminent collision or Roche disruption
    for (let i = 0; i < candIdx; i++) {
      const other = simBodies[i];
      const d = Math.hypot(c.x - other.x, c.y - other.y);
      if (d < (c.radius + other.radius) * 0.85) {
        outcome = 'collision';
        points.push({ x: c.x, y: c.y });
        return { points, outcome };
      }
      if (
        !c.isCompact &&
        other.mass > c.mass * 12 &&
        (other.isStar || other.isCompact) &&
        d < computeRocheLimit(other, c)
      ) {
        outcome = 'roche';
      }
    }
  }

  return { points, outcome };
}
