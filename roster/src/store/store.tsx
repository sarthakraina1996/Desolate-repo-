// App state for the demo: one reducer, persisted on the device, with simulated message delivery.
import AsyncStorage from '@react-native-async-storage/async-storage';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react';

import {
  DAY_MS,
  firstName,
  fmtDay,
  fmtDue,
  groupIndian,
  normaliseEmail,
  normalisePhone,
} from '../lib/format';
import { autoRepliesOf, autoReplyFor, AUTO_RULES } from './assistant';
import { learningOf } from './learning';
import { createSeed, EMAIL_SCRIPT, SEED_VERSION, WHATSAPP_SCRIPT } from './seed';
import {
  balanceOf,
  earnFor,
  findCustomerByPhone,
  formatBalance,
  maxCreditFor,
  tierFor,
  welcomeBonus,
} from './loyalty';
import { PLANS } from './plans';
import {
  activeCollabsForCreator,
  agencyById,
  collabByCode,
  conversationById,
  creatorById,
  creatorNamedIn,
  findDraft,
  isPro,
  matchAgency,
  matchCreator,
  suggestCode,
  takenCodes,
} from './selectors';
import type {
  Agency,
  AppState,
  AutoReplies,
  BusinessProfile,
  Campaign,
  Channel,
  ChannelAccount,
  CodeRedemption,
  Collab,
  Conversation,
  Creator,
  DemoState,
  Draft,
  GiftKit,
  GuideLearning,
  LoyaltyCustomer,
  LoyaltyPro,
  LoyaltyProgram,
  LoyaltySend,
  LoyaltyState,
  LoyaltyTxn,
  Message,
  MessageStatus,
  PlanTier,
  ResearchEntry,
  Session,
  Stage,
  Subscription,
  Task,
} from './types';
import { STAGE_LABEL } from './types';

const STORAGE_KEY = 'roster-demo-state';
export const BRAND_EMAIL = 'June Street Café PR <pr@junestreetcafe.in>';

type Action =
  | { type: 'replace'; state: AppState }
  | {
      type: 'receive';
      id: string;
      convId: string;
      at: number;
      channel: Channel;
      contact: { name: string; phone?: string; email?: string };
      body: string;
      subject?: string;
      /** The roster creator the message is about, when known. */
      about?: string;
    }
  | { type: 'append'; conversationId: string; message: Message; markRead?: boolean }
  | {
      type: 'status';
      conversationId: string;
      messageId: string;
      status: MessageStatus;
      error?: string;
    }
  | { type: 'unread'; conversationId: string; unread: boolean }
  | {
      type: 'link';
      conversationId: string;
      agencyId?: string;
      creatorId?: string;
      collabId?: string;
    }
  | { type: 'addAgency'; agency: Agency }
  | { type: 'updateAgency'; id: string; patch: Partial<Agency> }
  | { type: 'addCreator'; creator: Creator }
  | { type: 'updateCreator'; id: string; patch: Partial<Creator> }
  | {
      type: 'addDraft';
      collabId: string;
      draft: Draft;
      task: Task;
      at: number;
      channelLabel: string;
    }
  | {
      type: 'reviewDraft';
      draftId: string;
      decision: 'approved' | 'changes_requested';
      feedback?: string;
      at: number;
    }
  | { type: 'addTask'; task: Task }
  | { type: 'completeTask'; taskId: string; at: number }
  | { type: 'createCampaign'; campaign: Campaign }
  | { type: 'updateCampaign'; id: string; patch: Partial<Campaign> }
  | { type: 'addCollabs'; collabs: Collab[] }
  | { type: 'updateCollab'; id: string; patch: Partial<Collab>; history?: string; at: number }
  | { type: 'updateGift'; id: string; patch: Partial<GiftKit>; history?: string; at: number }
  | { type: 'subscription'; patch: Partial<Subscription> }
  | { type: 'channel'; channel: Channel; patch: Partial<ChannelAccount> }
  | { type: 'demo'; patch: Partial<DemoState> }
  | { type: 'session'; session?: Session }
  | { type: 'loyalty'; loyalty: LoyaltyState }
  | { type: 'redemption'; redemption: CodeRedemption }
  | { type: 'prefs'; patch: NonNullable<AppState['prefs']> }
  | { type: 'guide'; fn: (g: GuideLearning) => GuideLearning }
  | { type: 'autoReplies'; fn: (a: AutoReplies) => AutoReplies }
  | { type: 'draftReply'; conversationId: string; draftReply?: Conversation['draftReply'] }
  | { type: 'business'; business: BusinessProfile }
  | { type: 'research'; entry: ResearchEntry };

function mapConv(s: AppState, id: string, fn: (c: Conversation) => Conversation): AppState {
  return { ...s, conversations: s.conversations.map((c) => (c.id === id ? fn(c) : c)) };
}

function mapCollab(s: AppState, id: string, fn: (c: Collab) => Collab): AppState {
  return { ...s, collabs: s.collabs.map((c) => (c.id === id ? fn(c) : c)) };
}

const stripRe = (subject = '') =>
  subject
    .replace(/^(re|fwd?):\s*/i, '')
    .trim()
    .toLowerCase();

