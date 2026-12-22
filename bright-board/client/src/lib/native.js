// What the Android app adds to the page: saving into Downloads, and choosing between this
// device alone and an organisation's server. Everywhere else `app` is null.
export const app = typeof window !== 'undefined' && window.BrightBoardApp ? window.BrightBoardApp : null;

const PIECE = 384 * 1024; // a multiple of three, so each piece is whole base64
const b64 = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s); };

export async function saveNative(name, blob) {
  const id = app.saveStart(name, (blob.type || 'application/octet-stream').split(';')[0]);
  if (!id) throw new Error('The file could not be saved. Check the free space on this device.');
  for (let at = 0; at < blob.size; at += PIECE) {
    const piece = new Uint8Array(await blob.slice(at, at + PIECE).arrayBuffer());
    if (!app.savePiece(id, b64(piece))) { app.saveCancel(id); throw new Error('The file could not be saved. Check the free space on this device.'); }
  }
  if (!app.saveEnd(id)) throw new Error('The file could not be saved. Check the free space on this device.');
}
