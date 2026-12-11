// Creator research: what a creator posts, who follows them, which brands they have worked with,
// and whether they are right for this business. The fit score is worked out here from the
// numbers, so it is the same with or without AI; Collavue Guide explains it in words.
//
// Public data comes from profiles.ts in the demo. In the live app BrainADZ's backend reads it from
// Instagram (Business Discovery for any public creator or business account, Insights for creators
// who connect their account) and hands it over in the same shape.
import {
  DAY_MS,
  compactIndian,
  firstName,
  fmtMonth,
  fmtShort,
  groupIndian,
  inr,
} from '../lib/format';
import { AGE_BANDS, BRANDS, PROFILES, type AgeBand, type SampleProfile } from './profiles';
import { campaignById, collabsForCreator, creatorScorecard, stageAtLeast } from './selectors';
import type { AppState, BusinessProfile, Creator } from './types';

// ── The business ────────────────────────────────────────────────────────

const NCR = ['Delhi', 'Gurugram', 'Noida', 'Ghaziabad', 'Faridabad'];

const CITY_ALIASES: Record<string, string> = {
  'new delhi': 'Delhi',
  delhi: 'Delhi',
  gurgaon: 'Gurugram',
  gurugram: 'Gurugram',
  'greater noida': 'Noida',
  bombay: 'Mumbai',
  bangalore: 'Bengaluru',
};

export const normCity = (c: string) => CITY_ALIASES[c.trim().toLowerCase()] ?? c.trim();

/** The workspace's handle, e.g. @junestreetcafe. */
const brandHandleOf = (s: AppState) =>
  `@${s.workspace.name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]/gi, '')
    .toLowerCase()}`;

/** What the business looks for. Until the team edits it, a sensible default for a café. */
export function businessOf(s: AppState): BusinessProfile {
  if (s.business) return s.business;
  const city = normCity(s.workspace.city);
  const cafe = /caf[eé]|coffee/i.test(s.workspace.name);
  return {
    kind: cafe ? 'Café' : 'Restaurant',
    sells: cafe
      ? [
          'coffee',
          'café',
          'brunch',
          'latte',
          'cold brew',
          'breakfast',
          'pancakes',
          'dessert',
          'bakery',
          'chai',
          'hot chocolate',
          'croissant',
          'flat white',
          'sourdough',
        ]
      : ['food', 'restaurant', 'dinner', 'lunch', 'dessert'],
    areas: NCR.includes(city) ? NCR : [city],
    ages: ['18-24', '25-34'],
    budget: 8000,
    avoid: ['Betting', 'Alcohol', 'Tobacco'],
  };
}

/** "Delhi NCR" when the areas cover it, else the cities. */
export function areaLabel(areas: string[]): string {
  const set = new Set(areas.map(normCity));
  if (['Delhi', 'Gurugram', 'Noida'].every((c) => set.has(c))) {
    const rest = [...set].filter((c) => !NCR.includes(c));
    return ['Delhi NCR', ...rest].join(', ');
  }
  return [...set].join(', ');
}

/** "18–34" for consecutive bands, else each band. */
export function agesLabel(ages: string[]): string {
  const idx = AGE_BANDS.map((b, i) => (ages.includes(b) ? i : -1)).filter((i) => i >= 0);
  if (!idx.length) return 'any age';
  const consecutive = idx.every((v, i) => i === 0 || v === idx[i - 1] + 1);
  if (consecutive) {
    const lo = AGE_BANDS[idx[0]].split('-')[0].replace('+', '');
    const last = AGE_BANDS[idx[idx.length - 1]];
    return last.endsWith('+') ? `${lo}+` : `${lo}–${last.split('-')[1]}`;
  }
  return idx.map((i) => AGE_BANDS[i].replace('-', '–')).join(', ');
}

