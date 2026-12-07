class_name MatchSim
extends RefCounted
## Deterministic fighting-game simulation. One call to step() = one 60 Hz frame.
## Rules for this file (see CLAUDE.md):
##   - ints only, no floats, no randomness, no engine time, no nodes
##   - every piece of state is saved by save_state() so rollback can rewind it

const U := 100  # sim units per pixel
const STAGE_L := 70 * U
const STAGE_R := 1210 * U
const START_X := [440 * U, 840 * U]
const ROUND_FRAMES := 99 * 60
const ROUNDS_TO_WIN := 2
const INTRO_FRAMES := 70
const ROUND_END_FRAMES := 150
const HIST_LEN := 32
const BUF_FRAMES := 5
const MOTION_WINDOW := 14
const PREJUMP_FRAMES := 3
const THROW_RANGE := 115 * U
const THROW_FRAMES := 26
const THROW_TECH := 7
const THROW_DMG := 110
const KD_FRAMES := 40
const LAND_FRAMES := 3
const HITSTOP_HIT := 9
const HITSTOP_BLOCK := 6
const MIN_SCALING := 30

enum P { INTRO, FIGHT, ROUND_END, MATCH_END }

var f: Array = []  # [Fighter, Fighter]
var projectiles: Array = []  # [{o, x, y, vx, w, h, life, move}]
var phase: int = P.INTRO
var phase_t := 0
var timer := 0
var round_no := 1
var frame := 0
var hitstop := 0
var round_winner := -1  # 0, 1, or 2 for a draw
## Cosmetic events for the view (sparks, sounds). Not saved: a re-simulated
## frame recreates them.
var events: Array = []


func _init(c1 := "glorp", c2 := "zix") -> void:
	f = [Fighter.new(c1), Fighter.new(c2)]
	_reset_round()


# ---------------------------------------------------------------- state io

func save_state() -> Array:
	return [frame, phase, phase_t, timer, round_no, hitstop, round_winner,
		projectiles.duplicate(true), f[0].save(), f[1].save()]


func load_state(s: Array) -> void:
	frame = s[0]
	phase = s[1]
	phase_t = s[2]
	timer = s[3]
	round_no = s[4]
	hitstop = s[5]
	round_winner = s[6]
	projectiles = s[7].duplicate(true)
	f[0].load_state(s[8])
	f[1].load_state(s[9])


func checksum() -> int:
	return hash(save_state())


func health_permille(me: Fighter) -> int:
	return me.health * 1000 / int(me.def["health"])


func match_winner() -> int:
	if phase != P.MATCH_END:
		return -1
	var a: int = f[0].rounds
	var b: int = f[1].rounds
	if a == b:
		return 2
	return 0 if a > b else 1


# ---------------------------------------------------------------- main step

func step(in0: int, in1: int) -> void:
	frame += 1
	events.clear()
	var fighting := phase == P.FIGHT
	var ins := [in0 if fighting else 0, in1 if fighting else 0]

	for i in 2:
		_record_input(f[i], ins[i], hitstop > 0)

	if hitstop > 0:
		hitstop -= 1
		return

	for i in 2:
		_update_facing(f[i], f[1 - i])
	for i in 2:
		_update_fighter(i)
	for i in 2:
		_physics(f[i])
	_separate()
	_update_projectiles()
	if phase == P.FIGHT:
		_detect_hits()
	_update_phase()


# ---------------------------------------------------------------- input

## During hitstop the button buffer does not decay, so a combo input pressed
## while the screen is frozen still comes out.
func _record_input(me: Fighter, bits: int, frozen: bool) -> void:
	var pressed := bits & ~me.bits & InputBits.BTN_MASK
	if pressed:
		me.buf |= pressed
		me.buf_t = BUF_FRAMES
	elif me.buf_t > 0 and not frozen:
		me.buf_t -= 1
		if me.buf_t == 0:
			me.buf = 0
	me.bits = bits
	me.hist.append(InputBits.to_numpad(bits, me.facing) | (bits & InputBits.BTN_MASK))
	if me.hist.size() > HIST_LEN:
		me.hist.pop_front()


func _consume_buf(me: Fighter) -> void:
	me.buf = 0
	me.buf_t = 0


