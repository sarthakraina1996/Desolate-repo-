// Briefs from the workspace's own data, written by Collavue Guide: the day, a campaign, an agency,
// a creator on an agency's roster, a ready-to-send brief for the creators, and a reply draft. Numbers come straight from the data,
// so a brief is always exact and works without AI.
import { DAY_MS, compactIndian, firstName, fmtDay, fmtShort, inr, startOfDay } from '../lib/format';
import { brandHandle, campaignTag, suggestReplies } from './assistant';
import type { GuideAction } from './guide';
import { inStyle, replyStyle } from './learning';
import { loyaltyStats } from './loyalty';
import { agenciesNamed, agencyReport } from './agencies';
import { reportHref, researchCreator } from './research';
import {
  agenciesOf,
  agencyForCollab,
  agencyForConversation,
  agencyOf,
  agencyScorecard,
  campaignById,
  campaignFootfall,
  campaignSpend,
  collabCost,
  collabsForAgency,
  collabsForCampaign,
  collabsForCreator,
  conversationsForAgency,
  conversationsForCreator,
  creatorById,
  creatorScorecard,
  isCampaignActive,
  isPro,
  rosterOf,
  todayQueue,
} from './selectors';
import type { Agency, AppState, Campaign, Collab, Conversation, Creator } from './types';
import { DEAL_LABEL, STAGE_LABEL } from './types';

export interface Brief {
  text: string;
  actions?: GuideAction[];
  followups?: string[];
  /** Ask the person to pick one, e.g. which creator. Tapping asks the question. */
  choices?: { label: string; question: string }[];
  /** A brief written for creators: can be sent, or saved as the campaign's brief. */
  forCreators?: { campaignId: string };
  shareable?: boolean;
}

const brand = (s: AppState) => s.workspace.name;

const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
const days = (n: number) => `${n} day${n === 1 ? '' : 's'}`;

function dueIn(deadline: number, now: number): string {
  const d = Math.round((startOfDay(deadline) - startOfDay(now)) / DAY_MS);
  if (d < 0) return `${days(-d)} late`;
  if (d === 0) return 'due today';
  if (d === 1) return 'due tomorrow';
  return `due ${fmtShort(deadline)} (in ${days(d)})`;
}

function dealText(c: Collab): string {
  if (c.dealType === 'barter') return `barter${c.gift ? ` (${c.gift.item})` : ''}`;
  return `${inr(c.fee)}${c.dealType === 'paid_gifting' || c.gift ? ' + kit' : ''}`;
}

/** The next step on a booking. `via` is the agency the brand deals with. */
const NEXT: Record<Collab['stage'], (c: Collab, name: string, via: string) => string> = {
  shortlisted: (_, n, v) => `Send ${v} the brief for ${n} and ask for a quote.`,
  contacted: (_, n, v) => `Agree ${n}'s quote and deliverable with ${v}, then confirm.`,
  confirmed: (c, n) => `Wait for ${n}'s draft, due before ${fmtShort(c.deadline)}.`,
  draft_received: (_, n) => `Review ${n}'s draft.`,
  changes_requested: (_, n, v) => `Wait for ${n}'s revised draft from ${v}.`,
  approved: (_, n) => `Add ${n}'s live link once it is posted.`,
  published: (_, n) => `Record ${n}'s reach and engagements.`,
};

/** The agency's name for a booking, or "the agency". */
const viaFor = (s: AppState, c: Collab) => agencyForCollab(s, c)?.name ?? 'the agency';
const nextFor = (s: AppState, c: Collab) =>
  NEXT[c.stage](c, firstName(creatorById(s, c.creatorId)?.name ?? 'the creator'), viaFor(s, c));

function activeCampaigns(s: AppState, now: number) {
  return s.campaigns
    .filter((c) => isCampaignActive(c, now))
    .sort((a, b) => b.startDate - a.startDate);
}

// ── The day ─────────────────────────────────────────────────────────────

