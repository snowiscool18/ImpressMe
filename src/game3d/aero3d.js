import { v3, quat } from './math3d.js';

// Exact 4th-order Yoshida symplectic coefficients
const CBRT2 = Math.cbrt(2);
const W1 = 1 / (2 - CBRT2);
const W0 = -CBRT2 / (2 - CBRT2);
const YOSHIDA_C = [W1 / 2, (W0 + W1) / 2, (W0 + W1) / 2, W1 / 2];
const YOSHIDA_D = [W1, W0, W1];

// 3D Euler two-fixed-center Figure-8 constants:
// Fixed planets at (-d, 0, 0) and (+d, 0, 0) with M = 1.0.
// Orbiting 3rd planet sweeps an EXACT Newtonian 3D Figure-8 tilted by 22 deg around X!
const INCLINATION = (22 * Math.PI) / 180;
const SIN_I = Math.sin(INCLINATION);
const COS_I = Math.cos(INCLINATION);

export const WORLD3D = Object.freeze({
  fixedHalfSep: 1.05,
  fixedMass: 1.0,
  orbiterMassForPlane: 0.58,
  orbitVx0: 0.81647970273646,
  orbitVu0: 1.23440710262838,
  orbitPeriod: 11.27032724579088,
  orbitTimeScale: 0.58,
  inclinationRad: INCLINATION,
  planeGravityG: 0.44,
  planeSoftening: 0.04,
  arenaSoftRadius: 3.9,
  arenaHardRadius: 4.9,
});

export const PLANETS3D_DEFS = Object.freeze([
  {
    id: 'solis',
    name: 'Solis (Fixed)',
    fixed: true,
    pos: { x: -WORLD3D.fixedHalfSep, y: 0, z: 0 },
    mass: WORLD3D.fixedMass,
    radius: 0.25,
    atmoRadius: 0.50,
    colorA: [0.86, 0.54, 0.28],
    colorB: [0.46, 0.25, 0.14],
    atmoRgb: [0.96, 0.76, 0.46],
    hex: '#E59B56',
    spinRate: 0.24,
    swirlDir: 1,
  },
  {
    id: 'caelum',
    name: 'Caelum (Fixed)',
    fixed: true,
    pos: { x: WORLD3D.fixedHalfSep, y: 0, z: 0 },
    mass: WORLD3D.fixedMass,
    radius: 0.25,
    atmoRadius: 0.50,
    colorA: [0.32, 0.58, 0.76],
    colorB: [0.16, 0.30, 0.44],
    atmoRgb: [0.68, 0.86, 0.96],
    hex: '#7FB2CE',
    spinRate: -0.20,
    swirlDir: -1,
  },
  {
    id: 'vesper',
    name: 'Vesper (Orbiting)',
    fixed: false,
    pos: { x: 0, y: 0, z: 0 },
    mass: WORLD3D.orbiterMassForPlane,
    radius: 0.175,
    atmoRadius: 0.38,
    colorA: [0.85, 0.38, 0.28],
    colorB: [0.36, 0.15, 0.14],
    atmoRgb: [0.96, 0.64, 0.50],
    hex: '#D96E5B',
    spinRate: 0.45,
    swirlDir: 1,
  },
]);

export const AERO3D_CONFIG = Object.freeze({
  wingArea: 1.0,
  cd0: 1.08,
  inducedK: 0.052,
  stallDrag: 1.18,
  sideslipDrag: 0.9,
  airbrakeCd: 0.92,
  liftSlope: 4.3,
  postStallLift: 1.6,
  sideForceSlope: 2.3,
  stallAngleRad: (26 * Math.PI) / 180,
  cruiseThrust: 1.42,
  boostThrust: 1.72,
  inertiaPitch: 0.20,
  inertiaYaw: 0.24,
  inertiaRoll: 0.12,
  pitchStabK: 2.45,
  yawStabK: 2.35,
  elevK: 0.72,
  rudderK: 0.56,
  aileronK: 0.52,
  propwashK: 0.42,
  pitchDamp: 1.45,
  yawDamp: 1.55,
  rollDamp: 1.85,
});

export function createPlanetSystem3D() {
  return PLANETS3D_DEFS.map((d) => ({
    ...d,
    pos: { ...d.pos },
    vel: d.fixed
      ? { x: 0, y: 0, z: 0 }
      : {
          x: WORLD3D.orbitVx0,
          y: WORLD3D.orbitVu0 * SIN_I,
          z: WORLD3D.orbitVu0 * COS_I,
        },
    spinAngle: 0,
    trail: [],
    maxTrail: 300,
    wakeHistory: [],
  }));
}

