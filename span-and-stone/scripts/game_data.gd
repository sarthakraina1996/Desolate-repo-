extends RefCounted
## Static game content: structure types, real landmark projects, skills,
## careers, life options and the story events that can happen on site.

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

# ---------------------------------------------------------------------------
# Structure types. "min"/"max" are practical main-span limits in metres,
# roughly following real-world engineering practice.
# ---------------------------------------------------------------------------
const BRIDGE_TYPES = {
	"beam": {"name": "Beam / Girder", "min": 0, "max": 80, "skill": "", "piers": true, "cost": 0.85,
		"desc": "Girders resting on piers. Cheap and quick, but needs many supports in the water."},
	"truss": {"name": "Truss", "min": 20, "max": 300, "skill": "", "piers": true, "cost": 0.95,
		"desc": "Triangulated steel frames that spread loads efficiently. The workhorse of railways."},
	"arch": {"name": "Arch", "min": 30, "max": 550, "skill": "arch_design", "piers": false, "cost": 1.05,
		"desc": "Pushes loads outward into strong abutments. Elegant and very stiff."},
	"cantilever": {"name": "Cantilever", "min": 100, "max": 550, "skill": "steel_structures", "piers": false, "cost": 1.05,
		"desc": "Huge balanced arms built out from towers without falsework. Think Forth Bridge."},
	"cable_stayed": {"name": "Cable-stayed", "min": 150, "max": 1100, "skill": "cable_dynamics", "piers": false, "cost": 1.0,
		"desc": "Cables run straight from towers to the deck. Modern, economical for medium-long spans."},
	"suspension": {"name": "Suspension", "min": 300, "max": 3300, "skill": "suspension", "piers": false, "cost": 1.1,
		"desc": "The deck hangs from two great main cables. The only way to cross the widest straits."},
}

# suit = how well the dam type fits "<valley>_<foundation>" (0..1)
const DAM_TYPES = {
	"embankment": {"name": "Embankment (earth/rock-fill)", "skill": "", "cost": 0.85, "max_h": 300,
		"suit": {"wide_soft": 1.0, "wide_rock": 0.85, "narrow_soft": 0.8, "narrow_rock": 0.7},
		"desc": "A massive mound of compacted earth and rock. Tolerates soft foundations and wide valleys."},
	"gravity": {"name": "Concrete gravity", "skill": "", "cost": 1.1, "max_h": 300,
		"suit": {"wide_soft": 0.35, "wide_rock": 1.0, "narrow_soft": 0.3, "narrow_rock": 0.9},
		"desc": "Holds the water back by sheer weight. Needs solid rock underneath."},
	"buttress": {"name": "Buttress", "skill": "hydraulics", "cost": 0.9, "max_h": 200,
		"suit": {"wide_soft": 0.3, "wide_rock": 1.0, "narrow_soft": 0.25, "narrow_rock": 0.8},
		"desc": "A sloping slab braced by a row of buttresses. Uses far less concrete across wide valleys."},
	"arch": {"name": "Thin arch", "skill": "arch_dam", "cost": 0.75, "max_h": 300,
		"suit": {"wide_soft": 0.1, "wide_rock": 0.25, "narrow_soft": 0.1, "narrow_rock": 1.0},
		"desc": "A curved concrete shell that pushes the water load into the canyon walls."},
	"arch_gravity": {"name": "Arch-gravity", "skill": "mass_concrete", "cost": 1.0, "max_h": 300,
		"suit": {"wide_soft": 0.25, "wide_rock": 0.65, "narrow_soft": 0.25, "narrow_rock": 1.0},
		"desc": "Curved and massive: resists water both by arching and by weight. Hoover Dam's design."},
}

const CONDITIONS = {
	"seismic": {"name": "Seismic zone", "skill": "seismic"},
	"wind": {"name": "High winds", "skill": "wind_tunnel"},
	"deep_water": {"name": "Deep water", "skill": "marine"},
	"navigation": {"name": "Shipping lane", "skill": "marine"},
	"soft_soil": {"name": "Soft soil", "skill": "geotechnics"},
	"remote": {"name": "Remote site", "skill": "project_mgmt"},
}
const BRIDGE_CONDS = ["wind", "seismic", "deep_water", "soft_soil", "navigation", "remote"]
const DAM_CONDS = ["seismic", "remote", "soft_soil"]

