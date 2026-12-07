class_name TestHelpers
extends RefCounted
## Shared helpers for sim tests.



## A sim already past the round intro.
static func fight(c1 := "glorp", c2 := "zix") -> MatchSim:
	var sim := MatchSim.new(c1, c2)
	while sim.phase != MatchSim.P.FIGHT:
		sim.step(0, 0)
	return sim


static func run(sim: MatchSim, frames: int, in0 := 0, in1 := 0) -> void:
	for _i in frames:
		sim.step(in0, in1)


## Feeds a list of input bits for player `who`, one per frame. The other player is idle.
static func feed(sim: MatchSim, who: int, seq: Array) -> void:
	for bits in seq:
		if who == 0:
			sim.step(bits, 0)
		else:
			sim.step(0, bits)


## Numpad motion + button for a fighter facing `facing`, e.g. motion([2, 3, 6], InputBits.L, 1).
static func motion(dirs: Array, button: int, facing: int) -> Array:
	var seq := []
	for d in dirs:
		seq.append(InputBits.from_numpad(d, facing))
	seq[-1] = seq[-1] | button
	return seq


## Places the two fighters `gap_px` apart in the middle of the stage.
static func place(sim: MatchSim, gap_px: int) -> void:
	var mid := 640 * MatchSim.U
	sim.f[0].x = mid - gap_px * MatchSim.U / 2
	sim.f[1].x = mid + gap_px * MatchSim.U / 2
	sim.f[0].facing = 1
	sim.f[1].facing = -1


## Deterministic pseudo-random input stream (LCG), for fuzz/determinism tests.
static func lcg_inputs(seed: int, count: int) -> Array:
	var out := []
	var s := seed
	var held := 0
	for _i in count:
		s = (s * 1103515245 + 12345) % 2147483648
		if s % 5 == 0:
			held = (s / 7) % 64
		out.append(held)
	return out
