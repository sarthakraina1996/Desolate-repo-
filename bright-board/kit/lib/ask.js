// Questions on the server's own screen. What is typed for a secret is not shown, kept in the shell's
// history or written to a log. With --answers FILE nothing is asked.
import fs from 'node:fs';
import tty from 'node:tty';
import { Writable } from 'node:stream';
import readline from 'node:readline/promises';

export function asker(file) {
  let given = null;
  if (file) try { given = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { console.error(`The answers in ${file} could not be read: ${e.message}`); process.exit(1); }
  return async function ask(key, question, { secret = false, def = '', hint = '', check = () => null, tidy = (v) => v, optional = false } = {}) {
    for (let first = true; ; first = false) {
      let v;
      if (given) v = given[key] ?? def;
      else {
        if (hint && first) console.log(`  ${hint}`);
        const fd = fs.openSync('/dev/tty', 'r+'), input = new tty.ReadStream(fd);
        let quiet = false;
        const rl = readline.createInterface({ input, output: new Writable({ write(c, e, done) { if (!quiet) process.stdout.write(c); done(); } }), terminal: true });
        rl.on('SIGINT', () => { console.log('\nStopped. Nothing more was changed.'); process.exit(130); });
        const p = rl.question(`${question}${def && !secret ? ` [${def}]` : ''}: `);
        quiet = secret; v = await p; rl.close(); input.destroy(); if (secret) console.log('');
        v ||= def;
      }
      v = String(v).trim(); if (v) v = tidy(v);
      const wrong = !v ? (optional ? null : 'This is needed.') : check(v);
      if (!wrong) return v;
      if (given) throw Object.assign(new Error(`${key}: ${wrong}`), { plain: true });
      console.log(`  ${wrong}`);
    }
  };
}
export const yes = (v) => /^y(es)?$/i.test(v);

const HOST = /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$/;
// What people paste: a whole web address where only the name is wanted, or a name where https:// belongs.
export const tidy = {
  no: (v) => (/^(no|none|n|-)$/i.test(v) ? '' : v),
  address: (v) => v.toLowerCase().replace(/^https?:\/\//, '').replace(/\/$/, ''),
  storage: (v) => (/^[\w.-]+(:\d+)?\/?$/.test(v) ? `https://${v}` : v).replace(/\/+$/, ''),
};
export const checks = {
  address: (v) => (HOST.test(v) ? null : 'Type only the name, in small letters, such as board.my-school.org.'),
  email: (v) => (/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(v) ? null : 'That is not an email address.'),
  port: (v) => (/^\d+$/.test(v) && +v > 0 && +v < 65536 ? null : 'A number such as 587.'),
  yesNo: (v) => (/^(y|yes|n|no)$/i.test(v) ? null : 'Type yes or no.'),
  storage: (v) => { try { const u = new URL(v); return u.protocol === 'https:' || ['127.0.0.1', 'localhost'].includes(u.hostname) ? null : 'It has to start with https://'; } catch { return 'An address such as https://storage.example.com'; } },
  bucket: (v) => (/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(v) ? null : 'The name of the bucket, in small letters.'),
  folder: (v) => (/^\/[\w./ -]+$/.test(v) && !v.includes('..') ? null : 'A full path such as /mnt/backup.'),
  url: (v) => { try { return ['https:', 'http:'].includes(new URL(v).protocol) ? null : 'A web address.'; } catch { return 'A web address.'; } },
};
