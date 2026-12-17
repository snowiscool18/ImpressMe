# APHELION

**A real-time 4th-order symplectic N-body gravitational observatory, GPU spacetime potential renderer, and polyphonic orbital instrument.**

Zero external runtime dependencies. Pure ES modules, WebGL2 shaders, Web Audio API physical modeling, and a Node-native astrodynamics test suite.

---

## Highlights

### 1. Symplectic Physics & Exact Astrodynamics (`src/physics/`)
- **4th-Order Yoshida Symplectic Integrator** (`yoshida4`): Triple-jump Forest–Ruth coefficients conserving total Hamiltonian energy to $\Delta E / |E_0| \sim 10^{-10}$ and angular momentum to $< 10^{-12}$, with **exact algebraic time-reversibility** (press `R` to run orbits backward to their initial state).
- **Live Integrator Switcher**: Toggle live between **Yoshida 4th-Order**, **Velocity Verlet (2nd-Order)**, and **Forward Euler (1st-Order)** inside the Telemetry drawer to observe secular non-symplectic energy drift in real time.
- **Exact Newton–Raphson Lagrange Solver**: Solves the restricted three-body collinear quintic equation to machine precision ($< 10^{-10}$ force residual) for $L_1, L_2, L_3$ alongside exact equilateral $L_4, L_5$ equilibria with live Routh stability classification ($\mu < 0.03852$).
- **Real-Time Predictive Slingshot Rollout**: Click and drag anywhere to launch planets, gas giants, stars, or black-hole singularities—an isolated symplectic rollout previews 260 future steps in real time (`BOUND ORBIT`, `ESCAPE`, `ROCHE SHRED`, or `IMPACT`). Hold `Shift` or toggle **Auto-Orbit** for instantaneous circular orbital velocity $v = \sqrt{GM/r}$.
- **Roche-Limit Tidal Disruption & Momentum-Conserving Mergers**: Bodies crossing a star's or singularity's fluid Roche radius $d_R = 2.44 R_M (\rho_M / \rho_m)^{1/3}$ shred into co-orbiting streams of glowing tidal debris.

### 2. Curated Peer-Reviewed Presets (`src/physics/presets.js`)
| Key | Preset | Dynamical System |
| --- | --- | --- |
| `1` | **Figure-8** | Exact Chenciner–Montgomery (2000) / Carles Simó equal-mass periodic three-body choreography ($T = 6.32591398$). |
| `2` | **Moth I** | Šuvakov–Dmitrašinović (2013, *PRL* `I.B.1`) periodic orbit refined via Gauss–Newton shooting to $10^{-12}$ continuum closure ($T = 14.8943055130031$). |
| `3` | **Lagrange Trojans** | 140 Trojan asteroids librating around stable $L_4 / L_5$ points in a co-rotating reference frame. |
| `4` | **Shepherd Rings** | 650 Keplerian icy ring particles sculpted dynamically by two perturbing shepherd moons. |
| `5` | **Binary Merger** | Compact black-hole binary with quadrupole gravitational-wave radiation reaction, live $m=2$ spacetime strain ripples, and merger ringdown. |
| `6` | **Chaos Twin** | Two twin probes separated by $\Delta x_0 = 10^{-5}$ inside a chaotic triple-star field with a live $\log_{10}|\Delta \mathbf{r}(t)|$ Lyapunov divergence plotter. |
| `7` | **Resonant System** | Multi-planet system with an eccentric grazing comet ($e = 0.68$). |
| `8` | **Atelier** | Blank gravitational canvas for freeform orbital sculpting. |

### 3. WebGL2 Spacetime Manifold & HiDPI Celestial Overlay (`src/render/`)
- **Analytical Iso-Potential Contours**: Screen-space derivative (`fwidth`) anti-aliased topographic contours of $\Phi(\mathbf{x}) = -\sum_i Gm_i / |\mathbf{x} - \mathbf{x}_i|$ with directional hill-shading.
- **Live Roche / Jacobi Equipotentials**: Switching to **Co-Rotating Frame (`C`)** injects the centrifugal potential $\frac{1}{2}\omega^2 |\mathbf{x} - \mathbf{r}_{\text{cm}}|^2$ directly in the fragment shader, revealing exact Hill spheres and $L_1$–$L_5$ saddle/hilltop topology.
- **Schwarzschild Gravitational Lensing & Quadrupole Waves**: Procedural starfield deflected around massive stars and singularities, modulated by binary inspiral strain waves and expanding merger ringdown pulses.
- **Dual Editorial Themes**: **Dark Observatory** (warm obsidian, antique bronze, alabaster) and **Archival Light** (rag parchment, copperplate sepia contours).

### 4. Physical-Modeling Orbital Acoustics (`src/audio/harmonica.js`)
- Real-time **Karplus–Strong plucked string synthesis** with stereo panning and a procedurally generated **algorithmic convolution reverb**.
- Periapsis passages trigger quantized harmonic plucks in **Just Lydian**, **Pentatonic**, or **Dorian** tunings; mergers sound a deep sub-harmonic gong and Roche disruptions cascade across crystalline upper harmonics.

---

## Quick Start

```bash
# Run the automated astrodynamics & numerical verification test suite
npm test

# Launch local dev server (http://127.0.0.1:4173)
npm run dev

# Build a zero-dependency self-contained single-file HTML bundle (dist/index.html)
npm run build
```

## Controls

- **Drag empty space**: Slingshot launch with live predicted trajectory
- **Shift + Click** (or **Auto-Orbit**): Instant circular orbit around the dominant attractor
- **Click body**: Inspect osculating Keplerian elements ($a, e, T, |v|$) · **Double-click**: Follow body
- **Right-drag / Alt-drag**: Pan · **Scroll / Pinch**: Zoom
- **Shortcuts**: `Space` Play/Pause · `R` Reverse Time · `T` Telemetry · `C` Co-Rotate · `L` Lagrange $L_1$–$L_5$ · `F` Contours · `M` Sound · `H` Zen Mode · `0` Reset · `1–8` Presets
