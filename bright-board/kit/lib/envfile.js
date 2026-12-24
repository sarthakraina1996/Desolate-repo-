// Settings files that both systemd (EnvironmentFile=) and this kit read the same way.
export function readEnv(text) {
  const out = {};
  for (const raw of text.split(/\r?\n/)) {
    const m = /^\s*([A-Za-z_]\w*)=(.*)$/.exec(raw);
    if (!m) continue;
    const v = m[2].trim();
    if (v.length > 1 && v.startsWith("'") && v.endsWith("'")) out[m[1]] = v.slice(1, -1);
    else if (v.length > 1 && v.startsWith('"') && v.endsWith('"')) out[m[1]] = v.slice(1, -1).replace(/\\(["\\$`])/g, '$1');
    else out[m[1]] = v.replace(/\\(.)/g, '$1');
  }
  return out;
}
export const quote = (v) => `"${String(v).replace(/["\\$`]/g, '\\$&')}"`;

// Changes some settings and leaves every other line, comments included, as it is. null takes one out.
export function writeEnv(text, changes) {
  for (const v of Object.values(changes)) if (/[\r\n\0]/.test(String(v ?? ''))) throw new Error('A setting cannot hold a line break.');
  const left = { ...changes }, lines = [];
  for (const raw of text.replace(/\n+$/, '').split('\n')) {
    const k = /^\s*([A-Za-z_]\w*)=/.exec(raw)?.[1];
    if (!k || !Object.hasOwn(changes, k)) { lines.push(raw); continue; }
    if (Object.hasOwn(left, k) && left[k] != null) lines.push(`${k}=${quote(left[k])}`);
    delete left[k];
  }
  for (const [k, v] of Object.entries(left)) if (v != null) lines.push(`${k}=${quote(v)}`);
  return `${lines.join('\n').replace(/^\n+/, '')}\n`;
}