# ---------------------------------------------------------------- fighter logic

func _set_state(me: Fighter, s: int) -> void:
	if me.state != s:
		me.state = s
		me.sf = 0


func _update_facing(me: Fighter, op: Fighter) -> void:
	if me.y == 0 and (me.is_actionable() or me.state == Fighter.S.PREJUMP):
		if op.x > me.x:
			me.facing = 1
		elif op.x < me.x:
			me.facing = -1


func _update_fighter(i: int) -> void:
	var me: Fighter = f[i]
	var op: Fighter = f[1 - i]
	me.sf += 1
	match me.state:
		Fighter.S.IDLE, Fighter.S.WALK_F, Fighter.S.WALK_B, Fighter.S.CROUCH:
			_ground_actions(i)
		Fighter.S.PREJUMP:
			if me.sf >= PREJUMP_FRAMES:
				var d := me.jump_dir
				var fwd := 0
				if d == 9:
					fwd = 1
				elif d == 7:
					fwd = -1
				me.vx = fwd * me.facing * int(me.def["jump_vx"])
				me.vy = me.def["jump_vy"]
				me.air_used = false
				_set_state(me, Fighter.S.JUMP)
		Fighter.S.JUMP:
			if me.buf and not me.air_used:
				_start_move(i, "jH" if me.buf & InputBits.H else "jL")
				me.air_used = true
		Fighter.S.ATTACK:
			_update_attack(i)
		Fighter.S.LAND, Fighter.S.HITSTUN, Fighter.S.BLOCKSTUN:
			me.stun -= 1
			if me.stun <= 0:
				me.combo = 0
				_set_state(me, Fighter.S.IDLE)
				_ground_actions(i)
		Fighter.S.KNOCKDOWN:
			if me.sf >= KD_FRAMES:
				me.combo = 0
				_set_state(me, Fighter.S.IDLE)
		Fighter.S.THROWING:
			_update_throw(me, op)
		Fighter.S.THROWN, Fighter.S.AIR_HIT, Fighter.S.KO, Fighter.S.WIN:
			pass


func _ground_actions(i: int) -> void:
	var me: Fighter = f[i]
	var op: Fighter = f[1 - i]
	var d := me.dir()
	if me.buf:
		if _try_special(i):
			return
		if (me.buf & InputBits.H) and (d == 6 or d == 4) and _can_throw(me, op):
			_start_throw(me, op, d == 4)
			return
		var crouch := d <= 3
		var heavy := (me.buf & InputBits.H) != 0
		_start_move(i, ("2" if crouch else "5") + ("H" if heavy else "L"))
		return
	if d >= 7:
		me.jump_dir = d
		me.vx = 0
		_set_state(me, Fighter.S.PREJUMP)
	elif d <= 3:
		me.vx = 0
		_set_state(me, Fighter.S.CROUCH)
	elif d == 6:
		me.vx = int(me.def["walk_f"]) * me.facing
		_set_state(me, Fighter.S.WALK_F)
	elif d == 4:
		me.vx = -int(me.def["walk_b"]) * me.facing
		_set_state(me, Fighter.S.WALK_B)
	else:
		me.vx = 0
		_set_state(me, Fighter.S.IDLE)


func _try_special(i: int) -> bool:
	var me: Fighter = f[i]
	for id in me.def["specials"]:
		var m: Dictionary = me.def["moves"][id]
		if not (me.buf & int(m["btn"])):
			continue
		if m.has("proj") and _has_projectile(i):
			continue
		if Motion.matches_name(me.hist, m["motion"], MOTION_WINDOW):
			_start_move(i, id)
			return true
	return false


func _start_move(i: int, id: String) -> void:
	var me: Fighter = f[i]
	_consume_buf(me)
	me.move_id = id
	me.move_hit = false
	me.state = Fighter.S.ATTACK
	me.sf = 0
	if not me.is_airborne():
		me.vx = 0
	events.append({"type": "move", "who": i, "move": id})


