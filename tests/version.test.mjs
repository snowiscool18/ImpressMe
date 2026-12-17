import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP_VERSION, EDITIONS } from '../src/version.js';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('Semantic version stays synchronized across package.json, src/version.js, and index.html', async () => {
  const pkg = JSON.parse(await fs.readFile(path.join(rootDir, 'package.json'), 'utf8'));
  const html = await fs.readFile(path.join(rootDir, 'index.html'), 'utf8');
  const changelog = await fs.readFile(path.join(rootDir, 'CHANGELOG.md'), 'utf8');

  assert.match(pkg.version, /^\d+\.\d+\.\d+$/, 'package.json version must be valid SemVer');
  assert.equal(APP_VERSION, pkg.version, 'src/version.js APP_VERSION must match package.json');
  assert.equal(EDITIONS.aero2d.version, pkg.version);
  assert.equal(EDITIONS.aero2d.path, '/');
  assert.equal(EDITIONS.aero3d.path, '/aero3d.html');
  assert.ok(html.includes(`>v${pkg.version}</span>`), `index.html version badge must display v${pkg.version}`);
  assert.ok(changelog.includes(`## [${pkg.version}]`), `CHANGELOG.md must contain section for [${pkg.version}]`);
});
