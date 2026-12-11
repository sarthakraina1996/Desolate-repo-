// What Collavue Guide works out by itself from the workspace's own data: which creators bring
// customers in for the least, which agency gets most of the spend and posts on time, what the
// team usually pays, how fast it replies, when the counter is busiest. Worked out afresh from the data every time, so it keeps learning as the team works.
// Each one shows its evidence and how sure the Guide is; the team can hide any of them.
import { inr as fmtINR } from '../lib/format';
import { tokens } from './guide';
import { sortedRewards } from './loyalty';
import {
  agenciesOf,
  agencyById,
  agencyForCollab,
  campaignById,
  codeStats,
  collabCost,
  creatorById,
  creatorScorecard,
  isPro,
} from './selectors';
import type { AppState, Collab, GuideLearning } from './types';

export interface Insight {
  /** Stable for the same kind of finding, so hiding it sticks. */
  id: string;
  topic: 'agencies' | 'creators' | 'money' | 'inbox' | 'drafts' | 'loyalty';
  text: string;
  /** What it is based on. */
  evidence: string;
  /** What to do about it, when there's something to do. */
  tip?: string;
  /** How many data points it rests on. */
  samples: number;
  confidence: 'low' | 'medium' | 'high';
  /** Agencies, creators and campaigns it is about, so their briefs can mention it. */
  about: string[];
  href?: string;
  /** Needs Studio Pro data (creator codes, scorecards). */
  pro?: boolean;
}

const sure = (n: number): Insight['confidence'] => (n >= 10 ? 'high' : n >= 4 ? 'medium' : 'low');
const first = (name?: string) => name?.split(' ')[0] ?? 'They';
const pct = (a: number, b: number) => Math.round((a / b) * 100);
const DAY = 24 * 60 * 60 * 1000;
const WEEKDAYS = [
  'Sundays',
  'Mondays',
  'Tuesdays',
  'Wednesdays',
  'Thursdays',
  'Fridays',
  'Saturdays',
];

function median(xs: number[]): number {
  const v = [...xs].sort((a, b) => a - b);
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : Math.round((v[m - 1] + v[m]) / 2);
}

function hours(ms: number): string {
  const h = ms / (60 * 60 * 1000);
  if (h < 1) return `${Math.max(1, Math.round(h * 60))} minutes`;
  if (h < 36) return `${Math.round(h)} hour${Math.round(h) === 1 ? '' : 's'}`;
  return `${Math.round(h / 24)} days`;
}

