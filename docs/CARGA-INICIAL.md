# Carga inicial de um exercício novo

Quando você faz um exercício pela primeira vez (criado agora ou trocado no meio do treino), o app
sugere a carga a partir do que você já levanta em exercícios **do mesmo movimento**. Aparece como as
outras sugestões: um botão **"Começar com X kg?"**, que só vale se você tocar, e uma linha com o porquê:

> Começar com 105 kg?
> Baseado em Leg Press 45°, 1RM est. 533 kg; máquinas variam, comece leve. · estimativa fraca

Depois da primeira sessão o histórico real manda e esta sugestão some sozinha.
Código: `src/domain/startLoad.ts` (cálculo) e `src/domain/library.ts` (perfil de cada exercício).
Testes: `src/domain/startLoad.test.ts`.

## Como calcula

1. **Perfil do exercício** (Rotina › Biblioteca › exercício › *Carga inicial*):
   - **movimento**: Empurrar, Puxar, Joelho, Quadril, Panturrilha ou Abdômen;
   - **tipo**: multiarticular ou isolado;
   - **proporção**: quanto o 1RM dele costuma ser em relação ao exercício-âncora do movimento (100%),
     na convenção de carga do app (**halter = carga de UM halter**; barra, polia, máquina e leg press = carga total).

   O app adivinha os três pelo nome e pelo equipamento (como já faz com os músculos). O palpite **não é gravado**:
   o que você editar vale para sempre; o que você não mexer fica "automático" e melhora junto com a tabela.
   "Voltar ao automático" apaga as suas edições. Se você trocar o movimento sem dar a proporção, a proporção
   fica vazia (a adivinhada era relativa a outra âncora) e o exercício não ganha estimativa.
2. **Fontes**: para cada exercício que você fez nos **últimos 90 dias**, o 1RM estimado (Epley, o mesmo do
   resto do app) é o **melhor dos 3 últimos registros**. Só entram exercícios do **mesmo movimento**:
   supino nunca estima agachamento.
3. **1RM do exercício novo** = 1RM da fonte × (proporção do novo ÷ proporção da fonte) × desconto.
4. **Desconto pela direção** (assimetria):

   | Direção | Desconto | Observação |
   |---|---|---|
   | Sua proporção real (você já fez os dois) | ×1,0 | Substitui a tabela |
   | Multiarticular → isolado | ×0,9 | |
   | Mesmo tipo | ×0,85 | |
   | Isolado → multiarticular | ×0,7 | Só se não houver outra fonte. Sempre "estimativa fraca" |

   Com várias fontes, vale a **melhor categoria** disponível (nesta ordem) e, dentro dela, a **estimativa mais
   conservadora** (a menor).
5. **Carga de trabalho** para sobrar 2–3 reps na primeira sessão: Epley invertido com **topo da faixa + 2** reps
   (Cluster: soma dos miniblocos + 2; Myo-Reps: topo da faixa de ativação + 2), **arredondado para baixo** no
   incremento do exercício (2 / 2,5 / 5 kg).
6. **Estimativa fraca** quando a fonte é isolada e o novo é multiarticular, ou quando os dois usam equipamentos
   diferentes e um deles é máquina, polia ou leg press (alavanca, polias e carrinho mudam de marca para marca).
7. **Fora**: isometria e peso do corpo; exercícios sem proporção conhecida (aparece "não sei" na biblioteca).

Exemplos (testados):
- Leg press 400 kg × 10 (1RM 533) → cadeira extensora 10–12: 533 × (65% ÷ 200%) × 0,9 = 156 → para 14 reps = 106 → **105 kg**.
- Cadeira extensora 100 kg × 12 (1RM 140) → leg press 10–12: 140 × (200% ÷ 65%) × 0,7 = 302 → 206 → **205 kg**, fraca.
  Bem abaixo dos 400: força no isolado diz pouco sobre o multiarticular.

## Tabela de proporções (palpite automático)

Âncoras (100%): **Supino Reto com Barra** (Empurrar), **Remada Curvada com Barra** (Puxar),
**Agachamento Livre com Barra** (Joelho), **Levantamento Terra** (Quadril), **Panturrilha em Pé na Máquina**,
**Abdominal na Polia**. Coluna "Base": **E** = dado de estudo; **H** = heurística de treinador; **M** = máquina
(faixa larga, depende da marca). Valores em % do 1RM da âncora; halter = um halter.