# ---------------------------------------------------------------------------
# Skills. One point per level. "req" is a prerequisite skill id.
# ---------------------------------------------------------------------------
const SKILLS = [
	{"id": "cad", "name": "Advanced CAD", "level": 1, "req": "", "desc": "Precise digital models. +4 design quality on every project."},
	{"id": "hydraulics", "name": "Hydraulics", "level": 1, "req": "", "desc": "Unlocks Buttress dams. +3 quality on all dams."},
	{"id": "geotechnics", "name": "Geotechnics", "level": 2, "req": "", "desc": "Handles Soft soil sites safely."},
	{"id": "arch_design", "name": "Arch Design", "level": 2, "req": "", "desc": "Unlocks Arch bridges (30-550 m spans)."},
	{"id": "public_speaking", "name": "Public Speaking", "level": 2, "req": "", "desc": "+50% fame gains and better TV appearances."},
	{"id": "steel_structures", "name": "Steel Structures", "level": 3, "req": "", "desc": "Unlocks Cantilever bridges. +3 quality on truss bridges."},
	{"id": "project_mgmt", "name": "Project Management", "level": 3, "req": "", "desc": "Projects take 15% less time. Handles Remote sites."},
	{"id": "negotiation", "name": "Negotiation", "level": 3, "req": "", "desc": "+20% on every project fee and better brand deals."},
	{"id": "seismic", "name": "Seismic Design", "level": 4, "req": "", "desc": "Handles Seismic zones (base isolation, ductile joints)."},
	{"id": "wind_tunnel", "name": "Wind Tunnel Testing", "level": 4, "req": "", "desc": "Handles High winds. Remember Tacoma Narrows (1940)."},
	{"id": "arch_dam", "name": "Arch Dam Theory", "level": 4, "req": "hydraulics", "desc": "Unlocks thin Arch dams for narrow rock canyons."},
	{"id": "crisis_pr", "name": "Crisis PR", "level": 4, "req": "", "desc": "All reputation losses are halved."},
	{"id": "cable_dynamics", "name": "Cable Dynamics", "level": 5, "req": "steel_structures", "desc": "Unlocks Cable-stayed bridges (150-1100 m)."},
	{"id": "marine", "name": "Marine Foundations", "level": 5, "req": "", "desc": "Handles Deep water and Shipping lanes (caissons, cofferdams)."},
	{"id": "leadership", "name": "Leadership", "level": 5, "req": "", "desc": "30% less stress from work. Unlocks crew-rallying choices."},
	{"id": "mass_concrete", "name": "Mass Concrete", "level": 6, "req": "arch_dam", "desc": "Unlocks Arch-gravity dams, like Hoover Dam."},
	{"id": "suspension", "name": "Suspension Systems", "level": 6, "req": "cable_dynamics", "desc": "Unlocks Suspension bridges (300-3300 m)."},
	{"id": "mega_projects", "name": "Mega-Project Delivery", "level": 8, "req": "project_mgmt", "desc": "+8 quality on landmark projects."},
]

