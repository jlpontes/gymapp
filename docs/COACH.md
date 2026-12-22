# Coach (IA)

O botão **"Analisar com o Coach"** manda o texto dos seus treinos para a API do Coach (projeto
[`gymcoach`](https://github.com/jlpontes/gymcoach), um Cloudflare Worker com modelo de IA aberto) e mostra
a resposta dentro do app. Decidido em 17/12/2026 (`docs/DECISOES.md`).

## Como configurar (uma vez)

1. Abra **Ajustes › Coach (IA)**.
2. **Endereço da API**: o endereço do Worker, por exemplo `https://gymcoach.sua-conta.workers.dev`
   (o app completa com `/v1/analise`). Só aceita `https://`.
3. **Token**: copie do app **Senhas** do iPhone, onde ele está guardado.
4. Toque em **Salvar**. Para desligar, **Remover**.

Endereço e token ficam **só neste iPhone** (`localStorage`, chave `gymapp:coach`), fora do estado do app e
fora do backup (JSON e ZIP). Se reinstalar o app ou trocar de aparelho, configure de novo com o token do
app Senhas.

## Onde aparece

- No **resumo do treino** (logo depois de Salvar), analisando o treino de hoje e os anteriores.
- No **Histórico**: abaixo do calendário (últimos treinos) e dentro de cada treino aberto (aquele treino
  como "treino de hoje").
- Sempre logo abaixo do "Analisar com Claude". **Nunca durante o treino** e só se estiver configurado.

### Análises novas (0.5, aprovadas em 21/12/2026)

| Onde | Botão | Quando aparece | `tipo` no pedido |
|---|---|---|---|
| Tela do exercício (logo depois de "Próximo treino") | "Analisar este exercício com o Coach" | 2 treinos ou mais do exercício (aquecimento não conta) | `exercicio` |
| Progresso › Painel › Relatórios › Semana / Mês (seção "Análise" da folha) | "Analisar a semana com o Coach" / "Analisar o mês com o Coach" | semana ou mês **já fechado** com 1 treino ou mais (no período em andamento, a folha explica como abrir o anterior: o Coach compara com o período anterior inteiro) | `periodo` |
| Progresso › Corpo › Análise do corpo | "Analisar meu corpo com o Coach" | 3 pesagens ou mais nas últimas 4 semanas (senão, o cartão explica o que falta) | `corpo` |

- Cada uma tem também o "Analisar com Claude" (copiar), com **o mesmo texto**. O "Copiar texto" da folha do relatório
  continua copiando o relatório curto. No cartão do Hoje continua o resumo curto e não há Coach (para o Hoje não pesar).
- **A última análise de cada lugar fica guardada** (pedido do dono em 22/12/2026): ao voltar ao exercício, à mesma semana
  ou mês, ao Corpo ou ao treino do Histórico, a resposta reaparece com a data ("De 22/12 às 21:40") e **ver de novo não
  gasta análise**; só "Analisar de novo…" chama o Coach. Fica só neste aparelho (`localStorage`, chave
  `gymapp:coach-ultimas`, até 60 lugares, os mais antigos saem), fora do banco e do backup: é uma cópia de leitura e nunca
  muda dados. Se a análise nova der erro, a guardada continua na tela. Código: `src/lib/coachSaved.ts`.
- Embaixo do botão, em letra pequena: "Cada toque usa 1 das 20 análises do dia do Coach." Nada é chamado sozinho.
- O texto é montado no toque, por funções puras de `src/domain/coachAnalyses.ts` (`exerciseCoachContext`,
  `periodCoachContext`, `bodyCoachContext`), no formato exato de `gymcoach/docs/CONTRATO-TIPOS.md`. Elas reaproveitam
  as contas que o app já faz: `exerciseFacts`/`exerciseFactLines` (`src/domain/exerciseAnalysis.ts`), `buildReport`
  (`src/domain/analytics.ts`), `bodyCompositionFacts`/`bodyFactLines` (`src/domain/composition.ts`) e, de
  `src/domain/coachFacts.ts`, a mesma linha "permitido" por exercício e as mesmas linhas de pausa e lesão do treino.
- Corpo: além das linhas do contrato vai a **situação do ritmo do cartão Peso** (`goalStatus` de `src/domain/body.ts`:
  "no ritmo", "devagar", "rápido demais"…, com a faixa da meta escolhida e o pedido de não recalcular). O contrato
  descreve o objetivo com a faixa geral (por exemplo +0,25 a +0,5%/semana no ganho), e o cartão usa a faixa da meta
  (alvo × 0,5 a × 1,5); assim o Coach diz o mesmo que o app, sem mudar o prompt dele.

## O que é enviado

Análise de treino: exatamente o mesmo texto do "Analisar com Claude" (`coachContext` em `src/lib/coach.ts`), só quando
você toca no botão. Esse texto **não mudou** com as análises novas (teste de ouro `src/lib/coach.golden.test.ts`, com 4
textos gravados antes delas):

1. **Fatos calculados pelo app** (`src/domain/coachFacts.ts`, desde 17/12/2026): as contas que o app já
   faz, para a IA não precisar adivinhar:
   - último treino e intervalo, pausa ou volta de pausa, frequência das últimas 4 semanas;
   - séries por semana por músculo (média de 4 semanas);
   - check-in do treino (sono, cansaço, dor, Body Battery, nota), nota do treino;
   - lesões registradas na Jornada (das últimas semanas) e o peso corporal mais recente, com a variação
     de 4 semanas, e a cintura;
   - por exercício, a **decisão do motor de carga** (`src/domain/suggest.ts`) e as **ações permitidas**
     ao Coach. Tira o "subir" quando há dor ligada ao exercício (etiqueta "Dor", dor no check-in naquela
     parte do corpo, nota que fala de dor, lesão sem liberação) e no primeiro treino depois de 14+ dias
     parado. A API do Coach recusa qualquer outra ação.
2. **Os 6 treinos mais recentes**, com exercícios, cargas, repetições, RIR e notas dos exercícios.

Nada de nome, e-mail ou fotos. Na análise de treino, das medidas só vão peso e cintura; na análise do corpo vão também
peito, braço, coxa, quadril, pescoço, a razão cintura/altura e o % de gordura estimado (aprovado em 21/12/2026), nunca a
altura em cm. Os textos livres (notas, nota do check-in) vão como você escreveu (sem quebras de linha nas análises novas).

## O que volta

```json
{
  "resumo": "2 a 4 frases",
  "exercicios": [{ "nome": "Supino Inclinado com Halteres", "acao": "subir", "motivo": "3×8 com RIR 1" }],
  "alertas": ["Dor no ombro: ..."]
}
```

A tela mostra o resumo, cada exercício com **▲ Subir**, **= Manter** ou **▼ Reduzir** e o motivo, e os
alertas. O formato é o mesmo nos 4 tipos; muda só a lista `exercicios`: no treino, todos os exercícios ("Ação por
exercício"); no exercício, exatamente 1 ("Próximo treino deste exercício"); na semana/mês, de 0 a 5 "Destaques"; no
corpo, nenhuma (o app nem mostra a lista, mesmo que venha algo). A resposta **só aconselha**: não muda carga, recorde, nem a sugestão de carga do app
(`src/domain/suggest.ts`). A resposta não é guardada: some ao sair da tela.

## Erros

| Situação | O que o app diz |
|---|---|
| Sem internet | "Sem internet. Conecte-se e tente de novo." |
| Token errado (HTTP 401) | "Token errado. Confira em Ajustes › Coach (IA)." |
| Passou do limite do dia (HTTP 429; hoje 20 por dia; análise que falhou não conta) | "Limite de análises do dia atingido. Volta à meia-noite." |
| Acabou a cota grátis de IA da Cloudflare (HTTP 503, `codigo: "cota_da_ia"`) | "A cota grátis de IA acabou. O Coach volta em até 24 horas." (a Cloudflare conta as últimas 24 horas; não há horário fixo) |
| Endereço errado ou Coach fora do ar | "Não foi possível falar com o Coach…" |
| Modelo falhou (HTTP 5xx) | "O Coach não conseguiu responder agora…" |
| Resposta fora do formato | "O Coach respondeu num formato inesperado…" |
| Mais de 90 s sem resposta | "O Coach demorou demais para responder…" |
| O Coach recusou o texto (HTTP 400, `entrada_invalida`: app e Coach desencontrados) | "O Coach não aceitou o texto desta análise. Atualize o app (Ajustes) e tente de novo." |

## Contrato com a API

- `POST {endereço}/v1/analise`, `Authorization: Bearer <token>`, `Content-Type: application/json`,
  corpo `{ "contexto": "<texto>" }` na análise de treino (igual ao app 0.4.2) e `{ "contexto": "<texto>", "tipo":
  "exercicio" | "periodo" | "corpo" }` nas análises novas (`coachRequestBody`). Formato de cada texto:
  `gymcoach/docs/CONTRATO-TIPOS.md`. Limite de 20 mil caracteres e 20 análises por dia, somando todos os tipos.
- A API só aceita chamadas do navegador vindas de `https://jlpontes.github.io` (CORS).
- Erros vêm como `{ "erro": "...", "codigo": "..." }`; o app decide a mensagem pelo status HTTP
  (e, no 503, pelo `codigo`: `cota_da_ia` é a cota grátis de IA do dia).
- O app confere a resposta (`parseCoachAnalysis`) e recusa qualquer formato diferente.
- Mudou o formato de um lado? Atualize os dois (`gymcoach/README.md` e este arquivo).

## Aviso de fim do descanso (exceção aprovada em 21/12/2026)

O mesmo Worker também manda a notificação **"Descanso acabou"** quando o descanso acaba com o iPhone bloqueado ou outro
app na frente (o iOS congela o app e o bipe não sai). É a **única** chamada feita durante o treino, e só se você ligar
**Ajustes › Timer › Aviso com o app fechado** (desligado por padrão) com o Coach configurado. Como funciona no iPhone e
como testar: `docs/IOS.md` ("Aviso com o app fechado").

| Quando | Pedido (`src/lib/timerPush.ts`) |
|---|---|
| Ligar a opção (toque em Ajustes) | permissão de notificação → `GET /v1/timer/chave` → `pushManager.subscribe` |
| Começa um descanso (≥ 20 s; micropausa do Myo e isometria ficam de fora) | `PUT /v1/timer` `{ inscricao, fimEm, seq }` |
| −15 / +15 | `PUT /v1/timer` com o fim novo (substitui o anterior) |
| Pular, finalizar ou descartar o treino | `DELETE /v1/timer` `{ fimEm, seq }` |
| App na tela e faltam 5 s | `DELETE /v1/timer` (o bipe do app toca; nada toca duas vezes) |
| App vai para o segundo plano depois disso, com mais de 2 s | `PUT /v1/timer` de novo (com `keepalive`) |
| O atalho `GymTimer` abre sozinho naquele descanso | nada (o Timer do relógio já avisa) |
| Desligar a opção | `DELETE /v1/timer/inscricao` e `unsubscribe` |

- Vai **só** a inscrição de push do iPhone, o horário do fim (`fimEm`, ms) e um número de ordem crescente (`seq`, para
  um pedido atrasado não desfazer um mais novo). Nada de exercício, carga ou nome. O texto do aviso é fixo, do servidor.
- **Dispara e esquece:** cada pedido tem tempo-limite de 5 s, sai sem `await` no toque e nunca mostra erro no treino.
  Sem internet o treino segue igual (o bipe com o app na tela continua). Se a última tentativa falhou, Ajustes › Timer
  mostra uma linha discreta.
- A inscrição fica só neste iPhone (`localStorage`, chave `gymapp:aviso-fechado`), fora do estado e do backup, como o
  token. Contrato das rotas: `gymcoach/README.md` ("Aviso de fim do descanso").

## Testes

- `src/lib/coach.test.ts`: endereço, configuração, conferência da resposta, cada erro e o `tipo` no corpo do pedido.
- `src/lib/coach.golden.test.ts`: o texto da análise de treino continua idêntico ao de antes (arquivos em `src/lib/__golden__/`).
- `src/domain/coachAnalyses.test.ts`: as linhas de cada tipo no formato do contrato (pedido, ordem, linha "permitido"
  igual à do treino, histórico, período e mês anterior, check-ins, corpo sem altura nem fotos, ritmo do cartão Peso).
- `src/lib/coachContract.test.ts`: teste de contrato. Cópia das regras de entrada do Coach (`gymcoach/src/validacao.ts`,
  `fatos.ts`, `config.ts`): todos os tipos, com 12 semanas e com 5 anos de dados, passam e cabem em 20 mil caracteres.
- `e2e/coach-analises.e2e.ts`: cada botão manda o `tipo` certo e o mesmo texto do "Copiar", resposta no formato do
  tipo, erros de sempre, nada muda nos dados, e sem Coach configurado só o "Analisar com Claude".
- `e2e/coach.e2e.ts`: API simulada (`page.route`): configurar, analisar, resposta formatada, token fora
  do IndexedDB e do backup, erros, e nada aparece durante o treino.
- `e2e/acessibilidade.e2e.ts`: Ajustes, carregando, resposta e erro, e as análises de exercício, semana e corpo
  (axe + alvos de 44 pt, também com texto em 130%).
- Aviso de fim do descanso: `src/lib/timerPush.test.ts` (quando agendar/cancelar, número de ordem, ligar/desligar,
  rede simulada), `src/lib/pushSw.test.ts` (service worker de reserva) e `e2e/aviso-descanso.e2e.ts` (rede e push
  simulados com `page.route`; nunca chama o Worker de verdade).
