#!/usr/bin/env bun
// yt-dlp falso: imprime o progresso no formato do --progress-template e cria o arquivo do `-o`.
import { writeFileSync } from 'node:fs';

const out = process.argv[process.argv.indexOf('-o') + 1] ?? '';
console.log('download:25 100 NA');
console.log('download:100 100 NA');
writeFileSync(out.replace('%(ext)s', 'm4a'), '');
