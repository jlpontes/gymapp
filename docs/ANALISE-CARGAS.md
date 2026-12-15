# Análise de cargas e afastamentos (a partir do seu backup)

O app sugere a carga na volta de uma pausa com números da literatura (`docs/CARGA-RETORNO.md`). Para ajustar esses
números ao **seu** corpo, existe um script que lê um backup e mostra, com os seus treinos:

- cada pausa (7 dias ou mais sem treinar nada);
- quanto a carga caiu depois de cada pausa e em quantos treinos/semanas voltou, exercício a exercício;
- se os exercícios de pegada (halter, barra, puxada, remada, rosca) caíram mais que os outros;
- as proporções reais entre exercícios parecidos (ajudam a carga inicial de exercício novo);
- uma tabela "app × seus dados" para recalibrar.

O script **só lê** o arquivo e **imprime o relatório na tela**. Não grava nada, não envia nada pela internet e não
muda o app. Os seus dados nunca são enviados para fora do Mac nem entram no repositório.

## Como rodar

Na pasta do repositório, depois de `npm ci`:

```bash
npx jiti scripts/analisar-cargas.ts ~/Downloads/gymapp-backup-AAAA-MM-DD.json
```

Opções: `--min-dias 7` (tamanho mínimo das pausas listadas) e `--min-analise 14` (pausas analisadas exercício a
exercício). Funciona com backups de qualquer versão do app (formatos 1 a 3).

## O que cada número quer dizer

| Coluna | Significado |
|---|---|
| Dias / Semanas | Tempo entre o último treino antes da pausa e o primeiro da volta (qualquer ficha). |
| Desconto do app hoje | Quanto o app tiraria hoje para uma pausa desse tamanho (tabela `RETURN_RULES`). |
| Marcos na Jornada | Marcos e lesões registrados perto da pausa, para lembrar o motivo. |
| Carga de antes | Maior carga de trabalho nas 4 semanas antes da pausa. É a base do desconto do app (**não** o recorde). |
| 1º treino na volta | Maior carga usada no primeiro treino do exercício depois da pausa. |
| Queda (carga) | 1º treino na volta ÷ carga de antes − 1. Mostra o que você **escolheu** levantar. |
| Queda (1RM est.) | O mesmo com o 1RM estimado (Epley: carga × (1 + reps/30)), que inclui as repetições e mede melhor a força. |
| Voltou à carga de antes | Quantos treinos (e semanas) depois da volta você usou de novo a carga de antes. "Já no 1º treino" = não caiu. |
| ✋ | Exercício de pegada (usa a mão), o que uma lesão no dedo ou na mão afeta. |
| Proporção | 1RM estimado do exercício ÷ o do exercício mais forte do mesmo grupo, nas últimas 8 semanas em que cada um foi feito. Mesma convenção de carga do app: halter = **1** halter; barra, polia, máquina e leg press = total. |
| Volta prevista × Sua volta | O app supõe voltar em ≈ metade do tempo parado; a coluna ao lado é o que aconteceu (mediana de quem voltou). |

Como recalibrar: se a sua queda real ficar bem menor que o desconto do app, o app está conservador demais (e
vice-versa). Ajuste a tabela `RETURN_RULES` em `src/domain/retorno.ts` (um lugar só) e rode `npm test`.

## Exemplo com dados de exemplo

> **Dados de exemplo, não são os seus.** Saída do script no arquivo sintético `e2e/amostra/amostra-12-semanas.json`
> (12 semanas inventadas, com uma pausa de 3 semanas por dedo quebrado e queda programada de 25% nos exercícios de
> pegada e 12% nos outros). Serve só para mostrar o formato e conferir que o script funciona.

Backup de 28/09/2026 a 11/12/2026: **24 treinos** em 10,6 semanas (2,3 por semana), 14 exercícios com carga.

### 1. Pausas (≥ 7 dias sem treinar nada)

| Último treino | Volta | Dias | Semanas | Desconto do app hoje | Marcos na Jornada |
|---|---|---|---|---|---|
| 06/11/2026 | 30/11/2026 | 24 | 3,4 | −9% | Quebrei o dedo; Volta aos treinos |

### 2. Queda e volta da carga, exercício a exercício (pausas ≥ 14 dias)

Carga de antes = maior carga de trabalho nas 4 semanas antes da pausa (é a base do desconto do app, não o recorde).

#### Pausa de 24 dias (06/11/2026 → 30/11/2026)

App hoje: desconto de −9% e volta prevista em ~1,7 semanas (metade do tempo parado).

| Exercício (✋ = pegada) | Carga de antes | 1º treino na volta | Queda (carga) | Queda (1RM est.) | Voltou à carga de antes |
|---|---|---|---|---|---|
| Desenvolvimento com Halteres ✋ | 24 kg | 20 kg | −17% | −17% | ainda não (2 treinos) |
| Supino Inclinado com Halteres ✋ | 26 kg | 20 kg | −23% | −25% | ainda não (2 treinos) |
| Puxada Alta Pronada ✋ | 50 kg | 37,5 kg | −25% | −25% | ainda não (2 treinos) |
| Elevação Lateral na Polia | 10 kg | 10 kg | 0% | 0% | já no 1º treino |
| Leg Press 45° (Pés Altos) | 210 kg | 185 kg | −12% | −12% | ainda não (2 treinos) |
| Stiff (RDL) ✋ | 60 kg | 45 kg | −25% | −25% | ainda não (2 treinos) |
| Rosca Inclinada 45° ✋ | 14 kg | 10 kg | −29% | −29% | ainda não (2 treinos) |
| Tríceps Francês ✋ | 16 kg | 12,5 kg | −22% | −22% | ainda não (2 treinos) |
| Remada Baixa Triângulo ✋ | 60 kg | 45 kg | −25% | −25% | ainda não (2 treinos) |
| Supino Máquina | 57,5 kg | 50 kg | −13% | −13% | ainda não (2 treinos) |
| Rosca Direta Barra W ✋ | 26 kg | 20 kg | −23% | −25% | ainda não (2 treinos) |
| Tríceps Testa ✋ | 30 kg | 25 kg | −17% | −17% | ainda não (2 treinos) |
| Elevação Lateral com Halteres ✋ | 12 kg | 10 kg | −17% | −21% | ainda não (2 treinos) |
| Crucifixo Inverso Máquina | 37,5 kg | 35 kg | −7% | −11% | ainda não (2 treinos) |

