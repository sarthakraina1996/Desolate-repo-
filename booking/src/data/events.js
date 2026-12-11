// Demo events. Every artist, team and speaker is fictional. All of them are
// at the BrainADZ Arena, set up as a concert stage, a cricket ground or a
// football pitch (`mode`). priceFactor scales the area prices; hype is how
// sold out the event is.

export const GENRES = [
  { id: 'all', label: 'All', emoji: '✨' },
  { id: 'Music', label: 'Music', emoji: '🎵' },
  { id: 'Sports', label: 'Sports', emoji: '🏏' },
  { id: 'Comedy', label: 'Comedy', emoji: '😂' },
  { id: 'Arts', label: 'Arts', emoji: '🎨' },
  { id: 'Business', label: 'Business', emoji: '💼' },
];

export const EVENTS = [
  {
    id: 'neon-skies',
    title: 'Neon Skies World Tour',
    artist: 'Kavya Rao',
    genre: 'Music',
    tag: 'Pop',
    mode: 'concert',
    date: '2027-01-16T18:30:00+05:30',
    doors: '4:30 PM',
    duration: '3 hrs',
    language: 'Hindi, English',
    age: 'All ages',
    priceFactor: 1,
    hype: 1.15,
    trending: true,
    colors: ['#8b5cf6', '#ec4899'],
    emoji: '🎤',
    tagline: 'The biggest pop night of the winter.',
    description:
      'Kavya Rao brings the Neon Skies tour home to Delhi: a 30-metre LED wall, a fan pit right at the barrier, ' +
      'a 40-piece string section and two hours of the songs that soundtracked your year.',
    highlights: ['Live band', '30 m LED stage', 'Fan pit', 'Food court', 'Merch'],
  },
  {
    id: 'delhi-titans-mumbai-waves',
    title: 'Delhi Titans vs Mumbai Waves',
    artist: 'T20 Night Match',
    genre: 'Sports',
    tag: 'Cricket',
    mode: 'cricket',
    date: '2027-01-24T19:30:00+05:30',
    doors: '5:30 PM',
    duration: '3.5 hrs',
    language: 'Hindi, English commentary',
    age: 'All ages',
    priceFactor: 1,
    hype: 1.05,
    trending: true,
    colors: ['#2563eb', '#22c55e'],
    emoji: '🏏',
    tagline: 'Floodlights, sixes and a sold-out bowl.',
    description:
      'The Titans host the Waves under the floodlights in the league’s opening night. ' +
      'Fireworks at the toss, a DJ between overs and big-screen replays of every boundary.',
    highlights: ['Floodlit match', 'Fireworks', 'Big-screen replays', 'Kids zone', 'Food court'],
  },
  {
    id: 'bass-republic',
    title: 'Bass Republic Live',
    artist: 'DJ Nox & Friends',
    genre: 'Music',
    tag: 'EDM',
    mode: 'concert',
    date: '2027-02-06T17:00:00+05:30',
    doors: '3:00 PM',
    duration: '6 hrs',
    language: 'Instrumental',
    age: '18+',
    priceFactor: 1.15,
    hype: 1.0,
    trending: true,
    colors: ['#06b6d4', '#6366f1'],
    emoji: '🎧',
    tagline: 'Six hours, four headliners, one very loud arena.',
    description:
      'DJ Nox headlines a stadium-sized night of bass with three surprise guests, lasers across the bowl and ' +
      'a sound system tuned all the way to the upper tier.',
    highlights: ['4 headliners', 'Laser show', 'Fan pit', 'Bars', '18+'],
  },
  {
    id: 'laugh-riot',
    title: 'Laugh Riot: Arena Edition',
    artist: 'Zoya Malik & Friends',
    genre: 'Comedy',
    tag: 'Stand-up',
    mode: 'concert',
    date: '2027-02-14T20:00:00+05:30',
    doors: '6:30 PM',
    duration: '2.5 hrs',
    language: 'Hindi, English',
    age: '16+',
    priceFactor: 0.6,
    hype: 0.8,
    colors: ['#f59e0b', '#ef4444'],
    emoji: '😂',
    tagline: 'Fifty thousand people, one microphone.',
    description:
      'Five of the country’s funniest stand-ups take the arena stage for one night only, ' +
      'with every face on the big screens so the upper tier gets every eyebrow raise.',
    highlights: ['5 comics', 'Big screens', 'Valentine’s night', 'Bars'],
  },
  {
    id: 'capital-derby',
    title: 'Capital FC vs Northern Stars',
    artist: 'Super League Derby',
    genre: 'Sports',
    tag: 'Football',
    mode: 'football',
    date: '2027-02-27T19:00:00+05:30',
    doors: '5:00 PM',
    duration: '2 hrs',
    language: 'Hindi, English commentary',
    age: 'All ages',
    priceFactor: 0.85,
    hype: 0.9,
    trending: true,
    colors: ['#10b981', '#0ea5e9'],
    emoji: '⚽',
    tagline: 'The derby the whole city waits for.',
    description:
      'Capital FC and Northern Stars meet under the lights with the title on the line. ' +
      'Tifo displays, a pre-match show and fan zones on the plaza from 4 PM.',
    highlights: ['Derby day', 'Tifo display', 'Fan zone', 'Kids zone'],
  },
  {
    id: 'sufi-under-the-stars',
    title: 'Sufi Under the Stars',
    artist: 'The Qawwal Collective',
    genre: 'Music',
    tag: 'Sufi',
    mode: 'concert',
    date: '2027-03-06T19:00:00+05:30',
    doors: '5:30 PM',
    duration: '3.5 hrs',
    language: 'Urdu, Punjabi, Hindi',
    age: 'All ages',
    priceFactor: 0.8,
    hype: 0.7,
    colors: ['#f97316', '#be185d'],
    emoji: '🌙',
    tagline: 'A night of qawwali, poetry and 50,000 voices.',
    description:
      'Twelve singers, harmoniums and tablas fill the arena with qawwali classics and new compositions, ' +
      'with the lights low and the screens showing the lyrics in three scripts.',
    highlights: ['12 singers', 'Lyrics on screen', 'Family friendly', 'Food court'],
  },
  {
    id: 'canvas-carnival',
    title: 'Canvas Carnival',
    artist: 'Light & Art Festival',
    genre: 'Arts',
    tag: 'Festival',
    mode: 'concert',
    date: '2027-03-20T17:00:00+05:30',
    doors: '3:00 PM',
    duration: '5 hrs',
    language: 'All',
    age: 'All ages',
    priceFactor: 0.55,
    hype: 0.65,
    colors: ['#14b8a6', '#a855f7'],
    emoji: '🎨',
    tagline: 'Projection art on a stadium-sized canvas.',
    description:
      'Twenty artists turn the arena into a gallery: projection mapping on the roof, a live-painting stage, ' +
      'dance troupes on the floor and a drone show to close.',
    highlights: ['Drone show', 'Live painting', 'Projection art', 'Workshops'],
  },
  {
    id: 'future-founders',
    title: 'Future Founders Summit',
    artist: 'Startups · AI · Climate',
    genre: 'Business',
    tag: 'Summit',
    mode: 'concert',
    date: '2027-04-03T10:00:00+05:30',
    doors: '9:00 AM',
    duration: 'Full day',
    language: 'English',
    age: '16+',
    priceFactor: 0.5,
    hype: 0.55,
    colors: ['#6366f1', '#0ea5e9'],
    emoji: '🚀',
    tagline: 'One day, 40 speakers, 10,000 founders.',
    description:
      'Keynotes on the main stage, pitch battles on the floor and networking in the suites. ' +
      'Every talk is live-captioned on the arena screens.',
    highlights: ['40 speakers', 'Pitch battle', 'Networking', 'Lunch included'],
  },
  {
    id: 'bollywood-night-fever',
    title: 'Bollywood Night Fever',
    artist: 'Raag Riders',
    genre: 'Music',
    tag: 'Bollywood',
    mode: 'concert',
    date: '2027-04-17T19:00:00+05:30',
    doors: '5:00 PM',
    duration: '3.5 hrs',
    language: 'Hindi',
    age: 'All ages',
    priceFactor: 1.05,
    hype: 0.95,
    colors: ['#ec4899', '#f59e0b'],
    emoji: '💃',
    tagline: 'Forty years of filmi hits, with a 60-dancer troupe.',
    description:
      'Raag Riders and a live orchestra run through four decades of Bollywood, from the classics to last ' +
      'summer’s chartbusters. Dancing in the aisles is encouraged.',
    highlights: ['Live orchestra', '60 dancers', 'Fan pit', 'Food court'],
  },
];

export const eventById = (id) => EVENTS.find((e) => e.id === id) || null;

export const MODE_INFO = {
  concert: { label: 'Concert', emoji: '🎤', render: 'overview-concert' },
  cricket: { label: 'Cricket', emoji: '🏏', render: 'overview-cricket' },
  football: { label: 'Football', emoji: '⚽', render: 'overview-football' },
};

// The render behind an event's pictures (smaller copies in renders/sm for cards).
export const heroFor = (event, big = false) =>
  `venue/renders/${big ? '' : 'sm/'}${MODE_INFO[event.mode].render}.jpg`;

export function formatDate(iso, opts = {}) {
  return new Date(iso).toLocaleString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
    ...opts,
  });
}

export function formatTime(iso) {
  return new Date(iso).toLocaleTimeString('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  });
}

export function dayMonth(iso) {
  const d = new Date(iso);
  return {
    day: d.toLocaleString('en-IN', { day: 'numeric', timeZone: 'Asia/Kolkata' }),
    month: d.toLocaleString('en-IN', { month: 'short', timeZone: 'Asia/Kolkata' }).toUpperCase(),
  };
}
