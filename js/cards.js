// Cartas de missão do Crônica: oito trilhas, cada carta uma ação diferente de verdade.
// Só dados — a lógica (plano, domínio, XP) fica em engine.js.
//
// Campos da carta:
//   trail     trilha (TRAILS)
//   ref       usa um item que já existia no plano (agua, salada, sono, foco, treino…)
//   activity  tipo de atividade (define XP e atributos em engine.js)
//   days      all | work | off | weekly | train | rest | habit (dias em que você costuma beber/fumar)
//             | habitFirst (1º desses dias) | habitAfter (dia seguinte ao último)
//   type      preparar | praticar | refletir | oportunidade (registrar quando acontece)
//   min       versão mínima: ainda conta como feito, vale metade do XP
//   byWork    texto para quem trabalha em pé ou em movimento
//   tags      'contexto' (levar o hábito a outro lugar) ou 'corrido' (versão para dias apertados)
//   ask       o que perguntar ao concluir (fica no Grimório)
//   alt       versão para quem informou mobilidade limitada
//   src       fonte em SOURCES (a fonte sustenta o "why", não o XP)

export const SOURCES = {
  guiaAlimentar: { label: 'Guia Alimentar para a População Brasileira — Ministério da Saúde, 2014', url: 'https://bvsms.saude.gov.br/bvs/publicacoes/guia_alimentar_populacao_brasileira_2ed.pdf' },
  guiaAtividade: { label: 'Guia de Atividade Física para a População Brasileira — Ministério da Saúde, 2021', url: 'https://bvsms.saude.gov.br/bvs/publicacoes/guia_atividade_fisica_populacao_brasileira.pdf' },
  cdcAgua: { label: 'CDC — Water and Healthier Drinks', url: 'https://www.cdc.gov/healthy-weight-growth/water-healthy-drinks/index.html' },
  cdcSono: { label: 'CDC — About Sleep', url: 'https://www.cdc.gov/sleep/about/index.html' },
  smokeGatilhos: { label: 'Smokefree.gov — Know Your Triggers', url: 'https://smokefree.gov/challenges-when-quitting/cravings-triggers/know-your-triggers' },
  smokeVontade: { label: 'Smokefree.gov — How to Manage Cravings', url: 'https://smokefree.gov/challenges-when-quitting/cravings-triggers/how-manage-cravings' },
  smokeDeslize: { label: 'Smokefree.gov — Slips and Relapses', url: 'https://smokefree.gov/stay-smokefree-good/stick-with-it/slips-relapses' },
  niaaaDicas: { label: 'NIAAA Rethinking Drinking — Tips to try', url: 'https://rethinkingdrinking.niaaa.nih.gov/thinking-about-change/tips-try' },
  niaaaGuia: { label: 'NIAAA — Rethinking Drinking (PDF)', url: 'https://www.niaaa.nih.gov/sites/default/files/publications/NIAAA_RethinkingDrinking.pdf' },
  medlineAlcool: { label: 'MedlinePlus (NIH) — How to stop drinking', url: 'https://medlineplus.gov/ency/patientinstructions/000857.htm' },
  caps: { label: 'Ministério da Saúde — CAPS (Centros de Atenção Psicossocial)', url: 'https://www.gov.br/saude/pt-br/composicao/saes/desmad/raps/caps' },
  gollwitzer: { label: 'Gollwitzer (1999), Implementation intentions — American Psychologist', url: 'https://doi.org/10.1037/0003-066X.54.7.493' },
  mark2008: { label: 'Mark, Gudith & Klocke (2008), The cost of interrupted work — CHI', url: 'https://doi.org/10.1145/1357054.1357072' },
  masicampo: { label: 'Masicampo & Baumeister (2011), Consider it done! — J. Pers. Soc. Psychol.', url: 'https://doi.org/10.1037/a0024192' },
};

