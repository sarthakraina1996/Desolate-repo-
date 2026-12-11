// Collavue Guide: an assistant that answers like Claude, grounded in the brand's own data,
// BrainADZ's guide notes and the live web.
//
// The notes are in knowledge/*.md (edited in Google Drive, built into articles.json).
// Answers come from Claude when the web demo runs inside a Claude viewer that allows it, with
// page tools for the workspace's numbers, the notes, memory and web search (see web.ts).
// Without Claude (the native demo, tests) the Guide answers from the best-matching note, or a
// web lookup when no note covers the question. In production the AI answer comes from
// BrainADZ's backend with the same notes, tools and Claude's own web search.
import knowledge from '../knowledge/articles.json';
import { compactIndian, fmtDay, fmtShort } from '../lib/format';
import { PLANS } from './plans';
import { collabsForCampaign, isPro } from './selectors';
import { STAGE_LABEL, type AppState } from './types';
import type { FitSummary } from './research';
import type { WebSource } from './web';

export type ArticleAudience = 'brand' | 'creator' | 'both';
export type GuideAudience = 'brand' | 'creator';

export interface GuideAction {
  label: string;
  href: string;
}

export interface Article {
  id: string;
  title: string;
  audience: ArticleAudience;
  topic: string;
  keywords: string[];
  questions: string[];
  actions: GuideAction[];
  body: string;
}

export const ARTICLES: Article[] = knowledge.articles as Article[];
export const KNOWLEDGE_UPDATED: string = knowledge.updated;
/** Where the team edits the notes. Set when the Drive folder is created. */
export const KNOWLEDGE_FOLDER = {
  name: 'Collavue Guide · training data',
  url: 'https://drive.google.com/drive/folders/1JHdgn9zOmDCKeu3q5lyiSVBt7ghxr240',
};

export const articleById = (id: string) => ARTICLES.find((a) => a.id === id);

/** Topics in note order, with the how-to-use-Collavue notes last. */
export const TOPICS: string[] = [...new Set(ARTICLES.map((a) => a.topic))].sort(
  (a, b) => Number(a === 'Using Collavue') - Number(b === 'Using Collavue'),
);

// ── Search ──────────────────────────────────────────────────────────────

const STOP = new Set(
  (
    "a an the is are am was were be been do does did i im i'm me my we our us you your to for of in on at by " +
    'and or if so it its this that these those how what which who when where why should can could would will ' +
    'with about from into as any some there their them they he she his her get got need want please tell me ' +
    'kya hai hain ka ki ke ko mein me se aur kaise karna kare karte karu kar bhi toh ye yeh wo woh hum mujhe ' +
    'chahiye dena hota hoti milta milega kab kaun sakta sakte wala wali liye pe par ek koi'
  ).split(' '),
);

/** Words that mean the same thing for search, on both sides. */
const SAME: Record<string, string> = {
  influencer: 'creator',
  influencers: 'creator',
  creators: 'creator',
  blogger: 'creator',
  youtuber: 'creator',
  insta: 'instagram',
  ig: 'instagram',
  collab: 'collaboration',
  collabs: 'collaboration',
  paise: 'price',
  paisa: 'price',
  likhna: 'write',
  kitna: 'price',
  kitne: 'price',
  charge: 'price',
  charges: 'price',
  fee: 'price',
  fees: 'price',
  rate: 'price',
  rates: 'price',
  pricing: 'price',
  pay: 'price',
  paying: 'price',
  payment: 'price',
  budget: 'price',
  disclose: 'disclosure',
  disclosing: 'disclosure',
  label: 'disclosure',
  labelling: 'disclosure',
  labeling: 'disclosure',
  bots: 'fake',
  bot: 'fake',
  wa: 'whatsapp',
  shooting: 'shoot',
  film: 'shoot',
  filming: 'shoot',
  dhundhe: 'find',
  dhundna: 'find',
  search: 'find',
  discover: 'find',
  results: 'result',
  report: 'result',
  roi: 'result',
  measure: 'result',
  dm: 'message',
  outreach: 'message',
  approach: 'message',
  gifts: 'gift',
  freebies: 'gift',
  hamper: 'gift',
  contract: 'agreement',
};

