// Going live somewhere else: YouTube, or any other place that takes RTMP. The host's browser puts
// the picture together (the board, and their own voice and camera if they are on) and sends it here;
// FFmpeg turns it into the form such places take; stream/rtmp.js passes it on.
//
// Off until an administrator allows it, because a stream can be public. The other place decides who
// can watch. The stream key is sealed at rest, never sent back to a browser and never logged.
import { spawn, spawnSync } from 'node:child_process';
import { WebSocketServer } from 'ws';
import { randomId, randomToken, seal, unseal } from '../security.js';
import { AppError } from './accounts.js';
import { now } from '../db.js';
import { can } from '../../shared/roles.js';
import { checkStreamUrl, createSender, flvReader } from '../stream/rtmp.js';

const fail = (status, code, message) => { throw new AppError(status, code, message); };
const clean = (s, max) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max);
export const YOUTUBE = 'rtmps://a.rtmps.youtube.com/live2';
const MAX_PLACES = 10, TICKET_MS = 30_000, BEHIND = 24 * 1024 * 1024;

export const encoderArgs = (kbps = 2500) => [
  '-hide_banner', '-loglevel', 'error', '-nostdin',
  '-probesize', '500000', '-analyzeduration', '1000000', '-f', 'matroska', '-i', 'pipe:0',
  '-map', '0:v:0', '-map', '0:a:0',
  '-c:v', 'libx264', '-preset', 'veryfast', '-tune', 'zerolatency', '-pix_fmt', 'yuv420p', '-r', '30', '-g', '60', '-keyint_min', '60', '-sc_threshold', '0',
  '-b:v', `${kbps}k`, '-maxrate', `${kbps}k`, '-bufsize', `${kbps * 2}k`,
  '-c:a', 'aac', '-b:a', '128k', '-ar', '44100', '-ac', '2', '-af', 'aresample=async=1000',
  '-f', 'flv', '-flvflags', 'no_duration_filesize', '-flush_packets', '1', 'pipe:1',
];

