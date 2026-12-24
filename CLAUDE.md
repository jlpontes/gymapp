# GymApp — instruções para sessões do Claude

App pessoal de musculação (PWA) de um único usuário, o dono do repositório (`jlpontes`).
Ele **não programa**: você toma as decisões técnicas, explica tudo em **português simples**
e pede confirmação antes de qualquer coisa que não dê para desfazer.

- Aparelho: só iPhone 17 Pro Max, app instalado na Tela de Início a partir de https://jlpontes.github.io/gymapp/
- Rotina: musculação 3x por semana, fichas A/B/C. Relógio Garmin Vivoactive 5 (vibra pelo atalho `GymTimer`).
- Dados: **só no iPhone** (IndexedDB). Não existe servidor nem cópia na nuvem além do backup JSON que ele exporta.

## Regras invioláveis

1. **Commits só no nome dele**: `jlpontes <139810072+jlpontes@users.noreply.github.com>`.
   Sem `Co-Authored-By`, sem linhas de sessão, sem menção ao Claude na mensagem do commit.
   Configure antes do primeiro commit:
   `git config user.name jlpontes && git config user.email 139810072+jlpontes@users.noreply.github.com`
2. **Nunca perder dados.** Qualquer mudança no formato dos dados exige, juntos:
   - subir `SCHEMA_VERSION` em `src/types.ts`;
   - um passo novo em `src/db/migrate.ts` (`vNtoVN+1`), encadeado em `migrateData`;
   - se mudar tabelas/índices, um `db.version(n)` **novo** em `src/db/db.ts` (nunca editar versões antigas);
   - um backup de exemplo novo em `src/db/fixtures/` (`backup-formatoN-app-vX.json`, exportado pela versão anterior)
     e o hash dele em `src/db/backups.test.ts`. Os exemplos antigos **nunca** são editados: o teste confere o hash;
   - cópia interna antes de migrar (já feita por `loadAll`; não remova).
   Detalhes em `docs/DADOS.md`.
3. **Pergunte antes de**: tornar o repositório privado, trocar hospedagem ou endereço do app
   (muda a origem e os dados do iPhone ficam para trás sem backup), apagar branches,
   reescrever histórico (`force push`, `rebase` de algo publicado), adicionar qualquer serviço externo.
4. **Trabalhe em branch e abra PR.** Ele aprova e faz o merge. Cada push na `main` publica o app.
5. **Sem IA por enfeite.** "Analisar com Claude" só copia texto para colar (`src/lib/coach.ts`).
   A única API chamada é a do Coach (IA), pedida por ele em 17/12/2026 (`docs/COACH.md`): só com toque no botão,
   só se configurada, nunca durante o treino, e a resposta nunca muda dados. Não chame outra API, a menos que ele peça.
   **Exceção aprovada por ele em 21/12/2026:** o "Aviso com o app fechado" (Ajustes › Timer, desligado por padrão)
   agenda e cancela no mesmo Worker do Coach o aviso do fim do descanso **durante o treino** (`/v1/timer`,
   `src/lib/timerPush.ts`), e a notificação é entregue pelo serviço de push da Apple. Só se ele ligar a opção e o Coach
   estiver configurado; vai só o horário do fim (nada do treino); "dispara e esquece" (tempo-limite de 5 s, nada espera
   a rede, nenhum erro aparece no treino). Detalhes em `docs/COACH.md` e `docs/IOS.md`.
6. **Antes de dizer que terminou**, rode e mostre o resultado de:
   `npm test`, `npx tsc -b`, `npm run lint`, `npm run build` e `npm run e2e`.

## Comandos

```bash
npm ci            # instala exatamente o que está no package-lock
npm run dev       # servidor local
npm test          # testes de lógica, banco e domínio (vitest + fake-indexeddb)
npx tsc -b        # checagem de tipos
npm run lint      # oxlint
npm run build     # tsc + vite build -> dist/
npm run e2e       # ponta a ponta no build (Playwright, iPhone 440×956); rode depois do build
E2E_WEBKIT=1 npm run e2e   # também no WebKit (motor do Safari), se estiver instalado
npm run capturas  # depois do build: capturas de todas as telas com 12 semanas de exemplo + toques do Treino A
E2E_PORT=4201 npm run e2e  # outra porta, para rodar em paralelo
```

