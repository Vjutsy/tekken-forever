extends Node
## Root: switches between the menu and a match.

var current: Node = null
var last_args := []


func _ready() -> void:
	var theme := Theme.new()
	theme.default_font_size = 26
	get_tree().root.theme = theme
	_show_menu()


func _swap(n: Node) -> void:
	if current:
		current.queue_free()
	current = n
	add_child(n)


func _show_menu() -> void:
	var m := MainMenu.new()
	m.start_match.connect(_start_match)
	_swap(m)


func _start_match(c1: String, c2: String, vs_cpu: bool, use_touch: bool) -> void:
	last_args = [c1, c2, vs_cpu, use_touch]
	var ms := MatchScene.new()
	ms.setup(c1, c2, vs_cpu, use_touch)
	ms.exit_to_menu.connect(_show_menu, CONNECT_DEFERRED)
	ms.rematch.connect(func(): _start_match.callv(last_args), CONNECT_DEFERRED)
	_swap(ms)
