// Streaming to another place. A small stand-in plays the part of YouTube on this computer and
// writes down what it gets; nothing leaves the machine.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync, spawn } from 'node:child_process';
import WebSocket from 'ws';
import { startServer, makeOwner, makeMember } from '../helpers.js';
import { amf, unamf, flvReader, checkStreamUrl, createSender } from '../../server/stream/rtmp.js';

const HAS = /libx264/.test(spawnSync('ffmpeg', ['-hide_banner', '-encoders'], { encoding: 'utf8' }).stdout || '');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bb-stream-'));
const wait = async (f, ms = 15_000) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) throw new Error(`waited too long for ${f}`); await new Promise((r) => { setTimeout(r, 50); }); } };
const freePort = () => new Promise((r) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });

test('the language of commands goes there and back', () => {
  const v = ['connect', 1, { app: 'live2', n: 2.5, ok: true, no: null, in: { a: 'é' } }, null, false];
  assert.deepEqual(unamf(Buffer.concat(v.map(amf))), v);
});
test('FLV is read whole however it is cut', () => {
  const tag = (type, ts, body) => { const h = Buffer.alloc(11), e = Buffer.alloc(4); h[0] = type; h.writeUIntBE(body.length, 1, 3); h.writeUIntBE(ts & 0xffffff, 4, 3); h[7] = ts >>> 24; e.writeUInt32BE(body.length + 11); return Buffer.concat([h, body, e]); };
  const file = Buffer.concat([Buffer.from('FLV\x01\x05\0\0\0\x09\0\0\0\0', 'latin1'), tag(18, 0, Buffer.from('meta')), tag(9, 40, Buffer.alloc(300, 1)), tag(8, 0x1000040, Buffer.from([1, 2]))]);
  for (const step of [1, 7, 1000]) {
    const got = [], read = flvReader((t) => got.push([t.type, t.ts, t.data.length]));
    for (let i = 0; i < file.length; i += step) read(file.subarray(i, i + step));
    assert.deepEqual(got, [[18, 0, 4], [9, 40, 300], [8, 0x1000040, 2]]);
  }
  assert.throws(() => flvReader(() => {})(Buffer.alloc(20)));
});
test('addresses: only RTMP, whole, and never inside this network', () => {
  assert.deepEqual(checkStreamUrl('rtmps://a.rtmps.youtube.com/live2'), { secure: true, host: 'a.rtmps.youtube.com', port: 443, app: 'live2', href: 'rtmps://a.rtmps.youtube.com/live2' });
  assert.equal(checkStreamUrl('rtmp://live.example.org:1936/app/').port, 1936);
  for (const bad of ['https://youtube.com', 'youtube', 'rtmp://live.example.org', 'rtmp://localhost/x', 'rtmp://10.0.0.5/x', 'rtmp://169.254.169.254/x', 'rtmp://[::1]/x', 'rtmp://nas/x', 'rtmp://u:p@example.org/x']) assert.throws(() => checkStreamUrl(bad), undefined, bad);
});

let srv, owner, tara, asha, other;
before(async () => {
  srv = await startServer({ env: { BB_STREAM_PRIVATE: 'true', BB_STREAMS: '1' } });
  ({ c: owner } = await makeOwner(srv, 'st-org', 'owner@st.test', 'Olu'));
  ({ c: tara } = await makeMember(srv, owner, { email: 'tara@st.test', memberId: 'T-1', role: 'teacher', displayName: 'Tara' }));
  ({ c: asha } = await makeMember(srv, owner, { email: 'asha@st.test', memberId: 'S-1', role: 'student', displayName: 'Asha', group: '7A' }));
  ({ c: other } = await makeMember(srv, owner, { email: 'tom@st.test', memberId: 'T-2', role: 'teacher', displayName: 'Tom' }));
});
after(async () => { await srv.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const KEY = 'abcd-SECRET-key-1234';
test('streaming is off until an administrator allows it; keys never come back', async () => {
  assert.equal((await tara.get('/api/streams')).data.allowed, false);
  assert.equal((await tara.post('/api/streams/places', { kind: 'youtube', key: KEY })).data.error, 'policy');
  await owner.put('/api/admin/settings', { streaming: true });
  assert.equal((await asha.get('/api/streams')).status, 403);
  assert.equal((await tara.post('/api/streams/places', { kind: 'youtube', key: 'has space in' })).data.error, 'bad_key');
  assert.equal((await tara.post('/api/streams/places', { kind: 'other', address: 'http://x.org/a', key: KEY })).data.error, 'bad_url');
  const p = (await tara.post('/api/streams/places', { kind: 'youtube', key: KEY })).data.place;
  assert.deepEqual([p.name, p.address, p.secure], ['YouTube', 'rtmps://a.rtmps.youtube.com/live2', true]);
  const seen = JSON.stringify([(await tara.get('/api/streams')).data, (await owner.get('/api/admin/audit')).data, srv.db.prepare('SELECT * FROM stream_places').all()]);
  assert.ok(!seen.includes('SECRET'), 'sealed at rest, absent from answers and the log');
  assert.equal((await other.get('/api/streams')).data.places.length, 0);
  assert.equal((await other.post('/api/streams/start', { placeId: p.id })).status, HAS ? 404 : 503);
  assert.equal((await other.del(`/api/streams/places/${p.id}`)).status, 404);
  assert.equal((await tara.del(`/api/streams/places/${p.id}`)).status, 200);
});

// The browser's part: board pictures and sound as WebM, in pieces.
function sendWebm(ws, seconds) {
  const f = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-re', '-f', 'lavfi', '-i', 'testsrc=size=640x360:rate=15', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000', '-t', String(seconds), '-c:v', 'libvpx', '-deadline', 'realtime', '-cpu-used', '8', '-b:v', '600k', '-c:a', 'libopus', '-cluster_time_limit', '250', '-f', 'webm', 'pipe:1'], { stdio: ['ignore', 'pipe', 'inherit'] });
  f.stdout.on('data', (d) => { if (ws.readyState === 1) ws.send(d); });
  return f;
}
const open = async (c, placeId) => {
  const { ticket } = (await c.post('/api/streams/start', { placeId })).data;
  const ws = new WebSocket(`${srv.base.replace('http', 'ws')}/api/streams/ws?ticket=${ticket}`, { origin: srv.base });
  const said = []; ws.on('message', (m) => said.push(JSON.parse(m))); ws.on('error', () => said.push({ state: 'refused' }));
  await new Promise((r) => { ws.on('open', r); ws.on('close', r); });
  return { ws, said, ticket };
};

