// Public Instagram profiles for creator research in the demo. Everything here is fictional:
// the creators, their posts and the brands they mention.
//
// In the live app the same shape comes from BrainADZ's backend, which reads public numbers and
// recent posts with Instagram's Business Discovery API (any public creator or business account)
// and audience splits from Instagram Insights for creators who connect their account.
import type { Platform } from './types';

export type AgeBand = '13-17' | '18-24' | '25-34' | '35-44' | '45+';
export const AGE_BANDS: AgeBand[] = ['13-17', '18-24', '25-34', '35-44', '45+'];

export interface SamplePost {
  daysAgo: number;
  kind: 'reel' | 'photo' | 'carousel';
  caption: string;
  /** Engagement against the account's usual, e.g. 1.2 for a post that did 20% better. */
  x?: number;
}

export interface SampleProfile {
  handle: string;
  name: string;
  bio: string;
  city: string;
  niche: string;
  platforms: Platform[];
  email?: string;
  followers: number;
  following: number;
  postCount: number;
  avgLikes: number;
  avgComments: number;
  /** Average reel views. */
  avgViews: number;
  /** Followers at the end of each of the last six months, oldest first. */
  history: number[];
  audience: {
    /** Top cities, % of followers. */
    cities: [string, number][];
    ages: Record<AgeBand, number>;
    /** % of followers who are women. */
    women: number;
    /** % of followers in India. */
    india: number;
  };
  /** A sample of recent comments. */
  comments: string[];
  posts: SamplePost[];
}

export interface KnownBrand {
  name: string;
  category: string;
  city?: string;
}

/** Brands that appear in the sample posts, by Instagram handle (without @). */
export const BRANDS: Record<string, KnownBrand> = {
  kulhadco: { name: 'Kulhad Co.', category: 'Chai and drinks' },
  snackbox_app: { name: 'SnackBox', category: 'Food delivery' },
  urbanbrewco: { name: 'Urban Brew Co.', category: 'Packaged coffee' },
  spicetrailfoods: { name: 'Spice Trail', category: 'Packaged food' },
  greenleafbowls: { name: 'Greenleaf Bowls', category: 'Restaurant', city: 'Noida' },
  stridebands: { name: 'Stride', category: 'Fitness gear' },
  wanderstay: { name: 'WanderStay', category: 'Travel and stays' },
  glowskin_in: { name: 'Glow Skin', category: 'Beauty' },
  'threadline.in': { name: 'Threadline', category: 'Fashion' },
  cloudnine_cafe: { name: 'Cloud Nine Café', category: 'Café', city: 'Delhi' },
  beanstreet_gurgaon: { name: 'Bean Street', category: 'Café', city: 'Gurugram' },
  mocha_lane: { name: 'Mocha Lane', category: 'Desserts', city: 'Gurugram' },
  harbourroast: { name: 'Harbour Roast', category: 'Café', city: 'Mumbai' },
  cozycrumbs: { name: 'Cozy Crumbs', category: 'Bakery', city: 'Delhi' },
  'luckyspin.app': { name: 'LuckySpin', category: 'Betting' },
  whey2go: { name: 'Whey2Go', category: 'Supplements' },
  fitfuelbars: { name: 'FitFuel', category: 'Supplements' },
};

const ages = (a: number, b: number, c: number, d: number, e: number): Record<AgeBand, number> => ({
  '13-17': a,
  '18-24': b,
  '25-34': c,
  '35-44': d,
  '45+': e,
});

