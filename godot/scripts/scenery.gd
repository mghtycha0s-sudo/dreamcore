extends Node3D

const District = preload("res://scripts/district.gd")
const Slides = preload("res://scripts/slides.gd")
const Terrain = preload("res://scripts/terrain.gd")
const Models = preload("res://data/models.glb")
const TERRAIN_SHADER = preload("res://shaders/land.gdshader")
const WATER_SHADER = preload("res://shaders/water.gdshader")
const GLASS_SHADER = preload("res://shaders/glass.gdshader")

var world: District
var land := Node3D.new()
var structures := Node3D.new()
var library := {}
var startup := {}
var original: District = District.new()
var paints := {}
var ferris_wheels: Array[Dictionary] = []
var carousels: Array[Node3D] = []
var coasters: Array[Dictionary] = []
var floating: Array[Dictionary] = []
var water := ShaderMaterial.new()
var falls := ShaderMaterial.new()
var glass := ShaderMaterial.new()
var lamps := StandardMaterial3D.new()
var illuminated := StandardMaterial3D.new()
var stone := ShaderMaterial.new()
var elapsed := 0.0
var terrain := Terrain.new()

func _ready() -> void:
	add_child(land)
	add_child(structures)
	water.shader = WATER_SHADER
	falls.shader = WATER_SHADER
	falls.set_shader_parameter("falling", true)
	glass.shader = GLASS_SHADER
	stone.shader = TERRAIN_SHADER
	for light in [lamps, illuminated]:
		light.albedo_color = Color("#ffc3a0")
		light.emission_enabled = true
		light.emission = Color("#ff9070")
	original.load_data(District.read("res://data/district.json"))
	for b in original.data.buildings:
		startup[b.id] = b
	# Keep the template nodes outside the scene tree so they never draw.
	model_templates = Models.instantiate()
	index_models(model_templates)

var model_templates: Node

func _exit_tree() -> void:
	if is_instance_valid(model_templates):
		model_templates.free()

func index_models(node: Node) -> void:
	var key := String(node.name)
	if startup.has(key) or key.begins_with("model_"):
		library[key] = node
		replace_materials(node)
		return
	for child in node.get_children():
		index_models(child)

func replace_materials(node: Node) -> void:
	if node is MeshInstance3D:
		for i in range(node.mesh.get_surface_count()):
			var source: Material = node.mesh.surface_get_material(i)
			if source == null:
				continue
			var label := source.resource_name
			if label.begins_with("PilotGlass"):
				node.set_surface_override_material(i, glass)
			elif label.begins_with("PilotLamp"):
				node.set_surface_override_material(i, lamps)
			elif label.begins_with("PilotPool"):
				node.set_surface_override_material(i, water)
			elif label.begins_with("PilotGlow"):
				node.set_surface_override_material(i, illuminated)
	for child in node.get_children():
		replace_materials(child)

func update_light(top_color: Color, horizon: Color, night: float, drift: float) -> void:
	for fluid in [water, falls]:
		fluid.set_shader_parameter("reflection_top", top_color)
		fluid.set_shader_parameter("reflection_horizon", horizon)
		fluid.set_shader_parameter("drift", drift)
	glass.set_shader_parameter("night", night)
	lamps.emission_energy_multiplier = lerpf(0.06, 3.2, night)
	illuminated.emission_energy_multiplier = lerpf(0.18, 1.5, night)

func clear(root: Node) -> void:
	for child in root.get_children():
		root.remove_child(child)
		child.queue_free()

func mat(color: Color) -> StandardMaterial3D:
	if not paints.has(color):
		var material := StandardMaterial3D.new()
		material.albedo_color = color
		material.roughness = 0.79
		material.cull_mode = BaseMaterial3D.CULL_DISABLED
		paints[color] = material
	return paints[color]

func mesh_node(parent: Node3D, mesh: Mesh, position: Vector3, material: Material = null) -> MeshInstance3D:
	var instance := MeshInstance3D.new()
	instance.mesh = mesh
	instance.material_override = material
	instance.position = position
	parent.add_child(instance)
	return instance

