extends RefCounted

const SIZE := 40
const AREA := SIZE * SIZE
const SIDES := [Vector2i.UP, Vector2i.RIGHT, Vector2i.DOWN, Vector2i.LEFT]
const PATH := "dream_path"
const GATE := "park_gate"
const BRIDGE := "dream_bridge"
const REGISTRY = preload("res://data/registry.json")

var data: Dictionary
var occupied: Dictionary
var history: Array[Dictionary] = []
var future: Array[Dictionary] = []

static func read(path: String) -> Variant:
	if not FileAccess.file_exists(path):
		return null
	return JSON.parse_string(FileAccess.get_file_as_string(path))

static func is_integer(value: Variant) -> bool:
	return (value is int or value is float) and is_finite(float(value)) and float(value) == floorf(float(value))

static func inside(cell: Vector2i) -> bool:
	return cell.x >= 0 and cell.x < SIZE and cell.y >= 0 and cell.y < SIZE

static func index(cell: Vector2i) -> int:
	return cell.y * SIZE + cell.x

static func cell_at(i: int) -> Vector2i:
	@warning_ignore("integer_division")
	return Vector2i(i % SIZE, i / SIZE)

static func origin(building: Dictionary) -> Vector2i:
	return Vector2i(int(building.gridX), int(building.gridZ))

static func footprint(building: Dictionary) -> Vector2i:
	var spec: Dictionary = REGISTRY.data.get(building.type, {"w": 1, "d": 1})
	var size := Vector2i(int(spec.w), int(spec.d))
	return Vector2i(size.y, size.x) if int(building.rotation) % 2 else size

static func mask_is_valid(mask: Variant, max_value: int) -> bool:
	if not mask is Array or mask.size() != AREA:
		return false
	for value in mask:
		if not is_integer(value) or value < 0 or value > max_value:
			return false
	return true

func load_data(raw: Variant) -> String:
	if not raw is Dictionary or not mask_is_valid(raw.get("waterMask"), 2) or not raw.get("buildings") is Array:
		return "Ungültiger Spielstand. Erwartet werden ein 40×40-Wasserraster und eine Bauliste."
	var candidate: Dictionary = raw.duplicate(true)
	if not candidate.has("levelMask"):
		var flat := []
		flat.resize(AREA)
		flat.fill(0)
		candidate.levelMask = flat
	if not mask_is_valid(candidate.levelMask, 3):
		return "Das Terrassenraster ist ungültig."
	var ids := {}
	var used := {}
	for b in candidate.buildings:
		if not b is Dictionary or not b.get("id") is String or b.id.is_empty() or ids.has(b.id) or not b.get("type") is String:
			return "Die Bauliste enthält einen ungültigen oder doppelten Eintrag."
		if not is_integer(b.get("gridX")) or not is_integer(b.get("gridZ")):
			return "Eine Gebäudeposition ist ungültig."
		if b.gridX < 0 or b.gridX >= SIZE or b.gridZ < 0 or b.gridZ >= SIZE:
			return "Ein Gebäude liegt außerhalb des Rasters."
		b.rotation = posmod(int(b.get("rotation", 0)), 4) if is_integer(b.get("rotation")) else 0
		b.level = clampi(int(b.get("level", 1)), 1, 4) if is_integer(b.get("level")) else 1
		b.seed = int(b.get("seed", 12345)) if is_integer(b.get("seed")) else 12345
		ids[b.id] = true
		var area := Rect2i(origin(b), footprint(b))
		if not inside(area.position) or not inside(area.end - Vector2i.ONE):
			return "Ein Gebäude liegt außerhalb des Rasters."
		for z in range(area.position.y, area.end.y):
			for x in range(area.position.x, area.end.x):
				var i := index(Vector2i(x, z))
				if used.has(i):
					return "Zwei Gebäude belegen dieselbe Kachel."
				used[i] = true
	var atmosphere: Variant = candidate.get("atmosphere")
	if not atmosphere is Dictionary:
		atmosphere = {}
	for key in ["timeOfDay", "windStrength"]:
		var value: Variant = atmosphere.get(key)
		atmosphere[key] = clampf(float(value), 0.0, 1.0) if (value is float or value is int) and is_finite(float(value)) else 0.5
	candidate.atmosphere = atmosphere
	data = candidate
	history.clear()
	future.clear()
	reindex()
	return ""

