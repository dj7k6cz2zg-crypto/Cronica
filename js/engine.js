// Núcleo do Crônica: XP, níveis, missões, agenda, sequências, desafios,
// adaptação de dificuldade, resumo e plano. Funções puras: recebem um
// estado e devolvem um novo estado (nunca mexem no original).
//
// XP é decidido pelo app, nunca pela pessoa: cada tipo de atividade tem um
// perfil de efeito (quais atributos desenvolve e em que proporção) e uma
// regra de valor (fixo por ação ou proporcional à duração, com teto diário).

import {
  dayKey, addDays, weekday, weekStart, diffDays, isDayKey, uid, hash, clone,
  fmtDays, periodOf, stripAccents, pad,
} from './util.js';
import { CARDS, CARD, REF_CARD, TRAILS, OBSTACLES, SOURCES, TEMPLATE_TRAIL, ALCOHOL_CARE, ALCOHOL_CARE_SRC, CARD_TYPES, WORK_STYLES } from './cards.js';

export { CARDS, CARD, TRAILS, OBSTACLES, SOURCES, ALCOHOL_CARE, ALCOHOL_CARE_SRC, CARD_TYPES, WORK_STYLES };

export const SCHEMA = 2;
export const XP_PER_LEVEL = 100;
export const RAPID_TAP_MS = 1500;
export const CHALLENGE_XP = 30;

// ---------------------------------------------------------------- atributos

export const CORE_ATTRS = ['forca', 'vitalidade', 'disciplina', 'foco', 'inteligencia', 'prosperidade'];
export const ATTR_INFO = {
  forca: { name: 'Força', glyph: 'forca', hint: 'Treino, carga e potência' },
  vitalidade: { name: 'Vitalidade', glyph: 'vitalidade', hint: 'Condicionamento, água, comida, sono e recuperação' },
  disciplina: { name: 'Disciplina', glyph: 'disciplina', hint: 'Constância, organização e escolhas difíceis' },
  foco: { name: 'Foco', glyph: 'foco', hint: 'Atenção, presença e trabalho profundo' },
  inteligencia: { name: 'Inteligência', glyph: 'inteligencia', hint: 'Estudo, leitura e idiomas' },
  prosperidade: { name: 'Prosperidade', glyph: 'prosperidade', hint: 'Trabalho, carreira e finanças' },
};

// Aceita "Força", "forca", "FORÇA", "STR"… e devolve a chave interna.
// Atributos desconhecidos são preservados com chave própria.
export function normalizeAttr(a) {
  if (!a) return 'vitalidade';
  const s = stripAccents(String(a)).toLowerCase().trim();
  const map = {
    forca: 'forca', str: 'forca', strength: 'forca', for: 'forca',
    vitalidade: 'vitalidade', vit: 'vitalidade', vitality: 'vitalidade', saude: 'vitalidade',
    disciplina: 'disciplina', dis: 'disciplina', discipline: 'disciplina',
    foco: 'foco', focus: 'foco',
    inteligencia: 'inteligencia', int: 'inteligencia', intelligence: 'inteligencia',
    prosperidade: 'prosperidade', pro: 'prosperidade', prosperity: 'prosperidade',
  };
  if (map[s]) return map[s];
  return 'x-' + s.replace(/[^a-z0-9]+/g, '-').slice(0, 24);
}

export function attrName(key, state) {
  if (ATTR_INFO[key]) return ATTR_INFO[key].name;
  const custom = state?.attrNames?.[key];
  if (custom) return custom;
  return key.replace(/^x-/, '').replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase());
}

export function levelInfo(xp) {
  const v = Math.max(0, Math.floor(xp || 0));
  const level = Math.floor(v / XP_PER_LEVEL) + 1;
  const into = v % XP_PER_LEVEL;
  return { xp: v, level, into, need: XP_PER_LEVEL, remaining: XP_PER_LEVEL - into, pct: into / XP_PER_LEVEL };
}

export function titleFor(level) {
  const t = ['Recém-chegado', 'Aprendiz da Trilha', 'Andarilho', 'Guardião do Hábito', 'Cronista', 'Veterano da Jornada', 'Mestre das Estações', 'Lenda Viva'];
  return t[Math.min(t.length - 1, Math.floor((level - 1) / 3))];
}

// ---------------------------------------------------------------- atividades
// rate: XP por minuto (atividades com duração); xp: valor fixo por ação.
// budget: teto diário de XP somando todas as atividades do mesmo grupo.

export const BUDGETS = { exercicio: 60, mente: 40 };

export const ACTIVITIES = {
  musculacao: { name: 'Musculação', icon: 'dumbbell', group: 'exercicio', rate: 0.35, minutes: 60, attrs: { forca: 0.7, vitalidade: 0.2, disciplina: 0.1 }, why: 'Carga progressiva desenvolve força; manter a rotina treina disciplina.' },
  luta: { name: 'Luta', icon: 'fist', group: 'exercicio', rate: 0.4, minutes: 60, attrs: { forca: 0.4, vitalidade: 0.3, foco: 0.2, disciplina: 0.1 }, why: 'Força e condicionamento, com atenção contínua ao oponente e à técnica.' },
  yoga: { name: 'Yoga', icon: 'lotus', group: 'exercicio', rate: 0.3, minutes: 45, attrs: { vitalidade: 0.4, foco: 0.35, forca: 0.25 }, why: 'Mobilidade e força de sustentação, com respiração que treina a atenção.' },
  corrida: { name: 'Corrida', icon: 'run', group: 'exercicio', rate: 0.4, minutes: 30, attrs: { vitalidade: 0.65, disciplina: 0.2, forca: 0.15 }, why: 'Condicionamento cardiovascular; sustentar o ritmo exige disciplina.' },
  natacao: { name: 'Natação', icon: 'wave', group: 'exercicio', rate: 0.4, minutes: 45, attrs: { vitalidade: 0.55, forca: 0.35, foco: 0.1 }, why: 'Corpo inteiro com baixo impacto: condicionamento e força.' },
  ciclismo: { name: 'Ciclismo', icon: 'bike', group: 'exercicio', rate: 0.35, minutes: 45, attrs: { vitalidade: 0.7, forca: 0.3 }, why: 'Resistência cardiovascular e força de pernas.' },
  funcional: { name: 'Funcional', icon: 'pulse', group: 'exercicio', rate: 0.4, minutes: 45, attrs: { forca: 0.5, vitalidade: 0.4, disciplina: 0.1 }, why: 'Força e condicionamento em movimentos do dia a dia.' },
  pilates: { name: 'Pilates', icon: 'spine', group: 'exercicio', rate: 0.3, minutes: 50, attrs: { forca: 0.4, vitalidade: 0.4, foco: 0.2 }, why: 'Controle do core, postura e concentração no movimento.' },
  esporte: { name: 'Esporte coletivo', icon: 'ball', group: 'exercicio', rate: 0.35, minutes: 60, attrs: { vitalidade: 0.6, forca: 0.2, foco: 0.2 }, why: 'Condicionamento intermitente e leitura de jogo.' },
  caminhada: { name: 'Caminhada', icon: 'walk', group: 'exercicio', rate: 0.2, minutes: 30, attrs: { vitalidade: 0.8, foco: 0.2 }, why: 'Movimento leve que melhora a disposição e clareia a cabeça.' },
  outra: { name: 'Outra modalidade', icon: 'pulse', group: 'exercicio', custom: true, rate: 0.3, minutes: 45, attrs: { vitalidade: 0.6, forca: 0.3, foco: 0.1 }, why: 'A modalidade que você pratica, com o nome que você der.' },
  mobilidade: { name: 'Mobilidade', icon: 'flame', group: 'exercicio', rate: 0.25, minutes: 10, attrs: { vitalidade: 0.7, forca: 0.3 }, why: 'Recuperação ativa: amplitude de movimento e menos rigidez.' },
  meditacao: { name: 'Meditação', icon: 'mind', group: 'mente', rate: 0.5, minutes: 10, attrs: { foco: 0.6, vitalidade: 0.4 }, why: 'Treina atenção e reduz a carga de estresse.' },
  leitura: { name: 'Leitura', icon: 'book', group: 'mente', rate: 0.3, minutes: 20, attrs: { inteligencia: 0.5, foco: 0.4, disciplina: 0.1 }, why: 'Conhecimento novo e atenção sustentada longe de telas.' },
  estudo: { name: 'Estudo', icon: 'book', group: 'mente', rate: 0.4, minutes: 25, attrs: { inteligencia: 0.7, foco: 0.2, disciplina: 0.1 }, why: 'Prática deliberada: o que mais faz o conhecimento crescer.' },
  idioma: { name: 'Idioma', icon: 'globe', group: 'mente', rate: 0.4, minutes: 15, attrs: { inteligencia: 0.8, disciplina: 0.2 }, why: 'Poucos minutos todo dia rendem mais que uma maratona por semana.' },
  hidratacao: { name: 'Hidratação', icon: 'drop', xp: 10, attrs: { vitalidade: 1 }, why: 'Bater a meta de água do dia sustenta energia, treino e foco.' },
  proteina: { name: 'Proteína', icon: 'leaf', xp: 10, attrs: { forca: 0.5, vitalidade: 0.5 }, why: 'Proteína distribuída no dia é matéria-prima para músculo e recuperação.' },
  fruta: { name: 'Fruta', icon: 'leaf', xp: 10, attrs: { vitalidade: 0.8, disciplina: 0.2 }, why: 'Fruta no lugar do lanche pronto: fibras, vitaminas e uma escolha consciente.' },
  cafeina: { name: 'Cafeína sob controle', icon: 'moon', xp: 8, attrs: { vitalidade: 0.5, disciplina: 0.5 }, why: 'Cafeína perto da hora de dormir pode atrapalhar o sono; parar cedo exige autocontrole.' },
  luz: { name: 'Luz natural', icon: 'sun', xp: 8, attrs: { vitalidade: 0.6, foco: 0.4 }, why: 'Luz natural durante o dia ajuda a marcar o ritmo de dormir e acordar.' },
  alimentacao: { name: 'Alimentação', icon: 'leaf', xp: 10, attrs: { vitalidade: 1 }, why: 'Escolha alimentar concreta em uma refeição.' },
  sono: { name: 'Sono', icon: 'moon', xp: 10, attrs: { vitalidade: 0.7, disciplina: 0.3 }, why: 'Começar a desacelerar no horário depende de você e melhora o sono.' },
  foco: { name: 'Bloco de foco', icon: 'hourglass', xp: 10, attrs: { foco: 1 }, why: 'Atenção protegida por um tempo definido.' },
  organizacao: { name: 'Organização', icon: 'scroll', xp: 8, attrs: { disciplina: 0.6, foco: 0.4 }, why: 'Planejar reduz decisões no calor do momento.' },
  carreira: { name: 'Trabalho', icon: 'briefcase', xp: 10, attrs: { prosperidade: 0.6, foco: 0.2, disciplina: 0.2 }, why: 'Avançar o que mais importa no trabalho antes do urgente.' },
  financas: { name: 'Finanças', icon: 'coin', xp: 8, attrs: { prosperidade: 0.7, disciplina: 0.3 }, why: 'Saber para onde vai o dinheiro é o primeiro passo para ele render.' },
  abstinencia: { name: 'Dia sem o hábito', icon: 'shield', xp: 10, attrs: { disciplina: 0.7, vitalidade: 0.3 }, why: 'Cada dia limpo enfraquece o hábito e fortalece a nova rotina.' },
  projeto: { name: 'Tarefa demorada', icon: 'hourglass', xp: 12, attrs: { prosperidade: 0.5, foco: 0.4, disciplina: 0.1 }, why: 'Grandes entregas só avançam com tempo protegido.' },
  rapidas: { name: 'Tarefas rápidas', icon: 'scroll', xp: 8, attrs: { disciplina: 0.5, prosperidade: 0.5 }, why: 'Pendências pequenas acumuladas drenam atenção; zerar libera a cabeça.' },
  comunicacao: { name: 'Comunicação', icon: 'phone', xp: 8, attrs: { prosperidade: 0.4, foco: 0.4, disciplina: 0.2 }, why: 'Responder em blocos protege o foco sem deixar ninguém esperando.' },
  contatos: { name: 'Contatos', icon: 'briefcase', xp: 10, attrs: { prosperidade: 0.7, inteligencia: 0.3 }, why: 'Rede de contatos traz oportunidades, feedback e aprendizado.' },
  capacitacao: { name: 'Aprender da área', icon: 'book', group: 'mente', rate: 0.4, minutes: 20, attrs: { inteligencia: 0.5, prosperidade: 0.5 }, why: 'Quem aprende um pouco todo dia fica melhor no que faz.' },
  movimento: { name: 'Movimento no dia', icon: 'walk', xp: 8, attrs: { vitalidade: 0.7, forca: 0.3 }, why: 'Movimento espalhado pelo dia, fora do treino.' },
  registroTreino: { name: 'Registro de treino', icon: 'feather', xp: 6, attrs: { disciplina: 0.6, forca: 0.4 }, why: 'Anotar o que fez e o esforço mostra a evolução.' },
  descanso: { name: 'Descanso previsto', icon: 'rest', xp: 8, attrs: { vitalidade: 0.8, disciplina: 0.2 }, why: 'Recuperar também é parte do treino.' },
  autocontrole: { name: 'Plano contra a vontade', icon: 'shield', xp: 8, attrs: { disciplina: 0.7, foco: 0.3 }, why: 'Preparar a resposta antes da vontade fortalece a escolha.' },
  tarefa: { name: 'Tarefa pessoal', icon: 'scroll', xp: 8, attrs: { disciplina: 0.7, foco: 0.3 }, why: 'Fechar pendências libera atenção.' },
};
// "Outra modalidade" serve só para registrar (com nome livre); não entra nas perguntas do plano.
export const EXERCISES = Object.keys(ACTIVITIES).filter((k) => ACTIVITIES[k].group === 'exercicio' && !ACTIVITIES[k].custom);
export const isTimed = (k) => ACTIVITIES[k]?.rate != null;

// Intensidade percebida da sessão: multiplica o XP de atividades com duração.
export const INTENSITY = {
  leve: { label: 'Leve', f: 0.75, hint: 'Dava para conversar tranquilo.' },
  moderada: { label: 'Moderada', f: 1, hint: 'Esforço firme, sobrou energia.' },
  intensa: { label: 'Intensa', f: 1.3, hint: 'Perto do limite nas últimas séries.' },
};

export function activityXP(key, minutes, intensity = 'moderada') {
  const a = ACTIVITIES[key];
  if (!a) return 0;
  if (a.rate == null) return a.xp;
  const m = Math.max(1, Math.min(240, Number(minutes) || a.minutes));
  const f = INTENSITY[intensity]?.f ?? 1;
  return Math.max(5, Math.min(40, Math.round(m * a.rate * f)));
}

// Objetivos: cada um propõe um checklist diário de missões concretas.
export const GOALS = {
  massa: { label: 'Ganhar massa muscular', hint: 'Treino com constância, proteína, água e sono.', items: ['treino', 'proteina', 'agua', 'fruta', 'sono'], water: 2500, train: 'musculacao' },
  gordura: { label: 'Perder gordura', hint: 'Treino, comida de verdade, água e movimento diário.', items: ['treino', 'salada', 'agua', 'fruta', 'caminhada'], water: 2000, train: 'funcional' },
  saude: { label: 'Mais saúde e energia', hint: 'Movimento, água, vegetais e boas noites de sono.', items: ['caminhada', 'agua', 'salada', 'fruta', 'sono'], water: 2000 },
  sono: { label: 'Dormir melhor', hint: 'Luz pela manhã, cafeína cedo e rotina de desaceleração.', items: ['luz', 'cafeina', 'sono', 'agua', 'caminhada'], water: 2000 },
  foco: { label: 'Mais foco e produtividade', hint: 'Planejar, proteger blocos de foco e pausas ativas.', items: ['planejar', 'foco', 'agua', 'caminhada', 'leitura'], water: 2000 },
  aprender: { label: 'Aprender algo novo', hint: 'Estudo diário, leitura e um cérebro descansado.', items: ['estudo', 'leitura', 'foco', 'agua', 'sono'], water: 2000 },
  parar: { label: 'Parar com um hábito ruim', hint: 'Cigarro, álcool, doce, fast food ou rolagem — um dia de cada vez, com trocas na hora da vontade.', items: ['limpo', 'agua', 'caminhada', 'sono'], water: 2000 },
  carreira: { label: 'Crescer no trabalho', hint: 'Coisas importantes, demoradas e rápidas no lugar certo do expediente.', items: ['trabalho', 'planejar', 'agua'], water: 2000 },
};
export const DAY_XP = 20;

// Patentes: ao subir de nível geral, o bônus por zerar a quest diária aumenta e
// novos visuais e títulos aparecem. Nunca volta atrás; as missões não mudam sozinhas.
// (Regra de jogo: patente mede participação, não saúde.)
export const TIERS = [
  { min: 1, name: 'Aprendiz', dayXP: 20 },
  { min: 5, name: 'Escudeiro', dayXP: 25 },
  { min: 10, name: 'Cavaleiro', dayXP: 30 },
  { min: 20, name: 'Campeão', dayXP: 40 },
  { min: 30, name: 'Lenda', dayXP: 50 },
];
export function tierForLevel(level) { let t = 0; TIERS.forEach((x, i) => { if (level >= x.min) t = i; }); return t; }
export const tierOf = (state) => TIERS[Math.min(TIERS.length - 1, state?.tier || 0)];
// Patente vigente num dia (faltas e bônus de dias passados usam a patente daquele dia).
export function tierAt(state, day) {
  const h = state?.tierHistory || [];
  if (!h.length) return tierOf(state);
  let t = 0;
  for (const x of h) if (x.since <= day) t = x.tier;
  return TIERS[Math.min(TIERS.length - 1, t)];
}

// Frentes de trabalho que a pessoa escolhe melhorar (objetivo "crescer no trabalho").
export const WORK_FOCUS = {
  importante: { label: 'Coisas importantes', hint: 'A tarefa que mais move resultado, antes do urgente.', item: 'prioridade' },
  demorada: { label: 'Coisas demoradas', hint: 'Projetos grandes que você vive adiando.', item: 'demorada' },
  simples: { label: 'Coisas simples e rápidas', hint: 'Pequenas pendências que acumulam e pesam.', item: 'simples' },
  comunicacao: { label: 'Mensagens e reuniões', hint: 'Responder sem deixar a caixa de entrada tomar o dia.', item: 'comunicacao' },
  pessoas: { label: 'Pessoas e contatos', hint: 'Relacionamentos que abrem portas e trazem feedback.', item: 'contatos' },
  aprender: { label: 'Aprender da área', hint: 'Ficar melhor no que você faz.', item: 'capacitacao' },
};
export const WORK_DEFAULT = ['importante', 'demorada', 'simples', 'comunicacao'];
export const goalsOf = (p) => (Array.isArray(p?.goals) && p.goals.length ? p.goals : p?.goal ? [p.goal] : []).filter((k) => GOALS[k]);
export function goalsLabel(p) {
  const ls = goalsOf(p).map((k) => GOALS[k].label.toLowerCase());
  return ls.length > 1 ? `${ls.slice(0, -1).join(', ')} e ${ls[ls.length - 1]}` : ls[0] || GOALS.saude.label.toLowerCase();
}
const TRIGGER_XP = 5;

// Vontades que a pessoa pode escolher acompanhar (todas desligadas por padrão).
// Trocas: ações curtas e concretas para atravessar a vontade. A fissura costuma
// subir, atingir o pico e passar em poucos minutos — a troca ocupa corpo e mente
// nesse intervalo. Cada troca tem efeito próprio (attrs) e vale 5 XP (até 5/dia).
const S = {
  respirar: { id: 'respirar', name: 'Respire fundo 10 vezes', minutes: 2, icon: 'mind', attrs: { foco: 0.6, vitalidade: 0.4 }, how: 'Inspire pelo nariz contando 4, segure 4, solte pela boca contando 6.', why: 'Respirar devagar ajuda a atravessar os minutos em que a vontade está mais forte.' },
  aguaGas: { id: 'aguaGas', name: 'Beba um copo de água com gás gelada', minutes: 0, icon: 'drop', attrs: { vitalidade: 1 }, how: 'Aos goles, devagar. Com limão, se tiver.', why: 'Ocupa a boca e as mãos durante a pausa que antes era do cigarro.' },
  mexer: { id: 'mexer', name: 'Caminhe rápido ou suba escadas por 5 min', minutes: 5, icon: 'run', attrs: { vitalidade: 0.6, forca: 0.4 }, how: 'Qualquer movimento que acelere a respiração: escada, quarteirão, 30 polichinelos.', why: 'Mexer o corpo distrai e pode diminuir a vontade enquanto ela passa.' },
  mastigar: { id: 'mastigar', name: 'Mastigue algo: chiclete sem açúcar ou cenoura', minutes: 0, icon: 'leaf', attrs: { disciplina: 0.7, vitalidade: 0.3 }, how: 'Chiclete sem açúcar, palito de cenoura, cravo ou canela em pau.', why: 'Substitui o gesto mão-boca, que é metade do hábito.' },
  esperar: { id: 'esperar', name: 'Espere 5 minutos, só observando a vontade', minutes: 5, icon: 'hourglass', attrs: { disciplina: 0.6, foco: 0.4 }, how: 'Sinta onde a vontade aparece no corpo e deixe ela subir e descer, como uma onda.', why: 'A vontade costuma subir e baixar; esperar alguns minutos já é uma escolha.' },
  semAlcool: { id: 'semAlcool', name: 'Troque por uma bebida sem álcool', minutes: 0, icon: 'drop', attrs: { vitalidade: 0.6, disciplina: 0.4 }, how: 'Água com gás e limão, kombucha, chá gelado ou cerveja zero — num copo bonito.', why: 'Mantém o ritual de "ter algo na mão" sem o álcool.' },
  comer: { id: 'comer', name: 'Coma algo com proteína', minutes: 0, icon: 'leaf', attrs: { vitalidade: 0.6, forca: 0.4 }, how: 'Iogurte natural, ovos, castanhas ou um sanduíche simples.', why: 'Fome pode aumentar a vontade de beber; comer cuida dessa parte.' },
  sairGatilho: { id: 'sairGatilho', name: 'Saia do lugar por 10 minutos', minutes: 10, icon: 'walk', attrs: { vitalidade: 0.5, disciplina: 0.5 }, how: 'Dê uma volta, mude de cômodo ou de ambiente.', why: 'Longe do gatilho (bar, geladeira, sofá) a vontade perde força.' },
  ligar: { id: 'ligar', name: 'Mande mensagem ou ligue para alguém', minutes: 0, icon: 'phone', attrs: { disciplina: 0.6, foco: 0.4 }, how: 'Alguém de confiança. Não precisa falar da vontade.', why: 'Pedir apoio a alguém de confiança ajuda a lidar com a tentação.' },
  fruta: { id: 'fruta', name: 'Coma uma fruta', minutes: 0, icon: 'leaf', attrs: { vitalidade: 1 }, how: 'Banana, maçã, uvas, manga — a mais doce que tiver.', why: 'Uma opção doce com fibras, no lugar do doce industrializado.' },
  cha: { id: 'cha', name: 'Beba água ou um chá', minutes: 0, icon: 'drop', attrs: { vitalidade: 1 }, how: 'Um copo cheio. Chá de canela ou hortelã ajuda no "gosto de doce".', why: 'Às vezes a vontade vem junto com sede ou cansaço; um copo d’água ajuda a perceber.' },
  dentes: { id: 'dentes', name: 'Escove os dentes ou masque chiclete de menta', minutes: 2, icon: 'star', attrs: { disciplina: 1 }, how: 'Escovar sinaliza ao cérebro que a refeição acabou.', why: 'Escovar os dentes marca o fim da refeição para muita gente.' },
  chocolate: { id: 'chocolate', name: 'Dois quadradinhos de chocolate 70%', minutes: 0, icon: 'candy', attrs: { vitalidade: 0.5, disciplina: 0.5 }, how: 'Coma devagar, sentado, sem tela.', why: 'Se a vontade não passar, a versão menos pior: pouco açúcar e porção pequena.' },
  caseiro: { id: 'caseiro', name: 'Faça um lanche rápido em casa', minutes: 10, icon: 'leaf', attrs: { vitalidade: 0.7, disciplina: 0.3 }, how: 'Ovos mexidos, sanduíche natural, tapioca com frango — pronto em 10 min.', why: 'Mata a fome de verdade com comida de verdade e menos sal e gordura.' },
  aguaEspera: { id: 'aguaEspera', name: 'Beba um copo de água e espere 10 minutos', minutes: 10, icon: 'drop', attrs: { vitalidade: 0.6, disciplina: 0.4 }, how: 'Depois de 10 min, veja se ainda é fome ou era só vontade.', why: 'Muitas vezes o impulso é tédio ou sede, e passa.' },
  versaoCaseira: { id: 'versaoCaseira', name: 'Planeje a versão caseira para o fim de semana', minutes: 0, icon: 'scroll', attrs: { disciplina: 0.7, prosperidade: 0.3 }, how: 'Hambúrguer caseiro, batata no forno ou pizza de frigideira.', why: 'Adiar com um plano concreto diminui a urgência agora.' },
  celularLonge: { id: 'celularLonge', name: 'Deixe o celular em outro cômodo por 15 min', minutes: 15, icon: 'phone', attrs: { foco: 0.8, disciplina: 0.2 }, how: 'Fora do alcance da mão, de preferência virado para baixo.', why: 'Distância física corta o gesto automático de pegar o celular.' },
  ler: { id: 'ler', name: 'Leia 5 páginas de um livro', minutes: 10, icon: 'book', attrs: { inteligencia: 0.7, foco: 0.3 }, how: 'Papel ou leitor digital — nada de feed.', why: 'Troca o estímulo rápido por atenção sustentada.' },
  alongar: { id: 'alongar', name: 'Levante e alongue por 2 minutos', minutes: 2, icon: 'spine', attrs: { vitalidade: 0.7, forca: 0.3 }, how: 'Pescoço, ombros e costas — o corpo agradece depois do celular.', why: 'Mudar a postura quebra o piloto automático da rolagem.' },
  tarefinha: { id: 'tarefinha', name: 'Resolva uma tarefa de 2 minutos', minutes: 2, icon: 'scroll', attrs: { prosperidade: 0.5, disciplina: 0.5 }, how: 'Responder aquela mensagem, guardar algo, pagar uma conta.', why: 'Dá a sensação de recompensa que o feed promete, mas de verdade.' },
};

// Vontades que a pessoa pode escolher acompanhar (todas desligadas por padrão).
export const IMPULSES = {
  cigarro: { clean: 'Um dia sem fumar', label: 'Cigarro', want: 'Quero fumar', title: 'Vontade de fumar', name: 'Venci a vontade de fumar', icon: 'shield', sensitive: true, sum: 'sem fumar', attrs: { disciplina: 1 },
    tip: 'A vontade costuma passar em alguns minutos. Escolha uma troca para atravessar esse tempo.', swaps: [S.respirar, S.aguaGas, S.mexer, S.mastigar, S.esperar] },
  alcool: { clean: 'Um dia sem beber', label: 'Álcool', want: 'Quero beber', title: 'Vontade de beber', name: 'Venci a vontade de beber', icon: 'shield', sensitive: true, sum: 'sem beber', attrs: { disciplina: 1 },
    tip: 'Pergunte-se: estou com fome, irritado, sozinho ou cansado? Escolha uma troca para os próximos minutos.', swaps: [S.semAlcool, S.comer, S.sairGatilho, S.ligar, S.esperar] },
  doce: { clean: 'Um dia sem doce', label: 'Doce', want: 'Quero doce', title: 'Vontade de doce', name: 'Venci a vontade de doce', icon: 'candy', sum: 'sem doce', attrs: { disciplina: 0.7, vitalidade: 0.3 },
    tip: 'A vontade de doce costuma passar com o tempo. Escolha uma troca para os próximos minutos.', swaps: [S.fruta, S.cha, S.mexer, S.dentes, S.chocolate] },
  fastfood: { clean: 'Um dia sem fast food', label: 'Fast food', want: 'Quero fast food', title: 'Vontade de fast food', name: 'Venci a vontade de fast food', icon: 'leaf', sum: 'sem fast food', attrs: { disciplina: 0.7, vitalidade: 0.3 },
    tip: 'Fome de verdade se resolve com comida de verdade. Escolha uma troca.', swaps: [S.caseiro, S.aguaEspera, S.comer, S.versaoCaseira] },
  redes: { clean: 'Um dia sem rolar o feed à toa', label: 'Rolagem no celular', want: 'Quero rolar o feed', title: 'Vontade de rolar o feed', name: 'Larguei o celular', icon: 'phone', sum: 'sem rolagem', attrs: { disciplina: 0.6, foco: 0.4 },
    tip: 'O feed foi feito para prender. Troque por algo que dê a mesma pausa sem o buraco de tempo.', swaps: [S.celularLonge, S.alongar, S.ler, S.tarefinha, S.respirar] },
  outro: { clean: 'Um dia sem o impulso', label: 'Outro impulso', want: 'Bateu um impulso', title: 'Impulso', name: 'Segurei um impulso', icon: 'shield', sum: 'outros impulsos', attrs: { disciplina: 1 },
    tip: 'Impulsos passam. Ganhe alguns minutos com uma troca.', swaps: [S.respirar, S.esperar, S.mexer, S.cha] },
};
for (const i of Object.values(IMPULSES)) i.short = i.want;
// "Escolhi não…": registrar a escolha mesmo sem usar uma troca.
const CHOSE = { cigarro: 'Escolhi não fumar', alcool: 'Escolhi não beber', doce: 'Escolhi não comer doce', fastfood: 'Escolhi não pedir fast food', redes: 'Larguei o celular', outro: 'Segurei o impulso' };
for (const [k, i] of Object.entries(IMPULSES)) i.chose = CHOSE[k];
export const SWAP_XP = 5;

// ---------------------------------------------------------------- faltas e recaídas
// Desde a 3.1 nenhuma falha tira XP já conquistado: a missão não feita perde o bônus
// do dia e a sequência; a quest de sequência expira e recomeça. Recaída (“fumei”,
// “bebi”) é informação honesta: 0 XP, sem desconto, e as escolhas feitas antes no dia
// continuam valendo. Só o "dia sem" daquele dia — que deixou de ser verdade — é anulado,
// e volta se a recaída for desfeita. Registros antigos com XP negativo ficam como estavam.
export const LAPSE_NAME = { cigarro: 'Fumei', alcool: 'Bebi', doce: 'Comi doce', fastfood: 'Comi fast food', redes: 'Rolei o feed à toa', outro: 'Cedi ao impulso' };
// "Dia sem" fechado e recaída no mesmo dia não convivem: o fechamento fica anulado (não apagado).
function reconcileQuitDay(state, key, day) {
  const quit = state.missions.find((m) => m.quit === key);
  const c = quit && state.logs.find((l) => l.id === `c:${quit.id}:${day}`);
  if (!c) return false;
  const relapsed = relapsedOn(state, key, day);
  if (relapsed && !c.voided) { c.voided = true; c.xp0 = c.xp; c.xp = 0; return true; }
  if (!relapsed && c.voided) { c.xp = c.xp0 ?? c.xp; delete c.voided; delete c.xp0; }
  return false;
}
const relapsedOn = (state, key, day) => state.logs.some((l) => l.type === 'relapse' && l.day === day && l.impulse === key);
export const TRACKABLE = ['cigarro', 'alcool', 'doce', 'fastfood', 'redes'];
const IMPULSE_XP = 15;