# ---------------------------------------------------------------------------
# Real landmark structures. You get to lead (a version of) each one.
# size = main span (bridges) or height (dams), in metres.
# ---------------------------------------------------------------------------
const LANDMARKS = [
	{"id": "pontchartrain", "name": "Lake Pontchartrain Causeway", "kind": "bridge", "real_type": "beam",
		"location": "Louisiana, USA", "year": "1956", "size": 17, "valley": "wide", "foundation": "soft",
		"conditions": ["soft_soil"], "difficulty": 44, "months": 10, "budget": 46.0,
		"fee": 25000, "rep": 12, "fame": 10, "xp": 220, "req_level": 2, "req_rep": 5,
		"fact": "Nearly 38 km of short concrete spans. For part of the crossing you cannot see land in any direction."},
	{"id": "fort_peck", "name": "Fort Peck Dam", "kind": "dam", "real_type": "embankment",
		"location": "Montana, USA", "year": "1940", "size": 76, "valley": "wide", "foundation": "soft",
		"conditions": ["soft_soil", "remote"], "difficulty": 50, "months": 14, "budget": 110.0,
		"fee": 40000, "rep": 13, "fame": 10, "xp": 260, "req_level": 3, "req_rep": 12,
		"fact": "One of the largest hydraulically-filled earth dams ever built. A slide in 1938 killed eight workers."},
	{"id": "sydney", "name": "Sydney Harbour Bridge", "kind": "bridge", "real_type": "arch",
		"location": "Sydney, Australia", "year": "1932", "size": 503, "valley": "wide", "foundation": "rock",
		"conditions": ["navigation", "deep_water"], "difficulty": 60, "months": 18, "budget": 250.0,
		"fee": 70000, "rep": 15, "fame": 14, "xp": 320, "req_level": 4, "req_rep": 22,
		"fact": "'The Coathanger'. Its two half-arches were built out from each shore, held back by cables, until they met in 1930."},
	{"id": "brooklyn", "name": "Brooklyn Bridge", "kind": "bridge", "real_type": "suspension",
		"location": "New York, USA", "year": "1883", "size": 486, "valley": "wide", "foundation": "soft",
		"conditions": ["navigation", "deep_water"], "difficulty": 64, "months": 20, "budget": 300.0,
		"fee": 90000, "rep": 16, "fame": 15, "xp": 350, "req_level": 5, "req_rep": 30,
		"fact": "John Roebling died before work began. His son Washington was crippled by caisson disease, so Emily Warren Roebling carried his instructions to the site for over a decade."},
	{"id": "hoover", "name": "Hoover Dam", "kind": "dam", "real_type": "arch_gravity",
		"location": "Nevada / Arizona, USA", "year": "1936", "size": 221, "valley": "narrow", "foundation": "rock",
		"conditions": ["remote"], "difficulty": 66, "months": 20, "budget": 500.0,
		"fee": 100000, "rep": 16, "fame": 15, "xp": 360, "req_level": 5, "req_rep": 32,
		"fact": "Poured in interlocking blocks cooled by pipes of chilled water. Left alone, the concrete would have taken over a century to cool."},
	{"id": "forth", "name": "Forth Bridge", "kind": "bridge", "real_type": "cantilever",
		"location": "Firth of Forth, Scotland", "year": "1890", "size": 521, "valley": "wide", "foundation": "rock",
		"conditions": ["wind", "navigation"], "difficulty": 70, "months": 22, "budget": 400.0,
		"fee": 130000, "rep": 17, "fame": 16, "xp": 400, "req_level": 6, "req_rep": 38,
		"fact": "Designed in the shadow of the 1879 Tay Bridge disaster, it was deliberately massive against wind. Now a UNESCO World Heritage Site."},
	{"id": "contra", "name": "Contra (Verzasca) Dam", "kind": "dam", "real_type": "arch",
		"location": "Ticino, Switzerland", "year": "1965", "size": 220, "valley": "narrow", "foundation": "rock",
		"conditions": ["remote"], "difficulty": 72, "months": 18, "budget": 300.0,
		"fee": 150000, "rep": 17, "fame": 18, "xp": 420, "req_level": 7, "req_rep": 42,
		"fact": "A thin concrete arch wedged into a granite gorge. Its crest hosted the famous 220 m bungee jump in a 1995 spy film."},
	{"id": "itaipu", "name": "Itaipu Dam", "kind": "dam", "real_type": "buttress",
		"location": "Brazil / Paraguay", "year": "1984", "size": 196, "valley": "wide", "foundation": "rock",
		"conditions": ["remote"], "difficulty": 74, "months": 26, "budget": 3000.0,
		"fee": 200000, "rep": 18, "fame": 18, "xp": 460, "req_level": 7, "req_rep": 45,
		"fact": "The Parana river was diverted through a 2 km channel to build it. For decades it produced more electricity per year than any plant on Earth."},
	{"id": "golden_gate", "name": "Golden Gate Bridge", "kind": "bridge", "real_type": "suspension",
		"location": "San Francisco, USA", "year": "1937", "size": 1280, "valley": "wide", "foundation": "rock",
		"conditions": ["wind", "seismic", "deep_water"], "difficulty": 80, "months": 26, "budget": 900.0,
		"fee": 300000, "rep": 20, "fame": 25, "xp": 520, "req_level": 8, "req_rep": 52,
		"fact": "The longest suspension span in the world when it opened. 'International Orange' was chosen so it would stand out in the fog."},
	{"id": "millau", "name": "Millau Viaduct", "kind": "bridge", "real_type": "cable_stayed",
		"location": "Tarn valley, France", "year": "2004", "size": 342, "valley": "wide", "foundation": "rock",
		"conditions": ["wind"], "difficulty": 78, "months": 20, "budget": 500.0,
		"fee": 280000, "rep": 19, "fame": 22, "xp": 500, "req_level": 8, "req_rep": 55,
		"fact": "Its tallest mast reaches 343 m, taller than the Eiffel Tower. Wind screens protect drivers crossing high above the valley."},
	{"id": "three_gorges", "name": "Three Gorges Dam", "kind": "dam", "real_type": "gravity",
		"location": "Hubei, China", "year": "2006", "size": 181, "valley": "wide", "foundation": "rock",
		"conditions": ["seismic"], "difficulty": 84, "months": 30, "budget": 30000.0,
		"fee": 450000, "rep": 20, "fame": 25, "xp": 600, "req_level": 9, "req_rep": 60,
		"fact": "The world's largest power station by installed capacity. Over a million people were relocated for its reservoir."},
	{"id": "chenab", "name": "Chenab Rail Bridge", "kind": "bridge", "real_type": "arch",
		"location": "Jammu & Kashmir, India", "year": "2022", "size": 467, "valley": "narrow", "foundation": "rock",
		"conditions": ["seismic", "wind", "remote"], "difficulty": 86, "months": 28, "budget": 1300.0,
		"fee": 420000, "rep": 21, "fame": 24, "xp": 620, "req_level": 9, "req_rep": 62,
		"fact": "The world's highest railway arch bridge. Its deck stands 359 m above the river, higher than the Eiffel Tower."},
	{"id": "akashi", "name": "Akashi Kaikyo Bridge", "kind": "bridge", "real_type": "suspension",
		"location": "Kobe, Japan", "year": "1998", "size": 1991, "valley": "wide", "foundation": "rock",
		"conditions": ["seismic", "wind", "deep_water"], "difficulty": 90, "months": 30, "budget": 4000.0,
		"fee": 600000, "rep": 22, "fame": 28, "xp": 700, "req_level": 10, "req_rep": 70,
		"fact": "The 1995 Kobe earthquake moved its towers apart during construction, stretching the main span by almost a metre."},
	{"id": "canakkale", "name": "1915 Canakkale Bridge", "kind": "bridge", "real_type": "suspension",
		"location": "Dardanelles, Turkey", "year": "2022", "size": 2023, "valley": "wide", "foundation": "rock",
		"conditions": ["seismic", "wind", "deep_water", "navigation"], "difficulty": 96, "months": 28, "budget": 2800.0,
		"fee": 1000000, "rep": 25, "fame": 30, "xp": 800, "req_level": 12, "req_rep": 80,
		"fact": "The longest suspension span in the world: 2,023 m, chosen to honour the Turkish Republic's centenary in 2023."},
]

