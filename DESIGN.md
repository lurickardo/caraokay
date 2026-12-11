# DESIGN — caraOkay

Fonte da verdade visual. Antes de mexer em UI: ler isto e a skill `anti-ai-design`.
Token novo entra aqui e em `src/index.css` **antes** de ser usado.

## Brief

- **Assunto**: karaokê de Réveillon na sala de casa, um microfone, convidados se revezando.
- **Quem usa e onde**: gente de pé a 2–3 m de um notebook/TV, com barulho; quem opera é quem está
  com o teclado entre uma música e outra.
- **Trabalho das telas**: _escolher_ rápido (busca), _acompanhar_ enquanto canta (medidor + letra),
  _comemorar_ e comparar (resultado, ranking).
- **Direção: retorno de palco.** O vídeo é o palco. A UI é o monitor de retorno que o cantor olha:
  instrumento de precisão — régua de afinação, agulha, letra que acende com a luz de palco. Nada
  decorativo que não responda à música ou à voz.

## O que é a assinatura (e onde gastar ousadia)

1. **Letra que acende**: cada sílaba pinta em âmbar da esquerda para a direita no tempo exato da
   música (wipe de karaokê), dourada pinta em rosa-gel.
2. **Barras que enchem**: no medidor, cada nota se preenche com a cor do acerto enquanto é cantada.
3. **Resultado contado pela própria música**: o gráfico de linha da performance desenha e a nota
   sobe junto.

O resto fica quieto: listas densas, retângulos de raio pequeno, tipografia fazendo a hierarquia.

## Marca

Arquivos em `public/` (favicon, ícones, manifest, OG) e `public/brand/` (logos). Tudo em path,
sem depender de fonte instalada.

- **Símbolo — melodia que sorri.** Cinco notas do medidor desenhando um contorno que desce e volta
  (o sorriso do "cara okay"). As três primeiras e meia estão acesas em `--spot`, o resto em
  `--muted`: a frase está sendo cantada agora. É a assinatura "barras que enchem" reduzida a
  ícone; não é emoji nem mascote.
- **Wordmark.** Bricolage Grotesque 800, largura 100 % (em 80–85 % o "O" vira zero), `caraOkay`
  numa palavra só. Na versão de
  palco o wipe de karaokê corta o "O" ao meio: `cara` + metade do `O` em `--spot`, resto em `--fg`.
  Não é "palavra do título em outra cor": a borda cai no meio de uma letra, como a letra da música.
- **Lockup.** Símbolo na altura-x do wordmark, base alinhada, respiro de 16/64 da altura.
- **No app.** Cabeçalho (`src/App.tsx`) usa `brand/logo.svg` a 36 px de altura; abaixo de 640 px
  troca para `brand/mark.svg` via `<picture>`, para o menu caber. Tela de canto e resultado não
  mostram logo: lá o palco é o vídeo.

| Arquivo                             | Quando usar                                                                      |
| ----------------------------------- | -------------------------------------------------------------------------------- |
| `brand/logo.svg`                    | Fundo escuro (padrão: é o palco)                                                 |
| `brand/logo-light.svg`              | Fundo claro: tinta `--bg`, wipe só no símbolo (âmbar em papel não tem contraste) |
| `brand/logo-mono.svg`, `*-mono.svg` | Uma cor só (`currentColor`): carimbo, bordado, impressão 1 cor                   |
| `brand/mark.svg`, `wordmark.svg`    | Símbolo ou nome sozinhos sobre escuro                                            |
| `favicon.svg` / `.ico`, `icon-*`    | Ladrilho `--bg` raio 14/64 com o símbolo; maskable com símbolo na zona de 80 %   |
| `og-image.png`                      | Prévia de link 1200×630                                                          |

Não fazer: girar, contornar, pôr sombra/brilho, trocar o âmbar, separar `cara` de `Okay`, wipe na
versão clara do wordmark, símbolo menor que 16 px.

## Tokens

### Cor (HSL em `src/index.css`; hex de canvas em `src/lib/palette.ts`)

