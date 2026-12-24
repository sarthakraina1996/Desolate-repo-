// Sends one live stream to a place on the internet that takes RTMP or RTMPS, such as YouTube.
// The video arrives already made, as FLV from FFmpeg. Speaking RTMP here, and not in FFmpeg, keeps
// the stream key out of the list of running programs and out of FFmpeg's own messages, lets the
// address be checked at the moment of connecting, and lets a dropped line be picked up again.
import net from 'node:net';
import tls from 'node:tls';
import dns from 'node:dns';
import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import { isPrivateAddress } from '../net-guard.js';

const plain = (message, code) => Object.assign(new Error(message), { code, plain: true });

// ---------- the address ----------
export function checkStreamUrl(value, { allowPrivate = false } = {}) {
  let u; try { u = new URL(String(value || '').trim()); } catch { throw plain('Copy the whole server address. It starts with rtmps:// or rtmp://', 'bad_url'); }
  if (!['rtmp:', 'rtmps:'].includes(u.protocol)) throw plain('The server address starts with rtmps:// or rtmp://', 'bad_url');
  const host = u.hostname.replace(/^\[|\]$/g, '');
  const app = decodeURIComponent(u.pathname.replace(/^\/+|\/+$/g, ''));
  if (!host || !app) throw plain('The address is not complete. It ends in a word such as live2 or app.', 'bad_url');
  if (u.username || u.password) throw plain('Leave names and passwords out of the address.', 'bad_url');
  const local = net.isIP(host) ? isPrivateAddress(host) : /(^|\.)(localhost|local|internal|lan|home|arpa)$/i.test(host) || !host.includes('.');
  if (local && !allowPrivate) throw plain('That address is inside a private network, which this server does not allow.', 'bad_url');
  const secure = u.protocol === 'rtmps:';
  return { secure, host, port: Number(u.port) || (secure ? 443 : 1935), app: app + u.search, href: `${u.protocol}//${u.host}/${app}` };
}

// ---------- AMF0, the little language of its commands ----------
const str = (s) => { const b = Buffer.from(s); const h = Buffer.alloc(2); h.writeUInt16BE(b.length); return Buffer.concat([h, b]); };
export function amf(v) {
  if (typeof v === 'number') { const b = Buffer.alloc(9); b.writeDoubleBE(v, 1); return b; }
  if (typeof v === 'boolean') return Buffer.from([1, v ? 1 : 0]);
  if (typeof v === 'string') return Buffer.concat([Buffer.from([2]), str(v)]);
  if (v === null || v === undefined) return Buffer.from([5]);
  return Buffer.concat([Buffer.from([3]), ...Object.entries(v).flatMap(([k, x]) => [str(k), amf(x)]), Buffer.from([0, 0, 9])]);
}
export function unamf(b) {
  let i = 0;
  const text = (n) => { const s = b.toString('utf8', i, i + n); i += n; return s; };
  const key = () => { const n = b.readUInt16BE(i); i += 2; return text(n); };
  const obj = () => { const o = {}; for (;;) { const k = key(); if (!k && b[i] === 9) { i += 1; return o; } o[k] = one(); } };
  function one() {
    const t = b[i]; i += 1;
    if (t === 0) { const v = b.readDoubleBE(i); i += 8; return v; }
    if (t === 1) { i += 1; return b[i - 1] !== 0; }
    if (t === 2) return key();
    if (t === 3) return obj();
    if (t === 5 || t === 6) return null;
    if (t === 8) { i += 4; return obj(); }
    if (t === 10) { const n = b.readUInt32BE(i); i += 4; return Array.from({ length: Math.min(n, 1000) }, one); }
    if (t === 11) { const v = b.readDoubleBE(i); i += 10; return v; }
    if (t === 12) { const n = b.readUInt32BE(i); i += 4; return text(n); }
    throw new Error('unknown value');
  }
  const out = []; while (i < b.length) out.push(one());
  return out;
}

// ---------- FLV, as FFmpeg writes it ----------
// Calls tag({ type, ts, data }) for each piece: 8 sound, 9 picture, 18 what the stream is.
export function flvReader(tag) {
  let buf = Buffer.alloc(0), started = false;
  return (chunk) => {
    buf = buf.length ? Buffer.concat([buf, chunk]) : chunk;
    if (!started) {
      if (buf.length < 13) return;
      if (buf.toString('latin1', 0, 3) !== 'FLV') throw new Error('not FLV');
      buf = buf.subarray(buf.readUInt32BE(5) + 4); started = true;
    }
    while (buf.length >= 11) {
      const size = buf.readUIntBE(1, 3);
      if (buf.length < 15 + size) return;
      tag({ type: buf[0] & 0x1f, ts: buf.readUIntBE(4, 3) | (buf[7] << 24), data: Buffer.from(buf.subarray(11, 11 + size)) });
      buf = buf.subarray(15 + size);
    }
  };
}
const isKey = (t) => t.type === 9 && t.data[0] >> 4 === 1;
const isHeader = (t) => (t.type === 9 && (t.data[0] & 15) === 7 && t.data[1] === 0) || (t.type === 8 && t.data[0] >> 4 === 10 && t.data[1] === 0);

