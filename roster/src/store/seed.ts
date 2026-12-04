// The client walkthrough: June Street Café running "Winter Coffee Edit" with four creators.
// Everything here is fictional. The demo clock starts on Wed, 9 Dec 2026 at 10:24 am.
import type {
  AppState,
  CodeRedemption,
  Collab,
  Conversation,
  Creator,
  LoyaltyCustomer,
  LoyaltyReward,
  LoyaltyState,
  LoyaltyTxn,
} from './types';

export const SEED_VERSION = 6;
/** The demo account shown on the sign-in screen. Any password of six or more characters works. */
export const DEMO_LOGIN = 'priya@junestreetcafe.in';

export const DEMO_START = new Date(2026, 11, 9, 10, 24).getTime();

/** A moment in December 2026 (or another month) in device local time. */
function at(day: number, h: number, m = 0, month = 11): number {
  return new Date(2026, month, day, h, m).getTime();
}

const creators: Creator[] = [
  {
    id: 'cr-aanya',
    name: 'Aanya Shah',
    handle: '@aanyaeats',
    avatar: 'aanya',
    city: 'Delhi',
    niche: 'Food',
    platforms: ['Instagram'],
    phone: '+91 98100 45213',
    email: 'aanya.shah.creates@gmail.com',
    followers: 84200,
    notes: 'Prefers WhatsApp. Shoots on weekends, so allow four days for a reel draft.',
    instagramConnected: true,
    createdAt: at(28, 11, 0, 10),
  },
  {
    id: 'cr-kabir',
    name: 'Kabir Mehta',
    handle: '@kabirwanders',
    avatar: 'kabir',
    city: 'Gurugram',
    niche: 'Lifestyle',
    platforms: ['Instagram', 'YouTube'],
    phone: '+91 98711 30876',
    email: 'kabir.mehta.media@gmail.com',
    followers: 126000,
    notes: 'Replies faster on email. Invoices go through his manager.',
    instagramConnected: true,
    createdAt: at(28, 11, 5, 10),
  },
  {
    id: 'cr-sara',
    name: 'Sara Ali',
    handle: '@saraeatsnoida',
    avatar: 'sara',
    city: 'Noida',
    niche: 'Food',
    platforms: ['Instagram'],
    phone: '+91 99580 77124',
    email: 'sara.ali.eats@gmail.com',
    followers: 52300,
    notes: 'Happy with barter for café launches. Story-first creator.',
    instagramConnected: true,
    createdAt: at(2, 10, 0, 7),
  },
  {
    id: 'cr-dev',
    name: 'Dev Khanna',
    handle: '@devcafediaries',
    avatar: 'dev',
    city: 'Delhi',
    niche: 'Café culture',
    platforms: ['Instagram', 'YouTube'],
    phone: '+91 98183 66502',
    email: 'dev.khanna.films@gmail.com',
    followers: 61800,
    notes: 'Strong YouTube Shorts numbers. Ask for raw footage rights.',
    createdAt: at(30, 12, 0, 10),
  },
  {
    id: 'cr-ishaan',
    name: 'Ishaan Verma',
    handle: '@ishaanontheroad',
    city: 'Mumbai',
    niche: 'Travel',
    platforms: ['YouTube', 'Instagram'],
    phone: '+91 98200 51439',
    email: 'ishaan.verma.travels@gmail.com',
    followers: 210000,
    notes: 'Travelling for most of December.',
    createdAt: at(1, 9, 0, 7),
  },
];