| Token       | Valor         | Papel                                                             |
| ----------- | ------------- | ----------------------------------------------------------------- |
| `--bg`      | `24 12% 7%`   | Base grafite quente (não navy, não preto puro)                    |
| `--surface` | `24 9% 11%`   | Faixas sólidas (medidor, linhas de lista)                         |
| `--raise`   | `24 8% 15%`   | Linha selecionada, controle ativo                                 |
| `--line`    | `24 7% 22%`   | Fios e réguas                                                     |
| `--fg`      | `36 33% 94%`  | Texto (papel quente, não branco puro)                             |
| `--muted`   | `30 9% 64%`   | Texto secundário (≥ 4.5:1 sobre `--bg`)                           |
| `--spot`    | `36 100% 58%` | **Único acento: luz de palco = cantado / agora / ação principal** |
| `--hit`     | `150 60% 50%` | Estado: afinado                                                   |
| `--gel`     | `340 88% 66%` | Estado: nota dourada                                              |
| `--miss`    | `8 78% 62%`   | Estado: erro                                                      |
| `--p1`      | `205 85% 64%` | Cantor/time 1 (azul de gel de palco)                              |
| `--p2`      | `85 62% 56%`  | Cantor/time 2 (lima)                                              |
| `--p3`      | `285 55% 74%` | Cantor 3 (lilás)                                                  |
| `--p4`      | `45 20% 78%`  | Cantor 4 (giz)                                                    |

Regras: `--spot` nunca é decoração; botão principal é o único elemento de UI estática em âmbar.
`--hit`/`--gel`/`--miss` só aparecem ligados a voz/nota. `--p1..--p4` só dizem **quem** canta
(nome, contorno das notas da pessoa, wipe da letra dela, placar dela) e só existem com 2+ cantores;
no solo a tela continua âmbar. Matizes longe dos estados (âmbar 36°, verde 150°, rosa 340°,
vermelho 8°) para cor de pessoa não ser lida como acerto/erro.

### Tipo

Uma família, **Bricolage Grotesque Variable** (eixos `wght` 200–800, `wdth` 75–100), usada nos
extremos:

| Papel         | Peso / largura    | Uso                                              |
| ------------- | ----------------- | ------------------------------------------------ |
| Display leve  | 200, 100 %        | Campo de busca, nota final, número de ranking    |
| Display forte | 800, 80–85 %      | Letra da música, título da música, faixa da nota |
| Texto         | 400, 100 %        | Corpo, listas                                    |
| Rótulo        | 600, 100 %, 13 px | Metadados, botões                                |

Escala: 13 · 15 · 18 · 28 · 44 · 96 (saltos ≥ 3× entre corpo e display). Números com
`tabular-nums`. Títulos com `text-wrap: balance`.

### Raio e superfície

- 4 px: botões, inputs, segmentados. 8 px: miniaturas e mídia. 0: réguas e faixa do medidor.
- `rounded-full` só em ponto/agulha/spinner.
- Sem vidro, sem blur, sem sombra decorativa; separação por tom (`--surface`/`--raise`) e fio.

### Movimento

- Easing único `--ease-out: cubic-bezier(.23, 1, .32, 1)`; UI 120–240 ms.
- Tudo que se mexe na tela de canto vem do relógio da música (trilha sem voz).
- `:active` → `scale(.97)` em botão. Hover só com `(hover: hover) and (pointer: fine)`.
- Reduced motion: estado final direto.

### Loading

Peças em `src/components/ui/loading.tsx`; keyframes `indeterminate` e `skeleton` em `src/index.css`
(só `transform`/`opacity`). Cada espera usa a peça do seu tipo:

| Espera                                  | Peça                                                                   |
| --------------------------------------- | ---------------------------------------------------------------------- |
| Progresso medido (bytes, % do processo) | `Bar p={0..1}` + `%` em texto                                          |
| Etapa sem medida dentro de um processo  | `Bar` sem `p` (trecho corre); o `%` mostrado é só das etapas já feitas |
| Lista, tabela, página                   | `Skeleton` com o tamanho e o raio do elemento real                     |
| Ação em botão                           | `Button pending` (`Spinner` + desabilitado)                            |
| Duração desconhecida sem layout         | `Busy` (texto) + `Bar` sem `p`                                         |

- `%` só existe quando algo foi medido. Nunca sobe por tempo.
- Todo loading: contêiner `aria-busy` + `role="status"` com texto (`Busy` ou `sr-only`); peças
  visuais `aria-hidden`. Erro: `role="alert"` + o que fazer (botão "Tentar de novo").
