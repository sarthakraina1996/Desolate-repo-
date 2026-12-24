// The board's own typefaces as part of a picture: an SVG drawn as an image cannot use the page's fonts.
import manropeUrl from '@fontsource/manrope/files/manrope-latin-600-normal.woff2?url';
import caveatUrl from '@fontsource/caveat/files/caveat-latin-700-normal.woff2?url';

let css = null;
export async function boardFonts() {
  if (css !== null) return css;
  const toData = async (u) => { const b = await (await fetch(u)).blob(); return new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(b); }); };
  try {
    const [m, c] = await Promise.all([toData(manropeUrl), toData(caveatUrl)]);
    css = `@font-face{font-family:Manrope;font-weight:600;src:url(${m}) format('woff2')}@font-face{font-family:Caveat;font-weight:700;src:url(${c}) format('woff2')}`;
  } catch { css = ''; }
  return css;
}
