extends Node
## Global game state and rules. Registered as the "Game" autoload.
## The UI (main.gd) reads this state, calls actions, and shows the popups
## that actions push onto `pending`.

signal changed

const D = preload("res://scripts/game_data.gd")
const SAVE_PATH := "user://span_and_stone_save.dat"
const START_AGE := 22
const RETIRE_AGE := 67
const START_YEAR := 2026
const BANKRUPT_AT := -50000
const MAX_LEVEL := 15

const SAVE_KEYS = [
	"player_name", "specialization", "grade", "months_elapsed", "money", "loan",
	"reputation", "fame", "level", "xp", "skill_points", "skills", "stress", "happiness",
	"housing", "vehicle", "lifestyle", "career", "employer", "employer_mult", "applied",
	"first_job_done", "completed", "landmarks_done", "news", "endorsements", "corruption",
	"charity_cooldown", "job_board", "current", "stats", "debt_warned",
]

# --- Player state ---
var player_name := "Alex"
var specialization := "generalist"   # bridges / dams / generalist
var grade := "B"
var months_elapsed := 0
var money := 0
var loan := 0
var reputation := 0      # -100 .. 100: do people trust your work?
var fame := 0            # 0 .. 100: how often you're on TV
var level := 1
var xp := 0
var skill_points := 0
var skills: Array = []
var stress := 20
var happiness := 60
var housing := 0
var vehicle := 0
var lifestyle := 1
var career := 0
var employer := ""
var employer_mult := 1.0
var applied: Array = []
var first_job_done := false
var completed: Array = []
var landmarks_done: Array = []
var news: Array = []
var endorsements: Array = []
var corruption := 0
var charity_cooldown := 0
var job_board: Array = []
var current: Dictionary = {}
var stats: Dictionary = {}
var debt_warned := false

# --- Not saved ---
var game_over := ""      # "", "retired", "bankrupt", "arrested"
var pending: Array = []  # popups for the UI: {title, body, choices:[{text, fn, disabled}]}
var rng := RandomNumberGenerator.new()


func _ready() -> void:
	rng.randomize()


# ===========================================================================
# New game / save / load
# ===========================================================================
func new_game(pname: String, spec: String, grd: String) -> void:
	player_name = pname.strip_edges() if pname.strip_edges() != "" else "Alex"
	specialization = spec
	grade = grd
	months_elapsed = 0
	money = 1500
	loan = 30000
	reputation = {"A": 5, "B": 2, "C": 0}[grd]
	fame = 5 if grd == "C" else 0
	level = 1
	xp = 0
	skill_points = 2 if spec == "generalist" else 1
	skills = []
	stress = 35 if grd == "A" else 20
	happiness = 55
	housing = 0
	vehicle = 0
	lifestyle = 0
	career = 0
	employer = ""
	employer_mult = 1.0
	applied = []
	first_job_done = false
	completed = []
	landmarks_done = []
	news = []
	endorsements = []
	corruption = 0
	charity_cooldown = 0
	job_board = []
	current = {}
	stats = {"projects": 0, "masterpieces": 0, "collapses": 0, "earned": 0, "fired": 0, "scandals": 0}
	debt_warned = false
	game_over = ""
	pending = []
	add_news("Graduation day: %s earns a degree in Civil Engineering" % player_name)
	changed.emit()


func has_save() -> bool:
	return FileAccess.file_exists(SAVE_PATH)


func save_game() -> void:
	if game_over != "":
		return
	var data := {}
	for k in SAVE_KEYS:
		data[k] = get(k)
	var f := FileAccess.open(SAVE_PATH, FileAccess.WRITE)
	if f:
		f.store_var(data)
		f.close()


func load_game() -> bool:
	if not has_save():
		return false
	var f := FileAccess.open(SAVE_PATH, FileAccess.READ)
	if f == null:
		return false
	var data = f.get_var()
	f.close()
	if not data is Dictionary:
		return false
	for k in data:
		if k in SAVE_KEYS:
			set(k, data[k])
	game_over = ""
	pending = []
	changed.emit()
	return true


func delete_save() -> void:
	if has_save():
		DirAccess.remove_absolute(SAVE_PATH)


# ===========================================================================
# Small helpers
# ===========================================================================
func get_age() -> int:
	return START_AGE + floori(months_elapsed / 12.0)


func date_string() -> String:
	var m := 5 + months_elapsed   # the story starts in June
	return "%s %d" % [D.MONTH_NAMES[m % 12], START_YEAR + floori(m / 12.0)]


func fmt(n) -> String:
	var v := int(n)
	var s := str(absi(v))
	var out := ""
	while s.length() > 3:
		out = "," + s.substr(s.length() - 3) + out
		s = s.substr(0, s.length() - 3)
	return ("-" if v < 0 else "") + s + out


func add_news(text: String) -> void:
	news.push_front(text)
	if news.size() > 40:
		news.resize(40)


func popup(title: String, body: String, choices: Array = []) -> void:
	if choices.is_empty():
		choices = [{"text": "OK"}]
	pending.append({"title": title, "body": body, "choices": choices})


func rep_label() -> String:
	if reputation >= 75: return "Legendary"
	if reputation >= 50: return "Renowned"
	if reputation >= 25: return "Respected"
	if reputation >= 5: return "Known"
	if reputation > -5: return "Unknown"
	if reputation > -25: return "Questionable"
	if reputation > -50: return "Disreputable"
	if reputation > -75: return "Notorious"
	return "Infamous"


