// The Roster Guide conversation. Kept in memory for this visit, so it survives moving
// between screens; a new launch starts a fresh chat.
import { useSyncExternalStore } from 'react';

import {
  articleById,
  askClaude,
  buildPrompt,
  MIN_SCORE,
  noteAnswer,
  search,
  type GuideAudience,
  type GuideMessage,
} from './guide';
import type { AppState } from './types';

interface ChatState {
  messages: GuideMessage[];
  audience: GuideAudience;
  busy: boolean;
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

const FALLBACK_NOTE: Record<string, string> = {
  rate_limited: 'AI is busy right now, so this answer is from the guide notes.',
  not_granted: 'AI answers are off for this visit, so this answer is from the guide notes.',
  sampling_disabled: 'AI answers aren’t available here, so this answer is from the guide notes.',
};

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
        },
      ],
    });
  },

  async ask(question: string, state: AppState, now: number) {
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
        { id: replyId, role: 'guide', text: '', status: 'thinking', audience },
      ],
    });

    const local = noteAnswer(q, audience);
    const matches = search(q, audience, 4);
    const best = matches[0];
    const relevant = matches.filter((m) => m.score >= MIN_SCORE);
    // Greetings and thanks need no AI.
    const small = !local.sources && !matches.length;

    let result: Awaited<ReturnType<typeof askClaude>> = null;
    if (!small) {
      const notes = (relevant.length ? relevant : matches).slice(0, 3).map((m) => m.article);
      const prompt = buildPrompt(state, now, history, q, audience, notes);
      result = await askClaude(prompt, (text) =>
        patch(replyId, { text, status: 'streaming', mode: 'ai' }),
      );
    }

    if (result?.ok) {
      const strong = best && best.score >= MIN_SCORE && best.coverage >= 0.6;
      patch(replyId, {
        text: result.text,
        status: 'done',
        mode: 'ai',
        sources: relevant.slice(0, 3).map((m) => m.article.id),
        actions: strong ? best.article.actions : undefined,
        shareable: audience === 'creator' || (strong && best.article.audience !== 'brand'),
      });
    } else if (result && result.partial && result.code !== 'refused') {
      patch(replyId, {
        text: result.partial,
        status: 'done',
        mode: 'ai',
        note: 'The answer was cut short. Ask again for the rest.',
        sources: relevant.slice(0, 3).map((m) => m.article.id),
      });
    } else {
      patch(replyId, {
        ...local,
        id: replyId,
        audience,
        note: result
          ? (FALLBACK_NOTE[result.code] ??
            'Couldn’t reach AI, so this answer is from the guide notes.')
          : undefined,
      });
    }
    set({ busy: false });
  },
};

export function useGuideChat(): ChatState {
  return useSyncExternalStore(guideChat.subscribe, guideChat.get, guideChat.get);
}