function stem(w: string): string {
  if (w.length > 5 && w.endsWith('ing')) return w.slice(0, -3);
  if (w.length > 4 && w.endsWith('ies')) return w.slice(0, -3) + 'y';
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1);
  return w;
}

export function tokens(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.toLowerCase().split(/[^a-z0-9₹#]+/)) {
    const w = raw.replace(/^#/, '');
    if (!w || STOP.has(w)) continue;
    const t = SAME[w] ?? SAME[stem(w)] ?? stem(w);
    if (!STOP.has(t)) out.push(t);
  }
  return out;
}

/** The words of a question that carry its meaning, as written: for web search queries. */
export function keywords(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9₹#\u0900-\u097f]+/)
    .filter((w) => w && !STOP.has(w));
}

interface Indexed {
  article: Article;
  fields: { set: Set<string>; weight: number }[];
  phrases: string[];
}

const INDEX: Indexed[] = ARTICLES.map((a) => ({
  article: a,
  fields: [
    { set: new Set(tokens(a.title)), weight: 3 },
    { set: new Set(tokens(a.keywords.join(' '))), weight: 2.5 },
    { set: new Set(tokens(a.questions.join(' '))), weight: 2 },
    { set: new Set(tokens(a.topic)), weight: 1.5 },
    { set: new Set(tokens(a.body)), weight: 1 },
  ],
  phrases: a.keywords.map((k) => tokens(k).join(' ')).filter((k) => k.includes(' ')),
}));

const IDF = (() => {
  const df = new Map<string, number>();
  for (const it of INDEX) {
    const all = new Set(it.fields.flatMap((f) => [...f.set]));
    for (const t of all) df.set(t, (df.get(t) ?? 0) + 1);
  }
  const n = INDEX.length;
  return (t: string) => Math.log(1 + n / (df.get(t) ?? n * 4));
})();

export interface Match {
  article: Article;
  score: number;
  /** Share of the question's words this note matched. */
  coverage: number;
}

/** Below this the Guide says it has no note on the question. */
export const MIN_SCORE = 2.2;

/**
 * A phrasing the Guide has learned belongs to a note: from a 👍 on an answer that used it, from
 * studying a question, or from testing itself on the notes' own sample questions.
 */
export interface Route {
  q: string;
  article: string;
}

/** How alike two questions are: the share of words they have in common, from both sides. */
export function overlap(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  const shared = [...a].filter((t) => b.has(t)).length;
  return Math.min(shared / a.size, shared / b.size);
}

/** A route counts when the question shares this much with it. */
const ROUTE_MIN = 0.6;

function rank(question: string, audience: GuideAudience, routes: Route[]): Match[] {
  const q = [...new Set(tokens(question))];
  const joined = ` ${tokens(question).join(' ')} `;
  if (!q.length) return [];
  const qs = new Set(q);
  const boost = new Map<string, number>();
  for (const r of routes) {
    const sim = overlap(qs, new Set(tokens(r.q)));
    if (sim >= ROUTE_MIN) boost.set(r.article, Math.max(boost.get(r.article) ?? 0, sim));
  }
  return INDEX.map((it) => {
    let score = 0;
    let hit = 0;
    for (const t of q) {
      const w = Math.max(0, ...it.fields.filter((f) => f.set.has(t)).map((f) => f.weight));
      score += w * IDF(t);
      if (w) hit++;
    }
    for (const p of it.phrases) if (joined.includes(` ${p} `)) score += 3;
    const a = it.article.audience;
    if (a !== 'both') score *= a === audience ? 1.1 : 0.8;
    let coverage = hit / q.length;
    const learned = boost.get(it.article.id);
    if (learned) {
      // A learned phrasing lifts its note above the rest and counts as covering the question.
      score += 8 * learned;
      coverage = Math.max(coverage, learned);
    }
    return { article: it.article, score, coverage };
  })
    .filter((m) => m.score > 0)
    .sort((a, b) => b.score - a.score);
}

// ── Self-check ──────────────────────────────────────────────────────────
// When the app starts, the Guide tests itself on every note's own sample questions. Where the
// closest note isn't the one the question belongs to, it learns that phrasing, so the next person
// who asks it gets the right note.

const audienceOf = (a: Article): GuideAudience => (a.audience === 'creator' ? 'creator' : 'brand');

function selfCheck() {
  const misses: (Route & { got?: string })[] = [];
  let total = 0;
  for (const a of ARTICLES)
    for (const q of a.questions) {
      total += 1;
      const top = rank(q, audienceOf(a), [])[0];
      if (top?.article.id !== a.id) misses.push({ q, article: a.id, got: top?.article.id });
    }
  const routes: Route[] = misses.map(({ q, article }) => ({ q, article }));
  let still = 0;
  for (const m of misses) {
    const a = articleById(m.article)!;
    if (rank(m.q, audienceOf(a), routes)[0]?.article.id !== a.id) still += 1;
  }
  return {
    notes: ARTICLES.length,
    total,
    /** Sample questions the notes answered correctly on their own. */
    right: total - misses.length,
    /** Ones the Guide fixed by learning the phrasing. */
    fixed: misses.length - still,
    misses,
    routes,
  };
}

/** The Guide's test of itself on the notes' sample questions, run once at start-up. */
export const SELF_CHECK = selfCheck();

/**
 * The notes closest to a question, best first. `routes` are phrasings this workspace taught the
 * Guide; the ones it learned from testing itself always apply.
 */
export function search(
  question: string,
  audience: GuideAudience,
  limit = 4,
  routes: Route[] = [],
): Match[] {
  return rank(question, audience, [...SELF_CHECK.routes, ...routes]).slice(0, limit);
}

// ── Answers ─────────────────────────────────────────────────────────────

export interface GuideMessage {
  id: string;
  role: 'user' | 'guide';
  text: string;
  /** Guide notes the answer drew on, best first. */
  sources?: string[];
  /** Web pages the answer drew on. */
  links?: WebSource[];
  actions?: GuideAction[];
  /**
   * ai: Claude wrote it. notes: a guide note. data: a brief from the workspace's own data.
   * learned: an answer the team taught or liked, one saved from a web search, or one the Guide
   * studied by itself.
   * memory: the Guide noting what it was told. web: a web lookup without AI.
   */
  mode?: 'ai' | 'notes' | 'data' | 'learned' | 'memory' | 'web';
  status?: 'thinking' | 'streaming' | 'done';
  /** What the Guide is doing right now, e.g. "Searching the web for …". */
  activity?: string;
  /** Short note under the answer, e.g. why it fell back to the guide notes. */
  note?: string;
  /** Whether the answer is worth sending to a creator. */
  shareable?: boolean;
  audience?: GuideAudience;
  /** The question this answers, kept so a liked or corrected answer can be learned. */
  question?: string;
  /** Pick one to carry on, e.g. which campaign. */
  choices?: { label: string; question: string }[];
  /** Suggested next questions. */
  followups?: string[];
  feedback?: 'up' | 'down';
  /** Show the box where the team writes the answer they want instead. */
  teaching?: boolean;
  /** Memories saved from this message, for Undo. */
  memoryIds?: string[];
  /** Creators researched for this answer, shown as fit cards. */
  fits?: FitSummary[];
  /** The saved answer this reuses, so 👍 or 👎 can keep or demote it. */
  learnedId?: string;
  /** A note opened from an answer that missed this question: 👍 teaches the Guide the phrasing. */
  routeFrom?: string;
}

const GREETING =
  /^(hi+|hello|hey|hii+|namaste|namaskar|good (morning|afternoon|evening))\b[!. ]*$/i;
const THANKS = /^(thanks?|thank you|thx|ty|shukriya|dhanyavaad|ok(ay)?|great|cool|nice)\b[!. ]*$/i;

export const STARTERS: Record<GuideAudience, string[]> = {
  brand: [
    'Is @delhifoodwalks right for us?',
    'How do I choose an influencer agency?',
    'How much should I pay a micro influencer?',
    'How should a gifted post be labelled?',
  ],
  creator: [
    'How do I make a good café reel?',
    'What should my media kit include?',
    'How much should I charge as a creator?',
    'Checklist before I post a sponsored reel?',
  ],
};

/** The answer straight from the notes: used offline, and whenever AI is unavailable. */
export function noteAnswer(
  question: string,
  audience: GuideAudience,
  routes: Route[] = [],
): Omit<GuideMessage, 'id'> {
  const trimmed = question.trim();
  if (GREETING.test(trimmed)) {
    return {
      role: 'guide',
      mode: 'notes',
      status: 'done',
      text:
        audience === 'creator'
          ? 'Hi! I’m Collavue Guide. Ask me about reels, media kits, rates or posting checklists, and you can send any answer to a creator’s chat.'
          : 'Hi! I’m Collavue Guide. Ask me about finding creators, pricing, briefs, disclosure rules, results, or how to do something in Collavue.',
    };
  }
  if (THANKS.test(trimmed)) {
    return {
      role: 'guide',
      mode: 'notes',
      status: 'done',
      text: 'Happy to help. Ask me anything else.',
    };
  }
  const matches = search(trimmed, audience, 4, routes);
  const best = matches[0];
  if (!best || best.score < MIN_SCORE || (best.coverage < 0.6 && best.score < 12)) {
    return {
      role: 'guide',
      mode: 'notes',
      status: 'done',
      text: 'I don’t have a guide note on that yet. I can help with finding creators, pricing and barter, briefs and drafts, disclosure rules, tax basics, results, and using Collavue. Try one of these, or ask your BrainADZ team to add a note.',
      sources: matches.slice(0, 2).map((m) => m.article.id),
    };
  }
  const related = matches
    .slice(1)
    .filter((m) => m.score >= best.score * 0.45)
    .map((m) => m.article.id);
  return {
    role: 'guide',
    mode: 'notes',
    status: 'done',
    text: best.article.body,
    sources: [best.article.id, ...related].slice(0, 3),
    actions: best.article.actions,
    shareable: best.article.audience !== 'brand' || audience === 'creator',
  };
}

/** What Claude gets to know about the brand's own workspace, so answers can be specific. */
export function workspaceFacts(s: AppState, now: number): string {
  const line = (c: AppState['creators'][number]) =>
    `${c.name} (${c.handle}), ${c.niche}, ${c.city}${c.followers ? `, ${compactIndian(c.followers)} followers` : ''}`;
  const agencies = (s.agencies ?? [])
    .map((a) => {
      const roster = s.creators.filter((c) => c.agencyId === a.id);
      return `- ${a.name}, ${a.city}. Contact ${a.contact.name} (${a.contact.role}). ${a.feePercent}% fee, included in quotes. Roster: ${
        roster.map((c) => line(c)).join('; ') || 'none added'
      }`;
    })
    .join('\n');
  const unsigned = s.creators
    .filter((c) => !c.agencyId || !(s.agencies ?? []).some((a) => a.id === c.agencyId))
    .map((c) => `- ${line(c)}`)
    .join('\n');
  const campaigns = s.campaigns
    .map((c) => {
      const collabs = collabsForCampaign(s, c.id);
      const stages = collabs
        .map((x) => {
          const cr = s.creators.find((c) => c.id === x.creatorId);
          const via = (s.agencies ?? []).find((a) => a.id === cr?.agencyId);
          return `${cr?.name ?? 'Creator'}${via ? ` via ${via.name}` : ''}: ${STAGE_LABEL[x.stage]}`;
        })
        .join('; ');
      return `- ${c.name}, ${fmtShort(c.startDate)} to ${fmtShort(c.endDate)}, budget ₹${compactIndian(c.budget)}. ${stages}`;
    })
    .join('\n');
  return [
    `Brand: ${s.workspace.name}, ${s.workspace.city}. Today is ${fmtDay(now)}.`,
    `Plan: ${s.subscription.plan}${isPro(s) ? '' : ' (Studio Pro features are not on this plan)'}.`,
    `Agencies the brand books through (each with its roster of creators):\n${agencies || '- none yet'}`,
    unsigned ? `Creators not on an agency's roster:\n${unsigned}` : '',
    `Campaigns:\n${campaigns}`,
  ]
    .filter(Boolean)
    .join('\n');
}
const APP_FACTS = `Collavue is a mobile app for Indian cafés and restaurants to run influencer PR. The brand books creators only through influencer and talent agencies, never directly: each agency has a contact (talent manager), a management fee included in its quotes, and a roster of creators. Tabs: Today (work queue: new messages from agencies, drafts to review, live links to add, follow-ups due), Agencies (each agency's contact, terms, notes, roster of creators, fit check and bookings; Check an agency; Compare agencies; Add agency; Add creator to a roster; Check one creator by Instagram handle), Campaigns (New campaign; Book through an agency: choose the agency, then pick creators from its roster; per-creator booking agreement with the agency's quote; stages Shortlisted, Contacted, Confirmed, Draft received, Changes requested, Approved, Published; PR kits; report with spend, reach and engagements), Inbox (WhatsApp and email from agencies together, each thread with an agency contact about one of its creators; replies stay on the same channel; ··· menu has Add to draft review, Set follow-up, Mark as unread; private notes; Link to agency for an unknown sender), Account (plan, connected channels, team). Customer loyalty: points, visits or cashback; Record a bill by mobile number; redeem rewards. Plans: ${PLANS.studio.name} ₹${PLANS.studio.price} a month; ${PLANS.pro.name} ₹${PLANS.pro.price} a month adds creator codes with footfall, agency and creator scorecards, Instagram results, deadline reminders, suggested replies and summaries, and Loyalty Pro. Collavue Guide (you) is on every plan.`;

function rules(audience: GuideAudience, web: boolean) {
  return `You are Collavue Guide, the AI assistant inside Collavue, an influencer PR app made by BrainADZ for Indian cafés and restaurants. Work the way Claude does: help with whatever the person asks, clearly, warmly and accurately. That includes influencer marketing and social media, captions and messages, menus, offers and events, running a café, business and tax basics, general knowledge, maths, translation and anything else. Right now you are helping ${
    audience === 'creator'
      ? 'with agencies in mind: the advice may be sent to an agency to pass on to its creators, so write it for the agency and its creators'
      : 'the brand team'
  }. The brand books creators through influencer agencies, not directly: messages, briefs, quotes and agreements go to the agency's contact, about the creator on their roster.

Where answers come from, most trusted first:
1. WHAT THE TEAM TOLD YOU and TEAM ANSWERS come from this brand's own team: follow them over general advice.
2. This brand's own data: the WORKSPACE facts, the get_brief tool for exact numbers about its day, campaigns, agencies and creators, and check_agency for whether an agency's roster suits the brand. Never guess figures.
3. GUIDE NOTES: BrainADZ's checked advice. Prefer them on the topics they cover; use search_guide_notes if the notes below don't cover the question.
${
  web
    ? `4. The live web: call search_web for anything recent or that changes (news, trends, platform features, laws and rules, prices, dates, people, places, events, statistics) and for anything you aren't sure of. Call read_web_page when a result's snippet isn't enough. Say where a fact comes from in a few words ("Wikipedia says…"). Don't write links: the app lists the pages you used.
5. What you already know. If search_web says live search isn't available, answer from what you know and say once, briefly, that it may be out of date.`
    : `4. What you already know. Live web search isn't available here, so for anything recent or that changes (news, trends, platform features, rules, prices), answer from what you know and say once, briefly, that it may be out of date.`
}

How to write:
- Answer the question first, then the detail. Match the length to the question: a sentence or two for a simple fact, up to about 200 words for advice, longer only for templates, plans or when asked.
- Plain text for a phone screen: short paragraphs, "- " bullets, **bold** for a few key words. No headings, tables or links.
- Use Indian context unless asked otherwise: rupees (₹), Indian cities, ASCI and Indian law.
- For legal, tax or health questions, give the basics and suggest confirming with ASCI's current guidelines, a CA or a lawyer.
- Be honest. If you don't know, or sources disagree, say so. Never make up numbers, names, handles, quotes or links.
- Only mention Collavue features that are in APP FACTS. Never invent buttons or features.
- Reply in the language and script the person writes in (English, Hindi or Hinglish).
- When the person states a lasting fact or preference about their brand (not a question), call remember.

APP FACTS:
${APP_FACTS}`;
}

/** The turns sent to Claude: instructions and notes first, then the recent chat, ending on the question. */
export interface PromptExtras {
  /** Facts and preferences the team told the Guide. */
  memories?: string[];
  /** How the team writes replies. */
  style?: string[];
  /** Answers the team taught or liked, for similar questions. */
  learned?: { question: string; answer: string }[];
  /** What earlier web searches found for similar questions. */
  web?: { question: string; answer: string; at: number }[];
  /** Whether live web search is available for this answer. */
  live?: boolean;
  /** Creator research for the creator asked about, with instructions. */
  research?: string;
  /** Patterns Collavue worked out from this brand's own records. */
  insights?: string[];
  /** Set when the Guide is studying a question by itself, with why it's studying it. */
  study?: string;
}

export function buildPrompt(
  s: AppState,
  now: number,
  history: GuideMessage[],
  question: string,
  audience: GuideAudience,
  notes: Article[],
  extras: PromptExtras = {},
): { role: 'user' | 'assistant'; content: string }[] {
  const notesText = notes
    .map(
      (a, i) =>
        `[${i + 1}] ${a.title} (for ${a.audience === 'both' ? 'everyone' : a.audience})\n${a.body}`,
    )
    .join('\n\n');
  const parts = [
    rules(audience, extras.live ?? true),
    `WORKSPACE:\n${workspaceFacts(s, now)}`,
    extras.research ?? '',
    extras.memories?.length
      ? `WHAT THE TEAM TOLD YOU:\n${extras.memories.map((m) => `- ${m}`).join('\n')}`
      : '',
    extras.style?.length
      ? `HOW THE TEAM WRITES TO AGENCIES (match it when drafting messages):\n${extras.style.map((m) => `- ${m}`).join('\n')}`
      : '',
    extras.learned?.length
      ? `TEAM ANSWERS:\n${extras.learned.map((l) => `Q: ${l.question}\nA: ${l.answer}`).join('\n\n')}`
      : '',
    extras.insights?.length
      ? `WHAT COLLAVUE HAS NOTICED IN THIS BRAND'S OWN RECORDS (worked out from its data; use when relevant and say it's from their data):\n${extras.insights.map((m) => `- ${m}`).join('\n')}`
      : '',
    extras.web?.length
      ? `FOUND ON THE WEB EARLIER (search again if it may have changed):\n${extras.web.map((l) => `Q: ${l.question} (${fmtDay(l.at)})\nA: ${l.answer}`).join('\n\n')}`
      : '',
    `GUIDE NOTES:\n${notesText || '(none matched)'}`,
    extras.study
      ? `SELF-STUDY: ${extras.study} Research it now (search the web where you can) and write the best answer you can for the team; it is saved for them to check and reused when someone asks again. Write for anyone who asks, without referring to this study. If you can't find a reliable answer, reply with just NOT_SURE.`
      : '',
  ];
  const lead = parts.filter(Boolean).join('\n\n');
  const turns = history
    .filter((m) => m.status === 'done' && m.text.trim())
    .slice(-6)
    .map((m) => ({
      role: m.role === 'user' ? ('user' as const) : ('assistant' as const),
      content: m.text,
    }));
  // The instructions are the first user turn; drop an orphan assistant turn right after it.
  while (turns.length && turns[0].role === 'assistant') turns.shift();
  return [{ role: 'user', content: lead }, ...turns, { role: 'user', content: question }];
}