func fame_label() -> String:
	if fame >= 80: return "Household name"
	if fame >= 55: return "Celebrity"
	if fame >= 30: return "Well known"
	if fame >= 10: return "Noticed"
	return "Nobody"


func add_rep(n: float) -> int:
	var v := int(round(n))
	if v < 0 and has_skill("crisis_pr"):
		v = int(round(v * 0.5))
	var before := reputation
	reputation = clampi(reputation + v, -100, 100)
	return reputation - before


func add_fame(n: float) -> int:
	var v := n
	if v > 0 and has_skill("public_speaking"):
		v *= 1.5
	var before := fame
	fame = clampi(fame + int(round(v)), 0, 100)
	return fame - before


func add_xp(n: int) -> void:
	xp += n
	while xp >= xp_to_next() and level < MAX_LEVEL:
		xp -= xp_to_next()
		level += 1
		skill_points += 1
		popup("Level Up!", "You reached level %d and gained a skill point.\nVisit the Skills tab to learn something new." % level)
	if level >= MAX_LEVEL:
		xp = mini(xp, xp_to_next())


func xp_to_next() -> int:
	return 80 + level * 40


# ===========================================================================
# Skills
# ===========================================================================
func has_skill(id: String) -> bool:
	return id in skills


func skill_info(id: String) -> Dictionary:
	for s in D.SKILLS:
		if s.id == id:
			return s
	return {}


func skill_name(id: String) -> String:
	var s := skill_info(id)
	return s.get("name", id)


func can_learn(id: String) -> bool:
	var s := skill_info(id)
	if s.is_empty() or has_skill(id) or skill_points <= 0:
		return false
	if level < int(s.level):
		return false
	return s.req == "" or has_skill(s.req)


func learn(id: String) -> void:
	if not can_learn(id):
		return
	skills.append(id)
	skill_points -= 1
	changed.emit()


# ===========================================================================
# Money and the monthly clock
# ===========================================================================
func salary() -> int:
	if career == 0:
		return 0
	return int(D.CAREERS[career].salary * employer_mult)


func endorsement_income() -> int:
	var total := 0
	for e in endorsements:
		total += int(e.monthly)
	return total


func monthly_breakdown() -> Dictionary:
	var b := {}
	b["Salary"] = salary()
	if not endorsements.is_empty():
		b["Brand deals"] = endorsement_income()
	b["Rent: " + D.HOUSING[housing].name] = -int(D.HOUSING[housing].rent)
	b["Upkeep: " + D.VEHICLES[vehicle].name] = -int(D.VEHICLES[vehicle].upkeep)
	b["Living costs (" + D.LIFESTYLES[lifestyle].name + ")"] = -int(D.LIFESTYLES[lifestyle].cost)
	if loan > 0:
		b["Student loan"] = -mini(400, loan)
	if money < 0:
		b["Overdraft interest"] = -int(abs(money) * 0.02)
	return b


func monthly_net() -> int:
	var total := 0
	var b := monthly_breakdown()
	for k in b:
		total += int(b[k])
	return total


## Advances the calendar one month: pays salary and bills, updates stress and
## mood, ticks brand deals and may raise a random life / media event.
func monthly_tick(working: bool, allow_random := true, work_stress := 0.0) -> void:
	months_elapsed += 1
	var b := monthly_breakdown()
	for k in b:
		money += int(b[k])
	if loan > 0:
		loan -= mini(400, loan)
		if loan == 0:
			popup("Debt Free!", "You made the last payment on your student loan. It feels amazing.")
			happiness = mini(100, happiness + 10)

	# Stress and mood
	var ds := float(D.LIFESTYLES[lifestyle].stress)
	if working:
		ds += work_stress
	else:
		ds -= 10.0
	if housing >= 3:
		ds -= 1.0
	stress = clampi(stress + int(round(ds)), 0, 100)
	var target := 50 + int(D.HOUSING[housing].happy) + int(D.VEHICLES[vehicle].happy) \
		+ int(D.LIFESTYLES[lifestyle].happy) - int(stress * 0.35)
	if reputation >= 50:
		target += 5
	elif reputation <= -40:
		target -= 8
	happiness = clampi(int(lerpf(happiness, clampi(target, 0, 100), 0.35)), 0, 100)

	if charity_cooldown > 0:
		charity_cooldown -= 1
	if fame > 10 and rng.randf() < 0.3:
		fame -= 1   # the news cycle moves on
	_tick_endorsements()

	# Burnout
	if stress >= 90 and rng.randf() < 0.3:
		stress = 55
		var extra := ""
		if not current.is_empty():
			current.quality -= 8
			current.months += 1
			extra = " Your project loses a month and suffers from your absence."
		popup("Burnout", "You collapse at your desk from exhaustion. The doctor orders weeks of rest." + extra)
		allow_random = false

	if money < 0 and not debt_warned:
		debt_warned = true
		popup("Overdrawn", "Your bank account is in the red. The bank charges 2%% interest a month on overdrafts.\nBelow -$%s you will be declared bankrupt." % fmt(-BANKRUPT_AT))
	elif money >= 0:
		debt_warned = false

	if money < BANKRUPT_AT:
		game_over = "bankrupt"
	elif get_age() >= RETIRE_AGE and current.is_empty():
		game_over = "retired"

	if allow_random and game_over == "":
		_random_event()
	changed.emit()