test('the board reaches the other side as H.264 and AAC, and stops when told', { skip: !HAS && 'FFmpeg with libx264 is not installed' }, async () => {
  const port = await freePort(), file = path.join(dir, 'got.flv');
  const there = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-listen', '1', '-i', `rtmp://127.0.0.1:${port}/live2/${KEY}`, '-c', 'copy', file], { stdio: 'ignore' });
  const gone = new Promise((r) => { there.on('exit', r); });
  await new Promise((r) => { setTimeout(r, 700); });
  const p = (await tara.post('/api/streams/places', { kind: 'other', name: 'Stand-in', address: `rtmp://127.0.0.1:${port}/live2`, key: KEY })).data.place;
  const { ws, said, ticket } = await open(tara, p.id);
  // One ticket opens one stream, and this server is set to one stream at a time.
  const again = new WebSocket(`${srv.base.replace('http', 'ws')}/api/streams/ws?ticket=${ticket}`, { origin: srv.base });
  await new Promise((r) => { again.on('error', r); again.on('open', () => r(assert.fail('a used ticket'))); });
  assert.equal((await tara.post('/api/streams/start', { placeId: p.id })).data.error, 'already');
  const p2 = (await other.post('/api/streams/places', { kind: 'other', address: 'rtmp://127.0.0.1:1/x', key: KEY })).data.place;
  assert.equal((await other.post('/api/streams/start', { placeId: p2.id })).data.error, 'busy');
  sendWebm(ws, 6);
  await wait(() => said.some((m) => m.state === 'live'));
  assert.ok(!spawnSync('ps', ['axww', '-o', 'args'], { encoding: 'utf8' }).stdout.split('\n').some((l) => /^\S*ffmpeg /.test(l) && l.includes(KEY) && l.includes('libx264')), 'the key is not in the sender’s command line');
  await new Promise((r) => { setTimeout(r, 5500); });
  ws.send('stop');
  await wait(() => said.some((m) => m.state === 'ended'));
  const kill = setTimeout(() => there.kill('SIGINT'), 2500); await gone; clearTimeout(kill);
  const info = JSON.parse(spawnSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file], { encoding: 'utf8' }).stdout);
  assert.deepEqual(info.streams.map((s) => s.codec_name).sort(), ['aac', 'h264']);
  const v = info.streams.find((s) => s.codec_name === 'h264');
  assert.deepEqual([v.width, v.height, v.pix_fmt], [640, 360, 'yuv420p']);
  assert.ok(Number(info.format.duration) > 3, `${info.format.duration} s arrived`);
  assert.equal(srv.app.locals.streams.running(), 0);
  assert.ok((await tara.get('/api/streams')).data.places[0].usedAt);
});

test('a wrong key or address is said plainly and is not tried for ever', async () => {
  const says = [];
  const s = createSender({ url: `rtmp://127.0.0.1:${await freePort()}/live2`, key: KEY, allowPrivate: true, tries: 2, pause: () => 20, say: (m) => says.push(m) });
  await wait(() => says.some((m) => m.state === 'failed'));
  assert.match(says.at(-1).message, /could not be reached/); s.stop();
  assert.throws(() => createSender({ url: 'rtmp://127.0.0.1/live2', key: KEY, say() {} }));
  assert.ok(!JSON.stringify(says).includes(KEY));
});

test('turning streaming off, or a page of another site, gets no stream', { skip: !HAS && 'FFmpeg with libx264 is not installed' }, async () => {
  const p = (await tara.get('/api/streams')).data.places[0];
  const { ticket } = (await tara.post('/api/streams/start', { placeId: p.id })).data;
  const bad = new WebSocket(`${srv.base.replace('http', 'ws')}/api/streams/ws?ticket=${ticket}`, { origin: 'https://evil.example' });
  assert.match(await new Promise((r) => { bad.on('error', (e) => r(e.message)); bad.on('open', () => r('opened')); }), /401/);
  await owner.put('/api/admin/settings', { streaming: false });
  assert.equal((await tara.post('/api/streams/start', { placeId: p.id })).data.error, 'policy');
});
