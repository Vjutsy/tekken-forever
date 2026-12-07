class_name CpuAI
extends RefCounted
## A simple sparring partner for single-player and phone testing.
## Reads the sim and returns input bits. Uses its own seeded RNG, so a given
## match against the CPU is reproducible.

var me_idx := 1
var level := 2  # 1 easy .. 3 hard
var queue: Array = []
var rng := RandomNumberGenerator.new()
var cooldown := 0


func _init(p_idx := 1, seed := 1234) -> void:
	me_idx = p_idx
	rng.seed = seed


func next_bits(sim: MatchSim) -> int:
	if not queue.is_empty():
		return queue.pop_front()
	if sim.phase != MatchSim.P.FIGHT:
		return 0
	var me: Fighter = sim.f[me_idx]
	var op: Fighter = sim.f[1 - me_idx]
	var fwd := InputBits.RIGHT if op.x > me.x else InputBits.LEFT
	var back := InputBits.LEFT if fwd == InputBits.RIGHT else InputBits.RIGHT
	var dist := absi(op.x - me.x) / MatchSim.U
	var r := rng.randi_range(0, 99)
	var react := 35 + level * 15

	# Defend when the opponent is swinging nearby.
	if op.state == Fighter.S.ATTACK and dist < 260 and r < react:
		var low: bool = op.move_id.begins_with("2")
		_hold(back | (InputBits.DOWN if low else 0), 10)
		return queue.pop_front()
	if sim.projectiles.size() > 0 and r < react:
		_hold(back, 12)
		return queue.pop_front()

	if cooldown > 0:
		cooldown -= 1
		return 0
	cooldown = 8 - level * 2

	var has_proj: bool = me.char_id == "zix"
	if dist > 380:
		if has_proj and r < 30:
			_motion([2, 3, 6], InputBits.L if r < 15 else InputBits.H, fwd)
		elif r < 45:
			_hold(InputBits.UP | fwd, 1)
		else:
			_hold(fwd, 14)
	elif dist > 150:
		if r < 25:
			_hold(fwd, 10)
		elif r < 40:
			_hold(InputBits.UP | fwd, 1)
		elif r < 60:
			if me.char_id == "glorp":
				_motion([2, 3, 6], InputBits.L, fwd)
			else:
				_motion([2, 1, 4], InputBits.L, fwd)
		elif r < 75:
			_hold(back, 10)
		else:
			_hold(0, 8)
	else:
		if r < 25:
			_press(InputBits.L)
			_press(InputBits.L)
			_press(InputBits.H)
		elif r < 40:
			_press(InputBits.DOWN | InputBits.L)
			_press(InputBits.DOWN | InputBits.H)
		elif r < 50:
			queue.append(fwd | InputBits.H)
		elif r < 58 and me.char_id == "glorp":
			_motion([6, 2, 3], InputBits.H, fwd)
		elif r < 75:
			_hold(back | InputBits.DOWN, 12)
		else:
			_hold(back, 10)
	return 0 if queue.is_empty() else queue.pop_front()


func _hold(bits: int, frames: int) -> void:
	for _i in frames:
		queue.append(bits)


## Presses a button, then waits long enough for a chain to come out.
func _press(bits: int) -> void:
	queue.append(bits)
	for _i in 12:
		queue.append(bits & InputBits.DIR_MASK)


## Motion in numpad notation relative to `fwd` (the direction toward the opponent).
func _motion(dirs: Array, button: int, fwd: int) -> void:
	var facing := 1 if fwd == InputBits.RIGHT else -1
	for d in dirs:
		queue.append(InputBits.from_numpad(d, facing))
		queue.append(InputBits.from_numpad(d, facing))
	queue[-1] = queue[-1] | button
	for _i in 10:
		queue.append(0)
