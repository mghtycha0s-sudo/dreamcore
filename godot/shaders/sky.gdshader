shader_type sky;

uniform vec4 upper : source_color = vec4(0.25, 0.20, 0.52, 1.0);
uniform vec4 lower : source_color = vec4(0.88, 0.62, 0.74, 1.0);
uniform float stars = 0.0;

void sky() {
	float t = clamp(EYEDIR.y * 0.7 + 0.52, 0.0, 1.0);
	vec2 p = SKY_COORDS * vec2(370.0, 210.0);
	float seed = fract(sin(dot(floor(p), vec2(83.31, 123.27))) * 43758.5453);
	float point = (1.0 - smoothstep(0.02, 0.14, length(fract(p) - 0.5))) * step(0.981, seed);
	float mist = 0.04 * sin(EYEDIR.z * 9.0 + EYEDIR.y * 15.0) * sin(EYEDIR.x * 6.0 + 0.4);
	COLOR = mix(lower.rgb, upper.rgb, t) + mist + stars * point * vec3(0.46, 0.54, 0.71);
}
