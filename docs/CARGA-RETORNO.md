# Volta de afastamento: como o app sugere a carga

Pergunta que o app responde: **"com quanto eu começo este exercício hoje?"**. A resposta é sempre um botão
("Voltar com 16 kg?" ou "▲ Subir para 22 kg?") com uma linha dizendo o porquê. Nada muda sem o seu toque.

Código: `src/domain/retorno.ts` (regras), `src/domain/suggest.ts` (junta tudo), `src/domain/breaks.ts` (pausas),
`src/domain/bodyParts.ts` (partes do corpo de cada exercício). Testes: `src/domain/retorno.test.ts`.

## Ordem de prioridade do motor

1. Exercício com histórico e treino em dia → regra de progressão de sempre (meta batida → +incremento).
2. Exercício com histórico, mas voltando de pausa → **histórico com desconto e rampa** (este documento).
3. Exercício novo → proporção com exercícios parecidos (`docs/CARGA-INICIAL.md`).
4. Por cima de tudo, o ajuste do dia ("como estou hoje", `docs/ESTADO-DO-DIA.md`).

## Regra de ouro: o recorde nunca cai

O recorde de cada exercício é calculado do histórico (`src/domain/records.ts`) e **nunca é apagado nem rebaixado**
por sugestão, pausa, lesão ou troca de ficha. Treinos com carga reduzida só somam ao histórico; o recorde continua
o mesmo. A sugestão leva o recorde junto (`LoadSuggestion.pr`) e o botão mostra:

- treino normal: "🏆 recorde 26 kg × 8";
- na volta: "🏆 faltam 4 kg para o recorde (26 kg × 8)" — uma **meta**, nunca uma cobrança.

O desconto é calculado sobre a **carga normal de antes da pausa** (a maior carga de trabalho nas 4 semanas antes
de parar), nunca sobre o recorde. Teste: "sessões com carga reduzida não apagam nem rebaixam o recorde".

## 1. Detectar a pausa sozinho

- Dias sem treinar **nada** (qualquer ficha) e dias sem **este** exercício.
- Se você parou o exercício mas continuou treinando outras coisas, os dias sem ele contam pela **metade**
  (ex: 6 semanas sem supino, treinando pernas toda semana = 3 semanas para o desconto).
- Se o exercício usa a parte do corpo de uma lesão registrada na Jornada, os dias contam **inteiros**
  (ex: dedo quebrado, você seguiu no leg press, mas o supino com halteres ficou parado de verdade).
- Na tela Hoje aparece o aviso (`ReturnBanner`): "Você ficou 5 semanas sem treinar. Hoje as cargas sugeridas estão
  reduzidas (cerca de −17%)." Ele some sozinho quando a volta termina e nunca aparece durante o treino.

## 2. Desconto pelo tempo parado

Sobre a carga normal de antes; arredondado **para baixo** num múltiplo do incremento do exercício
(halter de 2 em 2 kg, leg press de 5 em 5 kg), por segurança.

| Tempo parado | Desconto (interpolado dentro da faixa) | Observação |
|---|---|---|
| até 2 semanas | nenhum | regra normal |
| 2 a 4 semanas | −5% a −10% | só no 1º treino; depois a rampa leva de volta em 1–2 treinos |
| 4 a 8 semanas | −15% a −20% | |
| 8 a 16 semanas | −25% a −30% | |
| mais de 16 semanas | −35% a −40% | e "1ª semana: faça 1 série a menos" (aviso; a ficha não muda) |

## 3. Rampa de volta

- Depois do 1º treino da volta, **cada treino bom** (meta batida com RIR ≥ 2 — lembrando que o RIR anotado é o da
  última série) sobe a sugestão rumo à carga de antes.
- O tamanho do degrau é o que falta dividido pelos treinos que restam no prazo previsto, nunca menos que o
  incremento e nunca mais que 10% da carga de antes. Arredondado para baixo.
- Prazo previsto ≈ **metade do tempo parado** (mínimo 1 semana, máximo 16), contado em treinos deste exercício
  pela frequência que você tinha antes (ex: 1×/semana → 10 semanas parado ≈ 5 treinos).
- Meta batida com RIR baixo (0–1) ou sem RIR anotado: sobe só o incremento normal.
- Meta não batida: mantém a carga (sem botão).
- Ao chegar na carga de antes, a rampa termina e volta a regra normal de progressão.
- Se a rampa passar de 3× o previsto (ex: você mudou a faixa de reps), o app desiste dela e volta ao normal.

Exemplo (simulado nos testes, 6 semanas de supino com 26 kg e 10 semanas parado):
18 → 20 → 22 → 24 → 26 kg, e depois "▲ Subir para 28 kg?" pela regra normal.
Leg press com 210 kg e 10 semanas parado: 150 → 165 → 180 → 195 → 210 kg (degraus maiores que os +5 kg normais).

