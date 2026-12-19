// Starts Meridian: opens the database, loads the demo company on first run (or creates
// the first owner when SEED=empty), files the latest reports hourly, and serves the app.
import { openDb, get } from './db.js';
import { seedDemo, seedEmpty } from './seed.js';
import { passwordProblem } from './auth.js';
import { archiveLatest } from './services/reports.js';
import { aiEnabled, MODEL } from './services/ai.js';
import { createApp } from './app.js';

openDb();
if (!get('SELECT COUNT(*) AS n FROM users').n) {
  if ((process.env.SEED || 'demo') === 'empty') {
    const { ADMIN_EMAIL: email, ADMIN_PASSWORD: password } = process.env;
    if (!email || passwordProblem(password)) {
      console.error('SEED=empty needs ADMIN_EMAIL and ADMIN_PASSWORD (10+ characters with letters and a number).');
      process.exit(1);
    }
    seedEmpty({ email: email.toLowerCase(), password, companyName: process.env.COMPANY_NAME || 'My Company' });
    console.log(`Created the owner account ${email}.`);
  } else {
    seedDemo();
    console.log('Loaded the demo company (Kestrel Analytics). Sign in as ceo@meridian.demo / Meridian@2026');
  }
}

const fileReports = () => {
  try {
    const n = archiveLatest();
    if (n) console.log(`Filed ${n} report${n > 1 ? 's' : ''} in the archive.`);
  } catch (e) {
    console.error('Report archive failed:', e.message);
  }
};
fileReports();
setInterval(fileReports, 60 * 60 * 1000).unref();

const port = Number(process.env.PORT) || 3000;
const host = process.env.HOST || '0.0.0.0';
createApp().listen(port, host, () => {
  console.log(`Meridian is running at http://localhost:${port}`);
  console.log(aiEnabled() ? `AI assistant: on (${MODEL})` : 'AI assistant: built-in mode (set ANTHROPIC_API_KEY to turn on Claude)');
});
