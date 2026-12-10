extends Node3D

const District = preload("res://scripts/district.gd")
const Scenery = preload("res://scripts/scenery.gd")
const Slides = preload("res://scripts/slides.gd")
const START := "res://data/district.json"
const SAVE := "user://diorama.json"
const CAMERA = preload("res://data/camera.json")
const SKY_SHADER = preload("res://shaders/sky.gdshader")
const VIGNETTE_SHADER = preload("res://shaders/vignette.gdshader")
const LABELS := ["Pastell-Morgen", "Heller Traumtag", "Goldene Stunde", "Dämmerung", "Tiefe Nacht"]
const LOOKS := [
	[Color("#8fa8e0"), Color("#f3c4d6"), Color("#ffd2a8"), Vector3(-0.72, 0.66, -0.22), 1.65, 0.0],
	[Color("#7fa4e8"), Color("#d8d4f4"), Color("#fff1dc"), Vector3(-0.45, 0.86, -0.25), 1.95, 0.0],
	[Color("#6a6ac0"), Color("#f6a8a8"), Color("#ffb878"), Vector3(-0.82, 0.36, -0.20), 1.9, 0.12],
	[Color("#161445"), Color("#2c2468"), Color("#ffd0a8"), Vector3(-0.72, 0.52, -0.30), 1.5, 0.45],
	[Color("#0b0c2a"), Color("#22184a"), Color("#a9b6ff"), Vector3(-0.60, 0.70, -0.35), 0.57, 1.0],
]
const BRUSH := [District.PATH, Slides.OPEN, Slides.TUBE, "dream_grove", "dig_canal", "demolish", "raise_terrace", "lower_terrace"]

var world := District.new()
var scenery := Scenery.new()
var camera := Camera3D.new()
var sun := DirectionalLight3D.new()
var environment := Environment.new()
var sky_material := ShaderMaterial.new()
var focus := CameraAttributesPractical.new()
var target := Vector3.ZERO
var yaw := -PI / 4.0
var camera_distance := 68.0
var tool := ""
var tool_rotation := 0
var selection := ""
var hover := Vector2i(-1, -1)
var marked: MeshInstance3D
var grid: MeshInstance3D
var status: Label
var mood_label: Label
var mood_slider: HSlider
var drift_slider: HSlider
var vignette: ColorRect
var hud: CanvasLayer
var tools: OptionButton
var category: OptionButton
var files: FileDialog
var saving := false
var stroke := false
var stroke_start := {}
var visited := {}
var previous := Vector2i(-1, -1)
var daylight := true
var cycling := false
var transition := 1.0
var rebuild_pending := false
var terrain_dirty := false
var audio := AudioStreamPlayer.new()
var build_note: AudioStreamWAV
var mood_note: AudioStreamWAV

func _ready() -> void:
	var error := world.load_data(District.read(START))
	if not error.is_empty():
		push_error(error)
		get_tree().quit(1)
		return
	scenery.world = world
	add_child(scenery)
	add_child(camera)
	camera.projection = Camera3D.PROJECTION_ORTHOGONAL
	camera.current = true
	camera.near = 6.0
	camera.far = 142.0
	camera.attributes = focus
	focus.dof_blur_near_enabled = true
	focus.dof_blur_far_enabled = true
	focus.dof_blur_near_distance = 57.0
	focus.dof_blur_near_transition = 10.0
	focus.dof_blur_far_distance = 79.0
	focus.dof_blur_far_transition = 20.0
	focus.dof_blur_amount = 0.058
	reset_camera()
	add_child(sun)
	sun.shadow_enabled = true
	sun.directional_shadow_max_distance = 95.0
	sun.directional_shadow_mode = DirectionalLight3D.SHADOW_PARALLEL_2_SPLITS
	var sky := Sky.new()
	sky_material.shader = SKY_SHADER
	sky.sky_material = sky_material
	environment.sky = sky
	environment.background_mode = Environment.BG_SKY
	environment.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	environment.ambient_light_energy = 0.57
	environment.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	environment.glow_enabled = true
	environment.glow_intensity = 0.38
	environment.glow_hdr_threshold = 1.1
	environment.ssao_enabled = true
	environment.ssao_radius = 0.68
	environment.ssao_intensity = 1.25
	var world_environment := WorldEnvironment.new()
	world_environment.environment = environment
	add_child(world_environment)
	add_child(audio)
	audio.volume_db = -12.0
	build_note = sound([392.0, 587.33], 0.19)
	mood_note = sound([220.0, 329.63, 440.0], 0.56)
	make_hud()
	marked = MeshInstance3D.new()
	marked.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(marked)
	grid = MeshInstance3D.new()
	grid.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	grid.visible = false
	add_child(grid)
	apply_mood()
	refresh_scene(true)
	if "--captures" in OS.get_cmdline_user_args():
		comparison_captures.call_deferred()

