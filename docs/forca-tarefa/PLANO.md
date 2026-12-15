# Plano da força-tarefa

Branch de integração: `claude/forca-tarefa` (sai da etapa 5, PR #4). Cada agente trabalha numa worktree própria
e numa branch `forca/<frente>`. Regra: **só mexe nos arquivos da sua frente**. Se precisar de outro arquivo,
cria um componente ou função nova no seu território e o líder faz o encaixe na integração.

## Fundação (feita pelo líder antes dos agentes)

- `src/types.ts`: campos **opcionais** novos (não exigem versão nova, ver `docs/DADOS.md`):
  `LibraryExercise.pattern/ratio/compound`, `ExerciseLog.suggestion` (`LoadSuggestion`), `Session.checkin` (`DayCheckIn`),
  `TimelineEvent.kind/bodyPart/immobilized/clearedAt`, `Meta.returnPlan`.
- Motor de sugestão com pontos de encaixe: `src/domain/suggest.ts` (compõe), `startLoad.ts` e `dayState.ts` (vazios),
  `breaks.ts` (afastamentos). `buildLog`/`buildSession` mudaram para `src/domain/session.ts` e recebem um `SuggestContext`.
- `src/components/SuggestionChip.tsx`: botão da sugestão com o porquê.
- `npm run capturas`: 12 semanas de exemplo + capturas de todas as telas + contagem de toques do Treino A.
- `E2E_PORT` no Playwright, para os agentes rodarem e2e ao mesmo tempo.

## Frentes e arquivos

| Frente | Diagnóstico | Pode mexer em |
|---|---|---|
| **Treino** (Myo guiado, menos toques) | 1, 9, 10, 11, 17, 18 | `components/ExerciseCard.tsx`, `SupersetCard.tsx`, `TimerBar.tsx`, `FinishSummary.tsx`, `exerciseActions.ts`, `screens/ActiveWorkout.tsx`, `lib/flow.ts`, novos `components/Myo*.tsx` e `lib/myo.ts`, `e2e/treino.e2e.ts`, `e2e/capturas/` |
| **Motor + volta de afastamento** | 2, 8, 12 | `domain/suggest.ts`, `domain/breaks.ts`, novo `domain/retorno.ts`, `components/SuggestionChip.tsx`, `components/TimelinePanel.tsx`, novo `components/ReturnBanner.tsx`, novo `scripts/analisar-cargas.ts`, `docs/CARGA-RETORNO.md`, `docs/ANALISE-CARGAS.md` |
| **Carga inicial** (exercício novo) | 3 | `domain/startLoad.ts`, `domain/library.ts`, `components/LibraryPanel.tsx`, `components/LibraryPicker.tsx`, `docs/CARGA-INICIAL.md` |
| **Estado do dia** (check-in) | 4, 14 | `domain/dayState.ts`, `screens/Home.tsx`, novos `components/CheckIn*.tsx`, `components/FirstSetHint.tsx`, `domain/dayInsights.ts`, `components/DayInsightsCard.tsx`, `docs/ESTADO-DO-DIA.md` |
| **Progresso e insights** | 5, 6, 7, 13 | `screens/Progress.tsx`, `screens/ExerciseDetail.tsx`, `components/ReportCard.tsx`, `TrendChart.tsx`, `LineChart.tsx`, `Bars.tsx`, `SignalChip.tsx`, `domain/analytics.ts`, `domain/signals.ts`, `domain/trend.ts`, novo `components/Explain.tsx` |
| **Dados e confiança** | 15 | `lib/backup.ts`, `components/BackupCard.tsx`, `Banners.tsx`, `Photos.tsx`, `db/photos.ts`, `db/repo.ts`, `screens/Settings.tsx`, `db/*.test.ts`, `e2e/dados.e2e.ts`, `package.json` (só dependência nova) |
| **Visual + iOS/PWA** | 16, 19, 20 | `index.css`, `components/ui.tsx`, `icons.tsx`, `PageHeader.tsx`, `BodyPanel.tsx`, `App.tsx`, `screens/History.tsx`, `Routine.tsx`, `Workouts.tsx`, `Recovery.tsx`, `index.html`, `vite.config.ts`, `lib/device.ts`, `lib/useAppUpdate.ts`, `e2e/acessibilidade.e2e.ts`, novo `e2e/pwa.e2e.ts` |

Arquivos do líder (ninguém mais mexe): `src/types.ts`, `CHANGELOG.md`, `CLAUDE.md`, `docs/DECISOES.md`, `docs/DADOS.md`,
`docs/ARQUITETURA.md`, `src/db/migrate.ts`, `src/db/db.ts`, `src/store.tsx`. Precisa mudar? Descreva no resumo final.

Encaixes que o líder faz na integração: `ReturnBanner` e o check-in no Hoje, `DayInsightsCard` no Progresso,
`FirstSetHint` no cartão do exercício.

## Ordem de junção prevista

Motor + volta → Carga inicial → Estado do dia → Dados → Progresso → Treino → Visual
(do domínio para a interface; o Visual por último porque mexe em `ui.tsx`, usado por todos).
