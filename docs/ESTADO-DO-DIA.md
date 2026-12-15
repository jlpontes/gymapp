# Estado do dia ("como estou hoje?")

Antes do treino, um check-in opcional diz como você está. As cargas sugeridas do dia se ajustam,
com cortes pequenos e avisos de segurança. A primeira série corrige o que o check-in errar.
Com o tempo, o app mostra o que de fato afeta você e passa a usar os seus números.

Código: `src/domain/dayState.ts` (regras), `src/domain/dayInsights.ts` (aprender com você),
`src/components/CheckInSheet.tsx`, `FirstSetHint.tsx`, `DayInsightsCard.tsx`. Testes: `src/domain/dayState.test.ts`,
`src/domain/dayInsights.test.ts`, `e2e/estado-do-dia.e2e.ts`.

## Como funciona

1. **Começar treino** → abre "Como você está hoje?". **Estou bem · começar** começa com um toque, sem ajuste.
   Fechar (×) volta para o Hoje sem começar. Nunca bloqueia: tudo é opcional.
   No primeiro treino da vida do app (sem histórico) o check-in não aparece: não há carga para ajustar.
2. Toque nos itens que valem para hoje. Embaixo aparece, antes de começar, o que vai mudar
   ("Cargas sugeridas −10% hoje, sem tentar recorde") e o aviso do dia.
3. O check-in é salvo no treino (`Session.checkin`). As sugestões de cada exercício (botão "Hoje: X kg?")
   já vêm ajustadas e com o porquê. Como toda sugestão, só vale se você tocar.

## Itens e pesos iniciais

Cada item tem um peso pequeno; a soma tem **teto de −15%**. Passou do teto, ou está doente, o app sugere
**treino leve**: mesma carga de antes, 1 série a menos e parar 2–3 reps antes da falha — em vez de cortar muita carga.

| Item | Peso | Sem recorde | Aviso | Base |
|---|---|---|---|---|
| Dormi mal | −5% | | | Craven 2022 (meta-análise): sono curto −7,6% no desempenho em geral, efeito menor em força; Knowles 2018: noites seguidas de pouco sono reduzem força em multiarticulares |
| Cansaço | −2,5% | | | Heurística (sem estudo específico) |
| Fome ou jejum | −2,5% | | | Jejum (Ramadã, jejum intermitente) quase não muda força máxima em meta-análises; peso mínimo por cautela |
| Estresse alto | −2,5% | | | Heurística (evidência fraca) |
| Calor ou pouca água | −5% | | "Beba água entre as séries" | Savoie 2015 (meta-análise): desidratação −5,5% de força |
| Dor muscular do treino | −2,5% | | | Heurística conservadora (a confirmar) |
| Dor de cabeça | −2,5% | sim | evitar prender a respiração; se piorar com a série, parar | Cautela: esforço máximo aumenta a pressão na cabeça |
| Bebi ontem / ressaca | −5% | sim | equilíbrio e reflexo; técnica primeiro | Ressaca muda pouco a força máxima, mas reduz potência e coordenação (estudos pequenos) |
| Cannabis | −5% | sim | equilíbrio e coordenação; técnica primeiro | Kennedy 2017 e revisão de 2021: efeito nulo ou negativo em força; coordenação e tempo de reação pioram |
| Gripe ou resfriado | −5% + treino leve | sim | com febre ou sintomas do pescoço para baixo, o melhor é não treinar | Regra "acima / abaixo do pescoço" (orientação clínica comum; estudos fracos) |
| Dor ou lesão (com parte do corpo) | −10% só nos exercícios daquela parte | sim, nesses | "se a dor piorar durante o exercício, o melhor é parar este exercício hoje" | Cautela, igual à regra de lesão do motor de retorno |
| Dor ou lesão (sem parte) | −2,5% em tudo | sim | o mesmo | |
| Body Battery ≤ 25 / 26–50 | −5% / −2,5% | | | Índice do Garmin, sem estudo publicado com força: heurística conservadora |
| Outra coisa (texto) | 0 | | | Só fica anotado, para você e para o "Analisar com Claude" |

