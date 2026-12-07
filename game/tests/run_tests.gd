extends SceneTree
## Tiny dependency-free test runner.
## Run: godot --headless --path game -s res://tests/run_tests.gd
## Every `test_*` method in tests/test_*.gd is executed. A test fails by
## calling t.fail("why") or one of the t.eq/t.ok helpers.

var failures := 0
var passed := 0
var current := ""


func _init() -> void:
	var dir := DirAccess.open("res://tests")
	var files := []
	for file in dir.get_files():
		if file.begins_with("test_") and file.ends_with(".gd"):
			files.append(file)
	files.sort()
	for file in files:
		var script: GDScript = load("res://tests/" + file)
		if script == null or not script.can_instantiate():
			current = file
			fail("could not load (parse error?)")
			continue
		var suite = script.new()
		for m in script.get_script_method_list():
			var name: String = m["name"]
			if not name.begins_with("test_"):
				continue
			current = file.get_basename() + "." + name
			var before := failures
			suite.call(name, self)
			if failures == before:
				passed += 1
				print("  ok   ", current)
	print("\n%d passed, %d failed" % [passed, failures])
	quit(1 if failures > 0 else 0)


func fail(msg: String) -> void:
	failures += 1
	printerr("  FAIL ", current, ": ", msg)


func ok(cond: bool, msg := "expected true") -> void:
	if not cond:
		fail(msg)


func eq(actual, expected, msg := "") -> void:
	if actual != expected:
		fail("%s expected %s, got %s" % [msg, str(expected), str(actual)])
