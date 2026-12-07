class_name InputBits
extends RefCounted
## One frame of player input packed into a small int.
## Directions are absolute (screen left/right); the sim converts them
## to "numpad notation" relative to where the fighter faces:
##   7 8 9
##   4 5 6     6 = forward, 4 = back, 2 = down, 8 = up
##   1 2 3

const UP := 1
const DOWN := 2
const LEFT := 4
const RIGHT := 8
const L := 16  # light attack
const H := 32  # heavy attack

const DIR_MASK := 15
const BTN_MASK := 48


## Converts raw bits to a numpad direction relative to `facing` (1 = right, -1 = left).
static func to_numpad(bits: int, facing: int) -> int:
	var x := 0
	if bits & RIGHT:
		x += 1
	if bits & LEFT:
		x -= 1
	var y := 0
	if bits & UP:
		y += 1
	if bits & DOWN:
		y -= 1
	return 5 + x * facing + 3 * y


## Builds raw bits from a numpad direction relative to `facing`. Handy for tests and the CPU.
static func from_numpad(numpad: int, facing: int) -> int:
	var bits := 0
	var fwd := (numpad - 1) % 3 - 1  # -1 back, 0 neutral, 1 forward
	var vert := (numpad - 1) / 3 - 1  # -1 down, 0 neutral, 1 up
	if vert > 0:
		bits |= UP
	elif vert < 0:
		bits |= DOWN
	var x := fwd * facing
	if x > 0:
		bits |= RIGHT
	elif x < 0:
		bits |= LEFT
	return bits
