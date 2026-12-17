import { SpacetimeRenderer } from '../render/spacetime-gl.js';
import { AeroGameEngine } from './game-engine.js';
import { AeroGameRenderer } from './game-renderer.js';
import { AeroAudioEngine } from './aero-audio.js';

class Aero8App {
  constructor() {
    this.spacetime = new SpacetimeRenderer(document.getElementById('spacetime-canvas'));
    this.renderer = new AeroGameRenderer(document.getElementById('game-canvas'));
    this.game = new AeroGameEngine();
    this.audio = new AeroAudioEngine();

    this.isLight = document.documentElement.classList.contains('light');
    this._userPinnedTheme = false;

    this.keys = new Set();
    this.touchInput = { left: false, right: false, boost: false, brake: false };
    this.pendingThrottleDelta = 0;
    this.throttleHold = { up: 0, down: 0 };

    this.camera = {
      x: 0,
      y: 0,
      zoom: 1.95,
      rotAngle: 0,
    };

    this._cacheDom();
    this._bindControls();
    this._bindInputs();
    this._applyTheme(this.isLight);
    this._handleResize();

    window.addEventListener('resize', () => this._handleResize());
    window.addEventListener('themechange', () => {
      if (!this._userPinnedTheme) {
        this._applyTheme(document.documentElement.classList.contains('light'));
      }
    });

    this._syncUI();
    this._lastRaf = performance.now();
    requestAnimationFrame((t) => this._loop(t));
  }

  _cacheDom() {
    const $ = (id) => document.getElementById(id);
    this.dom = {
      scoreVal: $('val-score'),
      comboVal: $('val-combo'),
      gatesVal: $('val-gates'),
      killsVal: $('val-kills'),
      timerCol: $('col-timer'),
      timerVal: $('val-timer'),
      btnModeArcade: $('btn-mode-arcade'),
      btnModeFree: $('btn-mode-free'),
      btnAudio: $('btn-audio'),
      btnVectors: $('btn-vectors'),
      btnPhysics: $('btn-physics'),
      btnTheme: $('btn-theme'),
      btnRestart: $('btn-restart'),
      valAirspeed: $('val-airspeed'),
      valAoA: $('val-aoa'),
      valGrav: $('val-grav'),
      valRho: $('val-rho'),
      valThrust: $('val-thrust'),
      barThrust: $('bar-thrust'),
      barBoost: $('bar-boost'),
      hullPips: [$('hull-1'), $('hull-2'), $('hull-3')],
      flagLock: $('flag-lock'),
      flagStall: $('flag-stall'),
      flagWake: $('flag-wake'),
      flagGraze: $('flag-graze'),
      titleOverlay: $('overlay-title'),
      gameoverOverlay: $('overlay-gameover'),
      btnStartArcade: $('btn-start-arcade'),
      btnStartFree: $('btn-start-free'),
      btnFlyAgain: $('btn-fly-again'),
      goReason: $('go-reason'),
      goScore: $('go-score'),
      goGates: $('go-gates'),
      goBest: $('go-best'),
      physicsDrawer: $('physics-drawer'),
      btnClosePhysics: $('btn-close-physics'),
      sliderAir: $('slider-air'),
      readoutAir: $('readout-air'),
      sliderGrav: $('slider-grav'),
      readoutGrav: $('readout-grav'),
      toggleVectors: $('toggle-vectors'),
      togglePredictor: $('toggle-predictor'),
      toggleContours: $('toggle-contours'),
      toggleChaser: $('toggle-chaser'),
      touchBar: $('touch-controls'),
      touchLeft: $('touch-left'),
      touchRight: $('touch-right'),
      touchBrake: $('touch-brake'),
      touchBoost: $('touch-boost'),
    };
  }