func _tick_endorsements() -> void:
	var keep: Array = []
	for e in endorsements:
		e.months_left -= 1
		if reputation < 0 and rng.randf() < 0.3:
			add_news("%s drops %s as brand ambassador after reputation slump" % [e.brand, player_name])
			popup("Sponsor Pulls Out", "%s has cancelled your contract. They no longer want their brand next to your name." % e.brand)
			continue
		if e.months_left > 0:
			keep.append(e)
	endorsements = keep


# ===========================================================================
# Job hunting and career
# ===========================================================================
func firm_odds(i: int) -> float:
	var f = D.FIRMS[i]
	if reputation < int(f.min_rep):
		return 0.0
	var o: float = f.chance + {"A": 0.25, "B": 0.1, "C": -0.05}[grade] + reputation * 0.006 + (level - 1) * 0.05
	return clampf(o, 0.02, 0.97)


func apply_to_firm(i: int) -> void:
	if i in applied:
		return
	applied.append(i)
	var f = D.FIRMS[i]
	if rng.randf() < firm_odds(i):
		_hire(f.name, f.mult)
	else:
		popup("Application: " + f.name, D.REJECTIONS[rng.randi() % D.REJECTIONS.size()])
	changed.emit()


func join_public_works() -> void:
	if reputation <= -90:
		popup("Rejected", "Even the City Public Works Department won't touch your name now.")
		return
	_hire("City Public Works Dept.", 0.85)
	changed.emit()


func _hire(firm_name: String, mult: float) -> void:
	employer = firm_name
	employer_mult = mult
	career = 1
	applied = []
	while career < 5 and level >= int(D.CAREERS[career + 1].level) and reputation >= int(D.CAREERS[career + 1].rep):
		career += 1
	add_news("%s joins %s as %s" % [player_name, firm_name, D.CAREERS[career].title])
	if not first_job_done:
		popup("You're Hired!", "%s offers you a job as a Junior Engineer at $%s a month.\n\nOn your first morning the boss drops a thin folder on your desk: \"A small footbridge in Riverside Park. Keep it simple, keep it safe, keep it on budget. Prove yourself.\"" % [firm_name, fmt(salary())])
	else:
		popup("Hired", "%s takes you on as %s." % [firm_name, D.CAREERS[career].title])
	generate_job_board()


func wait_month() -> void:
	applied = []
	monthly_tick(false)


func can_found_firm() -> bool:
	var f = D.CAREERS[6]
	return career == 5 and level >= int(f.level) and reputation >= int(f.rep) and money >= D.FOUND_FIRM_COST


func found_firm() -> void:
	if not can_found_firm():
		return
	money -= D.FOUND_FIRM_COST
	career = 6
	employer = "%s & Partners" % player_name.get_slice(" ", player_name.get_slice_count(" ") - 1)
	employer_mult = 1.0
	add_news("%s leaves to found their own firm, %s" % [player_name, employer])
	popup("Your Own Firm", "You sign the lease on a glass office overlooking the harbour.\n%s is open for business. Your project fees are now multiplied by 2.5." % employer)
	changed.emit()


func _career_check() -> void:
	if career == 0:
		return
	if reputation < -60:
		var msg := ""
		if career == 6:
			msg = "Clients cancel contract after contract. %s folds." % employer
		else:
			msg = "%s lets you go. Security walks you out with a cardboard box." % employer
		add_news("%s is out of a job after reputation collapse" % player_name)
		career = 0
		employer = ""
		applied = []
		stats.fired = int(stats.get("fired", 0)) + 1
		popup("Fired", msg + "\n\nYou'll need to find work again.")
		return
	if reputation < -30 and career > 1 and career < 6:
		career -= 1
		popup("Demoted", "Management has lost confidence in you. You are demoted to %s." % D.CAREERS[career].title)
		return
	var promoted := false
	while career < 5 and level >= int(D.CAREERS[career + 1].level) and reputation >= int(D.CAREERS[career + 1].rep):
		career += 1
		promoted = true
	if promoted:
		add_news("%s promoted to %s at %s" % [player_name, D.CAREERS[career].title, employer])
		popup("Promotion!", "You are promoted to %s.\nNew salary: $%s a month." % [D.CAREERS[career].title, fmt(salary())])


# ===========================================================================
# Things to do between projects
# ===========================================================================
func rest_month() -> void:
	stress = maxi(0, stress - 10)
	monthly_tick(false)


func study_month() -> void:
	money -= 800
	add_xp(35)
	monthly_tick(true, true, 2.0)


func freelance_month() -> void:
	var pay := 600 + level * 450
	money += pay
	add_xp(10)
	popup("Freelance Work", "You review drawings for a small developer and earn $%s." % fmt(pay))
	monthly_tick(true, true, 5.0)


func take_vacation(i: int) -> void:
	var v = D.VACATIONS[i]
	if not current.is_empty() or money < int(v.cost):
		return
	money -= int(v.cost)
	stress = maxi(0, stress - int(v.stress))
	happiness = mini(100, happiness + int(v.happy))
	if fame >= 30:
		add_news("Paparazzi spot engineer %s on a %s" % [player_name, String(v.name).to_lower()])
	monthly_tick(false)


func move_house(i: int) -> void:
	var h = D.HOUSING[i]
	if i == housing or money < int(h.rent):
		return
	money -= int(h.rent)   # deposit
	housing = i
	if i >= 4 and fame >= 30:
		add_news("Celebrity engineer %s moves into a %s" % [player_name, h.name.to_lower()])
		add_fame(2)
	changed.emit()