function reducer(s: AppState, a: Action): AppState {
  switch (a.type) {
    case 'replace':
      return a.state;

    case 'receive': {
      const norm = { phone: normalisePhone, email: normaliseEmail };
      // Agencies first: the brand talks to agency managers. A creator's own number still matches.
      const agency = matchAgency(s, a.contact, norm);
      const creator = agency
        ? (creatorById(s, a.about) ?? creatorNamedIn(s, agency.id, `${a.subject ?? ''} ${a.body}`))
        : matchCreator(s, a.contact, norm);
      const sameContact = (c: Conversation) => {
        if (c.channel !== a.channel) return false;
        if (a.channel === 'whatsapp')
          return normalisePhone(c.contact.phone) === normalisePhone(a.contact.phone);
        return (
          normaliseEmail(c.contact.email) === normaliseEmail(a.contact.email) &&
          stripRe(c.subject) === stripRe(a.subject)
        );
      };
      // One WhatsApp thread per creator the agency writes about, like a group per booking.
      const existing =
        a.channel === 'whatsapp' && agency && creator
          ? s.conversations.find((c) => sameContact(c) && c.creatorId === creator.id)
          : s.conversations.find(sameContact);
      const message: Message = {
        id: a.id,
        direction: 'in',
        body: a.body,
        at: a.at,
        ...(a.channel === 'email'
          ? {
              subject: a.subject,
              from: `${a.contact.name} <${a.contact.email}>`,
              to: [BRAND_EMAIL],
            }
          : {}),
      };
      if (existing) {
        return mapConv(s, existing.id, (c) => ({
          ...c,
          messages: [...c.messages, message],
          unread: true,
          updatedAt: a.at,
        }));
      }
      const active = creator ? activeCollabsForCreator(s, creator.id, a.at) : [];
      const conv: Conversation = {
        id: a.convId,
        channel: a.channel,
        agencyId: agency?.id ?? creator?.agencyId,
        creatorId: creator?.id,
        collabId: active.length === 1 ? active[0].id : undefined,
        contact: a.contact,
        subject: a.subject,
        messages: [message],
        unread: true,
        updatedAt: a.at,
      };
      return { ...s, conversations: [conv, ...s.conversations] };
    }

    case 'append':
      return mapConv(s, a.conversationId, (c) => ({
        ...c,
        messages: [...c.messages, a.message],
        updatedAt: a.message.direction === 'event' ? c.updatedAt : a.message.at,
        unread: a.markRead ? false : c.unread,
      }));

    case 'status':
      return mapConv(s, a.conversationId, (c) => ({
        ...c,
        messages: c.messages.map((m) =>
          m.id === a.messageId
            ? { ...m, status: a.status, error: a.status === 'failed' ? a.error : undefined }
            : m,
        ),
      }));

    case 'unread':
      return mapConv(s, a.conversationId, (c) => ({ ...c, unread: a.unread }));

    case 'link':
      return mapConv(s, a.conversationId, (c) => ({
        ...c,
        agencyId: a.agencyId ?? creatorById(s, a.creatorId)?.agencyId,
        creatorId: a.creatorId,
        collabId: a.collabId,
      }));

    case 'addAgency':
      return { ...s, agencies: [a.agency, ...(s.agencies ?? [])] };

    case 'updateAgency':
      return {
        ...s,
        agencies: (s.agencies ?? []).map((x) => (x.id === a.id ? { ...x, ...a.patch } : x)),
      };

    case 'addCreator':
      return { ...s, creators: [a.creator, ...s.creators] };

    case 'updateCreator':
      return { ...s, creators: s.creators.map((c) => (c.id === a.id ? { ...c, ...a.patch } : c)) };

    case 'addDraft': {
      const next = mapCollab(s, a.collabId, (c) => ({
        ...c,
        drafts: [...c.drafts, a.draft],
        stage: 'draft_received',
        history: [
          ...c.history,
          { at: a.at, text: `${a.draft.title} received on ${a.channelLabel}` },
        ],
      }));
      return { ...next, tasks: [a.task, ...next.tasks] };
    }

    case 'reviewDraft': {
      const found = findDraft(s, a.draftId);
      if (!found) return s;
      const text =
        a.decision === 'approved'
          ? `${found.draft.title} approved`
          : `Changes requested on ${found.draft.title}${a.feedback ? `: “${a.feedback}”` : ''}`;
      const next = mapCollab(s, found.collab.id, (c) => ({
        ...c,
        stage: a.decision,
        drafts: c.drafts.map((d) =>
          d.id === a.draftId
            ? { ...d, status: a.decision, feedback: a.feedback, reviewedAt: a.at }
            : d,
        ),
        history: [...c.history, { at: a.at, text }],
      }));
      return {
        ...next,
        tasks: next.tasks.map((t) =>
          t.draftId === a.draftId && !t.doneAt ? { ...t, doneAt: a.at } : t,
        ),
      };
    }

    case 'addTask':
      return { ...s, tasks: [a.task, ...s.tasks] };

    case 'completeTask':
      return { ...s, tasks: s.tasks.map((t) => (t.id === a.taskId ? { ...t, doneAt: a.at } : t)) };

    case 'createCampaign':
      return { ...s, campaigns: [a.campaign, ...s.campaigns] };

    case 'updateCampaign':
      return {
        ...s,
        campaigns: s.campaigns.map((c) => (c.id === a.id ? { ...c, ...a.patch } : c)),
      };

    case 'addCollabs':
      return { ...s, collabs: [...s.collabs, ...a.collabs] };

    case 'updateCollab':
      return mapCollab(s, a.id, (c) => ({
        ...c,
        ...a.patch,
        history: a.history ? [...c.history, { at: a.at, text: a.history }] : c.history,
      }));

    case 'updateGift':
      return mapCollab(s, a.id, (c) => ({
        ...c,
        gift: { ...(c.gift ?? { item: 'Gift', cost: 0, courierCost: 0, notes: [] }), ...a.patch },
        history: a.history ? [...c.history, { at: a.at, text: a.history }] : c.history,
      }));

    case 'subscription':
      return { ...s, subscription: { ...s.subscription, ...a.patch } };

    case 'channel':
      return {
        ...s,
        channels: { ...s.channels, [a.channel]: { ...s.channels[a.channel], ...a.patch } },
      };

    case 'demo':
      return { ...s, demo: { ...s.demo, ...a.patch } };

    case 'session':
      return { ...s, session: a.session };

    case 'loyalty':
      return { ...s, loyalty: a.loyalty };

    case 'redemption':
      return { ...s, codeRedemptions: [a.redemption, ...s.codeRedemptions] };

    case 'prefs':
      return { ...s, prefs: { ...s.prefs, ...a.patch } };

    case 'guide':
      return { ...s, guide: a.fn(learningOf(s)) };

    case 'autoReplies':
      return { ...s, autoReplies: a.fn(autoRepliesOf(s)) };

    case 'draftReply':
      return mapConv(s, a.conversationId, (c) => ({ ...c, draftReply: a.draftReply }));

    case 'business':
      return { ...s, business: a.business };

    case 'research':
      return {
        ...s,
        research: [a.entry, ...(s.research ?? []).filter((e) => e.handle !== a.entry.handle)].slice(
          0,
          8,
        ),
      };
  }
}

