import { wrapAngle, computePlaneGravity } from './aero-physics.js';

export const CHASER_CONFIG = Object.freeze({
  boltSpeed: 3.15,
  playerBoltSpeed: 3.65,
  playerFireInterval: 0.16,
  boltGravityFactor: 0.55,
  playerBoltGravityFactor: 0.45,
  boltMaxLife: 2.1,
  burstCount: 3,
  burstGap: 0.17,
  burstCooldown: 1.55,
  lockTime: 0.34,
  minFireRange: 0.34,
  maxFireRange: 2.45,
  maxAimAngleRad: (18 * Math.PI) / 180,
  respawnDelay: 4.5,
  hitRadius: 0.088,
  chaserHitRadius: 0.135,
  dodgeRadius: 0.21,
  chaserMaxHp: 3,
  minThrottlePct: 44,
  maxThrottlePct: 68,
});

/**
 * Create a hostile interceptor aircraft ("Wraith") that obeys the exact same
 * 5-planet gravity and universal-air aerodynamics as the player's plane.
 */
export function createChaserPlane(targetPlane = null) {
  let sx = 2.05;
  let sy = 1.05;
  if (targetPlane) {
    // Spawn on the far side of the arena opposite the player
    const ang = Math.atan2(targetPlane.y, targetPlane.x) + Math.PI + (Math.random() - 0.5) * 0.5;
    sx = Math.cos(ang) * 2.45;
    sy = Math.sin(ang) * 1.65;
  }

  const initAngle = targetPlane
    ? Math.atan2(targetPlane.y - sy, targetPlane.x - sx)
    : Math.atan2(-sy, -sx);

  return {
    x: sx,
    y: sy,
    vx: Math.cos(initAngle) * 1.15,
    vy: Math.sin(initAngle) * 1.15,
    angle: initAngle,
    omega: 0,
    throttlePct: 56,
    throttle: 0.56,
    boost: 0.75,
    elevatorDeflect: 0,
    airbrakeDeploy: 0,
    flightTime: 0,
    grazeIntensity: 0,
    inWake: false,
    invulnTimer: 0,
    leftTrail: [],
    rightTrail: [],
    alive: true,
    hp: CHASER_CONFIG.chaserMaxHp,
    maxHp: CHASER_CONFIG.chaserMaxHp,
    hitFlash: 0,
    respawnTimer: 0,
    graceTimer: 2.2,
    fireCooldown: 1.1,
    burstRemaining: 0,
    burstTimer: 0,
    lockCharge: 0,
    aimPoint: null,
    hasLineOfSight: false,
    telemetry: null,
  };
}

/**
 * Exact line-segment vs planet-disk occlusion test so the chaser cannot shoot
 * through planets and players can use any of the 5 planets as physical cover.
 */
export function hasClearLineOfSight(x1, y1, x2, y2, planets) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  if (len2 < 1e-6) return true;

  for (let i = 0; i < planets.length; i++) {
    const p = planets[i];
    const t = Math.max(0, Math.min(1, ((p.x - x1) * dx + (p.y - y1) * dy) / len2));
    const cx = x1 + dx * t;
    const cy = y1 + dy * t;
    const dist = Math.hypot(cx - p.x, cy - p.y);
    if (dist < p.radius + 0.025) {
      return false;
    }
  }
  return true;
}

/**
 * Compute real aerodynamic flight controls for the chasing interceptor:
 *  - Lead-target intercept pursuit accounting for player velocity
 *  - Smooth planet-crust avoidance (can still be baited into crashing on tight rim grazes!)
 *  - Distance-modulated throttle so player can out-maneuver with 100% thrust & boost
 */
