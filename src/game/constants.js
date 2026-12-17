/**
 * Exact physical parameters for AERO-8 (v2.1.0 — Five-Planet Edition):
 *  - Euler's two-fixed-center Newtonian gravitational system:
 *      1. Solis  (Fixed Left)
 *      2. Caelum (Fixed Right)
 *      3. Vesper (Orbiting exact Newtonian Figure-8 lemniscate)
 *      4. Lyra   (Small planet orbiting clockwise on exact Newtonian confocal halo)
 *      5. Nyx    (Small planet orbiting counter-clockwise on exact Newtonian confocal halo)
 *  - Zero-G universal-atmosphere symmetric acrobatic flight model
 */

const CBRT2 = Math.cbrt(2);
const W1 = 1 / (2 - CBRT2);
const W0 = -CBRT2 / (2 - CBRT2);

export const YOSHIDA_C = Object.freeze([W1 / 2, (W0 + W1) / 2, (W0 + W1) / 2, W1 / 2]);
export const YOSHIDA_D = Object.freeze([W1, W0, W1]);

export const SYSTEM_CONFIG = Object.freeze({
  fixedHalfSeparation: 1.05,
  fixedMass: 1.0,
  orbitMassForPlane: 0.55,
  smallPlanetMass: 0.28,
  orbitInitialVx: 0.81647970273646,
  orbitInitialVy: 1.23440710262838,
  orbitExactPeriod: 11.27032724579088,
  lyraInitialX: -1.72,
  lyraInitialVy: 1.59508795677251,
  lyraExactPeriod: 7.59009316946790,
  nyxInitialX: 1.95,
  nyxInitialVy: 1.36500837479032,
  nyxExactPeriod: 9.74879506234921,
  orbitTimeScale: 0.60,
  planeGravityG: 0.42,
  planeSoftening: 0.04,
  arenaSoftRadius: 3.65,
  arenaHardRadius: 4.55,
});

export const PLANET_DEFS = Object.freeze([
  {
    id: 'solis',
    name: 'Solis (Fixed)',
    fixed: true,
    x: -SYSTEM_CONFIG.fixedHalfSeparation,
    y: 0,
    vx0: 0,
    vy0: 0,
    mass: SYSTEM_CONFIG.fixedMass,
    radius: 0.24,
    atmoRadius: 0.48,
    color: '#E59B56',
    atmoColor: '#F3C582',
    swirlDir: 1,
    orbitPeriod: 0,
  },
  {
    id: 'caelum',
    name: 'Caelum (Fixed)',
    fixed: true,
    x: SYSTEM_CONFIG.fixedHalfSeparation,
    y: 0,
    vx0: 0,
    vy0: 0,
    mass: SYSTEM_CONFIG.fixedMass,
    radius: 0.24,
    atmoRadius: 0.48,
    color: '#7FB2CE',
    atmoColor: '#B5D8EB',
    swirlDir: -1,
    orbitPeriod: 0,
  },
  {
    id: 'vesper',
    name: 'Vesper (Figure-8)',
    fixed: false,
    x: 0,
    y: 0,
    vx0: SYSTEM_CONFIG.orbitInitialVx,
    vy0: SYSTEM_CONFIG.orbitInitialVy,
    mass: SYSTEM_CONFIG.orbitMassForPlane,
    radius: 0.165,
    atmoRadius: 0.36,
    color: '#D96E5B',
    atmoColor: '#F2A98C',
    swirlDir: 1,
    orbitPeriod: SYSTEM_CONFIG.orbitExactPeriod,
  },
  {
    id: 'lyra',
    name: 'Lyra (Small)',
    fixed: false,
    isSmall: true,
    x: SYSTEM_CONFIG.lyraInitialX,
    y: 0,
    vx0: 0,
    vy0: SYSTEM_CONFIG.lyraInitialVy,
    mass: SYSTEM_CONFIG.smallPlanetMass,
    radius: 0.11,
    atmoRadius: 0.26,
    color: '#5EA897',
    atmoColor: '#92D3C4',
    swirlDir: -1,
    orbitPeriod: SYSTEM_CONFIG.lyraExactPeriod,
  },
  {
    id: 'nyx',
    name: 'Nyx (Small)',
    fixed: false,
    isSmall: true,
    x: SYSTEM_CONFIG.nyxInitialX,
    y: 0,
    vx0: 0,
    vy0: SYSTEM_CONFIG.nyxInitialVy,
    mass: SYSTEM_CONFIG.smallPlanetMass,
    radius: 0.11,
    atmoRadius: 0.26,
    color: '#D2B38A',
    atmoColor: '#EFE0C4',
    swirlDir: 1,
    orbitPeriod: SYSTEM_CONFIG.nyxExactPeriod,
  },
]);

export const AERO_CONFIG = Object.freeze({
  wingArea: 1.0,
  cd0: 1.12,
  inducedK: 0.055,
  stallDrag: 1.15,
  airbrakeCd: 0.85,
  liftSlope: 4.2,
  postStallLift: 1.65,
  stallAngleRad: (26 * Math.PI) / 180,
  cruiseThrust: 1.38,
  boostThrust: 1.62,
  inertia: 0.18,
  weathercockK: 2.45,
  elevatorK: 0.72,
  propwashK: 0.40,
  angularDamp: 1.35,
});
