class_name MainMenu
extends Control
## Title screen: pick fighters and a mode.

signal start_match(c1: String, c2: String, vs_cpu: bool, use_touch: bool)

var picks := [0, 1]
var pick_buttons: Array = []
var touch_check: CheckButton


func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var bg := ColorRect.new()
	bg.color = Color("1b0d33")
	bg.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	add_child(bg)

	var center := CenterContainer.new()
	center.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	add_child(center)
	var col := VBoxContainer.new()
	col.add_theme_constant_override("separation", 16)
	center.add_child(col)

	var title := Label.new()
	title.text = "WEIRDO CLASH"
	title.add_theme_font_size_override("font_size", 72)
	title.add_theme_color_override("font_color", Color("ffe066"))
	title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	col.add_child(title)
	var sub := Label.new()
	sub.text = "Бійка космічних диваків · робоча назва"
	sub.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	col.add_child(sub)

	var row := HBoxContainer.new()
	row.alignment = BoxContainer.ALIGNMENT_CENTER
	row.add_theme_constant_override("separation", 30)
	col.add_child(row)
	for i in 2:
		var b := Button.new()
		b.custom_minimum_size = Vector2(320, 90)
		b.pressed.connect(_cycle.bind(i))
		row.add_child(b)
		pick_buttons.append(b)
	_refresh()

	for spec in [["Проти комп'ютера", true], ["Вдвох на одному пристрої", false]]:
		var mb := Button.new()
		mb.text = spec[0]
		mb.custom_minimum_size = Vector2(0, 76)
		mb.pressed.connect(_start.bind(spec[1]))
		col.add_child(mb)

	touch_check = CheckButton.new()
	touch_check.text = "Сенсорні кнопки на екрані"
	touch_check.button_pressed = DisplayServer.is_touchscreen_available()
	col.add_child(touch_check)

	var help := Label.new()
	help.text = ("Гравець 1: WASD, J — легкий, K — сильний   ·   Гравець 2: стрілки, «,» — легкий, «.» — сильний\n"
		+ "Геймпад: X/A — легкий, Y/B — сильний   ·   F1 — хітбокси   ·   Esc — меню\n"
		+ "Спецприйоми: ↓↘→ + удар, →↓↘ + удар, ↓↙← + удар   ·   Кидок: впритул → або ← + сильний")
	help.add_theme_font_size_override("font_size", 16)
	help.add_theme_color_override("font_color", Color(1, 1, 1, 0.7))
	help.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	col.add_child(help)


func _cycle(i: int) -> void:
	picks[i] = (picks[i] + 1) % FighterDefs.ORDER.size()
	_refresh()


func _refresh() -> void:
	for i in 2:
		var d := FighterDefs.get_def(FighterDefs.ORDER[picks[i]])
		pick_buttons[i].text = "Гравець %d: %s\n%s" % [i + 1, d["name"], d["tagline"]]


func _start(vs_cpu: bool) -> void:
	start_match.emit(FighterDefs.ORDER[picks[0]], FighterDefs.ORDER[picks[1]], vs_cpu, touch_check.button_pressed)