# ---------------------------------------------------------------------------
# Everyday job-board work, generated from templates.
# ---------------------------------------------------------------------------
const JOB_TEMPLATES = [
	{"name": "Footbridge over the {river}", "kind": "bridge", "tier": 1, "size": [12, 40]},
	{"name": "Highway Overpass, Route {num}", "kind": "bridge", "tier": 1, "size": [30, 70]},
	{"name": "Check Dam at {town} Creek", "kind": "dam", "tier": 1, "size": [5, 15]},
	{"name": "Canal Weir, {town}", "kind": "dam", "tier": 1, "size": [6, 18]},
	{"name": "Rail Viaduct at {town}", "kind": "bridge", "tier": 2, "size": [60, 180]},
	{"name": "{river} River Road Bridge", "kind": "bridge", "tier": 2, "size": [100, 260]},
	{"name": "{town} Irrigation Dam", "kind": "dam", "tier": 2, "size": [25, 70]},
	{"name": "{valley} Hydroelectric Dam", "kind": "dam", "tier": 3, "size": [70, 160]},
	{"name": "{city} Harbour Crossing", "kind": "bridge", "tier": 3, "size": [250, 700]},
	{"name": "{city} Estuary Bridge", "kind": "bridge", "tier": 4, "size": [500, 1200]},
	{"name": "{valley} Pumped-Storage Dam", "kind": "dam", "tier": 4, "size": [120, 250]},
]
const TIERS = {
	1: {"level": 1, "difficulty": [26, 36], "months": [2, 5], "budget": [0.5, 4.0], "fee": [1500, 4000], "rep": [3, 6], "fame": [0, 2], "xp": [45, 70]},
	2: {"level": 3, "difficulty": [40, 52], "months": [4, 8], "budget": [8.0, 60.0], "fee": [5000, 12000], "rep": [5, 9], "fame": [1, 4], "xp": [80, 120]},
	3: {"level": 5, "difficulty": [55, 68], "months": [6, 12], "budget": [80.0, 400.0], "fee": [15000, 40000], "rep": [7, 12], "fame": [3, 7], "xp": [130, 190]},
	4: {"level": 8, "difficulty": [66, 80], "months": [9, 16], "budget": [400.0, 1500.0], "fee": [40000, 100000], "rep": [9, 15], "fame": [5, 10], "xp": [200, 280]},
}
const RIVERS = ["Ashford", "Kestrel", "Morrow", "Silverrun", "Brannock", "Elder", "Tamsin", "Calder"]
const TOWNS = ["Millbrook", "Fenwick", "Oakhaven", "Stonebridge", "Wrenfield", "Dunmore", "Harlow", "Ivybank"]
const VALLEYS = ["Greywater", "Eagle Pass", "Red Canyon", "Highmoor", "Coldspring", "Thornvale"]
const CITIES = ["Port Avalon", "Bayford", "New Carrick", "Marisport", "Kingsreach"]

