# Dados

Os dados vivem **só no iPhone**, no IndexedDB do app instalado (banco `gymapp`).
O Safari e o ícone da Tela de Início guardam dados separados. Apagar o ícone apaga os dados.
A única cópia fora do aparelho é o **backup JSON** que você exporta (Ajustes › Backup).

## Modelo (resumo de `src/types.ts`)

```
AppState
├─ version          número do formato (SCHEMA_VERSION)
├─ workouts[]       fichas: Workout → blocks[] → exercises[] (Exercise = prescrição)
├─ sessions[]       treinos finalizados: Session → blocks[] (BlockLog) → exercises[] (ExerciseLog) → sets[] (SetLog)
├─ active           treino em andamento (Session) ou null
├─ timer            timer rodando (endAt, total, tipo) ou null
├─ settings         som, atalho GymTimer, meta semanal, colar do Saúde, altura, sexo, meta de peso
├─ meta             último backup, nome/início da ficha atual, relatórios dispensados
├─ library[]        biblioteca de exercícios (id estável, músculo, secundários, por lado)
├─ body[]           peso, medidas e % de gordura (um registro por dia, normalmente)
├─ events[]         marcos da Jornada
└─ routines[]       versões antigas das fichas (mesociclos)
```

Pontos importantes:
- `ExerciseLog.def` é uma **cópia** da prescrição no dia. Mudar a ficha depois não altera o histórico.
- `ExerciseLog.exerciseId` liga o registro à biblioteca. Renomear um exercício muda as fichas, não o histórico.
- `SetLog.load` em halteres é a carga **de um halter**; o volume conta em dobro.
- `SetLog.doneAt` é o horário da série (para medir descanso real).
- Cluster: `blocks[]` (miniblocos feitos) e `blockReps[]` (reps reais quando diferem, ex: 3+3+1).
- Myo-Reps: `sets[0]` é a ativação.

## Versões do formato

| Formato (`version`) | Versões do app (os exemplos em `fixtures/` usam o nome antigo: `app-v4` = 0.4) | O que mudou | Passo de migração |
|---|---|---|---|
| 1 | 0.1, 0.2, 0.2.1 (antes v1, v2, v2.1) | `localStorage['gymapp:v1']`; `ExerciseLog.bumped` (carga já subida) | — |
| 2 | P0, 0.3 (antes v3) | IndexedDB; `bumped` → `suggestApplied`; bloco `meta` | `v1toV2` |
| 3 | 0.4.0 em diante (antes v4) | biblioteca, corpo, jornada, versões de fichas | `v2toV3` (monta a biblioteca a partir de fichas e histórico) |

Exemplos do formato 3: `backup-formato3-app-v4.json` (0.4.0) e `backup-formato3-app-v0.4.2.json` (0.4.2, com 3 meses de peso e medidas).

Versões do **banco** (Dexie, em `src/db/db.ts`), diferentes do formato acima:
- `version(1)`: `kv`, `sessions`, `snapshots`, `quarantine`
- `version(2)`: `photos`

## Como migrar sem perder nada (checklist)

Quando um campo novo for obrigatório, mudar de significado ou de lugar:

1. Suba `SCHEMA_VERSION` em `src/types.ts` (ex: 3 → 4).
2. Em `src/db/migrate.ts`, crie `v3toV4(s)` e chame em `migrateData`: `if (version < 4) state = v3toV4(state)`.
   O passo deve ser **tolerante**: dados incompletos ganham valores padrão; nunca descarte registros.
3. Se precisar de tabela ou índice novo, acrescente `this.version(3).stores({...})` em `src/db/db.ts`.
   **Nunca edite** `version(1)` ou `version(2)`.
4. Ajuste `validateState` se houver algo novo que precise existir.
5. Teste: exporte um backup pela versão **anterior** do app (ou gere com o código daquele commit) e salve como
   `src/db/fixtures/backup-formatoN-app-vX.json`; acrescente o hash SHA-256 em `CONGELADOS` (`src/db/backups.test.ts`).
   O teste roda todos os exemplos: migração sem perder treinos, séries e treino em andamento; mesclar; abrir do
   armazenamento antigo. Ele falha se faltar exemplo de algum formato ou se um exemplo for editado.
6. Não remova a cópia interna que `loadAll` faz antes de migrar.

Campos **opcionais** novos (ex: `note?: string`) não precisam de versão nova: dados antigos continuam válidos.

O que acontece no aparelho quando a versão nova abre:
`loadAll` lê o banco → vê `schema` menor → guarda a cópia "Antes de atualizar os dados para a versão N"
→ migra → regrava. Se a migração falhar, os dados vão para a quarentena e **nada é sobrescrito**.

## Formato do backup

Arquivo `gymapp-backup-AAAA-MM-DD.json`: o `AppState` inteiro, com `timer: null`, mais:

```json
{ "version": 3, "format": "gymapp-backup", "exportedAt": "2026-12-15T20:00:00.000Z", "workouts": [...], "sessions": [...], ... }
```

- Backups do formato 1 não têm `format` e podem não ter `version` (tratado como 1).
- Ao importar: `readBackup` → `migrateData` (qualquer formato conhecido vira o atual) → prévia
  (treinos do arquivo × do iPhone) → **Mesclar** (só acrescenta treinos, fichas e registros com id novo)
  ou **Substituir** (mantém o treino em andamento). As duas fazem cópia interna antes.