func reset_camera() -> void:
	target = Vector3(CAMERA.data.target[0], CAMERA.data.target[1], CAMERA.data.target[2])
	yaw = CAMERA.data.yaw
	camera.size = CAMERA.data.size
	camera_distance = CAMERA.data.distance
	update_camera()

func update_camera() -> void:
	var rise := camera_distance / sqrt(3.0)
	var horizontal := rise * sqrt(2.0)
	camera.position = target + Vector3(sin(yaw) * horizontal, rise, cos(yaw) * horizontal)
	camera.look_at(target)

func _process(delta: float) -> void:
	if status == null:
		return
	var movement := Vector2(
		int(Input.is_physical_key_pressed(KEY_D)) - int(Input.is_physical_key_pressed(KEY_A)),
		int(Input.is_physical_key_pressed(KEY_W)) - int(Input.is_physical_key_pressed(KEY_S))
	)
	if movement != Vector2.ZERO and get_viewport().gui_get_focus_owner() == null and not files.visible:
		var forward := -camera.basis.z
		forward.y = 0.0
		target += (camera.basis.x * movement.normalized().x + forward.normalized() * movement.normalized().y) * delta * camera.size * 0.73
		target.x = clampf(target.x, -22.0, 22.0)
		target.z = clampf(target.z, -22.0, 22.0)
		update_camera()
	if cycling:
		var time: float = world.data.atmosphere.timeOfDay + delta * transition * 0.044
		if time <= 0.0 or time >= 1.0:
			transition *= -1.0
		mood_slider.set_value_no_signal(clampf(time, 0.0, 1.0))
		world.data.atmosphere.timeOfDay = mood_slider.value
		apply_mood()

func surface_at(mouse: Vector2) -> Vector2i:
	var from := camera.project_ray_origin(mouse)
	var direction := camera.project_ray_normal(mouse)
	var best := INF
	var result := Vector2i(-1, -1)
	for level in range(4):
		for wet in [false, true]:
			var y := 0.5 * level + (0.0 if wet else 0.22)
			var t := (y - from.y) / direction.y
			if t >= best or t < 0:
				continue
			var hit := from + t * direction
			var cell := Vector2i(floori(hit.x + District.SIZE / 2.0), floori(hit.z + District.SIZE / 2.0))
			if District.inside(cell):
				var i := District.index(cell)
				if world.elevation(i) == level and (world.data.waterMask[i] > 0) == wet:
					result = cell
					best = t
	return result

func _input(event: InputEvent) -> void:
	if status == null:
		return
	if event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT and not event.pressed:
		finish_stroke()

