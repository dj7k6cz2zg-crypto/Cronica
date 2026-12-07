# Crônica

Aplicativo pessoal de saúde, hábitos e performance, com progressão de RPG. Feito como PWA para iPhone: instala pela Tela de Início, funciona offline e guarda tudo só no aparelho. Não tem conta, assinatura nem servidor.

## Instalar no iPhone

1. Abra o endereço publicado **no Safari**.
2. Toque em **Compartilhar** (quadrado com seta) → **Adicionar à Tela de Início** → **Adicionar**.
3. Abra o Crônica pelo ícone. Depois do primeiro carregamento, ele funciona sem internet.

> O app instalado na Tela de Início tem um armazenamento separado do Safari. Use sempre o ícone e exporte backups de vez em quando em **Ajustes → Backup → Exportar**. A cópia pode ficar no app Arquivos ou no iCloud Drive.

## Instalar no Android

- **Pelo Chrome:** abra o mesmo link no Chrome e toque em ⋮ → **Instalar app**.
- **Pelo APK:** baixe https://github.com/dj7k6cz2zg-crypto/Cronica/releases/latest/download/cronica.apk, abra o arquivo e permita "instalar apps desta fonte".
  - O APK abre o app publicado em tela cheia, então as atualizações chegam sozinhas, como no iPhone.
  - O backup é salvo num arquivo que você escolhe.
  - **Nunca fica desatualizado:** ao abrir, o app compara a versão instalada com a última publicada. Se estiver velha, uma tela de **atualização obrigatória** cobre o app. Num toque, ele baixa a versão nova e abre o instalador do Android, onde a pessoa toca em **Instalar** (o Android sempre pede esse toque para apps fora da Play Store). Nos APKs antigos, a tela leva ao download.
  - O APK é gerado pelo GitHub Actions (`.github/workflows/android.yml`) a cada mudança em `android/`. Ele é sempre assinado com a mesma chave (`android/app/cronica.keystore`), para que versões novas instalem por cima sem apagar os dados.

## O que tem

- **Conversa inicial**, uma pergunta por tela: **até 3 objetivos**, em ordem de importância (ganhar massa, perder gordura, mais saúde e energia, dormir melhor, mais foco, aprender algo novo, **parar com um hábito ruim** ou crescer no trabalho), prioridades, o que é fácil e o que é difícil, atividades físicas com frequência e dias, **rotina** (dias e horário de trabalho, a que horas acorda e dorme, e a folga, se for diferente; na folga, cada horário pode ser **"Varia"**, e aí os itens presos ao acordar ou ao dormir aparecem como "ao acordar" ou "antes de dormir", sem hora fixa), vontades a acompanhar e detalhes práticos (meta de água, dias da salada, horário de desacelerar). Não existe opção de "dia corrido": o objetivo é criar hábito encaixando as missões no tempo livre real. Dá para voltar, pular e rever tudo depois.
- **Tempo livre e horários**: com a rotina, o app calcula as janelas livres (por exemplo, "06:30–08:00 e 17:30–23:00") e encaixa cada missão num horário. O treino vai logo depois do expediente, ou antes do trabalho se você escolher isso na pergunta das atividades; estudo e idioma vão na janela da noite, sem bater com o treino; a leitura fica antes de desacelerar, e desacelerar fica 30 min antes de dormir. A luz natural vai logo depois de acordar, a salada no almoço e a tarefa mais importante no começo do expediente. Nos dias de folga, os horários são outros. O tamanho do estudo (15, 20 ou 30 min) depende de quanto tempo sobra à noite.
- **Crescer no trabalho**: com esse objetivo, a conversa inicial pergunta "No trabalho, o que você quer melhorar?". Cada frente escolhida vira uma missão no horário do expediente:
  - **coisas importantes**: *Avance a tarefa mais importante*, no começo do expediente;
  - **coisas demoradas**: *Dedique 45 min à tarefa demorada*, logo em seguida;
  - **simples e rápidas**: *Zere 3 tarefas rápidas*, com contador, depois do almoço;
  - **mensagens e reuniões**: *Responda mensagens em 2 blocos*;
  - **pessoas e contatos**: *Faça um contato profissional*, 2× por semana;
  - **aprender da área**: *Aprenda algo da sua área 20 min*, no tempo livre.
  As quatro primeiras vêm marcadas. Tudo isso alimenta Prosperidade, junto com Foco, Disciplina ou Inteligência.