func elevation(i: int) -> int:
	return int(data.levelMask[i])

func top(i: int) -> float:
	return 0.22 + 0.5 * elevation(i)

func center(cell: Vector2i, size := Vector2i.ONE) -> Vector3:
	return Vector3(cell.x - SIZE / 2.0 + size.x / 2.0, top(index(cell)), cell.y - SIZE / 2.0 + size.y / 2.0)

func reindex() -> void:
	occupied.clear()
	for b in data.buildings:
		for cell in tiles(b):
			occupied[index(cell)] = b

static func tiles(b: Dictionary) -> Array[Vector2i]:
	var result: Array[Vector2i] = []
	var area := Rect2i(origin(b), footprint(b))
	for z in range(area.position.y, area.end.y):
		for x in range(area.position.x, area.end.x):
			result.append(Vector2i(x, z))
	return result

func snapshot() -> Dictionary:
	return {"waterMask": data.waterMask.duplicate(), "levelMask": data.levelMask.duplicate(),
		"buildings": data.buildings.duplicate(true)}

func remember(before: Dictionary) -> void:
	history.append(before)
	if history.size() > 40:
		history.pop_front()
	future.clear()

func undo(redo := false) -> bool:
	var from := future if redo else history
	var to := history if redo else future
	if from.is_empty():
		return false
	to.append(snapshot())
	data.merge(from.pop_back(), true)
	reindex()
	return true

func restore_under_gate(b: Dictionary) -> void:
	if b.type != GATE or not b.get("coveredPaths") is Array:
		return
	var area := Rect2i(origin(b), footprint(b))
	for path in b.coveredPaths:
		if path is Dictionary and path.get("type") == PATH and path.get("id") is String and is_integer(path.get("gridX")) and is_integer(path.get("gridZ")):
			if area.has_point(origin(path)) and not data.buildings.any(func(item: Dictionary) -> bool: return item.id == path.id):
				data.buildings.append(path)

func placement_error(b: Dictionary, ignore_id := "") -> String:
	var spec: Dictionary = REGISTRY.data.get(b.type, {})
	if spec.is_empty():
		return "Unbekanntes Bauwerk"
	var first := origin(b)
	if not inside(first):
		return "Außerhalb des Baurasters"
	var shore := false
	for cell in tiles(b):
		if not inside(cell):
			return "Außerhalb des Baurasters"
		var i := index(cell)
		var existing: Dictionary = occupied.get(i, {})
		if not existing.is_empty() and existing.id != ignore_id and not (b.type == GATE and existing.type == PATH):
			return "Bereits bebaut"
		if elevation(i) != elevation(index(first)):
			return "Benötigt eine durchgehende Terrassenebene"
		var wet: bool = data.waterMask[i] > 0
		match spec.rule:
			"land", "shore":
				if wet:
					return "Benötigt trockenes Land"
			"water":
				if not wet:
					return "Muss auf Wasser stehen"
		if spec.rule == "shore":
			for side: Vector2i in SIDES:
				if inside(cell + side) and data.waterMask[index(cell + side)] > 0:
					shore = true
	if spec.rule == "shore" and not shore:
		return "Muss ans Wasser angrenzen"
	return ""

func place(b: Dictionary) -> void:
	if b.type == GATE:
		b.coveredPaths = []
		for cell in tiles(b):
			var other: Dictionary = occupied.get(index(cell), {})
			if other.get("type") == PATH:
				b.coveredPaths.append(other)
				data.buildings.erase(other)
	data.buildings.append(b)
	reindex()

func next_id(cell: Vector2i) -> String:
	var base := "godot_%d_%d" % [cell.x, cell.y]
	var id := base
	while data.buildings.any(func(b: Dictionary) -> bool: return b.id == id):
		id += "_"
	return id