func _unhandled_input(event: InputEvent) -> void:
	if status == null or files.visible:
		return
	if event is InputEventMouseMotion:
		hover = surface_at(event.position)
		refresh_cursor()
		if stroke and District.inside(hover):
			paint_to(hover)
	elif event is InputEventMouseButton and event.pressed:
		match event.button_index:
			MOUSE_BUTTON_WHEEL_UP, MOUSE_BUTTON_WHEEL_DOWN:
				camera.size = clampf(camera.size * (0.88 if event.button_index == MOUSE_BUTTON_WHEEL_UP else 1.14), 5.0, 58.0)
			MOUSE_BUTTON_RIGHT:
				rotate_tool()
			MOUSE_BUTTON_LEFT:
				get_viewport().gui_release_focus()
				hover = surface_at(event.position)
				if not District.inside(hover):
					selection = ""
					return
				if tool.is_empty():
					select_or_move(hover)
				else:
					stroke = tool in BRUSH
					stroke_start = world.snapshot()
					previous = hover
					paint_to(hover)
					if not stroke:
						finish_stroke()
	elif event is InputEventKey and event.pressed and not event.echo:
		match event.physical_keycode:
			KEY_ESCAPE:
				choose_tool(0)
			KEY_R:
				rotate_tool()
			KEY_Q, KEY_E:
				yaw += PI / 2.0 if event.physical_keycode == KEY_E else -PI / 2.0
				update_camera()
			KEY_C:
				cycle_variant()
			KEY_Z:
				if event.ctrl_pressed:
					undo(event.shift_pressed)
			KEY_Y:
				if event.ctrl_pressed:
					undo(true)
			KEY_S:
				if event.ctrl_pressed:
					save_local()
			KEY_F5:
				capture()
			KEY_HOME:
				reset_camera()

func rotate_tool() -> void:
	tool_rotation = (tool_rotation + 1) % 4
	if tool.is_empty() and not selection.is_empty():
		for old in world.data.buildings:
			if old.id == selection:
				move(old, District.origin(old), (int(old.rotation) + 1) % 4)
				break
	refresh_cursor()

func paint_to(cell: Vector2i) -> void:
	var cursor := previous
	var distance := (cell - previous).abs()
	var crossed := Vector2i.ZERO
	while cursor != cell:
		paint_cell(cursor)
		var next_x := (crossed.x + 0.5) / distance.x if cursor.x != cell.x else INF
		var next_z := (crossed.y + 0.5) / distance.y if cursor.y != cell.y else INF
		if next_x <= next_z:
			cursor.x += signi(cell.x - cursor.x)
			crossed.x += 1
		else:
			cursor.y += signi(cell.y - cursor.y)
			crossed.y += 1
	paint_cell(cell)
	previous = cell

func paint_cell(cell: Vector2i) -> void:
	var i := District.index(cell)
	if visited.has(i):
		return
	visited[i] = true
	var existing: Dictionary = world.occupied.get(i, {})
	var error := ""
	var terrain := false
	match tool:
		"dig_canal", "raise_terrace", "lower_terrace":
			if not existing.is_empty() or world.data.waterMask[i] > 0:
				error = "Benötigt eine freie, trockene Kachel"
			elif tool == "dig_canal":
				world.data.waterMask[i] = 2
				terrain = true
			else:
				var level := world.elevation(i) + (1 if tool == "raise_terrace" else -1)
				if level >= 0 and level <= 3:
					world.data.levelMask[i] = level
					terrain = true
				else:
					error = "Terrassenhöhe ist bereits am Limit"
		"demolish":
			if not existing.is_empty():
				if int(existing.level) > 1:
					existing.level = int(existing.level) - 1
					if existing.get("storeys") is Array:
						existing.storeys.resize(int(existing.level))
				else:
					world.data.buildings.erase(existing)
					world.restore_under_gate(existing)
					world.reindex()
			elif world.data.waterMask[i] == 2:
				world.data.waterMask[i] = 0
				terrain = true
			else:
				error = "Hier lässt sich nichts abreißen"
		_:
			error = build(cell, existing)
	if not error.is_empty():
		status.text = error
		return
	status.text = "Gebaut" if tool != "demolish" else "Abgerissen"
	refresh_scene(terrain)

