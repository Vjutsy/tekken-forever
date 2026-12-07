class_name FighterView
extends Node2D
## Draws one fighter from its sim state. Placeholder "cutout" art: body parts are
## posed every frame by a tiny procedural rig (2-bone IK for limbs). Real
## Skeleton2D art can replace this later without touching the sim.
## Floats are fine here: the view never feeds back into the sim.

const GROUND_Y := 640.0

var sim: MatchSim
var idx := 0
var tint := Color.WHITE

const PALETTES := {
	"glorp": {"body": Color("7ce35a"), "dark": Color("3e9a2e"), "accent": Color("ff6fa8"), "eye": Color.WHITE},
	"zix": {"body": Color("9b6bff"), "dark": Color("5a3aae"), "accent": Color("ffa23a"), "eye": Color("7ff9ff")},
}


func setup(p_sim: MatchSim, p_idx: int) -> void:
	sim = p_sim
	idx = p_idx


func _process(_delta: float) -> void:
	var me: Fighter = sim.f[idx]
	position = Vector2(me.x / 100.0, GROUND_Y - me.y / 100.0)
	scale.x = me.facing
	queue_redraw()


func _draw() -> void:
	var me: Fighter = sim.f[idx]
	var pal: Dictionary = PALETTES[me.char_id]
	var pose := _pose(me)
	var flash := me.state == Fighter.S.HITSTUN and me.sf < 3
	var mod := Color(1.6, 1.6, 1.6) if flash else Color.WHITE

	_draw_shadow(me.y / 100.0)

	draw_set_transform(Vector2(pose["lean"], pose["drop"]), pose["rot"], Vector2.ONE)
	if me.char_id == "glorp":
		_draw_glorp(me, pal, pose, mod)
	else:
		_draw_zix(me, pal, pose, mod)
	draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)


func _draw_shadow(height_px: float) -> void:
	var s := clampf(1.0 - height_px / 400.0, 0.4, 1.0)
	var pts := PackedVector2Array()
	for k in 16:
		var a := TAU * k / 16.0
		pts.append(Vector2(cos(a) * 46.0 * s, height_px + sin(a) * 7.0 * s))
	draw_colored_polygon(pts, Color(0, 0, 0, 0.35))


# ------------------------------------------------------------------ pose

## Returns limb targets (local px, y up is negative) and body offsets for this frame.
func _pose(me: Fighter) -> Dictionary:
	var t := sim.frame
	var bob := sin(t * 0.12) * 3.0
	var crouch := me.is_crouching()
	var body_h := 0.62 if crouch else 1.0
	var p := {
		"lean": 0.0, "rot": 0.0, "drop": 0.0, "squash": body_h, "bob": bob,
		"hand_f": Vector2(32, -105 * body_h), "hand_b": Vector2(-22, -100 * body_h),
		"foot_f": Vector2(18, 0), "foot_b": Vector2(-18, 0),
		"eyes": "open", "mouth": "neutral",
	}
	match me.state:
		Fighter.S.WALK_F, Fighter.S.WALK_B:
			var ph := t * 0.35 * (1 if me.state == Fighter.S.WALK_F else -1)
			p["foot_f"] = Vector2(18 + sin(ph) * 16, -maxf(0, cos(ph)) * 10)
			p["foot_b"] = Vector2(-18 - sin(ph) * 16, -maxf(0, -cos(ph)) * 10)
			p["bob"] = absf(sin(ph)) * 4.0
		Fighter.S.PREJUMP, Fighter.S.LAND:
			p["squash"] = 0.8
		Fighter.S.JUMP:
			p["foot_f"] = Vector2(22, -30)
			p["foot_b"] = Vector2(-10, -25)
			p["hand_b"] = Vector2(-35, -140)
		Fighter.S.BLOCKSTUN:
			p["hand_f"] = Vector2(28, -140 * body_h)
			p["hand_b"] = Vector2(18, -120 * body_h)
			p["lean"] = -6.0
			p["eyes"] = "squint"
		Fighter.S.HITSTUN:
			p["lean"] = -14.0
			p["rot"] = -0.15
			p["hand_f"] = Vector2(-10, -60)
			p["eyes"] = "x"
			p["mouth"] = "ouch"
		Fighter.S.AIR_HIT, Fighter.S.THROWN:
			p["rot"] = -0.9
			p["eyes"] = "x"
			p["mouth"] = "ouch"
			p["hand_f"] = Vector2(-30, -150)
			p["foot_f"] = Vector2(40, -10)
		Fighter.S.KNOCKDOWN, Fighter.S.KO:
			if me.y == 0:
				p["rot"] = -PI / 2.0
				p["drop"] = -20.0
			else:
				p["rot"] = -1.2
			p["eyes"] = "x"
			p["mouth"] = "ouch"
		Fighter.S.THROWING:
			p["hand_f"] = Vector2(60, -115)
			p["hand_b"] = Vector2(55, -95)
			p["mouth"] = "grin"
		Fighter.S.WIN:
			p["hand_f"] = Vector2(20, -200)
			p["hand_b"] = Vector2(-30, -195)
			p["mouth"] = "grin"
			p["bob"] = absf(sin(t * 0.2)) * 10.0
		Fighter.S.ATTACK:
			_attack_pose(me, p)
	return p


