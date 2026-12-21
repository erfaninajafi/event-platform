#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
umask 077
if [[ ! -e .env ]]; then
python3 - <<'PY'
import secrets
with open('.env','x') as f:
    for key in ['MYSQL_PASSWORD','MYSQL_ROOT_PASSWORD','SESSION_SECRET','ADMIN_PASSWORD']:
        print(key+'='+secrets.token_hex(24),file=f)
    print('PUBLIC_URL=http://localhost:8088\nBIND_ADDRESS=127.0.0.1\nEXACD_HOST=\nEXACD_TOKEN=',file=f)
PY
fi
docker compose up -d --build
echo 'Admin password: see ADMIN_PASSWORD in .env'