func build(cell: Vector2i, existing: Dictionary) -> String:
	var spec: Dictionary = District.REGISTRY.data.get(tool, {})
	if spec.is_empty():
		return "Bitte ein Bauwerk auswählen"
	if not existing.is_empty():
		var old_spec: Dictionary = District.REGISTRY.data.get(existing.type, {})
		if existing.type == tool or (spec.stackable and old_spec.get("stackable", false)):
			if int(existing.level) >= int(old_spec.get("maxLevel", 1)):
				return "Das Bauwerk hat bereits die maximale Höhe"
			if spec.stackable:
				if not existing.get("storeys") is Array:
					var floors := []
					floors.resize(int(existing.level))
					floors.fill(existing.type)
					existing.storeys = floors
				existing.storeys.append(tool)
			existing.level = int(existing.level) + 1
			return ""
		if Slides.track(tool) and Slides.track(existing.type):
			existing.type = tool
			return ""
	var b := {"id": world.next_id(cell), "type": tool, "gridX": cell.x, "gridZ": cell.y, "rotation": tool_rotation,
		"level": 1, "seed": District.index(cell) * 131 + 4451}
	var error := world.placement_error(b)
	if error.is_empty() and tool in Slides.TYPES:
		error = Slides.problem(b, world.data.buildings)
	if error.is_empty():
		world.place(b)
	return error

func finish_stroke() -> void:
	if not stroke_start.is_empty() and stroke_start != world.snapshot():
		world.remember(stroke_start)
		play(build_note)
	stroke_start = {}
	stroke = false
	visited.clear()

func select_or_move(cell: Vector2i) -> void:
	var current: Dictionary = world.occupied.get(District.index(cell), {})
	if not current.is_empty():
		selection = current.id
		var label: Dictionary = District.REGISTRY.data.get(current.type, {})
		status.text = label.get("label", current.type) + " · freies Feld zum Verschieben wählen"
	elif not selection.is_empty():
		for b in world.data.buildings:
			if b.id == selection:
				move(b, cell, int(b.rotation))
				break
	refresh_cursor()

func move(old: Dictionary, cell: Vector2i, orientation: int) -> void:
	var b := old.duplicate(true)
	b.gridX = cell.x
	b.gridZ = cell.y
	b.rotation = orientation
	var error := world.placement_error(b, old.id)
	if error.is_empty() and b.type in Slides.TYPES:
		var others: Array = world.data.buildings.filter(func(entry: Dictionary) -> bool: return entry.id != b.id)
		error = Slides.problem(b, others)
	if not error.is_empty():
		status.text = error
		return
	var before := world.snapshot()
	world.data.buildings.erase(old)
	world.restore_under_gate(old)
	world.reindex()
	world.place(b)
	world.remember(before)
	status.text = "Bauwerk verschoben"
	refresh_scene(false)
	play(build_note)

func cycle_variant() -> void:
	for b in world.data.buildings:
		if b.id != selection:
			continue
		var spec: Dictionary = District.REGISTRY.data.get(b.type, {})
		if int(spec.get("variants", 1)) <= 1 and b.type != Slides.TOWER:
			return
		world.remember(world.snapshot())
		b.seed = int(b.seed) + 1
		refresh_scene(false)
		return

func undo(redo := false) -> void:
	finish_stroke()
	if world.undo(redo):
		selection = ""
		status.text = "Wiederholt" if redo else "Rückgängig"
		refresh_scene(true)

func refresh_scene(terrain: bool) -> void:
	terrain_dirty = terrain_dirty or terrain
	if not rebuild_pending:
		rebuild_pending = true
		render_edits.call_deferred()

func render_edits() -> void:
	rebuild_pending = false
	if terrain_dirty:
		scenery.rebuild_terrain()
		rebuild_grid()
		terrain_dirty = false
	scenery.rebuild_structures()
	refresh_cursor()