const collabs: Collab[] = [
  {
    id: 'col-aanya',
    campaignId: 'cmp-winter',
    creatorId: 'cr-aanya',
    stage: 'confirmed',
    dealType: 'paid_gifting',
    deliverable: '1 Instagram reel',
    fee: 6000,
    deadline: at(12, 18),
    code: 'AANYA10',
    gift: {
      item: 'Winter tasting kit',
      cost: 750,
      courierCost: 120,
      courier: 'Local courier',
      preparedAt: at(3, 11),
      dispatchedAt: at(4, 12),
      deliveredAt: at(6, 13, 10),
      notes: [{ at: at(6, 13, 20), text: 'Aanya confirmed on WhatsApp that the kit arrived.' }],
    },
    drafts: [],
    history: [
      { at: at(3, 16, 10), text: 'Brief shared on WhatsApp' },
      { at: at(3, 16, 40), text: 'Agreement saved · ₹6,000 · 1 Instagram reel' },
      { at: at(4, 12), text: 'Tasting kit dispatched' },
      { at: at(6, 13, 10), text: 'Tasting kit delivered' },
    ],
  },
  {
    id: 'col-kabir',
    campaignId: 'cmp-winter',
    creatorId: 'cr-kabir',
    stage: 'confirmed',
    dealType: 'paid_gifting',
    deliverable: '1 Instagram reel + 2 stories',
    fee: 7500,
    deadline: at(14, 18),
    code: 'KABIR10',
    gift: {
      item: 'Winter tasting kit',
      cost: 750,
      courierCost: 120,
      courier: 'Local courier',
      preparedAt: at(6, 11),
      dispatchedAt: at(7, 17),
      notes: [],
    },
    drafts: [],
    history: [
      { at: at(5, 15), text: 'Contacted by email' },
      { at: at(6, 10, 30), text: 'Agreement saved · ₹7,500 · 1 Instagram reel + 2 stories' },
      { at: at(7, 17), text: 'Tasting kit dispatched' },
    ],
  },
  {
    id: 'col-sara',
    campaignId: 'cmp-winter',
    creatorId: 'cr-sara',
    stage: 'confirmed',
    dealType: 'barter',
    deliverable: '3 Instagram stories',
    fee: 0,
    deadline: at(13, 20),
    code: 'SARA10',
    gift: {
      item: 'Winter tasting kit',
      cost: 750,
      courierCost: 120,
      courier: 'Local courier',
      preparedAt: at(6, 11),
      dispatchedAt: at(7, 11),
      deliveredAt: at(8, 18, 12),
      notes: [],
    },
    drafts: [],
    history: [
      { at: at(5, 12), text: 'Contacted on WhatsApp' },
      { at: at(5, 18), text: 'Agreement saved · Barter · 3 Instagram stories' },
      { at: at(7, 11), text: 'Tasting kit dispatched' },
      { at: at(8, 18, 12), text: 'Tasting kit delivered' },
    ],
  },
  {
    id: 'col-dev',
    campaignId: 'cmp-winter',
    creatorId: 'cr-dev',
    stage: 'contacted',
    dealType: 'paid',
    deliverable: '1 YouTube Short',
    fee: 4500,
    deadline: at(15, 18),
    code: 'DEV10',
    drafts: [],
    history: [
      { at: at(8, 11), text: 'Shortlisted' },
      { at: at(8, 16), text: 'Contacted on Instagram' },
    ],
  },
  {
    id: 'col-monsoon-sara',
    campaignId: 'cmp-monsoon',
    creatorId: 'cr-sara',
    stage: 'published',
    dealType: 'barter',
    deliverable: '2 Instagram stories',
    fee: 0,
    deadline: at(14, 20, 0, 7),
    code: 'SARACHAI',
    gift: {
      item: 'Chai hamper',
      cost: 600,
      courierCost: 100,
      preparedAt: at(5, 11, 0, 7),
      dispatchedAt: at(6, 11, 0, 7),
      deliveredAt: at(7, 15, 0, 7),
      notes: [],
    },
    drafts: [],
    publishedUrl: 'https://www.instagram.com/stories/saraeatsnoida/',
    publishedAt: at(14, 19, 0, 7),
    reach: 18400,
    engagements: 1320,
    metricsSource: 'manual',
    history: [{ at: at(14, 19, 0, 7), text: 'Published' }],
  },
  {
    id: 'col-monsoon-ishaan',
    campaignId: 'cmp-monsoon',
    creatorId: 'cr-ishaan',
    stage: 'published',
    dealType: 'paid',
    deliverable: '1 YouTube Short',
    fee: 5000,
    deadline: at(16, 18, 0, 7),
    code: 'ISHAAN15',
    drafts: [],
    publishedUrl: 'https://www.youtube.com/shorts/monsoonchaiweek',
    publishedAt: at(16, 12, 0, 7),
    reach: 42000,
    engagements: 3100,
    metricsSource: 'manual',
    history: [{ at: at(16, 12, 0, 7), text: 'Published' }],
  },
];

