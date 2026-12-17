import { YOSHIDA_C, YOSHIDA_D, SYSTEM_CONFIG, PLANET_DEFS, AERO_CONFIG } from './constants.js';

export function wrapAngle(a) {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

/**
 * Create the 3-planet Euler two-fixed-center Figure-8 system:
 *  - Two fixed planets at (-1.05, 0) and (+1.05, 0)
 *  - Third planet orbiting both in an exact Newtonian Figure-8 lemniscate
 */
export function createPlanetSystem() {
  return PLANET_DEFS.map((def) => ({
    ...def,
    vx: def.fixed ? 0 : (def.vx0 ?? 0),
    vy: def.fixed ? 0 : (def.vy0 ?? 0),
    trail: [],
    maxTrail: def.isSmall ? 240 : 360,
    wakeHistory: [],
  }));
}

/**
 * Exact Newtonian gravitational acceleration on an orbiting planet
 * exerted by the two fixed planets (Euler's two-fixed-center problem).
 */
export function computeOrbiterAccel(x, y) {
  const d = SYSTEM_CONFIG.fixedHalfSeparation;
  const M = SYSTEM_CONFIG.fixedMass;

  const dx1 = -d - x;
  const dy1 = -y;
  const r1 = Math.hypot(dx1, dy1);
  const f1 = M / (r1 * r1 * r1);

  const dx2 = d - x;
  const dy2 = -y;
  const r2 = Math.hypot(dx2, dy2);
  const f2 = M / (r2 * r2 * r2);

  return {
    ax: dx1 * f1 + dx2 * f2,
    ay: dy1 * f1 + dy2 * f2,
  };
}

/**
 * Advance every non-fixed orbiting planet (Vesper Figure-8 + Lyra & Nyx small halo planets)
 * by `dt` using 4th-order Yoshida symplectic integration so all orbits stay exact forever.
 */
export function stepOrbitingPlanet(planets, dt) {
  const scaledDt = dt * SYSTEM_CONFIG.orbitTimeScale;

  for (let i = 0; i < planets.length; i++) {
    const orb = planets[i];
    if (!orb || orb.fixed) continue;

    let x = orb.x;
    let y = orb.y;
    let vx = orb.vx;
    let vy = orb.vy;

    for (let s = 0; s < 3; s++) {
      x += vx * YOSHIDA_C[s] * scaledDt;
      y += vy * YOSHIDA_C[s] * scaledDt;
      const { ax, ay } = computeOrbiterAccel(x, y);
      vx += ax * YOSHIDA_D[s] * scaledDt;
      vy += ay * YOSHIDA_D[s] * scaledDt;
    }
    x += vx * YOSHIDA_C[3] * scaledDt;
    y += vy * YOSHIDA_C[3] * scaledDt;

    orb.x = x;
    orb.y = y;
    orb.vx = vx;
    orb.vy = vy;
  }
}

/**
 * Compute total Newtonian gravitational acceleration felt by the plane
 * from ALL THREE planets (both fixed planets + the moving 3rd planet).
 */
export function computePlaneGravity(x, y, planets, gravityScale = 1.0) {
  const Gp = SYSTEM_CONFIG.planeGravityG * gravityScale;
  const eps2 = SYSTEM_CONFIG.planeSoftening * SYSTEM_CONFIG.planeSoftening;
  let gx = 0;
  let gy = 0;

  for (let i = 0; i < planets.length; i++) {
    const p = planets[i];
    const dx = p.x - x;
    const dy = p.y - y;
    const r2 = dx * dx + dy * dy + eps2;
    const invR = 1 / Math.sqrt(r2);
    const f = Gp * p.mass * invR * invR * invR;
    gx += dx * f;
    gy += dy * f;
  }

  return { gx, gy, mag: Math.hypot(gx, gy) };
}

/**
 * Sample universal atmospheric density and local air velocity (wind / slipstream):
 *  - Air permeates the entire zero-G space (baseline rho = 1.0 * airDensityScale).
 *  - Density thickens gently inside planetary atmospheric shells.
 *  - The orbiting 3rd planet drags a real aerodynamic slipstream wake behind it,
 *    and fixed planets induce subtle atmospheric circulation near their envelopes.
 *  - Beyond the soft arena boundary, a smooth return breeze curves stray craft back in.
 */
export function sampleAirfield(x, y, planets, airDensityScale = 1.0) {
  let rhoFactor = 1.0;
  let wx = 0;
  let wy = 0;
  let wakeStrength = 0;

  for (let i = 0; i < planets.length; i++) {
    const p = planets[i];
    const dx = x - p.x;
    const dy = y - p.y;
    const d = Math.hypot(dx, dy);

    // Atmospheric shell compression near each planet
    const alt = Math.max(0, d - p.radius);
    if (alt < 0.85) {
      rhoFactor += 0.82 * Math.exp(-(alt * alt) / 0.068);
    }

    // Gentle tangential atmospheric breeze inside each planet's upper shell
    if (d > p.radius * 0.9 && d < p.atmoRadius * 1.45) {
      const env = Math.exp(-Math.pow((d - p.atmoRadius * 0.85) / 0.24, 2));
      const tx = (-dy / d) * p.swirlDir;
      const ty = (dx / d) * p.swirlDir;
      const swirl = 0.16 * env;
      wx += tx * swirl;
      wy += ty * swirl;
    }

    // Moving planet aerodynamic slipstream wake
    if (!p.fixed && p.wakeHistory && p.wakeHistory.length > 0) {
      const n = p.wakeHistory.length;
      for (let k = n - 1; k >= 0; k -= 2) {
        const node = p.wakeHistory[k];
        const ageFrac = (k + 1) / n; // 1 = freshest wake right behind planet
        const ndx = x - node.x;
        const ndy = y - node.y;
        const r2 = ndx * ndx + ndy * ndy;
        if (r2 < 0.34) {
          const w = Math.exp(-r2 / 0.055) * ageFrac * 0.24;
          wx += node.vx * SYSTEM_CONFIG.orbitTimeScale * w;
          wy += node.vy * SYSTEM_CONFIG.orbitTimeScale * w;
          wakeStrength = Math.max(wakeStrength, w * 3.8);
        }
      }
    }
  }

  // Soft stratospheric return breeze far outside the 3-planet arena
  const rArena = Math.hypot(x, y);
  if (rArena > SYSTEM_CONFIG.arenaSoftRadius) {
    const excess = rArena - SYSTEM_CONFIG.arenaSoftRadius;
    const push = Math.min(1.8, excess * 0.75);
    wx -= (x / rArena) * push;
    wy -= (y / rArena) * push;
  }

  return {
    rho: Math.max(0.08, rhoFactor * airDensityScale),
    wx,
    wy,
    wakeStrength: Math.min(1, wakeStrength),
  };
}

/**
 * Compute thin-airfoil lift and drag coefficients for a symmetric acrobatic wing
 * with smooth aerodynamic stall separation above +/- 26 degrees angle of attack.
 */
export function computeAeroCoefficients(alphaRad, airbrake = 0) {
  const absA = Math.abs(alphaRad);
  const stall = AERO_CONFIG.stallAngleRad;

  // Smooth sigmoid transition across the stall boundary (half-width ~5 deg)
  const stallBlend = 1 / (1 + Math.exp(-(absA - stall) / 0.085));

  const clAttached = AERO_CONFIG.liftSlope * Math.sin(2 * alphaRad);
  const clPostStall = AERO_CONFIG.postStallLift * Math.sin(2 * alphaRad);
  const cl = clAttached * (1 - stallBlend) + clPostStall * stallBlend;

  const sinA = Math.sin(alphaRad);
  const cd =
    AERO_CONFIG.cd0 +
    AERO_CONFIG.inducedK * cl * cl +
    AERO_CONFIG.stallDrag * sinA * sinA * (0.45 + 0.55 * stallBlend) +
    AERO_CONFIG.airbrakeCd * airbrake;

  return {
    cl,
    cd,
    stallFactor: stallBlend,
    stalled: absA > stall,
  };
}

/**
 * Evaluate all instantaneous physical forces and aerodynamic torque on the aircraft:
 *  - Lift (strictly perpendicular to relative airflow)
 *  - Drag (strictly opposite relative airflow)
 *  - Engine + Afterburner Thrust (along aircraft nose)
 *  - Gravity from all 3 planets
 *  - Weathercock tailplane stability + dynamic-pressure elevator torque + pitch damping
 */
export function evaluatePlaneForces(plane, planets, controls, tuning = {}) {
  const airDensityScale = tuning.airDensity ?? 1.0;
  const gravityScale = tuning.gravityScale ?? 1.0;

  const air = sampleAirfield(plane.x, plane.y, planets, airDensityScale);
  const vrx = plane.vx - air.wx;
  const vry = plane.vy - air.wy;
  const airspeed = Math.hypot(vrx, vry);

  const cosT = Math.cos(plane.angle);
  const sinT = Math.sin(plane.angle);
  // Forward nose vector f = (cosT, sinT); left wing normal n = (-sinT, cosT)
  let ux = cosT;
  let uy = sinT;
  let alpha = 0;

  if (airspeed > 1e-4) {
    ux = vrx / airspeed;
    uy = vry / airspeed;
    // Angle of attack: positive when nose is pitched CCW relative to airflow vector u
    const dotF = ux * cosT + uy * sinT;
    const dotNegN = ux * sinT - uy * cosT;
    alpha = Math.atan2(dotNegN, dotF);
  }

  // Lift normal l is 90 deg CCW from relative airflow u
  const lx = -uy;
  const ly = ux;

  const airbrakeActive = Boolean(controls.airbrake || (controls.throttleDown && plane.throttle <= 0.001));
  const aero = computeAeroCoefficients(alpha, airbrakeActive ? 1 : 0);
  const q = 0.5 * air.rho * airspeed * airspeed; // Dynamic pressure

  const liftMag = q * AERO_CONFIG.wingArea * aero.cl;
  const dragMag = q * AERO_CONFIG.wingArea * aero.cd;

  const liftX = lx * liftMag;
  const liftY = ly * liftMag;
  const dragX = -ux * dragMag;
  const dragY = -uy * dragMag;

  const boostActive = controls.boost && plane.boost > 0.02 ? 1 : 0;
  const thrustMag =
    AERO_CONFIG.cruiseThrust * plane.throttle + AERO_CONFIG.boostThrust * boostActive;
  const thrustX = cosT * thrustMag;
  const thrustY = sinT * thrustMag;

  const grav = computePlaneGravity(plane.x, plane.y, planets, gravityScale);

  // Pitching moments:
  //  - Weathercock tailplane stability realigns nose into relative airflow
  //  - Elevator + propwash authority commands crisp AoA across all speeds
  //  - Aerodynamic pitch damping acts primarily on AoA rate (omega - flightPathRate)
  //    so steady coordinated high-G turns are never choked while stick-release settles cleanly
  const perpAccel = liftMag + thrustMag * Math.sin(alpha);
  const flightPathRate = airspeed > 0.25 ? perpAccel / airspeed : 0;
  const alphaRate = plane.omega - flightPathRate;

  const weathercockTorque = -AERO_CONFIG.weathercockK * air.rho * airspeed * airspeed * Math.sin(alpha);
  const controlAuthority =
    AERO_CONFIG.elevatorK * air.rho * airspeed * airspeed +
    AERO_CONFIG.propwashK * (0.45 + plane.throttle + boostActive * 0.9);
  const elevatorTorque = controls.steer * controlAuthority;
  const dampCoeff = AERO_CONFIG.angularDamp * (air.rho * airspeed + 0.55);
  const dampingTorque = -dampCoeff * (alphaRate + 0.16 * plane.omega);

  // Mild aerodynamic buffet torque noise when deeply stalled
  const buffetTorque =
    aero.stalled && airspeed > 0.35
      ? Math.sin(plane.flightTime * 37.0) * aero.stallFactor * 0.16 * airspeed
      : 0;

  const totalTorque = weathercockTorque + elevatorTorque + dampingTorque + buffetTorque;

  return {
    ax: liftX + dragX + thrustX + grav.gx,
    ay: liftY + dragY + thrustY + grav.gy,
    alphaAcc: totalTorque / AERO_CONFIG.inertia,
    telemetry: {
      airspeed,
      alpha,
      alphaDeg: (alpha * 180) / Math.PI,
      rho: air.rho,
      wakeStrength: air.wakeStrength,
      q,
      cl: aero.cl,
      cd: aero.cd,
      stalled: aero.stalled && airspeed > 0.35,
      stallFactor: aero.stallFactor,
      boostActive: Boolean(boostActive),
      lift: { x: liftX, y: liftY, mag: Math.abs(liftMag) },
      drag: { x: dragX, y: dragY, mag: dragMag },
      thrust: { x: thrustX, y: thrustY, mag: thrustMag },
      gravity: { x: grav.gx, y: grav.gy, mag: grav.mag },
      gLoad: Math.hypot(liftX + dragX + thrustX, liftY + dragY + thrustY),
    },
  };
}

/**
 * Advance the plane by `dt` using RK2 midpoint integration for crisp aero stability.
 */
export function stepPlane(plane, planets, controls, dt, tuning = {}) {
  // Persistent 0..100 throttle lever:
  //  - Discrete taps (`throttleDelta`) step immediately
  //  - Holding Up/Down ramps smoothly at 45/sec across 0..100
  //  - Releasing holds the exact thrust setting indefinitely (no auto-return)
  let pct = typeof plane.throttlePct === 'number' ? plane.throttlePct : (plane.throttle ?? 0.75) * 100;
  if (controls.throttleDelta) {
    pct += controls.throttleDelta;
  }
  if (controls.throttleUp) {
    pct += dt * 45;
  } else if (controls.throttleDown) {
    pct -= dt * 45;
  }
  pct = Math.max(0, Math.min(100, pct));
  plane.throttlePct = pct;
  plane.throttle = Math.round(pct) / 100;

  const boosting = controls.boost && plane.boost > 0.02;
  if (boosting) {
    plane.boost = Math.max(0, plane.boost - dt * 0.42);
  } else {
    plane.boost = Math.min(1, plane.boost + dt * 0.14);
  }

  const airbrakeActive = Boolean(controls.airbrake || (controls.throttleDown && plane.throttle <= 0.001));
  plane.elevatorDeflect += (controls.steer - plane.elevatorDeflect) * Math.min(1, dt * 16);
  plane.airbrakeDeploy += ((airbrakeActive ? 1 : 0) - plane.airbrakeDeploy) * Math.min(1, dt * 14);
  plane.flightTime += dt;

  // Midpoint RK2 step
  const k1 = evaluatePlaneForces(plane, planets, controls, tuning);
  const mid = {
    ...plane,
    x: plane.x + plane.vx * (0.5 * dt),
    y: plane.y + plane.vy * (0.5 * dt),
    vx: plane.vx + k1.ax * (0.5 * dt),
    vy: plane.vy + k1.ay * (0.5 * dt),
    angle: wrapAngle(plane.angle + plane.omega * (0.5 * dt)),
    omega: plane.omega + k1.alphaAcc * (0.5 * dt),
  };

  const k2 = evaluatePlaneForces(mid, planets, controls, tuning);

  plane.x += mid.vx * dt;
  plane.y += mid.vy * dt;
  plane.vx += k2.ax * dt;
  plane.vy += k2.ay * dt;
  plane.angle = wrapAngle(plane.angle + mid.omega * dt);
  plane.omega += k2.alphaAcc * dt;

  // Hard outer containment safety
  const r = Math.hypot(plane.x, plane.y);
  if (r > SYSTEM_CONFIG.arenaHardRadius) {
    const nx = plane.x / r;
    const ny = plane.y / r;
    plane.x = nx * SYSTEM_CONFIG.arenaHardRadius;
    plane.y = ny * SYSTEM_CONFIG.arenaHardRadius;
    const vOut = plane.vx * nx + plane.vy * ny;
    if (vOut > 0) {
      plane.vx -= 1.3 * vOut * nx;
      plane.vy -= 1.3 * vOut * ny;
    }
  }

  return k2.telemetry;
}

/**
 * Predict the plane's next ~1.4 seconds of flight path accounting for BOTH
 * real-time 3-planet gravity (including moving Planet C!) and aerodynamics!
 */
export function predictFlightPath(plane, planets, controls, tuning = {}, steps = 36, dt = 0.04) {
  const simPlanets = planets.map((p) => ({
    ...p,
    wakeHistory: [],
  }));
  const simPlane = {
    x: plane.x,
    y: plane.y,
    vx: plane.vx,
    vy: plane.vy,
    angle: plane.angle,
    omega: plane.omega,
    throttle: plane.throttle,
    throttlePct: typeof plane.throttlePct === 'number' ? plane.throttlePct : plane.throttle * 100,
    boost: plane.boost,
    elevatorDeflect: plane.elevatorDeflect,
    airbrakeDeploy: plane.airbrakeDeploy,
    flightTime: plane.flightTime,
  };
  const previewControls = {
    ...controls,
    throttleDelta: 0,
    throttleUp: false,
    throttleDown: false,
  };

  const pts = [{ x: simPlane.x, y: simPlane.y }];
  let danger = false;

  for (let i = 0; i < steps; i++) {
    stepOrbitingPlanet(simPlanets, dt);
    stepPlane(simPlane, simPlanets, previewControls, dt, tuning);
    pts.push({ x: simPlane.x, y: simPlane.y });

    for (let p = 0; p < simPlanets.length; p++) {
      const pl = simPlanets[p];
      if (Math.hypot(simPlane.x - pl.x, simPlane.y - pl.y) < pl.radius + 0.04) {
        danger = true;
        return { points: pts, danger };
      }
    }
  }

  return { points: pts, danger };
}