// ── Claude in the web demo ──────────────────────────────────────────────

type SampleInput = string | { role: 'user' | 'assistant'; content: string }[];
/** A page function Claude can call while answering. */
export interface GuideTool {
  name: string;
  description: string;
  inputSchema: {
    type: 'object';
    properties: Record<string, { type: string; description?: string; enum?: string[] }>;
    required?: string[];
  };
  execute: (input: Record<string, unknown>, context?: { signal?: AbortSignal }) => unknown;
}
type Tier = 'quick' | 'default' | 'complex' | 'inherit';
interface SampleOptions {
  onText?: (u: { text: string; delta: string }) => void;
  modelTier?: Tier;
  cache?: boolean;
  signal?: AbortSignal;
  tools?: GuideTool[];
}
type SampleFn = ((
  input: SampleInput,
  options?: SampleOptions,
) => Promise<{ text: string; truncated: boolean }>) & {
  limits?: () => Promise<{ modelTiers?: string[]; tools?: { maxCount: number } }>;
};
interface ClaudeHost {
  use(name: 'sample'): Promise<SampleFn | null>;
}

let sampler: Promise<SampleFn | null> | null = null;
let aiOff: string | null = null;
let view: Promise<{ tier: Tier; maxTools: number }> | null = null;

/** Starts looking for Claude early; resolves null outside a Claude viewer (the native app, tests). */
export function prepareAi(): Promise<SampleFn | null> {
  if (!sampler) {
    const host = (globalThis as { claude?: ClaudeHost }).claude;
    sampler =
      host && typeof host.use === 'function'
        ? host.use('sample').catch(() => null)
        : Promise.resolve(null);
  }
  return sampler;
}

