// Starts the Bright Board server.
import { loadConfig } from './config.js';
import { createApp } from './app.js';

const config = loadConfig();
const app = createApp({ config });
app.listen(config.port, () => {
  console.log(`Bright Board ${config.mode} server on ${config.publicUrl} (mail: ${config.mail.transport})`);
  if (!process.env.BB_SECRET) console.log('Note: BB_SECRET is not set, so sign-ins end when the server restarts.');
});
