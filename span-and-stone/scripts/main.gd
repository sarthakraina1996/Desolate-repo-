extends Control
## Builds every screen of the game in code and reacts to the Game autoload.

const D = preload("res://scripts/game_data.gd")
const StructureView = preload("res://scripts/structure_view.gd")

const C_BG := Color("0e1a2b")
const C_PANEL := Color("16273f")
const C_PANEL2 := Color("1d3352")
const C_LANDMARK := Color("2b2548")
const C_ACCENT := Color("4fc3f7")
const C_TEXT := Color("e3eaf2")
const C_DIM := Color("8fa3b8")
const C_GOOD := Color("66bb6a")
const C_BAD := Color("ef5350")
const C_GOLD := Color("ffca28")

var frame: Control = null
var content: VBoxContainer
var content_scroll: ScrollContainer
var top: Dictionary = {}
var nav: Dictionary = {}
var ticker_clip: Control
var ticker_label: Label
var popup_canvas: CanvasLayer
var popup_root: Control
var popup_box: VBoxContainer
var popup_open := false
var screen := ""
var ui: Dictionary = {}
var tmp: Dictionary = {}
var last_result: Dictionary = {}


func _ready() -> void:
	theme = _make_theme()
	_build_popup_layer()
	Game.changed.connect(_refresh_top)
	_show_title()


func _process(delta: float) -> void:
	if ticker_label != null and is_instance_valid(ticker_label):
		ticker_label.position.x -= 70.0 * delta
		if ticker_label.position.x < -ticker_label.size.x:
			ticker_label.position.x = ticker_clip.size.x


# ===========================================================================
# Theme and widget helpers
# ===========================================================================
func _box(c: Color, radius := 6, border := Color(0, 0, 0, 0)) -> StyleBoxFlat:
	var s := StyleBoxFlat.new()
	s.bg_color = c
	s.set_corner_radius_all(radius)
	s.content_margin_left = 12
	s.content_margin_right = 12
	s.content_margin_top = 8
	s.content_margin_bottom = 8
	if border.a > 0.0:
		s.set_border_width_all(1)
		s.border_color = border
	return s


func _make_theme() -> Theme:
	var t := Theme.new()
	t.default_font_size = 16
	t.set_color("font_color", "Label", C_TEXT)
	t.set_stylebox("panel", "PanelContainer", _box(C_PANEL, 8))
	for type_name in ["Button", "OptionButton", "CheckBox"]:
		t.set_stylebox("normal", type_name, _box(C_PANEL2, 6, C_ACCENT.darkened(0.55)))
		t.set_stylebox("hover", type_name, _box(C_PANEL2.lightened(0.12), 6, C_ACCENT))
		t.set_stylebox("pressed", type_name, _box(C_ACCENT.darkened(0.45), 6, C_ACCENT))
		t.set_stylebox("disabled", type_name, _box(Color("131e2e"), 6))
		t.set_stylebox("focus", type_name, StyleBoxEmpty.new())
		t.set_color("font_color", type_name, C_TEXT)
		t.set_color("font_hover_color", type_name, Color.WHITE)
		t.set_color("font_pressed_color", type_name, Color.WHITE)
		t.set_color("font_disabled_color", type_name, Color("5a6b7e"))
	t.set_stylebox("hover_pressed", "CheckBox", _box(C_PANEL2.lightened(0.12), 6, C_ACCENT))
	t.set_stylebox("background", "ProgressBar", _box(Color("0a1422"), 4))
	t.set_stylebox("fill", "ProgressBar", _box(C_ACCENT.darkened(0.2), 4))
	t.set_stylebox("normal", "LineEdit", _box(Color("0a1422"), 6, C_ACCENT.darkened(0.4)))
	t.set_stylebox("focus", "LineEdit", _box(Color("0a1422"), 6, C_ACCENT))
	t.set_color("font_color", "LineEdit", C_TEXT)
	t.set_color("default_color", "RichTextLabel", C_TEXT)
	return t


func _label(text: String, size := 16, color := C_TEXT, wrap := false) -> Label:
	var l := Label.new()
	l.text = text
	l.add_theme_font_size_override("font_size", size)
	l.add_theme_color_override("font_color", color)
	if wrap:
		l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		l.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	return l


func _button(text: String, cb: Callable, disabled := false, min_w := 0) -> Button:
	var b := Button.new()
	b.text = text
	b.disabled = disabled
	b.pressed.connect(cb)
	if min_w > 0:
		b.custom_minimum_size.x = min_w
	return b


func _card(parent: Control, color := C_PANEL2) -> VBoxContainer:
	var pc := PanelContainer.new()
	pc.add_theme_stylebox_override("panel", _box(color, 8))
	pc.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	parent.add_child(pc)
	var vb := VBoxContainer.new()
	vb.add_theme_constant_override("separation", 6)
	pc.add_child(vb)
	return vb


func _hbox(parent: Control, sep := 10) -> HBoxContainer:
	var hb := HBoxContainer.new()
	hb.add_theme_constant_override("separation", sep)
	parent.add_child(hb)
	return hb


func _rich(parent: Control, text: String) -> RichTextLabel:
	var r := RichTextLabel.new()
	r.bbcode_enabled = true
	r.fit_content = true
	r.scroll_active = false
	r.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	r.text = text
	parent.add_child(r)
	return r


func _heading(parent: Control, text: String, sub := "") -> void:
	parent.add_child(_label(text, 28, C_ACCENT))
	if sub != "":
		parent.add_child(_label(sub, 15, C_DIM, true))


func _section(parent: Control, text: String) -> void:
	var l := _label(text.to_upper(), 15, C_GOLD)
	parent.add_child(l)


func _hex(c: Color) -> String:
	return "#" + c.to_html(false)


func _spacer(parent: Control, h := 8) -> void:
	var c := Control.new()
	c.custom_minimum_size.y = h
	parent.add_child(c)


# ===========================================================================
# Screen management
# ===========================================================================
func _clear_screen() -> void:
	for ch in get_children():
		if ch != popup_canvas:
			remove_child(ch)
			ch.queue_free()
	frame = null
	ticker_label = null
	top = {}
	nav = {}
	ui = {}