Os avisos têm tom neutro e nunca são ordem ("o melhor é…"). Só um aviso por exercício, o mais importante:
doente > dor no exercício > cannabis > ressaca > dor de cabeça > calor.

### Como a carga é calculada

- **Sugestão de subir (meta batida)** num dia com qualquer ajuste: vira **manter a carga da última vez**
  ("Meta batida, mas hoje sem subir"), e o corte do dia é aplicado sobre ela. Nunca há "Subir para" num dia de risco.
- **Volta de afastamento** e **carga inicial**: o corte vai por cima, mantendo o motivo original.
- Sem nenhuma sugestão: parte da mesma carga da última vez.
- **Arredondamento**: para baixo, no degrau do exercício (+2, +2,5, +5 kg), sem passar do teto de −15%.
  Se o corte for menor que meio degrau (ex: −2,5% em 22 kg = 0,55 kg), a carga fica e o ajuste vira
  "mantenha a carga e pare 1 rep antes" — trocar 22 por 20 kg cortaria 9%.
- Dor com parte do corpo: `loadsBodyPart` decide quais exercícios usam aquela parte pelo grupo muscular e
  equipamento (mão/punho → membros superiores e pesos livres; joelho → quadríceps, posterior, panturrilha; etc.).

## A primeira série manda

Depois da 1ª série de um exercício tradicional ou Cluster, `firstSetCheck` compara o que saiu com o previsto
e, se estiver bem diferente, sugere a carga das próximas séries (botão "Usar X kg", nada muda sozinho).
Isso vale mais que o check-in: o check-in é uma estimativa; a série é o dado do dia (autorregulação,
Helms et al. 2016; escala de RIR de Zourdos et al. 2016).

- **Por que reps e não RIR**: neste app o RIR só é anotado depois da última série (decisão do dono).
  Na 1ª série usamos reps feitas × reps previstas na mesma carga — com esforço parecido, cada rep a mais ou a
  menos equivale a ~3% de força (fórmula de Epley).
- **Previsto**: as reps da última vez, convertidas para a carga de hoje (Epley) e limitadas à faixa;
  sem histórico, a faixa da ficha.
- **Mais pesado**: 2+ reps abaixo do previsto → carga que dá o meio da faixa, arredondada para baixo.
- **Mais leve**: 2+ reps acima do topo da faixa → carga que dá o meio da faixa, arredondada para baixo.
  Num dia de risco (sem recorde), pode voltar até a carga da última vez, nunca passar dela.
- **Cluster**: só "mais pesado" (miniblocos incompletos na 1ª série → um degrau abaixo).
- **Myo-Reps e isometria**: sem dica. No Myo as mini-séries usam a carga da ativação, por protocolo.
- A dica some quando você já mudou a carga das próximas séries ou fez a 2ª série.

## Aprender com você

`dayInsights.ts` mede o **desempenho de cada treino**: para cada exercício com carga, o 1RM estimado do dia
dividido pela mediana dos seus últimos 3 treinos "normais" daquele exercício (dias sem adversidade).
A média entre os exercícios dá, por exemplo, −0,06 = 6% abaixo do seu normal.

- Para cada item, compara os dias com o item com os dias em que você estava bem ("Estou bem" ou nada marcado).
- **Amostra mínima: 4 treinos com o item e 4 treinos "bem"**. Antes disso o cartão diz quanto falta
  ("sono ruim 2/4") e o ajuste usa os pesos iniciais.
- Com amostra, o cartão mostra "Nos dias de sono ruim, seu desempenho foi 6% menor (5 treinos)" e o peso
  passa a ser uma mistura do seu número com o inicial: `(n × seu + 4 × inicial) / (n + 4)`, entre −10% e 0.
  Uma adversidade nunca faz a sugestão subir. Os avisos de segurança não mudam com os dados.
- Dor com parte do corpo não é aprendida (é local; o treino todo não mede o exercício afetado).
- Limites: vários itens no mesmo dia contam para cada um; dias logo depois de afastamento também pesam;
  o próprio ajuste do dia (carga menor) mexe pouco no 1RM estimado, porque ele considera as reps.

