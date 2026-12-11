import { endOfDay, firstName } from '../lib/format';
import type {
  Agency,
  AppState,
  Campaign,
  Collab,
  Conversation,
  Creator,
  Draft,
  Stage,
  Task,
} from './types';

export const creatorById = (s: AppState, id?: string): Creator | undefined =>
  id ? s.creators.find((c) => c.id === id) : undefined;

// ── Agencies ────────────────────────────────────────────────────────────────

/** Older saved data has no agencies. */
export const agenciesOf = (s: AppState): Agency[] => s.agencies ?? [];

export const agencyById = (s: AppState, id?: string): Agency | undefined =>
  id ? agenciesOf(s).find((a) => a.id === id) : undefined;

/** The agency that represents a creator. */
export const agencyOf = (s: AppState, creator?: Creator): Agency | undefined =>
  agencyById(s, creator?.agencyId);

/** The agency behind a booking. */
export const agencyForCollab = (s: AppState, collab?: Collab): Agency | undefined =>
  collab ? agencyOf(s, creatorById(s, collab.creatorId)) : undefined;

/** Creators on an agency's roster, biggest first. */
export const rosterOf = (s: AppState, agencyId: string): Creator[] =>
  s.creators
    .filter((c) => c.agencyId === agencyId)
    .sort((a, b) => (b.followers ?? 0) - (a.followers ?? 0));

export const collabsForAgency = (s: AppState, agencyId: string): Collab[] => {
  const ids = new Set(rosterOf(s, agencyId).map((c) => c.id));
  return s.collabs.filter((c) => ids.has(c.creatorId));
};

export const conversationsForAgency = (s: AppState, agencyId: string) =>
  s.conversations
    .filter((c) => c.agencyId === agencyId || creatorById(s, c.creatorId)?.agencyId === agencyId)
    .sort((a, b) => b.updatedAt - a.updatedAt);

/** The agency a conversation is with: set on the thread, or through the creator it is about. */
export const agencyForConversation = (s: AppState, c?: Conversation): Agency | undefined =>
  c ? (agencyById(s, c.agencyId) ?? agencyOf(s, creatorById(s, c.creatorId))) : undefined;

/** Finds the one agency whose manager owns a phone number or email. */
export function matchAgency(
  s: AppState,
  contact: { phone?: string; email?: string },
  normalise: { phone: (p?: string) => string; email: (e?: string) => string },
): Agency | undefined {
  const matches = agenciesOf(s).filter((a) =>
    contact.phone
      ? normalise.phone(a.contact.phone) !== '' &&
        normalise.phone(a.contact.phone) === normalise.phone(contact.phone)
      : normalise.email(a.contact.email) !== '' &&
        normalise.email(a.contact.email) === normalise.email(contact.email),
  );
  return matches.length === 1 ? matches[0] : undefined;
}

/** The one roster creator named in a message, by first name or handle. */
export function creatorNamedIn(s: AppState, agencyId: string, text: string): Creator | undefined {
  const t = text.toLowerCase();
  const hits = rosterOf(s, agencyId).filter((c) => {
    const first = firstName(c.name).toLowerCase();
    return (
      new RegExp(`\\b${first}(’s|'s)?\\b`).test(t) ||
      (!!c.handle && t.includes(c.handle.toLowerCase()))
    );
  });
  return hits.length === 1 ? hits[0] : undefined;
}

export const campaignById = (s: AppState, id?: string): Campaign | undefined =>
  id ? s.campaigns.find((c) => c.id === id) : undefined;

export const collabById = (s: AppState, id?: string): Collab | undefined =>
  id ? s.collabs.find((c) => c.id === id) : undefined;

export const conversationById = (s: AppState, id?: string): Conversation | undefined =>
  id ? s.conversations.find((c) => c.id === id) : undefined;

export const collabsForCampaign = (s: AppState, campaignId: string) =>
  s.collabs.filter((c) => c.campaignId === campaignId);

export const collabsForCreator = (s: AppState, creatorId: string) =>
  s.collabs.filter((c) => c.creatorId === creatorId);

export const conversationsForCreator = (s: AppState, creatorId: string) =>
  s.conversations
    .filter((c) => c.creatorId === creatorId)
    .sort((a, b) => b.updatedAt - a.updatedAt);

