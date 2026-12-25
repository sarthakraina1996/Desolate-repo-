// Product facts, from the BrainADZ Live booklet and brainadzlive.com.
const android = [
  ['Processor', 'Quad-core 64-bit ARM Cortex-A55, up to 1.9 GHz'],
  ['Memory', '1, 2, 4 or 8 GB RAM'],
  ['System', 'Android 9 or 11'],
  ['Connects by', 'Wi-Fi, Bluetooth, 2 × USB'],
  ['Power', '210–240 V'],
];
const lcd = [
  ['Picture', 'Full HD, 1080 × 1920'],
  ['Brightness', '300 cd/m²'],
  ['Contrast', '2500:1'],
  ['Viewing angle', '178° / 178°'],
];
export const PRODUCTS = [
  {
    id: 'floor', name: 'Floor standee', model: 'BLFM', full: 'Vertical Floor Mount Digital Kiosk',
    say: 'The one people walk up to. A slim, free-standing screen for lobbies, malls and showrooms, as a plain display or a touch kiosk.',
    sizes: [32, 43, 55, 65], size: 43, touch: [true, false], finishes: ['silver', 'black', 'white'], app: 'kiosk', feed: 'water',
    specs: [['Touch', 'IR (infrared) touch, on the touch model'], ...lcd, ...android, ['Storage', '8 to 128 GB'], ['Warranty', '1 year, carry-in']],
  },
  {
    id: 'order', name: 'Self-ordering kiosk', model: null, full: 'Self Ordering Kiosk',
    say: 'Guests order, pay and take a token on their own. Printer, QR scanner and card machine are built in.',
    sizes: [21.5, 32], size: 32, touch: [true], finishes: ['white', 'black'], mounts: ['floor', 'wall'], app: 'order',
    specs: [['Touch', 'PCAP touch screen'], ['Body', 'Mild steel frame'], ['Payment', 'QR code or card'], ['Bill', 'Printed receipt'], ['Mounting', 'Floor or wall'], ['Used by', 'Quick-service restaurants, retail, ticketing']],
  },
  {
    id: 'board', name: 'Digital board', model: 'BLDB', full: 'Digital Teaching & Conference Board (IFPD)',
    say: 'A 4K touch board that replaces the whiteboard and the projector, in meeting rooms and in classrooms.',
    sizes: [65, 75, 86], size: 75, touch: [true], app: 'board', uses: ['office', 'class'], wide: true,
    specs: [['Picture', '4K, 3840 × 2160'], ['Brightness', '450 cd/m²'], ['Contrast', '1200:1'], ['Glass', '3.2 mm toughened'], ['Processor', 'Octa-core RK3576'], ['Memory', '8 or 16 GB RAM, 128 or 256 GB storage'], ['Whiteboard app', 'Bright Board by BrainADZ Live'], ['System', 'Android 14 or 16, Google EDLA certified with the Play Store'], ['Camera', '48 MP, auto-focus, 4K'], ['Login', 'Sign in with an NFC card'], ['Ports', 'HDMI, USB 3.0, USB 2.0, USB-C, Touch-USB, LAN, mic in, audio out'], ['Warranty', '3 years, carry-in']],
  },
  {
    id: 'dmodel', name: 'D-model kiosk', model: null, full: 'D-Model Floor Mount Digital Kiosk',
    say: 'A tilted touch table that shows visitors where to go: turn-by-turn directions, lit paths and hand-off to their phone.',
    sizes: [22, 32, 43, 55], size: 43, touch: [true, false], finishes: ['white', 'black'], app: 'way', feed: 'sunset', wide: true,
    specs: [['Touch', 'PCAP (projected capacitive) touch, on the touch model'], ['Software', 'Interactive maps, turn-by-turn directions, lighted paths'], ['To the phone', 'Mobile hand-off and SMS directions'], ['Type', 'Interactive or static, touch or non-touch'], ['Used in', 'Malls, hospitals, campuses, airports, offices, parks'], ['Finish', 'Choice of colours and footprints']],
  },
  {
    id: 'aframe', name: 'A-frame standee', model: 'BLAF', full: 'A-Frame Digital Standee',
    say: 'Fold it, carry it, open it where the crowd is. A digital replacement for the printed standee.',
    sizes: [32, 43], size: 43, touch: [false], finishes: ['silver', 'black', 'white'], feed: 'jewel',
    specs: [...lcd, ...android, ['Storage', '8 to 64 GB'], ['Warranty', '1 year, carry-in']],
  },
  {
    id: 'charging', name: 'Charging kiosk', model: null, full: 'Vertical Mobile Charging Digital Kiosk',
    say: 'People stay near it because their phone is in it. Your adverts play above while phones charge below.',
    sizes: [32, 43], size: 43, touch: [false, true], finishes: ['silver', 'black'], app: 'kiosk', feed: 'water',
    specs: [['Charging ports', '5 to 10, as you need'], ['System', 'Android or Windows'], ['Touch', 'Touch or non-touch'], ['Colours', 'Black and silver, white and gold'], ['Mobility', 'Wheels with brakes'], ['Plays', 'Images and video, with or without sound'], ['Use', 'Indoor'], ['Warranty', '1 year, carry-in']],
  },
  {
    id: 'wall', name: 'Wall-mount screen', model: null, full: 'Wall Mount Digital Signage',
    say: 'Menu boards, notices and offers, flat on the wall. Takes no floor space at all.',
    sizes: [22, 24, 32, 43, 55, 65], size: 43, touch: [true, false], finishes: ['black', 'white', 'silver'], app: 'kiosk', feed: 'menu',
    specs: [['Picture', 'Full HD'], ['Memory', '1, 2, 4 or 8 GB RAM'], ['Storage', '8, 16, 32 or 64 GB'], ['System', 'Android 9 to 11'], ['Viewing angle', '178° / 178°'], ['Warranty', '1 year, carry-in']],
  },
  {
    id: 'table', name: 'Tabletop display', model: 'TPC 151CT', full: 'Tabletop Digital Signage',
    say: 'A small, bright screen for counters, reception desks and restaurant tables. Stands upright or on its side.',
    sizes: [10, 15.6, 21], size: 15.6, touch: [true, false], finishes: ['black'], app: 'kiosk', feed: 'menu',
    specs: [['Picture', '1920 × 1080, IPS'], ['Brightness', '500 nits'], ['Processor', 'Android built in, 4-core ARMv8'], ['Memory', '2 GB RAM, 16 GB storage'], ['System', 'Android 10'], ['Plays from', 'USB autoplay, or cloud software (optional)'], ['Ports', 'USB Type-C, Micro SD'], ['Sound', 'Built-in speakers'], ['Size', '225 × 28 × 338 mm'], ['Warranty', '1 year, carry-in']],
  },
  {
    id: 'lfd', name: 'LFD video wall', model: null, full: 'LFD Video Wall',
    say: 'Commercial TVs joined side by side to play one big picture. It starts with four 43″ Samsung QB screens, and you can add as many as you like.',
    sizes: [43, 55], size: 43, grids: [2, 3, 4], grid: 2, touch: [false], feed: 'sunset', wide: true,
    specs: [['Made from', 'Samsung QB series screens'], ['Smallest wall', '4 screens of 43″, two across and two down'], ['Largest wall', 'As many screens as you need'], ['Between screens', 'A thin black line where two screens meet'], ['Playing', 'One picture over the whole wall, or a different one on each screen'], ['Inputs', 'HDMI, USB'], ['Control', 'Media player, remote or cloud software'], ['Mounting', 'Micro-adjustable pop-out brackets'], ['Not the same as LED', 'An LED wall is built from LED cabinets and has no lines at all']],
  },
  {
    id: 'led', name: 'LED display', model: null, full: 'Commercial LED Displays & Screens',
    say: 'One picture with no lines in it, at any size. Made from LED cabinets that lock together, for boardrooms, stages and streets.',
    sizes: [108, 120, 135, 138, 150, 162, 165], size: 138, touch: [false], feed: 'wave', wide: true, pitch: 2,
    specs: [['Contrast', 'Up to 8,000:1'], ['Brightness', '800 to 6,000 nits'], ['Colour', 'Up to 16-bit processing'], ['4K UHD', 'Available at 135″ and 162″'], ['Power', 'High-efficiency supplies and power-saving ICs'], ['Used in', 'Retail, boardrooms, studios, events, BFSI, education']],
  },
];
export const byId = (id) => PRODUCTS.find((p) => p.id === id);