func _add_bg() -> void:
	var bg := ColorRect.new()
	bg.color = C_BG
	bg.set_anchors_preset(Control.PRESET_FULL_RECT)
	add_child(bg)


func _centered_panel(width: int) -> VBoxContainer:
	_clear_screen()
	_add_bg()
	var cc := CenterContainer.new()
	cc.set_anchors_preset(Control.PRESET_FULL_RECT)
	add_child(cc)
	var pc := PanelContainer.new()
	pc.add_theme_stylebox_override("panel", _box(C_PANEL, 12, C_ACCENT.darkened(0.5)))
	cc.add_child(pc)
	var mc := MarginContainer.new()
	for side in ["left", "right", "top", "bottom"]:
		mc.add_theme_constant_override("margin_" + side, 18)
	pc.add_child(mc)
	var vb := VBoxContainer.new()
	vb.custom_minimum_size.x = width
	vb.add_theme_constant_override("separation", 12)
	mc.add_child(vb)
	return vb


func _framed(name: String) -> VBoxContainer:
	if frame == null or not is_instance_valid(frame):
		_clear_screen()
		_build_frame()
	for ch in content.get_children():
		content.remove_child(ch)
		ch.queue_free()
	screen = name
	ui = {}
	content_scroll.scroll_vertical = 0
	_refresh_top()
	return content


func _build_frame() -> void:
	_add_bg()
	frame = VBoxContainer.new()
	frame.set_anchors_preset(Control.PRESET_FULL_RECT)
	frame.add_theme_constant_override("separation", 0)
	add_child(frame)

	# Top status bar
	var tp := PanelContainer.new()
	tp.add_theme_stylebox_override("panel", _box(Color("0a1422"), 0))
	frame.add_child(tp)
	var th := HBoxContainer.new()
	th.add_theme_constant_override("separation", 22)
	tp.add_child(th)
	for k in ["who", "date", "money", "rep", "fame", "level", "stress", "happy"]:
		var l := _label("", 15)
		th.add_child(l)
		top[k] = l
		if k == "who":
			l.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			l.clip_text = true

	var mid := HBoxContainer.new()
	mid.size_flags_vertical = Control.SIZE_EXPAND_FILL
	mid.add_theme_constant_override("separation", 0)
	frame.add_child(mid)

	# Navigation
	var navp := PanelContainer.new()
	navp.custom_minimum_size.x = 190
	navp.add_theme_stylebox_override("panel", _box(Color("0b1625"), 0))
	mid.add_child(navp)
	var navv := VBoxContainer.new()
	navv.add_theme_constant_override("separation", 8)
	navp.add_child(navv)
	navv.add_child(_label("SPAN & STONE", 20, C_ACCENT))
	navv.add_child(_label("an engineering life", 12, C_DIM))
	_spacer(navv, 10)
	for entry in [["office", "Office", _go_office], ["skills", "Skills", _show_skills],
			["life", "Life & Money", _show_life], ["media", "Media & TV", _show_media],
			["portfolio", "Portfolio", _show_portfolio]]:
		var b := _button(entry[1], entry[2])
		b.alignment = HORIZONTAL_ALIGNMENT_LEFT
		navv.add_child(b)
		nav[entry[0]] = b
	var filler := Control.new()
	filler.size_flags_vertical = Control.SIZE_EXPAND_FILL
	navv.add_child(filler)
	navv.add_child(_button("Save Game", _on_save))
	navv.add_child(_button("Main Menu", _on_main_menu))

	# Content area
	var cp := PanelContainer.new()
	cp.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	cp.add_theme_stylebox_override("panel", _box(C_BG, 0))
	mid.add_child(cp)
	content_scroll = ScrollContainer.new()
	content_scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	cp.add_child(content_scroll)
	var mc := MarginContainer.new()
	mc.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	for side in ["left", "right", "top", "bottom"]:
		mc.add_theme_constant_override("margin_" + side, 16)
	content_scroll.add_child(mc)
	content = VBoxContainer.new()
	content.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	content.add_theme_constant_override("separation", 12)
	mc.add_child(content)

	# News ticker
	var tk := PanelContainer.new()
	tk.add_theme_stylebox_override("panel", _box(Color("3a0d14"), 0))
	frame.add_child(tk)
	var tkh := HBoxContainer.new()
	tk.add_child(tkh)
	tkh.add_child(_label("BREAKING", 14, C_GOLD))
	ticker_clip = Control.new()
	ticker_clip.clip_contents = true
	ticker_clip.custom_minimum_size.y = 22
	ticker_clip.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	tkh.add_child(ticker_clip)
	ticker_label = _label("", 14)
	ticker_clip.add_child(ticker_label)
	ticker_label.position = Vector2(900, 0)
	_update_ticker()


func _update_ticker() -> void:
	if ticker_label == null or not is_instance_valid(ticker_label):
		return
	var items: Array = Game.news.slice(0, 6)
	var text := "Welcome to Span & Stone" if items.is_empty() else "     |     ".join(PackedStringArray(items))
	if ticker_label.text != text:
		ticker_label.text = text
		ticker_label.reset_size()


func _refresh_top() -> void:
	if top.is_empty() or not is_instance_valid(top.who):
		return
	var job: String = D.CAREERS[Game.career].title
	if Game.employer != "":
		job += " at " + Game.employer
	top.who.text = "%s  -  %s" % [Game.player_name, job]
	top.date.text = "%s  (age %d)" % [Game.date_string(), Game.get_age()]
	top.money.text = "$" + Game.fmt(Game.money)
	top.money.add_theme_color_override("font_color", C_GOOD if Game.money >= 0 else C_BAD)
	top.rep.text = "Rep %d %s" % [Game.reputation, Game.rep_label()]
	top.rep.add_theme_color_override("font_color", C_GOOD if Game.reputation >= 5 else (C_BAD if Game.reputation <= -5 else C_TEXT))
	top.fame.text = "Fame %d" % Game.fame
	top.level.text = "Lv %d  (%d/%d xp)" % [Game.level, Game.xp, Game.xp_to_next()]
	top.stress.text = "Stress %d%%" % Game.stress
	top.stress.add_theme_color_override("font_color", C_BAD if Game.stress >= 70 else C_TEXT)
	top.happy.text = "Mood %d%%" % Game.happiness
	if nav.has("skills"):
		nav.skills.text = "Skills  (%d new)" % Game.skill_points if Game.skill_points > 0 else "Skills"
	_update_ticker()


