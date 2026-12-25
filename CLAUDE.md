# caraOkay — instruções para agentes

Karaokê de festa no navegador: YouTube como trilha, mic → pitch em tempo real → nota 0–10000.
Roda **local** (notebook da festa). Responder em pt-BR.

## Regras (herdadas do arborr)

1. **Doc junto do código.** Mudou comportamento → atualize README.md/este arquivo no mesmo commit. Diga o _porquê_ e o que a feature NÃO faz.
2. **Relatório de gaps** ao fim de toda entrega: o que ficou de fora e efeitos colaterais, procurados ativamente.
3. **Nada carrega em silêncio — obrigatório em todo o site.** Mexeu em qualquer coisa que carrega (fetch, import, upload, áudio, vídeo, rota lenta, página nova): loading no mesmo commit, **do tipo certo para a feature**:
   - **Progresso conhecido** (baixar/importar música, upload, etapas do servidor) → **porcentagem real** (ex.: `DownloadBar`), nunca barra falsa. Só vale o que foi **medido** (bytes do yt-dlp, `Content-Length`, upload, `NN%|` do tqdm, bipes tocados); etapa sem medida usa `Bar` sem `p` (trecho indeterminado), nunca % por tempo.
   - **Página/seção/lista inteira** → **skeleton** com layout real.
   - **Ação em botão** (salvar, buscar, confirmar) → **spinner** no botão (`pending`) + botão desabilitado.
   - **Duração desconhecida e sem layout** → indicador indeterminado discreto.

   Sempre: `aria-busy` + `role="status"`, respeitar `prefers-reduced-motion`; erro → `role="alert"` + "Tentar de novo" (nunca skeleton eterno). Peças em `src/components/ui/loading.tsx` (`Spinner`, `Bar`, `Skeleton`, `Busy`), guia em `DESIGN.md` § Loading. Sem loading = não está pronto.
4. **Commits** sem `Co-Authored-By` e sem menção a IA.
5. Botão só-ícone: `title` + `aria-label`.
6. **UI nova ou mudança visual → carregar a skill `anti-ai-design` e seguir `DESIGN.md`.** Token novo entra em `DESIGN.md` + `src/index.css` antes do uso. `tests/anti-ai.test.ts` reprova os padrões banidos.

## Skills do projeto

| Assunto                                                                | Skill                                               |
| ---------------------------------------------------------------------- | --------------------------------------------------- |
| Tela, componente, estilo, animação, texto de interface, revisão visual | `anti-ai-design` (`.claude/skills/anti-ai-design/`) |

## Mapa