/**
 * What this viewer allows: the model that answers (the one the viewer is using in Claude where
 * allowed, otherwise Claude's balanced everyday model) and how many page tools one call may offer.
 */
function viewLimits(sample: SampleFn): Promise<{ tier: Tier; maxTools: number }> {
  if (!view) {
    view = (sample.limits?.() ?? Promise.resolve(null))
      .then((l) => ({
        tier: (l?.modelTiers?.includes('inherit') ? 'inherit' : 'default') as Tier,
        maxTools: l?.tools?.maxCount ?? 8,
      }))
      .catch(() => ({ tier: 'default' as Tier, maxTools: 8 }));
  }
  return view;
}

/** Why AI is off for the rest of this visit, if it is. */
export const aiUnavailableReason = () => aiOff;

let aiWorked = false;
/**
 * Whether AI has answered at least once this visit. Studying in the background only uses AI
 * then, so it never asks the viewer for permission by itself.
 */
export const aiHasWorked = () => aiWorked && !aiOff;

const PERMANENT = new Set([
  'not_granted',
  'sampling_disabled',
  'not_declared',
  'capability_disabled',
  'capability_removed',
  'invalid_request',
]);

export type AiResult = { ok: true; text: string } | { ok: false; code: string; partial?: string };

let toolsOff = false;

