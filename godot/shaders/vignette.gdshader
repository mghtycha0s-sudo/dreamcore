shader_type canvas_item;

void fragment() {
	float edge = smoothstep(0.27, 0.77, length(UV - vec2(0.5)));
	COLOR = vec4(0.037, 0.018, 0.096, edge * 0.34);
}
