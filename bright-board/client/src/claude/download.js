// Saving a file from inside claude.ai: the page offers it and the person accepts or not. A
// .brightboard file is a zip, and is named so here because only known kinds can be saved.
import { cap } from './host.js';

const SAY = { declined: 'Nothing was saved.', rate_limited: 'Claude is still asking about another file. Try again in a moment.', host_unavailable: 'This Claude app cannot save files. Open the page in a browser to save it.', too_large: 'This file is too large to save from here.' };
export async function saveBlob(name, blob) {
  const downloads = await cap('downloads');
  if (!downloads) throw new Error('Files cannot be saved from this view of the page. Open it in claude.ai in a browser.');
  const filename = name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').replace(/\.brightboard$/i, '.brightboard.zip');
  try { await downloads.save({ filename, data: blob }); } catch (e) { throw new Error(SAY[e.code] || 'The file could not be saved from here.'); }
}
export const saveText = (name, text, type = 'text/plain') => saveBlob(name, new Blob([text], { type: `${type};charset=utf-8` }));
export const download = async () => { throw new Error('This needs the full Bright Board server.'); };