func _update_attack(i: int) -> void:
	var me: Fighter = f[i]
	var op: Fighter = f[1 - i]
	var m := me.move()
	var startup: int = m["startup"]
	var total: int = startup + int(m["active"]) + int(m["recovery"])

	if m.has("teleport") and me.sf == int(m["teleport"]["at"]):
		var gap := 90 * U
		if m["teleport"]["side"] == "behind":
			me.x = op.x + me.facing * gap
			me.facing = -me.facing
		else:
			me.x = op.x - me.facing * gap
		me.x = clampi(me.x, STAGE_L, STAGE_R)
		events.append({"type": "teleport", "who": i})
	if me.sf == startup:
		if m.has("rise"):
			me.vx = int(m["rise"][0]) * me.facing
			me.vy = m["rise"][1]
		if m.has("proj"):
			_spawn_projectile(i, m["proj"])

	# Cancels: a normal that touched the opponent can chain or go into a special.
	if me.move_hit and me.buf and me.sf < total:
		if m.get("cancel", false) and _try_special(i):
			return
		var d := me.dir()
		for c in m.get("chain", []):
			var want_heavy: bool = c.ends_with("H")
			var want_crouch: bool = c.begins_with("2")
			var heavy := (me.buf & InputBits.H) != 0
			if heavy == want_heavy and (d <= 3) == want_crouch:
				_start_move(i, c)
				return

	if me.sf >= total:
		if me.is_airborne():
			me.state = Fighter.S.JUMP
			me.air_used = true
		else:
			_set_state(me, Fighter.S.IDLE)
			_ground_actions(i)


# ---------------------------------------------------------------- throws

func _can_throw(me: Fighter, op: Fighter) -> bool:
	if op.is_airborne() or me.is_airborne():
		return false
	if absi(op.x - me.x) > THROW_RANGE:
		return false
	return op.state in [Fighter.S.IDLE, Fighter.S.WALK_F, Fighter.S.WALK_B,
		Fighter.S.CROUCH, Fighter.S.ATTACK, Fighter.S.LAND, Fighter.S.PREJUMP]


func _start_throw(me: Fighter, op: Fighter, back_throw: bool) -> void:
	_consume_buf(me)
	_consume_buf(op)
	me.vx = 0
	op.vx = 0
	op.vy = 0
	me.move_id = "throw_back" if back_throw else "throw"
	_set_state(me, Fighter.S.THROWING)
	op.state = Fighter.S.THROWN
	op.sf = 0
	op.move_id = ""
	events.append({"type": "throw", "who": f.find(me)})


func _update_throw(me: Fighter, op: Fighter) -> void:
	op.sf = me.sf
	op.x = me.x + me.facing * 70 * U
	# Tech: the victim presses heavy in the first frames of the grab.
	if me.sf <= THROW_TECH and (op.buf & InputBits.H):
		_consume_buf(op)
		for who in [me, op]:
			who.state = Fighter.S.BLOCKSTUN
			who.sf = 0
			who.stun = 14
		me.slide = -me.facing * 1400
		op.slide = me.facing * 1400
		events.append({"type": "tech", "who": f.find(me)})
		return
	if me.sf >= THROW_FRAMES:
		var dirx := me.facing
		if me.move_id == "throw_back":
			# Toss the victim over to the other side.
			op.x = me.x - me.facing * 70 * U
			dirx = -me.facing
		op.x = clampi(op.x, STAGE_L, STAGE_R)
		_damage(op, THROW_DMG)
		if op.health > 0:
			op.state = Fighter.S.AIR_HIT
			op.sf = 0
			op.vx = dirx * 500
			op.vy = 900
			op.y = 1
		me.move_id = ""
		_set_state(me, Fighter.S.IDLE)
		events.append({"type": "hit", "who": f.find(me), "x": op.x, "y": 100 * U, "heavy": true})


# ---------------------------------------------------------------- physics

func _physics(me: Fighter) -> void:
	var grav: int = me.def["gravity"]
	if me.state == Fighter.S.THROWN:
		return
	if me.is_airborne():
		me.x += me.vx
		me.y += me.vy
		me.vy -= grav
		if me.y <= 0 and me.vy < 0:
			me.y = 0
			me.vy = 0
			me.vx = 0
			_on_land(me)
	elif me.state in [Fighter.S.WALK_F, Fighter.S.WALK_B]:
		me.x += me.vx
	me.x += me.slide
	me.slide = me.slide * 3 / 4
	me.x = clampi(me.x, STAGE_L, STAGE_R)


