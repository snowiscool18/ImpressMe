# APHELION & AERO-8

**A zero-dependency WebGL2 3D/2D zero-G aerodynamic flight game and 4th-order symplectic N-body gravitational observatory.**

Zero external runtime dependencies. Pure ES modules, custom WebGL2 GLSL 300 es shaders, procedural Web Audio synthesis, and a Node-native physics & astrodynamics test suite.

---

## Editions Included

| Version | Route | Experience |
| --- | --- | --- |
| **`v3.0.0`** | `/` (`index.html`) | **AERO-8 3D** — 6-DOF quaternion aerodynamic jet flying in zero ambient gravity with universal 3D air around two fixed planets and a third planet in an exact 3D inclined Newtonian Figure-8 orbit. |
| **`v2.0.0`** | `/aero2d.html` | **AERO-8 2D** — Top-down aerodynamic zero-G flight game through two fixed planets + Figure-8 orbiter with GPU spacetime contours and live force vectors. |
| **`v1.0.0`** | `/observatory.html` | **APHELION Observatory** — Interactive 4th-order Yoshida symplectic N-body sandbox, live Euler/Verlet/Yoshida energy drift comparison, Newton–Raphson $L_1$–$L_5$ solver, Roche tidal shredding, and Karplus–Strong orbital acoustics. |

---

## Highlights

### AERO-8 3D (`src/game3d/`)
- **Exact 3D Inclined Euler Figure-8 System**: Two anchored planets (`Solis`, `Caelum`) at $(\pm 1.05, 0, 0)$ and an orbiting third planet (`Vesper`) sweeping a $22^\circ$-inclined Newtonian Figure-8 integrated via 4th-order Yoshida symplectic steps (full-period closure $< 10^{-10}$).
- **6-DOF Universal-Air Aerodynamics**: Gimbal-lock-free quaternion flight with strictly orthogonal 3D wing lift, sideslip tailfin restoring force, parasitic/induced/stall/airbrake drag, smooth stall separation above $\pm 26^\circ$ AoA, weathercock stability, planetary atmospheric compression, and 3D slipstream wakes.
- **Custom Native WebGL2 3D Renderer**: Procedural 3D FBM planets with Rayleigh Fresnel atmosphere graze halos, live 3D deformed gravitational potential funnel mesh, sculpted 3D swept-wing aircraft with animated elevons/airbrakes/afterburner cone, 3D torus Chrono-Gates, and 620 streaming 3D air motes.
- **Avionics HUD & 3 Camera Modes**: Projected Flight Path Marker (`—o—`), boresight reticle, off-screen 3D gate compass, live 3D `LIFT / DRAG / THRUST / GRAV` vectors (`V`), 3D Elevation Mini-Radar, and `Tab` camera cycling (**Chase 3D**, **Cockpit**, **Tactical**).

### APHELION Observatory (`src/physics/`, `src/render/`, `src/audio/`)
- 4th-order time-reversible **Yoshida** symplectic integrator conserving energy to $\Delta E / |E_0| \sim 10^{-10}$ and angular momentum to $< 10^{-12}$.
- 8 presets including **Chenciner–Montgomery Figure-8**, Gauss–Newton $10^{-12}$-refined **Šuvakov Moth I**, **Lagrange Trojans**, **Shepherd Rings**, **Binary Merger** (quadrupole gravitational waves), and **Chaos Twin** (Lyapunov divergence).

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
  "version": "3.0.0",
  "revision": "local",
  "editions": {
    "aero3d": { "path": "/", "version": "3.0.0" },
    "aero2d": { "path": "/aero2d.html", "version": "2.0.0" },
    "observatory": { "path": "/observatory.html", "version": "1.0.0" }
  }
}
```

## Controls (AERO-8 3D)

- **`W` / `S`** or **`↑` / `↓`**: Pitch (invertible in **Physics**)
- **`A` / `D`** or **`←` / `→`**: Roll
- **`Q` / `E`**: Rudder Yaw
- **`Shift` / `Space`**: Afterburner Boost · **`C` / `Ctrl`**: Airbrakes
- **`Tab`**: Cycle Camera (**Chase 3D** → **Cockpit** → **Tactical**)
- **`V`**: Toggle Live 3D Force Vectors · **`M`**: Engine & Wind Audio · **`R`**: Restart

See [CHANGELOG.md](./CHANGELOG.md) for full release history.
