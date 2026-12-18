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

## O que é enviado

Exatamente o mesmo texto do "Analisar com Claude" (`coachContext` em `src/lib/coach.ts`), só quando você
toca no botão:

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

Nada de nome, e-mail, fotos ou medidas além de peso e cintura. Os textos livres (notas, nota do
check-in) vão como você escreveu.

## O que volta

```json
{
  "resumo": "2 a 4 frases",
  "exercicios": [{ "nome": "Supino Inclinado com Halteres", "acao": "subir", "motivo": "3×8 com RIR 1" }],
  "alertas": ["Dor no ombro: ..."]
}
```

A tela mostra o resumo, cada exercício com **▲ Subir**, **= Manter** ou **▼ Reduzir** e o motivo, e os
alertas. A resposta **só aconselha**: não muda carga, recorde, nem a sugestão de carga do app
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

## Contrato com a API

- `POST {endereço}/v1/analise`, `Authorization: Bearer <token>`, `Content-Type: application/json`,
  corpo `{ "contexto": "<texto>" }`.
- A API só aceita chamadas do navegador vindas de `https://jlpontes.github.io` (CORS).
- Erros vêm como `{ "erro": "...", "codigo": "..." }`; o app decide a mensagem pelo status HTTP
  (e, no 503, pelo `codigo`: `cota_da_ia` é a cota grátis de IA do dia).
- O app confere a resposta (`parseCoachAnalysis`) e recusa qualquer formato diferente.
- Mudou o formato de um lado? Atualize os dois (`gymcoach/README.md` e este arquivo).

## Testes

- `src/lib/coach.test.ts`: endereço, configuração, conferência da resposta e cada erro.
- `e2e/coach.e2e.ts`: API simulada (`page.route`): configurar, analisar, resposta formatada, token fora
  do IndexedDB e do backup, erros, e nada aparece durante o treino.
- `e2e/acessibilidade.e2e.ts`: Ajustes, carregando, resposta e erro (axe + alvos de 44 pt, também com
  texto em 130%).
