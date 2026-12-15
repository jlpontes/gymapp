# Diagnóstico da força-tarefa (15/12/2026)

Como foi feito: `npm run capturas` abre o build de produção num "iPhone" de 440×956 (toque ligado),
importa **12 semanas de exemplo** (`e2e/amostra/amostra-12-semanas.json`: fichas A/B/C, peso semanal,
medidas mensais e um afastamento de 3 semanas por dedo quebrado, com queda maior nos exercícios de pegada),
percorre todas as telas e faz um **Treino A completo**. Capturas em [`antes/`](antes/).

Ponto de partida: testes 40/40, tipos ok, lint 0 avisos, build ok, e2e 24/24 (Chromium + WebKit).
**Treino A hoje: 31 toques no mínimo** (aceitando as sugestões, usando as reps previstas e marcando o RIR).

Os 20 problemas e oportunidades, do maior para o menor impacto no uso real:

| # | Problema | Onde | Captura |
|---|---|---|---|
| 1 | **Myo-Reps confuso.** Ativação + 4 colunas de campo e ✓ ao mesmo tempo, sem dizer qual é o passo atual nem o que fazer nele. Se uma mini-série falha, nada acontece: é preciso achar "Encerrar Myo-Reps". | Treino | [16](antes/16-treino-myo-antes.jpg), [18](antes/18-treino-myo-mini2.jpg) |
| 2 | **Volta de afastamento ignorada.** Depois de 3 semanas parado, o leg press caiu de 210 para 185 kg e o app sugere "subir para 190" como se fosse progressão normal. Nada avisa que você está voltando nem mostra o recorde como meta. | Exercício, Treino | [10](antes/10-exercicio-leg-press.jpg) |
| 3 | **Exercício novo começa no escuro.** Trocar ou criar um exercício deixa a carga vazia, sem estimativa a partir do que você já levanta. | Treino | [12](antes/12-treino-cluster.jpg) |
| 4 | **Sem "como estou hoje".** Sono ruim, fome ou Body Battery baixo só podem ir na nota do dia, em texto, depois do treino; nada ajusta a carga. | Hoje, Resumo | [21](antes/21-treino-resumo.jpg) |
| 5 | **"Sem recorde há 4+ sessões" com 8 exercícios logo depois da lesão.** É verdade, mas engana: o motivo é o afastamento, e a lista desanima. | Progresso | [04](antes/04-progresso.jpg) |
| 6 | **Números sem explicação.** "46% / 62% / 62%" sem dizer de quê; "0 / 3" nas séries por músculo; "3 treinos (0 vs anterior)". | Progresso, Hoje | [04](antes/04-progresso.jpg), [03](antes/03-hoje.jpg) |
| 7 | **Gráfico não marca afastamento nem lesão.** A queda de 210 → 185 kg parece regressão. | Exercício | [10](antes/10-exercicio-leg-press.jpg) |
| 8 | **A sugestão não diz o porquê** nem mostra o recorde. "Subir para 22 kg?" sem contexto. | Treino | [12](antes/12-treino-cluster.jpg) |
| 9 | **Supersérie apertada.** Dois botões "Subir para" empilhados empurram as rodadas para baixo; o nome some em "Supino Inclinado com Halteres + …". | Treino | [15](antes/15-treino-supersserie.jpg) |
| 10 | **Timer da micropausa de 15 s com −15 / +15**: um toque zera ou dobra a pausa. Não faz sentido numa micropausa. | Treino | [13](antes/13-treino-micropausa.jpg), [17](antes/17-treino-myo-micropausa.jpg) |
| 11 | **O toque longo do Cluster é escondido.** "Blocos · segure p/ parcial" quebra em duas linhas e quase ninguém descobre o toque longo. | Treino | [12](antes/12-treino-cluster.jpg) |
| 12 | **Lesão é só texto na Jornada.** "Quebrei o dedo" não tem parte do corpo nem data de liberação; o app não usa essa informação. | Jornada | [09](antes/09-progresso-jornada.jpg) |
| 13 | **Relatório do mês em vermelho sem contexto.** "Supino Inclinado: 26 → 20 kg" e "−9 vs anterior" logo depois da lesão. | Progresso | [04](antes/04-progresso.jpg) |
| 14 | **Hoje: o principal fica embaixo.** Lembrete de backup e relatório semanal vêm antes do "Começar treino", que fica colado na barra de abas. | Hoje | [03](antes/03-hoje.jpg) |
| 15 | **Fotos fora do backup.** Apagar o app perde as fotos de evolução. Depois de restaurar, o lembrete diz "Último: nunca". | Ajustes, Hoje | [02](antes/02-ajustes.jpg), [03](antes/03-hoje.jpg) |
| 16 | **Dynamic Type ignorado.** O app não acompanha o tamanho de texto escolhido no iPhone. | Todas | — |
| 17 | **Resumo do treino carregado.** Etiquetas Ótimo / Técnica ruim / Dor para cada exercício, nota, Claude e Concluir na mesma tela. | Resumo | [21](antes/21-treino-resumo.jpg) |
| 18 | **RIR em cada exercício custa toques** (5 dos 31) e o rótulo "RIR ant 2" fica espremido. | Treino | [14](antes/14-treino-cluster-rir.jpg) |
| 19 | **Visual sem tokens.** Cores, raios e tamanhos repetidos à mão em cada tela (ex: 4 verdes diferentes); estados vazios não ensinam o próximo passo. | Todas | [01](antes/01-hoje-vazio.jpg) |
| 20 | **Offline e atualização sem teste.** Os testes rodam com o service worker bloqueado: nada garante que o app abre sem internet nem que a atualização espera o fim do treino. | PWA | — |

O que já está bom e não precisa de frente própria: lint zerado e bloqueando, e2e no CI, alvos ≥ 44 pt,
contraste AA e cálculos pesados com cache (etapas 3 e 5). A frente "Qualidade de código" foi absorvida
pelas outras: cada agente mantém lint, tipos e testes limpos.
