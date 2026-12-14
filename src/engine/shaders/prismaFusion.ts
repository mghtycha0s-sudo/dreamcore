import { BufferAttribute, type BufferGeometry } from 'three';

/** Joint in the builder's local coordinates, shared only by touching pieces.
 * The N/E/S/W bits select straight faces. A circular joint has no side mask. */
export interface PrismaJoint {
  height: number;
  radius: number;
  sides?: number;
}

/** Three bytes per vertex. Height and radius use the same hundredths as
 * aPrismaBase. A zero radius keeps other primitives in the batch unlit. */
export function ensurePrismaJoint(geometry: BufferGeometry, joint?: PrismaJoint): void {
  if (geometry.hasAttribute('aPrismaJoint')) return;
  const count = geometry.attributes.position.count;
  const data = new BufferAttribute(new Uint8Array(count * 3), 3);
  if (joint) {
    const height = Math.round(joint.height * 100), radius = Math.round(joint.radius * 100);
    for (let i = 0; i < count; i++) data.setXYZ(i, height, radius, joint.sides ?? 0);
  }
  geometry.setAttribute('aPrismaJoint', data);
}

export const PRISMA_FUSION = /* glsl */ `
  uniform float uPrismaFusion;

  // Measure from the actual ledge in two dimensions. In particular a broad
  // roof at the right height only catches light near its supporting arch.
  float prismaInset(vec2 xz, float radius, int sides) {
    if (sides == 0) return abs(length(xz) - radius);
    float d = 1.0;
    if ((sides & 1) != 0) d = min(d, abs(xz.y + radius));
    if ((sides & 2) != 0) d = min(d, abs(xz.x - radius));
    if ((sides & 4) != 0) d = min(d, abs(xz.y - radius));
    if ((sides & 8) != 0) d = min(d, abs(xz.x + radius));
    return d;
  }

  void prismaFusion(vec3 p, inout vec3 diffuseLight, inout vec3 specularLight) {
    float y = vPrismaLocal.y;
    float inset = prismaInset(vPrismaLocal.xz, vPrismaProfile.x, int(vPrismaProfile.y + 0.5));
    float distanceToJoint = length(vec2(y, inset));
    float pixel = max(length(dFdx(p)), length(dFdy(p)));
    if (distanceToJoint >= 0.125 || pixel >= 0.10) return;

    // Both sides use the same rest-space tide, including across module
    // boundaries. A slow swell briefly draws two fine highlights together.
    float t = uPrismaPhase * 2.45;
    float tide = sin(dot(p, vec3(2.8, 3.7, -3.2)) + 0.71 * t);
    float flow = dot(p, vec3(5.3, -4.1, 4.8)) - t + 0.86 * tide;
    float pool = smoothstep(-0.15, 0.94, sin(flow) + 0.27 * tide);
    float reach = 0.065 + 0.06 * pool;
    float body = 1.0 - smoothstep(0.012, reach, distanceToJoint);
    float amount = uPrismaFusion * pool * body * (1.0 - smoothstep(0.032, 0.10, pixel));
    if (amount <= 0.0) return;

    float swirl = sin(2.1 * flow + t + 0.8 * tide);
    float across = y + 0.38 * inset - 0.016 * swirl;
    float split = 0.021 * (1.0 - tide);
    float width = 0.008 + 0.5 * pixel;
    float thread = (1.0 - smoothstep(0.0, width, abs(abs(across) - split)))
                 * (0.008 / width);
    vec3 pearl = mix(uPrismaPearl, uPrismaLight, 0.5 + 0.5 * swirl);
    vec3 glaze = mix(uPrismaShade, pearl, 0.68 + 0.3 * tide);
    // Pull different paints towards a common translucent colour while
    // retaining local shading. Leave emission and the film glow mask alone.
    float light = dot(min(diffuseLight, vec3(1.0)), vec3(0.213, 0.715, 0.072));
    diffuseLight = mix(diffuseLight, (0.19 + 0.81 * glaze) * (0.26 + 0.85 * light), 0.72 * amount);
    specularLight += amount * (0.18 * pearl + (0.32 + 0.42 * light) * thread * mix(pearl, vec3(1.0), 0.68));
  }
`;