func buy_vehicle(i: int) -> void:
	var v = D.VEHICLES[i]
	var trade := int(D.VEHICLES[vehicle].price * 0.5)
	if i == vehicle or money + trade < int(v.price):
		return
	money += trade - int(v.price)
	vehicle = i
	if i == 4:
		add_fame(2)
	changed.emit()


func set_lifestyle(i: int) -> void:
	lifestyle = i
	changed.emit()


func donate(i: int) -> void:
	var c = D.CHARITY[i]
	if charity_cooldown > 0 or money < int(c.cost):
		return
	money -= int(c.cost)
	var r := add_rep(c.rep)
	add_fame(c.fame)
	charity_cooldown = 6
	add_news("%s donates $%s: %s" % [player_name, fmt(c.cost), c.name.to_lower()])
	popup("Giving Back", "%s.\nReputation %+d." % [c.name, r])
	changed.emit()


func pay_loan() -> void:
	var p := mini(loan, maxi(0, money))
	money -= p
	loan -= p
	if loan == 0 and p > 0:
		popup("Debt Free!", "You paid off your student loan in one go.")
	changed.emit()


func can_retire() -> bool:
	return get_age() >= 50 or successful_landmarks() >= 6


func retire() -> void:
	if current.is_empty():
		game_over = "retired"
		changed.emit()


# ===========================================================================
# Projects
# ===========================================================================
func generate_job_board() -> void:
	job_board = []
	if career == 0:
		return
	if not first_job_done:
		job_board.append({
			"id": "tutorial", "name": "Riverside Park Footbridge", "kind": "bridge", "size": 24,
			"valley": "wide", "foundation": "rock", "conditions": [], "difficulty": 22, "months": 2,
			"budget": 0.6, "fee": 1500, "rep": 5, "fame": 1, "xp": 80, "landmark": false,
			"real_type": "", "location": "", "year": "",
			"fact": "Your boss: \"Keep it simple, keep it safe, keep it on budget.\" (Tip: a beam bridge is perfect for a 24 m span.)",
		})
		return
	var max_tier := 1
	for t in D.TIERS:
		if level >= int(D.TIERS[t].level):
			max_tier = maxi(max_tier, t)
	var count := 3
	if reputation < -30:
		max_tier = 1
		count = 2
	elif reputation >= 40:
		count = 4
	for i in count:
		job_board.append(make_regular_project(rng.randi_range(maxi(1, max_tier - 1), max_tier)))


func make_regular_project(tier: int) -> Dictionary:
	var options: Array = []
	for t in D.JOB_TEMPLATES:
		if int(t.tier) == tier:
			options.append(t)
	var tpl: Dictionary = options[rng.randi() % options.size()]
	var tr: Dictionary = D.TIERS[tier]
	var p := {}
	p.id = "job_%d" % rng.randi()
	p.name = String(tpl.name).replace("{river}", D.RIVERS[rng.randi() % D.RIVERS.size()]) \
		.replace("{town}", D.TOWNS[rng.randi() % D.TOWNS.size()]) \
		.replace("{valley}", D.VALLEYS[rng.randi() % D.VALLEYS.size()]) \
		.replace("{city}", D.CITIES[rng.randi() % D.CITIES.size()]) \
		.replace("{num}", str(rng.randi_range(4, 99)))
	p.kind = tpl.kind
	p.size = rng.randi_range(tpl.size[0], tpl.size[1])
	p.valley = "narrow" if rng.randf() < 0.5 else "wide"
	p.foundation = "soft" if rng.randf() < 0.35 else "rock"
	var pool: Array = (D.BRIDGE_CONDS if p.kind == "bridge" else D.DAM_CONDS).duplicate()
	pool.shuffle()
	p.conditions = []
	for i in rng.randi_range(0, mini(tier, 2)):
		p.conditions.append(pool[i])
	if p.kind == "bridge" and p.foundation == "soft" and not ("soft_soil" in p.conditions):
		p.conditions.append("soft_soil")
	p.difficulty = rng.randi_range(tr.difficulty[0], tr.difficulty[1]) + p.conditions.size() * 2
	p.months = rng.randi_range(tr.months[0], tr.months[1])
	p.budget = snappedf(rng.randf_range(tr.budget[0], tr.budget[1]), 0.1)
	p.fee = rng.randi_range(tr.fee[0], tr.fee[1]) / 100 * 100
	p.rep = rng.randi_range(tr.rep[0], tr.rep[1])
	p.fame = rng.randi_range(tr.fame[0], tr.fame[1])
	p.xp = rng.randi_range(tr.xp[0], tr.xp[1])
	p.landmark = false
	p.real_type = ""
	p.location = ""
	p.year = ""
	p.fact = ""
	return p


func landmark_project(lm: Dictionary) -> Dictionary:
	var p := lm.duplicate(true)
	p.landmark = true
	return p


func landmark_unlocked(lm: Dictionary) -> bool:
	return career > 0 and level >= int(lm.req_level) and reputation >= int(lm.req_rep)


func successful_landmarks() -> int:
	var n := 0
	for c in completed:
		if c.landmark and c.outcome in ["masterpiece", "success", "acceptable"]:
			n += 1
	return n


func types_for(kind: String) -> Dictionary:
	return D.BRIDGE_TYPES if kind == "bridge" else D.DAM_TYPES


