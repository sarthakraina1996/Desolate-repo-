// CSV cells that spreadsheets will not run: values starting with = + - @ or a tab/return get a
// leading apostrophe, and quotes, commas and line breaks are quoted.
export function csvCell(v) {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
