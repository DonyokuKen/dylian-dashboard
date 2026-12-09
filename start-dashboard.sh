#!/bin/bash
# start-dashboard.sh — serve the Dylian Tech app dashboard on 127.0.0.1:3105. Idempotent.
# Serves the repo root via serve.js (password-gated).
# Public URL is wired via the Cloudflare tunnel (app.dyliantech.id -> :3105).
set -u
cd /home/hatch/workspace/dylian-dashboard || exit 1
if ! (ss -tln 2>/dev/null | grep -q ':3105 '); then
  setsid nohup node serve.js >> /home/hatch/workspace/dylian-dashboard/serve.log 2>&1 < /dev/null &
  sleep 2
fi
curl -s -o /dev/null -w "dashboard local: %{http_code}\n" http://127.0.0.1:3105/login
