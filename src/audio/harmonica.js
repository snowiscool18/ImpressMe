/**
 * Procedural Polyphonic Orbital Audio Engine (Web Audio API).
 *
 * Synthesizes warm acoustic plucks via discrete Karplus–Strong string modeling,
 * layered with soft harmonic overtones and a procedurally generated stereo
 * convolution reverb tail. Zero external audio assets required.
 */

const SCALES = {
  lydian: [1, 9 / 8, 5 / 4, 45 / 32, 3 / 2, 27 / 16, 15 / 8],
  pentatonic: [1, 9 / 8, 5 / 4, 3 / 2, 5 / 3],
  dorian: [1, 9 / 8, 6 / 5, 4 / 3, 3 / 2, 5 / 3, 9 / 5],
};

export class OrbitalHarmonica {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.dry = null;
    this.wet = null;
    this.convolver = null;
    this.enabled = false;
    this.scaleName = 'lydian';
    this.rootHz = 130.81; // C3
    this._lastTriggerMs = 0;
    this._bufferCache = new Map();
  }

  _ensureContext() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return true;
    }

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return false;

    const ctx = new AudioCtx();
    const master = ctx.createGain();
    master.gain.value = 0.55;

    // Gentle soft-clip / dynamics compressor to guarantee clean polyphony
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 18;
    comp.ratio.value = 4;
    comp.attack.value = 0.008;
    comp.release.value = 0.25;

    const dry = ctx.createGain();
    dry.gain.value = 0.62;

    const wet = ctx.createGain();
    wet.gain.value = 0.48;

    const convolver = ctx.createConvolver();
    convolver.buffer = this._createReverbImpulse(ctx, 2.7, 2.9);

    dry.connect(comp);
    wet.connect(convolver);
    convolver.connect(comp);
    comp.connect(master);
    master.connect(ctx.destination);

    this.ctx = ctx;
    this.master = master;
    this.dry = dry;
    this.wet = wet;
    this.convolver = convolver;
    return true;
  }

  _createReverbImpulse(ctx, durationSec, decay) {
    const rate = ctx.sampleRate;
    const length = Math.floor(rate * durationSec);
    const impulse = ctx.createBuffer(2, length, rate);

    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < length; i++) {
        const t = i / length;
        const env = Math.pow(1 - t, decay) * Math.min(1, i / (rate * 0.012));
        const noise = Math.random() * 2 - 1;
        // One-pole lowpass darkening over tail for warm wooden chamber resonance
        const coeff = 0.28 + 0.55 * t;
        lp = lp * coeff + noise * (1 - coeff);
        data[i] = lp * env;
      }
    }
    return impulse;
  }

  setEnabled(flag) {
    this.enabled = Boolean(flag);
    if (this.enabled) {
      this._ensureContext();
    }
  }

  setScale(name) {
    if (SCALES[name]) {
      this.scaleName = name;
    }
  }

  _quantizeFrequency(normalizedPitch) {
    const scale = SCALES[this.scaleName] || SCALES.lydian;
    const clamped = Math.max(0, Math.min(0.999, normalizedPitch));
    const totalDegrees = scale.length * 3; // 3 full octaves (C3 -> C6)
    const idx = Math.floor(clamped * totalDegrees);
    const octave = Math.floor(idx / scale.length);
    const deg = idx % scale.length;
    return this.rootHz * Math.pow(2, octave) * scale[deg];
  }

  /**
   * Generate a discrete Karplus–Strong plucked string AudioBuffer at exact frequency.
   */
  _getKarplusBuffer(freqHz, durationSec = 2.1, damping = 0.994) {
    const key = `${Math.round(freqHz * 10)}_${Math.round(damping * 1000)}`;
    if (this._bufferCache.has(key)) {
      return this._bufferCache.get(key);
    }

    const ctx = this.ctx;
    const sr = ctx.sampleRate;
    const length = Math.floor(sr * durationSec);
    const period = Math.max(8, Math.round(sr / freqHz));
    const buf = ctx.createBuffer(1, length, sr);
    const out = buf.getChannelData(0);

    // Warm plucked excitation burst (filtered noise + soft sine fundamental)
    const delay = new Float32Array(period);
    let smooth = 0;
    for (let i = 0; i < period; i++) {
      const n = Math.random() * 2 - 1;
      smooth = smooth * 0.52 + n * 0.48;
      delay[i] = smooth * 0.68 + Math.sin((2 * Math.PI * i) / period) * 0.32;
    }

    let ptr = 0;
    let prev = delay[period - 1];
    for (let i = 0; i < length; i++) {
      const cur = delay[ptr];
      const next = 0.5 * (cur + prev) * damping;
      delay[ptr] = next;
      prev = cur;
      // Soft attack taper over first 3ms to remove click
      const env = i < 120 ? i / 120 : 1;
      out[i] = cur * env;
      ptr = (ptr + 1) % period;
    }

    if (this._bufferCache.size > 72) {
      const oldest = this._bufferCache.keys().next().value;
      this._bufferCache.delete(oldest);
    }
    this._bufferCache.set(key, buf);
    return buf;
  }

  _playPluck(freqHz, velocity = 0.5, pan = 0, duration = 2.0) {
    if (!this.enabled || !this._ensureContext()) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = this._getKarplusBuffer(freqHz, duration, 0.9945);

    const gain = ctx.createGain();
    const vol = Math.min(0.26, Math.max(0.03, velocity * 0.22));
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.0006, now + duration);

    const panner = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (panner) {
      panner.pan.setValueAtTime(Math.max(-0.85, Math.min(0.85, pan)), now);
      src.connect(gain);
      gain.connect(panner);
      panner.connect(this.dry);
      panner.connect(this.wet);
    } else {
      src.connect(gain);
      gain.connect(this.dry);
      gain.connect(this.wet);
    }

    src.start(now);
    src.stop(now + duration + 0.05);

    // Subtle glass-harmonic overtone chime (octave or fifth above)
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freqHz * 2, now);
    const overtoneGain = ctx.createGain();
    overtoneGain.gain.setValueAtTime(0.0001, now);
    overtoneGain.gain.linearRampToValueAtTime(vol * 0.18, now + 0.018);
    overtoneGain.gain.exponentialRampToValueAtTime(0.0004, now + duration * 0.65);

    osc.connect(overtoneGain);
    overtoneGain.connect(this.wet);
    osc.start(now);
    osc.stop(now + duration * 0.7);
  }

  /**
   * Trigger a harmonic pluck when a body reaches orbital periapsis (closest approach).
   */
  triggerPeriapsis(body, distance, speed, pan = 0) {
    if (!this.enabled) return;
    const nowMs = performance.now();
    if (nowMs - this._lastTriggerMs < 110) return;
    this._lastTriggerMs = nowMs;

    // Closer orbits and lighter bodies chime higher; heavier/outer bodies resonate deeper
    const distScore = 1 - Math.min(1, Math.log(1 + distance * 1.1) / 1.75);
    const massBias = body.mass > 0.5 ? -0.22 : body.mass > 0.04 ? -0.06 : 0.08;
    const freq = this._quantizeFrequency(distScore + massBias);
    const vel = Math.min(1.0, 0.25 + speed * 0.26);
    this._playPluck(freq, vel, pan, 2.2);
  }

  /**
   * Gentle resonant pluck when releasing a newly launched body.
   */
  triggerLaunch(body, speed, pan = 0) {
    if (!this.enabled) return;
    const pitch = body.isCompact ? 0.14 : body.isStar ? 0.28 : body.type === 'giant' ? 0.48 : 0.72;
    const freq = this._quantizeFrequency(pitch);
    this._playPluck(freq, Math.min(0.85, 0.35 + speed * 0.2), pan, 1.9);
  }

  /**
   * Deep resonant sub-harmonic gong + harmonic fifth on gravitational merger.
   */
  triggerMerger(intensity = 0.8, pan = 0) {
    if (!this.enabled || !this._ensureContext()) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    const baseFreq = this.rootHz * 0.5; // C2 (~65.4 Hz)
    const freqs = [baseFreq, baseFreq * 1.5, baseFreq * 2.01];

    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      osc.type = idx === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(f * 1.06, now);
      osc.frequency.exponentialRampToValueAtTime(f, now + 0.18);

      const g = ctx.createGain();
      const peak = (idx === 0 ? 0.24 : 0.09) * Math.min(1.2, intensity);
      g.gain.setValueAtTime(0.0005, now);
      g.gain.linearRampToValueAtTime(peak, now + 0.025);
      g.gain.exponentialRampToValueAtTime(0.0005, now + 2.8 - idx * 0.4);

      const panner = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      if (panner) {
        panner.pan.setValueAtTime(Math.max(-0.7, Math.min(0.7, pan)), now);
        osc.connect(g);
        g.connect(panner);
        panner.connect(this.dry);
        panner.connect(this.wet);
      } else {
        osc.connect(g);
        g.connect(this.dry);
        g.connect(this.wet);
      }

      osc.start(now);
      osc.stop(now + 2.9);
    });
  }

  /**
   * Delicate cascading crystalline arpeggio when a body shreds past the Roche limit.
   */
  triggerRoche(pan = 0) {
    if (!this.enabled || !this._ensureContext()) return;
    const offsets = [0.58, 0.68, 0.77, 0.86, 0.94];
    offsets.forEach((normPitch, idx) => {
      setTimeout(() => {
        if (!this.enabled) return;
        const freq = this._quantizeFrequency(normPitch);
        this._playPluck(freq, 0.34 - idx * 0.04, pan + (idx - 2) * 0.12, 1.4);
      }, idx * 55);
    });
  }
}