## Called after every player action: shows queued popups, then refreshes.
func _after_action() -> void:
	_refresh_top()
	if popup_open:
		return
	if not Game.pending.is_empty():
		_show_popup(Game.pending.pop_front())
		return
	if Game.game_over != "" and screen != "result":
		_show_ending()
		return
	match screen:
		"office":
			_go_office()
		"build":
			if Game.current.is_empty():
				_go_office()
			elif Game.current.get("done", false):
				last_result = Game.finish_project()
				_show_result()
				_after_action()
			else:
				_show_build()
		"skills":
			_show_skills()
		"life":
			_show_life()
		"media":
			_show_media()
		"portfolio":
			_show_portfolio()


# ===========================================================================
# Popups
# ===========================================================================
func _build_popup_layer() -> void:
	popup_canvas = CanvasLayer.new()
	popup_canvas.layer = 10
	add_child(popup_canvas)
	popup_root = Control.new()
	popup_root.theme = theme
	popup_root.set_anchors_preset(Control.PRESET_FULL_RECT)
	popup_root.mouse_filter = Control.MOUSE_FILTER_STOP
	popup_root.visible = false
	popup_canvas.add_child(popup_root)
	var dim := ColorRect.new()
	dim.color = Color(0, 0, 0, 0.65)
	dim.set_anchors_preset(Control.PRESET_FULL_RECT)
	popup_root.add_child(dim)
	var cc := CenterContainer.new()
	cc.set_anchors_preset(Control.PRESET_FULL_RECT)
	popup_root.add_child(cc)
	var pc := PanelContainer.new()
	pc.add_theme_stylebox_override("panel", _box(C_PANEL, 10, C_ACCENT))
	cc.add_child(pc)
	var mc := MarginContainer.new()
	for side in ["left", "right", "top", "bottom"]:
		mc.add_theme_constant_override("margin_" + side, 14)
	pc.add_child(mc)
	popup_box = VBoxContainer.new()
	popup_box.custom_minimum_size.x = 580
	popup_box.add_theme_constant_override("separation", 10)
	mc.add_child(popup_box)


func _show_popup(data: Dictionary) -> void:
	popup_open = true
	popup_root.visible = true
	for ch in popup_box.get_children():
		popup_box.remove_child(ch)
		ch.queue_free()
	popup_box.add_child(_label(data.get("title", ""), 24, C_GOLD))
	var body := _label(data.get("body", ""), 17, C_TEXT, true)
	body.custom_minimum_size.x = 560
	popup_box.add_child(body)
	_spacer(popup_box, 4)
	for ch in data.get("choices", [{"text": "OK"}]):
		var b := _button(ch.get("text", "OK"), _on_popup_choice.bind(ch), ch.get("disabled", false))
		b.alignment = HORIZONTAL_ALIGNMENT_LEFT
		b.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		popup_box.add_child(b)


func _on_popup_choice(ch: Dictionary) -> void:
	var msg := ""
	var fn = ch.get("fn", null)
	if fn is Callable and fn.is_valid():
		var r = fn.call()
		if r is String:
			msg = r
	popup_open = false
	popup_root.visible = false
	if msg != "":
		Game.pending.push_front({"title": "Result", "body": msg, "choices": [{"text": "Continue"}]})
	_after_action()


# ===========================================================================
# Title and story intro
# ===========================================================================
func _show_title() -> void:
	screen = "title"
	_clear_screen()
	_add_bg()
	var sv := StructureView.new()
	sv.set_anchors_preset(Control.PRESET_FULL_RECT)
	sv.setup("bridge", "suspension", 1.0, false, 2, "")
	sv.modulate = Color(1, 1, 1, 0.55)
	add_child(sv)
	var cc := CenterContainer.new()
	cc.set_anchors_preset(Control.PRESET_FULL_RECT)
	add_child(cc)
	var vb := VBoxContainer.new()
	vb.add_theme_constant_override("separation", 12)
	vb.custom_minimum_size.x = 420
	cc.add_child(vb)
	var title := _label("SPAN & STONE", 64, Color.WHITE)
	title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	vb.add_child(title)
	var sub := _label("Build the world's great bridges and dams. Build a name. Try not to lose it.", 17, C_TEXT, true)
	sub.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	vb.add_child(sub)
	_spacer(vb, 16)
	vb.add_child(_button("New Career", _show_intro.bind(0)))
	vb.add_child(_button("Continue", _on_continue, not Game.has_save()))
	vb.add_child(_button("Quit", func(): get_tree().quit()))


func _on_continue() -> void:
	if not Game.load_game():
		return
	if not Game.current.is_empty():
		_show_build()
	else:
		_go_office()


