extends RefCounted
## Rollback netcode needs two things from the sim:
##   1. same inputs -> same result, on every machine
##   2. save_state()/load_state() restores everything exactly

const T := preload("res://tests/helpers.gd")


func _play(inputs0: Array, inputs1: Array) -> MatchSim:
	var sim := MatchSim.new("glorp", "zix")
	for i in inputs0.size():
		sim.step(inputs0[i], inputs1[i])
	return sim


func test_same_inputs_same_result(t) -> void:
	var a := T.lcg_inputs(7, 3000)
	var b := T.lcg_inputs(99, 3000)
	t.eq(_play(a, b).checksum(), _play(a, b).checksum(), "checksum")


func test_different_inputs_diverge(t) -> void:
	var a := T.lcg_inputs(7, 1200)
	var b := T.lcg_inputs(99, 1200)
	var c := T.lcg_inputs(100, 1200)
	t.ok(_play(a, b).checksum() != _play(a, c).checksum(), "different inputs give different state")


func test_save_load_rewind(t) -> void:
	var a := T.lcg_inputs(3, 2400)
	var b := T.lcg_inputs(4, 2400)
	var sim := MatchSim.new("zix", "glorp")
	var saved := []
	for i in 2400:
		if i == 1000:
			saved = sim.save_state()
		sim.step(a[i], b[i])
	var expected := sim.checksum()
	# Rewind to frame 1000 and re-simulate, like a rollback would.
	sim.load_state(saved)
	for i in range(1000, 2400):
		sim.step(a[i], b[i])
	t.eq(sim.checksum(), expected, "rewind + resimulate matches")


func test_rollback_many_times(t) -> void:
	# Simulates the rollback pattern: every frame, rewind 7 frames and redo them.
	var a := T.lcg_inputs(11, 900)
	var b := T.lcg_inputs(12, 900)
	var ref := _play(a, b)
	var sim := MatchSim.new("glorp", "zix")
	var snaps := {}
	for i in 900:
		snaps[i] = sim.save_state()
		sim.step(a[i], b[i])
		if i >= 7:
			sim.load_state(snaps[i - 7])
			for k in range(i - 7, i + 1):
				sim.step(a[k], b[k])
	t.eq(sim.checksum(), ref.checksum(), "rollback loop matches straight play")


func test_saved_state_is_a_copy(t) -> void:
	var sim := T.fight()
	var s := sim.save_state()
	var before := hash(s)
	T.run(sim, 100, InputBits.RIGHT, InputBits.L)
	t.eq(hash(s), before, "saved state is not mutated by later frames")
