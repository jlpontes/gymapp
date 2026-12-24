# Histórico de versões

Formato: o que mudou para quem usa. "Formato dos dados" indica quando houve migração.

O app ainda está em refinamento, por isso as versões ficam abaixo de 1.0. Em 18/12/2026 a numeração foi
acertada: o que se chamava v4.1.0 virou v0.4.1, v4.0.0 virou v0.4.0, e as etapas v0 a v3 viraram 0.0 a 0.3.

## [Não lançado]

## v0.5.1 — 24/12/2026 (PR #29: treino fora da ficha)

Formato dos dados: continua **3** (um campo opcional novo, `BlockLog.extra`). Nada a fazer no iPhone além de atualizar.

- **Treino livre** (Hoje › "Ou escolha outro"): para o dia fora da ficha (outra academia, treino com um amigo). Começa vazio
  e você acrescenta cada exercício na hora, da biblioteca ou novo, com quantas séries e, se quiser, 1 de aquecimento antes.
- **+ Exercício** em qualquer treino em andamento, também no meio da ficha. Vale só para aquele treino. Nos exercícios
  acrescentados dá para pôr ou tirar série e tirar do treino o que não foi começado.
- **Registrar treino que já fiz** (Hoje e Histórico): escolha o dia, os exercícios, as cargas e as reps. O que foi digitado
  fica guardado até salvar, mesmo se o app fechar.
- O treino livre conta para a semana, o calendário, o volume por músculo, os recordes e as pausas. **Não muda** a ordem das
  fichas nem a carga da ficha: ela continua partindo da última vez na ficha. Aquecimento não conta para recorde nem volume por músculo.

## v0.5.0 — 22/12/2026 (PRs #13 a #27: força-tarefa 0.5)

