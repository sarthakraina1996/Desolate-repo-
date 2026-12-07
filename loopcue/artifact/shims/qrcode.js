// The qrcode package's browser build, plus toBuffer (PNG bytes) which only its Node build has.
import { Buffer } from 'buffer';
import QR from 'qrcode/lib/browser.js';

export const toString = (text, opts) => QR.toString(text, opts);
export const toDataURL = (text, opts) => QR.toDataURL(text, opts);
export const toCanvas = (...a) => QR.toCanvas(...a);
export async function toBuffer(text, opts = {}) {
  const url = await QR.toDataURL(text, { ...opts, type: 'image/png' });
  return Buffer.from(url.split(',')[1], 'base64');
}
export default { toString, toDataURL, toCanvas, toBuffer, create: QR.create };