export function dailyBrief(s: AppState, now: number): Brief {
  const { queue, upcoming } = todayQueue(s, now);
  const lines: string[] = [];
  lines.push(
    `**${fmtDay(now)} · ${queue.length ? `${queue.length} thing${queue.length === 1 ? '' : 's'} need you today` : 'nothing urgent today'}**`,
  );
  for (const q of queue.slice(0, 6)) lines.push(`- **${q.title}**: ${q.subtitle}`);
  if (queue.length > 6) lines.push(`- …and ${queue.length - 6} more on Today.`);

  for (const c of activeCampaigns(s, now)) {
    const sp = campaignSpend(s, c);
    const total = Math.round((c.endDate - c.startDate) / DAY_MS) + 1;
    const day = Math.round((startOfDay(now) - startOfDay(c.startDate)) / DAY_MS) + 1;
    const due = collabsForCampaign(s, c.id).filter(
      (x) => x.stage !== 'published' && x.deadline - now < 3 * DAY_MS,
    );
    lines.push('', `**${c.name}** · day ${day} of ${total}`);
    lines.push(
      `- ${inr(sp.committed)} of ${inr(sp.budget)} committed (${pct(sp.committed, sp.budget)}%), ${inr(sp.remaining)} left`,
    );
    lines.push(`- ${sp.published} of ${sp.deliverables || '?'} posts live`);
    for (const x of due) {
      const cr = creatorById(s, x.creatorId);
      lines.push(
        `- ${cr ? firstName(cr.name) : 'Creator'}'s ${x.deliverable}: ${dueIn(x.deadline, now)}`,
      );
    }
  }

  if (upcoming.length) {
    const t = upcoming[0];
    lines.push('', `**Coming up:** ${t.title}, ${fmtDay(t.dueAt ?? now)}.`);
  }
  const ls = loyaltyStats(s.loyalty);
  if (s.loyalty.program.status === 'live')
    lines.push(`**Loyalty:** ${ls.members} members, ${ls.ready} can redeem a reward.`);

  const active = activeCampaigns(s, now)[0];
  const needsReply = s.conversations.find((c) => c.unread);
  const followups = [
    active ? `Brief me on ${active.name}` : undefined,
    needsReply ? `Draft a reply to ${firstName(needsReply.contact.name)}` : undefined,
    queue.some((q) => q.kind === 'review') ? 'What should I check in a draft?' : undefined,
  ].filter((x): x is string => !!x);

  return {
    text: lines.join('\n'),
    actions: [{ label: 'Open Today', href: '/' }],
    followups,
  };
}

// ── A campaign ──────────────────────────────────────────────────────────

