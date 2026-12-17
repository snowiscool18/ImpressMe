import { SYSTEM_CONFIG } from './constants.js';
import {
  createPlanetSystem,
  stepOrbitingPlanet,
  stepPlane,
  sampleAirfield,
  predictFlightPath,
} from './aero-physics.js';

function createInitialPlane() {
  return {
    x: -1.85,
    y: -0.92,
    vx: 1.18,
    vy: 0.42,
    angle: Math.atan2(0.42, 1.18),
    omega: 0,
    throttlePct: 75,
    throttle: 0.75,
    boost: 1.0,
    elevatorDeflect: 0,
    airbrakeDeploy: 0,
    flightTime: 0,
    hull: 3,
    maxHull: 3,
    invulnTimer: 1.4,
    grazeIntensity: 0,
    inWake: false,
    leftTrail: [],
    rightTrail: [],
    centerTrail: [],
  };
}

function createAmbientMotes(count = 165) {
  const motes = [];
  let seed = 90210;
  const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < count; i++) {
    motes.push({
      x: (rand() * 2 - 1) * 3.6,
      y: (rand() * 2 - 1) * 2.2,
      vx: (rand() - 0.5) * 0.04,
      vy: (rand() - 0.5) * 0.04,
      size: 0.8 + rand() * 1.1,
      alpha: 0.16 + rand() * 0.28,
    });
  }
  return motes;
}

/**
 * Core game state controller for AERO-8:
 *  - Manages Arcade Run (timed chrono-gate chasing with combo & graze scoring)
 *    and Free Flight mode (unbounded zero-G aerodynamic sandbox)
 *  - Spawns dynamic gates (Saddle Crossing, Gravity Slingshot, Chaser Orbit)
 *  - Drives particles (wingtip condensation, stall vortices, graze sparks, exhaust, air motes)
 */
export class AeroGameEngine {
  constructor() {
    this.mode = 'arcade'; // 'arcade' | 'free'
    this.phase = 'title'; // 'title' | 'playing' | 'paused' | 'gameover'
    this.tuning = {
      airDensity: 1.0,
      gravityScale: 1.5,
      showVectors: false,
      showPredictor: true,
      showContours: true,
    };

    this.bestScore = 0;
    this.airMotes = createAmbientMotes(165);
    this.reset('title');
  }

  reset(nextPhase = 'playing') {
    this.planets = createPlanetSystem();
    this.plane = createInitialPlane();
    this.phase = nextPhase;

    this.score = 0;
    this.gatesCleared = 0;
    this.combo = 1;
    this.comboTimer = 0;
    this.timeLeft = 60.0;
    this.totalTime = 0;
    this.grazeScoreBuffer = 0;
    this.screenShake = 0;

    this.particles = [];
    this.floatingTexts = [];
    this.ripples = [];
    this.gateIndex = 0;
    this.activeGate = null;
    this.nextGate = null;
    this.telemetry = null;
    this.prediction = null;

    // Pre-seed orbiting planet trail slightly backwards so Figure-8 track is visible on frame 1
    this._seedFigure8Guide();
    this._spawnNextGate(true);
    this._spawnNextGate(false);
  }

  _seedFigure8Guide() {
    // Compute exact closed Newtonian reference loops for Vesper (Figure-8) and Lyra/Nyx (small halo orbits)
    this.orbitalTracks = [];
    const basePlanets = createPlanetSystem();
    for (let idx = 0; idx < basePlanets.length; idx++) {
      const def = basePlanets[idx];
      if (def.fixed || !def.orbitPeriod) continue;
      const ghost = createPlanetSystem();
      const pts = [];
      const steps = 160;
      const dt = (def.orbitPeriod / SYSTEM_CONFIG.orbitTimeScale) / steps;
      for (let i = 0; i <= steps; i++) {
        pts.push({ x: ghost[idx].x, y: ghost[idx].y });
        stepOrbitingPlanet(ghost, dt);
      }
      this.orbitalTracks.push({
        planetId: def.id,
        color: def.atmoColor,
        isSmall: Boolean(def.isSmall),
        points: pts,
      });
    }
    this.figure8Track = this.orbitalTracks[0] ? this.orbitalTracks[0].points : [];
  }

