// Starts the Bright Board server.
import { loadConfig } from './config.js';
import { createApp } from './app.js';

const config = loadConfig();
const app = createApp({ config });
const server = app.listen(config.port, config.host, () => {
  console.log(`Bright Board ${config.mode} server on ${config.publicUrl} (mail: ${config.mail.transport})`);
  if (!process.env.BB_SECRET) console.log('Note: BB_SECRET is not set, so sign-ins end when the server restarts.');
});
// Finishes what is being written before stopping.
for (const sig of ['SIGINT', 'SIGTERM']) process.once(sig, () => { server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 3000).unref(); });
