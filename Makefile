.PHONY: help start dev setup gerador ultrasinger build test lint e2e bun
.DEFAULT_GOAL := start
# Bun do PATH ou o instalado agora em ~/.bun (o shell atual ainda não vê o PATH novo).
BUN := $(shell command -v bun 2>/dev/null || echo $(HOME)/.bun/bin/bun)
RUN := $(BUN) scripts/run.ts

help: ## Lista alvos
	@grep -E '^[a-z0-9]+:.*##' $(MAKEFILE_LIST) | awk -F':.*## ' '{printf "  %-11s %s\n", $$1, $$2}'
start: bun ## Instala o que faltar, build e abre em http://localhost:3001 (modo festa; padrão)
	$(RUN) start
dev: bun ## Desenvolvimento: front em :5173 + API em :3001 com reload
	$(RUN) dev
setup: bun ## Só instala: dependências + yt-dlp/ffmpeg em tools/bin se o sistema não tiver
	$(RUN) setup
gerador: bun ## Gerador de karaokê por link do YouTube (UltraSinger, ~5 GB, uma vez)
	$(RUN) gerador
ultrasinger: gerador
build: bun ## Build de produção em dist/
	$(BUN) run build
test: bun ## Testes de lógica (bun test)
	$(BUN) run test
lint: bun ## Biome + tsc
	$(BUN) run lint
e2e: bun ## Playwright com mic falso (Chrome instalado)
	$(BUN) run e2e
bun:
	@test -x "$(BUN)" || curl -fsSL https://bun.sh/install | bash