func refresh_cursor() -> void:
	if not District.inside(hover):
		marked.visible = false
		return
	var current: Dictionary = world.occupied.get(District.index(hover), {})
	var size := Vector2i.ONE
	var anchor := hover
	if not current.is_empty() and (tool.is_empty() or tool == "demolish"):
		size = District.footprint(current)
		anchor = District.origin(current)
	elif District.REGISTRY.data.has(tool):
		size = District.footprint({"type": tool, "rotation": tool_rotation})
	var p := world.center(anchor, size)
	if world.data.waterMask[District.index(anchor)] > 0:
		p.y -= 0.22
	p.y += 0.068
	var lines := ImmediateMesh.new()
	lines.surface_begin(Mesh.PRIMITIVE_LINES, line_material(Color("#ffe8c7") if tool != "demolish" else Color("#ff9394")))
	outline(lines, p, Vector2(size) * 0.5)
	lines.surface_end()
	marked.mesh = lines
	marked.visible = true

func line_material(color: Color) -> StandardMaterial3D:
	var material := StandardMaterial3D.new()
	material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	material.albedo_color = color
	material.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	return material

func outline(mesh: ImmediateMesh, p: Vector3, half: Vector2) -> void:
	var corners := [Vector3(-half.x, 0, -half.y), Vector3(half.x, 0, -half.y),
		Vector3(half.x, 0, half.y), Vector3(-half.x, 0, half.y)]
	for i in range(4):
		mesh.surface_add_vertex(p + corners[i])
		mesh.surface_add_vertex(p + corners[(i + 1) % 4])

func rebuild_grid() -> void:
	var lines := ImmediateMesh.new()
	lines.surface_begin(Mesh.PRIMITIVE_LINES, line_material(Color(0.94, 0.84, 0.89, 0.22)))
	for i in range(District.AREA):
		var p := world.center(District.cell_at(i))
		p.y += -0.216 if world.data.waterMask[i] > 0 else 0.004
		outline(lines, p, Vector2(0.5, 0.5))
	lines.surface_end()
	grid.mesh = lines

func look_at_mood(value: float) -> Array:
	var key := clampf(value, 0, 1) * 4.0
	var low := mini(floori(key), 3)
	var blend := smoothstep(0.22, 0.78, key - low)
	var a: Array = LOOKS[low]
	var b: Array = LOOKS[low + 1]
	return [a[0].lerp(b[0], blend), a[1].lerp(b[1], blend), a[2].lerp(b[2], blend),
		a[3].lerp(b[3], blend).normalized(), lerpf(a[4], b[4], blend), lerpf(a[5], b[5], blend)]

func apply_mood() -> void:
	var mood: float = world.data.atmosphere.timeOfDay
	var look := look_at_mood(mood)
	var night: float = look[5]
	var mirror := look_at_mood(fposmod(mood + 0.5, 1.0))
	sky_material.set_shader_parameter("upper", look[0])
	sky_material.set_shader_parameter("lower", look[1])
	sky_material.set_shader_parameter("stars", night)
	environment.ambient_light_color = (look[0] as Color).lerp(Color("#eeccdc"), 0.45 - night * 0.2)
	environment.ambient_light_energy = lerpf(0.67, 0.31, night)
	environment.glow_intensity = lerpf(0.32, 0.74, night) + (0.13 if daylight and night < 0.5 else 0.0)
	sun.light_color = look[2]
	sun.light_energy = float(look[4]) * (1.0 if daylight else 0.74)
	sun.position = look[3] * 38.0
	sun.look_at(Vector3.ZERO)
	scenery.update_light(mirror[0], mirror[1], night, world.data.atmosphere.windStrength)
	mood_label.text = LABELS[clampi(roundi(mood * 4.0), 0, LABELS.size() - 1)]