// Categorias de "boa escolha" (registro livre): valor fixo, efeito pela categoria.
export const FREE_CATS = {
  movimento: { label: 'Movimento', attrs: { vitalidade: 0.7, forca: 0.3 } },
  alimentacao: { label: 'Alimentação', attrs: { vitalidade: 1 } },
  hidratacao: { label: 'Hidratação', attrs: { vitalidade: 1 } },
  descanso: { label: 'Descanso', attrs: { vitalidade: 0.7, disciplina: 0.3 } },
  atencao: { label: 'Atenção', attrs: { foco: 0.8, disciplina: 0.2 } },
  autocontrole: { label: 'Autocontrole', attrs: { disciplina: 1 } },
  aprendizado: { label: 'Aprendizado', attrs: { inteligencia: 0.8, foco: 0.2 } },
  trabalho: { label: 'Trabalho', attrs: { prosperidade: 0.7, disciplina: 0.3 } },
};

// Distribui um valor inteiro entre atributos pelo método do maior resto.
export function distribute(xp, w) {
  if (xp < 0) return Object.fromEntries(Object.entries(distribute(-xp, w)).map(([k, v]) => [k, -v])); // faltas tiram na mesma proporção
  const entries = Object.entries(w || {}).filter(([, v]) => v > 0);
  if (!entries.length || !xp) return entries.length ? Object.fromEntries(entries.map(([k]) => [k, 0])) : {};
  const sum = entries.reduce((a, [, v]) => a + v, 0);
  const parts = entries.map(([k, v], i) => { const raw = (xp * v) / sum; return { k, i, base: Math.floor(raw), frac: raw - Math.floor(raw) }; });
  let left = xp - parts.reduce((a, p) => a + p.base, 0);
  [...parts].sort((a, b) => b.frac - a.frac || a.i - b.i).forEach((p) => { if (left > 0) { p.base++; left--; } });
  return Object.fromEntries(parts.map((p) => [p.k, p.base]));
}

export function primaryAttr(w) {
  return Object.entries(w || {}).sort((a, b) => b[1] - a[1])[0]?.[0] || 'vitalidade';
}

export function weightsOf(m) {
  if (!m) return { vitalidade: 1 };
  if (m.impulse && IMPULSES[m.impulse]) return IMPULSES[m.impulse].attrs;
  if (m.quit && IMPULSES[m.quit]) return IMPULSES[m.quit].attrs;
  if (m.activity && ACTIVITIES[m.activity]) return ACTIVITIES[m.activity].attrs;
  return { [m.attr || 'vitalidade']: 1 };
}

const logSplit = (l) => (l.w ? distribute(l.xp || 0, l.w) : { [l.attr]: l.xp || 0 });

export function totals(state) {
  const byAttr = {};
  let total = 0;
  for (const l of state.logs) {
    total += l.xp || 0;
    for (const [k, v] of Object.entries(logSplit(l))) byAttr[k] = (byAttr[k] || 0) + v;
  }
  for (const a of CORE_ATTRS) byAttr[a] = byAttr[a] || 0;
  return { total, byAttr };
}

export { logSplit };

// ---------------------------------------------------------------- áreas

export const AREAS = {
  hidratacao: { label: 'Hidratação', icon: 'drop' },
  alimentacao: { label: 'Alimentação', icon: 'leaf' },
  treino: { label: 'Treino', icon: 'dumbbell' },
  sono: { label: 'Sono', icon: 'moon' },
  recuperacao: { label: 'Recuperação', icon: 'flame' },
  foco: { label: 'Foco', icon: 'hourglass' },
  organizacao: { label: 'Organização', icon: 'scroll' },
  impulsos: { label: 'Disciplina diante de impulsos', icon: 'shield' },
  aprendizado: { label: 'Aprendizado e estudos', icon: 'book' },
  trabalho: { label: 'Trabalho e carreira', icon: 'briefcase' },
  financas: { label: 'Finanças', icon: 'coin' },
};
export const AREA_KEYS = Object.keys(AREAS);

// ---------------------------------------------------------------- estado

export function emptyState() {
  return {
    app: 'cronica', schema: SCHEMA, createdAt: Date.now(),
    profile: null, missions: [], logs: [], dayMarks: {}, challenges: {},
    timer: null, settings: { motion: 'auto', hideSensitive: false }, migration: null, attrNames: {},
  };
}

// ---------------------------------------------------------------- missões

const TEMPLATE_ACTIVITY = {
  agua: 'hidratacao', 'agua-garrafa': 'hidratacao', salada: 'alimentacao', 'proteina-cafe': 'alimentacao', fruta: 'alimentacao',
  treino: 'musculacao', movimento: 'caminhada', sono: 'sono', recuperacao: 'mobilidade', foco: 'foco', organizacao: 'organizacao',
};

function inferActivity(o) {
  if (o.activity && ACTIVITIES[o.activity]) return o.activity;
  if (o.template?.startsWith('mod-')) return o.template.slice(4);
  return TEMPLATE_ACTIVITY[o.template] || null;
}
function inferImpulse(o) {
  if (o.impulse && IMPULSES[o.impulse]) return o.impulse;
  if (o.template?.startsWith('resist-')) return o.template.slice(7);
  if (o.template === 'impulso' || o.sensitive === 'impulso') return 'outro';
  if (IMPULSES[o.sensitive]) return o.sensitive;
  return null;
}

export function missionXP(m, minutes) {
  if (m.impulse) return IMPULSE_XP;
  if (m.triggers?.length) return TRIGGER_XP;
  if (m.activity) return activityXP(m.activity, minutes ?? m.minutes);
  return clampXP(m.xp);
}
const str = (v, max = 120) => (typeof v === 'string' ? v.slice(0, max) : v == null ? '' : String(v).slice(0, max));
const safeId = (v) => String(v).replace(/[^\w:.-]/g, '_').slice(0, 80);
const okTime = (t) => (typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t) ? t : null);
const oneOf = (v, list, def) => (list.includes(v) ? v : def);
const ICONS = new Set(['globe', 'briefcase', 'coin', 'sun', 'drop', 'leaf', 'blade', 'moon', 'flame', 'hourglass', 'scroll', 'shield', 'star', 'book', 'dumbbell', 'fist', 'lotus', 'run', 'wave', 'bike', 'walk', 'pulse', 'spine', 'ball', 'mind', 'candy', 'phone']);

function cleanWorkouts(w) {
  if (!w || typeof w !== 'object') return null;
  const out = {};
  for (const [d, v] of Object.entries(w)) if (/^[0-6]$/.test(d) && v && typeof v === 'object' && (v.name || v.items || v.template)) out[d] = { name: str(v.name, 50), items: str(v.items, 600), ...(typeof v.template === 'string' && v.template ? { template: safeId(v.template) } : {}) };
  return Object.keys(out).length ? out : null;
}

function cleanGoal(g) {
  if (!g || typeof g !== 'object') return null;
  const unit = g.unit === 'ml' ? 'ml' : 'x';
  const target = Math.round(Number(g.target));
  const step = Math.round(Number(g.step)) || (unit === 'ml' ? 250 : 1);
  if (!(target > (unit === 'ml' ? 0 : 1)) || target > (unit === 'ml' ? 6000 : 20)) return null;
  return { target, step: Math.min(step, target), unit };
}

export function fmtAmount(v, unit) {
  if (unit === 'ml') return v >= 1000 || v === 0 ? `${(v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} L` : `${v} ml`;
  return String(v);
}

export function makeMission(o) {
  const activity = inferActivity(o);
  const impulse = inferImpulse(o);
  const triggers = Array.isArray(o.triggers) ? o.triggers.filter((t) => typeof t === 'string' && t.trim()).map((t) => t.slice(0, 80)).slice(0, 6) : [];
  const defIcon = (impulse && IMPULSES[impulse].icon) || (activity && ACTIVITIES[activity].icon) || 'star';
  const m = {
    id: o.id ? safeId(o.id) : uid('m'),
    area: AREAS[o.area] ? o.area : null,
    template: o.template ? safeId(o.template) : null,
    kind: oneOf(o.kind, ['scheduled', 'habit', 'once'], 'scheduled'),
    name: str(o.name, 60) || 'Nova missão',
    criterion: str(o.criterion, 160),
    reason: str(o.reason, 300),
    icon: ICONS.has(o.icon) ? o.icon : IMPULSES[o.quit]?.icon || defIcon,
    activity: impulse ? null : activity,
    impulse,
    quit: !impulse && IMPULSES[o.quit] ? o.quit : null, // "dia sem o hábito" (objetivo parar)
    days: Array.isArray(o.days) ? [...new Set(o.days.map(Number))].filter((d) => Number.isInteger(d) && d >= 0 && d <= 6) : [1, 2, 3, 4, 5],
    period: oneOf(o.period, ['manha', 'tarde', 'noite', 'qualquer'], 'qualquer'),
    time: okTime(o.time),
    weekendTime: okTime(o.weekendTime),
    offTime: okTime(o.offTime),
    anchor: ['ao acordar', 'antes de dormir'].includes(o.anchor) ? o.anchor : null,
    minutes: Math.max(0, Math.min(240, Number(o.minutes) || (activity && isTimed(activity) ? ACTIVITIES[activity].minutes : 0))),
    triggers: triggers.length ? triggers : null,
    goal: cleanGoal(o.goal), // meta diária com contador: { target, step, unit: 'ml' | 'x' }
    workouts: cleanWorkouts(o.workouts), // { diaDaSemana: { name, items } }
    rule: null,
    focusTimer: !!o.focusTimer || activity === 'foco',
    sensitive: impulse ? !!IMPULSES[impulse].sensitive : false,
    adaptive: oneOf(o.adaptive, ['up', 'adjust', 'none'], 'none'),
    quick: !!o.quick,
    date: isDayKey(o.date) ? o.date : null,
    status: oneOf(o.status, ['active', 'paused', 'archived'], 'active'),
    createdDay: isDayKey(o.createdDay) ? o.createdDay : dayKey(),
    reviews: o.reviews && typeof o.reviews === 'object' ? o.reviews : {},
    score: Number(o.score) || 0,
  };
  if (o.edited) m.edited = true;
  if (o.variantOf) m.variantOf = safeId(o.variantOf);
  if (o.base && typeof o.base === 'object') m.base = { minutes: Number(o.base.minutes) || 0, ...(Number(o.base.target) > 0 ? { target: Number(o.base.target) } : {}) };
  if (INTENSITY[o.minIntensity]) m.minIntensity = o.minIntensity;
  if (o.legacy) m.legacy = o.legacy;
  if (TRAILS[o.trail]) m.trail = o.trail;
  if (CARD[o.card]) m.card = o.card;
  if (typeof o.after === 'string' && o.after && o.after !== m.id) m.after = safeId(o.after);
  if (o.maintenance) m.maintenance = true;
  if (o.maintenance && o.keepByOb) m.keepByOb = true;
  if (Number.isInteger(o.stage) && o.stage > 0 && o.stage < 4) m.stage = o.stage;
  if (isDayKey(o.stageSince)) m.stageSince = o.stageSince;
  if (isDayKey(o.snooze)) m.snooze = o.snooze;
  if (Array.isArray(o.stageLog)) m.stageLog = o.stageLog.filter((x) => x && Number.isInteger(x.stage) && isDayKey(x.day)).map((x) => ({ stage: x.stage, day: x.day })).slice(-12);
  if (typeof o.favorite === 'string' && o.favorite.trim()) m.favorite = o.favorite.trim().slice(0, 120);
  if (isDayKey(o.trialUntil)) m.trialUntil = o.trialUntil;
  if (o.flex === 'week') m.flex = 'week';
  if (typeof o.min === 'string' && o.min) m.min = o.min.slice(0, 120);
  if (CARD_TYPES[o.ctype]) m.ctype = o.ctype;
  if (typeof o.because === 'string' && o.because) m.because = o.because.slice(0, 160);
  if (Array.isArray(o.off)) m.off = o.off.filter((x) => x && isDayKey(x.from)).map((x) => ({ from: x.from, ...(isDayKey(x.to) ? { to: x.to } : {}) })).slice(-20);
  if (!m.activity && !m.impulse) { m.attr = normalizeAttr(o.attr); m.xp = clampXP(o.xp ?? 10); }
  m.xp = missionXP({ ...m, xp: m.xp ?? o.xp });
  m.attr = primaryAttr(weightsOf(m));
  if (m.impulse) m.rule = { group: 'impulso', xp: IMPULSE_XP, cap: 1 };
  else if (m.focusTimer) m.rule = { group: 'foco', xp: m.xp, cap: 4 };
  else if (m.kind === 'habit' && !m.triggers?.length && !m.goal) m.rule = { group: 'h:' + m.id, xp: m.xp, cap: 1 };
  else m.rule = null;
  if (m.goal && m.kind === 'habit') m.kind = 'scheduled';
  return m;
}

const clampXP = (x) => Math.max(0, Math.min(50, Math.round(Number(x) || 0)));

export const findMission = (state, id) => state.missions.find((m) => m.id === id);

function marksOf(state, day) {
  return state.dayMarks[day] || {};
}

// Período da missão (manhã, tarde, noite ou qualquer hora).
export function missionPeriod(state, m) {
  return m.period;
}

// Pausas e arquivamentos têm data (m.off): dias passados são julgados pelo status
// que a missão tinha naquele dia — pausar depois não apaga uma falta.
export function activeOn(m, day) {
  const off = m.off || [];
  if (off.some((x) => x.from <= day && (!x.to || day < x.to))) return false;
  if (m.status === 'active') return true;
  const last = off[off.length - 1];
  return !!last && !last.to && day < last.from;
}
/** Registra em `next` as mudanças de status em relação a `prev` (chamado a cada gravação). */
export function trackStatus(prev, next, day = dayKey()) {
  const before = new Map((prev?.missions || []).map((m) => [m.id, m.status]));
  for (const m of next?.missions || []) {
    const was = before.get(m.id);
    if (was === undefined || was === m.status) continue;
    const off = m.off || [];
    const open = off.length > 0 && !off[off.length - 1].to;
    if (m.status !== 'active' && was === 'active' && !open) m.off = [...off, { from: day }].slice(-20);
    else if (m.status === 'active' && open) m.off = [...off.slice(0, -1), { ...off[off.length - 1], to: day }];
  }
  return next;
}

export function isScheduled(state, m, day) {
  if (!m || !activeOn(m, day)) return false;
  if (day < m.createdDay && !hasCompletion(state, m.id, day)) return false;
  const mk = marksOf(state, day)[m.id];
  if (mk?.type === 'moved-in') return true;
  if (m.kind === 'once') return m.date ? m.date === day : false;
  if (m.kind === 'habit' && !(m.triggers && m.triggers.length)) return false;
  if (m.flex === 'week') return flexDue(state, m, day);
  return m.days.includes(weekday(day));
}
// Ação semanal (compras, revisão…): aparece no dia marcado e, se não deu, volta nos dias
// seguintes da mesma semana até ser feita. Só no fim da semana pode virar falta.
function flexDue(state, m, day) {
  const ws = weekStart(day);
  const first = weekDays(ws).find((d) => m.days.includes(weekday(d)));
  if (!first || day < first) return false;
  for (let d = first; d < day; d = addDays(d, 1)) if (completionOf(state, m.id, d)) return false;
  return true;
}

export function hasCompletion(state, mid, day) {
  return state.logs.some((l) => l.missionId === mid && l.day === day && l.type !== 'extra' && l.type !== 'progress');
}

export function completionOf(state, mid, day) {
  return state.logs.find((l) => l.missionId === mid && l.day === day && (l.type === 'complete' || l.type === 'small' || l.type === 'focus'));
}

// Quanto da meta diária já foi registrado (ex.: 1250 de 2000 ml).
export function goalProgress(state, m, day) {
  if (!m.goal) return null;
  // Meta de água também soma o volume informado em outros registros de água (um evento, várias leituras).
  const water = m.goal.unit === 'ml' && m.activity === 'hidratacao';
  const v = state.logs.filter((l) => l.day === day && ((l.missionId === m.id && l.type === 'progress') || (water && l.missionId !== m.id && l.detail?.ml && !l.detail.filled)))
    .reduce((a, l) => a + (l.missionId === m.id ? l.amount || 0 : l.detail.ml), 0);
  return { value: v, target: m.goal.target, pct: Math.min(1, v / m.goal.target), unit: m.goal.unit, step: m.goal.step };
}

export function onceDone(state, m) {
  return m.kind === 'once' && state.logs.some((l) => l.missionId === m.id && l.type === 'complete');
}

export function triggerDone(state, mid, day, idx) {
  return state.logs.some((l) => l.id === `t:${mid}:${day}:${idx}`);
}

// concluida | menor | parcial | livre | reagendada | pendente | perdida | planejada | null
export function dayStatus(state, m, day, today = dayKey()) {
  const marks = marksOf(state, day);
  const mk = marks[m.id];
  if (m.kind === 'habit' && m.triggers?.length) {
    const sched = isScheduled(state, m, day) || mk?.type === 'rescheduled';
    if (!sched) return null;
    const done = m.triggers.filter((_, i) => triggerDone(state, m.id, day, i)).length;
    if (mk?.type === 'rescheduled') return 'reagendada';
    if (done >= m.triggers.length) return 'concluida';
    if (done > 0) return 'parcial';
    return day < today ? 'perdida' : day === today ? 'pendente' : 'planejada';
  }
  if (m.quit && relapsedOn(state, m.quit, day) && isScheduled(state, m, day)) return 'recaida';
  const c = completionOf(state, m.id, day);
  if (c) return c.type === 'small' ? 'menor' : 'concluida';
  if (mk?.type === 'rescheduled') return 'reagendada';
  if (mk?.type === 'skip') return 'pulada';
  if (!isScheduled(state, m, day)) return null;
  if (m.goal && goalProgress(state, m, day).value > 0) return 'parcial';
  if (m.flex === 'week' && day < today && day !== addDays(weekStart(day), 6)) return null; // foi para o dia seguinte
  if (day < today) return dayHasInfo(state, day) ? 'perdida' : 'sem-info';
  if (day === today) return 'pendente';
  return 'planejada';
}
// Houve algum registro da pessoa naquele dia? Sem nenhum, o dia é "sem informação".
const AUTO_LOG = new Set(['penalty', 'day', 'quest', 'challenge']);
export function dayHasInfo(state, day) {
  return state.logs.some((l) => l.day === day && !AUTO_LOG.has(l.type));
}

export const STATUS_LABEL = {
  concluida: 'Concluída', menor: 'Versão mínima', reagendada: 'Reagendada', 'sem-info': 'Sem registro', pulada: 'Não coube hoje',
  pendente: 'Pendente', perdida: 'Não feita', planejada: 'Planejada', parcial: 'Em andamento', recaida: 'Recaída',
};

// Dias sem a missão marcada ou reagendados não quebram a sequência; hoje pendente também não.
export function streak(state, m, today = dayKey()) {
  let n = 0;
  for (let i = 0; i < 400; i++) {
    const d = addDays(today, -i);
    if (d < m.createdDay) break;
    const s = dayStatus(state, m, d, today);
    if (s === 'concluida' || s === 'menor' || (s === 'parcial' && !m.goal)) { n++; continue; }
    if (s === null || s === 'reagendada' || s === 'pendente' || s === 'planejada' || (s === 'parcial' && d === today)) continue;
    break;
  }
  return n;
}

// ---------------------------------------------------------------- registros

// Redistribui o XP de um grupo: por contagem (primeiro do dia) ou por teto diário de XP.
function rebalance(state, day, group) {
  const ls = state.logs
    .filter((l) => l.day === day && l.rule && l.rule.group === group)
    .sort((a, b) => a.ts - b.ts || (a.id < b.id ? -1 : 1));
  let count = 0, used = 0;
  for (const l of ls) {
    if (l.rule.budget != null) {
      const give = Math.max(0, Math.min(l.rule.base, l.rule.budget - used));
      l.xp = give; used += give;
    } else {
      l.xp = count < l.rule.cap ? l.rule.xp : 0;
      count++;
    }
  }
}

function rebalanceAll(state) {
  const seen = new Set();
  for (const l of state.logs) {
    if (!l.rule) continue;
    const k = l.day + '|' + l.rule.group;
    if (seen.has(k)) continue;
    seen.add(k);
    rebalance(state, l.day, l.rule.group);
  }
}

function snapshot(state) {
  const t = totals(state);
  return { total: t.total, byAttr: t.byAttr };
}

function gainsBetween(before, after) {
  const g = [];
  const keys = new Set([...Object.keys(before.byAttr), ...Object.keys(after.byAttr)]);
  for (const k of keys) {
    const a = before.byAttr[k] || 0, b = after.byAttr[k] || 0;
    if (a !== b) g.push({ attr: k, before: a, after: b });
  }
  g.sort((x, y) => Math.abs(y.after - y.before) - Math.abs(x.after - x.before));
  return { attrs: g, total: { before: before.total, after: after.total } };
}

function budgetRule(activity, base) {
  const grp = ACTIVITIES[activity]?.group;
  return grp && BUDGETS[grp] ? { group: grp, base, budget: BUDGETS[grp] } : null;
}

/**
 * Registra uma ação. opts: { missionId, day, now, minutes, intensity, amount, complete,
 * triggerIndex, timerId, meta, free:{name, cat}, activity:{key, minutes} }
 * Retorna { state, ok, dup, log, gains, reward }.
 */
export function logAction(state0, opts) {
  const now = opts.now ?? Date.now();
  const day = opts.day || dayKey(new Date(now));
  const state = clone(state0);
  const before = snapshot(state);
  let log, voided = false;

  // Atividade registrada na hora: se houver missão marcada para hoje com a mesma
  // atividade, conta como conclusão dela (sem registro duplo).
  if (opts.activity && !opts.missionId) {
    const { key, minutes, intensity } = opts.activity;
    if (!ACTIVITIES[key]) return { state: state0, ok: false, dup: 'missing' };
    const planned = !opts.separate && state.missions.find((m) => m.activity === key && m.kind === 'scheduled' && isScheduled(state, m, day) && !completionOf(state, m.id, day));
    if (planned) return logAction(state0, { ...opts, activity: null, missionId: planned.id, minutes, intensity });
    if (state.logs.some((l) => l.type === 'activity' && l.activity === key && l.day === day && Math.abs(now - l.ts) < RAPID_TAP_MS)) return { state: state0, ok: false, dup: 'rapid' };
    const base = activityXP(key, minutes, intensity);
    log = { id: uid('l'), day, ts: now, name: opts.detail?.name || ACTIVITIES[key].name, activity: key, minutes: Number(minutes) || ACTIVITIES[key].minutes, w: ACTIVITIES[key].attrs, attr: primaryAttr(ACTIVITIES[key].attrs), xp: base, type: 'activity', missionId: null };
    const det = cleanDetail(opts.detail);
    if (det) log.detail = det;
    if (isTimed(key) && intensity) log.intensity = intensity;
    const r = budgetRule(key, base);
    if (r) log.rule = r;
    state.logs.push(log);
    if (log.rule) rebalance(state, day, log.rule.group);
  } else if (opts.free) {
    const cat = FREE_CATS[opts.free.cat] ? opts.free.cat : 'movimento';
    if (state.logs.some((l) => l.type === 'free' && Math.abs(now - l.ts) < RAPID_TAP_MS)) return { state: state0, ok: false, dup: 'rapid' };
    const w = FREE_CATS[cat].attrs;
    log = { id: uid('l'), day, ts: now, name: opts.free.name || 'Boa escolha', cat, w, attr: primaryAttr(w), xp: 0, type: 'free', missionId: null, rule: { group: 'livre', xp: 5, cap: 3 } };
    state.logs.push(log);
    rebalance(state, day, 'livre');
  } else {
    const m = findMission(state, opts.missionId);
    if (!m || isRetired(m)) return { state: state0, ok: false, dup: 'missing' };
    if (m.status !== 'active') return { state: state0, ok: false, dup: 'inactive' };
    const win = m.goal ? 450 : RAPID_TAP_MS; // contador aceita toques seguidos, mas não toque duplo
    if (!opts.timerId && !opts.complete && opts.triggerIndex == null && state.logs.some((l) => l.missionId === m.id && l.day === day && l.type !== 'complete' && Math.abs(now - l.ts) < win)) {
      return { state: state0, ok: false, dup: 'rapid' };
    }
    const w = weightsOf(m);
    const base = { day, ts: now, name: m.name, attr: primaryAttr(w), w, missionId: m.id };
    if (opts.meta) base.meta = opts.meta;
    const det = cleanDetail(opts.detail);
    if (det) base.detail = det;
    if (m.impulse) { base.impulse = m.impulse; if (IMPULSES[m.impulse].sensitive) base.sensitive = m.impulse; }
    if (m.activity) base.activity = m.activity;

    if (m.impulse && opts.relapse) {
      // Recaída: registro honesto, 0 XP; o "dia sem" daquele dia fica fechado como recaída.
      const k = m.impulse;
      log = { ...base, id: uid('l'), type: 'relapse', name: LAPSE_NAME[k] || 'Cedi', xp: 0 };
      delete log.rule;
      if (opts.meta) log.meta = opts.meta;
      state.logs.push(log);
      voided = reconcileQuitDay(state, k, day);
    } else if (m.quit && relapsedOn(state, m.quit, day)) {
      return { state: state0, ok: false, dup: 'relapse' };
    } else if (m.goal) {
      // Meta com contador (ex.: água em copos): cada toque soma; ao bater a meta, a missão conclui.
      const gp = goalProgress(state, m, day);
      if (completionOf(state, m.id, day) && opts.complete) return { state: state0, ok: false, dup: 'id' };
      const amount = opts.complete ? Math.max(m.goal.step, gp.target - gp.value) : Math.max(1, Math.round(Number(opts.amount) || m.goal.step));
      log = { ...base, id: uid('l'), type: 'progress', amount, xp: 0, name: `${m.name} · +${fmtAmount(amount, m.goal.unit)}` };
      state.logs.push(log);
      reconcileGoal(state, m, day, now);
    } else if (m.focusTimer) {
      if (!opts.timerId) return { state: state0, ok: false, dup: 'needs-timer' };
      const id = `f:${opts.timerId}`;
      if (state.logs.some((l) => l.id === id)) return { state: state0, ok: false, dup: 'id' };
      const part = opts.plannedMinutes ? Math.min(1, opts.minutes / opts.plannedMinutes) : 1;
      log = { ...base, id, type: 'focus', xp: 0, minutes: opts.minutes, rule: { group: 'foco', xp: Math.max(1, Math.round(missionXP(m) * part)), cap: 4 } };
      state.logs.push(log);
      rebalance(state, day, 'foco');
    } else if (m.kind === 'habit' && m.triggers?.length) {
      let idx = opts.triggerIndex;
      const sched = isScheduled(state, m, day);
      if (idx == null) idx = m.triggers.findIndex((_, i) => !triggerDone(state, m.id, day, i));
      if (idx >= 0 && idx < m.triggers.length && (sched || opts.triggerIndex != null)) {
        const id = `t:${m.id}:${day}:${idx}`;
        if (state.logs.some((l) => l.id === id)) return { state: state0, ok: false, dup: 'id' };
        log = { ...base, id, type: 'trigger', trigger: m.triggers[idx], xp: missionXP(m) };
      } else {
        // Registro adicional: fica no histórico, sem XP (não incentiva excesso).
        log = { ...base, id: uid('l'), type: 'extra', xp: 0 };
      }
      state.logs.push(log);
    } else if (m.kind === 'habit') {
      log = { ...base, id: uid('l'), type: 'habit', xp: 0, rule: m.rule || { group: 'h:' + m.id, xp: missionXP(m), cap: 1 } };
      // Vontade vencida com uma troca: a troca vira um registro próprio, com o efeito dela.
      const sw = m.impulse && opts.swap && IMPULSES[m.impulse].swaps.find((x) => x.id === opts.swap);
      if (sw) {
        log.swap = sw.id;
        log.link = `sw:${log.id}`;
        state.logs.push({ id: log.link, day, ts: now + 1, name: `Troca: ${sw.name}`, w: sw.attrs, attr: primaryAttr(sw.attrs), xp: 0, type: 'swap', missionId: m.id, link: log.id, rule: { group: 'troca', xp: SWAP_XP, cap: 5 } });
        rebalance(state, day, 'troca');
      }
      if (m.activity && isTimed(m.activity)) { log.minutes = opts.minutes || m.minutes; log.rule = budgetRule(m.activity, activityXP(m.activity, log.minutes)) || log.rule; }
      state.logs.push(log);
      rebalance(state, day, log.rule.group);
    } else {
      const id = m.kind === 'once' ? `c:${m.id}` : `c:${m.id}:${day}`;
      if (state.logs.some((l) => l.id === id)) return { state: state0, ok: false, dup: 'id' };
      const timed = m.activity && isTimed(m.activity);
      const minutes = timed ? (opts.minutes || m.minutes) : undefined;
      // Tempo e intensidade são os que você registrou; o XP conta até o tempo planejado
      // (treinar além do plano não rende mais XP).
      const full = timed ? activityXP(m.activity, m.minutes ? Math.min(minutes, m.minutes) : minutes, opts.intensity) : missionXP(m);
      const small = !!(opts.small && m.min) || !!opts.partial;
      const xp = small && !opts.partial ? Math.max(1, Math.round(full / 2)) : full; // versão mínima vale metade; treino parcial vale o tempo feito
      const wk = workoutFor(state, m, day);
      const realName = opts.detail?.name && opts.detail.name !== wk?.name ? opts.detail.name : wk?.name;
      log = { ...base, id, type: small ? 'small' : 'complete', name: small && !opts.partial ? `${m.name} · versão mínima` : realName ? `${m.name} · ${realName}${opts.partial ? ' (parcial)' : ''}` : m.name, xp };
      if (opts.outcome) log.outcome = opts.outcome;
      if (timed) { log.minutes = minutes; if (opts.intensity) log.intensity = opts.intensity; const r = budgetRule(m.activity, xp); if (r) log.rule = r; }
      if (!isScheduled(state, m, day) && m.kind === 'scheduled') log.bonus = true;
      state.logs.push(log);
      if (log.rule) rebalance(state, day, log.rule.group);
    }
  }

  if (log?.detail?.ml) for (const w of state.missions.filter((x) => x.status === 'active' && x.goal?.unit === 'ml' && x.activity === 'hidratacao' && x.id !== log.missionId)) reconcileGoal(state, w, day, now);
  const bonus = reconcileBonuses(state, day, now);
  const dayDone = reconcileDay(state, day, now);
  const reward = reconcileChallenges(state, day);
  const quest = day === dayKey(new Date(now)) ? reconcileQuest(state, day) : null;
  const after = snapshot(state);
  const finalLog = state.logs.find((l) => l.id === log.id);
  return { state, ok: true, log: finalLog, gains: gainsBetween(before, after), reward, dayDone, quest, voided, bonus, relic: dayDone?.granted ? relicFor(state, day) : null };
}

