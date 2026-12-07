extends RefCounted

const T := preload("res://tests/helpers.gd")


func test_round_intro_then_fight(t) -> void:
	var sim := MatchSim.new()
	t.eq(sim.phase, MatchSim.P.INTRO)
	T.run(sim, MatchSim.INTRO_FRAMES)
	t.eq(sim.phase, MatchSim.P.FIGHT)


func test_walk_forward_and_back(t) -> void:
	var sim := T.fight()
	var x0: int = sim.f[0].x
	T.run(sim, 10, InputBits.RIGHT)
	t.ok(sim.f[0].x > x0, "walked forward")
	t.eq(sim.f[0].state, Fighter.S.WALK_F)
	var x1: int = sim.f[0].x
	T.run(sim, 10, InputBits.LEFT)
	t.ok(sim.f[0].x < x1, "walked back")


func test_fighters_do_not_overlap(t) -> void:
	var sim := T.fight()
	T.run(sim, 200, InputBits.RIGHT, InputBits.LEFT)
	var gap: int = sim.f[1].x - sim.f[0].x
	var min_gap: int = (int(sim.f[0].def["half_w"]) + int(sim.f[1].def["half_w"])) * MatchSim.U
	t.ok(gap >= min_gap - 1, "gap %d >= %d" % [gap, min_gap])


func test_jump_goes_up_and_lands(t) -> void:
	var sim := T.fight()
	T.run(sim, 1, InputBits.UP)
	T.run(sim, 10)
	t.ok(sim.f[0].y > 0, "in the air")
	T.run(sim, 60)
	t.eq(sim.f[0].y, 0, "landed")
	t.eq(sim.f[0].state, Fighter.S.IDLE)


func test_jab_hits_and_damages(t) -> void:
	var sim := T.fight()
	T.place(sim, 90)
	var hp: int = sim.f[1].health
	T.feed(sim, 0, [InputBits.L])
	T.run(sim, 40)
	t.ok(sim.f[1].health < hp, "jab did damage")
	t.eq(sim.f[1].combo, 0, "combo reset after recovery")


func test_jab_whiffs_from_far(t) -> void:
	var sim := T.fight()
	T.place(sim, 400)
	var hp: int = sim.f[1].health
	T.feed(sim, 0, [InputBits.L])
	T.run(sim, 20)
	t.eq(sim.f[1].health, hp, "no damage from far away")


func test_holding_back_blocks_mid(t) -> void:
	var sim := T.fight()
	T.place(sim, 90)
	var hp: int = sim.f[1].health
	sim.step(InputBits.L, InputBits.RIGHT)  # P2 faces left, so RIGHT is back
	for _i in 15:
		sim.step(0, InputBits.RIGHT)
	t.eq(sim.f[1].health, hp, "blocked jab does no damage")


func test_standing_block_loses_to_low(t) -> void:
	var sim := T.fight()
	T.place(sim, 90)
	var hp: int = sim.f[1].health
	sim.step(InputBits.DOWN | InputBits.L, InputBits.RIGHT)
	for _i in 15:
		sim.step(InputBits.DOWN, InputBits.RIGHT)
	t.ok(sim.f[1].health < hp, "low hits a standing blocker")


func test_crouch_block_stops_low(t) -> void:
	var sim := T.fight()
	T.place(sim, 90)
	var hp: int = sim.f[1].health
	sim.step(InputBits.DOWN | InputBits.L, InputBits.RIGHT | InputBits.DOWN)
	for _i in 15:
		sim.step(InputBits.DOWN, InputBits.RIGHT | InputBits.DOWN)
	t.eq(sim.f[1].health, hp, "crouch block stops low")


func test_chain_combo_counts_hits(t) -> void:
	var sim := T.fight()
	T.place(sim, 90)
	var max_combo := 0
	# Press each button right after the previous hit's freeze ends.
	for button in [InputBits.L, InputBits.L, InputBits.H]:
		sim.step(button, 0)
		for _i in 40:
			sim.step(0, 0)
			max_combo = maxi(max_combo, sim.f[1].combo)
			if sim.f[0].move_hit and sim.hitstop == 0:
				break
	t.ok(max_combo >= 3, "L, L, H chain is a 3-hit combo (got %d)" % max_combo)


func test_buffered_heavy_wins_over_light(t) -> void:
	var sim := T.fight()
	T.place(sim, 90)
	sim.step(InputBits.L, 0)
	T.run(sim, 5)  # jab connects, screen freezes
	sim.step(InputBits.L, 0)
	sim.step(InputBits.H, 0)
	T.run(sim, 10)
	t.eq(sim.f[0].move_id, "5H", "both buttons buffered during freeze -> heavy chain")


