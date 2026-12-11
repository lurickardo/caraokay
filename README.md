# caraOkay

Karaokê de fim de ano no navegador. Escolha o modo (solo, duelo, dueto, passa o mic), quem canta, digite a música e aperte Enter para pôr na fila. A voz original é tirada da música no próprio navegador; o medidor mostra a afinação nota a nota, a letra acende no tempo da música e no fim sai a nota (0–10000), o gráfico da performance, o ranking e os prêmios da noite.

## Rodar

Roda **no seu computador** (macOS ou Windows), não na nuvem: o servidor precisa de yt-dlp, ffmpeg e
disco local, e nenhum host grátis aguenta isso.

```bash
git clone https://github.com/lurickardo/caraokay && cd caraokay
make          # macOS (e Linux)
start.cmd     # Windows: duplo clique no arquivo, ou .\start.cmd no terminal
```

Esse comando faz tudo e pode ser repetido a cada festa:

1. instala o [Bun](https://bun.sh) se faltar (`~/.bun`);
2. instala as dependências do app;
3. usa `yt-dlp`, `ffmpeg` e `ffprobe` do sistema se existirem; senão baixa os três para `tools/bin/`
   (~170 MB no Mac, ~200 MB no Windows, com porcentagem no terminal). O yt-dlp baixado se atualiza
   1× por semana: versão velha leva 403 do YouTube;
4. faz o build, sobe em **http://localhost:3001** e abre o navegador. `Ctrl+C` encerra.

Precisa ter: `git`, Chrome ou Edge atualizado (WebGPU separa a voz) e internet (vídeos do YouTube).
Outros comandos: `make dev` / `start.cmd dev` (front em :5173 + API em :3001 com reload),
`make setup` / `start.cmd setup` (só instala), `make gerador` / `start.cmd gerador` (ver
_Adicionar músicas_). Toda a lógica está em `scripts/run.ts`; `make` e `start.cmd` só garantem o Bun.

Não faz: não instala o Chrome, não roda online, não abre para a internet (sem login: é para a rede
da festa). No Windows o SmartScreen pode perguntar antes do primeiro `start.cmd`: "Mais informações →
Executar assim mesmo".

## Trilha sem voz (obrigatória)

Toda música passa por isto antes de poder ser cantada; se falhar, a música fica bloqueada com
"Tentar de novo".

1. O servidor baixa só o áudio do vídeo com `yt-dlp` (`data/audio/`, apagado depois).
2. O navegador separa a voz com o modelo HTDemucs (`demucs-web` + ONNX Runtime, WebGPU). O modelo
   (180 MB) é baixado uma vez para `data/models/`. Num M3: ~1 min por música.
3. Instrumental (mistura − voz) volta ao servidor, vira AAC em `data/stems/<id>.m4a` (~5 MB).

Na tela, o vídeo do YouTube fica mudo e segue a trilha; **o tempo da música vem da trilha**.
Músicas na fila são separadas uma por vez, em ordem, enquanto as outras tocam.
Baixar áudio do YouTube contraria os termos dele: uso pessoal, na festa.

## Turma, rodada e jogo

- **Turma** (`/turma`): cada pessoa entra uma vez, com nome (até 16 letras), **forma** (●▲■◆★…),
  dificuldade e mic de sempre. Na rodada é só tocar nela; quem chegou agora entra pelo nome ali mesmo.
- **Dificuldade por pessoa**: chip no passo "Quem canta" (vovó no Fácil, neto no Difícil). Fácil:
  chegar perto da nota já vale; Médio: acertar o tom; Difícil: cada nota conta.
- **Passa o mic**: "Sortear times" divide igual; tocar em ⇄ troca a pessoa de time.
- **Combo**: cada sílaba ≥ 60% afinada soma; 30–60% mantém; abaixo quebra (o contador zera, o
  multiplicador desce **um** degrau). Multiplicador 2× com 10, 3× com 25, 4× com 50. Marcos 25, 50,
  100, 200. **Holofote**: linhas com nota dourada bem cantada enchem a barra; cheia, dobra o
  multiplicador por 2 linhas. O combo só mexe nos 1000 pontos de bônus de linha: cantar tudo certo
  continua dando 10000.
- **Resultado**: nota conta com ticks, selos C/B/A/S acendem, letra (SS 10000, S ≥ 9000, A ≥ 8000,
  B ≥ 6500, C ≥ 5000) e números (maior sequência, acerto, douradas). **Foi teste, não contar**
  apaga a nota recém-salva. Prêmio novo: **Maior combo**.
- **Sons** só em menus, contagem 3-2-1 e resultado (nunca durante a música: a caixa vaza no mic).
  Ajustes → Jogo: volume, silenciar e **Menos movimento**.
- **Esc no meio da música** pede confirmação ("a nota não conta").

## Modos, fila e noite

- **Microfones** (Ajustes): 1 a 4, cada um com apelido. Na tela inicial cada cantor escolhe o seu.
  Regra geral: **mesmo mic = revezam por trecho** (~15 s, cortado entre linhas, com aviso
  “Passa pra Bia em 3”); **mics diferentes = cantam ao mesmo tempo**, uma faixa de medidor por mic.
- **Duelo** (2–4): todos cantam a música; maior nota vence. **Dueto** (2): partes P1/P2 do arquivo
  quando existem (raro no catálogo), senão trechos alternados; nota da dupla = média.
  **Passa o mic**: 2 times, trechos alternam time e rodam os membros; nota do time = média pesada
  pelas linhas de cada um.
- **Fila**: Enter põe na fila, ⌘/Ctrl + Enter canta agora. O pedido novo **entra** pela posição do
  rodízio (quem cantou menos na noite vai antes; conta pelo 1º nome), sem mexer no resto. Depois a
  ordem é sua: arraste a linha (mouse), use ↑/↓ ou “passar para a frente”, o lápis muda o nome de quem canta (Enter salva, Esc cancela), × tira e “Esvaziar fila”
  limpa tudo (2 cliques). A ordem fica salva no navegador.
- **Saída da fila**: quando a música **começa a tocar**, a vez foi usada e a entrada some (mesmo se
  sair no meio com Esc), junto com pedidos repetidos da mesma música pelas mesmas pessoas. Voltar
  antes de clicar em Começar mantém a vez.
- **Noite** = do meio-dia ao meio-dia seguinte (o Réveillon não zera à meia-noite). Nota da noite =
  melhor nota de cada pessoa. Prêmios: dono da noite, mais afinado, caçador de douradas, não larga o
  mic, sequência perfeita, coragem. Nota de teste: lixeira no ranking (2 cliques, sem desfazer).

## Dicas para a festa

- Mic perto da boca; caixa de som apontada para longe do mic. Evite Bluetooth (atraso grande).
- **Atraso**: na 1ª música de cada mic tocam 8 bipes pela caixa e o atraso é medido sozinho (com fone
  não funciona: o mic precisa ouvir). Refazer em Ajustes → Medir atraso; ajuste fino no slider.
- **Ajustes → Testar microfones**: cante uma nota firme; o nome (ex.: `Lá4`) deve ficar estável.
- O medidor de afinação começa baixo (20% da tela). Arraste a alça embaixo dele para aumentar ou diminuir; duplo clique volta ao padrão. A altura fica salva.
- Durante a música: `←`/`→` ajustam a sincronia da letra (salvo por música), `espaço` pausa, `Esc` sai.

## Como pontua

- Pitch detectado pelo **McLeod Pitch Method** (`pitchy`) a cada ~11 ms, com noise gate calibrado nos primeiros 0,5 s (fique em silêncio ao clicar _Começar_).
- Cada frame dentro de uma nota ganha crédito contínuo conforme a distância em semitons, **ignorando oitava**:

  | Dificuldade | crédito total até | zero a partir de |
  | ----------- | ----------------- | ---------------- |
  | Fácil       | 1 semitom         | 2                |
  | Médio       | 0,5               | 1,5              |
  | Difícil     | 0,25              | 1                |

- Notas douradas valem 2×, rap conta só voz presente, freestyle não pontua.
- Total = 9000 × acerto ponderado + até 1000 de bônus por linhas bem cantadas (cheio ≥ 90%).
- Faixas: <4000 *Desafinou geral* · 4000 *Cantor de chuveiro* · 6000 *Promessa* · 7500 *Estrela da festa* · 9000 *Lenda do Réveillon*.

## Adicionar músicas

Tudo pela busca da tela inicial. As fontes são comunitárias, sem licença formal: **uso pessoal**.

| Fonte                                                                                                              | Como                                                        | O que precisa                                                                             |
| ------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| [AllKaraoke](https://github.com/Asvarox/allkaraoke) (~7,7 mil, só 90 em português)                                 | Digite o nome; Enter baixa e põe na fila                    | nada                                                                                      |
| [USDB](https://usdb.animux.de) (a maior base UltraStar)                                                            | Os resultados entram no fim da lista com a marca “USDB”     | conta grátis no site; copie `.env.example` para `.env` e preencha `USDB_USER`/`USDB_PASS` |
| Qualquer vídeo do YouTube (ex.: MC Teteu)                                                                          | **Cole o link na busca** e aperte Enter: o karaokê é gerado | `make gerador` / `start.cmd gerador` uma vez (~1,3 GB + modelos; roda na CPU)¹            |
| `.txt` de outro site ([UltraStar ES](https://ultrastar-es.org), [ultrastar.club](https://www.ultrastar.club) etc.) | Cole o link do vídeo na busca e use **Enviar .txt**         | o arquivo baixado no navegador                                                            |

¹ No Windows o gerador precisa do Python 3.12 (`winget install Python.Python.3.12`); o instalador do UltraSinger termina pedindo uma tecla.

- **USDB**: o vídeo vem da própria partitura (`#VIDEO` com `a=`/`v=`, o áudio que o autor sincronizou) ou do primeiro YouTube nos comentários. Sem nenhum dos dois, o import avisa para usar o envio de `.txt`.
- **Gerar do YouTube** usa o [UltraSinger](https://github.com/rakuri255/UltraSinger) no notebook: separa a voz, mede as notas e acha o tempo de cada palavra com Whisper (local). O **texto** da letra não vem do Whisper (ele troca palavras): vem do [LRCLIB](https://lrclib.net) (base aberta, sem chave; busca por artista/título do vídeo e duração) ou, se não achar, do lyrics.ovh. Antes de usar, a letra é **conferida com o áudio** (quanto dela aparece, em ordem, no que o Whisper ouviu). Bateu (≥ 45 %, `LYRICS_MIN_MATCH`): a letra real é encaixada no áudio por alinhamento forçado (WhisperX/wav2vec2) e as frases da tela seguem as linhas da letra. Não achou ou não bateu: a linha mostra **Conferir a letra** com três saídas: colar a letra (copiada do Letras.mus.br ou de outro site; também é conferida), usar o reconhecimento de voz (o jeito antigo, com erros) ou, para letra colada, usar mesmo assim. A segunda rodada reaproveita voz separada e Whisper (cache em `data/gen-cache/`, apagado quando a música fica pronta). Músicas geradas antes têm o botão **Refazer letra** (o arquivo antigo só é trocado quando o novo fica pronto). Antes de salvar, a partitura é conferida (tem notas, em ordem, dentro do áudio). Leva minutos por música; a barra mostra as etapas reais (áudio, letra, voz, encaixe, notas) e só anda com o que foi medido. Até 2 gerações por vez (`ULTRASINGER_MAX`). `ULTRASINGER_WHISPER=medium` no `.env` acelera, com tempo das palavras um pouco pior. A primeira geração baixa os modelos (~4 GB). Se o gerador ficar 20 min sem progresso, ele é encerrado e a linha mostra o erro (Enter tenta de novo).
  - **Não faz**: buscar no Letras.mus.br/Vagalume sozinho (bloqueiam acesso de servidor); cantar backing vocal (trechos entre parênteses da letra saem); garantir o tempo exato em melisma ou rap muito rápido (texto certo, tempo aproximado); conferir letra em idioma sem espaço entre palavras (japonês, chinês: cai sempre na conferência).
- **Enviar .txt**: aceita UTF-8 ou latin-1. A partitura pode ter sido sincronizada com outro áudio; se a letra vier adiantada ou atrasada, `←`/`→` na hora de cantar ajusta até ±2 s. Diferença maior: procure outro vídeo da mesma gravação.
- UltraStar ES e ultrastar.club bloqueiam acesso automático (Cloudflare e assinatura paga), por isso entram só pelo envio manual.

À mão: um `.txt` [UltraStar](https://usdx.eu/format/) em `songs/` com `#VIDEO:v=<id do YouTube>` (opcional `#START:<segundos>` para pular a intro).

## Ranking: guardar para o ano que vem

O ranking mora em `data/karaoke.db`, fora do git. Na aba **Período** do ranking:

- **Ranking**: escolha qual ver. O “em uso” recebe as notas novas; os outros são arquivados ou importados e nunca mudam sozinhos.
- **De/Até**: filtra pela data da noite (meio-dia a meio-dia: quem cantou à 01h de 01/01 conta em 31/12).
- **Baixar ranking**: JSON com todas as notas daquele ranking. **É a sua cópia de segurança: guarde fora do notebook** (Drive, e-mail).
- **Zerar e arquivar**: baixa a cópia primeiro e só então arquiva o ranking em uso com o nome que você der; o novo começa vazio. Nada é apagado.
- **Enviar ranking antigo**: o JSON volta como um ranking arquivado **separado**, sem misturar com o atual. Enviar o mesmo arquivo de novo é recusado.

A aba **Noite** e os prêmios olham só o ranking em uso.

## Design

Direção “retorno de palco” em [`DESIGN.md`](DESIGN.md) (inclui a marca: logos em `public/brand/`, favicon/ícones/OG em `public/`); regras anti “cara de IA” na skill [`.claude/skills/anti-ai-design`](.claude/skills/anti-ai-design/SKILL.md), travadas por `tests/anti-ai.test.ts`.

## O que NÃO faz (ainda)

Celular como microfone/controle, export do ranking em CSV, apagar ranking arquivado, fila de várias gerações do YouTube, votação da plateia, gravação, voz guia com volume, reordenar fila, apagar música baixada, separação sem WebGPU (sem fallback: bloqueia), editor de músicas, deploy público. Sem login: o servidor é só para a rede local.

## Desenvolvimento

`make lint` (Biome + tsc; no Windows `bun run lint`, `bun run test`, `bun run e2e`) · `make test` (lógica: parser, pontuação, modos, rodízio, prêmios, calibração, pitch, relógio, API, áudio, catálogo, anti-IA) · `make e2e` (Playwright + Chrome com mic falso tocando senoide, saída de áudio falsa e trilhas sem voz prontas em `tests/fixtures/stems`; a separação real com o modelo não roda no e2e). CI (`.github/workflows/ci.yml`) roda setup, lint, testes, build e o servidor em macOS e Windows; testes com script `#!/bin/sh`/`python3` são pulados no Windows.