| Movimento | Exercício | Equip. | % | Tipo | Base |
|---|---|---|---|---|---|
| Empurrar | Supino reto | barra | 100 | multi | âncora |
| | Supino reto | halteres (1) | 40 | multi | **E** (soma dos dois ≈ 80%) |
| | Supino inclinado | barra / halteres (1) | 80 / 33 | multi | H |
| | Supino declinado | barra / halteres (1) | 100 / 42 | multi | H |
| | Supino fechado | barra | 85 | multi | H |
| | Supino | máquina / polia | 90 / 60 | multi | M |
| | Desenvolvimento | barra / halteres (1) / máquina | 62 / 25 / 60 | multi | H / H / M |
| | Tríceps testa, francês | barra / 1 halter | 40 / 30 | iso | H |
| | Tríceps na polia | polia | 45 | iso | M |
| | Tríceps coice | — | 10 | iso | H |
| | Elevação lateral | halteres (1) / polia / máquina | 15 / 12 / 35 | iso | H / M / M |
| | Elevação frontal | halteres (1) / outros | 15 / 30 | iso | H |
| | Crucifixo, voador, crossover | halteres (1) / polia / máquina | 17 / 30 / 60 | iso | H / M / M |
| Puxar | Remada curvada | barra | 100 | multi | âncora |
| | Remada (baixa, máquina) | polia / máquina | 100 | multi | M |
| | Remada unilateral (serrote) | halter | 45 | multi | H |
| | Puxada alta | polia | 90 | multi | M |
| | Remada alta | barra / halteres (1) | 50 / 20 | multi | H |
| | Rosca direta, W | barra | 45 | iso | H |
| | Rosca Scott | barra | 38 | iso | H |
| | Rosca | halteres (1) / polia / máquina | 20 / 40 / 40 | iso | H / M / M |
| | Rosca inclinada, concentrada | halteres (1) | 17 | iso | H |
| | Crucifixo inverso | halteres (1) / máquina | 10 / 60 | iso | H / M |
| | Face pull, pullover | — | 35 | iso | H |
| | Encolhimento | barra / halteres (1) | 120 / 60 | iso | H |
| Joelho | Agachamento livre | barra | 100 | multi | âncora |
| | Agachamento frontal | barra | 80 | multi | H |
| | Agachamento | halteres (1) | 30 | multi | H |
| | Leg press 45° | leg press | 200 | multi | **E** + M (faixa 180–280) |
| | Hack | máquina | 110 | multi | M |
| | Búlgaro, afundo, passada | halteres (1) / barra | 25 / 50 | multi | H |
| | Goblet | 1 halter | 40 | multi | H |
| | Cadeira extensora | máquina | 65 | iso | M |
| Quadril | Levantamento terra | barra / halteres (1) | 100 / 40 | multi | âncora / H |
| | Stiff, terra romeno | barra / halteres (1) | 75 / 33 | multi | H |
| | Elevação pélvica | barra / máquina | 110 / 100 | multi | H / M |
| | Good morning | barra | 45 | multi | H |
| | Mesa flexora / cadeira flexora | máquina | 35 / 40 | iso | M |
| | Abdutora, adutora | máquina | 50 | iso | M |
| | Glúteo (coice) | polia / máquina | 15 / 50 | iso | M |
| Panturrilha | Em pé | máquina | 100 | iso | âncora |
| | Sentado | máquina | 60 | iso | M |
| | No leg press | leg press | 150 | iso | M |
| Abdômen | Abdominal com carga | polia / máquina | 100 | iso | M |

Sem proporção (sem estimativa): barra fixa, puxada assistida (graviton), mergulho, flexão e qualquer nome que o
app não reconhece. Mesa flexora e cadeira flexora ficam em **Quadril** (posterior de coxa), não em Joelho.

## O que dizem os estudos

**Não existe uma tabela científica de proporções entre exercícios.** Há só estudos de correlação entre pares
específicos, com amostras pequenas (quase sempre homens jovens) e erro relevante. Por isso quase toda a tabela é
heurística, os descontos são conservadores e o botão nunca aplica sozinho.

