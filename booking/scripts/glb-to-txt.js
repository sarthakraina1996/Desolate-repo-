// Writes dist/venue/stadium.glb.txt: the 3D model as base64 text, for static
// hosts that refuse to serve .glb files. The app falls back to it by itself.
import { readFileSync, writeFileSync } from 'node:fs';

const src = new URL('../dist/venue/stadium.glb', import.meta.url);
const out = new URL('../dist/venue/stadium.glb.txt', import.meta.url);
writeFileSync(out, readFileSync(src).toString('base64'));
console.log('Wrote', out.pathname);
