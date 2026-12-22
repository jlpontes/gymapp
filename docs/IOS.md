# iPhone (iOS) e app instalado (PWA)

O que o iPhone faz com o GymApp, o que o app faz em resposta e o que só dá para conferir no aparelho.
Vale para o iPhone 17 Pro Max com o app aberto pelo ícone da Tela de Início (iOS 26).
Revisado em 17/12/2026.

## Resumo

| Tema | Situação | Onde |
|---|---|---|
| Tamanho do texto do iPhone (Dynamic Type) | **Segue**, de 90% a 130%. Botões e campos não mudam de tamanho, só o texto | `src/lib/device.ts`, `src/index.css` |
| Ilha Dinâmica e barra de início (áreas seguras) | Respeitadas em todas as telas, folhas, timer e barra de abas | classes `env(safe-area-inset-*)` |
| Teclado numérico | Todo campo de número abre o teclado numérico (com vírgula quando aceita decimal) | `NumField` em `src/components/ui.tsx` |
| Som e música | Por padrão o bipe toca **junto** com a música (não a para) e respeita o silencioso. "Sempre tocar" em Ajustes toca no silencioso, mas para a música | `unlockAudio` em `src/lib/device.ts` |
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

## Som e música (e modo silencioso)

**Problema confirmado em 17/12/2026:** com a música tocando, usar o app parava o Spotify/Apple Music.

**Causa.** O app pedia `navigator.audioSession.type = 'playback'` a cada toque. No código do WebKit
(`DOMAudioSession.cpp` e `AudioSessionIOS.mm`), `playback` vira a categoria `AVAudioSessionCategoryPlayback`
**sem** a opção de misturar com outros apps: para o iPhone, o GymApp virava um tocador de música e a música parava
(e não volta sozinha). Já `ambient` (e `transient`) vira `AVAudioSessionCategoryAmbient`: toca **junto** com a música,
mas o iPhone cala esse som no modo silencioso.

**Como funciona agora** (`unlockAudio`, `SoundMode` em `src/lib/device.ts`; escolha em Ajustes › Timer › Som e música):

| Escolha | audioSession | Música | Modo silencioso |
|---|---|---|---|
| **Junto com a música** (padrão) | `ambient` | continua tocando; o bipe toca por cima | bipe não toca |
| **Sempre tocar** | `playback` | para a cada bipe (era o comportamento antigo) | bipe toca |

A escolha fica só no aparelho (`localStorage`, chave `gymapp:som-modo`), como o tamanho do texto: não muda o
formato dos dados nem vai para o backup. No silencioso, o aviso de fim do descanso continua chegando pelo atalho
`GymTimer` (vibra no Garmin).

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

## Trocar o ícone da Tela de Início (ícone novo da 0.5)

- **O ícone já instalado não muda sozinho.** O iPhone guarda o desenho e o nome debaixo do ícone no momento em que o app é
  adicionado e não busca de novo (WebKit bug 216197: a correção depende do iOS, fora do Safari). Tudo **dentro** do app
  (cores, fonte, telas) chega com a atualização normal; só o desenho do ícone e o nome debaixo dele ficam antigos.
- **Não trocar é uma opção válida.** O ícone antigo funciona igual e pode ficar quanto tempo você quiser.
- Para ver o ícone novo é preciso **adicionar o app de novo** pelo Safari, e **apagar o ícone antigo apaga os dados dele**.
  O ícone novo deve abrir **vazio** (cada ícone tem os seus dados). Por isso, só com este procedimento
  (≈ 10 minutos, num dia sem treino, com Wi-Fi):
  1. No ícone **antigo**, toque em **Atualizar** se aparecer "Nova versão disponível".
  2. Ainda no antigo: **Ajustes › Backup › backup completo (ZIP, com fotos)** e salve em **iCloud Drive › GymApp**.
     Anote o número de treinos, a data do último treino e um recorde que você conhece.
  3. Confira que o token do Coach está no app **Senhas**.
  4. No **Safari**, abra `jlpontes.github.io/gymapp`, toque em **Compartilhar › Adicionar à Tela de Início**, deixe
     **"Abrir como App Web" ligado** e toque em **Adicionar**. O ícone novo aparece **ao lado** do antigo, que continua intacto.
  5. Abra o **ícone novo** e vá em **Ajustes › Backup › Importar**, escolhendo o ZIP do passo 2. Confira os três itens
     anotados e as fotos. Se o ícone novo já abrir com o seu histórico, não importe nada.
  6. No ícone novo, configure de novo o que não vai no backup: **Coach** (endereço + token), **Som e música** e
     **Tamanho do texto**. Toque em "Testar som".
  7. Leve o ícone antigo para uma pasta (para não treinar nele por engano) e **treine uma semana no novo**.
  8. Só então: faça **um backup novo pelo ícone novo**, apague o antigo (toque longo › Remover) e abra o novo para
     conferir que os treinos continuam lá. Se algo tiver sumido, importe o backup deste passo.
- A regra que protege tudo: **nunca apagar um ícone sem um backup feito há pouco e conferido.**
- Os PNGs do ícone saem de `public/icon.svg` e `public/icon-maskable.svg` com `node scripts/icones.mjs` (usa o Playwright
  do projeto, sem dependência nova).

## Sem internet e atualizações

- O service worker (vite-plugin-pwa, modo `prompt`) guarda o app inteiro no iPhone na primeira abertura. Depois disso o app
  abre sem internet: `e2e/pwa.e2e.ts` desliga a rede, recarrega, começa um treino, recarrega no meio e finaliza.
  A fonte de títulos e números (`.woff2`) também entra no cache (`workbox.globPatterns` no `vite.config.ts`); o mesmo
  teste confere que ela carrega sem internet.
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
2. **Música:** toque uma música (som ligado, sem silencioso), comece um treino e marque uma série com descanso curto.
   A música deve continuar e o bipe tocar por cima. Em Ajustes › Timer, "Testar som" faz o mesmo teste.
3. **Tela acesa:** no treino, não toque na tela por 2 minutos: ela não deve apagar. Vá ao app Atalhos e volte: idem.
4. **Sem internet:** modo avião, feche o app (deslize para cima) e abra pelo ícone: deve abrir e deixar treinar.
5. **Atualização:** quando aparecer "Nova versão disponível" no Hoje, toque em Atualizar: o app recarrega e o histórico continua.
