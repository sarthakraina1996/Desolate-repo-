// The Collavue Guide conversation. Kept in memory for this visit, so it survives moving
// between screens; a new launch starts a fresh chat. What the Guide learns is kept with the
// workspace (see learning.ts), so it carries over to every later chat.
import { useSyncExternalStore } from 'react';

import { briefFor, detectIntent, type Brief } from './briefs';
import {
  articleById,
  askClaude,
  buildPrompt,
  MIN_SCORE,
  noteAnswer,
  search,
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
import type { AppState, GuideLearning } from './types';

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
}

let snap: ChatState = { messages: [], audience: 'brand', busy: false };
const listeners = new Set<() => void>();
let seq = 0;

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

/** Page functions Claude may call while answering: real numbers, the notes, and memory. */
function toolsFor(ctx: GuideContext, audience: GuideAudience, saved: string[]): GuideTool[] {
  return [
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
  ];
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
    set({ messages: [], busy: false });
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

    // 2. Questions about the workspace's own data get a brief with exact numbers.
    const intent = detectIntent(ctx.state, asked);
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

    // 3. An answer the team taught, or an AI answer they liked, for a question asked before.
    const learned = findLearned(g, asked, audience);
    if (learned) {
      await pause(300);
      ctx.updateGuide((cur) => markUsed(cur, learned.id));
      patch(replyId, {
        status: 'done',
        mode: 'learned',
        text: learned.answer,
        shareable: audience === 'creator',
        memoryIds,
        note:
          rememberedNote ??
          (learned.source === 'taught'
            ? 'Your team taught me this answer.'
            : 'You liked this answer before, so I’m using it again.'),
        followups: noteFollowups(asked, audience, []),
      });
      set({ busy: false });
      return;
    }

    // 4. Guide notes, written up by Claude when it is available.
    const local = noteAnswer(asked, audience);
    const matches = search(asked, audience, 4);
    const best = matches[0];
    const relevant = matches.filter((m) => m.score >= MIN_SCORE);
    const small = !local.sources && !matches.length;
    const covered = !!best && best.score >= MIN_SCORE && (best.coverage >= 0.6 || best.score >= 12);
    if (!small && !covered) ctx.updateGuide((cur) => addUnanswered(cur, asked, ctx.now));

    let result: Awaited<ReturnType<typeof askClaude>> = null;
    const savedByTool: string[] = [];
    if (!small) {
      const notes = (relevant.length ? relevant : matches).slice(0, 3).map((m) => m.article);
      const st = replyStyle(ctx.state);
      const prompt = buildPrompt(ctx.state, ctx.now, history, asked, audience, notes, {
        memories: g.memories.slice(0, 12).map((m) => m.text),
        style: /reply|message|write|draft|email|whatsapp|caption|dm/i.test(asked)
          ? describeStyle(st)
          : undefined,
        learned: similarLearned(g, asked, audience)
          .slice(0, 2)
          .map((l) => ({ question: l.question, answer: l.answer })),
      });
      result = await askClaude(
        prompt,
        (text) => patch(replyId, { text, status: 'streaming', mode: 'ai' }),
        toolsFor(ctx, audience, savedByTool),
      );
    }
    const ids = [...memoryIds, ...savedByTool];
    const toolNote = savedByTool.length ? 'I saved what you told me for next time.' : undefined;
    const sources = relevant.slice(0, 3).map((m) => m.article.id);
    const followups = noteFollowups(asked, audience, sources.slice(0, 1));

    if (result?.ok) {
      const strong = best && best.score >= MIN_SCORE && best.coverage >= 0.6;
      patch(replyId, {
        text: result.text,
        status: 'done',
        mode: 'ai',
        sources,
        actions: strong ? best.article.actions : undefined,
        shareable: audience === 'creator' || (strong && best.article.audience !== 'brand'),
        followups,
        memoryIds: ids,
        note: rememberedNote ?? toolNote,
      });
    } else if (result && result.partial && result.code !== 'refused') {
      patch(replyId, {
        text: result.partial,
        status: 'done',
        mode: 'ai',
        note: 'The answer was cut short. Ask again for the rest.',
        sources,
        memoryIds: ids,
      });
    } else {
      patch(replyId, {
        ...local,
        id: replyId,
        audience,
        question: q,
        followups: small ? undefined : followups,
        memoryIds: ids,
        note:
          rememberedNote ??
          (result
            ? (FALLBACK_NOTE[result.code] ??
              'Couldn’t reach AI, so this answer is from the guide notes.')
            : undefined),
      });
    }
    set({ busy: false });
  },

  /** 👍 saves an AI answer for similar questions; 👎 opens the box to teach a better one. */
  rate(id: string, value: 'up' | 'down', ctx: GuideContext) {
    const m = snap.messages.find((x) => x.id === id);
    if (!m || m.feedback === value) return;
    const audience = m.audience ?? snap.audience;
    if (value === 'up') {
      const save = m.mode === 'ai' && m.question;
      ctx.updateGuide((g) => {
        const next = { ...g, liked: g.liked + 1 };
        return save
          ? addLearned(
              next,
              { question: m.question!, answer: m.text, audience, source: 'liked' },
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
