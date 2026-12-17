import { v3, quat } from './math3d.js';
import {
  WORLD3D,
  createPlanetSystem3D,
  stepOrbitingPlanet3D,
  stepPlane3D,
  sampleAirfield3D,
  predictFlightPath3D,
} from './aero3d.js';

function createInitialPlane3D() {
  const pos = { x: -1.85, y: 0.42, z: 1.38 };
  const dir = v3.norm({ x: 1.05, y: -0.14, z: -0.78 });
  const vel = v3.scale(dir, 1.32);
  return {
    pos,
    vel,
    quat: quat.lookRotation(dir, { x: 0, y: 1, z: 0 }),
    omega: { x: 0, y: 0, z: 0 },
    throttle: 0.84,
    boost: 1.0,
    elevDeflect: 0,
    aileronDeflect: 0,
    airbrakeDeploy: 0,
    flightTime: 0,
    hull: 3,
    maxHull: 3,
    invulnTimer: 1.4,
    grazeIntensity: 0,
    inWake: false,
    leftTrail: [],
    rightTrail: [],
  };
}

function createAirMotes3D(count = 620) {
  const motes = [];
  let seed = 48271;
  const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < count; i++) {
    motes.push({
      x: (rand() * 2 - 1) * 4.4,
      y: (rand() * 2 - 1) * 2.4,
      z: (rand() * 2 - 1) * 3.8,
      vx: 0,
      vy: 0,
      vz: 0,
      size: 0.8 + rand() * 1.2,
    });
  }
  return motes;
}

export class AeroGameEngine3D {
  constructor() {
    this.mode = 'arcade'; // 'arcade' | 'free'
    this.phase = 'title'; // 'title' | 'playing' | 'paused' | 'gameover'
    this.tuning = {
      airDensity: 1.0,
      gravityScale: 1.0,
      invertPitch: false,
      showVectors: false,
      showPredictor: true,
      showWellMesh: true,
    };

    this.bestScore = 0;
    this.airMotes = createAirMotes3D(620);
    this._seedFigure8Track();
    this.reset('title');
  }

  _seedFigure8Track() {
    const ghost = createPlanetSystem3D();
    const pts = [];
    const steps = 180;
    const dt = (WORLD3D.orbitPeriod / WORLD3D.orbitTimeScale) / steps;
    for (let i = 0; i <= steps; i++) {
      pts.push({ ...ghost[2].pos });
      stepOrbitingPlanet3D(ghost, dt);
    }
    this.figure8Track = pts;
  }

  reset(nextPhase = 'playing') {
    this.planets = createPlanetSystem3D();
    this.plane = createInitialPlane3D();
    this.phase = nextPhase;

    this.score = 0;
    this.gatesCleared = 0;
    this.combo = 1;
    this.comboTimer = 0;
    this.timeLeft = 65.0;
    this.totalTime = 0;
    this.grazeScoreBuffer = 0;
    this.screenShake = 0;

    this.particles = [];
    this.floatingTexts = [];
    this.gateIndex = 0;
    this.activeGate = null;
    this.nextGate = null;
    this.telemetry = null;
    this.prediction = null;

    this._spawnNextGate(true);
    this._spawnNextGate(false);
  }

