// Protected first-admin bootstrap. Runs only with shell access to the server, creates the
// organisation if needed and sends a one-time, expiring owner invitation. Refuses when the
// organisation already has a primary owner.
//
//   npm run bootstrap-admin -- --org-code brainadz-live --org-name "BrainADZ Live" \
//        --kind both --name "Sarthak" --email owner@example.org
import path from 'node:path';
import { parseArgs } from 'node:util';
import { loadConfig } from '../config.js';
import { openDatabase } from '../db.js';
import { createMailer } from '../mail.js';
import { createAccounts } from '../services/accounts.js';

const { values } = parseArgs({
  options: {
    'org-code': { type: 'string' },
    'org-name': { type: 'string' },
    kind: { type: 'string', default: 'both' },
    name: { type: 'string' },
    email: { type: 'string' },
    'member-id': { type: 'string', default: 'ADMIN-0001' },
  },
});

const config = loadConfig();
const db = openDatabase(path.join(config.dataDir, 'bright-board.db'));
const accounts = createAccounts({ db, config, mailer: createMailer(config, db) });

try {
  const r = await accounts.bootstrapOwner({
    orgCode: values['org-code'], orgName: values['org-name'], kind: values.kind,
    ownerName: values.name, ownerEmail: values.email, memberId: values['member-id'],
  });
  console.log(`Organisation code: ${r.orgCode}`);
  console.log(`Owner invitation sent to ${values.email} via the "${config.mail.transport}" mail transport.`);
  if (config.mail.transport === 'capture') {
    console.log('Development capture is on: open /dev/mailbox in the app to read it.');
  }
} catch (e) {
  console.error(`Bootstrap refused: ${e.message}`);
  process.exitCode = 1;
}
