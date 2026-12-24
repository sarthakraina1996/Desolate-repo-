// From a request to what to do about it: the model says which kind it is (brain.js), and the figures, colours,
// names and topics are read from the words here by plain rules. Nothing is done here: the board does it, and
// only things a teacher could press themselves. Sending, going live, recording and deleting are never done
// from words: those open their own screen, where the teacher decides.
import { fold, meaningOf, GLOSSARY } from './glossary.js';
import { mathsIn } from './brain.js';
import { SIMS } from '../sims.js';
import { FORMS } from '../forms.js';
import { TEMPLATES } from '../templates.js';
import { READY } from '../games.js';
import { ELEMENTS } from '../elements.js';
import { BACKGROUNDS } from '../paper.js';

const COUNT = {};
[['one ek एक', 1], ['two do दो', 2], ['three teen तीन', 3], ['four char chaar चार', 4], ['five paanch panch पाँच पांच', 5], ['six chhe chhah chhe छह छः', 6], ['seven saat सात', 7], ['eight aath आठ', 8], ['nine nau नौ', 9], ['ten das दस', 10], ['twelve barah बारह', 12], ['fifteen pandrah पंद्रह', 15], ['twenty bees बीस', 20], ['thirty tees तीस', 30], ['forty chalis चालीस', 40], ['fortyfive', 45], ['fifty', 50], ['sixty', 60]].forEach(([w, n]) => w.split(' ').forEach((x) => { COUNT[x] = n; }));
const HINDI_DIGITS = /[०-९]/g;
const plain = (s) => String(s).normalize('NFC').replace(HINDI_DIGITS, (c) => String('०१२३४५६७८९'.indexOf(c))).toLowerCase();

// The first number in the words, as figures or spelled out. "do" is 2 only where a thing that is counted follows.
export function numberIn(text) {
  const t = plain(text), m = /\d+(?:\.\d+)?/.exec(t);
  if (m) return Number(m[0]);
  const w = t.split(/[^\p{L}\p{M}]+/u).filter(Boolean);
  for (let i = 0; i < w.length; i += 1) {
    if (!(w[i] in COUNT)) continue;
    if ((w[i] === 'do' || w[i] === 'दो') && !/^(min|sec|hour|ghant|group|team|sawal|question|prash|सवाल|प्रश्न|मिनट|समूह|ग्रुप|टीम|घंट)/.test(w[i + 1] || '')) continue;
    return COUNT[w[i]];
  }
  return null;
}
export function secondsIn(text) {
  const t = plain(text);
  const clock = /\b(\d{1,3}):([0-5]\d)\b/.exec(t);
  if (clock) return Number(clock[1]) * 60 + Number(clock[2]);
  if (/half (an? )?hour|aadha ghant|आधा घंट/.test(t)) return 1800;
  if (/half (a )?minute|aadha minute/.test(t)) return 30;
  if (/quarter (of an )?hour/.test(t)) return 900;
  if (/\b(an|one) hour|ek ghant|एक घंट/.test(t)) return 3600;
  const n = numberIn(t);
  if (!n) return null;
  const s = /sec|सेकंड|सेकेंड/.test(t) ? n : /hour|\bhrs?\b|ghant|घंट/.test(t) ? n * 3600 : n * 60;
  return Math.min(7200, Math.max(5, Math.round(s + (/and a half|saadhe|साढ़े/.test(t) ? 30 : 0))));
}

