// Material-space ornament. All distances below are in units of one rosette
// radius, including the pixel footprint used to filter its finer copies.
export const PRISMA_KALEIDOSCOPE = /* glsl */ `
  uniform float uPrismaPattern;
  uniform vec3 uPrismaShade;

  // Reflect into a 22.5 degree sector without polar coordinates or a branch cut.
  vec2 prismaFold(vec2 p) {
    p = abs(p);
    vec2 q = vec2(max(p.x, p.y), min(p.x, p.y));
    const vec2 mirror = vec2(-0.38268343, 0.92387953);
    return q - 2.0 * max(0.0, dot(q, mirror)) * mirror;
  }

  float prismaFilament(float distanceToLine, float width, float pixel) {
    return (1.0 - smoothstep(max(0.0, width - pixel), width + pixel, abs(distanceToLine)))
      * min(1.0, 1.6 * width / pixel);
  }

  void prismaKaleidoscope(vec3 rest, vec3 albedo, inout vec3 diffuseLight, inout vec3 specularLight) {
    // Project on the original wall or roof plane. Measure *before* wrapping the
    // cells so a repeat boundary never looks like a distant, blurry surface.
    vec3 dx = dFdx(rest), dy = dFdy(rest);
    vec3 face = abs(cross(dx, dy));
    float side = max(face.x, face.z);
    bool roof = face.y > side;
    float pixel = max(0.001, max(length(dx), length(dy)) * (roof ? 1.85 : 3.2));
    float visible = 1.0 - smoothstep(0.032, 0.115, pixel);
    if (visible <= 0.0) return;

    // The sum of the two axes wraps continuously around a street corner.
    // Let a caustic travel over the plaster and reveal only parts of the pattern.
    vec2 grid = roof ? rest.xz * 0.92 : vec2(rest.x + rest.z, rest.y) * 1.46;
    float t = uPrismaPhase;
    float tide = sin(t + dot(rest, vec3(1.73, 1.23, -1.42)));
    float ripple = sin(dot(rest, vec3(3.1, -3.9, 2.2)) + 1.45 * tide - 1.2 * t);
    float veil = sin(dot(rest, vec3(-4.3, 5.2, 3.3)) + 1.8 * ripple + t);
    visible *= 0.08 + 0.92 * smoothstep(-0.66, 0.8, veil + 0.46 * ripple);
    grid += vec2(0.087 * ripple, 0.13 * tide);
    vec2 p = 2.0 * fract(grid) - 1.0;
    // Undo the local twist at mirror boundaries so adjacent petals connect.
    float turn = (0.44 * tide + 0.20 * ripple) * (1.0 - smoothstep(0.35, 1.0, max(abs(p.x), abs(p.y))));
    p *= 0.75 + 0.13 * ripple;
    float c = cos(turn), s = sin(turn);
    vec2 q = mat2(c, s, -s, c) * p;

    // A warm solar disc is slowly eclipsed by a cool moon. Keep its silhouette
    // intact while the outer petals open, fold and reveal a smaller rosette.
    float r = length(p);
    float sun = 1.0 - smoothstep(0.155 - pixel, 0.155 + pixel, r);
    float moon = length(q - vec2(0.18 + 0.122 * tide, 0.036));
    float crescent = sun * smoothstep(0.143 - pixel, 0.143 + pixel, moon);
    float gold = prismaFilament(r - 0.213, 0.016, pixel) + 0.84 * crescent;
    float pearl = 0.0;
    float glass = 0.0;
    float weight = 1.0;
    float footprint = pixel;
    for (int i = 0; i < 3; i++) {
      q = prismaFold(q);
      float lens = length(vec2(q.x - 0.54, q.y + 0.17 + 0.058 * tide)) - 0.405;
      float orbit = length(q - vec2(0.61, 0.0)) - 0.231;
      float layer = weight * (1.0 - smoothstep(0.045, 0.15, footprint));
      pearl += layer * prismaFilament(lens, 0.027, footprint);
      gold += layer * prismaFilament(orbit, 0.015, footprint);
      glass += layer * (1.0 - smoothstep(-footprint, footprint, lens));

      // Re-centre each mirror on its own petal and repeat the same construction.
      footprint *= 4.0;
      if (footprint >= 0.15) break;
      q = (q - vec2(0.61, 0.0)) * 4.0;
      weight *= 0.72;
    }

    // Absorb a little of the wall's own light under the inlay. The pearl and
    // gold catch light, leaving emission and the film bloom mask untouched.
    float amount = uPrismaPattern * visible;
    vec3 ink = mix(uPrismaShade, uPrismaPearl, 0.25);
    float shade = min(1.0, 0.52 * glass + sun);
    diffuseLight *= mix(vec3(1.0), 0.34 + 0.54 * ink, amount * shade);
    vec3 thread = min(pearl, 1.0) * mix(uPrismaPearl, vec3(0.58, 0.87, 1.0), 0.49)
                + min(gold, 1.0) * mix(uPrismaLight, vec3(1.0, 0.72, 0.28), 0.65);
    specularLight += amount * thread * (0.034 + 0.09 * albedo + 0.29 * min(diffuseLight, vec3(1.0)));
  }
`;
