// A minimal XLSX writer, used for attendance exports and for samples and test fixtures. It writes
// shared strings, numbers, booleans, dates, formulas with or without cached results, shared
// formulas, number formats, bold/italic, solid fills, alignment, column widths, merges, frozen
// panes and hidden sheets: enough to exercise every path of shared/xlsx.js.
import { zipSync, strToU8 } from 'fflate';

const esc = (s) => String(s).replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
const colName = (n) => { let s = ''; for (n += 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };

// sheets: [{ name, hidden, frozen: { rows, cols }, widths: [chars...], merges: ['A1:B1'],
//            rows: [[cell, ...], ...] }]
// cell: value | { v, f, shared: { si, ref? }, fmt, bold, italic, fill: 'EDF3FF', align, date }
export function writeXlsx(sheets, { date1904 = false } = {}) {
  const strings = [];
  const stringIndex = new Map();
  const str = (s) => { if (!stringIndex.has(s)) { stringIndex.set(s, strings.length); strings.push(s); } return stringIndex.get(s); };
  const numFmts = [];
  const fonts = ['<font><sz val="11"/><name val="Calibri"/></font>'];
  const fills = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'];
  const xfs = ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'];
  const xfIndex = new Map();
  const styleOf = (c) => {
    const key = JSON.stringify([c.fmt, c.bold, c.italic, c.fill, c.align]);
    if (!c.fmt && !c.bold && !c.italic && !c.fill && !c.align) return 0;
    if (xfIndex.has(key)) return xfIndex.get(key);
    let numFmtId = 0;
    if (c.fmt) {
      const builtin = { '0': 1, '0.00': 2, '#,##0': 3, '#,##0.00': 4, '0%': 9, '0.00%': 10, 'mm-dd-yy': 14 }[c.fmt];
      if (builtin) numFmtId = builtin;
      else {
        numFmtId = 164 + numFmts.length;
        numFmts.push(`<numFmt numFmtId="${numFmtId}" formatCode="${esc(c.fmt)}"/>`);
      }
    }
    let fontId = 0;
    if (c.bold || c.italic) { fontId = fonts.length; fonts.push(`<font>${c.bold ? '<b/>' : ''}${c.italic ? '<i/>' : ''}<sz val="11"/><name val="Calibri"/></font>`); }
    let fillId = 0;
    if (c.fill) { fillId = fills.length; fills.push(`<fill><patternFill patternType="solid"><fgColor rgb="FF${c.fill}"/><bgColor indexed="64"/></patternFill></fill>`); }
    const align = c.align ? `<alignment horizontal="${c.align}"/>` : '';
    xfs.push(`<xf numFmtId="${numFmtId}" fontId="${fontId}" fillId="${fillId}" borderId="0" xfId="0"${numFmtId ? ' applyNumberFormat="1"' : ''}${align ? ' applyAlignment="1">' + align + '</xf>' : '/>'}`);
    xfIndex.set(key, xfs.length - 1);
    return xfs.length - 1;
  };
  const serial = (d) => d.getTime() / 86400000 + 25569 - (date1904 ? 1462 : 0);

  const sheetXml = sheets.map((sh) => {
    const rows = (sh.rows || []).map((row, r) => {
      const cs = row.map((raw, c) => {
        if (raw === null || raw === undefined) return '';
        const cell = typeof raw === 'object' && !(raw instanceof Date) ? raw : { v: raw };
        const ref = `${colName(c)}${r + 1}`;
        let v = cell.v;
        if (v instanceof Date) { cell.fmt ||= 'dd-mmm-yyyy'; v = serial(v); }
        const s = styleOf(cell);
        const sAttr = s ? ` s="${s}"` : '';
        let f = '';
        if (cell.shared) f = cell.f ? `<f t="shared" ref="${cell.shared.ref}" si="${cell.shared.si}">${esc(cell.f)}</f>` : `<f t="shared" si="${cell.shared.si}"/>`;
        else if (cell.f) f = `<f>${esc(cell.f)}</f>`;
        if (v === undefined || v === null) return `<c r="${ref}"${sAttr}>${f}</c>`;
        if (typeof v === 'boolean') return `<c r="${ref}"${sAttr} t="b">${f}<v>${v ? 1 : 0}</v></c>`;
        if (typeof v === 'number') return `<c r="${ref}"${sAttr}>${f}<v>${v}</v></c>`;
        if (cell.f) return `<c r="${ref}"${sAttr} t="str">${f}<v>${esc(v)}</v></c>`;
        if (cell.inline) return `<c r="${ref}"${sAttr} t="inlineStr"><is><t>${esc(v)}</t></is></c>`;
        if (cell.error) return `<c r="${ref}"${sAttr} t="e"><v>${esc(v)}</v></c>`;
        return `<c r="${ref}"${sAttr} t="s"><v>${str(String(v))}</v></c>`;
      }).join('');
      return `<row r="${r + 1}">${cs}</row>`;
    }).join('');
    const fr = sh.frozen || { rows: 0, cols: 0 };
    const pane = fr.rows || fr.cols
      ? `<pane${fr.cols ? ` xSplit="${fr.cols}"` : ''}${fr.rows ? ` ySplit="${fr.rows}"` : ''} topLeftCell="${colName(fr.cols || 0)}${(fr.rows || 0) + 1}" activePane="bottomRight" state="frozen"/>`
      : '';
    const cols = sh.widths?.length ? `<cols>${sh.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>` : '';
    const merges = sh.merges?.length ? `<mergeCells count="${sh.merges.length}">${sh.merges.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : '';
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheetViews><sheetView workbookViewId="0">${pane}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/>${cols}<sheetData>${rows}</sheetData>${merges}</worksheet>`;
  });

  const ns = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
  const files = {
    '[Content_Types].xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/></Types>`,
    '_rels/.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    'xl/workbook.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook ${ns} xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><workbookPr${date1904 ? ' date1904="1"' : ''}/><sheets>${sheets.map((sh, i) => `<sheet name="${esc(sh.name)}" sheetId="${i + 1}"${sh.hidden ? ` state="${sh.hidden === 'very' ? 'veryHidden' : 'hidden'}"` : ''} r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId${sheets.length + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/></Relationships>`,
  };
  sheetXml.forEach((x, i) => { files[`xl/worksheets/sheet${i + 1}.xml`] = x; });
  files['xl/sharedStrings.xml'] = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<sst ${ns} count="${strings.length}" uniqueCount="${strings.length}">${strings.map((s) => `<si><t xml:space="preserve">${esc(s)}</t></si>`).join('')}</sst>`;
  files['xl/styles.xml'] = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet ${ns}>${numFmts.length ? `<numFmts count="${numFmts.length}">${numFmts.join('')}</numFmts>` : ''}<fonts count="${fonts.length}">${fonts.join('')}</fonts><fills count="${fills.length}">${fills.join('')}</fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${xfs.length}">${xfs.join('')}</cellXfs></styleSheet>`;
  return zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])), { level: 6 });
}