func box(parent: Node3D, position: Vector3, size: Vector3, material: Material) -> MeshInstance3D:
	var mesh := BoxMesh.new()
	mesh.size = size
	return mesh_node(parent, mesh, position, material)

func cylinder(parent: Node3D, position: Vector3, radius: float, height: float, material: Material, taper := 1.0) -> MeshInstance3D:
	var mesh := CylinderMesh.new()
	mesh.top_radius = radius * taper
	mesh.bottom_radius = radius
	mesh.height = height
	mesh.radial_segments = 14
	return mesh_node(parent, mesh, position, material)

func surface() -> SurfaceTool:
	var geometry := SurfaceTool.new()
	geometry.begin(Mesh.PRIMITIVE_TRIANGLES)
	return geometry

func quad(geometry: SurfaceTool, a: Vector3, b: Vector3, c: Vector3, d: Vector3,
		normal := Vector3.ZERO, uv := PackedVector2Array()) -> void:
	var n := normal if normal != Vector3.ZERO else (c - a).cross(b - a).normalized()
	var vertices := [a, b, c, d]
	for i in [0, 1, 3, 1, 2, 3]:
		geometry.set_normal(n)
		if not uv.is_empty():
			geometry.set_uv(uv[i])
		geometry.add_vertex(vertices[i])

func finish(geometry: SurfaceTool, parent: Node3D, material: Material) -> void:
	var mesh := geometry.commit()
	if mesh != null and mesh.get_surface_count() > 0:
		mesh_node(parent, mesh, Vector3.ZERO, material)

func rebuild_terrain() -> void:
	clear(land)
	terrain.shape(world)
	mesh_node(land, terrain.surface(), Vector3.ZERO, stone)
	var ground := surface()
	var stream := surface()
	var waterfalls := surface()
	var half := Terrain.HALF
	quad(stream, Vector3(-half, 0, -half), Vector3(half, 0, -half), Vector3(half, 0, half), Vector3(-half, 0, half), Vector3.UP)
	build_rim(ground, waterfalls)
	var sides := [Vector3.FORWARD, Vector3.RIGHT, Vector3.BACK, Vector3.LEFT]
	for i in range(District.AREA):
		var level := world.elevation(i)
		if level == 0:
			continue
		var cell := District.cell_at(i)
		var p := world.center(cell)
		var wet: bool = world.data.waterMask[i] > 0
		var water_height := p.y - 0.22
		p.y = water_height - 0.43 if wet else p.y
		quad(ground, p + Vector3(-0.5, 0, -0.5), p + Vector3(0.5, 0, -0.5),
			p + Vector3(0.5, 0, 0.5), p + Vector3(-0.5, 0, 0.5), Vector3.UP)
		if wet:
			var w := Vector3(p.x, water_height, p.z)
			quad(stream, w + Vector3(-0.5, 0, -0.5), w + Vector3(0.5, 0, -0.5),
				w + Vector3(0.5, 0, 0.5), w + Vector3(-0.5, 0, 0.5), Vector3.UP)
		for side in range(4):
			var next := cell + (District.SIDES[side] as Vector2i)
			var normal: Vector3 = sides[side]
			var tangent := normal.cross(Vector3.UP) * 0.5
			var edge := p + normal * 0.5
			var lower := 0.20
			var lower_water := water_height
			if District.inside(next):
				var j := District.index(next)
				lower = world.top(j)
				lower_water = lower - 0.22 if world.data.waterMask[j] > 0 else water_height
				if world.data.waterMask[j] > 0:
					lower -= 0.65
			if lower < p.y - 0.001:
				wall(ground, edge, tangent, lower, normal)
			if wet and water_height > lower_water + 0.001:
				edge.y = water_height
				wall(waterfalls, edge + normal * 0.004, tangent, lower_water, normal)
	finish(ground, land, stone)
	finish(stream, land, water)
	finish(waterfalls, land, falls)
	fragments()