func _on_land(me: Fighter) -> void:
	match me.state:
		Fighter.S.JUMP:
			me.stun = LAND_FRAMES
			_set_state(me, Fighter.S.LAND)
		Fighter.S.ATTACK:
			var m := me.move()
			me.stun = 12 if m.has("rise") else 4
			_set_state(me, Fighter.S.LAND)
		Fighter.S.AIR_HIT:
			_set_state(me, Fighter.S.KNOCKDOWN)
			events.append({"type": "land_hard", "who": f.find(me)})
		Fighter.S.KO:
			me.sf = 0
		Fighter.S.HITSTUN:
			pass


func _box_height(me: Fighter) -> int:
	if me.is_crouching() or me.state == Fighter.S.KNOCKDOWN:
		return int(me.def["crouch_h"]) * U
	return int(me.def["height"]) * U


## Keeps fighters from overlapping. Jumping over the other fighter is allowed.
func _separate() -> void:
	var a: Fighter = f[0]
	var b: Fighter = f[1]
	if a.state in [Fighter.S.THROWING, Fighter.S.THROWN] or b.state in [Fighter.S.THROWING, Fighter.S.THROWN]:
		return
	if a.state == Fighter.S.KO or b.state == Fighter.S.KO:
		return
	var min_gap: int = (int(a.def["half_w"]) + int(b.def["half_w"])) * U
	var dx := b.x - a.x
	if absi(dx) >= min_gap:
		return
	if not (a.y < b.y + _box_height(b) and b.y < a.y + _box_height(a)):
		return
	var side := 1 if dx > 0 else (-1 if dx < 0 else a.facing)
	var overlap := min_gap - absi(dx)
	var half := overlap / 2
	a.x -= side * half
	b.x += side * (overlap - half)
	# Walls: push the other one fully instead.
	if a.x < STAGE_L:
		b.x += STAGE_L - a.x
		a.x = STAGE_L
	elif a.x > STAGE_R:
		b.x -= a.x - STAGE_R
		a.x = STAGE_R
	if b.x < STAGE_L:
		a.x += STAGE_L - b.x
		b.x = STAGE_L
	elif b.x > STAGE_R:
		a.x -= b.x - STAGE_R
		b.x = STAGE_R


# ---------------------------------------------------------------- boxes

## World rect [x0, y0, x1, y1] from a fighter-relative px box.
func _world_box(me: Fighter, box: Array) -> Array:
	var x0: int = int(box[0]) * U
	var x1: int = int(box[2]) * U
	var y0: int = me.y + int(box[1]) * U
	var y1: int = me.y + int(box[3]) * U
	if me.facing > 0:
		return [me.x + x0, y0, me.x + x1, y1]
	return [me.x - x1, y0, me.x - x0, y1]


func hurtbox(me: Fighter) -> Array:
	var hw: int = me.def["half_w"]
	return _world_box(me, [-hw, 0, hw, _box_height(me) / U])


## Active hitbox of the current move, or [] if none.
func hitbox(me: Fighter) -> Array:
	if me.state != Fighter.S.ATTACK or me.move_hit:
		return []
	var m := me.move()
	var box: Array = m.get("box", [])
	if box.is_empty():
		return []
	var startup: int = m["startup"]
	if me.sf < startup or me.sf >= startup + int(m["active"]):
		return []
	return _world_box(me, box)


static func overlaps(a: Array, b: Array) -> bool:
	return a[0] < b[2] and b[0] < a[2] and a[1] < b[3] and b[1] < a[3]


func is_invulnerable(me: Fighter, juggle := false) -> bool:
	match me.state:
		Fighter.S.KNOCKDOWN, Fighter.S.THROWN, Fighter.S.THROWING, Fighter.S.KO, Fighter.S.WIN:
			return true
		Fighter.S.AIR_HIT:
			return not juggle
		Fighter.S.ATTACK:
			var inv: Array = me.move().get("invuln", [])
			return not inv.is_empty() and me.sf >= int(inv[0]) and me.sf <= int(inv[1])
	return false


