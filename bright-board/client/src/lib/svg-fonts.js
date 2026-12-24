// The typefaces a drawing uses, as part of the drawing: an SVG shown as a picture cannot use the
// page's fonts. Only the faces that its own words need are put in, read from the page's style sheets.
const kept = new Map(); // address → promise of a data URL
const dataOf = (url) => {
  if (!kept.has(url)) kept.set(url, fetch(url).then((r) => (r.ok ? r.blob() : Promise.reject(new Error('font')))).then((b) => new Promise((done, fail) => { const f = new FileReader(); f.onload = () => done(f.result); f.onerror = fail; f.readAsDataURL(b); })).catch(() => { kept.delete(url); return null; }));
  return kept.get(url);
};

let faces = null;
function pageFaces() {
  if (faces) return faces;
  faces = [];
  for (const sheet of document.styleSheets) {
    let rules; try { rules = sheet.cssRules; } catch { continue; } // a sheet from elsewhere
    for (const r of rules) {
      if (!(r instanceof CSSFontFaceRule)) continue;
      const s = r.style, src = /url\("?([^")]+\.woff2[^")]*)"?\)/.exec(s.getPropertyValue('src'))?.[1];
      if (!src) continue;
      const range = s.getPropertyValue('unicode-range');
      faces.push({
        family: s.getPropertyValue('font-family').replace(/["']/g, '').trim(), weight: s.getPropertyValue('font-weight') || '400', style: s.getPropertyValue('font-style') || 'normal',
        url: new URL(src, sheet.href || document.baseURI).href, range,
        has: range ? range.split(',').map((x) => /U\+([0-9A-F]+)(?:-([0-9A-F]+))?/i.exec(x)).filter(Boolean).map((m) => [parseInt(m[1], 16), parseInt(m[2] || m[1], 16)]) : null,
      });
    }
  }
  return faces;
}

// markup: the drawing the typefaces are for.
export async function boardFonts(markup = '') {
  const said = [...markup.matchAll(/font-family(?:="|:\s*)([^";]*(?:&quot;[^;"]*)*)/g)].map((m) => m[1]).join(' ').toLowerCase();
  const words = new Set([...markup.replace(/<style[\s\S]*?<\/style>|<[^>]*>/g, '')].map((c) => c.codePointAt(0)));
  const italic = /italic/.test(markup);
  // Drawings name the weights they use; one that is not there is drawn with the nearest, so that is kept too.
  const weights = new Set([...markup.matchAll(/font-weight(?:="|:\s*)(\d+)/g)].map((m) => Number(m[1])));
  const use = pageFaces().filter((f) => said.includes(f.family.toLowerCase()) && (f.style !== 'italic' || italic) && (!f.has || [...words].some((c) => c > 32 && f.has.some(([a, b]) => c >= a && c <= b))));
  const near = use.filter((f) => { const mine = use.filter((x) => x.family === f.family).map((x) => Number(x.weight)); return [...weights].some((w) => Math.abs(Number(f.weight) - w) === Math.min(...mine.map((m) => Math.abs(m - w)))); });
  const css = await Promise.all((weights.size ? near : use).map(async (f) => { const d = await dataOf(f.url); return d ? `@font-face{font-family:'${f.family}';font-weight:${f.weight};font-style:${f.style};${f.range ? `unicode-range:${f.range};` : ''}src:url(${d}) format('woff2')}` : ''; }));
  return css.join('');
}