func _attack_pose(me: Fighter, p: Dictionary) -> void:
	var m := me.move()
	var box: Array = m.get("box", [])
	var startup: float = m["startup"]
	var active: float = m["active"]
	var recovery: float = m["recovery"]
	var sf := float(me.sf)
	var ext := 0.0  # 0 = rest, 1 = fully extended
	if sf < startup:
		ext = -0.25 * (sf / startup)  # wind-up
	elif sf < startup + active:
		ext = 1.0
	else:
		ext = clampf(1.0 - (sf - startup - active) / maxf(1.0, recovery * 0.6), 0.0, 1.0)
	p["mouth"] = "yell"
	if box.is_empty():
		# Projectile throw: palm forward.
		p["hand_f"] = Vector2(lerpf(30, 75, maxf(ext, 0)), -105)
		p["hand_b"] = Vector2(lerpf(-20, 60, maxf(ext, 0)), -95)
		return
	var target := Vector2(float(box[2]) - 8.0, -(float(box[1]) + float(box[3])) / 2.0)
	var limb: String = m.get("limb", "arm")
	if limb == "leg":
		var rest: Vector2 = p["foot_f"]
		p["foot_f"] = rest.lerp(target, maxf(ext, 0)) + Vector2(ext * 10 if ext < 0 else 0.0, 0)
		p["lean"] = -8.0 * maxf(ext, 0)
	else:
		var rest2: Vector2 = p["hand_f"]
		if ext < 0:
			p["hand_f"] = rest2 + Vector2(-20 * -ext * 4, 0)
		else:
			p["hand_f"] = rest2.lerp(target, ext)
		p["lean"] = 8.0 * maxf(ext, 0)


# ------------------------------------------------------------------ rig helpers

## Two-bone IK: returns the elbow/knee point. `bend` = +1 / -1 picks the side.
static func ik(root: Vector2, target: Vector2, l1: float, l2: float, bend: float) -> Vector2:
	var d := root.distance_to(target)
	d = clampf(d, absf(l1 - l2) + 0.01, l1 + l2 - 0.01)
	var a := acos(clampf((l1 * l1 + d * d - l2 * l2) / (2.0 * l1 * d), -1.0, 1.0))
	var base := (target - root).angle()
	return root + Vector2.from_angle(base + a * bend) * l1


func _limb(root: Vector2, target: Vector2, l1: float, l2: float, bend: float, width: float, col: Color, stretchy := false) -> Vector2:
	var end := target
	if not stretchy and root.distance_to(target) > l1 + l2:
		end = root + (target - root).normalized() * (l1 + l2)
	var mid := ik(root, end, l1, l2, bend)
	if stretchy and root.distance_to(target) > l1 + l2:
		mid = root.lerp(end, 0.5)
	draw_line(root, mid, col, width, true)
	draw_line(mid, end, col, width, true)
	draw_circle(mid, width * 0.5, col)
	draw_circle(root, width * 0.5, col)
	return end


func _ellipse(center: Vector2, rx: float, ry: float, col: Color) -> void:
	var pts := PackedVector2Array()
	for k in 28:
		var a := TAU * k / 28.0
		pts.append(center + Vector2(cos(a) * rx, sin(a) * ry))
	draw_colored_polygon(pts, col)


func _eye(c: Vector2, r: float, kind: String, eye_col: Color) -> void:
	match kind:
		"x":
			draw_circle(c, r, eye_col)
			draw_line(c + Vector2(-r * 0.5, -r * 0.5), c + Vector2(r * 0.5, r * 0.5), Color.BLACK, 3.0)
			draw_line(c + Vector2(-r * 0.5, r * 0.5), c + Vector2(r * 0.5, -r * 0.5), Color.BLACK, 3.0)
		"squint":
			draw_line(c + Vector2(-r, 0), c + Vector2(r, 0), Color.BLACK, 4.0)
		_:
			draw_circle(c, r, eye_col)
			draw_circle(c + Vector2(r * 0.35, 0), r * 0.45, Color.BLACK)
			draw_circle(c + Vector2(r * 0.15, -r * 0.3), r * 0.15, Color.WHITE)