export const conversationsForCollab = (s: AppState, collab: Collab) =>
  s.conversations.filter((c) => c.collabId === collab.id).sort((a, b) => b.updatedAt - a.updatedAt);

export function isCampaignActive(c: Campaign, now: number) {
  return c.endDate >= now;
}

/** Collaborations a new message could belong to: campaign still running and post not yet live. */
export function activeCollabsForCreator(s: AppState, creatorId: string, now: number): Collab[] {
  return s.collabs.filter((col) => {
    if (col.creatorId !== creatorId || col.stage === 'published') return false;
    const camp = campaignById(s, col.campaignId);
    return !!camp && isCampaignActive(camp, now);
  });
}

export function findDraft(
  s: AppState,
  draftId?: string,
): { collab: Collab; draft: Draft } | undefined {
  if (!draftId) return undefined;
  for (const collab of s.collabs) {
    const draft = collab.drafts.find((d) => d.id === draftId);
    if (draft) return { collab, draft };
  }
  return undefined;
}

export const unreadCount = (s: AppState) => s.conversations.filter((c) => c.unread).length;

export const openTasks = (s: AppState) => s.tasks.filter((t) => !t.doneAt);

const STAGE_RANK: Record<Stage, number> = {
  shortlisted: 0,
  contacted: 1,
  confirmed: 2,
  draft_received: 3,
  changes_requested: 3,
  approved: 4,
  published: 5,
};

export const stageAtLeast = (stage: Stage, min: Stage) => STAGE_RANK[stage] >= STAGE_RANK[min];

export interface Spend {
  fees: number;
  gifts: number;
  courier: number;
  committed: number;
  budget: number;
  remaining: number;
  published: number;
  deliverables: number;
  reach: number;
  engagements: number;
  hasMetrics: boolean;
}

/** Fees count once a creator is confirmed; gift and courier costs count once the kit is dispatched. */
export function campaignSpend(s: AppState, campaign: Campaign): Spend {
  const cols = collabsForCampaign(s, campaign.id);
  let fees = 0;
  let gifts = 0;
  let courier = 0;
  let reach = 0;
  let engagements = 0;
  let hasMetrics = false;
  for (const c of cols) {
    if (stageAtLeast(c.stage, 'confirmed') && c.dealType !== 'barter') fees += c.fee;
    if (c.gift?.dispatchedAt) {
      gifts += c.gift.cost;
      courier += c.gift.courierCost;
    }
    if (c.reach != null || c.engagements != null) hasMetrics = true;
    reach += c.reach ?? 0;
    engagements += c.engagements ?? 0;
  }
  const committed = fees + gifts + courier;
  return {
    fees,
    gifts,
    courier,
    committed,
    budget: campaign.budget,
    remaining: campaign.budget - committed,
    published: cols.filter((c) => c.stage === 'published').length,
    deliverables: cols.filter((c) => stageAtLeast(c.stage, 'confirmed')).length,
    reach,
    engagements,
    hasMetrics,
  };
}

export type QueueKind = 'message' | 'followup' | 'review' | 'live_link';

export interface QueueItem {
  key: string;
  kind: QueueKind;
  title: string;
  subtitle: string;
  href: string;
  at: number;
  creatorId?: string;
  overdue?: boolean;
}

