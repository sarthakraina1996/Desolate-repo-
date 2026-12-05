// Ready-made designs. Each returns a design document; head office can lock parts of it
// (theme = logo and fonts, header, individual zones) so branches edit only approved fields.

const theme = (over = {}) => ({
  bg: '#FFFFFF',
  panel: '#F4F6FB',
  fg: '#14214D',
  accent: '#C8202A',
  font: 'Inter',
  brandName: '',
  logoMediaId: null,
  ...over,
});

export const FONTS = [
  { key: 'Inter', label: 'Inter (modern sans)', sample: 'Iced Latte ₹180 · आइस्ड लाटे' },
  { key: 'DejaVu Serif', label: 'Classic serif', sample: 'Iced Latte ₹180 · आइस्ड लाटे' },
  { key: 'FreeSans', label: 'Free Sans (Hindi friendly)', sample: 'Iced Latte ₹180 · आइस्ड लाटे' },
];

export const TEMPLATES = [
  {
    key: 'cafe_menu',
    name: 'Café menu',
    category: 'Food & beverage',
    description: 'Hero photo beside prices; stacks photo above prices on portrait screens.',
    locked: ['theme', 'header'],
    doc: () => ({
      layout: 'split70',
      lang: 'en',
      theme: theme({ bg: '#FFFDF8', panel: '#F7F1E8', fg: '#2B1B12', accent: '#B5462A' }),
      header: { enabled: true, title: 'Today at the café', title_hi: 'आज कैफ़े में' },
      zones: [
        { id: 'a', type: 'media', mediaId: null, fit: 'fill', focal: { x: 0.5, y: 0.5 } },
        {
          id: 'b',
          type: 'prices',
          heading: 'Coffee',
          heading_hi: 'कॉफ़ी',
          items: [
            { name: 'Cappuccino', name_hi: 'कैपुचीनो', price_paise: 16000, sku: 'CAP' },
            { name: 'Iced Latte', name_hi: 'आइस्ड लाटे', price_paise: 18000, sku: 'ICL' },
            { name: 'Cold Brew', name_hi: 'कोल्ड ब्रू', price_paise: 22000, sku: 'CBR' },
            { name: 'Masala Chai', name_hi: 'मसाला चाय', price_paise: 9000, sku: 'CHA' },
          ],
        },
      ],
      ticker: {
        enabled: true,
        text: 'Happy hours 4–6 pm · 20% off all cold coffees',
        text_hi: 'हैप्पी आवर्स 4–6 बजे · सभी कोल्ड कॉफ़ी पर 20% छूट',
      },
    }),
  },
  {
    key: 'cafe_offer',
    name: 'Café offer',
    category: 'Food & beverage',
    description: 'One product, one price. Photo beside the offer, or above it on portrait.',
    locked: ['theme'],
    doc: () => ({
      layout: 'split50',
      lang: 'en',
      theme: theme({ bg: '#0F1B3D', panel: '#0F1B3D', fg: '#FFFFFF', accent: '#F2B33D' }),
      zones: [
        { id: 'a', type: 'media', mediaId: null, fit: 'fill', focal: { x: 0.5, y: 0.45 } },
        {
          id: 'b',
          type: 'text',
          kicker: 'Today only',
          title: 'Iced Latte',
          title_hi: 'आइस्ड लाटे',
          body: 'Double shot, oat milk on request',
          price_paise: 18000,
          align: 'left',
        },
      ],
      ticker: { enabled: false, text: '' },
    }),
  },
  {
    key: 'bakery_offer',
    name: 'Bakery offer',
    category: 'Food & beverage',
    description: 'Big product photo, the offer, and a QR code to order.',
    locked: ['theme'],
    doc: () => ({
      layout: 'three',
      lang: 'en',
      theme: theme({ bg: '#FFF8EF', panel: '#FCEBD7', fg: '#3A2412', accent: '#D9480F' }),
      zones: [
        { id: 'a', type: 'media', mediaId: null, fit: 'fill', focal: { x: 0.5, y: 0.5 } },
        {
          id: 'b',
          type: 'text',
          kicker: 'Fresh from the oven',
          title: 'Butter croissant',
          title_hi: 'बटर क्रोसां',
          body: 'Buy 2, get 1 free until 11 am',
          price_paise: 9500,
        },
        { id: 'c', type: 'qr', url: 'https://example.com/order', caption: 'Scan to pre-order' },
      ],
      ticker: { enabled: false, text: '' },
    }),
  },
  {
    key: 'hotel_welcome',
    name: 'Hotel welcome board',
    category: 'Hospitality',
    description: 'Welcome guests by name with a property photo.',
    locked: ['theme', 'zone:a'],
    doc: () => ({
      layout: 'split70',
      lang: 'en',
      theme: theme({
        bg: '#FBFAF7',
        panel: '#14214D',
        fg: '#14214D',
        accent: '#B8925A',
        font: 'DejaVu Serif',
      }),
      zones: [
        { id: 'a', type: 'media', mediaId: null, fit: 'fill', focal: { x: 0.5, y: 0.5 } },
        {
          id: 'b',
          type: 'text',
          kicker: 'Welcome',
          title: 'Mr & Mrs Sharma',
          title_hi: 'श्री एवं श्रीमती शर्मा',
          body: 'We hope you enjoy your stay. Breakfast is served 7–10:30 am at Saffron.',
          inverse: true,
        },
      ],
      ticker: { enabled: false, text: '' },
    }),
  },
  {
    key: 'banquet_directions',
    name: 'Banquet directions',
    category: 'Hospitality',
    description: "Today's events with hall and direction. Can follow a banquet calendar feed.",
    locked: ['theme', 'header'],
    doc: () => ({
      layout: 'full',
      lang: 'en',
      theme: theme({ bg: '#FFFFFF', panel: '#F3F5FA', fg: '#14214D', accent: '#C8202A' }),
      header: { enabled: true, title: "Today's events", title_hi: 'आज के कार्यक्रम' },
      zones: [
        {
          id: 'a',
          type: 'schedule',
          rows: [
            {
              time: '10:00',
              title: 'Sharma–Kapoor Engagement',
              place: 'Grand Ballroom',
              direction: '→',
            },
            {
              time: '13:00',
              title: 'Infosys Leadership Offsite',
              place: 'Lotus Hall, Level 2',
              direction: '↑',
            },
            { time: '19:30', title: 'Mehra Wedding Reception', place: 'Lawn', direction: '←' },
          ],
        },
      ],
      ticker: { enabled: false, text: '' },
    }),
  },
  {
    key: 'meeting_room',
    name: 'Meeting-room schedule',
    category: 'Corporate',
    description: "A room's bookings for the day and whether it is free now.",
    locked: ['theme'],
    doc: () => ({
      layout: 'split70',
      lang: 'en',
      theme: theme(),
      zones: [
        {
          id: 'a',
          type: 'schedule',
          heading: 'Board Room · Level 5',
          rows: [
            { time: '09:30', title: 'Weekly sales review', place: 'Vikram P.' },
            { time: '12:00', title: 'Vendor call', place: 'Anjali R.' },
            { time: '15:00', title: 'Design critique', place: 'Studio team' },
          ],
        },
        {
          id: 'b',
          type: 'text',
          kicker: 'Now',
          title: 'Available',
          body: 'Next meeting at 12:00',
          inverse: true,
        },
      ],
      ticker: { enabled: false, text: '' },
    }),
  },
  {
    key: 'school_notice',
    name: 'School notice',
    category: 'Education',
    description: 'A notice with a scrolling footer of reminders.',
    locked: ['theme', 'header'],
    doc: () => ({
      layout: 'full',
      lang: 'en',
      theme: theme({ accent: '#1F7A4D' }),
      header: { enabled: true, title: 'Notice board', title_hi: 'सूचना पट्ट' },
      zones: [
        {
          id: 'a',
          type: 'text',
          kicker: 'Parent–teacher meeting',
          title: 'Saturday, 12 December',
          title_hi: 'शनिवार, 12 दिसंबर',
          body: 'Classes VI–X · 9:00 am to 1:00 pm in the main hall. Please bring the report card.',
          align: 'center',
        },
      ],
      ticker: {
        enabled: true,
        text: 'Winter uniform from Monday · Library books due Friday',
        text_hi: 'सोमवार से शीतकालीन वर्दी · लाइब्रेरी की किताबें शुक्रवार तक',
      },
    }),
  },
  {
    key: 'hospital_directory',
    name: 'Hospital directory',
    category: 'Healthcare',
    description: 'Departments by floor, with emergency information alongside.',
    locked: ['theme', 'zone:b'],
    doc: () => ({
      layout: 'split70',
      lang: 'en',
      theme: theme({ accent: '#0B7A8F' }),
      zones: [
        {
          id: 'a',
          type: 'schedule',
          heading: 'Directory',
          rows: [
            { time: 'G', title: 'Emergency & Pharmacy', place: 'Ground floor' },
            { time: '1', title: 'Radiology · Pathology', place: 'First floor' },
            { time: '2', title: 'Cardiology · Neurology', place: 'Second floor' },
            { time: '3', title: 'Paediatrics · Maternity', place: 'Third floor' },
          ],
        },
        {
          id: 'b',
          type: 'text',
          kicker: 'Emergency',
          title: '1066',
          body: 'Ambulance and emergency, 24 × 7',
          inverse: true,
        },
      ],
      ticker: { enabled: false, text: '' },
    }),
  },
  {
    key: 'mall_promo',
    name: 'Mall promotion',
    category: 'Retail',
    description: 'Full-screen campaign artwork with an offer ticker.',
    locked: ['theme'],
    doc: () => ({
      layout: 'full',
      lang: 'en',
      theme: theme({ bg: '#111111', fg: '#FFFFFF', accent: '#E8417A' }),
      zones: [{ id: 'a', type: 'media', mediaId: null, fit: 'fill', focal: { x: 0.5, y: 0.5 } }],
      ticker: {
        enabled: true,
        text: 'End of season sale · Up to 50% off on Level 1 and 2',
        text_hi: 'एंड ऑफ़ सीज़न सेल · लेवल 1 और 2 पर 50% तक छूट',
      },
    }),
  },
  {
    key: 'sponsor_loop',
    name: 'Sponsor loop',
    category: 'Advertising',
    description: 'Rotates sponsor artwork in one zone with your message alongside.',
    locked: ['theme'],
    doc: () => ({
      layout: 'split70',
      lang: 'en',
      theme: theme(),
      zones: [
        { id: 'a', type: 'playlist', items: [] },
        {
          id: 'b',
          type: 'text',
          kicker: 'Brought to you by',
          title: 'Our partners',
          body: 'Thank you for supporting the venue.',
        },
      ],
      ticker: { enabled: false, text: '' },
    }),
  },
];

export const templateByKey = (key) => TEMPLATES.find((t) => t.key === key);
