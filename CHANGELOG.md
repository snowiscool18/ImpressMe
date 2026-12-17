# Changelog

All notable changes to **ImpressMe / APHELION / AERO-8** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and [Semantic Versioning](https://semver.org/spec/v2.0.0/).

## [3.0.0] - 2026-12-17

### Added
- **AERO-8 3D (`/` — `index.html`)**: Full 6-DOF quaternion zero-G aerodynamic flight game built on a custom zero-dependency WebGL2 3D engine (`src/game3d/`).
  - Exact 3D inclined ($22^\circ$) Euler two-fixed-center Newtonian Figure-8 orbit for the 3rd planet (`Vesper`) around two anchored planets (`Solis`, `Caelum`), verified to $< 10^{-10}$ full-period closure.
  - Full 6-DOF 3D aerodynamics in universal air: orthogonal 3D wing lift, sideslip tailfin restoring force, parasitic/induced/stall/airbrake drag, stall separation above $\pm 26^\circ$ AoA, weathercock pitch/yaw stability, atmospheric shell compression, and 3D slipstream wakes.
  - Procedural 3D FBM planetary surfaces with Rayleigh Fresnel atmospheric graze halos, live 3D deformed gravitational potential funnel mesh, sculpted 3D swept-wing jet with animated elevons/airbrakes/afterburner cone, 3D torus Chrono-Gates, and 620 streaming 3D air motes.
  - Projected HiDPI 3D Avionics HUD (`src/game3d/hud2d.js`) with Flight Path Marker (`—o—`), boresight, off-screen 3D gate compass, live 3D Force Vectors (`V`), 3D Elevation Mini-Radar, and 3 camera modes (`Tab`: **Chase 3D**, **Cockpit**, **Tactical**).
- **Semantic Versioning & Metadata**: Added `src/version.js`, `GET /version` JSON endpoint + `X-App-Version` header in `server.js`, UI edition badges (`v3.0.0`, `v2.0.0`, `v1.0.0`), `scripts/bump-version.mjs` (`npm run version:bump`), `tests/version.test.mjs`, and `CHANGELOG.md`.
- **Automated 3D Physics Tests**: Added `tests/aero3d.test.mjs` (bringing total suite to 24 tests).

## [2.0.0] - 2026-12-17

### Added
- **AERO-8 2D (`/aero2d.html`)**: Zero-G aerodynamic flight game set in a two-fixed-planet plus orbiting Figure-8 third-planet gravitational field filled with universal air (`src/game/`).
  - Real thin-airfoil lift/stall/drag, weathercock stability, universal air motes, planet atmosphere graze scoring, slipstream wake riding, dynamic Slingshot/Saddle/Wake Chrono-Gates, live 1.4s predicted trajectory, and procedural Web Audio aviation soundscape.
- **Automated 2D Aerodynamics Tests**: Added `tests/aero.test.mjs`.

## [1.0.0] - 2026-12-17

### Added
- **APHELION Observatory (`/observatory.html`)**: Symplectic N-body gravitational observatory (`src/physics/`, `src/render/`, `src/audio/`, `src/ui/`).
  - 4th-order time-reversible Yoshida symplectic integrator with live Verlet & Forward Euler drift comparison, Newton–Raphson $L_1$–$L_5$ Lagrange solver, Roche tidal disruption, predictive slingshot launch, WebGL2 analytical potential & Roche contour shader with Schwarzschild starfield lensing, and Karplus–Strong Web Audio synthesis.
  - 8 curated presets including Chenciner–Montgomery Figure-8 and Gauss–Newton $10^{-12}$-refined Šuvakov Moth I.
- **Cloud Run Deployment Entrypoint**: Zero-dependency `server.js` static/health server and standalone single-file HTML bundler (`scripts/build-standalone.mjs`).
- **Automated Astrodynamics Tests**: Added `tests/physics.test.mjs`, `tests/orbital.test.mjs`, and `tests/presets.test.mjs`.
