import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

// Topologically ordered source modules for single-file standalone bundling
const MODULE_ORDER = [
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
  // Remove multi-line or single-line ESM import statements and export keywords
  let out = code.replace(/^\s*import\s+[\s\S]*?from\s+['"][^'"]+['"];?\s*$/gm, '');
  out = out.replace(/^\s*export\s+(?=(const|let|var|function|class)\b)/gm, '');
  return out.trim();
}

export async function buildStandaloneHtml() {
  const htmlTemplate = await fs.readFile(path.join(rootDir, 'index.html'), 'utf8');
  const css = await fs.readFile(path.join(rootDir, 'styles/aphelion.css'), 'utf8');

  const chunks = [];
  for (const rel of MODULE_ORDER) {
    const raw = await fs.readFile(path.join(rootDir, rel), 'utf8');
    chunks.push(`// ===== ${rel} =====\n${stripModuleSyntax(raw)}`);
  }

  const bundledJs = `(() => {\n'use strict';\n\n${chunks.join('\n\n')}\n})();`;

  let standalone = htmlTemplate.replace(
    /<link\s+rel="stylesheet"\s+href="\.\/styles\/aphelion\.css"\s*\/?>/,
    `<style>\n${css}\n  </style>`
  );
  standalone = standalone.replace(
    /<script\s+type="module"\s+src="\.\/src\/main\.js"><\/script>/,
    `<script>\n${bundledJs}\n  </script>`
  );

  const distDir = path.join(rootDir, 'dist');
  await fs.mkdir(distDir, { recursive: true });
  const outPath = path.join(distDir, 'index.html');
  await fs.writeFile(outPath, standalone, 'utf8');
  return { outPath, sizeBytes: Buffer.byteLength(standalone, 'utf8') };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { outPath, sizeBytes } = await buildStandaloneHtml();
  console.log(`Built standalone bundle: ${outPath} (${(sizeBytes / 1024).toFixed(1)} KB)`);
}
