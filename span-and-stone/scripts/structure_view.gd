extends Control
## Draws a bridge or dam procedurally: six bridge types, five dam types,
## construction progress (0..1), and a collapsed state.

var kind := "bridge"
var stype := "beam"
var progress := 1.0
var collapsed := false
var style := 1          # 0 utilitarian, 1 elegant, 2 iconic
var caption := ""
var valley := "wide"
var _t := 0.0


func setup(k: String, t: String, p: float = 1.0, c: bool = false, s: int = 1, cap: String = "", v: String = "wide") -> void:
	kind = k
	stype = t
	progress = clampf(p, 0.0, 1.0)
	collapsed = c
	style = s
	caption = cap
	valley = v
	queue_redraw()


func _process(delta: float) -> void:
	_t += delta
	queue_redraw()


func _steel() -> Color:
	match style:
		0:
			return Color("9aa5b1")
		2:
			return Color("e2522b")   # a nod to "International Orange"
	return Color("eef3f7")


func _draw() -> void:
	var w := size.x
	var h := size.y
	if w < 20.0 or h < 20.0:
		return
	_draw_sky(w, h)
	if kind == "dam":
		_draw_dam(w, h)
	else:
		_draw_bridge(w, h)
	if caption != "":
		draw_string(ThemeDB.fallback_font, Vector2(12, 24), caption, HORIZONTAL_ALIGNMENT_LEFT, -1, 16, Color(1, 1, 1, 0.9))
	draw_rect(Rect2(Vector2.ZERO, size), Color(1, 1, 1, 0.15), false, 1.0)


func _draw_sky(w: float, h: float) -> void:
	var top := Color("0b2545")
	var bottom := Color("d99a7a")
	draw_polygon(PackedVector2Array([Vector2(0, 0), Vector2(w, 0), Vector2(w, h * 0.6), Vector2(0, h * 0.6)]),
		PackedColorArray([top, top, bottom, bottom]))
	draw_circle(Vector2(w * 0.8, h * 0.3), h * 0.07, Color(1.0, 0.85, 0.55, 0.9))
	var hills := PackedVector2Array([Vector2(0, h * 0.5)])
	for i in 9:
		var x := w * i / 8.0
		hills.append(Vector2(x, h * (0.42 + 0.05 * sin(i * 1.7))))
	hills.append(Vector2(w, h * 0.5))
	hills.append(Vector2(w, h))
	hills.append(Vector2(0, h))
	draw_colored_polygon(hills, Color("33415c"))


