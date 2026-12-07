class_name Fighter
extends RefCounted
## Plain state of one fighter. All gameplay values are ints so the
## simulation is deterministic and can be saved/restored for rollback.
## Logic lives in MatchSim; this class only holds data.

enum S {
	IDLE, WALK_F, WALK_B, CROUCH, PREJUMP, JUMP, ATTACK, LAND,
	HITSTUN, BLOCKSTUN, AIR_HIT, KNOCKDOWN, THROWING, THROWN, KO, WIN,
}

## Every field that must be saved for rollback. Keep in sync with the vars below.
const SYNC := [
	"x", "y", "vx", "vy", "facing", "state", "sf", "move_id", "move_hit",
	"health", "stun", "combo", "slide", "hist", "bits", "buf", "buf_t",
	"air_used", "jump_dir", "rounds",
]

var def: Dictionary
var char_id: String

var x := 0
var y := 0
var vx := 0
var vy := 0
var facing := 1
var state: int = S.IDLE
var sf := 0  # frames spent in the current state
var move_id := ""
var move_hit := false  # current move already connected (hit or block)
var health := 0
var stun := 0  # remaining hitstun / blockstun / landing frames
var combo := 0  # hits taken in the current combo
var slide := 0  # pushback velocity, decays every frame
var hist: Array = []  # packed numpad | buttons, newest last
var bits := 0  # raw input this frame
var buf := 0  # buffered button presses
var buf_t := 0
var air_used := false
var jump_dir := 8
var rounds := 0


func _init(id: String) -> void:
	char_id = id
	def = FighterDefs.get_def(id)
	health = def["health"]


func save() -> Array:
	var out := []
	for k in SYNC:
		var v = get(k)
		out.append(v.duplicate() if v is Array else v)
	return out


func load_state(data: Array) -> void:
	for i in SYNC.size():
		var v = data[i]
		set(SYNC[i], v.duplicate() if v is Array else v)


func move() -> Dictionary:
	if move_id == "":
		return {}
	return def["moves"][move_id]


## Current direction in numpad notation (5 when no history yet).
func dir() -> int:
	if hist.is_empty():
		return 5
	return int(hist[-1]) & InputBits.DIR_MASK


func is_crouching() -> bool:
	if state == S.CROUCH:
		return true
	if state == S.ATTACK and move_id.begins_with("2"):
		return true
	if state == S.BLOCKSTUN and (bits & InputBits.DOWN):
		return true
	return false


func is_airborne() -> bool:
	return y > 0 or vy != 0


func is_actionable() -> bool:
	return state in [S.IDLE, S.WALK_F, S.WALK_B, S.CROUCH]