// Mantém a conclusão de uma meta com contador coerente com o total registrado.
function reconcileGoal(state, m, day, now = Date.now()) {
  const gp = goalProgress(state, m, day);
  const id = `c:${m.id}:${day}`;
  const has = state.logs.some((l) => l.id === id);
  if (gp.value >= gp.target && !has) {
    const w = weightsOf(m);
    state.logs.push({ id, day, ts: now + 1, name: m.name, attr: primaryAttr(w), w, missionId: m.id, type: 'complete', xp: missionXP(m), ...(m.activity ? { activity: m.activity } : {}) });
  } else if (gp.value < gp.target && has) state.logs = state.logs.filter((l) => l.id !== id);
}

// Dia completo: todos os itens do checklist marcados rendem um bônus, dividido
// pelos atributos das missões do dia. Desfazer qualquer item retira o bônus.
export function dayChecklist(state, day, today = dayKey()) {
  return agenda(state, day, today).filter((it) => (it.m.kind !== 'once' || it.m.date === day) && it.status !== 'reagendada' && !it.m.maintenance);
}
// Quest diária zerada: todos os itens do dia feitos (dia sem itens não conta).
// Item fechado: feito, ou "dia sem" fechado honestamente como recaída (não reprova o dia).
const CLOSED = new Set(['concluida', 'menor', 'recaida']);
const zeroed = (items) => items.length > 0 && items.every((it) => CLOSED.has(it.status));
export function isDayComplete(state, day, today = dayKey()) {
  return zeroed(dayChecklist(state, day, today));
}
function reconcileDay(state, day, now = Date.now()) {
  reconcileBonuses(state, day, now);
  const id = `dia:${day}`;
  const items = dayChecklist(state, day, day);
  const has = state.logs.some((l) => l.id === id);
  const complete = items.length >= 2 && zeroed(items); // bônus só com 2+ itens
  const DAY_XP = tierAt(state, day).dayXP;
  if (complete && !has) {
    const w = {};
    for (const { m } of items) for (const [k, v] of Object.entries(weightsOf(m))) w[k] = (w[k] || 0) + v / items.length;
    const log = { id, day, ts: now + 2, name: 'Quest diária zerada', w, attr: primaryAttr(w), xp: DAY_XP, type: 'day', missionId: null };
    state.logs.push(log);
    return { granted: log };
  }
  if (!complete && has) { state.logs = state.logs.filter((l) => l.id !== id); return { revoked: id }; }
  return null;
}

// ---------------------------------------------------------------- corrente e "dia de volta"
// Regras de jogo, decididas aqui (nunca pela pessoa):
// • Corrente: missões encadeadas ("depois de X, faço Y"). No dia em que todas as da corrente
//   marcadas para aquele dia são feitas (2+), a corrente vale um bônus.
// • Nunca falhe duas vezes: fazer a missão na primeira vez depois de uma falta vale um bônus de
//   retorno. Recomeçar é a jogada que mais conta; a falta em si não tira nada.
export const CHAIN_XP = 5;
export const COMEBACK_XP = 5;
const DONE_TYPES = new Set(['complete', 'small']);
const doneOn = (state, mid, day) => state.logs.some((l) => l.missionId === mid && l.day === day && DONE_TYPES.has(l.type));

/** Correntes: listas de missões ativas na ordem (raiz primeiro). Uma missão está em uma corrente só. */
export function chains(state) {
  const act = state.missions.filter((m) => m.status === 'active' && !m.impulse && !m.quit);
  const byId = new Map(act.map((m) => [m.id, m]));
  const next = new Map();
  for (const m of act) if (m.after && byId.has(m.after) && m.after !== m.id && !next.has(m.after)) next.set(m.after, m.id);
  const out = [];
  for (const m of act) {
    if (m.after && byId.has(m.after)) continue; // não é raiz
    if (!next.has(m.id)) continue; // sozinha não é corrente
    const list = [m.id];
    for (let x = next.get(m.id); x && !list.includes(x); x = next.get(x)) list.push(x);
    out.push(list);
  }
  return out;
}
export const chainOf = (state, mid) => chains(state).find((c) => c.includes(mid)) || null;
/** Encadeia `mid` depois de `afterId` (null desfaz). Não deixa fechar um círculo. */
export function setAfter(state0, mid, afterId) {
  const state = clone(state0);
  const m = findMission(state, mid);
  if (!m) return state0;
  if (!afterId) { delete m.after; return state; }
  for (let x = afterId, n = 0; x && n < 50; x = findMission(state, x)?.after, n++) if (x === mid) return state0; // círculo
  // quem já vinha depois de `afterId` passa a vir depois de `mid` (a corrente não se parte)
  for (const o of state.missions) if (o.after === afterId && o.id !== mid) o.after = mid;
  m.after = afterId;
  return state;
}
/** Próxima missão da corrente que ainda falta hoje (para oferecer logo depois de concluir). */
export function chainNext(state, mid, day) {
  const c = chainOf(state, mid);
  if (!c) return null;
  const i = c.indexOf(mid);
  for (const id of c.slice(i + 1)) { const m = findMission(state, id); if (m && isScheduled(state, m, day) && !doneOn(state, id, day)) return m; }
  return null;
}
/** A missão foi perdida da última vez que estava marcada? (então fazê-la agora é "dia de volta") */
export function comebackDue(state, m, day) {
  if (!m || m.kind !== 'scheduled' || m.maintenance || m.quit || m.impulse) return false;
  for (let i = 1; i <= 14; i++) {
    const d = addDays(day, -i);
    if (d < (m.createdDay || d)) return false;
    if (!isScheduled(state, m, d)) continue;
    return dayStatus(state, m, d, day) === 'perdida';
  }
  return false;
}
function reconcileBonuses(state, day, now = Date.now()) {
  const want = new Map();
  for (const c of chains(state)) {
    const ms = c.map((id) => findMission(state, id)).filter((m) => m && isScheduled(state, m, day));
    if (ms.length >= 2 && ms.every((m) => doneOn(state, m.id, day))) {
      const w = {};
      for (const m of ms) for (const [k, v] of Object.entries(weightsOf(m))) w[k] = (w[k] || 0) + v / ms.length;
      want.set(`corrente:${c[0]}:${day}`, { name: `Corrente completa: ${ms.map((m) => m.name).join(' → ')}`, w, xp: CHAIN_XP, type: 'chain' });
    }
  }
  for (const m of state.missions) {
    if (!doneOn(state, m.id, day) || !comebackDue(state, m, day)) continue;
    const w = weightsOf(m);
    want.set(`volta:${m.id}:${day}`, { name: `De volta: ${m.name}`, w, xp: COMEBACK_XP, type: 'comeback', missionRef: m.id });
  }
  const granted = [], revoked = [];
  state.logs = state.logs.filter((l) => {
    if ((l.type === 'chain' || l.type === 'comeback') && l.day === day && !want.has(l.id)) { revoked.push(l); return false; }
    return true;
  });
  for (const [id, x] of want) {
    if (state.logs.some((l) => l.id === id)) continue;
    const log = { id, day, ts: now + 1, name: x.name, w: x.w, attr: primaryAttr(x.w), xp: x.xp, type: x.type, missionId: null, ...(x.missionRef ? { ref: x.missionRef } : {}) };
    state.logs.push(log); granted.push(log);
  }
  return granted.length || revoked.length ? { granted, revoked } : null;
}

// ---------------------------------------------------------------- baú e relíquias
// Cada Quest diária zerada abre um baú com uma relíquia (só coleção e visual, nunca XP).
// O sorteio depende do dia: desfazer e refazer não troca o prêmio. A coleção é lida dos
// próprios registros "Quest diária zerada", então desfazer, corrigir e importar ficam coerentes.
export const RARITY = { comum: { name: 'Comum', w: 60 }, rara: { name: 'Rara', w: 28 }, epica: { name: 'Épica', w: 10 }, lendaria: { name: 'Lendária', w: 2 } };
export const RELICS = [
  { id: 'gota', name: 'Gota de orvalho', icon: 'drop', r: 'comum', lore: 'Colhida antes do sol. Lembra que o pequeno, repetido, enche o cálice.' },
  { id: 'folha', name: 'Folha do carvalho', icon: 'leaf', r: 'comum', lore: 'Caiu de uma árvore que cresceu um anel por ano.' },
  { id: 'pena', name: 'Pena de escriba', icon: 'feather', r: 'comum', lore: 'Escreve sozinha o que você fez — nunca o que deixou de fazer.' },
  { id: 'moeda', name: 'Moeda antiga', icon: 'coin', r: 'comum', lore: 'Cunhada por um reino que poupava um pouco todo dia.' },
  { id: 'vela', name: 'Vela de vigília', icon: 'flame', r: 'comum', lore: 'Queima devagar e até o fim.' },
  { id: 'mapa', name: 'Mapa rasgado', icon: 'map', r: 'comum', lore: 'Falta um pedaço; o caminho continua mesmo assim.' },
  { id: 'pergaminho', name: 'Pergaminho selado', icon: 'scroll', r: 'comum', lore: 'Dentro, uma lista curta. Só o essencial.' },
  { id: 'onda', name: 'Concha das marés', icon: 'wave', r: 'comum', lore: 'Encostada ao ouvido, soa como ritmo.' },
  { id: 'ampulheta', name: 'Ampulheta de areia fina', icon: 'hourglass', r: 'rara', lore: 'Vira sozinha a cada 25 minutos de foco.' },
  { id: 'bussola', name: 'Bússola do andarilho', icon: 'compass', r: 'rara', lore: 'Não aponta o norte; aponta a próxima ação.' },
  { id: 'lua', name: 'Pedra da lua', icon: 'moon', r: 'rara', lore: 'Brilha mais nas noites em que se dorme cedo.' },
  { id: 'livro', name: 'Tomo sem fim', icon: 'book', r: 'rara', lore: 'Sempre há mais uma página.' },
  { id: 'elo', name: 'Elo de corrente', icon: 'link', r: 'rara', lore: 'Sozinho é pouco; com os outros, segura um portão.' },
  { id: 'sol', name: 'Disco solar', icon: 'sun', r: 'rara', lore: 'Guarda a primeira luz de uma manhã bem começada.' },
  { id: 'lotus', name: 'Lótus de jade', icon: 'lotus', r: 'epica', lore: 'Floresce no meio da bagunça.' },
  { id: 'escudo', name: 'Escudo do recomeço', icon: 'shield', r: 'epica', lore: 'Amassado de mil quedas, nunca partido.' },
  { id: 'lamina', name: 'Lâmina afiada', icon: 'blade', r: 'epica', lore: 'Corta a distração em duas.' },
  { id: 'olho', name: 'Olho do vidente', icon: 'eye', r: 'epica', lore: 'Vê os padrões que você ainda não notou.' },
  { id: 'fenix', name: 'Pluma de fênix', icon: 'phoenix', r: 'lendaria', lore: 'Renasce toda vez que você volta.' },
  { id: 'coroa', name: 'Coroa do hábito', icon: 'crown', r: 'lendaria', lore: 'Pesa nada; é feita de dias comuns.' },
];
export const RELIC = Object.fromEntries(RELICS.map((x) => [x.id, x]));
/** Relíquia do baú de um dia (sempre a mesma para aquele dia e aquela jornada). */
export function relicFor(state, day) {
  const seed = parseInt(hash(`${day}|${state.createdAt || 0}`), 36) || 0;
  let roll = seed % 100;
  let rar = 'comum';
  for (const [k, v] of Object.entries(RARITY)) { if (roll < v.w) { rar = k; break; } roll -= v.w; }
  const pool = RELICS.filter((x) => x.r === rar);
  return pool[Math.floor(seed / 100) % pool.length];
}
/** Coleção: { id: { relic, count, first, last } } a partir dos dias zerados. */
export function relics(state) {
  const out = {};
  const days = state.logs.filter((l) => l.type === 'day' && l.id === `dia:${l.day}`).map((l) => l.day).sort();
  for (const d of days) {
    const r = relicFor(state, d);
    const x = (out[r.id] ||= { relic: r, count: 0, first: d });
    x.count++; x.last = d;
  }
  return out;
}

// ---------------------------------------------------------------- chefe da semana
// O Capítulo da semana é uma batalha: cada ação que conta é um golpe. Vencer dá o que o capítulo
// já dá (XP e página no Grimório); perder não custa nada — o chefe só foge no fim da semana.
const BOSS = {
  hidratacao: ['Golem da Sede', 'drop'], alimentacao: ['Ogro da Pressa', 'leaf'], movimento: ['Serpente do Sofá', 'walk'], treino: ['Titã da Inércia', 'dumbbell'],
  sono: ['Espectro da Madrugada', 'moon'], foco: ['Hidra da Distração', 'mind'], tabaco: ['Sombra do Velho Hábito', 'shield'], alcool: ['Sombra do Velho Hábito', 'shield'],
};
export function chapterBoss(state, c, ws, today = dayKey()) {
  if (!c) return null;
  const p = challengeProgress(state, c, ws);
  const a = findMission(state, c.a), b = findMission(state, c.b);
  const [name, icon] = c.type === 'retomada' ? ['Dragão do Recomeço', 'phoenix'] : BOSS[trailOf(a)] || BOSS[trailOf(b)] || ['Dragão da Preguiça', 'flame'];
  const fled = !p.done && today > addDays(ws, 6);
  return { name, icon, max: p.goal, hits: p.value, hp: p.goal - p.value, defeated: p.done, fled };
}

// Faltas, quebras, bônus e selos são decididos pelo app; recaída só se desfaz no mesmo dia.
export const canUndo = (l, today = dayKey()) => !!l && !['penalty', 'day', 'quest', 'challenge', 'chain', 'comeback'].includes(l.type) && (l.type !== 'relapse' || l.day === today);
export function undoLog(state0, id, today = dayKey()) {
  const state = clone(state0);
  const i = state.logs.findIndex((l) => l.id === id);
  if (i < 0 || !canUndo(state.logs[i], today)) return { state: state0, ok: false };
  const before = snapshot(state);
  const [log] = state.logs.splice(i, 1);
  if (log.rule) rebalance(state, log.day, log.rule.group);
  if (log.type === 'relapse' && log.impulse) reconcileQuitDay(state, log.impulse, log.day); // recaída por engano: o "dia sem" volta
  if (log.detail?.ml) for (const w of state.missions.filter((x) => x.status === 'active' && x.goal?.unit === 'ml' && x.activity === 'hidratacao' && x.id !== log.missionId)) reconcileGoal(state, w, log.day);
  if (log.link) { // vontade vencida e sua troca saem juntas
    const j = state.logs.findIndex((l) => l.id === log.link);
    if (j >= 0) { const [ln] = state.logs.splice(j, 1); if (ln.rule) rebalance(state, ln.day, ln.rule.group); }
  }
  const gm = log.type === 'progress' && findMission(state, log.missionId);
  if (gm?.goal) reconcileGoal(state, gm, log.day);
  if (log.type === 'complete' && findMission(state, log.missionId)?.goal) {
    // Desmarcar uma meta com contador zera o progresso do dia.
    state.logs = state.logs.filter((l) => !(l.missionId === log.missionId && l.day === log.day && l.type === 'progress'));
  }
  if (log.type !== 'day') reconcileDay(state, log.day);
  const reward = reconcileChallenges(state, log.type === 'challenge' ? today : log.day);
  const quest = log.day === today ? reconcileQuest(state, today) : null;
  const after = snapshot(state);
  return { state, ok: true, log, gains: gainsBetween(before, after), reward, quest };
}

// ---------------------------------------------------------------- quests de sequência

export const QUEST_LENGTHS = [5, 10, 15, 30, 60];
export const questXP = (days) => days * 5;
const QUEST_W = { disciplina: 0.5, vitalidade: 0.25, foco: 0.25 };

// Dias seguidos com a quest diária zerada, desde o início da tentativa atual.
export function questProgress(state, q, today = dayKey()) {
  let n = 0;
  for (let d = q.start; d <= today; d = addDays(d, 1)) if (isDayComplete(state, d, today)) n++;
  return n;
}

export function startQuest(state0, days, today = dayKey()) {
  if (!QUEST_LENGTHS.includes(days)) return state0;
  const state = clone(state0);
  state.quest = { id: uid('q'), days, start: today, checked: today, attempt: 1, best: 0, status: 'active', since: today };
  return state;
}
/** Desistir encerra a quest (sem custo); o melhor resultado fica guardado. */
export function abandonQuest(state0, today = dayKey()) {
  const state = clone(state0);
  const q = state.quest;
  if (q?.status !== 'active') return state;
  state.quest = { ...q, status: 'abandoned', best: Math.max(q.best || 0, questProgress(state, q, today)) };
  return state;
}

// Conclusão no próprio dia (e desfeita se o dia deixar de estar zerado).
function reconcileQuest(state, today) {
  const q = state.quest;
  if (!q) return null;
  const id = `quest:${q.id}`;
  if (q.status === 'active' && questProgress(state, q, today) >= q.days) {
    q.status = 'done'; q.doneDay = today;
    const seal = { id: `selo:${q.id}`, days: q.days, day: today };
    state.seals = [...(state.seals || []).filter((x) => x.id !== seal.id), seal];
    const log = { id, day: today, ts: Date.now() + 3, name: `Quest de ${q.days} dias concluída`, w: QUEST_W, attr: 'disciplina', xp: questXP(q.days), type: 'quest', missionId: null };
    state.logs.push(log);
    return { done: q, seal, log };
  }
  if (q.status === 'done' && q.doneDay === today && questProgress(state, q, today) < q.days) {
    q.status = 'active'; delete q.doneDay;
    state.seals = (state.seals || []).filter((x) => x.id !== `selo:${q.id}`);
    state.logs = state.logs.filter((l) => l.id !== id);
    return { undone: q };
  }
  return null;
}

/**
 * Fecha os dias passados da quest ativa: dia sem zerar a quest diária quebra a
 * quest — ela zera (recomeça no dia seguinte) e custa XP. Idempotente.
 */
export function settleQuest(state0, today = dayKey()) {
  const state = clone(state0);
  const q = state.quest;
  const events = [];
  if (!q || q.status !== 'active') return { state, events };
  // Revê todos os dias desde o início (um dia desfeito depois também quebra).
  for (let d = q.start; d < today; d = addDays(d, 1)) {
    const items = dayChecklist(state, d, today);
    if (!items.length || isDayComplete(state, d, today)) continue;
    const count = questProgress(state, { ...q }, addDays(d, -1));
    q.best = Math.max(q.best || 0, count);
    // A quest expira e recomeça: perde-se o caminho até o selo, nunca XP já conquistado.
    events.push({ type: 'broke', day: d, count, days: q.days, xp: 0, info: dayHasInfo(state, d) });
    q.attempt += 1;
    q.start = today; // recomeça hoje: uma quebra só, mesmo depois de dias sem abrir o app
    break;
  }
  q.checked = today;
  return { state, events };
}

// ---------------------------------------------------------------- marcos: molduras e emblemas

export const FRAMES = [
  { id: 'bronze', name: 'Bronze', req: null },
  { id: 'aco', name: 'Aço polido', req: { level: 5 } },
  { id: 'esmeralda', name: 'Esmeralda', req: { seal: 5 } },
  { id: 'ouro', name: 'Ouro antigo', req: { level: 10 } },
  { id: 'runico', name: 'Rúnico', req: { seal: 15 } },
  { id: 'chama', name: 'Chama eterna', req: { level: 20 } },
  { id: 'estelar', name: 'Estelar', req: { seal: 30 } },
  { id: 'lendario', name: 'Lendário', req: { seal: 60 } },
];
export const EMBLEMS = [
  { id: 'cronica', name: 'Crônica', icon: 'book', req: null },
  { id: 'escudo', name: 'Escudo', icon: 'shield', req: { level: 3 } },
  { id: 'lamina', name: 'Lâmina', icon: 'blade', req: { seal: 5 } },
  { id: 'lotus', name: 'Lótus', icon: 'lotus', req: { attr: 5 } },
  { id: 'chama', name: 'Chama', icon: 'flame', req: { seal: 10 } },
  { id: 'fenix', name: 'Fênix', icon: 'phoenix', req: { level: 15 } },
  { id: 'estrela', name: 'Estrela', icon: 'star', req: { seal: 30 } },
  { id: 'coroa', name: 'Coroa', icon: 'crown', req: { level: 30 } },
];
export function reqText(req) {
  if (!req) return 'Desde o início';
  if (req.level) return `Nível ${req.level}`;
  if (req.seal) return `Selo de ${req.seal} dias`;
  if (req.attr) return `Um atributo no nível ${req.attr}`;
  return '';
}
export function isUnlocked(state, req) {
  if (!req) return true;
  const t = totals(state);
  if (req.level) return levelInfo(t.total).level >= req.level;
  if (req.seal) return (state.seals || []).some((x) => x.days >= req.seal);
  if (req.attr) return Object.values(t.byAttr).some((v) => levelInfo(v).level >= req.attr);
  return false;
}
// Marcos = molduras + emblemas, com o que já foi conquistado.
// Uma vez conquistado, o marco fica (mesmo se o nível cair por penalidade).
export function milestones(state) {
  const got = new Set(state.marcos || []);
  return [...FRAMES.map((x) => ({ ...x, kind: 'frame' })), ...EMBLEMS.map((x) => ({ ...x, kind: 'emblem' }))]
    .filter((x) => x.req).map((x) => ({ ...x, key: `${x.kind}:${x.id}`, done: got.has(`${x.kind}:${x.id}`) || isUnlocked(state, x.req) }));
}
export const markEarned = (state, kind, id) => { const x = (kind === 'frame' ? FRAMES : EMBLEMS).find((y) => y.id === id); return !!x && (!x.req || (state.marcos || []).includes(`${kind}:${id}`) || isUnlocked(state, x.req)); };
/** Registra os marcos recém-conquistados; devolve os novos para celebrar. */
export function claimMilestones(state0) {
  const fresh = milestones(state0).filter((x) => x.done && !(state0.marcos || []).includes(x.key));
  if (!fresh.length) return { state: state0, fresh };
  const state = clone(state0);
  state.marcos = [...(state.marcos || []), ...fresh.map((x) => x.key)];
  const day = dayKey();
  state.marcosAt = { ...(state.marcosAt || {}), ...Object.fromEntries(fresh.map((x) => [x.key, day])) };
  return { state, fresh };
}
/** O que a pessoa fez para merecer um marco (a partir dos registros). */
export function marcoStory(state, key) {
  const [kind, id] = key.split(':');
  const x = (kind === 'frame' ? FRAMES : EMBLEMS).find((y) => y.id === id);
  if (!x) return null;
  const lines = [];
  const at = state.marcosAt?.[key];
  if (x.req?.level) lines.push(`Você chegou ao nível ${x.req.level} da jornada somando registros de verdade.`);
  if (x.req?.seal) {
    const s = (state.seals || []).filter((y) => y.days >= x.req.seal).sort((a, b) => (a.day < b.day ? -1 : 1))[0];
    lines.push(s ? `Selo de ${s.days} dias: quest diária zerada de ${addDays(s.day, -(s.days - 1))} a ${s.day}.` : `Uma quest de ${x.req.seal} dias completa.`);
  }
  if (x.req?.attr) {
    const t = totals(state);
    const top = Object.entries(t.byAttr).sort((a, b) => b[1] - a[1])[0];
    if (top) lines.push(`${attrName(top[0], state)} chegou ao nível ${levelInfo(top[1]).level}.`);
  }
  if (!x.req) lines.push('Desde o início da sua jornada.');
  return { name: x.name, kind, at, lines };
}
// Padrões observados (sem dizer por quê): só com dados suficientes.
const WD_NAME = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
export function patterns(state, today = dayKey()) {
  const from = addDays(today, -28);
  const done = state.logs.filter((l) => l.day >= from && l.day < today && (l.type === 'complete' || l.type === 'small' || l.type === 'focus'));
  const days = new Set(done.map((l) => l.day));
  if (done.length < 20 || days.size < 10) return [];
  const out = [];
  const per = {};
  for (const l of done) { const p = periodOf(new Date(l.ts)); per[p] = (per[p] || 0) + 1; }
  const top = Object.entries(per).sort((a, b) => b[1] - a[1])[0];
  const NAME = { manha: 'de manhã', tarde: 'à tarde', noite: 'à noite' };
  if (top && NAME[top[0]]) out.push(`${Math.round((top[1] / done.length) * 100)}% das suas conclusões nas últimas 4 semanas foram ${NAME[top[0]]}.`);
  const wd = {};
  for (const l of done) wd[weekday(l.day)] = (wd[weekday(l.day)] || 0) + 1;
  const best = Object.entries(wd).sort((a, b) => b[1] - a[1])[0];
  if (best) out.push(`O dia da semana com mais conclusões foi ${WD_NAME[best[0]]} (${best[1]}).`);
  return out;
}

// ---------------------------------------------------------------- patente: endurecer a quest diária

const round5 = (n) => Math.round(n / 5) * 5;
/**
 * Ao alcançar uma patente nova, as missões do plano (as que você não editou)
 * ficam mais difíceis de forma gradual. Retorna o que mudou, para avisar.
 */
// Versões 2.9.x endureciam missões sozinhas ao subir de patente. Desde a 3.0 a evolução
// é proposta (domínio do hábito) e você aceita, mantém ou adia; isto desfaz o
// endurecimento automático, voltando ao que o plano definiu.
function restoreHardened(m) {
  if (!m.base && !m.minIntensity) return m;
  const b = m.base || {};
  if (b.minutes && m.minutes !== b.minutes) {
    m.name = m.name.replace(new RegExp(`\\b${m.minutes} min`), `${b.minutes} min`);
    m.minutes = b.minutes;
  }
  if (b.target && m.goal && m.goal.target !== b.target) {
    m.goal = { ...m.goal, target: b.target };
    if (m.template === 'agua') m.name = `Beba ${fmtAmount(b.target, 'ml')} de água`;
    else if (m.template === 'simples') m.name = `Zere ${b.target} tarefas rápidas`;
    else if (m.template === 'proteina') m.name = `Proteína em ${b.target} refeições`;
  }
  delete m.base; delete m.minIntensity;
  return m;
}
/**
 * Patente nova: o bônus da quest diária sobe, faltar pesa mais e novos visuais
 * aparecem. As missões não mudam sozinhas.
 */
export function applyTier(state0, today = dayKey()) {
  const state = clone(state0);
  const want = tierForLevel(levelInfo(totals(state).total).level);
  const cur = state.tier || 0;
  if (want <= cur) return { state, tier: null };
  state.tier = want;
  const h = state.tierHistory || [];
  state.tierHistory = [...(h.length || !cur ? h : [{ tier: cur, since: '2000-01-01' }]), { tier: want, since: today }];
  return { state, tier: TIERS[want] };
}

export function updateLogMeta(state0, id, meta) {
  const state = clone(state0);
  const l = state.logs.find((x) => x.id === id);
  if (l) l.meta = { ...(l.meta || {}), ...meta };
  return state;
}

// ---------------------------------------------------------------- marcações do dia

export function reschedule(state0, mid, from, to) {
  if (to <= from) return state0;
  const state = clone(state0);
  state.dayMarks[from] = { ...(state.dayMarks[from] || {}), [mid]: { type: 'rescheduled', to } };
  state.dayMarks[to] = { ...(state.dayMarks[to] || {}), [mid]: { type: 'moved-in', from } };
  return state;
}

export function clearMark(state0, mid, day) {
  const mk = state0.dayMarks[day]?.[mid];
  if (!mk) return state0;
  const state = clone(state0);
  delete state.dayMarks[day][mid];
  if (mk.type === 'rescheduled' && state.dayMarks[mk.to]) delete state.dayMarks[mk.to][mid];
  if (mk.type === 'moved-in' && state.dayMarks[mk.from]) delete state.dayMarks[mk.from][mid];
  return state;
}

export function rescheduleOptions(state, m, from) {
  const out = [];
  for (let i = 1; i <= 7 && out.length < 4; i++) {
    const d = addDays(from, i);
    if (completionOf(state, m.id, d) || isScheduled(state, m, d)) continue;
    out.push(d);
  }
  return out;
}

// ---------------------------------------------------------------- agenda de hoje

export function agenda(state, day, today = dayKey()) {
  const items = [];
  for (const m of state.missions) {
    if (!activeOn(m, day)) continue;
    if (m.kind === 'once') {
      if (onceDone(state, m)) {
        const l = state.logs.find((x) => x.missionId === m.id && x.type === 'complete');
        if (l.day === day) items.push({ m, status: 'concluida' });
        continue;
      }
      if (!m.date || m.date <= day) items.push({ m, status: 'pendente' });
      continue;
    }
    const s = dayStatus(state, m, day, today);
    if (s) items.push({ m, status: s });
  }
  return items.sort((a, b) => (b.m.score || 0) - (a.m.score || 0));
}

const PERIOD_ORDER = { manha: 0, tarde: 1, noite: 2, qualquer: 1 };

function minutesOf(time) {
  if (!time) return null;
  const [h, mi] = time.split(':').map(Number);
  return h * 60 + mi;
}

// Treino planejado para o dia (considera sessões reagendadas).
export function workoutFor(state, m, day) {
  if (!m.workouts) return null;
  const mk = state.dayMarks[day]?.[m.id];
  const wd = mk?.type === 'moved-in' ? weekday(mk.from) : weekday(day);
  const w = m.workouts[wd];
  return w && (w.name || w.items || w.template) ? w : null;
}

export function missionTime(m, day, profile) {
  const wd = weekday(day);
  const workDays = Array.isArray(profile?.workDays) ? profile.workDays : [1, 2, 3, 4, 5];
  if (!workDays.includes(wd)) {
    if (m.offTime) return m.offTime;
    // Folga com horário variável: o item fica "ao acordar" / "antes de dormir", sem hora.
    if ((m.anchor === 'ao acordar' && profile?.offWakeVaries) || (m.anchor === 'antes de dormir' && profile?.offSleepVaries)) return null;
  }
  if ((wd === 0 || wd === 6) && m.weekendTime) return m.weekendTime;
  return m.time;
}

// ---------------------------------------------------------------- rotina e tempo livre

export const toMin = (t) => { const [h, m] = String(t).split(':').map(Number); return h * 60 + m; };
export const toTime = (n) => { const v = ((Math.round(n) % 1440) + 1440) % 1440; return `${pad(Math.floor(v / 60))}:${pad(v % 60)}`; };

