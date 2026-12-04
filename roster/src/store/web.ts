// Live web lookups for Collavue Guide.
//
// The demo uses two free sources that need no key: Wikipedia (search and page text) and
// DuckDuckGo's instant answers. They work in the native app and in an ordinary browser. Inside
// the Claude viewer the page's network is closed, so lookups fail and the Guide answers from
// what Claude already knows. In production, BrainADZ's backend runs the search with Claude's
// web search tool, so answers can draw on any site.

export interface WebSource {
  title: string;
  url: string;
  /** A short extract from the page. */
  snippet?: string;
  /** Where it came from, e.g. "Wikipedia". */
  site?: string;
}

export interface WebPage {
  title: string;
  url: string;
  text: string;
}

/** Thrown when the web can't be reached from here (offline, or a viewer that blocks it). */
export class WebUnavailable extends Error {
  constructor() {
    super(
      'Live web search isn’t available here right now. Answer from what you already know and say it may be out of date.',
    );
    this.name = 'WebUnavailable';
  }
}

const TIMEOUT_MS = 9000;
/** After a failed lookup, wait this long before trying the network again. */
const RETRY_MS = 60_000;
const WIKI = 'https://en.wikipedia.org/w/api.php';
const DDG = 'https://api.duckduckgo.com/';
const inBrowser = typeof document !== 'undefined';
// Wikipedia asks API clients to say who they are. Browsers send their own user agent.
const HEADERS: Record<string, string> | undefined = inBrowser
  ? undefined
  : { 'Api-User-Agent': 'CollavueGuide/1.0 (BrainADZ influencer PR app)' };

let offUntil = 0;
let probe: Promise<boolean> | null = null;
let probeFailedAt = 0;

const qs = (params: Record<string, string>) =>
  Object.entries(params)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&');

/** A network error (as opposed to a site answering with an error). */
const isNetwork = (e: unknown) =>
  e instanceof TypeError || (e as { name?: string })?.name === 'NetworkError';

async function get(url: string, signal?: AbortSignal): Promise<Response> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  const stop = () => ctl.abort();
  signal?.addEventListener('abort', stop);
  try {
    return await fetch(url, { headers: HEADERS, signal: ctl.signal });
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', stop);
  }
}

async function getJson<T>(url: string, signal?: AbortSignal): Promise<T | null> {
  const res = await get(url, signal);
  if (!res.ok) return null;
  const body = await res.text();
  try {
    return JSON.parse(body) as T;
  } catch {
    return null;
  }
}

const clip = (text: string, max: number) => {
  const t = text.replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const end = cut.lastIndexOf('. ');
  return (end > max * 0.6 ? cut.slice(0, end + 1) : cut) + ' …';
};

// ── Sources ─────────────────────────────────────────────────────────────

interface WikiPages {
  query?: {
    pages?: {
      title: string;
      extract?: string;
      fullurl?: string;
      index?: number;
      missing?: boolean;
    }[];
  };
}

async function wikipedia(query: string, signal?: AbortSignal): Promise<WebSource[]> {
  const data = await getJson<WikiPages>(
    `${WIKI}?${qs({
      action: 'query',
      generator: 'search',
      gsrsearch: query,
      gsrlimit: '4',
      prop: 'extracts|info',
      exintro: '1',
      explaintext: '1',
      exsentences: '4',
      exlimit: '4',
      inprop: 'url',
      redirects: '1',
      format: 'json',
      formatversion: '2',
      origin: '*',
    })}`,
    signal,
  );
  return (data?.query?.pages ?? [])
    .filter((p) => !p.missing && p.extract)
    .sort((a, b) => (a.index ?? 99) - (b.index ?? 99))
    .map((p) => ({
      title: p.title,
      url:
        p.fullurl ??
        `https://en.wikipedia.org/wiki/${encodeURIComponent(p.title.replace(/ /g, '_'))}`,
      snippet: clip(p.extract ?? '', 600),
      site: 'Wikipedia',
    }));
}

interface DdgAnswer {
  Heading?: string;
  AbstractText?: string;
  AbstractURL?: string;
  AbstractSource?: string;
  Answer?: string;
  Definition?: string;
  DefinitionURL?: string;
  DefinitionSource?: string;
}

async function duckduckgo(query: string, signal?: AbortSignal): Promise<WebSource[]> {
  const data = await getJson<DdgAnswer>(
    `${DDG}?${qs({ q: query, format: 'json', no_html: '1', skip_disambig: '1', t: 'collavue' })}`,
    signal,
  );
  if (!data) return [];
  const out: WebSource[] = [];
  const answer = typeof data.Answer === 'string' ? data.Answer.trim() : '';
  if (answer)
    out.push({
      title: `DuckDuckGo: ${query}`,
      url: `https://duckduckgo.com/?q=${encodeURIComponent(query)}`,
      snippet: clip(answer, 400),
      site: 'DuckDuckGo',
    });
  if (data.AbstractText && data.AbstractURL?.startsWith('https://'))
    out.push({
      title: data.Heading || query,
      url: data.AbstractURL,
      snippet: clip(data.AbstractText, 600),
      site: data.AbstractSource || 'DuckDuckGo',
    });
  if (data.Definition && data.DefinitionURL?.startsWith('https://'))
    out.push({
      title: `${data.Heading || query} (definition)`,
      url: data.DefinitionURL,
      snippet: clip(data.Definition, 300),
      site: data.DefinitionSource || 'DuckDuckGo',
    });
  return out;
}