export function campaignBrief(s: AppState, c: Campaign, now: number): Brief {
  const sp = campaignSpend(s, c);
  const cols = collabsForCampaign(s, c.id);
  const active = isCampaignActive(c, now);
  const status = active
    ? 'running now'
    : now < c.startDate
      ? `starts ${fmtShort(c.startDate)}`
      : 'finished';
  const lines: string[] = [];
  lines.push(`**${c.name}** · ${fmtShort(c.startDate)} – ${fmtShort(c.endDate)} · ${status}`);
  const gist = c.brief.match(/^[^.]*\.?/)?.[0]?.trim();
  if (gist) lines.push(gist);

  lines.push('', '**Money**');
  lines.push(
    `- ${inr(sp.committed)} committed of ${inr(sp.budget)} (${pct(sp.committed, sp.budget)}%): fees ${inr(sp.fees)}, kits ${inr(sp.gifts)}, courier ${inr(sp.courier)}`,
  );
  lines.push(`- ${inr(Math.max(0, sp.remaining))} left${sp.remaining < 0 ? ' (over budget)' : ''}`);

  lines.push('', `**Creators booked (${cols.length})**`);
  for (const x of cols) {
    const cr = creatorById(s, x.creatorId);
    const via = agencyForCollab(s, x);
    const when = x.stage === 'published' ? 'live' : dueIn(x.deadline, now);
    lines.push(
      `- ${cr?.name ?? 'Creator'}${via ? ` (${via.name})` : ''}: ${STAGE_LABEL[x.stage]} · ${x.deliverable} · ${dealText(x)} · ${when}`,
    );
  }

  lines.push('', '**Results**');
  lines.push(`- ${sp.published} of ${sp.deliverables || cols.length} posts live`);
  if (sp.hasMetrics) {
    const fetched = cols.some((x) => x.metricsSource === 'instagram');
    lines.push(
      `- ${compactIndian(sp.reach)} reach, ${compactIndian(sp.engagements)} engagements (${fetched ? 'from Instagram and entered by hand' : 'entered by hand'})`,
    );
    if (sp.reach)
      lines.push(`- ${inr(Math.round((sp.committed / sp.reach) * 1000))} per 1,000 reach`);
  } else {
    lines.push('- No reach or engagements recorded yet.');
  }
  if (isPro(s)) {
    const f = campaignFootfall(s, c);
    if (f.visits)
      lines.push(
        `- Café visits from creator codes: ${f.visits} (${f.newCustomers} new), ${inr(f.sales)} in bills${f.return ? `, ₹${f.return.toFixed(1)} back for every ₹1` : ''}`,
      );
  }

  const next = cols
    .filter((x) => x.stage !== 'published' || x.reach == null)
    .slice(0, 4)
    .map((x) => nextFor(s, x));
  if (next.length) {
    lines.push('', '**Next**');
    for (const n of next) lines.push(`- ${n}`);
  }

  return {
    text: lines.join('\n'),
    actions: [
      { label: 'Open campaign', href: `/campaign/${c.id}` },
      { label: 'Report', href: `/campaign/${c.id}/report` },
    ],
    followups: [
      `Write a creator brief for ${c.name}`,
      'How do I measure campaign results?',
      cols[0] && agencyForCollab(s, cols[0])
        ? `Brief me on ${agencyForCollab(s, cols[0])?.name}`
        : '',
    ].filter(Boolean),
  };
}

// ── A creator ───────────────────────────────────────────────────────────