export function routine(p0) {
  const p = p0 || {};
  return {
    wake: okTime(p.wake) || '07:00', sleep: okTime(p.sleep) || '23:00',
    workStart: okTime(p.workStart) || '09:00', workEnd: okTime(p.workEnd) || '18:00',
    // Folga com horário que varia: usa uma estimativa para o tempo livre, sem hora fixa nos itens.
    wakeOff: p.offWakeVaries ? '09:00' : okTime(p.wakeOff) || okTime(p.wake) || '07:00',
    sleepOff: p.offSleepVaries ? '23:30' : okTime(p.sleepOff) || okTime(p.sleep) || '23:00',
    offWakeVaries: !!p.offWakeVaries, offSleepVaries: !!p.offSleepVaries,
    workDays: Array.isArray(p.workDays) ? p.workDays : [1, 2, 3, 4, 5],
  };
}

// Janelas livres (em minutos desde 00:00) num dia de trabalho ou de folga:
// do acordar ao dormir, tirando o expediente e o almoço.
export function freeWindows(p, work) {
  const r = routine(p);
  const wake = toMin(work ? r.wake : r.wakeOff);
  let sleep = toMin(work ? r.sleep : r.sleepOff);
  if (sleep <= wake) sleep += 1440;
  let wins = [[wake, sleep]];
  const cut = (a, b) => { wins = wins.flatMap(([s, e]) => (b <= s || a >= e ? [[s, e]] : [[s, a], [b, e]].filter(([x, y]) => y - x >= 15))); };
  if (work && r.workDays.length) { const ws = toMin(r.workStart); let we = toMin(r.workEnd); if (we <= ws) we += 1440; cut(ws, we); }
  cut(12 * 60, 13 * 60);
  return wins;
}
export const freeTotal = (wins) => wins.reduce((a, [s, e]) => a + e - s, 0);
export function fmtWindows(wins) {
  return wins.map(([s, e]) => `${toTime(s)}–${toTime(e)}`).join(' e ');
}

// Encaixa cada missão num horário dentro do tempo livre (dia de trabalho → time,
// dia de folga → offTime). Âncoras fixas: luz ao acordar, salada no almoço,
// desacelerar antes de dormir; o resto ocupa as janelas livres em ordem.
function scheduleTimes(p, missions) {
  const r = routine(p);
  for (const work of [true, false]) {
    if (work && !r.workDays.length) continue;
    const key = work ? 'time' : 'offTime';
    const wake = toMin(work ? r.wake : r.wakeOff);
    let sleep = toMin(work ? r.sleep : r.sleepOff); if (sleep <= wake) sleep += 1440;
    const wins = freeWindows(p, work).map((w) => [...w]);
    const reserve = (a, b) => { for (let i = wins.length - 1; i >= 0; i--) { const [s, e] = wins[i]; if (b <= s || a >= e) continue; wins.splice(i, 1, ...[[s, a], [b, e]].filter(([x, y]) => y - x >= 10)); } };
    const applies = (m) => m.days.some((d) => r.workDays.includes(d) === work);
    const set = (m, min) => { m[key] = toTime(min); };
    let wd = p.windDown && (work || !r.workDays.length) ? toMin(p.windDown) : sleep - 30;
    if (wd < wake) wd += 1440; // desacelerar depois da meia-noite
    if (wd >= sleep) wd = sleep - 30;
    const byT = (t) => missions.filter((m) => m.template === t && applies(m));
    reserve(wd, sleep); // a última meia hora é para desacelerar, com ou sem a missão de sono
    // O nome leva o horário do dia de trabalho (ou o único horário, se não trabalha).
    for (const m of byT('sono')) { set(m, wd); if (work || !r.workDays.length) m.name = `Desacelere às ${toTime(wd)}`; }
    for (const m of byT('luz')) { set(m, wake + 15); reserve(wake, wake + 30); }
    for (const m of byT('salada')) set(m, 12 * 60 + 30);
    for (const m of byT('fruta')) set(m, 15 * 60 + 30);
    for (const m of byT('cafeina')) set(m, 16 * 60);
    // Bloco de trabalho: no expediente (dia de trabalho) ou numa manhã livre (quem não tem dias de trabalho).
    const ws = work ? toMin(r.workStart) : 9 * 60;
    let we = work ? toMin(r.workEnd) : 18 * 60; if (we <= ws) we += 1440;
    if (work || !r.workDays.length) {
      // Em sequência: importante → demorada → bloco de foco; mensagens, rápidas e contato espalhados, sempre dentro do expediente.
      const inWork = (t, dur = 15) => Math.max(ws, Math.min(t, we - dur));
      let cur = ws;
      for (const [t, dur] of [['prioridade', 30], ['demorada', 45], ['foco', 25]]) for (const m of byT(t)) { set(m, inWork(cur, dur)); cur += dur + 15; }
      for (const m of byT('comunicacao')) set(m, inWork(Math.max(cur, ws + (we - ws) * 0.35)));
      for (const m of byT('simples')) set(m, inWork(Math.max(cur + 30, ws + (we - ws) * 0.55)));
      for (const m of byT('contatos')) set(m, inWork(ws + (we - ws) * 0.8));
    }
    // Fim do dia, de trás para frente a partir do desacelerar, sem sobrepor.
    let night = wd;
    const atNight = (m, dur) => { night -= dur; set(m, night); reserve(night, night + dur); };
    for (const m of missions.filter((x) => x.quit && applies(x))) atNight(m, 5);
    for (const m of byT('financas')) atNight(m, 10);
    for (const m of byT('organizacao')) {
      const morning = wins.find(([s, e]) => s < (work ? toMin(r.workStart) : 12 * 60) && e - s >= 45);
      if (morning) { set(m, morning[1] - 15); m.name = 'Planeje o dia'; }
      else { atNight(m, 10); m.name = 'Planeje o dia seguinte'; }
    }
    // Atividades com duração ocupam as janelas livres; só disputam horário
    // missões que caem em algum mesmo dia da semana.
    const taken = [];
    const alloc = (m, prefer) => {
      const dur = m.minutes || 20;
      let free = wins.map((w) => [...w]);
      for (const t of taken) if (t.days.some((d) => m.days.includes(d))) {
        free = free.flatMap(([s, e]) => (t.b <= s || t.a >= e ? [[s, e]] : [[s, t.a], [t.b, e]].filter(([x, y]) => y - x >= 10)));
      }
      const fits = free.filter(([s, e]) => e - s >= dur);
      const after = (w) => w[0] >= 14 * 60;
      const pick = prefer === 'end' ? [...fits].reverse()[0]
        : prefer === 'morning' ? fits.find((w) => !after(w)) || fits.find(after)
          : fits.find(after) || fits[fits.length - 1];
      if (!pick) return;
      // Dia de trabalho: 15 min de folga depois do expediente. Folga: atividades da noite a partir das 17h.
      const eveStart = work ? pick[0] + (after(pick) ? 15 : 0) : prefer === 'evening' && pick[1] - dur >= 17 * 60 ? Math.max(pick[0], 17 * 60) : pick[0];
      const start = prefer === 'end' ? pick[1] - dur : eveStart;
      set(m, start);
      taken.push({ a: start - 10, b: start + dur + 10, days: m.days.filter((d) => r.workDays.includes(d) === work) });
    };
    const pref = p.training?.period === 'manha' ? 'morning' : 'evening';
    for (const m of missions.filter((x) => x.area === 'treino' && x.activity && ACTIVITIES[x.activity]?.group === 'exercicio' && applies(x))) alloc(m, m.template === 'caminhada' ? 'evening' : pref);
    for (const t of ['recuperacao', 'estudo', 'idioma', 'capacitacao']) for (const m of byT(t)) alloc(m, 'evening');
    for (const m of byT('leitura')) alloc(m, 'end');
  }
  // Folga com horário variável: itens presos ao acordar/dormir ficam sem hora fixa nesses dias.
  for (const m of missions) {
    if (r.offWakeVaries && m.anchor === 'ao acordar') m.offTime = null;
    if (r.offSleepVaries && m.anchor === 'antes de dormir') m.offTime = null;
  }
  for (const m of missions) if (m.time || m.offTime) { const h = toMin(m.time || m.offTime) / 60; m.period = h < 12 ? 'manha' : h < 18 ? 'tarde' : 'noite'; }
}

// Próxima ação recomendada: prioridade + período atual + horário.
export function nextAction(state, now = new Date()) {
  const day = dayKey(now);
  const cur = periodOf(now);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const pr = state.profile?.priorities || [];
  const cands = [];
  for (const { m, status } of agenda(state, day, day)) {
    if (!(status === 'pendente' || status === 'parcial') || m.maintenance) continue;
    const s = actionScore(state, m, now);
    const trig = m.triggers?.length ? m.triggers.findIndex((_, i) => !triggerDone(state, m.id, day, i)) : null;
    cands.push({ m, score: s, trigger: trig });
  }
  cands.sort((a, b) => b.score - a.score);
  return cands[0] || null;
}

// Quanto uma missão pendente faz sentido agora (prioridade, período e horário).
function actionScore(state, m, now) {
  const day = dayKey(now);
  const cur = periodOf(now);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const pr = state.profile?.priorities || [];
  {
    let s = m.score || 0;
    const rank = pr.indexOf(m.area);
    if (rank >= 0) s += 30 - rank * 8;
    const per = missionPeriod(state, m, day);
    if (per === cur) s += 25;
    else if (per !== 'qualquer' && PERIOD_ORDER[per] < PERIOD_ORDER[cur]) s += PERIOD_ORDER[cur] - PERIOD_ORDER[per] === 1 ? 10 : -15;
    else if (per !== 'qualquer') s -= 20;
    const t = minutesOf(missionTime(m, day, state.profile));
    if (t != null) {
      const d = nowMin - t;
      if (d >= -45 && d <= 90) s += 80; else if (d < -45) s -= 40;
    }
    return s;
  }
}

// ---------------------------------------------------------------- semanas, revisão e adaptação

export function weekDays(ws) {
  return Array.from({ length: 7 }, (_, i) => addDays(ws, i));
}

export function weekStats(state, m, ws, today = dayKey()) {
  let planned = 0, done = 0, extra = 0, moved = 0;
  for (const d of weekDays(ws)) {
    if (d > today) break;
    const st = dayStatus(state, m, d, today);
    if (m.triggers?.length) {
      extra += state.logs.filter((l) => l.missionId === m.id && l.day === d && l.type === 'extra').length;
      if (!st) continue;
      if (st === 'reagendada') { moved++; continue; }
      const n = m.triggers.filter((_, i) => triggerDone(state, m.id, d, i)).length;
      done += n;
      planned += d === today && st !== 'concluida' ? n : m.triggers.length; // hoje: só conta o que já foi feito
      continue;
    }
    if (st === 'reagendada') { moved++; continue; }
    const sched = isScheduled(state, m, d);
    if (st === 'concluida' || st === 'menor') { if (sched) { planned++; done++; } else extra++; }
    else if ((st === 'parcial' && d < today) || st === 'recaida') planned++; // meta não batida ou recaída
    else if (st === 'perdida') planned++;
  }
  return { planned, done, extra, moved };
}

function lastEffort(state, m, ws) {
  const days = new Set(weekDays(ws));
  const ls = state.logs.filter((l) => l.missionId === m.id && days.has(l.day) && l.meta?.effort).sort((a, b) => b.ts - a.ts);
  return m.reviews?.[ws]?.effort || ls[0]?.meta.effort || null;
}

// Revisão semanal: olha a semana anterior e propõe ajuste — nunca aplica sozinho.
export function reviewFor(state, m, today = dayKey()) {
  if (m.status !== 'active' || m.kind !== 'scheduled' || m.adaptive === 'none') return null;
  const ws = addDays(weekStart(today), -7);
  if (m.createdDay > addDays(ws, 6)) return null;
  if (m.reviews?.[ws]?.decision) return null;
  const stats = weekStats(state, m, ws, today);
  if (!stats.planned && !stats.extra) return null;
  const effort = lastEffort(state, m, ws);
  if (stats.done >= stats.planned && stats.planned > 0) {
    if (!effort) return { m, ws, stats, effort, kind: 'ask' };
    const prevWs = addDays(ws, -7);
    const prevStats = weekStats(state, m, prevWs, today);
    const regular = m.createdDay > addDays(prevWs, 6) || prevStats.planned === 0 || prevStats.done >= prevStats.planned;
    if (effort === 'tranquilo' && regular && m.adaptive === 'up' && m.days.length < 7) return { m, ws, stats, effort, kind: 'increase', to: m.days.length + 1 };
    return { m, ws, stats, effort, kind: 'keep' };
  }
  if (stats.done < stats.planned) return { m, ws, stats, effort, kind: 'adjust' };
  return null;
}

const REVIEW_ORDER = { increase: 0, adjust: 1, ask: 2, keep: 3 };
export function pendingReviews(state, today = dayKey()) {
  return state.missions.map((m) => reviewFor(state, m, today)).filter(Boolean).sort((a, b) => REVIEW_ORDER[a.kind] - REVIEW_ORDER[b.kind]);
}

export function suggestExtraDay(m, profile) {
  const allowed = profile?.workDays?.length ? profile.workDays : [0, 1, 2, 3, 4, 5, 6];
  const cand = allowed.filter((d) => !m.days.includes(d));
  if (!cand.length) return [0, 1, 2, 3, 4, 5, 6].find((d) => !m.days.includes(d));
  const order = (d) => (d + 6) % 7;
  let best = cand[0], bestGap = -1;
  for (const c of cand) {
    const gap = Math.min(...m.days.map((d) => Math.min(Math.abs(order(c) - order(d)), 7 - Math.abs(order(c) - order(d)))), 7);
    if (gap > bestGap) { best = c; bestGap = gap; }
  }
  return best;
}

export function applyReview(state0, mid, ws, decision, extra = {}) {
  const state = clone(state0);
  const m = findMission(state, mid);
  if (!m) return state0;
  m.reviews = { ...(m.reviews || {}), [ws]: { ...(m.reviews?.[ws] || {}), ...extra, decision, at: Date.now() } };
  if (decision === 'increase') {
    const d = extra.day ?? suggestExtraDay(m, state.profile);
    if (d != null && !m.days.includes(d)) m.days.push(d);
  } else if (decision === 'reduce' && m.days.length > 1) {
    const d = extra.day ?? m.days[m.days.length - 1];
    m.days = m.days.filter((x) => x !== d);
  } else if (decision === 'swap-day' && extra.from != null && extra.to != null) {
    m.days = m.days.map((x) => (x === extra.from ? extra.to : x));
  } else if (decision === 'trigger' && extra.trigger) {
    m.criterion = extra.trigger;
  }
  // Atividade física: o perfil guarda a rotina; mantém os dois em sincronia.
  const mods = state.profile?.training?.mods;
  if (m.area === 'treino' && m.activity && mods?.[m.activity]) {
    mods[m.activity] = { ...mods[m.activity], days: [...m.days], perWeek: m.days.length };
  }
  return state;
}

export function setReviewEffort(state0, mid, ws, effort) {
  const state = clone(state0);
  const m = findMission(state, mid);
  if (m) m.reviews = { ...(m.reviews || {}), [ws]: { ...(m.reviews?.[ws] || {}), effort } };
  return state;
}

// ---------------------------------------------------------------- desafio semanal

export const CHALLENGE_TYPES = {
  dupla: { name: 'Dupla constante', icon: 'link', hint: 'As duas ações no mesmo dia — constância.' },
  variedade: { name: 'Variedade', icon: 'compass', hint: 'Cada ação em dias diferentes — variedade.' },
  retomada: { name: 'Retomada', icon: 'phoenix', hint: 'Voltar depois de uma falha ou pausa — retomada.' },
};

// Cada capítulo ganha um nome pela trilha da primeira ação (regra de jogo, só identidade).
const CHAPTER_NAME = { hidratacao: 'Fonte Clara', alimentacao: 'Mesa Posta', movimento: 'Passo Firme', treino: 'Ritmo de Ferro', sono: 'A Vigília', foco: 'Lâmina Afiada', tabaco: 'O Juramento', alcool: 'O Juramento' };
export function chapterName(state, c) {
  const a = findMission(state, c.a), b = findMission(state, c.b);
  if (c.type === 'retomada') return 'O Retorno';
  return CHAPTER_NAME[trailOf(a)] || CHAPTER_NAME[trailOf(b)] || (c.type === 'dupla' ? 'Dupla Constante' : 'Duas Frentes');
}
// Uma linha para Hoje: o que falta no capítulo (o cartão completo fica em Missões).
export function chapterHint(state, today = dayKey()) {
  const ws = weekStart(today);
  const c = state.challenges?.[ws];
  if (!c) return null;
  const p = challengeProgress(state, c, ws);
  const name = chapterName(state, c);
  const boss = chapterBoss(state, c, ws, today);
  if (p.done) return { name, boss, done: true, text: `${boss.name} derrotado: capítulo “${name}” concluído.` };
  const part = p.parts.find((x) => x.v < x.n);
  const what = part?.mid ? `“${findMission(state, part.mid)?.name || ''}”` : part?.label || 'ações';
  return { name, boss, done: false, text: `${boss.name} (${boss.hp} de vida): falta${part.n - part.v > 1 ? 'm' : ''} ${part.n - part.v} × ${what}.` };
}

export function challengeText(state, c) {
  const a = findMission(state, c.a)?.name || '—';
  const b = findMission(state, c.b)?.name || '—';
  if (c.type === 'dupla') return `Fazer “${a}” e “${b}” no mesmo dia, em ${c.n} dias desta semana.`;
  if (c.type === 'variedade') return `Registrar “${a}” em ${c.n} dias e “${b}” em ${c.n} dias desta semana.`;
  return `Retomar ${c.n} vezes: voltar a “${a}” ou “${b}” no dia seguinte a uma falha ou depois de 2+ dias sem registro.`;
}

// A recompensa se divide entre os atributos que as duas ações desenvolvem.
export function challengeWeights(state, c) {
  const w = {};
  for (const id of [c.a, c.b]) for (const [k, v] of Object.entries(weightsOf(findMission(state, id)))) w[k] = (w[k] || 0) + v / 2;
  return w;
}

function doneDays(state, mid, days) {
  const s = new Set();
  for (const l of state.logs) if (l.missionId === mid && days.has(l.day) && l.type !== 'extra' && l.type !== 'progress') s.add(l.day);
  return s;
}

export function challengeProgress(state, c, ws) {
  const days = weekDays(ws);
  const set = new Set(days);
  const A = doneDays(state, c.a, set), B = doneDays(state, c.b, set);
  if (c.type === 'dupla') {
    const both = days.filter((d) => A.has(d) && B.has(d)).length;
    return { value: Math.min(both, c.n), goal: c.n, done: both >= c.n, parts: [{ label: 'dias com as duas', v: both, n: c.n }] };
  }
  if (c.type === 'variedade') {
    return { value: Math.min(A.size, c.n) + Math.min(B.size, c.n), goal: c.n * 2, done: A.size >= c.n && B.size >= c.n, parts: [{ mid: c.a, v: A.size, n: c.n }, { mid: c.b, v: B.size, n: c.n }] };
  }
  let rec = 0;
  for (const mid of [c.a, c.b]) {
    const m = findMission(state, mid);
    if (!m) continue;
    const all = [...new Set(state.logs.filter((l) => l.missionId === mid && l.type !== 'extra' && l.type !== 'progress').map((l) => l.day))].sort();
    for (const d of days) {
      if (!all.includes(d)) continue;
      const missedY = dayStatus(state, m, addDays(d, -1), d) === 'perdida';
      const prev = all.filter((x) => x < d).pop();
      if (missedY || (prev && diffDays(prev, d) >= 3)) rec++;
    }
  }
  return { value: Math.min(rec, c.n), goal: c.n, done: rec >= c.n, parts: [{ label: 'retomadas', v: rec, n: c.n }] };
}

function reconcileChallenges(state, day) {
  const ws = weekStart(day);
  const c = state.challenges?.[ws];
  if (!c) return null;
  const id = `ch:${ws}`;
  const has = state.logs.some((l) => l.id === id);
  const p = challengeProgress(state, c, ws);
  if (p.done && !has) {
    const w = c.w || challengeWeights(state, c);
    // Data da recompensa: o último dia da semana em que uma das duas ações foi registrada.
    const set = new Set(weekDays(ws));
    const grantDay = state.logs.filter((l) => (l.missionId === c.a || l.missionId === c.b) && set.has(l.day)).map((l) => l.day).sort().pop() || day;
    const log = { id, day: grantDay, ts: Date.now(), name: `Capítulo: ${chapterName(state, c)}`, w, attr: primaryAttr(w), xp: CHALLENGE_XP, type: 'challenge', missionId: null };
    state.logs.push(log);
    return { granted: log };
  }
  if (!p.done && has) {
    state.logs = state.logs.filter((l) => l.id !== id);
    return { revoked: id };
  }
  return null;
}

export function setChallenge(state0, ws, c, today = dayKey()) {
  const state = clone(state0);
  state.challenges = { ...(state.challenges || {}) };
  if (c) state.challenges[ws] = { type: c.type, a: c.a, b: c.b, n: c.n, w: challengeWeights(state, c), createdTs: Date.now() };
  else { delete state.challenges[ws]; state.logs = state.logs.filter((l) => l.id !== `ch:${ws}`); }
  reconcileChallenges(state, today >= ws && today <= addDays(ws, 6) ? today : ws);
  return state;
}

export function suggestChallenge(state, today = dayKey()) {
  const hide = state.settings?.hideSensitive;
  const act = state.missions.filter((m) => m.status === 'active' && m.kind === 'scheduled' && !m.impulse && !m.quit && !m.maintenance && !(hide && isSensitiveMission(m)));
  if (act.length < 2) return null;
  const prev = addDays(weekStart(today), -7);
  const rated = act.map((m) => ({ m, s: weekStats(state, m, prev, today) }));
  const missed = rated.filter((r) => r.s.planned > r.s.done);
  if (missed.length) {
    const b = rated.find((r) => r.m.id !== missed[0].m.id);
    return { type: 'retomada', a: missed[0].m.id, b: b.m.id, n: 2 };
  }
  // Capítulo com ações que você escolheu (cartas, obstáculos, rotas), de trilhas diferentes:
  // ex.: "Beba um copo de água na primeira pausa" em 2 dias e "Inclua um vegetal" em 2 dias.
  const byScore = [...act].sort((x, y) => (y.score || 0) - (x.score || 0));
  const eligible = byScore.filter((m) => m.kind === 'scheduled' && trailOf(m) && m.days.length >= 2);
  const chosen = eligible.filter((m) => m.card || m.because);
  const ca = chosen[0] || null;
  const cb = ca && (chosen.find((m) => trailOf(m) !== trailOf(ca)) || eligible.find((m) => trailOf(m) !== trailOf(ca)));
  if (ca && cb) return { type: 'variedade', a: ca.id, b: cb.id, n: Math.min(2, ca.days.length, cb.days.length) };
  const [a, b] = byScore;
  const common = a.days.filter((d) => b.days.includes(d)).length;
  if (common >= 3 || a.kind === 'habit' || b.kind === 'habit') return { type: 'dupla', a: a.id, b: b.id, n: 3 };
  return { type: 'variedade', a: a.id, b: b.id, n: 2 };
}

// ---------------------------------------------------------------- resumos

export function weekSummary(state, ws, today = dayKey(), opt = {}) {
  const hide = opt.hideSensitive ?? state.settings?.hideSensitive;
  const days = new Set(weekDays(ws));
  const logs = state.logs.filter((l) => days.has(l.day));
  const lines = [];
  const sched = [];
  for (const m of state.missions) {
    if (m.impulse) continue;
    if (hide && isSensitiveMission(m)) continue;
    if (m.status === 'archived' && !logs.some((l) => l.missionId === m.id)) continue;
    if (m.triggers?.length) {
      const s = weekStats(state, m, ws, today);
      if (s.planned || s.done) {
        const label = m.activity === 'hidratacao' ? 'pausas de hidratação planejadas' : `momentos planejados de “${m.name}”`;
        lines.push({ text: `Você cumpriu ${s.done} de ${s.planned} ${label}.` + (s.extra ? ` Mais ${s.extra} registro${s.extra > 1 ? 's' : ''} extra.` : '') });
      }
    } else if (m.kind === 'scheduled') {
      const s = weekStats(state, m, ws, today);
      if (s.planned) sched.push({ m, s });
    } else if (m.focusTimer) {
      const f = logs.filter((l) => l.missionId === m.id);
      if (f.length) {
        const min = f.reduce((a, l) => a + (l.minutes || l.meta?.minutes || 0), 0);
        lines.push({ text: `${f.length} bloco${f.length > 1 ? 's' : ''} de foco concluído${f.length > 1 ? 's' : ''} (${min} min).` });
      }
    } else if (m.kind === 'habit') {
      const f = logs.filter((l) => l.missionId === m.id);
      if (f.length) lines.push({ text: `${m.name}: ${f.length} registro${f.length > 1 ? 's' : ''}.` });
    }
  }
  // Um balanço só (os dias, um por um, já aparecem logo abaixo no Histórico).
  if (sched.length) {
    const planned = sched.reduce((a, x) => a + x.s.planned, 0), done = sched.reduce((a, x) => a + Math.min(x.s.done, x.s.planned), 0);
    const low = sched.filter((x) => x.s.done / x.s.planned < 0.5).sort((a, b) => a.s.done / a.s.planned - b.s.done / b.s.planned).slice(0, 2);
    const top = sched.filter((x) => x.s.planned >= 2 && x.s.done >= x.s.planned).slice(0, 3);
    lines.unshift({ text: `Missões do plano: ${done} de ${planned} feitas.` });
    if (top.length) lines.push({ text: `Em dia: ${top.map((x) => x.m.name).join(', ')}.` });
    if (low.length) lines.push({ text: `Pedindo atenção: ${low.map((x) => `${x.m.name} (${x.s.done} de ${x.s.planned})`).join(', ')}.` });
  }
  const acts = logs.filter((l) => l.type === 'activity');
  if (acts.length) {
    const by = {};
    for (const l of acts) { by[l.name] ||= { n: 0, min: 0 }; by[l.name].n++; by[l.name].min += l.minutes || 0; }
    lines.push({ text: `Atividades fora do plano: ${Object.entries(by).map(([n, v]) => `${n} ${v.n}× (${v.min} min)`).join(', ')}.` });
  }
  const pens = logs.filter((l) => l.type === 'penalty');
  if (pens.length) lines.push({ text: `${pens.length} falta${pens.length > 1 ? 's' : ''} na semana: ${pens.reduce((a, l) => a + l.xp, 0)} XP. Cada item feito volta a somar.`, neg: true });
  const laps = logs.filter((l) => l.type === 'relapse' && !(hide && IMPULSES[l.impulse]?.sensitive));
  if (laps.length) lines.push({ text: `${laps.length} ${laps.length > 1 ? 'recaídas registradas' : 'recaída registrada'} com honestidade.` });
  const imp = logs.filter((l) => l.type !== 'swap' && l.type !== 'relapse' && (l.impulse || l.sensitive || findMission(state, l.missionId)?.impulse));
  if (imp.length) {
    const keyOf = (l) => l.impulse || l.sensitive || findMission(state, l.missionId)?.impulse || 'outro';
    const shown = hide ? imp.filter((l) => !IMPULSES[keyOf(l)]?.sensitive) : imp;
    const hiddenN = imp.length - shown.length;
    const cnt = {};
    for (const l of shown) cnt[keyOf(l)] = (cnt[keyOf(l)] || 0) + 1;
    const parts = Object.entries(cnt).map(([k, n]) => `${n} ${IMPULSES[k]?.sum || 'outros'}`);
    if (hiddenN) parts.push(`${hiddenN} privada${hiddenN > 1 ? 's' : ''}`);
    lines.push({ text: `Você segurou a vontade ${imp.length} vez${imp.length > 1 ? 'es' : ''} (${parts.join(', ')}).` });
  }
  const full = [...days].filter((d) => logs.some((l) => l.id === `dia:${d}`)).length;
  if (full) lines.unshift({ text: `${full} ${full > 1 ? 'dias' : 'dia'} com a quest diária zerada.` });
  const xpBy = {};
  let xp = 0;
  for (const l of logs) { xp += l.xp || 0; for (const [k, v] of Object.entries(logSplit(l))) xpBy[k] = (xpBy[k] || 0) + v; }
  return { lines, xp, xpBy, count: logs.length };
}

// ---------------------------------------------------------------- perfil e plano

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
const byWeekOrder = (a, b) => ((a + 6) % 7) - ((b + 6) % 7);

function spreadDays(cands, n) {
  const s = [...cands].sort(byWeekOrder);
  if (n >= s.length) return s;
  if (n <= 0) return [];
  const out = [];
  const step = s.length / n;
  for (let i = 0; i < n; i++) out.push(s[Math.min(s.length - 1, Math.floor(i * step + step / 2))]);
  return [...new Set(out)];
}

