// How Collavue Guide learns in a workspace: facts the team tells it, answers they teach or like,
// what it finds on the web, questions it could not answer (which it then studies by itself),
// phrasings that belong to a guide note, and the way the team writes replies.
//
// Nothing here retrains a model. What is learned is kept with the workspace (on the device in the
// demo, on the server in production) and handed to every later answer, brief and reply.
import { firstName } from '../lib/format';
import { overlap, tokens, type Route } from './guide';
import type {
  AppState,
  Conversation,
  GuideLearning,
  GuideMemory,
  LearnedAnswer,
  StudyItem,
} from './types';

let seq = 0;
const lid = (prefix: string) =>
  `${prefix}-${Date.now().toString(36)}${(seq += 1).toString(36)}${Math.random().toString(36).slice(2, 5)}`;
const norm = (t: string) =>
  t
    .toLowerCase()
    .replace(/[^a-z0-9\u0900-\u097f₹ ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

export const EMPTY_LEARNING: GuideLearning = {
  memories: [],
  learned: [],
  unanswered: [],
  asked: 0,
  liked: 0,
  disliked: 0,
};

export const learningOf = (s: AppState): GuideLearning => s.guide ?? EMPTY_LEARNING;

/** How many things the Guide has learned, for badges and summaries. */
export const learnedCount = (g: GuideLearning) =>
  g.memories.length + g.learned.length + (g.routes?.length ?? 0);

/** Share of rated answers the team liked, or undefined before anything was rated. */
export const likedRate = (g: GuideLearning) =>
  g.liked + g.disliked ? Math.round((g.liked / (g.liked + g.disliked)) * 100) : undefined;

// ── Things the team tells the Guide ─────────────────────────────────────

const EXPLICIT =
  /^(?:please\s+)?(?:remember|note(?: down)?|keep in mind|don'?t forget|yaad rakh(?:o|na|iye)?|dhyan rakh(?:o|na|iye)?)(?:\s+(?:that|ki))?[\s:,-]+(.+)$/i;
const SELF =
  /\b(we|we're|we are|we've|our|ours|us|i|i'm|i am|my|hum|humara|hamara|humare|hamare|humari|hamari)\b/i;
const PREFERENCE =
  /\b(prefer|always|never|only|usually|don'?t|do not|avoid|budget|pay|paying|offer|sign off|sign-off|signoff|tone|call me|launch|launching|opening|target|audience|customers are|best ?seller|signature|max(imum)?|minimum|at least|at most|no more than|emoji|formal|casual|hinglish|reply|replies|barter|gifting|hamesha|kabhi|sirf|pasand|zyada|kam se kam)\b/i;
/** Instructions without "we" or "I": "Sign off emails as Priya", "Never promise free food". */
const IMPERATIVE =
  /^(?:please\s+)?(always|never|don'?t|do not|sign (?:off|emails|replies|messages)|use|avoid|keep|call me|address)\b/i;
const QUESTION_START =
  /^(how|what|why|when|where|which|who|whom|whose|can|could|should|would|will|do|does|did|is|are|am|was|were|have|has|kya|kaise|kitna|kitne|kab|kaun|kyun|kahan|brief|draft|write|tell|show|give|help|compare|check|research|find|look|rank|pick|choose|suggest|recommend|list|analy[sz]e|review|explain|summari[sz]e|evaluate|vet|search|shortlist|plan)\b/i;
const STYLE =
  /\b(sign off|sign-off|signoff|tone|emoji|emojis|formal|casual|reply|replies|greet|hinglish|address|call me)\b/i;

/** Whether something the team said is about how replies should sound. */
export const memoryKind = (text: string): GuideMemory['kind'] =>
  STYLE.test(text) ? 'style' : 'told';

function tidy(text: string): string {
  const t = text.trim().replace(/\s+/g, ' ');
  const cap = t.charAt(0).toUpperCase() + t.slice(1);
  return /[.!]$/.test(cap) ? cap : `${cap}.`;
}

/**
 * Splits a chat message into things to remember and the question that is left.
 * "Remember that…" always counts; otherwise a statement about the team's own way of working
 * ("We never pay above ₹10,000 a reel") counts when it is not a question.
 */
export function extractMemories(message: string): {
  memories: Pick<GuideMemory, 'text' | 'kind'>[];
  rest: string;
} {
  const memories: Pick<GuideMemory, 'text' | 'kind'>[] = [];
  const rest: string[] = [];
  const sentences = (message.match(/[^.!?\n]+[.!?]*/g) ?? []).map((x) => x.trim()).filter(Boolean);
  for (const sentence of sentences) {
    const explicit = sentence.match(EXPLICIT);
    const words = sentence.split(/\s+/).length;
    const plain = !sentence.endsWith('?') && words >= 3 && words <= 45;
    const statement =
      plain &&
      words >= 4 &&
      !QUESTION_START.test(sentence) &&
      SELF.test(sentence) &&
      PREFERENCE.test(sentence);
    const instruction =
      plain &&
      IMPERATIVE.test(sentence) &&
      !/^never ?mind\b/i.test(sentence) &&
      (STYLE.test(sentence) || PREFERENCE.test(sentence));
    if (explicit || statement || instruction) {
      const text = tidy(explicit ? explicit[1] : sentence);
      memories.push({ text, kind: memoryKind(text) });
    } else {
      rest.push(sentence);
    }
  }
  return { memories, rest: rest.join(' ') };
}

const GENERIC = new Set(['creator', 'collavue', 'roster', 'campaign', 'brand', 'team', 'post']);

/** Memories that bear on a question, best first. */
export function relevantMemories(g: GuideLearning, question: string): GuideMemory[] {
  const q = new Set(tokens(question).filter((t) => !GENERIC.has(t)));
  if (!q.size) return [];
  return g.memories
    .map((m) => ({ m, hits: tokens(m.text).filter((t) => q.has(t)).length }))
    .filter((x) => x.hits > 0)
    .sort((a, b) => b.hits - a.hits || b.m.at - a.m.at)
    .map((x) => x.m);
}

// ── Answers the team taught or liked ────────────────────────────────────

/** Taught or liked answers whose question shares enough words with this one, best first. */
export function similarLearned(
  g: GuideLearning,
  question: string,
  audience: 'brand' | 'creator',
  min = 0.3,
): LearnedAnswer[] {
  const q = new Set(tokens(question));
  if (!q.size) return [];
  return g.learned
    .map((a) => {
      const l = new Set(tokens(a.question));
      const score = l.size ? overlap(q, l) + (a.audience === audience ? 0.05 : 0) : 0;
      return { a, score };
    })
    .filter((x) => x.score >= min)
    .sort((x, y) => y.score - x.score)
    .map((x) => x.a);
}

/** How long an answer found on the web is reused before the Guide looks it up again. */
export const WEB_FRESH_MS = 3 * 24 * 60 * 60 * 1000;
/** Most web answers kept, so they never crowd out what the team taught. */
const WEB_KEEP = 25;

/** Questions about what is happening now, which always get a fresh look. */
const FRESH = /\b(latest|today|now|current(ly)?|news|this (week|month|year)|abhi|aaj)\b/i;

/**
 * A taught, liked, studied or recent web answer for a question asked before in other words, if
 * any. Web answers older than a few days, or questions about "latest" or "today", are looked up
 * again.
 */
export function findLearned(
  g: GuideLearning,
  question: string,
  audience: 'brand' | 'creator',
  now = Date.now(),
): LearnedAnswer | undefined {
  return similarLearned(g, question, audience, 0.6).find(
    (a) => a.source !== 'web' || (now - a.at < WEB_FRESH_MS && !FRESH.test(question)),
  );
}

// ── How the team writes ─────────────────────────────────────────────────

export interface ReplyStyle {
  /** Replies the team sent that the style is based on. */
  samples: number;
  greeting: 'Hi' | 'Hey' | 'Hello';
  usesName: boolean;
  exclaims: boolean;
  emoji: boolean;
  formal: boolean;
  avgWords: number;
  signOff: string;
  /** Style rules the team told the Guide, word for word. */
  rules: string[];
}

const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

function signOffFrom(rules: string[], brand: string): string {
  for (const r of rules) {
    const m = r.match(
      /sign(?:[ -]?off)?(?: (?:emails?|replies|messages))? (?:as|with)\s+(.+?)\.?$/i,
    );
    if (m) {
      const who = m[1].replace(/^["“']|["”']$/g, '').trim();
      // "Cheers, Priya" is a whole closing; "Priya, June Street Café" is a signature.
      if (/^(warm(ly| regards)?|regards|best|thanks|thank you|cheers|sincerely|love)\b/i.test(who))
        return who.replace(/,\s*/, ',\n');
      return `Warm regards,\n${who.replace(/,\s*/g, '\n')}`;
    }
  }
  return `Warm regards,\n${brand} PR`;
}

/** Learned from every reply the team has sent (not auto-replies), plus style rules they gave. */
export function replyStyle(s: AppState): ReplyStyle {
  const sent: { body: string; conv: Conversation }[] = [];
  for (const conv of s.conversations)
    for (const m of conv.messages)
      if (m.direction === 'out' && !m.auto) sent.push({ body: m.body, conv });
  const rules = learningOf(s)
    .memories.filter((m) => m.kind === 'style')
    .map((m) => m.text);
  const ruleText = rules.join(' ').toLowerCase();

  const greetings = { Hi: 0, Hey: 0, Hello: 0 };
  let named = 0;
  let exclaims = 0;
  let emoji = 0;
  let words = 0;
  for (const { body, conv } of sent) {
    const g = body.trim().match(/^(hi|hey|hello)\b/i)?.[1];
    if (g) greetings[(g[0].toUpperCase() + g.slice(1).toLowerCase()) as keyof typeof greetings]++;
    if (body.includes(firstName(conv.contact.name))) named++;
    if (body.includes('!')) exclaims++;
    if (EMOJI.test(body)) emoji++;
    words += body.split(/\s+/).length;
  }
  const n = sent.length;
  const formal = /\bformal\b/.test(ruleText) && !/\bnot formal\b/.test(ruleText);
  const casual = /\b(casual|friendly|informal)\b/.test(ruleText);
  const noEmoji = /\b(no|never|don'?t use|avoid|without)\b[^.]*emoji/.test(ruleText);
  const wantsEmoji = !noEmoji && /emoji/.test(ruleText);
  let greeting = (Object.entries(greetings).sort((a, b) => b[1] - a[1])[0]?.[0] ??
    'Hi') as ReplyStyle['greeting'];
  if (formal) greeting = 'Hello';
  else if (casual && greeting === 'Hello') greeting = 'Hi';

  return {
    samples: n,
    greeting,
    usesName: n ? named / n >= 0.3 : true,
    exclaims: formal ? false : n ? exclaims / n >= 0.35 : true,
    emoji: wantsEmoji || (!noEmoji && n > 0 && emoji / n >= 0.3),
    formal,
    avgWords: n ? Math.round(words / n) : 0,
    signOff: signOffFrom(rules, s.workspace.name),
    rules,
  };
}

/** One line describing the style, for the "What Guide has learned" screen. */
export function describeStyle(st: ReplyStyle): string[] {
  const out = [
    `Starts with “${st.greeting}”${st.usesName ? ' and the creator’s first name' : ''}`,
    st.exclaims ? 'Warm and upbeat, with the odd exclamation mark' : 'Calm, no exclamation marks',
    st.avgWords ? `Short: about ${st.avgWords} words on WhatsApp` : 'Short and to the point',
    st.emoji ? 'Uses an emoji now and then' : 'No emoji',
    `Emails end with “${st.signOff.replace('\n', ' ')}”`,
  ];
  if (st.formal) out.push('Formal tone, as you asked');
  return out;
}

/** Puts a reply into the team's voice: greeting, name, punctuation, emoji, and email sign-off. */
export function inStyle(
  st: ReplyStyle,
  core: string,
  opts: { channel: 'whatsapp' | 'email'; name: string },
): string {
  let line = core.trim();
  if (!st.exclaims) line = line.replace(/!/g, '.');
  if (st.emoji && !EMOJI.test(line)) line = `${line} 🙂`;
  if (opts.channel === 'email') {
    const name = opts.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    // The greeting already names them: "Hi Neha, Thanks for reaching out!" not "…out, Neha!".
    const body = line
      .replace(new RegExp(`^(Hi|Hey|Hello),? ${name}[!.,]?\\s*`), '')
      .replace(new RegExp(`^([^.!?\\n]*?),? ${name}([!.?])`), '$1$2');
    const open = st.usesName ? `${st.greeting} ${opts.name},` : `${st.greeting},`;
    return `${open}\n\n${body.charAt(0).toUpperCase()}${body.slice(1)}\n\n${st.signOff}`;
  }
  return line;
}

// ── Changes (pure: they return the new learning) ────────────────────────

export function addMemories(
  g: GuideLearning,
  items: Pick<GuideMemory, 'text' | 'kind'>[],
  at: number,
): { guide: GuideLearning; added: GuideMemory[] } {
  const known = new Set(g.memories.map((m) => norm(m.text)));
  const added: GuideMemory[] = [];
  for (const it of items) {
    if (known.has(norm(it.text))) continue;
    known.add(norm(it.text));
    added.push({ id: lid('mem'), text: it.text, kind: it.kind, at });
  }
  return { guide: { ...g, memories: [...added, ...g.memories].slice(0, 40) }, added };
}

/** Adds memories made earlier (with their ids), skipping any the workspace already has. */
export function mergeMemories(g: GuideLearning, added: GuideMemory[]): GuideLearning {
  const known = new Set(g.memories.map((m) => norm(m.text)));
  const fresh = added.filter((m) => !known.has(norm(m.text)));
  return fresh.length ? { ...g, memories: [...fresh, ...g.memories].slice(0, 40) } : g;
}

export const forgetMemories = (g: GuideLearning, ids: string[]): GuideLearning => ({
  ...g,
  memories: g.memories.filter((m) => !ids.includes(m.id)),
});

export const byTeam = (l?: LearnedAnswer) => l?.source === 'taught' || l?.source === 'liked';

/**
 * Saves a taught, liked, studied or web answer, replacing an earlier one for the same question.
 * What the Guide found or studied by itself never replaces an answer the team taught or liked.
 */
export function addLearned(
  g: GuideLearning,
  item: Pick<LearnedAnswer, 'question' | 'answer' | 'audience' | 'source' | 'links' | 'via'>,
  at: number,
): GuideLearning {
  const key = norm(item.question);
  const same = g.learned.find((l) => norm(l.question) === key);
  if (!byTeam(item as LearnedAnswer) && byTeam(same)) return g;
  const rest = g.learned.filter((l) => norm(l.question) !== key);
  let learned = [{ id: lid('ans'), uses: 0, at, ...item }, ...rest];
  const web = learned.filter((l) => l.source === 'web');
  if (web.length > WEB_KEEP) {
    const drop = new Set(web.slice(WEB_KEEP).map((l) => l.id));
    learned = learned.filter((l) => !drop.has(l.id));
  }
  return {
    ...g,
    learned: learned.slice(0, 60),
    unanswered:
      item.source === 'web' ? g.unanswered : g.unanswered.filter((u) => norm(u.question) !== key),
  };
}

export const forgetLearned = (g: GuideLearning, id: string): GuideLearning => ({
  ...g,
  learned: g.learned.filter((l) => l.id !== id),
});

export const markUsed = (g: GuideLearning, id: string): GuideLearning => ({
  ...g,
  learned: g.learned.map((l) => (l.id === id ? { ...l, uses: l.uses + 1 } : l)),
});

/** The team keeps what the Guide studied by itself: from then on it counts as a liked answer. */
export const keepStudied = (g: GuideLearning, id: string, answer?: string): GuideLearning => ({
  ...g,
  learned: g.learned.map((l) =>
    l.id === id ? { ...l, source: 'liked', answer: answer?.trim() || l.answer } : l,
  ),
});

// ── Studying by itself ──────────────────────────────────────────────────

/** Gives up on a question after this many tries; the team can still answer it. */
export const MAX_TRIES = 3;
/** Waits this long before trying a question again. */
export const RETRY_MS = 6 * 60 * 60 * 1000;

/**
 * Puts a question on the study list: one it couldn't answer, or one whose answer the team
 * marked 👎 (kept, so the Guide doesn't give that answer again).
 */
export function queueStudy(
  g: GuideLearning,
  question: string,
  at: number,
  opts: { reason?: StudyItem['reason']; audience?: StudyItem['audience']; bad?: string } = {},
): GuideLearning {
  const key = norm(question);
  if (!key) return g;
  const same = g.unanswered.find((u) => norm(u.question) === key);
  if (same) {
    // Disliked beats unanswered: it carries the answer to avoid. A new reason means a fresh start.
    if (opts.reason !== 'disliked') return g;
    return {
      ...g,
      unanswered: g.unanswered.map((u) =>
        u.id === same.id
          ? { ...u, reason: 'disliked', bad: opts.bad ?? u.bad, tries: 0, lastTry: undefined }
          : u,
      ),
    };
  }
  const item: StudyItem = {
    id: lid('q'),
    question: question.trim(),
    at,
    reason: opts.reason ?? 'unanswered',
    audience: opts.audience,
    bad: opts.bad,
  };
  return { ...g, unanswered: [item, ...g.unanswered].slice(0, 20) };
}

export const addUnanswered = (g: GuideLearning, question: string, at: number) =>
  queueStudy(g, question, at, { reason: 'unanswered' });

export const dismissUnanswered = (g: GuideLearning, id: string): GuideLearning => ({
  ...g,
  unanswered: g.unanswered.filter((u) => u.id !== id),
});

/** Questions due for study now, oldest first. */
export function dueForStudy(g: GuideLearning, now: number): StudyItem[] {
  return g.unanswered
    .filter((u) => (u.tries ?? 0) < MAX_TRIES && (!u.lastTry || now - u.lastTry >= RETRY_MS))
    .sort((a, b) => a.at - b.at);
}

/** Notes a try that found nothing, so it waits before trying again. */
export const markTried = (g: GuideLearning, id: string, now: number): GuideLearning => ({
  ...g,
  lastStudyAt: now,
  unanswered: g.unanswered.map((u) =>
    u.id === id ? { ...u, tries: (u.tries ?? 0) + 1, lastTry: now } : u,
  ),
});

/** Saves what the Guide worked out for a study item, and takes it off the list. */
export function learnStudied(
  g: GuideLearning,
  item: StudyItem,
  found: { answer: string; via: LearnedAnswer['via']; links?: LearnedAnswer['links'] },
  now: number,
): GuideLearning {
  const next = addLearned(
    g,
    {
      question: item.question,
      answer: found.answer,
      audience: item.audience ?? 'brand',
      source: 'studied',
      via: found.via,
      links: found.links,
    },
    now,
  );
  return {
    ...next,
    studied: (g.studied ?? 0) + 1,
    lastStudyAt: now,
    unanswered: next.unanswered.filter((u) => u.id !== item.id),
  };
}

// ── Phrasings that belong to a note ─────────────────────────────────────

/** Remembers that a question, in these words, is answered by a note. */
export function addRoute(g: GuideLearning, q: string, article: string, at: number): GuideLearning {
  const key = norm(q);
  if (!key || !tokens(q).length) return g;
  const rest = (g.routes ?? []).filter((r) => norm(r.q) !== key);
  return {
    ...g,
    routes: [{ id: lid('rt'), q: q.trim(), article, at }, ...rest].slice(0, 40),
    // It now knows the answer, so the question comes off the study list.
    unanswered: g.unanswered.filter((u) => norm(u.question) !== key),
  };
}

export const forgetRoute = (g: GuideLearning, id: string): GuideLearning => ({
  ...g,
  routes: (g.routes ?? []).filter((r) => r.id !== id),
});

/** The workspace's learned phrasings, for search(). */
export const routesOf = (g: GuideLearning): Route[] =>
  (g.routes ?? []).map(({ q, article }) => ({ q, article }));

/** A short summary of what has been learned, for the chat. */
export function learningSummary(
  g: GuideLearning,
  st: ReplyStyle,
  insights: { text: string }[] = [],
): string {
  const lines: string[] = [];
  if (insights.length) {
    lines.push(`**Worked out from your data (${insights.length})**`);
    for (const i of insights.slice(0, 3)) lines.push(`- ${i.text}`);
    lines.push('');
  }
  if (!g.memories.length && !g.learned.length) {
    lines.push(
      'Nothing yet. Tell me things about your brand (“We never pay more than ₹10,000 a reel”), correct my answers with 👎, or tap 👍 on answers you like, and I’ll use them from then on. I also keep what I look up on the web for a few days.',
    );
  } else {
    if (g.memories.length) {
      lines.push(`**What you told me (${g.memories.length})**`);
      for (const m of g.memories.slice(0, 5)) lines.push(`- ${m.text}`);
      if (g.memories.length > 5) lines.push(`- …and ${g.memories.length - 5} more`);
    }
    const team = g.learned.filter(byTeam);
    const web = g.learned.filter((l) => l.source === 'web');
    const studied = g.learned.filter((l) => l.source === 'studied');
    if (team.length) {
      lines.push('', `**Answers your team taught or liked (${team.length})**`);
      for (const l of team.slice(0, 3)) lines.push(`- ${l.question}`);
    }
    if (studied.length) {
      lines.push('', `**Studied by myself, for you to check (${studied.length})**`);
      for (const l of studied.slice(0, 3)) lines.push(`- ${l.question}`);
    }
    if (web.length) {
      lines.push('', `**Looked up on the web (${web.length})**`);
      for (const l of web.slice(0, 3)) lines.push(`- ${l.question}`);
    }
  }
  lines.push('', `**How you write to creators** (from ${st.samples} sent replies)`);
  for (const d of describeStyle(st).slice(0, 4)) lines.push(`- ${d}`);
  return lines.join('\n').trim();
}
