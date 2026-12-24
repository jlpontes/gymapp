# Decisões

Cada decisão tem o porquê. Mudar alguma delas é decisão do dono do app, não da sessão.

## Produto

| Decisão | Por quê |
|---|---|
| App só para mim, só no iPhone, instalado na Tela de Início | Um único usuário e um único aparelho dispensam conta, login e servidor |
| Dados só no aparelho (IndexedDB), sem nuvem | Privacidade total e custo zero. O preço é depender do backup manual |
| Backup JSON manual, com lembrete a cada 7 dias e botão no resumo do treino (17/12/2026) | Único jeito de tirar os dados do iPhone sem serviço externo. Antes eram 14 dias (até ~6 treinos em risco); agora no máximo ~3, e logo depois de treinar o backup custa um toque |
| "Analisar com Claude" só copia texto | Sem custo de API, sem chave guardada no app, sem dados saindo sozinhos. Integração direta só se eu pedir |
| Coach (IA) próprio, pedido em 17/12/2026: botão "Analisar com o Coach" chama a API `gymcoach` (Cloudflare Worker, modelo aberto, código Apache-2.0) | Análise dentro do app sem copiar e colar, com as minhas regras de progressão no prompt. Só envia o mesmo texto do "Analisar com Claude" e só quando eu toco no botão |
| O Coach só aconselha: não muda carga, recorde nem a sugestão de `src/domain/suggest.ts` | Quem decide a carga sou eu; o motor de sugestão continua sendo um só |
| Endereço e token do Coach no `localStorage` do aparelho, fora do estado e do backup | Não muda o formato dos dados e o token nunca vai parar num arquivo de backup. O token fica guardado também no app Senhas |
| Botão do Coach só aparece se configurado e nunca durante o treino | Sem enfeite para quem não usa; nada de rede ou espera no meio da série |
| O Coach recebe todos os dados úteis (check-in, lesões, pausa, frequência, volume por músculo, peso), pedido em 17/12/2026 | Análise mais precisa. Só vai ao toque no botão, sem fotos e sem nome; a Cloudflare não guarda o texto |
| As contas são do app, não da IA: o texto leva os "fatos calculados" e, por exercício, as ações permitidas (`src/domain/coachFacts.ts`) | A IA erra contas; o código não. O Coach nunca contradiz o motor de carga nem a regra de dor e de pausa |
| Coach: no primeiro treino depois de 14+ dias parado, nada sobe; confirmar mais uma sessão | Regra que pedi ("pausa de 3 semanas → não subir"), mais conservadora que o motor de carga |
| Coach: dor ligada ao exercício (etiqueta, check-in, nota ou lesão sem liberação) tira o "subir" | Na dúvida, o lado seguro. Nota com "sem dor" não conta |
| Sugestão de carga só aplica com toque | Quem decide a carga sou eu, no dia; o app só lembra |
| Aviso de atualização nunca aparece durante o treino | Recarregar no meio da série atrapalha. Atualiza depois |
| Timer pelo atalho `GymTimer` do app Atalhos | Um site não consegue vibrar o Garmin; o Timer do iPhone consegue, e o relógio repete |
| Peso do Saúde por atalho + "Colar do Saúde" | Um app da Tela de Início não consegue ler o app Saúde |
| Fotos fora do backup JSON; backup completo (com fotos) em ZIP opcional | Fotos deixariam o JSON enorme. O ZIP leva o mesmo `backup.json` (importa sozinho) + as fotos |
| Lembrete de backup com 3 treinos ou 7 dias fora de backup; "Agora não" esconde por 3 dias | Diz o que está em risco. O resumo do treino também oferece "Salvar backup", sem insistir |
| Som do timer junto com a música por padrão (`audioSession` `ambient`); "Sempre tocar" (`playback`) é opção em Ajustes (17/12/2026) | O modo antigo parava o Spotify/Apple Music a cada toque. O preço: no silencioso o bipe não toca; o atalho `GymTimer` (Garmin) continua vibrando |
| Check-in "Como você está hoje?" antes de todo treino com histórico | Um toque ("Estou bem") e dá dados para o app aprender o que te afeta |
| Body Battery digitado | O Garmin não envia o Body Battery ao app Saúde, e um app da Tela de Início não lê o Saúde |
| Modelos de treino = as minhas próprias fichas (atuais ou de versões antigas), sem biblioteca de modelos prontos. Padrão de 21/12/2026 | Modelos genéricos não usam Cluster, Myo-Reps nem superséries antagonistas e criariam exercícios repetidos na biblioteca. Duplicar e copiar reaproveitam o que já montei |
| Copiar ficha ou exercício mantém o mesmo exercício da biblioteca (mesmo id) | O histórico segue o exercício, não a ficha: recorde, "última vez" e sugestão de carga continuam valendo na cópia |
| O mesmo exercício não entra duas vezes no mesmo treino ("Copiar para…" desativa a ficha que já tem) | A "última vez" e a lista do treino supõem um exercício uma vez só por treino |
| Compartilhar ficha leva só a prescrição (séries, reps, método, descanso e nota), sem cargas. Padrão de 21/12/2026 | Pergunta ainda aberta ao dono; sem cargas é o lado mais simples e privado. Vai pela folha de compartilhar do iPhone, sem serviço externo |
| O próximo treino continua sendo pela ordem das fichas (sem agenda por dia da semana); o Hoje só explica o porquê. Padrão de 21/12/2026 | Treinando 3x em dias variáveis, a ordem nunca pula um treino quando falto; a agenda fixa pularia |
| "Aviso com o app fechado" (21/12/2026): o fim do descanso é agendado no Worker do Coach, que manda a notificação "Descanso acabou" pelo serviço de push da Apple. Desligado por padrão; liga em Ajustes › Timer, com o Coach configurado. Exceção à regra "nada de rede no meio da série": só agendar/cancelar, sem esperar resposta | Um app da Tela de Início não consegue tocar som com o iPhone bloqueado ou outro app na frente; a notificação toca sem parar a música e vibra o Garmin. O servidor só fica sabendo a hora do fim do descanso. Serviço novo aprovado pelo dono, plano grátis |
| Com o app na tela, o aviso é cancelado 5 s antes do fim e só o bipe do app toca; ao voltar ao app mais de 3 s depois do fim (com o aviso ligado) o bipe atrasado não toca, só o "BORA!" (21/12/2026) | Nada toca duas vezes. Isometria e micropausa do Myo não ganham aviso (o texto é "Descanso acabou" e você está com o app na mão) |
| Atalho `GymTimer` continua como plano B do aviso (21/12/2026); no descanso em que ele abre sozinho, o aviso pelo Coach não é marcado | Toca no silencioso e sem internet, mas para a música e tira você do app. Os dois juntos tocariam em dobro |
| Coach: 3 análises novas (aprovadas em 21/12/2026): **exercício** (tela do exercício), **semana/mês** (Progresso › Relatórios › Semana e Mês, período já fechado) e **corpo** (Progresso › Corpo). O pedido leva `tipo`; a análise de treino continua sem `tipo` e com o texto idêntico ao de antes (teste de ouro `src/lib/coach.golden.test.ts`) | Mesmas regras de sempre: só com toque, só se configurado, nunca durante o treino, a resposta nunca muda dados. Cada uma gasta 1 das 20 análises do dia (aviso discreto embaixo do botão) |
| Coach, corpo: vão peso (médias de 7 dias e ritmo), medidas (cintura, peito, braço, coxa, quadril, pescoço), cintura/altura e % de gordura **estimado** (aprovado em 21/12/2026). Fotos e a altura em cm nunca vão | Pedido do dono, com o mínimo de dado pessoal: a razão cintura/altura basta para o Coach |
| Coach, corpo: o texto leva também a situação do ritmo **do cartão Peso** ("no ritmo", "devagar", "rápido demais"…, faixa da sua meta), com o pedido de não recalcular. Padrão de 22/12/2026 | O cartão usa a faixa da meta escolhida (alvo × 0,5 a × 1,5); a linha "Objetivo" do contrato traz a faixa geral. Assim o Coach diz o mesmo que o app, sem mudar o prompt do Coach |
| Coach, semana/mês: só na folha do relatório do Progresso (Semana e Mês já fechados, seção "Análise" com "Analisar com Claude" e "Analisar com o Coach", o mesmo texto); no cartão do Hoje continua só o "Copiar". Padrão de 22/12/2026 | O Hoje continua leve. Claude e Coach leem o mesmo texto, como no treino. Período em andamento não: o Coach compara com o período anterior inteiro |
| Coach: a última análise de cada lugar (exercício, semana, mês, corpo, treino) fica guardada no aparelho e reabre sem gastar a cota. Pedido do dono em 22/12/2026 | Fora do banco e do backup (cópia de leitura); só "Analisar de novo…" chama o Coach |
| Coach, exercício: o botão aparece com 2 treinos ou mais do exercício (aquecimento não conta); o histórico enviado tem até 12 sessões. Padrão de 22/12/2026 | Com 1 treino não há evolução para analisar |
| A resposta do Coach continua sem ser guardada (some ao sair da tela). Padrão de 22/12/2026 | Guardar a última análise ficou para depois (pergunta aberta ao dono) |
| Linha de recorde na análise de **treino** (pendente da frente de recordes) **não** entrou. Padrão de 22/12/2026 | Qualquer linha nova mudaria o texto da análise de treino, que precisa ficar idêntico. O recorde de cada exercício já vai na linha "permitido" ("recorde 26 kg × 8") e, nas análises de exercício e de semana/mês, os recordes vão completos |