/**
 * Exact 3D Newtonian gravitational acceleration on the orbiting 3rd planet
 * exerted by the two anchored planets at (-d, 0, 0) and (+d, 0, 0).
 */
export function computeOrbiterAccel3D(x, y, z) {
  const d = WORLD3D.fixedHalfSep;
  const M = WORLD3D.fixedMass;

  const dx1 = -d - x;
  const r1 = Math.hypot(dx1, -y, -z);
  const f1 = M / (r1 * r1 * r1);

  const dx2 = d - x;
  const r2 = Math.hypot(dx2, -y, -z);
  const f2 = M / (r2 * r2 * r2);

  return {
    ax: dx1 * f1 + dx2 * f2,
    ay: -y * (f1 + f2),
    az: -z * (f1 + f2),
  };
}

/**
 * Advance the 3rd planet along its exact 3D inclined Euler Figure-8 orbit via Yoshida 4th-order.
 */
export function stepOrbitingPlanet3D(planets, dt) {
  for (let i = 0; i < planets.length; i++) {
    planets[i].spinAngle += planets[i].spinRate * dt;
  }

  const orb = planets[2];
  if (!orb || orb.fixed) return;

  const sdt = dt * WORLD3D.orbitTimeScale;
  let { x, y, z } = orb.pos;
  let { x: vx, y: vy, z: vz } = orb.vel;

  for (let s = 0; s < 3; s++) {
    const cdt = YOSHIDA_C[s] * sdt;
    x += vx * cdt;
    y += vy * cdt;
    z += vz * cdt;
    const { ax, ay, az } = computeOrbiterAccel3D(x, y, z);
    const ddt = YOSHIDA_D[s] * sdt;
    vx += ax * ddt;
    vy += ay * ddt;
    vz += az * ddt;
  }
  const c4 = YOSHIDA_C[3] * sdt;
  orb.pos.x = x + vx * c4;
  orb.pos.y = y + vy * c4;
  orb.pos.z = z + vz * c4;
  orb.vel.x = vx;
  orb.vel.y = vy;
  orb.vel.z = vz;
}

/**
 * Compute total 3D Newtonian gravitational acceleration felt by the plane from ALL THREE planets.
 */
export function computePlaneGravity3D(pos, planets, gravityScale = 1.0) {
  const Gp = WORLD3D.planeGravityG * gravityScale;
  const eps2 = WORLD3D.planeSoftening * WORLD3D.planeSoftening;
  let gx = 0, gy = 0, gz = 0;

  for (let i = 0; i < planets.length; i++) {
    const p = planets[i];
    const dx = p.pos.x - pos.x;
    const dy = p.pos.y - pos.y;
    const dz = p.pos.z - pos.z;
    const r2 = dx * dx + dy * dy + dz * dz + eps2;
    const invR = 1 / Math.sqrt(r2);
    const f = Gp * p.mass * invR * invR * invR;
    gx += dx * f;
    gy += dy * f;
    gz += dz * f;
  }

  return { x: gx, y: gy, z: gz, mag: Math.hypot(gx, gy, gz) };
}

/**
 * Sample 3D universal atmospheric density and local 3D air velocity (swirl + moving planet wake):
 *  - Air fills all 3D space (baseline rho = 1.0 * airDensityScale).
 *  - Air compresses near every planet's atmospheric shell.
 *  - Moving 3rd planet drags a 3D slipstream wake behind it.
 *  - Beyond the soft spherical arena radius, a gentle return wind guides stray craft back.
 */
