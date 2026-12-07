class_name TouchControls
extends Control
## On-screen controls for phones: an 8-way stick on the left, two attack
## buttons on the right. Multi-touch: each finger is tracked by its index.

var bits := 0
var stick_center := Vector2.ZERO
var stick_knob := Vector2.ZERO
var stick_finger := -1
var button_fingers := {}  # finger index -> bit
const STICK_R := 90.0
const BTN_R := 62.0


func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE


func _stick_home() -> Vector2:
	return Vector2(150, size.y - 150)


func _buttons() -> Array:
	return [
		{"bit": InputBits.L, "pos": Vector2(size.x - 250, size.y - 110), "label": "Л", "col": Color("5cd6ff")},
		{"bit": InputBits.H, "pos": Vector2(size.x - 110, size.y - 190), "label": "С", "col": Color("ff6fa8")},
	]


func _input(event: InputEvent) -> void:
	if not visible:
		return
	if event is InputEventScreenTouch:
		var e := event as InputEventScreenTouch
		if e.pressed:
			if e.position.x < size.x * 0.45 and stick_finger == -1:
				stick_finger = e.index
				stick_center = e.position
				stick_knob = e.position
			else:
				for b in _buttons():
					if e.position.distance_to(b["pos"]) < BTN_R * 1.5:
						button_fingers[e.index] = b["bit"]
		else:
			if e.index == stick_finger:
				stick_finger = -1
			button_fingers.erase(e.index)
		_recompute()
	elif event is InputEventScreenDrag:
		var d := event as InputEventScreenDrag
		if d.index == stick_finger:
			stick_knob = d.position
			_recompute()


func _recompute() -> void:
	bits = 0
	if stick_finger != -1:
		var v := stick_knob - stick_center
		if v.length() > 22.0:
			# 8 sectors of 45 degrees.
			var sector := int(round(v.angle() / (PI / 4.0))) % 8
			if sector < 0:
				sector += 8
			match sector:
				0: bits |= InputBits.RIGHT
				1: bits |= InputBits.RIGHT | InputBits.DOWN
				2: bits |= InputBits.DOWN
				3: bits |= InputBits.LEFT | InputBits.DOWN
				4: bits |= InputBits.LEFT
				5: bits |= InputBits.LEFT | InputBits.UP
				6: bits |= InputBits.UP
				7: bits |= InputBits.RIGHT | InputBits.UP
	for f in button_fingers:
		bits |= button_fingers[f]
	queue_redraw()


func _draw() -> void:
	var home := stick_center if stick_finger != -1 else _stick_home()
	draw_circle(home, STICK_R, Color(1, 1, 1, 0.12))
	draw_arc(home, STICK_R, 0, TAU, 40, Color(1, 1, 1, 0.35), 3)
	var knob := home
	if stick_finger != -1:
		knob = home + (stick_knob - home).limit_length(STICK_R)
	draw_circle(knob, 36, Color(1, 1, 1, 0.35))
	var font := ThemeDB.fallback_font
	for b in _buttons():
		var pressed: bool = (bits & int(b["bit"])) != 0
		var col: Color = b["col"]
		draw_circle(b["pos"], BTN_R, Color(col, 0.7 if pressed else 0.35))
		draw_arc(b["pos"], BTN_R, 0, TAU, 40, Color(col, 0.9), 3)
		draw_string(font, b["pos"] + Vector2(-14, 14), b["label"], HORIZONTAL_ALIGNMENT_LEFT, -1, 40, Color.WHITE)