func type_unlocked(kind: String, t: String) -> bool:
	var s: String = types_for(kind)[t].skill
	return s == "" or has_skill(s)


func suitability(p: Dictionary, t: String) -> float:
	if p.kind == "bridge":
		var bt: Dictionary = D.BRIDGE_TYPES[t]
		var s := float(p.size)
		var v := 1.0
		if s < float(bt.min):
			v = 0.55
		elif s > float(bt.max):
			v = 0.35 if s <= float(bt.max) * 1.2 else 0.0
		elif s > float(bt.max) * 0.85:
			v = 0.85
		if bt.piers and ("deep_water" in p.conditions) and v > 0.0:
			v -= 0.25
		return clampf(v, 0.0, 1.0)
	var dt: Dictionary = D.DAM_TYPES[t]
	var v2: float = dt.suit["%s_%s" % [p.valley, p.foundation]]
	if float(p.size) > float(dt.max_h):
		v2 *= 0.4
	return v2


func kickback_amount(p: Dictionary) -> int:
	return clampi(int(float(p.budget) * 1500.0), 3000, 2000000)


## Scores a design before construction. Returns everything the design screen shows.
func evaluate_design(p: Dictionary, d: Dictionary) -> Dictionary:
	var td: Dictionary = types_for(p.kind)[d.type]
	var notes: Array = []
	var suit := suitability(p, d.type)
	var q := suit * 55.0 + level * 2.0
	var risk := 10.0

	if suit >= 0.95:
		notes.append("Ideal structure type for this site.")
	elif suit >= 0.75:
		notes.append("A reasonable fit for this site.")
	elif suit > 0.0:
		notes.append("Poor fit: this structure type struggles here.")
	else:
		notes.append("This design CANNOT work here. It will fail.")
	if p.kind == "bridge":
		if float(p.size) < float(td.min):
			notes.append("Overkill: a %d m span is too short for a %s bridge (+30%% cost)." % [p.size, td.name])
		elif float(p.size) > float(td.max):
			notes.append("The %d m span is beyond the practical limit of %s bridges (%d m)." % [p.size, td.name, td.max])
		if td.piers and ("deep_water" in p.conditions):
			notes.append("Piers in deep water are slow and risky.")
	else:
		if p.foundation == "soft" and d.type != "embankment":
			notes.append("Concrete dams need solid rock. This site has soft ground.")
		if p.valley == "wide" and d.type in ["arch", "arch_gravity"]:
			notes.append("Arch dams need a narrow canyon to push against.")

	if specialization == "generalist":
		q += 3.0
	elif specialization == p.kind + "s":
		q += 8.0
		notes.append("Your specialization helps (+8).")
	if has_skill("cad"):
		q += 4.0
	if p.kind == "dam" and has_skill("hydraulics"):
		q += 3.0
	if d.type == "truss" and has_skill("steel_structures"):
		q += 3.0
	if p.get("landmark", false) and has_skill("mega_projects"):
		q += 8.0

	for c in p.conditions:
		var cd: Dictionary = D.CONDITIONS[c]
		if has_skill(cd.skill):
			notes.append("%s: handled by your %s skill." % [cd.name, skill_name(cd.skill)])
		else:
			q -= 8.0
			risk += 6.0
			notes.append("%s is a hazard (-8). Learn %s to handle it." % [cd.name, skill_name(cd.skill)])

	q += [-15.0, 0.0, 10.0][d.safety]
	risk += [18.0, 0.0, -8.0][d.safety]
	q += [5.0, 0.0, -10.0][d.pace]
	risk += [-3.0, 0.0, 10.0][d.pace]
	if d.kickback:
		q -= 12.0
		risk += 15.0
		notes.append("The contractor's 'fee' means cheaper materials (-12) and scandal risk.")

	var cost: float = float(td.cost) * [0.88, 1.0, 1.15][d.safety] * [1.0, 1.08, 1.2][d.style]
	if p.kind == "bridge" and float(p.size) < float(td.min):
		cost *= 1.3
	var pm := 0.85 if has_skill("project_mgmt") else 1.0
	var months := maxi(1, int(ceil(float(p.months) * [1.3, 1.0, 0.75][d.pace] * pm)))
	var authentic: bool = p.get("real_type", "") == d.type
	if authentic:
		notes.append("Authentic design: the same type as the real structure (media appeal up).")
	if stress >= 70:
		notes.append("You are exhausted (stress %d%%). Expect mistakes (-8)." % stress)

	var margin := q - float(p.difficulty)
	var confidence := clampf(50.0 + margin * 2.5, 3.0, 97.0)
	if suit <= 0.0:
		confidence = 1.0
	return {
		"suit": suit, "quality": q, "margin": margin, "confidence": confidence,
		"risk": clampf(risk - margin * 0.6, 1.0, 95.0), "cost": cost, "months": months,
		"fame_mult": [0.6, 1.0, 1.5][d.style] * (1.2 if authentic else 1.0),
		"authentic": authentic, "notes": notes,
	}