  _buildGateSpec(seqIndex) {
    // Cycle between exciting aerodynamic + gravitational gate archetypes
    const kindIdx = seqIndex % 4;
    const d = SYSTEM_CONFIG.fixedHalfSeparation;

    if (kindIdx === 0) {
      const angle = (seqIndex * 1.15) % (Math.PI * 2);
      const r = 0.62;
      return {
        kind: 'slingshot',
        label: 'SLINGSHOT',
        x: d + Math.cos(angle) * r,
        y: Math.sin(angle) * r,
        angle: angle + Math.PI / 2,
        radius: 0.25,
        followPlanetIdx: -1,
        pulse: 0,
      };
    }

    if (kindIdx === 1) {
      return {
        kind: 'saddle',
        label: 'SADDLE PASS',
        x: Math.sin(seqIndex * 2.1) * 0.22,
        y: Math.cos(seqIndex * 1.7) * 0.24,
        angle: seqIndex % 2 === 0 ? 0.65 : -0.65,
        radius: 0.26,
        followPlanetIdx: -1,
        pulse: 0,
      };
    }

    if (kindIdx === 2) {
      const angle = ((seqIndex * 1.37) + 1.1) % (Math.PI * 2);
      const r = 0.62;
      return {
        kind: 'slingshot',
        label: 'SLINGSHOT',
        x: -d + Math.cos(angle) * r,
        y: Math.sin(angle) * r,
        angle: angle + Math.PI / 2,
        radius: 0.25,
        followPlanetIdx: -1,
        pulse: 0,
      };
    }

    // Dynamic Chaser Gate riding in the wake of Vesper, Lyra, or Nyx!
    const orbIndices = [2, 3, 4];
    const targetIdx = orbIndices[Math.floor(seqIndex / 4) % orbIndices.length];
    const host = this.planets[targetIdx] || this.planets[2];
    return {
      kind: 'chaser',
      label: `${host.id.toUpperCase()} WAKE`,
      x: host.x,
      y: host.y,
      angle: 0,
      radius: 0.27,
      followPlanetIdx: targetIdx,
      wakeOffset: host.isSmall ? 0.34 : 0.44,
      pulse: 0,
    };
  }

  _spawnNextGate(isPrimary) {
    const spec = this._buildGateSpec(this.gateIndex++);
    if (isPrimary) {
      this.activeGate = spec;
    } else {
      this.nextGate = spec;
    }
  }

  _updateGatePositions(dt) {
    for (const gate of [this.activeGate, this.nextGate]) {
      if (!gate) continue;
      gate.pulse += dt * 3.2;
      if (gate.followPlanetIdx >= 0 && this.planets[gate.followPlanetIdx]) {
        const orb = this.planets[gate.followPlanetIdx];
        const spd = Math.hypot(orb.vx, orb.vy) || 1;
        gate.x = orb.x - (orb.vx / spd) * gate.wakeOffset;
        gate.y = orb.y - (orb.vy / spd) * gate.wakeOffset;
        gate.angle = Math.atan2(orb.vy, orb.vx);
      }
    }
  }

  addFloatingText(x, y, text, color = '#F3C77C') {
    this.floatingTexts.push({ x, y, text, color, life: 1.0 });
  }