func _is_blocking(d: Fighter, from_x: int, guard: String) -> bool:
	if d.is_airborne():
		return false
	if not (d.is_actionable() or d.state == Fighter.S.BLOCKSTUN):
		return false
	var away := 1 if d.x > from_x else (-1 if d.x < from_x else -d.facing)
	var holding_away := ((d.bits & InputBits.RIGHT) != 0 and away > 0) or ((d.bits & InputBits.LEFT) != 0 and away < 0)
	if not holding_away:
		return false
	var crouching := (d.bits & InputBits.DOWN) != 0
	if guard == "low" and not crouching:
		return false
	if guard == "high" and crouching:
		return false
	return true


# ---------------------------------------------------------------- hits

func _detect_hits() -> void:
	var landed := []
	for i in 2:
		var a: Fighter = f[i]
		var d: Fighter = f[1 - i]
		var hb := hitbox(a)
		if hb.is_empty():
			continue
		var m := a.move()
		if is_invulnerable(d, m.has("launch")):
			continue
		if overlaps(hb, hurtbox(d)):
			landed.append(i)
	# Resolve after checking both so trades are fair (same frame = both hit).
	for i in landed:
		var a: Fighter = f[i]
		a.move_hit = true
		_apply_hit(i, a.move(), a.facing, true)


func _apply_hit(ai: int, p: Dictionary, dirx: int, melee: bool) -> void:
	var a: Fighter = f[ai]
	var d: Fighter = f[1 - ai]
	var from_x := a.x if melee else d.x - dirx
	var push: int = p.get("push", 700)
	var hb_y := d.y + _box_height(d) * 2 / 3
	if _is_blocking(d, from_x, p.get("guard", "mid")):
		d.state = Fighter.S.BLOCKSTUN
		d.sf = 0
		d.stun = p["blockstun"]
		d.vx = 0
		d.slide = dirx * push
		if p.get("special", false) or not melee:
			_damage(d, int(p["dmg"]) / 8)
		hitstop = HITSTOP_BLOCK
		events.append({"type": "block", "who": ai, "x": d.x - dirx * 30 * U, "y": hb_y})
	else:
		d.combo += 1
		var scale := maxi(MIN_SCALING, 100 - 12 * (d.combo - 1))
		_damage(d, int(p["dmg"]) * scale / 100)
		var launch: Array = p.get("launch", [])
		if d.health <= 0:
			pass  # _damage already set KO
		elif not launch.is_empty() or d.is_airborne() or p.get("knockdown", false):
			if launch.is_empty():
				launch = [350, 1000] if d.is_airborne() else [300, 900]
			d.state = Fighter.S.AIR_HIT
			d.sf = 0
			d.vx = dirx * int(launch[0])
			d.vy = launch[1]
			d.y = maxi(d.y, 1)
		else:
			d.state = Fighter.S.HITSTUN
			d.sf = 0
			d.stun = p["hitstun"]
			d.vx = 0
			d.slide = dirx * push
		hitstop = HITSTOP_HIT
		events.append({"type": "hit", "who": ai, "x": d.x - dirx * 25 * U, "y": hb_y,
			"heavy": int(p["dmg"]) >= 70, "combo": d.combo})
	# Corner pushback: if the defender is at the wall, the attacker slides back.
	if melee and (d.x <= STAGE_L + 20 * U or d.x >= STAGE_R - 20 * U):
		a.slide = -dirx * push / 2


func _damage(d: Fighter, amount: int) -> void:
	d.health = maxi(0, d.health - amount)
	if d.health == 0 and d.state != Fighter.S.KO:
		d.state = Fighter.S.KO
		d.sf = 0
		d.vx = -d.facing * 400
		d.vy = 1400
		d.y = maxi(d.y, 1)
		d.stun = 0
		events.append({"type": "ko", "who": f.find(d)})


# ---------------------------------------------------------------- projectiles

func _has_projectile(i: int) -> bool:
	for p in projectiles:
		if p["o"] == i:
			return true
	return false


func _spawn_projectile(i: int, spec: Dictionary) -> void:
	var me: Fighter = f[i]
	projectiles.append({
		"o": i,
		"x": me.x + me.facing * int(spec["x"]) * U,
		"y": me.y + int(spec["y"]) * U,
		"vx": me.facing * int(spec["vx"]),
		"w": int(spec["w"]) * U,
		"h": int(spec["h"]) * U,
		"life": spec["life"],
		"move": me.move_id,
	})
	events.append({"type": "projectile", "who": i})


