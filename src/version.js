/**
 * Single source of truth for runtime application versioning.
 * Kept synchronized with package.json by `scripts/bump-version.mjs`.
 */

export const APP_VERSION = '3.0.0';

export const EDITIONS = Object.freeze({
  aero3d: { name: 'AERO-8 3D', version: APP_VERSION, path: '/' },
  aero2d: { name: 'AERO-8 2D', version: '2.0.0', path: '/aero2d.html' },
  observatory: { name: 'APHELION', version: '1.0.0', path: '/observatory.html' },
});
