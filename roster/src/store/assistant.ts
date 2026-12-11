// Reply assistant: suggested replies, conversation summaries and Collavue Guide's auto-replies.
// In the demo, replies are written from the conversation and its agreement by simple rules and put
// into the team's own style; in production a language model drafts them.
import { firstName, fmtDay, fmtShort, inr } from '../lib/format';
import { inStyle, replyStyle } from './learning';
import {
  agencyForConversation,
  campaignById,
  collabById,
  creatorById,
  openTasks,
} from './selectors';
import type {
  AppState,
  AutoReplies,
  AutoReplyRule,
  Campaign,
  Collab,
  Conversation,
  Message,
} from './types';
import { STAGE_LABEL } from './types';

/** The brand's Instagram handle, from the workspace name: June Street Café → @junestreetcafe. */
export const brandHandle = (s: AppState) =>
  `@${s.workspace.name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/gi, '')
    .toLowerCase()}`;
export const campaignTag = (c: Campaign) => `#${c.name.replace(/[^a-z0-9]/gi, '')}`;

export interface Suggestion {
  /** Short text on the chip. */
  label: string;
  /** What goes into the composer. */
  text: string;
}

const DATE_RE =
  /\b(\d{1,2})(?:st|nd|rd|th)?\s?(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\w*/i;

/** "Aanya’s reel is due 12 Dec" / "Your 3 Instagram stories are due 13 Dec". */
function dueLine(deliverable: string, deadline: string, about?: string) {
  const what = deliverable.replace(/^1 /, '');
  const plural = /^\d+ /.test(what) || /\+/.test(what);
  return `${about ? `${about}’s` : 'Your'} ${what} ${plural ? 'are' : 'is'} due ${deadline}.`;
}

/**
 * Who a thread is with and about. Replies go to the agency manager (`name`) about the creator on
 * their roster (`about`); a creator writing for themselves is both.
 */
function context(s: AppState, conv: Conversation) {
  const creator = creatorById(s, conv.creatorId);
  const collab = collabById(s, conv.collabId);
  const campaign = campaignById(s, collab?.campaignId);
  const agency = agencyForConversation(s, conv);
  const name = firstName(conv.contact.name);
  const about = creator && firstName(creator.name) !== name ? firstName(creator.name) : undefined;
  return { creator, collab, campaign, agency, name, about };
}

/** Up to three replies that fit the creator's latest message. Empty once you have replied. */
export function suggestReplies(s: AppState, conv: Conversation): Suggestion[] {
  const last = [...conv.messages]
    .reverse()
    .find((m) => m.direction === 'in' || m.direction === 'out');
  if (!last || last.direction !== 'in') return [];
  const { collab, campaign, name, about } = context(s, conv);
  const deadline = collab ? fmtShort(collab.deadline) : undefined;
  const whose = about ? `${about}’s` : 'the';
  const handle = brandHandle(s);
  const tag = campaign ? campaignTag(campaign) : `#${handle.slice(1)}`;
  const body = last.body.toLowerCase();
  let lines: string[];

  if (last.link) {
    lines = [
      `Thanks ${name}! Reviewing ${whose} draft now. I’ll come back to you today.`,
      `Love it, ${name}! Approved.${deadline ? ` Please post by ${deadline}.` : ''}`,
      `Looks great. One small change: please tag ${handle} in the first frame.`,
    ];
  } else if (/\bbrief\b/.test(body)) {
    const first = campaign?.brief.split('. ')[0];
    const gist = first ? (first.endsWith('.') ? first : `${first}.`) : undefined;
    lines = [
      gist ? `Of course! In short: ${gist} Full brief coming today.` : 'Sending the brief today.',
      'Sending it today. Shout if anything is unclear.',
      deadline
        ? `Yes! ${about ? `${about}’s` : 'Your'} post is due ${deadline}, so there is plenty of time.`
        : 'Yes, today.',
    ];
  } else if (/hashtag|\btag\b/.test(body)) {
    lines = [
      `Please use ${tag} and tag ${handle}.`,
      `${tag} please, and a location tag for ${s.workspace.name}.`,
    ];
  } else if (/instead|reschedul|post on|move it|extend|another date/.test(body)) {
    const asked = last.body.match(DATE_RE);
    lines = [
      asked
        ? `${asked[1]} ${asked[2]} works for us. Thanks for checking!`
        : 'That date works for us.',
      deadline
        ? `Could you keep it to ${deadline}? The menu launch is that week.`
        : 'Could you keep to the agreed date?',
      'Let me check with the team and confirm today.',
    ];
  } else if (/arrived|received|got the kit|delivered/.test(body)) {
    lines = [
      `So glad it arrived! Can’t wait to see what ${about ?? 'you'} make${about ? 's' : ''}.`,
      collab && deadline ? `Great! ${dueLine(collab.deliverable, deadline, about)}` : 'Great!',
    ];
  } else if (/plan|does that work|okay\?|ok\?/.test(body)) {
    lines = ['That plan works. Thank you!', 'Love it. Please add a shot of the café counter too.'];
  } else if (!collab && /collab|work with|feature|enquir|talk|open to/.test(body)) {
    lines = [
      `Thanks for reaching out, ${name}! Could you share your roster and rates?`,
      'We’d love to. Are you free for a quick call this week?',
      'Thank you! We’re planning our spring campaign and will be in touch.',
    ];
  } else {
    lines = [`Thanks ${name}, noted!`, 'Let me check and come back to you today.'];
  }

  const st = replyStyle(s);
  return lines.map((line) => {
    const styled = inStyle(st, line, { channel: 'whatsapp', name });
    return {
      label: styled,
      text: conv.channel === 'email' ? inStyle(st, line, { channel: 'email', name }) : styled,
    };
  });
}

// ── Auto-replies ────────────────────────────────────────────────────────

export const AUTO_RULES: { id: AutoReplyRule; title: string; when: string }[] = [
  {
    id: 'draft',
    title: 'Draft received',
    when: 'An agency sends a creator’s draft link',
  },
  {
    id: 'kit',
    title: 'PR kit arrived',
    when: 'An agency says the kit or gift arrived',
  },
  {
    id: 'enquiry',
    title: 'New collab enquiry',
    when: 'A new agency asks to work with you',
  },
  {
    id: 'tags',
    title: 'Hashtags and tags',
    when: 'An agency asks which hashtag or handle to use',
  },
];

export const DEFAULT_AUTO_REPLIES: AutoReplies = {
  on: false,
  mode: 'send',
  rules: { draft: true, kit: true, enquiry: true, tags: true },
  log: [],
};

export const autoRepliesOf = (s: AppState): AutoReplies => s.autoReplies ?? DEFAULT_AUTO_REPLIES;

/** Messages about money, dates or problems always wait for a person. */
const NEEDS_PERSON: { re: RegExp; reason: string }[] = [
  {
    re: /\b(fee|fees|rate|rates|pay|paid|payment|invoice|budget|price|pricing|charges?|money|paisa|paise)\b|₹|\brs\.?\s?\d/i,
    reason: 'it is about money',
  },
  {
    re: /\b(instead|reschedul\w*|postpone\w*|another date|extend\w*|move it|delay\w*|late)\b/i,
    reason: 'it asks to change a date',
  },
  {
    re: /\b(cancel\w*|complain\w*|refund\w*|unhappy|disappoint\w*|problem|issue|wrong|broken|damaged)\b/i,
    reason: 'it may be a problem',
  },
  {
    re: /\b(contract|exclusiv\w*|agreement|legal|usage rights?)\b/i,
    reason: 'it is about the agreement',
  },
  {
    re: /\b\d{1,2}(st|nd|rd|th)?\s?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\w*/i,
    reason: 'it mentions a date',
  },
];

export type AutoReplyDecision =
  | { kind: 'reply'; rule: AutoReplyRule; text: string }
  | { kind: 'hold'; reason: string }
  | { kind: 'none' };

/** The routine rule a message matches, if any, before the safety check. */
export function ruleFor(s: AppState, conv: Conversation, msg: Message): AutoReplyRule | undefined {
  const body = msg.body.toLowerCase();
  if (msg.link) return 'draft';
  if (
    /\b(arrived|received|got the (kit|box|hamper|gift)|kit (came|is here)|delivered)\b/.test(body)
  )
    return 'kit';
  if (/hashtag|\btag\b|\bhandle\b|which # /.test(body)) return 'tags';
  if (
    !conv.collabId &&
    /\b(collab\w*|work with|feature|enquir\w*|partner\w*|open to|talk this week|work together)\b/.test(
      body,
    )
  )
    return 'enquiry';
  return undefined;
}

/**
 * What Collavue Guide should do with a message that just arrived: reply with a routine answer,
 * hold it for a person (money, dates, problems), or leave it.
 */
export function autoReplyFor(s: AppState, conv: Conversation, msg: Message): AutoReplyDecision {
  const settings = autoRepliesOf(s);
  if (!settings.on || msg.direction !== 'in') return { kind: 'none' };
  const rule = ruleFor(s, conv, msg);
  const guard = NEEDS_PERSON.find((g) => g.re.test(msg.body));
  // A draft link that also says "posting tomorrow" is still a draft; anything else with a guard waits.
  if (guard && !(rule === 'draft' && guard.reason === 'it mentions a date'))
    return { kind: 'hold', reason: guard.reason };
  if (!rule || !settings.rules[rule]) return { kind: 'none' };

  const { collab, campaign, name, about } = context(s, conv);
  return {
    kind: 'reply',
    rule,
    text: autoReplyText(s, rule, { name, about, channel: conv.channel, collab, campaign }),
  };
}

/** The routine reply for a rule, in the team's style. */
export function autoReplyText(
  s: AppState,
  rule: AutoReplyRule,
  c: {
    name: string;
    /** The creator the agency writes about. */
    about?: string;
    channel: Conversation['channel'];
    collab?: Collab;
    campaign?: Campaign;
  },
): string {
  const deadline = c.collab ? fmtShort(c.collab.deadline) : undefined;
  const handle = brandHandle(s);
  const tag = c.campaign ? campaignTag(c.campaign) : `#${handle.slice(1)}`;
  const core: Record<AutoReplyRule, string> = {
    draft: `Thanks ${c.name}! Got ${c.about ? `${c.about}’s` : 'your'} draft. We’ll review it and come back to you by tomorrow.`,
    kit: `So glad it arrived, ${c.name}! Can’t wait to see what ${c.about ? `${c.about} makes` : 'you make'}.${c.collab && deadline ? ` ${dueLine(c.collab.deliverable, deadline, c.about)}` : ''}`,
    enquiry: `Thanks for reaching out, ${c.name}! Could you share your roster with rates, and two or three recent posts from the creators you’d suggest for us? We’ll get back to you within two days.`,
    tags: `Please use ${tag}, tag ${handle} and add our location. ${
      c.collab?.dealType === 'barter'
        ? 'Add the Paid partnership label and #gifted too.'
        : 'Turn on the Paid partnership label and add #ad too.'
    } Thank you!`,
  };
  return inStyle(replyStyle(s), core[rule], { channel: c.channel, name: c.name });
}

/** What the team is told about the safety check, word for word. */
export const ALWAYS_HELD = [
  'Money: fees, rates, payments, invoices',
  'Changing a date or deadline',
  'Complaints, problems, cancellations or refunds',
  'Contracts, exclusivity and usage rights',
  'Any message that names a specific date',
];

/** A few lines on where this conversation stands, for someone picking it up. */
export function summarise(s: AppState, conv: Conversation): string[] {
  const { creator, collab, campaign, agency } = context(s, conv);
  const talk = conv.messages.filter((m) => m.direction === 'in' || m.direction === 'out');
  const lastIn = [...talk].reverse().find((m) => m.direction === 'in');
  const lines: string[] = [];

  lines.push(
    agency
      ? `${conv.contact.name} at ${agency.name}${creator ? `, about ${creator.name} (${creator.handle})` : ''}${campaign ? ` · ${campaign.name}` : ' · not linked to a campaign'}`
      : `${conv.contact.name} · not a saved agency yet`,
  );
  if (collab) {
    lines.push(
      `Agreed: ${collab.deliverable} · ${collab.dealType === 'barter' ? 'barter' : inr(collab.fee)} · due ${fmtDay(collab.deadline)}. Stage: ${STAGE_LABEL[collab.stage]}.`,
    );
    const latest = collab.drafts[collab.drafts.length - 1];
    if (latest)
      lines.push(
        `${latest.title}: ${latest.status === 'pending' ? 'waiting for your review' : latest.status === 'approved' ? 'approved' : 'changes requested'}.`,
      );
    if (collab.gift)
      lines.push(
        `PR kit (${collab.gift.item}): ${collab.gift.deliveredAt ? 'delivered' : collab.gift.dispatchedAt ? 'in transit' : 'not sent yet'}.`,
      );
  }
  if (talk.length)
    lines.push(
      `${talk.length} messages since ${fmtShort(talk[0].at)} on ${conv.channel === 'email' ? 'email' : 'WhatsApp'}.`,
    );
  if (lastIn) lines.push(`Latest from them: “${lastIn.body.replace(/\s+/g, ' ').slice(0, 90)}”`);
  const tasks = openTasks(s).filter((t) => t.conversationId === conv.id && t.kind === 'followup');
  if (tasks.length) lines.push(`Follow-up due ${fmtDay(tasks[0].dueAt ?? 0)}.`);

  const next = !collab
    ? 'Link this conversation to an agency, creator and campaign.'
    : {
        shortlisted: 'Send the brief and mark them contacted.',
        contacted: 'Agree the fee and deliverable, then confirm.',
        confirmed: `Wait for the draft, due before ${fmtShort(collab.deadline)}.`,
        draft_received: 'Review the draft.',
        changes_requested: 'Wait for the revised draft.',
        approved: 'Add the live link once it is posted.',
        published: 'Record the results in the campaign report.',
      }[collab.stage];
  lines.push(`Next: ${next}`);
  return lines;
}
