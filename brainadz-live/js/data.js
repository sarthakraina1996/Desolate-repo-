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
    sizes: [32, 43, 55, 65], size: 43, touch: [true, false], finishes: ['silver', 'black', 'white'], mounts: ['floor', 'wheels'], app: 'kiosk', feed: 'water',
    specs: [['Touch', 'IR (infrared) touch, on the touch model'], ...lcd, ...android, ['Storage', '8 to 128 GB'], ['Base', 'Fixed steel plate, or wheels with brakes'], ['Warranty', '1 year, carry-in']],
  },
  {
    id: 'order', name: 'Self-ordering kiosk', model: null, full: 'Self Ordering Kiosk',
    say: 'Guests order, pay and take a token on their own. Printer, QR scanner and card machine are built in.',
    sizes: [21.5, 32], size: 32, touch: [true], finishes: ['white', 'black'], mounts: ['floor', 'wheels', 'wall'], app: 'order',
    specs: [['Touch', 'PCAP touch screen'], ['Body', 'Mild steel frame'], ['Payment', 'QR code or card'], ['Bill', 'Printed receipt'], ['Mounting', 'Floor, wheels with brakes, or wall'], ['Used by', 'Quick-service restaurants, retail, ticketing']],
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
    sizes: [22, 32, 43, 55], size: 43, touch: [true, false], finishes: ['white', 'black'], mounts: ['floor', 'wheels'], app: 'way', feed: 'sunset', wide: true,
    specs: [['Touch', 'PCAP (projected capacitive) touch, on the touch model'], ['Software', 'Interactive maps, turn-by-turn directions, lighted paths'], ['To the phone', 'Mobile hand-off and SMS directions'], ['Type', 'Interactive or static, touch or non-touch'], ['Used in', 'Malls, hospitals, campuses, airports, offices, parks'], ['Base', 'Fixed, or wheels with brakes'], ['Finish', 'Choice of colours and footprints']],
  },
  {
    id: 'aframe', name: 'A-frame standee', model: 'BLAF', full: 'A-Frame Digital Standee',
    say: 'Fold it, carry it, open it where the crowd is. A digital replacement for the printed standee.',
    sizes: [32, 43], size: 43, touch: [false], finishes: ['black', 'white', 'silver'], mounts: ['floor', 'wheels'], feed: 'jewel',
    specs: [...lcd, ...android, ['Storage', '8 to 64 GB'], ['Base', 'Rubber feet, or wheels with brakes'], ['Warranty', '1 year, carry-in']],
  },
  {
    id: 'charging', name: 'Charging kiosk', model: null, full: 'Vertical Mobile Charging Digital Kiosk',
    say: 'People stay near it because their phone is in it. Your adverts play above while phones charge below.',
    sizes: [32, 43], size: 43, touch: [false, true], finishes: ['silver', 'black'], mounts: ['wheels', 'floor'], app: 'kiosk', feed: 'water',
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
    specs: [['Contrast', 'Up to 8,000:1'], ['Brightness', '800 to 6,000 nits'], ['Outdoor units', 'IP65, resist sun, dust and rain'], ['Colour', 'Up to 16-bit processing'], ['4K UHD', 'Available at 135″ and 162″'], ['Power', 'High-efficiency supplies and power-saving ICs'], ['Used in', 'Retail, boardrooms, studios, events, BFSI, education']],
  },
];
export const byId = (id) => PRODUCTS.find((p) => p.id === id);