func build_rim(rock: SurfaceTool, waterfalls: SurfaceTool) -> void:
	var size := Terrain.SEGMENTS
	for i in range(size):
		var edges := [
			[terrain.vertex(i, 0), terrain.vertex(i + 1, 0), Vector3.FORWARD],
			[terrain.vertex(size, i), terrain.vertex(size, i + 1), Vector3.RIGHT],
			[terrain.vertex(i + 1, size), terrain.vertex(i, size), Vector3.BACK],
			[terrain.vertex(0, i + 1), terrain.vertex(0, i), Vector3.LEFT],
		]
		for edge in edges:
			var a: Vector3 = edge[0]
			var b: Vector3 = edge[1]
			var normal: Vector3 = edge[2]
			var aa := Vector3(a.x, Terrain.BOTTOM + sin(a.x + a.z * 1.31) * 0.24, a.z) - normal * 0.49
			var bb := Vector3(b.x, Terrain.BOTTOM + sin(b.x + b.z * 1.31) * 0.24, b.z) - normal * 0.49
			if minf(a.y, b.y) <= -0.02 and Terrain.natural_stream((a.x + b.x) * 0.5, (a.z + b.z) * 0.5):
				var skew := normal * 0.022
				var start := Vector3(a.x, 0.003, a.z) + skew
				var end := Vector3(b.x, 0.003, b.z) + skew
				quad(waterfalls, start, end, end - Vector3.UP * 8 + normal * 0.2,
					start - Vector3.UP * 8 + normal * 0.2, normal)
				a.y = maxf(a.y, 0.0)
				b.y = maxf(b.y, 0.0)
			quad(rock, a, b, bb, aa, normal)

func wall(geometry: SurfaceTool, edge: Vector3, half: Vector3, bottom: float, normal: Vector3, inset := 0.0) -> void:
	var lower := Vector3(edge.x, bottom, edge.z) - normal * inset
	quad(geometry, edge - half, edge + half, lower + half, lower - half, normal)

func fragments() -> void:
	var mesh := CylinderMesh.new()
	mesh.top_radius = 1.0
	mesh.bottom_radius = 0.10
	mesh.height = 1.0
	mesh.radial_segments = 6
	var multi := MultiMesh.new()
	multi.transform_format = MultiMesh.TRANSFORM_3D
	multi.mesh = mesh
	multi.instance_count = 96
	var rng := RandomNumberGenerator.new()
	rng.seed = 98723
	for i in range(96):
		var position := Vector3(rng.randf_range(-25.3, 25.3), -3.2, rng.randf_range(-25.3, 25.3))
		match i % 4:
			0: position.x = -rng.randf_range(23.3, 25.0)
			1: position.x = rng.randf_range(23.3, 25.0)
			2: position.z = -rng.randf_range(23.3, 25.0)
			3: position.z = rng.randf_range(23.3, 25.0)
		var depth := rng.randf_range(2.2, 8.0)
		position.y = -3.7 - depth * 0.5
		var radius := rng.randf_range(0.5, 1.55)
		var basis := Basis(Vector3.UP, rng.randf_range(0, TAU)).scaled(Vector3(radius, depth, radius))
		multi.set_instance_transform(i, Transform3D(basis, position))
	var rocks := MultiMeshInstance3D.new()
	rocks.multimesh = multi
	rocks.material_override = mat(Color("#594857"))
	land.add_child(rocks)

func rebuild_structures() -> void:
	clear(structures)
	ferris_wheels.clear()
	carousels.clear()
	coasters.clear()
	floating.clear()
	var routes := Slides.routes(world)
	for b in world.data.buildings:
		if b.type == District.PATH:
			build_path(b)
		elif b.type in Slides.TYPES:
			build_slide(b, routes.get(b.id, {}))
		else:
			build_model(b)
	grow_flora()