| Estudo | O que mediu | O que achou | Uso aqui |
|---|---|---|---|
| Jackson (2012), dissertação de mestrado, Arkansas State University — [link](https://arch.astate.edu/all-etd/866) ([PDF](https://arch.astate.edu/cgi/viewcontent.cgi?article=1865&context=all-etd)) | 1RM no supino com barra e com halteres, 56 homens de 18–28 anos | Halteres ≈ 80% da barra. Equação (em libras): halteres = 24,76 + 0,698 × barra; erro médio 14,33 lb (≈ 6,5 kg). Como a inclinação é < 1, a proporção cai para quem é mais forte (≈ 81% com 225 lb, ≈ 78% com 300 lb) | Supino com halteres = 40% por halter, supondo que os 80% são a **soma** dos dois halteres. *A confirmar no PDF*: soma ou um halter, r ≈ 0,92, e se a equação subestima os mais fortes (o PDF bloqueou o acesso automático) |
| Willardson e Bressel (2004), J Strength Cond Res 18(3):567–71 — [PubMed 15320657](https://pubmed.ncbi.nlm.nih.gov/15320657/) | 10RM no agachamento livre e no leg press 45°, 60 homens (iniciantes e avançados), 3 semanas | O leg press explica só ~25% (iniciantes) a ~55% (avançados) da variação do agachamento. Equações: agachamento = 0,210 × LP + 36,2 kg (iniciantes); 0,310 × LP + 19,4 kg (avançados); 0,354 × LP + 2,2 kg (todos). Massa corporal e comprimento dos membros não ajudaram | O leg press dá ≈ 2,5–2,8× o agachamento em 10RM. Previsão fraca → estimativas a partir do leg press são conservadoras e marcadas como "máquina" |
| Rossi et al. (2018), J Sports Med Phys Fitness 58(3):263–70 — [PubMed 27735888](https://pubmed.ncbi.nlm.nih.gov/27735888/) ([PDF](https://bretcontreras.com/wp-content/uploads/Strength-body-composition-and-functional-outcomes-in-the-squat-versus-leg-press-exercises.pdf)) | 26 homens destreinados, 10 semanas, 2×/semana, 6 séries de 8–12RM: só agachamento, só leg press, ou os dois. 1RM nos dois exercícios | **Agachamento**: +31,5% (grupo agachamento), +19,8% (misto), +7,9% (grupo leg press). **Leg press**: +34,0%, +31,1% e +34,2%. Quem treinou agachamento ficou tão forte no leg press quanto quem treinou leg press; o contrário não aconteceu. No início, 1RM do leg press ≈ 1,8× o do agachamento | Confirma a **especificidade** e a **assimetria**: a transferência vai bem do movimento mais complexo (livre, maior amplitude) para o mais simples (máquina), e mal no sentido contrário. É um par (agachamento × leg press), não prova sobre multiarticular × isolado em geral |
| Ribeiro et al. (2024), Int J Strength Cond 4(1) — [PDF](https://journal.iusca.org/index.php/Journal/article/download/327/417) | 9 fórmulas de 1RM, 57 homens e 62 mulheres, supino, agachamento e rosca, antes e depois de 16 semanas (série a 80% até a falha, ≈ 10 reps) | Nos homens, Lombardi foi a mais precisa no supino e no agachamento; todas erraram na rosca. A forma de Epley (lá chamada Welday, 1RM = carga × (1 + 0,0333 × reps)) **superestimou** o 1RM nos homens em ~3–5% no supino e ~5–8% no agachamento, e **subestimou** a rosca em ~3–5% (Tabela 4). Estimar é mais preciso abaixo de 10 reps | O app continua com Epley (é a fórmula dos recordes e gráficos; trocar mudaria todos os números). Fonte multiarticular superestimada é coberta pelos descontos; fonte isolada subestimada só deixa a sugestão mais leve |
| Marzagão (2026), arXiv 2603.17495 — [PDF](https://arxiv.org/pdf/2603.17495) | 303.494 séries perto da falha, 14.966 usuários, 388 exercícios de um app (sem 1RM medido; avalia consistência interna) | Fórmulas clássicas usam um fator fixo de reps → 1RM e erram mais em exercícios mais leves; uma fórmula que depende da carga reduziu a inconsistência em 17–22% | Reforça que estimar o 1RM de isolados leves (elevação lateral, rosca) é menos confiável. Não muda a regra |

### O que é dado de estudo e o que é heurística

- **Dado de estudo**: supino halteres ≈ 80% da barra (soma); leg press ≈ 1,8–2,8× agachamento (depende do
  aparelho e de 1RM × 10RM); transferência do agachamento para o leg press maior que o contrário (um par só).
- **Heurística de treinador** (não medido): todas as outras proporções; os descontos ×0,9 / ×0,85 / ×0,7;
  a hipótese geral "do multiarticular para o isolado transfere mais que o contrário" (coerente com Rossi 2018,
  mas medida só em agachamento × leg press); mirar RIR 2–3 com "topo da faixa + 2"; janela de 90 dias e 3 registros.
- **Máquinas**: qualquer proporção com máquina, polia ou leg press é uma faixa larga (alavanca, polias 1:1 ou 2:1,
  peso do carrinho não somado). Por isso vira "estimativa fraca" quando cruza equipamentos.

## Aprendizado pessoal

Se você já tem histórico nos **dois** exercícios de um par (fonte e novo), o app usa a **sua** proporção real no
lugar da tabela: o melhor 1RM dos 3 últimos registros do novo ÷ o melhor 1RM da fonte medido na mesma época
(até 90 dias de distância). Como o motor só pede a carga inicial para exercício **sem** histórico, hoje isso vale
para quando o motor passar a usar a carga inicial em exercícios com histórico muito antigo. Para ajustar a tabela
ao seu corpo agora, edite a proporção na biblioteca.

## Limites

- Erro esperado grande: os estudos mostram erros de ~6,5 kg no supino e previsões fracas do agachamento pelo leg press.
  A sugestão é um ponto de partida para a primeira série, não uma meta.
- Amostras de homens jovens; mulheres, iniciantes e pessoas mais velhas podem ter proporções diferentes.
- Exercício com nome desconhecido fica sem estimativa até você dar a proporção.
