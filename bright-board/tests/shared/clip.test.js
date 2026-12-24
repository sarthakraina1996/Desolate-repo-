import test from 'node:test';
import assert from 'node:assert/strict';
import { script, pdfWords, textOf, sentenceSpans, splitSentences, sentencesOf, wordAt, wordsIn, linesOf, boxOf, rectOf, within, lookUpUrl, wordsToPick, asLink, siteOf } from '../../shared/clip.js';
import { cleanBlock, fitCard, cardMinHeight, blockSvg, blockText } from '../../shared/cards.js';
import { cleanObject as cleanScene } from '../../client/src/live/scene.js';

const line = (str, y, x = 50, size = 10, w = str.length * size * 0.5) => ({ str, x, y, w, size });
const say = (words) => sentencesOf(words).map(([a, b]) => textOf(words.slice(a, b), words));

test('sentences: abbreviations, initials, numbers and questions stay whole', () => {
  assert.deepEqual(splitSentences('Light bends, e.g. in glass. See Fig. 9.2 for this. Dr. Rao measured 3.5 cm! Why?'), ['Light bends, e.g. in glass.', 'See Fig. 9.2 for this.', 'Dr. Rao measured 3.5 cm!', 'Why?']);
  assert.deepEqual(splitSentences('1. Define dispersion. 2. Which colour bends least?'), ['1. Define dispersion.', '2. Which colour bends least?']);
  assert.deepEqual(splitSentences('प्रकाश मुड़ता है। यह अपवर्तन है।'), ['प्रकाश मुड़ता है।', 'यह अपवर्तन है।']);
  assert.deepEqual(splitSentences('  '), []);
  const t = 'One.  Two!\nThree';
  assert.equal(sentenceSpans(t).map(([a, b]) => t.slice(a, b)).join('|'), 'One.|Two!|Three');
});

test('a sentence is followed over the lines of a page, and paragraphs are kept apart', () => {
  const w = pdfWords([line('A heading', 40, 50, 20), line('White light holds many ', 80), line('wavelengths. Glass bends', 94), line('each by its own amount.', 108), line('A new paragraph.', 150)]);
  assert.deepEqual(say(w), ['A heading', 'White light holds many wavelengths.', 'Glass bends each by its own amount.', 'A new paragraph.']);
});

test('no word is changed: scripts stay raised, a hyphen goes only where the page has the word whole', () => {
  assert.deepEqual([script('2', 'sup'), script('−1', 'sup'), script('2', 'sub'), script('max', 'sub'), script('x', 'sup')], ['²', '⁻¹', '₂', '_(max)', '^x']);
  const raised = pdfWords([{ str: 'E = mc', x: 50, y: 80, w: 30, size: 10 }, { str: '2', x: 80, y: 76, w: 3, size: 6 }, { str: ' holds.', x: 83, y: 80, w: 30, size: 10 }]);
  assert.equal(textOf(raised), 'E = mc² holds.');
  const low = pdfWords([{ str: 'H', x: 50, y: 80, w: 7, size: 10 }, { str: '2', x: 57, y: 82, w: 3, size: 6 }, { str: 'O', x: 60, y: 80, w: 7, size: 10 }]);
  assert.equal(textOf(low), 'H₂O');
  const split = pdfWords([line('Refraction is the bend-', 80), line('ing of light. In refrac-', 94), line('tion the speed changes.', 108)]);
  assert.equal(textOf(split), 'Refraction is the bend-ing of light. In refraction the speed changes.');
  assert.equal(textOf(pdfWords([line('A well-known law.', 80)])), 'A well-known law.');
});

test('pieces of one word are joined, and a letter-spaced heading is a word', () => {
  assert.equal(textOf(pdfWords([{ str: 'dispersion', x: 50, y: 80, w: 50, size: 10 }, { str: '.', x: 100, y: 80, w: 3, size: 10 }])), 'dispersion.');
  assert.equal(textOf(pdfWords([{ str: 'O P T I C S', x: 50, y: 80, w: 41, size: 9 }], (t) => t.length * 0.6)), 'OPTICS');
  assert.equal(textOf(pdfWords([{ str: 'A B C', x: 50, y: 80, w: 30, size: 9 }], (t) => t.length * 0.6)), 'A B C', 'three labels stay three');
  assert.deepEqual(pdfWords([{ str: 'sideways', x: 1, y: 1, w: 9, size: 9, turned: true }, { str: '  ', x: 1, y: 1, w: 9, size: 9 }]), []);
});