Formato dos dados: continua **3** (só campos opcionais novos; nenhum dado é convertido). Com o Coach (gymcoach PRs #8 e #9).

**No iPhone** (as duas coisas são opcionais):
- Aceite a atualização quando aparecer "Nova versão disponível" (fora do treino).
- **Aviso com o app fechado**: Ajustes › Timer › ligar e tocar em **Permitir** quando o iPhone perguntar pelas notificações.
  Precisa do Coach configurado. Teste com "Testar aviso (10 s)" e a tela bloqueada. Detalhes em `docs/IOS.md`.
- **Ícone novo**: o ícone já instalado não muda sozinho, e apagar o ícone apaga os dados. Só troque seguindo o passo a
  passo de `docs/IOS.md` ("Trocar o ícone da Tela de Início"), com backup. Ficar com o ícone antigo também vale.

- **Treinos por semana** (Progresso): as barras voltam a aparecer na cor do app. Elas saíam pretas por um erro de cor.
- **Lixeira do exercício na ficha** (Rotina › Fichas): o primeiro toque só mostra "Remover?" (some sozinho em 4 segundos);
  o segundo toque remove. Antes um toque sem querer já apagava o exercício da ficha. Antes de remover, o app guarda
  uma cópia interna (Ajustes › Cópias automáticas).
- **Excluir este treino** (ficha): agora também guarda uma cópia interna antes, para dar para desfazer.
- **Restaurar ficha original** (Ajustes): as fichas que você usava não se perdem mais. Elas ficam guardadas em
  Rotina › Versões (como em "Nova versão da ficha") e a versão nova se chama "Ficha original". Se as fichas já eram
  as originais, nada muda.
- Rodapé de Ajustes mostra a versão certa do app (ex.: "GymApp v0.4.2"), em vez de "GymApp v4".
- Com **Reduzir movimento** ligado no iPhone, o treino pula para o próximo exercício sem a rolagem animada.
- O texto que vai para o Coach e para o "Analisar com Claude" agora diz que o RIR é anotado depois da **última série**
  (antes dizia "série mais pesada", que nem sempre é a mesma).
- **Cara nova (identidade visual 0.5, parte 1)**: paleta "Giz e Lima" (grafite, texto cor de giz e verde-lima para ação
  e "feito"), cantos mais redondos e concêntricos, e uma fonte própria nos títulos e números (funciona sem internet).
  Os números têm largura fixa no app inteiro: carga, reps e timer não "pulam" ao mudar.
- **Uma cor, um significado**: o laranja fica para o descanso e para os avisos de atenção (Estagnado, backup); a opção escolhida (abas, filtros, check-in, nota do
  exercício, músculos) agora é cinza-claro com contorno, não mais amarelo; dor e lesão têm cor própria; o vermelho fica
  só para apagar e erro.
- Barra de abas flutuante ("ilha") com a aba ativa marcada por um traço verde-lima. Interruptores iguais em todo o app.
- Botão de apagar pressionado com texto legível (antes o contraste caía para 3,76:1).
- **Ícone novo**: a "anilha em três tempos". O ícone que já está na Tela de Início **não muda sozinho**: para trocar,
  siga o passo a passo seguro em `docs/IOS.md` (backup antes; o ícone novo fica ao lado do antigo até você conferir).
  Não trocar também é opção: tudo dentro do app já muda com a atualização normal.
- **Peso de hoje em 1 a 3 toques**: o campo mostra a última pesagem e os botões **−0,1** e **+0,1** partem dela.
  Um número longe da tendência (ex.: 8,2 no lugar de 82) pede **"Confere?"** antes de salvar; fora de 20–400 kg não salva.
- **"Colar do Saúde"** não confunde mais a data ("20/12") com o peso.
- Cartão **Peso**: a **tendência** (sem o sobe e desce de água e sal) e o **ritmo por semana** em kg e %, com gráfico de
  3 meses, 6 meses, 1 ano ou tudo e uma faixa clara com a variação normal. Com meta, mostra "No ritmo", "Devagar"…
  e quantas semanas faltam para o peso-alvo.
- **Ajustes › Corpo**: altura, sexo (só para a estimativa de gordura da próxima etapa) e **meta de peso**
  (ganhar, manter ou perder, com o ritmo e o peso-alvo opcional).
- **Medidas novas** (todas opcionais): pescoço, ombros, antebraço, panturrilha e **% de gordura** com o método
  (bioimpedância, adipômetro, DEXA). Cada medida mostra a variação em ~8 semanas e abre um **gráfico** ao toque.
- **Como medir**: onde passar a fita em cada medida (cintura **na altura do umbigo**), quando medir e as fontes.
- "+ Registrar" abre o registro de hoje se ele já existir. **Excluir** um registro do corpo agora pede confirmação,
  e excluir ou editar guarda antes uma cópia interna (Ajustes › Cópias automáticas).
- **Recordes**: o resumo do fim do treino agora diz qual recorde foi e quanto era antes
  ("★ Recorde de carga: 26 kg (antes 24 kg)", "Recorde de reps: 26 kg × 8 (antes × 7)"). Um por exercício.
- **Recorde de reps** (novo): mais reps com uma carga do que em qualquer série anterior com carga igual ou maior.
  É o recorde da progressão dupla ("primeiro reps, depois carga").
- Tela do exercício: novos cartões **"Melhor série por carga"** (onde dá para bater recorde de reps) e
  **"Histórico de recordes"** com a data de cada um; blocos "Maior volume num treino" (halter em dobro) e, na
  isometria, "Maior duração completada"; "por halter" no rótulo quando a carga é de um halter.
- Progresso › Exercícios: **lista de recordes**, o mais recente primeiro, com "Recorde novo" nos últimos 30 dias.
- Conserto: isometria (Wall Sit) e exercícios de peso do corpo sem carga mostravam "Ainda sem registros" para
  sempre. Agora aparecem na lista de Exercícios, com o último treino e o histórico.
- Recordes mais justos: aquecimento não conta; no Cluster, reps e 1RM só se comparam com treinos em Cluster
  (trocar de formato não gera recorde falso); peso do corpo ganha recorde de reps. A fórmula do 1RM é a mesma
  (Epley) e nenhum número já mostrado muda. Linha do tempo e relatórios usam as mesmas regras.
- **Duplicar treino** (Rotina › Fichas, no fim da ficha): cria "Treino A (cópia)" logo abaixo do original, com os
  mesmos exercícios. Histórico, recordes e sugestões de carga continuam valendo na cópia.
- **Copiar para…** (cartão de cada exercício na ficha): copia o exercício (ou a supersérie) com séries, método e
  descanso para o fim de outra ficha. A ficha que já tem o exercício aparece desativada.
- **Reaproveitar versões antigas** (Rotina › Versões › abrir uma versão): "Copiar treino para as fichas atuais" traz um
  treino inteiro ("Treino A (Ficha 1)"), e "Copiar…" traz um exercício para a ficha que você escolher. As fichas atuais
  não mudam; um exercício arquivado na biblioteca volta para a lista ao ser copiado.
- **Nome repetido**: renomear uma ficha (ou dar nome a uma versão nova) com um nome que já existe mostra um aviso.
  "+ Novo treino" já começa com um nome livre ("Treino D").
- **Compartilhar** (no fim da ficha): manda a ficha como texto (séries, reps, método e descanso, sem cargas) pela folha
  de compartilhar do iPhone; onde ela não existe, copia o texto. Nada passa por servidor.
- **Por que este treino hoje** (Hoje, sob "Próximo treino"): uma frase com o último treino e quando foi, e a regra
  (a ordem das fichas; depois da última, recomeça; ficha apagada; pausa longa não muda a ordem).
- **Aviso com o app fechado** (Ajustes › Timer, desligado por padrão): com o iPhone bloqueado ou outro app na frente,
  chega a notificação **"Descanso acabou"** no fim do descanso, com o som de notificação do iPhone (a música continua) e
  vibração no Garmin. Usa o Coach (precisa estar configurado) e internet; o servidor só fica sabendo a hora em que o
  descanso acaba. Com o app na tela, só o bipe do app toca (nada em dobro). Ao ligar, o iPhone pede para permitir
  notificações; só funciona no app da Tela de Início (iOS 16.4+). "Testar aviso (10 s)" para conferir. Sem internet o
  treino segue igual. O atalho `GymTimer` continua como plano B (toca sem internet e no silêncio).
- Progresso › Painel: o cartão "Séries por músculo" virou **Músculos**: mapa do corpo (frente e costas) pintado
  pelas séries por semana de cada músculo, com filtros **Semana · Mês · Ano · Tudo**, a lista com o número e o nível
  em palavras (pouco, moderado, na faixa comum, acima) e o **equilíbrio** empurrar × puxar, superior × inferior
  e frente × trás. As cores seguem faixas fixas (0 · < 6 · 6–9 · 10–14 · 15–20 · > 20 séries por semana).
- Tocar num músculo do desenho destaca o músculo; tocar na linha abre o **detalhe**: as últimas 12 semanas em barras
  sobre a faixa de 10 a 20 séries, quais exercícios dão o volume (toque abre o exercício), quantos dias por semana
  e o último treino.
- Uma regra só para contar séries em todo o app (painel, relatórios e Coach). Os números de antes não mudam.
- **Próximo treino com as cargas** (Hoje): cada exercício mostra com quanto vai começar e por quê, por exemplo
  "▲ 26 kg · bateu 3×8", "= 24 kg · faltou 1 rep na 3ª série" ou "▲ 22 kg · volta de pausa", e uma linha de resumo
  ("3 sobem · 1 repete"). É só uma prévia: no treino a sugestão continua num botão que só vale com o seu toque.
- **"Próxima vez" no resumo do treino**: embaixo de cada exercício, o que o app vai sugerir no próximo treino e o
  porquê ("Bateu 3×8 com 24 kg.", "Faltou 1 rep na 3ª série para subir.", "Faltou anotar o RIR: sem ele o Cluster não
  sobe."). As regras de progressão **não mudaram**: o texto sai da mesma conta que monta o treino.
- Tela do exercício: novo cartão **Como está**, logo no topo, com uma frase: **subindo**, **estável**, **caindo**,
  **estagnado** ou **voltando** de afastamento (ex.: "Força +3% por mês nas últimas 8 sessões"). Mostra a tendência da
  força (1RM estimado) e do volume por mês, a consistência (quantas vezes por semana, intervalo típico e séries feitas
  da ficha) e, quando aparecer, um **sinal de fadiga** (reps caindo com RIR 0 ou 1).
- Quando o exercício está **estagnado**, o cartão diz o **alvo para sair**: a meta da ficha com a carga atual
  (ex.: "3×10 com 50 kg") e a menor série que já supera a sua melhor marca. É a regra de sempre explicada; nada muda
  na sugestão de carga.
- Novo cartão **Esforço**: o RIR que você anota depois da última série, nos últimos 8 treinos, com o **RPE**
  equivalente (RPE = 10 − RIR), a média, quantas vezes deu cada RIR, treinos seguidos no limite (RIR 0) e se, com a
  mesma carga, ficou mais fácil ou mais difícil.
- Gráfico **Evolução** com o botão **Volume** (carga × reps de cada treino) e as cores novas: 1RM estimado em giz
  tracejado (antes amarelo), recorde com ★, lesão em rosa.
- Isometria só no aquecimento (Wall Sit) mostra a frequência em vez de nada. Etiquetas no histórico do exercício
  aparecem em português ("Dor", não "pain").
- Treino: o seletor de RIR ficou mais claro: "Sobrou quantas reps?" com botões **0 · 1 · 2 · 3+** iguais, botões maiores
  (56 pt) quando o toque conclui a última série, "antes: RIR 1 com 24 kg" e, no VoiceOver, o significado de cada botão
  ("1, sobrava 1 rep, RPE 9"). O RIR continua um só, depois da última série.
- Progresso › Corpo › **Medidas**: uma **figura do corpo de frente** mostra onde a fita passa em cada medida, ao lado
  da lista com os números (a forma do corpo não muda com os números). As medidas que você ainda não tirou aparecem
  como "— medir" e abrem o registro.
- Cartão novo **Composição (estimativa)**: % de gordura estimada pela fita (fórmula da Marinha dos EUA, com pescoço,
  cintura no umbigo e altura), sempre como "≈ 20%, provável entre 16% e 23%", com o método e a data. Também massa
  magra, FFMI normalizado e cintura ÷ altura (faixas do NICE), a mudança nas últimas 12 semanas e um gráfico só com as
  estimativas. Cada número abre "o que isso quer dizer" com um toque. Sem IMC. Nada disso é guardado: é recalculado
  das suas medidas, e o % de aparelhos (bioimpedância etc.) continua separado, em Medidas.
- Cartão novo **O que mudou** (aparece só quando há algo): peso caindo rápido com braço ou coxa menores (possível perda
  de massa magra), cintura subindo mais que braço e peito no ganho, ritmo do peso fora da faixa, medida estranha
  (mais de 3 cm em poucos dias) e a boa notícia da recomposição. Só avisa: nada muda no treino.
- **Fotos**: dá para escolher a **data** ao adicionar (foto antiga) e corrigir a data de uma foto depois. A data vai no
  backup completo (ZIP), como antes.
- **Relatórios** (Progresso › Painel): botões **Semana, Mês, Ano e Ficha**. Cada relatório tem setas para ver períodos
  antigos, recordes, semanas na meta, mais subiu/mais caiu, fichas e exercícios mais feitos, séries por músculo e peso
  médio. A comparação é **justa**: o mês em andamento compara com o mesmo número de dias do mês anterior (1 a 22/12 ×
  1 a 22/11); meses de tamanhos diferentes e fichas comparam **por semana**. Pausa de 14+ dias e lesão registrada são
  ditas com clareza ("Pausa: 24 dias sem treinar… não é piora") e a queda aparece em cinza (▽), nunca em vermelho.
  Uma queda sem pausa aparece em laranja (▼), de atenção.
- **Relatório por ficha**: cada versão da ficha (mesociclo) com a duração, treinos por semana, recordes e o 1RM estimado
  de cada exercício no começo × no fim, comparada com a ficha anterior.
- **Ano**: treinos por mês (mês parado aparece como "pausa") e o melhor mês.
- **Sequência de semanas na meta**: no Painel e no Hoje ("2 semanas seguidas na meta"), com a melhor sequência. A semana
  em andamento não quebra a sequência; semana com lesão registrada (até a liberação) fica congelada. No calendário do
  Histórico, cada semana ganha um ✓ quando bateu a meta.
- **Destaque** do período (um só): o exercício com mais recordes, a maior sequência, o mês com mais treinos ou a volta
  da pausa com todas as semanas na meta.
- **Compartilhar imagem** do relatório: feita no próprio iPhone, abre a folha de compartilhar (Fotos, Mensagens…) ou baixa
  o arquivo. Leva só números de treino: nunca fotos, notas, check-in ou lesões. Peso e cintura só se você ligar a opção.
  **Copiar texto** continua para colar no Claude.
- O cartão "Sua semana"/"Seu mês" do Hoje ganhou **Ver relatório completo**. A queda de treinos sem pausa passou de
  vermelho para laranja (o vermelho é só para apagar e erro).
- **Jornada nova** (Progresso › Jornada): "Sua história até aqui" (treinos, fichas, recordes, peso e cintura do começo
  até hoje), **por mês ou por ficha**, e filtros **Tudo · Fotos e corpo · Recordes · Fichas · Pausas e lesões · Marcos**.
  Cada mês mostra treinos, peso médio e cintura com a variação. Entram **pausas** (com o que aconteceu durante),
  **liberação da lesão**, **medidas**, **fim de cada ficha** (treinos e recordes) e **marcos automáticos**: 10º, 25º,
  50º, 100º treino…, 6 meses e cada ano de GymApp, "Primeira vez com 30 kg" (degraus: 5 kg halteres, 10 kg barra,
  polia e máquina, 50 kg leg press) e "Voltou ao nível de antes" depois de uma pausa. Os recordes mostram os **4 que
  mais importam** por mês (carga e multiarticulares primeiro); os outros ficam em "Ver todos". Nada disso é gravado:
  é recalculado do histórico. Marcos e lesões que você escreve continuam iguais.
- **Antes e depois a partir da Jornada**: as fotos do mês aparecem como miniaturas; um toque compara com a foto anterior
  da mesma pose (ou a de 3 meses antes, ou a primeira), com peso (média de 7 dias), medidas, treinos e recordes entre
  as duas datas.
- **Tela de treino com a cara nova (identidade visual 0.5, parte 2)**. O jeito de treinar não mudou: mesmos passos e
  o mesmo número de toques (28 no Treino A, com o check-in).
  - **A série da vez acende**: a linha da próxima série fica numa chapa mais clara com contorno verde-lima, e o círculo
    de concluir vira um anel verde. Série feita = disco verde cheio com ✓, e os números dela ficam mais suaves (sem a
    caixa preta). Nenhuma linha muda de lugar ao concluir: o polegar não erra.
  - **O fio**: uma linha fina mostra quanto do exercício já foi feito, na borda de cima do cartão, embaixo de cada
    passo do topo (que agora mostram o nome: "2/3 Supino…") e na linha dos exercícios fechados.
  - **Doca do descanso** embaixo, onde o polegar alcança: tempo grande em **laranja**, −15, +15 e Pular, e uma linha
    nova **"A seguir: série 3 · 24 kg · Supino…"** (na supersérie, "rodada 2"; no Cluster, "bloco 2"). A micropausa
    continua verde-lima e a isometria azul.
  - Supersérie, Cluster e Myo-Reps sem laranja fora do descanso: a rodada atual acende em verde-lima, as rodadas feitas
    não ficam mais apagadas (dava pouco contraste), A1/A2 em etiqueta neutra. Minibloco ou mini do Myo que saiu com
    menos reps vira um anel verde com o número (antes era laranja).
  - A nota do exercício aparece numa linha neutra com o ícone de nota. "Finalizar" e "Descartar" pedem confirmação
    na parte de baixo da tela, perto do polegar.
  - **3 animações discretas**: o disco enche ao concluir a série, o fio desliza ao avançar e a doca sobe ao começar o
    descanso. Com **Reduzir movimento** ligado no iPhone, nenhuma delas acontece (a informação é a mesma).
- Gráficos de Treinos por semana, Peso e o detalhe do músculo usam só as cores de gráfico da paleta; a linha da meta
  ficou cinza com o texto "meta 3" (o laranja é do descanso e da atenção). Restos de cores soltas viraram as cores da paleta.
- **Mais análises do Coach** (com o Coach configurado; cada toque usa 1 das 20 análises do dia, e nada é chamado sozinho):
  - **Tela do exercício**: "Analisar este exercício com o Coach" (com 2 treinos ou mais) lê as últimas 12 sessões,
    o 1RM estimado, o recorde e a decisão do app para o próximo treino, e diz o que está travando e o que fazer.
  - **Progresso › Relatórios › Semana e Mês**: na folha do relatório de uma semana ou mês já fechado, a seção "Análise"
    tem "Analisar com Claude" e "Analisar a semana (o mês) com o Coach", que compara com o período anterior e traz até
    5 destaques. No período em andamento, a folha explica como abrir o anterior.
  - **A última análise de cada lugar fica guardada**: ao voltar ao exercício, à mesma semana ou mês, ao Corpo ou ao treino
    do Histórico, a resposta do Coach reaparece com a data, e ver de novo não gasta análise. Só "Analisar de novo…" chama o Coach.
  - **Progresso › Corpo**: cartão "Análise do corpo" com "Analisar com Claude" e "Analisar meu corpo com o Coach": peso,
    ritmo (o mesmo "no ritmo/devagar" do cartão Peso), medidas e gordura estimada. **As fotos nunca são enviadas**, nem a altura.
  - A resposta só aconselha: nada muda no app. Os erros são os mesmos de sempre (sem internet, token errado, limite do dia,
    cota de IA, fora do ar); novo só o aviso "O Coach não aceitou o texto desta análise", se um dia o app e o Coach se desencontrarem.
  - A análise de treino (resumo do treino e Histórico) continua exatamente igual.

## v0.4.2 — 18/12/2026 (PRs #8 a #11: Coach, música e backup)

Formato dos dados: continua **3**. Nada a fazer no iPhone além de aceitar a atualização.

- **Coach (IA)**: novo botão "Analisar com o Coach", logo abaixo do "Analisar com Claude", no resumo do treino
  e no Histórico. Manda o mesmo texto para a API do Coach e mostra a resposta: resumo, ação por exercício
  (▲ Subir, = Manter, ▼ Reduzir, com o motivo) e alertas. Só aconselha: nada muda no app.
- Ajustes › **Coach (IA)**: endereço e token. Ficam só neste iPhone, fora do backup. O botão só aparece
  depois de configurar e nunca durante o treino.
- Mensagens claras quando não dá: sem internet, token errado, limite do dia, Coach fora do ar.
- Quando a cota grátis de IA acaba, o Coach avisa que volta em até 24 horas (antes dizia só "não conseguiu responder").
  Não diz mais "volta às 21h": a Cloudflare conta as últimas 24 horas, sem horário fixo.
- **Música não para mais**: o bipe do timer agora toca junto com o Spotify/Apple Music. Antes, o app se apresentava ao
  iPhone como tocador de música e a música parava. Ajustes › Timer › **Som e música** permite voltar ao jeito antigo
  ("Sempre tocar": toca no silencioso, mas para a música).
- **Backup em um toque no fim do treino**: o resumo mostra quantos treinos estão fora do backup e o botão "Salvar backup".
- Lembrete de backup mais cedo: com 3 treinos ou 7 dias fora do backup (antes 6 treinos ou 14 dias).
- Cópias automáticas: além das 10 mais novas, fica a primeira de cada um dos últimos 7 dias.
- Publicação conferida: depois de publicar, o GitHub confere que o site no ar é a versão nova e que o app carrega.
- O Coach e o "Analisar com Claude" recebem também os **fatos calculados pelo app**: pausa, frequência,
  séries por semana por músculo, check-in do treino, lesões, peso e, por exercício, a decisão do motor de
  carga e o que o Coach pode aconselhar (com dor ou logo depois de uma pausa, nunca "subir").

## v0.4.1 — 16/12/2026 (PR #6, força-tarefa)

Formato dos dados: continua **3**. Nada a fazer no iPhone além de aceitar a atualização.

- Documentação para manutenção: `CLAUDE.md`, `docs/ARQUITETURA.md`, `docs/DADOS.md`, `docs/DECISOES.md` e este histórico.
- Rede de segurança: checagens (lint, tipos, testes, build, ponta a ponta) em todo PR e antes de cada publicação.
- Backups reais das versões v1, v2, v3 e v4 guardados como exemplo; um teste garante que sempre importam.
- Licença "Todos os direitos reservados" (`LICENSE`) e versões com tags a partir de `v0.4.0` (antes `v4.0.0`). Hospedagem mantida: repositório público + GitHub Pages.
- Arrastar para reordenar fichas e exercícios (alça ☰), no lugar dos botões ↑↓. Com VoiceOver: "Mover para cima/baixo".
- Acessibilidade: textos cinza mais legíveis (contraste AA), todos os botões com pelo menos 44 pt (−/+ da carga, abas internas,
  RIR, "Subir para X kg?", fechar), VoiceOver anuncia início e fim do descanso, estado dos miniblocos e interruptores,
  e lê o calendário como resumo. Letras de 10–11 px aumentaram.
- Desempenho: histórico por exercício montado uma vez (Jornada, Painel e relatórios mais leves com anos de dados);
  só o cronômetro redesenha a cada segundo durante o treino.
- Lint sem avisos; qualquer aviso novo bloqueia a publicação.
- Testes de ponta a ponta no iPhone simulado: treino completo (Cluster parcial, supersérie, Myo-Reps), recarregar no meio, importar backups e migrar dados antigos.

### Força-tarefa (dezembro de 2026)

Formato dos dados: continua **3**. Só entraram campos opcionais (check-in do dia, lesão na Jornada, perfil do
exercício, sugestão de carga, plano de retorno, último backup com fotos): backups antigos importam como antes.

- **Myo-Reps guiado, um passo por vez:** ativação, pausa de 15 s no lugar do passo ("respire 3 a 5 vezes"),
  "Mini 2 de 4 · Fiz 4" com "Fiz 3 / 2 / 1", parada automática quando a mini não sai, resumo "15 + 4 + 4 + 3"
  que corrige com um toque e "Como funciona" com a explicação completa.
- **Motor de sugestão de carga** (um botão, nunca aplicado sozinho, sempre com o porquê e o seu recorde):
  - volta de pausa: percebe sozinho mais de 2 semanas sem treinar, sugere "Voltar com X kg?" com desconto
    pelo tempo parado e sobe a cada treino bom até a carga de antes; aviso no Hoje e modo retorno manual;
  - lesão na Jornada (parte do corpo, imobilização, liberação): só os exercícios que usam aquela parte
    começam mais leves e com aviso;
  - exercício novo ou trocado: "Começar com X kg?" a partir do que você levanta em exercícios do mesmo
    movimento, com aviso quando a estimativa é fraca. Biblioteca ganhou movimento, tipo e proporção (editáveis);
  - o recorde nunca é apagado nem rebaixado: aparece como referência e como meta ("faltam 4 kg").
- **"Como você está hoje?"** antes do treino (com histórico): sono ruim, fome, cansaço, ressaca, cannabis, gripe,
  estresse, calor, dor muscular, dor/lesão, Body Battery e campo livre. Ajustes pequenos com teto de −15%;
  dia muito ruim vira "treino leve"; dias de risco não sugerem recorde. "Estou bem" começa com um toque.
- **A primeira série manda:** se ela sair bem mais pesada ou mais leve que o previsto, o app sugere a carga das próximas.
- **Menos toques no treino** (Treino A: 31 → 28, já contando o check-in): RIR junto com a última série,
  "Salvar treino" no fim da lista quando tudo está feito, micropausas sem −15/+15, Cluster com "Corrigir"
  para minibloco parcial, supersérie mais compacta, resumo final mais limpo.
- **Progresso honesto:** toque em qualquer número para ver o que é e como é calculado; quem volta de pausa aparece
  como "Voltando · X% do recorde" em vez de "Estagnado"; gráfico do exercício mostra pausas, lesões e o recorde;
  relatórios mostram os dias parado; "O que afeta o seu treino" aprende com os seus check-ins.
- **Hoje:** o próximo treino vem primeiro; backup e relatórios logo abaixo.
- **Backup completo (com fotos)** em ZIP; importar aceita .json e .zip; o lembrete diz o que está em risco
  ("6 treinos e 3 fotos ainda não estão em nenhum backup") e tem "Agora não". Ajustes mostra quantos treinos e
  fotos este app guarda e avisa quando ele foi aberto pelo Safari em vez do ícone. Depois de restaurar,
  "Último backup" mostra a data do arquivo. Excluir foto pede confirmação.
- **Visual consistente:** cores, cantos e tamanhos centralizados; Histórico agrupado por mês; telas vazias explicam
  o que fazer; transições discretas que respeitam "Reduzir movimento".
- **iPhone:** o texto acompanha o Tamanho do Texto do iPhone (90% a 130%) sem desmontar o treino, com ajuste manual
  em Ajustes; som do timer volta depois de usar o Atalhos ou bloquear a tela; tela acesa mais confiável.
- Testado automaticamente: o app abre e treina sem internet; uma versão nova nunca interrompe o treino.
- **Correções da revisão final:**
  - voltar a um exercício já concluído para corrigir carga ou RIR não pula mais sozinho para o próximo;
  - em dia ruim (gripe, ressaca, sono ruim…), a volta de pausa não sugere subir carga nem mostra "faltam X kg para o recorde";
  - a sugestão de carga some depois da 1ª série feita (não fica pedindo o que já foi decidido);
  - treino sem nenhuma série não é salvo: "Finalizar" oferece descartar;
  - exercício novo na Biblioteca já vem com o músculo adivinhado pelo nome (antes vinha "Abdômen");
  - "Trocar exercício" no meio do treino agora tem "+ Criar novo";
  - o resumo final mostra "↺ Como planejado" em vez de "▼ Caiu" quando você seguiu a carga reduzida da volta ou do dia;
  - aviso da volta explica por que cada exercício fica um pouco diferente do −X% geral;
  - "Corrigir" numa série de Cluster já terminada não reinicia o descanso; no Myo, o "+" com o campo vazio preenche
    o número sugerido em vez de pular um a mais;
  - VoiceOver diferencia os campos de cada série e de cada exercício da supersérie; textos "1 foto" e "Frequência desde…".

## v0.4.0 — 15/12/2026 (`ddb354e`, README em `61acbe7`)

Formato dos dados: **3** (biblioteca, corpo, jornada, versões das fichas).

- Biblioteca de exercícios (músculo principal e secundários, carga por lado, arquivar) e seletor nas fichas.
- Página do exercício: anterior × último, recordes, gráfico, descanso real e recomendações.
- Progresso com quatro abas: Painel (frequência, consistência, séries por músculo, evoluindo/estagnados), Exercícios, Corpo e Jornada.
- Corpo: peso com média de 7 dias, medidas, fotos comprimidas com comparação e exportação.
- Rotina: Fichas, Biblioteca e Versões da ficha.
- Treino: −/+ na carga, trocar exercício só naquele treino, minibloco parcial (segurar), horário de cada série.
- Resumo ao finalizar com sinal por exercício, recordes, etiquetas (Ótimo, Técnica ruim, Dor) e nota do dia.
- Calendário de 12 semanas no Histórico; relatórios da semana e do mês no Hoje.
- Peso colado do app Saúde (via atalho). Tela de erro que não perde dados.

## v0.3 (P0, segurança dos dados) — 15/12/2026 (`970afb0`)

Formato dos dados: **2** (migração automática do localStorage para o IndexedDB).

- Dados movidos para o IndexedDB; a chave antiga `gymapp:v1` é preservada.
- Quarentena para dados ilegíveis, com tela de recuperação.
- Importar backup com prévia e escolha entre Mesclar e Substituir.
- Cópias internas automáticas (até 10) antes de ações destrutivas.
- Lembrete de backup a cada 14 dias; aviso de Safari × Tela de Início.
- Editar treino já salvo.
- Sugestão "Subir para X kg?" que só aplica com toque (antes a carga subia sozinha).
- Aviso de atualização que não interrompe o treino.

## v0.2.1 — 15/12/2026 (`1976620`)

- Lista do próximo treino mais limpa.

## v0.2 — 15/12/2026 (`6c3606c`)

Formato dos dados: 1.

- Nome GymApp, modo foco durante o treino, supersérie por rodada, Cluster mais claro, ícones SVG.

## v0.1 — 15/12/2026 (`4bff3c0`)

Formato dos dados: **1** (localStorage `gymapp:v1`).

- Fichas, treino ativo com timer, histórico, evolução e backup JSON.
- Publicação automática no GitHub Pages.

## v0.0 — 15/12/2026 (`85e9263`)

- Base do projeto: Vite + React + TypeScript + Tailwind + PWA.
