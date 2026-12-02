#!/usr/bin/env bash
# 伺服器版（ballast-server）的更新腳本（F54，仿 ballast 的同名腳本）。在伺服器上的 ~/product-intel-radar 執行：
#
#   scripts/server_update.sh            # git pull --ff-only → 建置 → 換新容器 → 等 healthy → 印出版本
#   scripts/server_update.sh --no-pull  # 不拉程式，用目前的版本建置、啟動（第一次部署）
#
# 先只建置（docker compose build）：建置失敗時舊容器照常跑，網站不會停。建置成功才換容器（up -d）。
# 不印 .env 的任何值。結束碼：0＝成功；1＝pull、建置、啟動或 healthy 失敗（原因印在最後）。
set -uo pipefail
cd "$(dirname "$0")/.."

LOG="${PIR_SERVER_LOG:-/tmp/product-intel-radar-server.log}"
HEALTHY_WAIT_SECONDS=120      # 工程預設
COMPOSE="docker compose -f deploy/server/compose.yml"
URL="http://127.0.0.1:3200"

exec > >(tee -a "$LOG") 2>&1
say() { echo "[$(date '+%F %T')] $*"; }
fail() { say "失敗：$*"; say "完整紀錄：${LOG}；容器 log：${COMPOSE} logs web --tail 50"; exit 1; }
START=$(date +%s)

docker info >/dev/null 2>&1 || fail "Docker 沒有回應：sudo systemctl status docker"
[ -f .env ] || fail "找不到 .env（依 .env.example 建立、chmod 600、由 Brian 填值）"

if [ "${1:-}" != "--no-pull" ]; then
  say "== git pull --ff-only"
  git pull --ff-only || fail "git pull 失敗（伺服器上不要改程式；有本機修改時先 git status 看是什麼）"
fi

GIT_COMMIT_SHA="$(git rev-parse HEAD)"
export GIT_COMMIT_SHA
say "== 建置 ${GIT_COMMIT_SHA:0:7}（$(git log -1 --format='%s' | cut -c1-60)）"
$COMPOSE build || fail "建置失敗，舊容器照常在跑（訊息見上方）"

say "== 換新容器"
$COMPOSE up -d || fail "docker compose up 失敗（訊息見上方）"

say "== 等 healthy（最多 ${HEALTHY_WAIT_SECONDS} 秒）"
UP=$(date +%s)
while :; do
  state=$($COMPOSE ps --format '{{.State}} {{.Health}}' web 2>/dev/null)
  [ "$state" = "running healthy" ] && break
  [ $(( $(date +%s) - UP )) -gt "$HEALTHY_WAIT_SECONDS" ] && fail "${HEALTHY_WAIT_SECONDS} 秒後還沒 healthy（目前：${state:-沒有容器}）"
  sleep 3
done

running=$(curl -fsS "$URL/api/ai" 2>/dev/null | sed -n 's/.*"version":"\([^"]*\)".*/\1/p')
[ "$running" = "${GIT_COMMIT_SHA:0:7}" ] || fail "網站回報的版本（${running:-讀不到}）跟這次建置的 ${GIT_COMMIT_SHA:0:7} 不同"
say "READY in $(( $(date +%s) - START ))s：版本 ${running}（${URL}；對外網址見 tailscale serve status）"