  _buildGate3D(seq) {
    const kindIdx = seq % 4;
    const d = WORLD3D.fixedHalfSep;

    if (kindIdx === 0) {
      // 3D Elevated Slingshot Gate around Fixed Planet B (Right)
      const az = (seq * 1.25 + 0.7) % (Math.PI * 2);
      const elev = Math.sin(seq * 1.7) * 0.42;
      const r = 0.72;
      const pos = {
        x: d + Math.cos(az) * r,
        y: elev,
        z: Math.sin(az) * r,
      };
      const tangent = v3.norm({ x: -Math.sin(az), y: -elev * 0.35, z: Math.cos(az) });
      return {
        kind: 'slingshot',
        label: 'SLINGSHOT',
        pos,
        quat: quat.lookRotation(tangent, { x: 0, y: 1, z: 0 }),
        radius: 0.30,
        followOrbiter: false,
        pulse: 0,
      };
    }

    if (kindIdx === 1) {
      // 3D Saddle Crossing Gate above/below the Figure-8 intersection
      const pos = {
        x: Math.sin(seq * 2.1) * 0.24,
        y: Math.cos(seq * 1.3) * 0.36,
        z: Math.sin(seq * 1.5) * 0.28,
      };
      const tangent = v3.norm({ x: 1, y: seq % 2 === 0 ? 0.22 : -0.22, z: 0.55 });
      return {
        kind: 'saddle',
        label: 'SADDLE PASS',
        pos,
        quat: quat.lookRotation(tangent, { x: 0, y: 1, z: 0 }),
        radius: 0.31,
        followOrbiter: false,
        pulse: 0,
      };
    }

    if (kindIdx === 2) {
      // 3D Slingshot Gate around Fixed Planet A (Left)
      const az = (seq * 1.42 + 2.1) % (Math.PI * 2);
      const elev = Math.cos(seq * 1.5) * 0.44;
      const r = 0.72;
      const pos = {
        x: -d + Math.cos(az) * r,
        y: elev,
        z: Math.sin(az) * r,
      };
      const tangent = v3.norm({ x: -Math.sin(az), y: -elev * 0.35, z: Math.cos(az) });
      return {
        kind: 'slingshot',
        label: 'SLINGSHOT',
        pos,
        quat: quat.lookRotation(tangent, { x: 0, y: 1, z: 0 }),
        radius: 0.30,
        followOrbiter: false,
        pulse: 0,
      };
    }

    // Dynamic 3D Wake Chaser Gate trailing the orbiting 3rd planet Vesper!
    return {
      kind: 'chaser',
      label: 'WAKE GATE',
      pos: { ...this.planets[2].pos },
      quat: quat.identity(),
      radius: 0.33,
      followOrbiter: true,
      wakeOffset: 0.50,
      pulse: 0,
    };
  }

  _spawnNextGate(isPrimary) {
    const g = this._buildGate3D(this.gateIndex++);
    if (isPrimary) this.activeGate = g;
    else this.nextGate = g;
  }

  _updateGates(dt) {
    const orb = this.planets[2];
    const dir = v3.norm(orb.vel);
    for (const g of [this.activeGate, this.nextGate]) {
      if (!g) continue;
      g.pulse += dt * 3.0;
      if (g.followOrbiter) {
        g.pos = v3.sub(orb.pos, v3.scale(dir, g.wakeOffset));
        g.quat = quat.lookRotation(dir, { x: 0, y: 1, z: 0 });
      }
    }
  }

  addFloatingText(pos, text, color = '#F4C97E') {
    this.floatingTexts.push({ pos: { ...pos }, text, color, life: 1.0 });
  }

  _computeAutopilot() {
    const pl = this.plane;
    const t = this.totalTime * 0.48;
    const target = {
      x: Math.sin(t) * 2.1,
      y: Math.sin(t * 1.5) * 0.55 + 0.15,
      z: Math.sin(t * 2.0) * 1.15,
    };
    const toT = v3.norm(v3.sub(target, pl.pos));
    const { right, up, forward } = quat.basis(pl.quat);

    const pitchErr = v3.dot(toT, up);
    const sideErr = v3.dot(toT, right);
    const bankErr = v3.dot(right, { x: 0, y: 1, z: 0 });

    return {
      pitch: Math.max(-0.75, Math.min(0.75, pitchErr * 2.1)),
      roll: Math.max(-0.75, Math.min(0.75, sideErr * 1.6 - bankErr * 0.55)),
      yaw: Math.max(-0.5, Math.min(0.5, -sideErr * 1.2)),
      airbrake: false,
      boost: v3.dot(toT, forward) > 0.85 && pl.boost > 0.65,
    };
  }

