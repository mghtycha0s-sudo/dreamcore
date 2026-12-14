import { PRISMA_UNIFORMS } from './prismaGrade';

/** A spherical atlas in the same rotating frame as the stars. */
export const PRISMA_COSMOS = /* glsl */ `
  ${PRISMA_UNIFORMS}
  uniform float uPrismaCosmos;

  // The twelve vertices of an icosahedron are cyclic permutations of
  // (0, ±a, ±b). Project onto the tangent plane of the nearest vertex.
  // Its five neighbours lie 72 degrees apart. Folding in their bisectors
  // makes the arcs meet without a longitude seam or a pole singularity.
  vec2 prismaSkySector(vec3 sky) {
    const float a = 0.525731112, b = 0.850650808;
    vec3 h = abs(sky);
    vec3 score = a * h.yzx + b * h.zxy;
    if (score.y > score.x && score.y >= score.z) h = h.yzx;
    else if (score.z > score.x && score.z > score.y) h = h.zxy;
    vec2 p = vec2(h.x, a * h.z - b * h.y) / (a * h.y + b * h.z);

    vec2 axis = vec2(0.0, 1.0);
    const vec2 nextAxis = vec2(0.951056516, 0.309016994);
    const vec2 lastAxis = vec2(0.587785252, -0.809016994);
    if (dot(p, nextAxis) > p.y) axis = nextAxis;
    if (dot(p, lastAxis) > dot(p, axis)) axis = lastAxis;
    return vec2(abs(p.x * axis.y - p.y * axis.x), dot(p, axis));
  }

  vec3 prismaCosmos(vec3 base, vec3 ray, vec3 sky, float px) {
    float visibility = uPrismaCosmos * smoothstep(0.015, 0.22, ray.y);
    if (uWalk > 0.5) {
      float disc = min(length(ray - uSunDir), length(ray - uMoonDir));
      visibility *= smoothstep(0.043, 0.135, disc);
    }
    if (visibility <= 0.0) return base;

    vec2 p = prismaSkySector(sky);
    float r = length(p);
    float w = max(0.0012, px * (0.82 + r * r));

    // Two orbits around a five-sided frame. Each mirrored pair of arcs
    // forms a lens between the inner circle and a vertex on the outer one.
    float lens = length(p - vec2(-0.155, 0.255)) - 0.238;
    float orbit = min(abs(r - 0.435), abs(r - 0.075));
    float pentagon = abs(dot(p, vec2(0.587785252, 0.809016994)) - 0.351922);
    float bridge = max(abs(p.x), 0.435 - p.y);
    float fine = min(min(pentagon, bridge), abs(r - 0.457));
    float dist = min(orbit, abs(lens));
    float line = 1.0 - smoothstep(0.22 * w, 1.55 * w, dist);
    float thread = 1.0 - smoothstep(0.0, 1.15 * w, fine);
    float halo = exp(-min(dist, fine + 0.009) * 92.0);

    // The light front crosses cell boundaries in the original star frame.
    // Freezing the shared phase holds both the colour and the glints still.
    float phase = dot(sky, vec3(5.3, -3.2, 4.7)) - uPrismaPhase;
    float wave = 0.5 + 0.5 * cos(phase + 7.0 * r);
    float crest = wave * wave * wave;
    vec3 iris = mix(uPrismaShade, uPrismaPearl, wave);
    vec3 gold = mix(uPrismaPearl, uPrismaLight, 0.5 + 0.5 * sin(phase));
    float knot = min(r * 0.65, length(p - vec2(0.0, 0.435)));
    float gem = 1.0 - smoothstep(0.005, 0.005 + 2.0 * w, knot);
    gem += 0.42 * exp(-knot * 58.0);
    float glass = (1.0 - smoothstep(-0.045, 0.0, lens)) * (0.03 + 0.08 * crest);
    float wire = max(line, 0.6 * thread);
    vec3 glow = (iris + 0.16) * (wire * (0.40 + 0.55 * crest) + halo * 0.22 + glass);
    glow += (gold + 0.32) * (gem * (1.0 + crest) + 0.32 * thread);

    // A little contrast in daylight keeps the fine lines visible against
    // bright clouds of colour. Stars and celestial discs are drawn later.
    float ink = (1.0 - uNight) * (0.44 * wire + 0.14 * halo);
    return base * (1.0 - ink * visibility) + glow * visibility;
  }
`;
