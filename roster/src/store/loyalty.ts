// Customer loyalty rules: what a bill earns, how balances read, and the program numbers.
import { groupIndian } from '../lib/format';
import type {
  LoyaltyCustomer,
  LoyaltyProgram,
  LoyaltyReward,
  LoyaltyState,
  LoyaltyType,
} from './types';

export const TYPE_INFO: Record<
  LoyaltyType,
  {
    title: string;
    short: string;
    description: string;
    example: string;
    icon: 'star' | 'footsteps' | 'wallet';
  }
> = {
  points: {
    title: 'Points based',
    short: 'Points on every rupee spent',
    description: 'Customers earn points in proportion to their bill. Bigger bills earn more.',
    example: 'Spend ₹450 → earn 450 points',
    icon: 'star',
  },
  visits: {
    title: 'Visit based',
    short: 'Fixed points every visit',
    description: 'Every visit earns the same points, whatever the bill. Rewards regulars.',
    example: 'Every visit → earn 100 points',
    icon: 'footsteps',
  },
  cashback: {
    title: 'Cashback',
    short: 'A share of the bill back as credit',
    description: 'A percentage of each bill goes to the customer’s wallet to spend next time.',
    example: 'Spend ₹450 → ₹22 back',
    icon: 'wallet',
  },
};

export const usesPoints = (p: LoyaltyProgram) => p.type !== 'cashback';

/** "1,250 pts" for points and visit programs, "₹125" for cashback. */
export function formatBalance(p: LoyaltyProgram, n: number): string {
  return formatAmount(usesPoints(p) ? 'points' : 'rupees', n);
}

export function formatAmount(unit: 'points' | 'rupees', n: number): string {
  return unit === 'points' ? `${groupIndian(n)} pts` : `₹${groupIndian(n)}`;
}

/** The balance that counts under the current program: points, or the cashback wallet. */
export const balanceOf = (p: LoyaltyProgram, c: LoyaltyCustomer) =>
  usesPoints(p) ? c.balance : c.wallet;

export function minBill(p: LoyaltyProgram): number {
  return p.type === 'points'
    ? p.points.minBill
    : p.type === 'visits'
      ? p.visits.minBill
      : p.cashback.minBill;
}

export function welcomeBonus(p: LoyaltyProgram): number {
  return p.type === 'points'
    ? p.points.welcomeBonus
    : p.type === 'visits'
      ? p.visits.welcomeBonus
      : 0;
}

export function expiryMonths(p: LoyaltyProgram): number {
  return p.type === 'points'
    ? p.points.expiryMonths
    : p.type === 'visits'
      ? p.visits.expiryMonths
      : p.cashback.expiryMonths;
}

/** What one bill earns under the program's rules. Bills under the minimum earn nothing. */
export function earnFor(p: LoyaltyProgram, bill: number): number {
  if (!bill || bill < minBill(p)) return 0;
  if (p.type === 'points') return Math.floor(bill / Math.max(1, p.points.rupeesPerPoint));
  if (p.type === 'visits') return p.visits.pointsPerVisit;
  return Math.min(p.cashback.maxPerBill, Math.floor((bill * p.cashback.percent) / 100));
}

/** One-line rule, e.g. "1 point for every ₹1 spent". */
export function earnRule(p: LoyaltyProgram): string {
  if (p.type === 'points') {
    const r = p.points.rupeesPerPoint;
    return `1 point for every ₹${groupIndian(r)} spent`;
  }
  if (p.type === 'visits') return `${groupIndian(p.visits.pointsPerVisit)} points every visit`;
  return `${p.cashback.percent}% of the bill back, up to ₹${groupIndian(p.cashback.maxPerBill)}`;
}

export function rewardLabel(r: LoyaltyReward): string {
  if (r.kind === 'flat_off') return `₹${groupIndian(r.value ?? 0)} off the bill`;
  if (r.kind === 'percent_off') return `${r.value ?? 0}% off the bill`;
  return r.title;
}

export const sortedRewards = (p: LoyaltyProgram) => [...p.rewards].sort((a, b) => a.cost - b.cost);