func start_project(p: Dictionary, d: Dictionary) -> void:
	var ev := evaluate_design(p, d)
	current = {
		"project": p.duplicate(true), "design": d.duplicate(), "quality": ev.quality,
		"risk": ev.risk, "cost": ev.cost, "months": ev.months, "month": 0, "scandal": 0.0,
		"log": [], "events_left": clampi(1 + floori(ev.months / 6.0), 1, 4),
		"fame_mult": ev.fame_mult, "authentic": ev.authentic, "suit": ev.suit, "done": false,
		"bribe": clampi(int(p.fee * 0.8), 2000, 500000), "kickback_money": 0,
	}
	current.log.append("Ground broken on %s." % p.name)
	if d.kickback:
		var k := kickback_amount(p)
		money += k
		corruption += 1
		current.scandal += 0.25
		current.kickback_money = k
		current.log.append("A contractor quietly wires $%s to your account." % fmt(k))
	for i in range(job_board.size() - 1, -1, -1):
		if job_board[i].id == p.id:
			job_board.remove_at(i)
	changed.emit()


func work_stress() -> float:
	var p: Dictionary = current.project
	var s: float = 0.5 + float(p.difficulty) / 35.0 + [-1.0, 0.0, 3.0][current.design.pace]
	if has_skill("leadership"):
		s *= 0.7
	return s


## One month of construction. May push an event popup for the player.
func build_month() -> void:
	if current.is_empty() or current.done:
		return
	current.month += 1
	var event_fired := false
	if current.month < current.months and current.events_left > 0 and rng.randf() < 0.33:
		event_fired = _trigger_build_event()
	if not event_fired:
		var flavor: Array = D.FLAVOR[current.project.kind]
		current.log.append("Month %d: %s" % [current.month, flavor[rng.randi() % flavor.size()]])
	monthly_tick(true, not event_fired, work_stress())
	if current.month >= current.months:
		current.done = true
	changed.emit()


func _trigger_build_event() -> bool:
	var p: Dictionary = current.project
	var pool: Array = []
	for e in D.BUILD_EVENTS:
		if not ("any" in e.kinds or p.kind in e.kinds):
			continue
		if e.has("types") and not (current.design.type in e.types):
			continue
		pool.append(e)
	if pool.is_empty():
		return false
	var e: Dictionary = pool[rng.randi() % pool.size()]
	current.events_left -= 1
	var choices: Array = []
	for ch in e.choices:
		var req: String = ch.get("req", "")
		var label: String = ch.text
		if req != "":
			label = "[%s] %s" % [skill_name(req), label]
		choices.append({"text": label, "disabled": req != "" and not has_skill(req),
			"fn": _resolve_choice.bind(e.title, ch.eff)})
	popup(e.title, String(e.body).replace("{bribe}", "$" + fmt(current.bribe)), choices)
	return true


func _resolve_choice(title: String, eff: Dictionary) -> String:
	var msg := apply_effects(eff)
	if not current.is_empty():
		current.log.append("%s: %s" % [title, msg.replace("\n\n", " ")])
	changed.emit()
	return msg


## Applies an effect dictionary (see game_data.gd) and describes the result.
func apply_effects(eff: Dictionary) -> String:
	if eff.has("chance"):
		if rng.randf() < float(eff.chance):
			var ok := eff.duplicate()
			ok.erase("chance")
			ok.erase("fail")
			return apply_effects(ok)
		return apply_effects(eff.get("fail", {}))

	var msg: String = eff.get("msg", "")
	var parts: PackedStringArray = []
	var on_site := not current.is_empty()

	if eff.get("inspect", false) and on_site:
		if current.design.kickback or current.design.safety == 0 or current.scandal >= 0.2:
			var fine := clampi(int(current.project.fee * 0.5), 2000, 200000)
			money -= fine
			add_rep(-10)
			current.scandal += 0.15
			msg = "The inspector finds corners cut. You are fined $%s and the report leaks to the press." % fmt(fine)
		else:
			add_rep(4)
			msg = "The inspector leaves impressed. A glowing report lands on your boss's desk."
	if eff.get("bribe_money", false) and on_site:
		money += int(current.bribe)
		corruption += 1
		parts.append("+$%s in your pocket" % fmt(current.bribe))

	if on_site:
		if eff.has("quality"):
			current.quality += float(eff.quality)
			parts.append("Build quality %s" % ("up" if eff.quality > 0 else "down"))
		if eff.has("cost"):
			current.cost += float(eff.cost)
			parts.append("Cost %+d%%" % int(round(eff.cost * 100)))
		if eff.has("months"):
			current.months += int(eff.months)
			parts.append("+%d month%s" % [eff.months, "s" if eff.months > 1 else ""])
		if eff.has("risk"):
			current.risk = clampf(current.risk + float(eff.risk), 1.0, 95.0)
		if eff.has("scandal"):
			current.scandal += float(eff.scandal)
	if eff.has("corrupt"):
		corruption += int(eff.corrupt)
	if eff.has("rep"):
		parts.append("Reputation %+d" % add_rep(eff.rep))
	if eff.has("fame"):
		parts.append("Fame %+d" % add_fame(eff.fame))
	if eff.has("money"):
		money += int(eff.money)
		parts.append("%s$%s" % ["+" if eff.money > 0 else "-", fmt(absi(int(eff.money)))])
	if eff.has("stress"):
		stress = clampi(stress + int(eff.stress), 0, 100)
		parts.append("Stress %+d" % int(eff.stress))
	if eff.has("happy"):
		happiness = clampi(happiness + int(eff.happy), 0, 100)
		parts.append("Mood %+d" % int(eff.happy))
	if eff.has("xp"):
		add_xp(int(eff.xp))
		parts.append("XP +%d" % int(eff.xp))

	var tail := ", ".join(parts)
	if msg != "" and tail != "":
		return msg + "\n\n" + tail
	return msg if msg != "" else (tail if tail != "" else "Nothing much changes.")