export function creatorBrief(s: AppState, cr: Creator, now: number): Brief {
  const cols = collabsForCreator(s, cr.id);
  const card = creatorScorecard(s, cr.id);
  const lines: string[] = [];
  const agency = agencyOf(s, cr);
  lines.push(
    `**${cr.name}** (${cr.handle}) · ${cr.niche} · ${cr.city}${cr.followers ? ` · ${compactIndian(cr.followers)} followers` : ''} on ${cr.platforms.join(' and ')}`,
  );
  if (agency)
    lines.push(
      `Represented by **${agency.name}**: book through ${agency.contact.name} (${agency.contact.role}); quotes include their ${agency.feePercent}% fee.`,
    );
  if (cr.notes) lines.push(`Your notes: ${cr.notes}`);
  const research = cr.handle ? researchCreator(s, cr.handle, now) : null;
  if (research)
    lines.push(
      `**Fit for ${brand(s)}:** ${research.fit.score}/100 · ${research.fit.label}${research.fit.risks[0] && research.fit.label !== 'Strong fit' ? `. Watch: ${research.fit.risks[0].split('. ')[0].replace(/^./, (c) => c.toLowerCase())}` : ''}`,
    );

  lines.push('', `**With you:** ${cols.length} campaign${cols.length === 1 ? '' : 's'}`);
  for (const x of cols) {
    const camp = campaignById(s, x.campaignId);
    const res =
      x.stage === 'published' && x.reach != null
        ? ` · ${compactIndian(x.reach)} reach, ${compactIndian(x.engagements ?? 0)} engagements`
        : x.stage === 'published'
          ? ' · live'
          : ` · ${dueIn(x.deadline, now)}`;
    lines.push(
      `- ${camp?.name ?? 'Campaign'}: ${STAGE_LABEL[x.stage]} · ${x.deliverable} · ${DEAL_LABEL[x.dealType].toLowerCase()}, ${dealText(x)}${res}`,
    );
  }
  if (card.cost)
    lines.push(
      `- Spent with ${firstName(cr.name)} so far: ${inr(card.cost)}${
        card.reach
          ? ` (${inr(
              Math.round(
                (collabsForCreator(s, cr.id)
                  .filter((c) => c.stage === 'published')
                  .reduce((t, c) => t + collabCost(c), 0) /
                  card.reach) *
                  1000,
              ),
            )} per 1,000 reach)`
          : ''
      }`,
    );
  if (card.onTimeRate != null) lines.push(`- On time: ${card.onTime} of ${card.published} posts`);
  if (isPro(s) && card.visits)
    lines.push(`- Café visits from their codes: ${card.visits}, ${inr(card.sales)} in bills`);

  const conv = conversationsForCreator(s, cr.id).sort((a, b) => b.updatedAt - a.updatedAt)[0];
  const last = conv ? [...conv.messages].reverse().find((m) => m.direction === 'in') : undefined;
  if (last && conv)
    lines.push(
      '',
      `**Last from ${firstName(conv.contact.name)}${agency ? ` at ${agency.name}` : ''} about ${firstName(cr.name)}** (${conv.channel === 'email' ? 'email' : 'WhatsApp'}, ${fmtDay(last.at)}): “${last.body.replace(/\s+/g, ' ').slice(0, 110)}”`,
    );
  const open = cols.find((x) => x.stage !== 'published');
  if (open) lines.push('', `**Next:** ${nextFor(s, open)}`);

  return {
    text: lines.join('\n'),
    actions: [
      { label: 'Open profile', href: `/creator/${cr.id}` },
      ...(agency ? [{ label: `Open ${agency.name}`, href: `/agency/${agency.id}` }] : []),
      ...(conv ? [{ label: 'Open chat', href: `/conversation/${conv.id}` }] : []),
      ...(research ? [{ label: 'Fit report', href: reportHref(cr.handle) }] : []),
    ],
    followups: [
      conv ? `Draft a reply to ${firstName(conv.contact.name)}` : '',
      agency ? `Brief me on ${agency.name}` : '',
      'How do I spot fake followers?',
    ].filter(Boolean),
  };
}

// ── An agency ───────────────────────────────────────────────────────────

