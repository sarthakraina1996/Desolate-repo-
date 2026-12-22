// The organisation speech server adapter, against a fake server.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, makeOwner } from '../helpers.js';

const wav = (n = 1600) => { const b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0, 'latin1'); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8, 'latin1'); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(16000, 24); b.writeUInt32LE(32000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36, 'latin1'); b.writeUInt32LE(n * 2, 40); return b; };
const send = (c, body, q = '?lang=hi-IN', headers = {}) => c.post(`/api/voice/transcribe${q}`, new Uint8Array(body), { headers: { 'content-type': 'audio/wav', ...headers } });

test('speech goes to the organisation server and only the text comes back', async () => {
  const calls = [];
  const fetchImpl = async (url, o) => { calls.push({ url, o, f: Object.fromEntries(o.body) }); return Response.json({ text: ' प्रकाश मुड़ता है ' }); };
  const srv = await startServer({ env: { BB_SPEECH_URL: 'http://127.0.0.1:9001/v1', BB_SPEECH_KEY: 'sk-test' } }, { fetchImpl });
  const { c } = await makeOwner(srv, 'speech-one', 'o@sp.test', 'Olu');
  assert.deepEqual((await c.get('/api/voice/status')).data, { voice: true, browserCloud: false, server: { locality: 'device', label: 'On this Bright Board server' } });
  const r = await send(c, wav(), '?lang=hi-IN', { 'x-words': encodeURIComponent('Snell, BrainADZ') });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.text, 'प्रकाश मुड़ता है');
  assert.equal(calls[0].url, 'http://127.0.0.1:9001/v1/audio/transcriptions');
  assert.equal(calls[0].f.language, 'hi');
  assert.equal(calls[0].f.prompt, 'Snell, BrainADZ');
  assert.equal(calls[0].o.headers.authorization, 'Bearer sk-test');
  assert.equal((await send(c, Buffer.from('not audio at all, just some text that is longer than a header'))).data.error, 'bad_audio');
  assert.ok(!JSON.stringify((await c.get('/api/voice/status')).data).includes('sk-test'));
  await c.put('/api/admin/settings', { voice: false });
  assert.equal((await send(c, wav())).status, 403);
  await srv.close();
});

test('a public speech server is refused unless allowed; none is a plain answer', async () => {
  let called = 0;
  const srv = await startServer({ env: { BB_SPEECH_URL: 'http://8.8.8.8/v1' } }, { fetchImpl: async () => { called++; return Response.json({ text: 'x' }); } });
  const { c } = await makeOwner(srv, 'speech-two', 'o@sp2.test', 'Olu');
  assert.equal((await c.get('/api/voice/status')).data.server, null);
  assert.equal((await send(c, wav())).data.error, 'blocked');
  assert.equal(called, 0);
  await srv.close();
  const none = await startServer();
  const { c: d } = await makeOwner(none, 'speech-three', 'o@sp3.test', 'Olu');
  assert.equal((await send(d, wav())).data.error, 'no_speech_server');
  await none.close();
});
