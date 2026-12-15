# Histórico de versões

Formato: o que mudou para quem usa. "Formato dos dados" indica quando houve migração.

## [Não lançado]

- Documentação para manutenção: `CLAUDE.md`, `docs/ARQUITETURA.md`, `docs/DADOS.md`, `docs/DECISOES.md` e este histórico.
- Rede de segurança: checagens (lint, tipos, testes, build, ponta a ponta) em todo PR e antes de cada publicação.
- Backups reais das versões v1, v2, v3 e v4 guardados como exemplo; um teste garante que sempre importam.
- Licença "Todos os direitos reservados" (`LICENSE`) e versões com tags a partir de `v4.0.0`. Hospedagem mantida: repositório público + GitHub Pages.
- Arrastar para reordenar fichas e exercícios (alça ☰), no lugar dos botões ↑↓. Com VoiceOver: "Mover para cima/baixo".
- Acessibilidade: textos cinza mais legíveis (contraste AA), todos os botões com pelo menos 44 pt (−/+ da carga, abas internas,
  RIR, "Subir para X kg?", fechar), VoiceOver anuncia início e fim do descanso, estado dos miniblocos e interruptores,
  e lê o calendário como resumo. Letras de 10–11 px aumentaram.
- Desempenho: histórico por exercício montado uma vez (Jornada, Painel e relatórios mais leves com anos de dados);
  só o cronômetro redesenha a cada segundo durante o treino.
- Lint sem avisos; qualquer aviso novo bloqueia a publicação.
- Testes de ponta a ponta no iPhone simulado: treino completo (Cluster parcial, supersérie, Myo-Reps), recarregar no meio, importar backups e migrar dados antigos.

## v4.0.0 — 15/12/2026 (`ddb354e`, README em `61acbe7`)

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

## v3 (P0, segurança dos dados) — 15/12/2026 (`970afb0`)

Formato dos dados: **2** (migração automática do localStorage para o IndexedDB).

- Dados movidos para o IndexedDB; a chave antiga `gymapp:v1` é preservada.
- Quarentena para dados ilegíveis, com tela de recuperação.
- Importar backup com prévia e escolha entre Mesclar e Substituir.
- Cópias internas automáticas (até 10) antes de ações destrutivas.
- Lembrete de backup a cada 14 dias; aviso de Safari × Tela de Início.
- Editar treino já salvo.
- Sugestão "Subir para X kg?" que só aplica com toque (antes a carga subia sozinha).
- Aviso de atualização que não interrompe o treino.

## v2.1 — 15/12/2026 (`1976620`)

- Lista do próximo treino mais limpa.

## v2 — 15/12/2026 (`6c3606c`)

Formato dos dados: 1.

- Nome GymApp, modo foco durante o treino, supersérie por rodada, Cluster mais claro, ícones SVG.

## v1 — 15/12/2026 (`4bff3c0`)

Formato dos dados: **1** (localStorage `gymapp:v1`).

- Fichas, treino ativo com timer, histórico, evolução e backup JSON.
- Publicação automática no GitHub Pages.

## v0 — 15/12/2026 (`85e9263`)

- Base do projeto: Vite + React + TypeScript + Tailwind + PWA.
