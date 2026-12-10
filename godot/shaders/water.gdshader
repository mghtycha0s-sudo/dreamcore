shader_type spatial;
render_mode cull_disabled, specular_schlick_ggx;

uniform vec4 reflection_top : source_color = vec4(0.37, 0.29, 0.65, 1.0);
uniform vec4 reflection_horizon : source_color = vec4(0.84, 0.67, 0.85, 1.0);
uniform bool falling = false;
uniform float drift = 0.4;
varying vec3 world_pos;

void vertex() {
	world_pos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}

void fragment() {
	float phase = TIME * (0.38 + drift);
	vec2 p = world_pos.xz * 3.8;
	float wave = sin(p.x + sin(p.y * 0.8 - phase) - phase) + sin(p.y * 1.1 + phase * 1.3);
	float rim = pow(1.0 - clamp(abs(dot(NORMAL, VIEW)), 0.0, 1.0), 2.0);
	vec3 reflected = mix(reflection_top.rgb, reflection_horizon.rgb, clamp(0.28 + 0.025 * wave + rim * 0.31, 0.0, 1.0));
	vec3 water = mix(vec3(0.18, 0.33, 0.41), reflected, 0.58);
	float sheen = pow(max(0.0, 0.5 + 0.5 * sin(wave * 1.6 + p.x * 0.4)), 8.0) * 0.13;
	if (falling) {
		sheen = pow(0.5 + 0.5 * sin((p.x + p.y) * 7.0 + sin(world_pos.y * 12.0 + TIME * 11.0)), 4.0);
	}
	ALBEDO = water * 0.40;
	EMISSION = water * (0.32 + sheen * 0.55);
	ROUGHNESS = 0.24;
	METALLIC = 0.19;
}
