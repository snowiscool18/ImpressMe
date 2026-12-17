import { v3, quat } from './math3d.js';
import { AeroGameEngine3D } from './engine3d.js';
import { Aero3DRenderer } from './renderer3d.js';
import { Aero3DHudOverlay } from './hud2d.js';
import { AeroAudioEngine } from '../game/aero-audio.js';

const CAMERA_MODES = ['chase', 'cockpit', 'tactical'];
const CAMERA_LABELS = { chase: 'Chase 3D', cockpit: 'Cockpit', tactical: 'Tactical' };

class Aero83DApp {
  constructor() {
    this.renderer = new Aero3DRenderer(document.getElementById('gl3d-canvas'));
    this.hud = new Aero3DHudOverlay(document.getElementById('hud-canvas'));
    this.game = new AeroGameEngine3D();
    this.audio = new AeroAudioEngine();

    this.isLight = document.documentElement.classList.contains('light');
    this._userPinnedTheme = false;
    this.cameraMode = 'chase';

    this.keys = new Set();
    this.touchInput = { pitchUp: false, pitchDown: false, rollLeft: false, rollRight: false, boost: false, brake: false };

    // Smoothed 3D camera state
    this.cam = {
      eye: { x: 0.4, y: 2.15, z: 4.35 },
      target: { x: 0, y: -0.1, z: 0 },
      up: { x: 0, y: 1, z: 0 },
      fovRad: (56 * Math.PI) / 180,
    };

    this._cacheDom();
    this._bindUI();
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
      timerCol: $('col-timer'),
      timerVal: $('val-timer'),
      btnModeArcade: $('btn-mode-arcade'),
      btnModeFree: $('btn-mode-free'),
      btnCamera: $('btn-camera'),
      btnVectors: $('btn-vectors'),
      btnPhysics: $('btn-physics'),
      btnAudio: $('btn-audio'),
      btnTheme: $('btn-theme'),
      btnRestart: $('btn-restart'),
      valAirspeed: $('val-airspeed'),
      valAoA: $('val-aoa'),
      valGrav: $('val-grav'),
      valRho: $('val-rho'),
      barBoost: $('bar-boost'),
      hullPips: [$('hull-1'), $('hull-2'), $('hull-3')],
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
      toggleInvert: $('toggle-invert'),
      toggleVectors: $('toggle-vectors'),
      togglePredictor: $('toggle-predictor'),
      toggleWell: $('toggle-well'),
      touchBar: $('touch-controls'),
      touchUp: $('touch-up'),
      touchDown: $('touch-down'),
      touchLeft: $('touch-left'),
      touchRight: $('touch-right'),
      touchBrake: $('touch-brake'),
      touchBoost: $('touch-boost'),
    };
  }

  _bindUI() {
    const d = this.dom;
    const startRun = (mode) => {
      this.game.mode = mode;
      this.game.reset('playing');
      this._snapCameraToPlane();
      this._syncUI();
    };

    d.btnStartArcade.addEventListener('click', () => startRun('arcade'));
    d.btnStartFree.addEventListener('click', () => startRun('free'));
    d.btnFlyAgain.addEventListener('click', () => startRun(this.game.mode));
    d.btnModeArcade.addEventListener('click', () => startRun('arcade'));
    d.btnModeFree.addEventListener('click', () => startRun('free'));
    d.btnRestart.addEventListener('click', () => startRun(this.game.mode));

    d.btnCamera.addEventListener('click', () => this.cycleCamera());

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
    d.toggleInvert.addEventListener('change', (e) => {
      this.game.tuning.invertPitch = e.target.checked;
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
    d.toggleWell.addEventListener('change', (e) => {
      this.game.tuning.showWellMesh = e.target.checked;
      this._syncUI();
    });
  }

  cycleCamera() {
    const idx = CAMERA_MODES.indexOf(this.cameraMode);
    this.cameraMode = CAMERA_MODES[(idx + 1) % CAMERA_MODES.length];
    this._syncUI();
  }

  _bindInputs() {
    window.addEventListener('keydown', (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      const code = e.code;

      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space', 'Tab'].includes(code)) {
        e.preventDefault();
      }

      if (
        this.game.phase === 'title' &&
        ['Space', 'Enter', 'KeyW', 'KeyS', 'KeyA', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)
      ) {
        this.game.reset('playing');
        this._snapCameraToPlane();
        this._syncUI();
      }

      if (this.game.phase === 'gameover' && (code === 'KeyR' || code === 'Space' || code === 'Enter')) {
        this.game.reset('playing');
        this._snapCameraToPlane();
        this._syncUI();
        return;
      }

      if (code === 'KeyR' && this.game.phase === 'playing') {
        this.game.reset('playing');
        this._snapCameraToPlane();
        this._syncUI();
        return;
      }

      if (code === 'Tab') {
        this.cycleCamera();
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

      this.keys.add(code);
    });

    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.touchInput = { pitchUp: false, pitchDown: false, rollLeft: false, rollRight: false, boost: false, brake: false };
    });

    const bindHold = (el, key) => {
      if (!el) return;
      const on = (e) => { e.preventDefault(); this.touchInput[key] = true; el.classList.add('pressed'); };
      const off = (e) => { e.preventDefault(); this.touchInput[key] = false; el.classList.remove('pressed'); };
      el.addEventListener('pointerdown', on);
      el.addEventListener('pointerup', off);
      el.addEventListener('pointercancel', off);
      el.addEventListener('pointerleave', off);
    };

    bindHold(this.dom.touchUp, 'pitchUp');
    bindHold(this.dom.touchDown, 'pitchDown');
    bindHold(this.dom.touchLeft, 'rollLeft');
    bindHold(this.dom.touchRight, 'rollRight');
    bindHold(this.dom.touchBrake, 'brake');
    bindHold(this.dom.touchBoost, 'boost');
  }

  _readControls() {
    const upKey = this.keys.has('KeyW') || this.keys.has('ArrowUp') || this.touchInput.pitchUp;
    const downKey = this.keys.has('KeyS') || this.keys.has('ArrowDown') || this.touchInput.pitchDown;
    const rawPitch = (upKey ? 1 : 0) - (downKey ? 1 : 0);
    const pitch = this.game.tuning.invertPitch ? -rawPitch : rawPitch;

    const rollLeft = this.keys.has('KeyA') || this.keys.has('ArrowLeft') || this.touchInput.rollLeft;
    const rollRight = this.keys.has('KeyD') || this.keys.has('ArrowRight') || this.touchInput.rollRight;
    const roll = (rollRight ? 1 : 0) - (rollLeft ? 1 : 0);

    const yawLeft = this.keys.has('KeyQ');
    const yawRight = this.keys.has('KeyE');
    const yaw = (yawLeft ? 1 : 0) - (yawRight ? 1 : 0);

    return {
      pitch,
      roll,
      yaw,
      boost: this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.keys.has('Space') || this.touchInput.boost,
      airbrake: this.keys.has('KeyC') || this.keys.has('ControlLeft') || this.keys.has('KeyX') || this.touchInput.brake,
    };
  }

  _snapCameraToPlane() {
    const pl = this.game.plane;
    const { up, forward } = quat.basis(pl.quat);
    this.cam.eye = v3.add(v3.sub(pl.pos, v3.scale(forward, 0.78)), v3.scale(up, 0.22));
    this.cam.target = v3.add(pl.pos, v3.scale(forward, 1.4));
    this.cam.up = v3.norm(v3.lerp({ x: 0, y: 1, z: 0 }, up, 0.5));
  }

  _updateCamera(dt) {
    const pl = this.game.plane;
    const tel = this.game.telemetry;
    const { up, forward } = quat.basis(pl.quat);
    const shake = this.game.screenShake > 0 ? 0.045 * this.game.screenShake : 0;
    const jitter = shake > 0
      ? { x: (Math.random() - 0.5) * shake, y: (Math.random() - 0.5) * shake, z: (Math.random() - 0.5) * shake }
      : { x: 0, y: 0, z: 0 };

    if (this.game.phase === 'title') {
      // Sweeping cinematic 3D vista framing all 3 planets cleanly in the upper viewport above the launch dock
      const a = this.game.totalTime * 0.14;
      const desiredEye = {
        x: Math.sin(a) * 1.45,
        y: 1.65 + Math.sin(a * 0.7) * 0.22,
        z: 4.15 + Math.cos(a) * 0.4,
      };
      this.cam.eye = v3.lerp(this.cam.eye, desiredEye, Math.min(1, dt * 3));
      this.cam.target = v3.lerp(this.cam.target, { x: 0, y: -0.78, z: 0 }, Math.min(1, dt * 3));
      this.cam.up = v3.norm(v3.lerp(this.cam.up, { x: 0, y: 1, z: 0 }, Math.min(1, dt * 4)));
      this.cam.fovRad += (((52 * Math.PI) / 180) - this.cam.fovRad) * Math.min(1, dt * 4);
      return;
    }

    if (this.cameraMode === 'cockpit') {
      const noseCam = v3.add(v3.add(pl.pos, v3.scale(forward, 0.05)), v3.scale(up, 0.032));
      this.cam.eye = v3.add(noseCam, jitter);
      this.cam.target = v3.add(noseCam, v3.scale(forward, 4.0));
      this.cam.up = up;
      const targetFov = ((tel && tel.boostActive ? 74 : 62) * Math.PI) / 180;
      this.cam.fovRad += (targetFov - this.cam.fovRad) * Math.min(1, dt * 6);
      return;
    }

    if (this.cameraMode === 'tactical') {
      const span = Math.max(0, v3.len(pl.pos) - 2.0);
      const desiredEye = {
        x: pl.pos.x * 0.35,
        y: 2.85 + span * 0.55,
        z: 4.45 + span * 0.85 + pl.pos.z * 0.25,
      };
      const desiredTarget = { x: pl.pos.x * 0.3, y: pl.pos.y * 0.2 - 0.18, z: pl.pos.z * 0.3 };
      this.cam.eye = v3.add(v3.lerp(this.cam.eye, desiredEye, Math.min(1, dt * 4.5)), jitter);
      this.cam.target = v3.lerp(this.cam.target, desiredTarget, Math.min(1, dt * 5));
      this.cam.up = v3.norm(v3.lerp(this.cam.up, { x: 0, y: 1, z: 0 }, Math.min(1, dt * 5)));
      this.cam.fovRad += (((54 * Math.PI) / 180) - this.cam.fovRad) * Math.min(1, dt * 5);
      return;
    }

    // Dynamic 3D Chase Camera (responsive spring behind tail, partial horizon roll coupling)
    const speedStretch = tel ? Math.min(0.22, tel.airspeed * 0.08) : 0;
    const distBack = 0.72 + speedStretch;
    const liftUp = 0.20;
    const desiredEye = v3.add(v3.sub(pl.pos, v3.scale(forward, distBack)), v3.scale(up, liftUp));
    const desiredTarget = v3.add(pl.pos, v3.scale(forward, 1.35));
    const desiredUp = v3.norm(v3.lerp({ x: 0, y: 1, z: 0 }, up, 0.55));

    const smoothPos = Math.min(1, dt * 9.5);
    const smoothLook = Math.min(1, dt * 13);
    this.cam.eye = v3.add(v3.lerp(this.cam.eye, desiredEye, smoothPos), jitter);
    this.cam.target = v3.lerp(this.cam.target, desiredTarget, smoothLook);
    this.cam.up = v3.norm(v3.lerp(this.cam.up, desiredUp, Math.min(1, dt * 6.5)));

    const targetFov = ((tel && tel.boostActive ? 72 : 58) * Math.PI) / 180;
    this.cam.fovRad += (targetFov - this.cam.fovRad) * Math.min(1, dt * 6);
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

    d.btnCamera.textContent = CAMERA_LABELS[this.cameraMode];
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
    d.toggleInvert.checked = g.tuning.invertPitch;
    d.toggleVectors.checked = g.tuning.showVectors;
    d.togglePredictor.checked = g.tuning.showPredictor;
    d.toggleWell.checked = g.tuning.showWellMesh;
  }

  _updateHud() {
    const d = this.dom;
    const g = this.game;
    const pl = g.plane;
    const tel = g.telemetry;

    d.scoreVal.textContent = String(Math.round(g.score));
    d.comboVal.textContent = `×${g.combo}`;
    d.gatesVal.textContent = String(g.gatesCleared);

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

      d.flagStall.classList.toggle('visible', tel.stalled);
      d.flagWake.classList.toggle('visible', pl.inWake && !tel.stalled);
      d.flagGraze.classList.toggle('visible', pl.grazeIntensity > 0.12 && !tel.stalled);
    }

    d.barBoost.style.width = `${Math.round(pl.boost * 100)}%`;
    for (let i = 0; i < 3; i++) {
      d.hullPips[i].classList.toggle('lost', g.mode === 'arcade' && i >= pl.hull);
    }
  }

  _handleResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const dpr = window.devicePixelRatio || 1;
    this.renderer.resize(w, h, dpr);
    this.hud.resize(w, h, dpr);
  }

  _loop(now) {
    const rawDt = Math.min(0.05, Math.max(0.001, (now - this._lastRaf) / 1000));
    this._lastRaf = now;

    const controls = this._readControls();
    const events = this.game.update(rawDt, controls);

    for (const ev of events) {
      if (ev.kind === 'gate') this.audio.playGate(ev.combo);
      else if (ev.kind === 'graze') this.audio.playGraze();
      else if (ev.kind === 'crash') this.audio.playCrash();
      else if (ev.kind === 'gameover') {
        this.dom.goReason.textContent = ev.reason;
        this.dom.goScore.textContent = String(Math.round(this.game.score));
        this.dom.goGates.textContent = String(this.game.gatesCleared);
        this.dom.goBest.textContent = String(this.game.bestScore);
        this._syncUI();
      }
    }

    this.audio.updateFlight(this.game.plane, this.game.telemetry, this.game.phase === 'playing');
    this._updateCamera(rawDt);

    const hideAircraft = this.cameraMode === 'cockpit' && this.game.phase === 'playing';
    const vp = this.renderer.render(this.game, this.cam, this.isLight, hideAircraft);
    this.hud.render(this.game, vp, this.cameraMode, this.isLight);
    this._updateHud();

    requestAnimationFrame((t) => this._loop(t));
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.__aero83d = new Aero83DApp();
});
