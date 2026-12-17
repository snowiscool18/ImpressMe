import { G, BODY_TYPES } from './physics/constants.js';
import { SymplecticEngine, computeSystemInvariants } from './physics/integrator.js';
import {
  computeCircularVelocity,
  computeLagrangePoints,
  findDominantAttractor,
  predictTrajectory,
  resolveInteractions,
} from './physics/orbital.js';
import { PRESETS, getPresetById, makeBody } from './physics/presets.js';
import { SpacetimeRenderer } from './render/spacetime-gl.js';
import { CelestialOverlayRenderer } from './render/overlay-2d.js';
import { OrbitalHarmonica } from './audio/harmonica.js';
import { TelemetryPanel } from './ui/telemetry.js';

const PLANET_SWATCHES = ['#7FB8C9', '#D99E6B', '#92C19E', '#DFB67E', '#C4A6B8', '#A7BED3'];
let _swatchIdx = 0;

function pickSwatch(type) {
  if (type === 'star') return '#F5CB81';
  if (type === 'singularity') return '#FCE7BF';
  if (type === 'giant') return '#DEAC72';
  const c = PLANET_SWATCHES[_swatchIdx % PLANET_SWATCHES.length];
  _swatchIdx += 1;
  return c;
}

class AphelionApp {
  constructor() {
    this.spacetimeCanvas = document.getElementById('spacetime-canvas');
    this.overlayCanvas = document.getElementById('overlay-canvas');

    this.spacetime = new SpacetimeRenderer(this.spacetimeCanvas);
    this.overlay = new CelestialOverlayRenderer(this.overlayCanvas);
    this.engine = new SymplecticEngine();
    this.harmonica = new OrbitalHarmonica();

    this.bodies = [];
    this.particles = [];
    this.ripples = [];
    this.eventFlashes = [];

    this.preset = PRESETS[0];
    this.integrator = 'yoshida4';
    this.paused = false;
    this.timeDir = 1;
    this.timeScale = 1.0;
    this.simTime = 0;
    this.wallTime = 0;
    this.initialEnergy = 0;
    this.allowRoche = true;
    this.allowMergers = true;
    this.gwStrength = 0;
    this.gwSource = null;

    this.showField = true;
    this.showTrails = true;
    this.showLagrange = false;
    this.coRotate = false;
    this.autoOrbit = false;
    this.launchType = 'planet';
    this.selectedId = null;
    this.followId = null;
    this.audioScale = 'lydian';
    this.isLight = document.documentElement.classList.contains('light');
    this._userPinnedTheme = false;

    this.camera = {
      x: 0,
      y: 0,
      zoom: 1.6,
      targetZoom: 1.6,
      rotAngle: 0,
    };

    // Pointer interaction state
    this.dragState = null;
    this.panState = null;
    this.activePointers = new Map();
    this.pinchStart = null;
    this.lastClickInfo = { time: 0, id: null };
    this._toastTimer = null;
    this._frameCounter = 0;

    this._cacheDom();
    this._initTelemetry();
    this._buildPresetButtons();
    this._bindControls();
    this._bindPointerEvents();
    this._bindKeyboard();
    this._applyTheme(this.isLight);
    this._handleResize();

    window.addEventListener('resize', () => this._handleResize());
    window.addEventListener('themechange', () => {
      if (!this._userPinnedTheme) {
        this._applyTheme(document.documentElement.classList.contains('light'));
      }
    });

    this.loadPreset('figure8');
    this._lastRaf = performance.now();
    requestAnimationFrame((t) => this._loop(t));
  }

  _cacheDom() {
    this.dom = {
      presetStrip: document.getElementById('preset-strip'),
      playBtn: document.getElementById('btn-play'),
      reverseBtn: document.getElementById('btn-reverse'),
      audioBtn: document.getElementById('btn-audio'),
      themeBtn: document.getElementById('btn-theme'),
      zenBtn: document.getElementById('btn-zen'),
      zenRestoreBtn: document.getElementById('btn-zen-restore'),
      autoOrbitBtn: document.getElementById('btn-auto-orbit'),
      coRotateBtn: document.getElementById('btn-corotate'),
      lagrangeBtn: document.getElementById('btn-lagrange'),
      fieldBtn: document.getElementById('btn-field'),
      ringToolBtn: document.getElementById('btn-add-ring'),
      telemetryBtn: document.getElementById('btn-telemetry'),
      resetBtn: document.getElementById('btn-reset'),
      clearBtn: document.getElementById('btn-clear'),
      launchBtns: Array.from(document.querySelectorAll('[data-launch-type]')),
      captionCard: document.getElementById('caption-card'),
      captionTitle: document.getElementById('caption-title'),
      captionSub: document.getElementById('caption-sub'),
      captionDesc: document.getElementById('caption-desc'),
      captionClose: document.getElementById('caption-close'),
      toast: document.getElementById('event-toast'),
    };
  }

