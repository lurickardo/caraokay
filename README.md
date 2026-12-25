# caraOkay

Karaokê de fim de ano no navegador. Escolha o modo (solo, duelo, dueto, passa o mic), quem canta, digite a música e aperte Enter para pôr na fila. A voz original é tirada da música no próprio navegador; o medidor mostra a afinação nota a nota, a letra acende no tempo da música e no fim sai a nota (0–10000), o gráfico da performance, o ranking e os prêmios da noite.

## Baixar e rodar (Windows e macOS, sem saber programar)

Baixe aqui: **https://github.com/lurickardo/caraokay/releases/latest/download/caraOkay.zip**

Precisa de: Windows 10/11 ou macOS 12+, Chrome ou Edge atualizado, internet e um microfone (o do
notebook serve). Na 1ª vez baixa uns 500 MB e leva alguns minutos; depois abre em segundos.

### Windows

1. Na pasta **Downloads**, clique com o botão direito em `caraOkay.zip` → **Extrair tudo** →
   **Extrair**. (Não abra direto de dentro do zip: não funciona.) Dentro do OneDrive funciona, mas
   fica lento: se puder, mova a pasta para fora dele, ex.: `C:\caraOkay`.
2. Abra a pasta `caraOkay` e dê dois cliques em **`start.cmd`**.
   - "O Windows protegeu o computador" → **Mais informações** → **Executar assim mesmo**.
   - Uma janela preta abre e instala tudo sozinha, com porcentagem.
3. O Chrome (ou o Edge) abre no caraOkay. Siga o passo 1 de **Na 1ª vez, nos dois** abaixo.
4. Da próxima vez, abra pelo atalho **caraOkay** que aparece na Área de Trabalho.

### macOS

1. Dê dois cliques em `caraOkay.zip` em **Downloads** (o Safari às vezes já extrai sozinho): sai
   a pasta `caraOkay`. Se quiser, arraste a pasta para **Documentos**.
2. Dentro dela, dê dois cliques em **`start.command`**.
   - Na 1ª vez o Mac recusa ("não foi possível verificar…"): clique em **OK**, abra **Ajustes do
     Sistema → Privacidade e Segurança**, role até o fim e clique em **Abrir Mesmo Assim** perto de
     `start.command` (pede a senha do Mac). Dê dois cliques em `start.command` de novo → **Abrir**.
   - O Terminal abre e instala tudo sozinho, com porcentagem.
3. O navegador padrão abre no caraOkay. Prefira o Chrome: se abriu outro, copie o endereço
   `http://localhost:3001` para o Chrome. Siga o passo 1 abaixo.
4. Da próxima vez, dois cliques em `start.command` de novo (sem aviso).

### Na 1ª vez, nos dois

1. O caraOkay pede a conta do **USDB**, o acervo de músicas: a própria tela explica como criar
   (grátis, uns 3 minutos). Sem ela o app não abre.
2. Quando o navegador pedir o microfone: **Permitir**.

### Durante a festa

- **Não feche a janela preta** (Windows) **ou o Terminal** (Mac): fechar = desligar o caraOkay.
- **Atualiza sozinho**: toda vez que abre, confere se há versão nova e instala (ranking, músicas e
  conta ficam). Sem internet, abre a versão que já tem. Não precisa baixar o zip de novo.
- Abriu de novo com ele já aberto: só abre o navegador.
- Separar a voz usa a placa de vídeo pelo Chrome/Edge (WebGPU): computador muito antigo pode não
  conseguir.

## Rodar (quem programa)

Roda **no seu computador** (macOS ou Windows), não na nuvem: o servidor precisa de yt-dlp, ffmpeg e
disco local, e nenhum host grátis aguenta isso.

```bash
git clone https://github.com/lurickardo/caraokay && cd caraokay
make          # macOS (e Linux); ou duplo clique em start.command
start.cmd     # Windows: duplo clique no arquivo, ou .\start.cmd no terminal
```

Esse comando faz tudo e pode ser repetido a cada festa:

1. instala o [Bun](https://bun.sh) se faltar (`~/.bun`);
2. **instalação por ZIP** (sem `.git`): baixa a versão nova do GitHub se houver (`scripts/update.ts`;
   a versão instalada fica em `scripts/version.txt`, preenchido pelo próprio ZIP via `export-subst`).
   Troca as pastas de código, mescla `songs/` e nunca toca `data/`, `tools/`, `node_modules/` e `.env`.
   Clone com git nunca é atualizado sozinho;
3. instala as dependências do app;
4. usa `yt-dlp`, `ffmpeg` e `ffprobe` do sistema se existirem; senão baixa os três para `tools/bin/`
   (~170 MB no Mac, ~200 MB no Windows, com porcentagem no terminal). O yt-dlp baixado se atualiza
   1× por semana: versão velha leva 403 do YouTube;
5. no Windows, na 1ª vez: tira a marca "baixado da internet" do `start.cmd` e cria o atalho
   **caraOkay** na Área de Trabalho (marca em `tools/.atalho`: apagou o atalho, ele não volta);
6. faz o build, sobe em **http://localhost:3001** e abre o Chrome (no Windows: Chrome se instalado,
   senão Edge). `Ctrl+C` encerra. Já estava no ar: só abre o navegador.

