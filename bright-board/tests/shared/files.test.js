import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate';
import { readPptx } from '../../shared/pptx.js';
import { readDxf, aci, drawingText } from '../../shared/dxf.js';
import { cleanExtra } from '../../shared/pane-extra.js';
import { writePackage, readPackage, sha256 } from '../../shared/package.js';
import { newBoard, layerOf } from '../../shared/board-model.js';

const file = (p) => new Uint8Array(fs.readFileSync(new URL(`../../${p}`, import.meta.url)));
const deck = file('samples/Refraction slides.pptx'); // written by python-pptx
const plan = file('samples/Shop floor.dxf'); // written by ezdxf

test('a real deck: order, inherited text, notes, table, chart, picture and escaped text', () => {
  const seen = [];
  const d = readPptx(deck, { imageUrl: (b, mime) => { seen.push([mime, b.length]); return 'blob:test'; } });
  assert.equal(d.slides.length, 4);
  assert.deepEqual([Math.round(d.width), Math.round(d.height)], [1280, 720]);
  assert.deepEqual(d.slides.map((s) => s.title), ['Refraction of light', 'What happens at the surface', 'Shapes and a picture', 'Table and chart']);
  assert.equal(d.slides[0].notes, 'Ask who has seen a bent straw in water.');
  assert.ok(d.slides[0].html.includes('Class 10 physics &lt;b&gt;&amp;') && !/<b>|<script/.test(d.slides[0].html));
  assert.match(d.slides[0].html, /color:#8[89a]8[89a]8[89a]/, 'the subtitle keeps its tinted grey from the master');
  assert.match(d.slides[1].text, /प्रकाश का अपवर्तन \(Hindi\)/);
  assert.match(d.slides[1].html, /font-size:26\.67px;color:#C92026/);
  assert.match(d.slides[2].html, /src="blob:test"/);
  assert.equal(seen[0][0], 'image/png');
  assert.match(d.slides[2].html, /rotate\(15deg\)/);
  assert.match(d.slides[3].text, /Glass\n1\.52\n197 000 km\/s/);
  assert.match(d.slides[3].text, /Chart Index: Air 1, Water 1\.33, Glass 1\.52/);
  assert.ok(d.warnings.some((w) => /chart is redrawn/.test(w)));
});

test('hostile and damaged decks: markup, colours, fonts and outside links do nothing', () => {
  const f = unzipSync(deck);
  const p = 'ppt/slides/slide1.xml';
  f[p] = strToU8(strFromU8(f[p]).replace('Refraction of light', '&lt;img src=x onerror=alert(1)&gt;').replace('<a:r>', '<a:r><a:rPr sz="4400"><a:solidFill><a:srgbClr val="red;background:url(//evil)"/></a:solidFill><a:latin typeface="x\';background:url(//evil)"/></a:rPr>'));
  const r = 'ppt/slides/_rels/slide3.xml.rels';
  f[r] = strToU8(strFromU8(f[r]).replace(/Target="[^"]*image[^"]*"/, 'Target="https://evil.example/x.png" TargetMode="External"'));
  const d = readPptx(zipSync(f), { imageUrl: () => 'blob:x' });
  assert.ok(!d.slides.some((s) => /evil|<img src=x/.test(s.html)));
  assert.ok(d.warnings.some((w) => /picture is in a format|pictures are in formats/.test(w)));
  assert.throws(() => readPptx(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0])), /password-protected or in the old/);
  assert.throws(() => readPptx(zipSync({ 'a.txt': strToU8('hi') })), /not a PowerPoint deck/);
});

