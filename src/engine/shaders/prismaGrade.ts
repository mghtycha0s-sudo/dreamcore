// The same palette follows the daylight both in the wide bloom and on fine edges.
export const PRISMA_UNIFORMS = /* glsl */ `
  uniform float uPrisma;
  uniform float uPrismaPhase;
  uniform vec3 uPrismaShade;
  uniform vec3 uPrismaPearl;
  uniform vec3 uPrismaLight;
`;

/** Linear HDR, after the regular colour grade and before the film shoulder / ACES. */
export const PRISMA_GRADE = /* glsl */ `
  ${PRISMA_UNIFORMS}
  const vec3 PRISMA_Y = vec3(0.2126, 0.7152, 0.0722);

  // Compress only the edge detector's range, so a hot sun and a dim window
  // both produce a narrow fringe without tinting their entire interiors.
  float prismaSignal(vec3 c) {
    float y = max(dot(c, PRISMA_Y), 0.0);
    return y / (0.24 + y);
  }

  vec3 prismaGrade(vec3 inputColor, vec3 source, vec2 uv) {
    vec3 c = max(inputColor, 0.0);
    float y = dot(c, PRISMA_Y);
    float peak = max(c.r, max(c.g, c.b));
    float value = prismaSignal(c);
    float core = smoothstep(0.72, 2.25, peak);

    // Open up the existing pastels. A curved channel response rather than a
    // linear saturation boost keeps dark greens and deep blue water in gamut.
    vec3 ratio = c / max(peak, 0.0001);
    vec3 vivid = c * (0.22 + 0.78 * ratio);
    vivid *= min(1.7, y / max(dot(vivid, PRISMA_Y), 0.0001));
    float hue = sin(uPrismaPhase + 5.2 * value + dot(ratio, vec3(1.9, -1.3, 0.7)));
    vivid = max(vec3(0.0), vivid + (vivid.gbr - vivid.brg) * (0.19 * hue));

    // Shadow ink, opalescent midtones and the warm side of reflected light.
    float opal = 0.5 + 0.5 * sin(uPrismaPhase + 7.5 * value + 1.8 * (ratio.b - ratio.r));
    vec3 pearl = mix(uPrismaPearl, uPrismaLight, opal);
    vec3 tint = mix(uPrismaShade, pearl, smoothstep(0.14, 0.65, value));
    vivid *= 0.84 + 0.46 * tint;
    vivid += tint * value * (0.065 + 0.095 * (1.0 - value));

    // Four taps on the original scene. Colour follows the edge normal and
    // brightness, not the position of a pixel on the screen.
    vec2 d = uTexel * clamp(0.0025 / uTexel.y, 1.6, 5.0);
    float l = prismaSignal(texture2D(tDiffuse, uv - vec2(d.x, 0.0)).rgb);
    float r = prismaSignal(texture2D(tDiffuse, uv + vec2(d.x, 0.0)).rgb);
    float b = prismaSignal(texture2D(tDiffuse, uv - vec2(0.0, d.y)).rgb);
    float t = prismaSignal(texture2D(tDiffuse, uv + vec2(0.0, d.y)).rgb);
    vec2 slope = vec2(r - l, t - b);
    float center = prismaSignal(source);
    float border = 0.25 * (l + r + b + t) - center;
    float edge = smoothstep(0.065, 0.49, length(slope) + abs(border));
    float phase = uPrismaPhase + 8.0 * center + dot(slope, vec2(4.0, -3.0)) + 6.0 * border;
    vec3 spectrum = 0.52 + 0.48 * cos(phase + vec3(0.0, 2.0944, 4.1888));
    vec3 rim = mix(spectrum * spectrum, pearl, 0.25);
    vivid += rim * edge * (0.13 + 0.34 * max(border, 0.0));

    // Preserve the actual lamp / solar disc. Do not disturb the emitter alpha.
    return mix(inputColor, vivid, uPrisma * (1.0 - core));
  }
`;
