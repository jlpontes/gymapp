# iPhone (iOS) e app instalado (PWA)

O que o iPhone faz com o GymApp, o que o app faz em resposta e o que só dá para conferir no aparelho.
Vale para o iPhone 17 Pro Max com o app aberto pelo ícone da Tela de Início (iOS 26).
Revisado em 15/12/2026.

## Resumo

| Tema | Situação | Onde |
|---|---|---|
| Tamanho do texto do iPhone (Dynamic Type) | **Segue**, de 90% a 130%. Botões e campos não mudam de tamanho, só o texto | `src/lib/device.ts`, `src/index.css` |
| Ilha Dinâmica e barra de início (áreas seguras) | Respeitadas em todas as telas, folhas, timer e barra de abas | classes `env(safe-area-inset-*)` |
| Teclado numérico | Todo campo de número abre o teclado numérico (com vírgula quando aceita decimal) | `NumField` em `src/components/ui.tsx` |
| Modo silencioso | O bipe do timer toca mesmo no silencioso (Safari 17+). **Pode pausar a música**: conferir | `unlockAudio` em `src/lib/device.ts` |
| Tela acesa no treino | Pede ao abrir o treino e **pede de novo** ao voltar para o app | `keepScreenOn` em `src/lib/device.ts` (testado) |
| Safari × ícone da Tela de Início | Dados **separados**. O app avisa quando aberto no Safari | `SafariBanner` |
| Apagamento após 7 dias sem uso | Só atinge abas do Safari, não o app da Tela de Início | — |
| Sem internet | Abre e registra treino normalmente | `e2e/pwa.e2e.ts` |
| Versão nova | Nunca interrompe o treino; o aviso aparece no Hoje, depois de finalizar | `e2e/pwa.e2e.ts` |

## Tamanho do texto (Dynamic Type)

**Problema.** Sites ignoram Ajustes › Tela e Brilho › Tamanho do Texto. O GymApp tinha tamanhos fixos.

**Como funciona agora.** O WebKit do iPhone entende uma fonte especial, `-apple-system-body`, cujo tamanho é o
escolhido nos Ajustes (17 px no tamanho padrão, até 53 px no maior de Acessibilidade). Ao abrir o app e sempre que ele
volta para a tela, `applyTextScale()` mede essa fonte e calcula a escala (tamanho ÷ 17). A escala vira a variável CSS
`--font-scale`, que multiplica **só os tamanhos de texto** (`text-xs` … `text-4xl` e os nomes semânticos `text-caption`,
`text-footnote`, `text-body`…).

**Por que não usar `font: -apple-system-body` direto no `html`.** O Tailwind mede tudo em `rem` (espaços, alturas,
larguras). Mudar a fonte do `html` aumentaria também botões, campos e espaços: o campo de carga, os botões −/+ e os
miniblocos do Cluster deixariam de caber numa linha de 440 pt já em 115%. Escalando só o texto, a tela continua com o
mesmo desenho e o texto cresce dentro dela, como nos apps nativos.

**Limites (para o treino continuar cabendo).**

- Escala entre **90% e 130%** (`TEXT_SCALE_MIN/MAX`). Acima de 130% (tamanhos de Acessibilidade) o app para em 130%.
- O número grande do timer cresce no máximo 10%; o título das páginas, 15%; os rótulos das abas segmentadas
  (Painel/Exercícios/Corpo/Jornada), 15% (`text-control`).
- Campos de texto nunca ficam abaixo de 16 px (abaixo disso o iPhone dá zoom ao tocar no campo).

**Conferido no teste.** `e2e/acessibilidade.e2e.ts` abre o app em 115% e 130% e confere em todas as telas e nos três blocos
do Treino A: nada sai pela lateral, nenhum texto vaza do botão, cada linha de série continua numa linha só, e a revisão de
acessibilidade (contraste, alvos de 44 pt) passa no treino com timer. Capturas em `docs/forca-tarefa/depois/visual/`.

**Escolha manual (reserva).** Se o tamanho automático não agradar, `TextSizeSetting` (`src/components/TextSizeSetting.tsx`)
oferece "iPhone / 100% / 115% / 130%". A escolha fica só neste aparelho (`localStorage`, chave `gymapp:text-size`): é
preferência de tela, não dado de treino, e não vai para o backup. Precisa ser colocado em Ajustes (ver relatório da frente).

**Conferir no iPhone.** Ajustes › Tela e Brilho › Tamanho do Texto: arraste dois pontos para a direita, volte ao GymApp
(não precisa fechar) e veja se o texto cresceu. Abra um treino e confira se as séries continuam numa linha.

## Áreas seguras (Ilha Dinâmica e barra de início)

O `index.html` usa `viewport-fit=cover` e a barra de status translúcida, então o app desenha atrás da Ilha Dinâmica e
da barra de início. Cada borda que encosta nelas soma a área segura:

- topo: título das páginas (`PageHeader`), cabeçalho fixo do treino, tela de recuperação, tela de erro, faixa vermelha de
  erro ao salvar, e as **folhas** (`Sheet`): agora a folha mais alta para 12 pt abaixo da Ilha Dinâmica (antes era 92% da tela);
- embaixo: barra de abas, barra do timer (nas duas posições: com abas e no modo foco), aviso "BORA!", fim das folhas e
  o espaço no fim de cada tela.

As laterais não têm área segura com o iPhone em pé (o app é só retrato, `orientation: portrait` no manifesto).

## Teclado numérico

