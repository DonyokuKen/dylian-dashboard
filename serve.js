#!/usr/bin/env node
// Dylian Tech app dashboard — password-gated static server.
// Serves the repo root on 127.0.0.1:3105. The static files live at the
// repo root so plain static hosting (e.g. Hostinger) can serve them too.
// Auth is server-side: POST /login with {"password": "..."} is checked
// against the SHA-256 hash in .pw-hash (mode 600, gitignored, never in
// the repo). On success a random session token is set as an HttpOnly
// cookie and kept in memory.
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = __dirname;
const PORT = 3105;
const HOST = '127.0.0.1';
const HASH_FILE = path.join(__dirname, '.pw-hash');
const COOKIE = 'dylian_dash';

let pwHash = '';
try {
  pwHash = fs.readFileSync(HASH_FILE, 'utf8').trim();
} catch (e) {
  console.error('missing .pw-hash — create it with the SHA-256 of the dashboard password');
  process.exit(1);
}

const sessions = new Set();

// App health probes for GET /api/status. Each app is checked at its
// origin: local ports on this VM, or the live aselole URL for the two
// apps hosted on sisfor1d. Any HTTP response counts as online; only a
// connection error or timeout counts as offline. The dyliantech.id
// URLs are NOT probed here because they go through Cloudflare Tunnel
// and can fail from this VM even when the app itself is up.
const APPS = [
  { id: 'work', url: 'http://127.0.0.1:8898/' },
  { id: 'bot', url: 'http://127.0.0.1:8782/' },
  { id: 'chat', url: 'http://127.0.0.1:8769/' },
  { id: 'web1d', url: 'https://web1d-sisfor.aselole.dpdns.org/' },
  { id: 'gbi1d', url: 'http://127.0.0.1:8771/' },
  { id: 'renungan', url: 'https://renungan.aselole.dpdns.org/' },
  { id: 'rb3d', url: 'http://127.0.0.1:3103/' },
  { id: 'gastra', url: 'http://127.0.0.1:3104/' },
  { id: 'ai', url: 'http://127.0.0.1:20129/' },
  { id: 'judol', url: 'http://127.0.0.1:8890/' },
  { id: 'privacy', url: 'http://127.0.0.1:8777/' },
  { id: 'heep', url: 'http://127.0.0.1:8783/' },
];

let statusCache = null; // { at, status } — refreshed at most every 10 s
async function probe(app) {
  try {
    await fetch(app.url, { method: 'GET', redirect: 'manual', signal: AbortSignal.timeout(3000) });
    return 'online';
  } catch (e) {
    return 'offline';
  }
}
async function getStatus() {
  const now = Date.now();
  if (statusCache && now - statusCache.at < 10000) return statusCache;
  const entries = await Promise.all(APPS.map(async (a) => [a.id, await probe(a)]));
  statusCache = { at: now, status: Object.fromEntries(entries) };
  return statusCache;
}

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

function authed(req) {
  const m = /dylian_dash=([A-Za-z0-9_-]+)/.exec(req.headers.cookie || '');
  return m && sessions.has(m[1]);
}

function sendFile(res, file, status = 200) {
  fs.readFile(file, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      return res.end('Not found');
    }
    const ext = path.extname(file).toLowerCase();
    res.writeHead(status, { 'Content-Type': TYPES[ext] || 'application/octet-stream' });
    res.end(data);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const p = url.pathname;

  if (p === '/login' && req.method === 'POST') {
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 1024) req.destroy(); });
    req.on('end', () => {
      let pw = '';
      try { pw = JSON.parse(body).password || ''; } catch (e) { /* ignore */ }
      const h = crypto.createHash('sha256').update(pw).digest('hex');
      // Constant-time compare against the stored hash.
      const a = Buffer.from(h);
      const b = Buffer.from(pwHash);
      const ok = a.length === b.length && crypto.timingSafeEqual(a, b);
      if (!ok) {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: false }));
      }
      const token = crypto.randomBytes(24).toString('base64url');
      sessions.add(token);
      res.writeHead(200, {
        'Content-Type': 'application/json',
        'Set-Cookie': `${COOKIE}=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=2592000`,
      });
      res.end(JSON.stringify({ ok: true }));
    });
    return;
  }

  if (p === '/logout') {
    const m = /dylian_dash=([A-Za-z0-9_-]+)/.exec(req.headers.cookie || '');
    if (m) sessions.delete(m[1]);
    res.writeHead(302, {
      Location: '/login',
      'Set-Cookie': `${COOKIE}=; HttpOnly; Path=/; Max-Age=0`,
    });
    return res.end();
  }

  if (p === '/login') return sendFile(res, path.join(ROOT, 'login.html'));
  if (p === '/style.css') return sendFile(res, path.join(ROOT, 'style.css'));

  if (!authed(req)) {
    res.writeHead(302, { Location: '/login' });
    return res.end();
  }

  if (p === '/api/status') {
    const s = await getStatus();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ checkedAt: new Date(s.at).toISOString(), status: s.status }));
  }

  if (p === '/' || p === '/index.html') return sendFile(res, path.join(ROOT, 'index.html'));

  res.writeHead(404, { 'Content-Type': 'text/plain' });
  res.end('Not found');
});

server.listen(PORT, HOST, () => {
  console.log(`dylian-dashboard serving ${ROOT} on http://${HOST}:${PORT}`);
});
