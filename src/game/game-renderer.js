/**
 * HiDPI 2D Game World & Avionics Overlay Renderer for AERO-8.
 *
 * Renders ambient universal air motes, Figure-8 orbital guide, planet atmospheric
 * graze shells, slipstream eddies, chrono-gates, predicted aero+gravity trajectory,
 * swept-wing aerobatic aircraft with live elevator/airbrake surfaces, wingtip vortices,
 * and optional real-time Lift / Drag / Thrust / Gravity force vectors.
 */

function hexToRgb(hex) {
  const n = parseInt(hex.replace('#', ''), 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function rgba(hex, a) {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

export class AeroGameRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.width = 1;
    this.height = 1;
    this.dpr = 1;
  }

  resize(width, height, dpr) {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.dpr = Math.min(dpr, 2);
    const w = Math.floor(this.width * this.dpr);
    const h = Math.floor(this.height * this.dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
  }

  worldToScreen(wx, wy, camera) {
    const scale = this.height / (2 * camera.zoom);
    return {
      x: this.width * 0.5 + (wx - camera.x) * scale,
      y: this.height * 0.5 - (wy - camera.y) * scale,
      scale,
    };
  }

  render(game, camera, isLight) {
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);

    const scale = this.height / (2 * camera.zoom);

    // 1. Universal atmospheric air motes (shows air everywhere + moving slipstream!)
    this._drawAirMotes(ctx, game.airMotes, game.tuning.airDensity, camera, isLight);

    // 2. Subtle reference orbital tracks & moving planet wakes (Vesper Figure-8 + Lyra & Nyx halos)
    this._drawOrbitalGuides(ctx, game.orbitalTracks, game.planets, camera, isLight);

    // 3. Soft arena boundary ring
    this._drawArenaBoundary(ctx, camera, scale, isLight);

    // 4. Next & Active Chrono-Gates
    if (game.nextGate) {
      this._drawGate(ctx, game.nextGate, false, camera, scale, isLight, game.activeGate);
    }
    if (game.activeGate) {
      this._drawGate(ctx, game.activeGate, true, camera, scale, isLight, null);
    }

    // 5. Planets & atmospheric graze shells
    for (let i = 0; i < game.planets.length; i++) {
      this._drawPlanet(ctx, game.planets[i], camera, scale, isLight, game.totalTime);
    }

    // 6. Live aerodynamic + gravitational predicted path
    if (game.prediction && game.prediction.points.length > 1) {
      this._drawPrediction(ctx, game.prediction, camera, isLight);
    }

    // 7. Wingtip condensation trails & particles
    this._drawWingTrails(ctx, game.plane, camera, isLight);
    this._drawParticles(ctx, game.particles, camera, isLight);

    // 8. Zero-G Aerobatic Plane
    this._drawPlane(ctx, game.plane, game.telemetry, camera, scale, isLight, game.totalTime);

    // 9. Optional real-time physics force vectors (Lift / Drag / Thrust / Gravity)
    if (game.tuning.showVectors && game.telemetry) {
      this._drawForceVectors(ctx, game.plane, game.telemetry, camera, isLight);
    }

    // 10. Floating score & status popups
    this._drawFloatingTexts(ctx, game.floatingTexts, camera, isLight);

    // 11. Subtle off-screen gate compass chevron if active gate is near/outside viewport
    if (game.activeGate && game.phase === 'playing') {
      this._drawGateCompass(ctx, game.activeGate, camera, isLight);
    }
  }

  _drawAirMotes(ctx, motes, density, camera, isLight) {
    const densBoost = Math.min(1.6, 0.45 + density * 0.6);
    ctx.save();
    for (let i = 0; i < motes.length; i++) {
      const m = motes[i];
      const sp = this.worldToScreen(m.x, m.y, camera);
      if (sp.x < -10 || sp.x > this.width + 10 || sp.y < -10 || sp.y > this.height + 10) continue;

      const speed = Math.hypot(m.vx, m.vy);
      const alpha = Math.min(0.75, m.alpha * densBoost);
      ctx.strokeStyle = isLight ? `rgba(76, 66, 54, ${alpha * 0.75})` : `rgba(218, 210, 196, ${alpha})`;
      ctx.fillStyle = ctx.strokeStyle;

      if (speed > 0.09) {
        const len = Math.min(14, speed * 20);
        const ux = m.vx / speed;
        const uy = -m.vy / speed;
        ctx.lineWidth = Math.max(0.8, m.size * 0.75);
        ctx.beginPath();
        ctx.moveTo(sp.x - ux * len, sp.y - uy * len);
        ctx.lineTo(sp.x, sp.y);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, m.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  _drawOrbitalGuides(ctx, tracks, planets, camera, isLight) {
    ctx.save();
    // Delicate dotted reference tracks for Figure-8 and both small confocal halos
    if (tracks) {
      for (const t of tracks) {
        const pts = t.points;
        if (!pts || pts.length < 3) continue;
        ctx.strokeStyle = rgba(t.color, isLight ? (t.isSmall ? 0.24 : 0.28) : (t.isSmall ? 0.12 : 0.16));
        ctx.setLineDash(t.isSmall ? [2, 7] : [3, 7]);
        ctx.lineWidth = t.isSmall ? 0.95 : 1.15;
        ctx.beginPath();
        for (let i = 0; i < pts.length; i++) {
          const sp = this.worldToScreen(pts[i].x, pts[i].y, camera);
          if (i === 0) ctx.moveTo(sp.x, sp.y);
          else ctx.lineTo(sp.x, sp.y);
        }
        ctx.stroke();
      }
      ctx.setLineDash([]);
    }

    // Glowing luminous trails & slipstream wake bands behind every orbiting planet
    ctx.lineCap = 'round';
    for (let pIdx = 0; pIdx < planets.length; pIdx++) {
      const orbiter = planets[pIdx];
      if (orbiter.fixed) continue;

      if (orbiter.trail.length > 2) {
        const tr = orbiter.trail;
        const chunks = 8;
        const step = Math.max(1, Math.floor((tr.length - 1) / chunks));
        const maxW = orbiter.isSmall ? 2.2 : 3.2;
        for (let c = 0; c < chunks; c++) {
          const s0 = c * step;
          if (s0 >= tr.length - 1) break;
          const s1 = c === chunks - 1 ? tr.length - 1 : Math.min(tr.length - 1, (c + 1) * step);
          const f = (c + 1) / chunks;
          ctx.beginPath();
          for (let k = s0; k <= s1; k++) {
            const sp = this.worldToScreen(tr[k].x, tr[k].y, camera);
            if (k === s0) ctx.moveTo(sp.x, sp.y);
            else ctx.lineTo(sp.x, sp.y);
          }
          ctx.strokeStyle = rgba(orbiter.atmoColor, (isLight ? 0.34 : 0.42) * f * f);
          ctx.lineWidth = 0.8 + f * maxW;
          ctx.stroke();
        }
      }

      if (orbiter.wakeHistory && orbiter.wakeHistory.length > 6) {
        const wh = orbiter.wakeHistory;
        ctx.strokeStyle = rgba(orbiter.atmoColor, isLight ? 0.14 : 0.13);
        ctx.lineWidth = orbiter.isSmall ? 9 : 14;
        ctx.beginPath();
        const startIdx = Math.max(0, wh.length - (orbiter.isSmall ? 14 : 20));
        for (let i = startIdx; i < wh.length; i++) {
          const sp = this.worldToScreen(wh[i].x, wh[i].y, camera);
          if (i === startIdx) ctx.moveTo(sp.x, sp.y);
          else ctx.lineTo(sp.x, sp.y);
        }
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  _drawArenaBoundary(ctx, camera, scale, isLight) {
    const c = this.worldToScreen(0, 0, camera);
    const r = 3.55 * scale;
    ctx.save();
    ctx.strokeStyle = isLight ? 'rgba(92, 74, 56, 0.18)' : 'rgba(220, 192, 150, 0.12)';
    ctx.setLineDash([6, 10]);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  _drawPlanet(ctx, p, camera, scale, isLight, time) {
    const sp = this.worldToScreen(p.x, p.y, camera);
    const r = p.radius * scale;
    const ra = p.atmoRadius * scale;

    ctx.save();

    // 1. Thick atmospheric graze envelope
    const atmoGrad = ctx.createRadialGradient(sp.x, sp.y, r * 0.85, sp.x, sp.y, ra);
    atmoGrad.addColorStop(0, rgba(p.atmoColor, isLight ? 0.34 : 0.36));
    atmoGrad.addColorStop(0.55, rgba(p.atmoColor, isLight ? 0.14 : 0.14));
    atmoGrad.addColorStop(1, rgba(p.atmoColor, 0));
    ctx.fillStyle = atmoGrad;
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, ra, 0, Math.PI * 2);
    ctx.fill();

    // Delicate dashed atmospheric graze boundary
    ctx.strokeStyle = rgba(p.atmoColor, isLight ? 0.42 : 0.28);
    ctx.setLineDash([4, 6]);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, ra, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // 2. Planet body with rich architectural lighting
    const bodyGrad = ctx.createRadialGradient(sp.x - r * 0.32, sp.y - r * 0.32, r * 0.1, sp.x, sp.y, r * 1.05);
    bodyGrad.addColorStop(0, '#FFFDF8');
    bodyGrad.addColorStop(0.24, p.atmoColor);
    bodyGrad.addColorStop(0.66, p.color);
    bodyGrad.addColorStop(1, isLight ? 'rgba(42, 34, 28, 0.82)' : 'rgba(14, 14, 18, 0.92)');

    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, r, 0, Math.PI * 2);
    ctx.fill();

    // Crisp rim highlight
    ctx.strokeStyle = rgba(p.atmoColor, isLight ? 0.7 : 0.65);
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // 3. Visual distinction: Fixed anchor brackets vs Orbiting ring indicator
    if (p.fixed) {
      ctx.strokeStyle = isLight ? 'rgba(54, 46, 38, 0.42)' : 'rgba(242, 232, 214, 0.32)';
      ctx.lineWidth = 1.1;
      const tick = r + 5;
      for (let q = 0; q < 4; q++) {
        const a = q * (Math.PI / 2);
        ctx.beginPath();
        ctx.moveTo(sp.x + Math.cos(a) * (tick - 3), sp.y + Math.sin(a) * (tick - 3));
        ctx.lineTo(sp.x + Math.cos(a) * (tick + 3), sp.y + Math.sin(a) * (tick + 3));
        ctx.stroke();
      }
    } else {
      // Orbiting planet subtle velocity ring pulse
      ctx.strokeStyle = rgba(p.atmoColor, 0.5);
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, r + 4 + Math.sin(time * 4) * 1.5, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }

  _drawGate(ctx, gate, isActive, camera, scale, isLight, prevGate) {
    const sp = this.worldToScreen(gate.x, gate.y, camera);
    const r = gate.radius * scale;

    ctx.save();

    // Subtle leading line from active gate to next preview gate
    if (!isActive && prevGate) {
      const psp = this.worldToScreen(prevGate.x, prevGate.y, camera);
      ctx.strokeStyle = isLight ? 'rgba(36, 120, 104, 0.16)' : 'rgba(126, 196, 181, 0.14)';
      ctx.setLineDash([4, 8]);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(psp.x, psp.y);
      ctx.lineTo(sp.x, sp.y);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    const color = gate.kind === 'chaser'
      ? (isLight ? '#B65E22' : '#F3A76B')
      : gate.kind === 'saddle'
        ? (isLight ? '#8F5623' : '#E8BF76')
        : (isLight ? '#247868' : '#7EC4B5');

    if (isActive) {
      const pulse = 1 + Math.sin(gate.pulse) * 0.055;

      // Soft aperture aura
      const aura = ctx.createRadialGradient(sp.x, sp.y, r * 0.65, sp.x, sp.y, r * 1.35);
      aura.addColorStop(0, rgba(color, 0));
      aura.addColorStop(0.75, rgba(color, 0.18));
      aura.addColorStop(1, rgba(color, 0));
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, r * 1.35, 0, Math.PI * 2);
      ctx.fill();

      // Rotating segmented precision brass/sage ring
      ctx.translate(sp.x, sp.y);
      ctx.rotate(gate.pulse * 0.25);
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.2;
      for (let q = 0; q < 4; q++) {
        const a0 = q * (Math.PI / 2) + 0.18;
        const a1 = a0 + 1.18;
        ctx.beginPath();
        ctx.arc(0, 0, r * pulse, a0, a1);
        ctx.stroke();
      }

      // Inner alignment ring
      ctx.strokeStyle = rgba(color, 0.45);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.78, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

      // Gate label
      ctx.font = '600 12px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.lineWidth = 3;
      ctx.strokeStyle = isLight ? 'rgba(244, 240, 232, 0.9)' : 'rgba(11, 12, 15, 0.88)';
      ctx.strokeText(gate.label, sp.x, sp.y - r - 8);
      ctx.fillStyle = color;
      ctx.fillText(gate.label, sp.x, sp.y - r - 8);
    } else {
      // Dim preview of upcoming gate
      ctx.strokeStyle = rgba(color, 0.34);
      ctx.setLineDash([4, 5]);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, r * 0.82, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.restore();
  }

  _drawPrediction(ctx, prediction, camera, isLight) {
    const pts = prediction.points;
    ctx.save();
    ctx.setLineDash([4, 6]);
    ctx.lineWidth = 1.4;
    const baseCol = prediction.danger
      ? (isLight ? '#B53A2E' : '#E26D60')
      : (isLight ? '#7A5424' : '#E2BA78');

    const chunks = 6;
    const step = Math.max(1, Math.floor((pts.length - 1) / chunks));
    for (let c = 0; c < chunks; c++) {
      const s0 = c * step;
      if (s0 >= pts.length - 1) break;
      const s1 = c === chunks - 1 ? pts.length - 1 : Math.min(pts.length - 1, (c + 1) * step);
      ctx.globalAlpha = (1 - c / chunks) * 0.56;
      ctx.strokeStyle = baseCol;
      ctx.beginPath();
      for (let i = s0; i <= s1; i++) {
        const sp = this.worldToScreen(pts[i].x, pts[i].y, camera);
        if (i === s0) ctx.moveTo(sp.x, sp.y);
        else ctx.lineTo(sp.x, sp.y);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawWingTrails(ctx, plane, camera, isLight) {
    const drawRibbon = (trail) => {
      if (trail.length < 2) return;
      for (let i = 1; i < trail.length; i++) {
        const prev = trail[i - 1];
        const cur = trail[i];
        const frac = i / trail.length;
        const alpha = cur.a * frac * frac * (isLight ? 0.72 : 0.78);
        if (alpha < 0.02) continue;
        const p0 = this.worldToScreen(prev.x, prev.y, camera);
        const p1 = this.worldToScreen(cur.x, cur.y, camera);
        ctx.strokeStyle = cur.stalled
          ? (isLight ? `rgba(181, 58, 46, ${alpha})` : `rgba(226, 109, 96, ${alpha})`)
          : (isLight ? `rgba(60, 52, 42, ${alpha * 0.7})` : `rgba(244, 236, 222, ${alpha})`);
        ctx.lineWidth = 0.8 + frac * 1.4;
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();
      }
    };
    ctx.save();
    ctx.lineCap = 'round';
    drawRibbon(plane.leftTrail);
    drawRibbon(plane.rightTrail);
    ctx.restore();
  }

  _drawParticles(ctx, particles, camera, isLight) {
    ctx.save();
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      const sp = this.worldToScreen(p.x, p.y, camera);
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life)) * (isLight ? 0.82 : 0.9);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, p.size * (0.4 + 0.6 * p.life), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawPlane(ctx, plane, tel, camera, scale, isLight, time) {
    const sp = this.worldToScreen(plane.x, plane.y, camera);
    // Keep crisp readable aircraft silhouette across zoom ranges
    const sz = Math.max(13, Math.min(20, 0.072 * scale));

    ctx.save();
    ctx.translate(sp.x, sp.y);
    // Canvas y points downward, world y points upward -> rotate by -plane.angle
    ctx.rotate(-plane.angle);

    // Invulnerability blink after crash recovery
    if (plane.invulnTimer > 0 && Math.floor(time * 14) % 2 === 0) {
      ctx.globalAlpha = 0.45;
    }

    // 1. Atmospheric graze / re-entry nose bow shock glow!
    if (plane.grazeIntensity > 0.08) {
      const g = plane.grazeIntensity;
      ctx.strokeStyle = `rgba(248, 198, 118, ${g * 0.85})`;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(sz * 0.25, 0, sz * 1.05, -0.85, 0.85);
      ctx.stroke();
    }

    // 2. Engine / Afterburner exhaust flame cone
    const boost = Boolean(tel && tel.boostActive);
    const flameLen = sz * (0.35 + plane.throttle * 0.55 + (boost ? 0.95 : 0)) * (0.9 + Math.sin(time * 48) * 0.12);
    if (plane.throttle > 0.1 || boost) {
      const fg = ctx.createLinearGradient(-sz * 0.65, 0, -sz * 0.65 - flameLen, 0);
      if (boost) {
        fg.addColorStop(0, '#FFFDF5');
        fg.addColorStop(0.45, '#F6C672');
        fg.addColorStop(1, 'rgba(229, 120, 74, 0)');
      } else {
        fg.addColorStop(0, 'rgba(245, 206, 130, 0.9)');
        fg.addColorStop(1, 'rgba(226, 138, 72, 0)');
      }
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.moveTo(-sz * 0.64, -sz * 0.17);
      ctx.lineTo(-sz * 0.64 - flameLen, 0);
      ctx.lineTo(-sz * 0.64, sz * 0.17);
      ctx.closePath();
      ctx.fill();
    }

    // 3. Swept acrobatic wings
    const wingFill = isLight ? '#2B2621' : '#EDE8DF';
    const wingShadow = isLight ? '#483F37' : '#BFB7AA';
    const trimAccent = tel && tel.stalled ? '#E26D60' : '#E0B36B';

    // Port & Starboard main swept wings
    ctx.fillStyle = wingFill;
    ctx.beginPath();
    ctx.moveTo(sz * 0.42, 0);
    ctx.lineTo(-sz * 0.28, -sz * 0.98);
    ctx.lineTo(-sz * 0.52, -sz * 0.9);
    ctx.lineTo(-sz * 0.35, -sz * 0.16);
    ctx.lineTo(-sz * 0.35, sz * 0.16);
    ctx.lineTo(-sz * 0.52, sz * 0.9);
    ctx.lineTo(-sz * 0.28, sz * 0.98);
    ctx.closePath();
    ctx.fill();

    // Subtle wing leading-edge bronze accent stripe
    ctx.strokeStyle = trimAccent;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(sz * 0.32, -sz * 0.08);
    ctx.lineTo(-sz * 0.28, -sz * 0.95);
    ctx.moveTo(sz * 0.32, sz * 0.08);
    ctx.lineTo(-sz * 0.28, sz * 0.95);
    ctx.stroke();

    // Deployable wing airbrake flaps (visibly open when holding S / Down)
    if (plane.airbrakeDeploy > 0.06) {
      const open = plane.airbrakeDeploy * sz * 0.28;
      ctx.strokeStyle = '#E26D60';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-sz * 0.38, -sz * 0.38);
      ctx.lineTo(-sz * 0.38 - open * 0.6, -sz * 0.38 - open);
      ctx.moveTo(-sz * 0.38, sz * 0.38);
      ctx.lineTo(-sz * 0.38 - open * 0.6, sz * 0.38 + open);
      ctx.stroke();
    }

    // 4. Tailplane + live deflecting elevator control surface!
    ctx.fillStyle = wingShadow;
    ctx.beginPath();
    ctx.moveTo(-sz * 0.44, 0);
    ctx.lineTo(-sz * 0.78, -sz * 0.42);
    ctx.lineTo(-sz * 0.88, -sz * 0.36);
    ctx.lineTo(-sz * 0.74, 0);
    ctx.lineTo(-sz * 0.88, sz * 0.36);
    ctx.lineTo(-sz * 0.78, sz * 0.42);
    ctx.closePath();
    ctx.fill();

    // Moving elevator tab deflecting opposite to steer angle
    ctx.save();
    ctx.translate(-sz * 0.78, 0);
    ctx.rotate(plane.elevatorDeflect * 0.52);
    ctx.strokeStyle = trimAccent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-sz * 0.26, 0);
    ctx.stroke();
    ctx.restore();

    // 5. Sleek needle fuselage & canopy glass
    ctx.fillStyle = isLight ? '#1E1A16' : '#FAF6EE';
    ctx.beginPath();
    ctx.moveTo(sz * 1.02, 0);
    ctx.quadraticCurveTo(sz * 0.45, -sz * 0.21, -sz * 0.66, -sz * 0.14);
    ctx.lineTo(-sz * 0.76, 0);
    ctx.lineTo(-sz * 0.66, sz * 0.14);
    ctx.quadraticCurveTo(sz * 0.45, sz * 0.21, sz * 1.02, 0);
    ctx.closePath();
    ctx.fill();

    // Cockpit canopy glint
    ctx.fillStyle = isLight ? '#7BB2C7' : '#2C3D4A';
    ctx.beginPath();
    ctx.ellipse(sz * 0.28, 0, sz * 0.26, sz * 0.09, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  _drawForceVectors(ctx, plane, tel, camera, isLight) {
    const sp = this.worldToScreen(plane.x, plane.y, camera);
    const vecScale = 24;
    const placedLabels = [];
    const halo = isLight ? 'rgba(244, 240, 232, 0.9)' : 'rgba(11, 12, 15, 0.88)';

    const drawVec = (fx, fy, color, label) => {
      const mag = Math.hypot(fx, fy);
      if (mag < 0.06) return;
      const len = Math.min(92, mag * vecScale);
      const ux = fx / mag;
      const uy = -fy / mag; // screen y inverted
      const tx = sp.x + ux * len;
      const ty = sp.y + uy * len;

      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(sp.x, sp.y);
      ctx.lineTo(tx, ty);
      ctx.stroke();

      const a = Math.atan2(ty - sp.y, tx - sp.x);
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(tx - 7 * Math.cos(a - 0.4), ty - 7 * Math.sin(a - 0.4));
      ctx.lineTo(tx - 7 * Math.cos(a + 0.4), ty - 7 * Math.sin(a + 0.4));
      ctx.closePath();
      ctx.fill();

      let lx = tx + ux * 14;
      let ly = ty + uy * 14;
      for (const prev of placedLabels) {
        if (Math.abs(lx - prev.x) < 42 && Math.abs(ly - prev.y) < 15) {
          ly += ly >= prev.y ? 15 : -15;
        }
      }
      placedLabels.push({ x: lx, y: ly });

      ctx.font = '600 12px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.lineWidth = 3.2;
      ctx.strokeStyle = halo;
      ctx.strokeText(label, lx, ly);
      ctx.fillStyle = color;
      ctx.fillText(label, lx, ly);
    };

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    drawVec(tel.lift.x, tel.lift.y, isLight ? '#247868' : '#7EC4B5', 'LIFT');
    drawVec(tel.drag.x, tel.drag.y, isLight ? '#B53A2E' : '#E26D60', 'DRAG');
    drawVec(tel.thrust.x, tel.thrust.y, isLight ? '#8F5623' : '#F4C97E', 'THRUST');
    drawVec(tel.gravity.x, tel.gravity.y, isLight ? '#4A5568' : '#D9D2C5', 'GRAV');
    ctx.restore();
  }

  _drawFloatingTexts(ctx, list, camera, isLight) {
    if (!list.length) return;
    ctx.save();
    ctx.font = '600 13px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const halo = isLight ? 'rgba(244, 240, 232, 0.9)' : 'rgba(11, 12, 15, 0.85)';

    for (let i = 0; i < list.length; i++) {
      const f = list[i];
      const sp = this.worldToScreen(f.x, f.y, camera);
      ctx.globalAlpha = Math.max(0, Math.min(1, f.life));
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = halo;
      ctx.strokeText(f.text, sp.x, sp.y);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, sp.x, sp.y);
    }
    ctx.restore();
  }

  _drawGateCompass(ctx, gate, camera, isLight) {
    const sp = this.worldToScreen(gate.x, gate.y, camera);
    const pad = 44;
    if (sp.x >= pad && sp.x <= this.width - pad && sp.y >= pad && sp.y <= this.height - pad) return;

    const cx = this.width * 0.5;
    const cy = this.height * 0.5;
    const ang = Math.atan2(sp.y - cy, sp.x - cx);
    const ix = Math.max(pad, Math.min(this.width - pad, cx + Math.cos(ang) * (this.width * 0.44)));
    const iy = Math.max(pad + 20, Math.min(this.height - pad - 40, cy + Math.sin(ang) * (this.height * 0.42)));

    ctx.save();
    ctx.translate(ix, iy);
    ctx.rotate(ang);
    ctx.fillStyle = isLight ? '#247868' : '#7EC4B5';
    ctx.beginPath();
    ctx.moveTo(10, 0);
    ctx.lineTo(-6, -6);
    ctx.lineTo(-3, 0);
    ctx.lineTo(-6, 6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}
