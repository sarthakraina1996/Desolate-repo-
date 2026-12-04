// The Collavue Guide conversation. Kept in memory for this visit, so it survives moving
// between screens; a new launch starts a fresh chat. What the Guide learns (what the team tells
// it, answers they teach or like, and what it finds on the web) is kept with the workspace (see
// learning.ts), so it carries over to every later chat.
import { useSyncExternalStore } from 'react';

import { firstName, fmtShort } from '../lib/format';
import { briefFor, detectIntent, type Brief } from './briefs';
import {
  articleById,
  askClaude,
  buildPrompt,
  keywords,
  MIN_SCORE,
  noteAnswer,
  search,
  tokens,
  type GuideAudience,
  type GuideMessage,
  type GuideTool,
} from './guide';
import {
  addLearned,
  addMemories,
  addUnanswered,
  describeStyle,
  extractMemories,
  findLearned,
  forgetMemories,
  learningOf,
  learningSummary,
  markUsed,
  mergeMemories,
  relevantMemories,
  replyStyle,
  similarLearned,
} from './learning';
import {
  businessLine,
  businessOf,
  fitSummary,
  mentionsCreator,
  reportForAi,
  reportHref,
  reportText,
  researchCreator,
  researchIntent,
  compareIntent,
  comparePrompt,
  compareText,
  researchPrompt,
  researchSteps,
  tryHandles,
  type CreatorReport,
  type FitSummary,
} from './research';
import type { AppState, GuideLearning, ResearchEntry } from './types';
import { checkWeb, readPage, searchWeb, siteOf, WebUnavailable, type WebSource } from './web';

interface ChatState {
  messages: GuideMessage[];
  audience: GuideAudience;
  busy: boolean;
}

/** What the chat needs from the app: the data now, and a way to save what it learns. */
export interface GuideContext {
  state: AppState;
  now: number;
  updateGuide: (fn: (g: GuideLearning) => GuideLearning) => void;
  /** Adds a researched creator to "Recently checked". */
  noteResearch?: (entry: Omit<ResearchEntry, 'at'>) => void;
}

let snap: ChatState = { messages: [], audience: 'brand', busy: false };
const listeners = new Set<() => void>();
let seq = 0;
/** Stops the answer being written, from the Stop button or a new chat. */
let current: AbortController | null = null;

function set(next: Partial<ChatState>) {
  snap = { ...snap, ...next };
  listeners.forEach((l) => l());
}

function patch(id: string, change: Partial<GuideMessage>) {
  set({ messages: snap.messages.map((m) => (m.id === id ? { ...m, ...change } : m)) });
}

const newId = () => `g${Date.now().toString(36)}${(seq++).toString(36)}`;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

const FALLBACK_NOTE: Record<string, string> = {
  rate_limited: 'AI is busy right now, so this answer is from the guide notes.',
  not_granted: 'AI answers are off for this visit, so this answer is from the guide notes.',
  sampling_disabled: 'AI answers aren’t available here, so this answer is from the guide notes.',
};
const WEB_OFF_NOTE =
  'Live web search isn’t available here, so this is from what Claude already knows and may be out of date.';

/** Questions about right now, which a saved encyclopedia extract can't answer. */
const LIVE =
  /\b(today|tonight|now|latest|current(ly)?|news|weather|score|live|this (week|month))\b/i;

/** Questions about creators, where researching one is more useful than reading a web page. */
const CREATORISH =
  /@[a-z0-9._]{2,}|\b(creators?|influencers?|bloggers?|youtubers?|followers?|collab\w*)\b/i;

const SMALL_TALK = /^(ok(ay)?|thanks?|thank you|great|cool|nice|got it|done|sure|shukriya)[!. ]*$/i;

function fromBrief(b: Brief): Partial<GuideMessage> {
  return {
    text: b.text,
    mode: 'data',
    actions: b.actions,
    choices: b.choices,
    followups: b.followups,
    shareable: b.shareable,
  };
}

/** Next questions: other notes on the same subject, asked the way people ask them. */
function noteFollowups(question: string, audience: GuideAudience, used: string[]): string[] {
  const asked = question.toLowerCase();
  return search(question, audience, 5)
    .filter((m) => m.score >= MIN_SCORE && !used.includes(m.article.id))
    .map((m) => m.article.questions[0])
    .filter((x): x is string => !!x && x.toLowerCase() !== asked)
    .slice(0, 2);
}