func make_hud() -> void:
	var effects := CanvasLayer.new()
	add_child(effects)
	vignette = ColorRect.new()
	var material := ShaderMaterial.new()
	material.shader = VIGNETTE_SHADER
	vignette.material = material
	vignette.mouse_filter = Control.MOUSE_FILTER_IGNORE
	effects.add_child(vignette)
	vignette.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)

	hud = CanvasLayer.new()
	hud.layer = 2
	add_child(hud)
	var panel := PanelContainer.new()
	panel.position = Vector2(24, 24)
	panel.custom_minimum_size.x = 322
	var bg := StyleBoxFlat.new()
	bg.bg_color = Color(0.079, 0.061, 0.14, 0.95)
	bg.border_color = Color("#70618c")
	bg.set_border_width_all(1)
	bg.set_corner_radius_all(13)
	bg.content_margin_left = 16
	bg.content_margin_right = 16
	bg.content_margin_top = 12
	bg.content_margin_bottom = 12
	panel.add_theme_stylebox_override("panel", bg)
	hud.add_child(panel)
	var column := VBoxContainer.new()
	column.add_theme_constant_override("separation", 6)
	panel.add_child(column)
	var title := Label.new()
	title.text = "Dreamcore Haven"
	title.add_theme_font_size_override("font_size", 25)
	title.add_theme_color_override("font_color", Color("#f3d9d9"))
	column.add_child(title)
	category = OptionButton.new()
	category.focus_mode = Control.FOCUS_NONE
	for name in ["Alle Bauwerke", "Stadt", "Monumente", "Natur", "Wasser", "Vergnügungspark"]:
		category.add_item(name)
	column.add_child(category)
	tools = OptionButton.new()
	tools.fit_to_longest_item = false
	tools.focus_mode = Control.FOCUS_NONE
	column.add_child(tools)
	fill_tools()
	category.item_selected.connect(func(_i: int) -> void: fill_tools())
	tools.item_selected.connect(choose_tool)
	var edits := HBoxContainer.new()
	column.add_child(edits)
	button(edits, "Rückgängig", func() -> void: undo())
	button(edits, "Wiederholen", func() -> void: undo(true))
	button(edits, "Drehen", rotate_tool)
	status = Label.new()
	status.text = "Bauwerk wählen oder Insel erkunden"
	status.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	status.custom_minimum_size = Vector2(296, 42)
	status.add_theme_color_override("font_color", Color("#d0c0dc"))
	column.add_child(status)
	column.add_child(HSeparator.new())
	mood_label = Label.new()
	mood_label.add_theme_color_override("font_color", Color("#f3d9d9"))
	column.add_child(mood_label)
	mood_slider = slider(column, world.data.atmosphere.timeOfDay)
	mood_slider.value_changed.connect(func(value: float) -> void:
		var previous_mood := roundi(float(world.data.atmosphere.timeOfDay) * 4.0)
		world.data.atmosphere.timeOfDay = value
		apply_mood()
		if previous_mood != roundi(value * 4.0):
			play(mood_note)
	)
	toggle(column, "Traumzeit läuft", false, func(value: bool) -> void: cycling = value)
	var wind := Label.new()
	wind.text = "Traumdrift"
	column.add_child(wind)
	drift_slider = slider(column, world.data.atmosphere.windStrength)
	drift_slider.value_changed.connect(func(value: float) -> void:
		world.data.atmosphere.windStrength = value
		apply_mood()
	)
	var graphics := MenuButton.new()
	graphics.text = "Grafik"
	graphics.focus_mode = Control.FOCUS_NONE
	column.add_child(graphics)
	var popup := graphics.get_popup()
	for label in ["Tagesglühen", "Kantenglättung", "Kontaktschatten", "Vignette", "Traum-Bloom", "Miniaturfokus", "Bauraster"]:
		popup.add_check_item(label)
		popup.set_item_checked(popup.item_count - 1, label != "Bauraster")
	popup.hide_on_checkable_item_selection = false
	popup.id_pressed.connect(func(id: int) -> void:
		var enabled := not popup.is_item_checked(id)
		popup.set_item_checked(id, enabled)
		graphics_option(id, enabled)
	)
	var row := HBoxContainer.new()
	column.add_child(row)
	button(row, "Speichern", save_local)
	button(row, "Laden", func() -> void: load_map(SAVE))
	button(row, "Insel zurücksetzen", confirm_reset)
	var transfer := HBoxContainer.new()
	column.add_child(transfer)
	button(transfer, "JSON importieren", func() -> void: open_dialog(false))
	button(transfer, "JSON exportieren", func() -> void: open_dialog(true))
	var keys := Label.new()
	keys.text = "WASD Kamera · Q/E Blickwinkel · Mausrad Zoom\nR Drehen · C Variante · Esc Auswählen · F5 Foto"
	keys.add_theme_font_size_override("font_size", 13)
	keys.add_theme_color_override("font_color", Color("#b9aaca"))
	column.add_child(keys)
	files = FileDialog.new()
	files.title = "Dreamcore-Spielstand"
	files.access = FileDialog.ACCESS_FILESYSTEM
	files.filters = PackedStringArray(["*.json ; Dreamcore-Spielstände"])
	hud.add_child(files)
	files.file_selected.connect(func(path: String) -> void:
		if saving:
			write_map(path)
		else:
			load_map(path)
	)

