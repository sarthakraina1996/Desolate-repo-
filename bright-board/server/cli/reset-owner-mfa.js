// Audited recovery for the primary owner who lost both the authenticator and the recovery
// codes. Needs shell access to the server. Clears two-step verification, signs the owner out
// everywhere and records an audit event; the owner sets verification up again at next sign-in.
//
//   npm run reset-owner-mfa -- --org-code brainadz-live --member-id ADMIN-0001 --confirm
import path from 'node:path';
import { parseArgs } from 'node:util';
import { loadConfig } from '../config.js';
import { openDatabase } from '../db.js';
import { createMailer } from '../mail.js';
import { createAccounts } from '../services/accounts.js';
import { createStorage } from '../services/storage.js';
import { createAdmin } from '../services/admin.js';

const { values } = parseArgs({
  options: { 'org-code': { type: 'string' }, 'member-id': { type: 'string' }, confirm: { type: 'boolean', default: false } },
});

if (!values['org-code'] || !values['member-id'] || !values.confirm) {
  console.error('Usage: npm run reset-owner-mfa -- --org-code <code> --member-id <owner member ID> --confirm');
  console.error('Check the owner\'s identity out of band before running this.');
  process.exit(1);
}

const config = loadConfig();
const db = openDatabase(path.join(config.dataDir, 'bright-board.db'));
const mailer = createMailer(config, db);
const accounts = createAccounts({ db, config, mailer });
const storage = createStorage({ db, config, accounts });
const admin = createAdmin({ db, config, accounts, mailer, storage });

try {
  const r = admin.resetOwnerMfa({ orgCode: values['org-code'], memberId: values['member-id'] });
  console.log(`Two-step verification cleared for ${r.name}. They are signed out everywhere and must set it up again at next sign-in.`);
} catch (e) {
  console.error(`Reset refused: ${e.message}`);
  process.exitCode = 1;
}