- Reduced motion: spinner e trecho indeterminado ficam parados (`animation-iteration-count: 1`),
  o texto continua dizendo o que acontece.

## Camada de jogo (v4)

O app é jogo de festa: a tela responde como jogo (referência de animação e interação: osu!, sem as
cores dele). A regra continua "movimento com causa"; a camada só libera o que **responde a voz,
nota, combo ou ação de quem toca**. Tempos em `src/lib/motion.ts` (fonte única, tirados do código do
osu!lazer).

| Liberado                                               | Onde                                | Como                                                 |
| ------------------------------------------------------ | ----------------------------------- | ---------------------------------------------------- |
| Botão cresce 1.05 no hover, afunda .95, solta com mola | `components/ui/button.tsx` (só ele) | `whileHover` só com mouse; teste trava nos demais    |
| Som curto (hover, clique, contagem, resultado)         | `lib/sfx.ts`                        | Web Audio; **mudo durante a música** (vaza no mic)   |
| Julgamento com pop/queda, anéis, flash da nota         | canvas `sing/highway.ts`            | tempos do osu! (300/1800/800 ms), pool de partículas |
| Combo com "fantasma", tranco, rolagem na quebra        | `sing/ComboHud.tsx`                 | motion values; tremor ≤ 6 px só no HUD               |
| Holofote: faixas laterais `--gel` no ritmo             | `SingPage` (loop)                   | a cada 2 batidas, alpha ≤ 0.2, ≤ 3 flashes/s         |
| Resultado em sequência (contagem, selos, letra)        | `result/ResultPage.tsx`             | 0 → 3,6 s; clique/tecla pula                         |

Continua banido: gradiente, glow decorativo, pulso sem causa, fade-up em lista, emoji, partícula
fora de acerto/combo/resultado, vermelho piscando, tremor na letra da música. **Menos movimento**
(sistema ou Ajustes) tira tremor, quique, anéis e faíscas e mantém números e cores. Transições de
tela e de passo animam só a entrada (esperar a saída travava com a aba em segundo plano).

Pessoa = **forma + nome** (8 formas em `components/ui/Shape.tsx`); cor `--p1..--p4` vem da vaga
na rodada ou do time. Alvos de toque ≥ 44 px, principal 56–64 px; CTA fixo embaixo no celular.

## Wireframes

**Início (390 px)**

```
caraOkay           Início Turma Ranking Ajustes
Quem pega o mic?
[        Cantar agora        ]  64 px, repete a última rodada
[        Montar rodada       ]
Duelo: Ana (fácil), Bia (médio)
Turma 4                               Editar turma
● Ana  ▲ Bia  ■ Caio  ★ Vó Lurdes
Fila …
```

**Rodada: 1 Modo → 2 Quem canta → 3 Música**

```
1. Modo ▬▬▬  2. Quem canta ───  3. Música ───
Como vai ser?
┌ Solo        1 pessoa ┐ ┌ Duelo     2 a 4 ┐   card inteiro é o botão; tocar avança
└ Cante sozinho…        ┘ └ Ganha quem…       ┘
Quem canta?   [● Ana ✓] [▲ Bia ✓] [■ Caio] [+ nome]
Na rodada     ● Ana   ▬ Fácil   Mic 1        (toque troca dificuldade/mic)
[Voltar]                         [ Escolher a música ]  fixo embaixo; diz o que falta
Que música?   dancing_
[thumb] Dancing Queen  ABBA · 3:53    [Cantar agora] [+ Fila]
```

**Canto** (medidor no topo, combo à esquerda, letra embaixo)

```
←  Dancing Queen  ABBA                         00 8.420
┌ medidor ── Perfeito (pop) ◦ ◦ anéis ─────────────────┐
87x ×3                                    (vídeo mudo)
▬▬ Holofote
              DANCING QUEEN young and sweet      ← wipe
```

**Resultado** (sequência)

```
Ana venceu o duelo
Dancing Queen ABBA
╭╮ ╭─╮ gráfico desenhando        [C][B][A][S]  selos acendem ao cruzar
9.120  S                         letra entra com impacto
Lenda do Réveillon
Maior sequência 87x · Acerto 91% · Douradas 5 · Linhas 6
[Próximo: …] [Cantar de novo] [Ver ranking]   Foi teste, não contar
```