# ---------------------------------------------------------------------------
# Bridges
# ---------------------------------------------------------------------------
func _draw_bridge(w: float, h: float) -> void:
	var deck_y := h * 0.5
	var water_y := h * 0.66
	var L := w * 0.1
	var R := w * 0.9
	var span := R - L
	var mid := (L + R) / 2.0
	var steel := _steel()
	var concrete := Color("b9b4a9")

	draw_rect(Rect2(0, water_y, w, h - water_y), Color("1f4f7a"))
	for i in 14:
		var x := fmod(i * w / 14.0 + _t * 18.0, w)
		var y := water_y + 8.0 + (i % 4) * (h - water_y) / 5.0
		draw_line(Vector2(x, y), Vector2(x + 22, y), Color(1, 1, 1, 0.18), 2.0)
	var bank := Color("4a5a3a")
	draw_colored_polygon(PackedVector2Array([Vector2(0, deck_y + 4), Vector2(L, deck_y + 4), Vector2(L + w * 0.04, h), Vector2(0, h)]), bank)
	draw_colored_polygon(PackedVector2Array([Vector2(R, deck_y + 4), Vector2(w, deck_y + 4), Vector2(w, h), Vector2(R - w * 0.04, h)]), bank)

	var pf := clampf(progress / 0.35, 0.0, 1.0)            # foundations, piers, towers
	var pc := clampf((progress - 0.3) / 0.35, 0.0, 1.0)    # arches, cables, arms
	var pd := clampf((progress - 0.55) / 0.45, 0.0, 1.0)   # deck
	if collapsed:
		pf = 1.0
		pc = 1.0
		pd = 1.0

	match stype:
		"beam":
			for f in [0.2, 0.4, 0.6, 0.8]:
				_pier(L + span * f, deck_y, h, 10.0, pf, concrete)
		"truss":
			for f in [0.333, 0.667]:
				_pier(L + span * f, deck_y, h, 12.0, pf, concrete)
			var th := h * 0.09
			var n := 12
			for i in n:
				var x0 := L + span * i / n
				var x1 := L + span * (i + 1) / n
				if collapsed and x1 > mid - span * 0.1 and x0 < mid + span * 0.1:
					continue
				if not (_built(x0, L, R, pd) and _built(x1, L, R, pd)):
					continue
				draw_line(Vector2(x0, deck_y - th), Vector2(x1, deck_y - th), steel, 3.0)
				draw_line(Vector2(x0, deck_y), Vector2(x0, deck_y - th), steel, 2.0)
				if i % 2 == 0:
					draw_line(Vector2(x0, deck_y), Vector2(x1, deck_y - th), steel, 2.0)
				else:
					draw_line(Vector2(x0, deck_y - th), Vector2(x1, deck_y), steel, 2.0)
		"arch":
			var ax0 := L + span * 0.04
			var ax1 := R - span * 0.04
			var apex := deck_y - h * 0.2
			var k := (water_y - deck_y) / (water_y - apex)
			var tc := (1.0 - sqrt(1.0 - k)) / 2.0
			for t in [tc, 1.0 - tc]:
				var px: float = lerpf(ax0, ax1, t)
				_pier(px, deck_y - h * 0.07, water_y + 4.0, 18.0, pf, concrete)
			var steps := 40
			for i in steps:
				var t0 := float(i) / steps
				var t1 := float(i + 1) / steps
				if not (t1 <= pc / 2.0 + 0.001 or t0 >= 1.0 - pc / 2.0 - 0.001):
					continue
				if collapsed and t0 > 0.4 and t1 < 0.65:
					continue
				var p0 := Vector2(lerpf(ax0, ax1, t0), water_y - (water_y - apex) * 4.0 * t0 * (1.0 - t0))
				var p1 := Vector2(lerpf(ax0, ax1, t1), water_y - (water_y - apex) * 4.0 * t1 * (1.0 - t1))
				draw_line(p0, p1, steel, 5.0)
				draw_line(p0 + Vector2(0, 10), p1 + Vector2(0, 10), steel.darkened(0.2), 2.0)
				if i % 2 == 0 and pd > 0.0 and _built(p0.x, L, R, pd) and not collapsed:
					draw_line(p0, Vector2(p0.x, deck_y), steel.darkened(0.1), 1.5)
		"cantilever":
			for side in [-1.0, 1.0]:
				var x: float = mid + side * span * 0.22
				_pier(x, deck_y, h, 14.0, pf, concrete)
				var a := span * 0.2 * pc
				var topy := deck_y - h * 0.17
				if a <= 0.0:
					continue
				for dir in [-1.0, 1.0]:
					if collapsed and dir == -side:
						a = span * 0.08
					var ex: float = x + dir * a
					draw_line(Vector2(x, topy), Vector2(ex, deck_y), steel, 4.0)
					draw_line(Vector2(x, deck_y), Vector2(ex, deck_y), steel, 3.0)
					for j in range(1, 5):
						var xa: float = x + dir * a * j / 5.0
						var ya: float = lerpf(topy, deck_y, j / 5.0)
						draw_line(Vector2(xa, deck_y), Vector2(xa, ya), steel, 1.5)
						var xb: float = x + dir * a * (j - 1) / 5.0
						var yb: float = lerpf(topy, deck_y, (j - 1) / 5.0)
						draw_line(Vector2(xb, yb), Vector2(xa, deck_y), steel, 1.5)
					a = span * 0.2 * pc
				draw_line(Vector2(x, topy), Vector2(x, deck_y), steel, 4.0)
		"cable_stayed":
			for side in [-1.0, 1.0]:
				var x: float = mid + side * span * 0.2
				var topy := deck_y - h * 0.3
				var bottom := h
				var tower_top: float = bottom - (bottom - topy) * pf
				draw_rect(Rect2(x - 5, tower_top, 10, bottom - tower_top), concrete)
				if pf < 1.0:
					continue
				for j in range(1, 8):
					if float(j) / 7.0 > pc + 0.001:
						break
					for dir in [-1.0, 1.0]:
						var reach: float = span * 0.19 * j / 7.0
						var end := Vector2(x + dir * reach, deck_y)
						var start := Vector2(x, topy + j * 4.0)
						if collapsed and dir == -side:
							draw_line(start, Vector2(end.x, water_y + 10.0 + j * 3.0), steel.darkened(0.3), 1.0)
						elif _built(end.x, L, R, pd) or pd <= 0.0:
							draw_line(start, end if pd > 0.0 else Vector2(x + dir * 6.0, topy + j * 8.0), steel, 1.5)
		"suspension":
			var xa := L + span * 0.2
			var xb := R - span * 0.2
			var topy := deck_y - h * 0.3
			var half := (xb - xa) / 2.0
			for x in [xa, xb]:
				var tower_top: float = h - (h - topy) * pf
				draw_rect(Rect2(x - 6, tower_top, 12, h - tower_top), steel.darkened(0.1))
				if pf >= 1.0:
					draw_rect(Rect2(x - 9, topy + 10, 18, 4), steel.darkened(0.2))
			if pf >= 1.0 and pc > 0.0:
				var sag := deck_y - 8.0
				draw_line(Vector2(L, deck_y), Vector2(xa, topy), steel, 3.0)
				draw_line(Vector2(R, deck_y), Vector2(xb, topy), steel, 3.0)
				var prev := Vector2(xa, topy)
				var steps := 40
				for i in range(1, steps + 1):
					var x := lerpf(xa, xb, float(i) / steps)
					var u := (x - mid) / half
					var y := sag + (topy - sag) * u * u
					if collapsed:
						y = lerpf(topy, water_y + 12.0, 1.0 - u * u)
					var pt := Vector2(x, y)
					var t := float(i) / steps
					if t <= pc / 2.0 + 0.001 or t >= 1.0 - pc / 2.0 - 0.001:
						draw_line(prev, pt, steel, 3.0)
						if not collapsed and i % 2 == 0 and pd > 0.0 and _built(x, L, R, pd):
							draw_line(pt, Vector2(x, deck_y), steel.darkened(0.15), 1.0)
					prev = pt

	_draw_deck(L, R, deck_y, water_y, pd, steel if stype != "beam" else concrete)
	if progress < 1.0 and not collapsed:
		var crane_x := L + span * (0.15 + 0.7 * progress)
		draw_rect(Rect2(crane_x - 22, water_y - 6, 44, 10), Color("5d4037"))   # barge
		_draw_crane(crane_x, water_y - 6, h * 0.28 + (water_y - deck_y))


