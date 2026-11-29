#!/bin/bash
# 启动 Furigana Lyrics 本地服务（静态文件 + 歌词/曲库 API）并打开浏览器。
set -euo pipefail

cd "$(dirname "$0")"

HOST=127.0.0.1
PORT=8765
LAST_PORT=$((PORT + 9))

if ! command -v node >/dev/null 2>&1; then
  echo "需要 Node.js：brew install node"
  exit 1
fi

health_ok() {
  local code
  code=$(curl -s -m 1 -o /dev/null -w '%{http_code}' "http://${HOST}:$1/api/health" 2>/dev/null || true)
  [ "${code}" = "200" ]
}

port_busy() {
  lsof -nP -iTCP:"$1" -sTCP:LISTEN >/dev/null 2>&1
}

# 已经有一个本应用的服务在跑：直接开浏览器，不再启第二个
while [ "$PORT" -le "$LAST_PORT" ]; do
  if health_ok "$PORT"; then
    echo "已在运行：http://${HOST}:${PORT}"
    open "http://${HOST}:${PORT}"
    exit 0
  fi
  if ! port_busy "$PORT"; then
    break
  fi
  echo "端口 ${PORT} 被其他程序占用，换一个…"
  PORT=$((PORT + 1))
done

if [ "$PORT" -gt "$LAST_PORT" ]; then
  echo "端口 ${PORT} 之前都被占用，先关掉不用的服务：lsof -nP -iTCP:8765 -sTCP:LISTEN"
  exit 1
fi

URL="http://${HOST}:${PORT}"
echo "Starting Furigana Lyrics at ${URL}"
(sleep 0.8 && open "${URL}") &
exec node scripts/serve.mjs --port "$PORT" --bind "$HOST"