func button(parent: Control, label: String, action: Callable) -> void:
	var control := Button.new()
	control.text = label
	control.focus_mode = Control.FOCUS_NONE
	control.pressed.connect(action)
	parent.add_child(control)

func toggle(parent: Control, label: String, state: bool, action: Callable) -> void:
	var control := CheckButton.new()
	control.text = label
	control.focus_mode = Control.FOCUS_NONE
	control.button_pressed = state
	control.toggled.connect(action)
	parent.add_child(control)

func slider(parent: Control, value: float) -> HSlider:
	var control := HSlider.new()
	control.max_value = 1.0
	control.step = 0.001
	control.value = value
	control.focus_mode = Control.FOCUS_NONE
	parent.add_child(control)
	return control

func fill_tools() -> void:
	tools.clear()
	opt("Auswählen / Verschieben", "")
	for entry in [["Kanal graben", "dig_canal"], ["Terrasse anheben", "raise_terrace"],
		["Terrasse absenken", "lower_terrace"], ["Abreißen", "demolish"]]:
		opt(entry[0], entry[1])
	var categories := ["", "city", "monument", "nature", "water", "park"]
	for type: String in District.REGISTRY.data:
		var def: Dictionary = District.REGISTRY.data[type]
		if category.selected < 1 or def.category == categories[category.selected]:
			opt(def.label, type)
	choose_tool(0)

func opt(label: String, id: String) -> void:
	tools.add_item(label)
	tools.set_item_metadata(tools.item_count - 1, id)

func choose_tool(i: int) -> void:
	tools.select(i)
	tool = tools.get_item_metadata(i)
	selection = ""
	tool_rotation = 0

func graphics_option(id: int, enabled: bool) -> void:
	match id:
		0: daylight = enabled
		1: get_viewport().screen_space_aa = Viewport.SCREEN_SPACE_AA_FXAA if enabled else Viewport.SCREEN_SPACE_AA_DISABLED
		2: environment.ssao_enabled = enabled
		3: vignette.visible = enabled
		4: environment.glow_enabled = enabled
		5:
			focus.dof_blur_near_enabled = enabled
			focus.dof_blur_far_enabled = enabled
		6: grid.visible = enabled
	apply_mood()

func open_dialog(for_save: bool) -> void:
	saving = for_save
	files.file_mode = FileDialog.FILE_MODE_SAVE_FILE if saving else FileDialog.FILE_MODE_OPEN_FILE
	if saving:
		files.current_file = "dreamcore-diorama.json"
	files.popup_centered_ratio(0.57)

func save_local() -> void:
	write_map(SAVE)

func write_map(path: String) -> void:
	finish_stroke()
	var tmp := path + ".tmp"
	var file := FileAccess.open(tmp, FileAccess.WRITE)
	if file == null:
		status.text = "Die Datei konnte nicht geöffnet werden"
		return
	file.store_string(JSON.stringify(world.data) + "\n")
	var error := file.get_error()
	file.close()
	if error == OK:
		error = DirAccess.rename_absolute(tmp, path)
	status.text = "Insel gespeichert" if error == OK else "Speichern fehlgeschlagen: " + error_string(error)