// The rooms further down the page. `scene` is a rendered picture, `feeds` says what plays on each screen in it.
export const ROOMS = [
  {
    id: 'floor', scene: 'floor', title: 'Vertical Floor Mount Digital Kiosk', feeds: { welcome: 'water' },
    say: 'A freestanding display for promotions, announcements and business information. The one people walk up to.',
    facts: [['Sizes', '32, 43, 55 or 65″'], ['Screen', 'Full HD, IR touch or non-touch'], ['Plays from', 'USB or our cloud software'], ['Base', 'Fixed, or wheels with brakes'], ['Finish', 'Black, white or silver, with your branding']],
    uses: 'Retail stores, shopping malls, reception areas, hospitals, hotels, events',
  },
  {
    id: 'aframe', scene: 'aframe', title: 'A-Frame Digital Standee', feeds: { offer: 'jewel' },
    say: 'Fold it, carry it, open it where the crowd is. It replaces the printed standee, and a new campaign needs no new print.',
    facts: [['Sizes', '32 or 43″'], ['Moving it', 'Folds flat to carry, or comes on wheels'], ['Plays from', 'USB or our cloud software'], ['Finish', 'Black, white, or silver and black']],
    uses: 'Boutiques, fashion stores, launches, exhibitions, restaurant entrances',
  },
  {
    id: 'charging', scene: 'charging', title: 'Vertical Mobile Charging Digital Kiosk', feeds: { film: 'wave' },
    say: 'Phones charge below while your adverts play above. People stay near it for as long as their battery needs.',
    facts: [['Sizes', '32 or 43″'], ['Charging points', '5 to 10, USB-A, USB-C and cables'], ['Bodies', 'Slim cabinet, lockers or open shelf'], ['Base', 'Wheels with brakes, or fixed'], ['Finish', 'Black and silver, white and gold']],
    uses: 'Malls, airports, hospitals, campuses, hotels, exhibitions',
  },
  {
    id: 'dmodel', scene: 'dmodel', title: 'D-Model Floor Mount Digital Kiosk', feeds: { way: 'way' },
    say: 'A tilted touch table at a comfortable height. Visitors search, see a lit path and take the route away on their phone.',
    facts: [['Sizes', '22, 32, 43 or 55″'], ['Screen', 'PCAP touch or non-touch'], ['Wayfinding', 'Maps, turn-by-turn, send to phone'], ['Base', 'Fixed, or wheels with brakes'], ['Finish', 'Black or white']],
    uses: 'Malls, hospitals, campuses, offices, government buildings, parks and resorts',
  },
  {
    id: 'order', scene: 'order', title: 'Self Ordering Kiosk', feeds: { order: 'order', small: 'offer' },
    say: 'Guests browse, customise, pay and take a token on their own. The counter gets shorter queues.',
    facts: [['Sizes', '21.5 or 32″'], ['Mounting', 'Floor, wheels or wall'], ['Payment', 'QR code or card'], ['Built in', 'Bill printer, touch screen, steel frame']],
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

// scene: a room picture. feeds: what plays on each of its screens (see industries.js).
// uses: [product id, where it goes, what it does there]
export const INDUSTRIES = [
  { n: 'Corporate offices', scene: 'meet', feeds: { board: 'report' }, say: 'Meetings where everyone can see and mark the same report, and a lobby that welcomes each visitor.', uses: [['board', 'Meeting room', 'Present, write on it and call another office'], ['floor', 'Lobby', 'Greet visitors and show the way'], ['wall', 'Each floor', 'Notices and the day’s room bookings']], soft: ['Bright Board', 'software.html#brightboard'] },
  { n: 'Healthcare', scene: 'dmodel', feeds: { way: 'hospital' }, say: 'Fewer people asking the front desk for directions, and patients who know how long the wait is.', uses: [['dmodel', 'Reception', 'Find a department and take the route on your phone'], ['wall', 'Waiting area', 'Doctor timings and token numbers'], ['floor', 'Entrance', 'Visiting hours, health camps and check-up offers']], soft: ['Wayezy indoor navigation', 'software.html#wayezy'] },
  { n: 'Education', scene: 'class', feeds: { board: 'lesson' }, say: 'Lessons that students can touch, and notices that nobody has to print.', uses: [['board', 'Classroom', 'Lessons, experiments and quizzes on one board'], ['wall', 'Corridor', 'Timetable, results and event notices'], ['dmodel', 'Campus gate', 'Map of blocks, halls and offices']], soft: ['Bright Board', 'software.html#brightboard'] },
  { n: 'Banking and finance', scene: 'hall', feeds: { wall: 'queue', stand: 'rates' }, say: 'A calm branch: people see their token, the wait and today’s rates without asking.', uses: [['lfd', 'Banking hall', 'Token numbers and counters'], ['floor', 'Beside the queue', 'Rates, loans and new accounts'], ['table', 'At the counter', 'Feedback, forms and offers']], soft: ['CRM and ERP', 'software.html#business'] },
  { n: 'Property', scene: 'aframe', y: 0.56, feeds: { offer: 'flats' }, say: 'Walk-in buyers see what is left today, then explore the plan themselves.', uses: [['aframe', 'Site office door', 'Homes available today, updated from your phone'], ['dmodel', 'Sales lounge', 'Floor plans and flats on a touch table'], ['led', 'Launch day', 'The project film at full size']], soft: ['CRM and ERP', 'software.html#business'] },
  { n: 'Retail', scene: 'floor', feeds: { welcome: 'water' }, say: 'Offers people notice at the door, changed in every store on the same day.', uses: [['floor', 'Store entrance', 'Today’s offer, or a touch catalogue'], ['aframe', 'In the aisle', 'Moves to wherever this week’s campaign is'], ['led', 'Shop window', 'A bright film that works in daylight']], soft: ['Cloud signage software', '#cms'] },
  { n: 'Transport', scene: 'hall', feeds: { wall: 'departures', stand: 'platform' }, say: 'Passengers read the board, find the platform and charge their phone while they wait.', uses: [['lfd', 'Main hall', 'Arrivals, departures and alerts'], ['floor', 'Entrance', 'The way to each platform'], ['charging', 'Waiting area', 'Phones charge while adverts play']], soft: ['Wayezy indoor navigation', 'software.html#wayezy'] },
  { n: 'Telecom', scene: 'charging', feeds: { film: 'plans' }, say: 'Customers charge their phone in your store and read about plans while it happens.', uses: [['charging', 'Store floor', 'Free charging under your offers'], ['table', 'Counter', 'Plans and number status'], ['floor', 'Entrance', 'New handset launches']], soft: ['CRM and ERP', 'software.html#business'] },
  { n: 'Automotive', scene: 'desk', feeds: { wall: 'service', touch: 'carmenu', desk: 'testdrive' }, say: 'Owners see where their car is in the workshop, so the desk gets fewer calls.', uses: [['lfd', 'Waiting lounge', 'The status of every car in service'], ['dmodel', 'Reception', 'Drop, collect or book a test drive'], ['led', 'Showroom', 'The new model at full size']], soft: ['CRM and ERP', 'software.html#business'] },
  { n: 'Insurance', scene: 'table', zoom: 1.45, y: 0.5, feeds: { dosa: 'claims' }, say: 'People arrive with the right papers and know which counter to go to.', uses: [['table', 'Counter', 'What to bring for a claim'], ['floor', 'Entrance', 'Tokens and policy information'], ['wall', 'Waiting area', 'Queue and helpline numbers']], soft: ['CRM and ERP', 'software.html#business'] },
  { n: 'Restaurants and hotels', scene: 'order', feeds: { order: 'order', small: 'offer' }, say: 'Guests order and pay on their own, and the menu changes when the kitchen does.', uses: [['order', 'Entrance', 'Order, pay and take a token'], ['wall', 'Above the counter', 'Menu boards that follow stock and time of day'], ['floor', 'Hotel lobby', 'Events, welcome messages and directions']], soft: ['Scran restaurant POS', 'software.html#scran'] },
  { n: 'Facility management', scene: 'desk', feeds: { wall: 'building', touch: 'way', desk: 'visitor' }, say: 'Visitors sign in and find their host, and everyone hears about the fire drill in time.', uses: [['lfd', 'Lobby wall', 'Who is on which floor, and work in the building'], ['dmodel', 'Entrance', 'Find a company and see the way'], ['table', 'Front desk', 'Visitors scan to sign in']], soft: ['Wayezy indoor navigation', 'software.html#wayezy'] },
  { n: 'Media and events', scene: 'event', feeds: { stage: 'stage' }, say: 'A stage that can be seen from the last row, and screens that sponsors pay for.', uses: [['led', 'Stage', 'One picture with no lines, at any width'], ['aframe', 'Entrance', 'Programme and directions, folded away at night'], ['lfd', 'Studio', 'A sharp backdrop behind the presenter']], soft: ['Event registration and entry', '#software'] },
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

// Clients: [logo, name, kind, what the logo itself says they do, photo of their screen (a picture in ACTION), industry whose screens we suggest, colour round the logo]
// Only link a photo when the client's own name can be read in it.
export const KINDS = { food: 'Restaurants and food', hotels: 'Hotels', health: 'Hospitals', schools: 'Schools', brands: 'Companies and brands' };
export const CLIENTS = [
  ['max', 'Max Healthcare', 'health', '', 'max-standee'],
  ['sodexo', 'Sodexo', 'food'],
  ['hyatt-centric', 'Hyatt Centric', 'hotels'],
  ['invesco', 'Invesco Mutual Fund', 'brands', '', '', 'Banking and finance'],
  ['kiaasa', 'Kiaasa', 'brands', 'Ethnic wear', '', 'Retail', '#9b1b1c'],
  ['bonjour', 'Bonjour', 'brands', '', 'floor-standee-bonjour', 'Retail'],
  ['apollo-athenaa', 'Apollo Athenaa', 'health', 'Women’s cancer centres'],
  ['doner-shack', 'Doner Shack', 'food'],
  ['classic-group', 'Classic Group of Hotels', 'hotels'],
  ['kurama', 'Kurama', 'food', 'Rooftop café and restaurant', '', '', '#000'],
  ['golden-palms', 'The Golden Palms Hotel & Spa', 'hotels'],
  ['food-link', 'Food Link', 'food', '', 'food-court'],
  ['southgate', 'Southgate Hotel', 'hotels', '', '', '', '#f08d2a'],
  ['doctor-square', 'Doctor Square', 'health', 'Multispeciality hospital'],
  ['yfood', 'Yfood', 'food'],
  ['huhaho', 'HuHaHo', 'brands', '', 'hotel-lobby'],
  ['yellow-bowl', 'Yellow Bowl', 'food', '', '', '', '#de7629'],
  ['sattva', 'Sattva Gastroliv & Hospital', 'health'],
  ['bastar-foods', 'Bastar Foods', 'food'],
  ['snowberry', 'Snowberry', 'food', 'Artisanal desserts', '', '', '#d7d3ed'],
  ['bean-boutique', 'Bean Boutique', 'food'],
  ['pudumjee', 'Pudumjee Hygiene', 'brands'],
  ['rabrees', 'Rabrees', 'food'],
  ['school', 'Kothari International School', 'schools'],
  ['bunnys-kitchen', 'Bunny’s Kitchen', 'food'],
  ['pixelsnaps', 'Pixelsnaps Studio', 'brands', '', '', '', '#000'],
  ['natures-balance', 'Nature’s Balance', 'brands'],
  ['cake-palace', 'Cake Palace', 'food'],
  ['welco', 'Welco Agencies', 'brands'],
  ['dps', 'D.P.S.', 'schools'],
  ['speedo', 'Speedo', 'brands'],
  ['aerocide', 'Aerocide Herbal', 'brands', 'Scenting solutions'],
  ['armed-forces', 'Armed forces', 'brands'],
];

// Real installations: [picture, what it shows, group, product id, where, what it does there]
export const ACTION = [
  ['max-standee', 'Floor standee at a hospital entrance', 'Standees', 'floor', 'Max Healthcare', 'Health information for people coming in through the main doors.'],
  ['menu-boards', 'Three menu boards above a restaurant counter', 'Menus and ordering', 'wall', 'Restaurant counter', 'Three upright wall screens in a row, so the queue can read the whole menu.'],
  ['d-model-touch', 'Touch kiosk in use at an exhibition stall', 'Touch kiosks', 'dmodel', 'Exhibition stall', 'Visitors open the catalogue themselves while the team talks to someone else.'],
  ['floor-standee-bonjour', 'Standee in a brand showroom', 'Standees', 'floor', 'Bonjour', 'The brand film on the screen, and the brand’s own logo lit below it.'],
  ['bank-boardroom', 'Standee in a bank boardroom', 'Standees', 'floor', 'Bank boardroom', 'A standee beside the table, playing films for people in the meeting.'],
  ['order-here', 'Wall-mounted self-ordering kiosk', 'Menus and ordering', 'order', 'Quick-service restaurant', 'Guests order and pay here, under the restaurant’s own sign.'],
  ['floor-standee-food', 'Floor standee with a sandwich offer', 'Standees', 'floor', 'Sattva', 'The offer of the week, with the restaurant’s logo on the body.'],
  ['classroom-board', 'Teaching board showing a science chapter', 'Digital boards', 'board', 'Classroom', 'A textbook chapter opened on the board, ready to write on.'],
  ['hotel-lobby', 'Standee in a lobby lounge', 'Standees', 'floor', 'HuHaHo', 'The day’s speakers and timings, seen from the lounge.'],
  ['a-frame', 'A-frame standee outside a hall', 'Standees', 'aframe', 'Event hall', 'The programme of the day, on a stand that folds away afterwards.'],
  ['d-model-black', 'Black D-model kiosk on a stand', 'Touch kiosks', 'dmodel', 'Exhibition stand', 'A black D-model with a wide touch screen, angled for people standing.'],
  ['food-court', 'A-frame at a food court', 'Standees', 'aframe', 'Food court by Food Link', 'A welcome message at the entrance.'],
  ['../about', 'A-frame standee and touch kiosk at an exhibition stand', 'Touch kiosks', 'dmodel', 'Exhibition stand', 'An A-frame at the front and a white D-model kiosk inside.'],
];

export const PITCHES = [1.5, 1.8, 2, 2.5, 3, 4, 5, 6];
