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
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-cache' });
      res.end(
        JSON.stringify({
          name: APP_NAME,
          version: APP_VERSION,
          revision: process.env.K_REVISION || 'local',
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

    const rel = reqPath === '/' ? 'index.html' : reqPath.replace(/^\/+/, '');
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

    const content = await fs.readFile(fullPath);
    const ext = path.extname(fullPath);
    const cacheControl = ext === '.html' ? 'no-cache' : 'public, max-age=3600';
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': cacheControl,
      'X-Content-Type-Options': 'nosniff',
    });
    if (req.method === 'HEAD') {
      res.end();
    } else {
      res.end(content);
    }
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
  }
});

server.listen(port, host, () => {
  console.log(`APHELION server listening at http://localhost:${port}`);
});