func load_map(path: String) -> void:
	finish_stroke()
	var error := world.load_data(District.read(path))
	if not error.is_empty():
		status.text = error if FileAccess.file_exists(path) else "Keine gespeicherte Insel gefunden"
		return
	selection = ""
	mood_slider.set_value_no_signal(world.data.atmosphere.timeOfDay)
	drift_slider.set_value_no_signal(world.data.atmosphere.windStrength)
	apply_mood()
	refresh_scene(true)
	status.text = "Insel geladen"

func confirm_reset() -> void:
	var dialog := ConfirmationDialog.new()
	dialog.dialog_text = "Die Startinsel laden? Speichere deine aktuelle Insel, wenn du später weiterbauen möchtest."
	dialog.ok_button_text = "Startinsel laden"
	add_child(dialog)
	dialog.confirmed.connect(func() -> void: load_map(START))
	dialog.visibility_changed.connect(func() -> void:
		if not dialog.visible:
			dialog.queue_free()
	)
	dialog.popup_centered()

func capture() -> void:
	var stamp := Time.get_datetime_string_from_system().replace(":", "-")
	hud.hide()
	marked.hide()
	await RenderingServer.frame_post_draw
	var result := get_viewport().get_texture().get_image().save_png("user://dreamcore-" + stamp + ".png")
	hud.show()
	refresh_cursor()
	status.text = "Foto im Godot-Benutzerdatenordner gespeichert" if result == OK else "Foto fehlgeschlagen"

func comparison_captures() -> void:
	var folder := ProjectSettings.globalize_path("res://captures")
	var error := DirAccess.make_dir_recursive_absolute(folder)
	if error != OK or DisplayServer.get_name() == "headless":
		push_error("Aufnahmen benötigen einen Grafikmodus und einen beschreibbaren Ordner.")
		get_tree().quit(1)
		return
	var ignore := FileAccess.open(folder.path_join(".gdignore"), FileAccess.WRITE)
	if ignore:
		ignore.close()
	hud.hide()
	marked.hide()
	for item in [["morgen", 0.0, CAMERA.data.yaw], ["gold", 0.5, CAMERA.data.yaw],
		["nacht", 1.0, CAMERA.data.yaw], ["wasser", 0.5, PI / 3.0]]:
		world.data.atmosphere.timeOfDay = item[1]
		yaw = item[2]
		update_camera()
		for reduced in [false, true]:
			for option in range(4):
				graphics_option(option, not reduced)
			await get_tree().create_timer(0.6).timeout
			await RenderingServer.frame_post_draw
			var photo := get_viewport().get_texture().get_image()
			var suffix := "-reduziert" if reduced else ""
			var name := "godot-%s%s.png" % [item[0], suffix]
			if photo.save_png(folder.path_join(name)) != OK:
				push_error("Aufnahme fehlgeschlagen: " + name)
				get_tree().quit(1)
				return
			print(name, " · ", photo.get_width(), " × ", photo.get_height())
	get_tree().quit()

func play(note: AudioStreamWAV) -> void:
	audio.stream = note
	audio.play()

func sound(frequencies: Array, duration: float) -> AudioStreamWAV:
	var rate := 22050
	var samples := PackedByteArray()
	samples.resize(roundi(duration * rate) * 2)
	for i in range(samples.size() / 2):
		var t := float(i) / rate
		var wave := 0.0
		for frequency: float in frequencies:
			wave += sin(TAU * frequency * t) + 0.15 * sin(TAU * frequency * 2.0 * t)
		var envelope := minf(t * 110.0, 1.0) * pow(1.0 - t / duration, 3.2)
		samples.encode_s16(i * 2, roundi(wave * envelope * 7500.0 / frequencies.size()))
	var note := AudioStreamWAV.new()
	note.format = AudioStreamWAV.FORMAT_16_BITS
	note.mix_rate = rate
	note.data = samples
	return note