// The rooms further down the page. `scene` is a rendered picture, `feeds` says what plays on each screen in it.
export const ROOMS = [
  {
    id: 'floor', scene: 'floor', title: 'Vertical Floor Mount Digital Kiosk', feeds: { welcome: 'water' },
    say: 'A freestanding display for promotions, announcements and business information. The one people walk up to.',
    facts: [['Sizes', '32, 43, 55 or 65″'], ['Screen', 'Full HD, IR touch or non-touch'], ['Plays from', 'USB or our cloud software'], ['Finish', 'Black, white or silver, with your branding']],
    uses: 'Retail stores, shopping malls, reception areas, hospitals, hotels, events',
  },
  {
    id: 'aframe', scene: 'aframe', title: 'A-Frame Digital Standee', feeds: { offer: 'jewel' },
    say: 'Fold it, carry it, open it where the crowd is. It replaces the printed standee, and a new campaign needs no new print.',
    facts: [['Sizes', '32 or 43″'], ['Moving it', 'Folds flat, one person can carry it'], ['Plays from', 'USB or our cloud software'], ['Finish', 'Silver and black, black or white']],
    uses: 'Boutiques, fashion stores, launches, exhibitions, restaurant entrances',
  },
  {
    id: 'charging', scene: 'charging', title: 'Vertical Mobile Charging Digital Kiosk', feeds: { film: 'wave' },
    say: 'Phones charge below while your adverts play above. People stay near it for as long as their battery needs.',
    facts: [['Sizes', '32 or 43″'], ['Charging points', '5 to 10, USB-A, USB-C and cables'], ['Bodies', 'Slim cabinet, lockers or open shelf'], ['Finish', 'Black and silver, white and gold']],
    uses: 'Malls, airports, hospitals, campuses, hotels, exhibitions',
  },
  {
    id: 'dmodel', scene: 'dmodel', title: 'D-Model Floor Mount Digital Kiosk', feeds: { way: 'way' },
    say: 'A tilted touch table at a comfortable height. Visitors search, see a lit path and take the route away on their phone.',
    facts: [['Sizes', '22, 32, 43 or 55″'], ['Screen', 'PCAP touch or non-touch'], ['Wayfinding', 'Maps, turn-by-turn, send to phone'], ['Finish', 'Black or white']],
    uses: 'Malls, hospitals, campuses, offices, government buildings, parks and resorts',
  },
  {
    id: 'order', scene: 'order', title: 'Self Ordering Kiosk', feeds: { order: 'order', small: 'offer' },
    say: 'Guests browse, customise, pay and take a token on their own. The counter gets shorter queues.',
    facts: [['Sizes', '21.5 or 32″'], ['Mounting', 'Floor or wall'], ['Payment', 'QR code or card'], ['Built in', 'Bill printer, touch screen, steel frame']],
    uses: 'Restaurants, cafés, QSR outlets, food courts, cinemas, ticket counters',
  },
  {
    id: 'table', scene: 'table', title: 'Tabletop Digital Signage', feeds: { dosa: 'dosa' },
    say: 'A small, bright screen for the counter, the reception desk or the restaurant table. Stands upright or on its side.',
    facts: [['Sizes', '10, 15.6 or 21″'], ['Brightness', '500 nits, Full HD IPS'], ['Plays from', 'USB autoplay or cloud software'], ['Touch', 'Feedback, forms and catalogues on touch']],
    uses: 'Restaurants, retail counters, hotels, banks, clinics, classrooms',
  },
  {
    id: 'wall', scene: 'wall', title: 'Wall Mount Digital Signage', feeds: { sides: 'sides' },
    say: 'Menu boards, notices and offers, flat on the wall. It takes no floor space at all.',
    facts: [['Sizes', '22, 24, 32, 43, 55 or 65″'], ['Screen', 'Full HD, touch or non-touch'], ['Plays from', 'USB or our cloud software'], ['Hang it', 'Upright or on its side']],
    uses: 'Restaurants, retail stores, reception areas, showrooms, offices',
  },
];

