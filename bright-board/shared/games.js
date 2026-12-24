// Games a teacher makes from the lesson's own words. Everything is checked, as boards arrive from other people.
import { shuffled } from './class-tools.js';

export const GAMES = {
  quiz: { name: 'Team quiz', icon: 'quiz', about: 'Teams take turns. A miss passes the question on.' },
  sort: { name: 'Sort into groups', icon: 'table', about: 'Move each card to the group it belongs to.' },
  match: { name: 'Match pairs', icon: 'link', about: 'Word and meaning, question and answer.' },
  order: { name: 'Put in order', icon: 'numbers', about: 'Steps, events or numbers, from first to last.' },
  gaps: { name: 'Fill the gaps', icon: 'text', about: 'Put the missing words back into the text.' },
  cards: { name: 'Turn the cards', icon: 'template', about: 'A question on the front, its answer behind.' },
};
export const MOST = { quiz: 30, sort: 24, groups: 4, match: 10, order: 10, gaps: 12, cards: 24, wrong: 3 };
const str = (v, n) => (typeof v === 'string' || typeof v === 'number' ? String(v).replace(/\s+/g, ' ').trim().slice(0, n) : '');
const list = (v, n) => (Array.isArray(v) ? v.slice(0, n) : []);
const once = (a) => a.filter((x, i) => a.indexOf(x) === i);

export function cleanGame(g) {
  if (!g || typeof g !== 'object' || !Object.hasOwn(GAMES, g.kind)) return null;
  if (g.kind === 'quiz') return { kind: 'quiz', items: list(g.items, MOST.quiz).map((x) => { const right = str(x?.right, 120); return { q: str(x?.q, 240), right, wrong: once(list(x?.wrong, MOST.wrong).map((w) => str(w, 120)).filter((w) => w && w !== right)) }; }).filter((x) => x.q && x.right && x.wrong.length) };
  if (g.kind === 'sort') { let left = MOST.sort; return { kind: 'sort', groups: list(g.groups, MOST.groups).map((x) => { const items = once(list(x?.items, 60).map((i) => str(i, 80)).filter(Boolean)).slice(0, left); left -= items.length; return { name: str(x?.name, 40), items }; }).filter((x) => x.name && x.items.length) }; }
  if (g.kind === 'match' || g.kind === 'cards') return { kind: g.kind, pairs: list(g.pairs, MOST[g.kind]).map((p) => [str(p?.[0], 160), str(p?.[1], 160)]).filter(([a, b]) => a && b) };
  if (g.kind === 'order') return { kind: 'order', items: list(g.items, MOST.order).map((i) => str(i, 120)).filter(Boolean) };
  return { kind: 'gaps', text: typeof g.text === 'string' ? g.text.replace(/\r/g, '').trim().slice(0, 1500) : '' };
}
// What is still missing before it can be played, in words for the teacher.
export function missing(g) {
  if (g.kind === 'quiz') return g.items.length ? '' : 'Write at least one question with its right answer and a wrong one.';
  if (g.kind === 'sort') return g.groups.length > 1 ? '' : 'Name at least two groups, with something in each.';
  if (g.kind === 'match') return g.pairs.length > 1 ? '' : 'Write at least two pairs.';
  if (g.kind === 'cards') return g.pairs.length ? '' : 'Write at least one card, front and back.';
  if (g.kind === 'order') return g.items.length > 1 ? '' : 'Write at least two things, in the right order.';
  return gapsOf(g.text).some((p) => p.gap) ? '' : 'Hide at least one word.';
}
// *word* in the text is a gap; 2 * 3 is not.
export const gapsOf = (text) => { let n = 0; return String(text).split(/(\*[^*\s](?:[^*\n]*[^*\s])?\*)/).filter(Boolean).map((s) => (/^\*[^*\s](?:[^*\n]*[^*\s])?\*$/.test(s) ? (n++ < MOST.gaps ? { gap: s.slice(1, -1) } : { text: s.slice(1, -1) }) : { text: s })); };