/** An agency: who to deal with, their terms, the roster's fit, and every booking through them. */
export function agencyBrief(s: AppState, a: Agency, now: number): Brief {
  const roster = rosterOf(s, a.id);
  const cols = collabsForAgency(s, a.id);
  const card = agencyScorecard(s, a.id);
  const check = agencyReport(s, a.id, now);
  const lines: string[] = [];
  lines.push(
    `**${a.name}** · ${a.city} · ${roster.length} creator${roster.length === 1 ? '' : 's'} on the roster`,
  );
  lines.push(
    `Contact: ${a.contact.name}, ${a.contact.role}${a.contact.phone ? ` · ${a.contact.phone}` : ''}${a.contact.email ? ` · ${a.contact.email}` : ''}`,
  );
  lines.push(
    `Fee: ${a.feePercent}%${a.terms ? ` · ${a.terms}` : ' management fee, included in their quotes.'}`,
  );
  if (a.notes) lines.push(`Your notes: ${a.notes}`);
  if (check)
    lines.push(
      '',
      `**Fit for ${brand(s)}:** ${check.score}/100 · ${check.label} · ${check.goodFits.length} of ${check.checked.length} creators fit you${check.flagged.length ? ` · ${check.flagged.length} flagged` : ''}`,
    );
  if (check?.pick) lines.push(check.pick.text);

  lines.push('', `**Booked through them:** ${cols.length} booking${cols.length === 1 ? '' : 's'}`);
  for (const x of cols) {
    const cr = creatorById(s, x.creatorId);
    const camp = campaignById(s, x.campaignId);
    const when = x.stage === 'published' ? 'live' : dueIn(x.deadline, now);
    lines.push(
      `- ${cr?.name ?? 'Creator'} · ${camp?.name ?? 'Campaign'}: ${STAGE_LABEL[x.stage]} · ${dealText(x)} · ${when}`,
    );
  }
  if (card.cost) lines.push(`- Spent through ${a.name}: ${inr(card.cost)}`);
  if (card.published) lines.push(`- On time: ${card.onTime} of ${card.published} posts`);
  if (card.reach)
    lines.push(
      `- ${compactIndian(card.reach)} reach, ${compactIndian(card.engagements)} engagements`,
    );
  if (isPro(s) && card.visits)
    lines.push(
      `- Café visits from their creators’ codes: ${card.visits}, ${inr(card.sales)} in bills`,
    );

  const conv = conversationsForAgency(s, a.id).sort((x, y) => y.updatedAt - x.updatedAt)[0];
  const last = conv ? [...conv.messages].reverse().find((m) => m.direction === 'in') : undefined;
  if (last && conv) {
    const about = creatorById(s, conv.creatorId);
    lines.push(
      '',
      `**Last from ${firstName(conv.contact.name)}${about ? ` about ${firstName(about.name)}` : ''}** (${conv.channel === 'email' ? 'email' : 'WhatsApp'}, ${fmtDay(last.at)}): “${last.body.replace(/\s+/g, ' ').slice(0, 110)}”`,
    );
  }
  const open = cols.filter((x) => x.stage !== 'published').slice(0, 3);
  if (open.length) {
    lines.push('', '**Next**');
    for (const x of open) lines.push(`- ${nextFor(s, x)}`);
  }

  return {
    text: lines.join('\n'),
    actions: [
      { label: 'Open agency', href: `/agency/${a.id}` },
      { label: 'Full check', href: `/agency/${a.id}/check` },
      ...(conv ? [{ label: 'Open chat', href: `/conversation/${conv.id}` }] : []),
    ],
    followups: [
      conv ? `Draft a reply to ${firstName(conv.contact.name)}` : '',
      `Is ${a.name} right for us?`,
      'Which agency is best for us?',
    ].filter(Boolean),
  };
}

// ── A brief for creators ────────────────────────────────────────────────

/** A ready-to-send brief for the creators in a campaign, from the campaign and its agreements. */
export function creatorFacingBrief(s: AppState, c: Campaign): Brief {
  const cols = collabsForCampaign(s, c.id);
  const deliverables = [...new Set(cols.map((x) => x.deliverable))];
  const latest = cols.length ? Math.max(...cols.map((x) => x.deadline)) : c.endDate;
  const earliest = cols.length ? Math.min(...cols.map((x) => x.deadline)) : c.endDate;
  const gifted = cols.some((x) => x.dealType === 'barter');
  const lines: string[] = [];
  lines.push(`**${c.name} · brief for the creators**`);
  lines.push('_Send it to each agency to pass on to the creators you booked._');
  lines.push(
    `**About us:** ${brand(s)}, ${s.workspace.city}. ${c.brief || 'A new menu we would love you to try.'}`,
  );
  lines.push('', '**What to make**');
  for (const d of deliverables.length ? deliverables : ['1 reel']) lines.push(`- ${d}`);
  lines.push('- Vertical (9:16); for reels, 15–30 seconds works best');
  lines.push('', '**Please include**');
  lines.push(`- Tag ${brandHandle(s)} and our location`);
  lines.push(`- Use ${campaignTag(c)}`);
  lines.push(
    `- Label it clearly at the start: Instagram's Paid partnership label and #ad${gifted ? ' (#gifted for gifted visits)' : ''}, as ASCI requires`,
  );
  if (isPro(s) && cols.some((x) => x.code))
    lines.push('- Your personal code (we will send it to you) so followers get the offer');
  lines.push('', '**Timeline**');
  lines.push(`- Send your draft through your agency at least two days before your due date`);
  lines.push(
    `- Go live between ${fmtShort(Math.max(c.startDate, earliest - 4 * DAY_MS))} and ${fmtShort(latest)}; your own date is in your agreement`,
  );
  lines.push('', '**Please avoid**');
  lines.push('- Other cafés or brands in frame');
  lines.push('- Claims we can’t back up, like “best in Delhi”');
  lines.push('- Music that isn’t cleared for branded posts; use original audio or licensed tracks');
  lines.push('', 'Questions? Ask your agency any time. Thank you for creating with us!');

  return {
    text: lines.join('\n'),
    actions: [{ label: 'Open campaign', href: `/campaign/${c.id}` }],
    followups: [`Brief me on ${c.name}`, 'How should a gifted post be labelled?'],
    forCreators: { campaignId: c.id },
    shareable: true,
  };
}

