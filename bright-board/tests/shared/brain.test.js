// The built-in AI: the shipped model against the phrases that were held back from it, what is read from a
// request, and the drafts it makes without a language model.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { makeBrain, mathsIn } from '../../shared/brain/brain.js';
import model from '../../shared/brain/model.js';
import { planFor, KINDS, numberIn, secondsIn, sumIn, SURE } from '../../shared/brain/plan.js';
import { GLOSSARY, meaningOf, wordsIn } from '../../shared/brain/glossary.js';
import { basicReply, quizFromWords } from '../../shared/astra/basic.js';
import { TOOLS } from '../../shared/astra/registry.js';
import { validate } from '../../shared/astra/schema.js';
import { simById } from '../../shared/sims.js';
import { calculate } from '../../shared/maths.js';

const understand = makeBrain(model), plan = (t) => planFor(t, understand);
const lines = (f) => { let k; const out = []; for (const l of fs.readFileSync(new URL(`../../brain/${f}`, import.meta.url), 'utf8').split('\n')) { if (l.startsWith('== ')) k = l.slice(3); else if (l && l[0] !== '#') out.push([k, l]); } return out; };

test('on phrases it never learned from, the first answer is right nine times in ten, and it is rarely sure and wrong', () => {
  const all = lines('test.txt'), learned = new Set(lines('phrases.txt').map((x) => x[1]));
  assert.ok(all.length >= 160 && all.every(([, t]) => !learned.has(t)));
  let right = 0, three = 0, sureWrong = 0;
  for (const [k, t] of all) { const r = understand(t), ok = k.split('/').includes(r[0].kind); right += ok; three += r.slice(0, 3).some((x) => k.split('/').includes(x.kind)); if (!ok && r[0].p >= SURE) sureWrong += 1; }
  assert.ok(right / all.length >= 0.9, `${right} of ${all.length}`); assert.ok(three / all.length >= 0.96, `${three} of ${all.length}`); assert.ok(sureWrong <= 3, `${sureWrong} sure and wrong`);
});
test('every kind the model can answer is one the panel knows', () => {
  assert.deepEqual([...model.kinds].sort(), Object.keys(KINDS).sort());
  for (const k of model.kinds) assert.ok(KINDS[k].label(KINDS[k].read?.('') || {}), k);
});
test('figures, times, sums and names are read from English, Hinglish and Hindi', () => {
  assert.equal(secondsIn('paanch minute ka timer'), 300); assert.equal(secondsIn('half an hour'), 1800); assert.equal(secondsIn('45 seconds'), 45); assert.equal(secondsIn('५ मिनट'), 300); assert.equal(secondsIn('timer'), null); assert.equal(secondsIn('2:30 timer'), 150);
  assert.equal(numberIn('timer laga do'), null, '"do" is "give" here'); assert.equal(numberIn('do group banao'), 2);
  for (const [t, v] of [['15% of 240', 36], ['12 x 15', 180], ['144 divided by 12', 12], ['square root of 81', 9], ['1,250 + 750', 2000], ['12 squared', 144], ['25 percent of 80', 20], ['7 into 8', 56]]) assert.equal(calculate(sumIn(t)).value, v, t);
  assert.equal(sumIn('open the lab'), null);
  assert.equal(mathsIn('solve 2x + 3 = 11').kind, 'equation'); assert.equal(mathsIn('plot y = x^2 - 4').kind, 'function'); assert.equal(mathsIn('on 24-12-2026'), null); assert.equal(mathsIn('make a quiz'), null);
  const p = (t) => { const r = plan(t); return [r.kind, r.d, r.sure]; };
  assert.deepEqual(p('make 6 groups'), ['groups', { n: 6, size: false }, true]); assert.equal(p('draw a hexagon')[1].form, 'hexagon'); assert.equal(p('show periodic table')[1].sim, 'elements');
  assert.equal(p('change to graph paper')[1].paper, 'graph'); assert.equal(p('red pen please')[1].colour, '#C92026'); assert.equal(p('open chemistry lab')[1].subject, 'Chemistry'); assert.equal(p('x+y=7, x-y=1 solve')[1].maths, 'x+y=7\nx-y=1');
  assert.deepEqual(p('make 5 questions on photosynthesis')[1], { n: 5, topic: 'photosynthesis' }); assert.equal(p('add a sticky note saying bring your notebooks')[1].words, 'bring your notebooks'); assert.equal(p('atomic number of iron')[1].element.z, 26);
});
test('sending, recording and deleting are never done from words', () => {
  for (const t of ['delete all my boards', 'delete every student', 'email the parents of ravi']) assert.ok(!plan(t).sure || ['none', 'save', 'homework'].includes(plan(t).kind), `${t}: ${plan(t).kind}`);
  assert.match(plan('record this lesson').label, /^Get ready/); assert.match(plan('go live on youtube').label, /^Get ready/);
  for (const t of ['', '   ', '😀', '?!']) assert.equal(plan(t).sure, false);
  assert.equal(plan('zxqv blorp').sure, false);
});
test('the word list is whole, and answers only for the word that was asked', () => {
  assert.ok(GLOSSARY.length >= 200);
  for (const g of GLOSSARY) { assert.ok(g.meaning.length > 15 && /[.।]$/.test(g.meaning) && /\p{Script=Devanagari}/u.test(g.hindi), g.word); if (g.sim) assert.ok(simById(g.sim), g.word); }
  assert.equal(meaningOf('Ohm’s law').word, 'Ohm\'s law'); assert.equal(meaningOf('प्रकाश संश्लेषण').word, 'Photosynthesis'); assert.equal(meaningOf('quantum entanglement'), null); assert.equal(meaningOf(''), null);
  assert.deepEqual(wordsIn('An acid reacts with a base.').map((g) => g.word), ['Acid', 'Base']);
});

