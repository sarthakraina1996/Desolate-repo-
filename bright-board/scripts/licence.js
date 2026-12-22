// For BrainADZ: makes the key pair, and licences signed with it. Run it on BrainADZ's own computer.
// The private key must never be on a customer's server, in this repository or in a message.
//
//   npm run licence -- keygen --out ../keys
//   npm run licence -- issue --key ../keys/licence-private.pem --org riverside --plan School \
//        --people 400 --storage-gb 200 --until 2027-12-31 [--remind] [--id BB-0042]
//   npm run licence -- show --key ../keys/licence-public.pem "BBL1...."
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { signLicence, openLicence, readKey } from '../server/services/licence.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const stop = (m) => { console.error(m); process.exit(1); };
const { values: v, positionals: [action, text] } = parseArgs({ allowPositionals: true, options: { out: { type: 'string' }, key: { type: 'string' }, org: { type: 'string' }, plan: { type: 'string', default: 'Standard' }, people: { type: 'string' }, 'storage-gb': { type: 'string' }, until: { type: 'string' }, remind: { type: 'boolean', default: false }, id: { type: 'string' } } });
const whole = (name) => { if (v[name] === undefined) return undefined; const n = Number(v[name]); if (!Number.isInteger(n) || n < 1) stop(`--${name} must be a whole number above 0.`); return n; };

if (action === 'keygen') {
  if (!v.out) stop('Say where to keep the keys: --out <folder outside this project>');
  const dir = path.resolve(v.out), file = path.join(dir, 'licence-private.pem');
  if (dir === root || dir.startsWith(root + path.sep)) stop('Choose a folder outside this project, so the private key is never committed or shipped.');
  if (fs.existsSync(file)) stop(`${file} is already there. A new key would make every licence issued so far invalid, so nothing was changed.`);
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600, flag: 'wx' });
  fs.writeFileSync(path.join(dir, 'licence-public.pem'), publicKey.export({ type: 'spki', format: 'pem' }));
  console.log(`Private key: ${file}\n  Keep it offline with a copy in a safe place. Anyone who has it can make licences.\n\nFor each server's settings:\nBB_LICENCE_PUBLIC_KEY=${publicKey.export({ type: 'spki', format: 'der' }).toString('base64')}`);
} else if (action === 'issue') {
  if (!v.key || !v.org || !/^\d{4}-\d\d-\d\d$/.test(v.until || '')) stop('Needed: --key <private key file> --org <organisation code> --until YYYY-MM-DD');
  const until = new Date(`${v.until}T23:59:59.000Z`);
  if (Number.isNaN(+until) || until < new Date()) stop('--until must be a real date still to come.');
  const l = { id: v.id || `BB-${crypto.randomBytes(4).toString('hex').toUpperCase()}`, org: v.org, plan: v.plan, people: whole('people'), storageGb: whole('storage-gb'), issued: new Date().toISOString(), until: until.toISOString(), ...(v.remind ? { remind: true } : {}) };
  console.error(`${l.id}: ${l.org}, ${l.plan}, ${l.people ?? 'any number of'} people, ${l.storageGb ?? 'unlimited'} GB, until ${v.until}${v.remind ? ', with reminders' : ''}\n`);
  console.log(signLicence(l, crypto.createPrivateKey(fs.readFileSync(v.key))));
} else if (action === 'show') {
  if (!v.key || !text) stop('Needed: --key <public key file> and the licence');
  const l = openLicence(text, readKey(fs.readFileSync(v.key, 'utf8')));
  if (!l) stop('That licence was not signed with this key, or was changed.');
  console.log(l);
} else stop('Use keygen, issue or show. See the top of scripts/licence.js.');