func build_path(b: Dictionary) -> void:
	var cell := District.origin(b)
	var i := District.index(cell)
	var p := world.center(cell)
	var tile := mat(Color("#bba4bd"))
	var rim := mat(Color("#dfc3c4"))
	box(structures, p + Vector3.UP * 0.021, Vector3(0.57, 0.042, 0.57), tile)
	for side in range(4):
		var delta: Vector2i = District.SIDES[side]
		if not District.inside(cell + delta):
			continue
		var j := District.index(cell + delta)
		var other: Dictionary = world.occupied.get(j, {})
		if other.is_empty():
			continue
		var rise := world.elevation(j) - world.elevation(i)
		var step_dir := Vector3(delta.x, 0.0, delta.y)
		var connects: bool = other.type in [District.PATH, District.BRIDGE, District.GATE] or String(other.type).begins_with("park_")
		if not connects:
			continue
		if other.type == District.GATE and (side + int(other.rotation)) % 2:
			continue
		if other.type == District.BRIDGE and (side + int(other.rotation)) % 2:
			continue
		var size := Vector3(0.57, 0.042, 0.23) if delta.x == 0 else Vector3(0.23, 0.042, 0.57)
		if rise == 0 or (rise == -1 and other.type == District.PATH):
			box(structures, p + step_dir * 0.39 + Vector3.UP * 0.021, size, tile)
		elif rise == 1 and other.type == District.PATH:
			size = Vector3(0.56, 0.10, 0.077) if delta.x == 0 else Vector3(0.077, 0.10, 0.56)
			for step in range(6):
				var pos := p + step_dir * (0.082 + (step + 0.5) * 0.07)
				pos.y += step * 0.083 + 0.057
				box(structures, pos, size, rim)

func baked_available(b: Dictionary) -> bool:
	var old: Dictionary = startup.get(b.id, {})
	if not same_building(b, old):
		return false
	var origin := District.origin(b)
	if b.type not in ["pastel_house", "glass_hall", "pink_spire"]:
		return true
	# The Three.js mesh may omit walls or contain a group roof. Its surroundings
	# must still match the layout that was used to generate it.
	for z in range(maxi(0, origin.y - 2), mini(District.SIZE, origin.y + 3)):
		for x in range(maxi(0, origin.x - 2), mini(District.SIZE, origin.x + 3)):
			var i := District.index(Vector2i(x, z))
			var previous: Dictionary = original.occupied.get(i, {})
			var current: Dictionary = world.occupied.get(i, {})
			if (previous.get("type") in ["pastel_house", "glass_hall", "pink_spire"]
					or current.get("type") in ["pastel_house", "glass_hall", "pink_spire"]):
				if not same_building(previous, current) or world.elevation(i) != original.elevation(i):
					return false
	return true

func same_building(a: Dictionary, b: Dictionary) -> bool:
	return (not a.is_empty() and not b.is_empty() and a.type == b.type and a.id == b.id
		and int(a.level) == int(b.level) and int(a.seed) == int(b.seed) and int(a.rotation) == int(b.rotation)
		and District.origin(a) == District.origin(b) and a.get("storeys", []) == b.get("storeys", []))

func build_model(b: Dictionary) -> void:
	var root := Node3D.new()
	structures.add_child(root)
	root.position = world.center(District.origin(b), District.footprint(b))
	root.rotation.y = -int(b.rotation) * PI / 2.0
	var spec: Dictionary = District.REGISTRY.data.get(b.type, {})
	if spec.get("rule") == "water":
		root.position.y -= 0.22
	if b.type in ["floating_orb", "floating_rock"]:
		floating.append({"node": root, "base": root.position.y, "phase": float(int(b.seed) % 17)})
	if baked_available(b) and instantiate_model(root, b.id, int(b.seed)):
		return
	if spec.get("stackable", false) and b.get("storeys") is Array and not b.storeys.is_empty():
		for floor_index in range(int(b.level)):
			var storey: Variant = b.storeys[floor_index] if floor_index < b.storeys.size() else b.type
			var family: String = storey if storey in ["pastel_house", "glass_hall"] else b.type
			var layer := Node3D.new()
			layer.position.y = 0.5 * floor_index
			root.add_child(layer)
			instantiate_model(layer, model_key(family, 1, int(b.seed)), int(b.seed))
	elif not instantiate_model(root, model_key(b.type, int(b.level), int(b.seed)), int(b.seed)):
		box(root, Vector3.UP * 0.21, Vector3(0.62, 0.42, 0.62), mat(Color("#9078a3")))