// Compatibilidade com perfis antigos (treino único, cigarro/álcool separados).
export function normProfile(p0) {
  const p = { ...(p0 && typeof p0 === 'object' ? p0 : {}) };
  for (const k of ['priorities', 'easy', 'hard']) p[k] = Array.isArray(p[k]) ? p[k].filter((a) => AREAS[a]) : [];
  for (const k of ['workDays', 'saladDays']) if (p[k] != null) p[k] = Array.isArray(p[k]) ? p[k].map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6) : [];
  for (const k of ['windDown', 'wake', 'sleep', 'workStart', 'workEnd', 'wakeOff', 'sleepOff']) { if (okTime(p[k])) p[k] = okTime(p[k]); else delete p[k]; }
  delete p.windDownWeekend;
  p.offWakeVaries = !!p.offWakeVaries; p.offSleepVaries = !!p.offSleepVaries;
  if (Array.isArray(p.workFocus)) p.workFocus = p.workFocus.filter((k, i, a) => WORK_FOCUS[k] && a.indexOf(k) === i); else delete p.workFocus;
  if (p.waterTarget === undefined) delete p.waterTarget;
  if (p.variants && typeof p.variants === 'object') p.variants = Object.fromEntries(Object.entries(p.variants).filter(([, v]) => Number.isInteger(v) && v >= 0 && v < 20)); else delete p.variants;
  delete p.timeNormal; delete p.timeBusy; delete p.periods; delete p.weekendPeriods; delete p.weekendDifferent;
  if (typeof p.name !== 'string') p.name = ''; else p.name = p.name.slice(0, 30);
  const gl = (Array.isArray(p.goals) ? p.goals : p.goal ? [p.goal] : []).filter((k, i, a) => GOALS[k] && a.indexOf(k) === i).slice(0, 3);
  if (gl.length) { p.goals = gl; p.goal = gl[0]; } else { delete p.goals; delete p.goal; }
  p.waterTarget = [1500, 2000, 2500, 3000, 3500].includes(Number(p.waterTarget)) ? Number(p.waterTarget) : undefined;
  delete p.timeBusy; delete p.waterTriggers;
  const tr = { ...(p.training && typeof p.training === 'object' ? p.training : {}) };
  delete tr.level;
  if (tr.mods && typeof tr.mods === 'object') {
    const mods = {};
    for (const [k, c] of Object.entries(tr.mods)) if (ACTIVITIES[k]?.group === 'exercicio' && c && typeof c === 'object') {
      mods[k] = { perWeek: Math.max(0, Math.min(7, Number(c.perWeek) || 0)), days: Array.isArray(c.days) ? c.days.map(Number).filter((d) => d >= 0 && d <= 6) : [], minutes: Number(c.minutes) || ACTIVITIES[k].minutes, plan: cleanWorkouts(c.plan) || {} };
    }
    tr.mods = mods;
  } else delete tr.mods;
  if (!tr.mods) {
    tr.mods = {};
    if (tr.perWeek > 0) tr.mods.musculacao = { perWeek: tr.perWeek, days: tr.days?.length ? tr.days : [], minutes: 60 };
  }
  p.training = tr;
  p.track = Object.fromEntries(TRACKABLE.filter((k) => p.track?.[k]).map((k) => [k, true]));
  if (p.trackSmoke) p.track.cigarro = true;
  if (p.trackAlcohol) p.track.alcool = true;
  delete p.trackSmoke; delete p.trackAlcohol;
  const ob = {};
  if (p.obstacles && typeof p.obstacles === 'object') {
    for (const [t, ks] of Object.entries(p.obstacles)) {
      if (!OBSTACLES[t] || !Array.isArray(ks)) continue;
      const v = ks.filter((k, i, a) => OBSTACLES[t].some((o) => o.k === k) && a.indexOf(k) === i).slice(0, 2);
      if (v.length) ob[t] = v;
    }
  }
  p.obstacles = ob;
  if (!EXPERIENCE[p.experience]) delete p.experience;
  if (!WORK_STYLES[p.workStyle]) delete p.workStyle;
  const when = {};
  for (const [k, def] of Object.entries(HABIT_WHEN)) {
    const w = p.when?.[k];
    if (w && def.modes[w.mode]) when[k] = { mode: w.mode, ...(w.mode === 'dias' ? { days: (Array.isArray(w.days) ? w.days : []).map(Number).filter((d, i, a) => d >= 0 && d <= 6 && a.indexOf(d) === i) } : {}) };
  }
  if (Object.keys(when).length) p.when = when; else delete p.when;
  if (!PLACES[p.place]) delete p.place;
  p.declined = Array.isArray(p.declined) ? [...new Set(p.declined.filter((x) => typeof x === 'string'))].slice(-60) : [];
  if (p.obstaclesAsked) p.obstaclesAsked = true; else delete p.obstaclesAsked;
  return p;
}

export function trainingDays(p) {
  const s = new Set();
  for (const c of Object.values(p.training?.mods || {})) for (const d of modalityDays(p, c)) s.add(d);
  return [...s];
}

export function areaScore(p, a) {
  const pr = p.priorities || [];
  const r = pr.indexOf(a);
  let s = r >= 0 ? 100 - r * 20 : 0;
  if (p.hard?.includes(a)) s += 25;
  if (p.easy?.includes(a) && !p.hard?.includes(a)) s -= 20;
  return s;
}

export function modalityDays(p, cfg = {}) {
  if (cfg.days?.length) return [...cfg.days].sort(byWeekOrder);
  const n = Number(cfg.perWeek) || 0;
  return n ? spreadDays(p.workDays?.length >= n ? p.workDays : ALL_DAYS, n) : [];
}

export function modalityMission(p, key, cfg = {}) {
  const a = ACTIVITIES[key];
  const minutes = cfg.minutes || a.minutes;
  const days = modalityDays(p, cfg);
  return {
    id: key === 'musculacao' ? 'tpl-treino' : `tpl-mod-${key}`,
    template: key === 'musculacao' ? 'treino' : `mod-${key}`,
    area: 'treino', kind: 'scheduled', activity: key, name: `Treine ${minutes} min · ${a.name}`, minutes, days,
    period: p.training?.period || 'qualquer', adaptive: 'adjust', quick: false, workouts: cfg.plan || null,
    criterion: `Concluir a sessão e dizer a intensidade. O Crônica não prescreve carga.`,
    reason: `${a.why} ${days.length}× por semana (${fmtDays(days)}), como você informou.`,
  };
}

// Itens que os objetivos combinam no checklist diário. Cada um tem ação concreta,
// critério simples e motivo ligado às respostas.
function itemBuilders(p, gk) {
  const r = routine(p);
  const days = r.workDays.length ? [...r.workDays] : ALL_DAYS; // tarefas de trabalho só em dias de trabalho
  const per = ['manha'];
  const evening = true;
  const g = GOALS[gk] || GOALS[goalsOf(p)[0]] || GOALS.saude;
  // Tempo livre real decide o tamanho do estudo (descontando treino).
  const work = r.workDays.length > 0;
  const freeEve = freeWindows(p, work).filter(([s]) => s >= 14 * 60).reduce((a, [s, e]) => a + e - s, 0) - 45;
  const studyMin = freeEve >= 150 ? 30 : freeEve >= 75 ? 20 : 15;
  const goalTxt = `Para ${g.label.toLowerCase()}`;
  const water = p.waterTarget || Math.max(...(goalsOf(p).length ? goalsOf(p) : ['saude']).map((k) => GOALS[k].water));
  const tDays = trainingDays(p);
  const restDays = ALL_DAYS.filter((d) => !tDays.includes(d));
  const focusMin = 25;
  // Desacelerar 30 min antes de dormir — de manhã para quem dorme de dia (turno da noite).
  const windDown = p.windDown || toTime(toMin(p.sleep || '23:00') - 30);
  return {
    agua: () => ({ template: 'agua', area: 'hidratacao', name: `Beba ${fmtAmount(water, 'ml')} de água`, activity: 'hidratacao', days: ALL_DAYS, period: 'qualquer',
      goal: { target: water, step: 250, unit: 'ml' }, criterion: 'Toque em +250 ml a cada copo. Bateu a meta, a missão conclui.',
      reason: `${goalTxt}, água suficiente sustenta energia e desempenho. Meta de ${fmtAmount(water, 'ml')} por dia.` }),
    salada: () => ({ template: 'salada', area: 'alimentacao', name: 'Coma salada', activity: 'alimentacao', days: p.saladDays?.length ? p.saladDays : days, period: 'tarde', adaptive: 'up',
      criterion: 'Uma porção de salada ou vegetais numa refeição.', reason: `${goalTxt}, vegetais dão saciedade e micronutrientes com poucas calorias.` }),
    fruta: () => ({ template: 'fruta', area: 'alimentacao', name: 'Coma pelo menos 1 fruta', activity: 'fruta', days: ALL_DAYS, period: 'qualquer',
      criterion: 'Uma fruta inteira em qualquer momento do dia.', reason: `${goalTxt}, fruta é um lanche prático com fibras e vitaminas.` }),
    proteina: () => ({ template: 'proteina', area: 'alimentacao', name: 'Proteína em 3 refeições', activity: 'proteina', days: ALL_DAYS, period: 'qualquer',
      goal: { target: 3, step: 1, unit: 'x' }, criterion: 'Toque a cada refeição com uma boa fonte de proteína.', reason: `${goalTxt}, distribuir proteína no dia ajuda a construir músculo.` }),
    caminhada: () => ({ template: 'caminhada', area: 'treino', name: 'Caminhe 30 min', activity: 'caminhada', minutes: 30, days: restDays.length ? restDays : ALL_DAYS, period: per[0],
      criterion: 'Uma caminhada de 30 min, de uma vez ou em partes.', reason: `${goalTxt}, movimento diário soma muito${tDays.length ? ' — fica nos dias sem treino' : ''}.` }),
    sono: () => ({ template: 'sono', area: 'sono', name: `Desacelere às ${windDown}`, activity: 'sono', days: ALL_DAYS, period: toMin(windDown) < 12 * 60 ? 'manha' : 'noite', anchor: 'antes de dormir',
      time: windDown, adaptive: 'adjust',
      criterion: 'No horário, baixar as luzes e largar as telas.', reason: `${goalTxt}, dormir bem é quando o corpo se recupera. Vale começar a rotina — isso depende de você.` }),
    cafeina: () => ({ template: 'cafeina', area: 'sono', name: 'Sem cafeína depois das 16h', activity: 'cafeina', days: ALL_DAYS, period: 'noite',
      criterion: 'Marque à noite se o último café ou energético foi antes das 16h.', reason: `${goalTxt}: a cafeína fica horas no corpo e atrapalha o sono profundo.` }),
    luz: () => ({ template: 'luz', area: 'sono', name: 'Pegue 10 min de luz natural', activity: 'luz', days: ALL_DAYS, period: 'manha', anchor: 'ao acordar',
      criterion: 'Dez minutos ao ar livre ou na janela, de preferência pela manhã.', reason: `${goalTxt}: luz da manhã acerta o relógio do corpo.` }),
    planejar: () => ({ template: 'organizacao', area: 'organizacao', name: evening ? 'Planeje o dia seguinte' : 'Planeje o dia', activity: 'organizacao', days, period: evening ? 'noite' : 'manha', minutes: 5, adaptive: 'adjust',
      criterion: 'Em 5 min, anote as 3 tarefas mais importantes e a primeira ação de cada.', reason: `${goalTxt}, decidir antes evita perder a manhã escolhendo o que fazer.` }),
    foco: () => ({ template: 'foco', area: 'foco', kind: 'scheduled', name: `Faça um bloco de foco de ${focusMin} min`, activity: 'foco', minutes: focusMin, days, period: per[0],
      criterion: 'Escolha uma tarefa e inicie o cronômetro. Concluir o bloco marca o item.', reason: `${goalTxt}: um bloco protegido por dia, logo no começo do expediente, já muda a semana.` }),
    estudo: () => ({ template: 'estudo', area: 'aprendizado', name: `Estude ${studyMin} min`, activity: 'estudo', minutes: studyMin, days: ALL_DAYS, period: 'noite', adaptive: 'adjust',
      criterion: 'Estudo ativo: exercícios, resumo ou revisão, sem só reler.', reason: `${goalTxt}, um pouco todo dia fixa mais que uma maratona. ${studyMin} min cabem no seu tempo livre depois do trabalho.` }),
    idioma: () => ({ template: 'idioma', area: 'aprendizado', name: 'Pratique um idioma 15 min', activity: 'idioma', minutes: 15, days: ALL_DAYS, period: 'qualquer',
      criterion: 'Aula, app, conversa ou série sem legenda — 15 minutos de prática.', reason: 'Idioma é constância: poucos minutos diários.' }),
    prioridade: () => ({ template: 'prioridade', area: 'trabalho', name: 'Avance a tarefa mais importante', activity: 'carreira', days, period: 'manha',
      criterion: 'Uma ação concreta na tarefa nº 1 do dia antes de abrir e-mails e mensagens.', reason: `${goalTxt}, o que move a carreira raramente é o que está gritando na caixa de entrada.` }),
    demorada: () => ({ template: 'demorada', area: 'trabalho', name: 'Dedique 45 min à tarefa demorada', activity: 'projeto', minutes: 45, days, period: 'manha',
      criterion: 'Aquela tarefa grande que você vive adiando: 45 min sem interrupção, celular longe.', reason: `${goalTxt}, projetos longos só andam com tempo protegido — de preferência no começo do dia.` }),
    simples: () => ({ template: 'simples', area: 'trabalho', name: 'Zere 3 tarefas rápidas', activity: 'rapidas', days, period: 'tarde',
      goal: { target: 3, step: 1, unit: 'x' }, criterion: 'Coisas de até 5 min: responder, agendar, pagar, enviar. Toque a cada uma.', reason: `${goalTxt}, pequenas pendências acumuladas pesam mais do que parecem.` }),
    comunicacao: () => ({ template: 'comunicacao', area: 'trabalho', name: 'Responda mensagens em 2 blocos', activity: 'comunicacao', days, period: 'tarde',
      goal: { target: 2, step: 1, unit: 'x' }, criterion: 'E-mail e mensagens em horários definidos, não o dia todo. Toque a cada bloco.', reason: `${goalTxt}, checar mensagens o tempo todo quebra o foco do que importa.` }),
    contatos: () => ({ template: 'contatos', area: 'trabalho', name: 'Faça um contato profissional', activity: 'contatos', days: spreadDays(days, 2), period: 'tarde',
      criterion: 'Uma mensagem para colega, cliente ou mentor: agradecer, pedir feedback, oferecer ajuda.', reason: `${goalTxt}, relacionamento é o que transforma bom trabalho em oportunidade.` }),
    capacitacao: () => ({ template: 'capacitacao', area: 'trabalho', name: 'Aprenda algo da sua área 20 min', activity: 'capacitacao', minutes: 20, days, period: 'noite',
      criterion: 'Curso, artigo, vídeo técnico ou livro da sua profissão.', reason: `${goalTxt}, ficar melhor no que faz é o caminho mais direto para crescer.` }),
    financas: () => ({ template: 'financas', area: 'financas', name: 'Anote os gastos do dia', activity: 'financas', days: ALL_DAYS, period: 'noite', anchor: 'antes de dormir',
      criterion: 'Registrar tudo que gastou hoje, em qualquer app ou caderno.', reason: 'Saber para onde vai o dinheiro é o primeiro passo para ele render.' }),
    leitura: () => ({ template: 'leitura', area: 'aprendizado', anchor: 'antes de dormir', name: 'Leia 20 min', activity: 'leitura', minutes: 20, days: ALL_DAYS, period: 'noite',
      criterion: 'Vinte minutos de leitura longe do celular.', reason: `${goalTxt}: leitura treina atenção sustentada.` }),
    recuperacao: () => ({ template: 'recuperacao', area: 'recuperacao', name: 'Alongue 10 min', activity: 'mobilidade', minutes: 10, days: restDays.length ? restDays : days, period: evening ? 'noite' : per[0],
      criterion: 'Mobilidade ou alongamento leve.', reason: 'Recuperação ativa nos dias sem treino.' }),
  };
}

// Itens extras ligados às prioridades e dificuldades (quando o objetivo não cobre).
const AREA_ITEM = { hidratacao: 'agua', alimentacao: 'salada', sono: 'sono', recuperacao: 'recuperacao', foco: 'foco', organizacao: 'planejar', aprendizado: 'estudo', trabalho: 'prioridade', financas: 'financas' };
const TEMPLATE_KEY = { organizacao: 'planejar' };
// Chave do item do plano a partir do modelo da missão (para o botão "Trocar").
export function itemKeyOf(template) { return TEMPLATE_KEY[template] || template; }
// Alternativas da mesma área para trocar um item do plano.
export function swapOptions(p0, key) {
  const b = itemBuilders(normProfile(p0));
  if (!b[key]) return [];
  const area = b[key]().area;
  return Object.keys(b).filter((k) => b[k]().area === area);
}

// Catálogo para "Sugestões": todos os itens possíveis.
export function catalog(p0) {
  const p = normProfile(p0);
  const b = itemBuilders(p);
  const byArea = {};
  for (const [k, f] of Object.entries(b)) { const x = f(); (byArea[x.area] ||= []).push(f); }
  byArea.impulsos = [() => ({ template: 'impulso', area: 'impulsos', kind: 'habit', impulse: 'outro', name: IMPULSES.outro.name, quick: true,
    criterion: 'Tive vontade e escolhi diferente. Um toque registra.', reason: 'A primeira escolha do dia vale 15 XP; as outras ficam como conquista.' })];
  return byArea;
}

const QUIT_CRITERION = 'À noite, em “Fechar meu dia”: sem vontade ou passou por ela, conta o dia. Se cedeu, registre com honestidade — vale 0 XP e não apaga nada.';
const RESIST_CRITERION = 'Na vontade, o Crônica dá uma troca (sua favorita a um toque). Vencer soma XP; registrar que cedeu vale 0 XP.';
// Objetivo "parar": um item diário por hábito, marcado no fim do dia.
export function quitMission(key, p = {}, today = dayKey(), score = 92) {
  const i = IMPULSES[key];
  return makeMission({ id: `tpl-limpo-${key}`, template: `limpo-${key}`, area: 'impulsos', kind: 'scheduled', activity: 'abstinencia', quit: key, name: i.clean, days: habitDays(normProfile(p), key), period: 'noite', anchor: 'antes de dormir',
    criterion: QUIT_CRITERION,
    reason: `Para parar com ${i.label.toLowerCase()}, um dia de cada vez. Quando a vontade bater, use o botão “${i.want}” para receber uma troca.`, score, createdDay: today });
}

export function impulseMission(key, p = {}, today = dayKey()) {
  const i = IMPULSES[key];
  return makeMission({ id: `tpl-resist-${key}`, template: `resist-${key}`, area: 'impulsos', kind: 'habit', impulse: key, name: i.name, quick: true,
    criterion: RESIST_CRITERION, reason: `Você escolheu acompanhar: ${i.label.toLowerCase()}.`, score: areaScore(p, 'impulsos') + 5, createdDay: today });
}

// Adiciona, altera ou remove (arquiva) uma atividade física da rotina.
export function setModality(state0, key, cfg, today = dayKey()) {
  if (!ACTIVITIES[key]) return state0;
  const state = clone(state0);
  const p = normProfile(state.profile);
  p.training.mods = { ...p.training.mods };
  if (cfg) p.training.mods[key] = cfg; else delete p.training.mods[key];
  state.profile = { ...p, onboarded: state0.profile?.onboarded ?? true };
  const id = key === 'musculacao' ? 'tpl-treino' : `tpl-mod-${key}`;
  const old = findMission(state, id);
  if (!cfg || !modalityDays(p, cfg).length) { if (old) old.status = 'archived'; return state; }
  const nm = makeMission({ ...modalityMission(p, key, cfg), score: 90, createdDay: old?.createdDay || today, reviews: old?.reviews });
  if (old) { delete old.base; delete old.minIntensity; Object.assign(old, nm, { status: 'active', stage: old.stage, stageSince: old.stageSince, stageLog: old.stageLog }); for (const k of ['stage', 'stageSince', 'stageLog']) if (old[k] === undefined) delete old[k]; } else state.missions.push(nm);
  return state;
}

// Plano = checklist diário do objetivo + treinos informados + prioridades não cobertas + vontades.
export function generatePlan(p0, today = dayKey()) {
  const p = normProfile(p0);
  const goals = goalsOf(p).length ? goalsOf(p) : ['saude'];
  const b = itemBuilders(p, goals[0]);
  const missions = [];
  const seen = new Set();
  const declined = new Set(p.declined);
  const add = (base, score, variantOf) => {
    if (seen.has(base.template) || declined.has(base.template)) return;
    seen.add(base.template);
    missions.push(makeMission({ ...base, id: base.id || `tpl-${base.template}`, score, createdDay: today, variantOf }));
  };
  const addKey = (bg, pickFn, key, score) => { const k = pickFn(key); add(bg[k](), score, k !== key ? key : undefined); };
  // Treino: uma missão por modalidade informada; se o objetivo pede treino e não há nenhuma, propõe uma.
  const mods = Object.entries(p.training.mods || {}).filter(([k, c]) => ACTIVITIES[k] && modalityDays(p, c).length);
  for (const [k, c] of mods) add(modalityMission(p, k, c), 95);
  const wfKeys = (p.workFocus?.length ? p.workFocus : WORK_DEFAULT).filter((k) => WORK_FOCUS[k]).map((k) => WORK_FOCUS[k].item);
  const reserved = new Set(goals.flatMap((gk) => GOALS[gk].items).flatMap((it) => (it === 'trabalho' ? wfKeys : [it])));
  // Até 3 objetivos: os itens se intercalam por importância (1º item de cada objetivo,
  // depois os 2ºs...), sem repetir; o motivo cita o objetivo que trouxe o item.
  goals.forEach((gk, r) => {
    const g = GOALS[gk];
    const bg = itemBuilders(p, gk);
    // "Trocar" no plano: a pessoa pode trocar um item por outro da mesma área.
    const pick = (key) => {
      const n = p.variants?.[key] || 0;
      if (!n) return key;
      const alts = swapOptions(p, key);
      // Só alternativas que não estejam já no plano (nem por vir de outro objetivo).
      const free = alts.filter((k) => k === key || (!reserved.has(k) && !seen.has(bg[k]().template)));
      return free[(free.indexOf(key) + n) % free.length];
    };
    g.items.forEach((it, i) => {
      if (it === 'trabalho') {
        const wf = (p.workFocus?.length ? p.workFocus : WORK_DEFAULT).filter((k) => WORK_FOCUS[k]);
        wf.forEach((k, j) => addKey(bg, pick, WORK_FOCUS[k].item, 90 - j * 4 - r * 2));
        return;
      }
      if (it === 'limpo') {
        for (const k of TRACKABLE.filter((x) => p.track[x])) if (!seen.has(`limpo-${k}`)) { seen.add(`limpo-${k}`); missions.push(quitMission(k, p, today, 92 - r * 2)); }
        return;
      }
      if (it === 'treino') {
        if (!mods.length && g.train && !missions.some((m) => m.area === 'treino' && m.activity !== 'caminhada')) {
          const ex = EXPERIENCE[p.experience] || EXPERIENCE.regular;
          const key = PLACES[p.place]?.train || g.train;
          const why = [p.experience && `você está ${ex.label.toLowerCase()}`, p.place && PLACES[p.place].train && `treina ${PLACES[p.place].label.toLowerCase()}`].filter(Boolean).join(' e ');
          add({ ...modalityMission(p, key, { perWeek: ex.perWeek, minutes: ex.minutes }), reason: `Para ${g.label.toLowerCase()}, treino é a base. Proposta inicial: ${ex.perWeek}× por semana, ${ex.minutes} min${why ? `, porque ${why}` : ''} — ajuste em Ajustes.` }, 95 - r);
        }
        return;
      }
      addKey(bg, pick, it, 90 - i * 6 - r * 2);
    });
  });
  // Prioridades e dificuldades que o objetivo ainda não cobre entram em seguida.
  // Suas prioridades explícitas vencem os itens padrão do objetivo no limite de 6.
  const pickP = (key) => {
    const n = p.variants?.[key] || 0;
    if (!n) return key;
    const free = swapOptions(p, key).filter((k) => k === key || !seen.has(b[k]().template));
    return free[(free.indexOf(key) + n) % free.length];
  };
  for (const a of [...(p.priorities || []), ...(p.hard || [])]) {
    const key = AREA_ITEM[a];
    if (!key || seen.has(b[key]().template)) continue; // já está no plano (ou foi trocado lá)
    if (p.variants?.[key] && missions.some((m) => m.variantOf === key)) continue;
    addKey(b, pickP, key, Math.max(65, areaScore(p, a)));
  }
  if ((p.priorities || []).includes('impulsos') && !TRACKABLE.some((k) => p.track[k])) add(catalog(p).impulsos[0](), 40);
  for (const k of TRACKABLE.filter((x) => p.track[x])) { missions.push(impulseMission(k, p, today)); seen.add(`resist-${k}`); }
  const extra = applyObstacles(p, missions, b, add, seen, declined);
  // Checklist enxuto: 6 itens por dia, +1 por objetivo extra e por frente de trabalho além de 4;
  // cartas de obstáculos somam até 2; hábitos em manutenção não ocupam lugar.
  const cap = Math.min(11, 5 + goals.length + Math.min(2, extra) + (goals.includes('carreira') ? Math.max(0, wfKeys.length - 4) : 0));
  // Sessões de treino (as que você informou ou a proposta do objetivo) nunca saem pelo limite.
  const isSession = (m) => m.area === 'treino' && m.activity && ACTIVITIES[m.activity]?.group === 'exercicio' && (m.id === 'tpl-treino' || m.id.startsWith('tpl-mod-'));
  const daily = missions.filter((m) => !m.impulse && m.kind !== 'habit' && !m.maintenance && !isSession(m)).sort((a, c) => c.score - a.score);
  for (const m of daily.slice(cap)) missions.splice(missions.indexOf(m), 1);
  scheduleTimes(p, missions);
  missions.sort((a, c) => c.score - a.score);
  return { missions, summary: planSummary(p, missions) };
}

/**
 * Desde a 3.1, faltar não tira XP já conquistado: a consequência é perder o bônus
 * do dia e a sequência. Registros antigos de falta continuam no histórico como estavam.
 * Mantida para marcar desde quando o Crônica acompanha os dias (penaltiesSince).
 */
export function applyPenalties(state0, today = dayKey()) {
  const state = clone(state0);
  if (!state.penaltiesSince) state.penaltiesSince = today;
  return { state, added: [] };
}

// Dá horário a missões avulsas (Sugestões, vontades ligadas depois).
export function scheduleMissions(p, missions) { scheduleTimes(normProfile(p), missions); return missions; }

// Projeção de nível: XP médio por dia cumprindo o checklist (com bônus de dia
// completo) e em quantos dias cada atributo e o nível geral sobem.
export function planProjection(missions, current = {}, tier = TIERS[0]) {
  const DAY_XP = tier.dayXP;
  const daily = missions.filter((m) => !m.impulse && m.kind !== 'habit' && m.status !== 'archived');
  const perAttr = {};
  let perDay = 0;
  const bonusW = {};
  for (const m of daily) {
    const f = m.days.length / 7;
    for (const [k, v] of Object.entries(distribute(m.xp, weightsOf(m)))) perAttr[k] = (perAttr[k] || 0) + v * f;
    perDay += m.xp * f;
    for (const [k, v] of Object.entries(weightsOf(m))) bonusW[k] = (bonusW[k] || 0) + v;
  }
  if (daily.length >= 2) {
    perDay += DAY_XP;
    for (const [k, v] of Object.entries(distribute(DAY_XP, bonusW))) perAttr[k] = (perAttr[k] || 0) + v;
  }
  const daysTo = (have, rate) => (rate > 0 ? Math.max(1, Math.ceil((levelInfo(have).remaining) / rate)) : null);
  const attrs = Object.entries(perAttr).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1])
    .map(([k, v]) => ({ attr: k, perDay: v, level: levelInfo(current[k] || 0).level + 1, days: daysTo(current[k] || 0, v) }));
  return { perDay: Math.round(perDay), attrs, overall: { level: levelInfo(current.total || 0).level + 1, days: daysTo(current.total || 0, perDay) } };
}

export function planSummary(p0, missions) {
  const p = normProfile(p0);
  const items = missions.filter((m) => !m.impulse && m.kind !== 'habit');
  const low = (t) => t.charAt(0).toLowerCase() + t.slice(1);
  const daily = items.filter((m) => m.days.length === 7).map((m) => low(m.name));
  const other = items.filter((m) => m.days.length < 7).map((m) => `${low(m.name)} (${fmtDays(m.days)})`);
  const all = [...daily, ...other];
  const list = all.length > 1 ? `${all.slice(0, -1).join(', ')} e ${all[all.length - 1]}` : all[0] || 'registros rápidos';
  return `Para ${goalsLabel(p)}, sua quest diária: ${list}.`;
}

// Aplica um plano novo preservando histórico: missões do plano anterior que
// saíram são arquivadas, e missões do mesmo modelo mantêm id e registros.
export function applyPlan(state0, plan, profile) {
  const state = clone(state0);
  state.profile = { ...normProfile(profile), onboarded: true, updatedAt: Date.now() };
  const ids = new Set(plan.missions.map((m) => m.id));
  const removed = new Set(profile?.removedTemplates || []);
  for (const m of state.missions) {
    if (!m.id.startsWith('tpl-') || ids.has(m.id) || m.status !== 'active') continue;
    if (!m.edited || removed.has(m.template)) m.status = 'archived'; // adicionadas/editadas por você ficam
  }
  for (const nm of plan.missions) {
    const old = state.missions.find((m) => m.id === nm.id);
    if (old) {
      // Edições suas e pausas são preservadas; só missões que você não mexeu seguem o novo plano.
      const status = old.status === 'paused' ? 'paused' : 'active';
      if (old.edited) { old.status = status; old.score = nm.score; continue; }
      const tuned = Object.values(old.reviews || {}).some((r) => r.decision && r.decision !== 'keep');
      delete old.base; delete old.minIntensity;
      // Manutenção vinda de "já faço" segue a resposta atual; a conquistada no domínio fica.
      const byDom = old.maintenance && !old.keepByOb;
      const keep = { createdDay: old.createdDay, reviews: old.reviews, off: old.off, stage: Math.max(old.stage || 0, nm.stage || 0) || undefined, stageSince: old.stageSince, stageLog: old.stageLog, favorite: old.favorite, snooze: old.snooze };
      Object.assign(old, { ...nm, ...keep, status, maintenance: nm.maintenance || byDom, ...(tuned ? { days: old.days } : {}) });
      for (const k of Object.keys(keep)) if (old[k] === undefined) delete old[k];
      if (!old.maintenance) { delete old.maintenance; delete old.keepByOb; if (old.stage === 3 && !byDom) old.stage = 2; }
      if (byDom) delete old.keepByOb;
    } else state.missions.push(nm);
  }
  return state;
}

