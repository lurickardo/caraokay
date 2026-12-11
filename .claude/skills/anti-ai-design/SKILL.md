---

name: anti-ai-design
description: >-
Processo e regras para interface que não tenha "cara de IA" (AI slop): direção de arte vinda do
domínio, tokens declarados antes do código, lista de padrões banidos (cor, superfície, tipo,
layout, ícone, movimento, texto), regras de movimento com função e auditoria por screenshot.
Consulte SEMPRE antes de criar ou mudar tela, componente, estilo, animação ou texto de interface
no caraOkay, e ao revisar UI. Gatilhos: "redesenha a tela", "nova página", "deixa mais bonito",
"isso parece feito por IA", "cara de template", "melhora a animação", "ajusta o visual",
"design system", "tokens", "auditoria de design".
---

# anti-ai-design

Interface com "cara de IA" não é feia: é **média**. O modelo converge para o site mais provável
do treino (Inter, índigo, hero centralizado, três cards com ícone, fade-up em tudo). A pesquisa
(fontes em `references/fontes.md`) concorda em três coisas:

1. **Slop é ausência de escolha.** Um clichê isolado passa; a pilha deles entrega. Pergunta-guia:
   _"qual destes eu escolhi, e por quê?"_
2. **Banir não basta.** Proibir o roxo faz o modelo pular para o vizinho (verde-ácido no preto,
   creme + serifa + terracota). A saída é uma **direção que nasce do domínio** e **tokens
   declarados** que o código não pode sair.
3. **Verificação automática + olho.** Regras mecânicas viram teste (`tests/anti-ai.test.ts`);
   o resto é auditoria por screenshot com o checklist abaixo.

O caraOkay já tem direção e tokens em `DESIGN.md` (raiz). **Leia antes de mexer em UI.**

## 1. Processo obrigatório

Para tela nova ou mudança visível. Não pule etapas; registre o resultado de 1–3 no PR/relato.

1. **Brief em 4 linhas**: assunto, quem usa e onde (festa, TV, notebook, de longe), o trabalho
   da tela (escolher, operar, acompanhar, comemorar) e a direção em poucas palavras. No caraOkay
   a direção é _retorno de palco_ (ver `DESIGN.md`): estenda, não invente outra.
2. **Tokens antes do código**: cores (nome + papel), papéis tipográficos, raios, espaçamento.
   Usar só o que está em `DESIGN.md`/`src/index.css`. Token novo → adicionar lá primeiro, com o
   papel escrito.
3. **Wireframe ASCII + crítica**: desenhe o esqueleto e passe o checklist §6-A. Dois "sim" →
   recompor antes de escrever JSX.
4. **Build** só com tokens. Um momento de ousadia por tela; o resto quieto.
5. **Screenshot em 390 px e 1440 px** (Playwright, mic falso — ver `CLAUDE.md`). Conte os sinais
   do §6, corrija ou justifique cada um. Máximo 3 rodadas.
6. **Passe final**: contraste AA, foco visível, `prefers-reduced-motion`, estados vazio /
   carregando / erro, e **tire mais um enfeite** (Chanel).

## 2. Banir (em código de UI)

Só volta com motivo escrito em comentário `anti-ai-allow: <motivo>` na linha anterior.

**Cor**

- Gradiente roxo/índigo/violeta→azul; qualquer gradiente decorativo; **texto em gradiente**.
- Paleta padrão do Tailwind (`bg-indigo-500`, `text-gray-400`…): cor vem de token.
- Hex solto em componente (só em `src/index.css` e `src/lib/palette.ts`).
- Brilho/halo colorido atrás de algo que não é estado; blob desfocado (`blur-2xl/3xl`).
- Cinza puro sobre fundo colorido; `#000`/`#fff` puros (neutros são tingidos).

**Superfície**

- Vidro decorativo (`backdrop-blur`, `glass`); borda brilhante.
- Mesmo raio e a mesma sombra em tudo; card dentro de card; listra lateral de destaque.
- Grade ou pontilhado decorativo de fundo; sombra dura neobrutalista.

**Tipo**

- Inter, Roboto, Open Sans, Lato, Poppins, Montserrat, Space Grotesk, Geist, DM Sans por reflexo.
- Eyebrow: rótulo CAIXA-ALTA espaçada acima de seção (`uppercase tracking-*`).
- Pílula/selo acima do título; uma palavra do título em outra cor ou itálico.
- Hierarquia achatada (tudo 14–18 px, peso 500–600). Monoespaçada como enfeite.

**Layout**

- Hero centrado + subtítulo + 2 botões + 3 cards com ícone em quadrado tingido.
- Grade de cards idênticos; linha de "números grandes" sem dado real; 01/02/03 sem sequência.
- Mesmo `py-*` e `max-w-*` em toda seção; tudo centralizado; mais de um botão principal.

**Ícone e imagem**

- Emoji como ícone; `Sparkles`/raio/cérebro; ícone em cima de todo título.
- Imagem "clima" (stock, mascote SVG tosco) no lugar do conteúdo real (aqui: vídeo, capa,
  gráfico da própria performance).

**Movimento**

- Fade-up em toda seção ou item; card que sobe/cresce no hover (`hover:scale`, `whileHover`).
- Pulsar decorativo (`animate-pulse` fora de skeleton), cursor piscando, marquee.
- Easing com quique em UI; `transition-all`; `ease-in` em entrada/saída.
- Contagem numérica genérica que não diz nada (ver §4 para a exceção com dado real).

**Texto (pt-BR)**

