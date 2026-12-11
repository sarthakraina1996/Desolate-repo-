import type { AvatarKey, PhotoKey } from '../lib/images';

export type Channel = 'whatsapp' | 'email';

export type Platform = 'Instagram' | 'YouTube' | 'Facebook' | 'LinkedIn';

/** Shortlisted → Contacted → Confirmed → Draft received → Changes requested or Approved → Published */
export type Stage =
  | 'shortlisted'
  | 'contacted'
  | 'confirmed'
  | 'draft_received'
  | 'changes_requested'
  | 'approved'
  | 'published';

export type DealType = 'paid' | 'barter' | 'paid_gifting';

/**
 * An influencer or talent agency the brand books creators through. The brand talks to the agency's
 * manager, never to the creators directly; each agency has a roster of creators.
 */
export interface Agency {
  id: string;
  name: string;
  /** The agency's own Instagram handle, if it has one. */
  handle?: string;
  city: string;
  /** One or two lines on who they represent. */
  about: string;
  /** Niches the roster covers, e.g. "Food", "Café culture". */
  specialities: string[];
  /** The person the brand deals with. */
  contact: { name: string; role: string; phone?: string; email?: string };
  /** Management fee the agency adds on top of creator fees, in %. */
  feePercent: number;
  /** Usual terms: payment, usage rights, barter. */
  terms: string;
  notes: string;
  createdAt: number;
}

export interface Creator {
  id: string;
  name: string;
  handle: string;
  avatar?: AvatarKey;
  city: string;
  niche: string;
  platforms: Platform[];
  phone?: string;
  email?: string;
  followers?: number;
  /** The agency that represents this creator; bookings and messages go through it. */
  agencyId?: string;
  notes: string;
  /** Studio Pro: the creator has connected Instagram, so post results can be fetched. */
  instagramConnected?: boolean;
  createdAt: number;
}

export interface Campaign {
  id: string;
  name: string;
  brief: string;
  budget: number;
  startDate: number;
  endDate: number;
  cover?: PhotoKey;
  /** A photo the manager picked from their phone; shown instead of `cover`. */
  coverUri?: string;
  createdAt: number;
}

export interface GiftKit {
  item: string;
  cost: number;
  courierCost: number;
  courier?: string;
  preparedAt?: number;
  dispatchedAt?: number;
  deliveredAt?: number;
  notes: { at: number; text: string }[];
}

export interface Draft {
  id: string;
  version: number;
  title: string;
  url: string;
  thumb?: PhotoKey;
  receivedAt: number;
  conversationId?: string;
  messageId?: string;
  status: 'pending' | 'approved' | 'changes_requested';
  feedback?: string;
  reviewedAt?: number;
}

export interface HistoryItem {
  at: number;
  text: string;
}

/** One creator inside one campaign. Fee, deliverable and deal are specific to this campaign. */
export interface Collab {
  id: string;
  campaignId: string;
  creatorId: string;
  stage: Stage;
  dealType: DealType;
  deliverable: string;
  fee: number;
  deadline: number;
  gift?: GiftKit;
  drafts: Draft[];
  publishedUrl?: string;
  publishedAt?: number;
  /** Entered by hand by the manager, or fetched from Instagram on Studio Pro; labelled either way. */
  reach?: number;
  engagements?: number;
  metricsSource?: 'manual' | 'instagram';
  metricsFetchedAt?: number;
  /** Studio Pro: the creator's discount code, used at the counter to count footfall. */
  code?: string;
  /** Studio Pro: WhatsApp reminders before the deadline. */
  reminders?: boolean;
  history: HistoryItem[];
}

/** One bill at the counter that used a creator's code (Studio Pro footfall tracking). */
export interface CodeRedemption {
  id: string;
  code: string;
  collabId: string;
  customerId?: string;
  bill: number;
  newCustomer: boolean;
  at: number;
}

export type MessageStatus = 'sending' | 'sent' | 'delivered' | 'read' | 'failed';

export interface Message {
  id: string;
  /** in = from the agency, out = reply sent on the original channel, note = private team note, event = system line */
  direction: 'in' | 'out' | 'note' | 'event';
  body: string;
  at: number;
  status?: MessageStatus;
  error?: string;
  link?: { url: string; title: string; thumb?: PhotoKey };
  from?: string;
  to?: string[];
  subject?: string;
  /** Sent by Collavue Guide's auto-replies, without a person pressing Send. */
  auto?: boolean;
}

export interface Conversation {
  id: string;
  channel: Channel;
  /** The agency this thread is with; the contact is its manager. */
  agencyId?: string;
  /** The creator on the agency's roster the thread is about. */
  creatorId?: string;
  collabId?: string;
  contact: { name: string; phone?: string; email?: string };
  subject?: string;
  messages: Message[];
  unread: boolean;
  updatedAt: number;
  /** A reply Collavue Guide drafted for the team to check and send (auto-replies in draft mode). */
  draftReply?: { text: string; rule: AutoReplyRule; at: number };
}