- `src/lib/ultrastar.ts` — parser UltraStar `.txt` (BPM×4, `#GAP` ms, pitch 0 = MIDI 60, `~` removido).
- `src/lib/scoring.ts` — `Scorer`: crédito contínuo por frame, octave fold, 9000 notas + 1000 bônus de linha, faixas (`TIERS`).
- `src/features/audio/` — `pitch-worklet.ts` (janela 2048 / hop 512) → `pitch.ts` (pitchy/MPM, gate RMS, clarity ≥ 0.9, mediana 5) → `useMic.ts`.
- `src/features/player/youtubeClock.ts` — relógio interpolado (ressincroniza > 50 ms); `mediaSource(<audio>)` adapta a trilha sem voz.
- `server/audio.ts` — `fetchOriginal` (yt-dlp → `data/audio/`), `storeInstrumental` (WAV → ffmpeg AAC em `data/stems/`), `modelResponse` (HTDemucs 180 MB, baixa 1× do HF com tee), `fileResponse` (Range, o `<audio>` precisa).
- `src/features/separation/` — `separator.worker.ts` (demucs-web + onnxruntime-web WebGPU, instrumental = mistura − voz), `jobs.ts` (`ensureInstrumental`: um job de GPU por vez; etapas audio → load → decode → prepare → model → separate → store → encode; `p` só quando medido), `JobStatus` (barra), `wav.ts`.
- `src/features/audio/calibrate.ts` — 8 bipes por `<audio>` + mesmo relógio da música → `estimateLatency` (mediana, ≥ 5 bipes ouvidos). Atraso por aparelho em `latencyByDevice`.
- `src/lib/performance.ts` — modos (`solo/duelo/dueto/passa`), `assign` (linhas por cantor + turnos), `stats` (acerto, douradas, sequência). `src/lib/rotation.ts` (rodízio da fila), `src/lib/night.ts` (prêmios).
- `src/stores/queueStore.ts` — fila persistida **já na ordem de cantar**: `insertFair` (rodízio só decide onde o pedido entra), `moveTo`, `rename`, `clear`, `sung`/`withoutSung` (vez usada sai com duplicatas). `src/features/queue/QueuePanel.tsx` (arrastar, ↑/↓, para a frente, tirar, esvaziar), `useOrderedQueue.ts` (`useAddToQueue` com contagem da noite).
- `server/index.ts` — Bun.serve + `bun:sqlite` (`data/karaoke.db`): músicas locais, offset por música, ranking.
- `server/catalog.ts` — catálogo AllKaraoke (índice público encolheu de ~7,7 mil para 22 em 12/2026: a busca depende do USDB; índice em `data/catalog.json`, cache 24 h): `searchCatalog` (sem acento, termos fora de ordem, código `nº`) e `importSong` (baixa o .txt para `songs/` ao confirmar).
- `server/usdb.ts` — USDB (login **obrigatório** pela tela `src/features/setup/UsdbSetup.tsx` (`UsdbGate` em `App.tsx`, troca em Ajustes): `saveUsdbLogin` confere no site e grava `data/usdb.json`; `.env` ganha do arquivo; `UsdbLoginError` = senha errada ≠ rede. Busca `link=list`, `gettxt`, vídeo por `a=` > `v=` > comentários). Rota `/api/usdb` separada para não atrasar a busca local; ids `usdb-<n>`.
- `server/generate.ts` — link do YouTube → UltraSinger (`tools/UltraSinger`, instalado sozinho na 1ª geração por `server/ultrasinger.ts`: etapas `setup-uv → setup-code → setup-deps`, uv em `tools/bin`, ZIP fixado em commit, `uv sync --python 3.12` baixa o Python; marca `.venv/.caraokay-ok` só no fim; clone git com venv vale; Python em `.venv/bin` ou `.venv\\Scripts` no Windows; parada mata a árvore com `pkill -P`/`taskkill /T`) via `server/lyrics_align.py`. Áudio via `fetchOriginal` (yt-dlp de `tools/bin` ou do sistema; o do venv dele leva 403); etapas lidas do log (`download → lyrics → separate → transcribe → pitch → write → save`); `HF_HUB_DISABLE_XET=1` (xet travou download); `PYTHONUTF8=1` (no Windows, saída em pipe é cp1252: título em japonês/russo derrubava a geração); encerra 90 s após escrever o `.txt` (pontuação/MIDI/PDF dele não servem e já penduraram) e após 20 min sem log. Opções `{ lyrics, mode: auto|force|whisper, redo }`; `LyricsReview` = letra não achada/não confere (rota responde `done` com `review`). Ids `yt-<videoId>`; upload manual vira `up-<videoId>`.
- `server/lyrics.ts` — letra real: LRCLIB (`/api/get` com duração → `/api/search` pela duração mais próxima ≤ 30 s) → lyrics.ovh; `cleanLyrics` tira `[tags]`, `(backing vocal)` e linha vazia; `parseLrc`. `LRCLIB_URL`/`LYRICSOVH_URL` para teste.
- `server/lyrics_align.py` — wrapper Python do UltraSinger (upstream intocado): troca `transcribe_with_whisper` por Whisper (cache próprio) → conferência `difflib` (letra × ouvido, `LYRICS_MIN_MATCH` 0.45; abaixo e `auto` → sai com 3 + relatório) → trechos por linha (`line_windows`) → `whisperx.align` com o texto real. `patch_downloads`: modelos via torch.hub com timeout de 60 s e 3 tentativas (o `urlopen` dele não tem: conexão morta pendurava até os 20 min). `--selftest` roda sem venv.
- `server/songfile.ts` — `.txt` de fora: `decodeTxt` (UTF-8/latin-1), `setHeaders`/`withVideo`, `readySong` (exige notas), `songMeta` (artista/título do vídeo), `relineByLyrics` (frases = linhas da letra, por contagem de letras; não bate → deixa as quebras do UltraSinger), `checkFit` (notas, ordem, dentro do áudio).
- Ranking em boards (`boards` + `scores.board_id`): `src/features/ranking/BoardBar.tsx` (escolher, período, baixar, enviar, zerar).
- `src/components/ui/loading.tsx` — `Spinner`, `Bar` (determinada/indeterminada), `Skeleton`, `Busy`. `src/lib/useAsync.ts` — `loading` no mesmo render em que as deps mudam + `reload`. `src/App.tsx` — telas fora da rodada em `lazy` + `Suspense` (`PageSkeleton`), `Guard` (erro de render/pacote), rota `*`.
- `src/features/sing/` — `MeterResizer` (alça: arrastar, ↑/↓, duplo clique = padrão 20 vh; `meterVh` salvo na sessão), `highway.ts` (medidor: régua, banda de tolerância, barras que enchem, agulha em cents, estilhaços, julgamento), `LyricsBar` (wipe por sílaba via `clip-path`), `Odometer`.
- `public/brand/` — logos SVG (texto já em path); favicon, ícones PWA, manifest e OG em `public/`. Regras em `DESIGN.md` § Marca.
- `src/features/result/` — `PerformanceChart` (perfeição por linha) + nota que sobe junto.

