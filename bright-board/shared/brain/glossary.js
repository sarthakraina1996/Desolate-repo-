// Bright Board's own list of school words: what the built-in AI answers "what is…" from when nothing on the
// board says it. Written for this app. Each line: word | Hindi | subject | meaning | other names | experiment.
const LIST = `
Photosynthesis|प्रकाश संश्लेषण|Biology|The way green plants make food: they use sunlight, water and carbon dioxide to make glucose, and give out oxygen.|prakash sanshleshan|photosynthesis
Respiration|श्वसन|Biology|The way living cells release energy from food, usually using oxygen and giving out carbon dioxide and water.|cellular respiration, shwasan|
Transpiration|वाष्पोत्सर्जन|Biology|The loss of water as vapour from a plant, mostly through the tiny pores of its leaves.|vashpotsarjan|
Osmosis|परासरण|Biology|The movement of water through a partly permeable membrane from a weaker solution to a stronger one.|parasaran|osmosis
Diffusion|विसरण|Biology|The spreading of particles from where there are many of them to where there are few.|visaran|
Cell|कोशिका|Biology|The smallest unit of a living thing that can carry out the activities of life.|living cell, cells, koshika|
Nucleus of a cell|केंद्रक|Biology|The part of a cell that holds its DNA and controls what the cell does.|cell nucleus, kendrak|
Mitochondria|माइटोकॉन्ड्रिया|Biology|The parts of a cell where most of its energy is released from food.|mitochondrion|
Chloroplast|हरितलवक|Biology|The part of a plant cell that contains chlorophyll and where photosynthesis happens.|chloroplasts|
Chlorophyll|पर्णहरित|Biology|The green substance in plants that takes in light for photosynthesis.||
Tissue|ऊतक|Biology|A group of similar cells that work together to do one job.|tissues|
Organ|अंग|Biology|A part of the body made of different tissues that does a particular job, such as the heart.|organs|
Heart|हृदय|Biology|The muscular organ that pumps blood round the body.|human heart, hriday, dil|
Digestion|पाचन|Biology|The breaking down of food into small, simple substances that the body can absorb.|digestive system, pachan|food
Enzyme|एंजाइम|Biology|A substance, usually a protein, that speeds up a reaction in a living thing without being used up.|enzymes|enzymes
Gene|जीन|Biology|A piece of DNA that carries the instruction for a feature and is passed from parents to their young.|genes|genetics
Heredity|आनुवंशिकता|Biology|The passing of features from parents to their young.|inheritance, genetics, anuvanshikta|genetics
DNA|डीएनए|Biology|The long molecule in cells that carries the instructions for how a living thing is built and works.|deoxyribonucleic acid|
Evolution|विकास|Biology|The slow change in the inherited features of living things over many generations.||
Natural selection|प्राकृतिक चयन|Biology|The process by which living things better suited to their surroundings survive and leave more young.||
Ecosystem|पारिस्थितिकी तंत्र|Biology|All the living things in a place together with the non-living things around them, and how they affect each other.||
Food chain|खाद्य शृंखला|Biology|A line of living things in which each one is food for the next, starting with a plant or another producer.|khadya shrinkhala|
Producer|उत्पादक|Biology|A living thing that makes its own food, such as a green plant.|producers|
Decomposer|अपघटक|Biology|A living thing, such as a fungus or a bacterium, that breaks down dead plants and animals.|decomposers|
Habitat|आवास|Biology|The place where a plant or an animal naturally lives.||
Adaptation|अनुकूलन|Biology|A feature that helps a living thing to survive in the place where it lives.||
Pollination|परागण|Biology|The carrying of pollen from the male part of a flower to the female part of a flower.|paragan|
Germination|अंकुरण|Biology|The first growth of a seed into a new plant.|ankuran|
Bacteria|जीवाणु|Biology|Very small living things made of one cell without a nucleus; some are useful and some cause disease.|bacterium, jeevanu|
Virus|विषाणु|Biology|A very tiny particle that can make copies of itself only inside a living cell, and often causes disease.|viruses, vishanu|
Vertebrate|कशेरुकी|Biology|An animal with a backbone.|vertebrates|
Invertebrate|अकशेरुकी|Biology|An animal without a backbone.|invertebrates|
Mammal|स्तनधारी|Biology|A warm-blooded animal with hair or fur that feeds its young on milk.|mammals|
Vitamin|विटामिन|Biology|A substance the body needs in very small amounts to stay healthy.|vitamins|
Protein|प्रोटीन|Biology|A nutrient that the body uses for growth and repair.|proteins|
Carbohydrate|कार्बोहाइड्रेट|Biology|A nutrient, such as starch or sugar, that gives the body energy.|carbohydrates, carbs|
Neuron|तंत्रिका कोशिका|Biology|A cell that carries messages as electrical signals in the nervous system.|nerve cell, neurons|
Hormone|हार्मोन|Biology|A chemical messenger made in one part of the body and carried in the blood to act on another part.|hormones|
Atom|परमाणु|Chemistry|The smallest particle of an element that still is that element. It has a nucleus with electrons around it.|atoms, parmanu|atom
Molecule|अणु|Chemistry|Two or more atoms joined together by chemical bonds.|molecules, anu|
Element|तत्व|Chemistry|A pure substance made of only one kind of atom.|elements, chemical element, tatva|elements
Compound|यौगिक|Chemistry|A substance made of two or more elements joined chemically in a fixed ratio.|compounds, yaugik|
Mixture|मिश्रण|Chemistry|Two or more substances put together but not joined chemically, so that they can be separated again.|mixtures, mishran|
Solution|विलयन|Chemistry|An even mixture formed when one substance dissolves in another, such as salt in water.|solutions, vilayan|
Solute|विलेय|Chemistry|The substance that is dissolved in a solution.||
Solvent|विलायक|Chemistry|The substance in which the solute dissolves.||
Proton|प्रोटॉन|Chemistry|A particle with a positive charge in the nucleus of an atom.|protons|atom
Neutron|न्यूट्रॉन|Chemistry|A particle with no charge in the nucleus of an atom.|neutrons|atom
Electron|इलेक्ट्रॉन|Chemistry|A very light particle with a negative charge that moves around the nucleus of an atom.|electrons|atom
Atomic number|परमाणु क्रमांक|Chemistry|The number of protons in the nucleus of an atom.||elements
Isotope|समस्थानिक|Chemistry|Atoms of the same element with the same number of protons but different numbers of neutrons.|isotopes|atom
Ion|आयन|Chemistry|An atom or a group of atoms with an electric charge because it has lost or gained electrons.|ions|
Valency|संयोजकता|Chemistry|The number of bonds an atom of an element usually forms.|valence, sanyojakta|
Ionic bond|आयनिक बंध|Chemistry|The bond formed when electrons pass from one atom to another and the oppositely charged ions attract.|ionic bonding|
Covalent bond|सहसंयोजक बंध|Chemistry|The bond formed when two atoms share a pair of electrons.|covalent bonding|
Acid|अम्ल|Chemistry|A substance that gives hydrogen ions in water and has a pH below 7.|acids, aml|ph
Base|क्षार|Chemistry|A substance that neutralises an acid. A base that dissolves in water is called an alkali and has a pH above 7.|bases, alkali, kshar|ph
pH|पीएच|Chemistry|A number, usually from 0 to 14, that tells how acidic or alkaline a solution is. Pure water is 7 at 25 °C.|ph scale, ph value|ph
Neutralisation|उदासीनीकरण|Chemistry|The reaction of an acid with a base to give a salt and water.|neutralization|titration
Titration|अनुमापन|Chemistry|A way to find the strength of a solution by adding another of known strength until they have just reacted.||titration
Salt|लवण|Chemistry|A compound formed when an acid reacts with a base, such as sodium chloride.|salts, lavan|
Oxidation|उपचयन|Chemistry|Gain of oxygen, or loss of electrons, in a reaction.||
Reduction|अपचयन|Chemistry|Loss of oxygen, or gain of electrons, in a reaction.||
Rusting|जंग लगना|Chemistry|The slow reaction of iron with oxygen and water that makes flaky brown rust.|rust, jang|
Corrosion|संक्षारण|Chemistry|The slow eating away of a metal by reaction with air, water or other substances.||metals
Electrolysis|विद्युत अपघटन|Chemistry|The breaking up of a compound, melted or in solution, by passing an electric current through it.||electrolysis
Catalyst|उत्प्रेरक|Chemistry|A substance that changes the speed of a reaction without being used up itself.|catalysts|rate
Exothermic reaction|ऊष्माक्षेपी अभिक्रिया|Chemistry|A reaction that gives out heat.|exothermic|
Endothermic reaction|ऊष्माशोषी अभिक्रिया|Chemistry|A reaction that takes in heat.|endothermic|
Periodic table|आवर्त सारणी|Chemistry|A table of all the elements in order of atomic number, with similar elements in the same column.|avart sarni|elements
Metal|धातु|Chemistry|An element that is usually shiny and conducts heat and electricity well.|metals, dhatu|metals
Alloy|मिश्रधातु|Chemistry|A mixture of a metal with one or more other elements, such as steel or brass.|alloys|
Evaporation|वाष्पीकरण|Chemistry|The change of a liquid into a gas at its surface, below its boiling point.|vashpikaran|states
Condensation|संघनन|Chemistry|The change of a gas into a liquid when it cools.|sanghanan|states
Sublimation|ऊर्ध्वपातन|Chemistry|The change of a solid straight into a gas without becoming a liquid.||
Boiling point|क्वथनांक|Chemistry|The temperature at which a liquid boils. For pure water it is 100 °C at normal air pressure.||states
Melting point|गलनांक|Chemistry|The temperature at which a solid turns into a liquid. For ice it is 0 °C at normal air pressure.||states
States of matter|पदार्थ की अवस्थाएँ|Chemistry|The forms in which matter is found; the common ones are solid, liquid and gas.|solid liquid gas|states
Mole|मोल|Chemistry|The amount of a substance that contains about 6.022 × 10²³ particles.|moles, avogadro number|
Hydrocarbon|हाइड्रोकार्बन|Chemistry|A compound made only of hydrogen and carbon.|hydrocarbons|
Force|बल|Physics|A push or a pull. It can change how an object moves or its shape, and is measured in newtons.|bal|force
Gravity|गुरुत्वाकर्षण|Physics|The force that pulls objects with mass towards each other, such as the pull of the Earth on us.|gravitation, gravitational force, gurutvakarshan|
Friction|घर्षण|Physics|The force that opposes one surface sliding over another.|gharshan|force
Mass|द्रव्यमान|Physics|The amount of matter in an object, measured in kilograms.|dravyaman|
Weight|भार|Physics|The force with which gravity pulls an object, measured in newtons.||
Speed|चाल|Physics|How far something moves in a given time: distance divided by time.|chaal|motion
Velocity|वेग|Physics|Speed in a given direction.|veg|motion
Acceleration|त्वरण|Physics|How quickly velocity changes: the change in velocity divided by the time taken.|tvaran|motion
Momentum|संवेग|Physics|The mass of a moving object multiplied by its velocity.|sanveg|
Inertia|जड़त्व|Physics|The tendency of an object to stay at rest or keep moving as it is unless a force acts on it.|jadatva|
Newton's first law|न्यूटन का पहला नियम|Physics|An object stays at rest, or keeps moving in a straight line at the same speed, unless an unbalanced force acts on it.|first law of motion, newtons first law, law of inertia|
Newton's second law|न्यूटन का दूसरा नियम|Physics|The force on an object of constant mass equals its mass multiplied by its acceleration: F = m a.|second law of motion, newtons second law|force
Newton's third law|न्यूटन का तीसरा नियम|Physics|When one object pushes another, the second pushes back with an equal force in the opposite direction.|third law of motion, newtons third law|
Work|कार्य|Physics|Force multiplied by the distance moved in the direction of the force, measured in joules.|work done|
Energy|ऊर्जा|Physics|The ability to do work, measured in joules.|urja|
Kinetic energy|गतिज ऊर्जा|Physics|The energy an object has because it is moving: half its mass times its speed squared.|gatij urja|
Potential energy|स्थितिज ऊर्जा|Physics|Energy stored because of an object's position or shape, such as that of a lifted stone.|sthitij urja|
Power|शक्ति|Physics|How fast work is done or energy is used, measured in watts.|shakti|
Pressure|दाब|Physics|Force divided by the area it acts on, measured in pascals.|daab|gas
Density|घनत्व|Physics|Mass divided by volume: how much matter is packed into a space.|ghanatva|floating
Buoyancy|उत्प्लावन बल|Physics|The upward push of a liquid or a gas on an object in it.|upthrust, buoyant force, archimedes principle|floating
Lever|उत्तोलक|Physics|A bar that turns about a fixed point and helps to lift or move a load.|levers, uttolak|lever
Pendulum|लोलक|Physics|A weight hung from a fixed point so that it can swing to and fro.|lolak|pendulum
Electric current|विद्युत धारा|Physics|The flow of electric charge round a circuit, measured in amperes.|current, vidyut dhara|circuit
Voltage|विभवांतर|Physics|The energy given to each unit of charge between two points of a circuit, measured in volts.|potential difference|circuit
Resistance|प्रतिरोध|Physics|How much something opposes an electric current, measured in ohms.|resistor, pratirodh|circuit
Ohm's law|ओम का नियम|Physics|At a steady temperature, the current through a conductor is proportional to the voltage across it: V = I R.|ohms law|circuit
Conductor|चालक|Physics|A material that lets electricity or heat pass through it easily.|conductors|
Insulator|कुचालक|Physics|A material that does not let electricity or heat pass through it easily.|insulators|
Electromagnet|विद्युत चुंबक|Physics|A coil of wire that acts as a magnet while a current flows through it.|electromagnets|magnet
Magnet|चुंबक|Physics|An object that attracts iron and has a north pole and a south pole.|magnets, magnetism, chumbak|magnet
Reflection|परावर्तन|Physics|The bouncing back of light, sound or another wave from a surface.|reflection of light, paravartan|optics
Refraction|अपवर्तन|Physics|The bending of light when it passes from one material into another in which its speed is different.|refraction of light, apvartan|refraction
Dispersion|प्रकाश का विक्षेपण|Physics|The splitting of white light into its colours, as by a prism.|dispersion of light|prism
Total internal reflection|पूर्ण आंतरिक परावर्तन|Physics|The complete reflection of light inside a denser material when it meets the edge at more than the critical angle.|critical angle|refraction
Convex lens|उत्तल लेंस|Physics|A lens that is thicker in the middle and brings parallel rays of light together.|converging lens|optics
Concave lens|अवतल लेंस|Physics|A lens that is thinner in the middle and spreads parallel rays of light apart.|diverging lens|optics
Focal length|फोकस दूरी|Physics|The distance from the centre of a lens or mirror to the point where parallel rays meet or seem to meet.||optics
Wave|तरंग|Physics|A disturbance that carries energy from one place to another without carrying matter.|waves, tarang|waves
Frequency|आवृत्ति|Physics|The number of waves or swings in one second, measured in hertz.|avritti|waves
Wavelength|तरंगदैर्ध्य|Physics|The distance from one crest of a wave to the next.||waves
Amplitude|आयाम|Physics|The greatest distance of a wave or a swing from its rest position.||waves
Echo|प्रतिध्वनि|Physics|A sound heard again after it bounces off a surface.|echoes, pratidhvani|
Temperature|तापमान|Physics|How hot or cold something is, measured with a thermometer.|tapman|
Conduction|चालन|Physics|The passing of heat through a material without the material itself moving along.||
Convection|संवहन|Physics|The carrying of heat by the movement of a liquid or a gas.||
Radiation|विकिरण|Physics|Energy that travels as waves or particles, such as the heat and light that reach us from the Sun.||
Prime number|अभाज्य संख्या|Maths|A whole number greater than 1 that can be divided exactly only by 1 and by itself.|prime numbers, primes, abhajya sankhya|
Composite number|भाज्य संख्या|Maths|A whole number greater than 1 that has more than two factors.|composite numbers|
Even number|सम संख्या|Maths|A whole number that can be divided exactly by 2.|even numbers, sam sankhya|
Odd number|विषम संख्या|Maths|A whole number that cannot be divided exactly by 2.|odd numbers, visham sankhya|
Factor|गुणनखंड|Maths|A number that divides another number exactly.|factors, gunankhand|
Multiple|गुणज|Maths|The result of multiplying a number by a whole number.|multiples|array
HCF|महत्तम समापवर्तक|Maths|The greatest number that divides each of the given numbers exactly.|highest common factor, gcd, greatest common divisor|
LCM|लघुत्तम समापवर्त्य|Maths|The smallest number that each of the given numbers divides exactly.|lowest common multiple, least common multiple|
Fraction|भिन्न|Maths|A number that shows parts of a whole, written with one number over another, such as 3/4.|fractions, bhinn|fraction
Decimal|दशमलव|Maths|A way of writing parts of a whole with a point, such as 0.75.|decimals, dashamlav|
Percentage|प्रतिशत|Maths|A number out of one hundred.|percent, percentages, pratishat|
Ratio|अनुपात|Maths|A comparison of two amounts, such as 2 : 3.|ratios, anupat|
Average|औसत|Maths|The sum of a set of numbers divided by how many there are. It is also called the mean.|mean, arithmetic mean, ausat|
Median|माध्यिका|Maths|The middle value when a set of numbers is put in order.||
Mode|बहुलक|Maths|The value that occurs most often in a set.||
Probability|प्रायिकता|Maths|A number from 0 to 1 that says how likely something is to happen.|chance|chance
Perimeter|परिमाप|Maths|The total distance round the edge of a flat shape.|parimap|area
Area|क्षेत्रफल|Maths|The amount of flat space inside a shape, measured in square units.|kshetrafal|area
Volume|आयतन|Maths|The amount of space a solid takes up, measured in cubic units.|aayatan|
Angle|कोण|Maths|The amount of turn between two lines that meet at a point, measured in degrees.|angles, kon|angles
Right angle|समकोण|Maths|An angle of 90 degrees.|samkon|angles
Acute angle|न्यून कोण|Maths|An angle smaller than 90 degrees.||angles
Obtuse angle|अधिक कोण|Maths|An angle greater than 90 degrees and smaller than 180 degrees.||angles
Parallel lines|समांतर रेखाएँ|Maths|Straight lines in one plane that never meet and stay the same distance apart.|parallel|
Triangle|त्रिभुज|Maths|A flat shape with three straight sides. Its angles add up to 180 degrees.|triangles, tribhuj|angles
Pythagoras' theorem|पाइथागोरस प्रमेय|Maths|In a right-angled triangle, the square on the longest side equals the sum of the squares on the other two: a² + b² = c².|pythagoras theorem, pythagorean theorem, pythagoras|pythagoras
Circumference|परिधि|Maths|The distance round a circle: 2 × π × radius.|paridhi|slices
Radius|त्रिज्या|Maths|The distance from the centre of a circle to its edge.|trijya|
Diameter|व्यास|Maths|The distance across a circle through its centre. It is twice the radius.|vyas|
Pi|पाई|Maths|The circumference of any circle divided by its diameter: about 3.14159.||slices
Polygon|बहुभुज|Maths|A flat closed shape with straight sides.|polygons|
Symmetry|सममिति|Maths|When one half of a shape matches the other half exactly, or the shape looks the same after a turn.||
Variable|चर|Maths|A letter that stands for a number that can change or is not yet known.|variables|scales
Equation|समीकरण|Maths|A statement that two expressions are equal, such as 2x + 3 = 11.|equations, samikaran|scales
Quadratic equation|द्विघात समीकरण|Maths|An equation whose highest power is the square of the unknown, such as x² − 5x + 6 = 0.|quadratic, quadratics|parabola
Integer|पूर्णांक|Maths|A whole number that can be positive, negative or zero.|integers|jumps
Rational number|परिमेय संख्या|Maths|A number that can be written as one integer over another that is not zero.|rational numbers|
Irrational number|अपरिमेय संख्या|Maths|A real number that cannot be written as one integer over another, such as √2 or π.|irrational numbers|
Sine|ज्या|Maths|In a right-angled triangle, the side opposite an angle divided by the longest side.|sin|unit-circle
Noun|संज्ञा|English|A word that names a person, a place, a thing or an idea.|nouns, sangya|
Pronoun|सर्वनाम|English|A word used in place of a noun, such as he, she, it or they.|pronouns, sarvanam|
Verb|क्रिया|English|A word that shows an action or a state, such as run or is.|verbs, kriya|
Adjective|विशेषण|English|A word that describes a noun.|adjectives, visheshan|
Adverb|क्रिया विशेषण|English|A word that tells more about a verb, an adjective or another adverb, such as quickly.|adverbs|
Preposition|पूर्वसर्ग|English|A word such as in, on or under that shows how a noun is related to other words.|prepositions|
Conjunction|समुच्चयबोधक|English|A word that joins words or sentences, such as and or but.|conjunctions|
Synonym|पर्यायवाची|English|A word with the same or nearly the same meaning as another.|synonyms, paryayvachi|
Antonym|विलोम|English|A word with the opposite meaning to another.|antonyms, opposite words, vilom|
Simile|उपमा|English|A comparison that uses like or as, such as as brave as a lion.|similes|
Metaphor|रूपक|English|A comparison that says one thing is another, without like or as.|metaphors|
Tense|काल|English|The form of a verb that shows when something happens: past, present or future.|tenses|
Climate|जलवायु|Geography|The usual weather of a place over many years.|jalvayu|
Weather|मौसम|Geography|The state of the air at a place and time: hot or cold, wet or dry, windy or calm.|mausam|
Water cycle|जल चक्र|Geography|The movement of water from the Earth into the air and back again by evaporation, condensation and rain.|jal chakra|
Latitude|अक्षांश|Geography|How far north or south of the equator a place is, measured in degrees.|latitudes, akshansh|
Longitude|देशांतर|Geography|How far east or west of the prime meridian a place is, measured in degrees.|longitudes, deshantar|
Equator|भूमध्य रेखा|Geography|The imaginary line round the middle of the Earth, halfway between the poles.|bhumadhya rekha|
Volcano|ज्वालामुखी|Geography|An opening in the Earth's crust through which lava, ash and gases can come out.|volcanoes, jwalamukhi|
Earthquake|भूकंप|Geography|A shaking of the ground, most often caused by sudden movement of rocks in the Earth's crust.|earthquakes, bhukamp|
Erosion|अपरदन|Geography|The wearing away and carrying off of rock and soil by water, wind or ice.|soil erosion|
Monsoon|मानसून|Geography|A seasonal wind that brings heavy rain to places such as India for part of the year.|monsoons|
Atmosphere|वायुमंडल|Geography|The layer of gases round the Earth.|vayumandal|
Ozone layer|ओज़ोन परत|Geography|The part of the upper atmosphere where ozone takes in most of the Sun's harmful ultraviolet rays.|ozone|
Global warming|वैश्विक तापन|Geography|The rise in the average temperature of the Earth, mainly because of greenhouse gases that people release.||
Greenhouse effect|ग्रीनहाउस प्रभाव|Geography|The warming of the Earth by gases such as carbon dioxide that hold back some of its heat.||
Solar system|सौर मंडल|Geography|The Sun together with the planets, moons and smaller bodies that move round it.|saur mandal|
Eclipse|ग्रहण|Geography|The hiding of the Sun or the Moon when the Sun, the Earth and the Moon come into line.|solar eclipse, lunar eclipse, grahan|
Democracy|लोकतंत्र|Civics|A kind of government in which the people choose those who govern, usually by voting.|loktantra|
Constitution|संविधान|Civics|The basic rules by which a country is governed.|samvidhan|
Republic|गणराज्य|Civics|A country whose head is chosen and is not a king or a queen.||
Parliament|संसद|Civics|The group of people, mostly elected, who make the laws of a country.|sansad|
Fundamental rights|मौलिक अधिकार|Civics|Basic rights that a country's constitution promises to its people.|maulik adhikar|
Algorithm|एल्गोरिदम|Computing|A set of clear steps for solving a problem.|algorithms|
Computer|कंप्यूटर|Computing|A machine that takes in data, works on it by following a program and gives out results.|computers|
Hardware|हार्डवेयर|Computing|The parts of a computer that can be touched.||
Software|सॉफ्टवेयर|Computing|The programs that tell a computer what to do.||
Binary|द्विआधारी|Computing|A way of writing numbers with only the digits 0 and 1.|binary number, binary numbers|
Internet|इंटरनेट|Computing|The worldwide network that joins computers and other devices together.||
`;
export const fold = (s) => String(s).normalize('NFKC').toLowerCase().replace(/[’‘'`]/g, '').replace(/\p{M}*\u093c/gu, (m) => m.replace('\u093c', '')).replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
export const GLOSSARY = LIST.trim().split('\n').map((l) => {
  const [word, hindi, subject, meaning, also, sim] = l.split('|');
  return { word, hindi, subject, meaning, sim: sim || null, names: [...new Set([word, hindi, ...also.split(',')].map(fold).filter(Boolean))] };
});
const BY = new Map();
for (const g of GLOSSARY) for (const n of g.names) if (!BY.has(n)) BY.set(n, g);

// The entry for a word, whole: "osmosis", "the mole", "photo synthesis". Never a guess at a different word.
export function meaningOf(topic) {
  const t = fold(topic).replace(/^(a|an|the) /, '');
  if (!t) return null;
  return BY.get(t) || BY.get(t.replace(/s$/, '')) || BY.get(t.replace(/ /g, '')) || null;
}
// Every listed word a text uses, in the order it uses them.
export function wordsIn(text, max = 6) {
  const t = ` ${fold(text)} `, out = new Map();
  for (const [n, g] of BY) { const i = t.indexOf(` ${n} `); if (i >= 0 && n.length > 2 && (!out.has(g) || i < out.get(g))) out.set(g, i); }
  const found = [...out].sort((a, b) => a[1] - b[1]).map(([g]) => g);
  // "Work", "kriya" and other words of grammar are everyday words too: one alone says nothing about the subject.
  return found.filter((g) => g.subject !== 'English' || found.length === 1 || found.filter((x) => x.subject === 'English').length > 1).slice(0, max);
}
