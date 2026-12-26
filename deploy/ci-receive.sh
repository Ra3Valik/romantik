#!/usr/bin/env bash
# Лежит на сервере как /opt/romantik/ci-receive.sh. Ключ CI может запустить только этот скрипт:
# он принимает образ сайта через stdin, обновляет сайт и возвращает прежнюю версию, если новая не отвечает.
set -euo pipefail
cd /opt/romantik
exec 9>.deploy.lock
flock -w 300 9

docker image inspect romantik:latest >/dev/null 2>&1 && docker tag romantik:latest romantik:previous
gunzip | docker load

healthy() {
  for _ in $(seq 30); do
    docker compose exec -T app node -e 'fetch("http://localhost:3000").then(r=>process.exit(r.ok?0:1),()=>process.exit(1))' </dev/null 2>/dev/null && return 0
    sleep 1
  done
  return 1
}

if docker compose up -d --no-deps app </dev/null && healthy; then
  docker image prune -f >/dev/null
  echo "Сайт обновлён"
else
  echo "Новая версия не отвечает, возвращаю прежнюю" >&2
  docker compose logs --tail 30 app >&2 </dev/null || true
  docker tag romantik:previous romantik:latest
  docker compose up -d --no-deps app </dev/null
  exit 1
fi
