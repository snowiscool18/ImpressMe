/**
 * HiDPI 2D Celestial & Scientific Annotation Overlay Renderer.
 *
 * Renders velocity-tapered orbital ribbons, ring/debris particles, blackbody stars,
 * sunlit planets, relativistic singularities, exact Lagrange points (L1-L5),
 * barycenter reticle, and real-time slingshot trajectory predictions.
 */

function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  const num = parseInt(clean, 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

function rgba(hex, alpha) {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * In archival light mode, shift very pale stellar pastels slightly richer so they
 * keep crisp editorial contrast against warm parchment.
 */
function inkColor(hex, isLight) {
  if (!isLight) return hex;
  const { r, g, b } = hexToRgb(hex);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  if (lum > 0.62) {
    const f = 0.56;
    const nr = Math.round(r * f);
    const ng = Math.round(g * f);
    const nb = Math.round(b * f);
    return `rgb(${nr}, ${ng}, ${nb})`;
  }
  return hex;
}

export class CelestialOverlayRenderer {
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
    const dx = wx - camera.x;
    const dy = wy - camera.y;
    const ca = Math.cos(-camera.rotAngle);
    const sa = Math.sin(-camera.rotAngle);
    const rx = dx * ca - dy * sa;
    const ry = dx * sa + dy * ca;
    const scale = this.height / (2 * camera.zoom);
    return {
      x: this.width * 0.5 + rx * scale,
      y: this.height * 0.5 - ry * scale,
      scale,
    };
  }

  screenToWorld(sx, sy, camera) {
    const scale = this.height / (2 * camera.zoom);
    const rx = (sx - this.width * 0.5) / scale;
    const ry = -(sy - this.height * 0.5) / scale;
    const ca = Math.cos(camera.rotAngle);
    const sa = Math.sin(camera.rotAngle);
    return {
      x: camera.x + (rx * ca - ry * sa),
      y: camera.y + (rx * sa + ry * ca),
    };
  }

  render(state) {
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);

    const {
      bodies,
      particles,
      camera,
      barycenter,
      lagrange,
      showTrails,
      showLagrange,
      selectedId,
      launchPreview,
      isLight,
      time,
      coRotate,
      eventsFlash,
    } = state;

    const scale = this.height / (2 * camera.zoom);

    // 1. Barycenter precision crosshair
    if (barycenter && bodies.length > 1) {
      this._drawBarycenter(ctx, barycenter, camera, isLight);
    }

    // 2. Ring / Trojan / Roche debris particles
    if (particles && particles.length > 0) {
      this._drawParticles(ctx, particles, camera, isLight);
    }

    // 3. Lagrange points & equilateral reference geometry (crisp over Trojan swarms)
    if (showLagrange && lagrange) {
      this._drawLagrange(ctx, lagrange, bodies, camera, isLight);
    }

    // 4. Orbital wake ribbons
    if (showTrails) {
      this._drawTrails(ctx, bodies, camera, isLight, coRotate);
    }

    // 5. Real-time slingshot predictive trajectory
    if (launchPreview) {
      this._drawLaunchPreview(ctx, launchPreview, camera, isLight, scale);
    }

    // 6. Merger & Roche shock flash rings
    if (eventsFlash && eventsFlash.length > 0) {
      this._drawEventFlashes(ctx, eventsFlash, camera, scale);
    }

    // 7. Celestial bodies (sorted so lighter bodies appear cleanly over large coronas)
    const primaryStar = bodies.find((b) => b.isStar) || bodies[0] || null;
    for (let i = 0; i < bodies.length; i++) {
      this._drawBody(ctx, bodies[i], primaryStar, camera, scale, isLight, time, bodies[i].id === selectedId);
    }
  }

  _drawBarycenter(ctx, barycenter, camera, isLight) {
    const p = this.worldToScreen(barycenter.x, barycenter.y, camera);
    if (p.x < -20 || p.x > this.width + 20 || p.y < -20 || p.y > this.height + 20) return;

    ctx.save();
    ctx.strokeStyle = isLight ? 'rgba(65, 58, 50, 0.38)' : 'rgba(215, 202, 182, 0.32)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 4.5, 0, Math.PI * 2);
    ctx.moveTo(p.x - 9, p.y);
    ctx.lineTo(p.x + 9, p.y);
    ctx.moveTo(p.x, p.y - 9);
    ctx.lineTo(p.x, p.y + 9);
    ctx.stroke();
    ctx.restore();
  }

  _drawLagrange(ctx, lagrange, bodies, camera, isLight) {
    const p1 = bodies.find((b) => b.id === lagrange.primaryIds[0]);
    const p2 = bodies.find((b) => b.id === lagrange.primaryIds[1]);
    if (!p1 || !p2) return;

    const s1 = this.worldToScreen(p1.x, p1.y, camera);
    const s2 = this.worldToScreen(p2.x, p2.y, camera);
    const l4 = this.worldToScreen(lagrange.points[3].x, lagrange.points[3].y, camera);
    const l5 = this.worldToScreen(lagrange.points[4].x, lagrange.points[4].y, camera);

    ctx.save();
    // Delicate equilateral geometry lines connecting M1, M2, L4, L5
    ctx.strokeStyle = isLight ? 'rgba(130, 82, 48, 0.22)' : 'rgba(220, 178, 120, 0.16)';
    ctx.setLineDash([3, 5]);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(s1.x, s1.y);
    ctx.lineTo(l4.x, l4.y);
    ctx.lineTo(s2.x, s2.y);
    ctx.lineTo(l5.x, l5.y);
    ctx.closePath();
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.font = '600 12px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textBaseline = 'middle';
    const halo = isLight ? 'rgba(244, 240, 232, 0.85)' : 'rgba(11, 12, 15, 0.85)';

    for (const pt of lagrange.points) {
      const sp = this.worldToScreen(pt.x, pt.y, camera);
      if (sp.x < -30 || sp.x > this.width + 30 || sp.y < -30 || sp.y > this.height + 30) continue;

      if (pt.stable) {
        // Stable equilateral diamond marker (L4 / L5)
        ctx.strokeStyle = isLight ? 'rgba(26, 118, 102, 0.92)' : 'rgba(126, 206, 190, 0.92)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(sp.x, sp.y - 6);
        ctx.lineTo(sp.x + 6, sp.y);
        ctx.lineTo(sp.x, sp.y + 6);
        ctx.lineTo(sp.x - 6, sp.y);
        ctx.closePath();
        ctx.stroke();
        ctx.fillStyle = isLight ? 'rgba(24, 112, 96, 0.96)' : 'rgba(156, 228, 214, 0.96)';
      } else {
        // Unstable collinear saddle crosshair (L1 / L2 / L3)
        ctx.strokeStyle = isLight ? 'rgba(140, 84, 52, 0.72)' : 'rgba(222, 182, 128, 0.72)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(sp.x - 4.5, sp.y - 4.5);
        ctx.lineTo(sp.x + 4.5, sp.y + 4.5);
        ctx.moveTo(sp.x + 4.5, sp.y - 4.5);
        ctx.lineTo(sp.x - 4.5, sp.y + 4.5);
        ctx.stroke();
        ctx.fillStyle = isLight ? 'rgba(116, 72, 46, 0.9)' : 'rgba(226, 192, 146, 0.9)';
      }

      const tx = sp.x + 10;
      const ty = sp.y;
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = halo;
      ctx.strokeText(pt.label, tx, ty);
      ctx.fillText(pt.label, tx, ty);
    }
    ctx.restore();
  }

  _drawParticles(ctx, particles, camera, isLight) {
    const scale = this.height / (2 * camera.zoom);
    const ca = Math.cos(-camera.rotAngle);
    const sa = Math.sin(-camera.rotAngle);
    const hw = this.width * 0.5;
    const hh = this.height * 0.5;

    ctx.save();
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      const dx = p.x - camera.x;
      const dy = p.y - camera.y;
      const sx = hw + (dx * ca - dy * sa) * scale;
      const sy = hh - (dx * sa + dy * ca) * scale;
      if (sx < -6 || sx > this.width + 6 || sy < -6 || sy > this.height + 6) continue;

      const alpha = p.alpha * Math.max(0, Math.min(1, p.life));
      if (alpha < 0.02) continue;

      ctx.globalAlpha = isLight ? Math.min(0.95, alpha * 1.1) : alpha;
      ctx.fillStyle = inkColor(p.color, isLight);
      const r = p.size;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawTrails(ctx, bodies, camera, isLight, coRotate) {
    const scale = this.height / (2 * camera.zoom);
    const hw = this.width * 0.5;
    const hh = this.height * 0.5;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (let bIdx = 0; bIdx < bodies.length; bIdx++) {
      const b = bodies[bIdx];
      const trail = b.trail;
      const len = trail.length;
      if (len < 2) continue;

      const baseColor = inkColor(b.color, isLight);
      const isTracer = Boolean(b.tracerTag);
      const maxWidth = isTracer ? 2.4 : b.isStar || b.isCompact ? 2.1 : 1.65;

      // Batch trail into 10 smooth fade-graded segments for crisp 60fps performance
      const chunks = 10;
      const chunkSize = Math.max(1, Math.floor((len - 1) / chunks));

      for (let c = 0; c < chunks; c++) {
        const start = c * chunkSize;
        if (start >= len - 1) break;
        const end = c === chunks - 1 ? len - 1 : Math.min(len - 1, (c + 1) * chunkSize);
        const frac = (c + 1) / chunks;
        const alpha = (isLight ? 0.68 : 0.72) * frac * frac;

        ctx.beginPath();
        for (let k = start; k <= end; k++) {
          const pt = trail[k];
          // In co-rotating mode, project each historical point using the angle it was recorded at
          // relative to the barycenter so tadpole/epicycle trails draw accurately!
          let wx = pt.x;
          let wy = pt.y;
          let ang = -camera.rotAngle;
          if (coRotate && pt.rotAngle !== undefined) {
            ang = -pt.rotAngle;
            wx = pt.x - pt.bx + camera.x;
            wy = pt.y - pt.by + camera.y;
          }
          const dx = wx - camera.x;
          const dy = wy - camera.y;
          const ca = Math.cos(ang);
          const sa = Math.sin(ang);
          const sx = hw + (dx * ca - dy * sa) * scale;
          const sy = hh - (dx * sa + dy * ca) * scale;
          if (k === start) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        }

        ctx.strokeStyle = baseColor;
        ctx.globalAlpha = alpha;
        ctx.lineWidth = Math.max(0.65, maxWidth * (0.35 + 0.65 * frac));
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  _drawBody(ctx, body, primaryStar, camera, scale, isLight, time, isSelected) {
    const sp = this.worldToScreen(body.x, body.y, camera);
    const r = Math.max(body.tracerTag ? 4.2 : 3.6, body.radius * scale);
    if (sp.x < -r * 5 - 30 || sp.x > this.width + r * 5 + 30 || sp.y < -r * 5 - 30 || sp.y > this.height + r * 5 + 30) {
      return;
    }

    ctx.save();

    // Periapsis harmonic pulse ring
    if (body.periapsisFlash > 0.01) {
      const f = body.periapsisFlash;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, r + (1 - f) * Math.max(24, r * 2.6), 0, Math.PI * 2);
      ctx.strokeStyle = inkColor(body.color, isLight);
      ctx.globalAlpha = f * 0.62;
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    if (body.isCompact) {
      // Relativistic Black Hole / Singularity: warm photon ring + obsidian event horizon
      const coronaR = r * 3.4;
      const glow = ctx.createRadialGradient(sp.x, sp.y, r * 0.85, sp.x, sp.y, coronaR);
      if (isLight) {
        glow.addColorStop(0, 'rgba(182, 114, 52, 0.45)');
        glow.addColorStop(0.35, 'rgba(164, 96, 44, 0.16)');
        glow.addColorStop(1, 'rgba(164, 96, 44, 0)');
      } else {
        glow.addColorStop(0, 'rgba(255, 232, 186, 0.72)');
        glow.addColorStop(0.24, 'rgba(232, 162, 88, 0.28)');
        glow.addColorStop(0.55, 'rgba(196, 112, 56, 0.08)');
        glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      }
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, coronaR, 0, Math.PI * 2);
      ctx.fill();

      // Event horizon shadow
      ctx.fillStyle = '#050507';
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, r * 0.96, 0, Math.PI * 2);
      ctx.fill();

      // Razor-sharp photon sphere ring
      ctx.strokeStyle = isLight ? '#9A5B2A' : '#FFF1D2';
      ctx.lineWidth = Math.max(1.3, r * 0.11);
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, r * 1.04, 0, Math.PI * 2);
      ctx.stroke();
    } else if (body.isStar) {
      // Luminous Blackbody Star: soft multi-tier corona + limb darkening photosphere
      const coronaR = r * (isLight ? 2.4 : 4.2);
      const glow = ctx.createRadialGradient(sp.x, sp.y, r * 0.4, sp.x, sp.y, coronaR);
      if (isLight) {
        glow.addColorStop(0, rgba(body.color, 0.45));
        glow.addColorStop(0.45, rgba(body.color, 0.16));
        glow.addColorStop(1, rgba(body.color, 0));
      } else {
        glow.addColorStop(0, rgba(body.color, 0.56));
        glow.addColorStop(0.28, rgba(body.color, 0.22));
        glow.addColorStop(0.62, rgba(body.color, 0.06));
        glow.addColorStop(1, rgba(body.color, 0));
      }
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, coronaR, 0, Math.PI * 2);
      ctx.fill();

      // Limb-darkened stellar photosphere
      const core = ctx.createRadialGradient(sp.x - r * 0.18, sp.y - r * 0.18, r * 0.08, sp.x, sp.y, r);
      core.addColorStop(0, isLight ? '#FFFDF7' : '#FFFDF8');
      core.addColorStop(0.55, body.color);
      core.addColorStop(1, inkColor(body.color, true));
      ctx.fillStyle = core;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, r, 0, Math.PI * 2);
      ctx.fill();

      if (isLight) {
        ctx.strokeStyle = 'rgba(72, 48, 28, 0.35)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    } else {
      // Planet / Gas Giant / Probe with directional illumination from primary star
      let lx = -0.5;
      let ly = -0.5;
      if (primaryStar && primaryStar.id !== body.id) {
        const starSp = this.worldToScreen(primaryStar.x, primaryStar.y, camera);
        const dx = starSp.x - sp.x;
        const dy = starSp.y - sp.y;
        const d = Math.hypot(dx, dy) || 1;
        lx = dx / d;
        ly = dy / d;
      }

      const bodyColor = inkColor(body.color, isLight);
      const grad = ctx.createRadialGradient(
        sp.x + lx * r * 0.38,
        sp.y + ly * r * 0.38,
        r * 0.08,
        sp.x,
        sp.y,
        r * 1.06
      );
      grad.addColorStop(0, '#FFFFFF');
      grad.addColorStop(0.28, bodyColor);
      grad.addColorStop(1, isLight ? 'rgba(34, 30, 26, 0.82)' : 'rgba(10, 12, 16, 0.92)');

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, r, 0, Math.PI * 2);
      ctx.fill();

      // Crisp specular rim on illuminated edge
      ctx.strokeStyle = rgba(body.color, isLight ? 0.55 : 0.42);
      ctx.lineWidth = 0.9;
      ctx.stroke();

      // Subtle tracer label for Chaos Twin probes
      if (body.tracerTag) {
        ctx.font = '600 12px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.fillStyle = bodyColor;
        ctx.fillText(body.tracerTag === 'alpha' ? 'α' : 'β', sp.x + r + 5, sp.y - r - 2);
      }
    }

    // Selected body horological precision reticle
    if (isSelected) {
      const rr = r + 9;
      ctx.save();
      ctx.translate(sp.x, sp.y);
      ctx.rotate(time * 0.35);
      ctx.strokeStyle = isLight ? 'rgba(42, 36, 30, 0.78)' : 'rgba(244, 206, 138, 0.85)';
      ctx.lineWidth = 1.25;
      for (let q = 0; q < 4; q++) {
        const a0 = q * (Math.PI / 2) + 0.25;
        const a1 = a0 + 0.55;
        ctx.beginPath();
        ctx.arc(0, 0, rr, a0, a1);
        ctx.stroke();
      }
      ctx.restore();
    }

    ctx.restore();
  }

  _drawLaunchPreview(ctx, preview, camera, isLight, scale) {
    const { anchor, velocity, prediction, candidate } = preview;
    const start = this.worldToScreen(anchor.x, anchor.y, camera);
    const r = Math.max(4.5, candidate.radius * scale);

    ctx.save();

    // 1. Predicted gravitational trajectory curve
    if (prediction && prediction.points.length > 1) {
      let curveColor;
      if (prediction.outcome === 'collision') {
        curveColor = isLight ? '#B9382C' : '#F06A5E';
      } else if (prediction.outcome === 'roche') {
        curveColor = isLight ? '#B65E24' : '#F39B53';
      } else if (prediction.outcome === 'escape') {
        curveColor = isLight ? '#2C6A80' : '#8ED4EA';
      } else {
        curveColor = isLight ? '#8F6226' : '#F3C77C';
      }

      const pts = prediction.points;
      const chunks = 8;
      const step = Math.max(1, Math.floor((pts.length - 1) / chunks));
      ctx.setLineDash([5, 5]);
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = curveColor;

      for (let c = 0; c < chunks; c++) {
        const s0 = c * step;
        if (s0 >= pts.length - 1) break;
        const s1 = c === chunks - 1 ? pts.length - 1 : Math.min(pts.length - 1, (c + 1) * step);
        ctx.globalAlpha = (1 - c / chunks) * 0.82;
        ctx.beginPath();
        for (let i = s0; i <= s1; i++) {
          const sp = this.worldToScreen(pts[i].x, pts[i].y, camera);
          if (i === s0) ctx.moveTo(sp.x, sp.y);
          else ctx.lineTo(sp.x, sp.y);
        }
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    }

    // 2. Velocity launch vector handle
    const vScale = 0.55;
    const tip = this.worldToScreen(anchor.x + velocity.vx * vScale, anchor.y + velocity.vy * vScale, camera);
    ctx.strokeStyle = isLight ? 'rgba(42, 36, 30, 0.78)' : 'rgba(242, 236, 224, 0.85)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    ctx.lineTo(tip.x, tip.y);
    ctx.stroke();

    // Arrowhead
    const angle = Math.atan2(tip.y - start.y, tip.x - start.x);
    if (Math.hypot(tip.x - start.x, tip.y - start.y) > 8) {
      ctx.beginPath();
      ctx.moveTo(tip.x, tip.y);
      ctx.lineTo(tip.x - 8 * Math.cos(angle - 0.35), tip.y - 8 * Math.sin(angle - 0.35));
      ctx.moveTo(tip.x, tip.y);
      ctx.lineTo(tip.x - 8 * Math.cos(angle + 0.35), tip.y - 8 * Math.sin(angle + 0.35));
      ctx.stroke();
    }

    // Ghost body preview circle
    ctx.fillStyle = rgba(candidate.color, 0.55);
    ctx.strokeStyle = isLight ? '#2C251E' : '#F6F0E4';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(start.x, start.y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Clean live telemetry pill next to cursor
    const speed = Math.hypot(velocity.vx, velocity.vy);
    const badge =
      prediction.outcome === 'collision'
        ? 'IMPACT'
        : prediction.outcome === 'roche'
          ? 'ROCHE SHRED'
          : prediction.outcome === 'escape'
            ? 'ESCAPE'
            : 'BOUND ORBIT';
    const text = `v ${speed.toFixed(2)}  ·  ${badge}`;
    ctx.font = '500 12px ui-monospace, SFMono-Regular, Menlo, monospace';
    const tw = ctx.measureText(text).width;
    const bx = Math.min(this.width - tw - 24, Math.max(12, start.x + 16));
    const by = Math.max(52, start.y - 26);

    ctx.fillStyle = isLight ? 'rgba(248, 244, 236, 0.92)' : 'rgba(14, 16, 21, 0.88)';
    ctx.strokeStyle = isLight ? 'rgba(60, 50, 40, 0.25)' : 'rgba(220, 198, 166, 0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(bx - 8, by - 13, tw + 16, 24, 6);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = isLight ? '#241F1A' : '#EDE7DC';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, bx, by - 1);

    ctx.restore();
  }

  _drawEventFlashes(ctx, flashes, camera, scale) {
    ctx.save();
    for (const fl of flashes) {
      const sp = this.worldToScreen(fl.x, fl.y, camera);
      const rad = fl.radius * scale;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, rad, 0, Math.PI * 2);
      ctx.strokeStyle = rgba(fl.color || '#F5C97D', fl.alpha * 0.78);
      ctx.lineWidth = 1.8;
      ctx.stroke();
    }
    ctx.restore();
  }
}
