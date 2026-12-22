# Análise do exercício: como o app lê a sua evolução

Pergunta que a tela do exercício responde: **"como vai este exercício?"**. Tudo é conta do app, feita quando você
abre a tela (nada roda durante o treino), e **nada muda carga, sugestão, selo ou recorde**: só explica.

Código: `src/domain/exerciseAnalysis.ts` (análise), `src/domain/effort.ts` (RIR e RPE). Testes ao lado
(`*.test.ts`). Usa o que já existia: 1RM estimado do índice de `signals.ts` (Epley, `lib/progress.ts`), volume de
`records.ts` (`logVolume`, halter em dobro com `volumeOf`), estagnado e "voltando" de `progressState`.

## Como está (uma frase, nesta prioridade)

1. **Voltando**: depois de 14+ dias sem o exercício ou de uma lesão, até igualar o recorde ou por 8 treinos.
   "Voltando de afastamento: já recuperou 92% do recorde em 3 treinos."
2. **Estagnado**: 4 ou mais treinos seguidos sem superar o melhor 1RM estimado desde a última volta (regra de sempre).
3. **Tendência do 1RM estimado**: inclinação de **Theil–Sen** (mediana das inclinações entre todos os pares de
   treinos) do melhor 1RM de cada treino, nas **últimas 8 sessões desde a última volta**, em **% por mês**
   (÷ mediana do período). Theil–Sen quase não se mexe com um dia ruim isolado.
   - **Subindo**: +1% por mês ou mais · **Caindo**: −1% ou menos · **Estável**: entre os dois.
   - Precisa de **4 sessões cobrindo 21 dias**; antes disso: "Com mais 2 treinos o app mostra a sua tendência."
4. **Sem carga** (isometria, peso do corpo sem lastro): mostra a frequência e a prescrição.

O 1RM estimado varia alguns por cento de um dia para o outro (Grgic e outros, *Sports Medicine – Open* 2020),
por isso menos de 1% por mês conta como estável.

A **tendência do volume** (carga × reps de todas as séries de cada treino; halter em dobro) usa a mesma conta.
O volume também sobe só por fazer mais séries: é informação, não meta.

## Alvo para sair do estagnado

Só quando estagnado. Sai das regras de hoje, sem regra nova:
- **A meta da ficha na carga atual** (ex.: "3×10 com 50 kg"; Cluster: todos os miniblocos com RIR ≥ mínimo;
  Myo-Reps: 15 + 4×4). É a meta de `metGoal`: batendo ela, o motor de carga (`suggest.ts`) sugere +incremento.
- **A menor série nessa carga que supera a melhor marca** desde a volta (pela mesma fórmula de Epley). Isso zera
  "sessões sem melhorar". Se passaria de 30 reps, não aparece.

A carga é a sugerida pelo motor para o próximo treino; sem sugestão, a maior do último treino.

## Sinal de fadiga (reps caindo com RIR baixo)

Só quando o RIR do último treino foi **0 ou 1** (com reps sobrando, cair reps é escolha, não fadiga):
- **Dentro do treino**: com a mesma carga em todas as séries, a última teve **25% menos reps** que a 1ª. Com 3 ou mais
  treinos anteriores comparáveis, precisa passar **o seu normal** (mediana) em 10 pontos, e no mínimo 20%.
  Cluster: reps dos miniblocos feitos. Myo-Reps e isometria: não se aplica.
- **Entre treinos**: na mesma carga, o **total de reps caiu 3 treinos seguidos** (sem pausa de 14+ dias no meio).

## Consistência

Treinos com o exercício nas últimas 4 semanas ÷ 4; intervalo típico (mediana dos dias entre os últimos 9 treinos);
séries marcadas ÷ séries da ficha nos últimos 6 treinos (Myo: ativação + minis). Aquecimento não conta, a não ser
que o exercício só apareça no aquecimento (Wall Sit). Vale para isometria e peso do corpo.

## Esforço (RIR e RPE)

- O RIR continua **um só, depois da última série** (decisão sua). Valores 0, 1, 2 e 3 (= "3+").
- **RPE = 10 − RIR**: 0 → 10, 1 → 9, 2 → 8, 3+ → ≤ 7. Nada novo é guardado: o RPE é só outro jeito de mostrar.
- O cartão mostra os **últimos 8 treinos** (placa mais alta = mais perto do limite; sem RIR = traço), a **média** dos
  4 últimos com RIR (3+ conta como 3), quantas vezes deu cada RIR, **treinos seguidos com RIR 0** (2 ou mais; pausa de
  14+ dias recomeça) e se, **com a mesma carga** em 3+ treinos seguidos, o RIR subiu (mais fácil) ou desceu (mais difícil).
- RIR é palpite: em média as pessoas acham que sobra cerca de 1 rep a menos do que sobra (Halperin e outros,
  *Sports Medicine* 2022). Por isso nada disso muda carga.

## Seletor de RIR no treino

"Sobrou quantas reps?" com **0 · 1 · 2 · 3+** (todos escritos do mesmo jeito). Quando o toque conclui a última série,
os botões ficam com 56 pt e o quadro fica na cor de ação. "antes: RIR 1 com 24 kg" mostra a carga junto. No VoiceOver
cada botão diz o número e depois o significado ("1, sobrava 1 rep, RPE 9"). O fluxo não mudou: o mesmo toque conclui
a série e anota o RIR.

## Para o Coach

`exerciseFacts(estado, exerciseId, agora)` devolve os fatos do exercício e `exerciseFactLines` escreve as linhas
`- ...` no formato do contrato `tipo: "exercicio"` (`gymcoach/docs/CONTRATO-TIPOS.md`): Exercício, Registros,
Recorde, 1RM estimado (último, ~4 e ~12 semanas antes), Sessões sem superar e, depois, as linhas da análise
(Como está, volume, alvo, fadiga, RIR, frequência). A linha 1, pausa/lesão, a linha `permitido` (`exerciseFact` de
`coachFacts.ts`) e o histórico ficam com a frente do Coach. O botão do Coach na tela do exercício ainda não existe.