CI (`.github/workflows/ci.yml`): lint, tipos, testes, build e e2e (Chromium + WebKit) em todo PR
e antes de cada publicação. Se algo falhar, o `deploy.yml` não publica.

## Versões

- O app ainda está em refinamento: versões abaixo de 1.0, no formato `v0.MENOR.CORREÇÃO`, com tag git na `main`
  (`v0.4.0` = `61acbe7`, `v0.4.1` = `37e416b`, `v0.4.2` = `4ff1eaa`, `v0.5.0` = `2867ee6`; até 18/12/2026 elas se chamavam `v4.0.0` e `v4.1.0`).
  MENOR: muda o formato dos dados ou algo que exige ação dele no iPhone; CORREÇÃO: recurso novo ou conserto.
  A `v1.0.0` só sai quando ele disser que o app está pronto.
- Os backups de exemplo em `src/db/fixtures/` mantêm o nome antigo (`...-app-v4.json`): nunca renomeie (o teste confere o hash).
- Para lançar (só depois do merge e com o ok dele): atualizar `version` no `package.json`, mover os itens de
  "Não lançado" no `CHANGELOG.md` para a versão nova, e criar a tag anotada no commit da `main` que foi publicado.
- Licença: todos os direitos reservados (`LICENSE`). Não acrescente dependência com licença que obrigue a abrir o código.

## Convenções

- Stack: Vite 8, React 19, TypeScript 7, Tailwind 4, vite-plugin-pwa (`registerType: 'prompt'`), Dexie 4, immer, vitest, oxlint.
- Camadas (ver `docs/ARQUITETURA.md`): `types.ts` → `db/` → `domain/` e `lib/` (funções puras) → `store.tsx` → `screens/` e `components/`.
  Regra de negócio vai em `lib/` ou `domain/`, com teste; telas não calculam progressão.
- Estado muda só via `update(draft => ...)` do store (immer). A gravação é automática e por diferença.
- Antes de qualquer ação destrutiva para o usuário, chame `checkpoint('motivo')`.
- Textos da interface e comentários em português. Nomes de código em inglês.
- Alvos de toque com no mínimo 44 pt (`min-h-11`/`h-11`/`h-12`). O app é escuro e usado com uma mão, no meio da série.
  `e2e/acessibilidade.e2e.ts` mede todas as telas (axe WCAG 2.2 AA + alvos ≥ 44 pt) e bloqueia o CI.
  Exceção justificada: marque com `data-small-target-ok` (hoje só o calendário de 12 semanas, escondido do VoiceOver).
- VoiceOver: botão só com ícone precisa de `aria-label`; o nome deve começar pelo texto visível; estado com
  `aria-pressed`/`role="switch"`; ícones e emojis decorativos com `aria-hidden`. Para ver o relatório sem falhar:
  `A11Y_REPORT=1 npx playwright test e2e/acessibilidade.e2e.ts`.
- Cores, cantos e tamanhos de texto vêm dos tokens do `@theme` em `src/index.css` (`bg-surface`, `text-muted`,
  `accent`, `warning`, `danger`, `rounded-card`, `text-caption`…). Use os tokens, não cores do Tailwind direto.
  Os tamanhos de texto acompanham o Dynamic Type (`--font-scale`, 90–130%); larguras e alturas não.
- Sugestão de carga: só em `src/domain/suggest.ts` (compõe `retorno.ts`, `startLoad.ts` e `dayState.ts`).
  Nunca aplica sozinha e nunca rebaixa recorde. Regras em `docs/CARGA-RETORNO.md`, `docs/CARGA-INICIAL.md`, `docs/ESTADO-DO-DIA.md`.
- Testes de ponta a ponta que dependem de datas devem fixar o relógio (`page.clock.install`): o motor de volta
  de pausa muda as sugestões conforme os dias passam.
- Nunca chame `Date.now()` durante o render: use `useNow()` (`src/lib/useNow.ts`).
- Arquivos de componente exportam só componentes (lint `only-export-components`); hooks e funções vão para `lib/` ou `domain/`.
- Reordenar listas: `SortableList` (`src/components/Sortable.tsx`) + `moveItem` (`src/lib/reorder.ts`).
- O treino em andamento nunca pode ser interrompido: avisos de atualização só aparecem fora do treino.
- Regras de progressão e decisões do dono estão em `docs/DECISOES.md`: não mude sem ele pedir.
- Registre mudanças visíveis em `CHANGELOG.md`.
