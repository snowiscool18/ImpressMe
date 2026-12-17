import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const AERO3D_MODULES = [
  'src/game3d/math3d.js',
  'src/game3d/aero3d.js',
  'src/game3d/engine3d.js',
  'src/game3d/renderer3d.js',
  'src/game3d/hud2d.js',
  'src/game/aero-audio.js',
  'src/game3d/main3d.js',
];

const AERO2D_MODULES = [
  'src/game/constants.js',
  'src/game/aero-physics.js',
  'src/game/chaser-ai.js',
  'src/game/game-engine.js',
  'src/render/spacetime-gl.js',
  'src/game/game-renderer.js',
  'src/game/aero-audio.js',
  'src/game/game-main.js',
];

const OBSERVATORY_MODULES = [
  'src/physics/constants.js',
  'src/physics/integrator.js',
  'src/physics/orbital.js',
  'src/physics/presets.js',
  'src/render/spacetime-gl.js',
  'src/render/overlay-2d.js',
  'src/audio/harmonica.js',
  'src/ui/telemetry.js',
  'src/main.js',
];

function stripModuleSyntax(code) {
  let out = code.replace(/^\s*import\s+[\s\S]*?from\s+['"][^'"]+['"];?\s*$/gm, '');
  out = out.replace(/^\s*export\s+(?=(const|let|var|function|class)\b)/gm, '');
  return out.trim();
}

async function bundlePage({ htmlFile, cssFile, entryScript, modules, outFile }) {
  const htmlTemplate = await fs.readFile(path.join(rootDir, htmlFile), 'utf8');
  const css = await fs.readFile(path.join(rootDir, cssFile), 'utf8');

  const chunks = [];
  for (const rel of modules) {
    const raw = await fs.readFile(path.join(rootDir, rel), 'utf8');
    chunks.push(`// ===== ${rel} =====\n${stripModuleSyntax(raw)}`);
  }

  const bundledJs = `(() => {\n'use strict';\n\n${chunks.join('\n\n')}\n})();`;
  const cssRe = new RegExp(`<link\\s+rel="stylesheet"\\s+href="\\./${cssFile.replace('/', '\\/')}"\\s*/?>`);
  const scriptRe = new RegExp(`<script\\s+type="module"\\s+src="\\./${entryScript.replace('/', '\\/')}"></script>`);

  let standalone = htmlTemplate.replace(cssRe, `<style>\n${css}\n  </style>`);
  standalone = standalone.replace(scriptRe, `<script>\n${bundledJs}\n  </script>`);

  const distDir = path.join(rootDir, 'dist');
  await fs.mkdir(distDir, { recursive: true });
  const outPath = path.join(distDir, outFile);
  await fs.writeFile(outPath, standalone, 'utf8');
  return { outPath, sizeBytes: Buffer.byteLength(standalone, 'utf8') };
}

export async function buildStandaloneAll() {
  const aero2d = await bundlePage({
    htmlFile: 'index.html',
    cssFile: 'styles/aero8.css',
    entryScript: 'src/game/game-main.js',
    modules: AERO2D_MODULES,
    outFile: 'index.html',
  });
  const aero3d = await bundlePage({
    htmlFile: 'aero3d.html',
    cssFile: 'styles/aero8.css',
    entryScript: 'src/game3d/main3d.js',
    modules: AERO3D_MODULES,
    outFile: 'aero3d.html',
  });
  const obs = await bundlePage({
    htmlFile: 'observatory.html',
    cssFile: 'styles/aphelion.css',
    entryScript: 'src/main.js',
    modules: OBSERVATORY_MODULES,
    outFile: 'observatory.html',
  });
  return [aero2d, aero3d, obs];
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const results = await buildStandaloneAll();
  for (const r of results) {
    console.log(`Built standalone bundle: ${r.outPath} (${(r.sizeBytes / 1024).toFixed(1)} KB)`);
  }
}