export function createStreams({ db, config, accounts, live }) {
  const { audit, publicUser, userRow, tenantOf } = accounts;
  const { ffmpeg, max, allowPrivate, ca } = config.streams;
  const wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 * 1024 });
  const tickets = new Map(), running = new Map();

  // Looked for once, and again only while it is missing, so that installing it needs no restart.
  let ready = false, looked = 0;
  function hasEncoder() {
    if (ready || Date.now() - looked < 10_000) return ready;
    looked = Date.now();
    const r = spawnSync(ffmpeg, ['-hide_banner', '-encoders'], { encoding: 'utf8', timeout: 8000, windowsHide: true });
    ready = !r.error && /\blibx264\b/.test(r.stdout || '') && /\baac\b/.test(r.stdout || '');
    return ready;
  }
  const allowed = (u) => !!live.orgPolicy(u.tenant_id).streaming;
  function mayStream(u) {
    const p = publicUser(u);
    if (!can(p, 'session.run') || !can(p, 'board.present') || !can(p, 'media.record')) fail(403, 'not_allowed', 'Your account cannot stream.');
  }
  const out = (r) => ({ id: r.id, kind: r.kind, name: r.name, address: r.url, secure: r.url.startsWith('rtmps:'), usedAt: r.used_at });
  const mine = (u, id) => db.prepare('SELECT * FROM stream_places WHERE id = ? AND user_id = ?').get(String(id || ''), u.id) || fail(404, 'not_found', 'That place is no longer there.');

  function overview(u) {
    mayStream(u);
    return { allowed: allowed(u), ready: hasEncoder(), youtube: YOUTUBE, places: db.prepare('SELECT * FROM stream_places WHERE user_id = ? ORDER BY COALESCE(used_at, created_at) DESC').all(u.id).map(out) };
  }
  function addPlace(u, { kind, name, address, key } = {}) {
    mayStream(u);
    if (!allowed(u)) fail(403, 'policy', 'Your organisation has not turned on streaming.');
    if (!['youtube', 'other'].includes(kind)) fail(400, 'bad_kind', 'Choose where to stream to.');
    const k = String(key || '').trim();
    if (!/^[\x21-\x7e]{4,300}$/.test(k)) fail(400, 'bad_key', 'Copy the stream key again. It has no spaces in it.');
    let p; try { p = checkStreamUrl(address || (kind === 'youtube' ? YOUTUBE : ''), { allowPrivate }); } catch (e) { fail(400, 'bad_url', e.message); }
    if (db.prepare('SELECT COUNT(*) n FROM stream_places WHERE user_id = ?').get(u.id).n >= MAX_PLACES) fail(409, 'too_many', 'Remove a place you no longer use first.');
    const id = randomId();
    db.prepare('INSERT INTO stream_places (id, tenant_id, user_id, kind, name, url, key_sealed, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, u.tenant_id, u.id, kind, clean(name, 60) || (kind === 'youtube' ? 'YouTube' : p.host), p.href, seal(config.secret, k), now());
    audit({ tenantId: u.tenant_id, actorId: u.id, action: 'stream.place_added', targetType: 'stream_place', targetId: id, detail: { kind, host: p.host } });
    return { place: out(mine(u, id)) };
  }
  function removePlace(u, id) {
    const p = mine(u, id);
    db.prepare('DELETE FROM stream_places WHERE id = ?').run(p.id);
    audit({ tenantId: u.tenant_id, actorId: u.id, action: 'stream.place_removed', targetType: 'stream_place', targetId: p.id });
    return { ok: true };
  }

  // ---------- going live ----------
  const check = (u) => {
    mayStream(u);
    if (!allowed(u)) fail(403, 'policy', 'Your organisation has not turned on streaming.');
    if (tenantOf(u.tenant_id).status !== 'active') fail(403, 'org_paused', 'This organisation’s Bright Board is paused.');
    if (!hasEncoder()) fail(503, 'no_encoder', 'This server is not ready to stream yet. It needs FFmpeg; the setup guide says how.');
    if ([...running.values()].some((r) => r.userId === u.id)) fail(409, 'already', 'You are already streaming.');
    if (running.size >= max) fail(503, 'busy', `This server can send ${max === 1 ? 'one stream' : `${max} streams`} at a time, and ${max === 1 ? 'one is' : 'they are all'} in use.`);
  };
  function start(u, { placeId } = {}) {
    check(u);
    const p = mine(u, placeId), t = randomToken();
    for (const [k, v] of tickets) if (v.until < Date.now()) tickets.delete(k);
    tickets.set(t, { userId: u.id, placeId: p.id, until: Date.now() + TICKET_MS });
    return { ticket: t };
  }

  function attach(ws, { userId, placeId }) {
    const u = userRow(userId), id = randomId(), t0 = Date.now();
    const say = (m) => { if (ws.readyState === 1) ws.send(JSON.stringify(m)); };
    let p, key;
    try { check(u); p = mine(u, placeId); key = unseal(config.secret, p.key_sealed); } catch (e) { say({ state: 'failed', message: e instanceof AppError ? e.message : 'This place could not be read. Add it again.' }); ws.close(4000); return; }
    const enc = spawn(ffmpeg, encoderArgs(), { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot } });
    let sender = null, over = false, reached = false;
    const run = { userId, tenantId: u.tenant_id, stop: (message) => finish('stopped', message) };
    running.set(id, run);
    audit({ tenantId: u.tenant_id, actorId: u.id, action: 'stream.started', targetType: 'stream_place', targetId: p.id, detail: { kind: p.kind } });
    function finish(why, message) {
      if (over) return; over = true;
      running.delete(id); clearInterval(beat);
      sender?.stop();
      enc.stdin.destroy(); enc.kill('SIGKILL');
      audit({ tenantId: u.tenant_id, actorId: u.id, action: 'stream.ended', targetType: 'stream_place', targetId: p.id, detail: { why, seconds: Math.round((Date.now() - t0) / 1000), reached } });
      say({ state: why === 'failed' ? 'failed' : 'ended', message });
      ws.close(4000);
    }
    try {
      sender = createSender({ url: p.url, key, allowPrivate, ca, say: (m) => {
        if (over) return;
        if (m.state === 'failed') { finish('failed', m.message); return; }
        if (m.state === 'live' && !reached) { reached = true; db.prepare('UPDATE stream_places SET used_at = ? WHERE id = ?').run(now(), p.id); }
        say(m);
      } });
    } catch (e) { finish('failed', e.plain ? e.message : 'The stream could not start.'); return; }
    const read = flvReader((t) => sender.tag(t));
    enc.stdout.on('data', (d) => { try { read(d); } catch { finish('failed', 'The video could not be made ready for streaming.'); } });
    let said = ''; enc.stderr.on('data', (d) => { said = (said + d).slice(-400); });
    enc.stdin.on('error', () => {});
    enc.on('error', () => finish('failed', 'This server could not start FFmpeg.'));
    enc.on('exit', (code) => { if (!over) { console.error(`[bright-board] stream encoder ended (${code}): ${said.split('\n')[0].slice(0, 200)}`); finish('failed', 'The video could not be made ready for streaming.'); } });
    // The browser sends a piece every quarter of a second; silence means it has gone.
    let heard = Date.now();
    const beat = setInterval(() => { if (Date.now() - heard > 20_000) finish('stopped', 'Nothing came from the board for a while, so the stream ended.'); else if (!live.orgPolicy(u.tenant_id).streaming) finish('stopped', 'An administrator turned streaming off.'); }, 5000);
    ws.on('message', (data, binary) => {
      if (over) return;
      heard = Date.now();
      if (!binary) { finish('stopped'); return; }
      if (enc.stdin.writableLength > BEHIND) { finish('failed', 'This server is too busy to stream just now.'); return; }
      enc.stdin.write(data);
    });
    ws.on('close', () => finish('stopped'));
    ws.on('error', () => finish('stopped'));
  }
  // True when the address was this service's own.
  function handleUpgrade(req, socket, head) {
    const url = new URL(req.url, 'http://local');
    if (url.pathname !== '/api/streams/ws') return false;
    const t = tickets.get(url.searchParams.get('ticket')); tickets.delete(url.searchParams.get('ticket'));
    if (!live.originOk(req) || !t || t.until < Date.now()) { socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n'); socket.destroy(); return true; }
    wss.handleUpgrade(req, socket, head, (ws) => attach(ws, t));
    return true;
  }
  return { overview, addPlace, removePlace, start, handleUpgrade, running: () => running.size, close: () => { for (const r of running.values()) r.stop('The server is restarting.'); } };
}