// ── A reply ─────────────────────────────────────────────────────────────

/** A reply to the latest message in a conversation, in the team's own style. */
export function replyDraft(s: AppState, conv: Conversation): Brief {
  const name = firstName(conv.contact.name);
  const agency = agencyForConversation(s, conv);
  const about = creatorById(s, conv.creatorId);
  const last = [...conv.messages]
    .reverse()
    .find((m) => m.direction === 'in' || m.direction === 'out');
  if (!last || last.direction !== 'in') {
    return {
      text: `You have already replied to ${name}; the last message in the chat is yours. Open the chat to add more.`,
      actions: [{ label: `Open chat with ${name}`, href: `/conversation/${conv.id}` }],
    };
  }
  const st = replyStyle(s);
  const options = suggestReplies(s, conv);
  const main =
    options[0]?.text ?? inStyle(st, `Thanks ${name}, noted!`, { channel: conv.channel, name });
  const others = options.slice(1, 3);
  const lines = [
    `**${name}${agency ? ` at ${agency.name}` : ''} wrote${about ? ` about ${firstName(about.name)}` : ''}** (${conv.channel === 'email' ? 'email' : 'WhatsApp'}): “${last.body.replace(/\s+/g, ' ').slice(0, 120)}”`,
    '',
    '**Suggested reply, in your style:**',
    main,
  ];
  if (others.length) {
    lines.push('', '**Or:**');
    for (const o of others) lines.push(`- ${o.label}`);
  }
  const prefill = (text: string) => `/conversation/${conv.id}?prefill=${encodeURIComponent(text)}`;
  return {
    text: lines.join('\n'),
    actions: [
      { label: 'Use this reply', href: prefill(main) },
      ...others.map((o, i) => ({ label: `Use option ${i + 2}`, href: prefill(o.text) })),
    ],
    followups: [
      about ? `Brief me on ${about.name}` : '',
      agency ? `Brief me on ${agency.name}` : 'What should I say in a first message to an agency?',
    ].filter(Boolean),
  };
}

// ── Understanding the question ──────────────────────────────────────────

export type Intent =
  | { kind: 'daily' }
  | { kind: 'campaign'; campaign?: Campaign }
  | { kind: 'creator'; creator?: Creator }
  | { kind: 'agency'; agency?: Agency }
  | { kind: 'forCreators'; campaign?: Campaign }
  | { kind: 'reply'; conversation?: Conversation }
  | { kind: 'learned' };

const NAME_SKIP = new Set(['the', 'edit', 'week', 'campaign', 'coffee', 'cafe', 'café', 'winter']);