// Four of the games are one: cards that go to places. Each place says which words it takes.
export function placing(g, rnd) {
  const cards = [], places = [];
  const put = (id, words, extra = {}) => { places.push({ id, takes: words, ...extra }); for (const w of words) cards.push({ id: `c${cards.length}`, text: w }); };
  if (g.kind === 'sort') g.groups.forEach((x, i) => put(`p${i}`, x.items, { label: x.name, many: true }));
  if (g.kind === 'match') g.pairs.forEach(([a, b], i) => put(`p${i}`, [b], { label: a }));
  if (g.kind === 'order') g.items.forEach((x, i) => put(`p${i}`, [x], { label: String(i + 1) }));
  if (g.kind === 'gaps') gapsOf(g.text).filter((p) => p.gap).forEach((p, i) => put(`p${i}`, [p.gap], { label: `Gap ${i + 1}` }));
  let mixed = shuffled(cards, rnd);
  // Things already in order are no game.
  if (g.kind === 'order' && cards.length > 1 && mixed.every((c, i) => c.text === g.items[i])) mixed = [...mixed.slice(1), mixed[0]];
  return { cards: mixed, places };
}
// Right wherever the words are the same: two gaps for one word take either card. `at` maps card → place.
export function fits(stage, at, cardId, placeId) {
  const place = stage.places.find((p) => p.id === placeId), text = stage.cards.find((c) => c.id === cardId)?.text;
  if (!place || text === undefined) return false;
  const there = stage.cards.filter((c) => at[c.id] === placeId && c.text === text).length;
  return place.takes.filter((t) => t === text).length > there;
}

// The team quiz. A wrong answer passes the question to the next team; the first turn moves on with each question.
export const TEAMS = [['Blue', '#223F86', '#dbe8fb'], ['Red', '#B71C22', '#fbdedd'], ['Green', '#11786F', '#d2efe5'], ['Gold', '#8A5A00', '#ffedbd']];
export const startQuiz = (g, teams, rnd) => ({ teams, scores: Array(teams).fill(0), at: 0, turn: 0, tried: [], done: false, order: g.items.map((x) => shuffled([x.right, ...x.wrong], rnd)) });
export function answer(g, s, option) {
  const x = g.items[s.at];
  if (s.done || !x || s.tried.includes(option)) return s;
  if (option === x.right) return { ...s, done: true, won: s.turn, scores: s.scores.map((v, i) => (i === s.turn ? v + 1 : v)) };
  const tried = [...s.tried, option];
  return tried.length >= x.wrong.length ? { ...s, tried, done: true, won: null } : { ...s, tried, turn: (s.turn + 1) % s.teams };
}
export const nextQuestion = (s) => ({ ...s, at: s.at + 1, turn: (s.at + 1) % s.teams, tried: [], done: false, won: null });
export function winners(s) { const top = Math.max(...s.scores); return top ? s.scores.flatMap((v, i) => (v === top ? [i] : [])) : []; }

export function gameText(title, g) {
  const head = `${GAMES[g.kind].name}: ${title}`;
  if (g.kind === 'quiz') return [head, ...g.items.map((x) => `${x.q} Right: ${x.right}. Wrong: ${x.wrong.join('; ')}.`)].join('\n');
  if (g.kind === 'sort') return [head, ...g.groups.map((x) => `${x.name}: ${x.items.join(', ')}`)].join('\n');
  if (g.kind === 'order') return [head, ...g.items.map((x, i) => `${i + 1}. ${x}`)].join('\n');
  if (g.kind === 'gaps') return `${head}\n${g.text.replaceAll('*', '')}`;
  return [head, ...g.pairs.map((p) => p.join(': '))].join('\n');
}