- **Trocar** no plano troca o item por outro da mesma área que ainda não esteja no plano. O botão só aparece quando existe alternativa livre.
- **Parar com um hábito ruim**: com esse objetivo, a pergunta das vontades vira "Qual hábito você quer parar?" e passa a ser obrigatória. Cada hábito escolhido entra no checklist como "Um dia sem fumar", "Um dia sem doce" etc., para marcar no fim do dia, antes de desacelerar. A chaminha mostra a sequência de dias limpos. O objetivo também traz água, caminhada e rotina de sono. Na hora da vontade, valem o botão "Quero fumar" e as trocas. Se cedeu, feche o dia com honestidade: vale 0 XP, não desconta nada e o dia fica fechado como recaída.
- **Plano de ação**: no fim da conversa inicial, o plano aparece em blocos curtos. Primeiro, **para subir de nível**: quanto XP por dia você ganha cumprindo o checklist (já com o bônus do dia completo) e em quantos dias o nível geral e cada atributo sobem. Depois vêm **seu dia de trabalho** como linha do tempo (horário, missão e XP por atributo), o que muda em outros dias e na folga, e **ajustar itens**, para trocar ou tirar.
- **Vários objetivos ao mesmo tempo**: por exemplo, ganhar massa e crescer no trabalho. Os itens de cada objetivo se intercalam por importância, sem repetir (a água entra uma vez, com a maior meta), e o motivo de cada item cita o objetivo que o trouxe. São 6 itens por dia, +1 por objetivo extra.
- **Checklist diário**: o objetivo vira missões concretas do dia. Para "perder gordura", por exemplo: *Treine 45 min* (na modalidade que você informou; sem nenhuma, o app propõe funcional 3×/semana), *Coma salada*, *Beba 2 L de água*, *Coma pelo menos 1 fruta*, *Caminhe 30 min* e *Desacelere às 22:30*. São 6 itens por dia (+1 por objetivo extra e por frente de trabalho além de 4), e cada um pode ser trocado ou removido.
  - A tela **Hoje** é o checklist: mostra "3 de 5 feitas", uma caixa para marcar cada item e o próximo recomendado com a etiqueta **agora**.
  - **Contadores**: na água você toca **+250 ml** a cada copo, e "Proteína em 3 refeições" conta uma refeição por toque. Quando bate a meta, o item se marca sozinho.
  - **Treino**: marcar abre o treino do dia (a lista de exercícios para ticar) e pergunta a intensidade.
  - **Bloco de foco**: marcar abre o cronômetro.
  - **Dia completo**: todos os itens marcados rendem **+20 XP de bônus**, com uma celebração. Desmarcar um item retira o bônus.
- **Aprendizado e trabalho**: as áreas "Aprendizado e estudos", "Trabalho e carreira" e "Finanças" aparecem nas prioridades, no que é fácil e no que é difícil. Elas geram itens como *Estude 20 min*, *Leia 20 min*, *Pratique um idioma 15 min*, *Avance a tarefa mais importante* e *Anote os gastos do dia*.
- **XP por atributo em cada item**: o checklist mostra o símbolo de cada atributo e quanto o item dá para ele. Exemplos: proteína dá Força +5 e Vitalidade +5; fruta, Vitalidade +8 e Disciplina +2; luta, Força, Vitalidade, Foco e Disciplina. Tocar no item mostra a divisão com os nomes.
- **Barra de baixo**: o que não está no checklist, ou seja, as vontades seguradas, as atividades fora do plano e as boas escolhas.
- **Missões**: criar, editar, pausar e arquivar sem apagar o histórico. Missões pausadas ou arquivadas não geram XP. Ao rever as respostas, missões que você editou ou pausou são mantidas.
- **Ficha**: nível geral e seis atributos: Força, Vitalidade, Disciplina, Foco, Inteligência (estudo, leitura, idiomas) e Prosperidade (trabalho, carreira, finanças), o que contribuiu para cada um, em que você evoluiu, o que está funcionando e o próximo desafio.
- **Desafio adaptativo**: a revisão semanal propõe subir só com regularidade e esforço "tranquilo", e oferece outro dia ou gatilho quando não deu. Treino nunca aumenta sozinho.
- **Desafio semanal**: Dupla constante, Variedade ou Retomada, contando o que já foi registrado.
- **Histórico**: cada dia aparece como checklist, com ✓ feito, ✗ não feito e → reagendado, e o selo "Dia completo". Tem também o resumo semanal com números reais e a opção de ocultar cigarro e álcool.
- **Animações**: o selo e a caixa reagem ao toque, há faíscas e contagem de XP, e as barras transbordam ao subir de nível, com a runa de bronze que se abre em ouro. As telas têm transições e os painéis fecham arrastando para baixo. Tudo respeita o "Reduzir Movimento" do iPhone.
- **Backup** em JSON (exportar, importar ou colar), com validação campo a campo e sem duplicar.
- **Demonstração** em `?demo=1`, com dados de exemplo guardados separados dos seus.

