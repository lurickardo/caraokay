#!/usr/bin/env bun
// uv falso: `uv sync` cai como sem rede (o teste confere a mensagem e que nada fica "instalado").
console.error('error: Failed to fetch: sem rede');
process.exit(2);