func _show_intro(step: int) -> void:
	screen = "intro"
	var vb := _centered_panel(760)
	match step:
		0:
			if not tmp.has("name"):
				tmp = {"name": "Alex Mercer", "spec": "generalist"}
			vb.add_child(_label("Chapter 1 - The Final Semester", 26, C_ACCENT))
			vb.add_child(_label("It's your last semester of Civil Engineering at State Polytechnic. Your dorm walls are covered in posters of the Golden Gate Bridge and the Hoover Dam. One day, you promise yourself, your name will be on something like that.", 17, C_TEXT, true))
			vb.add_child(_label("Your name", 15, C_DIM))
			var le := LineEdit.new()
			le.text = tmp.name
			le.max_length = 24
			le.text_changed.connect(func(t): tmp.name = t)
			vb.add_child(le)
			vb.add_child(_label("Your specialization", 15, C_DIM))
			var group := ButtonGroup.new()
			var hb := _hbox(vb)
			var specs := [["bridges", "Bridges", "+8 quality on bridge projects"],
				["dams", "Dams", "+8 quality on dam projects"],
				["generalist", "Generalist", "+3 on everything and an extra skill point"]]
			for s in specs:
				var col := VBoxContainer.new()
				col.size_flags_horizontal = Control.SIZE_EXPAND_FILL
				hb.add_child(col)
				var b := Button.new()
				b.text = s[1]
				b.toggle_mode = true
				b.button_group = group
				b.button_pressed = tmp.spec == s[0]
				b.pressed.connect(func(): tmp.spec = s[0])
				col.add_child(b)
				col.add_child(_label(s[2], 13, C_DIM, true))
			vb.add_child(_button("Next", _show_intro.bind(1)))
		1:
			vb.add_child(_label("Chapter 2 - Thesis Season", 26, C_ACCENT))
			vb.add_child(_label("Finals are coming. Recruiters will look at your grades - and at who you know. How do you spend your last months on campus?", 17, C_TEXT, true))
			var opts := [["A", "Live in the library. Write a thesis on why the Tacoma Narrows Bridge shook itself apart in 1940.", "Grade A, better job odds, but you start stressed."],
				["B", "Balance study, sport and friends.", "Grade B. A healthy start."],
				["C", "Network at every party and industry mixer.", "Grade C, but a little fame from your contacts."]]
			for o in opts:
				var card := _card(vb)
				var b := _button(o[1], _finish_intro.bind(o[0]))
				b.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
				b.alignment = HORIZONTAL_ALIGNMENT_LEFT
				card.add_child(b)
				card.add_child(_label(o[2], 13, C_DIM))
		2:
			vb.add_child(_label("Chapter 3 - Diploma in Hand", 26, C_ACCENT))
			vb.add_child(_label("You graduate with a grade %s. You also graduate with $30,000 of student debt and $1,500 in the bank.\n\nYou move back into your parents' spare room. Your mother has already printed twenty copies of your CV.\n\nNobody hands out Golden Gate Bridges to graduates. First you need a job - any job - and a chance to prove yourself." % Game.grade, 17, C_TEXT, true))
			vb.add_child(_button("Open the job listings", _go_office))


func _finish_intro(grade: String) -> void:
	Game.new_game(tmp.get("name", "Alex"), tmp.get("spec", "generalist"), grade)
	_show_intro(2)


# ===========================================================================
# Job hunt
# ===========================================================================
func _go_office() -> void:
	if not Game.current.is_empty():
		_show_build()
	elif Game.career == 0:
		_show_job_hunt()
	else:
		_show_office()


func _show_job_hunt() -> void:
	var c := _framed("office")
	var intro := "Engineering firms in the region are hiring. Each application is a gamble: your grade, level and reputation all count."
	if int(Game.stats.get("fired", 0)) > 0:
		intro = "Word travels fast in this industry. Firms check your reputation before they read your CV."
	_heading(c, "Job Hunt", intro)
	for i in D.FIRMS.size():
		var f = D.FIRMS[i]
		var card := _card(c)
		var hb := _hbox(card)
		var info := VBoxContainer.new()
		info.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		hb.add_child(info)
		info.add_child(_label(f.name, 19))
		info.add_child(_label(f.desc, 14, C_DIM, true))
		var odds := Game.firm_odds(i)
		var odds_text := "Won't consider you (needs reputation %d)" % f.min_rep
		if odds > 0.0:
			odds_text = "Odds: %s" % ("good" if odds >= 0.6 else ("fair" if odds >= 0.35 else "long shot"))
		info.add_child(_label(odds_text + "   |   Pay x%.2f" % f.mult, 14, C_GOLD))
		var applied: bool = i in Game.applied
		hb.add_child(_button("Applied" if applied else "Apply", _do.bind(Game.apply_to_firm.bind(i)), applied or odds <= 0.0, 120))
	var pw := _card(c, Color("23324a"))
	var ph := _hbox(pw)
	var pinfo := VBoxContainer.new()
	pinfo.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	ph.add_child(pinfo)
	pinfo.add_child(_label("City Public Works Department", 19))
	pinfo.add_child(_label("Not glamorous, but they'll take almost anyone. Pay x0.85.", 14, C_DIM, true))
	ph.add_child(_button("Take the job", _do.bind(Game.join_public_works), false, 120))
	_section(c, "Meanwhile")
	var hb2 := _hbox(c)
	hb2.add_child(_button("Freelance odd jobs (1 month)", _do.bind(Game.freelance_month)))
	hb2.add_child(_button("Wait and re-apply next month", _do.bind(Game.wait_month)))


func _do(action: Callable) -> void:
	action.call()
	_after_action()


# ===========================================================================
# Office: job board, landmarks, actions
# ===========================================================================
func _show_office() -> void:
	var c := _framed("office")
	_heading(c, "Office - " + Game.employer, "%s  |  Salary $%s / month" % [D.CAREERS[Game.career].title, Game.fmt(Game.salary())])

	if Game.career == 5:
		var fc := _card(c, C_LANDMARK)
		fc.add_child(_label("Found your own firm", 19, C_GOLD))
		fc.add_child(_label("Requires level %d, reputation %d and $%s. Your fees become 2.5x." % [D.CAREERS[6].level, D.CAREERS[6].rep, Game.fmt(D.FOUND_FIRM_COST)], 14, C_DIM, true))
		fc.add_child(_button("Found %s & Partners" % Game.player_name.get_slice(" ", Game.player_name.get_slice_count(" ") - 1), _do.bind(Game.found_firm), not Game.can_found_firm()))

	_section(c, "Job board")
	if Game.job_board.is_empty():
		c.add_child(_label("No offers right now. Freelance or rest for a month and check again.", 15, C_DIM))
	for p in Game.job_board:
		_project_card(c, p, true)

	_section(c, "Landmark commissions - real structures")
	var shown_locked := 0
	for lm in D.LANDMARKS:
		if lm.id in Game.landmarks_done:
			continue
		var unlocked := Game.landmark_unlocked(lm)
		if not unlocked:
			shown_locked += 1
			if shown_locked > 3:
				continue
		_project_card(c, Game.landmark_project(lm), unlocked)
	if Game.landmarks_done.size() == D.LANDMARKS.size():
		c.add_child(_label("You have taken on every landmark in the world. What a career.", 15, C_GOLD))

	_section(c, "Between projects (each takes 1 month)")
	var hb := _hbox(c)
	hb.add_child(_button("Rest", _do.bind(Game.rest_month)))
	hb.add_child(_button("Night course ($800, +35 XP)", _do.bind(Game.study_month), Game.money < 800))
	hb.add_child(_button("Freelance consulting", _do.bind(Game.freelance_month)))