## Expansão 3.0: cartas, obstáculos, domínio e Grimório

- **Cartas de missão** (`js/cards.js`): 8 trilhas — hidratação, alimentação, movimento no dia, treino e recuperação, sono, foco e performance, tabaco (opcional) e álcool (opcional, independente). 36 cartas, cada uma uma ação diferente, com critério concreto, “Por que esta missão?” e uma fonte (Guia Alimentar e Guia de Atividade Física do Ministério da Saúde, CDC, Smokefree.gov, NIAAA e artigos com DOI).
- **O que costuma atrapalhar?** (pergunta no cadastro; quem já usa responde num cartão em Hoje ou em Ajustes, sem refazer tudo). Mesmo objetivo, obstáculos diferentes, missões diferentes: “esqueço de comprar” → planejar compras; “compro, mas estraga” → usar o que já tem; “almoço fora” → opção no restaurante de sempre; “já como vegetais” → o hábito vai para manutenção. A escolha é explicada em uma frase, dá para trocar, e o que você recusa não volta.
- **Hoje**: uma missão principal (a que faz sentido agora) e até duas secundárias; as demais e as de manutenção ficam a um toque.
- **Domínio do hábito**: Descobrir → Repetir → Adaptar → Manter, a partir das oportunidades planejadas, das conclusões recentes e do seu “fácil / na medida / pesado”. O app propõe; você aceita, mantém ou adia. Em Adaptar você escolhe uma rota (outro contexto ou versão para dias apertados); em Manter o hábito sai das prioridades do dia, não cobra falta e continua rendendo XP.
- **Um dia sem fumar/beber**: “Bateu vontade agora”, estratégia favorita a um toque, “ajudou / não ajudou”, observações dos seus dados (com poucos registros, só o que foi registrado) e “Fechar meu dia”.
- **Recaída**: registrar “fumei” ou “bebi” vale 0 XP e não apaga nada (antes custava −10/−6; registros antigos ficam como estavam). Vencer a vontade continua limitado a uma recompensa por dia.
- **Patentes** não endurecem mais as missões sozinhas, nem impõem intensidade: treino leve fica leve. Quem tinha missões endurecidas na 2.9 volta ao que o plano definia. XP de treino conta até o tempo planejado.
- **Capítulo da semana** (o desafio semanal) e **Grimório** na Ficha: selos, etapas de domínio, estratégias e marcos, com as ações que os originaram, o que o app aprendeu dos seus registros e uma anotação sua.
- **Carta da semana** (3.0.1): toda semana uma carta nova para experimentar por 7 dias, das trilhas que fazem sentido para você (preferindo as dos seus obstáculos). Não repete nas 6 semanas seguintes nem traz o que você recusou. No fim do teste, você decide se ela fica. Em Hoje aparece um convite por vez: fim de teste, evolução de domínio, carta da semana ou revisão.
- **Capítulo da semana** sugere combinar ações que você escolheu, de trilhas diferentes (ex.: água na primeira pausa em 2 dias e vegetal em 2 dias).
- **Experiência e local do treino** (cadastro e “O que costuma atrapalhar”): começando, retomando ou regular; em casa, academia, ao ar livre ou varia. Mudam a proposta inicial (ex.: começando em casa → funcional 2× de 30 min) e o texto das cartas de treino.
- Quem acompanha álcool vê o aviso de cuidado com fontes (MedlinePlus/NIH e CAPS do Ministério da Saúde).
- **Quando você bebe ou fuma** (3.0.3): só no fim de semana, em festas, em dias específicos, só quando bebe ou todo dia. As missões de álcool e cigarro aparecem só nesses dias, e a pergunta de dificuldade é sobre não beber/fumar nessas ocasiões — sem tom de dependência. O aviso médico só aparece para quem bebe quase todo dia.
- **Hoje** mostra as missões do dia numa lista só, a de agora primeiro, com o porquê. Hábitos dominados ficam na mesma lista como “já é seu · opcional”.
- **3.0.8 — sem perder o que você conquistou**: falta não tira XP (perde-se o bônus do dia e a sequência); a quest de sequência expira e recomeça sem custo; dia sem nenhum registro é “sem registro”, não falha. Recaída registrada à noite não apaga a escolha da manhã; só anula o “dia sem” daquele dia, que volta se a recaída for desfeita.
- **Telas com papel claro**: Hoje (a de agora + duas, Quest e Capítulo numa linha), Missões (plano, Quests e Capítulo), Ficha (evolução, marcos que contam a própria história, Grimório) e Histórico (balanço e padrões observados).
- **Revisão da semana** uma vez só, no domingo: o que aconteceu, estratégias que você avaliou, esforço de cada missão, ajustes e o próximo Capítulo (com nome: “Fonte Clara”, “Ritmo de Ferro”…). Capítulos concluídos viram páginas do Grimório com datas e ações reais.
- **Retomada**: depois de dias sem abrir, o Crônica sugere uma ação conhecida no horário em que você costumava fazê-la.
- **Cartas**: tipo de ação, versão mínima (“colocar um ingrediente na lista”), ações semanais que voltam até serem feitas, justificativa curta (“Você escolheu… e 12:30 cabe no seu tempo livre”), e “Ajustar esta sugestão” com motivo. Perguntas novas: como é o trabalho (sentado, em pé, em movimento); quem dorme de dia (turno) desacelera antes do seu sono, mesmo de manhã.
- **Estabilidade**: instalação offline atômica (núcleo inteiro ou nada), página e scripts sempre da mesma versão, atualização só quando nenhum painel está aberto (o foco continua), gravação que falha não vira conquista, duas abas se mantêm iguais. Backup exportado como “PRIVADO”.
- XP, patentes, prazos e emblemas são **regras de jogo**, não recomendações de saúde.