export const PROFILES: SampleProfile[] = [
  // ── Creators already in the June Street Café workspace ──
  {
    handle: '@aanyaeats',
    name: 'Aanya Shah',
    bio: 'Delhi food & cafés 🍜☕ New spots every week. Collabs: email',
    city: 'Delhi',
    niche: 'Food',
    platforms: ['Instagram'],
    followers: 84200,
    following: 612,
    postCount: 742,
    avgLikes: 3100,
    avgComments: 140,
    avgViews: 41000,
    history: [71800, 74100, 76900, 79300, 81900, 84200],
    audience: {
      cities: [
        ['Delhi', 38],
        ['Gurugram', 11],
        ['Noida', 9],
        ['Mumbai', 8],
        ['Bengaluru', 6],
      ],
      ages: ages(4, 36, 41, 13, 6),
      women: 62,
      india: 94,
    },
    comments: [
      'Saving this for Sunday brunch!',
      'Which branch is this? Need that latte',
      'Your reels are my weekend plan 😍',
      'Tried the pancakes after your reel, so good',
      'Nice 🔥',
    ],
    posts: [
      {
        daysAgo: 3,
        kind: 'reel',
        caption:
          'Hauz Khas has a new pancake spot and the maple butter is unreal 🥞 #delhicafes #brunchdelhi',
      },
      {
        daysAgo: 7,
        kind: 'reel',
        caption: 'Five cold coffees in Delhi under ₹250, ranked ☕ #delhifood #coldcoffee',
        x: 1.1,
      },
      {
        daysAgo: 11,
        kind: 'carousel',
        caption:
          'Winter chai trail in Old Delhi with @kulhadco 🍵 Their masala kulhad is the one. #ad',
        x: 0.8,
      },
      {
        daysAgo: 16,
        kind: 'reel',
        caption: 'Trying every dessert at a Khan Market bakery so you don’t have to 🍰',
      },
      {
        daysAgo: 22,
        kind: 'photo',
        caption: 'Sunday sourdough and a flat white. That’s the post. ☕🍞 #slowmornings',
        x: 0.8,
      },
      {
        daysAgo: 28,
        kind: 'reel',
        caption: 'Ordered a midnight feast on @snackbox_app, 30 minutes and still hot 🍜 #gifted',
        x: 0.75,
      },
      {
        daysAgo: 35,
        kind: 'reel',
        caption: 'Best momos in Lajpat Nagar? I tried 6 stalls 🥟 #delhistreetfood',
        x: 1.3,
      },
      {
        daysAgo: 41,
        kind: 'carousel',
        caption: 'Diwali mithai box guide: where to order in Delhi ✨',
        x: 1.1,
      },
      {
        daysAgo: 49,
        kind: 'reel',
        caption:
          'Matcha vs coffee: a week of switching, honest review 🍵☕ in collaboration with @urbanbrewco #collab',
        x: 0.85,
      },
      { daysAgo: 56, kind: 'photo', caption: 'Café hopping in Mehrauli, part 2 ☕ #delhicafes' },
    ],
  },
  {
    handle: '@kabirwanders',
    name: 'Kabir Mehta',
    bio: 'Lifestyle, travel and fitness from Gurugram ✈️💪 Manager: email',
    city: 'Gurugram',
    niche: 'Lifestyle',
    platforms: ['Instagram', 'YouTube'],
    followers: 126000,
    following: 980,
    postCount: 1210,
    avgLikes: 2100,
    avgComments: 60,
    avgViews: 38000,
    history: [118000, 119500, 121200, 122600, 124300, 126000],
    audience: {
      cities: [
        ['Mumbai', 22],
        ['Gurugram', 17],
        ['Bengaluru', 14],
        ['Delhi', 12],
        ['Noida', 5],
      ],
      ages: ages(3, 28, 46, 18, 5),
      women: 41,
      india: 88,
    },
    comments: [
      'Where is this?',
      'Bro the gear 🔥',
      'Nice',
      'Need this watch',
      'Goa plans sorted, thanks',
    ],
    posts: [
      {
        daysAgo: 2,
        kind: 'reel',
        caption:
          'Morning run, then the best filter coffee in Cyber Hub ☕ wearing @stridebands #ad #morningroutine',
        x: 0.8,
      },
      {
        daysAgo: 6,
        kind: 'carousel',
        caption: '48 hours in Udaipur with @wanderstay 🏰 #ad #travel',
        x: 0.85,
      },
      {
        daysAgo: 10,
        kind: 'reel',
        caption: 'My 5-step skincare for Delhi winters ft. @glowskin_in #ad',
        x: 0.7,
      },
      {
        daysAgo: 15,
        kind: 'photo',
        caption: 'Weekend brunch at a Golf Course Road café 🥞 #gurgaonfood',
      },
      {
        daysAgo: 20,
        kind: 'reel',
        caption: 'Trying the viral cold brew from @urbanbrewco #paidpartnership',
        x: 0.75,
      },
      { daysAgo: 26, kind: 'reel', caption: 'Gym, work, repeat: a day in my life 💪', x: 1.1 },
      {
        daysAgo: 33,
        kind: 'carousel',
        caption: 'Himachal road trip packing list 🎒 #ad @wanderstay',
        x: 0.8,
      },
      {
        daysAgo: 40,
        kind: 'reel',
        caption: 'Rating Gurugram’s new rooftop cafés ☕🌇 #gurgaoncafes',
        x: 1.4,
      },
      {
        daysAgo: 47,
        kind: 'photo',
        caption: 'Office fits for winter ft. @threadline.in #ad',
        x: 0.7,
      },
      { daysAgo: 55, kind: 'reel', caption: 'Mumbai monsoon walk 🌧️ #mumbai', x: 1.2 },
    ],
  },
  {
    handle: '@saraeatsnoida',
    name: 'Sara Ali',
    bio: 'Noida food, honestly reviewed 🍲 Stories every day',
    city: 'Noida',
    niche: 'Food',
    platforms: ['Instagram'],
    followers: 52300,
    following: 430,
    postCount: 610,
    avgLikes: 2500,
    avgComments: 210,
    avgViews: 24000,
    history: [47200, 48100, 49300, 50200, 51400, 52300],
    audience: {
      cities: [
        ['Noida', 34],
        ['Delhi', 15],
        ['Ghaziabad', 8],
        ['Lucknow', 6],
        ['Gurugram', 4],
      ],
      ages: ages(7, 44, 35, 10, 4),
      women: 58,
      india: 97,
    },
    comments: [
      'Sara your stories are why I found this place',
      'Going this weekend!',
      'Is it veg friendly?',
      'Love the honest reviews 💛',
      'Which sector is this?',
    ],
    posts: [
      {
        daysAgo: 4,
        kind: 'reel',
        caption: 'Sector 18’s new bubble tea place: worth the hype? 🧋 #noidafood',
      },
      {
        daysAgo: 9,
        kind: 'reel',
        caption: 'Butter chicken showdown: 4 Noida spots ⭐ #noidafoodie',
        x: 1.3,
      },
      {
        daysAgo: 14,
        kind: 'carousel',
        caption:
          'Gifted hamper from @spicetrailfoods, their pickles are going in everything 🌶️ #gifted',
        x: 0.8,
      },
      {
        daysAgo: 21,
        kind: 'photo',
        caption: 'Coffee and journaling at my favourite corner café ☕ #slowliving',
      },
      {
        daysAgo: 29,
        kind: 'reel',
        caption: 'Healthy lunch bowls that don’t taste healthy 🥗 with @greenleafbowls #collab',
        x: 0.85,
      },
      { daysAgo: 38, kind: 'reel', caption: 'Rainy day chai spots in Noida ☔🍵 #chai' },
      {
        daysAgo: 52,
        kind: 'carousel',
        caption: 'My café bucket list for December ☕🎄 #noidacafes',
        x: 1.1,
      },
      {
        daysAgo: 148,
        kind: 'reel',
        caption:
          'Monsoon Chai Week at @junestreetcafe ☕🌧️ the cardamom chai is everything #ad #MonsoonChaiWeek',
        x: 1.1,
      },
    ],
  },
  {
    handle: '@devcafediaries',
    name: 'Dev Khanna',
    bio: 'Coffee nerd. Cafés, roasters and brew guides ☕ YouTube: Dev Café Diaries',
    city: 'Delhi',
    niche: 'Café culture',
    platforms: ['Instagram', 'YouTube'],
    followers: 61800,
    following: 520,
    postCount: 455,
    avgLikes: 1850,
    avgComments: 95,
    avgViews: 30000,
    history: [52000, 54100, 56300, 58200, 60100, 61800],
    audience: {
      cities: [
        ['Delhi', 30],
        ['Mumbai', 12],
        ['Gurugram', 10],
        ['Bengaluru', 10],
        ['Noida', 8],
      ],
      ages: ages(4, 38, 42, 12, 4),
      women: 47,
      india: 91,
    },
    comments: [
      'What grinder do you use?',
      'Need a list of Delhi roasters',
      'This pour-over 😍',
      'Where is this café?',
      'Great edit',
    ],
    posts: [
      {
        daysAgo: 5,
        kind: 'reel',
        caption: 'Pour-over at home vs a café: can you taste the difference? ☕ #specialtycoffee',
      },
      {
        daysAgo: 12,
        kind: 'reel',
        caption: 'Delhi’s 5 best espresso bars, ranked by a barista friend ☕ #delhicafes',
        x: 1.2,
      },
      {
        daysAgo: 19,
        kind: 'carousel',
        caption: 'Winter menu at @cloudnine_cafe in Hauz Khas, the hazelnut latte wins 🌰☕ #ad',
        x: 0.85,
      },
      { daysAgo: 27, kind: 'reel', caption: 'How to steam milk like a pro 🥛 #latteart' },
      {
        daysAgo: 34,
        kind: 'photo',
        caption: 'Café corners I love in Shahpur Jat ☕📚 #cafeculture',
        x: 0.9,
      },
      {
        daysAgo: 44,
        kind: 'reel',
        caption: 'Cold brew at home in 3 steps, beans from @urbanbrewco #collab',
        x: 0.85,
      },
      {
        daysAgo: 58,
        kind: 'reel',
        caption: 'Bean to cup: visiting a coffee farm in Chikmagalur ☕🌱',
        x: 1.3,
      },
      {
        daysAgo: 70,
        kind: 'carousel',
        caption: '@beanstreet_gurgaon’s new single-origin is bright and fruity ☕ #gifted',
        x: 0.9,
      },
    ],
  },
  {
    handle: '@ishaanontheroad',
    name: 'Ishaan Verma',
    bio: 'Slow travel across India 🏔️ Budget trips, train journeys, long reels',
    city: 'Mumbai',
    niche: 'Travel',
    platforms: ['YouTube', 'Instagram'],
    followers: 210000,
    following: 1100,
    postCount: 1630,
    avgLikes: 2700,
    avgComments: 90,
    avgViews: 65000,
    history: [196000, 199000, 202500, 205000, 207600, 210000],
    audience: {
      cities: [
        ['Mumbai', 28],
        ['Bengaluru', 11],
        ['Pune', 9],
        ['Delhi', 7],
        ['Gurugram', 2],
      ],
      ages: ages(3, 30, 44, 17, 6),
      women: 39,
      india: 81,
    },
    comments: [
      'Bucket list!',
      'How much did the trip cost?',
      'Drone shots 🔥',
      'Which camera?',
      'Take me with you',
    ],
    posts: [
      {
        daysAgo: 3,
        kind: 'reel',
        caption: 'Spiti in December: minus 20 and worth it ❄️ #spiti',
        x: 1.2,
      },
      {
        daysAgo: 8,
        kind: 'reel',
        caption: 'Packing for 30 days with one bag ft. @wanderstay #ad',
        x: 0.8,
      },
      { daysAgo: 13, kind: 'carousel', caption: 'Hampi sunrise from Matanga Hill 🌄 #hampi' },
      {
        daysAgo: 19,
        kind: 'reel',
        caption: 'Kerala backwaters on a ₹2,000 budget 🛶 #budgettravel',
        x: 1.1,
      },
      {
        daysAgo: 25,
        kind: 'photo',
        caption: 'Mumbai’s oldest Irani café, still the best bun maska ☕ #mumbai',
        x: 0.9,
      },
      {
        daysAgo: 32,
        kind: 'reel',
        caption: 'Night train to Goa: what I eat on the way 🍛 #trainfood',
      },
      { daysAgo: 40, kind: 'carousel', caption: 'Ladakh road trip, part 3 🏔️ #ladakh' },
    ],
  },

  // ── Creators the team hasn't worked with yet ──
  {
    handle: '@delhifoodwalks',
    name: 'Meher Bedi',
    bio: 'Food walks across Delhi every weekend 🚶‍♀️🍢 Cafés, chai, street food. Collabs: email',
    city: 'Delhi',
    niche: 'Food',
    platforms: ['Instagram'],
    email: 'meher.foodwalks@gmail.com',
    followers: 38500,
    following: 390,
    postCount: 520,
    avgLikes: 2300,
    avgComments: 130,
    avgViews: 31000,
    history: [31200, 32600, 34000, 35500, 37000, 38500],
    audience: {
      cities: [
        ['Delhi', 49],
        ['Gurugram', 12],
        ['Noida', 10],
        ['Mumbai', 5],
        ['Faridabad', 3],
      ],
      ages: ages(3, 34, 43, 14, 6),
      women: 55,
      india: 96,
    },
    comments: [
      'Joining your next walk!',
      'That kulfi place is a legend',
      'Finally someone who covers Chandni Chowk properly',
      'Which day is the café walk?',
      'Saved 📌',
    ],
    posts: [
      {
        daysAgo: 2,
        kind: 'reel',
        caption: 'A café crawl in Amar Colony: 4 stops, 1 afternoon ☕🥐 #delhicafes',
        x: 1.2,
      },
      {
        daysAgo: 6,
        kind: 'reel',
        caption: 'Chandni Chowk breakfast walk at 7 am 🥘 #delhistreetfood',
        x: 1.3,
      },
      {
        daysAgo: 11,
        kind: 'carousel',
        caption: 'Best hot chocolate in Delhi this winter ☕🍫 #delhiwinter',
      },
      {
        daysAgo: 17,
        kind: 'reel',
        caption: 'Kulhad chai, three ways, with @kulhadco #ad',
        x: 0.85,
      },
      {
        daysAgo: 24,
        kind: 'reel',
        caption:
          'Hidden bakery in Defence Colony: the croissant is flaky perfection 🥐 #delhibakery',
      },
      {
        daysAgo: 31,
        kind: 'photo',
        caption: 'Brunch with the food walk crew 🥞 #brunchdelhi',
        x: 0.8,
      },
      { daysAgo: 39, kind: 'reel', caption: 'Majnu ka Tilla laphing trail 🌶️ #delhifood' },
      {
        daysAgo: 46,
        kind: 'carousel',
        caption: 'A coffee lover’s guide to Delhi roasters ☕ #specialtycoffee',
        x: 1.1,
      },
    ],
  },
  {
    handle: '@brunchwithtara',
    name: 'Tara Sethi',
    bio: 'Gurugram & Delhi brunch spots, rated honestly 🥞☕ Barter and paid collabs: DM',
    city: 'Gurugram',
    niche: 'Café & brunch',
    platforms: ['Instagram'],
    email: 'tara.brunches@gmail.com',
    followers: 22100,
    following: 610,
    postCount: 340,
    avgLikes: 1580,
    avgComments: 140,
    avgViews: 14500,
    history: [17900, 18600, 19400, 20300, 21200, 22100],
    audience: {
      cities: [
        ['Gurugram', 38],
        ['Delhi', 20],
        ['Noida', 6],
        ['Bengaluru', 6],
        ['Faridabad', 2],
      ],
      ages: ages(2, 31, 48, 13, 6),
      women: 71,
      india: 95,
    },
    comments: [
      'Adding to my weekend list',
      'Those pancakes 😍',
      'Is it pet friendly?',
      'Your café guides are the best',
      'Booking for Sunday!',
    ],
    posts: [
      {
        daysAgo: 3,
        kind: 'reel',
        caption: 'Gurugram’s fluffiest pancakes? 5 cafés tested 🥞 #gurgaonbrunch',
        x: 1.2,
      },
      {
        daysAgo: 8,
        kind: 'photo',
        caption: 'Flat white and a window seat. Sector 29 ☕ #gurgaoncafes',
        x: 0.8,
      },
      {
        daysAgo: 13,
        kind: 'reel',
        caption: 'A Sunday brunch under ₹800 for two 🍳 #brunchonabudget',
        x: 1.1,
      },
      {
        daysAgo: 18,
        kind: 'carousel',
        caption: 'Christmas menus I’m excited about 🎄☕ #delhicafes',
      },
      {
        daysAgo: 24,
        kind: 'reel',
        caption: 'Tried the new menu at @mocha_lane, the tiramisu latte is 🔥 #gifted',
        x: 0.9,
      },
      {
        daysAgo: 30,
        kind: 'reel',
        caption: 'Pet-friendly cafés in Gurugram 🐶☕ #petfriendly',
        x: 1.3,
      },
      { daysAgo: 37, kind: 'photo', caption: 'Avocado toast, ranked 🥑 #brunch', x: 0.85 },
      {
        daysAgo: 45,
        kind: 'reel',
        caption: 'French toast at Galleria Market’s newest spot 🍞 #gurgaonfood',
      },
    ],
  },
  {
    handle: '@noidanibbles',
    name: 'Kriti Jain',
    bio: 'Noida food finds under ₹500 😋 Collabs open (barter ok)',
    city: 'Noida',
    niche: 'Food',
    platforms: ['Instagram'],
    email: 'kriti.nibbles@gmail.com',
    followers: 8900,
    following: 350,
    postCount: 290,
    avgLikes: 780,
    avgComments: 64,
    avgViews: 9800,
    history: [6200, 6700, 7300, 7800, 8400, 8900],
    audience: {
      cities: [
        ['Noida', 41],
        ['Delhi', 18],
        ['Ghaziabad', 9],
        ['Gurugram', 3],
        ['Lucknow', 3],
      ],
      ages: ages(6, 52, 33, 7, 2),
      women: 64,
      india: 98,
    },
    comments: [
      'Going tomorrow!',
      'Your reels are so honest',
      'Sector 104 has a new café too',
      'Pls review the waffle place',
      'Yum 😋',
    ],
    posts: [
      {
        daysAgo: 2,
        kind: 'reel',
        caption: 'Noida’s best ₹199 coffee? Tried 4 ☕ #noidacafes',
        x: 1.2,
      },
      { daysAgo: 6, kind: 'reel', caption: 'Waffles in Sector 104 🧇 #noidafood' },
      { daysAgo: 11, kind: 'photo', caption: 'Chai and maggi weather ☕ #winter', x: 0.8 },
      {
        daysAgo: 16,
        kind: 'reel',
        caption: 'Student-budget café date ideas ☕💸 #noidafoodie',
        x: 1.3,
      },
      {
        daysAgo: 22,
        kind: 'carousel',
        caption: 'Gifted by @cozycrumbs, the brownies are fudgy perfection 🍫 #gifted',
        x: 0.9,
      },
      { daysAgo: 29, kind: 'reel', caption: 'Momos tier list, Noida edition 🥟' },
      { daysAgo: 35, kind: 'reel', caption: 'Hot chocolate crawl ☕🍫 #noidacafes' },
      { daysAgo: 43, kind: 'photo', caption: 'Brunch for ₹400? Yes ✅ #brunch', x: 0.85 },
    ],
  },
  {
    handle: '@thebrewbro',
    name: 'Rohan Kapoor',
    bio: 'Coffee | Lifestyle | Delhi ☕ DM for paid promotions 💸',
    city: 'Delhi',
    niche: 'Coffee',
    platforms: ['Instagram'],
    followers: 145000,
    following: 7400,
    postCount: 260,
    avgLikes: 820,
    avgComments: 45,
    avgViews: 6200,
    history: [52000, 56000, 104000, 128000, 139000, 145000],
    audience: {
      cities: [
        ['Delhi', 14],
        ['Jakarta', 9],
        ['Cairo', 7],
        ['Mumbai', 6],
        ['Gurugram', 3],
      ],
      ages: ages(12, 52, 28, 6, 2),
      women: 33,
      india: 52,
    },
    comments: ['Nice 🔥', 'Awesome pic', '👍👍', 'Great post bro', 'Wow', '😍😍😍'],
    posts: [
      {
        daysAgo: 4,
        kind: 'reel',
        caption: 'Morning coffee vibes ☕ #coffee #coffeelover #instagood',
      },
      { daysAgo: 9, kind: 'photo', caption: 'Latte art attempt #7 ☕ #latteart #explore' },
      {
        daysAgo: 15,
        kind: 'reel',
        caption: 'Win big this weekend 🎰 Play on @luckyspin.app, link in bio #ad',
        x: 0.6,
      },
      { daysAgo: 21, kind: 'photo', caption: 'Café day ☕ #delhicafes #instadaily' },
      {
        daysAgo: 28,
        kind: 'reel',
        caption: 'This protein coffee from @whey2go hits different 💪☕ link in bio',
        x: 0.7,
      },
      { daysAgo: 36, kind: 'photo', caption: 'Coffee and sunsets 🌅 #vibes' },
      {
        daysAgo: 44,
        kind: 'reel',
        caption: 'Use code BREWBRO for 50% off at @luckyspin.app 🎰 #sponsored',
        x: 0.6,
      },
      { daysAgo: 53, kind: 'photo', caption: 'Espresso yourself ☕ #coffeequotes' },
    ],
  },
  {
    handle: '@mumbaicoffeeclub',
    name: 'Neil D’Souza',
    bio: 'Mumbai’s coffee community ☕ Cafés, roasters, brew guides, monthly meetups',
    city: 'Mumbai',
    niche: 'Coffee',
    platforms: ['Instagram'],
    email: 'neil.coffeeclub@gmail.com',
    followers: 44000,
    following: 410,
    postCount: 390,
    avgLikes: 2050,
    avgComments: 120,
    avgViews: 26000,
    history: [37800, 39000, 40300, 41500, 42800, 44000],
    audience: {
      cities: [
        ['Mumbai', 46],
        ['Pune', 11],
        ['Thane', 7],
        ['Delhi', 5],
        ['Bengaluru', 4],
      ],
      ages: ages(2, 33, 47, 13, 5),
      women: 49,
      india: 95,
    },
    comments: [
      'Bandra has the best roasters',
      'Need that V60',
      'Coffee meetup when?',
      'Which beans are these?',
      'Love this page ☕',
    ],
    posts: [
      {
        daysAgo: 3,
        kind: 'reel',
        caption: 'Bandra’s new micro-roastery, first sip ☕ #mumbaicafes',
        x: 1.1,
      },
      { daysAgo: 9, kind: 'carousel', caption: 'Ranking Mumbai’s cold brews ☕🧊 #coldbrew' },
      {
        daysAgo: 15,
        kind: 'reel',
        caption: 'A latte art throwdown at @harbourroast #collab',
        x: 0.9,
      },
      { daysAgo: 22, kind: 'reel', caption: 'Brew guide: AeroPress for beginners ☕ #aeropress' },
      {
        daysAgo: 30,
        kind: 'photo',
        caption: 'Sunday coffee meetup, 40 of us ☕ #coffeecommunity',
        x: 1.2,
      },
      {
        daysAgo: 38,
        kind: 'reel',
        caption: 'Bombay breakfast: bun maska and cutting chai 🍞☕ #mumbaifood',
      },
      {
        daysAgo: 47,
        kind: 'carousel',
        caption: 'Beans from @urbanbrewco, tasted three ways #gifted',
        x: 0.85,
      },
      { daysAgo: 56, kind: 'reel', caption: 'Colaba café trail ☕ #mumbaicafes' },
    ],
  },
  {
    handle: '@fitwithriya',
    name: 'Riya Malhotra',
    bio: 'Strength training & high-protein meals 💪 Mumbai',
    city: 'Mumbai',
    niche: 'Fitness',
    platforms: ['Instagram', 'YouTube'],
    email: 'riya.fit.collabs@gmail.com',
    followers: 98000,
    following: 540,
    postCount: 880,
    avgLikes: 3900,
    avgComments: 160,
    avgViews: 52000,
    history: [86000, 88300, 90700, 93100, 95600, 98000],
    audience: {
      cities: [
        ['Mumbai', 31],
        ['Pune', 10],
        ['Bengaluru', 9],
        ['Delhi', 6],
        ['Gurugram', 2],
      ],
      ages: ages(4, 40, 39, 13, 4),
      women: 76,
      india: 93,
    },
    comments: [
      'Doing this workout tomorrow',
      'Your form tips helped my back',
      'Meal prep goals',
      'What protein do you use?',
      'Motivation 💪',
    ],
    posts: [
      {
        daysAgo: 2,
        kind: 'reel',
        caption: '20-minute home strength workout, no equipment 💪 #homeworkout',
        x: 1.1,
      },
      { daysAgo: 7, kind: 'reel', caption: 'High-protein breakfast bowl, no sugar 🥣 #mealprep' },
      { daysAgo: 12, kind: 'carousel', caption: 'My supplement stack ft. @whey2go #ad', x: 0.8 },
      {
        daysAgo: 18,
        kind: 'reel',
        caption: 'Why I quit sugary coffee drinks, and what I drink now #nosugar',
        x: 1.2,
      },
      {
        daysAgo: 25,
        kind: 'reel',
        caption: 'Protein bars ranked, with @fitfuelbars #paidpartnership',
        x: 0.8,
      },
      { daysAgo: 33, kind: 'photo', caption: 'Leg day ✅ #fitness', x: 0.9 },
      {
        daysAgo: 41,
        kind: 'reel',
        caption: 'Mumbai’s best salad places for a cut 🥗 #healthyeating',
      },
      { daysAgo: 50, kind: 'reel', caption: 'Marathon training, week 6 🏃‍♀️ #running' },
    ],
  },
];

/** New creators to try in the demo, best first. */
export const TRY_HANDLES = [
  '@delhifoodwalks',
  '@brunchwithtara',
  '@noidanibbles',
  '@mumbaicoffeeclub',
  '@fitwithriya',
  '@thebrewbro',
];