const BRAND_EMAIL = 'June Street Café PR <pr@junestreetcafe.in>';

const conversations: Conversation[] = [
  {
    id: 'cv-aanya',
    channel: 'whatsapp',
    creatorId: 'cr-aanya',
    collabId: 'col-aanya',
    contact: { name: 'Aanya Shah', phone: '+91 98100 45213' },
    unread: true,
    updatedAt: at(9, 10, 24),
    messages: [
      {
        id: 'm-a1',
        direction: 'out',
        body: 'Hi Aanya! Sharing the Winter Coffee Edit brief: one reel on our winter menu, live by 12 Dec. ₹6,000 plus a tasting kit.',
        at: at(3, 16, 10),
        status: 'read',
      },
      { id: 'm-a2', direction: 'in', body: "Sounds lovely, I'm in! 😊", at: at(3, 16, 32) },
      {
        id: 'm-a3',
        direction: 'in',
        body: 'The tasting kit arrived! The Winter Spice is gorgeous.',
        at: at(6, 13, 15),
      },
      {
        id: 'm-a4',
        direction: 'out',
        body: "So glad you like it. Can't wait to see the reel!",
        at: at(6, 13, 20),
        status: 'read',
      },
      {
        id: 'm-a5',
        direction: 'in',
        body: 'My reel draft is ready.',
        at: at(9, 10, 24),
        link: {
          url: 'https://media.collavue.demo/aanyaeats/coffee-reel-draft-1',
          title: 'Coffee reel · Draft 1',
          thumb: 'cover',
        },
      },
    ],
  },
  {
    id: 'cv-kabir',
    channel: 'email',
    creatorId: 'cr-kabir',
    collabId: 'col-kabir',
    contact: { name: 'Kabir Mehta', email: 'kabir.mehta.media@gmail.com' },
    subject: 'Winter Coffee Edit brief',
    unread: true,
    updatedAt: at(9, 9, 40),
    messages: [
      {
        id: 'm-k1',
        direction: 'out',
        subject: 'Winter Coffee Edit brief',
        from: BRAND_EMAIL,
        to: ['Kabir Mehta <kabir.mehta.media@gmail.com>'],
        body: 'Hi Kabir,\n\nThanks for confirming the Winter Coffee Edit. Your tasting kit left the café today and should reach Gurugram by Thursday.\n\nWarm regards,\nJune Street Café PR',
        at: at(7, 17, 5),
        status: 'sent',
      },
      {
        id: 'm-k2',
        direction: 'in',
        subject: 'Re: Winter Coffee Edit brief',
        from: 'Kabir Mehta <kabir.mehta.media@gmail.com>',
        to: [BRAND_EMAIL],
        body: 'Hi team,\n\nCould you share the tasting brief before Friday?\n\nThanks,\nKabir',
        at: at(9, 9, 40),
      },
    ],
  },
  {
    id: 'cv-sara',
    channel: 'whatsapp',
    creatorId: 'cr-sara',
    collabId: 'col-sara',
    contact: { name: 'Sara Ali', phone: '+91 99580 77124' },
    unread: false,
    updatedAt: at(8, 18, 12),
    messages: [
      {
        id: 'm-s1',
        direction: 'out',
        body: 'Hi Sara, your winter tasting kit is out for delivery today!',
        at: at(7, 11, 5),
        status: 'read',
      },
      { id: 'm-s2', direction: 'in', body: 'The tasting kit arrived.', at: at(8, 18, 12) },
    ],
  },
];