func _project_desc(p: Dictionary) -> String:
	var s := ""
	if p.kind == "bridge":
		s = "Bridge  |  main span %s m" % Game.fmt(p.size)
	else:
		s = "Dam  |  height %d m  |  %s valley, %s foundation" % [p.size, p.valley, "rock" if p.foundation == "rock" else "soft-soil"]
	return s + "  |  %d months  |  budget $%sM  |  difficulty %d" % [p.months, Game.fmt(p.budget) if p.budget >= 10 else str(p.budget), p.difficulty]


func _cond_text(p: Dictionary) -> String:
	if p.conditions.is_empty():
		return "Site: no special hazards"
	var names: Array = []
	for cnd in p.conditions:
		var cd = D.CONDITIONS[cnd]
		names.append(cd.name + (" (handled)" if Game.has_skill(cd.skill) else ""))
	return "Site hazards: " + ", ".join(PackedStringArray(names))


func _project_card(parent: Control, p: Dictionary, unlocked: bool) -> void:
	var landmark: bool = p.get("landmark", false)
	var card := _card(parent, C_LANDMARK if landmark else C_PANEL2)
	var hb := _hbox(card, 14)
	var info := VBoxContainer.new()
	info.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	hb.add_child(info)
	info.add_child(_label(("LANDMARK: " if landmark else "") + p.name, 19, C_GOLD if landmark else C_TEXT))
	if landmark:
		info.add_child(_label("%s  -  the real one opened in %s" % [p.location, p.year], 14, C_ACCENT))
	info.add_child(_label(_project_desc(p), 14, C_DIM, true))
	info.add_child(_label(_cond_text(p), 14, C_DIM, true))
	info.add_child(_label("Your fee $%s  |  reputation +%d  |  fame +%d  |  %d XP" % [Game.fmt(p.fee), p.rep, p.fame, p.xp], 14, C_GOOD))
	if p.get("fact", "") != "" and (unlocked or not landmark):
		info.add_child(_label(p.fact, 14, Color("b8c7d9"), true))
	var btn_text := "Review & Design"
	if not unlocked:
		btn_text = "Needs Lv %d, Rep %d" % [p.req_level, p.req_rep]
	hb.add_child(_button(btn_text, _show_design.bind(p), not unlocked, 170))


# ===========================================================================
# Design screen
# ===========================================================================
func _show_design(p: Dictionary) -> void:
	var c := _framed("design")
	tmp.project = p
	var types: Dictionary = Game.types_for(p.kind)
	var keys: Array = types.keys()
	var first := ""
	for k in keys:
		if Game.type_unlocked(p.kind, k) and first == "":
			first = k
	tmp.design = {"type": first, "safety": 1, "pace": 1, "style": 1, "kickback": false}

	_heading(c, "Design: " + p.name, _project_desc(p))
	var hb := _hbox(c, 16)

	var left := VBoxContainer.new()
	left.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	left.add_theme_constant_override("separation", 10)
	hb.add_child(left)
	var sv := StructureView.new()
	sv.custom_minimum_size = Vector2(0, 300)
	sv.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	left.add_child(sv)
	ui.preview = sv
	left.add_child(_label(_cond_text(p), 15, C_DIM, true))
	if p.get("fact", "") != "":
		left.add_child(_label(p.fact, 15, Color("b8c7d9"), true))
	ui.report = _rich(left, "")

	var right := VBoxContainer.new()
	right.custom_minimum_size.x = 360
	right.add_theme_constant_override("separation", 8)
	hb.add_child(right)

	right.add_child(_label("Structure type", 15, C_GOLD))
	var tob := OptionButton.new()
	for i in keys.size():
		var td = types[keys[i]]
		var locked := not Game.type_unlocked(p.kind, keys[i])
		tob.add_item(td.name + ("   (needs %s)" % Game.skill_name(td.skill) if locked else ""), i)
		tob.set_item_disabled(i, locked)
	tob.select(keys.find(first))
	tob.item_selected.connect(func(i): tmp.design.type = keys[i]; _update_design())
	right.add_child(tob)
	ui.typedesc = _label("", 14, C_DIM, true)
	right.add_child(ui.typedesc)

	right.add_child(_label("Safety margin", 15, C_GOLD))
	right.add_child(_option(["Minimal (cheap, risky)", "Standard", "Conservative (+15% cost, safe)"], "safety"))
	right.add_child(_label("Construction pace", 15, C_GOLD))
	right.add_child(_option(["Relaxed (+30% time, less stress)", "Normal", "Rushed (-25% time, risky)"], "pace"))
	right.add_child(_label("Architecture", 15, C_GOLD))
	right.add_child(_option(["Utilitarian (low media appeal)", "Elegant (+8% cost)", "Iconic (+20% cost, big fame)"], "style"))

	_spacer(right, 4)
	var cb := CheckBox.new()
	cb.text = "Accept the contractor's 'consulting fee'\n(+$%s for you, cheaper materials, scandal risk)" % Game.fmt(Game.kickback_amount(p))
	cb.toggled.connect(func(on): tmp.design.kickback = on; _update_design())
	right.add_child(cb)
	_spacer(right, 8)
	ui.go = _button("Break Ground", _on_break_ground)
	right.add_child(ui.go)
	right.add_child(_button("Back to office", _go_office))
	_update_design()


