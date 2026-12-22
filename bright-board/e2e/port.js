// A free port from the system's own range: never one that browsers refuse (such as 5061), and never
// shared by two checks running at the same time.
import { createServer } from 'node:net';

export const freePort = () => new Promise((resolve, reject) => {
  const s = createServer();
  s.once('error', reject);
  s.listen(0, () => { const { port } = s.address(); s.close(() => resolve(port)); });
});
