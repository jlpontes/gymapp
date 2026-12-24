# Arquitetura

O GymApp é um site estático (HTML + JS) que o iPhone instala como app (PWA).
Não há servidor: tudo roda no aparelho e os dados ficam no IndexedDB do Safari.

```
GitHub (main) ──push──► GitHub Actions: npm ci → testes → build ──► GitHub Pages
                                                                        │
iPhone (ícone na Tela de Início) ◄── service worker baixa e guarda ─────┘
   └─ IndexedDB "gymapp"  ← seus dados (só aqui)
```

## Camadas

| Camada | Onde | O que faz | Depende de |
|---|---|---|---|
| Modelo | `src/types.ts` | Tipos de tudo que é salvo; `SCHEMA_VERSION` | nada |
| Banco | `src/db/` | Dexie (`db.ts`), abrir/gravar/quarentena/cópias (`repo.ts`), migrações (`migrate.ts`), fotos (`photos.ts`) | modelo |
| Regras | `src/lib/progress.ts`, `flow.ts`, `upNext.ts`, `format.ts`, `coach.ts`, `timerPush.ts` | Progressão, volume, 1RM, qual timer vem depois, o "A seguir" da doca do descanso (`upNext.ts`, só leitura), textos; `coach.ts` também fala com a API do Coach (só leitura, `docs/COACH.md`); `timerPush.ts` decide quando agendar/cancelar o aviso do fim do descanso no Coach (`useTimerPush`, montado em `App.tsx`); `coachSaved.ts` guarda no aparelho a última análise do Coach de cada lugar (fora do backup) | modelo |
| Fatos do Coach | `src/domain/coachFacts.ts` | Contas exatas para o Coach (IA): pausa, frequência, volume, check-in, lesões, peso e a decisão do motor de carga com as ações permitidas por exercício (função pura; `coach.ts` a usa) | domínio |
| Análises novas do Coach | `src/domain/coachAnalyses.ts` | Textos das análises de exercício, semana/mês e corpo no formato de `gymcoach/docs/CONTRATO-TIPOS.md` (funções puras, montadas no toque; o mesmo texto para o Claude e para o Coach) | domínio |
| Domínio | `src/domain/` | Biblioteca, músculos, sinais (subiu/caiu), recordes e 1RM estimado (`records.ts`: `e1rm`, `exerciseRecords`, `recordsList`), painel, relatórios, descanso real, versões da ficha (`routine.ts`: guardar as fichas atuais em Versões); `volume.ts` = regra única de séries (`countSets`), volume por músculo e período, faixas, equilíbrio; `bodyMap.ts` = desenho do mapa do corpo (e onde a fita passa em cada medida); `body.ts` = peso e medidas; `composition.ts` = composição corporal estimada, avisos do corpo e fatos do corpo para o Coach; `dates.ts` = semanas e dias na hora local; `exerciseAnalysis.ts` = "Como está" do exercício, tendências, alvo do estagnado, fadiga, consistência e os fatos do exercício para o Coach (`exerciseFacts`); `effort.ts` = RIR/RPE e o cartão Esforço; `freeWorkout.ts` = treino fora da ficha (treino livre, exercício acrescentado, treino que já passou); `reports.ts` = relatórios Semana/Mês/Ano/Ficha com comparação justa, semanas na meta e sequência (frases em `reportText.ts`); `journey.ts` = Jornada (itens, marcos automáticos, grupos por mês ou ficha, antes e depois) | modelo, regras |
| Estado | `src/store.tsx` | Carrega, guarda o estado em memória, grava por diferença, timer | banco |
| Interface | `src/screens/`, `src/components/`, `App.tsx`, `nav.tsx` | Telas e peças | tudo acima |
| Dados iniciais | `src/data/seed.ts` | Fichas A/B/C padrão e incrementos por equipamento | modelo |

Regra: `lib/` e `domain/` são **funções puras** (recebem dados, devolvem dados) e têm testes.
As telas só exibem e chamam `update`.

## Fluxo de dados

1. **Abrir o app** — `StoreProvider` chama `loadAll()` (`src/db/repo.ts`):
   - banco vazio + `localStorage['gymapp:v1']` existe → migra os dados antigos e guarda uma cópia interna;
   - banco vazio e nada antigo → cria as fichas padrão;
   - banco com versão antiga → cópia interna, migra (`migrateData`) e regrava;
   - qualquer coisa ilegível → vai para a **quarentena** e aparece a tela de recuperação (`screens/Recovery.tsx`). Nada é sobrescrito.
2. **Usar** — toda mudança passa por `update(draft => …)`. O immer gera um estado novo sem
   alterar o anterior, então dá para comparar por referência.
3. **Gravar** — um efeito no store percebe o estado novo e chama `persistDiff(salvo, novo)`:
   só as chaves e os treinos que mudaram são gravados, numa transação. As gravações entram numa fila
   (uma de cada vez). Se falhar, aparece a faixa vermelha (`SaveErrorBanner`) com "tentar de novo".