func _built(x: float, L: float, R: float, pd: float) -> bool:
	var half := (R - L) / 2.0 * pd
	return x <= L + half + 0.5 or x >= R - half - 0.5


func _pier(x: float, top_y: float, bottom: float, width: float, pf: float, col: Color) -> void:
	var height := (bottom - top_y) * pf
	if height <= 0.0:
		return
	draw_rect(Rect2(x - width / 2.0, bottom - height, width, height), col)


func _draw_deck(L: float, R: float, y: float, water_y: float, pd: float, col: Color) -> void:
	var mid := (L + R) / 2.0
	var dc := col.darkened(0.15)
	if collapsed:
		draw_line(Vector2(L, y), Vector2(mid - 40, y + 25), dc, 7.0)
		draw_line(Vector2(mid - 40, y + 25), Vector2(mid - 60, water_y + 14), dc.darkened(0.2), 7.0)
		draw_line(Vector2(R, y), Vector2(mid + 50, water_y + 8), dc.darkened(0.2), 7.0)
		for i in 6:
			var r := 4.0 + 3.0 * sin(_t * 3.0 + i)
			draw_circle(Vector2(mid - 70 + i * 26, water_y + 4), r, Color(1, 1, 1, 0.5))
		return
	var half := (R - L) / 2.0 * pd
	if half <= 0.0:
		return
	draw_rect(Rect2(L, y - 4, half, 8), dc)
	draw_rect(Rect2(R - half, y - 4, half, 8), dc)
	if pd >= 1.0:
		var span := R - L
		for k in 4:
			var cx := L + fmod(_t * 55.0 + k * span / 4.0, span)
			draw_rect(Rect2(cx, y - 9, 10, 5), [Color("ffd54f"), Color("e57373"), Color("81d4fa"), Color("ffffff")][k])