export const TRAILS = {
  hidratacao: { label: 'Hidratação', icon: 'drop', area: 'hidratacao' },
  alimentacao: { label: 'Alimentação', icon: 'leaf', area: 'alimentacao' },
  movimento: { label: 'Movimento no dia', icon: 'walk', area: 'treino' },
  treino: { label: 'Treino e recuperação', icon: 'dumbbell', area: 'treino' },
  sono: { label: 'Sono', icon: 'moon', area: 'sono' },
  foco: { label: 'Foco e performance', icon: 'hourglass', area: 'foco' },
  tabaco: { label: 'Tabaco', icon: 'shield', area: 'impulsos', impulse: 'cigarro' },
  alcool: { label: 'Álcool', icon: 'shield', area: 'impulsos', impulse: 'alcool' },
};

// Itens que já existiam no plano, por trilha (contam como cartas da trilha).
export const TEMPLATE_TRAIL = {
  agua: 'hidratacao', salada: 'alimentacao', fruta: 'alimentacao', proteina: 'alimentacao', caminhada: 'movimento',
  treino: 'treino', recuperacao: 'treino', sono: 'sono', cafeina: 'sono', luz: 'sono', foco: 'foco', organizacao: 'foco',
  'limpo-cigarro': 'tabaco', 'resist-cigarro': 'tabaco', 'limpo-alcool': 'alcool', 'resist-alcool': 'alcool',
};

