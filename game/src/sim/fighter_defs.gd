class_name FighterDefs
extends RefCounted
## Data for every fighter. Distances are in PIXELS here (readable);
## the sim multiplies by MatchSim.U. Velocities are in sim units per frame.
##
## Move fields:
##   startup / active / recovery  frames
##   box        [x0, y0, x1, y1] hitbox in px; x points forward, y up from the feet
##   dmg, hitstun, blockstun, push (sim units), guard: "mid" | "low" | "high"
##   chain      normals this move can be cancelled into on contact
##   cancel     true = can be cancelled into a special on contact
##   knockdown  true = a hit knocks the opponent down
##   launch     [vx, vy] knock-up on hit (implies knockdown)
##   invuln     [from, to] frames where the attacker cannot be hit
##   rise       [vx, vy] attacker jumps at the first active frame (uppercuts)
##   teleport   {"at": frame, "side": "front" | "behind"}
##   proj       projectile spawned on the first active frame
##   limb       "arm" | "leg" | "body" (visual only)
## Special fields: motion ("qcf" | "qcb" | "dp") and btn (InputBits.L / InputBits.H).

const GLORP := {
	"id": "glorp",
	"name": "Глорп",
	"tagline": "Желейний гумовий здоровань",
	"health": 1050,
	"half_w": 40,
	"height": 180,
	"crouch_h": 110,
	"walk_f": 300,
	"walk_b": 240,
	"jump_vy": 1750,
	"jump_vx": 380,
	"gravity": 90,
	"specials": ["bounce_h", "bounce_l", "stretch_h", "stretch_l"],
	"moves": {
		"5L": {"startup": 4, "active": 3, "recovery": 7, "box": [20, 110, 100, 140],
			"dmg": 30, "hitstun": 13, "blockstun": 9, "push": 700, "guard": "mid",
			"chain": ["5L", "2L", "5H"], "cancel": true, "limb": "arm"},
		"5H": {"startup": 8, "active": 4, "recovery": 16, "box": [25, 100, 160, 135],
			"dmg": 80, "hitstun": 18, "blockstun": 14, "push": 1000, "guard": "mid",
			"chain": [], "cancel": true, "limb": "arm"},
		"2L": {"startup": 5, "active": 3, "recovery": 8, "box": [20, 0, 105, 30],
			"dmg": 25, "hitstun": 12, "blockstun": 8, "push": 650, "guard": "low",
			"chain": ["2L", "5L", "2H"], "cancel": true, "limb": "leg"},
		"2H": {"startup": 9, "active": 4, "recovery": 20, "box": [15, 0, 145, 35],
			"dmg": 70, "hitstun": 20, "blockstun": 12, "push": 900, "guard": "low",
			"knockdown": true, "chain": [], "cancel": true, "limb": "leg"},
		"jL": {"startup": 4, "active": 8, "recovery": 4, "box": [10, 40, 85, 95],
			"dmg": 35, "hitstun": 14, "blockstun": 10, "push": 500, "guard": "high", "limb": "arm"},
		"jH": {"startup": 7, "active": 6, "recovery": 5, "box": [0, 0, 95, 60],
			"dmg": 70, "hitstun": 18, "blockstun": 13, "push": 600, "guard": "high", "limb": "leg"},
		"stretch_l": {"motion": "qcf", "btn": 16, "name": "Гумовий кулак",
			"startup": 10, "active": 4, "recovery": 18, "box": [40, 105, 240, 135],
			"dmg": 70, "hitstun": 18, "blockstun": 14, "push": 1100, "guard": "mid",
			"special": true, "limb": "arm"},
		"stretch_h": {"motion": "qcf", "btn": 32, "name": "Гумовий кулак (сильний)",
			"startup": 14, "active": 5, "recovery": 24, "box": [40, 100, 340, 135],
			"dmg": 100, "hitstun": 20, "blockstun": 16, "push": 1300, "guard": "mid",
			"knockdown": true, "special": true, "limb": "arm"},
		"bounce_l": {"motion": "dp", "btn": 16, "name": "Желе-апперкот",
			"startup": 3, "active": 10, "recovery": 20, "box": [0, 80, 85, 210],
			"dmg": 90, "hitstun": 20, "blockstun": 14, "push": 600, "guard": "mid",
			"invuln": [0, 6], "rise": [200, 1800], "launch": [300, 1500],
			"special": true, "limb": "arm"},
		"bounce_h": {"motion": "dp", "btn": 32, "name": "Желе-апперкот (сильний)",
			"startup": 4, "active": 12, "recovery": 26, "box": [0, 80, 90, 230],
			"dmg": 125, "hitstun": 20, "blockstun": 16, "push": 600, "guard": "mid",
			"invuln": [0, 9], "rise": [300, 2200], "launch": [300, 1900],
			"special": true, "limb": "arm"},
	},
}

