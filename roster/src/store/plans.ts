// The two subscription plans and what each includes. Prices are illustrative and set before launch.
import type { PlanTier, Subscription } from './types';

export const PLANS: Record<
  PlanTier,
  { name: Subscription['plan']; price: number; tagline: string; features: string[] }
> = {
  studio: {
    name: 'Studio Monthly',
    price: 2499,
    tagline: 'Run influencer PR from one inbox',
    features: [
      'One inbox for WhatsApp Business and the PR mailbox',
      'Creators, campaigns and agreements',
      'Draft reviews, follow-ups and PR kit tracking',
      'Campaign spend and results report',
      'Customer loyalty: points, visits or cashback',
      'Collavue Guide: AI help on influencer marketing and the app',
    ],
  },
  pro: {
    name: 'Studio Pro',
    price: 4999,
    tagline: 'Prove which creators bring customers in',
    features: [
      'Everything in Studio Monthly',
      'Creator codes with footfall and sales per creator',
      'Creator scorecards: on-time rate, cost per engagement, visits',
      'Post results fetched from Instagram',
      'WhatsApp deadline reminders to creators',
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
}

export const PRO_FEATURES: ProFeature[] = [
  {
    key: 'codes',
    icon: 'ticket-outline',
    title: 'Creator codes and footfall',
    body: 'Each creator gets a code. Enter it when you record a bill, and the campaign report shows visits, new customers and sales from each creator.',
    where: 'Campaign report · Record a bill',
    href: '/campaign/cmp-monsoon/report',
  },
  {
    key: 'scorecard',
    icon: 'ribbon-outline',
    title: 'Creator scorecards',
    body: 'On-time rate, cost per engagement, café visits and sales for every creator, across all your campaigns. Know who to book again.',
    where: 'Creator profile',
    href: '/creator/cr-sara',
  },
  {
    key: 'instagram',
    icon: 'logo-instagram',
    title: 'Results from Instagram',
    body: 'When a creator connects Instagram, fetch reach and engagements for their post instead of typing them in.',
    where: 'Published deliverable',
    href: '/collab/col-aanya',
  },
  {
    key: 'reminders',
    icon: 'alarm-outline',
    title: 'Deadline reminders',
    body: 'Collavue reminds the creator on WhatsApp two days before the deadline and on the morning it is due.',
    where: 'Creator in a campaign',
    href: '/collab/col-kabir',
  },
  {
    key: 'assistant',
    icon: 'sparkles-outline',
    title: 'Reply assistant',
    body: 'Suggested replies that fit the message and the agreement, and a one-tap summary of any thread.',
    where: 'Any conversation',
    href: '/conversation/cv-kabir',
  },
  {
    key: 'loyalty',
    icon: 'diamond-outline',
    title: 'Loyalty Pro',
    body: 'Silver, Gold and Platinum tiers, birthday offers, win-back messages for customers who stopped coming, and Google review requests.',
    where: 'Customer loyalty',
    href: '/loyalty/pro',
  },
];

/** Planned for later phases; shown as "Coming next", not built in the demo. */
export const PRO_ROADMAP = [
  'Invite many creators at once on WhatsApp',
  'E-sign creator agreements',
  'Pay creators by UPI, with TDS worked out',
  'Branded PDF campaign reports for clients',
  'Instagram DMs in the same inbox',
  'Team roles and approvals',
  'More than one outlet per brand',
];