/** What happened during one answer: web pages found and read, and whether the web was off. */
interface AnswerLog {
  found: WebSource[];
  read: WebSource[];
  webOff: boolean;
  /** The answer used this workspace's own figures, so it isn't saved as a general answer. */
  usedData: boolean;
  /** Creators researched while answering. */
  fits: FitSummary[];
}

const newLog = (): AnswerLog => ({ found: [], read: [], webOff: false, usedData: false, fits: [] });

const SAMPLE_NOTE = 'Public numbers are sample data in this demo.';

/** Full report, and the creator's profile or a prefilled "Add creator". */
function researchActions(r: CreatorReport) {
  if (r.creator)
    return [
      { label: 'Full report', href: reportHref(r.handle) },
      { label: 'Open profile', href: `/creator/${r.creator.id}` },
    ];
  const q = Object.entries({
    name: r.name,
    handle: r.handle,
    city: r.city,
    niche: r.niche,
    followers: String(r.followers),
    email: r.email ?? '',
  })
    .filter(([, v]) => v)
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join('&');
  return [
    { label: 'Full report', href: reportHref(r.handle) },
    { label: 'Add to Creators', href: `/creator/new?${q}` },
  ];
}

const noted = (r: CreatorReport): Omit<ResearchEntry, 'at'> => ({
  handle: r.handle,
  name: r.name,
  score: r.fit.score,
  label: r.fit.label,
});

/** The pages to show under an answer: those Claude read, else the top search results. */
const linksOf = (log: AnswerLog) => (log.read.length ? log.read : log.found).slice(0, 3);

/**
 * Page functions Claude may call while answering, most important first (a viewer that allows
 * fewer tools keeps the first ones): web search, real numbers, memory, page reading and notes.
 */