export function sampleAirfield3D(pos, planets, airDensityScale = 1.0) {
  let rhoFactor = 1.0;
  let wx = 0, wy = 0, wz = 0;
  let wakeStrength = 0;

  for (let i = 0; i < planets.length; i++) {
    const p = planets[i];
    const dx = pos.x - p.pos.x;
    const dy = pos.y - p.pos.y;
    const dz = pos.z - p.pos.z;
    const d = Math.hypot(dx, dy, dz);

    const alt = Math.max(0, d - p.radius);
    if (alt < 0.85) {
      rhoFactor += 0.82 * Math.exp(-(alt * alt) / 0.068);
    }

    // Subtle horizontal atmospheric circulation around each planet's equator
    if (d > p.radius * 0.9 && d < p.atmoRadius * 1.45) {
      const horiz = Math.hypot(dx, dz);
      if (horiz > 1e-4) {
        const env = Math.exp(-Math.pow((d - p.atmoRadius * 0.85) / 0.25, 2));
        const swirl = 0.15 * env * p.swirlDir;
        wx += (-dz / horiz) * swirl;
        wz += (dx / horiz) * swirl;
      }
    }

    // Moving 3rd planet 3D aerodynamic slipstream wake
    if (!p.fixed && p.wakeHistory && p.wakeHistory.length > 0) {
      const n = p.wakeHistory.length;
      for (let k = n - 1; k >= 0; k -= 2) {
        const node = p.wakeHistory[k];
        const ageFrac = (k + 1) / n;
        const r2 =
          (pos.x - node.x) ** 2 +
          (pos.y - node.y) ** 2 +
          (pos.z - node.z) ** 2;
        if (r2 < 0.36) {
          const w = Math.exp(-r2 / 0.06) * ageFrac * 0.24;
          wx += node.vx * WORLD3D.orbitTimeScale * w;
          wy += node.vy * WORLD3D.orbitTimeScale * w;
          wz += node.vz * WORLD3D.orbitTimeScale * w;
          wakeStrength = Math.max(wakeStrength, w * 3.8);
        }
      }
    }
  }

  // Soft 3D stratospheric return breeze outside the arena sphere
  const rArena = Math.hypot(pos.x, pos.y, pos.z);
  if (rArena > WORLD3D.arenaSoftRadius) {
    const excess = rArena - WORLD3D.arenaSoftRadius;
    const push = Math.min(1.8, excess * 0.72);
    wx -= (pos.x / rArena) * push;
    wy -= (pos.y / rArena) * push;
    wz -= (pos.z / rArena) * push;
  }

  return {
    rho: Math.max(0.08, rhoFactor * airDensityScale),
    wind: { x: wx, y: wy, z: wz },
    wakeStrength: Math.min(1, wakeStrength),
  };
}

export function computeAeroCoeffs3D(alphaRad, betaRad, airbrake = 0) {
  const absA = Math.abs(alphaRad);
  const stall = AERO3D_CONFIG.stallAngleRad;
  const stallBlend = 1 / (1 + Math.exp(-(absA - stall) / 0.085));

  const cl =
    AERO3D_CONFIG.liftSlope * Math.sin(2 * alphaRad) * (1 - stallBlend) +
    AERO3D_CONFIG.postStallLift * Math.sin(2 * alphaRad) * stallBlend;

  const cy = -AERO3D_CONFIG.sideForceSlope * Math.sin(betaRad);

  const sinA = Math.sin(alphaRad);
  const sinB = Math.sin(betaRad);
  const cd =
    AERO3D_CONFIG.cd0 +
    AERO3D_CONFIG.inducedK * cl * cl +
    AERO3D_CONFIG.stallDrag * sinA * sinA * (0.45 + 0.55 * stallBlend) +
    AERO3D_CONFIG.sideslipDrag * sinB * sinB +
    AERO3D_CONFIG.airbrakeCd * airbrake;

  return { cl, cy, cd, stallFactor: stallBlend, stalled: absA > stall };
}

/**
 * Evaluate full 6-DOF 3D aerodynamic forces, 3-planet gravitational force,
 * and body-frame aerodynamic + control torques on the aircraft.
 */