Todo número passa pelo `NumField`, com `inputMode="decimal"` (carga, peso, medidas: teclado com vírgula) ou
`inputMode="numeric"` (reps, segundos). Também tem `enterKeyHint="done"` (tecla "OK") e seleciona o conteúdo ao tocar,
para digitar por cima. Campos de texto (nomes, notas) usam o teclado normal de propósito. O campo "Miniblocos" (2+2+2)
usa o teclado normal porque o teclado numérico do iPhone não tem "+".
`<meta name="format-detection" content="telephone=no">` impede o iPhone de transformar números em links de telefone.

## Som e modo silencioso

- O bipe do timer é gerado pelo Web Audio. No iPhone o Web Audio normalmente **respeita o modo silencioso**.
  O app pede `navigator.audioSession.type = 'playback'` (Safari 17+), que faz o som **tocar mesmo no silencioso**.
- Efeito colateral provável: o tipo `playback` é o de "tocador de música", que **pode pausar ou abaixar o Spotify/Apple
  Music** a cada bipe. Não dá para testar fora do iPhone. Ver a pergunta aberta no relatório.
- O som só toca com o app **na tela**. Com a tela bloqueada ou outro app aberto, o iPhone congela o app: o timer continua
  certo (ele guarda o horário de término), mas o bipe não sai. Para isso existe o atalho `GymTimer` (vibra no Garmin).
- Ao voltar de outro app (Atalhos, ligação, tela bloqueada) o iOS deixa o áudio "interrompido". Antes, o app só liberava o
  áudio no **primeiro** toque; agora libera a cada toque e tenta religar antes de cada bipe.

## Tela acesa durante o treino

- Usa a Screen Wake Lock API: Safari 16.4+, e no app da Tela de Início **desde o iOS 18.4** (antes não funcionava lá).
- O iPhone solta a trava sempre que o app sai da tela. `keepScreenOn` agora guarda que o treino quer a tela acesa e pede de
  novo ao voltar (`visibilitychange`), evita pedidos duplicados e solta a trava se o treino terminar enquanto o pedido
  estava a caminho. Testado em `src/lib/device.test.ts`.
- No modo Pouca Energia o iPhone pode recusar; o app tenta de novo na próxima volta à tela.

## Safari × app da Tela de Início

- **Dados separados.** O app da Tela de Início tem armazenamento próprio, diferente do Safari, mesmo no mesmo endereço.
  Treinar pelo Safari cria um segundo histórico. O app mostra o aviso "Você está no Safari, não no app instalado".
- **Apagamento após 7 dias.** O Safari apaga dados de sites que não são visitados em 7 dias de uso do Safari. Isso **não
  vale** para o app da Tela de Início: a contagem é de dias em que o próprio app é usado, e a WebKit não espera apagar dados
  de apps instalados. Ainda assim, o backup JSON é a única cópia fora do iPhone.
- **`navigator.storage.persist()`** é pedido ao abrir (`requestPersistence`). No iPhone o pedido é decidido pelo sistema
  (costuma ser aceito para apps da Tela de Início). Ajustes mostra "armazenamento persistente" ou "padrão".
- Espaço: os dados de anos de treino têm poucos MB, muito abaixo do limite do iOS. Fotos ocupam mais, e ficam fora do backup.
- Apagar o ícone da Tela de Início **apaga os dados** do app. Antes, exporte o backup.

## Sem internet e atualizações

- O service worker (vite-plugin-pwa, modo `prompt`) guarda o app inteiro no iPhone na primeira abertura. Depois disso o app
  abre sem internet: `e2e/pwa.e2e.ts` desliga a rede, recarrega, começa um treino, recarrega no meio e finaliza.
- Versão nova: o iPhone procura ao abrir o app, a cada hora com o app aberto e ao voltar para o app (se passou 15 min da
  última busca e há internet). A versão nova fica esperando; nada recarrega sozinho. O aviso "Nova versão disponível" só
  aparece no Hoje, fora do treino. `e2e/pwa.e2e.ts` publica uma versão nova no meio de um treino e confere: o treino
  continua na tela, a página não recarrega, o aviso aparece só depois de finalizar, e tocar em Atualizar troca a versão sem
  perder o treino salvo.
- Esses dois testes rodam só no Chromium: o Playwright não consegue controlar o service worker no WebKit. O código é o
  mesmo; no iPhone, confira pelo modo avião (abaixo).

## Abrir rápido

Medido com o build de produção, CPU 4× mais lenta, 31 aberturas alternadas, tempo até o botão "Começar treino" aparecer:
antes **309 ms**, depois **293 ms** (mediana; a diferença está dentro do ruído). A mudança de visual não pesou: +7 KB de CSS e
+6 KB de JS. A divisão do pacote continua descartada (ver `docs/DECISOES.md`). O `index.html` pinta o fundo escuro desde o
primeiro quadro (antes de o CSS chegar).

## Como conferir no iPhone (5 minutos)

1. **Texto:** Ajustes › Tela e Brilho › Tamanho do Texto, dois pontos maior. Volte ao app: texto maior, treino numa linha.
2. **Silencioso + música:** toque uma música, ligue o modo silencioso, comece um treino e marque uma série com descanso curto.
   O bipe toca? A música pausa ou abaixa? (Responde a pergunta aberta.)
3. **Tela acesa:** no treino, não toque na tela por 2 minutos: ela não deve apagar. Vá ao app Atalhos e volte: idem.
4. **Sem internet:** modo avião, feche o app (deslize para cima) e abra pelo ícone: deve abrir e deixar treinar.
5. **Atualização:** quando aparecer "Nova versão disponível" no Hoje, toque em Atualizar: o app recarrega e o histórico continua.
