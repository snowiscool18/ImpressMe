import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

function computeNextVersion(current, arg) {
  if (/^\d+\.\d+\.\d+$/.test(arg)) return arg;
  const parts = current.split('.').map((n) => parseInt(n, 10));
  if (parts.length !== 3 || parts.some(Number.isNaN)) {
    throw new Error(`Invalid current version: ${current}`);
  }
  if (arg === 'major') return `${parts[0] + 1}.0.0`;
  if (arg === 'minor') return `${parts[0]}.${parts[1] + 1}.0`;
  if (arg === 'patch') return `${parts[0]}.${parts[1]}.${parts[2] + 1}`;
  throw new Error(`Usage: npm run version:bump -- <patch|minor|major|X.Y.Z>`);
}

const arg = process.argv[2];
if (!arg) {
  console.error('Usage: npm run version:bump -- <patch|minor|major|X.Y.Z>');
  process.exit(1);
}

const pkgPath = path.join(rootDir, 'package.json');
const pkg = JSON.parse(await fs.readFile(pkgPath, 'utf8'));
const prev = pkg.version;
const next = computeNextVersion(prev, arg);

// 1. Update package.json
pkg.version = next;
await fs.writeFile(pkgPath, JSON.stringify(pkg, null, 2) + '\n', 'utf8');

// 2. Update src/version.js
const verJsPath = path.join(rootDir, 'src/version.js');
let verJs = await fs.readFile(verJsPath, 'utf8');
verJs = verJs.replace(/export const APP_VERSION = '[^']+';/, `export const APP_VERSION = '${next}';`);
await fs.writeFile(verJsPath, verJs, 'utf8');

// 3. Update version stamp in index.html
const indexPath = path.join(rootDir, 'index.html');
let html = await fs.readFile(indexPath, 'utf8');
html = html.replace(
  /(<span id="app-version-tag"[^>]*title="Version )[^"]+("[^>]*>)v[^<]+(<\/span>)/,
  `$1${next}$2v${next}$3`
);
await fs.writeFile(indexPath, html, 'utf8');

console.log(`Bumped version: ${prev} -> ${next}`);
console.log(`Next steps: update CHANGELOG.md, run "npm test && npm run build", commit, and tag "v${next}".`);