// ---------- one connection ----------
const OUT = 60_000; // the largest piece sent in one go
function connect(place, key, { allowPrivate, timeoutMs = 15_000, ca } = {}) {
  const ev = new EventEmitter();
  const lookup = (host, o, cb) => dns.lookup(host, { ...o, all: true }, (err, list) => {
    if (err) return cb(err);
    if (!allowPrivate && list.some((a) => isPrivateAddress(a.address))) return cb(plain('That address is inside a private network, which this server does not allow.', 'bad_url'));
    return o.all ? cb(null, list) : cb(null, list[0].address, list[0].family);
  });
  const to = { host: place.host, port: place.port, lookup };
  const sock = place.secure ? tls.connect({ ...to, ca, minVersion: 'TLSv1.2', ...(net.isIP(place.host) ? {} : { servername: place.host }) }) : net.connect(to);
  sock.setNoDelay(true);
  let ready = false, over = false, inBuf = Buffer.alloc(0), stage = 0, inSize = 128, streamId = 1, got = 0, acked = 0, window = 2_500_000;
  const last = new Map();
  const end = (err) => { if (over) return; over = true; clearTimeout(timer); sock.destroy(); ev.emit('end', err); };
  const timer = setTimeout(() => end(plain('The other side did not answer.', 'timeout')), timeoutMs);

  function message(cs, type, id, ts, body) {
    const head = Buffer.alloc(12), far = ts >= 0xffffff, ext = Buffer.alloc(far ? 4 : 0);
    head[0] = cs; head.writeUIntBE(far ? 0xffffff : ts, 1, 3); head.writeUIntBE(body.length, 4, 3); head[7] = type; head.writeUInt32LE(id, 8);
    if (far) ext.writeUInt32BE(ts >>> 0);
    const parts = [head, ext];
    for (let i = 0; i < body.length || i === 0; i += OUT) { if (i) parts.push(Buffer.from([0xc0 | cs]), ext); parts.push(body.subarray(i, i + OUT)); }
    return sock.write(Buffer.concat(parts));
  }
  const u32 = (...n) => { const b = Buffer.alloc(4 * n.length); n.forEach((v, i) => b.writeUInt32BE(v >>> 0, i * 4)); return b; };
  const call = (id, ...args) => message(3, 20, id, 0, Buffer.concat(args.map(amf)));

  function hear({ type, body }) {
    if (type === 1) inSize = Math.max(1, body.readUInt32BE(0) & 0x7fffffff);
    else if (type === 5) window = body.readUInt32BE(0) || window;
    else if (type === 4 && body.readUInt16BE(0) === 6) message(2, 4, 0, 0, Buffer.concat([Buffer.from([0, 7]), body.subarray(2, 6)]));
    else if (type === 20 || type === 17) {
      const [name, n, , info] = unamf(type === 17 ? body.subarray(1) : body);
      if (name === '_error') end(plain('The other side refused the connection. Check the server address.', 'refused'));
      else if (name === '_result' && n === 1) { call(0, 'releaseStream', 2, null, key); call(0, 'FCPublish', 3, null, key); call(0, 'createStream', 4, null); }
      else if (name === '_result' && n === 4) { streamId = Number(info) || 1; message(4, 20, streamId, 0, Buffer.concat(['publish', 5, null, key, 'live'].map(amf))); }
      else if (name === 'onStatus') {
        if (info?.level === 'error') end(plain('The other side did not accept the stream key. Copy it again from there.', 'bad_key'));
        else if (info?.code === 'NetStream.Publish.Start' && !ready) { ready = true; clearTimeout(timer); ev.emit('ready'); }
        else if (/Unpublish|Closed/.test(info?.code || '')) end(plain('The other side ended the stream.', 'ended'));
      }
    }
  }
  // Pieces of several messages may be mixed; each has its own number.
  function read() {
    for (;;) {
      if (!inBuf.length) return;
      let i = 1; const fmt = inBuf[0] >> 6; let cs = inBuf[0] & 63;
      if (cs === 0) { if (inBuf.length < 2) return; cs = 64 + inBuf[1]; i = 2; } else if (cs === 1) { if (inBuf.length < 3) return; cs = 64 + inBuf[1] + inBuf[2] * 256; i = 3; }
      const n = [11, 7, 3, 0][fmt], was = last.get(cs) || { size: 0, type: 0, far: false, parts: [], have: 0 };
      if (inBuf.length < i + n) return;
      let { size, type, far } = was;
      if (n >= 3) far = inBuf.readUIntBE(i, 3) === 0xffffff;
      if (n >= 7) { size = inBuf.readUIntBE(i + 3, 3); type = inBuf[i + 6]; }
      i += n + (far ? 4 : 0);
      const take = Math.min(inSize, size - was.have);
      if (inBuf.length < i + take) return;
      const m = { size, type, far, parts: [...was.parts, inBuf.subarray(i, i + take)], have: was.have + take };
      inBuf = inBuf.subarray(i + take);
      if (m.have >= size) { last.set(cs, { size, type, far, parts: [], have: 0 }); hear({ type, body: Buffer.concat(m.parts) }); if (over) return; } else last.set(cs, m);
    }
  }
  sock.on(place.secure ? 'secureConnect' : 'connect', () => {
    const c1 = crypto.randomBytes(1536); c1.fill(0, 0, 8);
    sock.write(Buffer.concat([Buffer.from([3]), c1]));
  });
  sock.on('data', (d) => {
    try {
      got += d.length; inBuf = Buffer.concat([inBuf, d]);
      if (stage === 0) {
        if (inBuf.length < 1 + 1536 * 2) return;
        if (inBuf[0] !== 3) return end(plain('That address is not a place to stream to.', 'refused'));
        sock.write(inBuf.subarray(1, 1537)); inBuf = inBuf.subarray(1 + 1536 * 2); stage = 1;
        message(2, 1, 0, 0, u32(OUT));
        const scheme = place.secure ? 'rtmps' : 'rtmp', port = place.port === (place.secure ? 443 : 1935) ? '' : `:${place.port}`;
        call(0, 'connect', 1, { app: place.app, type: 'nonprivate', flashVer: 'FMLE/3.0 (compatible; Bright Board)', tcUrl: `${scheme}://${place.host}${port}/${place.app}` });
      }
      read();
      if (got - acked >= window / 2) { acked = got; message(2, 3, 0, 0, u32(got)); }
    } catch { end(plain('The other side answered in a way that was not understood.', 'refused')); }
  });
  sock.on('error', (e) => end(e.plain ? e : plain(/CERT|SSL|TLS|ALT_NAME|SELF_SIGNED/i.test(`${e.code} ${e.message}`) ? 'The other side could not prove who it is, so nothing was sent.' : ready ? 'The line to the other side dropped.' : 'The other side could not be reached. Check the address and the internet.', e.code === 'ENOTFOUND' ? 'not_found' : 'line')));
  sock.on('close', () => end(plain(ready ? 'The line to the other side dropped.' : 'The other side closed the connection. Check the stream key.', ready ? 'line' : 'bad_key')));
  return Object.assign(ev, {
    tag: (t, ts) => message(t.type === 9 ? 6 : 4, t.type, streamId, ts, t.type === 18 ? Buffer.concat([amf('@setDataFrame'), t.data]) : t.data),
    waiting: () => sock.writableLength,
    finish() { if (ready && !over) { call(0, 'FCUnpublish', 6, null, key); call(0, 'deleteStream', 7, null, streamId); over = true; clearTimeout(timer); sock.end(); setTimeout(() => sock.destroy(), 2000).unref(); } else end(null); },
  });
}

