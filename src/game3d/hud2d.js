import { v3, quat, mat4 } from './math3d.js';

/**
 * HiDPI 2D Projected Avionics HUD & 3D Elevation Mini-Radar overlaid atop the WebGL2 3D world.
 */
export class Aero3DHudOverlay {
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

  render(game, vp, cameraMode, isLight) {
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);
    if (!vp) return;

    const pl = game.plane;
    const tel = game.telemetry;

    // 1. Projected 3D Flight Path Marker (Velocity Vector) & Nose Boresight (Chase & Cockpit modes)
    if (game.phase === 'playing' && cameraMode !== 'tactical') {
      this._drawFlightReticles(ctx, pl, tel, vp, isLight);
    }

    // 2. Active 3D Chrono-Gate Target Reticle & Off-Screen Edge Compass
    if (game.activeGate && (game.phase === 'playing' || game.phase === 'title')) {
      this._drawGateTracker(ctx, game.activeGate, pl.pos, vp, isLight, game.phase === 'playing');
    }

    // 3. Projected 3D Force Vector Labels when Vectors are enabled
    if (game.tuning.showVectors && tel) {
      this._drawVectorLabels(ctx, pl, tel, vp, isLight);
    }

    // 4. Projected 3D Floating Score & Event Popups
    if (game.floatingTexts.length > 0) {
      this._drawFloatingTexts(ctx, game.floatingTexts, vp, isLight);
    }

