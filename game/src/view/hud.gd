class_name Hud
extends Control
## Health bars, timer, round pips, combo counter and big announcer text.

var sim: MatchSim
var banner := ""
var banner_t := 0
var combo_text := ["", ""]
var combo_t := [0, 0]
var shown_health := [0.0, 0.0]
var hint := ""


func setup(p_sim: MatchSim) -> void:
	sim = p_sim
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	for i in 2:
		shown_health[i] = float(sim.f[i].health)
	add_event({"type": "round_start", "round": sim.round_no})


func add_event(e: Dictionary) -> void:
	match e["type"]:
		"round_start":
			_banner("РАУНД %d" % e["round"], 60)
		"fight":
			_banner("БІЙ!", 50)
		"hit":
			if e.get("combo", 0) >= 2:
				var who: int = e["who"]
				combo_text[who] = "%d УДАРИ!" % e["combo"] if e["combo"] < 5 else "%d УДАРІВ!" % e["combo"]
				combo_t[who] = 70
		"tech":
			_banner("ВИРВАВСЯ!", 40)
		"round_end":
			if e.get("timeout", false):
				_banner("ЧАС!", 120)
			else:
				_banner("НОКАУТ!", 120)
		"match_end":
			var w: int = e["winner"]
			if w == 2:
				_banner("НІЧИЯ!", 100000)
			else:
				_banner("%s ПЕРЕМІГ!" % sim.f[w].def["name"].to_upper(), 100000)


func _banner(text: String, frames: int) -> void:
	banner = text
	banner_t = frames


func _process(_delta: float) -> void:
	banner_t = maxi(0, banner_t - 1)
	for i in 2:
		combo_t[i] = maxi(0, combo_t[i] - 1)
		shown_health[i] = move_toward(shown_health[i], sim.f[i].health, 6.0)
	queue_redraw()


func _draw() -> void:
	var font := ThemeDB.fallback_font
	var w := size.x
	var bar_w := minf(500.0, w / 2.0 - 90.0)
	for i in 2:
		var me: Fighter = sim.f[i]
		var max_h: float = me.def["health"]
		var x0 := 30.0 if i == 0 else w - 30.0 - bar_w
		var r := Rect2(x0, 30, bar_w, 28)
		draw_rect(r.grow(4), Color("140826"))
		draw_rect(r, Color("5a1030"))
		var lag: float = shown_health[i] / max_h
		var cur := me.health / max_h
		var lag_r := Rect2(r.position, Vector2(bar_w * lag, 28))
		var cur_r := Rect2(r.position, Vector2(bar_w * cur, 28))
		if i == 1:
			lag_r.position.x = r.end.x - lag_r.size.x
			cur_r.position.x = r.end.x - cur_r.size.x
		draw_rect(lag_r, Color("ff5a5a"))
		draw_rect(cur_r, Color("ffd84a") if cur > 0.3 else Color("ff8a3a"))
		var name: String = me.def["name"]
		var nx := x0 if i == 0 else r.end.x - font.get_string_size(name, HORIZONTAL_ALIGNMENT_LEFT, -1, 26).x
		draw_string(font, Vector2(nx, 90), name, HORIZONTAL_ALIGNMENT_LEFT, -1, 26, Color.WHITE)
		# Round pips
		for k in MatchSim.ROUNDS_TO_WIN:
			var px := (x0 + bar_w - 20 - k * 26) if i == 0 else (x0 + 20 + k * 26)
			draw_circle(Vector2(px, 82), 9, Color("140826"))
			if me.rounds > k:
				draw_circle(Vector2(px, 82), 7, Color("ffd84a"))
		if combo_t[i] > 0:
			var cx := 40.0 if i == 0 else w - 260.0
			draw_string(font, Vector2(cx, 200), combo_text[i], HORIZONTAL_ALIGNMENT_LEFT, -1, 40, Color("ffe066"))
	# Timer
	var secs := ceili(sim.timer / 60.0)
	var ts := str(secs)
	var tsz := font.get_string_size(ts, HORIZONTAL_ALIGNMENT_LEFT, -1, 48)
	draw_string(font, Vector2(w / 2.0 - tsz.x / 2.0, 70), ts, HORIZONTAL_ALIGNMENT_LEFT, -1, 48, Color.WHITE)
	if banner_t > 0 and banner != "":
		var bsz := font.get_string_size(banner, HORIZONTAL_ALIGNMENT_LEFT, -1, 84)
		var pos := Vector2(w / 2.0 - bsz.x / 2.0, size.y * 0.42)
		draw_string_outline(font, pos, banner, HORIZONTAL_ALIGNMENT_LEFT, -1, 84, 14, Color("2a0b4a"))
		draw_string(font, pos, banner, HORIZONTAL_ALIGNMENT_LEFT, -1, 84, Color("ffe066"))
	if hint != "":
		var hsz := font.get_string_size(hint, HORIZONTAL_ALIGNMENT_LEFT, -1, 22)
		draw_string(font, Vector2(w / 2.0 - hsz.x / 2.0, size.y * 0.55), hint, HORIZONTAL_ALIGNMENT_LEFT, -1, 22, Color.WHITE)