export function evaluatePlaneForces3D(plane, planets, controls, tuning = {}) {
  const airDensityScale = tuning.airDensity ?? 1.0;
  const gravityScale = tuning.gravityScale ?? 1.0;

  const air = sampleAirfield3D(plane.pos, planets, airDensityScale);
  const vRel = v3.sub(plane.vel, air.wind);
  const airspeed = v3.len(vRel);

  const { right, up, forward } = quat.basis(plane.quat);

  let uFlow = forward;
  let alpha = 0;
  let beta = 0;

  if (airspeed > 1e-4) {
    uFlow = v3.scale(vRel, 1 / airspeed);
    const vf = v3.dot(vRel, forward);
    const vu = v3.dot(vRel, up);
    const vr = v3.dot(vRel, right);
    alpha = Math.atan2(-vu, vf);
    beta = Math.atan2(vr, Math.hypot(vf, vu));
  }

  const aero = computeAeroCoeffs3D(alpha, beta, controls.airbrake ? 1 : 0);
  const q = 0.5 * air.rho * airspeed * airspeed;

  // Lift axis strictly perpendicular to 3D relative airflow in the wing's dorsal symmetry plane
  const upProj = v3.sub(up, v3.scale(uFlow, v3.dot(up, uFlow)));
  const liftDir = v3.lenSq(upProj) > 1e-8 ? v3.norm(upProj) : up;

  // Sideforce axis strictly perpendicular to 3D relative airflow in the lateral plane
  const rightProj = v3.sub(right, v3.scale(uFlow, v3.dot(right, uFlow)));
  const sideDir = v3.lenSq(rightProj) > 1e-8 ? v3.norm(rightProj) : right;

  const liftMag = q * AERO3D_CONFIG.wingArea * aero.cl;
  const sideMag = q * AERO3D_CONFIG.wingArea * aero.cy;
  const dragMag = q * AERO3D_CONFIG.wingArea * aero.cd;

  const liftVec = v3.scale(liftDir, liftMag);
  const sideVec = v3.scale(sideDir, sideMag);
  const dragVec = v3.scale(uFlow, -dragMag);

  const boostActive = controls.boost && plane.boost > 0.02 ? 1 : 0;
  const thrustMag =
    AERO3D_CONFIG.cruiseThrust * plane.throttle + AERO3D_CONFIG.boostThrust * boostActive;
  const thrustVec = v3.scale(forward, thrustMag);

  const grav = computePlaneGravity3D(plane.pos, planets, gravityScale);

  // Body-frame torques:
  //   omega.x = pitch (+ nose up toward +Y)
  //   omega.y = yaw   (+ nose left toward -X)
  //   omega.z = roll  (- right wing down / roll right; + roll left)
  const rhoV2 = air.rho * airspeed * airspeed;
  const propFactor = 0.35 + plane.throttle + boostActive * 0.85;

  const pitchStab = -AERO3D_CONFIG.pitchStabK * rhoV2 * Math.sin(alpha);
  const pitchCtrl = controls.pitch * (AERO3D_CONFIG.elevK * rhoV2 + AERO3D_CONFIG.propwashK * propFactor);
  const pitchDamp = -AERO3D_CONFIG.pitchDamp * (air.rho * airspeed + 0.45) * plane.omega.x;
  const buffet = aero.stalled && airspeed > 0.35 ? Math.sin(plane.flightTime * 36) * aero.stallFactor * 0.16 * airspeed : 0;

  // Yaw weathercock stability + rudder input (positive beta = wind from right -> yaw nose right = -omega.y)
  const yawStab = -AERO3D_CONFIG.yawStabK * rhoV2 * Math.sin(beta);
  const yawInput = controls.yaw - controls.roll * 0.18;
  const yawCtrl = yawInput * (AERO3D_CONFIG.rudderK * rhoV2 + AERO3D_CONFIG.propwashK * 0.65 * propFactor);
  const yawDamp = -AERO3D_CONFIG.yawDamp * (air.rho * airspeed + 0.45) * plane.omega.y;

  // Roll aileron authority (controls.roll > 0 = roll right -> negative omega.z around +Z)
  const rollCtrl = -controls.roll * (AERO3D_CONFIG.aileronK * rhoV2 + AERO3D_CONFIG.propwashK * 0.72 * propFactor);
  const rollDamp = -AERO3D_CONFIG.rollDamp * (air.rho * airspeed + 0.55) * plane.omega.z;

  const acc = {
    x: liftVec.x + sideVec.x + dragVec.x + thrustVec.x + grav.x,
    y: liftVec.y + sideVec.y + dragVec.y + thrustVec.y + grav.y,
    z: liftVec.z + sideVec.z + dragVec.z + thrustVec.z + grav.z,
  };

  const omegaAcc = {
    x: (pitchStab + pitchCtrl + pitchDamp + buffet) / AERO3D_CONFIG.inertiaPitch,
    y: (yawStab + yawCtrl + yawDamp) / AERO3D_CONFIG.inertiaYaw,
    z: (rollCtrl + rollDamp) / AERO3D_CONFIG.inertiaRoll,
  };

  return {
    acc,
    omegaAcc,
    telemetry: {
      airspeed,
      alpha,
      beta,
      alphaDeg: (alpha * 180) / Math.PI,
      betaDeg: (beta * 180) / Math.PI,
      rho: air.rho,
      q,
      wakeStrength: air.wakeStrength,
      stalled: aero.stalled && airspeed > 0.35,
      stallFactor: aero.stallFactor,
      boostActive: Boolean(boostActive),
      lift: { ...liftVec, mag: Math.abs(liftMag) },
      drag: { ...dragVec, mag: dragMag },
      thrust: { ...thrustVec, mag: thrustMag },
      gravity: grav,
    },
  };
}

