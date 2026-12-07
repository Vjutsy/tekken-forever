class_name StageView
extends Node2D
## Background, projectiles, hit sparks and the optional hitbox overlay (F1).

const GROUND_Y := 640.0

var sim: MatchSim
var show_boxes := false
var sparks: Array = []  # {pos, age, heavy, kind}
var stars: Array = []


func setup(p_sim: MatchSim) -> void:
	sim = p_sim
	var rng := RandomNumberGenerator.new()
	rng.seed = 42
	for _i in 70:
		stars.append(Vector3(rng.randf_range(0, 1280), rng.randf_range(0, 430), rng.randf_range(1, 2.5)))


func add_event(e: Dictionary) -> void:
	if e.has("x"):
		var pos := Vector2(e["x"] / 100.0, GROUND_Y - e["y"] / 100.0)
		sparks.append({"pos": pos, "age": 0, "heavy": e.get("heavy", false), "kind": e["type"]})


func _process(_delta: float) -> void:
	for s in sparks:
		s["age"] += 1
	sparks = sparks.filter(func(s): return s["age"] < 16)
	queue_redraw()


func _draw() -> void:
	var t := sim.frame
	# Sky
	draw_rect(Rect2(0, 0, 1280, 720), Color("1b0d33"))
	draw_rect(Rect2(0, 260, 1280, 380), Color("2c1450"))
	for s in stars:
		var tw := 0.5 + 0.5 * sin(t * 0.05 + s.x)
		draw_circle(Vector2(s.x, s.y), s.z, Color(1, 1, 1, 0.3 + 0.5 * tw))
	# Planets
	draw_circle(Vector2(1040, 150), 90, Color("ff8a5c"))
	draw_arc(Vector2(1040, 150), 130, 2.6, 6.2, 40, Color("ffd36e"), 6)
	draw_circle(Vector2(220, 110), 34, Color("5cd6ff"))
	# Alien city silhouettes
	var x := 0.0
	var k := 0
	while x < 1280:
		var w := 60.0 + (k * 37) % 70
		var h := 90.0 + (k * 53) % 160
		draw_rect(Rect2(x, GROUND_Y - 40 - h, w - 10, h), Color("3a1d63"))
		draw_circle(Vector2(x + (w - 10) / 2.0, GROUND_Y - 40 - h), (w - 10) / 2.0, Color("3a1d63"))
		if k % 3 == 0:
			draw_circle(Vector2(x + 20, GROUND_Y - 20 - h), 4, Color("ffe066"))
		x += w
		k += 1
	# Floor
	draw_rect(Rect2(0, GROUND_Y - 40, 1280, 120), Color("4a2a7a"))
	draw_rect(Rect2(0, GROUND_Y, 1280, 80), Color("2b1747"))
	for i in 17:
		draw_line(Vector2(640 + (i - 8) * 60, GROUND_Y), Vector2(640 + (i - 8) * 160, 720), Color("5b3a90"), 2)
	draw_line(Vector2(0, GROUND_Y), Vector2(1280, GROUND_Y), Color("a383ff"), 3)


func draw_overlay(canvas: CanvasItem) -> void:
	# Projectiles
	for p in sim.projectiles:
		var c := Vector2(p["x"] / 100.0, GROUND_Y - p["y"] / 100.0)
		var r: float = p["w"] / 100.0
		var wob := sin(sim.frame * 0.6) * 3
		canvas.draw_circle(c, r + 8 + wob, Color(0.5, 1, 1, 0.25))
		canvas.draw_circle(c, r, Color("7ff9ff"))
		canvas.draw_circle(c + Vector2(-r * 0.3, -r * 0.3), r * 0.3, Color.WHITE)
	# Sparks
	for s in sparks:
		var a: float = 1.0 - s["age"] / 16.0
		var r2: float = (28.0 if s["heavy"] else 18.0) + s["age"] * 3.0
		var col := Color(1, 0.9, 0.3, a) if s["kind"] == "hit" else Color(0.5, 0.8, 1, a)
		for i in 8:
			var ang: float = TAU * i / 8.0 + s["age"] * 0.1
			canvas.draw_line(s["pos"] + Vector2.from_angle(ang) * r2 * 0.4, s["pos"] + Vector2.from_angle(ang) * r2, col, 4.0)
	if show_boxes:
		for i in 2:
			var me: Fighter = sim.f[i]
			_box(canvas, sim.hurtbox(me), Color(0.2, 0.6, 1, 0.35))
			var hb := sim.hitbox(me)
			if not hb.is_empty():
				_box(canvas, hb, Color(1, 0.2, 0.2, 0.5))


func _box(canvas: CanvasItem, b: Array, col: Color) -> void:
	var r := Rect2(b[0] / 100.0, GROUND_Y - b[3] / 100.0, (b[2] - b[0]) / 100.0, (b[3] - b[1]) / 100.0)
	canvas.draw_rect(r, col)
	canvas.draw_rect(r, Color(col, 1.0), false, 2.0)
