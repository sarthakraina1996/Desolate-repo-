export const fileURLToPath = (u) => {
  const s = String(u);
  return s.startsWith('file://') ? decodeURIComponent(s.slice(7)) : '/srv/loopcue/server/app.js';
};
export const pathToFileURL = (p) => new URL('file://' + p);
const URLx = globalThis.URL;
export { URLx as URL };
export default { fileURLToPath, pathToFileURL };