const ZIX := {
	"id": "zix",
	"name": "Зікс",
	"tagline": "Триокий телепортер-нервувальник",
	"health": 920,
	"half_w": 34,
	"height": 165,
	"crouch_h": 100,
	"walk_f": 420,
	"walk_b": 330,
	"jump_vy": 1850,
	"jump_vx": 430,
	"gravity": 92,
	"specials": ["blink_h", "blink_l", "bubble_h", "bubble_l"],
	"moves": {
		"5L": {"startup": 3, "active": 2, "recovery": 7, "box": [15, 100, 85, 125],
			"dmg": 25, "hitstun": 12, "blockstun": 8, "push": 650, "guard": "mid",
			"chain": ["5L", "2L", "5H"], "cancel": true, "limb": "arm"},
		"5H": {"startup": 7, "active": 3, "recovery": 15, "box": [20, 80, 125, 115],
			"dmg": 70, "hitstun": 17, "blockstun": 13, "push": 950, "guard": "mid",
			"chain": [], "cancel": true, "limb": "leg"},
		"2L": {"startup": 4, "active": 3, "recovery": 7, "box": [15, 0, 95, 28],
			"dmg": 22, "hitstun": 11, "blockstun": 7, "push": 600, "guard": "low",
			"chain": ["2L", "5L", "2H"], "cancel": true, "limb": "leg"},
		"2H": {"startup": 8, "active": 4, "recovery": 18, "box": [10, 0, 130, 30],
			"dmg": 65, "hitstun": 20, "blockstun": 12, "push": 900, "guard": "low",
			"knockdown": true, "chain": [], "cancel": true, "limb": "leg"},
		"jL": {"startup": 3, "active": 8, "recovery": 4, "box": [10, 40, 80, 90],
			"dmg": 30, "hitstun": 13, "blockstun": 9, "push": 500, "guard": "high", "limb": "leg"},
		"jH": {"startup": 6, "active": 6, "recovery": 6, "box": [0, 0, 100, 55],
			"dmg": 65, "hitstun": 17, "blockstun": 12, "push": 600, "guard": "high", "limb": "leg"},
		"bubble_l": {"motion": "qcf", "btn": 16, "name": "Іонна бульбашка",
			"startup": 13, "active": 1, "recovery": 30, "box": [],
			"proj": {"x": 70, "y": 95, "w": 26, "h": 26, "vx": 550, "life": 150,
				"dmg": 60, "hitstun": 18, "blockstun": 14, "push": 900, "guard": "mid"},
			"special": true, "limb": "arm"},
		"bubble_h": {"motion": "qcf", "btn": 32, "name": "Іонна бульбашка (швидка)",
			"startup": 15, "active": 1, "recovery": 30, "box": [],
			"proj": {"x": 70, "y": 95, "w": 30, "h": 30, "vx": 900, "life": 110,
				"dmg": 70, "hitstun": 18, "blockstun": 14, "push": 1000, "guard": "mid"},
			"special": true, "limb": "arm"},
		"blink_l": {"motion": "qcb", "btn": 16, "name": "Блінк-удар (спереду)",
			"startup": 16, "active": 3, "recovery": 14, "box": [10, 60, 95, 150],
			"dmg": 60, "hitstun": 17, "blockstun": 12, "push": 800, "guard": "high",
			"teleport": {"at": 10, "side": "front"}, "invuln": [4, 12],
			"special": true, "limb": "leg"},
		"blink_h": {"motion": "qcb", "btn": 32, "name": "Блінк-удар (ззаду)",
			"startup": 18, "active": 3, "recovery": 16, "box": [10, 60, 95, 150],
			"dmg": 70, "hitstun": 17, "blockstun": 12, "push": 800, "guard": "mid",
			"teleport": {"at": 11, "side": "behind"}, "invuln": [4, 13],
			"special": true, "limb": "leg"},
	},
}

const ALL := {"glorp": GLORP, "zix": ZIX}
const ORDER := ["glorp", "zix"]


static func get_def(id: String) -> Dictionary:
	return ALL[id]