function toolsFor(
  ctx: GuideContext,
  audience: GuideAudience,
  saved: string[],
  log: AnswerLog,
  doing: (activity: string) => void,
  aboutCreators = false,
): GuideTool[] {
  const tools: GuideTool[] = [
    {
      name: 'search_web',
      description:
        'Search the live web. Returns up to 5 results, each with title, url, site and a short extract. Use it for anything recent or that changes (news, trends, platform features, rules, prices, people, places, events, figures) and for facts you are unsure of. Write a short keyword query in English.',
      inputSchema: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description: 'A few keywords, e.g. "ASCI influencer guidelines".',
          },
        },
        required: ['query'],
      },
      async execute(input, context) {
        const query = String(input.query ?? '').trim();
        if (!query) throw new Error('Give a search query.');
        doing(`Searching the web for “${query}”`);
        try {
          const results = await searchWeb(query, context?.signal);
          for (const r of results) if (!log.found.some((f) => f.url === r.url)) log.found.push(r);
          doing('Reading the results…');
          if (!results.length) return 'No results. Try fewer or different words.';
          return results.map((r) => ({
            title: r.title,
            url: r.url,
            site: r.site,
            extract: r.snippet,
          }));
        } catch (e) {
          if (e instanceof WebUnavailable) log.webOff = true;
          doing('Thinking…');
          throw e;
        }
      },
    },
    {
      name: 'research_creator',
      description:
        'Research one Instagram creator for this business: followers, engagement against accounts their size, reel views, posting, audience cities and ages, follower growth, the brands they have worked with (paid, gifted or unlabelled), comment quality, and Collavue’s fit score with reasons, checks and a suggested offer. Use it whenever someone asks about a creator’s numbers, brands, audience or fit, or to compare creators. Give an @handle or a full name.',
      inputSchema: {
        type: 'object',
        properties: {
          creator: {
            type: 'string',
            description: 'An @handle or full name, e.g. "@delhifoodwalks" or "Aanya Shah".',
          },
        },
        required: ['creator'],
      },
      execute(input) {
        const who = String(input.creator ?? '').trim();
        if (!who) throw new Error('Give an @handle or a name.');
        doing(`Researching ${who}…`);
        log.usedData = true;
        const r = researchCreator(ctx.state, who, ctx.now);
        if (!r)
          return `Collavue has no public profile for ${who}. Use search_web, and say figures may be out of date.`;
        if (!log.fits.some((f) => f.handle === r.handle)) log.fits.push(fitSummary(r));
        ctx.noteResearch?.(noted(r));
        doing('Thinking…');
        return { business: `${r.brandName}: ${businessLine(r.business)}`, ...reportForAi(r) };
      },
    },
    {
      name: 'get_brief',
      description:
        'Exact figures from this brand’s Collavue workspace. about: "today" for the day’s work queue and running campaigns; "campaign" for one campaign’s spend, creators, stages and results; "creator" for one creator’s history, fees, results and last message; "creator_brief" for a ready-to-send brief for a campaign’s creators.',
      inputSchema: {
        type: 'object',
        properties: {
          about: { type: 'string', enum: ['today', 'campaign', 'creator', 'creator_brief'] },
          name: { type: 'string', description: 'Campaign or creator name, if about one.' },
        },
        required: ['about'],
      },
      execute(input) {
        const about = String(input.about ?? 'today');
        const name = String(input.name ?? '');
        log.usedData = true;
        doing('Checking your workspace…');
        const q =
          about === 'today'
            ? 'brief me on today'
            : about === 'creator_brief'
              ? `write a creator brief for ${name}`
              : `brief me on ${name}`;
        const intent = detectIntent(ctx.state, q) ?? { kind: 'daily' as const };
        const b = briefFor(ctx.state, intent, ctx.now);
        if (!b) throw new Error('Nothing found for that.');
        return b.choices && !b.actions
          ? `${b.text} Options: ${b.choices.map((c) => c.label).join(', ')}`
          : b.text;
      },
    },
    {
      name: 'remember',
      description:
        'Save a lasting fact or preference about this brand that the person just stated, so later answers, briefs and replies use it. One short sentence in the third person, e.g. "The brand never pays more than ₹10,000 for a reel."',
      inputSchema: {
        type: 'object',
        properties: { fact: { type: 'string' } },
        required: ['fact'],
      },
      execute(input) {
        const fact = String(input.fact ?? '').trim();
        if (fact.length < 6) throw new Error('Too short to remember.');
        const kind = /reply|tone|emoji|sign|formal|casual/i.test(fact) ? 'style' : 'told';
        const { added } = addMemories(learningOf(ctx.state), [{ text: fact, kind }], ctx.now);
        if (!added.length) return 'Already known.';
        ctx.updateGuide((g) => mergeMemories(g, added));
        saved.push(...added.map((m) => m.id));
        return 'Saved.';
      },
    },
    {
      name: 'read_web_page',
      description:
        'Read the main text of one web page, usually a url from search_web. Returns title, url and up to about 6,000 characters. Wikipedia pages always work; some other sites refuse.',
      inputSchema: {
        type: 'object',
        properties: { url: { type: 'string', description: 'The full https:// address.' } },
        required: ['url'],
      },
      async execute(input, context) {
        const url = String(input.url ?? '').trim();
        doing(`Reading ${siteOf(url) || 'the page'}…`);
        try {
          const page = await readPage(url, context?.signal);
          if (!log.read.some((r) => r.url === page.url))
            log.read.push({ title: page.title, url: page.url, site: siteOf(page.url) });
          doing('Thinking…');
          return page;
        } catch (e) {
          if (e instanceof WebUnavailable) log.webOff = true;
          doing('Thinking…');
          throw e;
        }
      },
    },
    {
      name: 'search_guide_notes',
      description: 'Search the BrainADZ guide notes on influencer marketing and using Collavue.',
      inputSchema: {
        type: 'object',
        properties: { query: { type: 'string' } },
        required: ['query'],
      },
      execute(input) {
        const hits = search(String(input.query ?? ''), audience, 2).filter(
          (m) => m.score >= MIN_SCORE,
        );
        if (!hits.length) return 'No guide note matches.';
        return hits.map((m) => `${m.article.title}\n${m.article.body}`).join('\n\n');
      },
    },
  ];
  // Creator research comes second for questions about creators, else after the web tools.
  const research = tools.findIndex((t) => t.name === 'research_creator');
  const [tool] = tools.splice(research, 1);
  tools.splice(aboutCreators ? 1 : 4, 0, tool);
  return tools;
}

