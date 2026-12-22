// A calendar feed (RFC 5545) of live sessions. Text is escaped and lines folded at 75 bytes.
const esc = (s) => String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n').replace(/[\u0000-\u001f]/g, '');
const stamp = (iso) => new Date(iso).toISOString().replace(/[-:]|\.\d+/g, '');
const enc = new TextEncoder();
export function fold(line) {
  const out = []; let cur = '', n = 0;
  for (const ch of line) {
    const w = enc.encode(ch).length;
    if (n + w > (out.length ? 74 : 75)) { out.push(cur); cur = ''; n = 0; }
    cur += ch; n += w;
  }
  return [...out, cur].join('\r\n ');
}
export function calendar({ name, events, host }) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//BrainADZ Live//Bright Board//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', `X-WR-CALNAME:${esc(name)}`, 'REFRESH-INTERVAL;VALUE=DURATION:PT1H', 'X-PUBLISHED-TTL:PT1H'];
  for (const e of events) {
    lines.push('BEGIN:VEVENT', `UID:${esc(e.id)}@${esc(host)}`, `DTSTAMP:${stamp(e.changedAt || e.start)}`, `DTSTART:${stamp(e.start)}`,
      e.end && e.end > e.start ? `DTEND:${stamp(e.end)}` : 'DURATION:PT1H',
      `SUMMARY:${esc(e.title)}`, `DESCRIPTION:${esc(e.text)}`, `URL:${e.url}`, 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}