export const INDUSTRIES = [
  ['Corporate offices', 'board', 'Meeting room boards, video calls, lobby screens'],
  ['Healthcare', 'floor', 'Doctor schedules, directions, health tips'],
  ['EdTech', 'board', 'Smart classrooms, notices, campus maps'],
  ['Fintech', 'wall', 'Rates, forms guidance, queue support'],
  ['Proptech', 'dmodel', 'Site maps and flat selectors on touch'],
  ['Retail', 'aframe', 'Offers at the door, launches, catalogues'],
  ['Transport', 'charging', 'Charging points, schedules, adverts'],
  ['Telecom', 'floor', 'Plans, handset offers, self-service'],
  ['Automotive', 'lfd', 'Showroom video walls and product films'],
  ['Insurtech', 'table', 'Counter displays, forms and feedback'],
  ['Travel and Hospitality', 'order', 'Self-ordering, welcome and event screens'],
  ['Facility Management', 'dmodel', 'Visitor directions and building notices'],
  ['Media & Entertainment', 'led', 'LED stages, studios and events'],
];

export const APPS = [
  ['LoopCue', 'Digital signage CMS', 'Design, schedule and publish to every screen from a browser or a phone. Screens keep playing when the internet drops, and report what they played.', 'cms', 'Try it above'],
  ['Wayezy', 'Wayfinding', 'Kiosk, phone app and admin hub for malls and campuses. Visitors search, see a lit path and take the route with them.', 'software.html#wayezy', 'See how it works'],
  ['Scran', 'Restaurant POS', 'Orders, tables, kitchen tickets, pickup display, stock and menu for one restaurant.', 'software.html#scran', 'See how it works'],
  ['Bright Board', 'Whiteboard software', 'The whiteboard, lessons and tools on our touch boards, kept simple behind one button.', 'software.html#brightboard', 'See how it works'],
  ['BrainADZ Events', 'Event registration and entry', 'Tickets, badge printing, gate check-in, exhibitor lead capture and hall displays for expos and conferences.'],
  ['EventBook', 'Ticket booking', 'Visitors pick their seat in a 3D arena, see the view from it, pay, and get a QR ticket.'],
  ['Hospitality OS', 'Hotel management', 'Reservations, front desk, housekeeping, rates, folios, tax invoices and night audit in one place.'],
  ['BrainADZ HRMS', 'People and payroll', 'Hiring, attendance, leave, Indian payroll and staff records, with an app for employees.', 'software.html#hr', 'See how it works'],
  ['BrainADZ Projects', 'Project management', 'Boards, tasks, files, client payments and team chat for live projects.'],
];