# ---------------------------------------------------------------------------
# How a finished project turned out.
# ---------------------------------------------------------------------------
const OUTCOMES = {
	"masterpiece": {"label": "MASTERPIECE", "fee": 1.5, "rep": 1.5, "rep_flat": 2, "fame": 1.6, "xp": 1.3, "color": "ffca28"},
	"success": {"label": "SUCCESS", "fee": 1.0, "rep": 1.0, "rep_flat": 0, "fame": 1.0, "xp": 1.0, "color": "66bb6a"},
	"acceptable": {"label": "COMPLETED WITH DEFECTS", "fee": 0.8, "rep": 0.4, "rep_flat": 0, "fame": 0.4, "xp": 0.8, "color": "c0ca33"},
	"troubled": {"label": "TROUBLED", "fee": 0.4, "rep": -0.6, "rep_flat": -5, "fame": 0.2, "xp": 0.6, "color": "ffa726"},
	"failure": {"label": "FAILED INSPECTION", "fee": 0.0, "rep": -1.0, "rep_flat": -18, "fame": 0.0, "xp": 0.4, "color": "ef5350"},
	"collapse": {"label": "COLLAPSE", "fee": 0.0, "rep": -1.5, "rep_flat": -40, "fame": 0.0, "xp": 0.3, "color": "d32f2f"},
}
const HEADLINES = {
	"masterpiece": [
		"{project} hailed as a masterpiece - {name} is the name on every engineer's lips",
		"Crowds flock to {project}: critics call {name}'s design breathtaking",
		"'A once-in-a-generation structure': {project} wins international acclaim for {name}",
	],
	"success": [
		"{project} opens on time - engineers praise {name}'s solid work",
		"Ribbon cut at {project}; locals cheer engineer {name}",
		"{project} completed on schedule under {name}",
	],
	"acceptable": [
		"{project} opens with minor defects; {name}'s team promises fixes",
		"Mixed reviews as {project} opens - 'it works', says {name}",
	],
	"troubled": [
		"Cracks, delays and lawsuits: {project} turns into a headache for {name}",
		"Commuters fume as {project} closes for emergency repairs",
	],
	"failure": [
		"{project} FAILS final safety inspection - {name} under fire",
		"Inspectors refuse to certify {project}; questions grow over {name}",
	],
	"collapse": [
		"DISASTER: {project} collapses - investigators question engineer {name}",
		"TRAGEDY AT {project}: the nation demands answers from {name}",
	],
}

# ---------------------------------------------------------------------------
# Career, employers and the good life.
# ---------------------------------------------------------------------------
const CAREERS = [
	{"title": "Unemployed Graduate", "salary": 0, "level": 0, "rep": -999},
	{"title": "Junior Engineer", "salary": 3200, "level": 1, "rep": -999},
	{"title": "Engineer", "salary": 5000, "level": 3, "rep": 10},
	{"title": "Senior Engineer", "salary": 7800, "level": 5, "rep": 25},
	{"title": "Lead Engineer", "salary": 11500, "level": 7, "rep": 40},
	{"title": "Chief Engineer", "salary": 17000, "level": 9, "rep": 60},
	{"title": "Founder & Principal", "salary": 26000, "level": 10, "rep": 65},
]
const FOUND_FIRM_COST = 250000

