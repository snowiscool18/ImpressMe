import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT || 8080);
const host = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

const ALLOWED_ROOTS = new Set(['index.html', 'aero3d.html', 'observatory.html', 'styles', 'src', 'dist']);

const pkgRaw = await fs.readFile(path.join(__dirname, 'package.json'), 'utf8');
const { name: APP_NAME, version: APP_VERSION } = JSON.parse(pkgRaw);
const REVISION = process.env.K_REVISION || 'local';
const ASSET_TOKEN = encodeURIComponent(`${APP_VERSION}-${REVISION}`);

/**
 * Injects a deployment-scoped `/assets/<version-revision>/` prefix into top-level
 * stylesheet and ES-module script tags so every relative ES import in the entire
 * module graph automatically resolves under a fresh URL on every deploy.
 */
function injectAssetVersionPrefix(html) {
  return html
    .replace(/(href=["'])\.\/(styles\/[^"']+["'])/g, `$1./assets/${ASSET_TOKEN}/$2`)
    .replace(/(src=["'])\.\/(src\/[^"']+["'])/g, `$1./assets/${ASSET_TOKEN}/$2`);
}

const server = http.createServer(async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Method Not Allowed');
    return;
  }

  try {
    const reqPath = (req.url || '/').split('?')[0];
    if (reqPath === '/healthz') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'X-App-Version': APP_VERSION });
      res.end(JSON.stringify({ status: 'ok', version: APP_VERSION }));
      return;
    }

    if (reqPath === '/version') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store, no-cache' });
      res.end(
        JSON.stringify({
          name: APP_NAME,
          version: APP_VERSION,
          revision: REVISION,
          assetToken: ASSET_TOKEN,
          editions: {
            aero2d: { path: '/', version: APP_VERSION },
            aero3d: { path: '/aero3d.html', version: '3.0.0' },
            observatory: { path: '/observatory.html', version: '1.0.0' },
          },
        })
      );
      return;
    }

    if (reqPath === '/aero2d.html') {
      res.writeHead(302, { Location: '/' });
      res.end();
      return;
    }

    let rel = reqPath === '/' ? 'index.html' : reqPath.replace(/^\/+/, '');
    let isVersionedAsset = false;
    const versionedMatch = rel.match(/^assets\/[^/]+\/(.+)$/);
    if (versionedMatch) {
      rel = versionedMatch[1];
      isVersionedAsset = true;
    }

    const topSegment = rel.split('/')[0];
    if (!ALLOWED_ROOTS.has(topSegment)) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }

    const fullPath = path.resolve(__dirname, rel);
    if (!fullPath.startsWith(__dirname)) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
      return;
    }

    const ext = path.extname(fullPath);
    let body = await fs.readFile(fullPath);
    if (ext === '.html' && !isVersionedAsset) {
      body = Buffer.from(injectAssetVersionPrefix(body.toString('utf8')), 'utf8');
    }

    const cacheControl = ext === '.html'
      ? 'no-store, no-cache, must-revalidate'
      : isVersionedAsset
        ? 'public, max-age=31536000, immutable'
        : 'no-cache';

    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': cacheControl,
      'X-App-Version': APP_VERSION,
      'X-Content-Type-Options': 'nosniff',
    });
    if (req.method === 'HEAD') {
      res.end();
    } else {
      res.end(body);
    }
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
  }
});

server.listen(port, host, () => {
  console.log(`APHELION server listening at http://localhost:${port}`);
});