## Identidade visual (escolhida em 21/12/2026)

O dono escolheu, no painel da força-tarefa 0.5: **paleta A "Giz e Lima"**, **ícone 1 "anilha em três tempos"** e o nome
continua **GymApp**. Valores em `src/index.css`; estudo completo da força-tarefa (D1 a D5) fora do repositório.

| Decisão | Por quê |
|---|---|
| Paleta "Giz e Lima": grafite frio + giz (texto) + lima `#c1f142` para ação e "feito" | Mantém o significado que já existia (verde = feito, laranja = descanso, vermelho = apagar), com mais contraste (texto sobre a lima 13,9:1) e "feito" × "apagar" 2,5× mais distintos para daltonismo. Foge do esmeralda padrão do Tailwind |
| **Uma cor, um significado**: lima = ação e feito; laranja (`warning`) = timer de descanso e **atenção** (Estagnado, avisos de backup, alertas que pedem cuidado; confirmado pelo dono em 22/12/2026); pervinca (`info`) = contexto (volta de pausa, isometria, Saúde); rosa (`injury`) = dor e lesão; vermelho (`danger`) = só apagar e erro; recorde = giz + ★ + a palavra | O olho aprende uma cor por coisa. Nenhum estado depende só da cor (sempre ✓, ★, "—", ícone ou texto junto) |
| **Escolhido é neutro** (aba, filtro, opção marcada): chapa clara + texto giz em negrito + contorno fino (`src/components/tones.ts`) | Antes o amarelo de "atenção" também marcava o escolhido |
| Linguagem "Chapa, Fio e Disco": superfícies foscas separadas por luz (sem sombra, exceto o que flutua), o fio de 3 pt para progresso, o disco para "feito" | Três peças reconhecíveis, usadas do mesmo jeito em todas as telas |
| Cantos concêntricos: cartão 22, controle 14, folha 28 | O de dentro = o de fora − o espaço entre eles; parece desenhado, não montado |
| Fonte própria só em títulos e números ("GymApp Display" = Archivo recortada, 20,7 KB, OFL 1.1, local e no cache offline); texto na fonte do iPhone; algarismos tabulares no app inteiro | Dá cara própria sem perder a leitura do SF Pro; números não "pulam" de largura |
| Barra de abas "ilha" flutuante, com vidro (o único desfoque do app) e a lingueta lima na aba ativa | Fica fora do caminho do conteúdo; some no treino, como antes |
| Ícone "anilha em três tempos": anilha cortada em 3 (a semana de 3 treinos), terço de cima em lima; cortes retos, sem anéis concêntricos | Original, legível a 60 pt, não lembra os anéis de Atividade da Apple. O ícone já instalado no iPhone não muda sozinho (`docs/IOS.md`) |
| Endereço, banco, chaves `gymapp:*` e formato do backup não mudam | Trocar a cara não pode mexer nos dados |
| Tela de treino (padrão de 22/12/2026): a **série da vez** é a chapa clara com contorno lima e anel lima no disco; **feita** = disco lima cheio com ✓ e números em giz suave (sem caixa preta); toda linha tem o mesmo espaço em volta, então **nada muda de lugar ao concluir** | O olho acha a próxima série sem procurar, e o polegar não erra o alvo porque nada pula |
| **Fio** (padrão de 22/12/2026): o progresso do bloco aparece na borda de cima do cartão aberto, embaixo de cada passo do topo ("2/3 Supino…") e na base da linha de um bloco começado | Um sinal só para "quanto falta", igual em todo lugar |
| **Doca do descanso** (padrão de 22/12/2026): flutua embaixo, opaca, tempo grande em laranja, −15/+15/Pular de 56 pt e "A seguir: …" (o próximo passo do bloco aberto ou do que abre sozinho; só leitura, `src/lib/upNext.ts`). **Sem** botão "Concluir série" na doca | Tudo o que se toca no descanso fica onde o polegar alcança; concluir continua no disco da linha (decisão de 21/12/2026) |
| Supersérie, Cluster e Myo sem laranja fora do descanso (padrão de 22/12/2026): rodada/passo atual em lima, A1/A2 em etiqueta neutra, "saiu menos reps" = anel lima com o número (a forma muda, não só a cor); nada esmaecido por opacidade | Laranja é só descanso e atenção; opacidade baixa o contraste do texto |
| 3 animações (padrão de 22/12/2026): disco enche ao concluir (160 ms, só o desenho; o botão não encolhe), fio desliza (240 ms) e a doca sobe ao começar o descanso (240 ms). Só `transform`/`opacity`. Com Reduzir movimento, nenhuma | Dão retorno sem atrasar nenhum toque; o fio do descanso deixou de animar a largura (`scaleX`, sem recalcular a tela) |
| Confirmações do treino ("Finalizar", "Descartar") sobem de baixo (padrão de 22/12/2026) | Os botões ficam perto do polegar; mesmos 2 toques |
| Gráficos só com os tokens `chart-*` (padrão de 22/12/2026); a linha da meta é cinza tracejada com o texto "meta N" | O laranja é do descanso e da atenção; trocar a paleta troca todos os gráficos |