- desbloqueie, potencialize, turbine, revolucione, transforme sua, eleve (seu/sua), sem esforço,
  em segundos, tudo em um só lugar, próximo nível, jornada, experiência imersiva, comece agora,
  mais escolhido, "Não é X, é Y", "Menos X. Mais Y."
- Exclamação; seta em botão ("Começar →"); travessão em toda frase; "A · B · C" como meta-texto
  quando uma frase resolve.

## 3. Fazer

- **Conceito do domínio**: motivos, materiais e vocabulário vêm do assunto. No caraOkay: palco,
  retorno, luz de palco âmbar, régua de afinação, letra que acende.
- **Tipografia**: uma família com extremos (200 vs 800) ou par display + texto bem distintos;
  saltos de escala ≥ 3× entre título e corpo; `text-wrap: balance` em títulos e `pretty` em
  parágrafo; `tabular-nums` em número; aspas curvas (“ ”) e reticências (…).
- **Cor**: 1 dominante (aqui o vídeo/escuro quente), 1 acento com **significado fixo**, cores de
  estado só para estado. Neutros puxados para o matiz da base. Contraste AA.
- **Composição**: assimetria e contraste de escala; espaçamento variado para mostrar o que é do
  mesmo grupo; raio por tipo de elemento (filho ≤ pai); lista densa quando o usuário procura,
  não grade de cards.
- **Estados desenhados**: vazio, carregando (skeleton com o layout real), erro com o que fazer.
- **Microcopy**: voz ativa, frase curta, dígitos, botão diz exatamente o que faz
  ("Cantar", "Baixar e cantar"), erro diz como resolver.

## 4. Movimento com função

Regras de Emil Kowalski / Rauno Freiberg / Vercel, adaptadas:

- Todo movimento responde a **ação** ou **mostra mudança de estado/tempo**. Se não explica nada,
  sai.
- **Um momento orquestrado por tela** (no resultado: a nota sobe junto com o gráfico da própria
  performance — o número conta a história, não é contagem genérica).
- Duração < 300 ms em UI (botão 100–160 ms, popover 150–250 ms). Easing de entrada/saída
  `cubic-bezier(.23, 1, .32, 1)`; nunca `ease-in`.
- Nada de animação em ação de teclado repetida (setas na lista, digitar na busca).
- Feedback de toque: `:active` com `scale(.97)`. Hover só dentro de
  `@media (hover: hover) and (pointer: fine)`.
- Nunca começar de `scale(0)`: de `0.95` + opacidade 0. Stagger 30–80 ms, não uniforme.
- Animar só `transform`/`opacity` (e `clip-path` para wipe). Interrompível.
- Movimento sincronizado à **música** é a assinatura do caraOkay (letra que acende, barras que
  enchem): vem do relógio do vídeo, nunca de timer solto.
- `prefers-reduced-motion`: estado final direto, sem perder informação.

## 5. Exceções aceitas no caraOkay

- `clip-path`/cópia colorida da letra (wipe do karaokê) — é a função central da tela.
- `rounded-full` em pontos, agulha e spinner (não em botão nem controle).
- Hex em `src/lib/palette.ts` para canvas/confete (canvas não lê classe Tailwind).
- **Camada de jogo** (`DESIGN.md` § Camada de jogo): overshoot/mola nomeados em `src/lib/motion.ts`,
  hover que cresce só em `components/ui/button.tsx`, partículas/flash só ligados a acerto, combo e
  resultado, pulsos só no Holofote (no ritmo, ≤ 3/s). Som nunca durante a música. Menos movimento
  sempre respeitado. O teste `camada de jogo: só o botão cresce no hover` trava o resto.

## 6. Checklist de auditoria

Dois "sim" em A = recompor antes de polir. Qualquer "sim" em B–E = corrigir ou justificar.

**A. Esqueleto** — Estes blocos caberiam em qualquer produto? Hero centrado + selo + dois
botões? Grade de cards iguais com ícone? Card em card? Mais de um botão principal? Trocar o logo
e ninguém notaria?

**B. Tipo e cor** — Caixa-alta espaçada? Palavra do título colorida? Brilho atrás de algo sem
estado? Cor sem função? Texto secundário < 4.5:1? Fonte da lista banida?

**C. Ícone e imagem** — Ícone em quadrado tingido? Emoji? Imagem "clima" em vez do conteúdo real?

**D. Movimento** — Algo se mexe sem ação nem propósito? Conteúdo depende de animação para
aparecer? Fica correto com `prefers-reduced-motion`? Anima em ação de teclado?

**E. Texto** — Alguma frase caberia no site do concorrente? Palavra banida? Exclamação?

**F. Cuidado** — Vazio, carregando e erro desenhados? Screenshot em 390 px e 1440 px? Foco
visível? Alvos ≥ 44 px no toque?

## 7. Trava automática

`tests/anti-ai.test.ts` roda no `make test` e reprova: vidro, gradiente/texto gradiente, paleta
padrão do Tailwind, hex fora dos arquivos de cor, glow/blob, eyebrow, pílula em botão,
`Sparkles`, emoji, fade-up/hover:scale, pulse decorativo, `transition-all`, palavras banidas,
exclamação e seta em botão. Teste vermelho = corrigir o código, não afrouxar a regra; regra nova
só com fonte em `references/fontes.md`.

## Fontes

Ver `references/fontes.md` (Anthropic frontend-design e cookbook, Impeccable, Taste Skill,
baseline-ui, Vercel Web Interface Guidelines, Emil Kowalski, Rauno Freiberg, Refactoring UI,
auditorias Build to Launch e Paralect, e guias em português).
