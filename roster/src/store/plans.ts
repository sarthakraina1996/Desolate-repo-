// The two subscription plans and what each includes. Prices are illustrative and set before launch.
import type { PlanTier, Subscription } from './types';

export const PLANS: Record<
  PlanTier,
  { name: Subscription['plan']; price: number; tagline: string; features: string[] }
> = {
  studio: {
    name: 'Studio Monthly',
    price: 2499,
    tagline: 'Book influencer agencies from one inbox',
    features: [
      'One inbox for WhatsApp Business and the PR mailbox',
      'Agencies, their creator rosters, campaigns and agreements',
      'Draft reviews, follow-ups and PR kit tracking',
      'Campaign spend and results report',
      'Customer loyalty: points, visits or cashback',
      'Agency checks, and Collavue Guide: AI help on influencer marketing and the app',
    ],
  },
  pro: {
    name: 'Studio Pro',
    price: 4999,
    tagline: 'Prove which agencies and creators bring customers in',
    features: [
      'Everything in Studio Monthly',
      'Creator codes with footfall and sales per creator',
      'Agency and creator scorecards: on-time rate, cost per engagement, visits',
      'Post results fetched from Instagram',
      'WhatsApp deadline reminders to agencies',
      'Suggested replies and one-tap thread summaries',
      'Loyalty Pro: tiers, birthday offers, win-back, review requests',
    ],
  },
};

/** A Studio Pro feature that works in the demo, and where to try it. */
export interface ProFeature {
  key: string;
  icon:
    | 'ticket-outline'
    | 'ribbon-outline'
    | 'logo-instagram'
    | 'alarm-outline'
    | 'sparkles-outline'
    | 'diamond-outline';
  title: string;
  body: string;
  where: string;
  href: string;
  /** The Pro tour scrolls to and highlights the TourSpot with this id. */
  spot: string;
  /** What the Pro tour says on this feature's screen. */
  tip: string;
  /** The tour bar sits at the bottom, unless the feature itself is at the bottom of its screen. */
  barAtTop?: boolean;
}

export const PRO_FEATURES: ProFeature[] = [
  {
    key: 'codes',
    icon: 'ticket-outline',
    title: 'Creator codes and footfall',
    body: 'Each creator gets a code. Enter it when you record a bill, and the campaign report shows visits, new customers and sales from each creator.',
    where: 'Campaign report · Record a bill',
    href: '/campaign/cmp-monsoon/report',
    spot: 'footfall',
    tip: 'Visits, new customers and sales from each creator’s code, and what each visit cost you. Tap a creator to see their bills.',
  },
  {
    key: 'scorecard',
    icon: 'ribbon-outline',
    title: 'Agency and creator scorecards',
    body: 'On-time rate, cost per engagement, café visits and sales for every agency and creator, across all your campaigns. Know who to book again.',
    where: 'Creator profile · Agency profile',
    href: '/creator/cr-sara',
    spot: 'scorecard',
    tip: 'Sara’s record across every campaign, booked through Plate & Pixel: posts on time, cost per engagement, and café visits and sales from her code.',
  },
  {
    key: 'instagram',
    icon: 'logo-instagram',
    title: 'Results from Instagram',
    body: 'When a creator connects Instagram through their agency, fetch reach and engagements for their post instead of typing them in.',
    where: 'A published post',
    href: '/collab/col-monsoon-sara',
    spot: 'instagram',
    tip: 'Sara’s Monsoon Chai Week stories are live. Tap “Fetch from Instagram” to fill in reach and engagements.',
  },
  {
    key: 'reminders',
    icon: 'alarm-outline',
    title: 'Deadline reminders',
    body: 'Collavue reminds the agency on WhatsApp two days before a creator’s deadline and on the morning it is due.',
    where: 'A booking in a campaign',
    href: '/collab/col-kabir',
    spot: 'reminders',
    tip: 'Turn on reminders and Northbound gets a WhatsApp about Kabir two days before his deadline and on the morning it’s due.',
  },
  {
    key: 'assistant',
    icon: 'sparkles-outline',
    title: 'Reply assistant',
    body: 'Suggested replies that fit the message and the agreement, and a one-tap summary of any thread.',
    where: 'Any conversation',
    href: '/conversation/cv-kabir',
    spot: 'suggestions',
    barAtTop: true,
    tip: 'Suggested replies sit above the message box; tap one to use it. Actions › Summarise gives you the whole thread in a few lines.',
  },
  {
    key: 'loyalty',
    icon: 'diamond-outline',
    title: 'Loyalty Pro',
    body: 'Silver, Gold and Platinum tiers, birthday offers, win-back messages for customers who stopped coming, and Google review requests.',
    where: 'Customer loyalty',
    href: '/loyalty/pro',
    spot: 'tiers',
    tip: 'Customers move up tiers as they spend. Birthday offers and win-back messages go out on WhatsApp.',
  },
];

/** Planned for later phases; shown as "Coming next", not built in the demo. */
export const PRO_ROADMAP = [
  'Send one brief to several agencies at once',
  'E-sign agency agreements',
  'Pay agency invoices by UPI, with TDS worked out',
  'Branded PDF campaign reports for clients',
  'Instagram DMs in the same inbox',
  'Team roles and approvals',
  'More than one outlet per brand',
];
