class_name LocalInput
extends RefCounted
## Reads keyboard + gamepad (+ on-screen touch for player 1) into InputBits.
##
## Player 1: W A S D to move, J = light, K = heavy (gamepad #1)
## Player 2: arrow keys, numpad 1 / comma = light, numpad 2 / period = heavy (gamepad #2)

const KEYS := [
	{
		"up": [KEY_W], "down": [KEY_S], "left": [KEY_A], "right": [KEY_D],
		"l": [KEY_J, KEY_U], "h": [KEY_K, KEY_I],
	},
	{
		"up": [KEY_UP], "down": [KEY_DOWN], "left": [KEY_LEFT], "right": [KEY_RIGHT],
		"l": [KEY_KP_1, KEY_COMMA], "h": [KEY_KP_2, KEY_PERIOD],
	},
]
const DEADZONE := 0.45

var player := 0
var touch: TouchControls = null  # only for player 1
var use_keyboard := true


func _init(p_player: int) -> void:
	player = p_player


func _any_key(keys: Array) -> bool:
	for k in keys:
		if Input.is_physical_key_pressed(k):
			return true
	return false


func read() -> int:
	var bits := 0
	if use_keyboard:
		var k: Dictionary = KEYS[player]
		if _any_key(k["up"]):
			bits |= InputBits.UP
		if _any_key(k["down"]):
			bits |= InputBits.DOWN
		if _any_key(k["left"]):
			bits |= InputBits.LEFT
		if _any_key(k["right"]):
			bits |= InputBits.RIGHT
		if _any_key(k["l"]):
			bits |= InputBits.L
		if _any_key(k["h"]):
			bits |= InputBits.H
	bits |= _read_pad(player)
	if touch != null:
		bits |= touch.bits
	# Opposite directions cancel out (SOCD neutral).
	if (bits & InputBits.LEFT) and (bits & InputBits.RIGHT):
		bits &= ~(InputBits.LEFT | InputBits.RIGHT)
	if (bits & InputBits.UP) and (bits & InputBits.DOWN):
		bits &= ~InputBits.UP
	return bits


static func _read_pad(device: int) -> int:
	if not device in Input.get_connected_joypads():
		return 0
	var bits := 0
	var ax := Input.get_joy_axis(device, JOY_AXIS_LEFT_X)
	var ay := Input.get_joy_axis(device, JOY_AXIS_LEFT_Y)
	if ax < -DEADZONE or Input.is_joy_button_pressed(device, JOY_BUTTON_DPAD_LEFT):
		bits |= InputBits.LEFT
	if ax > DEADZONE or Input.is_joy_button_pressed(device, JOY_BUTTON_DPAD_RIGHT):
		bits |= InputBits.RIGHT
	if ay < -DEADZONE or Input.is_joy_button_pressed(device, JOY_BUTTON_DPAD_UP):
		bits |= InputBits.UP
	if ay > DEADZONE or Input.is_joy_button_pressed(device, JOY_BUTTON_DPAD_DOWN):
		bits |= InputBits.DOWN
	if Input.is_joy_button_pressed(device, JOY_BUTTON_X) or Input.is_joy_button_pressed(device, JOY_BUTTON_A):
		bits |= InputBits.L
	if Input.is_joy_button_pressed(device, JOY_BUTTON_Y) or Input.is_joy_button_pressed(device, JOY_BUTTON_B):
		bits |= InputBits.H
	return bits