export async function askClaude(
  input: SampleInput,
  onText: (text: string) => void,
  opts: { tools?: GuideTool[]; signal?: AbortSignal } = {},
): Promise<AiResult | null> {
  if (aiOff) return null;
  const sample = await prepareAi();
  if (!sample) return null;
  const { tier, maxTools } = await viewLimits(sample);
  // Tools come in order of importance, so a viewer that allows fewer keeps the first ones.
  const tools = opts.tools?.slice(0, maxTools);
  const run = (withTools: boolean) =>
    sample(input, {
      modelTier: tier,
      cache: false,
      signal: opts.signal,
      onText: ({ text: t }) => onText(t),
      ...(withTools && tools?.length ? { tools } : null),
    });
  try {
    const { text } = await run(!toolsOff);
    aiWorked = true;
    return { ok: true, text };
  } catch (e) {
    let err = e;
    const first = String((e as { code?: string })?.code ?? '');
    // Some viewers can't run page tools; answer without them.
    if (first === 'tools_unavailable' && !toolsOff) {
      toolsOff = true;
      try {
        const { text } = await run(false);
        aiWorked = true;
        return { ok: true, text };
      } catch (e2) {
        err = e2;
      }
    }
    const code = String((err as { code?: string })?.code ?? 'upstream_error');
    if (PERMANENT.has(code)) aiOff = code;
    return { ok: false, code, partial: (err as { text?: string })?.text };
  }
}

/** Plain text for sending a guide answer to a creator on WhatsApp or email. */
export function shareText(text: string): string {
  return text
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/^- /gm, '• ')
    .trim();
}