func _option(items: Array, key: String) -> OptionButton:
	var ob := OptionButton.new()
	for i in items.size():
		ob.add_item(items[i], i)
	ob.select(tmp.design[key])
	ob.item_selected.connect(func(i): tmp.design[key] = i; _update_design())
	return ob


func _update_design() -> void:
	var p: Dictionary = tmp.project
	var d: Dictionary = tmp.design
	if d.type == "":
		return
	var td: Dictionary = Game.types_for(p.kind)[d.type]
	var ev := Game.evaluate_design(p, d)
	ui.preview.setup(p.kind, d.type, 1.0, false, d.style, td.name, p.get("valley", "wide"))
	var range_text := ""
	if p.kind == "bridge":
		range_text = "  Practical spans: %d-%d m." % [td.min, td.max]
	ui.typedesc.text = td.desc + range_text

	var suit_col := C_GOOD if ev.suit >= 0.8 else (C_GOLD if ev.suit >= 0.5 else C_BAD)
	var conf_col := C_GOOD if ev.confidence >= 70 else (C_GOLD if ev.confidence >= 40 else C_BAD)
	var risk_col := C_GOOD if ev.risk <= 15 else (C_GOLD if ev.risk <= 35 else C_BAD)
	var cost_col := C_GOOD if ev.cost <= 1.10 else C_BAD
	var t := "[b][color=%s]ENGINEERING REPORT[/color][/b]\n" % _hex(C_GOLD)
	t += "Site suitability: [color=%s]%d%%[/color]\n" % [_hex(suit_col), int(ev.suit * 100)]
	t += "Chance of success: [color=%s]%d%%[/color]\n" % [_hex(conf_col), int(ev.confidence)]
	t += "Structural risk: [color=%s]%d%%[/color]\n" % [_hex(risk_col), int(ev.risk)]
	t += "Estimated cost: [color=%s]%d%% of budget[/color] (10%% contingency allowed)\n" % [_hex(cost_col), int(round(ev.cost * 100))]
	t += "Schedule: %d months   |   Media appeal: x%.1f\n" % [ev.months, ev.fame_mult]
	for n in ev.notes:
		t += "[color=%s]- %s[/color]\n" % [_hex(C_DIM.lightened(0.2)), n]
	ui.report.text = t


func _on_break_ground() -> void:
	Game.start_project(tmp.project, tmp.design)
	_show_build()
	_after_action()


# ===========================================================================
# Construction
# ===========================================================================
func _show_build() -> void:
	var c := _framed("build")
	var cur: Dictionary = Game.current
	var p: Dictionary = cur.project
	var d: Dictionary = cur.design
	var td: Dictionary = Game.types_for(p.kind)[d.type]
	_heading(c, "Construction: " + p.name, "%s  |  %s safety  |  %s pace  |  %s style" % [td.name,
		["Minimal", "Standard", "Conservative"][d.safety], ["Relaxed", "Normal", "Rushed"][d.pace],
		["Utilitarian", "Elegant", "Iconic"][d.style]])
	var frac := float(cur.month) / float(cur.months)
	var sv := StructureView.new()
	sv.custom_minimum_size = Vector2(0, 330)
	sv.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	sv.setup(p.kind, d.type, frac, false, d.style, p.name, p.get("valley", "wide"))
	c.add_child(sv)
	var pb := ProgressBar.new()
	pb.custom_minimum_size.y = 18
	pb.value = frac * 100.0
	pb.show_percentage = false
	c.add_child(pb)

	var hb := _hbox(c, 20)
	hb.add_child(_label("Month %d of %d" % [cur.month, cur.months], 17))
	var margin: float = cur.quality - float(p.difficulty)
	var health := "Excellent - crews are ahead of the game"
	var hcol := C_GOOD
	if margin < 20.0:
		health = "On track"
	if margin < 5.0:
		health = "Concerns - inspectors are frowning"
		hcol = C_GOLD
	if margin < -10.0:
		health = "Serious problems - cracks are appearing in the reports"
		hcol = C_BAD
	hb.add_child(_label("Site report: " + health, 17, hcol))
	var cost_l := _label("Spend: %d%% of budget" % int(round(cur.cost * 100)), 17, C_BAD if cur.cost > 1.10 else C_TEXT)
	hb.add_child(cost_l)

	var bh := _hbox(c)
	bh.add_child(_button("Work 1 month", _do.bind(Game.build_month), false, 200))
	bh.add_child(_button("Work until something happens", _fast_forward, false, 260))

	_section(c, "Site diary")
	var log_arr: Array = cur.log
	var start := maxi(0, log_arr.size() - 10)
	for i in range(log_arr.size() - 1, start - 1, -1):
		c.add_child(_label(log_arr[i], 14, C_DIM, true))


func _fast_forward() -> void:
	var guard := 0
	while not Game.current.is_empty() and not Game.current.get("done", false) \
			and Game.pending.is_empty() and Game.game_over == "" and guard < 120:
		Game.build_month()
		guard += 1
	_after_action()


# ===========================================================================
# Result / TV news
# ===========================================================================
func _tv_panel(parent: Control, headline: String) -> void:
	var pc := PanelContainer.new()
	pc.add_theme_stylebox_override("panel", _box(Color("050608"), 10, Color("444b55")))
	parent.add_child(pc)
	var vb := VBoxContainer.new()
	pc.add_child(vb)
	var hb := _hbox(vb)
	var live := _label(" LIVE ", 14, Color.WHITE)
	var lbg := PanelContainer.new()
	lbg.add_theme_stylebox_override("panel", _box(Color("c62828"), 3))
	lbg.add_child(live)
	hb.add_child(lbg)
	hb.add_child(_label("CHANNEL 9 NEWS", 14, C_DIM))
	vb.add_child(_label(headline, 26, Color.WHITE, true))