let counter = 0;
export function uid(prefix: string) {
  counter += 1;
  return `${prefix}-${Date.now().toString(36)}${counter.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export interface Toast {
  id: string;
  title: string;
  body?: string;
  href?: string;
  icon?: 'whatsapp' | 'email' | 'check' | 'alert';
}

function useActions(
  stateRef: React.RefObject<AppState>,
  dispatch: React.Dispatch<Action>,
  showToast: (t: Omit<Toast, 'id'>) => void,
) {
  return useMemo(() => {
    const get = () => stateRef.current as AppState;
    const now = () => Date.now() + get().demo.clockOffset;

    /** Simulated provider delivery: sending → sent (→ delivered on WhatsApp), or failed. */
    function deliver(conversationId: string, messageId: string) {
      const conv = conversationById(get(), conversationId);
      if (!conv) return;
      const account = get().channels[conv.channel];
      const shouldFail = account.status !== 'connected' || get().demo.failNextReply;
      const error =
        account.status !== 'connected'
          ? conv.channel === 'email'
            ? 'PR mailbox is disconnected. Reconnect it in Account.'
            : 'WhatsApp number is disconnected. Reconnect it in Account.'
          : 'Not delivered. The provider did not accept the message.';
      if (get().demo.failNextReply) dispatch({ type: 'demo', patch: { failNextReply: false } });
      setTimeout(() => {
        if (shouldFail) {
          dispatch({ type: 'status', conversationId, messageId, status: 'failed', error });
          return;
        }
        dispatch({ type: 'status', conversationId, messageId, status: 'sent' });
        if (conv.channel === 'whatsapp') {
          setTimeout(
            () => dispatch({ type: 'status', conversationId, messageId, status: 'delivered' }),
            1100,
          );
        }
      }, 900);
    }

    function addEvent(conversationId: string, body: string) {
      dispatch({
        type: 'append',
        conversationId,
        message: { id: uid('ev'), direction: 'event', body, at: now() },
      });
    }

    /** A reply on the conversation's own channel: email replies get a subject, sender and recipient. */
    function outMessage(conv: Conversation, body: string, extra: Partial<Message> = {}): Message {
      const base: Message = {
        id: uid('out'),
        direction: 'out',
        body: body.trim(),
        at: now(),
        status: 'sending',
        ...extra,
      };
      return conv.channel === 'email'
        ? {
            ...base,
            subject: conv.subject ? `Re: ${conv.subject.replace(/^re:\s*/i, '')}` : undefined,
            from: BRAND_EMAIL,
            to: [`${conv.contact.name} <${conv.contact.email}>`],
          }
        : base;
    }

    function logAuto(entry: Omit<AutoReplies['log'][number], 'id' | 'at'>) {
      const at = now();
      dispatch({
        type: 'autoReplies',
        fn: (a) => ({ ...a, log: [{ id: uid('ar'), at, ...entry }, ...a.log].slice(0, 30) }),
      });
    }

    /**
     * Collavue Guide's auto-reply for a message that just arrived: a routine answer sent (or drafted)
     * in the team's style, or a note that it waits for a person because of money, dates or a problem.
     */
    function runAutoReply(conversationId: string, messageId: string) {
      const s = get();
      const conv = conversationById(s, conversationId);
      const msg = conv?.messages.find((m) => m.id === messageId);
      if (!conv || !msg) return;
      // Someone already answered while the Guide was waiting.
      if (conv.messages[conv.messages.length - 1]?.direction === 'out') return;
      const d = autoReplyFor(s, conv, msg);
      if (d.kind === 'none') return;
      const name = firstName(conv.contact.name);
      if (d.kind === 'hold') {
        addEvent(
          conversationId,
          `Collavue Guide didn’t auto-reply: ${d.reason}, so it waits for you`,
        );
        logAuto({ conversationId, outcome: 'held', reason: d.reason });
        return;
      }
      const title = AUTO_RULES.find((r) => r.id === d.rule)?.title ?? 'Auto-reply';
      const settings = autoRepliesOf(s);
      if (settings.mode === 'draft' || s.channels[conv.channel].status !== 'connected') {
        dispatch({
          type: 'draftReply',
          conversationId,
          draftReply: { text: d.text, rule: d.rule, at: now() },
        });
        addEvent(conversationId, `Collavue Guide drafted a reply (${title}) for you to check`);
        logAuto({ conversationId, rule: d.rule, outcome: 'drafted' });
        showToast({
          icon: 'check',
          title: `Reply drafted for ${name}`,
          body: 'Collavue Guide wrote it in your style. Check it and send.',
          href: `/conversation/${conversationId}`,
        });
        return;
      }
      const message = outMessage(conv, d.text, { auto: true });
      dispatch({ type: 'append', conversationId, message });
      deliver(conversationId, message.id);
      logAuto({ conversationId, rule: d.rule, outcome: 'sent' });
      showToast({
        icon: conv.channel,
        title: `Collavue Guide replied to ${name}`,
        body: `${title} · ${d.text.replace(/\s+/g, ' ').slice(0, 80)}`,
        href: `/conversation/${conversationId}`,
      });
    }

    /**
     * Turns a creator's draft link into one review task, attached to the source message.
     * Calling it again for the same message opens the existing review instead of duplicating it.
     */
    function addToDraftReview(
      conversationId: string,
      opts: { messageId?: string; url?: string } = {},
    ): { draftId?: string; needsLink?: boolean; needsUrl?: boolean } {
      const s = get();
      const conv = conversationById(s, conversationId);
      if (!conv) return {};
      if (!conv.creatorId || !conv.collabId) return { needsLink: true };
      const collab = s.collabs.find((c) => c.id === conv.collabId);
      if (!collab) return { needsLink: true };

      const linkMsg = opts.messageId
        ? conv.messages.find((m) => m.id === opts.messageId)
        : [...conv.messages].reverse().find((m) => m.direction === 'in' && m.link);
      const source = linkMsg ?? [...conv.messages].reverse().find((m) => m.direction === 'in');
      const url = opts.url ?? linkMsg?.link?.url;
      if (!url) return { needsUrl: true };

      const existing = collab.drafts.find(
        (d) => (source && d.messageId === source.id && !opts.url) || d.url === url,
      );
      if (existing) return { draftId: existing.id };

      const at = now();
      const version = collab.drafts.length + 1;
      const creator = s.creators.find((c) => c.id === collab.creatorId);
      const draft: Draft = {
        id: uid('dr'),
        version,
        title: linkMsg?.link?.title ?? `Draft ${version}`,
        url,
        thumb: linkMsg?.link?.thumb,
        receivedAt: source?.at ?? at,
        conversationId,
        messageId: source?.id,
        status: 'pending',
      };
      const task: Task = {
        id: uid('task'),
        kind: 'review',
        title: `Review ${creator ? `${firstName(creator.name)}’s` : 'the'} ${collab.deliverable.replace(/^1 /, '')}`,
        private: false,
        conversationId,
        collabId: collab.id,
        draftId: draft.id,
        messageId: source?.id,
        createdAt: at,
      };
      dispatch({
        type: 'addDraft',
        collabId: collab.id,
        draft,
        task,
        at,
        channelLabel: conv.channel === 'email' ? 'email' : 'WhatsApp',
      });
      dispatch({ type: 'unread', conversationId, unread: false });
      addEvent(conversationId, `${draft.title} added to draft review`);
      return { draftId: draft.id };
    }

    return {
      now,

      /** Restores the walkthrough data but keeps the presenter signed in. */
      reset() {
        dispatch({
          type: 'replace',
          state: { ...createSeed(), session: get().session, prefs: get().prefs },
        });
      },

      /** Simulated sign-in: succeeds for any team member of the workspace. */
      signIn(email: string, method: Session['method']): { ok: boolean; error?: string } {
        const member = get().workspace.team.find(
          (m) => normaliseEmail(m.email) === normaliseEmail(email),
        );
        if (!member) {
          return {
            ok: false,
            error: 'No Collavue workspace uses this email. Ask your admin for an invite.',
          };
        }
        dispatch({ type: 'session', session: { ...member, method, signedInAt: now() } });
        return { ok: true };
      },

      setPrefs(patch: NonNullable<AppState['prefs']>) {
        dispatch({ type: 'prefs', patch });
      },

      signOut() {
        dispatch({ type: 'session', session: undefined });
      },

      /** Starts editing the loyalty program; changes stay in a draft until saved. */
      startLoyaltyEdit() {
        const l = get().loyalty;
        if (!l.draft) {
          dispatch({
            type: 'loyalty',
            loyalty: { ...l, draft: JSON.parse(JSON.stringify(l.program)) },
          });
        }
      },

      updateLoyaltyDraft(change: (d: LoyaltyProgram) => LoyaltyProgram) {
        const l = get().loyalty;
        dispatch({ type: 'loyalty', loyalty: { ...l, draft: change(l.draft ?? l.program) } });
      },

      discardLoyaltyDraft() {
        const l = get().loyalty;
        dispatch({ type: 'loyalty', loyalty: { ...l, draft: undefined } });
      },

      saveLoyaltyDraft() {
        const l = get().loyalty;
        if (!l.draft) return;
        const at = now();
        const program: LoyaltyProgram = {
          ...l.draft,
          rewards: [...l.draft.rewards].sort((a, b) => a.cost - b.cost),
          status: 'live',
          launchedAt: l.program.launchedAt ?? at,
          updatedAt: at,
        };
        dispatch({ type: 'loyalty', loyalty: { ...l, program, draft: undefined } });
      },

      setLoyaltyStatus(status: 'live' | 'paused') {
        const l = get().loyalty;
        dispatch({ type: 'loyalty', loyalty: { ...l, program: { ...l.program, status } } });
      },

      /**
       * Records a bill at the counter: finds the customer by phone (or enrols them),
       * applies any reward or wallet credit, then adds what the bill earns.
       */
      recordBill(input: {
        phone: string;
        name?: string;
        bill: number;
        rewardId?: string;
        credit?: number;
        /** A creator's code the customer mentioned (Studio Pro). */
        code?: string;
      }) {
        const state = get();
        const l = state.loyalty;
        const p = l.program;
        const pro = isPro(state);
        const at = now();
        const digits = input.phone.replace(/\D/g, '').slice(-10);
        const existing = findCustomerByPhone(l, input.phone);
        const c: LoyaltyCustomer = existing
          ? { ...existing }
          : {
              id: uid('lc'),
              name: input.name?.trim() || 'Customer',
              phone: `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`,
              joinedAt: at,
              balance: 0,
              wallet: 0,
              visits: 0,
              totalSpend: 0,
              lastVisitAt: at,
            };
        const added: LoyaltyTxn[] = [];
        const unit: LoyaltyTxn['unit'] = p.type === 'cashback' ? 'rupees' : 'points';
        const txn = (
          kind: LoyaltyTxn['kind'],
          amount: number,
          note: string,
          bill?: number,
          u: LoyaltyTxn['unit'] = unit,
        ) => added.push({ id: uid('lt'), customerId: c.id, at, kind, amount, note, bill, unit: u });

        if (!existing && welcomeBonus(p)) {
          c.balance += welcomeBonus(p);
          txn('bonus', welcomeBonus(p), 'Welcome bonus', undefined, 'points');
        }
        let redeemed: string | undefined;
        const reward = input.rewardId ? p.rewards.find((r) => r.id === input.rewardId) : undefined;
        if (reward && c.balance >= reward.cost) {
          c.balance -= reward.cost;
          redeemed = reward.title;
          txn('redeem', reward.cost, `Redeemed ${reward.title}`, undefined, 'points');
        }
        let paid = input.bill;
        if (p.type === 'cashback' && input.credit) {
          const use = Math.min(input.credit, maxCreditFor(p, c, input.bill));
          if (use > 0) {
            c.wallet -= use;
            paid -= use;
            redeemed = `₹${use} cashback`;
            txn('redeem', use, `Paid ₹${use} with cashback`);
          }
        }
        // Loyalty Pro: higher tiers earn more, judged on spend before this bill.
        const tier = pro && l.pro.tiers ? tierFor(c.totalSpend) : undefined;
        const multiplier = tier?.multiplier ?? 1;
        const earned = Math.floor(earnFor(p, paid) * multiplier);
        if (earned) {
          if (p.type === 'cashback') c.wallet += earned;
          else c.balance += earned;
          txn(
            'earn',
            earned,
            `Bill ₹${groupIndian(input.bill)}${multiplier > 1 ? ` · ${tier!.name} ${multiplier}×` : ''}`,
            input.bill,
          );
        }
        c.visits += 1;
        c.totalSpend += input.bill;
        c.lastVisitAt = at;
        const customers = existing
          ? l.customers.map((x) => (x.id === c.id ? c : x))
          : [c, ...l.customers];

        // Loyalty Pro: ask for a Google review after a big enough bill.
        const sends: LoyaltySend[] =
          pro && l.pro.review.on && input.bill >= l.pro.review.minBill
            ? [
                {
                  id: uid('ls'),
                  kind: 'review',
                  title: 'Google review request',
                  at,
                  customerIds: [c.id],
                },
                ...l.sends,
              ]
            : l.sends;
        dispatch({
          type: 'loyalty',
          loyalty: { ...l, customers, txns: [...added.reverse(), ...l.txns], sends },
        });

        // Studio Pro: a creator's code counts this visit as footfall from that creator.
        const codeCollab = pro ? collabByCode(state, input.code) : undefined;
        const codeCreator = codeCollab ? creatorById(state, codeCollab.creatorId) : undefined;
        if (codeCollab) {
          dispatch({
            type: 'redemption',
            redemption: {
              id: uid('red'),
              code: codeCollab.code!,
              collabId: codeCollab.id,
              customerId: c.id,
              bill: input.bill,
              newCustomer: !existing,
              at,
            },
          });
        }
        showToast({
          icon: 'check',
          title: `${earned ? `+${formatBalance(p, earned)}` : 'Bill saved'} · ${c.name}`,
          body: [
            redeemed ? `Redeemed ${redeemed}.` : '',
            codeCreator ? `Counted for ${firstName(codeCreator.name)}’s code.` : '',
            `Balance ${formatBalance(p, balanceOf(p, c))}.`,
            sends !== l.sends ? 'Review request queued.' : 'WhatsApp update simulated.',
          ]
            .filter(Boolean)
            .join(' '),
        });
        return { customerId: c.id, earned, isNew: !existing, redeemed };
      },

      /** Loyalty Pro settings: tiers and automatic messages. */
      setLoyaltyPro(change: (p: LoyaltyPro) => LoyaltyPro) {
        const l = get().loyalty;
        dispatch({ type: 'loyalty', loyalty: { ...l, pro: change(l.pro) } });
      },

      /** Sends one WhatsApp message to a group of customers (simulated). */
      sendLoyaltyMessage(kind: LoyaltySend['kind'], title: string, customerIds: string[]) {
        const l = get().loyalty;
        if (!customerIds.length) return;
        const send: LoyaltySend = { id: uid('ls'), kind, title, at: now(), customerIds };
        dispatch({ type: 'loyalty', loyalty: { ...l, sends: [send, ...l.sends] } });
        showToast({
          icon: 'whatsapp',
          title: `Sent to ${customerIds.length} ${customerIds.length === 1 ? 'customer' : 'customers'}`,
          body: `${title} · WhatsApp delivery simulated`,
        });
      },

      redeemReward(customerId: string, rewardId: string): boolean {
        const l = get().loyalty;
        const c = l.customers.find((x) => x.id === customerId);
        const r = l.program.rewards.find((x) => x.id === rewardId);
        if (!c || !r || c.balance < r.cost) return false;
        const at = now();
        const updated = { ...c, balance: c.balance - r.cost };
        dispatch({
          type: 'loyalty',
          loyalty: {
            ...l,
            customers: l.customers.map((x) => (x.id === c.id ? updated : x)),
            txns: [
              {
                id: uid('lt'),
                customerId,
                at,
                kind: 'redeem',
                amount: r.cost,
                unit: 'points',
                note: `Redeemed ${r.title}`,
              },
              ...l.txns,
            ],
          },
        });
        showToast({
          icon: 'check',
          title: `${r.title} redeemed`,
          body: `${c.name} has ${formatBalance(l.program, updated.balance)} left.`,
        });
        return true;
      },

      advanceDay() {
        dispatch({ type: 'demo', patch: { clockOffset: get().demo.clockOffset + DAY_MS } });
      },

      setFailNextReply(v: boolean) {
        dispatch({ type: 'demo', patch: { failNextReply: v } });
      },

      simulateIncoming(channel: Channel): {
        ok: boolean;
        conversationId?: string;
        reason?: string;
      } {
        const s = get();
        if (s.channels[channel].status !== 'connected') {
          return {
            ok: false,
            reason:
              channel === 'email'
                ? 'The PR mailbox is disconnected, so no email can arrive. Reconnect it under Connected channels.'
                : 'The WhatsApp number is disconnected, so no message can arrive. Reconnect it under Connected channels.',
          };
        }
        const at = now();
        const id = uid('in');
        const convId = uid('cv');
        let contact: { name: string; phone?: string; email?: string };
        let body: string;
        let subject: string | undefined;
        let about: string | undefined;
        if (channel === 'whatsapp') {
          const item = WHATSAPP_SCRIPT[s.demo.whatsappScript % WHATSAPP_SCRIPT.length];
          contact = { name: item.name, phone: item.phone };
          body = item.body;
          about = item.about;
          dispatch({ type: 'demo', patch: { whatsappScript: s.demo.whatsappScript + 1 } });
        } else {
          const item = EMAIL_SCRIPT[s.demo.emailScript % EMAIL_SCRIPT.length];
          contact = { name: item.name, email: item.email };
          body = item.body;
          subject = item.subject;
          about = item.about;
          dispatch({ type: 'demo', patch: { emailScript: s.demo.emailScript + 1 } });
        }
        dispatch({ type: 'receive', id, convId, at, channel, contact, body, subject, about });
        dispatch({ type: 'channel', channel, patch: { lastSyncAt: at } });
        // The reducer either appended to an existing thread or created convId; find which.
        const after = reducer(s, {
          type: 'receive',
          id,
          convId,
          at,
          channel,
          contact,
          body,
          subject,
          about,
        });
        const target = after.conversations.find((c) => c.messages.some((m) => m.id === id));
        if (target && autoRepliesOf(s).on) setTimeout(() => runAutoReply(target.id, id), 1600);
        showToast({
          icon: channel,
          title:
            channel === 'email' ? `New email · ${contact.name}` : `New WhatsApp · ${contact.name}`,
          body: channel === 'email' ? subject : body,
          href: target ? `/conversation/${target.id}` : '/inbox',
        });
        return { ok: true, conversationId: target?.id };
      },

      sendReply(conversationId: string, body: string) {
        const conv = conversationById(get(), conversationId);
        if (!conv || !body.trim()) return;
        const message = outMessage(conv, body);
        dispatch({ type: 'append', conversationId, message, markRead: true });
        if (conv.draftReply) dispatch({ type: 'draftReply', conversationId });
        deliver(conversationId, message.id);
      },

      /** Collavue Guide's learning: memories, taught and liked answers, unanswered questions. */
      updateGuide(fn: (g: GuideLearning) => GuideLearning) {
        dispatch({ type: 'guide', fn });
      },

      /** What the business looks for in creators, used by creator research. */
      setBusiness(business: BusinessProfile) {
        dispatch({ type: 'business', business });
      },

      /** Keeps a creator someone just researched at the top of "Recently checked". */
      noteResearch(entry: Omit<ResearchEntry, 'at'>) {
        dispatch({ type: 'research', entry: { ...entry, at: now() } });
      },

      setAutoReplies(patch: Partial<AutoReplies>) {
        dispatch({ type: 'autoReplies', fn: (a) => ({ ...a, ...patch }) });
      },

      clearDraftReply(conversationId: string) {
        dispatch({ type: 'draftReply', conversationId });
      },

      /** Retries the same message in place, so the creator never receives a duplicate. */
      retry(conversationId: string, messageId: string) {
        dispatch({ type: 'status', conversationId, messageId, status: 'sending' });
        deliver(conversationId, messageId);
      },

      addNote(conversationId: string, body: string) {
        if (!body.trim()) return;
        dispatch({
          type: 'append',
          conversationId,
          message: {
            id: uid('note'),
            direction: 'note',
            body: body.trim(),
            at: now(),
            from: 'You',
          },
        });
      },

      setUnread(conversationId: string, unread: boolean) {
        dispatch({ type: 'unread', conversationId, unread });
      },

      /** Links a thread to an agency, the roster creator it is about, and a booking. */
      linkConversation(
        conversationId: string,
        link: { agencyId?: string; creatorId?: string; collabId?: string },
      ) {
        dispatch({ type: 'link', conversationId, ...link });
        const s = get();
        const creator = s.creators.find((c) => c.id === link.creatorId);
        const agency = agencyById(s, link.agencyId ?? creator?.agencyId);
        const collab = s.collabs.find((c) => c.id === link.collabId);
        const camp = collab ? s.campaigns.find((c) => c.id === collab.campaignId) : undefined;
        const who = [agency?.name, creator?.name].filter(Boolean).join(' · ');
        addEvent(conversationId, `Linked to ${who || 'agency'}${camp ? ` · ${camp.name}` : ''}`);
      },

      addAgency(data: Omit<Agency, 'id' | 'createdAt'>): string {
        const id = uid('ag');
        dispatch({ type: 'addAgency', agency: { ...data, id, createdAt: now() } });
        return id;
      },

      updateAgency(id: string, patch: Partial<Agency>) {
        dispatch({ type: 'updateAgency', id, patch });
      },

      addCreator(data: Omit<Creator, 'id' | 'createdAt'>): string {
        const id = uid('cr');
        dispatch({ type: 'addCreator', creator: { ...data, id, createdAt: now() } });
        return id;
      },

      updateCreator(id: string, patch: Partial<Creator>) {
        dispatch({ type: 'updateCreator', id, patch });
      },

      addToDraftReview,

      /** Adds a draft link by hand from the deliverable screen, using its latest conversation as the source. */
      addDraftLink(collabId: string, url: string): string | undefined {
        const s = get();
        const collab = s.collabs.find((c) => c.id === collabId);
        if (!collab) return undefined;
        const conv = s.conversations
          .filter((c) => c.collabId === collabId)
          .sort((a, b) => b.updatedAt - a.updatedAt)[0];
        if (conv) return addToDraftReview(conv.id, { url }).draftId;
        const at = now();
        const version = collab.drafts.length + 1;
        const creator = s.creators.find((c) => c.id === collab.creatorId);
        const draft: Draft = {
          id: uid('dr'),
          version,
          title: `Draft ${version}`,
          url,
          receivedAt: at,
          status: 'pending',
        };
        const task: Task = {
          id: uid('task'),
          kind: 'review',
          title: `Review ${creator ? `${firstName(creator.name)}’s` : 'the'} draft`,
          private: false,
          collabId,
          draftId: draft.id,
          createdAt: at,
        };
        dispatch({ type: 'addDraft', collabId, draft, task, at, channelLabel: 'manual entry' });
        return draft.id;
      },

      reviewDraft(draftId: string, decision: 'approved' | 'changes_requested', feedback?: string) {
        const found = findDraft(get(), draftId);
        dispatch({ type: 'reviewDraft', draftId, decision, feedback, at: now() });
        if (found?.draft.conversationId) {
          addEvent(
            found.draft.conversationId,
            decision === 'approved'
              ? `${found.draft.title} approved`
              : `Changes requested on ${found.draft.title}`,
          );
        }
      },

      addFollowUp(
        conversationId: string,
        title: string,
        dueAt: number,
        isPrivate: boolean,
      ): string {
        const conv = conversationById(get(), conversationId);
        const id = uid('task');
        dispatch({
          type: 'addTask',
          task: {
            id,
            kind: 'followup',
            title,
            dueAt,
            private: isPrivate,
            conversationId,
            collabId: conv?.collabId,
            messageId: conv
              ? [...conv.messages].reverse().find((m) => m.direction === 'in')?.id
              : undefined,
            createdAt: now(),
          },
        });
        addEvent(
          conversationId,
          `Follow-up set for ${fmtDue(dueAt, now())}${isPrivate ? ' · private task' : ''}`,
        );
        return id;
      },

      completeTask(taskId: string) {
        dispatch({ type: 'completeTask', taskId, at: now() });
      },

      createCampaign(data: Omit<Campaign, 'id' | 'createdAt'>): string {
        const id = uid('cmp');
        dispatch({ type: 'createCampaign', campaign: { ...data, id, createdAt: now() } });
        return id;
      },

      updateCampaign(id: string, patch: Partial<Campaign>) {
        dispatch({ type: 'updateCampaign', id, patch });
      },

      addCreatorsToCampaign(campaignId: string, creatorIds: string[]): string[] {
        const campaign = get().campaigns.find((c) => c.id === campaignId);
        const at = now();
        const taken = takenCodes(get());
        const collabs: Collab[] = creatorIds.map((creatorId) => {
          const creator = creatorById(get(), creatorId);
          const agency = agencyById(get(), creator?.agencyId);
          return {
            id: uid('col'),
            campaignId,
            creatorId,
            code: suggestCode(taken, creator?.name ?? ''),
            stage: 'shortlisted',
            dealType: 'paid',
            deliverable: '1 Instagram reel',
            fee: 0,
            deadline: campaign ? campaign.endDate - 2 * DAY_MS : at + 10 * DAY_MS,
            drafts: [],
            history: [
              { at, text: agency ? `Shortlisted from ${agency.name}’s roster` : 'Shortlisted' },
            ],
          };
        });
        dispatch({ type: 'addCollabs', collabs });
        return collabs.map((c) => c.id);
      },

      updateCollab(id: string, patch: Partial<Collab>, history?: string) {
        dispatch({ type: 'updateCollab', id, patch, history, at: now() });
      },

      setStage(id: string, stage: Stage) {
        dispatch({
          type: 'updateCollab',
          id,
          patch: { stage },
          history: `Moved to ${STAGE_LABEL[stage]}`,
          at: now(),
        });
      },

      publish(id: string, url: string) {
        dispatch({
          type: 'updateCollab',
          id,
          patch: { stage: 'published', publishedUrl: url.trim(), publishedAt: now() },
          history: 'Published link saved',
          at: now(),
        });
      },

      setMetrics(id: string, reach?: number, engagements?: number) {
        dispatch({
          type: 'updateCollab',
          id,
          patch: { reach, engagements, metricsSource: 'manual', metricsFetchedAt: undefined },
          history: 'Reach and engagements entered manually',
          at: now(),
        });
      },

      updateGift(id: string, patch: Partial<GiftKit>, history?: string) {
        dispatch({ type: 'updateGift', id, patch, history, at: now() });
      },

      /** Simulated payment for a plan: starts a paid month from today. */
      activateSubscription(tier: PlanTier = 'studio') {
        const at = now();
        const sub = get().subscription;
        const plan = PLANS[tier];
        const renewsAt = new Date(at);
        renewsAt.setMonth(renewsAt.getMonth() + 1);
        dispatch({
          type: 'subscription',
          patch: {
            tier,
            plan: plan.name,
            pricePerMonth: plan.price,
            status: 'active',
            renewsAt: renewsAt.getTime(),
            cancelEffectiveAt: undefined,
            trialEndsAt: undefined,
            invoices: [{ id: uid('inv'), at, amount: plan.price }, ...sub.invoices],
          },
        });
      },

      /** Moves between plans without a payment (downgrade, or the presenter's shortcut). */
      changePlan(tier: PlanTier) {
        const plan = PLANS[tier];
        dispatch({
          type: 'subscription',
          patch: { tier, plan: plan.name, pricePerMonth: plan.price },
        });
        if (tier !== 'pro') dispatch({ type: 'demo', patch: { proTour: null } });
      },

      /** The Studio Pro tour: shows one feature at a time (index into PRO_FEATURES); null ends it. */
      setProTour(step: number | null) {
        dispatch({ type: 'demo', patch: { proTour: step } });
      },

      /** Studio Pro: a creator's code, unique within the workspace. */
      setCode(collabId: string, code: string): { ok: boolean; error?: string } {
        const k = code.replace(/\s+/g, '').toUpperCase();
        if (!/^[A-Z0-9]{4,12}$/.test(k))
          return { ok: false, error: 'Use 4 to 12 letters or numbers, like AANYA10.' };
        const other = collabByCode(get(), k);
        if (other && other.id !== collabId)
          return { ok: false, error: `${k} is already another creator’s code.` };
        dispatch({
          type: 'updateCollab',
          id: collabId,
          patch: { code: k },
          history: `Creator code set to ${k}`,
          at: now(),
        });
        return { ok: true };
      },

      /** Studio Pro: fetches post results from the creator's connected Instagram (simulated). */
      fetchInstagramResults(collabId: string) {
        const s = get();
        const col = s.collabs.find((c) => c.id === collabId);
        if (!col) return undefined;
        const followers = creatorById(s, col.creatorId)?.followers ?? 40000;
        const story = /stor/i.test(col.deliverable);
        const reach = Math.round((followers * (story ? 0.34 : 0.58)) / 10) * 10;
        const engagements = Math.round(reach * (story ? 0.065 : 0.074));
        dispatch({
          type: 'updateCollab',
          id: collabId,
          patch: { reach, engagements, metricsSource: 'instagram', metricsFetchedAt: now() },
          history: 'Reach and engagements fetched from Instagram',
          at: now(),
        });
        return { reach, engagements };
      },

      connectInstagram(creatorId: string) {
        dispatch({ type: 'updateCreator', id: creatorId, patch: { instagramConnected: true } });
      },

      /** Studio Pro: WhatsApp reminders two days before the deadline and on the morning it is due. */
      setReminders(collabId: string, on: boolean) {
        const s = get();
        const col = s.collabs.find((c) => c.id === collabId);
        if (!col) return;
        const first = col.deadline - 2 * DAY_MS;
        const text = on
          ? `Deadline reminders on · WhatsApp on ${fmtDay(first)} and ${fmtDay(col.deadline)}, 10:00 am`
          : 'Deadline reminders off';
        dispatch({
          type: 'updateCollab',
          id: collabId,
          patch: { reminders: on },
          history: text,
          at: now(),
        });
        const conv = s.conversations
          .filter((c) => c.collabId === collabId)
          .sort((a, b) => b.updatedAt - a.updatedAt)[0];
        if (conv) addEvent(conv.id, text);
      },

      cancelSubscription() {
        const sub = get().subscription;
        const effective = sub.status === 'trial' ? sub.trialEndsAt : sub.renewsAt;
        dispatch({
          type: 'subscription',
          patch: { status: 'cancelling', cancelEffectiveAt: effective },
        });
      },

      resumeSubscription() {
        const sub = get().subscription;
        dispatch({
          type: 'subscription',
          patch: { status: sub.renewsAt ? 'active' : 'trial', cancelEffectiveAt: undefined },
        });
      },

      setChannel(channel: Channel, status: ChannelAccount['status']) {
        const at = now();
        dispatch({
          type: 'channel',
          channel,
          patch: status === 'connected' ? { status, connectedAt: at, lastSyncAt: at } : { status },
        });
      },

      syncChannel(channel: Channel) {
        dispatch({ type: 'channel', channel, patch: { lastSyncAt: now() } });
      },
    };
  }, [dispatch, showToast, stateRef]);
}

export type Actions = ReturnType<typeof useActions>;

interface Ctx {
  state: AppState;
  actions: Actions;
  toast: Toast | null;
  dismissToast: () => void;
  showToast: (t: Omit<Toast, 'id'>) => void;
}

const StoreContext = createContext<Ctx | null>(null);

/** Messages persisted mid-send are marked failed on the next launch so they can be retried. */
function sanitise(s: AppState): AppState {
  return {
    ...s,
    agencies: s.agencies ?? [],
    conversations: s.conversations.map((c) => ({
      ...c,
      messages: c.messages.map((m) =>
        m.status === 'sending'
          ? { ...m, status: 'failed', error: 'Sending was interrupted. Tap Retry.' }
          : m,
      ),
    })),
  };
}

export function StoreProvider({
  children,
  fallback,
}: {
  children: React.ReactNode;
  fallback: React.ReactNode;
}) {
  const [state, dispatch] = useReducer(reducer, undefined, createSeed);
  const [ready, setReady] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const stateRef = useRef<AppState>(state);
  stateRef.current = state;

  const showToast = useCallback((t: Omit<Toast, 'id'>) => setToast({ ...t, id: uid('toast') }), []);
  const dismissToast = useCallback(() => setToast(null), []);
  const actions = useActions(stateRef, dispatch, showToast);

  useEffect(() => {
    let alive = true;
    AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        if (!alive || !raw) return;
        const saved = JSON.parse(raw) as AppState;
        if (saved?.version === SEED_VERSION) dispatch({ type: 'replace', state: sanitise(saved) });
      })
      .catch(() => {})
      .finally(() => alive && setReady(true));
    return () => {
      alive = false;
    };
  }, []);

  // Save on every change, so closing the app straight after an action never loses it.
  useEffect(() => {
    if (!ready) return;
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(state)).catch(() => {});
  }, [state, ready]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(t);
  }, [toast]);

  const value = useMemo(
    () => ({ state, actions, toast, dismissToast, showToast }),
    [state, actions, toast, dismissToast, showToast],
  );

  if (!ready) return <>{fallback}</>;
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside StoreProvider');
  return ctx;
}

/** The demo clock, ticking every 30 seconds so "Today" and due times stay current. */
export function useNow(): number {
  const { state } = useStore();
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), 30000);
    return () => clearInterval(t);
  }, []);
  return useMemo(() => Date.now() + state.demo.clockOffset, [state.demo.clockOffset, tick]);
}