export interface Task {
  id: string;
  kind: 'review' | 'followup';
  title: string;
  dueAt?: number;
  private: boolean;
  conversationId?: string;
  collabId?: string;
  draftId?: string;
  messageId?: string;
  createdAt: number;
  doneAt?: number;
}

export interface ChannelAccount {
  status: 'connected' | 'disconnected';
  address: string;
  provider: string;
  connectedAt?: number;
  lastSyncAt?: number;
}

export type PlanTier = 'studio' | 'pro';

export interface Subscription {
  tier: PlanTier;
  plan: 'Studio Monthly' | 'Studio Pro';
  pricePerMonth: number;
  status: 'trial' | 'active' | 'cancelling' | 'lapsed';
  trialEndsAt?: number;
  renewsAt?: number;
  cancelEffectiveAt?: number;
  invoices: { id: string; at: number; amount: number }[];
}

export interface DemoState {
  /** Milliseconds added to the device clock so the walkthrough always starts on Wed, 9 Dec 2026. */
  clockOffset: number;
  failNextReply: boolean;
  whatsappScript: number;
  emailScript: number;
  /** The Studio Pro tour: which feature it is on (index into PRO_FEATURES), or none. */
  proTour?: number | null;
}

export interface TeamMember {
  name: string;
  email: string;
  role: string;
}

export interface Session {
  name: string;
  email: string;
  role: string;
  method: 'password' | 'google';
  signedInAt: number;
}

/** Customer loyalty, set up the way Reelo does: one program type, earning rules, reward levels. */
export type LoyaltyType = 'points' | 'visits' | 'cashback';

export interface LoyaltyReward {
  id: string;
  kind: 'free_item' | 'flat_off' | 'percent_off';
  title: string;
  /** ₹ off for flat_off, % off for percent_off. */
  value?: number;
  /** Points needed (points and visit programs). */
  cost: number;
}

export interface LoyaltyProgram {
  status: 'draft' | 'live' | 'paused';
  type: LoyaltyType;
  points: { rupeesPerPoint: number; minBill: number; expiryMonths: number; welcomeBonus: number };
  visits: { pointsPerVisit: number; minBill: number; expiryMonths: number; welcomeBonus: number };
  cashback: {
    percent: number;
    maxPerBill: number;
    minBill: number;
    expiryMonths: number;
    /** Most of one bill that wallet credit may pay, in %. */
    maxRedeemPercent: number;
    minRedeem: number;
  };
  rewards: LoyaltyReward[];
  launchedAt?: number;
  updatedAt?: number;
}

export interface LoyaltyCustomer {
  id: string;
  name: string;
  phone: string;
  joinedAt: number;
  /** Points, used by points and visit programs. */
  balance: number;
  /** Cashback wallet in ₹, used by cashback programs. Kept apart so switching type never turns points into rupees. */
  wallet: number;
  visits: number;
  totalSpend: number;
  lastVisitAt: number;
  /** Month is 0-based, as in JavaScript dates. */
  birthday?: { day: number; month: number };
}

export interface LoyaltyTxn {
  id: string;
  customerId: string;
  at: number;
  kind: 'earn' | 'redeem' | 'bonus';
  bill?: number;
  amount: number;
  unit: 'points' | 'rupees';
  note: string;
}

/** Loyalty Pro settings: tiers and the automatic WhatsApp messages. */
export interface LoyaltyPro {
  tiers: boolean;
  birthday: { on: boolean; rewardId: string };
  winback: { on: boolean; days: number; offer: string };
  review: { on: boolean; minBill: number };
}

/** A WhatsApp message sent to a group of customers (simulated in the demo). */
export interface LoyaltySend {
  id: string;
  kind: 'birthday' | 'winback' | 'review';
  title: string;
  at: number;
  customerIds: string[];
}

export interface LoyaltyState {
  program: LoyaltyProgram;
  /** Unsaved changes from the setup steps. */
  draft?: LoyaltyProgram;
  customers: LoyaltyCustomer[];
  txns: LoyaltyTxn[];
  pro: LoyaltyPro;
  sends: LoyaltySend[];
}

/** Something the team told Collavue Guide, kept for every later answer and reply. */
export interface GuideMemory {
  id: string;
  text: string;
  at: number;
  /** told: said in the Guide chat; style: about how replies should sound. */
  kind: 'told' | 'style';
}

/**
 * An answer the team taught the Guide, an AI answer they liked, what the Guide found on the web,
 * or what it worked out by studying a question on its own, reused for similar questions. Web
 * answers are reused for a few days, then looked up again.
 */