## Resolves a finished project: outcome, money, reputation, TV headline, career.
func finish_project() -> Dictionary:
	var c := current
	var p: Dictionary = c.project
	var d: Dictionary = c.design
	var score: float = c.quality - float(p.difficulty) + rng.randf_range(-10.0, 10.0)
	if stress >= 70:
		score -= 8.0
	if c.suit <= 0.0:
		score -= 40.0
	var outcome := "failure"
	if score >= 30.0:
		outcome = "masterpiece"
	elif score >= 12.0:
		outcome = "success"
	elif score >= 0.0:
		outcome = "acceptable"
	elif score >= -20.0:
		outcome = "troubled"
	elif rng.randf() < clampf(c.risk / 100.0 + 0.25, 0.05, 0.95):
		outcome = "collapse"
	var o: Dictionary = D.OUTCOMES[outcome]
	var lines: Array = []

	var fee := float(p.fee) * float(o.fee)
	if has_skill("negotiation"):
		fee *= 1.2
	if career == 6:
		fee *= 2.5
	var over: float = c.cost - 1.10
	if over > 0.0:
		var pen := add_rep(-over * 60.0)
		fee *= maxf(0.0, 1.0 - over)
		lines.append("Over budget by %d%% beyond contingency: reputation %+d, fee cut." % [int(over * 100), pen])
	elif c.cost < 0.95:
		lines.append("Delivered under budget. The client is delighted.")
		add_rep(2)

	var rep_d := add_rep(float(p.rep) * float(o.rep) + float(o.rep_flat))
	var fame_gain: float = float(p.fame) * float(o.fame) * float(c.fame_mult)
	if outcome == "collapse":
		fame_gain = 12.0   # notoriety
	var fame_d := add_fame(fame_gain)
	money += int(fee)
	stats.earned = int(stats.get("earned", 0)) + int(fee)
	add_xp(int(float(p.xp) * float(o.xp)))
	if c.authentic and outcome in ["masterpiece", "success"]:
		lines.append("Historians love that you used the same design as the original.")

	var headline: String = D.HEADLINES[outcome][rng.randi() % D.HEADLINES[outcome].size()]
	headline = headline.replace("{project}", p.name).replace("{name}", player_name)

	if outcome == "collapse":
		var fine := 20000 + int(p.fee) * 2
		money -= fine
		stats.collapses = int(stats.get("collapses", 0)) + 1
		lines.append("Lawsuits and legal fees cost you $%s." % fmt(fine))
		if (d.kickback or d.safety == 0) and corruption >= 2:
			game_over = "arrested"
			lines.append("Investigators trace the collapse to your corner-cutting. Police are waiting outside.")
	if outcome == "masterpiece":
		stats.masterpieces = int(stats.get("masterpieces", 0)) + 1

	# Did any shady dealings come out?
	if c.scandal > 0.0 and rng.randf() < c.scandal:
		var sr := add_rep(-25)
		var confiscated := int(c.kickback_money) * 2 + 10000
		money -= confiscated
		stats.scandals = int(stats.get("scandals", 0)) + 1
		var sh := "EXPOSED: shady deals behind %s - %s named in corruption probe" % [p.name, player_name]
		add_news(sh)
		lines.append("SCANDAL! A whistleblower leaks your dealings. Reputation %+d, $%s in fines." % [sr, fmt(confiscated)])
		if corruption >= 3:
			game_over = "arrested"
			lines.append("Prosecutors have enough evidence. You are arrested.")

	add_news(headline)
	completed.push_front({"name": p.name, "kind": p.kind, "type": d.type, "outcome": outcome,
		"date": date_string(), "landmark": p.get("landmark", false)})
	if p.get("landmark", false):
		landmarks_done.append(p.id)
	stats.projects = int(stats.get("projects", 0)) + 1
	first_job_done = true
	current = {}
	_career_check()
	generate_job_board()
	if game_over == "" and get_age() >= RETIRE_AGE:
		game_over = "retired"
	if game_over == "":
		save_game()
	else:
		delete_save()
	changed.emit()
	return {"outcome": outcome, "label": o.label, "color": o.color, "headline": headline,
		"lines": lines, "fee": int(fee), "rep": rep_d, "fame": fame_d, "project": p, "design": d,
		"collapsed": outcome == "collapse"}


# ===========================================================================
# Random media and life events
# ===========================================================================
func _random_event() -> void:
	if fame >= 25 and reputation >= 10 and endorsements.size() < 3 and rng.randf() < 0.04 + fame / 1500.0:
		_ad_offer()
	elif fame >= 45 and rng.randf() < 0.06:
		_talk_show()
	elif reputation <= -25 and rng.randf() < 0.12:
		_bad_press()
	elif rng.randf() < 0.06:
		_life_event()