/** The Today work queue: each item opens the exact conversation or deliverable that needs attention. */
export function todayQueue(
  s: AppState,
  now: number,
): { queue: QueueItem[]; upcoming: (Task & { href: string })[] } {
  const queue: QueueItem[] = [];
  const eod = endOfDay(now);

  for (const t of openTasks(s)) {
    if (t.kind === 'review' && t.draftId) {
      const found = findDraft(s, t.draftId);
      if (!found) continue;
      const creator = creatorById(s, found.collab.creatorId);
      queue.push({
        key: t.id,
        kind: 'review',
        title: t.title,
        subtitle: `${found.draft.title} · ${creator ? firstName(creator.name) : 'Creator'}`,
        href: `/review/${t.draftId}`,
        at: t.createdAt,
        creatorId: creator?.id,
      });
    }
    if (t.kind === 'followup' && t.dueAt != null && t.dueAt <= eod) {
      const conv = conversationById(s, t.conversationId);
      queue.push({
        key: t.id,
        kind: 'followup',
        title: t.title,
        subtitle: `${conv?.channel === 'email' ? 'Email' : 'WhatsApp'} · ${conv?.contact.name ?? ''}${
          agencyForConversation(s, conv) ? `, ${agencyForConversation(s, conv)?.name}` : ''
        }`,
        href: conv ? `/conversation/${conv.id}` : '/inbox',
        at: t.dueAt,
        creatorId: conv?.creatorId,
        overdue: t.dueAt < now,
      });
    }
  }

  for (const c of s.conversations) {
    if (!c.unread) continue;
    const last = [...c.messages].reverse().find((m) => m.direction === 'in');
    const agency = agencyForConversation(s, c);
    const about = creatorById(s, c.creatorId);
    queue.push({
      key: `msg-${c.id}`,
      kind: 'message',
      title: `Reply to ${firstName(c.contact.name)}${agency ? ` at ${agency.name}` : ''}${
        about ? ` about ${firstName(about.name)}` : ''
      }`,
      subtitle: `${c.channel === 'email' ? 'Email' : 'WhatsApp'} · ${
        c.channel === 'email' ? (c.subject ?? '') : (last?.body ?? '')
      }`,
      href: `/conversation/${c.id}`,
      at: c.updatedAt,
      creatorId: c.creatorId,
    });
  }

  for (const col of s.collabs) {
    if (col.stage !== 'approved' || col.publishedUrl) continue;
    const creator = creatorById(s, col.creatorId);
    queue.push({
      key: `live-${col.id}`,
      kind: 'live_link',
      title: `Add live link for ${creator ? firstName(creator.name) : 'creator'}`,
      subtitle: `${col.deliverable} · approved`,
      href: `/collab/${col.id}`,
      at: col.history[col.history.length - 1]?.at ?? now,
      creatorId: col.creatorId,
    });
  }

  const order: Record<QueueKind, number> = { followup: 0, review: 1, message: 2, live_link: 3 };
  queue.sort((a, b) => order[a.kind] - order[b.kind] || b.at - a.at);

  const upcoming = openTasks(s)
    .filter((t) => t.kind === 'followup' && t.dueAt != null && t.dueAt > eod)
    .sort((a, b) => (a.dueAt ?? 0) - (b.dueAt ?? 0))
    .map((t) => ({
      ...t,
      href: t.conversationId ? `/conversation/${t.conversationId}` : '/inbox',
    }));

  return { queue, upcoming };
}

/** Finds the one creator who owns a phone number or email; no match when zero or several do. */
export function matchCreator(
  s: AppState,
  contact: { phone?: string; email?: string },
  normalise: { phone: (p?: string) => string; email: (e?: string) => string },
): Creator | undefined {
  const matches = s.creators.filter((c) =>
    contact.phone
      ? normalise.phone(c.phone) !== '' &&
        normalise.phone(c.phone) === normalise.phone(contact.phone)
      : normalise.email(c.email) !== '' &&
        normalise.email(c.email) === normalise.email(contact.email),
  );
  return matches.length === 1 ? matches[0] : undefined;
}

// ── Studio Pro ──────────────────────────────────────────────────────────────

export const isPro = (s: AppState) => s.subscription.tier === 'pro';

/** What one collaboration has cost so far: the fee once confirmed, the kit once dispatched. */
export function collabCost(c: Collab): number {
  const fee = stageAtLeast(c.stage, 'confirmed') && c.dealType !== 'barter' ? c.fee : 0;
  const gift = c.gift?.dispatchedAt ? c.gift.cost + c.gift.courierCost : 0;
  return fee + gift;
}

export const normaliseCode = (code?: string) => (code ?? '').replace(/\s+/g, '').toUpperCase();

export function collabByCode(s: AppState, code?: string): Collab | undefined {
  const k = normaliseCode(code);
  return k ? s.collabs.find((c) => normaliseCode(c.code) === k) : undefined;
}

/** A code from the creator's first name, e.g. AANYA10, that is not in `taken` (which it then joins). */
export function suggestCode(taken: Set<string>, creatorName: string): string {
  const base =
    (creatorName.split(/\s+/)[0] || '').replace(/[^a-z]/gi, '').toUpperCase() || 'CREATOR';
  let code = `${base}10`;
  for (let n = 2; taken.has(code); n += 1) code = `${base}${n}0`;
  taken.add(code);
  return code;
}

