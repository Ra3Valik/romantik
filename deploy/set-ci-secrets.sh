#!/usr/bin/env bash
# Записывает секреты CI в репозиторий. Нужен GitHub CLI: winget install GitHub.cli, затем gh auth login
#   deploy/set-ci-secrets.sh ~/.ssh/romantik_ci root@1.2.3.4
set -euo pipefail
key=${1:?Укажите файл закрытого ключа}
target=${2:?Укажите адрес вида root@1.2.3.4}
cd "$(dirname "$0")/.."

# Отпечаток сервера берём из своего known_hosts, которому уже доверяем
known=$(ssh-keygen -F "${target#*@}" | grep -v '^#')
gh secret set DEPLOY_SSH_KEY < "$key"
printf '%s\n' "$known" | gh secret set DEPLOY_KNOWN_HOSTS
printf '%s' "$target" | gh secret set DEPLOY_TARGET
gh secret list