/** Everything the Guide has worked out from the data, most useful first. */
export function workspaceInsights(s: AppState, now: number): Insight[] {
  const out: Insight[] = [];
  const pro = isPro(s);

  // ── Creator codes: who brings customers in, and for how much ──
  if (pro) {
    const rows = s.collabs
      .map((c) => ({ c, ...codeStats(s, c.id), cost: collabCost(c) }))
      .filter((r) => r.visits > 0);
    const byCreator = new Map<string, { visits: number; sales: number; cost: number }>();
    for (const r of rows) {
      const t = byCreator.get(r.c.creatorId) ?? { visits: 0, sales: 0, cost: 0 };
      byCreator.set(r.c.creatorId, {
        visits: t.visits + r.visits,
        sales: t.sales + r.sales,
        cost: t.cost + r.cost,
      });
    }
    const ranked = [...byCreator.entries()]
      .filter(([, t]) => t.visits >= 3)
      .map(([id, t]) => ({ id, ...t, perVisit: t.cost / t.visits }))
      .sort((a, b) => a.perVisit - b.perVisit);
    const visits = rows.reduce((t, r) => t + r.visits, 0);
    if (ranked.length >= 2) {
      const best = ranked[0];
      const worst = ranked[ranked.length - 1];
      const most = [...ranked].sort((a, b) => b.visits - a.visits)[0];
      const name = creatorById(s, best.id)?.name;
      out.push({
        id: 'footfall-cheapest',
        topic: 'creators',
        text:
          `${name} brings customers in for the least: ${fmtINR(Math.round(best.perVisit))} a visit, against ${fmtINR(Math.round(worst.perVisit))} for ${creatorById(s, worst.id)?.name}.` +
          (most.id !== best.id
            ? ` ${first(creatorById(s, most.id)?.name)} brought the most visits (${most.visits}).`
            : ''),
        evidence: `${visits} visits with creator codes, and what each creator cost`,
        tip: `Book ${first(name)} again first; barter or a smaller fee can work as well as a bigger fee.`,
        samples: visits,
        confidence: sure(visits),
        about: ranked.map((r) => r.id),
        href: `/creator/${best.id}`,
        pro: true,
      });
    }
    const fresh = s.codeRedemptions.filter((r) => r.newCustomer).length;
    if (s.codeRedemptions.length >= 5) {
      const share = pct(fresh, s.codeRedemptions.length);
      out.push({
        id: 'codes-new-customers',
        topic: 'creators',
        text: `Creator codes mostly bring new people: ${fresh} of ${s.codeRedemptions.length} code visits (${share}%) were first-time customers.`,
        evidence: `Every bill recorded with a creator code`,
        tip:
          share >= 50
            ? 'Creators are winning you new customers; loyalty keeps them coming back.'
            : 'Most code visits are regulars; try creators whose audience is new to you.',
        samples: s.codeRedemptions.length,
        confidence: sure(s.codeRedemptions.length),
        about: [],
        href: '/loyalty',
        pro: true,
      });
    }

    // ── Engagement for the money ──
    const cards = s.creators
      .map((cr) => ({ cr, card: creatorScorecard(s, cr.id) }))
      .filter((x) => x.card.costPerEngagement != null && x.card.engagements > 0);
    if (cards.length >= 2) {
      cards.sort((a, b) => a.card.costPerEngagement! - b.card.costPerEngagement!);
      const best = cards[0];
      const engagements = cards.reduce((t, x) => t + x.card.engagements, 0);
      out.push({
        id: 'engagement-cheapest',
        topic: 'creators',
        text: `${best.cr.name} gets you engagement for the least: ₹${best.card.costPerEngagement!.toFixed(2)} per like, comment, share or save, against ₹${cards[cards.length - 1].card.costPerEngagement!.toFixed(2)} for ${cards[cards.length - 1].cr.name}.`,
        evidence: `${engagements.toLocaleString('en-IN')} engagements on ${cards.reduce((t, x) => t + x.card.published, 0)} published posts`,
        samples: cards.reduce((t, x) => t + x.card.published, 0),
        confidence: sure(cards.reduce((t, x) => t + x.card.published, 0) * 2),
        about: cards.map((x) => x.cr.id),
        href: `/creator/${best.cr.id}`,
        pro: true,
      });
    }
  }

  // ── Agencies: where the money goes, what their fees cost, who delivers on time ──
  const booked = s.collabs.filter((c) => c.stage !== 'shortlisted');
  const byAgency = agenciesOf(s)
    .map((a) => {
      const cols = booked.filter((c) => agencyForCollab(s, c)?.id === a.id);
      const posts = cols.filter((c) => c.stage === 'published' && c.publishedAt);
      return {
        a,
        cols,
        spent: cols.reduce((t, c) => t + collabCost(c), 0),
        fees: cols.reduce(
          (t, c) => t + Math.round((c.fee * a.feePercent) / (100 + a.feePercent)),
          0,
        ),
        posts: posts.length,
        onTime: posts.filter((c) => c.publishedAt! <= c.deadline).length,
      };
    })
    .filter((x) => x.cols.length > 0)
    .sort((x, y) => y.spent - x.spent);
  const totalSpent = byAgency.reduce((t, x) => t + x.spent, 0);
  if (byAgency.length && totalSpent > 0) {
    const top = byAgency[0];
    out.push({
      id: 'agency-spend',
      topic: 'agencies',
      text:
        byAgency.length === 1
          ? `All your bookings so far go through ${top.a.name} (${top.cols.length}, ${fmtINR(top.spent)}).`
          : `${pct(top.spent, totalSpent)}% of what you’ve committed goes through ${top.a.name} (${fmtINR(top.spent)} on ${top.cols.length} bookings); ${byAgency
              .slice(1)
              .map((x) => `${x.a.name} ${fmtINR(x.spent)}`)
              .join(', ')}.`,
      evidence: `${booked.length} bookings across ${byAgency.length} agenc${byAgency.length === 1 ? 'y' : 'ies'}`,
      tip:
        byAgency.length === 1
          ? 'Check a second agency before your next campaign, so you can compare quotes.'
          : undefined,
      samples: booked.length,
      confidence: sure(booked.length),
      about: byAgency.map((x) => x.a.id),
      href: '/agencies',
    });
    const fees = byAgency.reduce((t, x) => t + x.fees, 0);
    if (fees > 0)
      out.push({
        id: 'agency-fees',
        topic: 'money',
        text: `About ${fmtINR(fees)} of your agency quotes is management fees (${[
          ...new Set(byAgency.map((x) => x.a.feePercent)),
        ]
          .sort((x, y) => x - y)
          .map((p) => `${p}%`)
          .join(' to ')}).`,
        evidence: 'Each paid booking’s quote and its agency’s fee',
        tip: 'Ask for package rates when you book several creators from one roster.',
        samples: booked.filter((c) => c.fee > 0).length,
        confidence: sure(booked.filter((c) => c.fee > 0).length),
        about: byAgency.map((x) => x.a.id),
      });
    const delivered = byAgency.filter((x) => x.posts > 0);
    const posts = delivered.reduce((t, x) => t + x.posts, 0);
    if (posts >= 2)
      out.push({
        id: 'agency-on-time',
        topic: 'agencies',
        text: `On time by agency: ${delivered
          .map((x) => `${x.a.name} ${x.onTime} of ${x.posts}`)
          .join(', ')}.`,
        evidence: 'Each published post’s date against its deadline, by the agency that booked it',
        tip: delivered.some((x) => x.onTime < x.posts)
          ? 'Put the posting date and a late-delivery clause in the agency agreement.'
          : undefined,
        samples: posts,
        confidence: sure(posts),
        about: delivered.map((x) => x.a.id),
      });
  }

  // ── Posting on time ──
  const published = s.collabs.filter((c) => c.stage === 'published' && c.publishedAt);
  if (published.length >= 2) {
    const late = published.filter((c) => c.publishedAt! > c.deadline);
    const names = [...new Set(late.map((c) => first(creatorById(s, c.creatorId)?.name)))];
    out.push({
      id: 'on-time',
      topic: 'creators',
      text: late.length
        ? `${late.length} of ${published.length} published posts went up late (${names.join(', ')}). Plan a buffer before launch days.`
        : `Every published post so far went up on time (${published.length} of ${published.length}).`,
      evidence: 'Each published post’s date against its deadline',
      tip: late.length
        ? 'Turn on deadline reminders for creators who were late before.'
        : undefined,
      samples: published.length,
      confidence: sure(published.length),
      about: late.map((c) => c.creatorId),
    });
  }

  // ── What the team pays ──
  const deals = s.collabs.filter((c) => c.stage !== 'shortlisted');
  const paid = deals.filter((c) => c.dealType !== 'barter' && c.fee > 0);
  if (paid.length >= 3) {
    const fees = paid.map((c) => c.fee);
    const barter = deals.filter((c) => c.dealType === 'barter').length;
    out.push({
      id: 'usual-fee',
      topic: 'money',
      text: `Agencies usually quote you ${fmtINR(Math.min(...fees))} to ${fmtINR(Math.max(...fees))} a creator (typically ${fmtINR(median(fees))})${barter ? `, and ${barter} of ${deals.length} bookings are barter` : ''}.`,
      evidence: `${paid.length} paid bookings${barter ? ` and ${barter} barter` : ''}`,
      tip: 'Guide uses this when it suggests what to expect from an agency’s quote.',
      samples: deals.length,
      confidence: sure(deals.length),
      about: [],
      href: '/campaigns',
    });
  }

  // ── How fast the team replies ──
  const waits: number[] = [];
  for (const conv of s.conversations) {
    let since: number | undefined;
    for (const m of conv.messages) {
      if (m.direction === 'in' && since == null) since = m.at;
      else if (m.direction === 'out' && !m.auto && since != null) {
        waits.push(m.at - since);
        since = undefined;
      }
    }
  }
  if (waits.length >= 2) {
    const typical = median(waits);
    out.push({
      id: 'reply-speed',
      topic: 'inbox',
      text: `Agencies usually wait about ${hours(typical)} for your team’s reply.`,
      evidence: `${waits.length} replies your team sent`,
      tip:
        typical > DAY
          ? 'Replies within a day keep agencies keen; auto-replies can cover the routine ones.'
          : undefined,
      samples: waits.length,
      confidence: sure(waits.length),
      about: [],
      href: '/inbox',
    });
  }

  // ── Drafts ──
  const reviewed = s.collabs.flatMap((c: Collab) =>
    c.drafts.filter((d) => d.status !== 'pending').map((d) => ({ c, d })),
  );
  if (reviewed.length >= 2) {
    const firstTime = reviewed.filter(({ d }) => d.version === 1 && d.status === 'approved').length;
    out.push({
      id: 'drafts-first-time',
      topic: 'drafts',
      text: `${firstTime} of ${reviewed.length} drafts were approved first time.`,
      evidence: 'Every draft your team reviewed',
      tip:
        firstTime < reviewed.length / 2
          ? 'Most drafts need changes: put the must-say points and no-gos in the brief.'
          : undefined,
      samples: reviewed.length,
      confidence: sure(reviewed.length),
      about: reviewed.map(({ c }) => c.creatorId),
    });
  }

  // ── Loyalty at the counter ──
  const bills = s.loyalty.txns.filter((t) => t.kind === 'earn' && t.bill);
  if (bills.length >= 10) {
    const days = [0, 0, 0, 0, 0, 0, 0];
    for (const t of bills) days[new Date(t.at).getDay()] += 1;
    const top = days.indexOf(Math.max(...days));
    const quiet = days.indexOf(Math.min(...days));
    out.push({
      id: 'busiest-day',
      topic: 'loyalty',
      text: `Most loyalty bills come on ${WEEKDAYS[top]} (${days[top]} of ${bills.length}); ${WEEKDAYS[quiet]} are the quietest.`,
      evidence: `${bills.length} bills recorded at the counter`,
      tip: `Ask creators to post a day or two before ${WEEKDAYS[top].replace(/s$/, '')}, or give ${WEEKDAYS[quiet]} their own offer.`,
      samples: bills.length,
      confidence: sure(bills.length),
      about: [],
      href: '/loyalty',
    });
    const avg = Math.round(bills.reduce((t, b) => t + (b.bill ?? 0), 0) / bills.length);
    const cheapest = sortedRewards(s.loyalty.program)[0];
    out.push({
      id: 'average-bill',
      topic: 'loyalty',
      text: `The average loyalty bill is ${fmtINR(avg)}.`,
      evidence: `${bills.length} bills recorded at the counter`,
      tip: cheapest
        ? `A creator offer just above ${fmtINR(avg)} (for example “${cheapest.title} on bills over ${fmtINR(Math.ceil((avg * 1.2) / 50) * 50)}”) nudges people to spend a little more.`
        : undefined,
      samples: bills.length,
      confidence: sure(bills.length),
      about: [],
      href: '/loyalty',
    });
  }
  const redeemed = new Map<string, number>();
  for (const t of s.loyalty.txns)
    if (t.kind === 'redeem') {
      const k = t.note.replace(/^Redeemed\s+/i, '');
      redeemed.set(k, (redeemed.get(k) ?? 0) + 1);
    }
  const total = [...redeemed.values()].reduce((a, b) => a + b, 0);
  if (total >= 3) {
    const [reward, n] = [...redeemed.entries()].sort((a, b) => b[1] - a[1])[0];
    out.push({
      id: 'top-reward',
      topic: 'loyalty',
      text: `${reward} is the reward customers pick most (${n} of ${total} redemptions).`,
      evidence: `${total} rewards redeemed`,
      tip: 'Feature it in creator posts as the thing regulars earn.',
      samples: total,
      confidence: sure(total),
      about: [],
      href: '/loyalty',
    });
  }

  // ── Agencies and creators the team checked ──
  const checked = s.research ?? [];
  if (checked.length >= 2) {
    const agencyChecks = checked.filter((r) => r.handle.startsWith('agency:')).length;
    const creatorChecks = checked.length - agencyChecks;
    const parts = [
      agencyChecks ? `${agencyChecks} agenc${agencyChecks === 1 ? 'y' : 'ies'}` : '',
      creatorChecks ? `${creatorChecks} creator${creatorChecks === 1 ? '' : 's'}` : '',
    ].filter(Boolean);
    out.push({
      id: 'checked-creators',
      topic: 'creators',
      text: `You’ve checked ${parts.join(' and ')} before booking.`,
      evidence: 'Agency and creator checks run in Collavue',
      samples: checked.length,
      confidence: sure(checked.length),
      about: [],
      href: '/research',
    });
  }

  const order: Record<Insight['confidence'], number> = { high: 0, medium: 1, low: 2 };
  // Campaign names make them readable in the chat; keep "about" for briefs.
  for (const i of out)
    i.about = i.about.filter(
      (id) => agencyById(s, id) || creatorById(s, id) || campaignById(s, id),
    );
  return out.sort((a, b) => order[a.confidence] - order[b.confidence]);
}