## Body Battery: por que é digitado

- O GymApp é um site instalado na Tela de Início (PWA). Um site **não consegue ler o app Saúde** nem o Garmin Connect
  (já registrado em `docs/DECISOES.md` para o peso).
- O Garmin Connect envia ao app Saúde passos, frequência cardíaca, sono, treinos e peso, mas **não envia o Body Battery**:
  a Garmin trata o índice como dado próprio (fontes de terceiros; não há lista oficial — a confirmar).
- O Garmin Connect não oferece ação no app Atalhos que leia o Body Battery (a confirmar). Sem isso, nem o truque
  do "Colar do Saúde" (atalho que copia um valor) funciona.
- Caminho possível no futuro, se quiser: um atalho que lê **horas de sono** do app Saúde (que o Garmin envia) e copia;
  o check-in teria um "Colar" para marcar "Dormi mal" sozinho abaixo de X horas. Não feito: depende de você criar o atalho.

## Dados

- `Session.checkin` (`DayCheckIn`) é opcional: treinos e backups antigos, sem check-in, importam normalmente
  (testado com todos os backups de exemplo em `src/db/fixtures/`). Não mudou o formato: sem `SCHEMA_VERSION` nova.
- "Estou bem" grava `{ ok: true, items: [] }`; fechar sem começar não grava nada; sem histórico, o treino fica sem `checkin`.
- O check-in sobrevive a exportar/importar e a mesclar backups (vai junto com o treino).

## Fontes

- Helms ER, Cronin J, Storey A, Zourdos MC. Application of the repetitions in reserve-based RPE scale for resistance training. *Strength Cond J*, 2016. <https://core.ac.uk/download/85256189.pdf>
- Zourdos MC et al. Novel resistance training–specific RPE scale measuring repetitions in reserve. *J Strength Cond Res*, 2016. <https://openrepository.aut.ac.nz/items/efef3b25-6701-4fb5-bb82-55fcd2a26027/full>
- Craven J et al. Effects of acute sleep loss on physical performance: a systematic and meta-analytical review. *Sports Med*, 2022. <https://link.springer.com/article/10.1007/s40279-022-01706-y>
- Knowles OE et al. Inadequate sleep and muscle strength: implications for resistance training. *J Sci Med Sport*, 2018. <https://pubmed.ncbi.nlm.nih.gov/29422383/>
- Abaïdia AE et al. Effects of Ramadan fasting on physical performance. *Sports Med*, 2020. <https://link.springer.com/article/10.1007/s40279-020-01257-0>
- Correia JM et al. Effects of intermittent fasting on specific exercise performance outcomes. *Nutrients*, 2020. <https://pubmed.ncbi.nlm.nih.gov/32408718/>
- Savoie FA et al. Effect of hypohydration on muscle endurance, strength, anaerobic power and capacity and vertical jumping ability: a meta-analysis. *Sports Med*, 2015. <https://pubmed.ncbi.nlm.nih.gov/26178327>
- Kennedy MC. Cannabis: exercise performance and sport. A systematic review. *J Sci Med Sport*, 2017. <https://pubmed.ncbi.nlm.nih.gov/28392338/>
- Acute effects of cannabis consumption on exercise performance: a systematic and umbrella review. 2021. <https://pubmed.ncbi.nlm.nih.gov/32734752/>
- Prentice C et al. Effects of heavy episodic drinking on physical performance in club level rugby union players. 2014. <https://pubmed.ncbi.nlm.nih.gov/24820258/>
- Regra do pescoço (exercício com resfriado): orientação clínica comum, atribuída a Eichner; evidência fraca (a confirmar a fonte original). Exemplo de divulgação: <https://stylist.co.uk/fitness-health/wellbeing/neck-test-working-out-when-sick/841113>

Onde a evidência é fraca (cansaço, estresse, dor muscular, Body Battery, dor de cabeça), o peso é o menor da escala
e a regra é a mais conservadora: sem recorde e com aviso, em vez de cortes grandes.