const FIRMS = [
	{"name": "Halvorsen & Pike Consulting", "chance": 0.55, "min_rep": -70, "mult": 1.0,
		"desc": "A small regional firm: culverts, footbridges and road repairs. Always short of staff."},
	{"name": "Meridian Civil Works", "chance": 0.35, "min_rep": -20, "mult": 1.1,
		"desc": "Mid-size contractor famous for its rail viaducts."},
	{"name": "Tidewater Hydro Engineering", "chance": 0.25, "min_rep": 0, "mult": 1.15,
		"desc": "Dam and water specialists with projects on three continents."},
	{"name": "Atlas Global Infrastructure", "chance": 0.12, "min_rep": 10, "mult": 1.3,
		"desc": "The giant. Mega-bridges, mega-dams, mega-egos."},
]
const REJECTIONS = [
	"\"Thank you for your interest. We have decided to proceed with other candidates.\"",
	"\"Your CV was impressive, but we are looking for someone with more experience.\"",
	"No reply. Three weeks later an automated email says the position has been filled.",
	"\"Unfortunately the role has been frozen due to budget cuts.\"",
]

const HOUSING = [
	{"name": "Parents' spare room", "rent": 200, "happy": -6},
	{"name": "Shared flat", "rent": 800, "happy": 0},
	{"name": "City apartment", "rent": 1800, "happy": 7},
	{"name": "Townhouse", "rent": 3500, "happy": 13},
	{"name": "Waterfront villa", "rent": 7500, "happy": 19},
	{"name": "Sky penthouse", "rent": 14000, "happy": 25},
]
const VEHICLES = [
	{"name": "Bicycle", "price": 0, "upkeep": 10, "happy": 0},
	{"name": "Used hatchback", "price": 6000, "upkeep": 180, "happy": 3},
	{"name": "Family sedan", "price": 28000, "upkeep": 350, "happy": 6},
	{"name": "Electric SUV", "price": 65000, "upkeep": 500, "happy": 10},
	{"name": "Italian sports car", "price": 240000, "upkeep": 1800, "happy": 15},
]
const LIFESTYLES = [
	{"name": "Frugal", "cost": 500, "happy": -6, "stress": 1},
	{"name": "Comfortable", "cost": 1400, "happy": 4, "stress": 0},
	{"name": "Lavish", "cost": 5000, "happy": 12, "stress": -2},
]
const VACATIONS = [
	{"name": "Camping trip", "cost": 600, "stress": 20, "happy": 3},
	{"name": "Beach holiday", "cost": 3000, "stress": 40, "happy": 6},
	{"name": "Luxury world tour", "cost": 25000, "stress": 75, "happy": 12},
]
const CHARITY = [
	{"name": "Fund engineering scholarships", "cost": 10000, "rep": 3, "fame": 1},
	{"name": "Rebuild a flood-hit village's bridges", "cost": 100000, "rep": 12, "fame": 5},
]

const BRANDS = [
	{"name": "Titan Watches", "product": "chronograph", "shady": false},
	{"name": "IronGrip Boots", "product": "work boot", "shady": false},
	{"name": "Northline Motors", "product": "pickup truck", "shady": false},
	{"name": "Granite Mutual", "product": "home insurance", "shady": false},
	{"name": "Cascade Energy", "product": "energy drink", "shady": false},
	{"name": "QuickSet Cement", "product": "'5-minute' cement", "shady": true},
	{"name": "LuckyBuild Casino", "product": "online casino", "shady": true},
]

const FLAVOR = {
	"bridge": [
		"Surveyors stake out the alignment.",
		"Cofferdams are pumped dry for the foundations.",
		"Concrete pours continue around the clock.",
		"Steel sections arrive by barge.",
		"Welders work through the night on the deck.",
		"A load test goes smoothly.",
		"Painters begin the first protective coat.",
	],
	"dam": [
		"The river is diverted through a bypass tunnel.",
		"Excavators strip the abutments down to bedrock.",
		"Grout curtains are injected into the foundation.",
		"Concrete blocks rise another few metres.",
		"Cooling pipes are laid in the fresh concrete.",
		"Spillway gates are lifted into place.",
		"Instruments show the foundation behaving well.",
	],
}