- `scripts/run.ts` — **um comando** em macOS/Windows/Linux (`make`, `start.cmd` e `start.command` só garantem o Bun; `start.cmd` recusa rodar de dentro do ZIP): `setup` (bun install + yt-dlp/ffmpeg/ffprobe do sistema ou baixados para `tools/bin`, yt-dlp local com `-U` semanal), `start` (já no ar → só abre navegador; `selfUpdate` + setup + atalho na Área de Trabalho no Windows (`tools/.atalho`) + build + server + Chrome/Edge; `--no-update`, `--no-open`), `dev`, `gerador` (`ensureUltraSinger`). Download/extração em `server/tools.ts` (bsdtar do System32 no Windows). `scripts/update.ts`: instalação por ZIP sem `.git` compara `scripts/version.txt` (export-subst) com o sha do `main`, `applyUpdate` troca pastas de código, mescla `songs/`, só reescreve arquivo que mudou. `.github/workflows/ci.yml` prova em macOS + Windows, inclusive o caminho do ZIP (job `zip`; gerador no `workflow_dispatch`).

- `src/features/{start,roster,round}/` — Início (Cantar agora / Montar rodada), Turma (`rosterStore`: nome, forma, dificuldade, mic), assistente `/rodada?passo=modo|quem|musica` (`ModeStep`, `PeopleStep`, `SongStep` com catálogo/USDB/link/.txt).
- `src/lib/combo.ts` — combo por sílaba, degraus 10/25/50, quebra desce 1, Holofote; `idealMultipliers` normaliza o bônus (perfeito = 10000). `scoring.ts`: `tunedRatio`, `score(mult, ideal)`, `gradeFor`.
- `src/lib/{motion,sfx}.ts` — easings/molas únicos (tempos do osu!) e sons Web Audio com portão `setSinging` (mudo na música). `src/features/sing/ComboHud.tsx`, efeitos de julgamento em `highway.ts`.

## Invariantes

- Tempo **sempre** do relógio da trilha sem voz (`<audio>`), nunca `Date.now()`. Vídeo do YouTube fica **mudo** e segue a trilha (seek se escorregar > 250 ms).
- Trilha sem voz é **obrigatória**: sem `data/stems/<id>.m4a` a tela de canto mostra só a separação (erro → "Tentar de novo"). Sem COOP/COEP (quebraria o iframe do YouTube): WASM em 1 thread, trabalho pesado na GPU.
- Frame do mic é datado como `clock.current() − offset − latência do mic dele`.
- Mesmo mic = cantores revezam por trecho (`chunk`, ~15 s, menor em música curta); mics diferentes = paralelo, uma faixa de medidor por mic. Um `Scorer` por cantor.
- Noite = `date(created_at, '-12 hours')` (meio-dia a meio-dia). Nota da noite = melhor nota por pessoa (`COLLATE NOCASE`).
- Cores `--p1..--p4` só identificam cantor/time; no solo tudo continua âmbar. Pessoa = forma + nome, nunca só cor.
- Nenhum som durante a música (`sfx` calado com `setSinging`). Combo só afeta o bônus de linha.
- Transições de tela/passo animam só a entrada: `AnimatePresence mode="wait"` travava com a aba oculta.
- `#VIDEOGAP`/`#START` só definem onde o vídeo começa; tempo das notas é absoluto do vídeo (convenção AllKaraoke).
- Pitch comparado mod 12 (cantar uma oitava abaixo vale).
- Parser desloca a música em oitavas até a mediana ficar em MIDI 54–65: muitos .txt do catálogo gravam pitch MIDI absoluto (SingStar/USDB) e o medidor mostraria "Dó10".
- Legenda própria do vídeo (CC) é desligada com `unloadModule('captions')` no `onReady` **e** a cada vez que o vídeo passa a tocar (o módulo só carrega no play; `cc_load_policy: 0` não basta). e2e `meter.e2e.ts` confere que nenhum `.ytp-caption-segment` aparece.
- Servidor escuta em `127.0.0.1` (`HOST` muda): `0.0.0.0` abre o pop-up do firewall do Windows. Checagens internas usam `127.0.0.1`, não `localhost` (Node resolve `::1` primeiro).
- Instalação por ZIP se atualiza sozinha; com `.git` nunca. Nada fora de `src server scripts public tests .github .claude` é apagado pela atualização; `data/`, `tools/`, `.env` nunca vêm no ZIP.
- `Bun.serve` tem `idleTimeout` padrão de 10 s: rota lenta sem isso tem a conexão cortada ("Failed to fetch" no navegador). Servidor usa 120 s.
- Import do catálogo responde NDJSON com etapas reais (`download` → `fallback`? → `validate` → `save` → `done`/`error`); jsDelivr tem 8 s antes de cair para o raw do GitHub. Eventos podem trazer `p` (0..1 dentro da etapa: yt-dlp via `--progress-template`, tqdm do UltraSinger); a barra de download (`src/features/library/DownloadBar.tsx`, `downloadProgress`) anda só com `p` medido e muda de trecho quando chega etapa nova. O import do catálogo (.txt de KB) só tem etapas.

