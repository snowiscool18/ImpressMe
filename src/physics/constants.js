/**
 * Physical constants and exact 4th-order Yoshida symplectic integrator coefficients.
 *
 * Units are normalized dimensionless astrodynamic units (G = 1) so canonical
 * periodic choreographies (Chenciner–Montgomery Figure-8, Šuvakov Butterfly I,
 * restricted three-body Lagrange equilibria) execute in their exact published coordinates.
 */

export const G = 1.0;

// Tiny gravitational softening length prevents 1/r^2 singularity during near-collisions
// while preserving exact Keplerian accuracy on macroscopic orbits.
export const DEFAULT_SOFTENING = 1e-4;

// Exact 4th-order Yoshida (1990) symplectic Forest–Ruth / triple-jump coefficients:
//   w1 = 1 / (2 - 2^(1/3))
//   w0 = -2^(1/3) / (2 - 2^(1/3))
const CBRT2 = Math.cbrt(2);
const W1 = 1 / (2 - CBRT2);
const W0 = -CBRT2 / (2 - CBRT2);

export const YOSHIDA_C = Object.freeze([
  W1 / 2,
  (W0 + W1) / 2,
  (W0 + W1) / 2,
  W1 / 2,
]);

export const YOSHIDA_D = Object.freeze([
  W1,
  W0,
  W1,
]);

// Body archetypes defining physical density (for Roche limit), visual class,
// and blackbody temperature (Kelvin) for physically motivated rendering.
export const BODY_TYPES = Object.freeze({
  planet: {
    id: 'planet',
    label: 'Planet',
    mass: 0.008,
    radius: 0.032,
    density: 5.5,
    tempK: 300,
    isStar: false,
    isCompact: false,
  },
  giant: {
    id: 'giant',
    label: 'Gas Giant',
    mass: 0.06,
    radius: 0.056,
    density: 1.33,
    tempK: 140,
    isStar: false,
    isCompact: false,
  },
  star: {
    id: 'star',
    label: 'Star',
    mass: 1.0,
    radius: 0.072,
    density: 1.41,
    tempK: 5800,
    isStar: true,
    isCompact: false,
  },
  singularity: {
    id: 'singularity',
    label: 'Singularity',
    mass: 2.2,
    radius: 0.055,
    density: 100.0,
    tempK: 18000,
    isStar: false,
    isCompact: true,
  },
});

export function radiusFromMass(mass, type = 'planet') {
  if (type === 'singularity') {
    return 0.036 + 0.014 * Math.cbrt(Math.max(0.1, mass));
  }
  if (type === 'star') {
    return 0.048 + 0.022 * Math.cbrt(Math.max(0.05, mass));
  }
  if (type === 'giant') {
    return 0.038 + 0.028 * Math.cbrt(Math.max(0.01, mass));
  }
  return 0.02 + 0.022 * Math.cbrt(Math.max(0.0005, mass));
}
