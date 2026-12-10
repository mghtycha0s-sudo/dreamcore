extends RefCounted

const District = preload("res://scripts/district.gd")
const RELIEF = preload("res://data/relief.json")
const SEGMENTS := 104
const STRIDE := SEGMENTS + 1
const HALF := 26.0
const BOTTOM := -4.2
const FILTER := [0.22, 0.56, 0.22]

var heights := PackedFloat32Array()

static func natural_stream(x: float, z: float) -> bool:
	var center := 1.5 + 4.6 * sin(z * 0.12 + 0.2) + 1.3 * sin(z * 0.29 - 0.4)
	var width := 1.35 + 0.3 * sin(z * 0.21 + 1.0)
	return absf(x - center) <= width

func shape(world: District) -> void:
	var wet := PackedFloat32Array()
	var blurred := PackedFloat32Array()
	wet.resize(SEGMENTS * SEGMENTS)
	blurred.resize(SEGMENTS * SEGMENTS)
	heights.resize(STRIDE * STRIDE)
	for z in range(SEGMENTS):
		for x in range(SEGMENTS):
			var wx := x * 0.5 - HALF + 0.25
			var wz := z * 0.5 - HALF + 0.25
			var cell := Vector2i(floori(wx + 20), floori(wz + 20))
			var covered := natural_stream(wx, wz)
			if District.inside(cell):
				var i := District.index(cell)
				covered = world.elevation(i) == 0 and world.data.waterMask[i] > 0
			wet[z * SEGMENTS + x] = float(covered)
	for z in range(SEGMENTS):
		for x in range(SEGMENTS):
			var v := 0.0
			for dz in range(3):
				for dx in range(3):
					var i := clampi(z + dz - 1, 0, SEGMENTS - 1) * SEGMENTS + clampi(x + dx - 1, 0, SEGMENTS - 1)
					v += wet[i] * FILTER[dx] * FILTER[dz]
			blurred[z * SEGMENTS + x] = v
	for z in range(STRIDE):
		for x in range(STRIDE):
			var pos := vertex(x, z)
			var l := maxi(0, x - 1)
			var r := mini(x, SEGMENTS - 1)
			var top := maxi(0, z - 1) * SEGMENTS
			var below := mini(z, SEGMENTS - 1) * SEGMENTS
			var water := 0.25 * (blurred[top + l] + blurred[top + r] + blurred[below + l] + blurred[below + r])
			var relief: float = RELIEF.data[z * STRIDE + x] * 0.001
			var rim := smoothstep(18.9, 21.3, maxf(absf(pos.x), absf(pos.z)))
			var dry := 0.22 + relief * lerpf(0.06, 1.0, rim)
			heights[z * STRIDE + x] = dry * (1.0 - smoothstep(0.10, 0.50, water)) - 0.55 * smoothstep(0.50, 0.85, water)

func vertex(x: int, z: int) -> Vector3:
	return Vector3(x * 0.5 - HALF, heights[z * STRIDE + x], z * 0.5 - HALF)

func surface() -> ArrayMesh:
	var mesh := SurfaceTool.new()
	mesh.begin(Mesh.PRIMITIVE_TRIANGLES)
	for z in range(STRIDE):
		for x in range(STRIDE):
			var across := vertex(mini(x + 1, SEGMENTS), z) - vertex(maxi(0, x - 1), z)
			var along := vertex(x, mini(z + 1, SEGMENTS)) - vertex(x, maxi(0, z - 1))
			mesh.set_normal(along.cross(across).normalized())
			mesh.add_vertex(vertex(x, z))
	for z in range(SEGMENTS):
		for x in range(SEGMENTS):
			var a := z * STRIDE + x
			for i in [a, a + 1, a + STRIDE, a + 1, a + STRIDE + 1, a + STRIDE]:
				mesh.add_index(i)
	return mesh.commit()
