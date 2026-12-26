#!/usr/bin/env bash
# Собирает образ на этом компьютере и запускает его на сервере:
#   deploy/deploy.sh vdsina love.example.com
set -euo pipefail
host=${1:?Укажите SSH-хост}
domain=${2:?Укажите домен}
cd "$(dirname "$0")/.."

docker build --platform linux/amd64 -t romantik:latest .
docker save romantik:latest | gzip | ssh "$host" 'gunzip | docker load'
ssh "$host" 'mkdir -p /opt/romantik'
scp deploy/compose.yml deploy/Caddyfile "$host:/opt/romantik/"
# APP_SECRET создаётся один раз: без него не расшифровать ключи Claude и ссылки в аккаунтах
ssh "$host" "cd /opt/romantik && umask 077 && touch .env \
  && { grep -q ^APP_SECRET= .env || echo APP_SECRET=\$(openssl rand -hex 32) >> .env; } \
  && { grep -q ^TELEGRAM_BOT_TOKEN= .env || echo TELEGRAM_BOT_TOKEN= >> .env; } \
  && sed -i '/^DOMAIN=/d' .env && echo DOMAIN=$domain >> .env \
  && docker compose up -d && docker image prune -f && docker compose ps"