  _initTelemetry() {
    this.telemetry = new TelemetryPanel(
      {
        drawer: document.getElementById('telemetry-drawer'),
        closeBtn: document.getElementById('btn-close-telemetry'),
        dockDriftBadge: document.getElementById('dock-drift-badge'),
        integratorBtns: Array.from(document.querySelectorAll('[data-integrator]')),
        scaleBtns: Array.from(document.querySelectorAll('[data-scale]')),
        speedSlider: document.getElementById('slider-speed'),
        speedReadout: document.getElementById('readout-speed'),
        rocheToggle: document.getElementById('toggle-roche'),
        valEnergy: document.getElementById('val-energy'),
        valDrift: document.getElementById('val-drift'),
        valAngMom: document.getElementById('val-angmom'),
        valVirial: document.getElementById('val-virial'),
        valTime: document.getElementById('val-time'),
        valCounts: document.getElementById('val-counts'),
        sparkTitle: document.getElementById('spark-title'),
        sparkReadout: document.getElementById('spark-readout'),
        sparkCanvas: document.getElementById('spark-canvas'),
        inspectorEmpty: document.getElementById('inspector-empty'),
        inspectorBody: document.getElementById('inspector-body'),
        selName: document.getElementById('sel-name'),
        selMass: document.getElementById('sel-mass'),
        selSpeed: document.getElementById('sel-speed'),
        selEcc: document.getElementById('sel-ecc'),
        selAxis: document.getElementById('sel-axis'),
        selPeriod: document.getElementById('sel-period'),
        selPrimary: document.getElementById('sel-primary'),
        followBtn: document.getElementById('btn-sel-follow'),
        kickBtn: document.getElementById('btn-sel-kick'),
        ringBtn: document.getElementById('btn-sel-ring'),
        deleteBtn: document.getElementById('btn-sel-delete'),
      },
      {
        onClose: () => this.toggleTelemetry(false),
        onChangeIntegrator: (method) => {
          this.integrator = method;
          this._syncUI();
          const label =
            method === 'yoshida4'
              ? 'Yoshida 4th-Order Symplectic'
              : method === 'verlet'
                ? 'Velocity Verlet (2nd-Order Symplectic)'
                : 'Forward Euler (Non-Symplectic — Watch Energy Drift)';
          this.showToast(`Integrator: ${label}`);
        },
        onChangeScale: (scale) => {
          this.audioScale = scale;
          this.harmonica.setScale(scale);
          this._syncUI();
        },
        onChangeSpeed: (val) => {
          this.timeScale = val;
          this._syncUI();
        },
        onToggleRoche: (checked) => {
          this.allowRoche = checked;
          this._syncUI();
        },
        onFollowSelected: () => {
          if (!this.selectedId) return;
          this.followId = this.followId === this.selectedId ? null : this.selectedId;
          this.showToast(this.followId ? 'Camera locked to body' : 'Camera unlocked');
        },
        onKickSelected: () => {
          const b = this.bodies.find((item) => item.id === this.selectedId);
          if (!b) return;
          b.vx *= 1.1;
          b.vy *= 1.1;
          this._rebaselineEnergy();
          this.showToast(`Applied +10% Δv burn to ${b.name}`);
        },
        onSpawnRingSelected: () => {
          const b = this.bodies.find((item) => item.id === this.selectedId);
          this.spawnRingAround(b || null);
        },
        onDeleteSelected: () => {
          if (!this.selectedId) return;
          const idx = this.bodies.findIndex((b) => b.id === this.selectedId);
          if (idx >= 0) {
            const name = this.bodies[idx].name;
            this.bodies.splice(idx, 1);
            if (this.followId === this.selectedId) this.followId = null;
            this.selectedId = null;
            this._rebaselineEnergy();
            this.showToast(`Removed ${name}`);
          }
        },
      }
    );
  }

  _buildPresetButtons() {
    this.dom.presetStrip.innerHTML = '';
    this.presetButtons = new Map();
    for (const p of PRESETS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'preset-btn';
      btn.textContent = p.name;
      btn.title = p.subtitle;
      btn.dataset.presetId = p.id;
      btn.addEventListener('click', () => this.loadPreset(p.id));
      this.dom.presetStrip.appendChild(btn);
      this.presetButtons.set(p.id, btn);
    }
  }