export const UPGRADED = 8;
/** Missão de uma carta retirada ("Sessão curta"): reconhecida pela marca ou pelo nome, com qualquer acentuação. */
export const isRetired = (m) => m.card === 't-curto' || m.template === 't-curto' || m.id === 'tpl-t-curto'
  || /^sessao curta\b/.test(String(m.name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase());
function retire(s) {
  let n = 0;
  for (const m of s.missions || []) if (m.status === 'active' && isRetired(m)) { m.status = 'archived'; n++; }
  return n;
}
// Atualiza dados salvos por versões anteriores do Crônica (perfil e missões).
export function upgradeState(st) {
  if (!st) return st;
  // a cada abertura, não só na mudança de versão: missão de carta retirada não volta a aparecer
  if (st.upgraded === UPGRADED) { if (!(st.missions || []).some((m) => m.status === 'active' && isRetired(m))) return st; const c = clone(st); retire(c); return c; }
  const s = clone(st);
  if ((s.upgraded || 0) < 3) {
    if (s.profile) s.profile = { ...normProfile(s.profile), onboarded: s.profile.onboarded };
    s.missions = (s.missions || []).map((m) => makeMission(m));
  }
  // 3 → 4: desfaz o endurecimento automático das patentes (missões voltam ao plano).
  s.missions = (s.missions || []).map((m) => (m.base || m.minIntensity ? makeMission(restoreHardened({ ...m })) : m));
  // Textos da regra nova de recaída (0 XP) nas missões de vontade não editadas.
  for (const m of s.missions) if (!m.edited) { if (m.quit) m.criterion = QUIT_CRITERION; else if (m.impulse && m.id.startsWith('tpl-resist-')) m.criterion = RESIST_CRITERION; }
  // 4 → 5: o Crônica fala de si pelo nome nos textos guardados nas missões.
  for (const m of s.missions) for (const k of ['criterion', 'reason']) if (typeof m[k] === 'string') m[k] = m[k].replace(/\b([Oo]) app\b/g, '$1 Crônica');
  // 5 → 6: sem termos de sistema nos textos; dias de cigarro/álcool seguem o perfil.
  for (const m of s.missions) {
    if (typeof m.because === 'string') m.because = m.because.replace(/^Em manutenção: (.*?)\.?$/, 'Já é seu: $1. Fica opcional e ainda rende XP.');
  }
  // 6 → 7: a "sessão curta" virou escolher um tempo menor ao concluir o treino.
  // 7 → 8: a carta antiga perdia a marca ao ser recriada; reconhecer também pelo nome. O histórico fica.
  retire(s);
  s.upgraded = UPGRADED;
  return s;
}

// ---------------------------------------------------------------- cartas, trilhas e obstáculos

const TRACK_OF_TRAIL = { tabaco: 'cigarro', alcool: 'alcool' };

// Quando a pessoa costuma beber ou fumar: missões dessas trilhas só nesses dias.
export const HABIT_WHEN = {
  alcool: { q: 'Quando você costuma beber?', modes: { fds: 'Só no fim de semana', eventos: 'Em festas e encontros', dias: 'Em dias específicos', diario: 'Quase todo dia' } },
  cigarro: { q: 'Quando você costuma fumar?', modes: { bebendo: 'Só quando bebo', dias: 'Em dias específicos', diario: 'Todo dia' } },
};
const WEEKEND = [5, 6, 0];
/** Dias da semana em que o hábito costuma acontecer (sem resposta: todos). */
export function habitDays(p, key) {
  const w = p?.when?.[key];
  if (!w) return ALL_DAYS;
  if (w.mode === 'diario') return ALL_DAYS;
  if (w.mode === 'fds') return WEEKEND;
  if (w.mode === 'eventos') return [5, 6];
  if (w.mode === 'bebendo') return p.track?.alcool && p.when?.alcool && p.when.alcool.mode !== 'diario' ? habitDays(p, 'alcool') : WEEKEND;
  if (w.mode === 'dias') return w.days?.length ? [...w.days].sort(byWeekOrder) : WEEKEND;
  return ALL_DAYS;
}
export const habitToday = (p, key, day = dayKey()) => habitDays(p, key).includes(weekday(day));
export const needsCare = (p) => p?.when?.alcool?.mode === 'diario';

// Experiência e local do treino: mudam a proposta inicial e as cartas de treino.
export const EXPERIENCE = {
  inicio: { label: 'Começando agora', perWeek: 2, minutes: 30 },
  retomando: { label: 'Retomando depois de uma pausa', perWeek: 3, minutes: 30 },
  regular: { label: 'Já treino com regularidade', perWeek: 3, minutes: 45 },
};
export const PLACES = {
  casa: { label: 'Em casa', train: 'funcional' },
  academia: { label: 'Academia', train: 'musculacao' },
  'ar-livre': { label: 'Ao ar livre', train: 'corrida' },
  misto: { label: 'Varia', train: null },
};
// Missões de cigarro e álcool (vontade, dia sem e cartas dessas trilhas).
export function isSensitiveMission(m) {
  const k = m?.impulse || m?.quit || TRAILS[trailOf(m)]?.impulse;
  return !!(k && IMPULSES[k]?.sensitive);
}
export function trailOf(m) {
  if (!m) return null;
  return m.trail || TEMPLATE_TRAIL[m.template] || (m.template?.startsWith('mod-') ? 'treino' : null);
}
export function cardOf(m) {
  return CARD[m?.card] || REF_CARD[m?.template] || (m?.template?.startsWith('mod-') ? CARD['t-sessao'] : null);
}
// Motivo e fonte de itens que já existiam antes das cartas.
const TEMPLATE_WHY = {
  agua: { why: 'Água é a escolha para matar a sede no dia a dia, no lugar de bebidas açucaradas.', src: 'cdcAgua' },
  salada: { why: 'Legumes e verduras, alimentos in natura, devem ser a base da alimentação.', src: 'guiaAlimentar' },
  fruta: { why: 'Frutas são alimentos in natura, base de uma alimentação adequada.', src: 'guiaAlimentar' },
  caminhada: { why: 'Adultos: ao menos 150 min por semana de atividade moderada; caminhar conta.', src: 'guiaAtividade' },
  recuperacao: { why: 'Alongamento e mobilidade complementam o treino nos dias de descanso.', src: 'guiaAtividade' },
  organizacao: { why: 'Fazer um plano concreto para o que ficou pendente libera a cabeça.', src: 'masicampo' },
};
/** "Por que esta missão?": frase curta + fonte verificável (quando houver). */
/** Uma frase: por que esta missão está aqui hoje (obstáculo, prioridade escolhida, horário). */
export function whyShort(state, m, day = dayKey()) {
  if (m.because) return m.because;
  const p = state.profile || {};
  const gk = goalsOf(p).find((k) => GOALS[k].items.includes(itemKeyOf(m.template)) || (k && m.reason?.includes(GOALS[k].label.toLowerCase())));
  const t = missionTime(m, day, p);
  const bits = [];
  if (gk) bits.push(`Você escolheu “${GOALS[gk].label.toLowerCase()}”`);
  if (t) bits.push(`${bits.length ? 'e ' : ''}${t} cabe no seu tempo livre`);
  if (bits.length) return bits.join(' ') + '.';
  const w = whyOf(m)?.why || m.reason || '';
  return w.split(/(?<=\.)\s/)[0];
}
export function whyOf(m) {
  const c = cardOf(m);
  const x = c ? { why: c.why, src: c.src } : TEMPLATE_WHY[m?.template] || null;
  return x ? { why: x.why, source: SOURCES[x.src] || null } : null;
}
const trackOk = (p, trail) => !TRACK_OF_TRAIL[trail] || !!p.track?.[TRACK_OF_TRAIL[trail]];
// Trilhas que fazem sentido perguntar para este perfil.
export function relevantTrails(p0) {
  const p = normProfile(p0);
  const g = new Set(goalsOf(p));
  const pr = new Set([...(p.priorities || []), ...(p.hard || [])]);
  const has = (...ks) => ks.some((k) => g.has(k));
  const out = ['hidratacao'];
  if (has('massa', 'gordura', 'saude') || pr.has('alimentacao')) out.push('alimentacao');
  if (has('gordura', 'saude', 'foco', 'sono', 'parar') || pr.has('recuperacao')) out.push('movimento');
  if (Object.keys(p.training?.mods || {}).length || has('massa', 'gordura') || pr.has('treino')) out.push('treino');
  if (has('sono', 'aprender', 'massa', 'saude') || pr.has('sono')) out.push('sono');
  if (has('foco', 'aprender', 'carreira') || pr.has('foco') || pr.has('organizacao') || pr.has('trabalho')) out.push('foco');
  if (p.track?.cigarro) out.push('tabaco');
  if (p.track?.alcool) out.push('alcool');
  return out;
}

/** Missão (ainda sem id final de makeMission) a partir de uma carta. */
export function cardBase(c, p0) {
  if (!c || c.ref) return null;
  const p = normProfile(p0);
  const r = routine(p);
  const work = r.workDays.length ? [...r.workDays] : ALL_DAYS;
  const off = ALL_DAYS.filter((d) => !r.workDays.includes(d));
  const tDays = trainingDays(p);
  const rest = ALL_DAYS.filter((d) => !tDays.includes(d));
  const hk = TRAILS[c.trail]?.impulse;
  const hd = hk ? habitDays(p, hk) : ALL_DAYS;
  const days = { all: ALL_DAYS, work, off: off.length ? off : [0, 6], weekly: [off.length ? [...off].sort(byWeekOrder)[0] : 6], // 1ª folga da semana: sobra a semana para voltar train: tDays.length ? tDays : [1, 3, 5], rest: tDays.length && rest.length ? rest : [0],
    habit: hd, habitFirst: [hd[0]], habitAfter: [(hd[hd.length - 1] + 1) % 7] }[c.days] || ALL_DAYS;
  const mob = c.alt && (p.obstacles?.movimento || []).includes('mobilidade');
  const place = c.byPlace?.[p.place];
  const job = !mob && c.byWork?.[p.workStyle];
  const time = c.time === 'screens' ? toTime(toMin(p.sleep || '23:00') - 45) : c.time === 'wake' ? p.wake || null : null;
  return {
    id: `tpl-${c.id}`, template: c.id, card: c.id, trail: c.trail, area: TRAILS[c.trail].area,
    kind: 'scheduled', activity: c.activity, ...(c.minutes ? { minutes: c.minutes } : {}),
    name: mob ? c.alt.name : job ? job.name : c.name, criterion: mob ? c.alt.criterion : job ? job.criterion : place || c.criterion, days,
    ...(['weekly', 'habitFirst', 'habitAfter'].includes(c.days) ? { flex: 'week' } : {}), ...(c.min ? { min: c.min } : {}), ...(c.type ? { ctype: c.type } : {}),
    period: c.period || 'qualquer', ...(time ? { time } : {}), reason: c.why, adaptive: 'adjust',
  };
}

// Aplica "O que costuma atrapalhar?" ao plano. Retorna quantas cartas entraram.
function applyObstacles(p, missions, b, add, seen, declined) {
  let n = 0;
  const ob = { ...(p.obstacles || {}) };
  if (p.experience === 'regular' && !(ob.treino || []).includes('ja')) ob.treino = [...(ob.treino || []), 'ja'];
  for (const [t, ks] of Object.entries(ob)) {
    if (!trackOk(p, t)) continue;
    for (const k of ks) {
      const o = OBSTACLES[t].find((x) => x.k === k);
      const because = `Escolhida porque você disse: “${o.label}”.`;
      for (const cid of o.cards || []) {
        const c = CARD[cid];
        if (!c || declined.has(cid)) continue;
        if (c.ref) {
          const m = missions.find((x) => x.template === c.ref || (c.ref === 'treino' && x.area === 'treino' && x.activity && ACTIVITIES[x.activity]?.group === 'exercicio' && x.template !== 'caminhada'));
          if (m) { m.score = Math.max(m.score || 0, 89); m.because = because; }
          else if (b[c.ref]) { add({ ...b[c.ref](), because }, 89); n++; }
          continue;
        }
        if (seen.has(cid)) { const m = missions.find((x) => x.template === cid); if (m) m.because ||= because; continue; }
        const before = missions.length;
        add({ ...cardBase(c, p), because }, 89);
        if (missions.length > before) n++;
      }
      // "Já faço": o item vai para manutenção e a trilha cede espaço às outras.
      for (const tpl of o.keep || []) {
        const m = missions.find((x) => x.template === tpl);
        if (m) { m.maintenance = true; m.keepByOb = true; m.stage = 3; m.because = `Já é seu: você disse “${o.label}”. Fica opcional e ainda rende XP.`; }
      }
      if (o.low) for (const m of missions) if (trailOf(m) === t && !m.maintenance) m.score = (m.score || 0) - 35;
    }
  }
  return n;
}

// Catálogo por trilha (cartas que ainda não estão ativas).
export function trailCatalog(state) {
  const p = normProfile(state.profile);
  const active = new Set(state.missions.filter((m) => m.status === 'active').map((m) => m.template));
  const declined = new Set(p.declined);
  const out = {};
  for (const t of Object.keys(TRAILS)) {
    if (!trackOk(p, t)) continue;
    const cs = CARDS.filter((c) => c.trail === t && !c.ref && !active.has(c.id));
    if (cs.length) out[t] = cs.map((c) => ({ card: c, declined: declined.has(c.id) }));
  }
  return out;
}

/** Adiciona uma carta como missão (do catálogo, de uma troca ou de uma rota). */
export function addCard(state0, cardId, today = dayKey(), extra = {}) {
  const c = CARD[cardId];
  if (!c || c.ref) return state0;
  const state = clone(state0);
  const p = normProfile(state.profile);
  const old = findMission(state, `tpl-${c.id}`);
  if (old) { old.status = 'active'; if (extra.because) old.because = extra.because; }
  else state.missions.push(...scheduleMissions(p, [makeMission({ ...cardBase(c, p), score: extra.score ?? 80, createdDay: today, edited: true, ...(extra.because ? { because: extra.because } : {}) })]));
  state.profile = { ...state.profile, declined: p.declined.filter((x) => x !== c.id) };
  return state;
}
/** "Já faço isso": o hábito vira "já é seu" (opcional, sem falta) e continua acessível. */
export function alreadyDo(state0, mid, today = dayKey()) {
  const state = clone(state0);
  const m = findMission(state, mid);
  if (!m) return state0;
  m.maintenance = true; delete m.keepByOb; m.stage = 3; m.stageSince = today;
  m.stageLog = [...(m.stageLog || []).filter((x) => x.stage !== 3), { stage: 3, day: today }];
  m.because = 'Já é seu: você disse que já faz isso. Fica opcional e ainda rende XP.';
  return state;
}
/** "Não cabe na minha realidade": arquiva e não sugere de novo. */
export function declineMission(state0, mid) {
  const state = clone(state0);
  const m = findMission(state, mid);
  if (!m) return state0;
  m.status = 'archived';
  const p = normProfile(state.profile);
  state.profile = { ...state.profile, declined: [...new Set([...p.declined, m.card || m.template].filter(Boolean))] };
  return state;
}
// Outras cartas da mesma trilha para trocar.
export function swapCards(state, m) {
  const t = trailOf(m);
  if (!t) return [];
  const p = normProfile(state.profile);
  const active = new Set(state.missions.filter((x) => x.status === 'active').map((x) => x.template));
  return CARDS.filter((c) => c.trail === t && !c.ref && c.id !== m.card && !active.has(c.id) && !p.declined.includes(c.id) && trackOk(p, t));
}

// ---------------------------------------------------------------- revisão da semana (uma vez só)

/** Semana a revisar: no domingo, a atual; na segunda e na terça, a anterior (se não foi revista). */
export function weekReviewDue(state, today = dayKey()) {
  if (!state.profile?.onboarded) return null;
  const wd = weekday(today);
  const ws = wd === 0 ? weekStart(today) : wd === 1 || wd === 2 ? addDays(weekStart(today), -7) : null;
  if (!ws || state.weekReviews?.[ws]) return null;
  const set = new Set(weekDays(ws));
  return state.logs.some((l) => set.has(l.day) && !AUTO_LOG.has(l.type)) ? ws : null;
}
export function finishWeekReview(state0, ws, today = dayKey()) {
  const state = clone(state0);
  state.weekReviews = { ...(state.weekReviews || {}), [ws]: today };
  return state;
}

// ---------------------------------------------------------------- retomada

/**
 * Depois de alguns dias sem abrir o Crônica: uma ação conhecida que cabe hoje,
 * no horário em que a pessoa costumava fazer. Nada de lista de pendências.
 */
export function comeback(state, today = dayKey()) {
  if (!state.profile?.onboarded || state.comebackSeen === today) return null;
  const mine = state.logs.filter((l) => !AUTO_LOG.has(l.type) && l.day < today);
  const last = mine.map((l) => l.day).sort().pop();
  if (!last || diffDays(last, today) < 3) return null;
  const counts = {};
  for (const l of mine) if (l.missionId && (l.type === 'complete' || l.type === 'small')) counts[l.missionId] = (counts[l.missionId] || 0) + 1;
  const pick = Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([id]) => findMission(state, id))
    .find((m) => m && m.status === 'active' && !m.impulse && !m.quit && isScheduled(state, m, today) && !completionOf(state, m.id, today));
  if (!pick) return { days: diffDays(last, today), m: null };
  const ls = mine.filter((l) => l.missionId === pick.id && (l.type === 'complete' || l.type === 'small')).sort((a, b) => b.ts - a.ts);
  const hour = new Date(ls[0].ts).getHours();
  return { days: diffDays(last, today), m: pick, hour, lastDay: ls[0].day };
}

// ---------------------------------------------------------------- carta da semana (variedade)

/**
 * Uma carta nova por semana para experimentar, das trilhas que fazem sentido para você,
 * dando preferência às trilhas dos seus obstáculos. Não repete o que foi oferecido nas
 * últimas 6 semanas, nem o que você recusou ou já tem.
 */
export function weeklyCard(state, today = dayKey()) {
  if (!state.profile?.onboarded) return null;
  const ws = weekStart(today);
  const hist = state.weekCards || [];
  if (hist.some((x) => x.ws === ws && x.status !== 'skipped')) return null;
  const p = normProfile(state.profile);
  const recent = new Set(hist.filter((x) => x.ws > addDays(ws, -42)).map((x) => x.id));
  const active = new Set(state.missions.filter((m) => m.status === 'active').map((m) => m.template));
  const trails = relevantTrails(p);
  const tDays = trainingDays(p);
  const hasTrain = tDays.length > 0, hasRest = hasTrain && tDays.length < 7;
  const cands = CARDS.filter((c) => !c.ref && trails.includes(c.trail) && trackOk(p, c.trail) && !active.has(c.id)
    && !p.declined.includes(c.id) && !recent.has(c.id) && (hasTrain || c.days !== 'train') && (hasRest || c.days !== 'rest'));
  if (!cands.length) return null;
  const obT = new Set(Object.keys(p.obstacles));
  const hard = new Set(p.hard || []);
  const score = (c) => (obT.has(c.trail) ? 30 : 0) + (hard.has(TRAILS[c.trail].area) ? 15 : 0) + (parseInt(hash(ws + c.id), 36) % 20);
  return cands.sort((a, b) => score(b) - score(a))[0];
}
/** accept: entra por 7 dias de teste · other: mostra outra · dismiss: nenhuma esta semana. */
export function answerWeekCard(state0, cardId, answer, today = dayKey()) {
  if (!CARD[cardId]) return state0;
  let state = clone(state0);
  const status = answer === 'accept' ? 'accepted' : answer === 'other' ? 'skipped' : 'dismissed';
  state.weekCards = [...(state.weekCards || []), { ws: weekStart(today), id: cardId, status }].slice(-60);
  if (answer === 'accept') {
    state = addCard(state, cardId, today, { score: 78, because: 'Carta da semana: experimente por 7 dias.' });
    const m = findMission(state, `tpl-${cardId}`);
    if (m) m.trialUntil = addDays(today, 6);
  }
  return state;
}
export const trialsEnded = (state, today = dayKey()) => state.missions.filter((m) => m.status === 'active' && m.trialUntil && m.trialUntil < today);
/** Fim do teste: ficar (vira missão sua) ou tirar (arquivada; pode voltar no catálogo). */
export function endTrial(state0, mid, keep) {
  const state = clone(state0);
  const m = findMission(state, mid);
  if (!m) return state0;
  delete m.trialUntil;
  if (keep) m.because = 'Ficou depois da semana de teste.';
  else m.status = 'archived';
  return state;
}

// ---------------------------------------------------------------- domínio do hábito

export const STAGES = [
  { name: 'Descobrir', hint: 'Experimentar e achar o seu jeito.' },
  { name: 'Repetir', hint: 'Fazer nos dias planejados.' },
  { name: 'Adaptar', hint: 'Levar para outros lugares e para os dias apertados.' },
  { name: 'Manter', hint: 'Já é seu: sai das prioridades do dia e continua acessível.' },
];
// Regras de jogo (não são recomendação de saúde): o que conta para propor a próxima etapa.
const STAGE_NEED = [{ done: 3, rate: 0.5 }, { planned: 6, rate: 0.7 }, { planned: 10, rate: 0.8, days: 14 }];
function recentEffort(state, m) {
  const r = Object.entries(m.reviews || {}).filter(([, v]) => v?.effort).sort((a, b) => (a[0] < b[0] ? 1 : -1))[0];
  const l = state.logs.filter((x) => x.missionId === m.id && x.meta?.effort).sort((a, b) => b.ts - a.ts)[0];
  if (r && l) return r[0] >= weekStart(l.day) ? r[1].effort : l.meta.effort;
  return r?.[1].effort || l?.meta.effort || null;
}
export function mastery(state, m, today = dayKey()) {
  const stage = m.maintenance ? 3 : m.stage || 0;
  const from = [addDays(today, -21), m.createdDay || today, m.stageSince || ''].sort().pop();
  let planned = 0, done = 0;
  for (let d = from; d <= today; d = addDays(d, 1)) {
    if (completionOf(state, m.id, d)) { planned++; done++; } else if (d < today && isScheduled(state, m, d) && dayHasInfo(state, d)) planned++; // dia sem registro não conta contra
  }
  const rate = planned ? done / planned : 0;
  const effort = recentEffort(state, m);
  const need = STAGE_NEED[stage];
  const days = diffDays(m.stageSince || m.createdDay || today, today);
  const ok = !!need && done >= (need.done || 0) && planned >= (need.planned || 0) && rate >= (need.rate || 0) && days >= (need.days || 0) && effort !== 'puxado';
  const ready = ok && !(m.snooze && m.snooze > today) && m.status === 'active' && !m.impulse && m.kind === 'scheduled';
  return { stage, name: STAGES[stage].name, planned, done, rate, effort, ready };
}
export function masteryOffers(state, today = dayKey()) {
  return state.missions.filter((m) => m.status === 'active' && m.kind === 'scheduled' && !m.impulse && !m.maintenance)
    .map((m) => ({ m, x: mastery(state, m, today) })).filter((o) => o.x.ready).sort((a, b) => (b.m.score || 0) - (a.m.score || 0));
}
/** Aceitar, manter (pergunta de novo em 2 semanas), adiar (3 dias) ou voltar ao dia a dia. */
export function applyMastery(state0, mid, decision, today = dayKey(), extra = {}) {
  const state = clone(state0);
  const m = findMission(state, mid);
  if (!m) return state0;
  if (decision === 'accept') {
    const st = Math.min(3, (m.stage || 0) + 1);
    m.stage = st; m.stageSince = today; delete m.snooze;
    m.stageLog = [...(m.stageLog || []).filter((x) => x.stage !== st), { stage: st, day: today }];
    if (st === 3) m.maintenance = true;
  } else if (decision === 'keep') m.snooze = addDays(today, 14);
  else if (decision === 'later') m.snooze = addDays(today, 3);
  else if (decision === 'resume') { delete m.maintenance; m.stage = 2; m.stageSince = today; }
  if (typeof extra.favorite === 'string' && extra.favorite.trim()) m.favorite = extra.favorite.trim().slice(0, 120);
  return state;
}
// Rotas ao dominar uma etapa: levar para outro contexto ou criar a versão para dias apertados.
export function routeOptions(state, m) {
  const cs = swapCards(state, m);
  const ctx = cs.find((c) => c.tags?.includes('contexto'));
  const fast = cs.find((c) => c.tags?.includes('corrido'));
  return [ctx && { card: ctx, kind: 'Levar para outro contexto' }, fast && { card: fast, kind: 'Versão para dias apertados' }].filter(Boolean);
}
export function chooseRoute(state0, mid, cardId, today = dayKey()) {
  const m = findMission(state0, mid);
  if (!m) return state0;
  return addCard(state0, cardId, today, { score: (m.score || 80) - 1, because: `Rota escolhida ao evoluir em “${m.name}”.` });
}

// ---------------------------------------------------------------- estratégias contra a vontade

/** Estratégia favorita para uma ocasião concreta (ex.: depois do café). */
export function setFavoriteFor(state0, impulse, context, swapId) {
  if (!IMPULSES[impulse]?.swaps.some((x) => x.id === swapId) || !OPTIONS.vontadeOcasiao[context]) return state0;
  const state = clone(state0);
  state.strategyFor = { ...(state.strategyFor || {}), [impulse]: { ...(state.strategyFor?.[impulse] || {}), [context]: swapId } };
  return state;
}
export function rateStrategy(state0, impulse, swapId, verdict) {
  if (!IMPULSES[impulse] || !IMPULSES[impulse].swaps.some((x) => x.id === swapId)) return state0;
  const state = clone(state0);
  state.strategies ||= {};
  const all = (state.strategies[impulse] ||= {});
  const x = (all[swapId] ||= { tries: 0, helped: 0 });
  if (verdict === 'helped') { x.tries++; x.helped++; }
  else if (verdict === 'not' || verdict === 'indif') x.tries++;
  else if (verdict === 'fav') { for (const v of Object.values(all)) delete v.fav; x.fav = true; }
  else if (verdict === 'unfav') delete x.fav;
  return state;
}
/** A favorita (marcada por você) ou, sem marcação, a que mais ajudou (2+ vezes). */
export function favoriteSwap(state, impulse, context) {
  const all = state.strategies?.[impulse] || {};
  const sw = IMPULSES[impulse]?.swaps || [];
  const forCtx = context && state.strategyFor?.[impulse]?.[context];
  if (forCtx) return sw.find((x) => x.id === forCtx) || null;
  const fav = Object.entries(all).find(([, v]) => v.fav);
  if (fav) return sw.find((x) => x.id === fav[0]) || null;
  const best = Object.entries(all).filter(([, v]) => v.helped >= 2 && v.helped / v.tries >= 0.6).sort((a, b) => b[1].helped - a[1].helped)[0];
  return best ? sw.find((x) => x.id === best[0]) || null : null;
}
const PERIOD_NAME = { manha: 'de manhã', tarde: 'à tarde', noite: 'à noite' };
/** Observação baseada nos seus registros; com poucos dados, só o que foi registrado. */
export function strategyInsight(state, impulse) {
  const all = state.strategies?.[impulse] || {};
  const sw = IMPULSES[impulse]?.swaps || [];
  const name = (id) => sw.find((x) => x.id === id)?.name || id;
  const rated = Object.values(all).reduce((a, v) => a + v.tries, 0);
  const events = state.logs.filter((l) => l.impulse === impulse && (l.type === 'habit' || l.type === 'relapse'));
  const wins = events.filter((l) => l.type === 'habit').length;
  if (rated >= 5 || events.length >= 5) {
    const lines = [];
    const best = Object.entries(all).filter(([, v]) => v.tries >= 2).sort((a, b) => b[1].helped / b[1].tries - a[1].helped / a[1].tries)[0];
    if (best) lines.push(`Você marcou “ajudou” em ${best[1].helped} das ${best[1].tries} vezes que avaliou “${name(best[0])}”.`);
    if (events.length >= 5) {
      const c = {};
      for (const l of events) { const per = periodOf(new Date(l.ts)); c[per] = (c[per] || 0) + 1; }
      const top = Object.entries(c).sort((a, b) => b[1] - a[1])[0];
      if (top && top[1] / events.length >= 0.5 && PERIOD_NAME[top[0]]) lines.push(`${top[1]} de ${events.length} vontades registradas foram ${PERIOD_NAME[top[0]]}.`);
    }
    if (lines.length) return { kind: 'pattern', lines };
  }
  const lines = [];
  if (wins) lines.push(`${wins} ${wins === 1 ? 'vontade vencida registrada' : 'vontades vencidas registradas'}.`);
  const tried = Object.entries(all).filter(([, v]) => v.tries);
  for (const [k, v] of tried) lines.push(`Você marcou “ajudou” em ${v.helped} ${v.tries === 1 ? 'da 1 vez' : `das ${v.tries} vezes`} que avaliou “${name(k)}”.`);
  return { kind: 'few', lines: lines.length ? lines : ['Ainda sem registros. Use “Bateu vontade agora” quando ela aparecer.'] };
}

/**
 * "Fechar meu dia" no cartão de um dia sem o hábito: passou sem (com ou sem vontade)
 * conclui o item; "fumei"/"bebi" fecha o dia honestamente, com 0 XP.
 */
export const CLOSE_FROM = 18; // o dia "sem" se fecha à noite, quando ele já aconteceu
export function closeDay(state0, mid, outcome, opts = {}) {
  const m = findMission(state0, mid);
  if (!m?.quit) return { state: state0, ok: false };
  const now = opts.now ?? Date.now();
  const day = opts.day || dayKey(new Date(now));
  if (outcome !== 'cedi') {
    if (day === dayKey(new Date(now)) && new Date(now).getHours() < CLOSE_FROM) return { state: state0, ok: false, dup: 'early' };
    return logAction(state0, { missionId: mid, day, now, outcome });
  }
  if (relapsedOn(state0, m.quit, day)) return { state: state0, ok: false, dup: 'id' };
  const state = clone(state0);
  const before = snapshot(state);
  const im = IMPULSES[m.quit];
  const resist = state.missions.find((x) => x.impulse === m.quit && x.status === 'active');
  const log = { id: uid('l'), day, ts: now, name: LAPSE_NAME[m.quit] || 'Cedi', w: im.attrs, attr: primaryAttr(im.attrs), xp: 0, type: 'relapse', impulse: m.quit, missionId: resist?.id || m.id, outcome: 'cedi', ...(im.sensitive ? { sensitive: m.quit } : {}) };
  state.logs.push(log);
  const voided = reconcileQuitDay(state, m.quit, day);
  const dayDone = reconcileDay(state, day, now);
  const quest = day === dayKey(new Date(now)) ? reconcileQuest(state, day) : null;
  return { state, ok: true, log, gains: gainsBetween(before, snapshot(state)), dayDone, quest, reward: null, voided };
}

// ---------------------------------------------------------------- foco de hoje

/** Uma missão principal, até duas secundárias; o resto continua acessível. */
export function todayFocus(state, now = new Date()) {
  const day = dayKey(now);
  const items = dayChecklist(state, day, day);
  const isQuit = (it) => !!it.m.quit;
  const pending = items.filter((it) => (it.status === 'pendente' || it.status === 'parcial') && !isQuit(it));
  const ranked = pending.map((it) => ({ it, s: actionScore(state, it.m, now) })).sort((a, b) => b.s - a.s).map((x) => x.it);
  const main = ranked[0] || null;
  const second = ranked.slice(1, 3);
  const shown = new Set([main, ...second].filter(Boolean).map((it) => it.m.id));
  const rest = items.filter((it) => !shown.has(it.m.id) && !isQuit(it));
  const quit = items.filter(isQuit);
  const upkeep = state.missions.filter((m) => m.maintenance && m.status === 'active').map((m) => ({ m, status: dayStatus(state, { ...m, maintenance: false }, day, day) || (completionOf(state, m.id, day) ? 'concluida' : null) }));
  return { main, second, rest, quit, upkeep, total: items.length };
}

// ---------------------------------------------------------------- grimório

