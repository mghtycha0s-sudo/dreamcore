extends RefCounted

const District = preload("res://scripts/district.gd")
const TOWER := "park_slide_tower"
const OPEN := "park_slide_channel"
const TUBE := "park_slide_tube"
const POOL := "park_slide_pool"
const LARGE_POOL := "park_slide_large_pool"
const TYPES := [TOWER, OPEN, TUBE, POOL, LARGE_POOL]
const COLORS := [Color("#e75d50"), Color("#e981b9"), Color("#ffa43e")]

static func track(type: String) -> bool:
	return type == OPEN or type == TUBE

static func pool(type: String) -> bool:
	return type == POOL or type == LARGE_POOL

static func inlet(b: Dictionary) -> Vector2i:
	var origin := District.origin(b)
	if b.type != LARGE_POOL:
		return origin
	var rotation := int(b.rotation)
	return origin + Vector2i(int(rotation in [1, 2]), int(rotation in [2, 3]))

static func neighbors(b: Dictionary, by_cell: Dictionary) -> Array[Dictionary]:
	var result: Array[Dictionary] = []
	for side in range(4):
		if b.type == LARGE_POOL and int(b.rotation) != side:
			continue
		var next: Dictionary = by_cell.get(inlet(b) + District.SIDES[side], {})
		if not next.is_empty() and (next.type != LARGE_POOL or int(next.rotation) == (side + 2) % 4):
			result.append(next)
	return result

static func indexed(buildings: Array) -> Dictionary:
	var by_cell := {}
	for b in buildings:
		if b.type in TYPES:
			by_cell[inlet(b)] = b
	return by_cell

static func component(b: Dictionary, by_cell: Dictionary) -> Array[Dictionary]:
	var seen := {b.id: true}
	var result: Array[Dictionary] = [b]
	var cursor := 0
	while cursor < result.size():
		for next in neighbors(result[cursor], by_cell):
			if not seen.has(next.id):
				seen[next.id] = true
				result.append(next)
		cursor += 1
	return result

static func problem(b: Dictionary, buildings: Array) -> String:
	var by_cell := indexed(buildings)
	by_cell[inlet(b)] = b
	var group := component(b, by_cell)
	var edges := 0
	var towers := 0
	var pools := 0
	for tile in group:
		var degree := neighbors(tile, by_cell).size()
		if degree > (2 if track(tile.type) else 1):
			return "Hier würde sich die Rutsche verzweigen"
		edges += degree
		towers += int(tile.type == TOWER)
		pools += int(pool(tile.type))
	if towers > 1 or pools > 1:
		return "Eine Rutsche hat genau einen Turm und einen Auslauf"
	return "Eine Rutsche braucht ein Ende" if edges >= group.size() * 2 else ""

static func routes(world: District) -> Dictionary:
	var result := {}
	var seen := {}
	var by_cell := indexed(world.data.buildings)
	for tile: Dictionary in by_cell.values():
		if seen.has(tile.id):
			continue
		var group := component(tile, by_cell)
		var tower := {}
		var first := {}
		for b in group:
			seen[b.id] = true
			if b.type == TOWER:
				tower = b
			elif track(b.type) and neighbors(b, by_cell).size() <= 1:
				if first.is_empty() or District.index(inlet(b)) < District.index(inlet(first)):
					first = b
		if not tower.is_empty():
			first = tower
		if first.is_empty():
			continue
		var order: Array[Dictionary] = [first]
		while order.size() < group.size():
			var next := {}
			for b in neighbors(order[-1], by_cell):
				if not order.has(b):
					next = b
					break
			if next.is_empty():
				break
			order.append(next)
		if order.size() != group.size():
			continue
		var flowing: bool = first.type == TOWER and pool(order[-1].type)
		var heights := PackedFloat32Array()
		var bases := PackedFloat32Array()
		heights.resize(order.size())
		for b in order:
			bases.append(world.top(District.index(District.origin(b))))
		var span := maxi(1, order.size() - 1)
		var drop := minf(0.13, 1.35 / span)
		heights[-1] = bases[-1] + (0.145 if pool(order[-1].type) else 0.27)
		for i in range(order.size() - 2, -1, -1):
			heights[i] = maxf(bases[i] + 0.22, heights[i + 1] + drop)
		var extra := maxf(0.0, bases[0] + 1.52 - heights[0]) if first.type == TOWER else 0.0
		for i in range(order.size()):
			heights[i] += extra * (1.0 - float(i) / span)
		for i in range(order.size()):
			var b := order[i]
			var route := {"height": heights[i], "flowing": flowing, "color": COLORS[posmod(int(first.seed), COLORS.size())]}
			if i > 0:
				route.entry = port(b, order[i - 1], heights, bases, i - 1)
			if i < order.size() - 1:
				route.exit = port(b, order[i + 1], heights, bases, i)
			result[b.id] = route
	return result

static func port(b: Dictionary, other: Dictionary, heights: PackedFloat32Array, bases: PackedFloat32Array, i: int) -> Dictionary:
	var height := maxf((heights[i] + heights[i + 1]) / 2.0, maxf(bases[i], bases[i + 1]) + 0.09)
	var grade := clampf(minf(2.0 * (heights[i] - height), 2.0 * (height - heights[i + 1])), 0.0, 1.05)
	return {"direction": inlet(other) - inlet(b), "height": height, "grade": grade}