export const takenCodes = (s: AppState) =>
  new Set(s.collabs.map((c) => normaliseCode(c.code)).filter(Boolean));

export interface CodeStats {
  visits: number;
  newCustomers: number;
  sales: number;
}

export function codeStats(s: AppState, collabId: string): CodeStats {
  const rows = s.codeRedemptions.filter((r) => r.collabId === collabId);
  return {
    visits: rows.length,
    newCustomers: rows.filter((r) => r.newCustomer).length,
    sales: rows.reduce((t, r) => t + r.bill, 0),
  };
}

/** Footfall and sales from each creator's code in one campaign, with what each visit cost. */
export function campaignFootfall(s: AppState, campaign: Campaign) {
  const rows = collabsForCampaign(s, campaign.id).map((collab) => {
    const stats = codeStats(s, collab.id);
    const cost = collabCost(collab);
    return {
      collab,
      creator: creatorById(s, collab.creatorId),
      ...stats,
      cost,
      costPerVisit: stats.visits ? Math.round(cost / stats.visits) : undefined,
    };
  });
  const visits = rows.reduce((t, r) => t + r.visits, 0);
  const sales = rows.reduce((t, r) => t + r.sales, 0);
  const cost = rows.reduce((t, r) => t + r.cost, 0);
  return {
    rows,
    visits,
    newCustomers: rows.reduce((t, r) => t + r.newCustomers, 0),
    sales,
    cost,
    /** Sales per rupee spent, e.g. 1.9 means ₹1.90 of bills for every ₹1. */
    return: cost ? sales / cost : undefined,
  };
}

/** An agency's track record across its roster and every campaign (Studio Pro scorecard). */
export function agencyScorecard(s: AppState, agencyId: string) {
  const roster = rosterOf(s, agencyId);
  const cards = roster.map((c) => creatorScorecard(s, c.id));
  const sum = (f: (c: ReturnType<typeof creatorScorecard>) => number) =>
    cards.reduce((t, c) => t + f(c), 0);
  const published = sum((c) => c.published);
  const onTime = sum((c) => c.onTime);
  const engagements = sum((c) => c.engagements);
  const publishedCost = collabsForAgency(s, agencyId)
    .filter((c) => c.stage === 'published')
    .reduce((t, c) => t + collabCost(c), 0);
  return {
    creators: roster.length,
    booked: roster.filter((c) => collabsForCreator(s, c.id).length > 0).length,
    campaigns: new Set(collabsForAgency(s, agencyId).map((c) => c.campaignId)).size,
    bookings: sum((c) => c.campaigns),
    published,
    onTime,
    onTimeRate: published ? Math.round((onTime / published) * 100) : undefined,
    cost: sum((c) => c.cost),
    reach: sum((c) => c.reach),
    engagements,
    costPerEngagement: engagements ? publishedCost / engagements : undefined,
    visits: sum((c) => c.visits),
    sales: sum((c) => c.sales),
  };
}

/** A creator's track record across every campaign, for the Studio Pro scorecard. */
export function creatorScorecard(s: AppState, creatorId: string) {
  const collabs = collabsForCreator(s, creatorId);
  const published = collabs.filter((c) => c.stage === 'published');
  const onTime = published.filter((c) => (c.publishedAt ?? Infinity) <= c.deadline).length;
  const cost = collabs.reduce((t, c) => t + collabCost(c), 0);
  const reach = published.reduce((t, c) => t + (c.reach ?? 0), 0);
  const engagements = published.reduce((t, c) => t + (c.engagements ?? 0), 0);
  const publishedCost = published.reduce((t, c) => t + collabCost(c), 0);
  const codes = collabs.map((c) => codeStats(s, c.id));
  const visits = codes.reduce((t, c) => t + c.visits, 0);
  const sales = codes.reduce((t, c) => t + c.sales, 0);
  return {
    campaigns: collabs.length,
    published: published.length,
    onTime,
    onTimeRate: published.length ? Math.round((onTime / published.length) * 100) : undefined,
    cost,
    reach,
    engagements,
    costPerEngagement: engagements ? publishedCost / engagements : undefined,
    visits,
    sales,
  };
}