func _proj_box(p: Dictionary) -> Array:
	return [p["x"] - p["w"], p["y"] - p["h"], p["x"] + p["w"], p["y"] + p["h"]]


func _update_projectiles() -> void:
	var keep := []
	for p in projectiles:
		p["x"] += p["vx"]
		p["life"] -= 1
		if p["life"] > 0 and p["x"] > STAGE_L - 100 * U and p["x"] < STAGE_R + 100 * U:
			keep.append(p)
	projectiles = keep
	if phase != P.FIGHT:
		return
	# Two projectiles cancel each other out.
	if projectiles.size() >= 2:
		var gone := {}
		for a in projectiles.size():
			for b in range(a + 1, projectiles.size()):
				var pa: Dictionary = projectiles[a]
				var pb: Dictionary = projectiles[b]
				if pa["o"] != pb["o"] and overlaps(_proj_box(pa), _proj_box(pb)):
					gone[a] = true
					gone[b] = true
					events.append({"type": "clash", "x": (pa["x"] + pb["x"]) / 2, "y": pa["y"]})
		if not gone.is_empty():
			var rest := []
			for k in projectiles.size():
				if not gone.has(k):
					rest.append(projectiles[k])
			projectiles = rest
	var rest2 := []
	for p in projectiles:
		var o: int = p["o"]
		var d: Fighter = f[1 - o]
		if not is_invulnerable(d) and overlaps(_proj_box(p), hurtbox(d)):
			var spec: Dictionary = f[o].def["moves"][p["move"]]["proj"]
			_apply_hit(o, spec, 1 if p["vx"] > 0 else -1, false)
		else:
			rest2.append(p)
	projectiles = rest2


# ---------------------------------------------------------------- rounds

func _update_phase() -> void:
	match phase:
		P.INTRO:
			phase_t -= 1
			if phase_t <= 0:
				phase = P.FIGHT
				events.append({"type": "fight"})
		P.FIGHT:
			timer -= 1
			var ko0: bool = f[0].health <= 0
			var ko1: bool = f[1].health <= 0
			if ko0 or ko1 or timer <= 0:
				if ko0 and ko1:
					round_winner = 2
				elif ko1:
					round_winner = 0
				elif ko0:
					round_winner = 1
				else:
					# Time out: compare health as a share of each fighter's max.
					var r0 := health_permille(f[0])
					var r1 := health_permille(f[1])
					round_winner = 2 if r0 == r1 else (0 if r0 > r1 else 1)
				if round_winner == 2:
					f[0].rounds += 1
					f[1].rounds += 1
				else:
					f[round_winner].rounds += 1
				phase = P.ROUND_END
				phase_t = ROUND_END_FRAMES
				events.append({"type": "round_end", "winner": round_winner, "timeout": timer <= 0})
		P.ROUND_END:
			phase_t -= 1
			if round_winner != 2:
				var w: Fighter = f[round_winner]
				if w.is_actionable() and w.y == 0:
					_set_state(w, Fighter.S.WIN)
					w.vx = 0
			if phase_t <= 0:
				if f[0].rounds >= ROUNDS_TO_WIN or f[1].rounds >= ROUNDS_TO_WIN:
					phase = P.MATCH_END
					events.append({"type": "match_end", "winner": match_winner()})
				else:
					round_no += 1
					_reset_round()
					events.append({"type": "round_start", "round": round_no})
		P.MATCH_END:
			pass


func _reset_round() -> void:
	projectiles = []
	phase = P.INTRO
	phase_t = INTRO_FRAMES
	timer = ROUND_FRAMES
	hitstop = 0
	round_winner = -1
	for i in 2:
		var me: Fighter = f[i]
		me.x = START_X[i]
		me.y = 0
		me.vx = 0
		me.vy = 0
		me.slide = 0
		me.facing = 1 if i == 0 else -1
		me.state = Fighter.S.IDLE
		me.sf = 0
		me.move_id = ""
		me.move_hit = false
		me.health = me.def["health"]
		me.stun = 0
		me.combo = 0
		me.buf = 0
		me.buf_t = 0
		me.air_used = false