// ---------- the stream, over as many connections as it takes ----------
// say({ state: 'connecting' | 'live' | 'reconnecting' | 'failed', message, slow })
const MAX_WAIT = 6_000_000; // more than this unsent means the line is too slow: skip to the next whole picture
export function createSender({ url, key, say, allowPrivate, ca, tries = 8, pause = (n) => Math.min(15_000, 1000 * 2 ** n) }) {
  const place = checkStreamUrl(url, { allowPrivate });
  let c = null, live = false, ever = false, over = false, n = 0, skipping = true, slow = false, timer = null, first = 0, sent = 0;
  const heads = new Map();
  function dial() {
    if (over) return;
    c = connect(place, key, { allowPrivate, ca });
    c.on('ready', () => {
      live = true; ever = true; n = 0; skipping = true; first = null;
      for (const t of [18, 9, 8]) if (heads.has(t)) c.tag(heads.get(t), 0);
      say({ state: 'live' });
    });
    c.on('end', (err) => {
      live = false; c = null;
      if (over || !err) return;
      // A wrong key or address will not get better; a dropped line may.
      if ((!ever && ['bad_key', 'refused', 'bad_url', 'not_found'].includes(err.code)) || n >= tries) { over = true; say({ state: 'failed', message: err.message }); return; }
      say({ state: ever ? 'reconnecting' : 'connecting', message: err.message });
      timer = setTimeout(dial, pause(n)); n += 1;
    });
  }
  say({ state: 'connecting' });
  dial();
  return {
    tag(t) {
      if (t.type === 18 || isHeader(t)) { heads.set(t.type, t); if (live) c.tag(t, 0); return; }
      if (!live) return;
      if (c.waiting() > MAX_WAIT) { skipping = true; if (!slow) { slow = true; say({ state: 'live', slow: true, message: 'The internet here is slow, so parts of the stream are skipped.' }); } return; }
      if (skipping) { if (!isKey(t)) return; skipping = false; if (first === null) first = t.ts; if (slow) { slow = false; say({ state: 'live' }); } }
      sent += t.data.length;
      c.tag(t, Math.max(0, t.ts - first));
    },
    get sent() { return sent; },
    stop() { over = true; clearTimeout(timer); c?.finish(); },
  };
}