## 3.1 — Diário das atividades

Cada atividade tem três camadas: **registrar** (um toque, como sempre), **detalhar** (opcional: 2–3 campos e o resto recolhido em “Mais detalhes”) e **reaproveitar** (modelos e favoritas). Detalhar não vale XP; o XP continua decidido pelo Crônica.

- **Treino**: “Concluir como planejado” ou “Fiz diferente” (nome, grupos musculares, tempo, esforço, exercícios com séries, repetições e carga em kg, lb, corporal, elástico, tempo ou máquina; vírgula decimal; vazio ≠ zero). O plano da semana nunca é reescrito: o registro guarda o que foi previsto e o que foi feito. Modelos são cópias — mudar um modelo não altera treinos antigos. “Outra modalidade” com nome livre (ex.: Futebol de quarta) e região trabalhada na mobilidade, yoga e pilates. Se um modelo seu bate com o plano do dia, o treino pergunta “Quer repetir seu modelo…?”. Mais de uma sessão no dia, “Repetir” um treino anterior e, no treino do dia, a linha “Último treino marcado como costas: há 5 dias”.
- **Outras trilhas**: água (ocasião, encher a garrafa é preparação e não conta como beber, recipientes), refeição (o quê, onde, o que fez; favoritas a um toque), movimento, sono (“na cama” só com hora de deitar e acordar), foco (pausar, “fui interrompido”, próximo passo e “continuar de onde parei”), leitura/estudo/organização e vontades por ocasião (favorita por ocasião).
- **Um registro, várias leituras**: o mesmo evento aparece em Hoje, Histórico › Diário (filtros por período, área, grupo e exercício; comparações só entre registros medidos do mesmo jeito), Ficha e Grimório. Corrigir no Histórico recalcula o XP sem duplicar.
- **O Crônica aprende sem adivinhar**: quando algo se repete (mesmo treino, mesma refeição, mesma ocasião de água, mesmo horário de caminhada), um convite pergunta se vira modelo ou atalho, com “Por que isto apareceu?”. Respostas: aceitar, “Não cabe hoje”, “Já faço isso”, “Não sugerir novamente” — tudo reversível em Ajustes › Decisões que você tomou.
- Rascunhos são guardados só quando você escreveu algo; o painel fica aberto ao atualizar.