## 4. Lesão

Na Jornada, "+ Lesão": parte do corpo (mão/dedos, punho, cotovelo, ombro, pescoço, coluna, quadril, joelho,
tornozelo), se houve imobilização (gesso, tala) e a data de liberação.

- Só os exercícios que **usam** aquela parte são afetados (`src/domain/bodyParts.ts`). Mão/dedos = pegada:
  halteres e barra sempre; polia e máquina só quando puxam, remam ou flexionam o braço (puxada, remada, rosca).
  Leg press, supino máquina e elevação lateral na polia não são afetados.
- Desconto extra: +10 pontos; com imobilização, +20 pontos (total nunca passa de 50%).
- Aviso no botão: "Lesão (mão): comece leve e pare se doer." Antes da data de liberação:
  "Lesão (mão) ainda não liberada: só com ok médico."
- O formulário mostra quais exercícios das suas fichas serão afetados.

## 5. Modo retorno manual

No aviso da tela Hoje ou na Jornada: "Modo retorno" e em quantas semanas você quer voltar ao normal
(`Meta.returnPlan`). Serve para quando você treinou leve sem parar de vez (o app não percebe pausa) ou quer outro
prazo. Sem pausa detectada, a rampa parte do que você fez por último e sobe até a maior carga das 12 semanas antes de
ligar o modo. Desliga sozinho no fim do prazo.

## O que é estudo e o que é heurística

### Dados de estudos

| Achado | Fonte |
|---|---|
| Meta-análise de 103 estudos: parar de treinar reduz força máxima, força submáxima e potência; a perda cresce com o tempo parado. A força máxima quase não cai até ~4 semanas (28 dias); depois acelera. Resistência de força cai antes e mais. Pessoas com 65+ perdem bem mais (efeito ~2× maior). | Bosquet et al., 2013, *Scand J Med Sci Sports* 23(3), doi:10.1111/sms.12047 — <https://pubmed.ncbi.nlm.nih.gov/23529287/> (números via Stronger by Science, abaixo) |
| Imobilização (gesso, tala) é diferente de só parar: braço imobilizado perde força de ~0,9% a 1,3% **por dia** (mediana 1,2%); tamanho do músculo cai ~0,2% a 0,5% por dia. Força cai mais rápido que massa. | Campbell et al., 2019, *Sports Medicine*, revisão sistemática "Effect of Immobilisation on Neuromuscular Function In Vivo in Humans" |
| Memória muscular: recuperar é bem mais rápido que ganhar a primeira vez. Seaborne 2018 (7 sem parado → 7 sem de retreino, terminou mais forte); Taaffe & Marcus 1997 (12 sem parado → força de volta em ~6 sem); Henwood & Taaffe 2008 (24 sem parado → 12 sem); Psilander 2019 (20 sem parado → 5 sem já acima). | resumo em <https://www.strongerbyscience.com/detraining/> |
| Treinar o lado sem lesão ajuda a manter a força do lado parado ("educação cruzada"), mas não segura a massa muscular. | Rowe et al., 2024, *Eur J Appl Physiol* 124(10), doi:10.1007/s00421-024-05509-z |

O link <https://link.springer.com/article/10.1186/s40798-025-00935-5> (Konrad et al., 2025) é sobre
**alongamento e amplitude de movimento** depois de parar, não sobre força: não foi usado nas regras.

### Heurísticas (escolhas do app, a calibrar com os seus dados)

- As faixas de desconto (−5–10%, −15–20%, −25–30%, −35–40%) são a regra do dono, coerentes com os estudos
  (nada até ~2–4 semanas, perda crescente depois), mas os números exatos não vêm de um estudo.
  Para comparação, o Stronger by Science sugere −20% para pausas de menos de 1 mês e uma semana bem leve
  (1/3 da carga) para pausas maiores — mais conservador que o app.
- "Volta em ≈ metade do tempo parado": regra prática do Stronger by Science a partir dos estudos de retreino
  (faixa plausível: 1/3 a 2/3 do tempo parado).
- Dias sem o exercício contando pela metade quando você treina outras coisas; degrau máximo de 10%;
  desistir da rampa depois de 3× o previsto; desconto extra de lesão (+10 / +20 pontos): heurísticas.
- Idade: o app ainda não considera. Se você tiver 65+, a perda é maior e mais rápida (Bosquet 2013).

## Onde mudar os números

Tudo numa tabela só: `RETURN_RULES` em `src/domain/retorno.ts`. Para recalibrar com os seus dados reais, rode
`scripts/analisar-cargas.ts` no seu backup (passo a passo em `docs/ANALISE-CARGAS.md`), compare a seção
"Calibração" e ajuste a tabela. Os testes (`npm test`) conferem cada faixa, a rampa, o recorde intacto e a lesão.
