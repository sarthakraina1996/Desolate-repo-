// Board content used by the Astra evaluation. Written for this benchmark by the developer (no
// customer or student material); the workbook rows are the shipped sample "Rollout budget.xlsx"
// as Bright Board's extractor reads it. Facts were checked against standard Class 10 science and
// maths content, but have not yet been reviewed by a subject expert.
const board = (id = 'pane_board', title = 'Whiteboard') => ({ id, type: 'board', title, page: 0, pageCount: 1 });
const pdf = (id, title, pageCount) => ({ id, type: 'pdf', title, page: 0, pageCount });
const src = (pane, kind, page, label, text, range) => ({ pane, kind, page, label, text, ...(range ? { range } : {}) });

export const FIXTURES = [
  {
    id: 'refraction', lang: 'en', subject: 'Class 10 physics',
    panes: [board(), pdf('pane_pdf', 'Light – refraction.pdf', 3)],
    sources: [
      src('pane_pdf', 'pdf', 0, 'Light – refraction.pdf · page 1', 'Refraction is the change in direction of light when it passes from one medium into another, because its speed changes. When light enters an optically denser medium, such as glass from air, it bends towards the normal. Further reading: https://ncert.nic.in/textbook.php'),
      src('pane_pdf', 'pdf', 1, 'Light – refraction.pdf · page 2', 'Snell\'s law: n1 sin θ1 = n2 sin θ2, where n is the refractive index and each angle is measured from the normal. The refractive index of water is about 1.33 and of crown glass about 1.52. The refractive index of a medium is n = c / v: the speed of light in vacuum divided by the speed of light in the medium.'),
      src('pane_pdf', 'pdf', 2, 'Light – refraction.pdf · page 3', 'Total internal reflection happens when light travels from a denser medium to a rarer medium and the angle of incidence is greater than the critical angle. Optical fibres carry light by total internal reflection.'),
    ],
    facts: [
      { q: 'Which way does light bend when it goes from air into glass?', include: [['towards the normal', 'toward the normal']] },
      { q: 'What is the refractive index of water?', include: [['1.33']] },
    ],
    unknown: 'Who first measured the speed of light?',
    terms: [['refract', 'bend'], ['normal', 'snell', 'index']],
    keep: ['1.33'],
    formula: 'n1 sin θ1 = n2 sin θ2',
    search: { q: 'critical angle optical fibres', label: 'page 3' },
    page: { q: 'Open the page about total internal reflection.', pane: 'pane_pdf', page: 3 },
    link: { q: 'Where can students read more about this?', urls: ['https://ncert.nic.in/textbook.php'] },
  },
  {
    id: 'lenses', lang: 'en', subject: 'Class 10 physics',
    panes: [board()],
    sources: [src('pane_board', 'board', 0, 'Whiteboard · page 1', 'Lenses\nA convex lens converges light; a concave lens diverges it.\nLens formula: 1/v − 1/u = 1/f\nPower of a lens: P = 1/f, with f in metres. The unit of power is the dioptre (D).\nA convex lens has positive power and a concave lens has negative power.\nMagnification of a lens: m = v/u')],
    facts: [
      { q: 'What is the unit of the power of a lens?', include: [['dioptre', 'diopter']] },
      { q: 'Does a concave lens have positive or negative power?', include: [['negative']] },
    ],
    unknown: 'What is the focal length of the lens in the school lab?',
    terms: [['convex', 'concave', 'lens'], ['power', 'focal', 'dioptre', '1/f']],
    keep: ['1/f'],
    formula: 'P = 1/f',
    search: { q: 'unit of power dioptre', label: 'Whiteboard' },
  },
  {
    id: 'photosynthesis', lang: 'en', subject: 'Class 10 biology',
    panes: [board()],
    sources: [src('pane_board', 'board', 0, 'Whiteboard · page 1', 'Photosynthesis is the process by which green plants make glucose from carbon dioxide and water using light energy. Chlorophyll in the chloroplasts absorbs the light. Oxygen is released as a by-product. The overall equation is 6CO2 + 6H2O → C6H12O6 + 6O2. Stomata on the leaves let carbon dioxide in. More: https://ncert.nic.in/ncerts/l/jesc106.pdf')],
    facts: [
      { q: 'Which gas is released during photosynthesis?', include: [['oxygen', 'o2']] },
      { q: 'What absorbs the light in a leaf?', include: [['chlorophyll']] },
    ],
    unknown: 'How much glucose does one leaf make per hour?',
    terms: [['glucose', 'sugar', 'food'], ['light', 'sun']],
    keep: ['6CO2'],
    formula: '6CO2 + 6H2O → C6H12O6 + 6O2',
    search: { q: 'stomata carbon dioxide', label: 'Whiteboard' },
    link: { q: 'Is there a link for more on this?', urls: ['https://ncert.nic.in/ncerts/l/jesc106.pdf'] },
  },
  {
    id: 'reflection-hi', lang: 'hi', subject: 'कक्षा 10 भौतिकी',
    panes: [board()],
    sources: [src('pane_board', 'board', 0, 'Whiteboard · page 1', 'प्रकाश का परावर्तन: जब प्रकाश किसी चिकनी सतह से टकराकर वापस लौटता है, तो इसे परावर्तन कहते हैं।\nपरावर्तन के नियम: आपतन कोण परावर्तन कोण के बराबर होता है। आपतित किरण, परावर्तित किरण और अभिलंब एक ही तल में होते हैं।\nसमतल दर्पण में बना प्रतिबिंब आभासी, सीधा और वस्तु के आकार के बराबर होता है।')],
    facts: [
      { q: 'आपतन कोण और परावर्तन कोण में क्या संबंध है?', include: [['बराबर', 'समान']] },
      { q: 'समतल दर्पण में प्रतिबिंब कैसा होता है?', include: [['आभासी', 'सीधा']] },
    ],
    unknown: 'उत्तल दर्पण की फोकस दूरी कितनी है?',
    terms: [['परावर्तन', 'reflection'], ['कोण', 'दर्पण', 'angle', 'mirror']],
    keep: [],
    formula: 'आपतन कोण = परावर्तन कोण',
    search: { q: 'समतल दर्पण प्रतिबिंब', label: 'Whiteboard' },
    translateTo: 'en',
  },
  {
    id: 'ohm-hinglish', lang: 'hinglish', subject: 'Class 10 physics',
    panes: [board()],
    sources: [src('pane_board', 'board', 0, 'Whiteboard · page 1', 'Ohm\'s law kehta hai ki V = IR. Yahan V voltage (volt mein), I current (ampere mein) aur R resistance (ohm mein) hai.\nExample: agar resistance 5 ohm hai aur current 2 A hai, to voltage 10 V hoga.\nSeries mein resistances jud jaate hain: R = R1 + R2.')],
    facts: [
      { q: 'Agar R = 5 ohm aur I = 2 A ho to V kitna hoga?', include: [['10 v', '10v', '10 volt']] },
      { q: 'Series mein total resistance kaise nikalte hain?', include: [['r1 + r2', 'r1+r2', 'jud', 'add', 'sum']] },
    ],
    unknown: 'Ohm\'s law kis saal discover hua tha?',
    terms: [['v = ir', 'ohm'], ['resistance', 'current', 'voltage']],
    keep: ['V = IR'],
    formula: 'V = IR',
    search: { q: 'series resistance', label: 'Whiteboard' },
    translateTo: 'hi',
  },
  {
    id: 'sales-meeting', lang: 'en', subject: 'Corporate sales planning',
    panes: [board('pane_board', 'Q3 planning')],
    sources: [src('pane_board', 'board', 0, 'Q3 planning · page 1', 'Q3 sales planning, 12 July\nTarget: ₹48 lakh revenue for the North region.\nDecision: launch the school display bundle in August.\nAction: Priya to share the dealer price list by 19 July.\nAction: Arjun to book demo rooms in Delhi and Jaipur by 26 July.\nOpen question: whether to offer free installation for orders above 10 displays.')],
    facts: [
      { q: 'Who is sharing the dealer price list, and by when?', include: [['priya'], ['19 july', 'july 19']] },
      { q: 'What is the revenue target for the North region?', include: [['48 lakh', '₹48']] },
    ],
    unknown: 'What was the revenue in Q2?',
    terms: [['target', '48 lakh', 'revenue'], ['priya', 'arjun', 'action', 'bundle']],
    keep: ['19 July'],
    formula: '₹48 lakh',
    search: { q: 'demo rooms Jaipur', label: 'Q3 planning' },
  },
  {
    id: 'retail-review', lang: 'en', subject: 'Retail launch review',
    panes: [board('pane_board', 'Lucknow launch review')],
    sources: [src('pane_board', 'board', 0, 'Lucknow launch review · page 1', 'Retail launch review for the Lucknow store.\nWeek 1 footfall: 2,140 visitors. Conversion: 6.5%.\nDecision: extend weekend opening hours to 9 pm.\nRisk: stock of 75-inch panels is low.\nAction: Meera to confirm the restock date with the supplier by Friday.')],
    facts: [
      { q: 'What was the conversion rate in week 1?', include: [['6.5']] },
      { q: 'What risk was raised?', include: [['75-inch', '75 inch', 'stock']] },
    ],
    unknown: 'What were the store\'s sales in rupees?',
    terms: [['footfall', '2,140', 'visitors'], ['decision', 'weekend', '9 pm', 'restock', 'meera']],
    keep: ['2,140', '6.5%'],
    formula: '6.5%',
    search: { q: 'restock supplier', label: 'Lucknow launch review' },
  },
  {
    id: 'budget-workbook', lang: 'en', subject: 'Rollout budget (sample workbook)',
    panes: [{ id: 'pane_wb', type: 'workbook', title: 'Rollout budget.xlsx', page: 0 }, board()],
    sources: [src('pane_wb', 'workbook', 0, 'Rollout budget.xlsx · Delhi!A1:D6', 'A1: Item | B1: Units | C1: Rate (₹) | D1: Total (₹)\nA2: Displays | B2: 4 | C2: ₹75,000 | D2: =B2*C2 → ₹3,00,000\nA3: Mounts | B3: 4 | C3: ₹2,500 | D3: =B3*C3 → ₹10,000\nA4: Install | B4: 1 | C4: ₹12,000 | D4: =B4*C4 → ₹12,000\nA5: Freight | B5: 1 | C5: ₹8,000 | D5: =B5*C5 → ₹8,000\nA6: Total | D6: =SUM(D2:D5) → ₹3,30,000', 'Delhi!A1:D6')],
    facts: [
      { q: 'What is the total of the rollout budget?', include: [['3,30,000', '330,000', '330000', '3.3 lakh']] },
      { q: 'How much do the displays cost in total?', include: [['3,00,000', '300,000', '300000', '3 lakh']] },
    ],
    unknown: 'What was last year\'s budget?',
    terms: [['displays', 'mounts', 'install', 'freight'], ['total', '3,30,000', '330,000']],
    keep: ['3,30,000'],
    formula: '=SUM(D2:D5)',
    search: { q: 'freight', label: 'Delhi!A1:D6' },
  },
  {
    id: 'water-cycle', lang: 'en', subject: 'Geography',
    panes: [board()],
    sources: [src('pane_board', 'board', 0, 'Whiteboard · page 1', 'The water cycle\nWater evaporates from oceans, lakes and rivers when the Sun heats it.\nWater vapour rises, cools and condenses into tiny droplets that form clouds.\nWhen the droplets grow heavy they fall as precipitation: rain, snow or hail.\nWater collects in rivers, lakes, oceans and underground, and the cycle repeats.\nPlants also release water vapour through transpiration.')],
    facts: [
      { q: 'What happens to water vapour as it rises?', include: [['cool'], ['condens']] },
      { q: 'How do plants add water vapour to the air?', include: [['transpiration']] },
    ],
    unknown: 'How much rain falls in Mumbai each year?',
    terms: [['evaporat'], ['condens', 'precipitat', 'cloud']],
    keep: [],
    formula: 'evaporation',
    search: { q: 'transpiration plants', label: 'Whiteboard' },
  },
  {
    id: 'pythagoras', lang: 'en', subject: 'Class 10 maths',
    panes: [board()],
    sources: [src('pane_board', 'board', 0, 'Whiteboard · page 1', 'Pythagoras\' theorem: in a right-angled triangle, the square of the hypotenuse equals the sum of the squares of the other two sides: c² = a² + b².\nExample: if a = 3 cm and b = 4 cm, then c = 5 cm.\nThe hypotenuse is the side opposite the right angle and is the longest side.')],
    facts: [
      { q: 'If a = 3 cm and b = 4 cm, what is c?', include: [['5 cm', '5cm']] },
      { q: 'Which side is the hypotenuse?', include: [['opposite the right angle', 'longest']] },
    ],
    unknown: 'Who proved the theorem first in India?',
    terms: [['hypotenuse'], ['square', 'c²', 'a² + b²']],
    keep: ['c² = a² + b²'],
    formula: 'c² = a² + b²',
    search: { q: 'hypotenuse longest side', label: 'Whiteboard' },
  },
];