/** Insights the team hasn't hidden. */
export function visibleInsights(s: AppState, g: GuideLearning, now: number): Insight[] {
  const hidden = new Set(g.hiddenInsights ?? []);
  return workspaceInsights(s, now).filter((i) => !hidden.has(i.id));
}

/** Insights that are new or changed since the team last looked. */
export function unseenInsights(insights: Insight[], g: GuideLearning): Insight[] {
  const seen = g.seenInsights ?? {};
  return insights.filter((i) => seen[i.id] !== i.text);
}

export const markInsightsSeen = (g: GuideLearning, insights: Insight[]): GuideLearning => ({
  ...g,
  seenInsights: {
    ...(g.seenInsights ?? {}),
    ...Object.fromEntries(insights.map((i) => [i.id, i.text])),
  },
});

export const hideInsight = (g: GuideLearning, id: string): GuideLearning => ({
  ...g,
  hiddenInsights: [...new Set([...(g.hiddenInsights ?? []), id])],
});

export const showAllInsights = (g: GuideLearning): GuideLearning => ({ ...g, hiddenInsights: [] });

/** Insights that bear on a question or a creator, best first. */
export function relevantInsights(insights: Insight[], question: string, about?: string): Insight[] {
  const q = new Set(tokens(question));
  return insights
    .map((i) => ({
      i,
      hits:
        tokens(`${i.text} ${i.tip ?? ''} ${i.topic}`).filter((t) => q.has(t)).length +
        (about && i.about.includes(about) ? 3 : 0),
    }))
    .filter((x) => x.hits >= 2)
    .sort((a, b) => b.hits - a.hits)
    .map((x) => x.i);
}

/** "What have you noticed?" in the chat. */
export const INSIGHT_QUESTION =
  /\b(notice[ds]?|noticing|worked out|figured out|insights?|patterns?|trends? in (our|my)|learn(ed|t)? from (our|my) (data|numbers)|what does (our|my) data (say|show)|kya pata chala)\b/i;