// ── Search and read ─────────────────────────────────────────────────────

/** Searches the web. Throws WebUnavailable when no source can be reached. */
export async function searchWeb(query: string, signal?: AbortSignal): Promise<WebSource[]> {
  const q = query.trim().slice(0, 200);
  if (!q) return [];
  if (Date.now() < offUntil) throw new WebUnavailable();
  const [ddg, wiki] = await Promise.allSettled([duckduckgo(q, signal), wikipedia(q, signal)]);
  if (signal?.aborted) throw new Error('Stopped.');
  if (ddg.status === 'rejected' && wiki.status === 'rejected') {
    if (isNetwork(ddg.reason) || isNetwork(wiki.reason) || ddg.reason?.name === 'AbortError') {
      offUntil = Date.now() + RETRY_MS;
      throw new WebUnavailable();
    }
    throw new Error('The search didn’t work. Try other words.');
  }
  offUntil = 0;
  const seen = new Set<string>();
  const merged: WebSource[] = [];
  for (const r of [
    ...(ddg.status === 'fulfilled' ? ddg.value : []),
    ...(wiki.status === 'fulfilled' ? wiki.value : []),
  ]) {
    const key = r.url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(r);
  }
  return merged.slice(0, 5);
}

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  rsquo: '’',
  lsquo: '‘',
  ldquo: '“',
  rdquo: '”',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  rupee: '₹',
  eacute: 'é',
  copy: '©',
};

/** The readable text of an HTML page: no scripts, styles, menus or tags. */
export function pageText(html: string): { title: string; text: string } {
  const title = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? '').trim();
  const body = html
    .replace(/<(script|style|noscript|svg|nav|footer|header|form|iframe)[\s\S]*?<\/\1>/gi, ' ')
    // HTML comments (written so the inlined preview bundle holds no comment marker).
    .replace(/<!-{2}[\s\S]*?-{2}>/g, ' ')
    .replace(/<(br|p|div|li|h[1-6]|tr|section|article)\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  const decode = (t: string) =>
    t
      .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
      .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
      .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m);
  const text = decode(body)
    .split('\n')
    .map((l) => l.replace(/[ \t\r\f\v]+/g, ' ').trim())
    .filter((l) => l.length > 1)
    .join('\n');
  return { title: decode(title), text };
}

/** Reads one page. Wikipedia pages come through its API; other sites only where fetch is allowed. */
export async function readPage(url: string, signal?: AbortSignal): Promise<WebPage> {
  const u = url.trim();
  if (!/^https:\/\/[^\s/]+\.[^\s/]+/i.test(u)) throw new Error('Give a full https:// link.');
  if (Date.now() < offUntil) throw new WebUnavailable();
  const wiki = u.match(/^https:\/\/(\w+)\.(?:m\.)?wikipedia\.org\/wiki\/([^#?]+)/);
  try {
    if (wiki) {
      const title = decodeURIComponent(wiki[2]).replace(/_/g, ' ');
      const data = await getJson<WikiPages>(
        `https://${wiki[1]}.wikipedia.org/w/api.php?${qs({
          action: 'query',
          prop: 'extracts',
          explaintext: '1',
          titles: title,
          redirects: '1',
          format: 'json',
          formatversion: '2',
          origin: '*',
        })}`,
        signal,
      );
      const page = data?.query?.pages?.[0];
      if (!page?.extract) throw new Error('That Wikipedia page wasn’t found.');
      return { title: page.title, url: u, text: clip(page.extract, 6000) };
    }
    const res = await get(u, signal);
    if (!res.ok) throw new Error(`The site answered with an error (${res.status}).`);
    const { title, text } = pageText(await res.text());
    if (text.length < 80) throw new Error('That page has no readable text.');
    return { title: title || u, url: u, text: clip(text, 6000) };
  } catch (e) {
    if (isNetwork(e)) {
      if (inBrowser && !wiki)
        throw new Error('This site can’t be read from a browser. Use the search snippets instead.');
      offUntil = Date.now() + RETRY_MS;
      throw new WebUnavailable();
    }
    throw e;
  }
}

/**
 * Whether the web can be reached from here, checked with one small request. A success holds for
 * the visit; after a failure (offline, or a viewer that blocks the network) it checks again a
 * minute later.
 */
export function checkWeb(): Promise<boolean> {
  if (!probe || (probeFailedAt && Date.now() - probeFailedAt > RETRY_MS)) {
    probeFailedAt = 0;
    probe = getJson<{ query?: unknown }>(
      `${WIKI}?${qs({ action: 'query', meta: 'siteinfo', format: 'json', origin: '*' })}`,
    )
      .then((d) => !!d)
      .catch(() => false)
      .then((ok) => {
        if (!ok) probeFailedAt = Date.now();
        return ok;
      });
  }
  return probe;
}

/** The site's name for a source chip: "en.wikipedia.org" → "wikipedia.org". */
export const siteOf = (url: string) =>
  url.replace(/^https?:\/\/(www\.|en\.|m\.)?/, '').split(/[/?#]/)[0];