const median = (xs) => { const a = [...xs].sort((x, y) => x - y); return a.length ? a[Math.floor(a.length / 2)] : null; };
const EFFORT_NAME = { tranquilo: 'fácil', ok: 'na medida', puxado: 'pesado' };
function notesOf(state, mid) {
  const c = {};
  for (const l of state.logs) if (l.missionId === mid && typeof l.meta?.note === 'string' && l.meta.note.trim()) { const k = l.meta.note.trim().toLowerCase(); c[k] = (c[k] || 0) + 1; }
  return Object.entries(c).sort((a, b) => b[1] - a[1]);
}
/** O que o app aprendeu sobre você com esta missão (só dos seus registros). */
export function missionLearned(state, m) {
  const logs = state.logs.filter((l) => l.missionId === m.id && (l.type === 'complete' || l.type === 'small' || l.type === 'focus'));
  const out = [];
  if (m.favorite) out.push(`Sua favorita: ${m.favorite}.`);
  const notes = notesOf(state, m.id);
  if (notes.length) out.push(`Suas anotações: ${notes.slice(0, 3).map(([k, n]) => (n > 1 ? `${k} (${n}×)` : k)).join(', ')}.`);
  if (logs.length >= 3) {
    const h = median(logs.map((l) => new Date(l.ts).getHours()));
    out.push(`Em ${logs.length} registros, você costuma fazer por volta das ${h}h.`);
  }
  const effs = state.logs.filter((l) => l.missionId === m.id && l.meta?.effort).map((l) => l.meta.effort);
  for (const r of Object.values(m.reviews || {})) if (r?.effort) effs.push(r.effort);
  if (effs.length >= 2) {
    const c = {}; for (const e of effs) c[e] = (c[e] || 0) + 1;
    const top = Object.entries(c).sort((a, b) => b[1] - a[1])[0];
    out.push(`Esforço que você mais relatou: ${EFFORT_NAME[top[0]] || top[0]}.`);
  }
  const rpe = state.logs.filter((l) => l.missionId === m.id && Number.isFinite(l.meta?.rpe)).map((l) => l.meta.rpe);
  if (rpe.length >= 2) out.push(`Esforço percebido típico: ${median(rpe)} de 10.`);
  if (!out.length) out.push(logs.length ? `${logs.length} ${logs.length === 1 ? 'registro' : 'registros'} até aqui.` : 'Ainda sem registros suficientes para tirar conclusões.');
  return out;
}
export function grimoire(state) {
  const out = [];
  const byId = new Map(state.missions.map((m) => [m.id, m]));
  for (const s of state.seals || []) {
    const from = addDays(s.day, -(s.days - 1));
    const logs = state.logs.filter((l) => l.day >= from && l.day <= s.day && l.xp > 0 && l.missionId && l.type !== 'day');
    const c = {}; for (const l of logs) c[l.missionId] = (c[l.missionId] || 0) + 1;
    const hide = state.settings?.hideSensitive;
    const top = Object.entries(c).sort((a, b) => b[1] - a[1]).filter(([id]) => !(hide && isSensitiveMission(byId.get(id)))).slice(0, 3).map(([id]) => byId.get(id)?.name).filter(Boolean);
    out.push({ id: s.id, kind: 'selo', icon: 'flame', title: `Selo de ${s.days} dias`, day: s.day, logs: logs.map((l) => l.id),
      learned: [`Quest diária zerada ${s.days} dias seguidos, de ${from} a ${s.day}.`, ...(top.length ? [`O que mais sustentou a sequência: ${top.join(', ')}.`] : [])] });
  }
  for (const m of state.missions) {
    for (const x of m.stageLog || []) {
      const logs = state.logs.filter((l) => l.missionId === m.id && l.day <= x.day && l.xp > 0).slice(-10);
      out.push({ id: `dom:${m.id}:${x.stage}`, kind: 'dominio', icon: m.icon, title: `${STAGES[x.stage].name} · ${m.name}`, day: x.day, missionId: m.id, sensitive: isSensitiveMission(m), logs: logs.map((l) => l.id), learned: missionLearned(state, m) });
    }
  }
  for (const [ws, c] of Object.entries(state.challenges || {})) {
    const r = state.logs.find((l) => l.id === `ch:${ws}`);
    if (!c || !r) continue;
    const set = new Set(weekDays(ws));
    const logs = state.logs.filter((l) => (l.missionId === c.a || l.missionId === c.b) && set.has(l.day) && l.xp > 0);
    const days = [...new Set(logs.map((l) => l.day))].sort();
    out.push({ id: `cap:${ws}`, kind: 'capitulo', icon: CHALLENGE_TYPES[c.type]?.icon || 'scroll', title: `Capítulo: ${chapterName(state, c)}`, day: r.day,
      sensitive: [c.a, c.b].some((id) => isSensitiveMission(byId.get(id))), logs: logs.map((l) => l.id),
      learned: [challengeText(state, c), `Cumprido em ${days.length} ${days.length === 1 ? 'dia' : 'dias'}: ${days.map((d) => d.slice(8) + '/' + d.slice(5, 7)).join(', ')}.`] });
  }
  // Descobertas que você salvou: modelos de treino, refeições, rotina da noite, estratégia por ocasião.
  const TPL_TITLE = { treino: 'Meu treino', refeicao: 'Minha refeição', sono: 'Minha rotina da noite' };
  for (const t of state.templates || []) {
    const uses = state.logs.filter((l) => l.detail?.template === t.id || (t.family !== 'sono' && norm(l.detail?.name || l.detail?.food) === norm(t.name)));
    const lines = [];
    if (t.groups?.length) lines.push(`Grupos: ${t.groups.map((g) => MUSCLES[g].toLowerCase()).join(', ')}.`);
    if (t.exercises?.length) lines.push(`${t.exercises.length} ${t.exercises.length === 1 ? 'exercício' : 'exercícios'}: ${t.exercises.map((e) => e.name).join(', ')}.`);
    if (t.where) lines.push(`Onde: ${OPTIONS.refeicaoOnde[t.where].toLowerCase()}.`);
    if (t.actions?.length) lines.push(t.actions.map((a) => OPTIONS.sonoAcoes[a] || OPTIONS.refeicaoAcao[a]).filter(Boolean).join(', ') + '.');
    lines.push(uses.length ? `Usado ${uses.length} ${uses.length === 1 ? 'vez' : 'vezes'} até aqui.` : 'Salvo por você; ainda não usado.');
    out.push({ id: `mod:${t.id}`, kind: 'modelo', template: t.id, family: t.family, icon: t.family === 'treino' ? 'dumbbell' : t.family === 'refeicao' ? 'leaf' : 'moon', title: `${TPL_TITLE[t.family] || 'Modelo'}: ${t.name}`, day: t.updatedDay, logs: uses.map((l) => l.id), learned: lines });
  }
  for (const [imp, byCtx] of Object.entries(state.strategyFor || {})) for (const [ctx, sid] of Object.entries(byCtx)) {
    const sw = IMPULSES[imp]?.swaps.find((x) => x.id === sid);
    if (!sw) continue;
    out.push({ id: `ocasiao:${imp}:${ctx}`, kind: 'estrategia', icon: sw.icon, sensitive: !!IMPULSES[imp].sensitive, title: `${OPTIONS.vontadeOcasiao[ctx]}: ${sw.name}`, day: null, logs: state.logs.filter((l) => l.impulse === imp && l.swap === sid && (l.meta?.context || []).includes(ctx)).map((l) => l.id), learned: [`A estratégia que você escolheu para ${OPTIONS.vontadeOcasiao[ctx].toLowerCase()} (${IMPULSES[imp].label.toLowerCase()}).`] });
  }
  for (const imp of Object.keys(state.strategies || {})) {
    const fav = favoriteSwap(state, imp);
    if (!fav) continue;
    const logs = state.logs.filter((l) => l.impulse === imp && l.swap === fav.id);
    const v = state.strategies[imp][fav.id] || { tries: 0, helped: 0 };
    out.push({ id: `estr:${imp}`, kind: 'estrategia', icon: fav.icon, title: `${IMPULSES[imp].label}: ${fav.name}`, day: logs.length ? logs[logs.length - 1].day : null, sensitive: !!IMPULSES[imp].sensitive, logs: logs.map((l) => l.id),
      learned: [v.tries ? `Ajudou em ${v.helped} de ${v.tries} vezes que você avaliou.` : 'Sua estratégia escolhida para a próxima vontade.', ...strategyInsight(state, imp).lines.filter((t) => !t.startsWith('“'))] });
  }
  return out.sort((a, b) => (b.day || '') .localeCompare(a.day || ''));
}
export function setNote(state0, id, text) {
  const state = clone(state0);
  state.notes = { ...(state.notes || {}) };
  const t = String(text || '').trim().slice(0, 280);
  if (t) state.notes[id] = t; else delete state.notes[id];
  return state;
}


// ================================================================ diário das atividades
// Registrar é um toque; detalhar é opcional; reaproveitar usa os próprios registros.
// Detalhes nunca mudam o XP (exceto duração/intensidade de treino, que já definiam o XP).
// "Não informado" é diferente de zero: campos vazios simplesmente não existem no registro.

export const MUSCLES = {
  peito: 'Peito', costas: 'Costas', ombros: 'Ombros', biceps: 'Bíceps', triceps: 'Tríceps', antebracos: 'Antebraços',
  quadriceps: 'Quadríceps', posteriores: 'Posteriores de coxa', gluteos: 'Glúteos', panturrilhas: 'Panturrilhas', core: 'Abdômen/core',
  pernas: 'Pernas (geral)',
};
export const MUSCLE_SETS = {
  superiores: { label: 'Superiores', groups: ['peito', 'costas', 'ombros', 'biceps', 'triceps'] },
  inferiores: { label: 'Inferiores', groups: ['quadriceps', 'posteriores', 'gluteos', 'panturrilhas'] },
  corpo: { label: 'Corpo inteiro', groups: ['peito', 'costas', 'ombros', 'biceps', 'triceps', 'quadriceps', 'posteriores', 'gluteos', 'panturrilhas', 'core'] },
};
export const LOAD_UNITS = { kg: 'kg', lb: 'lb', corporal: 'peso do corpo', elastico: 'elástico', tempo: 'por tempo', maquina: 'máquina' };
export const WORKOUT_AS = { planned: 'Como planejado', changed: 'Com alterações', partial: 'Parcial' };
// Palavras que sugerem grupos (sugestão para confirmar, nunca afirmação).
const MUSCLE_HINTS = [
  [/supino|crucifixo|peck|flex[aã]o/i, ['peito', 'triceps']], [/remada|puxada|barra fixa|pulldown|serrote/i, ['costas', 'biceps']],
  [/rosca/i, ['biceps']], [/tr[ií]ceps|testa|franc[eê]s|mergulho/i, ['triceps']], [/desenvolvimento|eleva[cç][aã]o lateral|militar/i, ['ombros']],
  [/agachamento|leg press|afundo|passada|b[uú]lgaro/i, ['quadriceps', 'gluteos']], [/stiff|terra|flexora|mesa flexora/i, ['posteriores', 'gluteos']],
  [/extensora/i, ['quadriceps']], [/panturrilha|g[eê]meos/i, ['panturrilhas']], [/prancha|abdominal|core/i, ['core']], [/eleva[cç][aã]o p[eé]lvica|gl[uú]teo/i, ['gluteos']],
  [/antebra[cç]o|punho/i, ['antebracos']],
];
const GROUP_WORDS = Object.entries(MUSCLES).map(([k, v]) => [k, new RegExp(stripAccents(v.split(' ')[0]).toLowerCase())]);
export function suggestGroups(text) {
  const t = String(text || '');
  const out = new Set();
  for (const [re, gs] of MUSCLE_HINTS) if (re.test(t)) gs.forEach((g) => out.add(g));
  return [...out];
}
// Grupos ditos com todas as letras no nome do treino ("Costas e bíceps", "Pernas").
export function groupsInName(name) {
  const t = stripAccents(String(name || '')).toLowerCase();
  return GROUP_WORDS.filter(([, re]) => re.test(t)).map(([k]) => k);
}
/** Número em português: "2,5" → 2.5; vazio → undefined (não informado). */
export function parseNum(v) {
  if (v === '' || v == null) return undefined;
  const n = Number(String(v).replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}
const fmtNum = (n) => String(Math.round(n * 100) / 100).replace('.', ',');
export { fmtNum };

// Família de uma atividade: decide quais campos fazem sentido.
export function familyOf(x) {
  const a = typeof x === 'string' ? x : x?.activity;
  const card = typeof x === 'object' ? x?.card || x?.template : null;
  if (typeof x === 'object' && x?.quit) return 'disciplina';
  if (ACTIVITIES[a]?.group === 'exercicio') return 'treino';
  if (a === 'hidratacao') return 'agua';
  if (['alimentacao', 'fruta', 'proteina'].includes(a)) return 'refeicao';
  if (a === 'movimento') return 'movimento';
  if (['sono', 'descanso', 'cafeina', 'luz'].includes(a)) return 'sono';
  if (a === 'foco' || ['f-primeira', 'f-retomar', 'f-amanha', 'projeto'].includes(card)) return 'foco';
  if (a === 'leitura') return 'leitura';
  if (['estudo', 'idioma', 'capacitacao'].includes(a)) return 'aprendizado';
  if (['organizacao', 'rapidas', 'comunicacao', 'tarefa'].includes(a)) return 'organizacao';
  if (['autocontrole', 'abstinencia'].includes(a)) return 'disciplina';
  return 'generico';
}
export const FAMILY_LABEL = { treino: 'Treinos', agua: 'Água', refeicao: 'Refeições', movimento: 'Movimento', sono: 'Sono', foco: 'Foco', leitura: 'Leituras', aprendizado: 'Estudos', organizacao: 'Organização', disciplina: 'Disciplina', generico: 'Outras' };
export const OPTIONS = {
  aguaOcasiao: { acordar: 'Ao acordar', pausa: 'Pausa do trabalho', almoco: 'Almoço', treino: 'Treino', deslocamento: 'Deslocamento', outra: 'Outra' },
  refeicao: { cafe: 'Café da manhã', almoco: 'Almoço', lanche: 'Lanche', jantar: 'Jantar' },
  refeicaoOnde: { casa: 'Em casa', restaurante: 'Restaurante', marmita: 'Marmita', rua: 'Na rua' },
  refeicaoAcao: { vegetais: 'Incluí vegetais', lanche: 'Levei um lanche', preparei: 'Preparei ingredientes', alternativa: 'Achei uma alternativa' },
  movimentoMotivo: { deslocamento: 'Deslocamento', intervalo: 'Intervalo', lazer: 'Lazer', casa: 'Tarefa de casa', pausa: 'Pausa depois de sentar' },
  sonoSensacao: { bem: 'Descansado', ok: 'Normal', cansado: 'Cansado' },
  sonoAcoes: { celular: 'Celular fora da cama', notificacoes: 'Notificações silenciadas', escuro: 'Quarto escuro', leitura: 'Li um pouco', cafeina: 'Sem cafeína à tarde' },
  vontadeOcasiao: { cafe: 'Depois do café', comer: 'Depois de comer', bebendo: 'Bebendo', estresse: 'Estresse', pausa: 'Pausa do trabalho', outra: 'Outra' },
};
const okOpt = (set, v) => (OPTIONS[set][v] ? v : undefined);
const okTimeV = (t) => (typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t) ? t : undefined);
const txt = (v, n = 120) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : undefined);
const prune = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && !(Array.isArray(v) && !v.length)));

/** Limpa o detalhe de um registro (o que não foi informado simplesmente não existe). */
export function cleanDetail(d) {
  if (!d || typeof d !== 'object') return null;
  const ex = Array.isArray(d.exercises) ? d.exercises.map((e) => prune({
    name: txt(e?.name, 60), sets: parseNum(e?.sets), reps: parseNum(e?.reps), load: parseNum(e?.load),
    unit: LOAD_UNITS[e?.unit] ? e.unit : undefined, perHand: e?.perHand ? true : undefined, secs: parseNum(e?.secs),
  })).filter((e) => e.name).slice(0, 30) : undefined;
  const out = prune({
    name: txt(d.name, 60), groups: Array.isArray(d.groups) ? [...new Set(d.groups.filter((g) => MUSCLES[g]))] : undefined,
    groupsFrom: ['declarado', 'plano', 'confirmado'].includes(d.groupsFrom) ? d.groupsFrom : undefined,
    as: WORKOUT_AS[d.as] ? d.as : undefined, rpe: Number.isInteger(d.rpe) && d.rpe >= 0 && d.rpe <= 10 ? d.rpe : undefined,
    km: parseNum(d.km), region: txt(d.region, 40), exercises: ex, note: txt(d.note, 280), template: typeof d.template === 'string' ? safeId(d.template) : undefined,
    planned: d.planned && typeof d.planned === 'object' ? prune({ name: txt(d.planned.name, 60), groups: Array.isArray(d.planned.groups) ? d.planned.groups.filter((g) => MUSCLES[g]) : undefined }) : undefined,
    custom: txt(d.custom, 40),
    occasion: okOpt('aguaOcasiao', d.occasion), ml: parseNum(d.ml), container: txt(d.container, 40), filled: d.filled ? true : undefined,
    meal: okOpt('refeicao', d.meal), where: okOpt('refeicaoOnde', d.where), actions: Array.isArray(d.actions) ? d.actions.filter((a) => OPTIONS.refeicaoAcao[a] || OPTIONS.sonoAcoes[a]) : undefined, food: txt(d.food, 80),
    reason: okOpt('movimentoMotivo', d.reason),
    windDown: okTimeV(d.windDown), bed: okTimeV(d.bed), asleep: okTimeV(d.asleep), wake: okTimeV(d.wake), feel: okOpt('sonoSensacao', d.feel), nap: d.nap ? true : undefined,
    task: txt(d.task, 80), nextStep: txt(d.nextStep, 120), planMin: parseNum(d.planMin), interruptions: Number.isInteger(d.interruptions) && d.interruptions > 0 ? d.interruptions : undefined,
    book: txt(d.book, 80), page: txt(d.page, 30), subject: txt(d.subject, 80), practice: txt(d.practice, 120), ready: txt(d.ready, 120),
    context: okOpt('vontadeOcasiao', d.context), what: txt(d.what, 80),
  });
  return Object.keys(out).length ? out : null;
}

// ---------------- modelos (reutilizáveis): o registro guarda uma cópia, nunca um vínculo vivo
export function saveTemplate(state0, tpl, today = dayKey()) {
  const state = clone(state0);
  const d = cleanDetail(tpl) || {};
  const name = d.name || d.food || tpl.name;
  if (!name) return { state: state0, id: null };
  const family = tpl.family || 'treino';
  state.templates = [...(state.templates || [])];
  const i = tpl.id ? state.templates.findIndex((t) => t.id === tpl.id) : state.templates.findIndex((t) => t.family === family && norm(t.name) === norm(name));
  const t = { ...d, name, family, ...(ACTIVITIES[tpl.activity] ? { activity: tpl.activity } : {}), ...(tpl.where ? { where: tpl.where } : {}), id: i >= 0 ? state.templates[i].id : uid('mod'), createdDay: i >= 0 ? state.templates[i].createdDay : today, updatedDay: today };
  delete t.as; delete t.planned; delete t.template; delete t.note;
  if (i >= 0) state.templates[i] = t; else state.templates.push(t);
  return { state, id: t.id };
}
export function deleteTemplate(state0, id) {
  const state = clone(state0);
  state.templates = (state.templates || []).filter((t) => t.id !== id);
  return state;
}
const norm = (s) => stripAccents(String(s || '')).toLowerCase().replace(/\s+/g, ' ').trim();
export const templatesOf = (state, family) => (state.templates || []).filter((t) => t.family === family).sort((a, b) => (a.updatedDay < b.updatedDay ? 1 : -1));

// O que o plano de hoje diz para uma sessão (nome, grupos ditos no nome, modelo do dia).
export function plannedWorkout(state, m, day) {
  const wk = workoutFor(state, m, day);
  const tpl = wk?.template && (state.templates || []).find((t) => t.id === wk.template);
  const name = tpl?.name || wk?.name || null;
  const groups = tpl?.groups?.length ? tpl.groups : wk?.groups?.length ? wk.groups : groupsInName(name);
  return { name, groups, items: wk?.items || '', template: tpl || null, minutes: m.minutes, activity: m.activity };
}

// ---------------- consultas
const FAMILY_TYPES = new Set(['complete', 'small', 'activity', 'focus', 'habit', 'progress', 'free']);
/** Registros da pessoa com filtros (período, família, modalidade, grupo, exercício). */
export function journal(state, f = {}, today = dayKey()) {
  const from = f.days ? addDays(today, -(f.days - 1)) : '0000';
  const q = f.exercise ? norm(f.exercise) : null;
  return state.logs.filter((l) => {
    if (!FAMILY_TYPES.has(l.type) || l.day < from || l.day > today) return false;
    const m = l.missionId ? findMission(state, l.missionId) : null;
    const fam = familyOf(m || l.activity || l);
    if (f.family && fam !== f.family) return false;
    if (l.type === 'progress' && !l.detail) return false;
    if (f.activity && (l.activity || m?.activity) !== f.activity) return false;
    if (f.group && !(l.detail?.groups || []).includes(f.group)) return false;
    if (q && !(l.detail?.exercises || []).some((e) => norm(e.name) === q)) return false;
    return true;
  }).sort((a, b) => b.ts - a.ts);
}
/** "Último treino marcado como costas e bíceps: terça-feira". */
export function lastWithGroups(state, groups, beforeDay = dayKey()) {
  if (!groups?.length) return null;
  const l = state.logs.filter((x) => x.day < beforeDay && x.detail?.groups?.length && groups.every((g) => x.detail.groups.includes(g))).sort((a, b) => b.ts - a.ts)[0];
  return l || null;
}
/** Histórico de um exercício, separado por forma de medir (unidade, por halter, por tempo). */
export function exerciseHistory(state, name) {
  const q = norm(name);
  const rows = [];
  for (const l of state.logs) for (const e of l.detail?.exercises || []) if (norm(e.name) === q) rows.push({ day: l.day, logId: l.id, ...e });
  const by = {};
  for (const r of rows) { const k = `${r.unit || 'sem unidade'}|${r.perHand ? 'por halter' : 'total'}`; (by[k] ||= []).push(r); }
  return Object.entries(by).map(([k, list]) => ({ key: k, unit: list[0].unit || null, perHand: !!list[0].perHand, list: list.sort((a, b) => (a.day < b.day ? 1 : -1)) }));
}
export function exerciseNames(state) {
  const c = {};
  for (const l of state.logs) for (const e of l.detail?.exercises || []) { const k = e.name; c[k] = (c[k] || 0) + 1; }
  return Object.entries(c).sort((a, b) => b[1] - a[1]).map(([k]) => k);
}
/** Noite registrada: tempo na cama só com cama + acordei; sono estimado só se a pessoa disse quando adormeceu. */
export function sleepFacts(d) {
  if (!d) return null;
  const span = (a, b) => { if (!a || !b) return null; let x = toMin(b) - toMin(a); if (x <= 0) x += 1440; return x; };
  return { inBed: span(d.bed, d.wake), asleep: span(d.asleep, d.wake), bed: d.bed || null, wake: d.wake || null };
}
export const fmtHM = (min) => (min == null ? null : `${Math.floor(min / 60)} h${min % 60 ? ` ${String(min % 60).padStart(2, '0')}` : ''}`);
/** Resumo de água: ocasiões registradas e volume só do que foi informado. */
export function waterSummary(state, from, to) {
  const ls = state.logs.filter((l) => l.day >= from && l.day <= to && (l.detail?.occasion || l.detail?.ml) && !l.detail?.filled);
  const withMl = ls.filter((l) => l.detail.ml);
  return { occasions: ls.length, informed: withMl.length, ml: withMl.reduce((a, l) => a + l.detail.ml, 0) };
}

// ---------------- edição e correção (o mesmo registro em todas as telas)
/**
 * Corrige um registro: detalhes, duração e intensidade. Recalcula o XP só onde ele
 * depende disso (treino) e reconcilia dia, capítulo e quest. Nada é duplicado.
 */
export function editLog(state0, id, patch, today = dayKey()) {
  const state = clone(state0);
  const l = state.logs.find((x) => x.id === id);
  if (!l) return { state: state0, ok: false };
  const before = snapshot(state);
  if (patch.detail !== undefined) {
    const d = cleanDetail({ ...(l.detail || {}), ...patch.detail });
    if (d) l.detail = d; else delete l.detail;
    if (d?.note) l.meta = { ...(l.meta || {}), note: d.note };
  }
  const m = l.missionId ? findMission(state, l.missionId) : null;
  const act = l.activity || m?.activity;
  if (act && isTimed(act) && (patch.minutes != null || patch.intensity) && (l.type === 'complete' || l.type === 'small' || l.type === 'activity')) {
    if (patch.minutes != null) l.minutes = Math.max(1, Math.round(Number(patch.minutes)));
    if (INTENSITY[patch.intensity]) l.intensity = patch.intensity;
    const cap = m?.minutes && l.type !== 'activity' ? Math.min(l.minutes, m.minutes) : l.minutes;
    const xp = activityXP(act, cap, l.intensity);
    if (l.rule?.budget != null) { l.rule.base = xp; rebalance(state, l.day, l.rule.group); } else l.xp = xp;
  }
  if (patch.as && l.type !== 'activity' && WORKOUT_AS[patch.as]) l.type = patch.as === 'partial' ? 'small' : 'complete';
  for (const w of state.missions.filter((x) => x.status === 'active' && x.goal?.unit === 'ml' && x.activity === 'hidratacao' && x.id !== l.missionId)) reconcileGoal(state, w, l.day);
  reconcileDay(state, l.day);
  reconcileChallenges(state, l.day);
  if (l.day === today) reconcileQuest(state, today);
  return { state, ok: true, log: state.logs.find((x) => x.id === id), gains: gainsBetween(before, snapshot(state)) };
}

// ---------------- foco: pausar sem contar o intervalo, encerrar guardando o tempo feito
export function timerElapsed(t, now = Date.now()) {
  if (!t) return 0;
  const end = t.pausedAt || Math.min(now, t.endsAt);
  return Math.max(0, end - t.startedAt - (t.pausedMs || 0));
}
export function pauseTimer(state0, now = Date.now()) {
  const state = clone(state0);
  if (state.timer && !state.timer.pausedAt) state.timer.pausedAt = now;
  return state;
}
export function resumeTimer(state0, now = Date.now()) {
  const state = clone(state0);
  const t = state.timer;
  if (t?.pausedAt) { const gap = now - t.pausedAt; t.pausedMs = (t.pausedMs || 0) + gap; t.endsAt += gap; delete t.pausedAt; }
  return state;
}
export function interruptTimer(state0) {
  const state = clone(state0);
  if (state.timer) state.timer.interruptions = (state.timer.interruptions || 0) + 1;
  return state;
}
/** Encerra o bloco (no fim ou antes): registra os minutos realmente feitos. */
export function finishTimer(state0, now = Date.now(), extra = {}) {
  const t = state0.timer;
  if (!t) return { state: state0, ok: false };
  const ms = timerElapsed(t, now);
  const minutes = Math.round(ms / 60000);
  const endTs = t.pausedAt || Math.min(now, t.endsAt);
  if (minutes < 1) { const s = clone(state0); s.timer = null; return { state: s, ok: false, dup: 'curto' }; }
  const detail = { task: t.task, planMin: t.minutes, interruptions: t.interruptions, nextStep: extra.nextStep };
  // o bloco pertence ao dia em que começou (23:40 → 00:10 conta para a noite de ontem)
  const r = logAction(state0, { missionId: t.missionId, timerId: t.id, day: dayKey(new Date(t.startedAt || endTs)), now: endTs, minutes, plannedMinutes: t.minutes, meta: { task: t.task }, detail });
  const next = r.ok ? r.state : clone(state0);
  next.timer = null;
  return { ...r, state: next };
}
/** Última sessão com tarefa e próximo passo: "Continuar de onde parei". */
export function lastFocus(state, mid) {
  return state.logs.filter((l) => l.missionId === mid && l.detail?.task).sort((a, b) => b.ts - a.ts)[0] || null;
}
/** Último registro com detalhe de uma missão (ex.: livro e página da leitura). */
export function lastDetail(state, mid) {
  return state.logs.filter((l) => l.missionId === mid && l.detail).sort((a, b) => b.ts - a.ts)[0] || null;
}

// ---------------- lembretes
// O Crônica decide os lembretes a partir do plano: a hora de cada missão pendente e, se houver
// missão de água, alguns toques ao longo do dia. Nunca no horário de sono, nunca para cigarro e
// álcool (lembrar provoca vontade) nem para o que já é seu. O que já foi feito hoje não toca.
export const REMINDER_DEFAULTS = { on: false, missions: true, water: true, names: true };
export const reminderSettings = (state) => ({ ...REMINDER_DEFAULTS, ...(state.settings?.reminders || {}) });
const atOf = (day, time) => { const [y, mo, d] = day.split('-').map(Number); const [h, mi] = time.split(':').map(Number); return new Date(y, mo - 1, d, h, mi).getTime(); };
function asleepAt(p, min) {
  const sl = toMin(p?.sleep || '23:00'), wk = toMin(p?.wake || '07:00');
  return sl > wk ? min >= sl || min < wk : min >= sl && min < wk;
}
function remindable(m) {
  return m.status === 'active' && !m.impulse && !m.quit && !m.maintenance && familyOf(m) !== 'disciplina' && !isRetired(m);
}
/** Lembretes concretos dos próximos `days` dias: [{ id, at, title, body }], em ordem. */
export function reminderPlan(state, now = Date.now(), days = 7) {
  const cfg = reminderSettings(state);
  if (!cfg.on || !state.profile?.onboarded) return [];
  const p = state.profile;
  const out = [];
  const today = dayKey(new Date(now));
  for (let i = 0; i < days; i++) {
    const day = addDays(today, i);
    const list = [];
    if (cfg.missions) for (const it of dayChecklist(state, day, day)) {
      const m = it.m;
      if (!remindable(m) || it.status !== 'pendente' || m.goal) continue;
      const t = missionTime(m, day, p);
      if (!t || asleepAt(p, toMin(t))) continue;
      const card = CARD[m.card];
      list.push({ id: `m:${m.id}:${day}`, at: atOf(day, t), title: m.name, body: card?.min ? `Dia apertado? Vale a versão menor: ${card.min}.` : `Hora marcada: ${t}. Depois é só marcar no Crônica.` });
    }
    const water = state.missions.find((m) => m.status === 'active' && m.goal && familyOf(m) === 'agua' && isScheduled(state, m, day));
    if (cfg.water && water) {
      const g = goalProgress(state, water, day);
      if (!(g && g.pct >= 1)) {
        // de 1h depois de acordar até 2h antes de dormir, a cada ~3h, sem colar em outro lembrete
        const wk = toMin(p.wake || '07:00') + 60;
        let end = toMin(p.sleep || '23:00') - 120; if (end <= wk) end += 1440;
        for (let t = wk; t <= end; t += 180) {
          const time = toTime(t);
          if (list.some((x) => Math.abs(toMin(new Date(x.at).toTimeString().slice(0, 5)) - toMin(time)) < 45)) continue;
          list.push({ id: `a:${day}:${time}`, at: atOf(day, time), title: 'Hora de um copo d’água', body: 'Um copo agora e um toque no Crônica.' });
        }
      }
    }
    out.push(...list.filter((x) => x.at > now));
  }
  return out.sort((a, b) => a.at - b.at).slice(0, 80);
}
/**
 * iPhone pelo app ntfy: os lembretes das próximas `horizon` horas viram mensagens agendadas
 * (o ntfy guarda e entrega na hora, mesmo com o Crônica fechado). Só o que ainda não foi
 * enviado deste aparelho; `sent` ({id: at}) evita duplicar a cada abertura.
 */