func _mouth(c: Vector2, kind: String, w: float) -> void:
	match kind:
		"yell":
			_ellipse(c, w * 0.5, w * 0.4, Color("2a0b1e"))
		"ouch":
			draw_arc(c + Vector2(0, 6), w * 0.4, PI + 0.4, TAU - 0.4, 10, Color("2a0b1e"), 3.0)
		"grin":
			draw_arc(c, w * 0.5, 0.2, PI - 0.2, 12, Color("2a0b1e"), 4.0)
		_:
			draw_line(c + Vector2(-w * 0.3, 0), c + Vector2(w * 0.3, 2), Color("2a0b1e"), 3.0)


# ------------------------------------------------------------------ characters

## Glorp: a wobbly jelly blob with rubber arms and one big eye on a stalk.
func _draw_glorp(_me: Fighter, pal: Dictionary, p: Dictionary, mod: Color) -> void:
	var sq: float = p["squash"]
	var bob: float = p["bob"]
	var body: Color = pal["body"] * mod
	var dark: Color = pal["dark"] * mod
	var hip_y := -40.0 * sq
	_limb(Vector2(-12, hip_y), p["foot_b"], 26, 24, 1, 15, dark)
	_limb(Vector2(16, -100 * sq), p["hand_b"], 34, 34, 1, 14, dark, true)
	var c := Vector2(0, -92 * sq + bob)
	_ellipse(c, 46 + (1.0 - sq) * 14, 62 * sq, body)
	_ellipse(c + Vector2(10, 18 * sq), 26, 30 * sq, body.lightened(0.15))
	_limb(Vector2(12, hip_y), p["foot_f"], 26, 24, 1, 16, body.darkened(0.1))
	var stalk_top := c + Vector2(6, -62 * sq - 34)
	draw_line(c + Vector2(4, -50 * sq), stalk_top, body, 9, true)
	_eye(stalk_top, 17, p["eyes"], pal["eye"])
	_mouth(c + Vector2(22, -8 * sq), p["mouth"], 22)
	var hand: Vector2 = _limb(Vector2(18, -100 * sq + bob), p["hand_f"], 34, 34, 1, 15, body, true)
	draw_circle(hand, 13, body.lightened(0.1))
	draw_circle(hand + Vector2(6, -4), 4, pal["accent"])


## Zix: small, three eyes, antenna, spindly two-bone limbs and a jet backpack.
func _draw_zix(_me: Fighter, pal: Dictionary, p: Dictionary, mod: Color) -> void:
	var sq: float = p["squash"]
	var bob: float = p["bob"]
	var body: Color = pal["body"] * mod
	var dark: Color = pal["dark"] * mod
	var accent: Color = pal["accent"] * mod
	var hip_y := -55.0 * sq
	_limb(Vector2(-8, hip_y), p["foot_b"], 32, 30, 1, 8, dark)
	_limb(Vector2(10, -110 * sq), p["hand_b"], 30, 30, -1, 7, dark)
	var c := Vector2(0, -105 * sq + bob)
	# Jet pack
	draw_rect(Rect2(c + Vector2(-42, -22), Vector2(18, 44)), accent)
	if sim.frame % 6 < 3:
		draw_colored_polygon(PackedVector2Array([c + Vector2(-40, 22), c + Vector2(-26, 22), c + Vector2(-33, 40)]), Color("ffe066"))
	_ellipse(c, 32, 52 * sq, body)
	_ellipse(c + Vector2(4, 16 * sq), 18, 22 * sq, body.lightened(0.2))
	_limb(Vector2(8, hip_y), p["foot_f"], 32, 30, 1, 9, body.darkened(0.1))
	# Antenna
	var ant := c + Vector2(-2, -52 * sq - 30 + sin(sim.frame * 0.25) * 3)
	draw_line(c + Vector2(0, -48 * sq), ant, dark, 3, true)
	draw_circle(ant, 6, accent)
	for k in 3:
		_eye(c + Vector2(-6 + k * 12, -24 * sq + (k % 2) * -8), 7, p["eyes"], pal["eye"])
	_mouth(c + Vector2(14, 6 * sq), p["mouth"], 16)
	var hand: Vector2 = _limb(Vector2(14, -110 * sq + bob), p["hand_f"], 30, 30, -1, 8, body)
	draw_circle(hand, 8, accent)
