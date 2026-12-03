// Studio Pro reply assistant. In the demo, replies and summaries are written from the
// conversation and its agreement by simple rules; in production a language model drafts them.
import { firstName, fmtDay, fmtShort, inr } from '../lib/format';
import { campaignById, collabById, creatorById, openTasks } from './selectors';
import type { AppState, Conversation } from './types';
import { STAGE_LABEL } from './types';

export interface Suggestion {
  /** Short text on the chip. */
  label: string;
  /** What goes into the composer. */
  text: string;
}

const DATE_RE =
  /\b(\d{1,2})(?:st|nd|rd|th)?\s?(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\w*/i;

function context(s: AppState, conv: Conversation) {
  const creator = creatorById(s, conv.creatorId);
  const collab = collabById(s, conv.collabId);
  const campaign = campaignById(s, collab?.campaignId);
  return { creator, collab, campaign, name: firstName(creator?.name ?? conv.contact.name) };
}

/** Up to three replies that fit the creator's latest message. Empty once you have replied. */
export function suggestReplies(s: AppState, conv: Conversation): Suggestion[] {
  const last = [...conv.messages]
    .reverse()
    .find((m) => m.direction === 'in' || m.direction === 'out');
  if (!last || last.direction !== 'in') return [];
  const { collab, campaign, name } = context(s, conv);
  const deadline = collab ? fmtShort(collab.deadline) : undefined;
  const tag = campaign ? `#${campaign.name.replace(/[^a-z0-9]/gi, '')}` : '#JuneStreetCafe';
  const body = last.body.toLowerCase();
  let lines: string[];

  if (last.link) {
    lines = [
      `Thanks ${name}! Reviewing the draft now. I’ll come back to you today.`,
      `Love it, ${name}! Approved.${deadline ? ` Please post by ${deadline}.` : ''}`,
      'Looks great. One small change: please tag @junestreetcafe in the first frame.',
    ];
  } else if (/\bbrief\b/.test(body)) {
    const first = campaign?.brief.split('. ')[0];
    const gist = first ? (first.endsWith('.') ? first : `${first}.`) : undefined;
    lines = [
      gist ? `Of course! In short: ${gist} Full brief coming today.` : 'Sending the brief today.',
      'Sending it today. Shout if anything is unclear.',
      deadline ? `Yes! Your post is due ${deadline}, so there is plenty of time.` : 'Yes, today.',
    ];
  } else if (/hashtag|\btag\b/.test(body)) {
    lines = [
      `Please use ${tag} and tag @junestreetcafe.`,
      `${tag} please, and a location tag for June Street Café.`,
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
      'So glad it arrived! Can’t wait to see what you make.',
      collab
        ? `Great! Your ${collab.deliverable.replace(/^1 /, '')} is due ${deadline}.`
        : 'Great!',
    ];
  } else if (/plan|does that work|okay\?|ok\?/.test(body)) {
    lines = ['That plan works. Thank you!', 'Love it. Please add a shot of the café counter too.'];
  } else if (!collab && /collab|work with|feature|enquir|talk|open to/.test(body)) {
    lines = [
      `Thanks for reaching out, ${name}! Could you share your media kit and rates?`,
      'We’d love to. Are you free for a quick call this week?',
      'Thank you! We’re planning our spring campaign and will be in touch.',
    ];
  } else {
    lines = [`Thanks ${name}, noted!`, 'Let me check and come back to you today.'];
  }

  return lines.map((line) => ({
    label: line,
    text:
      conv.channel === 'email'
        ? `Hi ${name},\n\n${line}\n\nWarm regards,\nJune Street Café PR`
        : line,
  }));
}

/** A few lines on where this conversation stands, for someone picking it up. */
export function summarise(s: AppState, conv: Conversation): string[] {
  const { creator, collab, campaign } = context(s, conv);
  const talk = conv.messages.filter((m) => m.direction === 'in' || m.direction === 'out');
  const lastIn = [...talk].reverse().find((m) => m.direction === 'in');
  const lines: string[] = [];

  lines.push(
    creator
      ? `${creator.name} (${creator.handle})${campaign ? ` · ${campaign.name}` : ' · not linked to a campaign'}`
      : `${conv.contact.name} · not a saved creator yet`,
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
    ? 'Link this conversation to a creator and campaign.'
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
