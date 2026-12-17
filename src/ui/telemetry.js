import { computeOsculatingElements } from '../physics/orbital.js';

function formatSci(val) {
  if (!Number.isFinite(val)) return '—';
  const abs = Math.abs(val);
  if (abs === 0) return '0.00';
  if (abs < 1e-3 || abs >= 1e4) {
    return val.toExponential(2);
  }
  return val.toFixed(4);
}

/**
 * Manages the collapsible Scientific Telemetry & Body Inspector drawer,
 * live Hamiltonian conservation metrics, sparkline / Lyapunov plotter,
 * and numerical integrator switcher.
 */
export class TelemetryPanel {
  constructor(elements, callbacks) {
    this.el = elements;
    this.cb = callbacks;
    this.history = [];
    this.maxHistory = 140;
    this.sparkCtx = this.el.sparkCanvas.getContext('2d');
    this._bind();
  }

  _bind() {
    this.el.closeBtn.addEventListener('click', () => this.cb.onClose());

    this.el.integratorBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const method = btn.dataset.integrator;
        this.cb.onChangeIntegrator(method);
      });
    });

    this.el.scaleBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const scale = btn.dataset.scale;
        this.cb.onChangeScale(scale);
      });
    });

    this.el.speedSlider.addEventListener('input', (e) => {
      this.cb.onChangeSpeed(parseFloat(e.target.value));
    });

    this.el.rocheToggle.addEventListener('change', (e) => {
      this.cb.onToggleRoche(e.target.checked);
    });

    this.el.followBtn.addEventListener('click', () => this.cb.onFollowSelected());
    this.el.kickBtn.addEventListener('click', () => this.cb.onKickSelected());
    this.el.ringBtn.addEventListener('click', () => this.cb.onSpawnRingSelected());
    this.el.deleteBtn.addEventListener('click', () => this.cb.onDeleteSelected());
  }

  resetHistory() {
    this.history.length = 0;
  }

  recordSample(sample) {
    this.history.push(sample);
    if (this.history.length > this.maxHistory) {
      this.history.shift();
    }
  }

  syncSettings(state) {
    this.el.integratorBtns.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.integrator === state.integrator);
    });
    this.el.scaleBtns.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.scale === state.audioScale);
    });
    this.el.speedSlider.value = String(state.timeScale);
    this.el.speedReadout.textContent = `${state.timeScale.toFixed(2)}×`;
    this.el.rocheToggle.checked = state.allowRoche;
  }

  update(state) {
    const { invariants, initialEnergy, simTime, timeDir, bodies, selectedId, followId, isLight, lyapunovDist } = state;

    const denom = Math.max(1e-6, Math.abs(initialEnergy));
    const relDrift = Math.abs(invariants.E - initialEnergy) / denom;

    // Update dock badge even when drawer is collapsed
    const driftText = relDrift < 1e-12 ? '<1e-12' : relDrift.toExponential(1);
    this.el.dockDriftBadge.textContent = `ΔE ${driftText}`;
    this.el.dockDriftBadge.classList.remove('warn', 'danger');
    if (relDrift > 1e-2) this.el.dockDriftBadge.classList.add('danger');
    else if (relDrift > 1e-4) this.el.dockDriftBadge.classList.add('warn');

    if (this.el.drawer.classList.contains('hidden')) return;

    this.el.valEnergy.textContent = formatSci(invariants.E);
    this.el.valDrift.textContent = driftText;
    this.el.valDrift.className = 'metric-val font-mono-num ' + (relDrift > 1e-2 ? 'danger' : relDrift > 1e-4 ? 'warn' : 'good');
    this.el.valAngMom.textContent = formatSci(invariants.L);
    this.el.valVirial.textContent = invariants.virial.toFixed(3);
    this.el.valTime.textContent = `${simTime.toFixed(2)} (${timeDir < 0 ? 'REV' : 'FWD'})`;
    this.el.valCounts.textContent = `${bodies.length} bodies · ${state.particleCount} dust`;

    // Sparkline title & plot
    const isChaos = lyapunovDist !== null && Number.isFinite(lyapunovDist);
    if (isChaos) {
      this.el.sparkTitle.textContent = `Lyapunov log₁₀|Δr|`;
      this.el.sparkReadout.textContent = lyapunovDist.toExponential(2);
    } else {
      this.el.sparkTitle.textContent = `Energy Drift log₁₀|ΔE/E₀|`;
      this.el.sparkReadout.textContent = driftText;
    }

    this._drawSparkline(isChaos, isLight);

    // Selected body inspector
    const selected = bodies.find((b) => b.id === selectedId) || null;
    if (!selected) {
      this.el.inspectorEmpty.style.display = 'block';
      this.el.inspectorBody.style.display = 'none';
    } else {
      this.el.inspectorEmpty.style.display = 'none';
      this.el.inspectorBody.style.display = 'flex';
      this.el.selName.textContent = `${selected.name} (${selected.type})`;
      this.el.selMass.textContent = selected.mass < 0.001 ? selected.mass.toExponential(1) : selected.mass.toFixed(3);
      this.el.selSpeed.textContent = Math.hypot(selected.vx, selected.vy).toFixed(3);

      const orb = computeOsculatingElements(selected, bodies);
      if (orb) {
        this.el.selEcc.textContent = orb.eccentricity.toFixed(3);
        this.el.selAxis.textContent = Number.isFinite(orb.semiMajorAxis) ? orb.semiMajorAxis.toFixed(3) : '∞';
        this.el.selPeriod.textContent = Number.isFinite(orb.period) ? orb.period.toFixed(2) : 'Unbound';
        this.el.selPrimary.textContent = orb.primaryName;
      } else {
        this.el.selEcc.textContent = '—';
        this.el.selAxis.textContent = '—';
        this.el.selPeriod.textContent = '—';
        this.el.selPrimary.textContent = 'Isolated';
      }
      this.el.followBtn.classList.toggle('active', followId === selected.id);
      this.el.followBtn.textContent = followId === selected.id ? 'Following' : 'Follow';
    }
  }

  _drawSparkline(isChaos, isLight) {
    const canvas = this.el.sparkCanvas;
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(10, Math.floor(rect.width * dpr));
    const h = Math.max(10, Math.floor(rect.height * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }

    const ctx = this.sparkCtx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const cw = rect.width;
    const ch = rect.height;
    ctx.clearRect(0, 0, cw, ch);

    if (this.history.length < 2) return;

    const vals = this.history.map((s) => {
      if (isChaos) {
        return Math.log10(Math.max(1e-7, s.lyapunov ?? 1e-7));
      }
      return Math.log10(Math.max(1e-13, s.relDrift));
    });

    const minY = isChaos ? -6 : -12;
    const maxY = isChaos ? 1.2 : 0.5;

    // Reference hairline ticks
    ctx.strokeStyle = isLight ? 'rgba(60, 50, 40, 0.12)' : 'rgba(235, 224, 206, 0.1)';
    ctx.lineWidth = 1;
    for (let g = 1; g <= 3; g++) {
      const y = (ch * g) / 4;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(cw, y);
      ctx.stroke();
    }

    const strokeCol = isChaos
      ? isLight
        ? '#B53A2E'
        : '#F07167'
      : isLight
        ? '#247868'
        : '#7EC4B5';

    const fillCol = isChaos
      ? isLight
        ? 'rgba(181, 58, 46, 0.14)'
        : 'rgba(240, 113, 103, 0.16)'
      : isLight
        ? 'rgba(36, 120, 104, 0.14)'
        : 'rgba(126, 196, 181, 0.16)';

    ctx.beginPath();
    for (let i = 0; i < vals.length; i++) {
      const x = (i / (this.maxHistory - 1)) * cw;
      const norm = Math.max(0, Math.min(1, (vals[i] - minY) / (maxY - minY)));
      const y = ch - 6 - norm * (ch - 12);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = strokeCol;
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Subtle shaded area under curve
    const lastX = ((vals.length - 1) / (this.maxHistory - 1)) * cw;
    ctx.lineTo(lastX, ch);
    ctx.lineTo(0, ch);
    ctx.closePath();
    ctx.fillStyle = fillCol;
    ctx.fill();
  }
}