// [what it is, the names people use for it]; the longest name found in the words wins.
const table = (rows) => rows.flatMap(([id, names]) => names.split('|').map((n) => [fold(n), id])).sort((a, b) => b[0].length - a[0].length);
const inWords = (rows, text) => { const t = ` ${fold(text)} `; return rows.find(([n]) => t.includes(` ${n} `) || t.includes(` ${n}s `))?.[1] ?? null; };
const COLOURS = table([['#223F86', 'blue|neela|neeli|नीला|नीले|नीली'], ['#C92026', 'red|laal|lal|लाल'], ['#11786F', 'green|hara|hari|हरा|हरे|हरी'], ['#182742', 'black|kaala|kala|kaali|काला|काले|काली'], ['#38B9F4', 'sky blue|light blue|aasmani|आसमानी'], ['#FFDE20', 'yellow|peela|peeli|पीला|पीले|पीली'], ['#FF8528', 'orange|narangi|नारंगी'], ['#783FBE', 'purple|violet|baingani|बैंगनी'], ['#D63384', 'pink|gulabi|गुलाबी'], ['#8A5A2B', 'brown|bhura|भूरा'], ['#FFFFFF', 'white|safed|सफेद']]);
const COLOUR_NAME = { '#223F86': 'blue', '#C92026': 'red', '#11786F': 'green', '#182742': 'black', '#38B9F4': 'sky blue', '#FFDE20': 'yellow', '#FF8528': 'orange', '#783FBE': 'purple', '#D63384': 'pink', '#8A5A2B': 'brown', '#FFFFFF': 'white' };
const SUBJECTS = table([['Chemistry', 'chemistry|chem|rasayan|रसायन|रसायन विज्ञान|केमिस्ट्री'], ['Physics', 'physics|bhautiki|भौतिकी|भौतिक विज्ञान|फिजिक्स'], ['Biology', 'biology|bio|jeev vigyan|जीव विज्ञान|बायोलॉजी'], ['Maths', 'maths|math|mathematics|ganit|गणित']]);
const PAPER = { surface: table([['green', 'green|chalk green|hara|हरा|green board'], ['midnight', 'black|dark|midnight|blackboard|black board|kaala|kala|काला'], ['cream', 'cream|yellowish'], ['white', 'white|whiteboard|safed|सफेद']]), pattern: table([['ruled', 'ruled|lines|lined|line wala|four line|ruled lines|रेखा वाला'], ['squared', 'squared|square|squares|square lines|grid|checks|maths copy'], ['graph', 'graph|graph paper'], ['dots', 'dots|dotted|dot'], ['isometric', 'isometric'], ['music', 'music|staff lines'], ['plain', 'plain|blank|saada|no lines|सादा']]) };
const SHAPES = table([...Object.values(FORMS).map((f) => [f.id, f.name]), ['rightangled', 'right angled triangle|right triangle|right angle triangle|samkon tribhuj'], ['arrow', 'teer|तीर'], ['right', 'arrow pointing right|right arrow|block arrow'], ['left', 'arrow pointing left|left arrow'], ['up', 'arrow pointing up|up arrow'], ['down', 'arrow pointing down|down arrow'], ['arrow2', 'double arrow|two way arrow'], ['line', 'rekha|रेखा|straight line'], ['dashed', 'dotted line|broken line'], ['circle', 'gola|vrit|वृत्त|गोला|round'], ['square', 'varg|वर्ग'], ['rectangle', 'aayat|आयत|box'], ['triangle', 'tribhuj|त्रिभुज'], ['star', 'tara|sitara|तारा'], ['diamond', 'rhombus'], ['trapezium', 'trapezoid'], ['heart', 'dil|दिल'], ['cube', 'ghan|घन'], ['cone', 'shanku|शंकु'], ['cylinder', 'belan|बेलन'], ['hexagon', 'shatbhuj|षट्भुज'], ['speech', 'speech bubble'], ['moon', 'chand|half moon'], ['oval', 'ellipse'], ['prism', 'prism'], ['pyramid', 'pyramid']]);
const LABS = table([
  ['elements', 'periodic table|avart sarni|आवर्त सारणी|elements table|table of elements'], ['atom', 'atom|build an atom|atomic structure|परमाणु'], ['mixing', 'mix two solutions|mixing solutions|mixing chemicals|precipitate|precipitation|double displacement'],
  ['ph', 'ph|acids bases|acid base|acids and bases|indicators|litmus|ph scale'], ['titration', 'titration|अनुमापन'], ['metals', 'reactivity series|metals|metals and acids|displacement'], ['balance', 'balance an equation|balancing equations|balance equation|chemical equation'], ['electrolysis', 'electrolysis|विद्युत अपघटन'], ['flame', 'flame test|flame tests|flame colours'], ['rate', 'rate of reaction|speed of reaction|how fast a reaction goes|catalyst'],
  ['states', 'ice to steam|heating ice|states of matter|melting ice|boiling water|change of state|evaporation'], ['gas', 'gas laws|boyles law|charles law|gas in a cylinder|gas'],
  ['motion', 'motion graphs|motion|distance time graph|velocity time graph'], ['force', 'force|force and acceleration|friction|newtons second law'], ['pendulum', 'pendulum|लोलक'], ['projectile', 'projectile|projectile motion|cannon'], ['floating', 'floating|sinking|float|sink|floating and sinking|buoyancy|density|archimedes'], ['lever', 'lever|moments|see saw|seesaw'], ['spring', 'spring|hookes law|oscillation'],
  ['optics', 'lens|lenses|mirror|mirrors|convex lens|concave lens|ray diagram'], ['refraction', 'refraction|total internal reflection|glass slab|glass block|snells law|अपवर्तन'], ['prism', 'prism|spectrum|dispersion|rainbow|प्रिज्म'], ['circuit', 'circuit|electric circuit|ohms law|ओम का नियम|resistance'], ['magnet', 'electromagnet|magnet|चुंबक|magnetic field'], ['waves', 'wave|waves|interference|adding waves'],
  ['photosynthesis', 'photosynthesis|pondweed|प्रकाश संश्लेषण'], ['osmosis', 'osmosis|परासरण'], ['genetics', 'genetics|pea plant|pea plants|mendel|punnett square|heredity'], ['enzymes', 'enzyme|enzymes|amylase'], ['food', 'food test|food tests|starch test|iodine test|protein test'],
  ['clock', 'clock|tell the time|telling the time|घड़ी'], ['place', 'place value|hundreds tens ones|hundreds tens and ones|tens and ones|base ten blocks'], ['jumps', 'number line|jumps on a number line'], ['fraction', 'fraction|fractions|भिन्न'], ['array', 'times tables|multiplication|arrays|tables in rows'], ['area', 'area|perimeter|area and perimeter'], ['scales', 'balance scale|equation balance|equations on a balance|weighing scale'], ['angles', 'angles of a triangle|triangle angles|angles'], ['pythagoras', 'pythagoras|pythagoras theorem|पाइथागोरस'], ['slices', 'area of a circle|circle slices|pi r squared'], ['circle-angle', 'circle theorem|angles in a circle|circle theorems'], ['unit-circle', 'unit circle|sine and cosine|trigonometry'], ['parabola', 'parabola|quadratics|quadratic|roots of a quadratic'], ['chance', 'probability|chance|coins and dice|coins dice and chance'],
]);
const SIM_NAMES = [...LABS, ...table(SIMS.map((s) => [s.id, s.name]))].sort((a, b) => b[0].length - a[0].length);
const TEMPLATE_NAMES = table([...TEMPLATES.map((t) => [t.id, t.name]), ['venn', 'venn|venn diagram|compare'], ['kwl', 'kwl|kwl chart'], ['cornell', 'cornell|cornell notes'], ['week', 'timetable|time table|weekly timetable'], ['orgchart', 'org chart|organisation chart'], ['mindmap', 'mind map|mindmap'], ['raci', 'raci'], ['process', 'process map'], ['actions', 'decisions'], ['agenda', 'agenda'], ['lab', 'lab report'], ['story', 'story map'], ['matrix', 'effort and impact|priority matrix'], ['lesson', 'lesson plan template']]);
const GAMES = table([...READY.map((g) => [g.id, g.title]), ['tables-quiz', 'times tables|tables game'], ['symbols', 'chemical symbols|symbols'], ['states', 'solid liquid gas|states of matter'], ['planets', 'planets'], ['word-kinds', 'nouns verbs|nouns and verbs|nouns'], ['vilom', 'vilom|vilom shabd|विलोम'], ['body', 'human body|body parts'], ['leaf', 'photosynthesis'], ['decimals', 'decimals'], ['science-quiz', 'science quiz|science']]);
const PUT_AWAY = table([['timer', 'timer|stopwatch|countdown|टाइमर'], ['record', 'recording|record|रिकॉर्डिंग'], ['live', 'live class|stream|live|broadcast'], ['names', 'name picker|names'], ['groups', 'groups'], ['signs', 'signs|traffic light|sign'], ['noise', 'noise meter|noise'], ['scores', 'scoreboard|scores|score'], ['dice', 'dice|coin'], ['ruler', 'ruler|scale'], ['protractor', 'protractor'], ['compass', 'compass']]);

