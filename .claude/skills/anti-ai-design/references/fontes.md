# Fontes da skill anti-ai-design

Resumo: 20 fontes (EN + PT) consultadas em 2026-11-21. Cada linha traz a regra que entrou na
skill. Quando uma regra da skill parecer arbitrária, ela veio de uma destas.

## Harness e skills de agente

- **Anthropic — skill `frontend-design`** — https://github.com/anthropics/skills/blob/main/skills/frontend-design/SKILL.md
  Trabalhar como estúdio cujo cliente "rejeitou trabalho de template"; ideias da indústria e
  materiais do assunto; 1–2 famílias distintas; "estrutura visual é informação" (01/02/03 só em
  sequência real); um movimento orquestrado; lista da "segunda onda" de slop (creme + serifa +
  terracota, preto + verde-ácido, eyebrow, meta com ponto médio, seta em botão). Processo:
  tokens → crítica contra o brief → build → screenshot → crítica; "tire um acessório".
- **Anthropic cookbook — Prompting for frontend aesthetics** — https://github.com/anthropics/claude-cookbooks/blob/main/coding/prompting_for_frontend_aesthetics.ipynb
  "Você converge para saídas genéricas, 'na distribuição'"; nunca Inter/Roboto/Open Sans/Lato;
  pesos extremos (100–200 vs 800–900) e saltos de 3×; "declare a escolha antes de codar";
  cor dominante com acento afiado.
- **Impeccable (Paul Bakaus)** — https://impeccable.style · https://impeccable.style/slop · https://github.com/pbakaus/impeccable
  62 detectores determinísticos (sem LLM) rodando como hook; `DESIGN.md` como fonte de tokens —
  fonte, cor ou raio fora dele é sinalizado. Lista: card em card, ícone acima de título, selo
  acima do H1, halo radial, roxo + ciano no escuro, texto gradiente, espaçamento monótono,
  ponto pulsando, cursor piscando, easing com quique, travessão demais, slogans de contraste.
- **Taste Skill** — https://github.com/Leonxlnx/taste-skill
  Sorteia tipo de página, layout de hero e paleta "feita para o ofício"; copy simples; uma
  seção por tela; imagens e UI reais; gate em Chrome headless (placeholder, contraste,
  alinhamento) com no máximo 3 rodadas.
- **ibelick ui-skills / baseline-ui** — https://github.com/ibelick/ui-skills
  Nunca gradiente sem pedido; nunca glow como affordance principal; 1 acento por vista;
  animação de interação ≤ 200 ms; `text-balance` e `tabular-nums`.

## Guias de interface e movimento

- **Vercel Web Interface Guidelines** — https://vercel.com/design/guidelines
  Nunca `transition: all`; respeitar reduced motion; alinhamento óptico ±1 px; aspas curvas e
  reticência; sombras em 2 camadas tingidas; raio filho ≤ pai; alvo ≥ 24 px (44 no toque);
  estados vazio/denso/erro.
- **Emil Kowalski** — https://emilkowal.ski/ui/great-animations · https://github.com/emilkowalski/skills
  Nunca animar ação de teclado frequente; nunca `ease-in`; `cubic-bezier(.23,1,.32,1)`;
  < 300 ms; `scale(.97)` no `:active`; nunca de `scale(0)`; stagger 30–80 ms; hover só com
  `(hover:hover) and (pointer:fine)`.
- **Rauno Freiberg — Invisible Details of Interaction Design** — https://rauno.me/craft/interaction-design
  Interação modelada no mundo físico (interrompível); movimento mostra de onde as coisas vêm.
- **Refactoring UI** — https://www.refactoringui.com
  Comece pela função, não pelo layout; escolha uma personalidade; limite escolhas; cinzas não
  precisam ser cinza; não use texto cinza sobre fundo colorido; menos bordas; rótulo é último
  recurso.

## Auditorias e ensaios

- **Build to Launch — 120 páginas feitas por IA** — https://buildtolaunch.substack.com/p/fix-ai-slop-website-design
  Frequências: grade de 3–4 cards com ícone 63 %, só Lucide 63 %, shadcn padrão 61 %, Inter 60 %,
  palavra do título colorida 52 %, pílula acima do título 51 %, fade-up em toda seção 51 %.
  "Um sinal passa; a pilha entrega."
- **Paralect — 21 sinais de AI slop** — https://www.paralect.com/blog/signs-of-ai-slop-in-design
  Monoespaçada só para código/número; prova social inventada; mostrar produto real.
- **Adam Wathan sobre `bg-indigo-500`** — https://dev.to/alanwest/why-every-ai-built-website-looks-the-same-blame-tailwinds-indigo-500-3h2p
  Causa raiz: o padrão mais frequente do treino vira a saída.
- **tenex.studio — 8 sinais** — https://tenex.studio/en/blog/ai-slop-8-signs/ — "slop é ausência de escolha".
- **21st.dev** — https://21st.dev/blog/website-not-look-ai-generated — neutros derivados da cor
  escolhida; fonte que ninguém do setor usa; pessoa real; produto real; copy entrega mais que layout.

## Em português

- **Sailop — O que é AI slop? Guia 2026** — https://sailop.com/blog/o-que-e-ai-slop-guia-2026
  Fugir de matiz 200–290° no acento; quase-preto tingido; `text-wrap: balance/pretty`; mesmo
  `py-20` e `max-w-7xl` em tudo é sinal; teste: "trocar as seções pelas de um template e ninguém
  notaria?"; ordem: remover digitais → brief de proibições → tokens próprios.
- **Bruna Santanna — design sem cara de IA** — https://brunasantanna.com/guia-design-sem-cara-de-ia
  Referências em vez de adjetivos; IA analisa → compara → propõe direção → "só comece depois que
  eu aprovar"; checar peso visual igual em tudo e se funciona trocando o logo.
- **Bruno Andrade — AI Slop: como evitar** — https://brunnoandrade.com.br/blog/ai-slop-como-evitar-sites-com-cara-de-ia
  ≥ 3 referências; 3 versões antes de refinar; uma skill anti-slop só; imagem própria.
- **czaar.dev — passo a passo com Claude Code** — https://gist.github.com/czaarDev/1431969d2be361d4a93d165d397b788e
  Estudar 3–5 sites do nicho; copiar estrutura, nunca texto; no máximo 2–3 efeitos por página;
  auditoria; revisar no celular.
- **Kryden — fonte Inter e degradê roxo** — https://news.kryden.com.br/2026/10/prompt-ia-tirar-cara-de-ia-do-site/
  "Convergência de distribuição"; o prompt precisa fixar fonte de título/corpo, cor dominante,
  acento e fundo; pedir à IA a lista do que ainda parece genérico.

## Projeto irmão

- **arborr — ADR 0003 e `tests/anti-ai.test.ts`** — "banir padrões não basta — o modelo troca um
  clichê pelo vizinho"; direção do domínio + teste de regex que trava a volta do que saiu.
  O teste do caraOkay é uma porta adaptada dele.