  update(dt, controls) {
    const events = [];
    this.totalTime += dt;
    this.screenShake = Math.max(0, this.screenShake - dt * 2.8);

    const activeCtrl = this.phase === 'title' ? this._computeAutopilot() : controls;
    const subSteps = 4;
    const subDt = dt / subSteps;
    let latestTel = this.telemetry;

    if (this.phase !== 'paused' && this.phase !== 'gameover') {
      for (let s = 0; s < subSteps; s++) {
        stepOrbitingPlanet3D(this.planets, subDt);
        if (this.phase === 'playing' || this.phase === 'title') {
          latestTel = stepPlane3D(this.plane, this.planets, activeCtrl, subDt, this.tuning);
        }
      }

      const orb = this.planets[2];
      const last = orb.trail[orb.trail.length - 1];
      if (!last || v3.dist(orb.pos, last) > 0.03) {
        orb.trail.push({ ...orb.pos });
        if (orb.trail.length > orb.maxTrail) orb.trail.shift();
      }
      orb.wakeHistory.push({
        x: orb.pos.x, y: orb.pos.y, z: orb.pos.z,
        vx: orb.vel.x, vy: orb.vel.y, vz: orb.vel.z,
      });
      if (orb.wakeHistory.length > 42) orb.wakeHistory.shift();

      this.telemetry = latestTel;
      this._updateGates(dt);
      this._updateAirMotes(dt);
      this._updateTrailsAndParticles(dt, latestTel);

      if (this.phase === 'playing') {
        this._handleRules(dt, latestTel, events);
      }
    }

    // Particles & floating texts decay
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.pos.x += p.vel.x * dt;
      p.pos.y += p.vel.y * dt;
      p.pos.z += p.vel.z * dt;
      const damp = Math.pow(0.28, dt);
      p.vel.x *= damp; p.vel.y *= damp; p.vel.z *= damp;
      p.life -= p.decay * dt;
      if (p.life <= 0) this.particles.splice(i, 1);
    }

    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const f = this.floatingTexts[i];
      f.pos.y += dt * 0.25;
      f.life -= dt * 0.85;
      if (f.life <= 0) this.floatingTexts.splice(i, 1);
    }

    if (this.tuning.showPredictor && (this.phase === 'playing' || this.phase === 'title')) {
      this.prediction = predictFlightPath3D(this.plane, this.planets, activeCtrl, this.tuning, 30, 0.044);
    } else {
      this.prediction = null;
    }

    return events;
  }

  _updateAirMotes(dt) {
    const dens = this.tuning.airDensity;
    const pl = this.plane.pos;
    for (let i = 0; i < this.airMotes.length; i++) {
      const m = this.airMotes[i];
      const air = sampleAirfield3D(m, this.planets, dens);
      m.vx += (air.wind.x - m.vx) * Math.min(1, dt * 3.5);
      m.vy += (air.wind.y - m.vy) * Math.min(1, dt * 3.5);
      m.vz += (air.wind.z - m.vz) * Math.min(1, dt * 3.5);
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      m.z += m.vz * dt;

      // Wrap motes cleanly inside a large 3D volume around the arena + plane
      if (m.x - pl.x > 4.5) m.x -= 9.0;
      else if (m.x - pl.x < -4.5) m.x += 9.0;
      if (m.y - pl.y > 2.8) m.y -= 5.6;
      else if (m.y - pl.y < -2.8) m.y += 5.6;
      if (m.z - pl.z > 4.5) m.z -= 9.0;
      else if (m.z - pl.z < -4.5) m.z += 9.0;
    }
  }

  _updateTrailsAndParticles(dt, tel) {
    const pl = this.plane;
    const { right, forward } = quat.basis(pl.quat);
    const span = 0.072;
    const back = -0.048;

    const tipL = {
      x: pl.pos.x + forward.x * back - right.x * span,
      y: pl.pos.y + forward.y * back - right.y * span,
      z: pl.pos.z + forward.z * back - right.z * span,
    };
    const tipR = {
      x: pl.pos.x + forward.x * back + right.x * span,
      y: pl.pos.y + forward.y * back + right.y * span,
      z: pl.pos.z + forward.z * back + right.z * span,
    };

    const highG = tel && (Math.abs(tel.alphaDeg) > 9 || tel.boostActive) && tel.airspeed > 0.55;
    const alpha = highG
      ? Math.min(0.92, (Math.abs(tel.alphaDeg) / 22) * 0.78 + (tel.boostActive ? 0.32 : 0))
      : 0.16;

    pl.leftTrail.push({ pos: tipL, a: alpha, stalled: Boolean(tel && tel.stalled) });
    pl.rightTrail.push({ pos: tipR, a: alpha, stalled: Boolean(tel && tel.stalled) });
    if (pl.leftTrail.length > 56) pl.leftTrail.shift();
    if (pl.rightTrail.length > 56) pl.rightTrail.shift();

    // Exhaust plume sparks
    if (tel && (pl.throttle > 0.25 || tel.boostActive) && this.particles.length < 280) {
      const rate = tel.boostActive ? 2 : 1;
      for (let k = 0; k < rate; k++) {
        const sp = tel.boostActive ? 1.55 : 0.72;
        this.particles.push({
          pos: v3.sub(pl.pos, v3.scale(forward, 0.07)),
          vel: {
            x: pl.vel.x - forward.x * sp + (Math.random() - 0.5) * 0.18,
            y: pl.vel.y - forward.y * sp + (Math.random() - 0.5) * 0.18,
            z: pl.vel.z - forward.z * sp + (Math.random() - 0.5) * 0.18,
          },
          color: tel.boostActive ? [1.0, 0.94, 0.78] : [0.89, 0.66, 0.38],
          size: tel.boostActive ? 4.4 : 2.8,
          life: 1,
          decay: tel.boostActive ? 3.8 : 2.8,
        });
      }
    }

    // Stall vortex puffs
    if (tel && tel.stalled && Math.random() < 0.55 && this.particles.length < 280) {
      this.particles.push({
        pos: Math.random() < 0.5 ? { ...tipL } : { ...tipR },
        vel: { x: (Math.random() - 0.5) * 0.3, y: (Math.random() - 0.5) * 0.3, z: (Math.random() - 0.5) * 0.3 },
        color: [0.90, 0.45, 0.38],
        size: 3.6,
        life: 0.9,
        decay: 2.2,
      });
    }
  }

  _handleRules(dt, tel, events) {
    const pl = this.plane;
    pl.invulnTimer = Math.max(0, pl.invulnTimer - dt);

    if (this.mode === 'arcade') {
      this.timeLeft = Math.max(0, this.timeLeft - dt);
      if (this.timeLeft <= 0) {
        this.phase = 'gameover';
        this.bestScore = Math.max(this.bestScore, Math.round(this.score));
        events.push({ kind: 'gameover', reason: 'TIME EXPIRED' });
        return;
      }
    }

    if (this.combo > 1) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 1;
    }

    let maxGraze = 0;
    for (let i = 0; i < this.planets.length; i++) {
      const p = this.planets[i];
      const delta = v3.sub(pl.pos, p.pos);
      const dist = v3.len(delta);

      if (dist < p.radius + 0.042) {
        if (pl.invulnTimer <= 0) {
          this.screenShake = 1.0;
          this._spawnBurst(pl.pos, p.atmoRgb, 32, 1.5);
          events.push({ kind: 'crash', planet: p.name });

          if (this.mode === 'arcade') {
            pl.hull -= 1;
            this.combo = 1;
            if (pl.hull <= 0) {
              this.phase = 'gameover';
              this.bestScore = Math.max(this.bestScore, Math.round(this.score));
              events.push({ kind: 'gameover', reason: `IMPACT ON ${p.name.toUpperCase()}` });
              return;
            }
          }

          const n = v3.norm(delta);
          const tang = v3.norm(v3.cross(n, { x: 0, y: 1, z: 0 }));
          pl.pos = v3.add(p.pos, v3.scale(n, p.radius + 0.12));
          pl.vel = v3.add(v3.scale(n, 1.1), v3.scale(tang, 0.65));
          pl.quat = quat.lookRotation(pl.vel, { x: 0, y: 1, z: 0 });
          pl.omega = { x: 0, y: 0, z: 0 };
          pl.invulnTimer = 1.8;
          this.addFloatingText(pl.pos, this.mode === 'arcade' ? 'HULL HIT!' : 'BOUNCE', '#E26D60');
        }
      } else if (dist < p.atmoRadius) {
        const prox = 1 - (dist - p.radius) / Math.max(0.05, p.atmoRadius - p.radius);
        maxGraze = Math.max(maxGraze, prox);
        pl.boost = Math.min(1, pl.boost + dt * 0.36 * prox);
        const pts = dt * 65 * prox * this.combo;
        this.score += pts;
        this.grazeScoreBuffer += pts;

        if (Math.random() < 0.45 && this.particles.length < 280) {
          this.particles.push({
            pos: { ...pl.pos },
            vel: v3.add(v3.scale(pl.vel, -0.25), { x: (Math.random() - 0.5) * 0.3, y: (Math.random() - 0.5) * 0.3, z: (Math.random() - 0.5) * 0.3 }),
            color: p.atmoRgb,
            size: 3.2,
            life: 0.85,
            decay: 3.0,
          });
        }
      }
    }

    pl.grazeIntensity = maxGraze;
    if (this.grazeScoreBuffer >= 35) {
      this.addFloatingText(pl.pos, `GRAZE +${Math.round(this.grazeScoreBuffer)}`, '#F4C97E');
      this.grazeScoreBuffer = 0;
      events.push({ kind: 'graze' });
    }

    pl.inWake = Boolean(tel && tel.wakeStrength > 0.25);
    if (pl.inWake) {
      this.score += dt * 48 * this.combo;
      pl.boost = Math.min(1, pl.boost + dt * 0.22);
    }

    if (this.activeGate) {
      const g = this.activeGate;
      if (v3.dist(pl.pos, g.pos) < g.radius) {
        const speedBonus = tel ? Math.round(tel.airspeed * 60) : 0;
        const kindBonus = g.kind === 'chaser' ? 240 : g.kind === 'saddle' ? 190 : 150;
        const gained = (kindBonus + speedBonus) * this.combo;
        this.score += gained;
        this.bestScore = Math.max(this.bestScore, Math.round(this.score));
        this.gatesCleared += 1;
        this.combo = Math.min(8, this.combo + 1);
        this.comboTimer = 10.5;

        const timeBonus = Math.max(3.5, 6.8 - this.gatesCleared * 0.14);
        if (this.mode === 'arcade') {
          this.timeLeft = Math.min(95, this.timeLeft + timeBonus);
        }
        pl.boost = Math.min(1, pl.boost + 0.38);

        this._spawnBurst(g.pos, [0.52, 0.84, 0.77], 24, 1.1);
        const label = this.mode === 'arcade' ? `+${gained}  +${timeBonus.toFixed(1)}s` : `+${gained}`;
        this.addFloatingText(g.pos, label, '#7EC4B5');
        events.push({ kind: 'gate', combo: this.combo, gained });

        this.activeGate = this.nextGate;
        this._spawnNextGate(false);
      }
    }
  }

  _spawnBurst(origin, colorRgb, count, speed) {
    for (let k = 0; k < count; k++) {
      if (this.particles.length >= 290) break;
      const u = Math.random() * 2 - 1;
      const phi = Math.random() * Math.PI * 2;
      const s = Math.sqrt(1 - u * u);
      const sp = (0.35 + Math.random() * 0.65) * speed;
      this.particles.push({
        pos: { ...origin },
        vel: { x: s * Math.cos(phi) * sp, y: u * sp, z: s * Math.sin(phi) * sp },
        color: colorRgb,
        size: 3.4,
        life: 1.0,
        decay: 1.8 + Math.random() * 0.6,
      });
    }
  }
}