/**
 * Advance the 6-DOF aircraft by `dt` using RK2 midpoint integration.
 */
export function stepPlane3D(plane, planets, controls, dt, tuning = {}) {
  if (controls.airbrake) {
    plane.throttle = Math.max(0.08, plane.throttle - dt * 2.0);
  } else if (controls.boost) {
    plane.throttle = Math.min(1.0, plane.throttle + dt * 2.0);
  } else {
    plane.throttle += (0.82 - plane.throttle) * Math.min(1, dt * 1.4);
  }

  const boosting = controls.boost && plane.boost > 0.02;
  if (boosting) {
    plane.boost = Math.max(0, plane.boost - dt * 0.40);
  } else {
    plane.boost = Math.min(1, plane.boost + dt * 0.14);
  }

  plane.elevDeflect += (controls.pitch - plane.elevDeflect) * Math.min(1, dt * 16);
  plane.aileronDeflect += (controls.roll - plane.aileronDeflect) * Math.min(1, dt * 16);
  plane.airbrakeDeploy += ((controls.airbrake ? 1 : 0) - plane.airbrakeDeploy) * Math.min(1, dt * 14);
  plane.flightTime += dt;

  const k1 = evaluatePlaneForces3D(plane, planets, controls, tuning);
  const mid = {
    ...plane,
    pos: v3.add(plane.pos, v3.scale(plane.vel, 0.5 * dt)),
    vel: v3.add(plane.vel, v3.scale(k1.acc, 0.5 * dt)),
    quat: quat.integrateBodyOmega(plane.quat, plane.omega, 0.5 * dt),
    omega: v3.add(plane.omega, v3.scale(k1.omegaAcc, 0.5 * dt)),
  };
  const k2 = evaluatePlaneForces3D(mid, planets, controls, tuning);

  plane.pos = v3.add(plane.pos, v3.scale(mid.vel, dt));
  plane.vel = v3.add(plane.vel, v3.scale(k2.acc, dt));
  plane.quat = quat.integrateBodyOmega(plane.quat, mid.omega, dt);
  plane.omega = v3.add(plane.omega, v3.scale(k2.omegaAcc, dt));

  // Hard spherical containment
  const r = v3.len(plane.pos);
  if (r > WORLD3D.arenaHardRadius) {
    const n = v3.scale(plane.pos, 1 / r);
    plane.pos = v3.scale(n, WORLD3D.arenaHardRadius);
    const vOut = v3.dot(plane.vel, n);
    if (vOut > 0) {
      plane.vel = v3.sub(plane.vel, v3.scale(n, 1.3 * vOut));
    }
  }

  return k2.telemetry;
}

/**
 * Predict the plane's next ~1.4 seconds in full 3D through moving 3-planet gravity & air.
 */
export function predictFlightPath3D(plane, planets, controls, tuning = {}, steps = 32, dt = 0.042) {
  const simPlanets = planets.map((p) => ({
    ...p,
    pos: { ...p.pos },
    vel: { ...p.vel },
    wakeHistory: [],
  }));
  const simPlane = {
    pos: { ...plane.pos },
    vel: { ...plane.vel },
    quat: { ...plane.quat },
    omega: { ...plane.omega },
    throttle: plane.throttle,
    boost: plane.boost,
    elevDeflect: plane.elevDeflect,
    aileronDeflect: plane.aileronDeflect,
    airbrakeDeploy: plane.airbrakeDeploy,
    flightTime: plane.flightTime,
  };

  const pts = [{ ...simPlane.pos }];
  let danger = false;
  for (let i = 0; i < steps; i++) {
    stepOrbitingPlanet3D(simPlanets, dt);
    stepPlane3D(simPlane, simPlanets, controls, dt, tuning);
    pts.push({ ...simPlane.pos });
    for (let j = 0; j < simPlanets.length; j++) {
      const pl = simPlanets[j];
      if (v3.dist(simPlane.pos, pl.pos) < pl.radius + 0.045) {
        danger = true;
        return { points: pts, danger };
      }
    }
  }
  return { points: pts, danger };
}
