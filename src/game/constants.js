/**
 * Exact physical parameters for AERO-8:
 *  - Euler's two-fixed-center Newtonian gravitational Figure-8 system
 *  - Zero-G universal-atmosphere symmetric acrobatic flight model
 */

// Exact 4th-order Yoshida symplectic coefficients
const CBRT2 = Math.cbrt(2);
const W1 = 1 / (2 - CBRT2);
const W0 = -CBRT2 / (2 - CBRT2);

export const YOSHIDA_C = Object.freeze([W1 / 2, (W0 + W1) / 2, (W0 + W1) / 2, W1 / 2]);
export const YOSHIDA_D = Object.freeze([W1, W0, W1]);

// Euler two-fixed-center exact Figure-8 orbital solution (computed via Newton shooting):
// Fixed planets at (-1.05, 0) and (+1.05, 0) with M = 1.0, G = 1.0.
// Orbiting 3rd planet starts at (0, 0) with (vx0, vy0) -> full-period closure error 8.23e-13.
export const SYSTEM_CONFIG = Object.freeze({
  fixedHalfSeparation: 1.05,
  fixedMass: 1.0,
  orbitMassForPlane: 0.55,
  orbitInitialVx: 0.81647970273646,
  orbitInitialVy: 1.23440710262838,
  orbitExactPeriod: 11.27032724579088,
  orbitTimeScale: 0.62, // Pacing multiplier so the orbiting planet sweeps smoothly around the arena
  planeGravityG: 0.42,  // Gravitational coupling felt by the plane from all 3 planets
  planeSoftening: 0.04,
  arenaSoftRadius: 3.55,
  arenaHardRadius: 4.45,
});

export const PLANET_DEFS = Object.freeze([
  {
    id: 'solis',
    name: 'Solis (Fixed)',
    fixed: true,
    x: -SYSTEM_CONFIG.fixedHalfSeparation,
    y: 0,
    mass: SYSTEM_CONFIG.fixedMass,
    radius: 0.24,
    atmoRadius: 0.48,
    color: '#E59B56',
    atmoColor: '#F3C582',
    swirlDir: 1,
  },
  {
    id: 'caelum',
    name: 'Caelum (Fixed)',
    fixed: true,
    x: SYSTEM_CONFIG.fixedHalfSeparation,
    y: 0,
    mass: SYSTEM_CONFIG.fixedMass,
    radius: 0.24,
    atmoRadius: 0.48,
    color: '#7FB2CE',
    atmoColor: '#B5D8EB',
    swirlDir: -1,
  },
  {
    id: 'vesper',
    name: 'Vesper (Orbiting)',
    fixed: false,
    x: 0,
    y: 0,
    mass: SYSTEM_CONFIG.orbitMassForPlane,
    radius: 0.165,
    atmoRadius: 0.36,
    color: '#D96E5B',
    atmoColor: '#F2A98C',
    swirlDir: 1,
  },
]);

// Symmetric acrobatic airfoil & flight envelope constants (tuned for zero-G universal air)
export const AERO_CONFIG = Object.freeze({
  wingArea: 1.0,
  cd0: 1.12,           // Baseline parasitic drag -> cruise ~1.55 u/s at full throttle
  inducedK: 0.055,     // Induced drag k * CL^2
  stallDrag: 1.15,     // Additional separated-flow pressure drag sin^2(alpha)
  airbrakeCd: 0.85,    // Deployable speedbrake drag increment
  liftSlope: 4.2,      // Attached thin-airfoil lift coefficient C_L ~ liftSlope * sin(2*alpha)
  postStallLift: 1.65, // Separated post-stall lift coefficient
  stallAngleRad: (26 * Math.PI) / 180,
  cruiseThrust: 1.38,
  boostThrust: 1.62,
  inertia: 0.18,
  weathercockK: 2.45,  // Tailplane restoring torque proportional to rho * V^2 * sin(alpha)
  elevatorK: 0.72,     // Dynamic-pressure elevator pitch authority
  propwashK: 0.40,     // Propwash flow over tailplane for low-speed stall recovery
  angularDamp: 1.35,   // Aerodynamic pitch-rate damping
});
