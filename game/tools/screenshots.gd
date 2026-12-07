extends SceneTree
## Dev tool: plays CPU vs CPU and saves screenshots.
## xvfb-run godot --path game -s res://tools/screenshots.gd -- /tmp/shots
var main: Node
var n := 0
var out := "/tmp/shots"

func _initialize() -> void:
	var args := OS.get_cmdline_user_args()
	if args.size() > 0:
		out = args[0]
	main = load("res://scenes/main.tscn").instantiate()
	root.add_child(main)

func _process(_d: float) -> bool:
	n += 1
	if n == 5:
		_shot("menu")
		main._start_match("glorp", "zix", true, true)
		# Player 1 is driven by a CPU too, so the fight looks alive.
		main.current.inputs[0] = CpuAI.new(0, 99)
		main.current.get_node(".").stage.show_boxes = false
	if n in [90, 200, 260, 330, 400, 520, 700, 900, 1200]:
		_shot("f%04d" % n)
	if n >= 1200:
		return true
	return false

func _shot(name: String) -> void:
	var img := root.get_viewport().get_texture().get_image()
	img.save_png(out + "/" + name + ".png")