export const CLIENTS = [['max', 'Max Healthcare'], ['sodexo', 'Sodexo'], ['hyatt-centric', 'Hyatt Centric'], ['invesco', 'Invesco Mutual Fund'], ['apollo-athenaa', 'Apollo Athenaa'], ['classic-group', 'Classic Group of Hotels'], ['doner-shack', 'Doner Shack'], ['bonjour', 'Bonjour'], ['golden-palms', 'The Golden Palms Hotel & Spa'], ['kiaasa', 'Kiaasa'], ['southgate', 'Southgate Hotel'], ['sattva', 'Sattva Gastroliv & Hospital'], ['doctor-square', 'Doctor Square'], ['food-link', 'Food Link'], ['huhaho', 'HuHaHo'], ['yellow-bowl', 'Yellow Bowl'], ['yfood', 'Yfood'], ['bunnys-kitchen', 'Bunny’s Kitchen'], ['bean-boutique', 'Bean Boutique'], ['kurama', 'Kurama'], ['cake-palace', 'Cake Palace'], ['snowberry', 'Snowberry'], ['rabrees', 'Rabrees'], ['bastar-foods', 'Bastar Foods'], ['natures-balance', 'Nature’s Balance'], ['pudumjee', 'Pudumjee Hygiene'], ['welco', 'Welco Agencies'], ['speedo', 'Speedo'], ['aerocide', 'Aerocide Herbal'], ['pixelsnaps', 'Pixelsnaps Studio'], ['dps', 'D.P.S.'], ['school', 'KIS school'], ['armed-forces', 'Armed forces emblem']];

export const ACTION = [['menu-boards', 'Three menu boards above a restaurant counter'], ['d-model-touch', 'Touch kiosk in use at an exhibition stall'], ['floor-standee-food', 'Floor standee with a sandwich offer'], ['bank-boardroom', 'Standee in a bank boardroom'], ['order-here', 'Wall-mounted self-ordering kiosk'], ['hotel-lobby', 'Standee in a lobby lounge'], ['classroom-board', 'Teaching board showing a science chapter'], ['max-standee', 'Standee at a hospital entrance'], ['a-frame', 'A-frame standee outside a hall'], ['d-model-black', 'Black D-model kiosk on a stand'], ['food-court', 'A-frame at a food court'], ['floor-standee-bonjour', 'Standee in a brand showroom']];

export const PITCHES = [1.5, 1.8, 2, 2.5, 3, 4, 5, 6];