func model_key(type: String, level: int, seed: int) -> String:
	var spec: Dictionary = District.REGISTRY.data.get(type, {})
	return "model_%s_%d_%d" % [type, mini(level, int(spec.get("maxLevel", 1))), posmod(seed, int(spec.get("variants", 1)))]

func instantiate_model(parent: Node3D, key: String, seed: int) -> bool:
	if not library.has(key):
		return false
	var model: Node3D = library[key].duplicate()
	parent.add_child(model)
	var rotor := model.get_node_or_null("Rotor") as Node3D
	if rotor:
		var pods: Array[Node3D] = []
		for i in range(10):
			pods.append(model.get_node_or_null("Gondola%d" % i))
		ferris_wheels.append({"rotor": rotor, "pods": pods, "seed": seed})
	var carousel := model.get_node_or_null("CarouselRotor") as Node3D
	if carousel:
		carousels.append(carousel)
	if model.has_node("CoasterCar0"):
		var cars: Array[Node3D] = []
		for i in range(3):
			cars.append(model.get_node("CoasterCar%d" % i))
		var curve := coaster_curve(seed)
		coasters.append({"cars": cars, "curve": curve, "distance": fposmod(seed * 0.13, curve.get_baked_length())})
	return true

func coaster_curve(seed: int) -> Curve3D:
	var points := [
		Vector3(-0.2, 0.35, 0.90), Vector3(-1.06, 0.37, 0.94), Vector3(-1.62, 0.58, 0.61),
		Vector3(-1.69, 0.95, -0.14), Vector3(-1.46, 1.53, -0.84), Vector3(-0.63, 2.26 + posmod(seed, 3) * 0.21, -1.02),
		Vector3(0.35, 1.37, -1.02), Vector3(1.04, 0.38, -0.92), Vector3(1.60, 0.53, -0.55),
		Vector3(1.69, 1.16, 0.01), Vector3(1.45, 0.96, 0.77), Vector3(0.77, 0.47, 0.94),
	]
	var curve := Curve3D.new()
	curve.bake_interval = 0.02
	for i in range(points.size() + 1):
		var j := i % points.size()
		var tangent: Vector3 = (points[(j + 1) % points.size()] - points[posmod(j - 1, points.size())]) / 6.0
		curve.add_point(points[j], -tangent, tangent)
	return curve

func _process(delta: float) -> void:
	elapsed += delta
	for wheel in ferris_wheels:
		var angle := elapsed * 0.16 + int(wheel.seed) % 16
		wheel.rotor.rotation.z = angle
		for i in range(10):
			var pod: Node3D = wheel.pods[i]
			if pod:
				var a := angle + i * TAU / 10.0
				pod.position = Vector3(cos(a) * 1.15, 1.57 + sin(a) * 1.15, 0.17)
				pod.rotation.z = cos(a) * 0.06
	for rotor in carousels:
		rotor.rotate_y(-delta * 0.37)
	for coaster in coasters:
		var line: Curve3D = coaster.curve
		var length := line.get_baked_length()
		var y := line.sample_baked(coaster.distance).y
		coaster.distance = fposmod(coaster.distance + delta * (0.50 + sqrt(maxf(2.6 - y, 0.0)) * 0.89), length)
		for i in range(coaster.cars.size()):
			var car: Node3D = coaster.cars[i]
			var offset := fposmod(coaster.distance - i * 0.295, length)
			var p := line.sample_baked(offset, true)
			var tangent := (line.sample_baked(fposmod(offset + 0.015, length), true) - p).normalized()
			car.transform = Transform3D(Basis.looking_at(tangent, Vector3.UP, true), p)
	for item in floating:
		item.node.position.y = item.base + sin(elapsed * 0.75 + item.phase) * 0.105

