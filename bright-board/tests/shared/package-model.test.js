import { test } from 'node:test';
import assert from 'node:assert/strict';
import { zipSync, unzipSync, strToU8 } from 'fflate';
import { writePackage, readPackage, sha256, PackageError } from '../../shared/package.js';
import { newBoard, applyOp, inverse, newPage, cleanObject, transformObject, objectBounds } from '../../shared/board-model.js';

const stroke = (id, x = 10) => ({ id, type: 'stroke', tool: 'pen', color: '#223F86', width: 4, opacity: 1, points: [[x, 10, 0.5, 0], [x + 50, 60, 0.7, 16]] });

async function sampleBoard() {
  const b = newBoard({ title: 'Dispersion of light', owner: 'u1' });
  const pane = b.panes[0];
  pane.pages[0].objects.push(stroke('s1'), { id: 'sh1', type: 'shape', color: '#C92026', width: 4, shape: { kind: 'polygon', points: [[0, 0], [100, 0], [50, 80]] }, raw: stroke('raw1') });
  pane.pages.push(newPage('ruled'));
  const pdfBytes = strToU8('%PDF-1.4 fake but hashed');
  const hash = await sha256(pdfBytes);
  b.panes.push({ id: 'pane_pdf', type: 'pdf', title: 'Physics textbook.pdf', source: { hash, name: 'Physics textbook.pdf', mime: 'application/pdf', size: pdfBytes.length }, page: 1, pageCount: 3, annotations: { 1: [stroke('a1', 200)] } });
  b.layout.kind = 'two';
  return { b, media: new Map([[hash, { bytes: pdfBytes, mime: 'application/pdf', name: 'Physics textbook.pdf' }]]) };
}

test('package round-trip keeps pages, original + corrected strokes, media and annotations', async () => {
  const { b, media } = await sampleBoard();
  const bytes = await writePackage(b, { media, thumbnails: { board: new Uint8Array([137, 80, 78, 71]) } });
  const r = await readPackage(bytes);
  assert.equal(r.board.title, 'Dispersion of light');
  assert.equal(r.board.layout.kind, 'two');
  assert.deepEqual(r.board.layout.order, b.layout.order.concat('pane_pdf').filter((id, i, a) => a.indexOf(id) === i));
  assert.equal(r.board.panes[0].pages.length, 2);
  assert.equal(r.board.panes[0].pages[1].background, 'ruled');
  const sh = r.board.panes[0].pages[0].objects.find((o) => o.id === 'sh1');
  assert.equal(sh.raw.id, 'raw1', 'original stroke kept with the corrected shape');
  assert.equal(r.board.panes[1].annotations[1][0].id, 'a1');
  assert.equal(r.media.size, 1);
  assert.ok(r.thumbnails.board);
  const manifest = JSON.parse(new TextDecoder().decode(unzipSync(bytes)['manifest.json']));
  assert.equal(manifest.format, 'brightboard');
  assert.equal(manifest.version, 1);
  assert.ok(!JSON.stringify(manifest).match(/token|password|secret/i), 'no credentials in packages');
});

test('import rejects path traversal, tampering, unlisted files and newer versions', async () => {
  const { b, media } = await sampleBoard();
  const good = unzipSync(await writePackage(b, { media }));
  const rezip = (files) => zipSync(files);

  await assert.rejects(readPackage(rezip({ ...good, '../evil.sh': strToU8('rm -rf') })), /Unexpected item/);
  await assert.rejects(readPackage(rezip({ ...good, 'panes/x/page-1.json': strToU8('{}') })), /Unlisted item/);
  const tampered = { ...good };
  const page = Object.keys(good).find((p) => p.startsWith('panes/') && p.includes('page-1'));
  tampered[page] = strToU8('{"objects":[]}');
  await assert.rejects(readPackage(rezip(tampered)), /checksum/);
  const newer = { ...good, 'manifest.json': strToU8(JSON.stringify({ ...JSON.parse(new TextDecoder().decode(good['manifest.json'])), version: 99 })) };
  await assert.rejects(readPackage(rezip(newer)), /newer Bright Board/);
  await assert.rejects(readPackage(new Uint8Array([1, 2, 3])), PackageError);
  await assert.rejects(readPackage(strToU8('PK\x03\x04 truncated garbage that is long enough')), /damaged/);
});

test('import sanitises objects: bad numbers, colours and unknown types are dropped', () => {
  assert.equal(cleanObject({ type: 'script', src: 'x' }), null);
  assert.equal(cleanObject({ type: 'stroke', points: [[NaN, 1]] }), null);
  const s = cleanObject({ type: 'stroke', id: '../../x', color: 'javascript:alert(1)', points: [[1, 2, 5, -1]], width: 9999 });
  assert.notEqual(s.id, '../../x');
  assert.equal(s.color, '#223F86');
  assert.equal(s.width, 4);
  assert.deepEqual(s.points[0].slice(0, 2), [1, 2]);
  assert.equal(cleanObject({ type: 'text', x: 1, y: 2, text: 'a'.repeat(9000) }).text.length, 5000);
});

test('operations and their inverses: undo restores exactly, including erasing', () => {
  const b = newBoard({ owner: 'u' });
  const pane = b.panes[0].id;
  const snapshot = () => JSON.stringify(b.panes[0].pages);
  const ops = [
    { kind: 'add', pane, page: 0, objects: [stroke('a'), stroke('b', 100), stroke('c', 200)] },
    { kind: 'remove', pane, page: 0, ids: ['b'] },
    { kind: 'replace', pane, page: 0, remove: ['a'], add: [{ id: 'sh', type: 'shape', color: '#223F86', width: 4, shape: { kind: 'line', x1: 0, y1: 0, x2: 9, y2: 9 }, raw: stroke('a') }] },
    { kind: 'page.add', pane, index: 1, page: newPage('squared') },
    { kind: 'page.background', pane, index: 0, before: 'plain', after: 'ruled' },
  ];
  const history = [];
  for (const op of ops) {
    const before = snapshot();
    const inv = inverse(b, op);
    applyOp(b, op);
    history.push({ inv, before });
  }
  for (const { inv, before } of history.reverse()) {
    applyOp(b, inv);
    assert.equal(snapshot(), before);
  }
});

test('transform moves and scales objects with their original stroke', () => {
  const o = { id: 's', type: 'shape', color: '#223F86', width: 4, shape: { kind: 'rect', cx: 50, cy: 50, w: 100, h: 40, rotation: 0 }, raw: stroke('r') };
  const t = transformObject(o, { dx: 10, dy: 5 });
  assert.equal(t.shape.cx, 60);
  assert.equal(t.raw.points[0][0], 20);
  const sc = transformObject(o, { sx: 2, sy: 2, ox: 0, oy: 0 });
  assert.equal(sc.shape.w, 200);
  assert.ok(objectBounds(stroke('x')).w > 50);
});