test('places: a tap finds the nearest word in reach, an area takes the words whose middle is in it', () => {
  const w = pdfWords([line('one two three', 80), line('four five', 94)]);
  assert.equal(w[wordAt(w, { x: w[1].x + 1, y: w[1].y + 1 })].t, 'two');
  assert.equal(wordAt(w, { x: 500, y: 500 }, 10), -1);
  assert.equal(w[wordAt(w, { x: w[0].x - 5, y: w[0].y + 2 }, 10)].t, 'one');
  assert.deepEqual(wordsIn(w, { x: w[1].x, y: w[1].y, w: 200, h: w[1].h }).map((x) => x.t), ['two', 'three']);
  assert.equal(linesOf(w).length, 2);
  assert.ok(boxOf(w, 5).w > linesOf(w)[0].w);
  assert.equal(boxOf([]), null);
  assert.deepEqual(within(rectOf({ x: 120, y: 90 }, { x: -10, y: 10 }), { width: 100, height: 50 }), { x: 0, y: 10, w: 100, h: 40 });
});

test('looking up: the address holds only the words; a link must be a web address', () => {
  assert.equal(lookUpUrl(' prism & glass \n'), 'https://www.google.com/search?q=prism%20%26%20glass&safe=active');
  for (const [where, udm] of [['pictures', 2], ['videos', 7], ['books', 36]]) assert.ok(lookUpUrl('x', where).endsWith(`&udm=${udm}&safe=active`), where);
  assert.equal(new URL(lookUpUrl('osmosis', 'meaning')).searchParams.get('q'), 'osmosis meaning');
  const into = (w) => { const u = new URL(lookUpUrl(w, 'translate')); assert.equal(u.hostname, 'translate.google.com'); assert.equal(u.searchParams.get('text'), w); return u.searchParams.get('tl'); };
  assert.deepEqual([into('Water boils'), into('पानी उबलता है'), into('3 + 4')], ['hi', 'en', 'hi']);
  assert.doesNotThrow(() => lookUpUrl(`${'a'.repeat(299)}😀 more`), 'a long selection is never cut through a letter');
  assert.deepEqual(wordsToPick(' “Light” bends, (in glass)! — 9.2 '), ['Light', 'bends', 'in', 'glass', '9.2']);
  assert.equal(asLink(' https://example.org/a?b=1 '), 'https://example.org/a?b=1');
  for (const bad of ['javascript:alert(1)', 'see https://example.org', 'https://user:pw@example.org/', 'data:text/html,x', 'https://', '']) assert.equal(asLink(bad), null, bad);
  assert.equal(siteOf('https://www.example.org/x'), 'example.org');
});

test('a quotation keeps its words and its source, and has room for both', () => {
  const c = fitCard({ id: 'q', type: 'card', kind: 'quote', x: 0, y: 0, w: 300, h: 0, text: 'White light contains many wavelengths.', tint: 'white', size: 24, from: 'Physics <textbook>, page 1', url: 'https://example.org/a' });
  assert.deepEqual(cleanBlock(c, 'q'), c);
  assert.ok(cardMinHeight(c) > cardMinHeight({ ...c, from: undefined }));
  assert.match(blockSvg(c), /Physics &lt;textbook&gt;/);
  assert.match(blockText(c), /from: Physics/);
  assert.equal(cleanBlock({ ...c, url: 'javascript:alert(1)' }, 'q').url, undefined);
  assert.equal(cleanBlock({ ...c, url: 'https://a.b/"onx' }, 'q').url, undefined);
  assert.equal(cleanBlock({ ...c, kind: 'note' }, 'q').from, undefined);
  assert.equal(cleanScene(c).url, undefined, 'the address stays with the board');
  assert.equal(cleanScene(c).from, c.from);
});
