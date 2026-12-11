#!/usr/bin/env node
/**
 * Antigravity Sidecar HTTP server for 二游立绘搜寻 (gacha-art-finder).
 */
import { execFile } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ArtError,
  GAMES,
  checkedUrl,
  downloadRoot,
  fetchImage,
  gameSummary,
  illustrate,
  saveImages,
  searchGames,
} from './core.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const INDEX_HTML_PATH = join(__dirname, 'index.html');

function jsonResponse(res, status, payload) {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.end(JSON.stringify(payload));
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.byteLength;
    if (size > 512 * 1024) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

function resolveRoute(pathname) {
  // Support both root `/` and proxy-prefixed paths ending with `/gacha-art/...`
  const marker = '/gacha-art/';
  const idx = pathname.indexOf(marker);
  if (idx !== -1) return pathname.slice(idx);
  if (pathname.endsWith('/healthz')) return '/healthz';
  return pathname;
}

const server = createServer(async (req, res) => {
  try {
    const parsedUrl = new URL(String(req.url ?? '/'), 'http://127.0.0.1');
    const route = resolveRoute(parsedUrl.pathname);

    if (route === '/healthz') {
      jsonResponse(res, 200, { ok: true, downloadRoot: downloadRoot() });
      return;
    }

    if (route === '/' || route === '/index.html') {
      const html = readFileSync(INDEX_HTML_PATH, 'utf8');
      res.statusCode = 200;
      res.setHeader('content-type', 'text/html; charset=utf-8');
      res.setHeader('cache-control', 'no-store');
      res.end(html);
      return;
    }

    if (route === '/gacha-art/games') {
      jsonResponse(res, 200, {
        games: GAMES.map(gameSummary),
        downloadRoot: downloadRoot(),
      });
      return;
    }

    if (route === '/gacha-art/search') {
      const game = parsedUrl.searchParams.get('game') ?? '';
      const keyword = parsedUrl.searchParams.get('q') ?? '';
      const result = await searchGames(
        keyword,
        game === '' || game === 'all' ? undefined : [game],
      );
      jsonResponse(res, 200, result);
      return;
    }

    if (route === '/gacha-art/art') {
      const result = await illustrate(
        parsedUrl.searchParams.get('game'),
        parsedUrl.searchParams.get('title'),
      );
      jsonResponse(res, 200, result);
      return;
    }

    if (route === '/gacha-art/image') {
      const parsed = checkedUrl(parsedUrl.searchParams.get('u'));
      const { buffer, type } = await fetchImage(parsed);
      res.statusCode = 200;
      res.setHeader('content-type', type);
      res.setHeader('x-content-type-options', 'nosniff');
      res.setHeader('cache-control', 'private, max-age=86400');
      res.end(buffer);
      return;
    }

    if (route === '/gacha-art/download') {
      if (req.method !== 'POST') {
        jsonResponse(res, 405, { error: 'method', message: '只支持 POST' });
        return;
      }
      const text = await readBody(req);
      if (text === null) {
        jsonResponse(res, 413, { error: 'too-large', message: '请求体过大' });
        return;
      }
      let body;
      try {
        body = JSON.parse(text);
      } catch {
        jsonResponse(res, 400, { error: 'bad-json', message: '请求体不是 JSON' });
        return;
      }
      if (body === null || typeof body !== 'object' || Array.isArray(body)) {
        jsonResponse(res, 400, { error: 'bad-request', message: '请求体必须是对象' });
        return;
      }
      const result = await saveImages(body.game, body.title, body.urls, body.names);
      jsonResponse(res, 200, result);
      return;
    }

    if (route === '/gacha-art/open-folder') {
      if (req.method !== 'POST') {
        jsonResponse(res, 405, { error: 'method', message: '只支持 POST' });
        return;
      }
      const text = await readBody(req);
      let target = downloadRoot();
      try {
        const body = text ? JSON.parse(text) : {};
        if (typeof body?.path === 'string' && body.path.trim() !== '') {
          const candidate = resolve(body.path.trim());
          const root = resolve(downloadRoot());
          if (candidate.toLowerCase().startsWith(root.toLowerCase()) && existsSync(candidate)) {
            target = candidate;
          }
        }
      } catch {
        // fallback to root
      }
      if (process.platform === 'win32') {
        execFile('explorer.exe', [target], () => {});
      }
      jsonResponse(res, 200, { ok: true, path: target });
      return;
    }

    res.statusCode = 404;
    res.setHeader('content-type', 'text/plain; charset=utf-8');
    res.end('Not Found');
  } catch (error) {
    const status = error instanceof ArtError ? 400 : 500;
    jsonResponse(res, status, {
      error: error?.code ?? 'internal',
      message: error?.message ?? String(error),
    });
  }
});

const rawPort =
  process.env.ANTIGRAVITY_SIDECAR_WEB_PORT ||
  process.env.ANTIGRAVITY_SIDECAR_PORT ||
  process.env.PORT ||
  '0';
const listenPort = Number.parseInt(rawPort, 10);
const port = Number.isFinite(listenPort) && listenPort >= 0 ? listenPort : 0;

server.listen(port, '127.0.0.1', () => {
  const addr = server.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : port;
  console.log(`[gacha-art-finder/gallery_pane] listening on http://127.0.0.1:${actualPort} (pid=${process.pid})`);
});

const shutdown = () => {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1500).unref();
};
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