func grow_flora() -> void:
	if not world.data.get("autoFlora") is Array:
		return
	var instances := {"pine": [], "reed": []}
	for f in world.data.autoFlora:
		if not f is Dictionary or not District.is_integer(f.get("gridX")) or not District.is_integer(f.get("gridZ")):
			continue
		if f.gridX < 0 or f.gridX >= District.SIZE or f.gridZ < 0 or f.gridZ >= District.SIZE:
			continue
		var cell := District.origin(f)
		var i := District.index(cell)
		if world.occupied.has(i) or world.data.waterMask[i] > 0:
			continue
		var p := world.center(cell)
		for key in ["offsetX", "offsetZ", "scale"]:
			if not (f.get(key) is float or f.get(key) is int):
				f[key] = 0.0 if key != "scale" else 1.0
		p += Vector3(clampf(f.offsetX, -0.5, 0.5), 0.0, clampf(f.offsetZ, -0.5, 0.5))
		var kind: String = "reed" if f.get("kind") == "reed" else "pine"
		var height := clampf(float(f.scale), 0.25, 2.0) * (0.35 if kind == "reed" else 0.87)
		var width := height * (0.15 if kind == "reed" else 0.22)
		var basis := Basis.from_scale(Vector3(width, height, width))
		instances[kind].append(Transform3D(basis, p + Vector3.UP * height * 0.5))
	for kind in instances:
		if instances[kind].is_empty():
			continue
		var plant := CylinderMesh.new()
		plant.height = 1.0
		plant.bottom_radius = 1.0
		plant.top_radius = 0.06
		plant.radial_segments = 5
		var group := MultiMesh.new()
		group.transform_format = MultiMesh.TRANSFORM_3D
		group.mesh = plant
		group.instance_count = instances[kind].size()
		for i in range(group.instance_count):
			group.set_instance_transform(i, instances[kind][i])
		var node := MultiMeshInstance3D.new()
		node.multimesh = group
		node.material_override = mat(Color("#465445") if kind == "pine" else Color("#a8a16b"))
		structures.add_child(node)

func direction(side: Vector2i) -> Vector3:
	return Vector3(side.x, 0.0, side.y)

func port_point(center: Vector3, port: Dictionary, distance: float, y: float) -> Vector3:
	var p := center + direction(port.direction) * distance
	p.y = y
	return p