export interface LearnedAnswer {
  id: string;
  question: string;
  answer: string;
  audience: 'brand' | 'creator';
  /** studied: the Guide studied it by itself; it waits for the team to keep or discard it. */
  source: 'taught' | 'liked' | 'web' | 'studied';
  /** The pages a web or studied answer came from. */
  links?: { title: string; url: string }[];
  /** For a studied answer: where it came from (AI, the web, a guide note). */
  via?: 'ai' | 'web' | 'notes';
  at: number;
  uses: number;
}

/**
 * A question for the Guide to study by itself: one it couldn't answer, or whose answer the team
 * marked 👎.
 */
export interface StudyItem {
  id: string;
  question: string;
  at: number;
  /** Added after the first demo build, so older saved items have none (they were unanswered). */
  reason?: 'unanswered' | 'disliked';
  audience?: 'brand' | 'creator';
  /** The answer the team disliked, so the Guide doesn't give it again. */
  bad?: string;
  /** How often it has tried, and when it last did. */
  tries?: number;
  lastTry?: number;
}

/** A phrasing learned to belong to a guide note (see Route in guide.ts). */
export interface LearnedRoute {
  id: string;
  q: string;
  article: string;
  at: number;
}

/** What Collavue Guide has learned in this workspace. Kept on the device in the demo. */
export interface GuideLearning {
  memories: GuideMemory[];
  learned: LearnedAnswer[];
  /** Questions to study: ones it couldn't answer, and answers the team disliked. */
  unanswered: StudyItem[];
  asked: number;
  liked: number;
  disliked: number;
  /** Phrasings learned from 👍 on note answers and from studying. */
  routes?: LearnedRoute[];
  /** Insights from the workspace's data that the team hid. */
  hiddenInsights?: string[];
  /** Each insight's text when the team last saw it, to mark new and changed ones. */
  seenInsights?: Record<string, string>;
  /** Questions the Guide studied by itself, ever. */
  studied?: number;
  lastStudyAt?: number;
}

export type AutoReplyRule = 'draft' | 'kit' | 'enquiry' | 'tags';

/** Routine replies Collavue Guide sends (or drafts) when a creator's message arrives. */
export interface AutoReplies {
  on: boolean;
  /** send: goes out straight away; draft: waits in the composer for the team. */
  mode: 'send' | 'draft';
  rules: Record<AutoReplyRule, boolean>;
  log: {
    id: string;
    at: number;
    conversationId: string;
    rule?: AutoReplyRule;
    outcome: 'sent' | 'drafted' | 'held';
    reason?: string;
  }[];
}

/** What the business looks for in a creator, used to judge fit. */
export interface BusinessProfile {
  /** What the business is, e.g. "Café". */
  kind: string;
  /** Words for what it sells, matched against creators' posts. */
  sells: string[];
  /** Cities its customers come from. */
  areas: string[];
  /** Age bands of the customers it wants, e.g. "18-24". */
  ages: string[];
  /** Usual budget for one creator post, in ₹. */
  budget: number;
  /** Kinds of brand it won't be seen next to, e.g. "Betting". */
  avoid: string[];
}

/** A creator or agency someone checked with research, newest first. */
export interface ResearchEntry {
  /** A creator's handle, or `agency:<id>` for an agency check. */
  handle: string;
  name: string;
  score?: number;
  label?: string;
  at: number;
}

export interface AppState {
  version: number;
  workspace: { name: string; city: string; team: TeamMember[] };
  /** Who is signed in on this device; empty means the sign-in screen shows. */
  session?: Session;
  /** Small display choices remembered on this device. */
  prefs?: { conversationActions?: boolean };
  agencies: Agency[];
  creators: Creator[];
  campaigns: Campaign[];
  collabs: Collab[];
  conversations: Conversation[];
  tasks: Task[];
  channels: { whatsapp: ChannelAccount; email: ChannelAccount };
  subscription: Subscription;
  loyalty: LoyaltyState;
  codeRedemptions: CodeRedemption[];
  demo: DemoState;
  /** Added after the first demo build, so older saved data may not have them. */
  guide?: GuideLearning;
  autoReplies?: AutoReplies;
  /** What the business looks for in creators; defaults from the workspace until edited. */
  business?: BusinessProfile;
  /** Creators checked with creator research. */
  research?: ResearchEntry[];
}

export const STAGES: Stage[] = [
  'shortlisted',
  'contacted',
  'confirmed',
  'draft_received',
  'changes_requested',
  'approved',
  'published',
];

export const STAGE_LABEL: Record<Stage, string> = {
  shortlisted: 'Shortlisted',
  contacted: 'Contacted',
  confirmed: 'Confirmed',
  draft_received: 'Draft received',
  changes_requested: 'Changes requested',
  approved: 'Approved',
  published: 'Published',
};

export const DEAL_LABEL: Record<DealType, string> = {
  paid: 'Paid',
  barter: 'Barter (gift only)',
  paid_gifting: 'Paid + gifting',
};