- Fila: entrada sai quando a música começa a tocar (`onPlaying`), não só no fim; `SingPage` congela a entrada (`kept`) para o setup não cair na sessão no meio do canto.
- Exatamente um board sem `archived_at` (o "em uso"); trigger põe nota nova nele. "Noite", prêmios e `rankToday` filtram por ele. Zerar = arquivar (nada apagado). Import cria board arquivado novo; conteúdo idêntico a um board existente → 409.
- `.txt` de fora (USDB, upload, gerado) sempre passa por `readySong`: `#VIDEO:v=` gravado e `#VIDEOGAP` removido (lá ele é deslocamento vídeo↔áudio; aqui o parser leria como início).
- Trabalho longo (import do catálogo/USDB, geração, `fetchOriginal` da separação) roda como job do servidor (`jobs`/`followJob` em `server/index.ts`, chave `kind:id`): a resposta HTTP só segue o job. POST repetido **reanexa** (reenvia a etapa atual) em vez de repetir ou recusar; `GET /api/jobs` lista os em andamento. `SongStep` guarda as barras em `useOpening` (por id, fora do componente; vários ao mesmo tempo) e retoma pelo GET ao abrir/recarregar; só o `onPick` automático morre se saiu da página. Geração: até `ULTRASINGER_MAX` (2) em paralelo, a 3ª é recusada com motivo (Whisper+Demucs pesam em RAM/CPU). Separação de voz roda no navegador: no reload só o trecho do servidor (áudio) é reanexado; `ensureInstrumental` (fila/tela de canto) recomeça o resto, e o áudio já baixado não baixa de novo.
- Gerador: texto da letra **nunca** vem do Whisper sem a pessoa escolher (`mode:'whisper'`); o Whisper só dá o tempo. Arquivo gerado grava a origem em `#X-LYRICS:` (`lrclib 87%`, `colada 62%`, `whisper`). Cache `data/gen-cache/yt-<id>` fica até a música ficar pronta (separação + Whisper + pitch para a 2ª rodada).
- Multiplataforma: `server/audio.ts` põe `tools/bin` na frente do `PATH` e **passa `env: process.env`** nos spawns (Bun não vê PATH mudado em runtime sem isso). yt-dlp recebe `--js-runtimes bun:<execPath>` (YouTube exige runtime JS; deno quase nunca existe). `--progress-template download:download:…`: o 1º `download:` é o tipo, só o 2º sai na linha. `.gitattributes` força LF (`.cmd`/`.bat` em CRLF). Nada de `sh`/`rm`/`cp` em script do app ou do Playwright. Executável falso de teste é `.ts` e passa por `command()` (`server/tools.ts`), que o roda no Bun: o Windows ignora shebang.
- Rota NDJSON longa usa `ndjsonResponse` (linha vazia a cada 20 s contra o `idleTimeout`; trabalho continua se a aba fechar).

## Verificar antes de dizer "pronto"

`make lint && make test && make e2e` (Windows: `bun run lint/test/e2e`; CI cobre macOS + Windows sem e2e) (e2e usa Chrome instalado + mic falso + `--disable-audio-output`: senoide afinada deve dar > 8500, desafinada < 1000; trilhas sem voz vêm prontas de `tests/fixtures/stems`, separação real é verificação manual).
