// How the server is doing, in checks a person can act on. Holds no names, titles, addresses,
// secrets or message text, so the file an administrator downloads can be sent to support.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { now, migrationNames } from '../db.js';

const DAY = 864e5, MB = 1048576;

export function createDiagnostics({ db, config, live, mailer, storage }) {
  const started = Date.now(), errors = [];
  const lag = monitorEventLoopDelay({ resolution: 20 });
  lag.enable();

  const lastBackup = () => { try { return JSON.parse(fs.readFileSync(path.join(config.dataDir, 'last-backup.json'), 'utf8')).at; } catch { return null; } };
  function server() {
    let free = null, size = null;
    try { const s = fs.statfsSync(config.dataDir); free = Math.round((s.bavail * s.bsize) / MB); } catch { /* folder not made yet */ }
    try { size = Math.round(fs.statSync(path.join(config.dataDir, 'bright-board.db')).size / MB); } catch { /* a database in memory */ }
    let people = 0;
    for (const r of live.rooms.values()) people += r.conns.size;
    return {
      version: config.version, mode: config.mode, node: process.version, system: `${os.type()} ${os.release()} ${os.arch()}`,
      upSince: new Date(started).toISOString(), memoryMb: Math.round(process.memoryUsage().rss / MB), systemMemoryFreeMb: Math.round(os.freemem() / MB),
      diskFreeMb: free, databaseMb: size, migrations: migrationNames().length, longestStallMs: Math.round(lag.max / 1e6) || 0,
      roomsOpen: live.rooms.size, peopleInRooms: people, lastBackup: lastBackup(), mail: { transport: mailer.transport, last: mailer.last() },
      https: !!config.tls || config.publicUrl.startsWith('https://'), errors: errors.slice(-20),
    };
  }

  // Each check says what is wrong and what to do about it.
  function forAdmin(user) {
    const s = server(), t = user.tenant_id, checks = [];
    const add = (ok, title, text) => checks.push({ state: ok, title, text });
    add(s.diskFreeMb == null || s.diskFreeMb > 5120 ? 'ok' : s.diskFreeMb > 1024 ? 'warn' : 'bad', 'Disk space', s.diskFreeMb == null ? 'Could not be read.' : `${s.diskFreeMb >= 10240 ? `${Math.round(s.diskFreeMb / 1024)} GB` : `${s.diskFreeMb} MB`} free.${s.diskFreeMb > 5120 ? '' : ' Make room on the server soon.'}`);
    const age = s.lastBackup ? Math.floor((Date.now() - Date.parse(s.lastBackup)) / DAY) : null;
    add(age == null ? 'bad' : age > 7 ? 'warn' : 'ok', 'Backup', age == null ? `No backup has been made from this server. ${config.kit ? 'Type “sudo bright-board change backup” on it.' : 'Run “npm run backup” and keep the copy elsewhere.'}` : age === 0 ? 'Made in the last day.' : `Last made ${age} day${age === 1 ? '' : 's'} ago.${age > 7 ? ' Make a new one.' : ''}`);
    const m = s.mail;
    add(m.transport === 'none' ? 'warn' : m.last && !m.last.ok ? 'bad' : m.transport === 'capture' ? 'warn' : 'ok', 'Email', m.transport === 'none' ? 'This server sends no mail. People get an activation secret from an administrator.' : m.transport === 'capture' ? 'Mail is caught on this server and not sent. For development only.' : m.last && !m.last.ok ? 'The last message could not be sent. Check the mail settings.' : 'Mail is set up.');
    add(s.https ? 'ok' : config.desktop || !config.production ? 'warn' : 'bad', 'Secure connection', s.https ? 'Pages are served over https.' : 'Pages are served over http. Cameras and microphones work only on this computer, and anyone on the network could read what is sent.');
    add(s.longestStallMs < 500 ? 'ok' : 'warn', 'Speed', s.longestStallMs < 500 ? 'The server is keeping up.' : `The server paused for ${(s.longestStallMs / 1000).toFixed(1)} s at its busiest since it started.`);
    const failed = Number(db.prepare("SELECT COUNT(*) n FROM webhook_deliveries d JOIN connectors c ON c.id = d.connector_id WHERE c.tenant_id = ? AND d.state = 'failed'").get(t).n);
    add(failed ? 'warn' : 'ok', 'Connections', failed ? `${failed} message${failed === 1 ? '' : 's'} to your own systems could not be delivered in the last 30 days. See Connections.` : 'Nothing is waiting or refused.');
    const o = storage.settings(t);
    return { at: now(), checks, server: { ...s, mail: { transport: m.transport, last: m.last } }, organisation: { settings: { orgStorage: o.orgStorage !== false, recording: o.recording !== false, astra: !!o.astra } } };
  }
  return {
    server, forAdmin,
    // The kind of error and where, never its message: that could hold what someone wrote.
    failed: (req, err) => { errors.push({ at: now(), route: `${req.method} ${req.route?.path || 'unknown'}`, kind: String(err?.code || err?.name || 'Error').slice(0, 60) }); if (errors.length > 50) errors.shift(); },
    close: () => lag.disable(),
  };
}