export function findCampaign(s: AppState, q: string): Campaign | undefined {
  const text = q.toLowerCase();
  const full = s.campaigns.find((c) => text.includes(c.name.toLowerCase()));
  if (full) return full;
  // A distinctive word of the name ("monsoon", "chai") is enough.
  const hits = s.campaigns.filter((c) =>
    c.name
      .toLowerCase()
      .split(/\s+/)
      .some((w) => w.length > 3 && !NAME_SKIP.has(w) && new RegExp(`\\b${w}\\b`).test(text)),
  );
  if (hits.length === 1) return hits[0];
  const winter = s.campaigns.filter((c) => /\bwinter\b/.test(text) && /winter/i.test(c.name));
  return winter.length === 1 ? winter[0] : undefined;
}

/** The one agency a question names: "Plate & Pixel", "Northbound", "Buzzline". */
export function findAgency(s: AppState, q: string): Agency | undefined {
  const named = agenciesNamed(s, q);
  return named.length === 1 ? named[0] : undefined;
}

export function findCreator(s: AppState, q: string): Creator | undefined {
  const text = q.toLowerCase();
  return (
    s.creators.find((c) => text.includes(c.name.toLowerCase())) ??
    s.creators.find((c) => text.includes(c.handle.toLowerCase().replace(/^@/, ''))) ??
    s.creators.find((c) => new RegExp(`\\b${firstName(c.name).toLowerCase()}('s)?\\b`).test(text))
  );
}

function findConversation(s: AppState, q: string): Conversation | undefined {
  const cr = findCreator(s, q);
  const byCreator = cr
    ? s.conversations
        .filter((c) => c.creatorId === cr.id)
        .sort((a, b) => b.updatedAt - a.updatedAt)[0]
    : undefined;
  if (byCreator) return byCreator;
  const ag = findAgency(s, q);
  const byAgency = ag
    ? conversationsForAgency(s, ag.id).sort((a, b) => b.updatedAt - a.updatedAt)[0]
    : undefined;
  if (byAgency) return byAgency;
  const text = q.toLowerCase();
  return s.conversations.find((c) =>
    new RegExp(`\\b${firstName(c.contact.name).toLowerCase()}\\b`).test(text),
  );
}

/** "How do I write a brief?" asks for advice, not for a brief. */
const ASKS_HOW = /(^|[\s:,])(how|what|why|which|should|kaise|kya|tips)\b/i;

