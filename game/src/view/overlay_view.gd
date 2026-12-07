extends Node2D
## Draws things that must appear in front of the fighters (projectiles, sparks, debug boxes).

var stage: StageView


func _process(_delta: float) -> void:
	queue_redraw()


func _draw() -> void:
	stage.draw_overlay(self)