  _bindControls() {
    const d = this.dom;
    const startRun = (mode) => {
      this.game.mode = mode;
      this.game.reset('playing');
      this._syncUI();
    };

    d.btnStartArcade.addEventListener('click', () => startRun('arcade'));
    d.btnStartFree.addEventListener('click', () => startRun('free'));
    d.btnFlyAgain.addEventListener('click', () => startRun(this.game.mode));

    d.btnModeArcade.addEventListener('click', () => {
      if (this.game.mode !== 'arcade' || this.game.phase !== 'playing') {
        startRun('arcade');
      }
    });
    d.btnModeFree.addEventListener('click', () => {
      if (this.game.mode !== 'free' || this.game.phase !== 'playing') {
        startRun('free');
      }
    });

    d.btnRestart.addEventListener('click', () => startRun(this.game.mode));

    d.btnAudio.addEventListener('click', () => {
      this.audio.setEnabled(!this.audio.enabled);
      this._syncUI();
    });

    d.btnVectors.addEventListener('click', () => {
      this.game.tuning.showVectors = !this.game.tuning.showVectors;
      this._syncUI();
    });

    d.btnPhysics.addEventListener('click', () => {
      d.physicsDrawer.classList.toggle('hidden');
      this._syncUI();
    });
    d.btnClosePhysics.addEventListener('click', () => {
      d.physicsDrawer.classList.add('hidden');
      this._syncUI();
    });

    d.btnTheme.addEventListener('click', () => {
      this._userPinnedTheme = true;
      this._applyTheme(!this.isLight);
    });

    d.sliderAir.addEventListener('input', (e) => {
      this.game.tuning.airDensity = parseFloat(e.target.value);
      this._syncUI();
    });

    d.sliderGrav.addEventListener('input', (e) => {
      this.game.tuning.gravityScale = parseFloat(e.target.value);
      this._syncUI();
    });

    d.toggleVectors.addEventListener('change', (e) => {
      this.game.tuning.showVectors = e.target.checked;
      this._syncUI();
    });
    d.togglePredictor.addEventListener('change', (e) => {
      this.game.tuning.showPredictor = e.target.checked;
      this._syncUI();
    });
    d.toggleContours.addEventListener('change', (e) => {
      this.game.tuning.showContours = e.target.checked;
      this._syncUI();
    });
    if (d.toggleChaser) {
      d.toggleChaser.addEventListener('change', (e) => {
        this.game.tuning.chaserEnabled = e.target.checked;
        this._syncUI();
      });
    }
  }

