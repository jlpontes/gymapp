# GymApp

App pessoal (PWA para iPhone) para registrar treinos de musculação com foco em progressão de carga:
Tradicional, Cluster Set, Supersérie, Myo-Reps e Isometria.

- Dados 100% no aparelho (IndexedDB via Dexie), com backup em JSON e cópias internas automáticas.
- Timer de descanso/micropausa com som, tela sempre acesa e atalho opcional do app Atalhos (`GymTimer`).
- Biblioteca de exercícios, página de cada exercício, painel de progresso, corpo (peso, medidas, fotos) e jornada.
- Botão "Analisar com Claude" copia um resumo para colar no Claude.
- Botão "Analisar com o Coach" (opcional): manda o mesmo resumo para a API do Coach (projeto `gymcoach`) e mostra a análise. Só aconselha.

Licença: todos os direitos reservados (ver `LICENSE`). Exceção, de terceiros: a fonte de títulos e números
(recorte da **Archivo**, Omnibus-Type) é **SIL Open Font License 1.1**; o texto vai junto com o app em
`public/licencas/Archivo-OFL.txt` (detalhes em `src/assets/fonts/LEIA-ME.md`). Versões: abaixo de 1.0 enquanto o app está em refinamento; tags `v0.4.0` em diante e `CHANGELOG.md`.

## Documentação

- `CLAUDE.md` — regras e comandos para qualquer sessão futura
- `docs/ARQUITETURA.md` — camadas, fluxo de dados, como uma série vira registro
- `docs/DADOS.md` — modelo, versões, como migrar sem perder nada, formato do backup
- `docs/DECISOES.md` — decisões de produto, progressão e técnica, com o porquê
- `docs/COACH.md` — Coach (IA): como configurar, o que é enviado, erros e contrato com a API
- `CHANGELOG.md` — histórico de versões

## Rodar

```bash
npm install
npm run dev     # desenvolvimento
npm test        # testes (lógica, banco e domínio)
npm run build   # gera dist/
```

Publicado automaticamente no GitHub Pages a cada push na `main` (o workflow roda os testes antes).

## Estrutura

- `src/types.ts` — modelo de dados (`SCHEMA_VERSION`)
- `src/db/` — Dexie (`db.ts`), carga/gravação/quarentena/cópias (`repo.ts`), migrações (`migrate.ts`), fotos (`photos.ts`)
- `src/domain/` — biblioteca, músculos, sinais de progresso, recordes, painel, relatórios, descanso real
- `src/lib/progress.ts` — regras de progressão, carga sugerida, volume, 1RM
- `src/lib/flow.ts` — qual timer dispara depois de cada série
- `src/lib/coach.ts` — texto dos treinos para análise: copiar para o Claude ou enviar ao Coach (API `gymcoach`)
- `src/store.tsx` — estado (immer) e gravação por diferença
- `src/screens/*` — telas; `src/components/*` — peças de UI

## Regras que não podem quebrar

- Nunca perder dados: dados ilegíveis vão para quarentena, nunca são sobrescritos.
- Migrações de banco só acrescentam versões (`db.version(n)`); migrações de dados passam por `migrateData`.
- Antes de qualquer ação destrutiva o app guarda uma cópia interna (`checkpoint`).