- Um backup de formato **mais novo** que o app é recusado com aviso para atualizar o app.
- **Fotos não entram** no JSON. O **backup completo (com fotos)** é um ZIP com o mesmo `backup.json`
  (importa sozinho), `fotos/manifesto.json` (`format` "gymapp-fotos", `version` 1: id, data, pose, tamanho) e as fotos.
  Importar um ZIP só **acrescenta** fotos (por id; nunca apaga nem substitui) numa transação, antes dos dados.
- `meta.lastBackupAt` quer dizer "tudo até esta data está num backup". Ao importar, passa a ser a data do arquivo
  quando tudo o que o iPhone tinha até ela está no arquivo. `meta.lastPhotoBackupAt` é o mesmo para as fotos.
- Campos opcionais acrescentados em dezembro de 2026 (formato continua 3): `Session.checkin`, `ExerciseLog.suggestion`,
  `TimelineEvent.kind/bodyPart/immobilized/clearedAt`, `LibraryExercise.pattern/ratio/compound`,
  `Meta.returnPlan`, `Meta.lastPhotoBackupAt`.
- Campos opcionais da 0.5 (formato continua 3), corpo:
  `BodyEntry.neck/shoulders/forearm/calf` (cm), `BodyEntry.bodyFat` (% medido) e `BodyEntry.bodyFatMethod`
  (`bioimpedance` | `caliper` | `dexa` | `other`; ausente = `other`); `Settings.heightCm`, `Settings.sex` (`m` | `f`) e
  `Settings.bodyGoal` (`{ kind: gain | maintain | lose, ratePct, targetWeight?, since }`). O exemplo
  `backup-formato3-app-v0.4.2.json` (fictício, exportado com o código da 0.4.2) tem o corpo variado; o teste confere que
  `body` sobrevive à importação e que um backup com os campos novos volta igual (JSON, banco e Mesclar).
  `validateState` não valida o corpo por dentro (um registro estranho não pode mandar tudo para a quarentena): as contas de
  `src/domain/body.ts` ignoram valores inválidos. Ao **Mesclar**, registros do corpo com id novo entram e `settings`
  (altura, sexo, meta) fica o do iPhone; ao **Substituir**, vem do arquivo.
- Composição corporal (0.5): a % de gordura estimada pela fita, massa magra, FFMI, cintura ÷ altura e os avisos de
  "O que mudou" são **calculados** a cada vez (`src/domain/composition.ts`) e nunca guardados: não existe método
  `navy` em `bodyFatMethod`. Nenhum campo novo.
- Fotos: a **data** de uma foto pode ser escolhida ao adicionar e corrigida depois (`setPhotoDate` em `src/db/photos.ts`).
  É o mesmo campo `date` de sempre, que já vai no `fotos/manifesto.json` do backup completo; o teste confere que uma
  foto com a data corrigida volta igual pelo ZIP. Formato dos dados e do manifesto continuam iguais.
- Modelos e rotinas (0.5) **não acrescentam campo nenhum**: duplicar uma ficha, copiar um exercício ou trazer um treino
  de uma versão antiga cria `Workout`/`Block` comuns com **id novo** (ficha e bloco), mas os exercícios mantêm o **id da
  biblioteca**, então o histórico, os recordes e as sugestões continuam valendo (contas em `src/domain/routine.ts`).
  A mescla de backup não muda: as cópias têm id próprio.
- Relatórios, sequência de semanas na meta e Jornada (0.5) **não acrescentam campo nenhum**: tudo é calculado na hora a
  partir de `sessions`, `body`, `events`, `routines` e das fotos. Os marcos automáticos não são gravados. A imagem do
  relatório é gerada no aparelho e não fica guardada. O único dado continua sendo `meta.dismissedReports`.
- Treino fora da ficha (24/12/2026, formato continua 3): o treino livre é uma `Session` comum com `workoutId: "livre"`.
  Campo opcional novo: `BlockLog.extra` (exercício do treino livre ou acrescentado na hora). O aquecimento do mesmo
  exercício é um bloco à parte com `warmup` e `extra`. Contas em `src/domain/freeWorkout.ts`. O rascunho do "Registrar
  treino que já fiz" fica só no aparelho (`localStorage` `gymapp:treino-passado`) e some ao salvar.
- O tamanho do texto escolhido em Ajustes fica só no aparelho (`localStorage` `gymapp:text-size`), fora do backup.
- "Aviso com o app fechado" (Ajustes › Timer): a inscrição de push do iPhone e se a última tentativa falhou ficam só no
  aparelho (`localStorage` `gymapp:aviso-fechado`), fora do estado e do backup. O formato dos dados não muda.
- Endereço e token do Coach (IA) ficam só no aparelho (`localStorage` `gymapp:coach`), fora do estado e do backup
  (JSON e ZIP): o formato dos dados não muda e o token nunca vai parar num arquivo. Ver `docs/COACH.md`.

## Cópias internas e quarentena

- Cópias completas no próprio iPhone (Ajustes › Cópias automáticas): as 10 mais novas e, de cada um dos últimos
  7 dias, a primeira do dia (`snapshotsToDelete` em `src/db/repo.ts`; no máximo 17). Uma sequência de erros num dia
  não empurra para fora a cópia de como os dados estavam antes. Servem para desfazer erros,
  não substituem o backup: se o app for apagado, elas vão junto.
- Quarentena: dados ilegíveis guardados exatamente como estavam. A tela de recuperação permite salvar
  esse arquivo, restaurar de um backup ou começar do zero (a quarentena continua guardada).