export function computeChaserControls(chaser, target, planets) {
  const dx = target.x - chaser.x;
  const dy = target.y - chaser.y;
  const dist = Math.hypot(dx, dy);

  // 1st-order lead intercept solution for bolt travel time
  const leadT = Math.min(0.75, dist / CHASER_CONFIG.boltSpeed);
  const leadX = target.x + target.vx * leadT;
  const leadY = target.y + target.vy * leadT;

  let desiredX = leadX - chaser.x;
  let desiredY = leadY - chaser.y;
  const dLen = Math.hypot(desiredX, desiredY) || 1;
  desiredX /= dLen;
  desiredY /= dLen;

  // Planet collision avoidance repulsion when closing on any of the 5 planets
  const spd = Math.hypot(chaser.vx, chaser.vy) || 1;
  const velUx = chaser.vx / spd;
  const velUy = chaser.vy / spd;
  let avoidX = 0;
  let avoidY = 0;

  for (let i = 0; i < planets.length; i++) {
    const p = planets[i];
    const px = p.x - chaser.x;
    const py = p.y - chaser.y;
    const pDist = Math.hypot(px, py);
    const safeDist = p.atmoRadius + 0.22;

    if (pDist < safeDist && pDist > 1e-4) {
      const closing = (px * velUx + py * velUy) / pDist;
      if (closing > -0.15) {
        const urgency = Math.pow(1 - pDist / safeDist, 1.5) * (0.45 + Math.max(0, closing));
        // Push away + tangentially around the nearer flank
        const awayX = -px / pDist;
        const awayY = -py / pDist;
        const cross = velUx * py - velUy * px;
        const tangSign = cross >= 0 ? -1 : 1;
        const tangX = -awayY * tangSign;
        const tangY = awayX * tangSign;
        avoidX += (awayX * 1.45 + tangX * 0.95) * urgency * 2.8;
        avoidY += (awayY * 1.45 + tangY * 0.95) * urgency * 2.8;
      }
    }
  }

  // Blend lead pursuit with planet avoidance
  const steerVecX = desiredX + avoidX;
  const steerVecY = desiredY + avoidY;
  const desiredAngle = Math.atan2(steerVecY, steerVecX);
  const steerErr = wrapAngle(desiredAngle - chaser.angle);

  // Pure aim error to lead target (ignoring avoidance bias) for weapon lock check
  const leadAngle = Math.atan2(leadY - chaser.y, leadX - chaser.x);
  const aimError = wrapAngle(leadAngle - chaser.angle);
  const clearLOS = hasClearLineOfSight(chaser.x, chaser.y, target.x, target.y, planets);

  // Proportional-derivative aerodynamic steering
  const steer = Math.max(-1, Math.min(1, steerErr * 2.4 - chaser.omega * 0.14));

  // Throttle modulation: close distance when far, ease back when close
  const targetPct = dist > 1.85
    ? CHASER_CONFIG.maxThrottlePct
    : dist < 0.72
      ? CHASER_CONFIG.minThrottlePct
      : 56;
  const curPct = typeof chaser.throttlePct === 'number' ? chaser.throttlePct : chaser.throttle * 100;
  const throttleUp = curPct < targetPct - 2;
  const throttleDown = curPct > targetPct + 2;
  const boost = false;

  const inLockEnvelope =
    clearLOS &&
    dist >= CHASER_CONFIG.minFireRange &&
    dist <= CHASER_CONFIG.maxFireRange &&
    Math.abs(aimError) <= CHASER_CONFIG.maxAimAngleRad;

  return {
    steer,
    throttleDelta: 0,
    throttleUp,
    throttleDown,
    airbrake: false,
    boost,
    aimError,
    dist,
    leadX,
    leadY,
    clearLOS,
    inLockEnvelope,
  };
}

/**
 * Spawn a glowing crimson tracer bolt from the chaser's nose cannon.
 */
export function spawnChaserBolt(chaser) {
  const cos = Math.cos(chaser.angle);
  const sin = Math.sin(chaser.angle);
  // Subtle natural cannon dispersion (+/- 1.6 deg) so volleys look kinetic & authentic
  const spread = (Math.random() - 0.5) * 0.056;
  const a = chaser.angle + spread;
  const bx = chaser.x + cos * 0.075;
  const by = chaser.y + sin * 0.075;
  return {
    x: bx,
    y: by,
    vx: Math.cos(a) * CHASER_CONFIG.boltSpeed + chaser.vx * 0.25,
    vy: Math.sin(a) * CHASER_CONFIG.boltSpeed + chaser.vy * 0.25,
    life: CHASER_CONFIG.boltMaxLife,
    maxLife: CHASER_CONFIG.boltMaxLife,
    trail: [{ x: bx, y: by }],
    nearMissAwarded: false,
    minDistToPlayer: Infinity,
    owner: 'chaser',
  };
}

/**
 * Spawn a glowing teal-ivory cannon bolt from the player's nose when pressing Space.
 */
export function spawnPlayerBolt(plane) {
  const cos = Math.cos(plane.angle);
  const sin = Math.sin(plane.angle);
  const bx = plane.x + cos * 0.082;
  const by = plane.y + sin * 0.082;
  return {
    x: bx,
    y: by,
    vx: cos * CHASER_CONFIG.playerBoltSpeed + plane.vx * 0.35,
    vy: sin * CHASER_CONFIG.playerBoltSpeed + plane.vy * 0.35,
    life: 1.9,
    maxLife: 1.9,
    trail: [{ x: bx, y: by }],
    owner: 'player',
  };
}

