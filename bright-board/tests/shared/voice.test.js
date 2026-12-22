import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toLatin, hasDevanagari } from '../../shared/translit.js';
import { applyWords, cleanWords, createSegmenter, downsample, encodeWav, transcriptText } from '../../shared/voice.js';

test('Hindi reads as everyday Hinglish, and everything else is untouched', () => {
  assert.equal(toLatin('प्रकाश मुड़ता है'), 'prakash mudta hai');
  assert.equal(toLatin('मैं नहीं जानता'), 'main nahin janta');
  assert.equal(toLatin('लेंस की फोकस दूरी २० cm है।'), 'lens ki phokas doori 20 cm hai.');
  assert.equal(toLatin('बिजली'), 'bijli');
  assert.equal(toLatin('नमस्ते'), 'namaste');
  assert.equal(toLatin('काम'), 'kaam');
  assert.equal(toLatin('n = 1.5, F = ma'), 'n = 1.5, F = ma');
  assert.ok(hasDevanagari('है') && !hasDevanagari('hai'));
});
test('only the person’s own rules change what was heard, whole words, one pass', () => {
  const w = [{ heard: 'brain ads', write: 'BrainADZ' }, { heard: 'snail', write: 'Snell' }, { heard: 'Snell', write: 'WRONG' }, { heard: '', write: 'Asha' }, { heard: 'x', write: '' }];
  assert.equal(applyWords('Snail works at Brain Ads, not snails.', w), 'Snell works at BrainADZ, not snails.');
  assert.equal(applyWords('राम रामायण', [{ heard: 'राम', write: 'Ram' }]), 'Ram रामायण');
  assert.equal(applyWords('a.b', [{ heard: '.', write: '!' }]), 'a.b');
  assert.equal(cleanWords(w).length, 4);
});
test('speech is cut at pauses, silence is never sent, long speech is split', () => {
  const rate = 16000, pieces = [];
  const seg = createSegmenter((p) => pieces.push(p.length / rate));
  const tone = (s, a) => Float32Array.from({ length: s * rate }, (_, i) => a * Math.sin(i * 0.12));
  const feed = (x) => { for (let i = 0; i < x.length; i += 1024) seg.push(x.slice(i, i + 1024)); };
  feed(tone(3, 0.001)); assert.equal(pieces.length, 0);
  feed(tone(1, 0.2)); feed(tone(1, 0.001));
  assert.equal(pieces.length, 1); assert.ok(pieces[0] > 1 && pieces[0] < 2.1, String(pieces[0]));
  feed(tone(0.09, 0.3)); feed(tone(1, 0.001)); assert.equal(pieces.length, 1, 'a click is not speech');
  feed(tone(13, 0.2)); assert.equal(pieces.length, 2); assert.ok(pieces[1] <= 12.1);
  seg.flush(); assert.equal(pieces.length, 3);
});
test('sound becomes a valid 16 kHz WAV', () => {
  const s = downsample(new Float32Array(48000).fill(0.5), 48000);
  assert.equal(s.length, 16000);
  const w = Buffer.from(encodeWav(s));
  assert.equal(w.toString('latin1', 0, 4) + w.toString('latin1', 8, 12), 'RIFFWAVE');
  assert.equal(w.readUInt32LE(24), 16000); assert.equal(w.length, 44 + 32000);
  assert.equal(w.readInt16LE(44), Math.trunc(0.5 * 0x7fff));
});
test('a transcript has times from the start and says what it is', () => {
  const t = transcriptText({ title: 'Lab', startedAt: '2026-01-01T10:00:00Z', lines: [{ at: '2026-01-01T11:02:03Z', name: 'Tara', text: 'n = 1.5' }] });
  assert.match(t, /\[01:02:03\] Tara: n = 1\.5/); assert.match(t, /Check names, numbers/);
});