func test_qcf_starts_special(t) -> void:
	var sim := T.fight()
	T.place(sim, 300)
	T.feed(sim, 0, T.motion([2, 3, 6], InputBits.L, 1))
	t.eq(sim.f[0].state, Fighter.S.ATTACK)
	t.eq(sim.f[0].move_id, "stretch_l")


func test_stretch_punch_reaches_far(t) -> void:
	var sim := T.fight()
	T.place(sim, 220)
	var hp: int = sim.f[1].health
	T.feed(sim, 0, T.motion([2, 3, 6], InputBits.L, 1))
	T.run(sim, 30)
	t.ok(sim.f[1].health < hp, "rubber punch connects at 220px")


func test_projectile_spawns_and_hits(t) -> void:
	var sim := T.fight("zix", "glorp")
	T.place(sim, 500)
	var hp: int = sim.f[1].health
	T.feed(sim, 0, T.motion([2, 3, 6], InputBits.L, 1))
	T.run(sim, 16)
	t.eq(sim.projectiles.size(), 1, "one bubble in flight")
	T.feed(sim, 0, T.motion([2, 3, 6], InputBits.L, 1))
	T.run(sim, 5)
	t.ok(sim.projectiles.size() <= 1, "only one bubble at a time")
	T.run(sim, 80)
	t.ok(sim.f[1].health < hp, "bubble hit")
	t.eq(sim.projectiles.size(), 0, "bubble gone after hit")


func test_dp_is_invulnerable_and_launches(t) -> void:
	var sim := T.fight()
	T.place(sim, 90)
	T.feed(sim, 0, T.motion([6, 2, 3], InputBits.L, 1))
	t.eq(sim.f[0].move_id, "bounce_l")
	t.ok(sim.is_invulnerable(sim.f[0]), "invulnerable at start")
	var launched := false
	for _i in 20:
		sim.step(0, 0)
		if sim.f[1].state == Fighter.S.AIR_HIT:
			launched = true
	t.ok(launched, "uppercut launched the opponent")


func test_teleport_behind_switches_sides(t) -> void:
	var sim := T.fight("zix", "glorp")
	T.place(sim, 300)
	T.feed(sim, 0, T.motion([2, 1, 4], InputBits.H, 1))
	t.eq(sim.f[0].move_id, "blink_h")
	T.run(sim, 14)
	t.ok(sim.f[0].x > sim.f[1].x, "Zix is now on the right side")
	t.eq(sim.f[0].facing, -1, "and faces left")


func test_throw_and_tech(t) -> void:
	var sim := T.fight()
	T.place(sim, 90)
	var hp: int = sim.f[1].health
	sim.step(InputBits.RIGHT | InputBits.H, 0)
	t.eq(sim.f[0].state, Fighter.S.THROWING)
	t.eq(sim.f[1].state, Fighter.S.THROWN)
	T.run(sim, 40)
	t.eq(sim.f[1].health, hp - MatchSim.THROW_DMG, "throw damage")

	var sim2 := T.fight()
	T.place(sim2, 90)
	sim2.step(InputBits.RIGHT | InputBits.H, 0)
	sim2.step(0, 0)
	sim2.step(0, InputBits.H)  # victim techs
	T.run(sim2, 30)
	t.eq(sim2.f[1].health, sim2.f[1].def["health"], "tech avoids damage")


func test_throw_out_of_range_is_heavy(t) -> void:
	var sim := T.fight()
	T.place(sim, 300)
	sim.step(InputBits.RIGHT | InputBits.H, 0)
	t.eq(sim.f[0].state, Fighter.S.ATTACK)
	t.eq(sim.f[0].move_id, "5H")


func test_ko_ends_round_and_match(t) -> void:
	var sim := T.fight()
	for r in 2:
		T.place(sim, 90)
		sim.f[1].health = 10
		sim.step(InputBits.L, 0)
		T.run(sim, 30)
		t.eq(sim.phase, MatchSim.P.ROUND_END, "round %d ended" % r)
		T.run(sim, MatchSim.ROUND_END_FRAMES)
		if r == 0:
			t.eq(sim.round_no, 2)
			T.run(sim, MatchSim.INTRO_FRAMES)
	t.eq(sim.phase, MatchSim.P.MATCH_END)
	t.eq(sim.match_winner(), 0)


func test_time_out_goes_to_health_lead(t) -> void:
	var sim := T.fight()
	sim.f[0].health -= 100
	sim.timer = 2
	T.run(sim, 3)
	t.eq(sim.phase, MatchSim.P.ROUND_END)
	t.eq(sim.round_winner, 1)


func test_fighters_stay_on_stage(t) -> void:
	var sim := T.fight()
	T.run(sim, 400, InputBits.LEFT, InputBits.RIGHT)
	t.eq(sim.f[0].x, MatchSim.STAGE_L)
	t.eq(sim.f[1].x, MatchSim.STAGE_R)