/**
 * Without AI: the web's short answer to a question the notes don't cover, if a result clearly
 * matches it (most of the question's words appear in the result).
 */
async function quickWebAnswer(
  question: string,
  signal: AbortSignal,
): Promise<{ text: string; link: WebSource } | null> {
  if (LIVE.test(question)) return null;
  const words = keywords(question);
  if (!words.length || words.length > 8) return null;
  let results: WebSource[];
  try {
    results = await searchWeb(words.join(' '), signal);
  } catch {
    return null;
  }
  const want = [...new Set(tokens(words.join(' ')))];
  for (const r of results) {
    const have = new Set(tokens(`${r.title} ${r.snippet ?? ''}`));
    const title = new Set(tokens(r.title));
    const hit = want.filter((w) => have.has(w)).length;
    if (r.snippet && hit / want.length >= 0.6 && want.some((w) => title.has(w)))
      return { text: r.snippet, link: r };
  }
  return null;
}

/**
 * Answers a question about researched creators: Claude explains the verdict from the research
 * (and can search the web); without AI, the report itself, or the comparison, is the answer.
 * Either way a fit card for each creator goes under it.
 */
async function answerResearch(
  reports: CreatorReport[],
  a: {
    ctx: GuideContext;
    replyId: string;
    history: GuideMessage[];
    asked: string;
    audience: GuideAudience;
    memories: string[];
    memoryIds: string[];
    rememberedNote?: string;
    ctl: AbortController;
    doing: (activity: string) => void;
  },
) {
  const { ctx, replyId } = a;
  const [report] = reports;
  const several = reports.length > 1;
  for (const r of reports) ctx.noteResearch?.(noted(r));
  const cards = reports.map(fitSummary);
  const pick = [...reports].sort((x, y) => y.fit.score - x.fit.score)[0];
  a.doing(several ? 'Weighing them up…' : `Writing up what I found on ${firstName(report.name)}…`);
  const live = await checkWeb();
  const prompt = buildPrompt(ctx.state, ctx.now, a.history, a.asked, a.audience, [], {
    memories: a.memories,
    research: several ? comparePrompt(reports) : researchPrompt(report),
    live,
  });
  const log = newLog();
  const saved: string[] = [];
  const tools = toolsFor(ctx, a.audience, saved, log, a.doing, true).filter(
    (t) => live || (t.name !== 'search_web' && t.name !== 'read_web_page'),
  );
  const result = await askClaude(
    prompt,
    (text) =>
      patch(replyId, { text, status: 'streaming', mode: 'ai', activity: undefined, fits: cards }),
    { tools, signal: a.ctl.signal },
  );
  const written = result?.ok
    ? result.text
    : result?.code === 'cancelled' || (result?.partial && result.code !== 'refused')
      ? result.partial?.trim()
      : undefined;
  const links = linksOf(log);
  const first = firstName(pick.name);
  const top = several ? pick : report;
  patch(replyId, {
    status: 'done',
    activity: undefined,
    mode: written ? 'ai' : 'data',
    text: written || (several ? compareText(reports) : reportText(report)),
    fits: [...cards, ...log.fits.filter((f) => !cards.some((c) => c.handle === f.handle))].slice(
      0,
      3,
    ),
    links: links.length ? links : undefined,
    actions: several
      ? reports.map((r) => ({
          label: `${firstName(r.name)}’s report`,
          href: reportHref(r.handle),
        }))
      : researchActions(report),
    followups:
      top.creator && !several
        ? [`Brief me on ${top.creator.name}`, 'How do I spot fake followers?']
        : top.fit.score >= 60
          ? [
              top.creator ? `Brief me on ${top.creator.name}` : `Write a first message to ${first}`,
              'How much should I pay a micro influencer?',
            ]
          : ['How do I find the right creators?', 'How do I spot fake followers?'],
    memoryIds: [...a.memoryIds, ...saved],
    note:
      a.rememberedNote ??
      (result?.ok === false && result.code === 'cancelled'
        ? 'Stopped. Ask again for the full answer.'
        : SAMPLE_NOTE),
  });
}