func _draw_crane(x: float, base_y: float, height: float) -> void:
	var yellow := Color("f9c74f")
	draw_line(Vector2(x, base_y), Vector2(x, base_y - height), yellow, 3.0)
	draw_line(Vector2(x - height * 0.25, base_y - height), Vector2(x + height * 0.6, base_y - height), yellow, 3.0)
	var hook_x := x + height * 0.45 + sin(_t * 1.5) * 6.0
	draw_line(Vector2(hook_x, base_y - height), Vector2(hook_x, base_y - height * 0.45), Color(0.9, 0.9, 0.9), 1.0)
	draw_rect(Rect2(hook_x - 6, base_y - height * 0.45, 12, 6), Color("7a7a7a"))


# ---------------------------------------------------------------------------
# Dams (side cross-section: reservoir on the left, river on the right)
# ---------------------------------------------------------------------------
func _draw_dam(w: float, h: float) -> void:
	var ground_y := h * 0.86
	var H := h * 0.58
	var cx := w * 0.45
	var rock := Color("5d4e40")

	# Canyon walls behind the dam
	if valley == "narrow":
		draw_colored_polygon(PackedVector2Array([Vector2(0, h * 0.12), Vector2(cx - H * 0.35, h * 0.18), Vector2(cx - H * 0.2, ground_y), Vector2(0, ground_y)]), rock.darkened(0.25))
		draw_colored_polygon(PackedVector2Array([Vector2(w, h * 0.1), Vector2(cx + H * 0.5, h * 0.16), Vector2(cx + H * 0.3, ground_y), Vector2(w, ground_y)]), rock.darkened(0.25))
	else:
		draw_colored_polygon(PackedVector2Array([Vector2(0, h * 0.4), Vector2(w * 0.3, h * 0.36), Vector2(w * 0.7, h * 0.38), Vector2(w, h * 0.34), Vector2(w, ground_y), Vector2(0, ground_y)]), Color("4b5d3f").darkened(0.2))

	var hf := clampf(progress / 0.8, 0.0, 1.0)
	var fill := clampf((progress - 0.65) / 0.35, 0.0, 1.0)
	if collapsed:
		hf = 0.55
		fill = 0.3

	# Reservoir and river
	var level_y := ground_y - H * 0.85 * fill
	if fill > 0.0:
		draw_rect(Rect2(0, level_y, cx, ground_y - level_y), Color("2a6496"))
		for i in 6:
			var x := fmod(i * cx / 6.0 + _t * 12.0, cx)
			draw_line(Vector2(x, level_y + 6), Vector2(x + 16, level_y + 6), Color(1, 1, 1, 0.25), 2.0)
	draw_rect(Rect2(cx, ground_y - 6, w - cx, 6), Color("2a6496"))

	var pts := _dam_profile(cx, ground_y, H, hf)
	if stype == "buttress":
		var but := PackedVector2Array([
			Vector2(cx - 0.3 * H, ground_y), Vector2(cx - 0.05 * H, ground_y - 0.95 * H * hf), Vector2(cx + 0.35 * H, ground_y)])
		draw_colored_polygon(but, Color("a8a397"))
		for j in 4:
			var fx := lerpf(cx - 0.2 * H, cx + 0.25 * H, j / 3.0)
			draw_line(Vector2(fx, ground_y), Vector2(fx, ground_y - H * hf * (0.75 - j * 0.15)), Color("8a8579"), 2.0)
	if pts.size() >= 3:
		var col := Color("8d6e4a") if stype == "embankment" else Color("cfcac0")
		draw_colored_polygon(pts, col)
		draw_polyline(pts, col.darkened(0.3), 2.0)
		if stype == "embankment":
			for j in range(1, 6):
				var yy := ground_y - H * hf * j / 6.0
				var half_w := lerpf(1.1, 0.08, float(j) / 6.0) * H
				draw_line(Vector2(cx - half_w, yy), Vector2(cx + half_w, yy), col.darkened(0.15), 1.0)

	if collapsed:
		# Breach: debris and a flood wave downstream
		for i in 7:
			var bx := cx + H * 0.3 + i * 22.0
			draw_rect(Rect2(bx, ground_y - 10 - (i % 3) * 6, 12, 8), Color("9e9a90"))
		var flood := PackedVector2Array([Vector2(cx, ground_y - H * 0.35), Vector2(w, ground_y - H * 0.12 - 4 * sin(_t * 4.0)), Vector2(w, ground_y), Vector2(cx, ground_y)])
		draw_colored_polygon(flood, Color(0.25, 0.45, 0.65, 0.85))
		for i in 8:
			var fx := fmod(cx + i * 40.0 + _t * 90.0, w - cx) + cx
			draw_circle(Vector2(fx, ground_y - H * 0.2), 4.0, Color(1, 1, 1, 0.6))
	elif progress >= 1.0 and pts.size() >= 4:
		# Spillway flow down the downstream face, and a power house
		var crest: Vector2 = pts[2]
		var toe: Vector2 = pts[pts.size() - 1]
		for i in 6:
			var t := fmod(_t * 0.8 + i / 6.0, 1.0)
			var p := crest.lerp(toe, t)
			draw_line(p, p + (toe - crest).normalized() * 12.0, Color(1, 1, 1, 0.7), 2.0)
		draw_rect(Rect2(toe.x + 6, ground_y - 22, 40, 22), Color("90a4ae"))
		draw_line(Vector2(crest.x - 30, crest.y), Vector2(crest.x + 10, crest.y), Color("37474f"), 2.0)

	# Bedrock
	draw_rect(Rect2(0, ground_y, w, h - ground_y), rock)
	if progress < 1.0 and not collapsed:
		_draw_crane(cx + H * 0.45, ground_y, H * 1.05)


func _dam_profile(cx: float, ground_y: float, H: float, hf: float) -> PackedVector2Array:
	var rel: Array = []
	match stype:
		"gravity":
			rel = [[-0.12, 0.0], [-0.12, 1.0], [-0.04, 1.0], [0.55, 0.0]]
		"embankment":
			rel = [[-1.1, 0.0], [-0.08, 1.0], [0.08, 1.0], [1.1, 0.0]]
		"arch":
			rel = [[-0.06, 0.0], [-0.03, 1.0], [0.03, 1.0], [0.09, 0.5], [0.1, 0.0]]
		"arch_gravity":
			rel = [[-0.1, 0.0], [-0.08, 1.0], [0.0, 1.0], [0.12, 0.6], [0.32, 0.0]]
		"buttress":
			rel = [[-0.35, 0.0], [-0.08, 1.0], [-0.02, 1.0], [-0.28, 0.0]]
	var out := PackedVector2Array()
	if hf <= 0.01:
		return out
	for r in rel:
		out.append(Vector2(cx + float(r[0]) * H, ground_y - float(r[1]) * H * hf))
	return out