const list = (xs: string[]) =>
  xs.length <= 1 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} or ${xs[xs.length - 1]}`;

// ── Reading posts ───────────────────────────────────────────────────────

const plain = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const escape = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const FOOD =
  /\b(food|foodie|eat|eats|eating|dish|menu|restaurant|momos?|biryani|thali|kebabs?|pizza|burgers?|pasta|dosa|chaat|paratha|snacks?|dinner|lunch|meals?|tasting|bites|mithai|butter chicken|bowls?|waffles?|maggi|bun maska|laphing|kulfi|toast|tea|brownies?|pickles?)\b/;

/** Ad labels, strongest first. */
const PAID =
  /#(ad|ads|sponsored|paidpartnership|partner)\b|\bpaid partnership\b|\buse (my )?code\b/i;
const COLLAB = /#collab\b|\bin collaboration with\b|\bin partnership with\b/i;
const GIFTED = /#gifted\b|\bgifted\b|\bpr (package|hamper)\b/i;
/** Wording that sells something, used to spot ads without a label. */
const PROMO =
  /\blink in bio\b|\bcode\b|\bft\.?\s*@|\bfrom @|\bwith @|\bthanks @|\bwearing @|\bby @/i;

export type Deal = 'paid' | 'collab' | 'gifted' | 'unlabelled' | 'mention';
export const DEAL_TEXT: Record<Deal, string> = {
  paid: 'Paid, labelled #ad',
  collab: 'Collab',
  gifted: 'Gifted',
  unlabelled: 'Looks paid, no #ad',
  mention: 'Mentioned',
};
const DEAL_RANK: Record<Deal, number> = {
  paid: 5,
  collab: 4,
  gifted: 3,
  unlabelled: 2,
  mention: 1,
};

function labelOf(caption: string): Deal | null {
  if (PAID.test(caption)) return 'paid';
  if (COLLAB.test(caption)) return 'collab';
  if (GIFTED.test(caption)) return 'gifted';
  return null;
}

/** A brand that isn't in the list, guessed from its handle. */
function guessCategory(handle: string): string {
  const h = handle.toLowerCase();
  if (/bet|spin|casino|rummy|poker|satta/.test(h)) return 'Betting';
  if (/beer|wine|whisk|vodka|brewery|liquor|spirits/.test(h)) return 'Alcohol';
  if (/cafe|coffee|roast|espresso|brew/.test(h)) return 'Café';
  if (/fit|gym|whey|protein/.test(h)) return 'Fitness';
  if (/skin|beauty|glow|cosmetic/.test(h)) return 'Beauty';
  if (/stay|hotel|travel|trip|tour/.test(h)) return 'Travel and stays';
  if (/food|eats|kitchen|snack|bakery|bake/.test(h)) return 'Food';
  if (/wear|fashion|style|thread|apparel/.test(h)) return 'Fashion';
  return 'Other';
}

// ── The report ──────────────────────────────────────────────────────────

export interface ResearchPost {
  at: number;
  kind: 'reel' | 'photo' | 'carousel';
  caption: string;
  likes: number;
  comments: number;
  views?: number;
  deal?: Deal;
  /** About what the business sells (strong), food in general (food), or neither. */
  topic: 'strong' | 'food' | 'other';
}

export interface BrandWork {
  handle: string;
  name: string;
  category: string;
  city?: string;
  deal: Deal;
  posts: number;
  last: number;
  /** This business itself. */
  you?: boolean;
  /** A business like this one, in the same area. */
  rival?: boolean;
  /** A kind of brand the business won't be seen next to. */
  avoid?: boolean;
}

export interface FitFactor {
  id: 'audience' | 'age' | 'content' | 'engagement' | 'authentic' | 'safety' | 'value';
  label: string;
  score: number;
  /** relevance: are they right for this business; quality: are they worth booking at all. */
  group: 'relevance' | 'quality';
  /** Share of its group, in %. */
  weight: number;
  detail: string;
  tone: 'good' | 'ok' | 'bad';
}

export type FitLabel = 'Strong fit' | 'Good fit, with checks' | 'Maybe' | 'Not a fit';
export type FitTone = 'green' | 'blue' | 'amber' | 'red';

export interface Fit {
  score: number;
  label: FitLabel;
  tone: FitTone;
  factors: FitFactor[];
  /** What makes them right, strongest first. */
  reasons: string[];
  /** What to watch, most serious first. */
  risks: string[];
  /** What to ask or check before booking. */
  checks: string[];
  offer: string;
  /** Why the score was held down, if it was. */
  capped?: string;
  confidence: 'high' | 'medium';
}

export interface CreatorReport {
  handle: string;
  name: string;
  city: string;
  niche: string;
  bio: string;
  platforms: string[];
  email?: string;
  followers: number;
  following: number;
  postCount: number;
  /** The creator in this workspace, if they're in Creators. */
  creator?: Creator;
  posts: ResearchPost[];
  stats: {
    engagement: number;
    typical: number;
    avgLikes: number;
    avgComments: number;
    avgViews: number;
    /** Average reel views ÷ followers. */
    viewRate: number;
    perWeek: number;
    lastPostDays: number;
    ads: number;
    /** Engagement on ads against their other posts, e.g. -0.2 for 20% less. */
    adLift?: number;
    /** Which format does best, and by how much. */
    best?: { kind: ResearchPost['kind']; times: number };
  };
  growth: {
    months: { label: string; followers: number }[];
    /** Six-month growth, e.g. 0.23 for +23%. */
    total: number;
    spike?: { month: string; gained: number; pct: number };
  };
  audience: {
    local: number;
    area: string;
    top: [string, number][];
    ages: Record<AgeBand, number>;
    inAges: number;
    agesText: string;
    women: number;
    india: number;
  };
  brands: BrandWork[];
  /** What they promote, e.g. "Chai and drinks". */
  categories: string[];
  comments: { sample: string[]; generic: number };
  fee: { low: number; high: number; source: 'past' | 'estimate'; text: string };
  withYou?: {
    campaigns: number;
    published: number;
    onTime: number;
    reach: number;
    engagements: number;
    visits: number;
    last?: string;
  };
  fit: Fit;
  business: BusinessProfile;
  brandName: string;
}

/** A small, steady variation between posts so averages look like real accounts. */
const JITTER = [1, 0.94, 1.06, 0.97, 1.03, 0.92, 1.08, 0.98, 1.02, 0.95, 1.05, 0.99];

/** Typical engagement rate for an account this size, in %. */
export function typicalEngagement(followers: number): number {
  if (followers < 10000) return 4;
  if (followers < 50000) return 3;
  if (followers < 100000) return 2.5;
  if (followers < 500000) return 1.8;
  return 1.2;
}

/** A rough fee for one reel in India, by size. Barter is common below 10,000 followers. */
const RATE_BANDS: [number, number, number][] = [
  [10000, 0, 3000],
  [25000, 2500, 6000],
  [50000, 4000, 10000],
  [100000, 6000, 15000],
  [250000, 12000, 30000],
  [500000, 25000, 60000],
  [Infinity, 50000, 150000],
];

const GENERIC_WORDS = new Set(
  'nice awesome wow great amazing superb cool beautiful lovely good wonderful fab osm pic post bro shot click'.split(
    ' ',
  ),
);

/** A comment with nothing to say: emoji only, or a few words like "Nice pic". */
export function isGeneric(comment: string): boolean {
  const words = comment
    .toLowerCase()
    .replace(/[^a-z0-9\sऀ-ॿ]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  return !words.length || (words.length <= 3 && words.every((w) => GENERIC_WORDS.has(w)));
}

const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)));
const pct = (n: number) => Math.round(n * 100);
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const eng = (p: { likes: number; comments: number }) => p.likes + p.comments;

/** "@delhifoodwalks" from "@DelhiFoodWalks", "delhifoodwalks" or an instagram.com link. */
export function normHandle(text: string): string {
  const t = text.trim();
  const m = t.match(/instagram\.com\/([a-z0-9._]+)/i) ?? t.match(/^@?([a-z0-9._]+)$/i);
  return m ? `@${m[1].replace(/\.+$/, '').toLowerCase()}` : '';
}

/** Finds a public profile by @handle, handle, full name, or a creator in this workspace. */
export function findProfile(s: AppState, query: string): SampleProfile | undefined {
  const q = plain(query.trim());
  if (!q) return undefined;
  const h = normHandle(query);
  const byHandle = PROFILES.find((p) => p.handle === h);
  if (byHandle) return byHandle;
  const inText = q.match(/@([a-z0-9._]+)/)?.[1]?.replace(/\.+$/, '');
  if (inText) return PROFILES.find((p) => p.handle === `@${inText}`);
  const word = PROFILES.find((p) => new RegExp(`\\b${escape(p.handle.slice(1))}\\b`).test(q));
  if (word) return word;
  const byName = PROFILES.find((p) => q.includes(plain(p.name)));
  if (byName) return byName;
  const creator = creatorIn(s, q);
  return creator ? PROFILES.find((p) => p.handle === creator.handle.toLowerCase()) : undefined;
}

/** Whether the text names a creator: one in this workspace, or a public profile Collavue has. */
export const mentionsCreator = (s: AppState, text: string) =>
  !!creatorIn(s, plain(text)) || !!findProfile(s, text);

/** A workspace creator named in the text: full name, handle, or first name. */
function creatorIn(s: AppState, q: string): Creator | undefined {
  return (
    s.creators.find((c) => q.includes(plain(c.name))) ??
    s.creators.find((c) => c.handle && q.includes(c.handle.toLowerCase().replace(/^@/, ''))) ??
    s.creators.find((c) => new RegExp(`\\b${escape(plain(firstName(c.name)))}('s)?\\b`).test(q))
  );
}

