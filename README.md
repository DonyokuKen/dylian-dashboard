# Dylian Tech — App Dashboard

One password-protected landing page for all of Grady's apps, at
https://app.dyliantech.id/

## What it is

A static dashboard (no framework, plain HTML/CSS) listing every app with a
link to its own `*.dyliantech.id` subdomain. The static files live at the
repo root so plain static hosting can serve them too (the password gate
below only applies when served by `serve.js`):

- **Business** — Work (invoice & quotation), Bot (Muse WA bot), Chat (Ibi & Lia)
- **Church — GBI Rayon 1D** — Web1D, GBI 1D site, Renungan, Roombooking 3D
- **Tools & Monitoring** — Gastra, AI (9Router), Judol Monitor, Privacy Monitor, Heep

## Password

The dashboard is gated server-side. The password is **not** in this repo:
`serve.js` checks the submitted password against the SHA-256 hash in
`.pw-hash` (mode 600, gitignored, lives only on the server). On success it
sets a random HttpOnly session cookie (30 days).

To change the password, replace `.pw-hash` with the SHA-256 hex of the new
password and restart the server.

## Running it

```bash
bash start-dashboard.sh   # serves the repo root on 127.0.0.1:3105
```

## Hosting on Hostinger (static)

The repo root has an `index.html`, so Hostinger's Git deployment serves it
directly. Note: static hosting cannot run `serve.js`, so the password gate
does **not** apply there — use Hostinger's directory password protection
(hPanel → Password Protect Directories) if the copy on Hostinger must stay
locked. The password-gated copy is the one at `app.dyliantech.id`, served
by this VM through the Cloudflare tunnel.

The public URL is wired through the Cloudflare tunnel
(`app.dyliantech.id` → `127.0.0.1:3105`). The DNS record for each
`*.dyliantech.id` subdomain is a CNAME to the tunnel
(`<tunnel-id>.cfargotunnel.com`).