4. **Ações destrutivas** (importar, restaurar, editar treino salvo, finalizar treino, excluir ou restaurar fichas, remover exercício da ficha) chamam
   `checkpoint()` ou `replaceAll()`, que guardam uma cópia interna antes (até 10).

### Onde cada coisa fica no IndexedDB

- `kv`: uma linha por chave do estado (`workouts`, `settings`, `active`, `timer`, `meta`, `library`, `body`, `events`, `routines`) + `schema`.
- `sessions`: um treino finalizado por linha.
- `snapshots`: cópias internas (JSON completo), máximo 10.
- `quarantine`: dados que não puderam ser lidos. Nunca apagados automaticamente.
- `photos`: fotos de progresso (JPEG comprimido). Fora do backup JSON.

## Como uma série vira registro

1. **Começar treino** (`Home`) → `buildSession(ficha, histórico)` (`lib/progress.ts`) cria uma `Session` em `state.active`.
   Para cada exercício, `buildLog` copia a prescrição (`def`), cria as séries vazias e preenche a carga da última vez.
   Se a última vez bateu a meta (`metGoal`), grava `suggestUp` = carga + incremento. A carga **não sobe sozinha**.
2. **Tocar na série** (`components/ExerciseCard.tsx`, `useExerciseActions`):
   - Tradicional: usa as reps digitadas ou as da última vez; se não houver nenhuma, foca o campo em vez de inventar.
     Marca `done`, grava `doneAt` (horário) e dispara o timer de `lib/flow.ts`.
   - Cluster: cada toque marca um minibloco (`blocks[i]`); micropausa entre miniblocos, descanso no fim.
     Segurar registra um minibloco parcial (`blockReps`, ex: 3+3+1) e encerra a série.
   - Myo-Reps: `sets[0]` é a ativação, as demais são as minis; "Encerrar" marca `myoEnded`.
   - Isometria: o timer de trabalho roda e, ao acabar, marca a série (`TimerState.pending`).
   - Supersérie: o descanso só começa depois do último exercício da rodada.
3. **RIR** aparece só depois da última série; **sugestão "Subir para X kg?"** só aplica com toque (`suggestApplied`).
4. **Finalizar** (`ActiveWorkout.finish`) → grava `finishedAt`, move `active` para `sessions`, limpa o timer
   e guarda uma cópia interna. O `FinishSummary` compara com a última vez (`domain/signals.ts`).
5. **Recarregar no meio do treino** é seguro: `active` e `timer` são gravados a cada toque e o timer
   guarda o horário de término (`endAt`), não um contador.

## Sugestão de carga

Tudo passa por `suggestLoad(def, ctx)` em `src/domain/suggest.ts`, chamada por `buildLog`/`buildSession`
(`src/domain/session.ts`) ao começar o treino ou trocar um exercício:

1. com histórico e treino em dia → regra de progressão (meta batida → +incremento);
2. com histórico mas voltando de pausa ou lesão → `retorno.ts` (desconto + rampa; partes do corpo em `bodyParts.ts`);
3. sem histórico → `startLoad.ts` (proporção com exercícios do mesmo movimento; perfil em `library.ts`);
4. por cima de tudo, se houve check-in → `dayState.ts` (pesos aprendidos em `dayInsights.ts`).

O resultado vai em `ExerciseLog.suggestion` e aparece no `SuggestionChip` como botão. `breaks.ts` detecta pausas
(também usado pelo Progresso). O recorde vem de `exercisePR` e nunca é alterado.

**Explicação** (`src/domain/progressionExplain.ts`, 22/12/2026): só põe em palavras o que o motor já decidiu.
`nextLoad`/`previewWorkout` chamam o próprio `buildLog` (a carga mostrada é sempre a do treino) e `goalGap` diz o que
faltou para a meta com a mesma regra de `metGoal`. Usado na prévia do Hoje (`WorkoutPreview`) e no "Próxima vez" do
`FinishSummary`. Os testes travam as cargas do motor nas 12 semanas de exemplo e `goalGap(log).met === metGoal(log)`.

## Testes

| Tipo | Onde | Cobre |
|---|---|---|
| Unidade | `src/**/*.test.ts` (vitest + fake-indexeddb) | progressão, sinais, painel, banco, migrações |
| Backups antigos | `src/db/backups.test.ts` + `src/db/fixtures/` | todo backup já exportado continua importando |
| Ponta a ponta | `e2e/*.e2e.ts` (Playwright, 440×956) | treino real, recarregar, importar, migrar do localStorage |

## Atualização do app

`vite-plugin-pwa` com `registerType: 'prompt'`: o iPhone baixa a versão nova em segundo plano
(verifica a cada hora) e mostra "Nova versão disponível" **só fora do treino**. Nada é recarregado sem toque.