// Ready to play, and to change.
const quiz = (...rows) => ({ kind: 'quiz', items: rows.map(([q, right, ...wrong]) => ({ q, right, wrong })) });
export const READY = [
  { id: 'science-quiz', title: 'Science quiz', level: 'Class 6 to 8', game: quiz(['Which gas do green plants take in to make food?', 'Carbon dioxide', 'Oxygen', 'Nitrogen', 'Hydrogen'], ['At sea level, pure water boils at about', '100 °C', '50 °C', '90 °C', '150 °C'], ['Which planet is closest to the Sun?', 'Mercury', 'Venus', 'Earth', 'Mars'], ['What is the chemical symbol for sodium?', 'Na', 'So', 'S', 'N'], ['In which part of a plant cell is food made?', 'Chloroplast', 'Nucleus', 'Vacuole', 'Cell wall'], ['What is the SI unit of force?', 'Newton', 'Joule', 'Watt', 'Pascal']) },
  { id: 'tables-quiz', title: 'Times tables', level: 'Class 3 to 5', game: quiz(['7 × 8 = ?', '56', '54', '48', '63'], ['6 × 9 = ?', '54', '56', '63', '45'], ['12 × 11 = ?', '132', '121', '144', '122'], ['8 × 8 = ?', '64', '56', '72', '48'], ['9 × 7 = ?', '63', '72', '56', '64'], ['4 × 12 = ?', '48', '44', '36', '52']) },
  { id: 'states', title: 'Solid, liquid or gas', level: 'Class 3 to 7', game: { kind: 'sort', groups: [{ name: 'Solid', items: ['Ice', 'Wood', 'Iron', 'Stone'] }, { name: 'Liquid', items: ['Milk', 'Oil', 'Water', 'Juice'] }, { name: 'Gas', items: ['Oxygen', 'Water vapour', 'Helium', 'Nitrogen'] }] } },
  { id: 'word-kinds', title: 'Nouns, verbs and adjectives', level: 'Class 3 to 6', game: { kind: 'sort', groups: [{ name: 'Nouns', items: ['teacher', 'river', 'honesty', 'mango'] }, { name: 'Verbs', items: ['eat', 'write', 'sing', 'listen'] }, { name: 'Adjectives', items: ['tall', 'brave', 'heavy', 'noisy'] }] } },
  { id: 'symbols', title: 'Chemical symbols', level: 'Class 8 to 10', game: { kind: 'match', pairs: [['Iron', 'Fe'], ['Gold', 'Au'], ['Sodium', 'Na'], ['Potassium', 'K'], ['Silver', 'Ag'], ['Copper', 'Cu']] } },
  { id: 'vilom', title: 'विलोम शब्द', level: 'हिंदी, कक्षा 2 से 5', game: { kind: 'match', pairs: [['दिन', 'रात'], ['बड़ा', 'छोटा'], ['गरम', 'ठंडा'], ['ऊपर', 'नीचे'], ['सुख', 'दुख'], ['नया', 'पुराना']] } },
  { id: 'planets', title: 'Planets from the Sun', level: 'Class 5 to 8', game: { kind: 'order', items: ['Mercury', 'Venus', 'Earth', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune'] } },
  { id: 'decimals', title: 'Small to large', level: 'Class 5 to 7', game: { kind: 'order', items: ['0.05', '0.4', '0.45', '0.5', '1.02', '1.2'] } },
  { id: 'leaf', title: 'How a leaf makes food', level: 'Class 7 to 10', game: { kind: 'gaps', text: 'Green leaves use *sunlight* to make their own food. They take in *water* through the roots and *carbon dioxide* from the air. The green colour comes from *chlorophyll*. The food is a sugar called *glucose*, and the gas given out is *oxygen*.' } },
  { id: 'body', title: 'The human body', level: 'Class 4 to 8', game: { kind: 'cards', pairs: [['Which organ pumps the blood?', 'The heart'], ['Which is the largest organ?', 'The skin'], ['How many bones does an adult usually have?', '206'], ['Which organ controls the body?', 'The brain'], ['Where does digestion begin?', 'In the mouth'], ['Which part of the blood carries oxygen?', 'Red blood cells']] } },
];
