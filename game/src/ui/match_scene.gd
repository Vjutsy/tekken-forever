class_name MatchScene
extends Node2D
## Runs a local match: reads inputs, steps the sim at a fixed 60 Hz, feeds the views.

signal exit_to_menu
signal rematch

var sim: MatchSim
var inputs: Array = [null, null]  # LocalInput or CpuAI
var stage: StageView
var hud: Hud
var touch: TouchControls
var end_panel: Control
var paused := false


func setup(c1: String, c2: String, vs_cpu: bool, use_touch: bool) -> void:
	sim = MatchSim.new(c1, c2)

	stage = StageView.new()
	stage.setup(sim)
	add_child(stage)
	for i in 2:
		var fv := FighterView.new()
		fv.setup(sim, i)
		add_child(fv)
	var overlay := preload("res://src/view/overlay_view.gd").new()
	overlay.stage = stage
	add_child(overlay)

	var ui := CanvasLayer.new()
	add_child(ui)
	hud = Hud.new()
	ui.add_child(hud)
	hud.setup(sim)

	touch = TouchControls.new()
	touch.visible = use_touch
	ui.add_child(touch)

	var p1 := LocalInput.new(0)
	if use_touch:
		p1.touch = touch
	inputs[0] = p1
	inputs[1] = CpuAI.new(1, Time.get_ticks_msec()) if vs_cpu else LocalInput.new(1)

	var menu_btn := Button.new()
	menu_btn.text = "Меню"
	menu_btn.focus_mode = Control.FOCUS_NONE
	menu_btn.custom_minimum_size = Vector2(110, 52)
	menu_btn.position = Vector2(585, 96)
	menu_btn.pressed.connect(func(): exit_to_menu.emit())
	ui.add_child(menu_btn)

	end_panel = _make_end_panel()
	end_panel.visible = false
	ui.add_child(end_panel)


func _make_end_panel() -> Control:
	var box := HBoxContainer.new()
	box.set_anchors_and_offsets_preset(Control.PRESET_CENTER_BOTTOM)
	box.position = Vector2(640 - 260, 470)
	box.add_theme_constant_override("separation", 40)
	for spec in [["Реванш (J / Enter)", func(): rematch.emit()], ["Меню (Esc)", func(): exit_to_menu.emit()]]:
		var b := Button.new()
		b.text = spec[0]
		b.custom_minimum_size = Vector2(240, 72)
		b.pressed.connect(spec[1])
		box.add_child(b)
	return box


func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventKey and event.pressed and not event.echo:
		match event.physical_keycode:
			KEY_ESCAPE:
				exit_to_menu.emit()
			KEY_F1:
				stage.show_boxes = not stage.show_boxes
			KEY_F2:
				paused = not paused
			KEY_ENTER, KEY_J:
				if sim.phase == MatchSim.P.MATCH_END:
					rematch.emit()


func _physics_process(_delta: float) -> void:
	if paused:
		return
	var b0: int = inputs[0].read() if inputs[0] is LocalInput else inputs[0].next_bits(sim)
	var b1: int = inputs[1].read() if inputs[1] is LocalInput else inputs[1].next_bits(sim)
	sim.step(b0, b1)
	for e in sim.events:
		hud.add_event(e)
		stage.add_event(e)
	end_panel.visible = sim.phase == MatchSim.P.MATCH_END