test('a real DXF: units, layers, lengths, curves, blocks and text', () => {
  const d = readDxf(plan);
  assert.equal(d.unit.name, 'mm');
  const L = Object.fromEntries(d.layers.map((l) => [l.name, l]));
  assert.equal(L.HIDDEN.on, false);
  assert.deepEqual([L.WALLS.color, L.DOORS.color], [aci(7), aci(1)]);
  for (const c of [[0, 0], [8000, 0], [8000, -5000], [0, -5000]]) assert.ok(d.snaps.some(([x, y]) => Math.hypot(x - c[0], y - c[1]) < 1e-6), `corner ${c}`);
  // The door arc: centre 5000,1000 radius 900, from 0° to 90°. (y points down here)
  const arc = L.DOORS.paths[0].d.split('M').find((s) => s.split('L').length > 10).split('L').map((s) => s.trim().split(' ').map(Number));
  for (const [x, y] of arc) assert.ok(Math.abs(Math.hypot(x - 5000, y + 1000) - 900) < 0.01 && x >= 4999.99 && y <= -999.99);
  // Three chairs: one block, each 20% larger and turned 30° further.
  const xs = L.FURNITURE.paths[0].d.split('M').filter((s) => s.split('L').length > 60).slice(0, 3).map((s) => s.replace('Z', '').split('L').map((q) => Number(q.trim().split(' ')[0]))).map((v) => Math.max(...v) - Math.min(...v));
  assert.deepEqual(xs.map((v) => Math.round(v)), [500, 600, 700]);
  assert.match(drawingText(d), /Showroom/);
  assert.match(drawingText(d), /back Ø 40/);
  assert.match(drawingText(d), /8000/, 'the dimension shows its value');
  assert.ok(d.warnings.some((w) => /1 hatch/.test(w)));
});

test('DXF limits: DWG and binary files, junk and endless blocks are refused', () => {
  const enc = (s) => new TextEncoder().encode(s);
  assert.throws(() => readDxf(enc('AC1032 and binary data')), /DWG file/);
  assert.throws(() => readDxf(enc('AutoCAD Binary DXF\r\n\x1a\0')), /binary DXF/);
  assert.throws(() => readDxf(enc('hello')), /not a DXF/);
  const loop = '0\nSECTION\n2\nBLOCKS\n0\nBLOCK\n2\nA\n0\nINSERT\n2\nA\n0\nINSERT\n2\nA\n0\nLINE\n10\n0\n20\n0\n11\n1\n21\n1\n0\nENDBLK\n0\nENDSEC\n0\nSECTION\n2\nENTITIES\n0\nINSERT\n2\nA\n0\nENDSEC\n0\nEOF\n';
  const d = readDxf(enc(loop));
  assert.ok(d.layers[0].paths[0].d.length < 20000, 'a block inside itself stops');
});

test('slides, drawings and built-in models travel in a board file, with only checked settings', async () => {
  const b = newBoard();
  const hash = await sha256(plan);
  b.panes.push({ id: 'd1', type: 'drawing', title: 'Plan', source: { hash, name: 'Shop floor.dxf', mime: 'image/vnd.dxf', size: plan.length }, page: 0, annotations: {}, hidden: ['TEXT'], scale: { k: 2, unit: 'cm' } });
  layerOf(b.panes[1], 0).push({ id: 'n', type: 'text', x: 1, y: 2, text: 'Check this wall', size: 20, color: '#C92026', font: 'sans' });
  b.panes.push({ id: 'm1', type: 'model', title: 'Human eye', builtin: 'eye', pins: [{ id: 'p', x: 1, y: 2, z: 3, text: 'here' }], evil: '<x>' });
  b.layout.order.push('d1', 'm1');
  const { board } = await readPackage(await writePackage(b, { media: new Map([[hash, { bytes: plan, mime: 'image/vnd.dxf', name: 'Shop floor.dxf' }]]) }));
  const [, d, m] = board.panes;
  assert.deepEqual([d.type, d.hidden, d.scale, d.annotations[0][0].text], ['drawing', ['TEXT'], { k: 2, unit: 'cm' }, 'Check this wall']);
  assert.deepEqual(m, { id: 'm1', title: 'Human eye', type: 'model', builtin: 'eye', pins: [{ id: 'p', x: 1, y: 2, z: 3, text: 'here' }] });
  assert.deepEqual(cleanExtra({ builtin: '../x', sim: 'A b', scale: { k: -1, unit: 'm' }, pins: [{ x: 1 }], params: { f: 2, __proto__x: 1, constructor: 2, s: 'x'.repeat(50) } }), { params: { f: 2 } });
});