    // 5. Compact 3D Equatorial + Elevation Mini-Radar (bottom-left on desktop/tablet)
    if (this.width >= 600 && game.phase !== 'title') {
      this._drawMiniRadar(ctx, game, isLight);
    }
  }

  _drawFlightReticles(ctx, pl, tel, vp, isLight) {
    const { forward } = quat.basis(pl.quat);
    const noseTarget = v3.add(pl.pos, v3.scale(forward, 10));
    const noseP = mat4.project(vp, noseTarget, this.width, this.height);

    const speed = v3.len(pl.vel);
    const velTarget = speed > 0.08 ? v3.add(pl.pos, v3.scale(pl.vel, 10 / speed)) : noseTarget;
    const velP = mat4.project(vp, velTarget, this.width, this.height);

    ctx.save();
    // Nose boresight watermark (-v-)
    if (noseP.inFront && noseP.visible) {
      ctx.strokeStyle = isLight ? 'rgba(42, 36, 30, 0.55)' : 'rgba(239, 235, 227, 0.5)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(noseP.x - 12, noseP.y);
      ctx.lineTo(noseP.x - 4, noseP.y);
      ctx.lineTo(noseP.x, noseP.y + 4);
      ctx.lineTo(noseP.x + 4, noseP.y);
      ctx.lineTo(noseP.x + 12, noseP.y);
      ctx.stroke();
    }

    // True 3D Flight Path Marker (—o—) showing actual trajectory through the air!
    if (velP.inFront && velP.visible) {
      const stalled = Boolean(tel && tel.stalled);
      const col = stalled
        ? (isLight ? '#B53A2E' : '#E26D60')
        : (isLight ? '#247868' : '#7EC4B5');
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(velP.x, velP.y, 5.5, 0, Math.PI * 2);
      ctx.moveTo(velP.x - 14, velP.y);
      ctx.lineTo(velP.x - 5.5, velP.y);
      ctx.moveTo(velP.x + 5.5, velP.y);
      ctx.lineTo(velP.x + 14, velP.y);
      ctx.moveTo(velP.x, velP.y - 5.5);
      ctx.lineTo(velP.x, velP.y - 10.5);
      ctx.stroke();

      // Delicate dotted AoA tether line when velocity diverges noticeably from nose
      if (noseP.inFront && noseP.visible && Math.hypot(velP.x - noseP.x, velP.y - noseP.y) > 8) {
        ctx.strokeStyle = stalled ? 'rgba(226, 109, 96, 0.45)' : 'rgba(126, 196, 181, 0.35)';
        ctx.setLineDash([2, 3]);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(noseP.x, noseP.y);
        ctx.lineTo(velP.x, velP.y);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
    ctx.restore();
  }

  _drawGateTracker(ctx, gate, planePos, vp, isLight, showEdgeCompass) {
    const p = mat4.project(vp, gate.pos, this.width, this.height);
    const dist = v3.dist(planePos, gate.pos);
    const distText = `${Math.round(dist * 100)}m`;
    const col =
      gate.kind === 'chaser'
        ? (isLight ? '#B65E22' : '#F3A76B')
        : gate.kind === 'saddle'
          ? (isLight ? '#8F5623' : '#E8BF76')
          : (isLight ? '#247868' : '#7EC4B5');
    const halo = isLight ? 'rgba(244, 240, 232, 0.9)' : 'rgba(11, 12, 15, 0.88)';

    ctx.save();
    ctx.font = '600 12px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const margin = 52;
    const onScreen =
      p.inFront &&
      p.x > margin &&
      p.x < this.width - margin &&
      p.y > 68 &&
      p.y < this.height - 86;

    if (onScreen) {
      const label = `${gate.label} · ${distText}`;
      const ly = Math.max(76, p.y - 34);
      ctx.lineWidth = 3.2;
      ctx.strokeStyle = halo;
      ctx.strokeText(label, p.x, ly);
      ctx.fillStyle = col;
      ctx.fillText(label, p.x, ly);
    } else if (showEdgeCompass) {
      // Point cleanly toward off-screen or behind-camera 3D gate
      let dx = p.x - this.width * 0.5;
      let dy = p.y - this.height * 0.5;
      if (!p.inFront) {
        dx = -dx;
        dy = -dy;
      }
      const ang = Math.atan2(dy, dx);
      const rx = this.width * 0.43;
      const ry = this.height * 0.36;
      const ex = this.width * 0.5 + Math.cos(ang) * rx;
      const ey = this.height * 0.5 + Math.sin(ang) * ry;

      ctx.save();
      ctx.translate(ex, ey);
      ctx.rotate(ang);
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(11, 0);
      ctx.lineTo(-7, -7);
      ctx.lineTo(-3, 0);
      ctx.lineTo(-7, 7);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      const lx = ex - Math.cos(ang) * 28;
      const ly = ey - Math.sin(ang) * 18;
      ctx.lineWidth = 3;
      ctx.strokeStyle = halo;
      ctx.strokeText(distText, lx, ly);
      ctx.fillStyle = col;
      ctx.fillText(distText, lx, ly);
    }
    ctx.restore();
  }

  _drawVectorLabels(ctx, pl, tel, vp, isLight) {
    const scaleVec = 0.22;
    const halo = isLight ? 'rgba(244, 240, 232, 0.9)' : 'rgba(11, 12, 15, 0.88)';
    const placed = [];

    const specs = [
      { vec: tel.lift, label: 'LIFT', col: isLight ? '#247868' : '#7EC4B5' },
      { vec: tel.drag, label: 'DRAG', col: isLight ? '#B53A2E' : '#E26D60' },
      { vec: tel.thrust, label: 'THRUST', col: isLight ? '#8F5623' : '#F4C97E' },
      { vec: tel.gravity, label: 'GRAV', col: isLight ? '#4A5568' : '#E0D9CC' },
    ];

    ctx.save();
    ctx.font = '600 12px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (const s of specs) {
      if (s.vec.mag < 0.06) continue;
      const len = Math.min(0.75, s.vec.mag * scaleVec);
      const tip = v3.add(pl.pos, v3.scale(s.vec, (len + 0.08) / s.vec.mag));
      const p = mat4.project(vp, tip, this.width, this.height);
      if (!p.inFront) continue;

      let lx = p.x;
      let ly = p.y;
      for (const prev of placed) {
        if (Math.abs(lx - prev.x) < 42 && Math.abs(ly - prev.y) < 15) {
          ly += ly >= prev.y ? 15 : -15;
        }
      }
      placed.push({ x: lx, y: ly });

      ctx.lineWidth = 3.2;
      ctx.strokeStyle = halo;
      ctx.strokeText(s.label, lx, ly);
      ctx.fillStyle = s.col;
      ctx.fillText(s.label, lx, ly);
    }
    ctx.restore();
  }

  _drawFloatingTexts(ctx, list, vp, isLight) {
    const halo = isLight ? 'rgba(244, 240, 232, 0.9)' : 'rgba(11, 12, 15, 0.88)';
    ctx.save();
    ctx.font = '600 13px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const f of list) {
      const p = mat4.project(vp, f.pos, this.width, this.height);
      if (!p.inFront) continue;
      ctx.globalAlpha = Math.max(0, Math.min(1, f.life));
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = halo;
      ctx.strokeText(f.text, p.x, p.y);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, p.x, p.y);
    }
    ctx.restore();
  }

  /**
   * Compact 3D Equatorial Radar (X-Z planform + vertical Y elevation stalks relative to aircraft).
   */
  _drawMiniRadar(ctx, game, isLight) {
    const r = 56;
    const cx = 18 + r;
    const cy = this.height - 18 - r;
    const worldSpan = 3.6;
    const toR = (wx, wz) => ({
      x: cx + (wx / worldSpan) * r,
      y: cy + (wz / worldSpan) * r,
    });

    ctx.save();
    // Radar disc backdrop
    ctx.fillStyle = isLight ? 'rgba(248, 244, 236, 0.82)' : 'rgba(14, 16, 21, 0.78)';
    ctx.strokeStyle = isLight ? 'rgba(54, 46, 36, 0.22)' : 'rgba(235, 224, 206, 0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Inner range ring + crosshairs
    ctx.strokeStyle = isLight ? 'rgba(54, 46, 36, 0.11)' : 'rgba(235, 224, 206, 0.08)';
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.52, 0, Math.PI * 2);
    ctx.moveTo(cx - r, cy); ctx.lineTo(cx + r, cy);
    ctx.moveTo(cx, cy - r); ctx.lineTo(cx, cy + r);
    ctx.stroke();

    // Dotted Figure-8 track
    if (game.figure8Track && game.figure8Track.length > 2) {
      ctx.strokeStyle = isLight ? 'rgba(130, 82, 54, 0.3)' : 'rgba(224, 179, 107, 0.22)';
      ctx.beginPath();
      for (let i = 0; i < game.figure8Track.length; i += 3) {
        const pt = toR(game.figure8Track[i].x, game.figure8Track[i].z);
        if (i === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      }
      ctx.stroke();
    }

    const plY = game.plane.pos.y;

    // 3 Planets with elevation stalks
    for (const p of game.planets) {
      const rp = toR(p.pos.x, p.pos.z);
      const dy = Math.max(-14, Math.min(14, (p.pos.y - plY) * 10));
      if (Math.abs(dy) > 1.5) {
        ctx.strokeStyle = p.hex;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(rp.x, rp.y);
        ctx.lineTo(rp.x, rp.y - dy);
        ctx.stroke();
      }
      ctx.fillStyle = p.hex;
      ctx.beginPath();
      ctx.arc(rp.x, rp.y - dy, p.fixed ? 4.5 : 3.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Active 3D Gate with elevation stalk
    if (game.activeGate) {
      const g = game.activeGate;
      const gp = toR(g.pos.x, g.pos.z);
      const dy = Math.max(-16, Math.min(16, (g.pos.y - plY) * 10));
      const gCol = isLight ? '#247868' : '#7EC4B5';
      ctx.strokeStyle = gCol;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(gp.x, gp.y);
      ctx.lineTo(gp.x, gp.y - dy);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(gp.x, gp.y - dy, 4.2, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Player heading chevron
    const pp = toR(game.plane.pos.x, game.plane.pos.z);
    const clampedD = Math.hypot(pp.x - cx, pp.y - cy);
    const px = clampedD > r - 6 ? cx + ((pp.x - cx) / clampedD) * (r - 6) : pp.x;
    const py = clampedD > r - 6 ? cy + ((pp.y - cy) / clampedD) * (r - 6) : pp.y;
    const { forward } = quat.basis(game.plane.quat);
    const yaw = Math.atan2(forward.z, forward.x);

    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(yaw);
    ctx.fillStyle = isLight ? '#1F1B17' : '#FAF6EE';
    ctx.beginPath();
    ctx.moveTo(6.5, 0);
    ctx.lineTo(-4.5, -4);
    ctx.lineTo(-2.5, 0);
    ctx.lineTo(-4.5, 4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Radar micro label cleanly above the disc perimeter
    ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = isLight ? 'rgba(65, 58, 50, 0.72)' : 'rgba(200, 192, 178, 0.65)';
    ctx.textAlign = 'center';
    ctx.fillText('3D RADAR', cx, cy - r - 8);
    ctx.restore();
  }
}