export function createSeed(): AppState {
  return {
    version: SEED_VERSION,
    workspace: {
      name: 'June Street Café',
      city: 'New Delhi',
      team: [
        { name: 'Priya Kapoor', email: 'priya@junestreetcafe.in', role: 'PR manager' },
        { name: 'Arjun Mehra', email: 'arjun@junestreetcafe.in', role: 'Marketing lead' },
      ],
    },
    creators: structuredCloneSafe(creators),
    campaigns: [
      {
        id: 'cmp-winter',
        name: 'Winter Coffee Edit',
        brief:
          'Introduce the winter coffee menu: Winter Spice latte, Delhi Blend cold brew and the single-origin pour-over. Show the café, the tasting kit and one honest first sip. Tag @junestreetcafe and use #WinterCoffeeEdit.',
        budget: 24000,
        startDate: at(1, 9),
        endDate: at(20, 21),
        cover: 'cover',
        createdAt: at(1, 9),
      },
      {
        id: 'cmp-monsoon',
        name: 'Monsoon Chai Week',
        brief: 'Launch the monsoon chai menu with two creators.',
        budget: 15000,
        startDate: at(4, 9, 0, 7),
        endDate: at(18, 21, 0, 7),
        cover: 'latte',
        createdAt: at(1, 9, 0, 7),
      },
    ],
    collabs: structuredCloneSafe(collabs),
    conversations: structuredCloneSafe(conversations),
    tasks: [],
    channels: {
      whatsapp: {
        status: 'connected',
        address: '+91 98765 43210',
        provider: 'WhatsApp Business Platform',
        connectedAt: at(1, 10),
        lastSyncAt: DEMO_START,
      },
      email: {
        status: 'connected',
        address: 'pr@junestreetcafe.in',
        provider: 'Google Workspace',
        connectedAt: at(1, 10, 5),
        lastSyncAt: DEMO_START,
      },
    },
    subscription: {
      tier: 'studio',
      plan: 'Studio Monthly',
      pricePerMonth: 2499,
      status: 'trial',
      trialEndsAt: at(16, 23, 59),
      invoices: [],
    },
    loyalty: seedLoyalty(),
    codeRedemptions: seedRedemptions(),
    demo: {
      clockOffset: DEMO_START - Date.now(),
      failNextReply: false,
      whatsappScript: 0,
      emailScript: 0,
    },
  };
}

/** Café bills during Monsoon Chai Week that used a creator's code (Studio Pro footfall). */
function seedRedemptions(): CodeRedemption[] {
  const runs: { code: string; collabId: string; from: number; bills: number[]; isNew: number }[] = [
    {
      code: 'SARACHAI',
      collabId: 'col-monsoon-sara',
      from: 15,
      bills: [520, 480, 610, 540, 590, 460, 560, 600, 500],
      isNew: 6,
    },
    {
      code: 'ISHAAN15',
      collabId: 'col-monsoon-ishaan',
      from: 16,
      bills: [620, 540, 580, 610, 560, 590, 520, 640, 570, 600, 550, 590, 560, 590],
      isNew: 11,
    },
  ];
  return runs.flatMap((r) =>
    r.bills.map((bill, n) => ({
      id: `cr-${r.code}-${n}`,
      code: r.code,
      collabId: r.collabId,
      bill,
      newCustomer: n < r.isNew,
      at: at(r.from + Math.floor(n / 2), 12 + (n % 7), 15, 7),
    })),
  );
}

