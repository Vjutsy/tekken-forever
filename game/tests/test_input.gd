extends RefCounted



func test_numpad_relative_to_facing(t) -> void:
	t.eq(InputBits.to_numpad(InputBits.RIGHT, 1), 6, "right facing right")
	t.eq(InputBits.to_numpad(InputBits.RIGHT, -1), 4, "right facing left")
	t.eq(InputBits.to_numpad(InputBits.DOWN | InputBits.LEFT, -1), 3, "down-left facing left")
	t.eq(InputBits.to_numpad(InputBits.UP | InputBits.RIGHT, 1), 9, "up-right")
	t.eq(InputBits.to_numpad(0, 1), 5, "neutral")


func test_from_numpad_roundtrip(t) -> void:
	for facing in [1, -1]:
		for n in range(1, 10):
			t.eq(InputBits.to_numpad(InputBits.from_numpad(n, facing), facing), n, "numpad %d facing %d" % [n, facing])


func test_motion_qcf_detected(t) -> void:
	t.ok(Motion.matches([5, 2, 3, 6], Motion.QCF, 14), "plain qcf")
	t.ok(Motion.matches([2, 2, 3, 3, 6 | InputBits.L], Motion.QCF, 14), "qcf with held frames and button")
	t.ok(not Motion.matches([2, 6, 3], Motion.QCF, 14), "wrong order")


func test_motion_window_and_freshness(t) -> void:
	var old := [2, 3, 6]
	for _i in 10:
		old.append(5)
	t.ok(not Motion.matches(old, Motion.QCF, 14), "motion finished too long ago")
	var slow := [2]
	for _i in 20:
		slow.append(3)
	slow.append(6)
	t.ok(not Motion.matches(slow, Motion.QCF, 14), "motion too slow for the window")


func test_motion_dp(t) -> void:
	t.ok(Motion.matches([6, 5, 2, 3], Motion.DP, 14), "dp")
	t.ok(Motion.matches([6, 3, 2, 3], Motion.DP, 14), "lenient dp")