func _show_result() -> void:
	var c := _framed("result")
	var r := last_result
	var p: Dictionary = r.project
	var d: Dictionary = r.design
	_tv_panel(c, r.headline)
	c.add_child(_label(r.label, 34, Color(r.color)))
	var sv := StructureView.new()
	sv.custom_minimum_size = Vector2(0, 300)
	sv.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	sv.setup(p.kind, d.type, 1.0, r.collapsed, d.style, p.name, p.get("valley", "wide"))
	c.add_child(sv)
	var card := _card(c)
	card.add_child(_label("Fee paid to you: $%s" % Game.fmt(r.fee), 17, C_GOOD if r.fee > 0 else C_DIM))
	card.add_child(_label("Reputation %+d   |   Fame %+d" % [r.rep, r.fame], 17, C_GOOD if r.rep >= 0 else C_BAD))
	for line in r.lines:
		card.add_child(_label(line, 15, C_TEXT, true))
	c.add_child(_button("Continue", _after_result, false, 200))


func _after_result() -> void:
	if Game.game_over != "":
		_show_ending()
	else:
		_go_office()


# ===========================================================================
# Skills
# ===========================================================================
func _show_skills() -> void:
	var c := _framed("skills")
	_heading(c, "Skills", "Level %d  -  %d skill point(s) to spend. You earn one point per level." % [Game.level, Game.skill_points])
	var pb := ProgressBar.new()
	pb.max_value = Game.xp_to_next()
	pb.value = Game.xp
	pb.custom_minimum_size.y = 16
	pb.show_percentage = false
	c.add_child(pb)
	var grid := GridContainer.new()
	grid.columns = 2
	grid.add_theme_constant_override("h_separation", 10)
	grid.add_theme_constant_override("v_separation", 10)
	grid.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	c.add_child(grid)
	for s in D.SKILLS:
		var owned := Game.has_skill(s.id)
		var card := _card(grid, Color("21402e") if owned else C_PANEL2)
		card.add_child(_label(s.name, 18, C_GOLD if owned else C_TEXT))
		var req := "Requires level %d" % s.level
		if s.req != "":
			req += " + " + Game.skill_name(s.req)
		card.add_child(_label(req, 13, C_ACCENT))
		card.add_child(_label(s.desc, 14, C_DIM, true))
		if owned:
			card.add_child(_label("Learned", 14, C_GOOD))
		else:
			card.add_child(_button("Learn (1 point)", _learn.bind(s.id), not Game.can_learn(s.id)))


func _learn(id: String) -> void:
	Game.learn(id)
	_show_skills()


# ===========================================================================
# Life & money
# ===========================================================================
func _show_life() -> void:
	var c := _framed("life")
	_heading(c, "Life & Money", "What you earn is how you live. A nicer life lifts your mood; a lavish one empties your account.")

	var st := _card(c)
	st.add_child(_label("Home: %s   |   Ride: %s   |   Lifestyle: %s" % [D.HOUSING[Game.housing].name, D.VEHICLES[Game.vehicle].name, D.LIFESTYLES[Game.lifestyle].name], 16))
	st.add_child(_label("Mood %d%%   |   Stress %d%%   |   Student loan left: $%s" % [Game.happiness, Game.stress, Game.fmt(Game.loan)], 16, C_DIM))
	var b := Game.monthly_breakdown()
	for k in b:
		st.add_child(_label("   %s: %s$%s" % [k, "+" if b[k] >= 0 else "-", Game.fmt(absi(b[k]))], 14, C_GOOD if b[k] >= 0 else C_DIM))
	var net := Game.monthly_net()
	st.add_child(_label("Net per month: %s$%s" % ["+" if net >= 0 else "-", Game.fmt(absi(net))], 16, C_GOOD if net >= 0 else C_BAD))

	_section(c, "Housing (deposit = one month's rent)")
	for i in D.HOUSING.size():
		var h = D.HOUSING[i]
		var row := _hbox(c)
		var l := _label("%s  -  $%s/month  (mood %+d)" % [h.name, Game.fmt(h.rent), h.happy], 15)
		l.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		row.add_child(l)
		var cur := i == Game.housing
		row.add_child(_button("Home" if cur else "Move in", _life_act.bind(Game.move_house.bind(i)), cur or Game.money < int(h.rent), 120))

	_section(c, "Vehicles (old one traded in at half price)")
	var trade := int(D.VEHICLES[Game.vehicle].price * 0.5)
	for i in D.VEHICLES.size():
		var v = D.VEHICLES[i]
		var row := _hbox(c)
		var l := _label("%s  -  $%s, upkeep $%s/month  (mood %+d)" % [v.name, Game.fmt(v.price), Game.fmt(v.upkeep), v.happy], 15)
		l.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		row.add_child(l)
		var cur := i == Game.vehicle
		row.add_child(_button("Yours" if cur else "Buy", _life_act.bind(Game.buy_vehicle.bind(i)), cur or Game.money + trade < int(v.price), 120))

	_section(c, "Lifestyle")
	var lr := _hbox(c)
	for i in D.LIFESTYLES.size():
		var ls = D.LIFESTYLES[i]
		lr.add_child(_button("%s ($%s/mo)" % [ls.name, Game.fmt(ls.cost)], _life_act.bind(Game.set_lifestyle.bind(i)), i == Game.lifestyle))

	_section(c, "Vacation (1 month off - not during construction)")
	var vr := _hbox(c)
	for i in D.VACATIONS.size():
		var va = D.VACATIONS[i]
		vr.add_child(_button("%s ($%s, stress -%d)" % [va.name, Game.fmt(va.cost), va.stress], _do.bind(Game.take_vacation.bind(i)),
			not Game.current.is_empty() or Game.money < int(va.cost)))

	_section(c, "Give back (repairs reputation; once every 6 months)")
	var cr := _hbox(c)
	for i in D.CHARITY.size():
		var ch = D.CHARITY[i]
		cr.add_child(_button("%s ($%s)" % [ch.name, Game.fmt(ch.cost)], _do.bind(Game.donate.bind(i)), Game.charity_cooldown > 0 or Game.money < int(ch.cost)))
	if Game.charity_cooldown > 0:
		c.add_child(_label("Next donation possible in %d month(s)." % Game.charity_cooldown, 13, C_DIM))

	_section(c, "Finances")
	var fr := _hbox(c)
	fr.add_child(_button("Pay off student loan", _do.bind(Game.pay_loan), Game.loan <= 0 or Game.money <= 0))
	fr.add_child(_button("Retire and see your legacy", _confirm_retire, not Game.can_retire() or not Game.current.is_empty()))
	if not Game.can_retire():
		c.add_child(_label("You can retire from age 50, or after 6 successful landmarks. Mandatory retirement at %d." % Game.RETIRE_AGE, 13, C_DIM))