  /**
   * Advance the entire game world by `dt` seconds. Returns audio/UI event objects.
   */
  update(dt, controls) {
    const events = [];
    this.totalTime += dt;
    this.screenShake = Math.max(0, this.screenShake - dt * 2.8);

    const subSteps = 4;
    const subDt = dt / subSteps;

    const effectiveControls =
      this.phase === 'title'
        ? this._computeAutopilotControls()
        : controls;

    let latestTel = this.telemetry;

    if (this.phase !== 'paused' && this.phase !== 'gameover') {
      for (let s = 0; s < subSteps; s++) {
        stepOrbitingPlanet(this.planets, subDt);

        if (this.phase === 'playing' || this.phase === 'title') {
          const stepCtrl =
            s === 0 || !effectiveControls.throttleDelta
              ? effectiveControls
              : { ...effectiveControls, throttleDelta: 0 };
          latestTel = stepPlane(this.plane, this.planets, stepCtrl, subDt, this.tuning);
        }
      }

      // Record trails & slipstream wake nodes for ALL orbiting planets (Vesper, Lyra, Nyx)
      for (let i = 0; i < this.planets.length; i++) {
        const orb = this.planets[i];
        if (orb.fixed) continue;
        const lastTr = orb.trail[orb.trail.length - 1];
        if (!lastTr || Math.hypot(orb.x - lastTr.x, orb.y - lastTr.y) > 0.025) {
          orb.trail.push({ x: orb.x, y: orb.y });
          if (orb.trail.length > orb.maxTrail) orb.trail.shift();
        }
        orb.wakeHistory.push({ x: orb.x, y: orb.y, vx: orb.vx, vy: orb.vy });
        if (orb.wakeHistory.length > (orb.isSmall ? 28 : 42)) orb.wakeHistory.shift();
      }

      this.telemetry = latestTel;
      this._updateGatePositions(dt);
      this._updateAirMotes(dt);
      this._updatePlaneTrailsAndParticles(dt, latestTel);

      if (this.phase === 'playing') {
        this._handleGameplayRules(dt, latestTel, events);
      }
    }

    // Update decaying effects & ripples
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.pow(0.25, dt);
      p.vy *= Math.pow(0.25, dt);
      p.life -= p.decay * dt;
      if (p.life <= 0) this.particles.splice(i, 1);
    }

    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const f = this.floatingTexts[i];
      f.y += dt * 0.22;
      f.life -= dt * 0.85;
      if (f.life <= 0) this.floatingTexts.splice(i, 1);
    }

    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const r = this.ripples[i];
      r.radius += dt * 2.4;
      r.amplitude *= Math.pow(0.22, dt);
      if (r.amplitude < 0.015) this.ripples.splice(i, 1);
    }

    // Update live 1.4s predicted flight trajectory
    if (this.tuning.showPredictor && (this.phase === 'playing' || this.phase === 'title')) {
      this.prediction = predictFlightPath(this.plane, this.planets, effectiveControls, this.tuning, 32, 0.042);
    } else {
      this.prediction = null;
    }

    return events;
  }

  /**
   * Gentle figure-8 autopilot during the Title attract screen so the plane visibly
   * banks and weaves through real 3-planet gravity before the player hits LAUNCH.
   */
  _computeAutopilotControls() {
    const p = this.plane;
    const t = this.totalTime * 0.55;
    const targetX = Math.sin(t) * 1.95;
    const targetY = Math.sin(t * 2) * 0.78;
    const desired = Math.atan2(targetY - p.y, targetX - p.x);
    let diff = desired - p.angle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;

    return {
      steer: Math.max(-0.85, Math.min(0.85, diff * 1.5)),
      throttleUp: false,
      airbrake: false,
      boost: false,
    };
  }

  _updateAirMotes(dt) {
    const density = this.tuning.airDensity;
    for (let i = 0; i < this.airMotes.length; i++) {
      const m = this.airMotes[i];
      const air = sampleAirfield(m.x, m.y, this.planets, density);
      m.vx += (air.wx - m.vx) * Math.min(1, dt * 4);
      m.vy += (air.wy - m.vy) * Math.min(1, dt * 4);
      m.x += m.vx * dt;
      m.y += m.vy * dt;

      if (m.x < -3.7) m.x += 7.4;
      if (m.x > 3.7) m.x -= 7.4;
      if (m.y < -2.3) m.y += 4.6;
      if (m.y > 2.3) m.y -= 4.6;
    }
  }

  _updatePlaneTrailsAndParticles(dt, tel) {
    const pl = this.plane;
    const cos = Math.cos(pl.angle);
    const sin = Math.sin(pl.angle);
    const span = 0.055;
    const tailOffset = -0.04;

    const lx = pl.x + cos * tailOffset - sin * span;
    const ly = pl.y + sin * tailOffset + cos * span;
    const rx = pl.x + cos * tailOffset + sin * span;
    const ry = pl.y + sin * tailOffset - cos * span;

    const highG = tel && (Math.abs(tel.alphaDeg) > 10 || tel.boostActive) && tel.airspeed > 0.6;
    const alphaCond = highG ? Math.min(0.85, (Math.abs(tel.alphaDeg) / 24) * 0.75 + (tel.boostActive ? 0.35 : 0)) : 0.14;

    pl.leftTrail.push({ x: lx, y: ly, a: alphaCond, stalled: Boolean(tel && tel.stalled) });
    pl.rightTrail.push({ x: rx, y: ry, a: alphaCond, stalled: Boolean(tel && tel.stalled) });
    if (pl.leftTrail.length > 52) pl.leftTrail.shift();
    if (pl.rightTrail.length > 52) pl.rightTrail.shift();

    // Exhaust plume particles
    if (tel && (pl.throttle > 0.25 || tel.boostActive)) {
      const rate = tel.boostActive ? 2 : 1;
      for (let k = 0; k < rate; k++) {
        if (this.particles.length > 260) break;
        const spread = (Math.random() - 0.5) * 0.24;
        const sp = tel.boostActive ? 1.45 : 0.65;
        this.particles.push({
          x: pl.x - cos * 0.055,
          y: pl.y - sin * 0.055,
          vx: pl.vx - (cos + spread * -sin) * sp,
          vy: pl.vy - (sin + spread * cos) * sp,
          size: tel.boostActive ? 2.4 : 1.5,
          color: tel.boostActive ? '#FFF1C8' : '#E2A862',
          life: 1,
          decay: tel.boostActive ? 3.8 : 2.9,
        });
      }
    }

    // Stall turbulent vortex puffs off wingtips
    if (tel && tel.stalled && Math.random() < 0.55 && this.particles.length < 260) {
      const side = Math.random() < 0.5 ? 1 : -1;
      this.particles.push({
        x: side > 0 ? lx : rx,
        y: side > 0 ? ly : ry,
        vx: (Math.random() - 0.5) * 0.32,
        vy: (Math.random() - 0.5) * 0.32,
        size: 2.2 + Math.random() * 1.4,
        color: '#E57A66',
        life: 0.9,
        decay: 2.1,
      });
    }
  }

  _handleGameplayRules(dt, tel, events) {
    const pl = this.plane;
    pl.invulnTimer = Math.max(0, pl.invulnTimer - dt);

    // Countdown timer in Arcade mode
    if (this.mode === 'arcade') {
      this.timeLeft = Math.max(0, this.timeLeft - dt);
      if (this.timeLeft <= 0) {
        this.phase = 'gameover';
        this.bestScore = Math.max(this.bestScore, Math.round(this.score));
        events.push({ kind: 'gameover', reason: 'TIME EXPIRED' });
        return;
      }
    }

    // Combo decay timer
    if (this.combo > 1) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.combo = 1;
      }
    }

    // 1. Check planet atmosphere GRAZE bonus & solid crust COLLISION
    let maxGraze = 0;
    for (let i = 0; i < this.planets.length; i++) {
      const p = this.planets[i];
      const dx = pl.x - p.x;
      const dy = pl.y - p.y;
      const dist = Math.hypot(dx, dy);

      // Solid surface impact
      if (dist < p.radius + 0.036) {
        if (pl.invulnTimer <= 0) {
          this.screenShake = 1.0;
          this.ripples.push({ x: pl.x, y: pl.y, radius: 0.06, amplitude: 1.35 });
          this._spawnCrashSparks(pl.x, pl.y, p.color);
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

          // Elastic bounce-out recovery with brief invulnerability
          const nx = dx / (dist || 1);
          const ny = dy / (dist || 1);
          pl.x = p.x + nx * (p.radius + 0.09);
          pl.y = p.y + ny * (p.radius + 0.09);
          pl.vx = nx * 1.15 + -ny * 0.45;
          pl.vy = ny * 1.15 + nx * 0.45;
          pl.angle = Math.atan2(pl.vy, pl.vx);
          pl.omega = 0;
          pl.invulnTimer = 1.8;
          this.addFloatingText(pl.x, pl.y, this.mode === 'arcade' ? 'HULL HIT!' : 'BOUNCE', '#E26D60');
        }
      } else if (dist < p.atmoRadius) {
        // Thrilling upper-atmosphere GRAZE! Recharges boost and awards score
        const prox = 1 - (dist - p.radius) / Math.max(0.05, p.atmoRadius - p.radius);
        maxGraze = Math.max(maxGraze, prox);
        pl.boost = Math.min(1, pl.boost + dt * 0.34 * prox);
        const pts = dt * 65 * prox * this.combo;
        this.score += pts;
        this.grazeScoreBuffer += pts;

        if (Math.random() < 0.45 && this.particles.length < 260) {
          this.particles.push({
            x: pl.x + (Math.random() - 0.5) * 0.05,
            y: pl.y + (Math.random() - 0.5) * 0.05,
            vx: -pl.vx * 0.3 + (Math.random() - 0.5) * 0.25,
            vy: -pl.vy * 0.3 + (Math.random() - 0.5) * 0.25,
            size: 1.7,
            color: p.atmoColor,
            life: 0.9,
            decay: 3.0,
          });
        }
      }
    }

    pl.grazeIntensity = maxGraze;
    if (this.grazeScoreBuffer >= 35) {
      this.addFloatingText(pl.x, pl.y + 0.12, `GRAZE +${Math.round(this.grazeScoreBuffer)}`, '#F4C97E');
      this.grazeScoreBuffer = 0;
      events.push({ kind: 'graze' });
    }

    // Wake ride bonus behind orbiting Planet C
    pl.inWake = Boolean(tel && tel.wakeStrength > 0.25);
    if (pl.inWake) {
      this.score += dt * 45 * this.combo;
      pl.boost = Math.min(1, pl.boost + dt * 0.22);
    }

    // 2. Check active Chrono-Gate capture!
    if (this.activeGate) {
      const g = this.activeGate;
      const dGate = Math.hypot(pl.x - g.x, pl.y - g.y);
      if (dGate < g.radius) {
        const speedBonus = tel ? Math.round(tel.airspeed * 60) : 0;
        const kindBonus = g.kind === 'chaser' ? 220 : g.kind === 'saddle' ? 180 : 140;
        const gained = (kindBonus + speedBonus) * this.combo;
        this.score += gained;
        this.bestScore = Math.max(this.bestScore, Math.round(this.score));
        this.gatesCleared += 1;
        this.combo = Math.min(8, this.combo + 1);
        this.comboTimer = 9.5;

        const timeBonus = Math.max(3.2, 6.2 - this.gatesCleared * 0.14);
        if (this.mode === 'arcade') {
          this.timeLeft = Math.min(90, this.timeLeft + timeBonus);
        }
        pl.boost = Math.min(1, pl.boost + 0.35);

        this.ripples.push({ x: g.x, y: g.y, radius: 0.08, amplitude: 0.9 });
        this._spawnGateSparks(g.x, g.y);
        const bonusLabel = this.mode === 'arcade' ? `+${gained}  +${timeBonus.toFixed(1)}s` : `+${gained}`;
        this.addFloatingText(g.x, g.y + 0.14, bonusLabel, '#7EC4B5');
        events.push({ kind: 'gate', combo: this.combo, gained });

        this.activeGate = this.nextGate;
        this._spawnNextGate(false);
      }
    }
  }

  _spawnGateSparks(x, y) {
    for (let k = 0; k < 22; k++) {
      if (this.particles.length > 260) break;
      const a = (k / 22) * Math.PI * 2 + Math.random() * 0.2;
      const sp = 0.45 + Math.random() * 0.85;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        size: 1.8,
        color: '#88D4C4',
        life: 1,
        decay: 2.0,
      });
    }
  }

  _spawnCrashSparks(x, y, col) {
    for (let k = 0; k < 34; k++) {
      if (this.particles.length > 280) break;
      const a = Math.random() * Math.PI * 2;
      const sp = 0.4 + Math.random() * 1.4;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        size: 2.1,
        color: k % 2 === 0 ? '#F4C97E' : col,
        life: 1,
        decay: 1.6,
      });
    }
  }
}