## Peso e medidas (21/12/2026, versão 0.5)

Padrões escolhidos na 0.5 (padrão de 21/12/2026; o dono pode mudar depois).

| Decisão | Por quê |
|---|---|
| O número principal do peso é a **tendência**: média móvel exponencial de 10% por dia que respeita o intervalo entre pesagens (1 − 0,9^dias) | Com 2–3 pesagens por semana a "média de 7 dias" pulava; a tendência tira o ruído de água e sal (J. Walker, *The Hacker's Diet*) |
| Ritmo = reta (mínimos quadrados) das pesagens dos últimos 28 dias, em kg e % por semana; só com 4 pesagens cobrindo 10 dias | Menos que isso é ruído; o app diz quantas pesagens faltam |
| Faixa clara no gráfico = tendência ± variação típica das pesagens dos últimos 14 dias (precisa de 3) | Mostra o "sobe e desce" normal sem área enganosa até o zero (linguagem D4) |
| Meta em Ajustes › Corpo: ganhar 0,25 ou 0,5%/sem; perder 0,5, 0,75 ou 1%/sem; manter ±0,2%/sem; peso-alvo opcional. "No ritmo" = alvo × 0,5 a × 1,5; menos de 0,1%/sem para o lado errado conta como "devagar" | Iraki e outros (2019) para ganho; Helms e outros (2014) e Garthe e outros (2011) para perda |
| "Confere?" (não bloqueia): peso > 3% longe da tendência, medida > 5% da última, % de gordura > 5 pontos. Fora da faixa (peso 20–400 kg, medidas e gordura com faixas próprias) não salva | Pega 8,2 no lugar de 82 sem impedir uma mudança real |
| "Colar do Saúde" ignora datas e horas do texto copiado e prefere o número antes de "kg" | "20/12" virava 20 kg |
| Cintura **na altura do umbigo**; braço **contraído** (confirmado pelo dono em 22/12/2026: é como ele já media, sem degrau nos números antigos); lado direito; medir 2 vezes e usar a média; menos de 0,5 cm aparece como "=" | O umbigo é o ponto da fórmula da Marinha dos EUA (Hodgdon e Beckett, 1984) e fácil de achar sozinho; pontos dos membros pela ISAK |
| % de gordura guarda só o **medido** (bioimpedância, adipômetro, DEXA, outro) e nunca mistura métodos no gráfico; a estimativa pela fita é calculada, não guardada | Aparelhos diferentes dão números diferentes |
| Altura e sexo ficam em Ajustes (`settings`), uma vez só; sem IMC | Usados só na estimativa de gordura pela fita; IMC confunde músculo com gordura |
| Excluir ou editar um registro do corpo pede confirmação (excluir) e guarda uma cópia interna antes | Regra das ações destrutivas |
| Dois registros no mesmo dia continuam existindo (os gráficos usam a média do dia); "+ Registrar" abre o de hoje se já existir | Juntar registros poderia perder uma nota; Mesclar backup já criava esse caso |
| O que vai para o Coach sobre o corpo não mudou nesta etapa | A frente do Coach muda isso depois, junto com as análises novas |
| % de gordura **estimada** pela fórmula da Marinha dos EUA (Hodgdon e Beckett, 1984, versão em cm), sempre inteira, com "≈" e a faixa provável de ± 3,5 pontos (homem) ou ± 4 (mulher); nunca guardada (padrão de 21/12/2026) | É o erro típico da fórmula; recalcular sempre deixa trocar de fórmula sem migrar dados. Detalhes em `docs/COMPOSICAO.md` |
| Estimado e medido **nunca** no mesmo gráfico: o cartão Composição só mostra a fita; o % de aparelho fica em Medidas, um gráfico por método (padrão de 21/12/2026) | Métodos diferentes podem diferir 5 pontos na mesma manhã: misturar cria saltos falsos |
| Mudança do % estimado menor que 2 pontos aparece como "≈ igual" (padrão de 21/12/2026) | 1,5 cm de erro na cintura já muda ≈ 1,2 ponto |
| Massa magra = peso (tendência até 7 dias da medida) × (1 − %); FFMI normalizado = magra ÷ altura² + 6,1 × (1,8 − altura); acima de 25 o app avisa que a % deve estar subestimada (padrão de 21/12/2026) | Kouri e outros (1995). Checagem de bom senso, não julgamento |
| Cintura ÷ altura com as faixas do NICE: < 0,5 saudável · 0,5–0,59 aumentado · ≥ 0,6 alto, comparando com 2 casas como aparece (padrão de 21/12/2026) | Marcador simples da gordura da barriga; precisa só de altura e cintura |
| "O que mudou": no máximo 3 avisos, só informativos, nunca no treino nem no Hoje. Atenção em laranja com "!" e texto; boa notícia em lima com ✓; conferir medida em pervinca (padrão de 21/12/2026; laranja para atenção decidido pelo dono em 22/12/2026) | Regras e limites no código (`bodyAlerts` em `src/domain/composition.ts`) e em `docs/COMPOSICAO.md` |
| A figura das medidas é o corpo de frente, neutro e fixo, com a fita desenhada onde se mede; a forma não muda com os números (padrão de 21/12/2026) | Desenhar um tronco "mais largo" a partir de circunferências seria precisão falsa; a evolução visual de verdade é a das fotos |
| A data das fotos pode ser escolhida e corrigida; o formato não muda (a data já ia no manifesto do backup completo) (padrão de 21/12/2026) | Fotos antigas entravam com a data do dia em que foram adicionadas |
| Nenhuma regra de progressão muda por causa do corpo (padrão de 21/12/2026) | Corpo e alertas só informam |

## Hospedagem (decidido em 15/12/2026)

| Decisão | Por quê |
|---|---|
| Repositório **público** + GitHub Pages em `https://jlpontes.github.io/gymapp/` | Custo zero e nenhuma migração. O código não tem nada pessoal (backups de exemplo são fictícios, e-mail dos commits é o noreply). Os dados nunca saem do iPhone |
| Licença "Todos os direitos reservados" | Código visível só para consulta; ninguém pode usar ou copiar |
| Alternativas descartadas: privado + Pages (~US$ 4/mês, o site continuaria público) e privado + Cloudflare (grátis, mas muda o endereço e exige migrar os dados à mão) | Não trazem ganho de privacidade para os dados, só para o código |
| Não criar outros sites no GitHub Pages da conta sem pensar no GymApp | Todos dividem a origem `jlpontes.github.io` e o mesmo armazenamento do Safari |

Se um dia mudar o endereço: corrigir antes a importação de fotos (hoje a data vira a do dia da importação) e seguir o passo a passo de backup → instalar → importar → conferir, mantendo o app antigo por uma semana.

## Regras de progressão

| Regra | Por quê |
|---|---|
| Halteres: anoto a carga **de um halter**; o volume conta em dobro | É o número escrito no halter; o dobro deixa o volume comparável com barra e máquina |
| Barra, polia, máquina e leg press: carga total | É o que aparece no pino ou na soma das anilhas |
| Incrementos: +2 kg halteres e barra W, +2,5 kg polia e máquina, +5 kg leg press (ajustáveis por exercício) | São os menores saltos disponíveis na minha academia |
| Tradicional: sobe quando todas as séries chegam ao topo da faixa | Progressão dupla: primeiro reps, depois carga |
| Cluster: sobe quando todos os miniblocos são completos com RIR ≥ 1 | Cluster é de carga alta; RIR 0 indica que a carga ainda não está dominada |
| Myo-Reps: sobe com 15 reps de ativação + 4 minis de 4 | Protocolo de Myo-Reps adotado |
| Isometria (wall sit 40 s): sem sugestão de carga | Progride por tempo, não por carga |
| RIR só depois da última série | É a série que importa e evita anotar a cada série |
| Só séries válidas (marcadas) entram no registro | Série não feita não deve puxar média, recorde nem volume |
| Sinal por exercício: compara carga primeiro, depois reps na carga máxima | Subir carga é progresso maior que subir reps |
| Trocar exercício vale só para aquele treino | Máquina ocupada não deve mudar a ficha |
| Nem todo treino segue a ficha (dito pelo dono em 24/12/2026): treino livre, "+ Exercício" em qualquer treino e registro de treino que já passou. Padrão de 24/12/2026: conta para semana, volume, recordes e pausas, mas **não muda a ordem das fichas** nem a **carga da ficha**, que parte da última vez na ficha (só usa a de fora se o exercício nunca foi feito numa ficha). Entra sempre como séries normais, mesmo que na ficha seja Cluster | Outra academia tem outras máquinas, e a faixa de reps muda: um dia diferente não pode baixar nem subir a carga da ficha. Dor marcada no treino livre vale para o Coach (lado seguro) |
| Um só motor de sugestão (`src/domain/suggest.ts`): histórico → volta de pausa → exercício novo → ajuste do dia | Uma resposta para "com quanto eu começo hoje?", sempre com o porquê |
| Recorde nunca é apagado nem rebaixado por sugestão, pausa ou troca de ficha | O recorde é história; as sugestões partem dele e do histórico, não o substituem |
| Volta de pausa: desconto por faixa sobre a carga normal de antes (nunca sobre o recorde); rampa em ≈ metade do tempo parado; lesão +10/+20 pontos só nos exercícios da parte afetada | Estudos de destreino e retreino (`docs/CARGA-RETORNO.md`); números em `RETURN_RULES`, a recalibrar com o seu backup (`docs/ANALISE-CARGAS.md`) |
| Carga inicial de exercício novo: proporção com exercícios do mesmo movimento, descontos ×0,9 / ×0,85 / ×0,7, mira 2–3 reps de sobra, arredonda para baixo | Não existe tabela científica; ser conservador na primeira sessão evita falhar ou se machucar (`docs/CARGA-INICIAL.md`) |
| Check-in do dia: ajustes pequenos com teto de −15%; dia muito ruim = treino leve; dia de risco nunca sugere recorde; a 1ª série vale mais que o check-in | Autorregulação por RIR/RPE e cautela onde a evidência é fraca (`docs/ESTADO-DO-DIA.md`) |
| RIR pode ser marcado junto com o último toque do exercício; o bloco só avança depois do RIR | Um toque a menos e o RIR nunca some antes de ser anotado |
| Estagnação recomeça depois de 14+ dias sem o exercício ou de lesão registrada; "voltando" dura até 8 sessões ou até igualar o recorde | Queda depois de pausa é esperada, não regressão |
| Recordes (padrão de 21/12/2026): três tipos com ★ — maior carga, recorde de reps (uma série com carga e reps que nenhuma série anterior igualou, com carga igual ou maior) e maior 1RM estimado. Um por exercício em cada treino, nesta ordem de importância. Empate e primeiro treino não contam | O recorde de reps é o que a progressão dupla mais bate; a carga diz mais que o 1RM. Regras em `src/domain/records.ts` |
| 1RM estimado continua Epley, carga × (1 + reps ÷ 30), sem somar o RIR (padrão de 21/12/2026) | Na faixa de 3–15 reps dá o mesmo que Wathan; trocar de fórmula mudaria (e baixaria) números já mostrados. RIR é palpite (erro médio ~1 rep) |
| Cluster mantém a conta de hoje (reps somadas), mas reps e 1RM do Cluster só se comparam com treinos em Cluster (padrão de 21/12/2026) | Evita recorde falso quando o exercício troca de formato, sem mudar nenhum número já mostrado |
| Recorde: aquecimento não conta; Myo-Reps só a ativação; halter = carga de 1 halter; peso do corpo sem carga anotada = recorde de reps, sem 1RM; isometria = maior duração da ficha completada, sem ★ (padrão de 21/12/2026) | Cada tipo de série é comparado só com o que faz sentido. O app não mede o tempo real da isometria |
| ★ só no resumo do fim do treino, na tela do exercício e na lista de recordes; nada novo durante a série (padrão de 21/12/2026) | O treino não pode ser interrompido; a comemoração é discreta (sem som, sem animação nova) |
| Volume do exercício e duração da isometria aparecem só na tela do exercício, sem ★ (padrão de 21/12/2026) | Volume sobe só por fazer mais séries; comemorar incentivaria volume inútil |
| Recorde nunca é guardado à parte: sai sempre do histórico (padrão de 21/12/2026) | Um recorde guardado poderia divergir do histórico. Só muda se você corrigir ou apagar o treino em que ele foi batido |
| Explicação da progressão (padrão de 21/12/2026): prévia das cargas no Hoje e "Próxima vez" no resumo do treino, com o porquê ("bateu 3×8", "faltou 1 rep na 3ª série", "volta de pausa"). Nenhuma regra nova (semana leve, autorregulação por RIR etc. ficam para o dono decidir) | Explicar sem mudar a decisão: o texto sai do mesmo `buildLog` do treino e um teste trava as cargas do motor nas 12 semanas de exemplo (`src/domain/progressionExplain.ts`) |
| "Como está" do exercício (padrão de 21/12/2026): voltando > estagnado > tendência do 1RM estimado. Tendência = inclinação de Theil–Sen das últimas 8 sessões desde a última volta, em % por mês; ≥ +1% subindo, ≤ −1% caindo, entre os dois estável; só com 4 sessões cobrindo 21 dias | O 1RM varia alguns % de um dia para o outro (Grgic 2020): abaixo de 1% por mês é ruído. Theil–Sen ignora um dia ruim isolado. A regra de estagnado não mudou. Detalhes em `docs/ANALISE-EXERCICIO.md` |
| Alvo para sair do estagnado = a meta da ficha na carga atual (a mesma de `metGoal`, que faz o motor sugerir +incremento) e a menor série nessa carga que supera a melhor marca desde a volta (padrão de 21/12/2026) | Nenhuma regra nova de progressão: só explica as que existem. Não é ordem de subir carga |
| Sinal de fadiga só com RIR 0 ou 1 na última série: reps da última série ≥ 25% abaixo da 1ª (com a mesma carga; com 3+ treinos anteriores, 10 pontos acima do seu normal) ou total de reps caindo 3 treinos seguidos na mesma carga (padrão de 21/12/2026) | Queda de reps com reps sobrando é escolha, não fadiga. É só informação: não muda a sugestão |
| Esforço: o RIR continua um só, depois da última série; o RPE é só outro jeito de mostrar (RPE = 10 − RIR; RIR 3+ = RPE ≤ 7), nada novo é guardado; "mais fácil/difícil" só compara 3+ treinos seguidos com a mesma carga (padrão de 21/12/2026) | Com outra carga o RIR não é comparável. Não muda o formato dos dados nem a decisão "RIR só depois da última série" |
| Na tela do exercício, o laranja de **atenção** (decisão do dono de 22/12/2026) marca Estagnado, Caindo, o alvo, a fadiga e "no limite", sempre com ícone (◆, ▼) e texto; "Caindo" nunca é vermelho (padrão de 21/12/2026) | O vermelho é só para apagar e erro; cair força é aviso, não falha |

## Volume por músculo (21/12/2026, versão 0.5)

Padrões de 21/12/2026 escolhidos pela coordenação da força-tarefa 0.5 (o dono pode mudar depois).

| Decisão | Por quê |
|---|---|
| Uma regra só para contar séries de volume: `countSets` em `src/domain/volume.ts`, usada pelo painel, mapa, relatórios (por músculo) e Coach | Antes a conta existia em mais de um lugar; agora um número igual em toda tela |
| Tradicional e Cluster: 1 por série marcada. Série de Cluster incompleta (miniblocos tocados, série não fechada) continua não contando | Mantém a regra "só séries válidas (marcadas)". Padrão de 21/12/2026 |
| Myo-Reps: ativação = 1 e cada 2 mini-séries = 1; isometria e aquecimento = 0 | Como já era. Isometria progride por tempo e não tem equivalência com série |
| Músculo principal = 1 série, secundário = 0,5 | Contagem "fracionada", a que melhor previu hipertrofia na meta-regressão de Pelland e outros (dose-resposta) |
| Faixas de séries por semana: < 6 pouco · 6–9 moderado · 10–20 faixa comum · > 20 acima da faixa comum | Mesmos números da base do Coach (`gymcoach/conhecimento/volume-semanal.md`; Schoenfeld 2017, Baz-Valle 2022). Descrevem quantidade, não são meta |
| Mapa do corpo pintado por faixas FIXAS (6 cores: 0 · < 6 · 6–9 · 10–14 · 15–20 · > 20), nunca relativo ao músculo mais treinado; "> 20" é listrado | Compara períodos sem o mapa mentir. A faixa comum ganha 2 cores; cada cor cabe num nível. Padrão de 21/12/2026 |
| Mapa nunca sozinho: sempre com a lista de números e o nível em texto; o vermelho não é usado | Não depender de cor (daltonismo, VoiceOver). Músculo sem séries pode ser escolha, não falha |
| Ombro é um músculo só (sem dividir anterior/lateral/posterior) | Dividir mudaria o formato dos dados. Padrão de 21/12/2026 |
| Períodos: Semana = últimos 7 dias; Mês/Ano/Tudo = média das semanas completas (segunda a domingo) com treino | Na segunda-feira a Semana ainda mostra o treino de sábado; nas médias, a semana em andamento e as semanas paradas não puxam o número para baixo, e a média bate com as barras do detalhe |
| Equilíbrio (empurrar × puxar, superior × inferior, frente × trás) só com séries diretas e sem alerta | Não existe proporção ideal comprovada. Ombro vai para "trás" só em exercício de puxar (crucifixo inverso, face pull) |

## Técnica

| Decisão | Por quê |
|---|---|
| PWA (site instalado), não app da App Store | Sem conta de desenvolvedor (US$ 99/ano), sem revisão da Apple, atualiza a cada push |
| React + TypeScript + Vite + Tailwind | Comuns, bem documentados, fáceis de manter por qualquer sessão futura |
| IndexedDB via Dexie (não localStorage) | localStorage tem limite pequeno e grava tudo de uma vez; IndexedDB tem transações e guarda fotos |
| Gravação por diferença com immer | Grava só o que mudou, mais rápido e com menos risco de corromper |
| Dados ilegíveis vão para quarentena, nunca sobrescritos | Um bug de leitura não pode virar perda de dados |
| Cópias internas antes de ações destrutivas: as 10 mais novas + a primeira de cada um dos últimos 7 dias | Desfazer importação, restauração ou edição errada sem depender do backup. A cópia do dia garante que dez ações erradas seguidas não apagam o "antes" |
| Depois de publicar, o GitHub confere o site no ar (`versao.txt` com o commit, página, código e manifesto) | Sem isso, uma publicação quebrada só apareceria ao abrir o app |
| Versões do banco só são acrescentadas | Editar uma versão antiga do Dexie quebra quem ainda está nela |
| Chave antiga `gymapp:v1` do localStorage preservada | Se a migração tiver um bug, o original continua lá |
| Commits só no nome do dono | O projeto é dele; o histórico deve refletir isso |
| Um pacote JS só (~470 KB), sem dividir por tela | Medido em 15/12/2026 (CPU 4x mais lenta): dividir as telas secundárias tira 51 KB e ~16 ms de uma abertura de ~420 ms, dentro do ruído. O grosso é React + Dexie. Dividir criaria o risco de uma tela não abrir logo após uma atualização |
| Histórico por exercício montado uma vez por lista de treinos (`entriesFor`, cache por referência) | Com 5 anos de dados (780 treinos), Jornada levava ~11 ms e relatórios ~19 ms; agora uma passada só serve todas as telas |
| Recordes de todos os exercícios numa passada só, com o mesmo cache por lista de treinos (`src/domain/records.ts`, 21/12/2026) | 5 anos sintéticos (≈ 19 mil séries): poucos ms na primeira vez e nada depois; fim do treino, Progresso e Jornada reaproveitam |
| Relógio do treino isolado num componente | A tela de treino inteira redesenhava a cada segundo por causa do cronômetro |
| Cores, cantos e tamanhos de texto em tokens (`@theme` de `src/index.css`) | Uma mudança de visual num lugar só; consistência entre telas |
| Texto escala com o Dynamic Type via `--font-scale`, de 90% a 130%, só o texto (espaços e botões não) | As linhas do treino precisam caber em 440 pt |
| Testes de ponta a ponta com service worker ligado (`e2e/pwa.e2e.ts`), só no Chromium | Garante abrir sem internet e atualização sem interromper o treino; o Playwright não controla service worker no WebKit |
| Trabalho em branch + PR, merge pelo dono | Cada push na `main` publica no iPhone; o dono controla o que entra |

## Relatórios e Jornada (22/12/2026, versão 0.5)

Padrões de 22/12/2026 escolhidos pela coordenação da força-tarefa 0.5 (o dono pode mudar depois). Contas em
`src/domain/reports.ts`, `src/domain/reportText.ts` (frases) e `src/domain/journey.ts`; imagem em `src/lib/reportImage.ts`.

| Decisão | Por quê |
|---|---|
| Relatórios Semana (segunda a domingo), Mês, Ano e Ficha (cada versão da ficha = um mesociclo), com setas para períodos antigos | Ver a história, não só o último período. Ficha usa Rotina › Versões + a ficha atual |
| Comparação justa: período em andamento × o mesmo número de dias do anterior (1 a 22/12 × 1 a 22/11); tamanhos diferentes (fevereiro × janeiro, fichas) comparam **por semana**; sem treino antes do período = "nada para comparar" (nunca "+∞%") | "−1 treino" em fevereiro com a meta cumprida não é piora; mês pela metade contra mês inteiro também não |
| Pausa de 14+ dias e lesão registrada são ditas em texto ("Pausa: 24 dias sem treinar… não é piora"); com elas, a queda é cinza (▽). Queda sem pausa é laranja (▼, atenção). Vermelho nunca aparece em relatório | Regra de cores do dono (22/12/2026): laranja = descanso e atenção; afastamento em cor neutra; vermelho só para apagar e erro |
| Séries do relatório = regra única `countSets` (`volume.ts`); volume em kg = a mesma conta do Histórico (halter em dobro); recordes = `records.ts` | Um número igual em toda tela; nenhuma conta nova de série ou recorde |
| Semana na meta = semana com pelo menos a meta de treinos (Ajustes). Sequência conta semanas seguidas na meta; a semana em andamento não quebra; semana com lesão registrada (da data até a liberação, ou até o próximo treino) sem bater a meta fica **congelada** (não quebra nem conta); pausa e semana sem bater quebram. A melhor sequência fica sempre à vista | Semana, não dia: quem treina 3x descansa de propósito (Lally e outros, 2010). Sequência quebrada desanima (Silverman e Barasch, 2023): por isso a semana atual não quebra e a melhor sequência não some. A meta usada é a de hoje para todo o histórico (não há histórico da meta) |
| A sequência só aparece no período em andamento (é "hoje"); num período passado, as marcas de semana (✓, número, –) contam a história | Evita dizer "2 semanas seguidas" num relatório de novembro, quando o número é de hoje |
| Semanas de um mês ou ano = as que começam (segunda-feira) dentro dele | Cada semana entra em um mês só |
| Destaque: um só, nesta ordem: exercício com 2+ recordes; maior sequência de todas batida no período (3+ semanas); mês com mais treinos desde o começo; volta de pausa com todas as semanas seguintes na meta; o recorde de maior ganho | Uma coisa para lembrar, sem lista de prêmios |
| Ficha: 1RM estimado do exercício = melhor dos 2 primeiros treinos × melhor dos 2 últimos (precisa de 3 treinos) | Um treino ruim no começo ou no fim não decide sozinho |
| Imagem para compartilhar desenhada no próprio iPhone (canvas, 1080 × 1350, PNG sem EXIF), pela folha de compartilhar ou baixando o arquivo; sem serviço externo nem dependência nova | Dados só no aparelho: a imagem só sai quando você escolhe para onde |
| A imagem leva só números de treino (treinos, semanas na meta, recordes, séries, destaque, dias de pausa). Nunca: fotos, notas, check-in, dor, lesão, Body Battery, nome. Peso e cintura só com a opção ligada, desligada a cada vez | Privacidade por padrão; um teste confere que nada disso entra |
| Jornada calculada na hora do histórico, nada gravado: recordes, fichas (começo e fim com treinos e recordes), pausas (com o que aconteceu durante), liberação da lesão, medidas, fotos e marcos automáticos | Se a regra mudar, a história se refaz sozinha, sem migração |
| Marcos automáticos: 10º, 25º, 50º, 100º e a cada 50 treinos; 6 meses e cada ano desde o primeiro treino; "Primeira vez com X kg" a cada degrau redondo (halteres 5 kg por halter, barra/polia/máquina 10 kg, leg press 50 kg; peso do corpo e isometria fora), só quando bate recorde de carga (voltar a 30 kg depois de uma pausa não repete); "Voltou ao nível de antes" na primeira sessão depois da pausa ou lesão em que o 1RM estimado iguala o de antes | Marcos raros o bastante para valerem; o marco de carga substitui o recorde do mesmo treino (uma linha só) |
| Recordes que importam: no máximo 4 por mês ou ficha à vista, por carga > reps > 1RM, multiarticular primeiro, depois o maior ganho; os outros em "Ver todos" | Antes eram 27 num mês em ordem de data. Nenhum recorde some |
| Jornada por mês ou por ficha; filtros Tudo · Fotos e corpo · Recordes · Fichas · Pausas e lesões · Marcos (não ficam guardados); 12 meses por vez | Filtros simples, sem mudar o formato dos dados |
| Antes e depois a partir da Jornada: anterior da mesma pose, há ~3 meses ou a primeira; peso = média dos dias com pesagem até 3 dias antes ou depois; medida = registro mais perto até 7 dias | Peso varia 1–2 kg por dia com água e comida (Turicchi e outros, 2020) |
| Miniaturas da Jornada usam as fotos já comprimidas (1280 px), com carregamento preguiçoso; nenhum banco novo | Uma tabela de miniaturas seria um `db.version(3)` novo; fica para quando o número de fotos pesar (ver o PR) |
