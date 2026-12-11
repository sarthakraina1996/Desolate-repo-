// Agency checks: is an influencer agency right for this business? Built from the public profiles
// of the creators on its roster (see research.ts), what the agency charges, and the business's own
// bookings with it. Everything in the demo is sample data.
import { compactIndian, firstName, inr } from '../lib/format';
import { agenciesOf, agencyById, agencyScorecard, collabsForAgency, rosterOf } from './selectors';
import {
  businessLine,
  businessOf,
  researchCreator,
  type CreatorReport,
  type FitLabel,
  type FitTone,
} from './research';
import type { Agency, AppState, Creator } from './types';

export interface RosterFit {
  creator: Creator;
  /** Null when Collavue has no public profile for them. */
  report: CreatorReport | null;
}

export interface AgencyReport {
  agency: Agency;
  roster: RosterFit[];
  /** Creators with a public profile, best fit first. */
  checked: CreatorReport[];
  /** Fit 60 or more. */
  goodFits: CreatorReport[];
  /** Creators whose numbers look bought or who promote brands the business avoids. */
  flagged: { report: CreatorReport; why: string }[];
  followers: number;
  /** Followers in the business's own area, summed across the roster. */
  localFollowers: number;
  area: string;
  score: number;
  label: FitLabel;
  tone: FitTone;
  reasons: string[];
  risks: string[];
  checks: string[];
  /** Who to book, and roughly what the agency will quote. */
  pick: { names: string[]; low: number; high: number; text: string } | null;
  withYou: ReturnType<typeof agencyScorecard>;
  brandName: string;
}

const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));

const labelFor = (score: number): FitLabel =>
  score >= 75
    ? 'Strong fit'
    : score >= 60
      ? 'Good fit, with checks'
      : score >= 40
        ? 'Maybe'
        : 'Not a fit';

const toneFor = (label: FitLabel): FitTone =>
  label === 'Strong fit'
    ? 'green'
    : label === 'Good fit, with checks'
      ? 'blue'
      : label === 'Maybe'
        ? 'amber'
        : 'red';

const listNames = (xs: string[]) =>
  xs.length <= 1 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;

/** Why a creator is a quality risk on any booking, if they are. */
function flagOf(r: CreatorReport): string | undefined {
  const bad = r.fit.factors.filter(
    (f) => (f.id === 'authentic' || f.id === 'safety') && f.tone === 'bad',
  );
  if (!bad.length) return undefined;
  return bad.map((f) => f.detail.split('. ')[0]).join('. ');
}

/**
 * How useful an agency is to this business. An agency is as good as the creators you would book
 * from it, so the best two fits count most; the share of the roster that fits, creators whose
 * numbers look bought, and a high management fee move it from there.
 */