/**
 * Advance all enemy tracer bolts under real 5-planet gravity, checking for
 * planet crust impacts (cover!), player hits, and close-dodge bonuses.
 */
export function stepChaserBolts(bolts, planets, player, dt, tuning = {}) {
  const events = [];
  const gScale = (tuning.gravityScale ?? 1.5) * CHASER_CONFIG.boltGravityFactor;

  for (let i = bolts.length - 1; i >= 0; i--) {
    const b = bolts[i];
    b.life -= dt;
    if (b.life <= 0) {
      bolts.splice(i, 1);
      continue;
    }

    // Bolts curve subtly through all 5 planetary gravity wells
    const g = computePlaneGravity(b.x, b.y, planets, gScale);
    b.vx += g.gx * dt;
    b.vy += g.gy * dt;
    b.x += b.vx * dt;
    b.y += b.vy * dt;

    b.trail.push({ x: b.x, y: b.y });
    if (b.trail.length > 9) b.trail.shift();

    // Check outer arena bounds
    if (Math.hypot(b.x, b.y) > 5.0) {
      bolts.splice(i, 1);
      continue;
    }

    // Check impact against any of the 5 planets (planets act as real cover!)
    let hitPlanet = null;
    for (let p = 0; p < planets.length; p++) {
      const pl = planets[p];
      if (Math.hypot(b.x - pl.x, b.y - pl.y) < pl.radius + 0.015) {
        hitPlanet = pl;
        break;
      }
    }
    if (hitPlanet) {
      events.push({ kind: 'boltPlanet', x: b.x, y: b.y, color: hitPlanet.atmoColor });
      bolts.splice(i, 1);
      continue;
    }

    // Check impact & close-dodge against player aircraft
    if (player) {
      const dist = Math.hypot(b.x - player.x, b.y - player.y);
      if (dist < CHASER_CONFIG.hitRadius) {
        events.push({ kind: 'playerShot', x: b.x, y: b.y });
        bolts.splice(i, 1);
        continue;
      }
      if (dist < b.minDistToPlayer) {
        b.minDistToPlayer = dist;
      } else if (!b.nearMissAwarded && b.minDistToPlayer < CHASER_CONFIG.dodgeRadius && dist > b.minDistToPlayer + 0.03) {
        b.nearMissAwarded = true;
        events.push({ kind: 'closeDodge', x: player.x, y: player.y });
      }
    }
  }

  return events;
}

/**
 * Advance player cannon bolts under real 5-planet gravity, checking for
 * planet crust impacts and direct hits on the hostile chaser interceptor.
 */
export function stepPlayerBolts(bolts, planets, chaser, dt, tuning = {}) {
  const events = [];
  const gScale = (tuning.gravityScale ?? 1.5) * CHASER_CONFIG.playerBoltGravityFactor;

  for (let i = bolts.length - 1; i >= 0; i--) {
    const b = bolts[i];
    b.life -= dt;
    if (b.life <= 0) {
      bolts.splice(i, 1);
      continue;
    }

    const g = computePlaneGravity(b.x, b.y, planets, gScale);
    b.vx += g.gx * dt;
    b.vy += g.gy * dt;
    b.x += b.vx * dt;
    b.y += b.vy * dt;

    b.trail.push({ x: b.x, y: b.y });
    if (b.trail.length > 9) b.trail.shift();

    if (Math.hypot(b.x, b.y) > 5.2) {
      bolts.splice(i, 1);
      continue;
    }

    // Check planet impact
    let hitPlanet = null;
    for (let p = 0; p < planets.length; p++) {
      const pl = planets[p];
      if (Math.hypot(b.x - pl.x, b.y - pl.y) < pl.radius + 0.015) {
        hitPlanet = pl;
        break;
      }
    }
    if (hitPlanet) {
      events.push({ kind: 'playerBoltPlanet', x: b.x, y: b.y, color: hitPlanet.atmoColor });
      bolts.splice(i, 1);
      continue;
    }

    // Check direct hit against the hostile chaser interceptor
    if (chaser && chaser.alive) {
      const dist = Math.hypot(b.x - chaser.x, b.y - chaser.y);
      if (dist < CHASER_CONFIG.chaserHitRadius) {
        events.push({ kind: 'chaserHit', x: b.x, y: b.y });
        bolts.splice(i, 1);
        continue;
      }
    }
  }

  return events;
}