func _ad_offer() -> void:
	var b: Dictionary = D.BRANDS[rng.randi() % D.BRANDS.size()]
	for e in endorsements:
		if e.brand == b.name:
			return
	var monthly := int(300 + fame * fame * 2.5) / 50 * 50
	var choices := [
		{"text": "Accept ($%s/month for a year)" % fmt(monthly), "fn": _accept_ad.bind(b, monthly)},
		{"text": "Negotiate a bigger deal", "req": "negotiation", "disabled": not has_skill("negotiation"),
			"fn": _accept_ad.bind(b, int(monthly * 1.5))},
		{"text": "Decline"},
	]
	choices[1].text = "[Negotiation] Ask for $%s/month" % fmt(int(monthly * 1.5))
	popup("Advertising Offer", "%s wants you as the face of their new %s TV campaign.\n\"Built by %s. Trusted by %s.\"\nThey offer $%s a month for 12 months." % [b.name, b.product, player_name, b.name, fmt(monthly)], choices)


func _accept_ad(b: Dictionary, monthly: int) -> String:
	endorsements.append({"brand": b.name, "monthly": monthly, "months_left": 12})
	add_fame(3)
	add_news("%s stars in new %s ad campaign" % [player_name, b.name])
	var msg := "Your face is on billboards and TV. Fame +3."
	if b.shady:
		var r := add_rep(-8)
		msg += "\n\nBut viewers mock an engineer advertising %s. Reputation %+d." % [b.product, r]
	changed.emit()
	return msg


func _talk_show() -> void:
	popup("Talk Show Invitation", "'Late Night Live' wants you on the couch to talk about your work.", [
		{"text": "Be humble and credit your team", "fn": _resolve_choice.bind("TV", {"rep": 3, "fame": 3})},
		{"text": "Play the showman", "fn": _resolve_choice.bind("TV", {"fame": 8, "rep": -2, "msg": "The audience loves you. Your peers roll their eyes."})},
		{"text": "[Public Speaking] Build a model bridge live on air", "disabled": not has_skill("public_speaking"),
			"fn": _resolve_choice.bind("TV", {"fame": 8, "rep": 5, "msg": "Your spaghetti bridge holds the host's weight. Iconic."})},
		{"text": "Decline"},
	])


func _bad_press() -> void:
	popup("Hit Piece", "Channel 9 airs an investigative report questioning your past work. Your phone won't stop ringing.", [
		{"text": "Hire a PR firm ($15,000)", "fn": _resolve_choice.bind("Press", {"money": -15000, "rep": 6})},
		{"text": "Give an honest interview", "fn": _resolve_choice.bind("Press", {"chance": 0.5, "rep": 5, "msg": "Your candour wins some people over.",
			"fail": {"rep": -5, "msg": "The interview is edited to make you look terrible."}})},
		{"text": "Ignore it", "fn": _resolve_choice.bind("Press", {"rep": -3, "stress": 8})},
	])


func _life_event() -> void:
	var options: Array = ["reunion", "mentor", "investment"]
	if vehicle > 0:
		options.append("car")
	if stress >= 65:
		options.append("doctor")
	if reputation >= 30:
		options.append("award")
	match options[rng.randi() % options.size()]:
		"reunion":
			popup("Class Reunion", "Your university class is holding a reunion. Everyone wants to hear what you've built.", [
				{"text": "Go ($600)", "fn": _resolve_choice.bind("Life", {"money": -600, "happy": 6, "stress": -8, "fame": 1})},
				{"text": "Skip it"},
			])
		"mentor":
			popup("A Mentor", "A legendary retired engineer offers to mentor you over Sunday dinners.", [
				{"text": "Gratefully accept", "fn": _resolve_choice.bind("Life", {"xp": 40, "stress": -5})},
				{"text": "No time"},
			])
		"investment":
			popup("Investment Tip", "An old friend pitches a 'can't-lose' construction-tech startup and asks for $5,000.", [
				{"text": "Invest $5,000", "fn": _resolve_choice.bind("Life", {"chance": 0.4, "money": 10000, "msg": "The startup is bought out. You make a tidy profit.",
					"fail": {"money": -5000, "msg": "The startup folds within a year."}})},
				{"text": "Politely decline"},
			])
		"car":
			var cost := 300 + int(D.VEHICLES[vehicle].price * 0.04)
			popup("Car Trouble", "Your %s breaks down on the motorway." % D.VEHICLES[vehicle].name.to_lower(), [
				{"text": "Pay for repairs ($%s)" % fmt(cost), "fn": _resolve_choice.bind("Life", {"money": -cost, "stress": 3})},
			])
		"doctor":
			popup("Doctor's Warning", "Your doctor looks at your blood pressure and frowns. \"You need to slow down.\"", [
				{"text": "Take a long weekend off ($500)", "fn": _resolve_choice.bind("Life", {"money": -500, "stress": -20, "happy": 4})},
				{"text": "Ignore it", "fn": _resolve_choice.bind("Life", {"stress": 5})},
			])
		"award":
			popup("Award Nomination", "The National Engineering Society names you Engineer of the Year.", [
				{"text": "Accept the trophy", "fn": _resolve_choice.bind("Life", {"fame": 5, "rep": 3, "xp": 30})},
			])


# ===========================================================================
# Endings
# ===========================================================================
func legacy() -> Dictionary:
	var score := successful_landmarks() * 100 + reputation * 5 + fame * 2 + int(money / 10000.0) \
		+ int(stats.get("masterpieces", 0)) * 30 - int(stats.get("collapses", 0)) * 80
	var title := "Cautionary Tale"
	if score >= 1500:
		title = "Legend of Engineering"
	elif score >= 800:
		title = "Celebrated Master Builder"
	elif score >= 300:
		title = "Respected Professional"
	elif score >= 0:
		title = "Forgotten Name"
	return {"score": score, "title": title}