const TEXT = 'Refraction of light\nRefraction is the bending of light when it passes from one medium to another. The speed of light in glass is about 200000 km per second. Willebrord Snell described the law in 1621. When light goes from air into water it bends towards the normal. A convex lens uses refraction to bring rays together at the focus. A prism splits white light into seven colours.';
const ask = (command, text, prompt = '') => basicReply(command, { passages: [{ text, label: 'Whiteboard · page 1' }], ids: ['c1'], panes: [{ id: 'p', type: 'board' }], prompt });
test('a draft without a model uses only sentences that are on the page', () => {
  const s = ask('summarise', TEXT);
  for (const l of s.actions[0].text.split('\n')) assert.ok(TEXT.includes(l.slice(2)), l);
  const a = ask('ask', TEXT, 'who described the law of refraction?'); assert.equal(a.answer, 'Willebrord Snell described the law in 1621. [c1]');
  assert.equal(ask('ask', TEXT, 'why do fish swim in the sea'), null, 'no answer is better than a wrong one');
  assert.equal(ask('translate', TEXT), null); assert.equal(ask('simplify', TEXT), null); assert.equal(ask('summarise', 'Hello'), null);
});
test('each question is a sentence from the page, and its right answer puts the sentence back', () => {
  for (const [text, n] of [[TEXT, 5], ['प्रकाश संश्लेषण पौधों में भोजन बनाने की प्रक्रिया है। पौधे सूर्य के प्रकाश, जल और कार्बन डाइऑक्साइड का उपयोग करते हैं। पत्तियों में हरा पर्णहरित प्रकाश को सोखता है।', 2]]) {
    const q = ask('quiz', text, `make ${n} questions`), act = q.actions[0];
    assert.deepEqual(validate(TOOLS.create_quiz.schema, act), []); assert.equal(act.questions.length, n);
    for (const x of act.questions) { assert.ok(text.toLowerCase().includes(x.question.replace('_____', x.options[x.answer]).toLowerCase()), x.question); assert.equal(new Set(x.options.map((o) => o.toLowerCase())).size, x.options.length); assert.ok(x.options.length >= 3); }
  }
  const w = quizFromWords('make 5 questions on biology', [{ id: 'p', type: 'board' }]).actions[0]; assert.deepEqual(validate(TOOLS.create_quiz.schema, w), []);
  for (const x of w.questions) { const g = GLOSSARY.find((y) => y.word === x.options[x.answer]); assert.ok(x.question.includes(g.meaning.slice(0, 12)) || x.question.includes('_____')); }
  assert.equal(quizFromWords('make a quiz on cricket', [{ id: 'p', type: 'board' }]), null);
});
test('short lines become a flow of steps or a mind map', () => {
  const f = ask('diagram', 'Water cycle\nEvaporation from the sea\nClouds form\nRain falls\nRivers flow back to the sea', 'flow chart').actions[0];
  assert.equal(f.layout, 'flow'); assert.deepEqual(f.nodes.map((n) => n.label), ['Evaporation from the sea', 'Clouds form', 'Rain falls', 'Rivers flow back to the sea']); assert.deepEqual(validate(TOOLS.draw_diagram.schema, f), []);
  assert.equal(ask('diagram', 'Parts of a plant\nRoot\nStem\nLeaf').actions[0].layout, 'mindmap');
});
