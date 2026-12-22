// Backup and restore.
//   npm run backup -- --to <folder>            makes a dated folder inside it; the server may run
//   npm run backup -- --check <backup folder>  reads every file and compares it
//   npm run restore -- --from <backup folder> --confirm   stop the server first
import { parseArgs } from 'node:util';
import { loadConfig } from '../config.js';
import { migrationNames } from '../db.js';
import { createBackup, checkBackup, restoreBackup } from '../backup.js';

const { values: v } = parseArgs({ options: { to: { type: 'string' }, check: { type: 'string' }, from: { type: 'string' }, confirm: { type: 'boolean', default: false } } });
try {
  if (v.check) { const m = await checkBackup(v.check); console.log(`This backup is whole: ${Object.keys(m.files).length} files, made ${m.createdAt}.`); }
  else {
    if (!process.env.BB_SECRET) throw new Error('Set BB_SECRET to the server’s own secret first (it is in the server’s .env).');
    const config = loadConfig();
    if (v.from) {
      if (!v.confirm) throw new Error(`This replaces the data in ${config.dataDir} (which is moved aside, not deleted). Stop the server, then run it again with --confirm.`);
      if (await fetch(`http://localhost:${config.port}/api/health`, { signal: AbortSignal.timeout(1500) }).then((r) => r.ok, () => false)) throw new Error('Bright Board is still running. Stop it first.');
      const r = await restoreBackup({ config, from: v.from, known: migrationNames() });
      console.log(`Restored ${r.files} files from ${r.createdAt}.${r.aside ? `\nThe data that was there is now in ${r.aside}` : ''}`);
      if (r.erasedAgain) console.log(`${r.erasedAgain} ${r.erasedAgain === 1 ? 'person' : 'people'} erased since that backup ${r.erasedAgain === 1 ? 'was' : 'were'} erased from it again.`);
      if (!r.sameSecret) console.log('This server has a different BB_SECRET from the one that made the backup: two-step verification and drive connections must be set up again (see npm run reset-owner-mfa).');
    } else if (v.to) {
      const r = await createBackup({ config, to: v.to });
      console.log(`Backed up ${r.files} files (${(r.bytes / 1048576).toFixed(1)} MB) to ${r.dir}\nKeep a copy of BB_SECRET somewhere separate and safe: it is not in the backup.`);
    } else throw new Error('Use --to <folder>, --check <backup> or --from <backup> --confirm.');
  }
} catch (e) { console.error(e.message); process.exitCode = 1; }