# ---------------------------------------------------------------------------
# Events during construction. Effect keys:
#   quality, cost (fraction of budget), months, risk, scandal (chance 0..1),
#   rep, fame, money, stress, xp, corrupt, msg,
#   inspect (special), bribe_money (special),
#   chance + fail  (roll: success applies the rest, otherwise "fail")
# "req" on a choice needs that skill. "types" limits an event to structure types.
# ---------------------------------------------------------------------------
const BUILD_EVENTS = [
	{"id": "storm", "kinds": ["any"], "title": "Storm Front",
		"body": "Meteorologists warn of a violent storm heading for the site. The crew looks to you.",
		"choices": [
			{"text": "Halt work and secure the site (+1 month)", "eff": {"months": 1, "rep": 1, "msg": "The storm passes. Nobody is hurt and the site is intact."}},
			{"text": "Keep working through it", "eff": {"chance": 0.6, "stress": 4, "msg": "The crew grits their teeth and the storm blows over.",
				"fail": {"quality": -8, "rep": -4, "stress": 12, "msg": "Scaffolding collapses in the gale. Two workers are injured."}}},
		]},
	{"id": "price_spike", "kinds": ["any"], "title": "Material Prices Spike",
		"body": "A supplier crisis pushes steel and cement prices up 15% overnight.",
		"choices": [
			{"text": "Absorb the extra cost", "eff": {"cost": 0.06}},
			{"text": "Switch to a cheaper, uncertified supplier", "eff": {"quality": -8, "risk": 6, "scandal": 0.05, "msg": "The cheap steel arrives. Some of it looks... rusty."}},
		]},
	{"id": "strike", "kinds": ["any"], "title": "Workers Walk Out",
		"body": "The construction crew strikes over long shifts and low pay.",
		"choices": [
			{"text": "Negotiate a fair raise", "eff": {"cost": 0.04, "rep": 3, "msg": "The union shakes your hand. Morale is up."}},
			{"text": "Bring in replacement workers", "eff": {"rep": -6, "stress": 5, "quality": -3, "msg": "Work resumes, but the papers call you a strike-breaker."}},
			{"text": "Wait it out (+2 months)", "eff": {"months": 2}},
			{"text": "Rally the crew personally", "req": "leadership", "eff": {"rep": 4, "stress": 4, "quality": 3, "msg": "Your speech on the site works. The crew returns, fired up."}},
		]},
	{"id": "inspection", "kinds": ["any"], "title": "Surprise Inspection",
		"body": "A government safety inspector arrives unannounced and asks for the books.",
		"choices": [
			{"text": "Open the books and give a full tour", "eff": {"inspect": true}},
			{"text": "Slip the inspector an envelope ($5,000)", "eff": {"money": -5000, "corrupt": 1, "scandal": 0.15, "msg": "The inspector pockets the envelope and signs without looking."}},
		]},
	{"id": "journalist", "kinds": ["any"], "title": "TV Crew on Site",
		"body": "Channel 9 wants to film a feature on your project for the evening news.",
		"choices": [
			{"text": "Give them a full site tour", "eff": {"chance": 0.75, "fame": 4, "msg": "The segment is a hit. Viewers love the hard hats and big machines.",
				"fail": {"fame": 2, "rep": -4, "msg": "The camera catches a worker without a harness. Awkward."}}},
			{"text": "Politely decline", "eff": {"msg": "The crew films the site from the road instead."}},
			{"text": "Charm them on camera", "req": "public_speaking", "eff": {"fame": 7, "rep": 2, "msg": "Your explanation of load paths goes viral."}},
		]},
	{"id": "design_flaw", "kinds": ["any"], "title": "A Junior Finds an Error",
		"body": "A junior engineer nervously points out a mistake in the load calculations for one section.",
		"choices": [
			{"text": "Redesign the section properly (+1 month)", "eff": {"cost": 0.05, "months": 1, "quality": 8, "rep": 1, "msg": "You thank the junior publicly. The fix makes the structure stronger."}},
			{"text": "It's within tolerance - ignore it", "eff": {"quality": -10, "risk": 15, "msg": "The junior looks unconvinced, but says nothing more."}},
			{"text": "Fix it quietly at night", "eff": {"cost": 0.02, "quality": 4, "stress": 6, "msg": "Long nights, but the error is gone and nobody knows."}},
		]},
	{"id": "geology", "kinds": ["any"], "title": "Bad Ground",
		"body": "Drilling reveals a weak pocket of fractured rock right under a main foundation.",
		"choices": [
			{"text": "Dig deeper foundations (+1 month)", "eff": {"cost": 0.07, "months": 1, "quality": 5}},
			{"text": "Grout it and hope", "eff": {"chance": 0.5, "msg": "The grout holds. Lucky.",
				"fail": {"quality": -12, "risk": 10, "msg": "Settlement monitors start creeping. Not good."}}},
			{"text": "Re-engineer the footings", "req": "geotechnics", "eff": {"cost": 0.02, "quality": 8, "msg": "Your geotechnical redesign turns the problem into a strength."}},
		]},
	{"id": "accident", "kinds": ["any"], "title": "Accident on Site",
		"body": "A crane drops its load. A worker is seriously injured.",
		"choices": [
			{"text": "Stop work for a full investigation (+1 month)", "eff": {"months": 1, "rep": 3, "stress": 8, "quality": 2, "msg": "The investigation leads to better safety rules on every site."}},
			{"text": "Pay the family quietly and keep going ($8,000)", "eff": {"money": -8000, "corrupt": 1, "scandal": 0.2, "msg": "The family signs a non-disclosure agreement. For now."}},
		]},
	{"id": "protest", "kinds": ["dam"], "title": "Villagers Blockade the Road",
		"body": "Families who will lose their homes to the new reservoir blockade the access road.",
		"choices": [
			{"text": "Hold town-hall meetings, raise compensation (+1 month)", "eff": {"cost": 0.04, "months": 1, "rep": 5}},
			{"text": "Call the police to clear the road", "eff": {"rep": -8, "fame": 3, "msg": "The footage of the evictions is all over the evening news."}},
			{"text": "Add fish ladders and a heritage relocation plan", "eff": {"cost": 0.06, "rep": 7, "fame": 3, "msg": "Environmental groups praise your plan."}},
		]},
	{"id": "heatwave", "kinds": ["dam"], "title": "Heatwave",
		"body": "A record heatwave threatens to crack freshly poured concrete as it cures.",
		"choices": [
			{"text": "Pour at night with ice-chilled water", "eff": {"cost": 0.03, "quality": 3}},
			{"text": "Pour as normal", "eff": {"chance": 0.5, "msg": "The concrete cures fine.",
				"fail": {"quality": -10, "risk": 8, "msg": "Thermal cracks appear in several blocks."}}},
		]},
	{"id": "flutter", "kinds": ["bridge"], "types": ["suspension", "cable_stayed", "arch"], "title": "The Deck Starts to Dance",
		"body": "In strong wind the half-built deck oscillates. Everyone remembers the Tacoma Narrows Bridge, which shook itself apart in 1940.",
		"choices": [
			{"text": "Install tuned dampers", "eff": {"cost": 0.03, "quality": 6}},
			{"text": "Run wind-tunnel tests and reshape the deck", "req": "wind_tunnel", "eff": {"quality": 10, "xp": 30, "msg": "A streamlined deck section solves it elegantly."}},
			{"text": "Ignore it, it's normal", "eff": {"quality": -8, "risk": 20}},
		]},
	{"id": "kickback", "kinds": ["any"], "title": "A Generous Offer",
		"body": "A contractor offers you a 'consulting fee' of {bribe} to approve their inflated invoices.",
		"choices": [
			{"text": "Refuse and report them", "eff": {"rep": 4, "xp": 15, "msg": "The contractor is charged. Your integrity gets noticed."}},
			{"text": "Refuse quietly", "eff": {"msg": "You hand back the envelope."}},
			{"text": "Take the money", "eff": {"bribe_money": true, "cost": 0.05, "scandal": 0.2, "msg": "The money lands in your account. The invoices sail through."}},
		]},
	{"id": "innovation", "kinds": ["any"], "title": "A Bold Idea",
		"body": "Your team proposes an untested construction technique that could save weeks.",
		"choices": [
			{"text": "Try it", "eff": {"chance": 0.55, "quality": 12, "xp": 40, "fame": 3, "msg": "It works brilliantly. Trade journals want to write about it.",
				"fail": {"quality": -6, "cost": 0.04, "msg": "It doesn't work. Crews spend weeks undoing it."}}},
			{"text": "Stick to the proven plan", "eff": {"msg": "Slow and steady."}},
		]},
	{"id": "celebrity", "kinds": ["any"], "title": "Lights, Camera...",
		"body": "A pop star wants to film a music video on your half-finished structure.",
		"choices": [
			{"text": "Allow it", "eff": {"chance": 0.8, "fame": 6, "msg": "The video gets 40 million views. Your structure is famous.",
				"fail": {"fame": 4, "months": 1, "rep": -2, "msg": "The shoot overruns and work stops for weeks."}}},
			{"text": "Refuse - this is a construction site", "eff": {"rep": 1}},
		]},
]
