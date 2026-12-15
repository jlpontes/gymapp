# GymApp

App pessoal (PWA) para registrar treinos de musculação com foco em progressão de carga:
Tradicional, Cluster Set, Supersérie Antagonista, Myo-Reps e Isometria.

- Dados 100% no aparelho (localStorage), com backup em JSON.
- Timer de descanso/micropausa com som, tela sempre acesa e atalho opcional do app Atalhos (`GymTimer`).
- Botão "Analisar com Claude" copia um resumo do treino para colar no Claude.

## Rodar

```bash
npm install
npm run dev     # desenvolvimento
npm test        # testes da lógica de progressão
npm run build   # gera dist/
```

Publicado automaticamente no GitHub Pages a cada push na `main`.

## Estrutura

- `src/types.ts` — modelo de dados
- `src/data/seed.ts` — fichas A/B/C iniciais
- `src/lib/progress.ts` — regras de progressão, carga sugerida, volume, 1RM
- `src/lib/flow.ts` — qual timer dispara depois de cada série
- `src/lib/coach.ts` — integração com o Claude (texto para colar; pronta para um provedor via API)
- `src/screens/*` — telas; `src/components/*` — peças de UI