const REWARDS: LoyaltyReward[] = [
  { id: 'rw-cookie', kind: 'free_item', title: 'Free butter cookie', cost: 1500 },
  { id: 'rw-latte', kind: 'free_item', title: 'Free Winter Spice latte', cost: 3000 },
  { id: 'rw-500', kind: 'flat_off', title: '₹500 off', value: 500, cost: 6000 },
];

/**
 * Café customers: join date, bills (₹) and any rewards they redeemed.
 * `last` is the last visit for customers who have stopped coming (win-back on Loyalty Pro).
 * Dates are [day, month] with a 0-based month.
 */
const LOYALTY_PEOPLE: {
  name: string;
  phone: string;
  joined: [number, number];
  bills: number[];
  redeemed?: { reward: string; after: number }[];
  last?: [number, number];
  birthday?: [number, number];
}[] = [
  {
    name: 'Kunal Bhatia',
    phone: '+91 98730 11294',
    joined: [2, 10],
    bills: [620, 480, 750, 560, 840, 690, 710, 940, 520, 610, 480, 560],
    redeemed: [{ reward: 'rw-latte', after: 6 }],
    birthday: [19, 5],
  },
  {
    name: 'Rohan Gupta',
    phone: '+91 98111 20456',
    joined: [4, 10],
    bills: [540, 720, 480, 650, 590, 830, 610, 700, 720],
    redeemed: [{ reward: 'rw-cookie', after: 5 }],
    birthday: [2, 2],
  },
  {
    name: 'Aditya Rao',
    phone: '+91 98186 90311',
    joined: [8, 10],
    bills: [620, 710, 580, 690, 740, 650, 720],
    birthday: [27, 11],
  },
  {
    name: 'Ishita Arora',
    phone: '+91 97170 22568',
    joined: [12, 10],
    bills: [540, 610, 560, 620, 530, 560],
    redeemed: [{ reward: 'rw-cookie', after: 4 }],
    birthday: [11, 11],
  },
  { name: 'Ananya Iyer', phone: '+91 99100 33871', joined: [20, 10], bills: [480, 590, 520, 560] },
  { name: 'Tanvi Malhotra', phone: '+91 99536 18402', joined: [25, 10], bills: [520, 600, 520] },
  {
    name: 'Meera Nair',
    phone: '+91 98990 45617',
    joined: [1, 11],
    bills: [460, 520],
    birthday: [13, 11],
  },
  { name: 'Farhan Qureshi', phone: '+91 98100 77340', joined: [7, 11], bills: [520] },
  {
    name: 'Vikram Sethi',
    phone: '+91 98102 63517',
    joined: [20, 7],
    bills: [820, 760, 910, 680, 740, 650],
    last: [3, 10],
    birthday: [8, 3],
  },
  {
    name: 'Neel Kapoor',
    phone: '+91 98715 22064',
    joined: [14, 7],
    bills: [580, 640, 720, 510],
    last: [18, 9],
  },
  {
    name: 'Simran Kaur',
    phone: '+91 99711 40385',
    joined: [2, 8],
    bills: [690, 560, 610],
    last: [24, 9],
  },
];

