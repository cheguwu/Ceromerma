#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  RUNTIME_NODE="$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin"
  if [ -x "$RUNTIME_NODE/node" ]; then export PATH="$RUNTIME_NODE:$PATH"; else echo 'Instala Node.js 22.12 o superior para continuar.'; exit 1; fi
fi
if [ ! -d node_modules ]; then
  if command -v npm >/dev/null 2>&1; then npm install
  elif [ -x "$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/bin/fallback/pnpm" ]; then "$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/bin/fallback/pnpm" install
  else echo 'Instala npm o pnpm para descargar las dependencias.'; exit 1; fi
fi
exec node scripts/dev.mjs