export function agencyReport(s: AppState, agencyId: string, now: number): AgencyReport | null {
  const agency = agencyById(s, agencyId);
  if (!agency) return null;
  const roster = rosterOf(s, agency.id).map((creator) => ({
    creator,
    report: creator.handle ? researchCreator(s, creator.handle, now) : null,
  }));
  const checked = roster
    .map((r) => r.report)
    .filter((r): r is CreatorReport => !!r)
    .sort((a, b) => b.fit.score - a.fit.score);
  const goodFits = checked.filter((r) => r.fit.score >= 60);
  const flagged = checked
    .map((report) => ({ report, why: flagOf(report) }))
    .filter((x): x is { report: CreatorReport; why: string } => !!x.why);
  const followers = roster.reduce(
    (t, r) => t + (r.report?.followers ?? r.creator.followers ?? 0),
    0,
  );
  const localFollowers = checked.reduce(
    (t, r) => t + Math.round((r.followers * r.audience.local) / 100),
    0,
  );
  const withYou = agencyScorecard(s, agency.id);
  const brandName = s.workspace.name;
  const area = checked[0]?.audience.area ?? s.workspace.city;

  let score = 0;
  if (checked.length) {
    const top = checked.slice(0, 2);
    const best = top.reduce((t, r) => t + r.fit.score, 0) / top.length;
    const share = goodFits.length / checked.length;
    score = best * 0.7 + share * 30;
    score -= Math.min(16, flagged.length * 8);
    if (agency.feePercent > 20) score -= 5;
    if (withYou.published) score += withYou.onTime === withYou.published ? 4 : -6;
  }
  score = clamp(score);
  const label = labelFor(score);

  const reasons: string[] = [];
  const risks: string[] = [];
  const checks: string[] = [];
  if (goodFits.length) {
    reasons.push(
      `${goodFits.length} of ${checked.length} creators fit ${brandName}: ${listNames(
        goodFits.slice(0, 3).map((r) => `${firstName(r.name)} (${r.fit.score})`),
      )}`,
    );
  }
  if (localFollowers >= 20000)
    reasons.push(`${compactIndian(localFollowers)} followers in ${area} across the roster`);
  if (withYou.published && withYou.onTime === withYou.published)
    reasons.push(
      `Posted on time on all ${withYou.published} of your past ${withYou.published === 1 ? 'booking' : 'bookings'}`,
    );
  if (agency.specialities.some((x) => /food|caf|coffee|brunch/i.test(x)))
    reasons.push(`Specialises in ${agency.specialities.join(', ').toLowerCase()}`);

  for (const f of flagged)
    risks.push(
      `${f.report.name} (${f.report.handle}): ${f.why.charAt(0).toLowerCase()}${f.why.slice(1)}`,
    );
  const far = checked.filter((r) => r.audience.local < 15);
  if (far.length)
    risks.push(
      `${listNames(far.map((r) => firstName(r.name)))} ${far.length === 1 ? 'has' : 'have'} few followers in ${area}`,
    );
  if (agency.feePercent > 20)
    risks.push(`A ${agency.feePercent}% management fee is on the high side`);
  if (!checked.length) risks.push('No public profiles to check on this roster yet');
  if (withYou.published && withYou.onTime < withYou.published)
    risks.push(`Late on ${withYou.published - withYou.onTime} of ${withYou.published} past posts`);

  checks.push('Ask for each creator’s Instagram insights screenshot: audience cities and ages');
  if (flagged.length)
    checks.push(
      `Leave ${listNames(flagged.map((f) => firstName(f.report.name)))} out of any package`,
    );
  checks.push('Get the quote per creator, with the agency fee shown, before you agree a package');
  if (!/usage/i.test(agency.terms)) checks.push('Agree how long you can reuse the content');

  const picks = goodFits
    .filter((r) => !flagged.some((f) => f.report.handle === r.handle))
    .slice(0, 2);
  let pick: AgencyReport['pick'] = null;
  if (picks.length) {
    const low = picks.reduce((t, r) => t + r.fee.low, 0);
    const high = picks.reduce((t, r) => t + r.fee.high, 0);
    const feeOf = (r: CreatorReport) =>
      !r.fee.high
        ? 'barter'
        : r.fee.low
          ? `${inr(r.fee.low)}–${inr(r.fee.high)}`
          : `barter to ${inr(r.fee.high)}`;
    pick = {
      names: picks.map((r) => r.name),
      low,
      high,
      text: `Book ${listNames(picks.map((r) => `${firstName(r.name)} (${feeOf(r)})`))}. Expect ${agency.name} to quote with its ${agency.feePercent}% fee included.`,
    };
  }

  return {
    agency,
    roster,
    checked,
    goodFits,
    flagged,
    followers,
    localFollowers,
    area,
    score,
    label,
    tone: toneFor(label),
    reasons,
    risks,
    checks,
    pick,
    withYou,
    brandName,
  };
}

/** The verdict in a few sentences, for chat and when AI isn't available. */
export function agencyText(r: AgencyReport): string {
  const lines = [`${r.agency.name}: ${r.label} for ${r.brandName} (${r.score}/100).`];
  if (r.reasons[0]) lines.push(`Why: ${r.reasons.slice(0, 2).join('; ')}.`);
  if (r.risks[0]) lines.push(`Watch: ${r.risks.slice(0, 2).join('; ')}.`);
  if (r.pick) lines.push(r.pick.text);
  else lines.push('No creator on this roster is a good fit yet; ask the agency for others.');
  return lines.join('\n\n');
}

/** Two or three agencies side by side, best first. */
export function compareAgencies(reports: AgencyReport[]): string {
  const sorted = [...reports].sort((a, b) => b.score - a.score);
  const rows = sorted.map(
    (r) =>
      `• ${r.agency.name}: ${r.label} (${r.score}/100) · ${r.goodFits.length} of ${r.checked.length} creators fit · ${r.agency.feePercent}% fee${r.flagged.length ? ` · ${r.flagged.length} flagged` : ''}`,
  );
  const best = sorted[0];
  const verdict = best.pick
    ? `${best.agency.name} looks best for ${best.brandName}. ${best.pick.text}`
    : `None of these rosters fits ${best.brandName} well yet.`;
  return [...rows, '', verdict].join('\n');
}

/** For the AI: the agency check as plain facts. */
export function agencyForAi(r: AgencyReport): Record<string, unknown> {
  return {
    agency: r.agency.name,
    city: r.agency.city,
    managementFee: `${r.agency.feePercent}%`,
    terms: r.agency.terms,
    fit: `${r.label} (${r.score}/100)`,
    roster: r.roster.map((x) => ({
      name: x.creator.name,
      handle: x.creator.handle,
      followers: x.report?.followers ?? x.creator.followers,
      fit: x.report ? `${x.report.fit.label} (${x.report.fit.score})` : 'no public profile',
      risk: x.report?.fit.risks[0],
    })),
    followersInArea: r.localFollowers,
    reasons: r.reasons,
    risks: r.risks,
    suggested: r.pick?.text,
    bookedWithYou: {
      bookings: r.withYou.bookings,
      published: r.withYou.published,
      onTime: r.withYou.onTime,
      spent: r.withYou.cost,
    },
  };
}

