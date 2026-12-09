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

const server = http.createServer((req, res) => {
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

  if (p === '/' || p === '/index.html') return sendFile(res, path.join(ROOT, 'index.html'));

  res.writeHead(404, { 'Content-Type': 'text/plain' });
  res.end('Not found');
});

server.listen(PORT, HOST, () => {
  console.log(`dylian-dashboard serving ${ROOT} on http://${HOST}:${PORT}`);
});
