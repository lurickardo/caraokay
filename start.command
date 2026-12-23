#!/bin/bash
# caraOkay no macOS: duplo clique no Finder (1ª vez: botão direito → Abrir, por causa do Gatekeeper).
# Mesmo papel do start.cmd: garante o Bun e chama scripts/run.ts (sem precisar de make/Xcode).
cd "$(dirname "$0")" || exit 1
BUN="$(command -v bun || echo "$HOME/.bun/bin/bun")"
[ -x "$BUN" ] || curl -fsSL https://bun.sh/install | bash
"$BUN" scripts/run.ts "$@" || read -rp "Algo deu errado (mensagem acima). Enter fecha."
