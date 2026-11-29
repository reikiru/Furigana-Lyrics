import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createFileStore } from './lyrics-store.mjs';
import {
  fetchNeteaseSong,
  fetchNeteasePlaylist,
  fetchNeteaseAlbum,
} from './lyrics-fetcher.mjs';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

async function readJsonBody(req) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > 2 * 1024 * 1024) {
      throw new Error('Payload too large');
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? JSON.parse(raw) : {};
}

export function createAppServer({ staticDir, dataDir } = {}) {
  const rootDir = resolve(staticDir || join(dirname(fileURLToPath(import.meta.url)), '..'));
  const store = createFileStore(dataDir || join(rootDir, 'data', 'lyrics'));

  return createServer(async (req, res) => {
    const url = new URL(req.url || '/', 'http://localhost');
    const pathname = decodeURIComponent(url.pathname);
    const method = (req.method || 'GET').toUpperCase();

    if (pathname === '/api/health' && method === 'GET') {
      return sendJson(res, 200, { ok: true, storage: 'file' });
    }

    if (pathname === '/api/import/netease' && method === 'GET') {
      const songId = url.searchParams.get('id') || '';
      try {
        const data = await fetchNeteaseSong(songId);
        return sendJson(res, 200, data);
      } catch (err) {
        const msg = err.message || '网易云歌词获取失败';
        const status = msg.includes('无效') ? 400 : msg.includes('未找到') ? 404 : 502;
        return sendJson(res, status, { error: msg });
      }
    }

    const collectionMatch = pathname.match(/^\/api\/import\/netease\/(playlist|album)$/);
    if (collectionMatch && method === 'GET') {
      const kind = collectionMatch[1];
      const id = url.searchParams.get('id') || '';
      try {
        const data =
          kind === 'playlist' ? await fetchNeteasePlaylist(id) : await fetchNeteaseAlbum(id);
        return sendJson(res, 200, data);
      } catch (err) {
        const msg = err.message || '网易云曲目读取失败';
        const status = msg.includes('无效') ? 400 : msg.includes('未找到') ? 404 : 502;
        return sendJson(res, status, { error: msg });
      }
    }

    if (pathname === '/api/lyrics') {
      try {
        if (method === 'GET') {
          return sendJson(res, 200, { items: store.list() });
        }
        if (method === 'POST') {
          const body = await readJsonBody(req);
          const created = store.save(body);
          return sendJson(res, 201, created);
        }
        return sendJson(res, 405, { error: 'Method not allowed' });
      } catch (err) {
        return sendJson(res, 400, { error: err.message || 'Bad request' });
      }
    }

    if (pathname.startsWith('/api/lyrics/')) {
      const id = pathname.slice('/api/lyrics/'.length);
      try {
        if (method === 'GET') {
          const rec = store.get(id);
          return rec ? sendJson(res, 200, rec) : sendJson(res, 404, { error: 'Not found' });
        }
        if (method === 'PUT') {
          const body = await readJsonBody(req);
          const updated = store.save({ ...body, id });
          return sendJson(res, 200, updated);
        }
        if (method === 'DELETE') {
          const ok = store.remove(id);
          return ok ? sendJson(res, 200, { ok: true }) : sendJson(res, 404, { error: 'Not found' });
        }
        return sendJson(res, 405, { error: 'Method not allowed' });
      } catch (err) {
        return sendJson(res, 400, { error: err.message || 'Bad request' });
      }
    }

    // Serve static frontend files
    if (method !== 'GET' && method !== 'HEAD') {
      return sendJson(res, 405, { error: 'Method not allowed' });
    }

    const relPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    const resolved = resolve(rootDir, relPath);
    if (!resolved.startsWith(rootDir) || !existsSync(resolved) || !statSync(resolved).isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Not Found');
    }

    const mime = MIME_TYPES[extname(resolved).toLowerCase()] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': mime });
    if (method === 'HEAD') return res.end();
    res.end(readFileSync(resolved));
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const getArg = (flag, fallback) => {
    const idx = args.indexOf(flag);
    return idx >= 0 && args[idx + 1] ? args[idx + 1] : fallback;
  };
  const port = Number(getArg('--port', process.env.PORT || '8765'));
  const host = getArg('--bind', process.env.HOST || '127.0.0.1');
  const dataDir = getArg('--data-dir', '');

  const app = createAppServer({ dataDir: dataDir || undefined });
  app.listen(port, host, () => {
    console.log(`Furigana Lyrics listening on http://${host}:${port}`);
  });
}
