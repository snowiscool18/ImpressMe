# APHELION & AERO-8

**A zero-dependency WebGL2 2D/3D zero-G aerodynamic flight game and 4th-order symplectic N-body gravitational observatory.**

Zero external runtime dependencies. Pure ES modules, custom WebGL2 GLSL 300 es shaders, procedural Web Audio synthesis, and a Node-native physics & astrodynamics test suite.

---

## Editions Included

| Version | Route | Experience |
| --- | --- | --- |
| **`v2.1.0`** | `/` (`index.html`) | **AERO-8 2D (Five-Planet Edition)** — Top-down zero-G aerodynamic flight game in universal air around two fixed planets (`Solis`, `Caelum`), a Figure-8 orbiter (`Vesper`), and two counter-orbiting small companion planets (`Lyra`, `Nyx`) with GPU spacetime potential contours and live force vectors. |
| **`v3.0.0`** | `/aero3d.html` | **AERO-8 3D** — 6-DOF quaternion aerodynamic jet flying in zero ambient gravity with universal 3D air around two fixed planets and a third planet in an exact 3D inclined Newtonian Figure-8 orbit. |
| **`v1.0.0`** | `/observatory.html` | **APHELION Observatory** — Interactive 4th-order Yoshida symplectic N-body sandbox, live Euler/Verlet/Yoshida energy drift comparison, Newton–Raphson $L_1$–$L_5$ solver, Roche tidal shredding, and Karplus–Strong orbital acoustics. |

---

## Highlights

### AERO-8 2D Five-Planet Edition (`src/game/`)
- **Exact Five-Planet Euler Two-Fixed-Center System**: Two anchored planets (`Solis`, `Caelum`) at $(\pm 1.05, 0)$ govern three orbiting worlds integrated via 4th-order Yoshida symplectic steps (each verified to $< 10^{-10}$ full-period closure):
  - `Vesper`: Exact Newtonian Figure-8 lemniscate weaving between and around both anchored worlds.
  - `Lyra`: Small emerald-jade companion sweeping a clockwise exact Newtonian confocal halo.
  - `Nyx`: Small pearl-ochre companion sweeping a counter-clockwise exact Newtonian confocal halo.
- **Universal-Air Zero-G Aerodynamics**: Real thin-airfoil lift orthogonal to relative airflow, induced & parasitic drag, stall separation above $\pm 26^\circ$ AoA, weathercock tail stability, deployable airbrakes, atmospheric compression near all 5 planets, and real slipstream wakes trailing all 3 orbiting worlds.
- **WebGL2 Spacetime Contours & Flight HUD**: Live GPU gravitational potential contour shader reflecting all 5 planets in real time, 1.4-second aero+gravity trajectory predictor, dynamic Slingshot/Saddle/Wake Chrono-Gates, and toggleable live `LIFT / DRAG / THRUST / GRAV` vectors (`V`).

### AERO-8 3D (`src/game3d/`)
- Full 6-DOF quaternion aerodynamics, custom WebGL2 3D FBM planets with Rayleigh atmosphere halos, deformed 3D gravity funnel, 3D HUD with Flight Path Marker, and 3 camera modes (`Tab`).

### APHELION Observatory (`src/physics/`, `src/render/`, `src/audio/`)
- 4th-order time-reversible **Yoshida** symplectic integrator conserving energy to $\Delta E / |E_0| \sim 10^{-10}$ and angular momentum to $< 10^{-12}$, with 8 curated orbital presets and Karplus–Strong harmonics.

---

## Quick Start

```bash
# Run all automated physics, aerodynamics, orbital, and version-sync tests
npm test

# Start the server locally (http://localhost:8080, plus /version and /healthz)
npm start

# Build self-contained single-file HTML bundles into dist/
npm run build

# Bump semantic version across package.json, src/version.js, and index.html
npm run version:bump -- patch   # or minor | major | X.Y.Z
```

### Runtime Version Endpoint

`GET /version` returns live build and edition metadata:

```json
{
  "name": "aphelion",
  "version": "2.1.0",
  "revision": "local",
  "editions": {
    "aero2d": { "path": "/", "version": "2.1.0" },
    "aero3d": { "path": "/aero3d.html", "version": "3.0.0" },
    "observatory": { "path": "/observatory.html", "version": "1.0.0" }
  }
}
```

## Controls (AERO-8 2D)

- **`A` / `D`** or **`←` / `→`**: Pitch Wing
- **`W` / `S`** or **`↑` / `↓`**: Thrust / Airbrake
- **`Shift` / `Space`**: Afterburner Boost
- **`V`**: Toggle Live Force Vectors · **`M`**: Engine & Wind Audio · **`R`**: Restart Run · **`P` / `Esc`**: Pause

See [CHANGELOG.md](./CHANGELOG.md) for full release history.