  _bindControls() {
    this.dom.playBtn.addEventListener('click', () => this.togglePause());
    this.dom.reverseBtn.addEventListener('click', () => this.toggleReverse());
    this.dom.audioBtn.addEventListener('click', () => this.toggleAudio());
    this.dom.themeBtn.addEventListener('click', () => {
      this._userPinnedTheme = true;
      this._applyTheme(!this.isLight);
    });
    this.dom.zenBtn.addEventListener('click', () => this.toggleZen(true));
    this.dom.zenRestoreBtn.addEventListener('click', () => this.toggleZen(false));

    this.dom.autoOrbitBtn.addEventListener('click', () => {
      this.autoOrbit = !this.autoOrbit;
      this._syncUI();
      this.showToast(this.autoOrbit ? 'Auto-Circular Orbit Assist ON' : 'Manual Slingshot Mode');
    });

    this.dom.coRotateBtn.addEventListener('click', () => {
      this.coRotate = !this.coRotate;
      for (const b of this.bodies) b.trail.length = 0;
      if (!this.coRotate) {
        this.camera.rotAngle = 0;
      }
      this._syncUI();
      this.showToast(this.coRotate ? 'Co-Rotating Frame + Roche Contours ON' : 'Inertial Reference Frame');
    });

    this.dom.lagrangeBtn.addEventListener('click', () => {
      this.showLagrange = !this.showLagrange;
      this._syncUI();
    });

    this.dom.fieldBtn.addEventListener('click', () => {
      this.showField = !this.showField;
      this._syncUI();
    });

    this.dom.ringToolBtn.addEventListener('click', () => {
      const target = this.bodies.find((b) => b.id === this.selectedId) || null;
      this.spawnRingAround(target);
    });

    this.dom.telemetryBtn.addEventListener('click', () => this.toggleTelemetry());
    this.dom.resetBtn.addEventListener('click', () => this.loadPreset(this.preset.id));
    this.dom.clearBtn.addEventListener('click', () => {
      this.bodies = [];
      this.particles = [];
      this.ripples = [];
      this.gwSource = null;
      this.selectedId = null;
      this.followId = null;
      this.simTime = 0;
      this.initialEnergy = 0;
      this.telemetry.resetHistory();
      this.showToast('Cleared canvas — click & drag to create bodies');
    });

    this.dom.launchBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.launchType = btn.dataset.launchType;
        this._syncUI();
      });
    });

    this.dom.captionClose.addEventListener('click', () => {
      this.dom.captionCard.style.display = 'none';
    });
  }

  _bindKeyboard() {
    window.addEventListener('keydown', (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      if (e.metaKey || e.ctrlKey) return;

      const key = e.key.toLowerCase();
      if (e.code === 'Space') {
        e.preventDefault();
        this.togglePause();
      } else if (key === 'r') {
        this.toggleReverse();
      } else if (key === 't') {
        this.toggleTelemetry();
      } else if (key === 'c') {
        this.dom.coRotateBtn.click();
      } else if (key === 'l') {
        this.dom.lagrangeBtn.click();
      } else if (key === 'f') {
        this.dom.fieldBtn.click();
      } else if (key === 'm') {
        this.toggleAudio();
      } else if (key === 'h') {
        this.toggleZen(!document.body.classList.contains('zen-mode'));
      } else if (key === '0' || e.key === 'Backspace') {
        this.loadPreset(this.preset.id);
      } else if (key >= '1' && key <= String(PRESETS.length)) {
        const idx = parseInt(key, 10) - 1;
        if (PRESETS[idx]) this.loadPreset(PRESETS[idx].id);
      }
    });
  }

  _bindPointerEvents() {
    const el = this.overlayCanvas;

    el.addEventListener('contextmenu', (e) => e.preventDefault());

    el.addEventListener('wheel', (e) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const before = this.overlay.screenToWorld(sx, sy, this.camera);

      const factor = Math.exp(e.deltaY * 0.0012);
      this.camera.zoom = Math.max(0.35, Math.min(14, this.camera.zoom * factor));
      this.camera.targetZoom = this.camera.zoom;

      if (!this.followId && !this.coRotate) {
        const after = this.overlay.screenToWorld(sx, sy, this.camera);
        this.camera.x += before.x - after.x;
        this.camera.y += before.y - after.y;
      }
    }, { passive: false });

    el.addEventListener('pointerdown', (e) => {
      el.setPointerCapture(e.pointerId);
      const rect = el.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      this.activePointers.set(e.pointerId, { x: sx, y: sy });

      // Two-finger touch pinch/pan
      if (this.activePointers.size === 2) {
        this.dragState = null;
        this.panState = null;
        const pts = Array.from(this.activePointers.values());
        this.pinchStart = {
          dist: Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y)),
          zoom: this.camera.zoom,
          midX: (pts[0].x + pts[1].x) * 0.5,
          midY: (pts[0].y + pts[1].y) * 0.5,
          camX: this.camera.x,
          camY: this.camera.y,
        };
        return;
      }

      // Right/Middle button or Alt-drag pans the viewport
      if (e.button === 2 || e.button === 1 || e.altKey) {
        this.followId = null;
        this.panState = {
          pointerId: e.pointerId,
          startX: sx,
          startY: sy,
          camX: this.camera.x,
          camY: this.camera.y,
        };
        el.classList.add('is-panning');
        return;
      }

      // Hit-test existing bodies for selection / follow
      const hit = this._pickBody(sx, sy);
      if (hit) {
        const now = performance.now();
        const isDouble = this.lastClickInfo.id === hit.id && now - this.lastClickInfo.time < 340;
        this.lastClickInfo = { time: now, id: hit.id };
        this.selectedId = hit.id;
        if (isDouble) {
          this.followId = this.followId === hit.id ? null : hit.id;
          this.showToast(this.followId ? `Following ${hit.name}` : 'Camera unlocked');
        }
        return;
      }

      // Otherwise begin slingshot launch with real-time predictive orbital arc
      const anchor = this.overlay.screenToWorld(sx, sy, this.camera);
      const spec = BODY_TYPES[this.launchType] || BODY_TYPES.planet;
      const candidate = makeBody({
        type: spec.id,
        mass: spec.mass,
        radius: spec.radius,
        density: spec.density,
        tempK: spec.tempK,
        color: pickSwatch(spec.id),
        x: anchor.x,
        y: anchor.y,
      });

      const useCirc = this.autoOrbit || e.shiftKey;
      const baseVel = useCirc ? computeCircularVelocity(this.bodies, anchor.x, anchor.y) : { vx: 0, vy: 0 };

      this.dragState = {
        pointerId: e.pointerId,
        startScreenX: sx,
        startScreenY: sy,
        anchor,
        candidate,
        useCirc,
        baseVel,
        velocity: { vx: baseVel.vx, vy: baseVel.vy },
        prediction: predictTrajectory(
          this.bodies,
          { ...candidate, vx: baseVel.vx, vy: baseVel.vy },
          260,
          0.012,
          this.preset.softening
        ),
      };
    });

    el.addEventListener('pointermove', (e) => {
      const rect = el.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;

      if (this.activePointers.has(e.pointerId)) {
        this.activePointers.set(e.pointerId, { x: sx, y: sy });
      }

      // Pinch zoom
      if (this.activePointers.size === 2 && this.pinchStart) {
        const pts = Array.from(this.activePointers.values());
        const dist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
        const ratio = this.pinchStart.dist / dist;
        this.camera.zoom = Math.max(0.35, Math.min(14, this.pinchStart.zoom * ratio));
        return;
      }

      if (this.panState && this.panState.pointerId === e.pointerId) {
        const dxScreen = sx - this.panState.startX;
        const dyScreen = sy - this.panState.startY;
        const scale = this.overlay.height / (2 * this.camera.zoom);
        const rx = -dxScreen / scale;
        const ry = dyScreen / scale;
        const ca = Math.cos(this.camera.rotAngle);
        const sa = Math.sin(this.camera.rotAngle);
        this.camera.x = this.panState.camX + (rx * ca - ry * sa);
        this.camera.y = this.panState.camY + (rx * sa + ry * ca);
        return;
      }

      if (this.dragState && this.dragState.pointerId === e.pointerId) {
        const curWorld = this.overlay.screenToWorld(sx, sy, this.camera);
        const dpx = Math.hypot(sx - this.dragState.startScreenX, sy - this.dragState.startScreenY);
        const useCirc = this.autoOrbit || e.shiftKey;

        let vx;
        let vy;
        if (useCirc && dpx < 10) {
          vx = this.dragState.baseVel.vx;
          vy = this.dragState.baseVel.vy;
        } else if (useCirc) {
          vx = this.dragState.baseVel.vx + (curWorld.x - this.dragState.anchor.x) * 1.15;
          vy = this.dragState.baseVel.vy + (curWorld.y - this.dragState.anchor.y) * 1.15;
        } else {
          vx = (curWorld.x - this.dragState.anchor.x) * 1.75;
          vy = (curWorld.y - this.dragState.anchor.y) * 1.75;
        }

        this.dragState.velocity = { vx, vy };
        this.dragState.prediction = predictTrajectory(
          this.bodies,
          { ...this.dragState.candidate, vx, vy },
          260,
          0.012,
          this.preset.softening
        );
      }
    });

    const endPointer = (e) => {
      this.activePointers.delete(e.pointerId);
      if (this.activePointers.size < 2) {
        this.pinchStart = null;
      }

      if (this.panState && this.panState.pointerId === e.pointerId) {
        this.panState = null;
        el.classList.remove('is-panning');
      }

      if (this.dragState && this.dragState.pointerId === e.pointerId) {
        const ds = this.dragState;
        const body = ds.candidate;
        body.vx = ds.velocity.vx;
        body.vy = ds.velocity.vy;

        // If user just tapped without dragging in manual mode & there's a dominant attractor,
        // politely auto-circularize so quick clicks also produce graceful orbits!
        const dpx = Math.hypot(
          e.clientX - el.getBoundingClientRect().left - ds.startScreenX,
          e.clientY - el.getBoundingClientRect().top - ds.startScreenY
        );
        if (dpx < 6 && !ds.useCirc && this.bodies.length > 0) {
          const circ = computeCircularVelocity(this.bodies, body.x, body.y);
          body.vx = circ.vx;
          body.vy = circ.vy;
        }

        this.bodies.push(body);
        this.selectedId = body.id;
        this._rebaselineEnergy();

        const sp = this.overlay.worldToScreen(body.x, body.y, this.camera);
        const pan = (sp.x / Math.max(1, this.overlay.width)) * 2 - 1;
        this.harmonica.triggerLaunch(body, Math.hypot(body.vx, body.vy), pan);

        this.dragState = null;
      }
    };

    el.addEventListener('pointerup', endPointer);
    el.addEventListener('pointercancel', endPointer);
  }

  _pickBody(sx, sy) {
    const scale = this.overlay.height / (2 * this.camera.zoom);
    let best = null;
    let bestDist = Infinity;
    for (const b of this.bodies) {
      const sp = this.overlay.worldToScreen(b.x, b.y, this.camera);
      const hitR = Math.max(16, b.radius * scale + 8);
      const d = Math.hypot(sp.x - sx, sp.y - sy);
      if (d <= hitR && d < bestDist) {
        best = b;
        bestDist = d;
      }
    }
    return best;
  }

  loadPreset(id) {
    const preset = getPresetById(id);
    this.preset = preset;
    const built = preset.build();
    this.bodies = built.bodies;
    this.particles = built.particles;
    this.ripples = [];
    this.eventFlashes = [];
    this.gwSource = null;

    this.simTime = 0;
    this.timeDir = 1;
    this.paused = false;
    this.timeScale = preset.timeScale;
    this.allowRoche = preset.allowRoche;
    this.allowMergers = preset.allowMergers;
    this.gwStrength = preset.gwStrength;
    this.coRotate = preset.coRotateDefault;
    this.showLagrange = preset.showLagrangeDefault;

    this.selectedId = null;
    this.followId = null;
    this.camera.x = 0;
    this.camera.y = 0;
    this.camera.zoom = preset.zoom;
    this.camera.targetZoom = preset.zoom;
    this.camera.rotAngle = 0;

    this.telemetry.resetHistory();
    this._rebaselineEnergy();

    // Update caption card
    this.dom.captionTitle.textContent = preset.name;
    this.dom.captionSub.textContent = preset.subtitle;
    this.dom.captionDesc.textContent = preset.description;

    // Auto-open telemetry drawer on Chaos Twin so user immediately sees Lyapunov curve
    if (preset.id === 'chaos' && window.innerWidth >= 760) {
      this.toggleTelemetry(true);
    }

    this._syncUI();
  }

  _rebaselineEnergy() {
    const inv = computeSystemInvariants(this.bodies, this.preset.softening);
    this.initialEnergy = inv.E;
  }

  spawnRingAround(targetBody = null) {
    let host = targetBody;
    if (!host && this.bodies.length > 0) {
      host = this.bodies.reduce((best, b) => (b.mass > best.mass ? b : best), this.bodies[0]);
    }
    if (!host) {
      this.showToast('Place a star or giant first to wrap a ring');
      return;
    }

    const count = 110;
    const maxTotal = 950;
    if (this.particles.length + count > maxTotal) {
      this.particles.splice(0, this.particles.length + count - maxTotal);
    }

    const rMin = Math.max(host.radius * 2.4, 0.28);
    const rMax = rMin + Math.max(0.32, Math.sqrt(host.mass) * 0.45);
    const palette = ['#E9D5B4', '#D7B98E', '#C9D6DF', '#E1C59A'];

    for (let i = 0; i < count; i++) {
      const r = rMin + Math.random() * (rMax - rMin);
      const theta = Math.random() * Math.PI * 2;
      const v = Math.sqrt((G * host.mass) / r);
      this.particles.push({
        x: host.x + r * Math.cos(theta),
        y: host.y + r * Math.sin(theta),
        vx: host.vx - v * Math.sin(theta),
        vy: host.vy + v * Math.cos(theta),
        color: palette[i % palette.length],
        size: 1.0 + Math.random() * 1.1,
        alpha: 0.62 + Math.random() * 0.28,
        life: 1.0,
        decay: 0,
      });
    }

    this.showToast(`Spawned 110-body Keplerian ring around ${host.name}`);
  }

  togglePause() {
    this.paused = !this.paused;
    this._syncUI();
  }

  toggleReverse() {
    this.timeDir *= -1;
    this._syncUI();
    this.showToast(
      this.timeDir < 0
        ? 'Time Reversed — Symplectic Rewind Active'
        : 'Time Forward'
    );
  }

  toggleAudio() {
    const next = !this.harmonica.enabled;
    this.harmonica.setEnabled(next);
    this._syncUI();
    if (next) {
      this.showToast('Harmonic Resonance ON — Periapsis Plucks Active');
      this.harmonica.triggerLaunch({ isStar: false, isCompact: false, type: 'planet' }, 1.2, 0);
    } else {
      this.showToast('Audio Muted');
    }
  }

  toggleTelemetry(force = null) {
    const drawer = document.getElementById('telemetry-drawer');
    const willOpen = force !== null ? force : drawer.classList.contains('hidden');
    drawer.classList.toggle('hidden', !willOpen);
    this._syncUI();
  }

  toggleZen(enable) {
    document.body.classList.toggle('zen-mode', enable);
  }

  _applyTheme(isLight) {
    this.isLight = Boolean(isLight);
    document.body.dataset.theme = this.isLight ? 'light' : 'dark';
    this._syncUI();
  }

  showToast(message) {
    const el = this.dom.toast;
    el.textContent = message;
    el.classList.add('visible');
    if (this._toastTimer) clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => {
      el.classList.remove('visible');
    }, 2400);
  }

  _syncUI() {
    for (const [id, btn] of this.presetButtons.entries()) {
      btn.classList.toggle('active', id === this.preset.id);
    }

    this.dom.playBtn.innerHTML = this.paused
      ? '<svg viewBox="0 0 16 16" fill="currentColor"><path d="M4 2.5l10 5.5-10 5.5z"/></svg>'
      : '<svg viewBox="0 0 16 16" fill="currentColor"><rect x="3.5" y="2.5" width="3.2" height="11" rx="0.8"/><rect x="9.3" y="2.5" width="3.2" height="11" rx="0.8"/></svg>';
    this.dom.playBtn.title = this.paused ? 'Resume (Space)' : 'Pause (Space)';

    this.dom.reverseBtn.classList.toggle('active', this.timeDir < 0);
    this.dom.audioBtn.classList.toggle('active', this.harmonica.enabled);
    this.dom.themeBtn.title = this.isLight ? 'Switch to Observatory Dark' : 'Switch to Archival Light';
    this.dom.themeBtn.innerHTML = this.isLight
      ? '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M12.8 9.8A5.2 5.2 0 1 1 6.2 3.2a4.2 4.2 0 0 0 6.6 6.6z"/></svg>'
      : '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="8" cy="8" r="3.1"/><path d="M8 1.5v1.6M8 12.9v1.6M1.5 8h1.6M12.9 8h1.6M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M12.6 3.4l-1.1 1.1M4.5 11.5l-1.1 1.1"/></svg>';

    this.dom.autoOrbitBtn.classList.toggle('active', this.autoOrbit);
    this.dom.coRotateBtn.classList.toggle('active', this.coRotate);
    this.dom.lagrangeBtn.classList.toggle('active', this.showLagrange);
    this.dom.fieldBtn.classList.toggle('active', this.showField);

    const drawerOpen = !document.getElementById('telemetry-drawer').classList.contains('hidden');
    this.dom.telemetryBtn.classList.toggle('active', drawerOpen);

    this.dom.launchBtns.forEach((btn) => {
      btn.classList.toggle('accent-solid', btn.dataset.launchType === this.launchType);
    });

    this.telemetry.syncSettings({
      integrator: this.integrator,
      audioScale: this.audioScale,
      timeScale: this.timeScale,
      allowRoche: this.allowRoche,
    });
  }

  _handleResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const dpr = window.devicePixelRatio || 1;
    this.spacetime.resize(w, h, dpr);
    this.overlay.resize(w, h, dpr);
  }

  _detectPeriapsisEvents(barycenter) {
    if (this.bodies.length < 2) return;
    const heaviest = this.bodies.reduce((best, b) => (b.mass > best.mass ? b : best), this.bodies[0]);

    for (const b of this.bodies) {
      if (b.periapsisFlash > 0) {
        b.periapsisFlash = Math.max(0, b.periapsisFlash - 0.032);
      }

      let refX;
      let refY;
      let refVx;
      let refVy;
      if (b.mass >= heaviest.mass * 0.82 && this.bodies.length >= 3) {
        // Equal-mass choreography: detect closest sweep to system barycenter
        refX = barycenter.x;
        refY = barycenter.y;
        refVx = barycenter.vx;
        refVy = barycenter.vy;
      } else if (b.id === heaviest.id) {
        continue;
      } else {
        const dom = findDominantAttractor(this.bodies, b.x, b.y, b.id);
        if (!dom) continue;
        refX = dom.x;
        refY = dom.y;
        refVx = dom.vx;
        refVy = dom.vy;
      }

      const rx = b.x - refX;
      const ry = b.y - refY;
      const vx = b.vx - refVx;
      const vy = b.vy - refVy;
      const rdotv = rx * vx + ry * vy;

      const crossed =
        this.timeDir > 0
          ? b.lastRdotV !== null && b.lastRdotV < 0 && rdotv >= 0
          : b.lastRdotV !== null && b.lastRdotV > 0 && rdotv <= 0;

      if (crossed && Math.abs(this.simTime - b.lastPeriapsisTime) > 0.36) {
        const dist = Math.hypot(rx, ry);
        const speed = Math.hypot(vx, vy);
        if (dist > 0.05 && speed > 0.15) {
          b.lastPeriapsisTime = this.simTime;
          b.periapsisFlash = 1.0;
          const sp = this.overlay.worldToScreen(b.x, b.y, this.camera);
          const pan = (sp.x / Math.max(1, this.overlay.width)) * 2 - 1;
          this.harmonica.triggerPeriapsis(b, dist, speed, pan);
        }
      }
      b.lastRdotV = rdotv;
    }
  }

  _computeLyapunovSeparation() {
    let alpha = null;
    let beta = null;
    for (const b of this.bodies) {
      if (b.tracerTag === 'alpha') alpha = b;
      else if (b.tracerTag === 'beta') beta = b;
    }
    if (!alpha || !beta) return null;
    return Math.hypot(alpha.x - beta.x, alpha.y - beta.y);
  }

  _loop(now) {
    const rawDt = Math.min(0.05, Math.max(0.001, (now - this._lastRaf) / 1000));
    this._lastRaf = now;
    this.wallTime += rawDt;
    this._frameCounter += 1;

    // 1. Substepped Symplectic Physics Integration
    if (!this.paused && this.bodies.length > 0) {
      let minSep = Infinity;
      for (let i = 0; i < this.bodies.length; i++) {
        for (let j = i + 1; j < this.bodies.length; j++) {
          const d = Math.hypot(this.bodies[i].x - this.bodies[j].x, this.bodies[i].y - this.bodies[j].y);
          if (d < minSep) minSep = d;
        }
      }
      const subSteps = minSep < 0.14 ? 20 : minSep < 0.24 ? 14 : 8;
      const frameSimDt = rawDt * 1.15 * this.timeScale * this.timeDir;
      const subDt = frameSimDt / subSteps;

      let latestGw = null;
      for (let s = 0; s < subSteps; s++) {
        const gw = this.engine.step(this.bodies, this.particles, subDt, {
          method: this.integrator,
          softening: this.preset.softening,
          gwStrength: this.gwStrength,
        });
        if (gw) latestGw = gw;
        this.simTime += subDt;

        const events = resolveInteractions(this.bodies, this.particles, {
          allowMergers: this.allowMergers,
          allowRoche: this.allowRoche,
          maxParticles: 950,
        });

        for (const ev of events) {
          const sp = this.overlay.worldToScreen(ev.x, ev.y, this.camera);
          const pan = (sp.x / Math.max(1, this.overlay.width)) * 2 - 1;
          if (ev.kind === 'merger') {
            this.ripples.push({ x: ev.x, y: ev.y, radius: 0.08, amplitude: 1.45 * ev.intensity });
            this.eventFlashes.push({ x: ev.x, y: ev.y, radius: 0.06, alpha: 1.0, color: ev.color });
            this.harmonica.triggerMerger(ev.intensity, pan);
            this._rebaselineEnergy();
            this.showToast('Gravitational Merger — Ringdown Emitted');
          } else if (ev.kind === 'roche') {
            this.eventFlashes.push({ x: ev.x, y: ev.y, radius: 0.05, alpha: 0.9, color: ev.color });
            this.harmonica.triggerRoche(pan);
            this._rebaselineEnergy();
            this.showToast('Roche Limit Crossed — Tidal Disruption');
          }
        }
      }

      this.gwSource = latestGw;

      // Decay transient debris particles
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        if (p.decay > 0) {
          p.life -= p.decay;
          if (p.life <= 0) {
            this.particles.splice(i, 1);
          }
        }
      }
    }

    // 2. Update expanding gravitational-wave ringdown ripples & flashes
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const rp = this.ripples[i];
      rp.radius += rawDt * 2.2;
      rp.amplitude *= Math.pow(0.28, rawDt);
      if (rp.amplitude < 0.015) this.ripples.splice(i, 1);
    }
    for (let i = this.eventFlashes.length - 1; i >= 0; i--) {
      const fl = this.eventFlashes[i];
      fl.radius += rawDt * 1.45;
      fl.alpha -= rawDt * 1.2;
      if (fl.alpha <= 0) this.eventFlashes.splice(i, 1);
    }

    // 3. Invariants, Lagrange equilibria, Camera tracking, & Trail Recording
    const invariants = computeSystemInvariants(this.bodies, this.preset.softening);
    const lagrange = computeLagrangePoints(this.bodies);

    if (this.coRotate && lagrange) {
      this.camera.rotAngle = lagrange.angle;
      if (!this.followId) {
        this.camera.x += (lagrange.barycenter.x - this.camera.x) * 0.12;
        this.camera.y += (lagrange.barycenter.y - this.camera.y) * 0.12;
      }
    }

    if (this.followId) {
      const target = this.bodies.find((b) => b.id === this.followId);
      if (target) {
        this.camera.x += (target.x - this.camera.x) * 0.18;
        this.camera.y += (target.y - this.camera.y) * 0.18;
      } else {
        this.followId = null;
      }
    }

    if (!this.paused) {
      const rot = this.coRotate && lagrange ? lagrange.angle : 0;
      const bx = lagrange ? lagrange.barycenter.x : invariants.barycenter.x;
      const by = lagrange ? lagrange.barycenter.y : invariants.barycenter.y;
      for (const b of this.bodies) {
        const last = b.trail[b.trail.length - 1];
        if (!last || Math.hypot(b.x - last.x, b.y - last.y) > 0.008) {
          b.trail.push({ x: b.x, y: b.y, bx, by, rotAngle: rot });
          if (b.trail.length > b.maxTrail) {
            b.trail.shift();
          }
        }
      }
      this._detectPeriapsisEvents(invariants.barycenter);
    }

    // 4. Render WebGL2 Spacetime Manifold + HiDPI Celestial Overlay
    this.spacetime.render({
      bodies: this.bodies,
      camera: this.camera,
      barycenter: lagrange ? lagrange.barycenter : invariants.barycenter,
      coRotate: this.coRotate,
      coRotOmega: this.coRotate && lagrange ? lagrange.omega : 0,
      time: this.wallTime,
      isLight: this.isLight,
      showField: this.showField,
      gwSource: this.gwSource,
      ripples: this.ripples,
    });

    this.overlay.render({
      bodies: this.bodies,
      particles: this.particles,
      camera: this.camera,
      barycenter: invariants.barycenter,
      lagrange,
      showTrails: this.showTrails,
      showLagrange: this.showLagrange,
      selectedId: this.selectedId,
      launchPreview: this.dragState,
      isLight: this.isLight,
      time: this.wallTime,
      coRotate: this.coRotate,
      eventsFlash: this.eventFlashes,
    });

    // 5. Update Scientific Telemetry at 15 Hz for crisp legibility
    if (this._frameCounter % 4 === 0) {
      const denom = Math.max(1e-6, Math.abs(this.initialEnergy));
      const relDrift = Math.abs(invariants.E - this.initialEnergy) / denom;
      const lyapunovDist = this._computeLyapunovSeparation();

      if (!this.paused) {
        this.telemetry.recordSample({
          relDrift,
          lyapunov: lyapunovDist,
        });
      }

      this.telemetry.update({
        invariants,
        initialEnergy: this.initialEnergy,
        simTime: this.simTime,
        timeDir: this.timeDir,
        bodies: this.bodies,
        particleCount: this.particles.length,
        selectedId: this.selectedId,
        followId: this.followId,
        isLight: this.isLight,
        lyapunovDist,
      });
    }

    requestAnimationFrame((t) => this._loop(t));
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.__aphelion = new AphelionApp();
});