// What a request is about, with the words that only say what to do about it taken away.
const TAKE_AWAY = {
  google: /\b(please|astra|can you|could you|search( for| the web for| the internet for)?|google( for)?|look(ing)? (up|for)|find|show me|get|(some )?(pictures?|images?|photos?|videos?|books?|information|details)( of| about| on| for)?|on (google|the internet|the web)|in google|online|the web for|karo|kar do|par (search|dhundo|dekho)( karo)?|pe dekho|ko|ke|ki|ka|dhundo|dikhao|khojo|google par|this|it|open|use|go to)\b|गूगल|खोजो|ढूँढो|दिखाओ|करो|के चित्र|का वीडियो|(?<=\s)पर(?=\s|$)/giu,
  define: /\b(please|astra|can you|tell me( about)?|give me|what('?s| is| are| do you mean by| is meant by)?|define|describe|explain|definition of|(the )?meaning( of)?|means?|definition|matlab|in simple words|kya (hai|hain|hota hai|hoti hai|hote hain)|kise kehte hain|kisko kehte hain|ka matlab|ki paribhasha|ke bare me batao|samjhao|batao)\b|क्या (है|हैं|होता है|होती है|होते हैं)|किसे कहते हैं|का मतलब|की परिभाषा|के बारे में|बताओ|समझाओ|\?/giu,
  find: /\b(please|astra|find|search( for| this pdf for| the pdf for| the page for| the board for)?|look for|where (is|does it say)|on which page is|the words?|on (this|the) (page|board)|in (this|the|my) (page|file|pdf|document|notes|board)|written|is page (me|mein|par)|pdf (me|mein)|board par|dhundo|khojo|kahan hai)\b|इस पेज में|पीडीएफ में|ढूँढो|खोजो|\?/giu,
  quiz: /^.*\b(?:on|about|for|of)\s+(?!this\b|the (?:page|board|class|chapter)\b|it\b|class\b|my (?:class|students)\b)|\b(par|pe|ka|ke)\b.*$|\s+पर\s.*$|\b(please|now|for class \d+)\b/giu,
};
const TOPICAL = /\b(on|about|of|par|pe|ka|ke)\b|पर/iu;
const topicOf = (kind, text) => String(text).replace(TAKE_AWAY[kind], ' ').replace(/^[\s,.;:!?-]+|[\s,.;:!?-]+$/g, '').replace(/\s+/g, ' ').replace(/^(the|a|an) (?=\S)/i, '');
const NOTE = /^(?:.*?(?:saying|that says|that|says|with the words|with|:|likho)\s+)(.{2,200})$/iu;

// A sum said in words, as figures: "15 percent of 240", "12 into 4", "square root of 81", "25 squared".
export function sumIn(text) {
  let t = plain(text).replace(/[×✕]/g, '*').replace(/÷/g, '/').replace(/(\d),(?=\d{2,3}\b)/g, '$1')
    .replace(/(\d+(?:\.\d+)?)\s*(?:%|percent|per cent|pratishat|प्रतिशत)\s*(?:of|का|ka)?\s*(\d+(?:\.\d+)?)/g, '($1/100)*$2')
    .replace(/square root of\s*(\d+(?:\.\d+)?)/g, 'sqrt($1)').replace(/√\s*\(?(\d+(?:\.\d+)?)\)?/g, 'sqrt($1)').replace(/cube root of\s*(\d+(?:\.\d+)?)/g, '($1)^(1/3)')
    .replace(/(?<!the )\bsquare of\s*(\d+)/g, '$1^2').replace(/\bcube of\s*(\d+)/g, '$1^3').replace(/(\d)\s*(?:squared|ka square)/g, '$1^2').replace(/(\d)\s*(?:cubed|ka cube)/g, '$1^3')
    .replace(/\b(?:plus|add|added to|jod|jama)\b|(?<=\d )और(?= \d)/g, '+').replace(/\b(?:minus|less|take away|ghata)\b/g, '-').replace(/\b(?:times|multiplied by|into|guna)\b|गुणा/g, '*').replace(/(?<=[\d)])\s*x\s*(?=[\d(])/g, '*').replace(/\b(?:divided by|over|by|bhag)\b|भाग/g, '/').replace(/\*\*/g, '^');
  const m = /(?:sqrt\(\d+(?:\.\d+)?\)|[(\d.])(?:sqrt\(\d+(?:\.\d+)?\)|[\d.()+\-*/^\s])*/.exec(t);
  t = m ? m[0].trim().replace(/[+\-*/^.\s]+$/, '') : '';
  return /\d/.test(t) && /[+\-*/^]|sqrt/.test(t) ? t : null;
}

const S = 's';
const many = (n, w) => `${n} ${w}${n === 1 ? '' : S}`;
const span = (s) => (s % 60 === 0 ? many(s / 60, 'minute') : s < 60 ? many(s, 'second') : `${many(Math.floor(s / 60), 'minute')} ${many(s % 60, 'second')}`);
export const paperWords = (p) => p.replace('-', ' ').replace('midnight', 'dark').replace('squared', 'squared lines').replace('ruled', 'ruled lines').replace('graph', 'graph paper');

// Each kind: who does it (board: a tool; astra: a command on the page; talk: words), the words on its button,
// and what is read from the request.
export const KINDS = {
  timer: { by: 'board', label: (d) => (d.seconds ? `Start a ${span(d.seconds).replace(/s( |$)/g, '$1')} timer` : 'Show the timer'), read: (t) => ({ seconds: secondsIn(t) }) },
  stopwatch: { by: 'board', label: () => 'Start the stopwatch' },
  names: { by: 'board', label: () => 'Pick a name' },
  groups: { by: 'board', label: (d) => (d.n ? (d.size ? `Make groups of ${d.n}` : `Make ${d.n} groups`) : 'Make groups'), read: (t) => { const n = /\bpairs?\b|jodi/i.test(t) ? 2 : numberIn(t); return { n: n && n >= 2 && n <= 12 ? n : null, size: /\b(of|in) (\d+|two|three|four|five|six|seven|eight|ten)\b|\bpairs?\b|jodi/i.test(t) }; } },
  signs: { by: 'board', label: () => 'Show the signs' }, noise: { by: 'board', label: () => 'Show the noise meter' }, scores: { by: 'board', label: () => 'Show the scoreboard' }, dice: { by: 'board', label: () => 'Show the dice' },
  games: { by: 'board', label: (d) => (d.game ? `Open the game “${READY.find((g) => g.id === d.game).title}”` : 'Open the games'), read: (t) => ({ game: inWords(GAMES, t.replace(/\b(matching|sorting|memory|word) game/i, ' ')) }) },
  lab: { by: 'board', label: (d) => `Open the ${d.subject || 'science'} experiments`.replace('Maths experiments', 'hands-on maths'), read: (t) => ({ subject: inWords(SUBJECTS, t) }) },
  sim: { by: 'board', label: (d) => (d.sim ? `Open “${SIMS.find((s) => s.id === d.sim).name}”` : 'Open the experiments'), read: (t) => ({ sim: inWords(SIM_NAMES, t), subject: inWords(SUBJECTS, t) }) },
  model3d: { by: 'board', label: () => 'Open the 3D models' }, calculator: { by: 'board', label: () => 'Open the calculator' }, equation: { by: 'board', label: () => 'Write an equation' },
  ruler: { by: 'board', label: () => 'Take out the ruler' }, protractor: { by: 'board', label: () => 'Take out the protractor' }, compass: { by: 'board', label: () => 'Take out the compass' },
  pen: { by: 'board', label: (d) => (d.colour ? `Write in ${COLOUR_NAME[d.colour]}` : 'Take the pen'), read: (t) => ({ colour: inWords(COLOURS, t), wider: /thicker|bigger|mota/i.test(t) ? 1 : /thinner|smaller|patla/i.test(t) ? -1 : 0 }) },
  highlighter: { by: 'board', label: () => 'Take the highlighter' }, eraser: { by: 'board', label: () => 'Take the eraser' },
  shape: { by: 'board', label: (d) => (d.form ? `Draw: ${FORMS[d.form].name.toLowerCase()}` : 'Open the shapes'), read: (t) => ({ form: inWords(SHAPES, t) }) },
  text: { by: 'board', label: () => 'Type words' }, select: { by: 'board', label: () => 'Take the Select tool' }, laser: { by: 'board', label: () => 'Take the laser pointer' },
  page_new: { by: 'board', label: () => 'Add a new page' },
  pages: { by: 'board', label: (d) => (d.page ? `Go to page ${d.page}` : d.end ? `Go to the ${d.end} page` : 'Show all the pages'), read: (t) => ({ page: numberIn(t), end: /\bfirst\b|pehl/i.test(t) ? 'first' : /\blast\b|aakhri/i.test(t) ? 'last' : null }) },
  background: { by: 'board', label: (d) => (d.paper ? `Change the page to ${paperWords(d.paper)}` : 'Choose a background'), read: (t) => { const p = inWords(PAPER.pattern, t), s = inWords(PAPER.surface, t.replace(/white ?board/gi, ' ')), id = s && s !== 'white' ? (p && p !== 'plain' ? `${s}-${p}` : s) : p || (s ? 'plain' : null); return { paper: BACKGROUNDS.includes(id) ? id : null }; } },
  split: { by: 'board', label: () => 'Split the board' }, save: { by: 'board', label: () => 'Save the board' }, undo: { by: 'board', label: () => 'Undo' }, redo: { by: 'board', label: () => 'Redo' }, focus: { by: 'board', label: () => 'Show only the board' },
  keyboard: { by: 'board', label: () => 'Show the keyboard keys' }, display: { by: 'board', label: () => 'Open the display settings' }, file: { by: 'board', label: () => 'Open a file' }, image: { by: 'board', label: () => 'Add a picture' },
  template: { by: 'board', label: (d) => (d.template ? `Use the template “${TEMPLATES.find((x) => x.id === d.template).name}”` : 'Choose a template'), read: (t) => ({ template: inWords(TEMPLATE_NAMES, t) }) },
  note: { by: 'board', label: (d) => (d.words ? 'Add this sticky note' : 'Add a sticky note'), read: (t) => ({ words: NOTE.exec(t.trim())?.[1]?.trim() || null }) },
  google: { by: 'board', label: (d) => (d.words ? `Look for “${d.words}” on Google` : 'Open the Google section'), read: (t) => ({ words: topicOf('google', t) || null }) },
  cut: { by: 'board', label: () => 'Cut a part out' }, dictate: { by: 'board', label: () => 'Speak, and it is typed' }, whiteboard: { by: 'board', label: () => 'Add a whiteboard' },
  lessonplan: { by: 'board', label: () => 'Open the lesson plan' }, homework: { by: 'board', label: () => 'Give homework' }, vote: { by: 'board', label: () => 'Open quiz and vote' }, rollcall: { by: 'board', label: () => 'Open the roll call' }, chat: { by: 'board', label: () => 'Open the class chat' },
  record: { by: 'board', label: () => 'Get ready to record' }, golive: { by: 'board', label: () => 'Get ready to go live' }, actions: { by: 'board', label: () => 'Show the task list' },
  close: { by: 'board', label: (d) => (d.what ? `Put away: ${d.what === 'signs' || d.what === 'scores' ? d.what : `the ${d.what}`}` : 'Put the class tools away'), read: (t) => ({ what: inWords(PUT_AWAY, t) }) },
  calc: { by: 'maths', label: () => 'Work it out', read: (t) => { const m = /(?:tables? (?:of )?|pahada )(\d{1,3})|(\d{1,3})\s*(?:ka |का )?(?:times tables?|tables?|pahada|पहाड़ा|पहाड़ा)/i.exec(plain(t)); return { table: m ? Number(m[1] || m[2]) : null, sum: m ? null : sumIn(t) }; } },
  solve: { by: 'maths', label: () => 'Solve it', read: (t) => ({ maths: mathsLine(t) }) }, check: { by: 'maths', label: () => 'Check the working', read: (t) => ({ maths: mathsLine(t) }) }, graph: { by: 'maths', label: () => 'Draw the graph', read: (t) => ({ maths: graphLine(t) }) },
  summarise: { by: 'astra', label: () => 'Summarise this' }, diagram: { by: 'astra', label: () => 'Make a diagram of this' }, explain: { by: 'astra', label: () => 'Explain this' }, translate: { by: 'astra', label: (d) => `Translate this into ${d.language === 'en' ? 'English' : 'Hindi'}`, read: (t) => ({ language: /english|angrezi|अंग्रेज/i.test(t) ? 'en' : 'hi' }) }, simplify: { by: 'astra', label: () => 'Put this in simpler words' },
  quiz: { by: 'astra', label: (d) => `Make ${d.n ? many(d.n, 'question') : 'a quiz'}${d.topic ? ` on ${d.topic}` : ' from this page'}`, read: (t) => { const about = TOPICAL.test(t) ? topicOf('quiz', /\b(par|pe)\b|\sपर\s/iu.test(t) ? t.replace(/^(zara|please|astra)\s+/i, '') : t) : '', n = numberIn(t.replace(/class \d+/i, '')); return { n: n >= 2 ? Math.min(8, Math.round(n)) : null, topic: about && about.length < t.length && about.length < 60 && !/^(this|is|isse|the|page|chapter|the class|my class|class)\b/i.test(about) && !/\b(make|create|quiz|test|questions?|sawal|banao)\b/i.test(about) ? about : null }; } },
  read: { by: 'astra', label: () => 'Read the handwriting' }, find: { by: 'astra', label: (d) => `Find “${d.words}” here`, read: (t) => ({ words: topicOf('find', t) || t }) },
  define: { by: 'talk', label: () => 'Tell me what it means', read: (t) => ({ topic: topicOf('define', t), element: elementIn(t) }) }, question: { by: 'talk', label: () => 'Answer it from the board' }, help: { by: 'talk', label: () => 'Look in the help' },
  hello: { by: 'talk', label: () => 'Hello' }, about: { by: 'talk', label: () => 'What Astra can do' }, none: { by: 'talk', label: () => 'Something else' },
};
function mathsLine(t) { const m = mathsIn(t); if (!m) return null; const all = [...String(t).matchAll(/[^,;]+/g)].map((x) => mathsIn(x[0])).filter((x) => x && /=/.test(x.text)); return all.length > 1 ? all.map((x) => x.text).join('\n') : m.text; }
function graphLine(t) { const m = mathsIn(t); if (m) return m.text; const f = /\b(sin|cos|tan|log|ln|sqrt)\s*\(?\s*(\d*x)\s*\)?/i.exec(t); return f ? `y = ${f[1].toLowerCase()}(${f[2].toLowerCase()})` : null; }

export function elementIn(text) {
  if (!/atomic|symbol|valenc|electron|element|proton|pratik|प्रतीक/i.test(text)) return null;
  const w = new Set(fold(text).replace(/sulphur/, 'sulfur').replace(/aluminum/, 'aluminium').split(' '));
  return ELEMENTS.find((e) => w.has(e.name.toLowerCase())) || null;
}

// understand: what makeBrain() gave. Returns the kind that fits best, how sure that is, what was read from the
// words, and up to three choices to offer when it is not sure enough to act.
export const SURE = 0.5, MAYBE = 0.2;
export function planFor(text, understand) {
  const said = String(text).trim();
  let r = understand(said);
  if (!r.length) return { kind: 'none', p: 0, d: {}, choices: [], sure: false };
  // The figures decide between the maths kinds: a sum is worked out, an equation is solved.
  const m = mathsIn(said), left = m ? said.replace(m.text, '').trim() : said;
  const kindOfMaths = m && { sum: 'calc', equation: 'solve', function: 'graph' }[m.kind];
  if (m && left.length < 4 && !['calc', 'solve', 'graph'].includes(r[0].kind)) r = [{ kind: kindOfMaths, p: 0.9 }, ...r];
  else if (kindOfMaths === 'solve' && r[0].kind === 'calc') r = [{ kind: 'solve', p: r[0].p }, ...r];
  const make = ({ kind, p }) => ({ kind, p, d: KINDS[kind].read?.(said) || {} });
  let all = r.slice(0, 6).filter((x, i, a) => a.findIndex((y) => y.kind === x.kind) === i).map(make);
  // A lab with no experiment named is the lab; a lab with one named opens that experiment.
  all = all.map((x) => {
    if (x.kind === 'sim' && !x.d.sim) return { ...x, kind: 'lab', d: { subject: x.d.subject } };
    if (x.kind === 'lab' && !x.d.subject) { const s = inWords(SIM_NAMES, said); if (s) return { ...x, kind: 'sim', d: { sim: s } }; }
    return x;
  });
  const best = all[0];
  let { p } = best;
  // Asked to work something out, with nothing to work out in the words: no better than a guess.
  if (best.kind === 'calc' && !best.d.table && !best.d.sum) p = Math.min(p, 0.1);
  // The very thing was found in the words as well: a shape, an experiment, a time.
  else if (['form', 'sim', 'template', 'paper', 'colour', 'seconds', 'game'].some((k) => best.d[k])) p = Math.min(1, p * 1.4);
  const label = (x) => KINDS[x.kind].label(x.d);
  const seen = new Set();
  const choices = all.filter((x) => x.p >= 0.06 && !['none', 'hello', 'about', 'question', 'help', 'define'].includes(x.kind) && !(x.kind === 'calc' && !x.d.table && !x.d.sum) && !seen.has(label(x)) && seen.add(label(x))).slice(0, 3).map((x) => ({ kind: x.kind, d: x.d, label: label(x) }));
  // One word that is on the board's own lists can be opened, whatever the model makes of it.
  const sim = inWords(SIM_NAMES, said);
  if (sim && fold(said).split(' ').length <= 3 && !choices.some((c) => c.kind === 'sim')) choices.push({ kind: 'sim', d: { sim }, label: KINDS.sim.label({ sim }) });
  // A school word, and nothing surer to do with it: say what it means, and still offer the rest.
  const topic = topicOf('define', said);
  if (p < SURE && meaningOf(topic)) return { kind: 'define', p: SURE, d: { topic, element: null }, label: KINDS.define.label(), choices: choices.slice(0, 3), sure: true, maybe: true };
  return { kind: best.kind, p, d: best.d, label: label(best), choices: choices.slice(0, 3), sure: p >= SURE, maybe: p >= MAYBE };
}
export const EXAMPLES = ['Start a 5 minute timer', 'Show the pendulum experiment', 'What is osmosis?', 'Make 5 questions from this page', '15% of 240', 'Make 4 groups', 'Photosynthesis kya hai?', 'Change to graph paper'];
export const SUBJECT_NAMES = [...new Set(GLOSSARY.map((g) => g.subject))];
export const subjectIn = (t) => inWords(SUBJECTS, t) || SUBJECT_NAMES.find((s) => fold(t).split(' ').includes(s.toLowerCase())) || null;