/** Questions about the workspace's own data, answered with a brief instead of a guide note. */
export function detectIntent(s: AppState, question: string): Intent | null {
  const q = question.toLowerCase().trim();
  if (
    /what (have|did) you learn|what do you (know|remember) about (us|me|my|our)|what have (i|we) told you|what you('ve| have) learned/.test(
      q,
    )
  )
    return { kind: 'learned' };

  if (
    /\b(draft|write|suggest|bana\w*|likh\w*)\b.*\b(reply|response|answer|message|jawab)\b|\b(reply|respond) to\b|\bjawab\b/.test(
      q,
    )
  ) {
    // "Reply to Kabir" drafts a reply; "How do I reply to a creator who…" is a guide question.
    const conversation = findConversation(s, q);
    if (conversation || !ASKS_HOW.test(q)) return { kind: 'reply', conversation };
  }

  const campaign = findCampaign(s, q);
  const writesBrief =
    /\b(write|draft|create|make|prepare|generate|bana\w*|likh\w*)\b.*\bbrief\b|\bcreator brief\b|\bbrief for (the )?creators?\b/.test(
      q,
    );
  if (writesBrief && (campaign || !ASKS_HOW.test(q))) return { kind: 'forCreators', campaign };

  const asksStatus =
    /\b(brief|status|update|progress|report|summary|summari[sz]e|doing|going|perform\w*|results?|spend|spent|budget|kaisa|kaise chal|chal raha|overview)\b|how('s| is| are)\b/;
  const creator = findCreator(s, q);
  const agency = findAgency(s, q);
  if (campaign && asksStatus.test(q)) return { kind: 'campaign', campaign };
  if (
    agency &&
    !creator &&
    (asksStatus.test(q) || /\b(who is|contact|history|tell me|paid|cost|worked|booked)\b/.test(q))
  )
    return { kind: 'agency', agency };
  if (
    creator &&
    (asksStatus.test(q) ||
      /\b(about|who is|profile|history|tell me|kaun|paid|cost|rate|worked)\b/.test(q))
  )
    return { kind: 'creator', creator };
  if (/\b(brief me|tell me|update me)\b.*\b(on|about)\b.*\b(a|one|my)? ?creators?\b/.test(q))
    return { kind: 'creator' };
  if (
    /\b(brief me|tell me|update me)\b.*\b(on|about)\b.*\b(an|one|my|our)? ?agenc(y|ies)\b/.test(q)
  )
    return { kind: 'agency' };
  if (
    /\b(brief me|update me)\b.*\bcampaigns?\b|\bcampaign (brief|status|update)\b|\b(my|our) ads?\b|\bads?\b.*\b(doing|perform\w*|status|results?|brief)\b|\bsponsored posts?\b.*\b(doing|status)\b/.test(
      q,
    )
  )
    return { kind: 'campaign' };
  if (
    /^(brief me|daily brief|morning brief|today'?s brief)\b|\bbrief me on (today|my day)\b|what needs (my )?attention|what('s| is) (pending|due|on) today|\b(aaj|today)\b.*\b(kya|pending|plan|to-?do)\b|\bmy day\b|\bplan for today\b/.test(
      q,
    )
  )
    return { kind: 'daily' };
  return null;
}

/** The brief for an intent, or the question to ask back when something is missing. */
export function briefFor(s: AppState, intent: Intent, now: number): Brief | null {
  switch (intent.kind) {
    case 'daily':
      return dailyBrief(s, now);
    case 'campaign': {
      if (intent.campaign) return campaignBrief(s, intent.campaign, now);
      const active = activeCampaigns(s, now);
      if (active.length === 1) return campaignBrief(s, active[0], now);
      return {
        text: 'Which campaign?',
        choices: s.campaigns.map((c) => ({ label: c.name, question: `Brief me on ${c.name}` })),
      };
    }
    case 'creator':
      if (intent.creator) return creatorBrief(s, intent.creator, now);
      return {
        text: 'Which creator?',
        choices: s.creators.map((c) => ({
          label: c.name,
          question: `Brief me on ${c.name}`,
        })),
      };
    case 'agency':
      if (intent.agency) return agencyBrief(s, intent.agency, now);
      return {
        text: 'Which agency?',
        choices: agenciesOf(s).map((a) => ({ label: a.name, question: `Brief me on ${a.name}` })),
      };
    case 'forCreators': {
      const c =
        intent.campaign ??
        (activeCampaigns(s, now).length === 1 ? activeCampaigns(s, now)[0] : undefined);
      if (c) return creatorFacingBrief(s, c);
      return {
        text: 'Which campaign is the brief for?',
        choices: s.campaigns.map((x) => ({
          label: x.name,
          question: `Write a creator brief for ${x.name}`,
        })),
      };
    }
    case 'reply': {
      if (intent.conversation) return replyDraft(s, intent.conversation);
      const waiting = s.conversations.filter((c) => {
        const last = [...c.messages]
          .reverse()
          .find((m) => m.direction === 'in' || m.direction === 'out');
        return last?.direction === 'in';
      });
      if (!waiting.length)
        return { text: 'Every conversation has a reply from you. Nothing is waiting.' };
      return {
        text: 'Who should I draft a reply to? These are waiting for you:',
        choices: waiting.map((c) => {
          const about = creatorById(s, c.creatorId);
          const on =
            about && about.name !== c.contact.name ? ` about ${firstName(about.name)}` : '';
          return {
            label: `${c.contact.name}${on}`,
            question: `Draft a reply to ${firstName(c.contact.name)}${on}`,
          };
        }),
      };
    }
    default:
      return null;
  }
}