export const CARDS = [
  // ---------------- Hidratação
  { id: 'h-garrafa', trail: 'hidratacao', type: 'preparar', min: 'um copo cheio perto de você já vale', name: 'Deixe a garrafa de água à vista no expediente', activity: 'hidratacao', days: 'work', period: 'manha',
    criterion: 'Ao começar o trabalho, encha uma garrafa e deixe na mesa, ao alcance da mão.',
    why: 'Ter água por perto, numa garrafa que você leva consigo, facilita beber ao longo do dia.', src: 'cdcAgua' },
  { id: 'h-pausa', trail: 'hidratacao', type: 'praticar', name: 'Beba um copo de água na primeira pausa', activity: 'hidratacao', days: 'work', period: 'manha', tags: ['corrido'],
    criterion: 'Na primeira pausa do dia (café, banheiro, reunião que acabou), um copo de água antes de voltar.',
    why: 'Ligar a água a uma pausa que já acontece tira a dependência de lembrar — vale mesmo num dia apertado.', src: 'cdcAgua' },
  { id: 'h-almoco', trail: 'hidratacao', type: 'praticar', name: 'Escolha água para acompanhar o almoço', activity: 'hidratacao', days: 'all', period: 'tarde', tags: ['contexto'],
    criterion: 'No almoço, água (com gás ou limão, se quiser) no lugar de refrigerante ou suco adoçado.',
    why: 'Água no lugar de bebidas açucaradas: mata a sede sem calorias.', src: 'cdcAgua' },
  { id: 'h-rua', trail: 'hidratacao', type: 'preparar', min: 'uma garrafa pequena na bolsa', name: 'Leve água para o dia fora de casa', activity: 'hidratacao', days: 'off', period: 'manha', tags: ['contexto'],
    criterion: 'Antes de sair, garrafa cheia na bolsa ou no carro.',
    why: 'Fora da rotina é quando a água some; levar a sua garrafa resolve antes de começar.', src: 'cdcAgua' },

  // ---------------- Alimentação
  { id: 'a-vegetal', trail: 'alimentacao', type: 'praticar', min: 'uma porção pequena, mesmo que seja só um tomate', name: 'Inclua um vegetal de que você gosta', activity: 'alimentacao', days: 'all', period: 'tarde',
    criterion: 'Uma porção de um legume ou verdura que você goste, em qualquer refeição.', ask: { label: 'Qual vegetal?', kind: 'text' },
    why: 'Alimentos in natura, como legumes e verduras, devem ser a base da alimentação.', src: 'guiaAlimentar' },
  { id: 'a-lanche', trail: 'alimentacao', type: 'preparar', min: 'separar uma fruta para levar', name: 'Deixe pronto um lanche para o dia apertado', activity: 'alimentacao', days: 'work', period: 'manha', tags: ['corrido'],
    criterion: 'Separe um lanche de verdade (fruta, castanhas, sanduíche simples) antes de sair.', ask: { label: 'Qual lanche?', kind: 'text' },
    why: 'Decidir antes evita depender do que estiver à mão quando a fome aperta.', src: 'guiaAlimentar' },
  { id: 'a-compras', trail: 'alimentacao', type: 'preparar', min: 'colocar um ingrediente na lista de compras', name: 'Planeje as compras das refeições da semana', activity: 'organizacao', days: 'weekly', period: 'tarde',
    criterion: 'Escolha refeições reais da semana e ponha na lista os ingredientes que faltam para elas.',
    why: 'O Guia recomenda planejar o uso do tempo para dar à alimentação o espaço que ela merece (passo 8); listar as compras das refeições da semana é parte desse planejamento.', src: 'guiaAlimentar' },
  { id: 'a-aproveitar', trail: 'alimentacao', type: 'preparar', min: 'escolher só qual refeição vai usar o que já tem', name: 'Use o que já tem em casa numa refeição escolhida', activity: 'alimentacao', days: 'weekly', period: 'noite',
    criterion: 'Escolha uma refeição da semana e monte o prato com o que já está na geladeira, antes de comprar mais.', ask: { label: 'O que você aproveitou?', kind: 'text' },
    why: 'Planejar as refeições é um dos passos do Guia; decidir qual delas usa o que já está em casa é esse planejamento na prática.', src: 'guiaAlimentar' },
  { id: 'a-restaurante', trail: 'alimentacao', type: 'praticar', name: 'Escolha uma opção prática no restaurante de sempre', activity: 'alimentacao', days: 'work', period: 'tarde', tags: ['contexto'],
    criterion: 'No lugar onde você costuma almoçar, monte um prato com comida feita na hora e um vegetal.', ask: { label: 'Qual foi a opção?', kind: 'text', favorite: true },
    why: 'Fora de casa, prefira lugares que servem refeições feitas na hora (passo 9 do Guia).', src: 'guiaAlimentar' },

  // ---------------- Movimento no dia
  { id: 'm-levantar', trail: 'movimento', type: 'praticar', name: 'Interrompa o tempo sentado', activity: 'movimento', days: 'work', period: 'tarde', tags: ['corrido'],
    criterion: 'A cada hora sentado, levante e se mova por uns 5 minutos: buscar água, ir ao banheiro, alongar.',
    byWork: { 'em-pe': { name: 'Alivie as pernas no trabalho em pé', criterion: 'A cada hora em pé, uns 3 minutos sentado ou alongando panturrilhas e mudando o apoio.' }, movimento: { name: 'Faça uma pausa de verdade no trabalho', criterion: 'No meio do turno, uns 5 minutos parado: água, respiração e alongamento leve.' } },
    alt: { name: 'Interrompa o tempo parado', criterion: 'A cada hora na mesma posição, uns 5 minutos movendo braços, ombros e tronco, como for confortável.' },
    why: 'O Guia recomenda reduzir o tempo sentado e, quando não der para evitar, se movimentar alguns minutos a cada hora.', src: 'guiaAtividade' },
  { id: 'm-trecho', trail: 'movimento', type: 'praticar', min: 'um quarteirão', name: 'Faça a pé um trecho viável do trajeto', activity: 'movimento', days: 'work', period: 'manha', tags: ['contexto'],
    criterion: 'Um ponto antes, a escada em vez do elevador, ou o caminho a pé até a padaria.',
    alt: { name: 'Faça um trecho do trajeto por conta própria', criterion: 'Um trecho que seja viável para você, no seu ritmo e do seu jeito de se deslocar.' },
    why: 'O Guia conta o deslocamento (a pé, de bicicleta, patins ou patinete sem motor) como um dos domínios da atividade física.', src: 'guiaAtividade' },
  { id: 'm-intervalo', trail: 'movimento', type: 'praticar', min: '5 minutos', name: 'Movimente-se 10 min no intervalo', activity: 'movimento', days: 'work', period: 'tarde',
    criterion: 'No intervalo do trabalho, 10 minutos andando, subindo escada ou alongando.',
    alt: { name: 'Alongue-se 10 min no intervalo', criterion: 'Dez minutos de alongamento ou mobilidade sentado, no seu limite de conforto.' },
    why: 'Atividade física pode ser somada em períodos curtos ao longo do dia.', src: 'guiaAtividade' },
  { id: 'm-gosto', trail: 'movimento', type: 'praticar', min: '10 minutos', name: 'Reserve 20 min para uma atividade de que gosta', activity: 'movimento', days: 'off', period: 'qualquer',
    criterion: 'Dança, bicicleta, bola, piscina, passeio com o cachorro — o que for prazeroso para você.',
    byPlace: { casa: 'Em casa: dançar uma playlist, um vídeo de exercício que você curta, brincar com as crianças ou o cachorro.', 'ar-livre': 'Ao ar livre: bicicleta, trilha, bola, nadar ou passear com o cachorro.' }, ask: { label: 'O que você fez?', kind: 'text', favorite: true },
    why: 'Escolher atividades de que você gosta ajuda a manter a prática.', src: 'guiaAtividade' },

  // ---------------- Treino e recuperação
  { id: 't-sessao', trail: 'treino', type: 'praticar', ref: 'treino', name: 'Faça a sessão planejada',
    why: 'Adultos: ao menos 150 min por semana de atividade moderada, e fortalecimento muscular.', src: 'guiaAtividade' },
  { id: 't-esforco', trail: 'treino', type: 'refletir', name: 'Anote um exercício e o esforço que sentiu', activity: 'registroTreino', days: 'train', period: 'noite', tags: ['contexto'],
    criterion: 'Depois do treino: um exercício e o esforço de 0 a 10 (5–6 = moderado, dá para conversar com algum esforço).', ask: { label: 'Exercício e esforço', kind: 'rpe' },
    why: 'A escala de esforço de 0 a 10 é um jeito simples de acompanhar a intensidade: 5–6 é moderado, quando ainda dá para conversar, com dificuldade.', src: 'guiaAtividade' },
  { id: 't-descanso', trail: 'treino', type: 'praticar', name: 'Cumpra o descanso previsto', activity: 'descanso', days: 'rest', period: 'noite',
    criterion: 'Dia sem treino pesado. Caminhada leve ou alongamento valem; repetir o treino não.',
    why: 'Recuperação faz parte do plano. Aqui o XP é pelo descanso — treino além do planejado não ganha mais.', src: 'guiaAtividade' },
  { id: 't-revisao', trail: 'treino', type: 'refletir', min: 'uma coisa para manter', name: 'Revise a semana de treino', activity: 'organizacao', days: 'weekly', period: 'noite',
    criterion: 'Olhe o que fez na semana e decida uma coisa para manter e uma para ajustar.', ask: { label: 'O que vai manter?', kind: 'text' },
    why: 'Acompanhar quanto e com que intensidade você treina ajuda a progredir sem exagero.', src: 'guiaAtividade' },

  // ---------------- Sono
  { id: 's-desacelerar', trail: 'sono', type: 'praticar', ref: 'sono', name: 'Inicie a desaceleração',
    why: 'Uma rotina antes de deitar, todos os dias, ajuda a dormir melhor.', src: 'cdcSono' },
  { id: 's-telas', trail: 'sono', type: 'praticar', min: 'deixar o celular longe da cama', name: 'Encerre as telas no horário', activity: 'sono', days: 'all', period: 'noite', time: 'screens', tags: ['corrido'],
    criterion: 'No horário, celular e TV desligados (ou fora do quarto) até dormir.',
    why: 'Desligar aparelhos eletrônicos pelo menos 30 minutos antes de deitar ajuda o sono.', src: 'cdcSono' },
  { id: 's-ambiente', trail: 'sono', type: 'preparar', min: 'apagar uma luz forte e fechar a cortina', name: 'Prepare o quarto para dormir', activity: 'sono', days: 'all', period: 'noite', tags: ['contexto'],
    criterion: 'Quarto escuro, silencioso e numa temperatura confortável antes de deitar.',
    why: 'Um quarto silencioso, escuro e confortável favorece o sono.', src: 'cdcSono' },
  { id: 's-acordar', trail: 'sono', type: 'praticar', name: 'Acorde no seu horário de sempre', activity: 'sono', days: 'all', period: 'manha', time: 'wake',
    criterion: 'Levantar até 30 min do horário que você definiu, inclusive na folga.',
    why: 'Deitar e acordar no mesmo horário todos os dias, inclusive nos fins de semana.', src: 'cdcSono' },

  // ---------------- Foco e performance
  { id: 'f-primeira', trail: 'foco', type: 'preparar', min: 'escrever só o verbo da primeira ação', name: 'Defina a primeira ação da tarefa principal', activity: 'organizacao', days: 'work', period: 'manha', tags: ['corrido'],
    criterion: 'Escreva “quando eu ___, vou ___” para o primeiro passo concreto da tarefa mais importante.', ask: { label: 'Qual é a primeira ação?', kind: 'text' },
    why: 'Planos do tipo “quando X, faço Y” ajudam a começar o que você já decidiu fazer.', src: 'gollwitzer' },
  { id: 'f-bloco', trail: 'foco', type: 'praticar', ref: 'foco', name: 'Faça um bloco protegido',
    why: 'Interrupções fazem o trabalho render com mais estresse e pressão; um bloco protegido reduz isso.', src: 'mark2008' },
  { id: 'f-retomar', trail: 'foco', type: 'praticar', name: 'Retome depois de uma interrupção', activity: 'organizacao', days: 'work', period: 'tarde', tags: ['contexto'],
    criterion: 'Ao ser interrompido, anote em uma linha onde parou e qual é o próximo passo; depois, volte por ele.',
    why: 'Interrupções custam caro em estresse; deixar o próximo passo anotado facilita voltar.', src: 'mark2008' },
  { id: 'f-amanha', trail: 'foco', type: 'preparar', min: 'uma linha para a tarefa mais importante', name: 'Deixe anotado o próximo passo para amanhã', activity: 'organizacao', days: 'work', period: 'tarde',
    criterion: 'Antes de encerrar o trabalho, escreva o próximo passo concreto de cada tarefa aberta.', ask: { label: 'Próximo passo', kind: 'text' },
    why: 'Fazer um plano concreto para o que ficou pendente reduz a interferência dessas tarefas na cabeça.', src: 'masicampo' },

  // ---------------- Tabaco (opcional)
  { id: 'tb-gatilho', trail: 'tabaco', type: 'refletir', name: 'Identifique um gatilho de hoje', activity: 'autocontrole', days: 'habit', period: 'noite', tags: ['corrido'],
    criterion: 'Anote uma situação em que a vontade apareceu (ou apareceria): café, estresse, depois de comer…', ask: { label: 'Qual gatilho?', kind: 'text' },
    why: 'Conhecer seus gatilhos e ter estratégias para eles ajuda a controlar a vontade.', src: 'smokeGatilhos' },
  { id: 'tb-resposta', trail: 'tabaco', type: 'preparar', name: 'Prepare sua resposta para um gatilho', activity: 'autocontrole', days: 'habitFirst', period: 'tarde', tags: ['contexto'],
    criterion: 'Para o gatilho mais comum, escolha a estratégia que vai usar: ela vira sua favorita e fica a um toque na próxima vontade.', ask: { label: 'Qual é o gatilho e qual estratégia vai usar?', kind: 'strategy' },
    why: 'Ter um plano pronto para a vontade ajuda a atravessá-la.', src: 'smokeVontade' },
  { id: 'tb-estrategia', trail: 'tabaco', type: 'oportunidade', ref: 'resist-cigarro', name: 'Use sua estratégia quando a vontade de fumar aparecer',
    why: 'Ter estratégias para a vontade ajuda a controlá-la.', src: 'smokeVontade' },
  { id: 'tb-fechar', trail: 'tabaco', type: 'refletir', ref: 'limpo-cigarro', name: 'Feche o dia: um dia sem fumar?',
    why: 'Um deslize é um tropeço temporário: entender o gatilho e recomeçar logo.', src: 'smokeDeslize' },

  // ---------------- Álcool (opcional, independente do tabaco)
  { id: 'al-evento', trail: 'alcool', type: 'preparar', name: 'Planeje sua escolha antes de sair', activity: 'autocontrole', days: 'habit', period: 'tarde', tags: ['contexto'],
    criterion: 'Antes de sair: decida quanto (ou se) vai beber e o que vai pedir no lugar.', ask: { label: 'Seu plano', kind: 'text' },
    why: 'Planejar antes das situações de bebida ajuda a cumprir o que você decidiu.', src: 'niaaaDicas' },
  { id: 'al-alternativa', trail: 'alcool', type: 'preparar', name: 'Tenha uma bebida sem álcool que você goste', activity: 'autocontrole', days: 'habit', period: 'tarde', tags: ['corrido'],
    criterion: 'Para intercalar ou trocar: água com gás e limão, refrigerante zero, cerveja zero, chá gelado.', ask: { label: 'Qual alternativa?', kind: 'text', favorite: true },
    why: 'Alternar com bebidas sem álcool é uma das estratégias para beber menos.', src: 'niaaaGuia' },
  { id: 'al-apoio', trail: 'alcool', type: 'preparar', min: 'uma mensagem curta para alguém de confiança', name: 'Combine apoio com alguém', activity: 'autocontrole', days: 'habitFirst', period: 'manha',
    criterion: 'Conte a alguém de confiança o seu plano e combine como essa pessoa pode ajudar.',
    why: 'Pedir apoio a outras pessoas ajuda a lidar com a tentação.', src: 'niaaaDicas' },
  { id: 'al-revisao', trail: 'alcool', type: 'refletir', name: 'Revise qual estratégia funcionou', activity: 'organizacao', days: 'habitAfter', period: 'noite',
    criterion: 'Olhe a semana: qual estratégia funcionou e qual vai repetir.', ask: { label: 'O que funcionou?', kind: 'text' },
    why: 'Acompanhar o plano e revisá-lo toda semana ajuda a mantê-lo.', src: 'niaaaDicas' },
  { id: 'al-estrategia', trail: 'alcool', type: 'oportunidade', ref: 'resist-alcool', name: 'Use sua estratégia quando a vontade de beber aparecer',
    why: 'Ter estratégias e apoio ajuda a lidar com a tentação.', src: 'niaaaDicas' },
  { id: 'al-fechar', trail: 'alcool', type: 'refletir', ref: 'limpo-alcool', name: 'Feche o dia: um dia sem beber?',
    why: 'Acompanhar o que acontece é parte de mudar o hábito de beber.', src: 'niaaaDicas' },
];