function seedLoyalty(): LoyaltyState {
  const customers: LoyaltyCustomer[] = [];
  const txns: LoyaltyTxn[] = [];
  LOYALTY_PEOPLE.forEach((person, i) => {
    const id = `lc-${i + 1}`;
    const joinedAt = at(person.joined[0], 13, 10 + i, person.joined[1]);
    const end = person.last ? at(person.last[0], 18, 30, person.last[1]) : at(9, 9, 15);
    let balance = 100;
    txns.push({
      id: `lt-${id}-w`,
      customerId: id,
      at: joinedAt,
      kind: 'bonus',
      amount: 100,
      unit: 'points',
      note: 'Welcome bonus',
    });
    const step = (end - joinedAt) / Math.max(1, person.bills.length - 1 || 1);
    let lastVisitAt = joinedAt;
    person.bills.forEach((bill, n) => {
      const when = person.bills.length === 1 ? joinedAt : Math.round(joinedAt + step * n);
      balance += bill;
      lastVisitAt = when;
      txns.push({
        id: `lt-${id}-b${n}`,
        customerId: id,
        at: when,
        kind: 'earn',
        bill,
        amount: bill,
        unit: 'points',
        note: `Bill ₹${bill}`,
      });
      for (const r of person.redeemed ?? []) {
        if (r.after !== n) continue;
        const reward = REWARDS.find((x) => x.id === r.reward)!;
        balance -= reward.cost;
        txns.push({
          id: `lt-${id}-r${n}`,
          customerId: id,
          at: when + 60000,
          kind: 'redeem',
          amount: reward.cost,
          unit: 'points',
          note: `Redeemed ${reward.title}`,
        });
      }
    });
    customers.push({
      id,
      name: person.name,
      phone: person.phone,
      joinedAt,
      balance,
      wallet: 0,
      visits: person.bills.length,
      totalSpend: person.bills.reduce((a, b) => a + b, 0),
      lastVisitAt,
      ...(person.birthday
        ? { birthday: { day: person.birthday[0], month: person.birthday[1] } }
        : null),
    });
  });
  return {
    program: {
      status: 'live',
      type: 'points',
      points: { rupeesPerPoint: 1, minBill: 100, expiryMonths: 12, welcomeBonus: 100 },
      visits: { pointsPerVisit: 100, minBill: 200, expiryMonths: 12, welcomeBonus: 100 },
      cashback: {
        percent: 5,
        maxPerBill: 200,
        minBill: 200,
        expiryMonths: 6,
        maxRedeemPercent: 50,
        minRedeem: 50,
      },
      rewards: REWARDS,
      launchedAt: at(1, 10, 0, 7),
      updatedAt: at(1, 10, 0, 10),
    },
    customers,
    txns: txns.sort((a, b) => b.at - a.at),
    pro: {
      tiers: true,
      birthday: { on: true, rewardId: 'rw-latte' },
      winback: { on: true, days: 30, offer: '₹100 off your next bill' },
      review: { on: false, minBill: 500 },
    },
    sends: [],
  };
}

function structuredCloneSafe<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

/** Messages the presenter can make arrive on demand from Account → Demo controls. */
export const WHATSAPP_SCRIPT: { name: string; phone: string; body: string }[] = [
  {
    name: 'Dev Khanna',
    phone: '+91 98183 66502',
    body: 'Hi! Got the brief. Can I post the Short on 14 Dec instead of the 12th? Weekend reach is better for me.',
  },
  {
    name: 'Riya Malhotra',
    phone: '+91 98113 27740',
    body: "Hi, I'm Riya from @riyasips in Delhi. Loved your winter menu. Open to a collab?",
  },
  {
    name: 'Sara Ali',
    phone: '+91 99580 77124',
    body: 'Posting my stories tomorrow evening. Any hashtag you want me to use?',
  },
];

export const EMAIL_SCRIPT: { name: string; email: string; subject: string; body: string }[] = [
  {
    name: 'Sara Ali',
    email: 'sara.ali.eats@gmail.com',
    subject: 'Story plan for Winter Coffee Edit',
    body: 'Hi team,\n\nSharing my story plan for 12 Dec: kit unboxing, first sip of the Winter Spice latte, then a café visit. Does that work?\n\nSara',
  },
  {
    name: 'Neha Arora',
    email: 'neha@delhifoodwalks.in',
    subject: 'Collaboration enquiry: Delhi Food Walks',
    body: 'Hello,\n\nI curate Delhi Food Walks and would love to feature June Street Café in our winter trail. Could we talk this week?\n\nBest,\nNeha',
  },
  {
    name: 'Kabir Mehta',
    email: 'kabir.mehta.media@gmail.com',
    subject: 'Re: Winter Coffee Edit brief',
    body: 'Got it, thank you! The kit just arrived as well.\n\nKabir',
  },
];