export function pushBatch(plan, sent = {}, now = Date.now(), opts = {}) {
  const { topic, names = true, horizon = 24, max = 30, url } = opts;
  const keep = Object.fromEntries(Object.entries(sent).filter(([, at]) => at > now - 3600e3));
  const send = [];
  for (const r of plan) {
    if (send.length >= max) break;
    if (keep[r.id] || r.at < now + 20e3 || r.at > now + horizon * 3600e3) continue;
    const water = r.id.startsWith('a:');
    send.push({ id: r.id, at: r.at, body: prune({
      topic, title: names || water ? r.title : 'Hora de uma missão', message: names || water ? r.body : 'Abra o Crônica para ver qual.',
      delay: String(Math.floor(r.at / 1000)), tags: [water ? 'droplet' : 'bell'], click: url,
    }) });
  }
  return { send, keep };
}

/** Mesmo plano como calendário (.ics) com alerta: para aparelhos sem lembrete nativo (iPhone). */
export function reminderICS(state, now = Date.now()) {
  const cfg = { ...reminderSettings(state), on: true };
  // a partir de amanhã: o que já foi feito hoje não pode tirar o dia da regra semanal
  const t0 = new Date(now); t0.setHours(0, 0, 0, 0); t0.setDate(t0.getDate() + 1);
  const plan = reminderPlan({ ...state, settings: { ...state.settings, reminders: cfg } }, t0.getTime(), 7);
  // uma regra semanal por missão e horário: o calendário repete sozinho
  const rules = new Map();
  for (const r of plan) {
    const d = new Date(r.at);
    const key = `${r.id.startsWith('a:') ? 'a' : r.id.split(':').slice(0, 2).join(':')}|${d.toTimeString().slice(0, 5)}|${r.title}`;
    const x = rules.get(key) || { first: r.at, title: r.title, body: r.body, days: new Set() };
    x.days.add(['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'][d.getDay()]);
    x.first = Math.min(x.first, r.at);
    rules.set(key, x);
  }
  const esc = (s) => String(s).replace(/[\;,]/g, (c) => '\\' + c).replace(/\n/g, '\\n');
  const stamp = (ms) => { const d = new Date(ms); return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`; };
  const utc = new Date(now).toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const ev = [...rules.entries()].map(([k, x], i) => [
    'BEGIN:VEVENT', `UID:cronica-${hash(k)}-${i}@cronica`, `DTSTAMP:${utc}`, `DTSTART:${stamp(x.first)}`, `DTEND:${stamp(x.first + 5 * 60000)}`,
    `RRULE:FREQ=WEEKLY;BYDAY=${[...x.days].join(',')}`, `SUMMARY:${esc(x.title)}`, `DESCRIPTION:${esc(x.body)}`, 'TRANSP:TRANSPARENT',
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(x.title)}`, 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT',
  ].join('\r\n'));
  return { count: rules.size, text: ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Cronica//Lembretes//PT-BR', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Crônica', ...ev, 'END:VCALENDAR'].join('\r\n') + '\r\n' };
}

// ---------------- aprender sem adivinhar
// Sugestões nascem dos registros e só aparecem com evidência suficiente. Cada uma responde
// "por que isto apareceu?" em uma frase e pode ser aceita, adiada ou recusada para sempre.
export function learnSuggestions(state, today = dayKey()) {
  const prefs = state.prefs?.suggest || {};
  const live = (id) => !(prefs[id]?.never || (prefs[id]?.until && prefs[id].until > today));
  const out = [];
  const recent = state.logs.filter((l) => l.day >= addDays(today, -28) && l.day <= today);
  // 1) treino configurado à mão do mesmo jeito → salvar como modelo
  const manual = {};
  for (const l of recent) if (familyOf(l.activity || findMission(state, l.missionId) || {}) === 'treino' && l.detail?.name && !l.detail.template) (manual[norm(l.detail.name)] ||= []).push(l);
  for (const [k, ls] of Object.entries(manual)) {
    if (ls.length < 2 || templatesOf(state, 'treino').some((t) => norm(t.name) === k)) continue;
    const id = `modelo:${k}`; if (!live(id)) continue;
    const l = ls.sort((a, b) => b.ts - a.ts)[0];
    out.push({ id, kind: 'modelo', text: `Você registrou “${l.detail.name}” ${ls.length} vezes. Quer salvar como modelo para repetir com um toque?`, why: `Você preencheu esse treino à mão ${ls.length} vezes nas últimas semanas.`, logId: l.id, name: l.detail.name });
  }
  // 2) água na mesma ocasião → atalho
  const ws = weekStart(today);
  const occ = {};
  for (const l of state.logs) if (l.day >= ws && l.day <= today && l.detail?.occasion && !l.detail.filled && l.missionId) (occ[`${l.missionId}|${l.detail.occasion}`] ||= []).push(l);
  for (const [k, ls] of Object.entries(occ)) {
    const [mid, o] = k.split('|');
    const m = findMission(state, mid);
    if (ls.length < 3 || !m || state.prefs?.defaults?.[mid]?.occasion === o) continue;
    const id = `atalho:${mid}:${o}`; if (!live(id)) continue;
    out.push({ id, kind: 'atalho', mid, occasion: o, text: `Você escolheu “${OPTIONS.aguaOcasiao[o].toLowerCase()}” ${ls.length} vezes nesta semana. Quer fixar como atalho?`, why: `${ls.length} registros de água com essa ocasião nesta semana.` });
  }
  // 3) refeição repetida → favorita
  const food = {};
  for (const l of recent) if (l.detail?.food) (food[norm(l.detail.food)] ||= []).push(l);
  for (const [k, ls] of Object.entries(food)) {
    if (ls.length < 2 || templatesOf(state, 'refeicao').some((t) => norm(t.name) === k)) continue;
    const id = `refeicao:${k}`; if (!live(id)) continue;
    const l = ls.sort((a, b) => b.ts - a.ts)[0];
    out.push({ id, kind: 'refeicao', text: `“${l.detail.food}” apareceu ${ls.length} vezes nas suas refeições. Quer salvar como favorita?`, why: `Você registrou essa refeição ${ls.length} vezes.`, logId: l.id, name: l.detail.food });
  }
  // 4) mesma rotina de sono nas últimas 3 noites registradas
  const nights = state.logs.filter((l) => l.detail?.actions?.some((a) => OPTIONS.sonoAcoes[a])).sort((a, b) => b.ts - a.ts).slice(0, 3);
  if (nights.length === 3) {
    const common = nights[0].detail.actions.filter((a) => OPTIONS.sonoAcoes[a] && nights.every((n) => n.detail.actions.includes(a)));
    const saved = templatesOf(state, 'sono')[0];
    if (common.length && !(saved && common.every((a) => (saved.actions || []).includes(a)))) {
      const id = `sono:${common.sort().join('+')}`;
      if (live(id)) out.push({ id, kind: 'sono', actions: common, text: `Nas últimas três noites registradas você escolheu: ${common.map((a) => OPTIONS.sonoAcoes[a].toLowerCase()).join(', ')}. Quer salvar essa rotina?`, why: 'Três noites seguidas com as mesmas escolhas que você registrou.' });
    }
  }
  // 5) caminhada sempre no mesmo horário → fixar a missão nesse horário
  for (const m of state.missions.filter((x) => x.status === 'active' && (x.activity === 'caminhada' || x.activity === 'movimento'))) {
    const hs = recent.filter((l) => l.missionId === m.id && (l.type === 'complete' || l.type === 'small')).map((l) => new Date(l.ts).getHours());
    if (hs.length < 3) continue;
    const h = hs.sort((a, b) => a - b)[Math.floor(hs.length / 2)];
    const near = hs.filter((x) => Math.abs(x - h) <= 1).length;
    const t = `${pad(h)}:00`;
    if (near < 3 || m.time === t) continue;
    const id = `horario:${m.id}:${h}`; if (!live(id)) continue;
    out.push({ id, kind: 'horario', mid: m.id, time: t, text: `Você costuma fazer “${m.name}” por volta das ${h}h. Quer deixar a missão nesse horário?`, why: `${near} das suas últimas conclusões foram perto das ${h}h.` });
  }
  return out;
}
/** Aceitar, adiar (7 dias) ou nunca mais sugerir; aceitar aplica a sugestão. */
export function answerSuggestion(state0, sug, answer, today = dayKey(), extra = {}) {
  let state = clone(state0);
  state.prefs = { ...(state.prefs || {}), suggest: { ...(state.prefs?.suggest || {}) } };
  if (answer === 'never') state.prefs.suggest[sug.id] = { never: true, day: today, text: sug.text };
  else if (answer === 'later') state.prefs.suggest[sug.id] = { until: addDays(today, 7) };
  else if (answer === 'accept') {
    state.prefs.suggest[sug.id] = { accepted: today };
    if (sug.kind === 'modelo' || sug.kind === 'refeicao') {
      const l = state.logs.find((x) => x.id === sug.logId);
      const fam = sug.kind === 'modelo' ? 'treino' : 'refeicao';
      const name = extra.name || sug.name;
      state = saveTemplate(state, { ...(l?.detail || {}), name, food: fam === 'refeicao' ? name : undefined, family: fam, activity: l?.activity || findMission(state, l?.missionId)?.activity }, today).state;
    } else if (sug.kind === 'atalho') {
      state.prefs.defaults = { ...(state.prefs.defaults || {}), [sug.mid]: { ...(state.prefs.defaults?.[sug.mid] || {}), occasion: sug.occasion } };
    } else if (sug.kind === 'sono') {
      state = saveTemplate(state, { name: extra.name || 'Minha rotina da noite', family: 'sono', actions: sug.actions }, today).state;
    } else if (sug.kind === 'horario') {
      const m = findMission(state, sug.mid);
      if (m) { m.time = sug.time; m.edited = true; m.because = `Você costuma fazer por volta das ${sug.time.slice(0, 2)}h.`; }
    }
  }
  return state;
}
/** Rever decisões: sugestões recusadas e cartas tiradas podem voltar. */
export function reviveSuggestion(state0, id) {
  const state = clone(state0);
  if (state.prefs?.suggest?.[id]) delete state.prefs.suggest[id];
  return state;
}
export function reviveCard(state0, key) {
  const state = clone(state0);
  if (state.profile?.declined) state.profile = { ...state.profile, declined: state.profile.declined.filter((k) => k !== key) };
  return state;
}

// ---------------- "Não cabe hoje" e "não funciona em dias de trabalho"
export function skipToday(state0, mid, day = dayKey()) {
  const state = clone(state0);
  state.dayMarks = { ...state.dayMarks, [day]: { ...(state.dayMarks[day] || {}), [mid]: { type: 'skip' } } };
  return state;
}
export function notOnWorkdays(state0, mid) {
  const state = clone(state0);
  const m = findMission(state, mid);
  const wd = state.profile?.workDays || [];
  if (!m || !wd.length) return state0;
  const days = m.days.filter((d) => !wd.includes(d));
  if (!days.length) return state0;
  m.days = days; m.edited = true; m.because = 'Você disse que não funciona em dias de trabalho.';
  return state;
}

// ---------------------------------------------------------------- backup, validação e migração

const LOG_TYPES = new Set(['complete', 'small', 'trigger', 'extra', 'habit', 'focus', 'free', 'challenge', 'legacy', 'activity', 'progress', 'day', 'swap', 'penalty', 'relapse', 'quest', 'chain', 'comeback']);

function cleanLog(l, warn) {
  if (!l || typeof l !== 'object') return null;
  if (!isDayKey(l.day)) { warn.push('Registro sem data válida ignorado.'); return null; }
  const xp = Number(l.xp);
  const neg = l.type === 'penalty' || l.type === 'relapse';
  if (!Number.isFinite(xp) || xp > 1000 || (neg ? xp < -100 || xp > 0 : xp < 0)) { warn.push(`Registro com XP inválido ignorado (${l.name || l.id}).`); return null; }
  const out = {
    id: safeId(l.id), day: l.day, ts: Number(l.ts) || new Date(l.day + 'T12:00:00').getTime(),
    name: String(l.name || 'Registro').slice(0, 120), attr: normalizeAttr(l.attr), xp: Math.round(xp),
    type: LOG_TYPES.has(l.type) ? l.type : 'legacy', missionId: l.missionId ?? null,
  };
  if (l.w && typeof l.w === 'object') {
    const w = {};
    for (const [k, v] of Object.entries(l.w)) if (Number(v) > 0) w[normalizeAttr(k)] = Number(v);
    if (Object.keys(w).length) out.w = w;
  }
  if (typeof l.trigger === 'string') out.trigger = l.trigger.slice(0, 80);
  if (IMPULSES[l.sensitive]) out.sensitive = l.sensitive;
  if (IMPULSES[l.impulse]) out.impulse = l.impulse;
  if (ACTIVITIES[l.activity]) out.activity = l.activity;
  if (FREE_CATS[l.cat]) out.cat = l.cat;
  if (INTENSITY[l.intensity]) out.intensity = l.intensity;
  if (l.bonus) out.bonus = true;
  const det = cleanDetail(l.detail);
  if (det) out.detail = det;
  if (l.voided && Number.isFinite(Number(l.xp0))) { out.voided = true; out.xp0 = Math.round(Number(l.xp0)); }
  if (l.partial) out.partial = true;
  if (['sem-vontade', 'venci', 'cedi'].includes(l.outcome)) out.outcome = l.outcome;
  if (typeof l.swap === 'string') out.swap = l.swap.replace(/[^\w]/g, '').slice(0, 20);
  if (l.link != null) out.link = safeId(l.link);
  if (out.missionId != null) out.missionId = safeId(out.missionId);
  if (Number(l.minutes) > 0) out.minutes = Number(l.minutes);
  if (Number(l.amount) > 0) out.amount = Math.min(10000, Math.round(Number(l.amount)));
  if (l.rule && typeof l.rule === 'object') {
    out.rule = l.rule.budget != null ? { group: String(l.rule.group), base: Number(l.rule.base) || 0, budget: Number(l.rule.budget) || 0 } : { group: String(l.rule.group), xp: Number(l.rule.xp) || 0, cap: Number(l.rule.cap) || 0 };
  }
  if (l.meta && typeof l.meta === 'object') {
    out.meta = {};
    if (Array.isArray(l.meta.context)) out.meta.context = l.meta.context.filter((x) => typeof x === 'string').slice(0, 10);
    if (typeof l.meta.note === 'string') out.meta.note = l.meta.note.slice(0, 300);
    if (typeof l.meta.task === 'string') out.meta.task = l.meta.task.slice(0, 80);
    if (['tranquilo', 'ok', 'puxado'].includes(l.meta.effort)) out.meta.effort = l.meta.effort;
    if (Number.isInteger(l.meta.rpe) && l.meta.rpe >= 0 && l.meta.rpe <= 10) out.meta.rpe = l.meta.rpe;
  }
  return out;
}

// Registros antigos sem id recebem um id determinístico (mesmo backup → mesmo id).
function legacyLogs(arr, warn, attrNames) {
  const count = {};
  const out = [];
  for (const raw of arr) {
    if (!raw || typeof raw !== 'object') continue;
    const base = { day: raw.day || raw.date || raw.dia, name: raw.name || raw.nome || raw.title || 'Missão da Trilha', attr: raw.attr || raw.atributo || raw.attribute, xp: raw.xp ?? raw.XP ?? 0 };
    let id = raw.id != null ? `legacy:${raw.id}` : null;
    if (!id) {
      const sig = `${base.day}|${base.name}|${base.attr}|${base.xp}`;
      count[sig] = (count[sig] || 0) + 1;
      id = `legacy:${hash(sig)}:${count[sig]}`;
    }
    const k = normalizeAttr(base.attr);
    if (k.startsWith('x-') && base.attr) attrNames[k] = String(base.attr).slice(0, 30);
    const c = cleanLog({ ...base, id, type: 'legacy', missionId: raw.missionId ? `legacy-${raw.missionId}` : null, ts: raw.ts || raw.time || undefined }, warn);
    if (c) out.push(c);
  }
  return out;
}

function legacyMissions(arr, today) {
  return arr.filter((m) => m && typeof m === 'object' && (m.name || m.nome)).map((m, i) => makeMission({
    id: `legacy-${m.id ?? hash(String(m.name || m.nome) + i)}`,
    name: m.name || m.nome, attr: m.attr || m.atributo, xp: m.xp ?? 10,
    kind: 'scheduled', days: /seman|week/i.test(String(m.type || m.freq || m.tipo || '')) ? [1] : ALL_DAYS,
    status: 'paused', createdDay: today, icon: 'scroll',
    reason: 'Missão trazida da Trilha. Está pausada: retome se quiser.', legacy: m,
  }));
}

function legacyProfile(p) {
  if (!p || typeof p !== 'object') return null;
  return { legacy: p };
}

// Aceita: backup do Crônica, estado v2 bruto ou estado antigo "trilha-v1".
export function parseBackup(input, today = dayKey()) {
  let obj = input;
  const warnings = [];
  if (typeof input === 'string') {
    try { obj = JSON.parse(input); } catch { return { ok: false, errors: ['O arquivo não é um JSON válido.'] }; }
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return { ok: false, errors: ['Formato não reconhecido.'] };
  const data = obj.app === 'cronica-backup' ? obj.data : obj;
  if (!data || typeof data !== 'object') return { ok: false, errors: ['Backup sem dados.'] };
  const st = emptyState();
  if (data.schema === SCHEMA && (data.app === 'cronica' || obj.app === 'cronica-backup')) {
    if (!Array.isArray(data.logs) || !Array.isArray(data.missions)) return { ok: false, errors: ['Backup do Crônica incompleto (faltam missões ou registros).'] };
    st.attrNames = Object.fromEntries(Object.entries(data.attrNames && typeof data.attrNames === 'object' ? data.attrNames : {}).map(([k, v]) => [k, str(v, 30)]));
    const seenSig = {};
    st.logs = data.logs.map((l) => {
      if (l && typeof l === 'object' && (l.id == null || l.id === '')) {
        const sig = `${l.day}|${l.name}|${l.attr}|${l.xp}|${l.ts}`;
        seenSig[sig] = (seenSig[sig] || 0) + 1;
        l = { ...l, id: `imp:${hash(sig)}:${seenSig[sig]}` };
      }
      return cleanLog(l, warnings);
    }).filter(Boolean);
    st.missions = data.missions.filter((m) => m && m.id).map((m) => makeMission(restoreHardened(makeMission(m))));
    st.profile = data.profile && typeof data.profile === 'object' ? { ...normProfile(data.profile), onboarded: !!data.profile.onboarded } : null;
    st.dayMarks = data.dayMarks && typeof data.dayMarks === 'object' ? data.dayMarks : {};
    st.challenges = {};
    for (const [w, c] of Object.entries(data.challenges && typeof data.challenges === 'object' ? data.challenges : {})) {
      if (isDayKey(w) && c && CHALLENGE_TYPES[c.type] && c.a && c.b) st.challenges[w] = { type: c.type, a: safeId(c.a), b: safeId(c.b), n: Math.max(1, Math.min(7, Number(c.n) || 2)), ...(c.w && typeof c.w === 'object' ? { w: Object.fromEntries(Object.entries(c.w).filter(([k, v]) => ATTR_INFO[k] && Number(v) > 0).map(([k, v]) => [k, Number(v)])) } : {}) };
    }
    const ds = data.settings && typeof data.settings === 'object' ? data.settings : {};
    st.settings = { ...st.settings, hideSensitive: !!ds.hideSensitive, motion: ds.motion === 'reduce' ? 'reduce' : 'auto' };
    st.dayMarks = Object.fromEntries(Object.entries(st.dayMarks).filter(([d, v]) => isDayKey(d) && v && typeof v === 'object'));
    st.migration = data.migration && typeof data.migration === 'object' ? { from: 'trilha-v1', at: Number(data.migration.at) || Date.now(), logs: Number(data.migration.logs) || 0, missions: Number(data.migration.missions) || 0, ...(data.migration.auto ? { auto: true } : {}) } : null;
    st.createdAt = data.createdAt || st.createdAt;
    if (isDayKey(data.penaltiesSince)) st.penaltiesSince = data.penaltiesSince;
    if (Number.isInteger(data.tier) && data.tier >= 0 && data.tier < TIERS.length) st.tier = data.tier;
    if (Array.isArray(data.tierHistory)) st.tierHistory = data.tierHistory.filter((x) => x && Number.isInteger(x.tier) && x.tier >= 0 && x.tier < TIERS.length && isDayKey(x.since)).map((x) => ({ tier: x.tier, since: x.since }));
    if (Array.isArray(data.seals)) st.seals = data.seals.filter((x) => x && QUEST_LENGTHS.includes(Number(x.days)) && isDayKey(x.day)).map((x) => ({ id: safeId(x.id), days: Number(x.days), day: x.day }));
    const q = data.quest;
    if (q && typeof q === 'object' && QUEST_LENGTHS.includes(Number(q.days)) && isDayKey(q.start)) st.quest = { id: safeId(q.id || 'q'), days: Number(q.days), start: q.start, checked: isDayKey(q.checked) ? q.checked : q.start, attempt: Math.max(1, Number(q.attempt) || 1), best: Number(q.best) || 0, status: ['active', 'done', 'abandoned'].includes(q.status) ? q.status : 'active', since: isDayKey(q.since) ? q.since : q.start, ...(isDayKey(q.doneDay) ? { doneDay: q.doneDay } : {}) };
    if (data.strategies && typeof data.strategies === 'object') {
      st.strategies = {};
      for (const [imp, all] of Object.entries(data.strategies)) {
        if (!IMPULSES[imp] || !all || typeof all !== 'object') continue;
        for (const [sid, v] of Object.entries(all)) {
          if (!IMPULSES[imp].swaps.some((x) => x.id === sid) || !v) continue;
          (st.strategies[imp] ||= {})[sid] = { tries: Math.max(0, Number(v.tries) || 0), helped: Math.max(0, Number(v.helped) || 0), ...(v.fav ? { fav: true } : {}) };
        }
      }
    }
    if (data.weekReviews && typeof data.weekReviews === 'object') st.weekReviews = Object.fromEntries(Object.entries(data.weekReviews).filter(([k, v]) => isDayKey(k) && isDayKey(v)));
    if (Array.isArray(data.templates)) st.templates = data.templates.filter((t) => t && t.id && t.name && FAMILY_LABEL[t.family]).map((t) => ({ ...(cleanDetail(t) || {}), id: safeId(t.id), name: str(t.name, 60), family: t.family, ...(ACTIVITIES[t.activity] ? { activity: t.activity } : {}), ...(OPTIONS.refeicaoOnde[t.where] ? { where: t.where } : {}), createdDay: isDayKey(t.createdDay) ? t.createdDay : today, updatedDay: isDayKey(t.updatedDay) ? t.updatedDay : today })).slice(0, 100);
    if (data.strategyFor && typeof data.strategyFor === 'object') st.strategyFor = JSON.parse(JSON.stringify(data.strategyFor));
    if (data.prefs && typeof data.prefs === 'object') st.prefs = JSON.parse(JSON.stringify(data.prefs));
    if (Array.isArray(data.weekCards)) st.weekCards = data.weekCards.filter((x) => x && isDayKey(x.ws) && CARD[x.id] && ['accepted', 'skipped', 'dismissed'].includes(x.status)).map((x) => ({ ws: x.ws, id: x.id, status: x.status })).slice(-60);
    if (data.notes && typeof data.notes === 'object') st.notes = Object.fromEntries(Object.entries(data.notes).filter(([, v]) => typeof v === 'string').map(([k, v]) => [safeId(k), v.slice(0, 280)]));
    if (data.marcosAt && typeof data.marcosAt === 'object') st.marcosAt = Object.fromEntries(Object.entries(data.marcosAt).filter(([k, v]) => /^(frame|emblem):[a-z]+$/.test(k) && isDayKey(v)));
    if (Array.isArray(data.marcos)) st.marcos = data.marcos.filter((k) => typeof k === 'string' && /^(frame|emblem):[a-z]+$/.test(k));
    if (FRAMES.some((f) => f.id === ds.frame)) st.settings.frame = ds.frame;
    if (EMBLEMS.some((f) => f.id === ds.emblem)) st.settings.emblem = ds.emblem;
    st.upgraded = 4; // passa por upgradeState ao carregar
    return { ok: true, state: upgradeState(dedupeIds(st)), kind: 'cronica', warnings };
  }
  if (Array.isArray(data.logs) || Array.isArray(data.missions)) {
    st.logs = legacyLogs(data.logs || [], warnings, st.attrNames);
    st.missions = legacyMissions(data.missions || [], today);
    const lp = legacyProfile(data.profile);
    if (lp) st.profile = { ...lp, onboarded: false };
    st.migration = { from: 'trilha-v1', at: Date.now(), logs: st.logs.length, missions: st.missions.length };
    st.upgraded = 4; // passa por upgradeState ao carregar
    return { ok: true, state: upgradeState(dedupeIds(st)), kind: 'trilha', warnings };
  }
  return { ok: false, errors: ['Não encontrei missões nem registros neste arquivo.'] };
}

function dedupeIds(st) {
  const seen = new Set();
  st.logs = st.logs.filter((l) => (seen.has(l.id) ? false : seen.add(l.id)));
  return st;
}

// Mescla sem duplicar: registros e missões entram só se o id for novo.
export function mergeState(cur0, inc, opts = {}) {
  const cur = clone(cur0);
  const ids = new Set(cur.logs.map((l) => l.id));
  let added = 0, skipped = 0;
  for (const l of inc.logs) {
    if (ids.has(l.id)) { skipped++; continue; }
    cur.logs.push(l); ids.add(l.id); added++;
  }
  const mids = new Set(cur.missions.map((m) => m.id));
  let missionsAdded = 0;
  for (const m of inc.missions) {
    if (!mids.has(m.id)) { cur.missions.push(m); missionsAdded++; continue; }
    const c = findMission(cur, m.id);
    if ((m.stage || 0) > (c.stage || 0)) { c.stage = m.stage; c.stageSince = m.stageSince; }
    if (m.stageLog?.length) { const seen = new Set((c.stageLog || []).map((x) => x.stage)); c.stageLog = [...(c.stageLog || []), ...m.stageLog.filter((x) => !seen.has(x.stage))].sort((a, b) => a.stage - b.stage); }
    if (m.maintenance && !c.maintenance && (m.stage || 0) >= 3) c.maintenance = true;
    if (m.favorite && !c.favorite) c.favorite = m.favorite;
  }
  for (const [d, mk] of Object.entries(inc.dayMarks || {})) cur.dayMarks[d] = { ...mk, ...(cur.dayMarks[d] || {}) };
  for (const [w, c] of Object.entries(inc.challenges || {})) if (!cur.challenges[w]) cur.challenges[w] = c;
  cur.attrNames = { ...(inc.attrNames || {}), ...(cur.attrNames || {}) };
  if (inc.profile && (!cur.profile || opts.replaceProfile || (!cur.profile.onboarded && inc.profile.onboarded))) cur.profile = inc.profile;
  if (inc.migration && !cur.migration) cur.migration = inc.migration;
  if (inc.penaltiesSince && (!cur.penaltiesSince || inc.penaltiesSince < cur.penaltiesSince)) cur.penaltiesSince = inc.penaltiesSince;
  if ((inc.tier || 0) > (cur.tier || 0)) { cur.tier = inc.tier; cur.tierHistory = inc.tierHistory || cur.tierHistory; }
  cur.marcos = [...new Set([...(cur.marcos || []), ...(inc.marcos || [])])];
  for (const [imp, all] of Object.entries(inc.strategies || {})) {
    const mine = ((cur.strategies ||= {})[imp] ||= {});
    const hasFav = Object.values(mine).some((v) => v.fav);
    for (const [sid, v] of Object.entries(all)) {
      const x = (mine[sid] ||= { tries: 0, helped: 0 });
      x.tries = Math.max(x.tries, v.tries || 0); x.helped = Math.max(x.helped, v.helped || 0);
      if (v.fav && !hasFav) x.fav = true;
    }
  }
  if (inc.weekCards?.length) { const k = new Set((cur.weekCards || []).map((x) => x.ws + x.id)); cur.weekCards = [...(cur.weekCards || []), ...inc.weekCards.filter((x) => !k.has(x.ws + x.id))].slice(-60); }
  if (inc.templates?.length) { const ids = new Set((cur.templates || []).map((t) => t.id)); cur.templates = [...(cur.templates || []), ...inc.templates.filter((t) => !ids.has(t.id))]; }
  // decisões e atalhos somam; num conflito, vale o que já está neste aparelho
  if (inc.prefs) {
    const p = (cur.prefs ||= {});
    for (const k of ['suggest', 'defaults']) if (inc.prefs[k]) p[k] = { ...inc.prefs[k], ...(p[k] || {}) };
    if (inc.prefs.containers?.length) { const n = new Set((p.containers || []).map((c) => c.name)); p.containers = [...(p.containers || []), ...inc.prefs.containers.filter((c) => !n.has(c.name))]; }
  }
  for (const [imp, by] of Object.entries(inc.strategyFor || {})) cur.strategyFor = { ...cur.strategyFor, [imp]: { ...by, ...(cur.strategyFor?.[imp] || {}) } };
  if (inc.weekReviews) cur.weekReviews = { ...inc.weekReviews, ...(cur.weekReviews || {}) };
  if (inc.notes) cur.notes = { ...inc.notes, ...(cur.notes || {}) };
  const sealIds = new Set((cur.seals || []).map((x) => x.id));
  cur.seals = [...(cur.seals || []), ...(inc.seals || []).filter((x) => !sealIds.has(x.id))];
  if (inc.quest && !cur.quest) cur.quest = inc.quest;
  // Ajustes: restaurar em aparelho novo traz tudo; num aparelho em uso, só soma privacidade.
  if (inc.settings) {
    if (!cur0.profile?.onboarded) cur.settings = { ...cur.settings, hideSensitive: !!inc.settings.hideSensitive, motion: inc.settings.motion === 'reduce' ? 'reduce' : cur.settings.motion, ...(inc.settings.frame ? { frame: inc.settings.frame } : {}), ...(inc.settings.emblem ? { emblem: inc.settings.emblem } : {}) };
    else if (inc.settings.hideSensitive) cur.settings = { ...cur.settings, hideSensitive: true };
  }
  rebalanceAll(cur);
  for (const ws of Object.keys(cur.challenges)) reconcileChallenges(cur, ws);
  return { state: cur, added, skipped, missionsAdded };
}

export function makeBackup(state) {
  return { app: 'cronica-backup', version: 2, exportedAt: new Date().toISOString(), data: { ...state, timer: null } };
}
