# Composição corporal (0.5)

Progresso › Corpo mostra uma **estimativa** da composição do corpo a partir das medidas da fita. Todas as contas estão em
`src/domain/composition.ts` (testes em `composition.test.ts`); as telas só mostram. Nada calculado é guardado: tudo é
refeito a cada vez a partir de `body` e `settings`, então trocar ou corrigir uma fórmula não exige migrar dados.

## O que entra

| Dado | Onde | Para quê |
|---|---|---|
| Altura e sexo | Ajustes › Corpo (`settings.heightCm`, `settings.sex`) | Fórmula da Marinha, cintura ÷ altura, FFMI |
| Pescoço, cintura (no umbigo), quadril | Registro do corpo (`BodyEntry`) | Fórmula da Marinha (quadril só para mulher) |
| Peso | Registro do corpo | Massa magra (tendência do peso até 7 dias da data das medidas) |
| % medido (bioimpedância, adipômetro, DEXA, outro) | Registro do corpo (`bodyFat`, `bodyFatMethod`) | Só mostrado em Medidas, um gráfico por método |

## Contas

| Conta | Fórmula | Função |
|---|---|---|
| % de gordura, homem | `495 / (1,0324 − 0,19077·log10(cintura − pescoço) + 0,15456·log10(altura)) − 450` | `navyBodyFat` |
| % de gordura, mulher | `495 / (1,29579 − 0,35004·log10(cintura + quadril − pescoço) + 0,22100·log10(altura)) − 450` | `navyBodyFat` |
| Faixa provável | ± 3,5 pontos (homem) ou ± 4 (mulher), nunca abaixo de 2% | `NAVY_ERROR` |
| Cintura ÷ altura | cintura ÷ altura; < 0,5 saudável · 0,5–0,59 aumentado · ≥ 0,6 alto (comparado com 2 casas) | `waistToHeight` |
| Massa magra | peso × (1 − %/100); faixa a partir da faixa da % | `leanMass` |
| FFMI | magra ÷ altura²; normalizado + 6,1 × (1,8 − altura em m); > 25 = provável % subestimado | `ffmi` |
| Mudança | estimativa mais antiga das últimas 12 semanas × a mais nova; < 2 pontos = "≈ igual" | `compositionNow` |

Dado impossível (cintura menor ou igual ao pescoço, altura fora de 100–250 cm, resultado fora de 2–60%) vira
"inválido", nunca um número. Na tela, a % aparece **inteira, com "≈" e a faixa**, e o método sempre escrito.

**Estimado × medido:** o cartão Composição só usa a fita. O % de aparelho fica em Medidas, uma linha e um gráfico por
método (`measuredFatSeries`). Os dois nunca dividem um gráfico: bioimpedância e fita podem diferir 5 pontos na mesma
manhã. Não existe IMC no app (não separa músculo de gordura).

**Precisão da fita:** 1 cm a mais na cintura sobe ≈ 0,8 ponto (teste em `composition.test.ts`). Por isso o número do
dia vale menos que a direção ao longo dos meses: o erro da fórmula costuma ir para o mesmo lado na mesma pessoa.

**Mulheres:** a fórmula original mede a cintura feminina na parte mais fina; o app mede no umbigo (protocolo do dono).
Para mulheres a estimativa pode sair um pouco mais alta.

## "O que mudou" (`bodyAlerts`)

No máximo 3, por ordem de importância. Só informam: não mudam carga, ficha ou recorde, e não aparecem no treino nem no Hoje.
Medidas comparadas entre a primeira e a última das últimas ~8 semanas (63 dias, com 14 dias ou mais entre elas);
ritmo do peso = reta das pesagens dos últimos 28 dias (`weeklyRate`, o mesmo do cartão Peso).

| Aviso | Quando | Tom |
|---|---|---|
| Peso caindo com braço ou coxa menores (`leanLoss`) | ritmo ≤ −0,5%/sem e braço ou coxa −1 cm ou mais | atenção |
| Cintura subindo mais que o resto (`waistUp`) | peso subindo (> 0,1%/sem) ou meta "ganhar"; cintura +1,5 cm ou mais, mais que 2× o braço e mais que o peito | atenção |
| Perda de peso rápida (`fastLoss`) | ritmo < −1%/sem (não aparece junto com `leanLoss`) | atenção |
| Ganho de peso rápido (`fastGain`) | ritmo > +0,5%/sem | atenção |
| Confira uma medida (`oddMeasure`) | uma circunferência mudou mais de 3 cm em até 7 dias | conferir |
| Sinal de recomposição (`recomp`) | ritmo entre −0,25 e +0,25%/sem, cintura −1,5 cm ou mais, braço −0,5 cm ou mais | boa notícia |

## Para o Coach (análise "corpo")

`bodyCompositionFacts(body, settings, now)` junta os fatos do corpo e `bodyFactLines(facts)` escreve as linhas
`- ...` no formato de `gymcoach/docs/CONTRATO-TIPOS.md` (objetivo, peso médio de 7 dias hoje e 4/8/12 semanas antes,
ritmo, pesagens, medidas em 12 semanas, cintura/altura, gordura estimada com faixa e a anterior pelo mesmo método,
massa magra e FFMI, alertas). A altura em cm nunca vai. As linhas de treino, check-in, pausa e lesão são montadas pela
frente do Coach, que também liga o botão. Sem fita, a linha de gordura usa o último % medido, com o nome do método.

## Fontes

- Hodgdon JA, Beckett MB. *Prediction of percent body fat for U.S. Navy men and women from body circumferences and
  height.* Naval Health Research Center, relatórios 84-11 e 84-29, 1984.
- NICE NG246 (2022/2023): cintura ÷ altura.
- Kouri EM, Pope HG, Katz DL, Oliva P. *Fat-free mass index in users and nonusers of anabolic-androgenic steroids.*
  Clin J Sport Med 1995;5(4):223-8.
- Iraki J e outros, *Sports* 2019 (ritmo de ganho); Helms ER, Aragon AA, Fitschen PJ, *JISSN* 2014 (ritmo de perda).