### 3. Exercícios de pegada caíram mais?

| Grupo | Registros | Queda média (carga) | Queda mediana | Queda média (1RM est.) | Semanas para voltar (mediana) |
|---|---|---|---|---|---|
| Pegada (halter, barra, puxada, remada, rosca) | 10 | −22% | −23% | −23% | — |
| Sem pegada (máquinas, polia de empurrar, leg press) | 4 | −8% | −9% | −9% | 0 |

Sim: os de pegada caíram 14 pontos a mais em média.

### 4. Proporções reais entre exercícios parecidos

1RM estimado (Epley) de cada exercício nas últimas 8 semanas em que foi feito, dividido pelo do exercício de referência do mesmo grupo (o de maior 1RM). Mesma convenção de carga do app: halter = 1 halter; barra, polia, máquina e leg press = total.

| Grupo | Exercício | Equipamento | 1RM est. recente | Proporção |
|---|---|---|---|---|
| Bíceps | Rosca Direta Barra W | barbell | 34,7 kg | referência |
| Bíceps | Rosca Inclinada 45° | dumbbell | 18,2 kg | 0,52 |
| Costas | Remada Baixa Triângulo | cable | 76 kg | referência |
| Costas | Puxada Alta Pronada | cable | 63,3 kg | 0,83 |
| Ombros | Crucifixo Inverso Máquina | machine | 56,3 kg | referência |
| Ombros | Desenvolvimento com Halteres | dumbbell | 28,8 kg | 0,51 |
| Ombros | Elevação Lateral com Halteres | dumbbell | 18 kg | 0,32 |
| Ombros | Elevação Lateral na Polia | cable | 15 kg | 0,27 |
| Peito | Supino Máquina | machine | 72,8 kg | referência |
| Peito | Supino Inclinado com Halteres | dumbbell | 32,9 kg | 0,45 |
| Tríceps | Tríceps Testa | barbell | 40 kg | referência |
| Tríceps | Tríceps Francês | dumbbell | 20,8 kg | 0,52 |

### 5. Calibração: o app × os seus dados

| Pausa | Desconto do app | Sua queda (carga) | Sua queda (1RM est.) | Volta prevista | Sua volta (mediana) |
|---|---|---|---|---|---|
| 24 dias | −9% | −18% | −19% | 1,7 sem | 0 sem (1 de 14 voltaram) |

Como ler: se a sua queda real for bem menor que o desconto do app, o app está conservador demais (e vice-versa).
A queda de carga mostra o que você escolheu levantar; a de 1RM estimado inclui as repetições e mede melhor a força.
Para recalibrar, mude a tabela RETURN_RULES em src/domain/retorno.ts (um lugar só) e rode `npm test`.

_Relatório gerado só na tela, a partir do arquivo indicado. Nada foi gravado nem enviado._

## Aguardando o seu backup

A análise de verdade precisa do **seu** backup, que fica só no seu iPhone e no seu Mac. Passo a passo:

1. **No iPhone**, abra o GymApp › Ajustes (ícone no canto de cima) › **Exportar backup (JSON)**.
   Escolha **AirDrop** e mande para o seu Mac (ou salve em Arquivos › iCloud Drive e abra no Mac).
   O arquivo se chama `gymapp-backup-AAAA-MM-DD.json` e vai parar em **Downloads** no Mac.
2. **No Mac**, escolha um dos caminhos:
   - **(a) Com o Claude (mais fácil):** abra o app Claude, inicie uma sessão do Claude Code na pasta do repositório
     `gymapp` e peça: *"Rode a análise de cargas no meu backup que está em Downloads e recalibre o motor de volta
     de afastamento com os resultados."* Ele roda o script, mostra o relatório e propõe os ajustes numa branch
     com PR, como sempre.
   - **(b) Sozinho, no Terminal:** abra o Terminal, entre na pasta do repositório (`cd` e arraste a pasta para a
     janela), rode uma vez `npm ci` e depois:

     ```bash
     npx jiti scripts/analisar-cargas.ts ~/Downloads/gymapp-backup-AAAA-MM-DD.json
     ```

     (troque `AAAA-MM-DD` pela data do arquivo). O relatório aparece na tela.
3. **Cuidados com o arquivo:**
   - ele **nunca sai do Mac**: o script não usa a internet;
   - **não coloque o backup dentro da pasta do repositório** e **nunca faça commit dele** (o repositório é público
     e o arquivo tem todo o seu histórico);
   - se quiser guardar o relatório, salve fora do repositório, por exemplo:
     `npx jiti scripts/analisar-cargas.ts ~/Downloads/gymapp-backup-AAAA-MM-DD.json > ~/Desktop/analise-cargas.md`.

Enquanto o seu backup não é analisado, o app usa os valores da literatura descritos em `docs/CARGA-RETORNO.md`.