/** Most wallet credit a customer may use on a bill (cashback programs). */
export function maxCreditFor(p: LoyaltyProgram, c: LoyaltyCustomer, bill: number): number {
  if (c.wallet < p.cashback.minRedeem) return 0;
  return Math.min(c.wallet, Math.floor((bill * p.cashback.maxRedeemPercent) / 100));
}

export function nextReward(p: LoyaltyProgram, balance: number): LoyaltyReward | undefined {
  return sortedRewards(p).find((r) => r.cost > balance);
}

export function affordable(p: LoyaltyProgram, balance: number): LoyaltyReward[] {
  return usesPoints(p) ? sortedRewards(p).filter((r) => r.cost <= balance) : [];
}

export function loyaltyStats(l: LoyaltyState) {
  const p = l.program;
  const unit = usesPoints(p) ? 'points' : 'rupees';
  const issued = l.txns
    .filter((t) => t.kind !== 'redeem' && t.unit === unit)
    .reduce((s, t) => s + t.amount, 0);
  const redemptions = l.txns.filter((t) => t.kind === 'redeem').length;
  const repeat = l.customers.filter((c) => c.visits >= 2).length;
  const ready = usesPoints(p)
    ? l.customers.filter((c) => affordable(p, c.balance).length > 0).length
    : l.customers.filter((c) => c.wallet >= p.cashback.minRedeem).length;
  return {
    members: l.customers.length,
    issued,
    redemptions,
    repeatRate: l.customers.length ? Math.round((repeat / l.customers.length) * 100) : 0,
    ready,
  };
}

export function findCustomerByPhone(l: LoyaltyState, phone: string): LoyaltyCustomer | undefined {
  const digits = phone.replace(/\D/g, '').slice(-10);
  if (digits.length < 10) return undefined;
  return l.customers.find((c) => c.phone.replace(/\D/g, '').slice(-10) === digits);
}

// ── Loyalty Pro ─────────────────────────────────────────────────────────────

export interface Tier {
  id: 'silver' | 'gold' | 'platinum';
  name: string;
  /** Lifetime spend (₹) that reaches this tier. */
  min: number;
  /** Points earned are multiplied by this. */
  multiplier: number;
  perk: string;
}

export const TIERS: Tier[] = [
  { id: 'silver', name: 'Silver', min: 2000, multiplier: 1, perk: 'Birthday treat' },
  {
    id: 'gold',
    name: 'Gold',
    min: 4000,
    multiplier: 1.25,
    perk: '1.25× points and a birthday treat',
  },
  {
    id: 'platinum',
    name: 'Platinum',
    min: 7000,
    multiplier: 1.5,
    perk: '1.5× points, birthday treat and a reserved table',
  },
];

/** The highest tier a lifetime spend reaches; none below Silver. */
export function tierFor(spend: number): Tier | undefined {
  return [...TIERS].reverse().find((t) => spend >= t.min);
}

export function nextTierFor(spend: number): Tier | undefined {
  return TIERS.find((t) => spend < t.min);
}

/** Customers whose birthday falls within the next `days` days, soonest first. */
export function upcomingBirthdays(customers: LoyaltyCustomer[], now: number, days = 7) {
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  return customers
    .filter((c) => c.birthday)
    .map((c) => {
      const b = c.birthday!;
      let next = new Date(today.getFullYear(), b.month, b.day);
      if (next.getTime() < today.getTime())
        next = new Date(today.getFullYear() + 1, b.month, b.day);
      return {
        customer: c,
        at: next.getTime(),
        inDays: Math.round((next.getTime() - today.getTime()) / 86400000),
      };
    })
    .filter((x) => x.inDays <= days)
    .sort((a, b) => a.at - b.at);
}

/** Customers who have not visited for `days` days, longest away first. */
export function lapsedCustomers(customers: LoyaltyCustomer[], now: number, days: number) {
  const cutoff = now - days * 86400000;
  return customers
    .filter((c) => c.lastVisitAt < cutoff)
    .sort((a, b) => a.lastVisitAt - b.lastVisitAt);
}