## Lembretes (3.1.6)

Em **Ajustes › Lembretes**. O Crônica decide os lembretes pelo plano: a hora de cada missão e, para quem acompanha água, toques a cada ~3 h acordado. Nunca no horário de sono, nunca sobre cigarro ou álcool (lembrar provoca vontade), nada para o que “já é seu”, e o que já foi feito não toca.

- **Android (APK)**: lembretes nativos, sem servidor. O Crônica manda ao aparelho a agenda dos próximos 7 dias; o Android toca na hora mesmo com o Crônica fechado e volta a armar depois de reiniciar. Cada mudança (marcar feito, mudar o plano) reenvia a agenda.
- **iPhone (3.1.7)**: um site instalado não agenda notificações sozinho. O Crônica usa o app gratuito **ntfy** (sem cadastro): a pessoa instala, assina um canal aleatório gerado pelo Crônica e manda um teste. A cada abertura, o Crônica agenda no ntfy.sh os lembretes das próximas 24 h, sem repetir os já enviados; o ntfy entrega na hora com tudo fechado. Os textos passam pelo ntfy.sh (dá para esconder o nome da missão); cigarro e álcool nunca vão. Um lembrete já agendado toca mesmo se a missão for feita antes.
- **Calendário (alternativa sem instalar nada)**: os mesmos lembretes como eventos semanais com alerta. O Calendário não sabe o que já foi feito.

## Corrente, volta, chefe e baú (3.1.9)

- **Corrente de hábitos**: no detalhe de uma missão, “Faço logo depois de…” prende uma missão a outra que você já faz. Em Hoje, a próxima da corrente aparece logo abaixo da anterior e, ao concluir uma, o aviso oferece a próxima. Corrente inteira feita no mesmo dia: **+5 XP** (uma vez por dia; desfazer tira).
- **Nunca falhe duas vezes**: quando uma missão foi perdida da última vez que estava marcada, ela aparece como “de volta · +5 XP”. Voltar vale o bônus; faltar continua sem tirar nada.
- **Chefe do capítulo**: o Capítulo da semana vira uma batalha. Cada ação que conta é um golpe na vida do chefe (o nome vem da trilha). Vencer = capítulo cumprido; se a semana acabar antes, ele só foge, sem custo.
- **Baú surpresa**: cada quest diária zerada abre um baú com uma relíquia (comum, rara, épica ou lendária), sempre a mesma para aquele dia. A coleção fica na Ficha (Relíquias · N/20) e é lida dos próprios registros. Relíquias não valem XP.

## Quests, patentes e marcos

- **Quest diária**: o checklist do dia. Zerada (todos os itens) dá bônus de XP conforme a patente.
- **Quest**: firme 5, 10, 15, 30 ou 60 dias seguidos zerando a quest diária. Falhou um dia: a contagem zera e custa XP (até −30). Desistir também custa, exceto no dia em que foi firmada. Completou: selo + 5 XP por dia da quest.
- **Quest da semana**: combinação de duas ações na semana (antes "desafio").
- **Patentes**: Aprendiz (Nv 1), Escudeiro (5), Cavaleiro (10), Campeão (20), Lenda (30). A cada uma, o bônus diário sobe (20→50 XP) e faltar pesa mais (50%→80% do XP da missão). As missões não mudam sozinhas (desde a 3.0).
- **Marcos**: molduras do nível e emblemas desbloqueados por nível, atributos e selos. Escolha em Ficha › Aparência; uma vez conquistados, ficam.

## Faltas custam XP

O app é um pouco punitivo, para pesar, mas sem tirar a vontade de voltar:

- **Missão não feita no dia** (treino, salada, "Um dia sem…", tarefa do trabalho…): perde **metade do XP** que ela daria, nos mesmos atributos. Exemplo: treino de 60 min não feito, −8 XP (Força, Vitalidade, Disciplina).
- **Meta com contador começada e não batida** (ex.: 1,5 de 2 L de água): perde só **¼** do XP.
- **Recaída** registrada: 0 XP desde a 3.0 (era −10/−6; os registros antigos continuam como estavam).
- **Pode cair de nível.** A barra nunca fica abaixo de zero.
- As faltas são cobradas ao abrir o app no dia seguinte, com um aviso do que faltou e se algum atributo caiu de nível.
- **Não é cobrado:**
  - o dia de criação da missão;
  - itens reagendados;
  - missões pausadas;
  - dias anteriores à ativação do recurso;
  - o "Um dia sem…" quando a recaída já foi registrada.
  - No máximo 7 dias para trás são cobrados de uma vez.
- O menu de cada missão mostra quanto ela custa se faltar. O resumo da semana mostra faltas e recaídas.

## Regras de XP

O XP é sempre decidido pelo app, nunca escolhido pela pessoa. Cada tipo de atividade tem:

- **um perfil de efeito**: quais atributos desenvolve e em que proporção. Exemplos: Luta = Força 40% · Vitalidade 30% · Foco 20% · Disciplina 10%; Yoga = Vitalidade 40% · Foco 35% · Força 25%; Musculação = Força 70% · Vitalidade 20% · Disciplina 10%;
- **uma regra de valor**:
  - atividades físicas e mentais: valor proporcional à duração e à intensidade relatada (Leve ×0,75, Moderada ×1, Intensa ×1,3), entre 5 e 40 XP por sessão, com teto diário de 60 XP para exercício e 40 XP para atividades de mente (estudo, leitura, idioma);
  - hábitos: valor fixo. Meta de água do dia 10 XP, salada/fruta/proteína 10, desacelerar 10, luz natural 8, bloco de foco 10 (até 4 por dia), organização 8. Passar da meta não dá XP extra;
  - checklist completo no dia: +20 XP de bônus, divididos pelos atributos das missões do dia;
  - vontades seguradas: a primeira do dia vale 15 XP, e as seguintes ficam como conquista, sem XP;
  - boa escolha fora do plano: 5 XP, até 3 por dia, com efeito pela categoria.

O XP de cada registro é dividido entre os atributos (método do maior resto, sempre somando o total exato) e entra **uma vez** no total geral. Há 100 XP por nível, tanto no geral quanto em cada atributo. Exemplo: Disciplina 190 XP (nível 2, 90/100) + 15 = 205, nível 3 com 5/100.

Cada ação gera um registro com id próprio, e toques repetidos em menos de 1,5 s são ignorados. Desfazer recalcula totais, barras e níveis, e devolve o XP do teto diário para o registro seguinte do mesmo grupo.

## Atividades físicas e treinos

- Na conversa inicial e em **Ajustes → Atividades físicas** você escolhe as modalidades: musculação, luta, yoga, corrida, natação, ciclismo, funcional, pilates, esporte coletivo ou caminhada. Para cada uma, informa quantas vezes por semana pratica, os dias (opcional; se ficarem em branco, o app distribui) e a duração típica.
- Cada dia pode ter **o seu treino** (por exemplo, "Treino A — Peito e tríceps", com um exercício por linha).
- Ao concluir, o app mostra o treino do dia em uma lista que dá para marcar, e pergunta a duração e a intensidade. A prévia mostra o XP e como ele se divide entre os atributos.
- Para remover uma atividade, use "Remover da rotina": a missão é arquivada e o histórico continua.
- O botão **Atividade** registra uma sessão fora do plano. Se aquela atividade estava marcada para hoje, o registro conclui a sessão planejada, sem registro duplo.

## Vontades acompanhadas

Cigarro, álcool, doce, fast food e rolagem no celular. Cada uma é independente e começa desligada. Cigarro e álcool são privados e podem ser ocultados nos resumos.

Quando a vontade bate, você toca no botão ("Quero fumar", "Quero doce"…) e o app **age**:

1. Explica que a vontade é uma onda curta. A fissura de nicotina costuma durar de 3 a 5 minutos; a de doce, de 10 a 15, e muitas vezes é sede ou cansaço.
2. Oferece **trocas concretas**, cada uma com o porquê:
   - **cigarro**: respirar fundo 10 vezes, beber água com gás gelada, caminhar rápido ou subir escadas por 5 min, mastigar chiclete sem açúcar ou cenoura, esperar 5 min observando a vontade;
   - **álcool**: trocar por uma bebida sem álcool, comer algo com proteína (fome, raiva, solidão e cansaço aumentam a vontade), sair do lugar por 10 min, mandar mensagem para alguém;
   - **doce**: comer uma fruta, beber água ou chá, caminhar, escovar os dentes, ou, como versão menos pior, dois quadradinhos de chocolate 70%;
   - **fast food**: lanche rápido feito em casa, um copo de água e 10 min de espera, comer algo com proteína, planejar a versão caseira;
   - **rolagem no celular**: deixar o celular em outro cômodo por 15 min, alongar, ler 5 páginas, resolver uma tarefa de 2 min.
3. Trocas com duração têm cronômetro.
4. No fim:
   - **"A vontade passou"** dá Disciplina (15 XP na primeira do dia) **mais 5 XP da troca**, nos atributos dela (até 5 trocas por dia);
   - **"Cedi desta vez"** pede confirmação e registra a recaída ("Fumei", "Bebi", "Comi doce"…) com **0 XP** — informação honesta, sem desconto. O "Um dia sem…" daquele dia fica fechado como recaída. Uma recaída marcada por engano pode ser desfeita no Histórico.

Com até duas vontades ativas, cada uma tem seu botão na barra; com mais, elas ficam agrupadas em "Vontade".

## Migração da Trilha

O Crônica lê o formato antigo `trilha-v1` (`missions`, `logs`, `profile`):

- Registros antigos sem id recebem um id estável, calculado a partir do conteúdo, então importar duas vezes não duplica.
- Atributos antigos (Inteligência, Prosperidade e qualquer outro) são preservados com o XP.
- Missões antigas entram **pausadas**, para não poluir o novo plano.

**Importante:** o endereço novo não consegue ler o armazenamento do endereço antigo. Os dados vêm por arquivo ou texto, em Ajustes → Backup (Importar ou Colar dados). Se a Trilha estiver publicada no mesmo domínio do Crônica, a migração acontece automaticamente na primeira abertura, e a chave antiga é mantida.

## Executar localmente

Não há etapa de build: são arquivos estáticos.

```bash
python3 -m http.server 8080
# abra http://localhost:8080
```

## Testes

```bash
npm test          # regras do núcleo (XP, níveis, plano, sequências, desafios, importação)
npm run e2e       # navegador (Playwright + Chromium) em tela de iPhone
```

## Publicar

Qualquer hospedagem estática com HTTPS serve. O service worker exige HTTPS.

- **GitHub Pages**: Settings → Pages → *Deploy from a branch* → escolha a branch e a pasta `/ (root)`. O app usa caminhos relativos e funciona em subpasta (`usuario.github.io/cronica/`).
- **Netlify / Cloudflare Pages / Vercel**: publique a pasta inteira, sem comando de build.

**Toda mudança publicada chega a todos os aparelhos.** Antes de publicar:

```bash
npm run versao   # sobe a versão em sw.js, js/app.js e package.json
npm test         # falha se arquivos do app mudaram sem subir a versão
```

Nos aparelhos, o app procura versão nova ao abrir, ao voltar para a tela, ao reconectar e a cada 30 min de uso. Quando encontra, baixa os arquivos direto do servidor (sem reaproveitar cache antigo do navegador), recarrega sozinho e mostra "Crônica atualizado para a versão X". Aparelhos parados em versões antigas também são recarregados assim que a versão nova é instalada.

## Estrutura

```
index.html            página, metadados do iPhone e ícones SVG
manifest.webmanifest  instalação (nome, ícones, cores)
sw.js                 cache offline
css/app.css           identidade visual
js/engine.js          regras puras (testáveis): XP, missões, plano, desafios, backup
js/app.js             interface
js/anim.js            animações
js/store.js           armazenamento local (chave cronica-v2)
js/util.js            datas locais e utilidades
fonts/                Cinzel e EB Garamond (licença OFL), embutidas para uso offline
icons/                ícone próprio (SVG + PNG)
tests/                testes
```