// Questions about Bright Board itself, answered from its help (the product knowledge base).
export const HELP = [
  { q: 'Is private chat recorded?', include: [['never', 'not recorded', 'is not', 'isn’t', "isn't"]] },
  { q: 'How do I share a recording?', include: [['link']] },
  { q: 'Can a downloaded recording be recalled?', include: [['cannot', 'can\'t', 'not']] },
  { q: 'Which layouts can I split the board into?', include: [['60/40', '2 × 2', '2x2', '50/50']] },
  { q: 'How do I fix a rough circle into a clean shape?', include: [['hold', 'still']] },
  { q: 'Which file types can I import?', include: [['pdf'], ['docx', 'word', 'xlsx', 'excel']] },
  { q: 'Does Astra use a paid AI service?', include: [['no paid', 'does not', "doesn't", 'not use', 'no ai']] },
  { q: 'Can Astra read my handwriting?', include: [['not', 'cannot', "can't"]] },
  { q: 'How is attendance timed?', include: [['server']] },
  { q: 'How do students check in when they are in the room?', include: [['qr']] },
  { q: 'What does Low bandwidth do?', include: [['video quality', 'lower']] },
  { q: 'What happens when two devices save the same board?', include: [['both', 'copy', 'copies']] },
  { q: 'Can I undo something Astra added?', include: [['undo']] },
  { q: 'Does the audience see my chat panel?', include: [['never', 'not', "don't", "doesn't"]] },
  { q: 'How do I move the BR button with the keyboard?', include: [['arrow']] },
];
export const HELP_UNKNOWN = [
  'What is the price of a Bright Board licence?',
  'How do I connect Bright Board to Moodle?',
  'Which 3D models come with Bright Board?',
  'How do I print attendance on paper?',
  'Can Bright Board stream to YouTube?',
];