  _bindInputs() {
    window.addEventListener('keydown', (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      const code = e.code;

      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(code)) {
        e.preventDefault();
      }

      // Quick-launch from title screen on flight keys
      let justLaunched = false;
      if (
        this.game.phase === 'title' &&
        ['Space', 'Enter', 'KeyW', 'KeyA', 'KeyD', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(code)
      ) {
        this.game.reset('playing');
        this._syncUI();
        justLaunched = true;
      }

      if (this.game.phase === 'gameover' && (code === 'KeyR' || code === 'Space' || code === 'Enter')) {
        this.game.reset('playing');
        this._syncUI();
        return;
      }

      if (code === 'KeyR' && this.game.phase === 'playing') {
        this.game.reset('playing');
        this._syncUI();
        return;
      }

      if (code === 'KeyV') {
        this.game.tuning.showVectors = !this.game.tuning.showVectors;
        this._syncUI();
        return;
      }

      if (code === 'KeyM') {
        this.audio.setEnabled(!this.audio.enabled);
        this._syncUI();
        return;
      }

      if (code === 'KeyP' || code === 'Escape') {
        if (this.game.phase === 'playing') {
          this.game.phase = 'paused';
          this._syncUI();
        } else if (this.game.phase === 'paused') {
          this.game.phase = 'playing';
          this._syncUI();
        }
        return;
      }

      // Discrete thrust tap (+5 / -5 on initial key press) while playing
      if (!e.repeat && !this.keys.has(code) && this.game.phase === 'playing' && !justLaunched) {
        if (code === 'ArrowUp' || code === 'KeyW' || code === 'ShiftLeft' || code === 'ShiftRight') {
          this.pendingThrottleDelta += 5;
          this.throttleHold.up = 0;
        } else if (code === 'ArrowDown' || code === 'KeyS') {
          this.pendingThrottleDelta -= 5;
          this.throttleHold.down = 0;
        }
      }

      if (justLaunched && code === 'Space') {
        this._suppressSpaceUntilUp = true;
      }

      this.keys.add(code);
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      if (e.code === 'ArrowUp' || e.code === 'KeyW' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        this.throttleHold.up = 0;
      }
      if (e.code === 'ArrowDown' || e.code === 'KeyS') this.throttleHold.down = 0;
      if (e.code === 'Space') this._suppressSpaceUntilUp = false;
    });

    window.addEventListener('blur', () => {
      this.keys.clear();
      this.touchInput = { left: false, right: false, boost: false, brake: false, fire: false };
      this.pendingThrottleDelta = 0;
      this.throttleHold = { up: 0, down: 0 };
      this._suppressSpaceUntilUp = false;
    });

    // Touch button hold bindings
    const bindHold = (el, key) => {
      if (!el) return;
      const on = (e) => {
        e.preventDefault();
        this.touchInput[key] = true;
        if (key === 'brake' && this.game.phase === 'playing') {
          this.pendingThrottleDelta -= 5;
          this.throttleHold.down = 0;
        } else if (key === 'boost' && this.game.phase === 'playing') {
          this.pendingThrottleDelta += 5;
          this.throttleHold.up = 0;
        }
        el.classList.add('pressed');
      };
      const off = (e) => {
        e.preventDefault();
        this.touchInput[key] = false;
        if (key === 'brake') this.throttleHold.down = 0;
        if (key === 'boost') this.throttleHold.up = 0;
        el.classList.remove('pressed');
      };
      el.addEventListener('pointerdown', on);
      el.addEventListener('pointerup', off);
      el.addEventListener('pointercancel', off);
      el.addEventListener('pointerleave', off);
    };

    bindHold(this.dom.touchLeft, 'left');
    bindHold(this.dom.touchRight, 'right');
    bindHold(this.dom.touchBrake, 'brake');
    bindHold(this.dom.touchBoost, 'boost');
    bindHold(document.getElementById('touch-fire'), 'fire');
  }

  _readControls(dt) {
    const left = this.keys.has('KeyA') || this.keys.has('ArrowLeft') || this.touchInput.left;
    const right = this.keys.has('KeyD') || this.keys.has('ArrowRight') || this.touchInput.right;
    // Left pitch = CCW (+1), Right pitch = CW (-1)
    const steer = (left ? 1 : 0) - (right ? 1 : 0);

    const holdingUp =
      this.keys.has('KeyW') ||
      this.keys.has('ArrowUp') ||
      this.keys.has('ShiftLeft') ||
      this.keys.has('ShiftRight') ||
      this.touchInput.boost;
    const holdingDown = this.keys.has('KeyS') || this.keys.has('ArrowDown') || this.touchInput.brake;

    if (holdingUp) {
      this.throttleHold.up += dt;
    } else {
      this.throttleHold.up = 0;
    }

    if (holdingDown) {
      this.throttleHold.down += dt;
    } else {
      this.throttleHold.down = 0;
    }

    const throttleDelta = this.pendingThrottleDelta;
    this.pendingThrottleDelta = 0;

    // 5% initial tap + 0.20s hold threshold + 25%/s ramp => 50%->100% or 50%->0% in exact 2.00s
    const fire = (this.keys.has('Space') && !this._suppressSpaceUntilUp) || Boolean(this.touchInput.fire);

    return {
      steer,
      throttleDelta,
      throttleUp: holdingUp && this.throttleHold.up >= 0.20,
      throttleDown: holdingDown && this.throttleHold.down >= 0.20,
      airbrake: this.keys.has('KeyC') || this.keys.has('KeyB'),
      boost: false,
      fire,
    };
  }

  _applyTheme(isLight) {
    this.isLight = Boolean(isLight);
    document.body.dataset.theme = this.isLight ? 'light' : 'dark';
    this._syncUI();
  }

