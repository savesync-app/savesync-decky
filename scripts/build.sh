#!/usr/bin/env bash
# Builds the Steam Deck plugin zip: build/SaveSync-decky.zip
# Install it in Decky Loader → Settings → Developer → "Install plugin from ZIP".
#
# The plugin ships the `savesync` agent from github.com/savesync-app/savesync, built as a
# static musl binary in Docker so it runs on SteamOS whatever glibc it has.
#   SAVESYNC_SRC=../savesync   use a local checkout instead of cloning
#   SAVESYNC_REF=main          branch or tag to clone
set -euo pipefail
cd "$(dirname "$0")/.."

SRC="${SAVESYNC_SRC:-}"
if [ -z "$SRC" ]; then
  if [ -d ../savesync/crates/savesync-agent ]; then
    SRC=../savesync
  else
    SRC=build/savesync-src
    rm -rf "$SRC"
    git clone --depth 1 --branch "${SAVESYNC_REF:-main}" https://github.com/savesync-app/savesync "$SRC"
  fi
fi

echo "› building the agent from $SRC (static, x86_64)…"
docker build --platform linux/amd64 --target binaries --output type=local,dest=build/bin "$SRC"

echo "› building the plugin UI…"
# The texts the agent writes, so the panel can translate them: from the agent it ships.
cp "$SRC/crates/savesync-core/locales/messages.json" src/locales/messages.json
npm ci --no-audit --no-fund
npm run check
npm run build

echo "› packaging…"
rm -rf build/zip && mkdir -p build/zip/SaveSync/bin build/zip/SaveSync/dist
cp dist/index.js build/zip/SaveSync/dist/
cp main.py plugin.json package.json README.md LICENSE build/zip/SaveSync/
cp build/bin/savesync build/zip/SaveSync/bin/savesync
chmod +x build/zip/SaveSync/bin/savesync
rm -f build/SaveSync-decky.zip
if command -v zip >/dev/null; then
  (cd build/zip && zip -qr ../SaveSync-decky.zip SaveSync)
else
  (cd build/zip && python3 -m zipfile -c ../SaveSync-decky.zip SaveSync)
fi
echo "✔ build/SaveSync-decky.zip"