Precisa ter: Chrome ou Edge atualizado (WebGPU separa a voz) e internet (vídeos do YouTube).
Outros comandos: `make dev` / `start.cmd dev` (front em :5173 + API em :3001 com reload),
`make setup` / `start.cmd setup` (só instala), `make gerador` / `start.cmd gerador` (adianta a
instalação do gerador, ver _Adicionar músicas_). Flags do `start`: `--no-update`, `--no-open`.
Toda a lógica está em `scripts/run.ts`; `make`, `start.cmd` e `start.command` só garantem o Bun.

Release (o link de download acima): `git archive --format=zip -o caraOkay.zip HEAD` (sem pasta de
topo: "Extrair tudo" e o Arquivador do Mac já criam `caraOkay/`; `export-subst` grava o sha em
`scripts/version.txt`) e `gh release create vX.Y.Z caraOkay.zip`. O link `latest/download` nunca
muda e não precisa de release nova a cada correção: a instalação se atualiza pelo `main`.

Não faz: não instala o Chrome, não roda online, não tem assinatura de código (SmartScreen e
Gatekeeper avisam na 1ª vez). O servidor escuta só **neste computador** (`127.0.0.1`: sem pop-up
do firewall do Windows); `HOST=0.0.0.0` abre para a rede, sem login, então só em rede de confiança.

## Trilha sem voz (obrigatória)

Toda música passa por isto antes de poder ser cantada; se falhar, a música fica bloqueada com
"Tentar de novo".

1. O servidor baixa só o áudio do vídeo com `yt-dlp` (`data/audio/`, apagado depois).
2. O navegador separa a voz com o modelo HTDemucs (`demucs-web` + ONNX Runtime, WebGPU). O modelo
   (180 MB) é baixado uma vez para `data/models/`. Num M3: ~1 min por música; em notebook com placa
   integrada simples (Ryzen 5 7520U, Windows): ~5 min. Ponha as músicas na fila antes da festa.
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

| Fonte                                                                                                              | Como                                                        | O que precisa                                                                         |
| ------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| [AllKaraoke](https://github.com/Asvarox/allkaraoke) (o índice público encolheu de ~7,7 mil para 22 em 12/2026)     | Digite o nome; Enter baixa e põe na fila                    | nada                                                                                  |
| [USDB](https://usdb.animux.de) (a maior base UltraStar)                                                            | Os resultados entram no fim da lista com a marca “USDB”     | conta grátis, pedida na 1ª abertura (tela explica); trocar em Ajustes → Conta do USDB |
| Qualquer vídeo do YouTube (ex.: MC Teteu)                                                                          | **Cole o link na busca** e aperte Enter: o karaokê é gerado | nada: na 1ª geração o gerador se instala (~1,3 GB + modelos; roda na CPU)¹            |
| `.txt` de outro site ([UltraStar ES](https://ultrastar-es.org), [ultrastar.club](https://www.ultrastar.club) etc.) | Cole o link do vídeo na busca e use **Enviar .txt**         | o arquivo baixado no navegador                                                        |

¹ Instalação sem git, sem Python e sem admin (`server/ultrasinger.ts`): baixa o [uv](https://github.com/astral-sh/uv) para `tools/bin`, o UltraSinger por ZIP **fixado no commit testado** (o `lyrics_align.py` mexe em funções internas dele) e o `uv sync` baixa o Python 3.12 e as bibliotecas. Na linha da música aparece "Instalando o gerador" (downloads com %, bibliotecas sem medida). `make gerador` / `start.cmd gerador` faz o mesmo pelo terminal.

- **Conta do USDB é obrigatória**: sem ela o app não abre; a 1ª tela diz por que, como criar e
  onde digitar. O login só é guardado depois que o USDB aceita (`data/usdb.json`, texto puro, só
  neste computador; `USDB_USER`/`USDB_PASS` no `.env` ganham do arquivo). Senha errada → aviso;
  USDB fora do ar → aviso para tentar de novo. **Não faz**: criar a conta pela pessoa, nem deixar
  pular a tela (se o USDB estiver fora do ar na 1ª abertura, o app espera ele voltar).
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

`make lint` (Biome + tsc; no Windows `bun run lint`, `bun run test`, `bun run e2e`) · `make test` (lógica: parser, pontuação, modos, rodízio, prêmios, calibração, pitch, relógio, API, áudio, catálogo, anti-IA) · `make e2e` (Playwright + Chrome com mic falso tocando senoide, saída de áudio falsa e trilhas sem voz prontas em `tests/fixtures/stems`; a separação real com o modelo não roda no e2e). CI (`.github/workflows/ci.yml`) roda setup, lint, testes, build e o servidor em macOS e Windows; o gerador e o yt-dlp falsos (`.ts`) rodam nos dois; só o autoteste do `lyrics_align.py` (`python3`) é pulado no Windows.