export const guideChat = {
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  get: () => snap,

  setAudience(audience: GuideAudience) {
    set({ audience });
  },

  clear() {
    current?.abort();
    current = null;
    set({ messages: [], busy: false });
  },

  /** Stops the answer being written. What was written so far stays. */
  stop() {
    current?.abort();
  },

  /** Shows a guide note as an answer, e.g. from "Browse guide notes" or a source chip. */
  showArticle(articleId: string) {
    const a = articleById(articleId);
    if (!a) return;
    set({
      messages: [
        ...snap.messages,
        { id: newId(), role: 'user', text: a.title, status: 'done' },
        {
          id: newId(),
          role: 'guide',
          mode: 'notes',
          status: 'done',
          text: a.body,
          sources: [a.id],
          actions: a.actions,
          shareable: a.audience !== 'brand',
          audience: snap.audience,
          question: a.questions[0] ?? a.title,
          followups: a.questions.slice(1, 3),
        },
      ],
    });
  },

  async ask(question: string, ctx: GuideContext) {
    const q = question.trim();
    if (!q || snap.busy) return;
    const audience = snap.audience;
    const history = snap.messages;
    const replyId = newId();
    set({
      busy: true,
      messages: [
        ...history,
        { id: newId(), role: 'user', text: q, status: 'done' },
        { id: replyId, role: 'guide', text: '', status: 'thinking', audience, question: q },
      ],
    });
    current?.abort();
    const ctl = new AbortController();
    current = ctl;
    const doing = (activity: string) => {
      if (!ctl.signal.aborted && snap.messages.find((m) => m.id === replyId)?.status !== 'done')
        patch(replyId, { activity });
    };

    // 1. Things to remember ("We never pay above ₹10,000 a reel").
    const { memories, rest } = extractMemories(q);
    let g = learningOf(ctx.state);
    let memoryIds: string[] = [];
    let rememberedNote: string | undefined;
    if (memories.length) {
      const r = addMemories(g, memories, ctx.now);
      g = r.guide;
      memoryIds = r.added.map((m) => m.id);
      ctx.updateGuide((cur) => mergeMemories(cur, r.added));
      rememberedNote = `Remembered: ${memories.map((m) => m.text).join(' ')}`;
    }
    ctx.updateGuide((cur) => ({ ...cur, asked: cur.asked + 1 }));
    const asked = rest.trim();
    if (memories.length && (!asked || SMALL_TALK.test(asked))) {
      await pause(350);
      const style = memories.some((m) => m.kind === 'style');
      patch(replyId, {
        status: 'done',
        mode: 'memory',
        memoryIds,
        text: `Got it. I’ll remember:\n${memories.map((m) => `- ${m.text}`).join('\n')}\n\n${
          style
            ? 'I’ll write suggested replies and auto-replies this way from now on.'
            : 'I’ll use this in answers, briefs and replies from now on.'
        }`,
        followups: ['What have you learned about us?', 'Brief me on today'],
      });
      set({ busy: false });
      return;
    }

    // 2. Creator research: "Is @delhifoodwalks right for us?", "What brands has Aanya worked with?",
    //    "Compare Aanya and Tara for our brunch launch".
    const research = {
      ctx,
      replyId,
      history,
      asked,
      audience,
      memories: g.memories.slice(0, 12).map((m) => m.text),
      memoryIds,
      rememberedNote,
      ctl,
      doing,
    };
    const brandName = ctx.state.workspace.name;
    const compared = compareIntent(ctx.state, asked);
    const reports = (compared ?? [])
      .map((h) => researchCreator(ctx.state, h, ctx.now))
      .filter((r): r is CreatorReport => !!r);
    if (reports.length >= 2) {
      const steps = [
        ...reports.map((r) => `Finding ${r.handle} on Instagram…`),
        'Reading their recent posts and brand work…',
        'Checking followers, audience and growth…',
        `Comparing them for ${brandName}…`,
      ];
      for (const step of steps) {
        doing(step);
        await pause(280);
        if (ctl.signal.aborted) break;
      }
      if (ctl.signal.aborted) {
        patch(replyId, { status: 'done', activity: undefined, text: 'Okay, I stopped.' });
        set({ busy: false });
        return;
      }
      await answerResearch(reports, research);
      if (current === ctl) current = null;
      set({ busy: false });
      return;
    }
    const wanted = researchIntent(ctx.state, asked);
    let missing: string | undefined;
    if (wanted) {
      for (const step of researchSteps(wanted.query, brandName)) {
        doing(step);
        await pause(280);
        if (ctl.signal.aborted) break;
      }
      const report = researchCreator(ctx.state, wanted.query, ctx.now);
      if (ctl.signal.aborted) {
        patch(replyId, { status: 'done', activity: undefined, text: 'Okay, I stopped.' });
        set({ busy: false });
        return;
      }
      if (report) {
        await answerResearch([report], research);
        if (current === ctl) current = null;
        set({ busy: false });
        return;
      }
      // No public profile: Claude can still look them up on the web (below).
      missing = wanted.query;
    }

    // 3. Questions about the workspace's own data get a brief with exact numbers.
    const intent = missing ? null : detectIntent(ctx.state, asked);
    if (intent?.kind === 'learned') {
      await pause(300);
      patch(replyId, {
        status: 'done',
        mode: 'learned',
        text: learningSummary(g, replyStyle(ctx.state)),
        actions: [{ label: 'See everything Guide has learned', href: '/guide/learned' }],
        memoryIds,
        note: rememberedNote,
      });
      set({ busy: false });
      return;
    }
    const brief = intent ? briefFor(ctx.state, intent, ctx.now) : null;
    if (brief) {
      await pause(450);
      const told =
        intent?.kind === 'campaign' || intent?.kind === 'creator' || intent?.kind === 'forCreators'
          ? relevantMemories(g, `${asked} ${brief.text.slice(0, 200)}`).slice(0, 2)
          : [];
      const text = told.length
        ? `${brief.text}\n\n**You told me:**\n${told.map((m) => `- ${m.text}`).join('\n')}`
        : brief.text;
      patch(replyId, {
        status: 'done',
        ...fromBrief(brief),
        text,
        memoryIds,
        note: rememberedNote,
      });
      set({ busy: false });
      return;
    }

    // 4. An answer the team taught or liked, or one found on the web lately, asked before.
    const learned = missing ? undefined : findLearned(g, asked, audience, ctx.now);
    if (learned) {
      await pause(300);
      ctx.updateGuide((cur) => markUsed(cur, learned.id));
      patch(replyId, {
        status: 'done',
        mode: 'learned',
        text: learned.answer,
        links: learned.links,
        shareable: audience === 'creator',
        memoryIds,
        note:
          rememberedNote ??
          (learned.source === 'taught'
            ? 'Your team taught me this answer.'
            : learned.source === 'liked'
              ? 'You liked this answer before, so I’m using it again.'
              : `I looked this up on the web on ${fmtShort(learned.at)} and saved it. Ask for the latest to look again.`),
        followups: noteFollowups(asked, audience, []),
      });
      set({ busy: false });
      return;
    }

    // 5. Claude, with the guide notes, this brand's data, what it learned, and the web.
    const local = noteAnswer(asked, audience);
    const matches = search(asked, audience, 4);
    const best = matches[0];
    const relevant = matches.filter((m) => m.score >= MIN_SCORE);
    // Greetings and thanks get an instant reply; everything else is a real question.
    const small = !local.sources;
    const covered = !!best && best.score >= MIN_SCORE && (best.coverage >= 0.6 || best.score >= 12);

    let result: Awaited<ReturnType<typeof askClaude>> = null;
    const savedByTool: string[] = [];
    const log = newLog();
    // About one creator: never saved as a general answer.
    if (missing) log.usedData = true;
    if (!small) {
      // Web tools only where the web can be reached; otherwise Claude would spend a slow round
      // finding out (the Claude viewer, for one, closes the page's network).
      const live = await checkWeb();
      const notes = (relevant.length ? relevant : matches).slice(0, 3).map((m) => m.article);
      const st = replyStyle(ctx.state);
      const similar = similarLearned(g, asked, audience);
      const prompt = buildPrompt(ctx.state, ctx.now, history, asked, audience, notes, {
        memories: g.memories.slice(0, 12).map((m) => m.text),
        style: /reply|message|write|draft|email|whatsapp|caption|dm/i.test(asked)
          ? describeStyle(st)
          : undefined,
        learned: similar
          .filter((l) => l.source !== 'web')
          .slice(0, 2)
          .map((l) => ({ question: l.question, answer: l.answer })),
        web: similar
          .filter((l) => l.source === 'web')
          .slice(0, 2)
          .map((l) => ({ question: l.question, answer: l.answer, at: l.at })),
        live,
        research: missing
          ? `CREATOR RESEARCH: Collavue has no public profile for ${missing} in this demo. Look them up with search_web if you can, and use what you know; say clearly that figures may be out of date. Judge fit against the business: ${ctx.state.workspace.name}, ${businessLine(businessOf(ctx.state))}.`
          : undefined,
      });
      const aboutCreators =
        !!missing || CREATORISH.test(asked) || mentionsCreator(ctx.state, asked);
      const tools = toolsFor(ctx, audience, savedByTool, log, doing, aboutCreators).filter(
        (t) => live || (t.name !== 'search_web' && t.name !== 'read_web_page'),
      );
      result = await askClaude(
        prompt,
        (text) => patch(replyId, { text, status: 'streaming', mode: 'ai', activity: undefined }),
        { tools, signal: ctl.signal },
      );
    }
    const ids = [...memoryIds, ...savedByTool];
    const toolNote = savedByTool.length ? 'I saved what you told me for next time.' : undefined;
    // Notes are cited, and their questions suggested, only when they cover the question.
    const sources = covered ? relevant.slice(0, 3).map((m) => m.article.id) : [];
    const followups = noteFollowups(asked, audience, sources.slice(0, 1));
    const links = linksOf(log);

    if (result?.ok) {
      const strong = best && best.score >= MIN_SCORE && best.coverage >= 0.6;
      // What it found on the web is kept for a few days, so the next person gets it at once.
      const learnWeb = links.length > 0 && !log.usedData && !savedByTool.length;
      if (learnWeb)
        ctx.updateGuide((cur) =>
          addLearned(
            cur,
            {
              question: asked,
              answer: result.text,
              audience,
              source: 'web',
              links: links.map(({ title, url }) => ({ title, url })),
            },
            ctx.now,
          ),
        );
      patch(replyId, {
        text: result.text,
        status: 'done',
        activity: undefined,
        mode: 'ai',
        sources,
        links: links.length ? links : undefined,
        actions: strong ? best.article.actions : undefined,
        shareable: audience === 'creator' || (strong && best.article.audience !== 'brand'),
        followups: covered ? followups : undefined,
        fits: log.fits.length ? log.fits.slice(0, 3) : undefined,
        memoryIds: ids,
        note:
          rememberedNote ??
          toolNote ??
          (log.webOff
            ? WEB_OFF_NOTE
            : learnWeb
              ? 'Looked up on the web just now. I’ll remember it for a few days.'
              : undefined),
      });
    } else if (result && result.code === 'cancelled') {
      patch(replyId, {
        text: result.partial?.trim() || 'Okay, I stopped.',
        status: 'done',
        activity: undefined,
        mode: 'ai',
        links: links.length ? links : undefined,
        memoryIds: ids,
        note: result.partial?.trim() ? 'Stopped. Ask again for the full answer.' : undefined,
      });
    } else if (result && result.partial && result.code !== 'refused') {
      patch(replyId, {
        text: result.partial,
        status: 'done',
        activity: undefined,
        mode: 'ai',
        note: 'The answer was cut short. Ask again for the rest.',
        sources,
        links: links.length ? links : undefined,
        memoryIds: ids,
      });
    } else if (missing) {
      // Without AI, an unknown creator can't be researched: say so and offer sample ones.
      patch(replyId, {
        status: 'done',
        activity: undefined,
        mode: 'data',
        text: `I couldn’t find a public profile for **${missing}**. This demo has sample profiles for a few creators; the live app reads any public Instagram creator or business account.\n\nTry one of these:`,
        choices: tryHandles(ctx.state)
          .slice(0, 4)
          .map((h) => ({ label: h, question: `Is ${h} right for us?` })),
        memoryIds: ids,
        note: rememberedNote,
      });
    } else {
      // Without AI: the guide note; if no note covers it, a quick look on the web.
      const why = result
        ? (FALLBACK_NOTE[result.code] ??
          'Couldn’t reach AI, so this answer is from the guide notes.')
        : undefined;
      if (!small && !covered) doing('Looking it up on the web…');
      const web = !small && !covered ? await quickWebAnswer(asked, ctl.signal) : null;
      if (web) {
        ctx.updateGuide((cur) =>
          addLearned(
            cur,
            {
              question: asked,
              answer: web.text,
              audience,
              source: 'web',
              links: [{ title: web.link.title, url: web.link.url }],
            },
            ctx.now,
          ),
        );
        patch(replyId, {
          text: web.text,
          status: 'done',
          activity: undefined,
          mode: 'web',
          links: [web.link],
          audience,
          question: q,
          memoryIds: ids,
          note:
            rememberedNote ?? `From ${web.link.site ?? siteOf(web.link.url)}, looked up just now.`,
        });
      } else {
        // Nothing could answer it: list it for the team to answer or add to the notes.
        if (!small && !covered) ctx.updateGuide((cur) => addUnanswered(cur, asked, ctx.now));
        patch(replyId, {
          ...local,
          id: replyId,
          activity: undefined,
          audience,
          question: q,
          followups: small ? undefined : followups,
          memoryIds: ids,
          note: rememberedNote ?? why,
        });
      }
    }
    if (current === ctl) current = null;
    set({ busy: false });
  },

  /** 👍 saves an AI answer for similar questions; 👎 opens the box to teach a better one. */
  rate(id: string, value: 'up' | 'down', ctx: GuideContext) {
    const m = snap.messages.find((x) => x.id === id);
    if (!m || m.feedback === value) return;
    const audience = m.audience ?? snap.audience;
    if (value === 'up') {
      const save = (m.mode === 'ai' || m.mode === 'web') && m.question;
      ctx.updateGuide((g) => {
        const next = { ...g, liked: g.liked + 1 };
        return save
          ? addLearned(
              next,
              {
                question: m.question!,
                answer: m.text,
                audience,
                source: 'liked',
                links: m.links?.map(({ title, url }) => ({ title, url })),
              },
              ctx.now,
            )
          : next;
      });
      patch(id, {
        feedback: 'up',
        teaching: false,
        note: save ? 'Saved. I’ll use this answer when someone asks this again.' : 'Thanks!',
      });
    } else {
      ctx.updateGuide((g) => ({ ...g, disliked: g.disliked + 1 }));
      patch(id, { feedback: 'down', teaching: true, note: undefined });
    }
  },

  /** The team's own answer replaces the Guide's for this question from now on. */
  teach(id: string, answer: string, ctx: GuideContext) {
    const m = snap.messages.find((x) => x.id === id);
    const text = answer.trim();
    if (!m || !text) return;
    const question = m.question ?? '';
    ctx.updateGuide((g) =>
      addLearned(
        g,
        { question, answer: text, audience: m.audience ?? snap.audience, source: 'taught' },
        ctx.now,
      ),
    );
    patch(id, { teaching: false });
    set({
      messages: [
        ...snap.messages,
        {
          id: newId(),
          role: 'guide',
          mode: 'learned',
          status: 'done',
          text: `Learned. Next time anyone asks “${question}”, I’ll answer:\n\n${text}`,
          followups: ['What have you learned about us?'],
        },
      ],
    });
  },

  closeTeaching(id: string) {
    patch(id, { teaching: false });
  },

  /** Takes back what the Guide just remembered from a message. */
  undoMemory(id: string, ctx: GuideContext) {
    const m = snap.messages.find((x) => x.id === id);
    if (!m?.memoryIds?.length) return;
    const ids = m.memoryIds;
    ctx.updateGuide((g) => forgetMemories(g, ids));
    patch(id, {
      memoryIds: [],
      ...(m.mode === 'memory'
        ? { text: 'Okay, I’ve forgotten that.', followups: undefined }
        : { note: 'Okay, I’ve forgotten what you told me.' }),
    });
  },
};

export function useGuideChat(): ChatState {
  return useSyncExternalStore(guideChat.subscribe, guideChat.get, guideChat.get);
}