  _syncUI() {
    const d = this.dom;
    const g = this.game;

    d.btnModeArcade.classList.toggle('active', g.mode === 'arcade');
    d.btnModeFree.classList.toggle('active', g.mode === 'free');
    d.timerCol.style.display = g.mode === 'arcade' ? 'flex' : 'none';

    d.btnAudio.classList.toggle('active', this.audio.enabled);
    d.btnAudio.setAttribute('aria-pressed', String(this.audio.enabled));
    d.btnVectors.classList.toggle('active', g.tuning.showVectors);
    d.btnVectors.setAttribute('aria-pressed', String(g.tuning.showVectors));
    d.btnPhysics.classList.toggle('active', !d.physicsDrawer.classList.contains('hidden'));

    d.btnTheme.innerHTML = this.isLight
      ? '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M12.8 9.8A5.2 5.2 0 1 1 6.2 3.2a4.2 4.2 0 0 0 6.6 6.6z"/></svg>'
      : '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="8" cy="8" r="3.1"/><path d="M8 1.5v1.6M8 12.9v1.6M1.5 8h1.6M12.9 8h1.6M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M12.6 3.4l-1.1 1.1M4.5 11.5l-1.1 1.1"/></svg>';

    d.titleOverlay.classList.toggle('hidden', g.phase !== 'title');
    d.gameoverOverlay.classList.toggle('hidden', g.phase !== 'gameover');
    d.touchBar.classList.toggle('active', g.phase === 'playing');

    d.sliderAir.value = String(g.tuning.airDensity);
    d.readoutAir.textContent = `${g.tuning.airDensity.toFixed(2)}×`;
    d.sliderGrav.value = String(g.tuning.gravityScale);
    d.readoutGrav.textContent = `${g.tuning.gravityScale.toFixed(2)}×`;
    d.toggleVectors.checked = g.tuning.showVectors;
    d.togglePredictor.checked = g.tuning.showPredictor;
    d.toggleContours.checked = g.tuning.showContours;
    if (d.toggleChaser) d.toggleChaser.checked = g.tuning.chaserEnabled;
  }

  _updateHud() {
    const d = this.dom;
    const g = this.game;
    const pl = g.plane;
    const tel = g.telemetry;

    d.scoreVal.textContent = String(Math.round(g.score));
    d.comboVal.textContent = `×${g.combo}`;
    d.gatesVal.textContent = String(g.gatesCleared);
    if (d.killsVal) d.killsVal.textContent = String(g.chaserKills || 0);

    if (g.mode === 'arcade') {
      d.timerVal.textContent = `${g.timeLeft.toFixed(1)}s`;
      d.timerVal.className = 'stat-value font-mono-num' + (g.timeLeft < 10 ? ' danger' : '');
    }

    if (tel) {
      d.valAirspeed.textContent = `${Math.round(tel.airspeed * 100)} kt`;
      const sign = tel.alphaDeg >= 0 ? '+' : '';
      d.valAoA.textContent = `${sign}${tel.alphaDeg.toFixed(0)}°`;
      d.valAoA.style.color = tel.stalled ? 'var(--a8-danger)' : '';
      d.valGrav.textContent = `${tel.gravity.mag.toFixed(2)} g`;
      d.valRho.textContent = `${tel.rho.toFixed(2)} ρ`;

      const chLocked = Boolean(
        g.tuning.chaserEnabled &&
        g.chaser &&
        g.chaser.alive &&
        g.phase === 'playing' &&
        (g.chaser.lockCharge > 0.25 || g.chaser.burstRemaining > 0)
      );
      if (d.flagLock) d.flagLock.classList.toggle('visible', chLocked);
      d.flagStall.classList.toggle('visible', tel.stalled);
      d.flagWake.classList.toggle('visible', pl.inWake && !tel.stalled && !chLocked);
      d.flagGraze.classList.toggle('visible', pl.grazeIntensity > 0.12 && !tel.stalled && !chLocked);
    }

    const thrustPct = Math.round(pl.throttle * 100);
    if (d.valThrust) d.valThrust.textContent = `${thrustPct}%`;
    if (d.barThrust) {
      d.barThrust.style.width = `${thrustPct}%`;
      d.barThrust.classList.toggle('sage', thrustPct < 82);
    }

    if (d.barBoost) d.barBoost.style.width = `${Math.round(pl.boost * 100)}%`;

    for (let i = 0; i < 3; i++) {
      d.hullPips[i].classList.toggle('lost', g.mode === 'arcade' && i >= pl.hull);
    }
  }

