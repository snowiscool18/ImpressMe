/**
 * Single source of truth for runtime application versioning.
 * Kept synchronized with package.json by `scripts/bump-version.mjs`.
 */

export const APP_VERSION = '2.1.2';

export const EDITIONS = Object.freeze({
  aero2d: { name: 'AERO-8 2D', version: APP_VERSION, path: '/' },
  aero3d: { name: 'AERO-8 3D', version: '3.0.0', path: '/aero3d.html' },
  observatory: { name: 'APHELION', version: '1.0.0', path: '/observatory.html' },
});
