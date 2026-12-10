shader_type spatial;
render_mode cull_disabled, depth_prepass_alpha;

uniform float night = 0.0;

void fragment() {
	float rib = pow(0.5 + 0.5 * cos(UV.x * 144.0), 8.0);
	float grazing = pow(1.0 - abs(dot(NORMAL, VIEW)), 2.5);
	float sheen = 0.5 + 0.5 * sin(UV.y * 8.0 + 6.0 * grazing - TIME * 0.36 + 0.28 * rib);
	vec3 teal = mix(vec3(0.18, 0.52, 0.45), vec3(0.27, 0.16, 0.42), night);
	ALBEDO = teal + vec3(0.19, 0.23, 0.24) * (rib + grazing);
	EMISSION = teal * (0.12 + sheen * 0.12) + vec3(0.25, 0.13, 0.38) * night * 0.55;
	ROUGHNESS = 0.23;
	ALPHA = clamp(0.33 + 0.25 * rib + 0.31 * grazing, 0.0, 0.92);
}
