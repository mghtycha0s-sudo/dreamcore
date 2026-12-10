shader_type spatial;
render_mode cull_disabled;

varying vec3 world_pos;
varying vec3 local_normal;

void vertex() {
	world_pos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	local_normal = NORMAL;
}

float noise_at(vec2 p) {
	return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

void fragment() {
	float grains = noise_at(floor(world_pos.xz * 37.0 + world_pos.y * 19.0));
	float moss = 0.48 + 0.23 * sin(world_pos.x * 0.73 + sin(world_pos.z * 0.7))
		+ 0.16 * sin(world_pos.z * 1.73 - world_pos.x * 0.9) + 0.10 * grains;
	float tuft = step(0.974, grains);
	vec3 grass = mix(vec3(0.055, 0.13, 0.058), vec3(0.23, 0.31, 0.092), moss);
	grass = mix(grass, vec3(0.52, 0.39, 0.20), tuft * 0.53);
	float strata = 0.5 + 0.5 * sin(world_pos.y * 11.0 + sin(world_pos.x * 0.6 + world_pos.z * 0.38) + grains * 0.42);
	vec3 stone = mix(vec3(0.105, 0.071, 0.105), vec3(0.39, 0.22, 0.15), strata * 0.62 + 0.16);
	ALBEDO = mix(stone, grass, smoothstep(0.38, 0.9, local_normal.y)) * (0.86 + grains * 0.22);
	ROUGHNESS = 0.95;
}