func _life_act(action: Callable) -> void:
	action.call()
	_show_life()


func _confirm_retire() -> void:
	Game.popup("Retire?", "Hang up your hard hat for good and see how history remembers you?", [
		{"text": "Yes, retire", "fn": Game.retire},
		{"text": "Not yet"},
	])
	_after_action()


# ===========================================================================
# Media & TV
# ===========================================================================
func _show_media() -> void:
	var c := _framed("media")
	_heading(c, "Media & TV", "Reputation is whether people trust your work. Fame is how often they see your face. You can have one without the other.")
	_tv_panel(c, Game.news[0] if not Game.news.is_empty() else "Nothing about you on the news. Yet.")

	var img := _card(c)
	img.add_child(_label("Reputation: %d (%s)    |    Fame: %d (%s)" % [Game.reputation, Game.rep_label(), Game.fame, Game.fame_label()], 17))
	var blurb := "Nobody outside your office knows your name."
	if Game.reputation >= 40 and Game.fame >= 40:
		blurb = "A national treasure. Talk shows call, brands queue up, and kids want to be engineers because of you."
	elif Game.reputation <= -30 and Game.fame >= 30:
		blurb = "Infamous. Your face is a punchline on late-night TV and sponsors won't touch you."
	elif Game.reputation <= -30:
		blurb = "Your name makes clients nervous. Big contracts are drying up."
	elif Game.fame >= 25:
		blurb = "You're recognised in restaurants. Brands are starting to notice you."
	elif Game.reputation >= 25:
		blurb = "Respected in the industry, if not yet famous. Iconic designs and landmarks will get you on TV."
	img.add_child(_label(blurb, 15, C_DIM, true))

	_section(c, "Brand deals")
	if Game.endorsements.is_empty():
		c.add_child(_label("No brand deals. Sponsors approach engineers with fame 25+ and reputation 10+.", 14, C_DIM, true))
	for e in Game.endorsements:
		c.add_child(_label("%s  -  $%s/month, %d months left" % [e.brand, Game.fmt(e.monthly), e.months_left], 15, C_GOOD))

	_section(c, "Headlines about you")
	for n in Game.news:
		c.add_child(_label("- " + n, 14, C_TEXT, true))


# ===========================================================================
# Portfolio
# ===========================================================================
func _show_portfolio() -> void:
	var c := _framed("portfolio")
	var s: Dictionary = Game.stats
	_heading(c, "Portfolio", "Projects: %d   |   Masterpieces: %d   |   Collapses: %d   |   Landmarks: %d / %d   |   Fees earned: $%s" % [
		s.get("projects", 0), s.get("masterpieces", 0), s.get("collapses", 0), Game.successful_landmarks(), D.LANDMARKS.size(), Game.fmt(s.get("earned", 0))])
	if Game.completed.is_empty():
		c.add_child(_label("Nothing built yet. Everyone starts somewhere.", 15, C_DIM))
	for e in Game.completed:
		var o: Dictionary = D.OUTCOMES[e.outcome]
		var card := _card(c, C_LANDMARK if e.landmark else C_PANEL2)
		var hb := _hbox(card)
		var l := _label(("LANDMARK: " if e.landmark else "") + e.name, 17, C_GOLD if e.landmark else C_TEXT)
		l.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		hb.add_child(l)
		hb.add_child(_label("%s  |  %s" % [Game.types_for(e.kind)[e.type].name, e.date], 14, C_DIM))
		hb.add_child(_label(o.label, 15, Color(o.color)))


# ===========================================================================
# Ending
# ===========================================================================
func _show_ending() -> void:
	screen = "ending"
	var vb := _centered_panel(760)
	var lg := Game.legacy()
	var title := "Retirement"
	var story := ""
	match Game.game_over:
		"bankrupt":
			title = "Bankrupt"
			story = "The bank seizes your accounts. You sell the car, then the furniture, then the drawing table. You never design again."
		"arrested":
			title = "Arrested"
			story = "The trial is front-page news for weeks. Behind the kickbacks and the cut corners were real structures - and real people who trusted them."
		_:
			story = "At your farewell party, colleagues raise a glass. %d projects, %d landmarks, and a name that %s." % [
				Game.stats.get("projects", 0), Game.successful_landmarks(),
				"will be taught in engineering schools" if lg.score >= 800 else ("people in the industry remember" if lg.score >= 300 else "fades quickly")]
	vb.add_child(_label(title, 40, C_GOLD))
	vb.add_child(_label(story, 17, C_TEXT, true))
	vb.add_child(_label("Legacy: " + lg.title, 26, C_ACCENT))
	vb.add_child(_label("Legacy score %d   |   Reputation %d   |   Fame %d   |   Money $%s   |   Age %d" % [lg.score, Game.reputation, Game.fame, Game.fmt(Game.money), Game.get_age()], 15, C_DIM, true))
	var built: Array = []
	for e in Game.completed:
		if e.landmark:
			built.append("%s (%s)" % [e.name, String(D.OUTCOMES[e.outcome].label).to_lower()])
	if not built.is_empty():
		vb.add_child(_label("Landmarks: " + ", ".join(PackedStringArray(built)), 15, C_TEXT, true))
	Game.delete_save()
	vb.add_child(_button("Main Menu", _show_title))


# ===========================================================================
# Save / menu
# ===========================================================================
func _on_save() -> void:
	Game.save_game()
	Game.popup("Saved", "Your career has been saved.")
	_after_action()


func _on_main_menu() -> void:
	Game.save_game()
	_show_title()