  _handleResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const dpr = window.devicePixelRatio || 1;
    this.spacetime.resize(w, h, dpr);
    this.renderer.resize(w, h, dpr);

    // Ensure full 5-planet span (including Nyx's ±1.95 x, ±1.64 y confocal halo) fits cleanly across wide & narrow screens
    const aspect = w / Math.max(1, h);
    const minZoomForWidth = 2.48 / Math.max(0.42, aspect);
    this.baseZoom = Math.max(2.15, minZoomForWidth);
    this.camera.zoom = this.baseZoom;
  }

  _loop(now) {
    const rawDt = Math.min(0.05, Math.max(0.001, (now - this._lastRaf) / 1000));
    this._lastRaf = now;

    const controls = this._readControls(rawDt);
    const events = this.game.update(rawDt, controls);

    for (const ev of events) {
      if (ev.kind === 'gate') {
        this.audio.playGate(ev.combo);
      } else if (ev.kind === 'graze') {
        this.audio.playGraze();
      } else if (ev.kind === 'crash') {
        this.audio.playCrash();
      } else if (ev.kind === 'playerShot') {
        this.audio.playPlayerShot();
      } else if (ev.kind === 'chaserDamaged') {
        this.audio.playChaserDamaged();
      } else if (ev.kind === 'chaserShot') {
        this.audio.playLaserShot();
      } else if (ev.kind === 'hit') {
        this.audio.playHit();
      } else if (ev.kind === 'chaserKill') {
        this.audio.playChaserKill();
      } else if (ev.kind === 'gameover') {
        this.dom.goReason.textContent = ev.reason;
        this.dom.goScore.textContent = String(Math.round(this.game.score));
        this.dom.goGates.textContent = String(this.game.gatesCleared);
        this.dom.goBest.textContent = String(this.game.bestScore);
        this._syncUI();
      }
    }

    this.audio.updateFlight(this.game.plane, this.game.telemetry, this.game.phase === 'playing');

    // Subtle cinematic camera tracking leaning ~20% toward plane + impact shake
    const shakeX = this.game.screenShake > 0 ? (Math.random() - 0.5) * 0.09 * this.game.screenShake : 0;
    const shakeY = this.game.screenShake > 0 ? (Math.random() - 0.5) * 0.09 * this.game.screenShake : 0;
    const targetCamX = Math.max(-0.85, Math.min(0.85, this.game.plane.x * 0.22));
    const targetCamY = Math.max(-0.55, Math.min(0.55, this.game.plane.y * 0.22));
    this.camera.x += (targetCamX - this.camera.x) * Math.min(1, rawDt * 4.5) + shakeX;
    this.camera.y += (targetCamY - this.camera.y) * Math.min(1, rawDt * 4.5) + shakeY;

    // Render WebGL2 spacetime potential contours for all 5 planets
    const shaderBodies = this.game.planets.map((p) => ({
      x: p.x,
      y: p.y,
      mass: p.mass * this.game.tuning.gravityScale,
      isStar: p.fixed,
      isCompact: false,
    }));

    this.spacetime.render({
      bodies: shaderBodies,
      camera: this.camera,
      barycenter: { x: 0, y: 0 },
      coRotate: false,
      coRotOmega: 0,
      time: this.game.totalTime,
      isLight: this.isLight,
      showField: this.game.tuning.showContours,
      gwSource: null,
      ripples: this.game.ripples,
    });

    this.renderer.render(this.game, this.camera, this.isLight);
    this._updateHud();

    requestAnimationFrame((t) => this._loop(t));
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.__aero8 = new Aero8App();
});