// Aviso para quem bebe muito há bastante tempo (aparece ao acompanhar álcool).
// Só aparece para quem diz beber quase todo dia.
export const ALCOHOL_CARE = 'Se você bebe muito, todos os dias, há bastante tempo, parar de repente pode causar abstinência perigosa. Antes de interromper, procure um médico ou o CAPS AD da sua cidade (no SUS; pergunte na UBS ou ligue 136, a central de informações do SUS).';
export const ALCOHOL_CARE_SRC = ['medlineAlcool', 'caps'];

// "O que costuma atrapalhar?" — por trilha. cards: cartas que respondem a esse obstáculo;
// keep: o item vira "já é seu" (opcional); low: baixa a prioridade da trilha.
export const OBSTACLES = {
  hidratacao: [
    { k: 'esquece', label: 'Esqueço de beber no trabalho', cards: ['h-garrafa', 'h-pausa'] },
    { k: 'bebidas', label: 'Prefiro refrigerante ou suco', cards: ['h-almoco'] },
    { k: 'rua', label: 'Passo o dia fora de casa', cards: ['h-rua'] },
    { k: 'ja', label: 'Já bebo água bem', keep: ['agua'], low: true },
  ],
  alimentacao: [
    { k: 'compras', label: 'Esqueço de comprar', cards: ['a-compras'] },
    { k: 'estraga', label: 'Compro, mas estraga', cards: ['a-aproveitar'] },
    { k: 'fora', label: 'Almoço fora', cards: ['a-restaurante'] },
    { k: 'tempo', label: 'Falta tempo para preparar', cards: ['a-lanche'] },
    { k: 'ja', label: 'Já como vegetais regularmente', keep: ['salada', 'a-vegetal'], low: true },
  ],
  movimento: [
    { k: 'sentado', label: 'Passo horas sentado', cards: ['m-levantar'] },
    { k: 'tempo', label: 'Falta tempo', cards: ['m-trecho', 'm-intervalo'] },
    { k: 'gosto', label: 'Não gosto de exercício', cards: ['m-gosto'] },
    { k: 'mobilidade', label: 'Tenho mobilidade limitada', cards: ['m-levantar'] },
    { k: 'ja', label: 'Já me movimento bastante', keep: ['caminhada'], low: true },
  ],
  treino: [
    { k: 'falta', label: 'Falto aos treinos', cards: ['t-sessao'] },
    { k: 'exagero', label: 'Exagero e fico moído', cards: ['t-descanso'] },
    { k: 'evolucao', label: 'Não sei se estou evoluindo', cards: ['t-esforco', 't-revisao'] },
    { k: 'ja', label: 'Treino com regularidade', low: true },
  ],
  sono: [
    { k: 'telas', label: 'Fico no celular na cama', cards: ['s-telas'] },
    { k: 'horario', label: 'Horário bagunçado', cards: ['s-acordar'] },
    { k: 'ambiente', label: 'Quarto claro ou barulhento', cards: ['s-ambiente'] },
    { k: 'mente', label: 'Cabeça acelerada à noite', cards: ['s-desacelerar'] },
    { k: 'ja', label: 'Durmo bem', keep: ['sono'], low: true },
  ],
  foco: [
    { k: 'comecar', label: 'Demoro para começar', cards: ['f-primeira'] },
    { k: 'interrupcoes', label: 'Muitas interrupções', cards: ['f-retomar'] },
    { k: 'distracao', label: 'Me distraio fácil', cards: ['f-bloco'] },
    { k: 'fim', label: 'Encerro sem saber onde parei', cards: ['f-amanha'] },
  ],
  tabaco: [
    { k: 'bebendo', label: 'Quando bebo, acabo fumando', cards: ['tb-resposta'] },
    { k: 'roda', label: 'Quando alguém do lado acende', cards: ['tb-resposta'] },
    { k: 'gatilho', label: 'Não sei bem o que me faz fumar', cards: ['tb-gatilho'] },
    { k: 'forte', label: 'A vontade vem forte e rápida', cards: ['tb-resposta'] },
  ],
  alcool: [
    { k: 'eventos', label: 'Em festa ou encontro, é difícil não beber', cards: ['al-evento'] },
    { k: 'passo', label: 'Quando começo, passo do ponto', cards: ['al-alternativa'] },
    { k: 'pressao', label: 'Os amigos insistem', cards: ['al-apoio'] },
    { k: 'balanco', label: 'Não sei o que funciona para mim', cards: ['al-revisao'] },
  ],
};

export const CARD = Object.fromEntries(CARDS.map((c) => [c.id, c]));
// Carta (ou item antigo) de onde veio um modelo de missão.
export const REF_CARD = Object.fromEntries(CARDS.filter((c) => c.ref).map((c) => [c.ref, c]));

export const CARD_TYPES = { preparar: 'Preparar', praticar: 'Praticar', refletir: 'Refletir', oportunidade: 'Quando acontecer' };
export const WORK_STYLES = { sentado: 'Sentado a maior parte do tempo', 'em-pe': 'Em pé a maior parte do tempo', movimento: 'Em movimento (andando, carregando)' };
