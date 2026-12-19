// A small, safe Markdown renderer (no HTML injection): headings, paragraphs, lists,
// tables, block quotes, rules, bold, italic, code and links.
import { Fragment } from 'react';
import { Link } from 'react-router-dom';

function inline(text, keyBase = 'i') {
  const out = [];
  const re = /(\*\*[^*]+\*\*|\*[^*\s][^*]*\*|`[^`]+`|\[[^\]]+\]\([^)\s]+\))/g;
  let last = 0;
  let m;
  let k = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const t = m[0];
    const key = `${keyBase}-${k++}`;
    if (t.startsWith('**')) out.push(<strong key={key}>{t.slice(2, -2)}</strong>);
    else if (t.startsWith('`')) out.push(<code key={key}>{t.slice(1, -1)}</code>);
    else if (t.startsWith('[')) {
      const [, label, href] = t.match(/\[([^\]]+)\]\(([^)\s]+)\)/);
      if (href.startsWith('/')) out.push(<Link key={key} to={href}>{label}</Link>);
      else if (/^https?:\/\//.test(href))
        out.push(
          <a key={key} href={href} target="_blank" rel="noreferrer noopener">
            {label}
          </a>,
        );
      else out.push(label);
    } else out.push(<em key={key}>{t.slice(1, -1)}</em>);
    last = m.index + t.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export default function Markdown({ text, className = '' }) {
  const lines = String(text || '').replace(/\r/g, '').split('\n');
  const blocks = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }
    const h = line.match(/^(#{1,4})\s+(.*)/);
    if (h) {
      const Tag = `h${Math.min(6, h[1].length + 2)}`;
      blocks.push(<Tag key={i}>{inline(h[2], `h${i}`)}</Tag>);
      i++;
      continue;
    }
    if (/^\s*(---|\*\*\*)\s*$/.test(line)) {
      blocks.push(<hr key={i} />);
      i++;
      continue;
    }
    if (/^\s*\|/.test(line)) {
      const rows = [];
      while (i < lines.length && /^\s*\|/.test(lines[i])) rows.push(lines[i++]);
      const cells = rows.filter((r) => !/^\s*\|?\s*:?-{2,}/.test(r)).map((r) => r.replace(/^\s*\||\|\s*$/g, '').split('|').map((c) => c.trim()));
      blocks.push(
        <div className="table-wrap" key={`t${i}`}>
          <table className="table compact">
            <thead>
              <tr>
                {cells[0].map((c, j) => (
                  <th key={j}>{inline(c, `th${i}${j}`)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {cells.slice(1).map((r, ri) => (
                <tr key={ri}>
                  {r.map((c, j) => (
                    <td key={j}>{inline(c, `td${i}${ri}${j}`)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }
    if (/^\s*[-*•]\s+/.test(line) || /^\s*\d+[.)]\s+/.test(line)) {
      const ordered = /^\s*\d+[.)]\s+/.test(line);
      const items = [];
      while (i < lines.length && (ordered ? /^\s*\d+[.)]\s+/ : /^\s*[-*•]\s+/).test(lines[i])) {
        items.push(lines[i].replace(ordered ? /^\s*\d+[.)]\s+/ : /^\s*[-*•]\s+/, ''));
        i++;
      }
      const Tag = ordered ? 'ol' : 'ul';
      blocks.push(
        <Tag key={`l${i}`}>
          {items.map((it, j) => (
            <li key={j}>{inline(it, `li${i}${j}`)}</li>
          ))}
        </Tag>,
      );
      continue;
    }
    if (/^\s*>/.test(line)) {
      const q = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) q.push(lines[i++].replace(/^\s*>\s?/, ''));
      blocks.push(<blockquote key={`q${i}`}>{inline(q.join(' '), `q${i}`)}</blockquote>);
      continue;
    }
    const para = [];
    while (i < lines.length && lines[i].trim() && !/^(#{1,4}\s|\s*[-*•]\s+|\s*\d+[.)]\s+|\s*\||\s*>)/.test(lines[i])) para.push(lines[i++]);
    if (!para.length) {
      blocks.push(<p key={`p${i}`}>{inline(lines[i], `p${i}`)}</p>);
      i++;
      continue;
    }
    blocks.push(
      <p key={`p${i}`}>
        {para.map((p, j) => (
          <Fragment key={j}>
            {j > 0 && <br />}
            {inline(p, `p${i}${j}`)}
          </Fragment>
        ))}
      </p>,
    );
  }
  return <div className={`md ${className}`}>{blocks}</div>;
}
