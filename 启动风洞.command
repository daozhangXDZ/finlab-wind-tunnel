#!/bin/zsh
set -eu
cd -- "$(dirname "$0")"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v node >/dev/null; then
  for n in "$HOME"/.nvm/versions/node/*/bin/node(N); do
    if [[ -x "$n" ]]; then export PATH="${n:h}:$PATH"; fi
  done
fi
if ! command -v node >/dev/null; then
  echo "需要 Node.js 20 或更新版本。"
  exit 1
fi
url="http://127.0.0.1:4178/"
if curl -fsS --noproxy '*' "${url}api/cases" 2>/dev/null | grep -q 'plate4-2'; then
  open "$url"
  exit 0
fi
echo '关闭此终端会停止风洞服务。'
(sleep 1; open "$url") &
exec node server.mjs
