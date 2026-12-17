/**
 * Procedural Web Audio Aviation & Atmospheric Soundscape for AERO-8.
 *
 * Synthesizes:
 *  - Continuous engine / prop turbine drone modulated by throttle, boost, and airspeed
 *  - Continuous rushing airflow noise modulated by dynamic pressure q = 0.5 * rho * V^2
 *  - Subtle aerodynamic stall buffet vibration when |alpha| > 26 deg
 *  - Ascending Just-Lydian harmonic chimes on gate capture, graze shimmer, and crash thud
 */

const GATE_RATIOS = [1, 9 / 8, 5 / 4, 45 / 32, 3 / 2, 27 / 16, 15 / 8, 2];

export class AeroAudioEngine {
  constructor() {
    this.ctx = null;
    this.enabled = false;
    this.master = null;
    this.engineOsc1 = null;
    this.engineOsc2 = null;
    this.engineFilter = null;
    this.engineGain = null;
    this.windFilter = null;
    this.windGain = null;
    this.stallOsc = null;
    this.stallGain = null;
  }

  _init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;

    const ctx = new AC();
    const master = ctx.createGain();
    master.gain.value = 0.42;
    master.connect(ctx.destination);

    // 1. Warm engine harmonic synth
    const osc1 = ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc1.frequency.value = 72;

    const osc2 = ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.value = 144;

    const engFilter = ctx.createBiquadFilter();
    engFilter.type = 'lowpass';
    engFilter.frequency.value = 260;
    engFilter.Q.value = 2.2;

    const engGain = ctx.createGain();
    engGain.gain.value = 0.0;

    osc1.connect(engFilter);
    osc2.connect(engFilter);
    engFilter.connect(engGain);
    engGain.connect(master);
    osc1.start();
    osc2.start();

    // 2. Continuous rushing universal-air noise scaled by dynamic pressure q
    const len = ctx.sampleRate * 2;
    const noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = last * 0.65 + white * 0.35;
      data[i] = last;
    }

    const windSrc = ctx.createBufferSource();
    windSrc.buffer = noiseBuf;
    windSrc.loop = true;

    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 420;
    windFilter.Q.value = 0.9;

    const windGain = ctx.createGain();
    windGain.gain.value = 0.0;

    windSrc.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(master);
    windSrc.start();

    // 3. Stall buffet sub-rumble
    const stallOsc = ctx.createOscillator();
    stallOsc.type = 'sine';
    stallOsc.frequency.value = 28;
    const stallGain = ctx.createGain();
    stallGain.gain.value = 0.0;
    stallOsc.connect(stallGain);
    stallGain.connect(master);
    stallOsc.start();

    this.ctx = ctx;
    this.master = master;
    this.engineOsc1 = osc1;
    this.engineOsc2 = osc2;
    this.engineFilter = engFilter;
    this.engineGain = engGain;
    this.windFilter = windFilter;
    this.windGain = windGain;
    this.stallOsc = stallOsc;
    this.stallGain = stallGain;
    return true;
  }

  setEnabled(flag) {
    this.enabled = Boolean(flag);
    if (this.enabled) {
      this._init();
    } else if (this.ctx) {
      const now = this.ctx.currentTime;
      this.engineGain.gain.setTargetAtTime(0, now, 0.06);
      this.windGain.gain.setTargetAtTime(0, now, 0.06);
      this.stallGain.gain.setTargetAtTime(0, now, 0.05);
    }
  }

  updateFlight(plane, tel, isPlaying) {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;

    if (!isPlaying || !tel) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.1);
      this.windGain.gain.setTargetAtTime(0, now, 0.1);
      this.stallGain.gain.setTargetAtTime(0, now, 0.08);
      return;
    }

    const boost = tel.boostActive ? 1 : 0;
    const baseHz = 62 + plane.throttle * 52 + boost * 42 + tel.airspeed * 14;
    this.engineOsc1.frequency.setTargetAtTime(baseHz, now, 0.05);
    this.engineOsc2.frequency.setTargetAtTime(baseHz * 2.01, now, 0.05);
    this.engineFilter.frequency.setTargetAtTime(170 + plane.throttle * 280 + boost * 620, now, 0.05);
    this.engineGain.gain.setTargetAtTime(plane.throttle * 0.11 + boost * 0.06, now, 0.06);

    // Airflow rushing scales organically with real dynamic pressure q = 0.5 * rho * V^2
    const qNorm = Math.min(1.6, tel.q * 0.45);
    const windVol = Math.min(0.32, qNorm * 0.14 + plane.grazeIntensity * 0.12);
    const windFreq = 260 + qNorm * 880 + plane.grazeIntensity * 550;
    this.windFilter.frequency.setTargetAtTime(windFreq, now, 0.06);
    this.windGain.gain.setTargetAtTime(windVol, now, 0.07);

    // Aerodynamic stall buffet tremor
    const stallVol = tel.stalled ? Math.min(0.22, tel.stallFactor * 0.18) : 0;
    this.stallGain.gain.setTargetAtTime(stallVol, now, 0.04);
  }

  playGate(combo = 1) {
    if (!this.enabled || !this._init()) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const ratio = GATE_RATIOS[Math.min(GATE_RATIOS.length - 1, Math.max(0, combo - 1))];
    const root = 261.63 * ratio;

    [root, root * 1.5].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.04);

      g.gain.setValueAtTime(0.0001, now + idx * 0.04);
      g.gain.linearRampToValueAtTime(idx === 0 ? 0.18 : 0.11, now + idx * 0.04 + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0005, now + idx * 0.04 + 0.65);

      osc.connect(g);
      g.connect(this.master);
      osc.start(now + idx * 0.04);
      osc.stop(now + idx * 0.04 + 0.7);
    });
  }

  playGraze() {
    if (!this.enabled || !this._init()) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.18);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.075, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0005, now + 0.25);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.28);
  }

  playCrash() {
    if (!this.enabled || !this._init()) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.35);
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.0005, now + 0.45);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.48);
  }

  playLaserShot() {
    if (!this.enabled || !this._init()) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(165, now + 0.085);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.085, now + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0005, now + 0.095);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  playHit() {
    if (!this.enabled || !this._init()) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.18);
    g.gain.setValueAtTime(0.2, now);
    g.gain.exponentialRampToValueAtTime(0.0005, now + 0.22);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  playChaserKill() {
    if (!this.enabled || !this._init()) return;
    this.playCrash();
    this.playGate(6);
  }

  playPlayerShot() {
    if (!this.enabled || !this._init()) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(840, now);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.07);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.095, now + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0005, now + 0.08);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.095);
  }

  playChaserDamaged() {
    if (!this.enabled || !this._init()) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(640, now + 0.09);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.11, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0005, now + 0.12);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.14);
  }
}