const AGENCY_SOURCE =
  'built from the public profiles of the creators on the roster, which are sample data in this demo, the agency’s terms and the brand’s own bookings';

/** Instructions and data for Claude when the team asks about one agency, or compares several. */
export function agencyPrompt(s: AppState, reports: AgencyReport[]): string {
  const b = businessOf(s);
  const several = reports.length > 1;
  return [
    `AGENCY CHECK (from Collavue; ${AGENCY_SOURCE})`,
    `The business books creators through influencer agencies, never directly. The business: ${s.workspace.name}, ${businessLine(b)}. Never next to: ${b.avoid.join(', ') || 'nothing set'}.`,
    ...reports.map((r) => JSON.stringify(agencyForAi(r))),
    several
      ? `They are comparing ${reports.map((r) => r.agency.name).join(' and ')}. Say which agency suits the business best and why: give each fit score, how many of its creators fit, its fee, the biggest risk for each, and who to book from your pick. If none fits, say so. Use only figures from these checks; never invent creators, followers or results. Under 200 words.`
      : 'Answer the question from this check. If they ask whether the agency is right for the business, start with the verdict and score, give the strongest reasons with numbers (how many creators fit, followers near the business, past bookings), name the biggest risk (creators flagged for bought followers or brands to avoid, a high fee), and end with who to book from the roster and the expected quote. Use only figures from this check; never invent creators, followers or results. Under 170 words.',
  ].join('\n');
}

/** What the Guide shows while it checks an agency. */
export function agencySteps(r: AgencyReport): string[] {
  return [
    `Opening ${r.agency.name}’s roster…`,
    ...r.roster.slice(0, 4).map((x) => `Checking ${x.creator.handle}…`),
    'Looking for bought followers and clashing brands…',
    `Comparing the roster with ${r.brandName}…`,
  ];
}

// ── Understanding the question ──────────────────────────────────────────

const plain = (t: string) =>
  t.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’']/g, "'").toLowerCase();

/** Words that name an agency well enough: "Plate & Pixel", "Northbound", "Buzzline". */
function agencyTerms(a: Agency): string[] {
  const name = plain(a.name);
  const short = name
    .replace(/\b(talent|collective|influence|media|agency|management|co\.?|&|and)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const first = short.split(' ')[0] ?? '';
  return [
    name,
    short,
    short.replace('&', 'and'),
    first.length >= 6 ? first : '',
    a.handle ? plain(a.handle.slice(1)) : '',
  ].filter((t) => t.length >= 4);
}

/** Every agency the text names, in the order named. */
export function agenciesNamed(s: AppState, text: string): Agency[] {
  const q = plain(text);
  return agenciesOf(s)
    .map((a) => ({
      a,
      at: Math.min(
        ...agencyTerms(a).map((t) => {
          const i = q.indexOf(t);
          return i < 0 ? Infinity : i;
        }),
      ),
    }))
    .filter((x) => x.at < Infinity)
    .sort((x, y) => x.at - y.at)
    .map((x) => x.a);
}

const ASKS_FIT =
  /\b(fit|right for|good for|good choice|suit\w*|worth|should (we|i)|vet|check|any good|book|hire|trust|roster|legit|genuine|fake|reliable|thoughts on|tell me about|about)\b/;
const COMPARES = /\b(compare|comparing|vs|versus|between|better|best|which)\b/;
const ASKS_STATUS =
  /\b(brief|status|update|progress|draft|reply|message|deadline|kit|invoice|paid)\b/;

/** "Is Buzzline right for us?" → the agency to check. */
export function agencyIntent(s: AppState, question: string): Agency | null {
  const q = plain(question);
  const named = agenciesNamed(s, question);
  if (named.length !== 1) return null;
  if (ASKS_STATUS.test(q) && !ASKS_FIT.test(q)) return null;
  return ASKS_FIT.test(q) || /\bagenc/.test(q) ? named[0] : null;
}

/** "Compare Plate & Pixel and Northbound", "Which agency is best?" → the agencies to compare. */
export function agencyCompareIntent(s: AppState, question: string): Agency[] | null {
  const q = plain(question);
  if (!COMPARES.test(q)) return null;
  const named = agenciesNamed(s, question);
  if (named.length >= 2) return named.slice(0, 3);
  if (/\bagenc(y|ies)\b/.test(q) && /\b(which|best|compare)\b/.test(q))
    return agenciesOf(s).slice(0, 3);
  return null;
}

/** How much the business has spent through each agency, biggest first. */
export function spendByAgency(s: AppState) {
  return agenciesOf(s)
    .map((a) => ({
      agency: a,
      bookings: collabsForAgency(s, a.id).length,
      spent: agencyScorecard(s, a.id).cost,
    }))
    .sort((a, b) => b.spent - a.spent);
}
