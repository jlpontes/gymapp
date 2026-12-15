# Relatório da força-tarefa (15/12/2026)

Branch `claude/forca-tarefa`, partindo da etapa 5 (`claude/etapa-5-acabamento`). Ela já contém as etapas 1–5
(PRs #1–#4) e a correção do PR #5. Formato dos dados continua **3**: só entraram campos opcionais,
e backups antigos importam como antes (os testes de backups congelados continuam passando).

## Como foi organizado

1. **Diagnóstico** ([DIAGNOSTICO.md](DIAGNOSTICO.md)): 20 problemas, com capturas em [`antes/`](antes/) feitas com
   12 semanas de exemplo (`e2e/amostra/`), sem usar o backup real.
2. **Fundação** (líder): tipos opcionais, motor `suggestLoad` com pontos de encaixe, roteiro de capturas
   (`npm run capturas`) e contador de toques. Plano de quem mexe em qual arquivo: [PLANO.md](PLANO.md).
3. **Sete frentes em paralelo**, cada agente na sua cópia de trabalho, com commits em nome do dono.
4. **Integração** (líder): junção das frentes, ligação entre elas, tokens visuais em todas as telas, documentação.
5. **QA independente**: um agente que não escreveu código usou o app do começo ao fim e listou os problemas.
   Os que valiam a pena foram corrigidos (lista no fim).

## O que cada frente fez

### Treino (prioridade: Myo-Reps)
- `MyoFlow.tsx` + `lib/myo.ts`: um passo por vez (ativação → pausa de 15 s → "Mini 2 de 4 · Fiz 4"),
  "Fiz 3 / 2 / 1" quando não sai tudo, parada automática, resumo "15 + 4 + 4 + 3" com correção e "Como funciona".
- RIR junto com a última série (um toque a menos por exercício), micropausa sem −15/+15, "Corrigir" no Cluster
  no lugar do toque longo escondido, supersérie compacta, "Salvar treino" no fim da lista, resumo final mais limpo.
- **Treino A: 31 → 27 toques** (28 contando o check-in novo).
- Decisão: "Salvar treino" no fim da lista não pede confirmação (tudo já está feito).

### Motor: volta de afastamento (`retorno.ts`, [CARGA-RETORNO.md](../CARGA-RETORNO.md))
- Pausa percebida sozinha (mais de 2 semanas). Faixas de desconto do dono: até 2 sem 0%; 2–4 sem 5–10%;
  4–8 sem 15–20%; 8–16 sem 25–30%; 16–32 sem 35–40%. Rampa até a carga de antes em ≈ metade do tempo parado.
- Lesão na Jornada (parte do corpo, imobilização, liberação): desconto extra só nos exercícios que usam aquela parte.
- Modo retorno manual (2 a 8 semanas). Recorde nunca rebaixado: aparece como meta ("faltam 2 kg").
- `scripts/analisar-cargas.ts` + [ANALISE-CARGAS.md](../ANALISE-CARGAS.md): análise do backup real **no seu Mac**
  (só lê e imprime; nada sai da máquina).

### Carga inicial (`startLoad.ts`, [CARGA-INICIAL.md](../CARGA-INICIAL.md))
- Exercício novo ou trocado: estima a partir de exercícios do **mesmo movimento** feitos nos últimos 90 dias,
  com 1RM estimado, alvo RIR 2–3, fatores de segurança (proporção pessoal ×1; para baixo ×0,9; mesmo ×0,85;
  para cima ×0,7) e arredondado para baixo. Máquinas que dependem da marca levam "estimativa fraca".
- Biblioteca ganhou movimento, tipo e proporção (editáveis); a lista de troca mostra "Mesmo movimento" primeiro.

### Estado do dia (`dayState.ts`, [ESTADO-DO-DIA.md](../ESTADO-DO-DIA.md))
- "Como você está hoje?" antes do treino (só com histórico): sono, fome, cansaço, ressaca, cannabis, gripe, estresse,
  calor, dor muscular, dor/lesão (por parte do corpo), Body Battery manual e campo livre. "Estou bem" em um toque.
- Soma com teto de −15%; dias de risco não sugerem recorde; gripe vira treino leve.
- "A primeira série manda": se ela sair muito diferente do previsto, sugere a carga das próximas.
- `dayInsights.ts`: com amostra suficiente, aprende quanto cada item afeta **o seu** desempenho.
- Hoje reordenado: o próximo treino vem primeiro.

### Progresso e insights
- `Explain.tsx`: toque em qualquer número para ver o que é, como é calculado e o período.
- "Voltando · X% do recorde" em vez de "Estagnado" depois de pausa; gráficos com pausas, lesões e recorde;
  relatórios com os dias parado; cartão "O que afeta o seu treino".

### Dados e confiança
- Backup completo com fotos em ZIP (`fflate`, licença MIT), importação .json/.zip à prova de falhas
  (fotos só acrescentadas, numa transação), lembrete que diz o que está em risco (6 treinos ou 14 dias; "Agora não" 3 dias).
- Aviso quando o app é aberto pelo Safari em vez do ícone e confirmação ao exportar backup **sem treinos**
  (foi o que aconteceu com o backup que você mandou: 0 treinos).

### Visual + iOS/PWA
- Tokens de cor, canto e texto no `@theme` (`src/index.css`); `ui.tsx` com título de seção, lista agrupada e estado vazio.
- Tamanho do texto acompanha o iPhone (90–130%), com ajuste manual em Ajustes.
- Som do timer e tela acesa mais robustos; testes automáticos de **offline** e de **atualização que espera o fim do treino**.
- [IOS.md](../IOS.md): o que só dá para testar no iPhone.

## Revisão de QA: o que foi achado e o que foi feito

| Achado | Gravidade | Situação |
|---|---|---|
| Abrir um bloco concluído pulava de volta sozinho (também no app atual) | Alta | Corrigido + teste; mesma correção no PR #5 |
| Em dia ruim, a rampa de volta ainda sugeria subir e mostrava "faltam X kg" | Alta | Corrigido + 3 testes |
| Treino com 0 séries podia ser salvo e contava como treino | Média | Corrigido + teste: "Finalizar" oferece descartar |
| Exercício novo na Biblioteca vinha como "Abdômen" | Média | Corrigido: músculo adivinhado pelo nome até você escolher |
| "Trocar exercício" no treino sem "Criar novo" | Média | Corrigido |
| Aviso da volta dizia −16% e os exercícios −20%/−25% | Média | Texto explica o arredondamento para baixo por exercício |
| Resumo final com "▼ Caiu" vermelho depois de seguir a volta | Média | Agora "↺ Como planejado" |
| Sugestão continuava na tela depois das séries feitas | Baixa | Some depois da 1ª série |
| "Corrigir" em Cluster terminado reiniciava o descanso | Baixa | Corrigido (continua iniciando quando a correção encerra a série) |
| "+" do Myo com campo vazio pulava para 16 | Baixa | Preenche o número sugerido |
| VoiceOver: campos iguais em séries diferentes | Baixa | Nomes com série/rodada |
| "as 1 foto"; título "Frequência em 90 dias" quando cortado | Cosmético | Corrigido |
| RIR perguntado depois de o Myo parar por falha | Baixa | **Ficou de fora**: o RIR ali ainda informa a progressão; decidir com uso real |
| Isometria "Pular" marca feito sem tempo e sem descanso | Baixa | **Ficou de fora**: comportamento antigo, sem queixa; revisar se incomodar |

O QA confirmou: nenhum dado perdido; recarregar no meio do treino não perde nada; aviso de versão nova nunca
aparece no treino; backups antigos e ZIP importam; recordes nunca rebaixados; texto em 130% cabe.

## Checagens finais

`npm test` 187/187 · `npx tsc -b` ok · `npm run lint` 0 avisos · `npm run build` ok ·
`npm run e2e` 29/29 (Chromium; o CI roda também no WebKit) · `npm run capturas` ok (Treino A: 28 toques).
Capturas finais: [`depois/final/`](depois/final/); por frente: [`depois/`](depois/).

## O que ficou de fora e por quê

- **Análise do seu backup real**: você escolheu fazer no Mac. As faixas de desconto continuam as suas até lá.
- **Integração com o Garmin (Body Battery automático)**: exigiria serviço externo; ficou manual.
- **"Qualidade de código" como frente própria**: absorvida pelas outras (lint zerado e bloqueando desde a etapa 3).
- **Tag `v4.0.0`**: continua para você criar no GitHub (Releases), no commit `61acbe7`.

## Próximos passos sugeridos

1. Merge deste PR (ele inclui os PRs #1–#4 e a correção do #5; depois, fechar #1–#5 com um comentário).
2. No iPhone, depois de publicado: exportar um backup **pelo ícone da Tela de Início** e conferir que tem treinos.
3. Rodar a análise de cargas no Mac ([ANALISE-CARGAS.md](../ANALISE-CARGAS.md)) e ajustar as faixas, se for o caso.
4. Teste do som com música ([IOS.md](../IOS.md), teste 2).
5. Lançar como `v5.0.0`? Não: o formato dos dados não mudou e nada exige ação no iPhone → **`v4.1.0`**.