const SOURCE_NOTE =
  'Sample public data in this demo. The live app reads it from Instagram: public numbers and posts for any creator or business account, and audience insights for creators who connect Instagram.';
export const researchSourceNote = () => SOURCE_NOTE;

/** Researches a creator for this business. Null when there's no public profile for them. */
export function researchCreator(s: AppState, query: string, now: number): CreatorReport | null {
  const p = findProfile(s, query);
  if (!p) return null;
  const business = businessOf(s);
  const areas = new Set(business.areas.map(normCity));
  const own = brandHandleOf(s).slice(1);
  const brandName = s.workspace.name;
  const creator = s.creators.find((c) => c.handle.toLowerCase() === p.handle);

  // Posts, newest first, with their numbers and what they're about.
  const sells = business.sells.map((w) => plain(w)).filter(Boolean);
  const sellsRe = sells.length ? new RegExp(`\\b(${sells.map(escape).join('|')})`) : null;
  const posts: ResearchPost[] = [...p.posts]
    .sort((a, b) => a.daysAgo - b.daysAgo)
    .slice(0, 12)
    .map((x, i) => {
      const j = JITTER[i % JITTER.length];
      const m = (x.x ?? 1) * j;
      const text = plain(x.caption);
      const tags = text.match(/#[a-z0-9_]+/g)?.map((t) => t.slice(1)) ?? [];
      const strong =
        (sellsRe?.test(text) ?? false) ||
        tags.some((t) => sells.some((w) => t.includes(w.replace(/\s+/g, ''))));
      const food = FOOD.test(text) || tags.some((t) => /food|eat|brunch|cafe/.test(t));
      return {
        at: now - x.daysAgo * DAY_MS,
        kind: x.kind,
        caption: x.caption,
        likes: Math.round(p.avgLikes * m),
        comments: Math.round(p.avgComments * m),
        views: x.kind === 'reel' ? Math.round(p.avgViews * m) : undefined,
        deal: labelOf(x.caption) ?? undefined,
        topic: strong ? 'strong' : food ? 'food' : 'other',
      };
    });

  // Brands, from the @mentions in their posts.
  const brands = new Map<string, BrandWork>();
  for (const post of posts) {
    const label = labelOf(post.caption);
    const mentions = (post.caption.match(/@([a-z0-9._]+)/gi) ?? [])
      .map((m) => m.slice(1).replace(/\.+$/, '').toLowerCase())
      .filter((m) => m !== p.handle.slice(1));
    for (const m of new Set(mentions)) {
      const known = m === own ? { name: brandName, category: business.kind } : BRANDS[m];
      let deal: Deal | null = label;
      if (!deal && known) deal = PROMO.test(post.caption) ? 'unlabelled' : 'mention';
      if (!deal) continue;
      if (!label) post.deal = deal === 'unlabelled' ? 'unlabelled' : post.deal;
      const info = known ?? { name: `@${m}`, category: guessCategory(m) };
      const city = 'city' in info ? info.city : undefined;
      const prev = brands.get(m);
      const you = m === own;
      brands.set(m, {
        handle: `@${m}`,
        name: info.name,
        category: info.category,
        city,
        deal: prev && DEAL_RANK[prev.deal] >= DEAL_RANK[deal] ? prev.deal : deal,
        posts: (prev?.posts ?? 0) + 1,
        last: Math.max(prev?.last ?? 0, post.at),
        you: you || undefined,
        rival:
          !you &&
          plain(info.category) === plain(business.kind) &&
          !!city &&
          areas.has(normCity(city))
            ? true
            : undefined,
        avoid: business.avoid.some((a) => plain(a) === plain(info.category)) || undefined,
      });
    }
  }
  const brandList = [...brands.values()].sort((a, b) => b.last - a.last);
  const categories = [
    ...new Set(brandList.filter((b) => b.deal !== 'mention' && !b.you).map((b) => b.category)),
  ];

  // Numbers.
  const followers = p.followers;
  const typical = typicalEngagement(followers);
  const engagement = mean(posts.map((x) => (eng(x) / followers) * 100));
  const reels = posts.filter((x) => x.views != null);
  const avgViews = Math.round(mean(reels.map((x) => x.views ?? 0)) / 100) * 100;
  const adPosts = posts.filter((x) => x.deal && x.deal !== 'mention');
  const organic = posts.filter((x) => !x.deal || x.deal === 'mention');
  const adLift =
    adPosts.length && organic.length
      ? mean(adPosts.map(eng)) / mean(organic.map(eng)) - 1
      : undefined;
  const byKind = (['reel', 'carousel', 'photo'] as const)
    .map((k) => ({ kind: k, avg: mean(posts.filter((x) => x.kind === k).map(eng)) }))
    .filter((k) => k.avg > 0)
    .sort((a, b) => b.avg - a.avg);
  const best =
    byKind.length > 1
      ? { kind: byKind[0].kind, times: byKind[0].avg / byKind[byKind.length - 1].avg }
      : undefined;
  const recent = posts.filter((x) => now - x.at <= 28 * DAY_MS).length;

  // Growth, month by month.
  const months = p.history.map((f, i) => {
    const d = new Date(now);
    d.setDate(1);
    d.setMonth(d.getMonth() - (p.history.length - 1 - i));
    return { label: fmtMonth(d.getTime()), followers: f };
  });
  const rates = p.history.slice(1).map((f, i) => f / p.history[i] - 1);
  let spike: CreatorReport['growth']['spike'];
  if (rates.length > 2) {
    const top = rates.indexOf(Math.max(...rates));
    const others = rates.filter((_, i) => i !== top).sort((a, b) => a - b);
    const median = others[Math.floor(others.length / 2)];
    if (rates[top] > 0.2 && rates[top] > 3 * Math.max(median, 0.01))
      spike = {
        month: months[top + 1].label,
        gained: p.history[top + 1] - p.history[top],
        pct: pct(rates[top]),
      };
  }

  // Audience.
  const top = p.audience.cities;
  const local = top.filter(([c]) => areas.has(normCity(c))).reduce((t, [, v]) => t + v, 0);
  const inAges = AGE_BANDS.filter((b) => business.ages.includes(b)).reduce(
    (t, b) => t + p.audience.ages[b],
    0,
  );

  // Their history with this business.
  let withYou: CreatorReport['withYou'];
  let pastFee: { fee: number; text: string } | undefined;
  if (creator) {
    const card = creatorScorecard(s, creator.id);
    const cols = collabsForCreator(s, creator.id).sort(
      (a, b) =>
        (campaignById(s, b.campaignId)?.startDate ?? 0) -
        (campaignById(s, a.campaignId)?.startDate ?? 0),
    );
    const last = cols[0];
    const camp = last ? campaignById(s, last.campaignId) : undefined;
    withYou = {
      campaigns: card.campaigns,
      published: card.published,
      onTime: card.onTime,
      reach: card.reach,
      engagements: card.engagements,
      visits: card.visits,
      last: last
        ? `${camp?.name ?? 'A campaign'}: ${last.deliverable}, ${last.dealType === 'barter' ? 'barter' : inr(last.fee)}`
        : undefined,
    };
    if (last)
      pastFee = {
        fee: last.dealType === 'barter' ? 0 : last.fee,
        text:
          last.dealType === 'barter'
            ? `Worked for barter in ${camp?.name ?? 'your last campaign'}`
            : `You ${stageAtLeast(last.stage, 'confirmed') ? 'agreed' : 'offered'} ${inr(last.fee)} for ${last.deliverable} in ${camp?.name ?? 'your last campaign'}`,
      };
  }
  const band = RATE_BANDS.find(([max]) => followers < max) ?? RATE_BANDS[RATE_BANDS.length - 1];
  const barterOk = /barter/i.test(p.bio) || followers < 10000;
  const fee = pastFee
    ? { low: pastFee.fee, high: pastFee.fee, source: 'past' as const, text: pastFee.text }
    : {
        low: band[1],
        high: band[2],
        source: 'estimate' as const,
        text: `${band[1] ? `${inr(band[1])}–${inr(band[2])}` : `Barter to ${inr(band[2])}`} for a reel is typical at ${compactIndian(followers)} followers (a rough guide; ask for a quote)${barterOk && band[1] ? '. Open to barter' : ''}`,
      };

  const report: Omit<CreatorReport, 'fit'> = {
    handle: p.handle,
    name: p.name,
    city: p.city,
    niche: p.niche,
    bio: p.bio,
    platforms: p.platforms,
    email: p.email ?? creator?.email,
    followers,
    following: p.following,
    postCount: p.postCount,
    creator,
    posts,
    stats: {
      engagement,
      typical,
      avgLikes: Math.round(mean(posts.map((x) => x.likes))),
      avgComments: Math.round(mean(posts.map((x) => x.comments))),
      avgViews,
      viewRate: followers ? avgViews / followers : 0,
      perWeek: Math.round((recent / 4) * 10) / 10,
      lastPostDays: posts.length ? Math.round((now - posts[0].at) / DAY_MS) : 999,
      ads: adPosts.length,
      adLift,
      best,
    },
    growth: {
      months,
      total: p.history[0] ? p.history[p.history.length - 1] / p.history[0] - 1 : 0,
      spike,
    },
    audience: {
      local,
      area: areaLabel(business.areas),
      top,
      ages: p.audience.ages,
      inAges,
      agesText: agesLabel(business.ages),
      women: p.audience.women,
      india: p.audience.india,
    },
    brands: brandList,
    categories,
    comments: {
      sample: p.comments,
      generic: p.comments.filter(isGeneric).length / Math.max(1, p.comments.length),
    },
    fee,
    withYou,
    business,
    brandName,
  };
  return { ...report, fit: judgeFit(report, now, barterOk) };
}

// ── Fit ─────────────────────────────────────────────────────────────────

function tone(score: number, good = 75, ok = 45): FitFactor['tone'] {
  return score >= good ? 'good' : score >= ok ? 'ok' : 'bad';
}

function judgeFit(r: Omit<CreatorReport, 'fit'>, now: number, barterOk: boolean): Fit {
  const b = r.business;
  const first = firstName(r.name);
  const n = r.posts.length || 1;
  const factors: FitFactor[] = [];
  const checks: string[] = [];

  // Audience in the business's area.
  const outside = 100 - r.audience.india;
  factors.push({
    id: 'audience',
    label: 'Followers near you',
    group: 'relevance',
    weight: 55,
    score: clamp((r.audience.local / 85) * 100),
    tone: r.audience.local >= 50 ? 'good' : r.audience.local >= 25 ? 'ok' : 'bad',
    detail: `${r.audience.local}% of followers are in ${r.audience.area}${outside > 20 ? `; ${outside}% are outside India` : ''}`,
  });

  // Ages.
  factors.push({
    id: 'age',
    label: 'Right age group',
    group: 'relevance',
    weight: 10,
    score: clamp((r.audience.inAges / 80) * 100),
    tone: tone(clamp((r.audience.inAges / 80) * 100)),
    detail: `${r.audience.inAges}% are aged ${r.audience.agesText}`,
  });

  // What they post about.
  const strong = r.posts.filter((x) => x.topic === 'strong').length;
  const food = r.posts.filter((x) => x.topic === 'food').length;
  const share = (strong + food * 0.5) / n;
  const content = clamp((share / 0.9) * 100);
  const sellsText = list(b.sells.slice(0, 3).map((w) => (plain(w) === 'cafe' ? 'cafés' : w)));
  factors.push({
    id: 'content',
    label: 'Posts about what you sell',
    group: 'relevance',
    weight: 35,
    score: content,
    tone: tone(content),
    detail: `${strong} of ${n} recent posts feature ${sellsText}${food ? `; ${food} more ${food === 1 ? 'is' : 'are'} about food` : ''}`,
  });

  // Engagement against accounts of the same size.
  const ratio = r.stats.typical ? r.stats.engagement / r.stats.typical : 0;
  const engScore = clamp(ratio * 60);
  factors.push({
    id: 'engagement',
    label: 'Real engagement',
    group: 'quality',
    weight: 35,
    score: engScore,
    tone: ratio >= 1 ? 'good' : ratio >= 0.6 ? 'ok' : 'bad',
    detail: `${r.stats.engagement.toFixed(1)}% engagement; about ${r.stats.typical}% is typical at their size${r.stats.avgViews ? `. Reels average ${compactIndian(r.stats.avgViews)} views` : ''}`,
  });

  // Signs the followers are real.
  let auth = 100;
  const authIssues: string[] = [];
  if (r.growth.spike) {
    auth -= 45;
    authIssues.push(
      `Gained ${compactIndian(r.growth.spike.gained)} followers in ${r.growth.spike.month} alone (+${r.growth.spike.pct}%), then grew slowly`,
    );
    checks.push(
      `Ask ${first} about the jump of ${compactIndian(r.growth.spike.gained)} followers in ${r.growth.spike.month}.`,
    );
  }
  const generic = pct(r.comments.generic);
  if (generic > 50) {
    auth -= 30;
    authIssues.push(`${generic}% of recent comments are emoji or one-word replies`);
  } else if (generic > 30) {
    auth -= 12;
    authIssues.push(`${generic}% of recent comments say little ("Nice 🔥")`);
  }
  if (r.audience.india < 70) {
    auth -= 20;
    authIssues.push(`${outside}% of followers are outside India`);
  }
  if (r.stats.avgViews && r.stats.viewRate < 0.1) {
    auth -= 15;
    authIssues.push(`Reels reach only ${pct(r.stats.viewRate)}% of their follower count`);
  }
  if (r.following > 3000 && r.following / r.followers > 0.04) {
    auth -= 10;
    authIssues.push(`Follows ${groupIndian(r.following)} accounts`);
  }
  auth = clamp(auth);
  factors.push({
    id: 'authentic',
    label: 'Followers look real',
    group: 'quality',
    weight: 35,
    score: auth,
    tone: tone(auth),
    detail: authIssues.length
      ? authIssues.join('. ')
      : `Steady growth (+${pct(r.growth.total)}% in six months), real comments${r.stats.avgViews ? `, reels reach ${pct(r.stats.viewRate)}% of followers` : ''}`,
  });

  // Rivals, risky brands and too many ads.
  let safe = 100;
  const safeIssues: string[] = [];
  const rival = r.brands.find((x) => x.rival);
  if (rival) {
    const days = Math.round((now - rival.last) / DAY_MS);
    safe -= days <= 90 ? 50 : 15;
    safeIssues.push(
      `Posted for ${rival.name}, a ${rival.city} ${b.kind.toLowerCase()}, on ${fmtShort(rival.last)} (${DEAL_TEXT[rival.deal].toLowerCase()})`,
    );
    checks.push(`Ask whether ${first} has an exclusivity period with ${rival.name}.`);
  }
  const avoid = r.brands.find((x) => x.avoid);
  if (avoid) {
    safe -= 70;
    safeIssues.push(`Promoted ${avoid.name}, a ${avoid.category.toLowerCase()} brand`);
  }
  const unlabelled = r.brands.find((x) => x.deal === 'unlabelled');
  if (unlabelled) {
    safe -= 15;
    safeIssues.push(`A post for ${unlabelled.name} reads like an ad but has no #ad label`);
    checks.push(
      'Agree in writing that your post will carry a clear #ad or paid partnership label.',
    );
  }
  const adShare = r.stats.ads / n;
  if (adShare > 0.5) {
    safe -= 20;
    safeIssues.push(`${r.stats.ads} of ${n} recent posts are ads`);
    checks.push(`Ask for an honest, unscripted format: most of ${first}’s recent posts are ads.`);
  }
  safe = clamp(safe);
  factors.push({
    id: 'safety',
    label: 'No clashes',
    group: 'quality',
    weight: 20,
    score: safe,
    tone: tone(safe, 80, 45),
    detail: safeIssues.length
      ? safeIssues.join('. ')
      : `No rival ${b.kind.toLowerCase()}s or risky brands; ${r.stats.ads} of ${n} recent posts are ads`,
  });

  // Price against the budget.
  const value =
    r.fee.high === 0
      ? 100
      : r.fee.low <= b.budget && r.fee.high <= b.budget * 1.25
        ? 100
        : r.fee.low <= b.budget
          ? 70
          : r.fee.low <= b.budget * 1.5
            ? 40
            : 15;
  const mid = (r.fee.low + r.fee.high) / 2;
  const perViews =
    mid && r.stats.avgViews
      ? `; about ${inr(Math.round((mid / r.stats.avgViews) * 1000))} per 1,000 reel views`
      : '';
  factors.push({
    id: 'value',
    label: 'Fits your budget',
    group: 'quality',
    weight: 10,
    score: value,
    tone: tone(value, 70, 40),
    // Over budget, say so in the first sentence: risks and comparisons quote only that.
    detail:
      value === 100
        ? `${r.fee.text}. Your budget is ${inr(b.budget)} a post${perViews}`
        : `${r.fee.text}, ${value === 70 ? 'which can go above' : 'above'} your ${inr(b.budget)} budget for a post${perViews}`,
  });

  // Relevance decides the fit; quality scales it, so great engagement can't rescue the wrong
  // audience, and the right audience is held back by fake followers or risky brands.
  const part = (g: FitFactor['group']) =>
    factors.filter((f) => f.group === g).reduce((t, f) => t + f.score * f.weight, 0) / 10000;
  let score = Math.round(100 * part('relevance') * (0.55 + 0.45 * part('quality')));
  if (r.withYou?.published) score += r.withYou.onTime === r.withYou.published ? 4 : -6;
  let capped: string | undefined;
  if (avoid) {
    score = Math.min(score, 35);
    capped = `Promotes ${avoid.category.toLowerCase()}`;
  } else if (auth < 40) {
    score = Math.min(score, 40);
    capped = 'Followers may not be real';
  } else if (r.audience.local < 15) {
    score = Math.min(score, 50);
    capped = `Few followers in ${r.audience.area}`;
  }
  score = clamp(score);
  const label: FitLabel =
    score >= 75
      ? 'Strong fit'
      : score >= 60
        ? 'Good fit, with checks'
        : score >= 40
          ? 'Maybe'
          : 'Not a fit';
  const fitTone: FitTone =
    label === 'Strong fit'
      ? 'green'
      : label === 'Good fit, with checks'
        ? 'blue'
        : label === 'Maybe'
          ? 'amber'
          : 'red';

  const order = (f: FitFactor) => f.score * f.weight * (f.group === 'relevance' ? 2 : 1);
  const reasons = factors
    .filter((f) => f.tone === 'good')
    .sort((a, c) => order(c) - order(a))
    .map((f) => f.detail);
  if (r.withYou?.published && r.withYou.onTime === r.withYou.published)
    reasons.unshift(
      `Delivered on time for you before${r.withYou.reach ? ` (${compactIndian(r.withYou.reach)} reach)` : ''}`,
    );
  const risks = factors
    .filter((f) => f.tone !== 'good')
    .sort((a, c) => a.score - c.score)
    .map((f) => f.detail);

  if (r.audience.local < 25 && !avoid)
    checks.push(
      `Most of ${first}’s followers are outside ${r.audience.area}, so book only for delivery, a launch there or brand awareness.`,
    );
  if (!r.creator?.instagramConnected)
    checks.push(`Ask for a screenshot of Instagram Insights to confirm top cities and ages.`);

  // What to offer.
  let offer: string;
  const format =
    r.stats.best && r.stats.best.kind === 'reel' && r.stats.best.times >= 1.2
      ? 'a reel'
      : r.stats.best?.kind === 'carousel'
        ? 'a carousel'
        : 'a reel';
  const why =
    r.stats.best && r.stats.best.times >= 1.2
      ? ` Their ${r.stats.best.kind}s get ${r.stats.best.times.toFixed(1)}× the engagement of their weakest format.`
      : '';
  if (label === 'Not a fit')
    offer = `Skip ${first} for now${capped ? `: ${capped.toLowerCase()}` : ''}.`;
  else if (r.fee.source === 'past' && r.withYou?.published)
    offer = `Book ${first} again on similar terms: ${r.fee.text.charAt(0).toLowerCase()}${r.fee.text.slice(1)}.`;
  else if (r.fee.source === 'past')
    offer = `${r.fee.text}, ${r.fee.low <= b.budget ? 'within' : 'above'} your ${inr(b.budget)} budget.`;
  else if (barterOk && r.followers < 25000)
    offer = `Start with barter: a tasting for two and a gift hamper, for ${format} and 2 stories.${why}`;
  else if (r.fee.low > b.budget)
    offer = `${first} likely charges more than your ${inr(b.budget)} budget. Offer a story set and a tasting instead of a reel, or raise the budget for this one.`;
  else
    offer = `Offer ${inr(r.fee.low)}–${inr(Math.min(r.fee.high, b.budget))} plus a tasting kit for ${format} and 2 stories, with a creator code to count ${b.kind.toLowerCase()} visits.${why}`;

  const confidence: Fit['confidence'] = r.creator?.instagramConnected ? 'high' : 'medium';
  return {
    score,
    label,
    tone: fitTone,
    factors,
    reasons,
    risks,
    checks,
    offer,
    capped,
    confidence,
  };
}

// ── For the Guide and the screens ───────────────────────────────────────

export interface FitSummary {
  handle: string;
  name: string;
  score: number;
  label: FitLabel;
  tone: FitTone;
  reasons: string[];
  risk?: string;
  inCreators: boolean;
}

export const fitSummary = (r: CreatorReport): FitSummary => ({
  handle: r.handle,
  name: r.name,
  score: r.fit.score,
  label: r.fit.label,
  tone: r.fit.tone,
  reasons: r.fit.reasons.slice(0, 2),
  risk: r.fit.risks[0],
  inCreators: !!r.creator,
});

/** The report screen's address for a handle. */
export const reportHref = (handle: string) => `/research/${handle.replace(/^@/, '')}`;

/** What creator research shows while it works, in order. */
export function researchSteps(handle: string, brandName: string): string[] {
  return [
    `Finding ${handle} on Instagram…`,
    'Reading their recent posts…',
    'Spotting brands they’ve worked with…',
    'Checking followers, audience and growth…',
    `Comparing with ${brandName}…`,
  ];
}

/** "about 2 posts a week" */
export function postingText(perWeek: number): string {
  if (perWeek >= 1.5) return `about ${Math.round(perWeek)} posts a week`;
  if (perWeek >= 0.75) return 'about one post a week';
  return 'less than one post a week';
}

const fmtPct = (n: number) => `${n > 0 ? '+' : ''}${Math.round(n * 100)}%`;

const lower = (t: string) => t.charAt(0).toLowerCase() + t.slice(1);
const firstSentence = (t: string) => t.split('. ')[0];

/** The verdict in a few sentences, for when AI isn't available. */
export function fitSentence(r: CreatorReport): string {
  const f = r.fit;
  const parts = [`${f.label} for ${r.brandName} (${f.score}/100).`];
  if (f.label === 'Not a fit') {
    if (f.risks[0]) parts.push(`${firstSentence(f.risks[0])}.`);
  } else {
    const why = f.reasons.slice(0, 2).map(firstSentence);
    if (why.length) parts.push(`${why[0]}${why[1] ? `, and ${lower(why[1])}` : ''}.`);
    if (f.risks[0]) parts.push(`Watch: ${lower(firstSentence(f.risks[0]))}.`);
  }
  parts.push(f.offer);
  return parts.join(' ');
}

/** The report as a short chat answer, for when AI isn't available. */
export function reportText(r: CreatorReport): string {
  const f = r.fit;
  const lines = [
    `**${r.name}** (${r.handle}) · ${r.niche} · ${r.city}`,
    `${compactIndian(r.followers)} followers · ${r.stats.engagement.toFixed(1)}% engagement · reels average ${compactIndian(r.stats.avgViews)} views · ${postingText(r.stats.perWeek)}`,
    '',
    `**Fit for ${r.brandName}: ${f.score}/100 · ${f.label}**`,
    ...(f.label === 'Not a fit'
      ? [
          ...f.risks.slice(0, 3).map((x) => `- ⚠️ ${x}`),
          ...f.reasons.slice(0, 1).map((x) => `- ✅ ${x}`),
        ]
      : [
          ...f.reasons.slice(0, 3).map((x) => `- ✅ ${x}`),
          ...f.risks.slice(0, 2).map((x) => `- ⚠️ ${x}`),
        ]),
    '',
    `**Brands they’ve worked with:** ${
      r.brands.length
        ? r.brands
            .filter((b) => b.deal !== 'mention')
            .map(
              (b) =>
                `${b.name} (${b.category.toLowerCase()}, ${DEAL_TEXT[b.deal].toLowerCase()}, ${fmtShort(b.last)})`,
            )
            .join('; ')
        : 'none in their recent posts'
    }`,
  ];
  if (f.checks.length && f.label !== 'Not a fit')
    lines.push('', '**Before you book:**', ...f.checks.slice(0, 3).map((c) => `- ${c}`));
  lines.push('', `**Suggested offer:** ${f.offer}`);
  return lines.join('\n');
}

/** The report for Claude: the facts it needs to explain the verdict, in a compact form. */
export function reportForAi(r: CreatorReport): Record<string, unknown> {
  return {
    creator: `${r.name} (${r.handle}), ${r.niche}, based in ${r.city}`,
    bio: r.bio,
    inYourCreators: !!r.creator,
    followers: r.followers,
    following: r.following,
    engagementRate: `${r.stats.engagement.toFixed(1)}% (typical at this size: ${r.stats.typical}%)`,
    avgReelViews: r.stats.avgViews,
    postsPerWeek: r.stats.perWeek,
    lastPostDaysAgo: r.stats.lastPostDays,
    adsInRecentPosts: `${r.stats.ads} of ${r.posts.length}`,
    adEngagement:
      r.stats.adLift != null ? `${fmtPct(r.stats.adLift)} vs their other posts` : undefined,
    bestFormat: r.stats.best
      ? `${r.stats.best.kind} (${r.stats.best.times.toFixed(1)}× their weakest)`
      : undefined,
    followerGrowth: `${fmtPct(r.growth.total)} in six months${r.growth.spike ? `; spike of ${r.growth.spike.gained} in ${r.growth.spike.month}` : ''}`,
    audience: {
      inYourArea: `${r.audience.local}% in ${r.audience.area}`,
      topCities: r.audience.top.map(([c, v]) => `${c} ${v}%`).join(', '),
      inYourAgeGroup: `${r.audience.inAges}% aged ${r.audience.agesText}`,
      women: `${r.audience.women}%`,
      inIndia: `${r.audience.india}%`,
    },
    brandsWorkedWith: r.brands.map(
      (b) =>
        `${b.name} (${b.category}${b.city ? `, ${b.city}` : ''}): ${DEAL_TEXT[b.deal]}, last ${fmtShort(b.last)}${b.you ? ', this business' : ''}${b.rival ? ', a rival' : ''}${b.avoid ? ', a category the business avoids' : ''}`,
    ),
    recentPosts: r.posts.slice(0, 6).map((x) => `${fmtShort(x.at)} ${x.kind}: ${x.caption}`),
    commentSample: r.comments.sample,
    fee: r.fee.text,
    withThisBusiness: r.withYou,
    fit: {
      score: `${r.fit.score}/100`,
      verdict: r.fit.label,
      heldDownBecause: r.fit.capped,
      factors: r.fit.factors.map((f) => `${f.label} (${f.score}/100, ${f.group}): ${f.detail}`),
      checks: r.fit.checks,
      suggestedOffer: r.fit.offer,
    },
  };
}

/** What the business looks for, as one line. */
export function businessLine(b: BusinessProfile): string {
  return `${b.kind} · customers in ${areaLabel(b.areas)} · aged ${agesLabel(b.ages)} · ${inr(b.budget)} a post`;
}

/** Instructions and data for Claude when answering about one researched creator. */
export function researchPrompt(r: CreatorReport): string {
  return [
    `CREATOR RESEARCH (from Collavue; ${SOURCE_NOTE})`,
    `The business: ${r.brandName}, ${businessLine(r.business)}. Never next to: ${r.business.avoid.join(', ') || 'nothing set'}.`,
    JSON.stringify(reportForAi(r)),
    'Answer the question from this research. If they ask whether the creator is right for the business, start with the verdict and score, give the three strongest reasons with numbers, name the biggest risk, and end with the suggested offer. Use only figures from this research for this creator; never invent followers, brands or results. The app shows a fit card with the details under your answer, so don’t list every number. Under 170 words.',
  ].join('\n');
}

/** Instructions and data for Claude when the team is comparing creators. */
export function comparePrompt(rs: CreatorReport[]): string {
  const b = rs[0].business;
  return [
    `CREATOR RESEARCH (from Collavue; ${SOURCE_NOTE})`,
    `The business: ${rs[0].brandName}, ${businessLine(b)}. Never next to: ${b.avoid.join(', ') || 'nothing set'}.`,
    ...rs.map((r) => JSON.stringify(reportForAi(r))),
    `They are comparing ${rs.map((r) => r.name).join(' and ')}. Say which one is the better fit for the business and why: give each fit score, the main difference in numbers, the biggest risk for each, and the suggested offer for your pick. If none of them fits, say so. Use only figures from this research; never invent followers, brands or results. The app shows a fit card for each under your answer. Under 200 words.`,
  ].join('\n');
}

/** How each fit factor reads in "ahead on …". */
const AHEAD_ON: Record<string, string> = {
  audience: 'followers near you',
  age: 'customer ages',
  content: 'posts about what you sell',
  engagement: 'engagement',
  authentic: 'real followers',
  safety: 'brand safety',
  value: 'value for money',
};

/** The comparison without AI: one line per creator, the pick and why, and the offer. */
export function compareText(rs: CreatorReport[]): string {
  const sorted = [...rs].sort((a, b) => b.fit.score - a.fit.score);
  const [pick, next] = sorted;
  const brand = pick.brandName;
  const lines = [`**${rs.map((r) => firstName(r.name)).join(' vs ')} for ${brand}**`, ''];
  for (const r of sorted) {
    const f = r.fit;
    const why = f.label === 'Not a fit' ? f.risks[0] : f.reasons[0];
    const watch =
      f.label !== 'Not a fit' && f.risks[0] ? ` Watch: ${lower(firstSentence(f.risks[0]))}.` : '';
    lines.push(
      `- **${r.name}** (${r.handle}): **${f.score}/100 · ${f.label}**. ${compactIndian(r.followers)} followers, ${r.stats.engagement.toFixed(1)}% engagement.${why ? ` ${firstSentence(why)}.` : ''}${watch}`,
    );
  }
  lines.push('');
  const gaps = pick.fit.factors
    .map((f) => {
      const other = next.fit.factors.find((x) => x.id === f.id);
      return {
        f,
        other: other?.score ?? f.score,
        gain: (f.score - (other?.score ?? f.score)) * f.weight,
      };
    })
    .filter((x) => x.gain > 0)
    .sort((a, b) => b.gain - a.gain)
    .slice(0, 2)
    .map((x) => `${AHEAD_ON[x.f.id] ?? lower(x.f.label)} (${x.f.score} vs ${x.other})`);
  const p = firstName(pick.name);
  const n = firstName(next.name);
  if (pick.fit.score < 40) {
    lines.push(
      `**${sorted.length === 2 ? 'Neither' : 'None of them'} is a good fit for ${brand}.** Check a few creators whose followers are in ${pick.audience.area} instead.`,
    );
    return lines.join('\n');
  }
  const ahead = gaps.length ? `, ahead on ${gaps.join(' and ')}` : '';
  const scores =
    pick.fit.score === next.fit.score
      ? `${p} and ${n} both score ${pick.fit.score}${gaps.length ? `; ${p} is ahead on ${gaps.join(' and ')}` : ''}`
      : `${p} scores ${pick.fit.score} to ${n}’s ${next.fit.score}${ahead}`;
  if (pick.fit.score < 60) {
    lines.push(
      `**${p} is the better of the ${sorted.length === 2 ? 'two' : 'three'}, but only a maybe.** ${scores}. Check a few creators with more followers in ${pick.audience.area} before you book.`,
      '',
      `**If you go ahead with ${p}:** ${pick.fit.offer}`,
    );
    return lines.join('\n');
  }
  lines.push(
    pick.fit.score - next.fit.score < 5
      ? `**Close call.** ${scores}. Book whichever is free for your dates, or both for a bigger launch.`
      : `**Pick ${p}.** ${scores}.`,
    '',
    `**Suggested offer for ${p}:** ${pick.fit.offer}`,
  );
  return lines.join('\n');
}

/** Creators to suggest when a handle isn't found. */
/** Sample handles to try: creators not saved yet first, then those on agencies' rosters. */
export const tryHandles = (s: AppState) => {
  const saved = (h: string) => s.creators.some((c) => c.handle.toLowerCase() === h);
  return [
    ...PROFILES.filter((p) => !saved(p.handle)),
    ...PROFILES.filter((p) => saved(p.handle)),
  ].map((p) => p.handle);
};

// ── Understanding the question ──────────────────────────────────────────

/** Words that ask about a creator's fit, numbers or brands. */
const ASKS_FIT =
  /\b(fit|fits|right for|good for|good choice|suit\w*|worth|should (we|i)|vet|research|dig|look ?up|check|followers?|audience|engagement|brands?|worked with|work(s|ed)? with|collab\w* with|fake|genuine|real|stats|numbers|book|hire|reach)\b/;
/** Questions about a creator's work with this business, answered by the creator brief. */
const ASKS_STATUS =
  /\b(brief|status|update|progress|doing|draft|reply|message|deadline|kit|paid us|invoice)\b/;
/** Anything about a creator who isn't in the workspace. */
const ASKS_ABOUT = /\b(about|who is|who's|tell me|profile|any good|thoughts on|opinion)\b/;

/** "Is @delhifoodwalks right for us?", "What brands has Aanya worked with?". */
export function researchIntent(
  s: AppState,
  question: string,
): { query: string; inCreators: boolean } | null {
  const q = plain(question);
  const handle = q.match(/@([a-z0-9._]{2,30})/)?.[1]?.replace(/\.+$/, '');
  const link = q.match(/instagram\.com\/([a-z0-9._]+)/)?.[1];
  const explicit = handle ?? link;
  // A brand's handle ("tag @junestreetcafe") isn't a creator to research.
  if (explicit && (explicit === brandHandleOf(s).slice(1) || BRANDS[explicit])) return null;
  if (explicit) {
    const inCreators = s.creators.some((c) => c.handle.toLowerCase() === `@${explicit}`);
    if (inCreators && ASKS_STATUS.test(q) && !ASKS_FIT.test(q)) return null;
    return { query: `@${explicit}`, inCreators };
  }
  const creator = creatorIn(s, q);
  if (creator) {
    if (!ASKS_FIT.test(q) || ASKS_STATUS.test(q)) return null;
    return { query: creator.handle || creator.name, inCreators: true };
  }
  const profile = findProfile(s, q);
  if (profile && (ASKS_FIT.test(q) || ASKS_ABOUT.test(q) || q.trim() === profile.handle.slice(1)))
    return { query: profile.handle, inCreators: false };
  return null;
}

/**
 * Every creator the text names, in the order named: @handles, and workspace creators or sample
 * profiles by name, handle or first name.
 */
export function creatorsNamed(s: AppState, text: string): string[] {
  const q = plain(text);
  const hits: { at: number; handle: string }[] = [];
  const add = (handle: string, terms: string[]) => {
    const h = handle.toLowerCase();
    if (hits.some((x) => x.handle === h)) return;
    let at = -1;
    for (const t of terms.filter(Boolean)) {
      const m = new RegExp(`(^|[^a-z0-9._@])@?${escape(t)}(?![a-z0-9_])`).exec(q);
      if (m && (at < 0 || m.index < at)) at = m.index;
    }
    if (at >= 0) hits.push({ at, handle: h });
  };
  for (const c of s.creators)
    if (c.handle)
      add(c.handle, [plain(c.name), plain(c.handle.slice(1)), plain(firstName(c.name))]);
  for (const p of PROFILES)
    add(p.handle, [plain(p.name), p.handle.slice(1), plain(firstName(p.name))]);
  const own = brandHandleOf(s);
  for (const m of q.matchAll(/@([a-z0-9._]{2,30})/g)) {
    const h = `@${m[1].replace(/\.+$/, '')}`;
    if (h !== own && !BRANDS[h.slice(1)] && !hits.some((x) => x.handle === h))
      hits.push({ at: m.index ?? 0, handle: h });
  }
  return hits.sort((a, b) => a.at - b.at).map((x) => x.handle);
}

const COMPARES =
  /\b(compare|comparing|comparison|vs|versus|between|better|best|which|or|against)\b/;

/** "Compare Aanya and Tara", "Is @x or @y better for us?": the creators to compare, up to three. */
export function compareIntent(s: AppState, question: string): string[] | null {
  const q = plain(question);
  if (!COMPARES.test(q) || (ASKS_STATUS.test(q) && !ASKS_FIT.test(q))) return null;
  const named = creatorsNamed(s, question);
  return named.length >= 2 ? named.slice(0, 3) : null;
}
