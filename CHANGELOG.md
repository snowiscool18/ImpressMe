# Changelog

All notable changes to **ImpressMe / APHELION / AERO-8** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and [Semantic Versioning](https://semver.org/spec/v2.0.0/).

## [2.4.0] - 2026-12-17

### Changed
- **50% Default Thrust & 2-Second Ramps**:
  - Aircraft now starts at **`50%`** thrust (calibrated with `cruiseThrust = 2.40` so `50%` cruises briskly in `1.5×` gravity and `82%–100%` lights the afterburner cone).
  - Holding **`↓` / `S`** ramps thrust from `50%` down to `0%` in **2.0 seconds** (`25%/s`); holding **`Shift` / `↑` / `W`** (Boost) ramps thrust from `50%` up to `100%` in **2.0 seconds** (`25%/s`), and releasing locks thrust right where you left it.

### Added
- **Shoot Back with `Space`**:
  - Pressing or holding **`Space`** (or mobile **`FIRE`**) fires rapid teal-ivory nose cannon bolts that curve under 5-planet gravity and shatter against planet crusts.
  - The hostile chaser now has **3 HP** (with hit-flash and a compact 3-pip HP bar when damaged); shooting it down awards **`CHASER DOWN! +500`**, `+5s` clock bonus in Arcade Run, increments the new **`Kills`** counter in the top HUD, and spawns a fresh interceptor after `4.5s`.

## [2.3.0] - 2026-12-17

### Added
- **Hostile Chaser Interceptor (`src/game/chaser-ai.js`)**: Added a crimson-obsidian enemy jet ("Wraith") that hunts you under the exact same 5-planet gravity and universal-air aerodynamics:
  - Computes lead-target intercept pursuit and planet-avoidance banking, builds a visible dashed crimson aiming telegraph (`LOCK` warning flag in HUD), and fires 3-round bursts of glowing tracer bolts.
  - **Gravity-Curved Fire & Planet Cover**: Enemy bolts bend through all 5 planetary gravity wells and shatter against planet crusts so you can use planets as cover.
  - **Dogfight Rewards & Toggle**: Narrowly dodging incoming fire awards **`DODGE +40`** + boost; baiting the interceptor into crashing into a planet awards **`CHASER WRECKED! +500`** (+5s time bonus in Arcade Run) before a new chaser warps in. Toggleable via **Hostile Chaser** in the **Physics** drawer.
- **Automated Dogfight Tests**: Expanded `tests/aero.test.mjs` to test line-of-sight planet occlusion, lock-on firing, bolt-planet impacts, and chaser planet-crash kills (27 tests total).

## [2.2.0] - 2026-12-17

### Changed
- **Default Gravity Set to `1.5×`**: `AeroGameEngine` now launches at `1.50×` five-planet gravity (`slider-grav` range expanded to `0.40×–3.00×`) for stronger gravitational slingshots right from takeoff.
- **Persistent `0`–`100` Incremental Thrust Lever**: Replaced auto-returning throttle with a cockpit-style `0`–`100` thrust control (`↑`/`W` to increase, `↓`/`S` to decrease):
  - Tapping `↑`/`W` or `↓`/`S` immediately steps thrust in increments of `5`, holding smoothly ramps through every integer `0`–`100`, and releasing locks thrust right where you left it (`0` = zero-thrust glide; holding `↓`/`S` at `0` or pressing `C`/`B` deploys airbrakes).
  - Added a live **`Thrust 0–100`** numeric readout and gauge bar to the bottom avionics HUD, and scaled engine audio cleanly to silent gliding at `0` thrust.

## [2.1.2] - 2026-12-17

### Improved
- **Crisp High-G Turning Physics**: Upgraded 2D aircraft pitching moments in `src/game/aero-physics.js` to damp angle-of-attack rate ($\dot{\alpha} = \omega - \dot{\gamma}$) relative to curved flight paths instead of choking steady turns with raw inertial damping, paired with stronger aerobatic lift slope, elevator/propwash authority, lower induced drag, and critically damped weathercock release in `src/game/constants.js`.
  - Tightens cruise turn radius from `2.26` to `0.28` world units (`200°/s`, 90° turn in `0.69s`) and boost turn radius from `3.64` to `0.54` (`180°/s`, 90° turn in `0.53s`) while staying attached below the $26^\circ$ stall line and keeping real stall separation during slow airbrake pulls.
- **Turn Agility Test**: Added automated turning-performance test in `tests/aero.test.mjs` (25 tests total).

## [2.1.1] - 2026-12-17

### Fixed
- **Deployment Cache-Busting for ES Modules**: Updated `server.js` to serve HTML with `Cache-Control: no-store, no-cache, must-revalidate` and automatically prefix stylesheet/module entry paths with `/assets/<version>-<revision>/` so every relative ES import (`constants.js`, `aero-physics.js`, `game-engine.js`, `game-renderer.js`, etc.) always fetches the live deployment immediately on normal reload without stale `v2.0.0` browser cache.
- **Narrow/Portrait Viewport Framing**: Adjusted `game-main.js` zoom calculation so all 5 planets (`Solis`, `Caelum`, `Vesper`, `Lyra`, `Nyx`) stay framed inside narrow and portrait viewports.

## [2.1.0] - 2026-12-17

### Changed
- **Restored AERO-8 2D as Primary Experience (`/` — `index.html`)**: Brought back the top-down 2D zero-G aerodynamic flight game as the root application while preserving **AERO-8 3D (`v3.0.0`)** at `/aero3d.html` (and `/observatory.html` for **APHELION `v1.0.0`**), with a `302` redirect from `/aero2d.html` to `/`.

### Added
- **Two Orbiting Small Gravitating Planets (`Lyra` & `Nyx`)**: Expanded the 2D Euler two-fixed-center Newtonian system from 3 planets to **5 planets**:
  - `Solis` & `Caelum` remain anchored at $(\pm 1.05, 0)$ and `Vesper` continues its exact Newtonian Figure-8 orbit.
  - `Lyra` (emerald-jade, $x_0 = -1.72, v_{y0} = 1.59508795677251, T = 7.59009316946790$) orbits clockwise on an exact closed Newtonian confocal halo (closure $< 2 \times 10^{-11}$).
  - `Nyx` (pearl-ochre, $x_0 = +1.95, v_{y0} = 1.36500837479032, T = 9.74879506234921$) orbits counter-clockwise on an exact closed Newtonian confocal halo (closure $< 6 \times 10^{-12}$).
  - All 5 planets contribute real Newtonian gravity (`5-Body g`), compress universal air density inside their atmospheric graze envelopes, distort live WebGL2 spacetime potential contours, and all 3 orbiters trail real aerodynamic slipstream wakes and dynamic Wake Chrono-Gates.
- **5-Planet Physics Test Coverage**: Expanded `tests/aero.test.mjs` to verify $< 10^{-10}$ full-period orbital closure for `Vesper`, `Lyra`, and `Nyx` plus verified non-zero gravitational pull and slipstream wakes from both new small planets.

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