func build_slide(b: Dictionary, route: Dictionary) -> void:
	var center := world.center(Slides.inlet(b))
	var ground := world.center(District.origin(b), District.footprint(b))
	var color: Color = route.get("color", Slides.COLORS[posmod(int(b.seed), Slides.COLORS.size())])
	var height: float = route.get("height", center.y + (1.52 if b.type == Slides.TOWER else 0.38))
	var entry: Dictionary = route.get("entry", {})
	var exit: Dictionary = route.get("exit", {})
	var flowing: bool = route.get("flowing", false)
	var forward: Vector2i = District.SIDES[(2 + int(b.rotation)) % 4]
	if b.type == Slides.TOWER:
		var rise := height - ground.y
		cylinder(structures, ground + Vector3.UP * rise / 2.0, 0.12, rise, mat(Color("#44466e")), 0.72)
		cylinder(structures, ground + Vector3.UP * (rise - 0.035), 0.27, 0.07, mat(Color("#f7d8ac")))
		cylinder(structures, ground + Vector3.UP * (rise + 0.33), 0.27, 0.09, mat(color), 0.7)
		for x in [-0.2, 0.2]:
			for z in [-0.2, 0.2]:
				box(structures, ground + Vector3(x, rise + 0.16, z), Vector3(0.026, 0.32, 0.026), lamps)
		for step in range(floori(rise / 0.16)):
			box(structures, ground + Vector3(0, 0.14 + step * 0.16, -0.18), Vector3(0.19, 0.025, 0.08), mat(Color("#f7d8ac")))
		if exit.is_empty():
			exit = {"direction": forward, "height": height - 0.07, "grade": 0.16}
		var a := port_point(center, exit, 0.08, height)
		var d := port_point(center, exit, 0.5, exit.height)
		flume(a, a.lerp(d, 0.34), d - direction(exit.direction) * 0.11, d, color, false, flowing)
		return
	if Slides.pool(b.type):
		var radius := 0.44 if b.type == Slides.POOL else 0.91
		cylinder(structures, ground + Vector3.UP * 0.075, radius, 0.15, mat(Color("#d1b3c9")))
		cylinder(structures, ground + Vector3.UP * 0.151, radius * 0.88, 0.007, water)
		if not entry.is_empty():
			var a := port_point(center, entry, 0.5, entry.height)
			var d := ground + Vector3.UP * 0.16
			flume(a, a - direction(entry.direction) * 0.15, d.lerp(a, 0.27), d, color, false, flowing)
		return
	var has_entry := not entry.is_empty()
	var has_exit := not exit.is_empty()
	if not has_entry:
		entry = {"direction": -Vector2i(exit.get("direction", forward)), "height": height + 0.08, "grade": 0.16}
	if not has_exit:
		exit = {"direction": -Vector2i(entry.direction), "height": height - 0.08, "grade": 0.16}
	var a := port_point(center, entry, 0.5 if has_entry else 0.42, entry.height)
	var d := port_point(center, exit, 0.5 if has_exit else 0.42, exit.height)
	var h1 := port_point(center, entry, 0.224, maxf(exit.height, entry.height - entry.grade * 0.276))
	var h2 := port_point(center, exit, 0.224, minf(entry.height, exit.height + exit.grade * 0.276))
	flume(a, h1, h2, d, color, b.type == Slides.TUBE, flowing)
	var stand := a.bezier_interpolate(h1, h2, d, 0.5)
	var rise := stand.y - ground.y
	if rise > 0.16:
		stand.y = ground.y + rise * 0.5
		cylinder(structures, stand, 0.041, rise, mat(Color("#4b496a")), 0.7)

func flume(a: Vector3, b: Vector3, c: Vector3, d: Vector3, color: Color, closed: bool, flowing: bool) -> void:
	var trough := surface()
	var cover := surface()
	var flow := surface()
	for i in range(16):
		var t0 := i / 16.0
		var t1 := (i + 1) / 16.0
		band(trough, a, b, c, d, t0, t1, 1.27, false, 0.0)
		if closed:
			band(cover, a, b, c, d, t0, t1, PI / 2.0, true, 0.074)
		if flowing:
			band(flow, a, b, c, d, t0, t1, 0.68, false, 0.012)
	finish(trough, structures, mat(color))
	if closed:
		finish(cover, structures, glass)
	if flowing:
		finish(flow, structures, water)

func band(geometry: SurfaceTool, a: Vector3, b: Vector3, c: Vector3, d: Vector3,
		t0: float, t1: float, arc: float, cover: bool, lift: float) -> void:
	var points := PackedVector3Array()
	for t: float in [t0, t1]:
		var p := a.bezier_interpolate(b, c, d, t)
		var tangent := a.bezier_derivative(b, c, d, t)
		var normal := Vector3(tangent.z, 0, -tangent.x).normalized()
		for j in range(9):
			var angle := (j / 4.0 - 1.0) * arc
			var x := sin(angle) * (0.122 if cover else 0.128)
			var y := (cos(angle) * 0.117 if cover else (1.0 - cos(angle)) * 0.107) + lift
			points.append(p + normal * x + Vector3.UP * y)
	for j in range(8):
		var u0 := j / 8.0
		var u1 := (j + 1) / 8.0
		var uv := PackedVector2Array([Vector2(u0, t0), Vector2(u1, t0), Vector2(u1, t1), Vector2(u0, t1)])
		quad(geometry, points[j], points[j + 1], points[j + 10], points[j + 9], Vector3.ZERO, uv)
