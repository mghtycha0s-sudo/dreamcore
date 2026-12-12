import * as THREE from 'three';
import { withMaterialShimmer } from '../shaders/materialShimmer';
import type { AdjacencyContext } from '../AdjacencyResolver';
import { StaticGeometryBatcher, dreamFxUniforms, pastelMaterial, spillMaterial } from './buildingBuilders';

/*
 * Spiegel-Leuchtturm (`mirror_lighthouse`, 1×1, on water). Began as the
 * Surreal-Test redesign of the Wassersäule and became its own building:
 * a ribbed mirror lighthouse in the style of the Spire-Turm. A slim pastel
 * shaft of stacked ribbed rings rises from the water, ends in a rose-gold
 * gallery and a softly lit lantern, and a warm glowing sphere with two thin
 * rings floats at its tip, turning slowly. No figures.
 * Variants (seed % 3): pink, lilac, salmon.
 */

interface LighthouseStyle {
  body: number;
  sphere: [number, number, number];
  lantern: number;
  height: number;
}

const STYLES: LighthouseStyle[] = [
  { body: 0xf3a7bb, sphere: [1.0, 0.7, 0.42], lantern: 0xffd2b0, height: 2.6 },
  { body: 0xc9b6e4, sphere: [1.0, 0.62, 0.55], lantern: 0xffd9c8, height: 2.8 },
  { body: 0xf7b49d, sphere: [1.0, 0.8, 0.45], lantern: 0xffe0b0, height: 3.0 }
];
const ROSE_GOLD = 0xe9c3b4;

const sphereCache = new Map<number, THREE.ShaderMaterial>();
const lanternCache = new Map<number, THREE.MeshStandardMaterial>();
let metalMat: THREE.MeshPhysicalMaterial | undefined;

/** Rose-gold mirror metal for the gallery and the rings. */
function mirrorMetal(): THREE.MeshPhysicalMaterial {
  return metalMat ??= withMaterialShimmer(new THREE.MeshPhysicalMaterial({
    color: ROSE_GOLD, metalness: 0.75, roughness: 0.2, clearcoat: 0.7, clearcoatRoughness: 0.15
  }), 'metal');
}

/** Lantern glass: pale and faintly lit by day, a calm warm light at night. */
function lanternGlass(color: number): THREE.MeshStandardMaterial {
  let material = lanternCache.get(color);
  if (!material) {
    material = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 1, roughness: 0.2 });
    material.onBeforeCompile = shader => {
      shader.uniforms.uGlow = dreamFxUniforms.uGlow;
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uGlow;')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          totalEmissiveRadiance *= 0.3 + smoothstep(0.12, 0.6, uGlow) * 0.7;`);
    };
    material.customProgramCacheKey = () => 'dreamcore-surreal-lantern-v1';
    lanternCache.set(color, material);
  }
  return material;
}

/** The tip sphere: unlit warm colour with slow swirled bands, so its turning can be seen. */
function tipSphereMaterial(style: LighthouseStyle): THREE.ShaderMaterial {
  const key = style.body;
  let material = sphereCache.get(key);
  if (!material) {
    material = new THREE.ShaderMaterial({
      uniforms: { uGlow: dreamFxUniforms.uGlow, uColor: { value: new THREE.Color(...style.sphere) } },
      vertexShader: /* glsl */ `
        varying vec3 vP;
        varying vec3 vN;
        varying vec3 vView;
        void main() {
          vP = normalize(position);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vN = normalize(normalMatrix * normal);
          vView = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uGlow;
        uniform vec3 uColor;
        varying vec3 vP;
        varying vec3 vN;
        varying vec3 vView;
        void main() {
          float a = atan(vP.z, vP.x);
          float band = 0.5 + 0.5 * sin(a * 5.0 + vP.y * 4.0);
          float rim = pow(1.0 - clamp(dot(normalize(vN), normalize(vView)), 0.0, 1.0), 2.0);
          vec3 col = uColor * (0.78 + 0.2 * band) + vec3(1.0, 0.9, 0.8) * rim * 0.22;
          // A touch brighter at night, still close to the bloom threshold
          gl_FragColor = vec4(col * (0.9 + 0.15 * uGlow), 1.0);
        }
      `
    });
    sphereCache.set(key, material);
  }
  return material;
}

/** Stacked ribbed rings, each a body drum with a paler rib band; returns the top y. */
function ribbedShaft(
  batch: StaticGeometryBatcher, body: THREE.Material, rib: THREE.Material,
  y0: number, height: number, radius: number, taper: number
): number {
  const floors = Math.max(4, Math.round(height / 0.11));
  const fh = height / floors;
  for (let i = 0; i < floors; i++) {
    const r = radius * (1 - taper * i / floors);
    const y = y0 + i * fh;
    batch.add(body, new THREE.CylinderGeometry(r, r, fh * 0.78, 16), { pos: [0, y + fh * 0.39, 0] });
    batch.add(rib, new THREE.CylinderGeometry(r * 1.12, r * 1.12, fh * 0.22, 16), { pos: [0, y + fh * 0.89, 0] });
  }
  return y0 + height;
}

export function buildMirrorLighthouse(seed: number, _level: number, _ctx?: AdjacencyContext): THREE.Group {
  const group = new THREE.Group();
  const batch = new StaticGeometryBatcher();
  const style = STYLES[seed % STYLES.length];
  const body = pastelMaterial(style.body);
  const rib = pastelMaterial(new THREE.Color(style.body).lerp(new THREE.Color(0xffffff), 0.38).getHex());
  const cream = pastelMaterial(0xf6ead6);
  const metal = mirrorMetal();
  const H = style.height;

  // Foot reaching into the water, with a collar at the waterline
  batch.add(cream, new THREE.CylinderGeometry(0.34, 0.4, 0.2, 24), { pos: [0, -0.02, 0] });
  batch.add(rib, new THREE.CylinderGeometry(0.27, 0.31, 0.08, 24), { pos: [0, 0.12, 0] });

  // Three ribbed sections, each slimmer than the last, with a ring between them
  let top = 0.16;
  top = ribbedShaft(batch, body, rib, top, H * 0.55, 0.18, 0.2);
  batch.add(metal, new THREE.TorusGeometry(0.16, 0.014, 8, 28), { pos: [0, top + 0.01, 0], rot: [Math.PI / 2, 0, 0] });
  top = ribbedShaft(batch, body, rib, top + 0.02, H * 0.27, 0.13, 0.22);
  batch.add(metal, new THREE.TorusGeometry(0.115, 0.012, 8, 28), { pos: [0, top + 0.01, 0], rot: [Math.PI / 2, 0, 0] });
  top = ribbedShaft(batch, rib, body, top + 0.02, H * 0.1, 0.095, 0.15);

  // Gallery with a small balustrade, then the lantern between mirror rings
  batch.add(metal, new THREE.CylinderGeometry(0.17, 0.14, 0.035, 24), { pos: [0, top + 0.0175, 0] });
  for (let k = 0; k < 12; k++) {
    const a = k * Math.PI / 6;
    batch.add(metal, new THREE.CylinderGeometry(0.006, 0.006, 0.07, 5), { pos: [Math.cos(a) * 0.155, top + 0.07, Math.sin(a) * 0.155] });
  }
  batch.add(metal, new THREE.TorusGeometry(0.155, 0.01, 6, 28), { pos: [0, top + 0.105, 0], rot: [Math.PI / 2, 0, 0] });
  const lanternY = top + 0.035;
  batch.add(lanternGlass(style.lantern), new THREE.CylinderGeometry(0.075, 0.085, 0.26, 16), { pos: [0, lanternY + 0.13, 0] });
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2 + Math.PI / 4;
    batch.add(metal, new THREE.CylinderGeometry(0.008, 0.008, 0.27, 5), { pos: [Math.cos(a) * 0.082, lanternY + 0.135, Math.sin(a) * 0.082] });
  }
  batch.add(metal, new THREE.CylinderGeometry(0.1, 0.1, 0.022, 16), { pos: [0, lanternY + 0.271, 0] });
  batch.add(rib, new THREE.ConeGeometry(0.1, 0.24, 16), { pos: [0, lanternY + 0.282 + 0.12, 0] });
  const needleY = lanternY + 0.282 + 0.24;
  batch.add(metal, new THREE.CylinderGeometry(0.005, 0.012, 0.3, 6), { pos: [0, needleY + 0.15, 0] });
  const tipY = needleY + 0.3;
  batch.flushInto(group);

  // The glowing sphere above the needle, turning slowly inside two thin rings
  const pivot = new THREE.Group();
  const sphereY = tipY + 0.2;
  const sphere = new THREE.Mesh(new THREE.SphereGeometry(0.1, 28, 20), tipSphereMaterial(style));
  const ringA = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.005, 6, 56), metal);
  const ringB = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.005, 6, 56), metal);
  ringA.rotation.x = Math.PI / 2 + 0.5;
  ringB.rotation.set(0.35, 0, Math.PI / 2 - 0.2);
  sphere.userData.noAO = ringA.userData.noAO = ringB.userData.noAO = true;
  ringA.castShadow = ringB.castShadow = sphere.castShadow = false;
  pivot.add(sphere, ringA, ringB);
  group.add(pivot);

  // Warm reflection on the water round the foot
  const spill = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.3), spillMaterial());
  spill.rotation.x = -Math.PI / 2;
  spill.position.y = 0.02;
  spill.userData.noAO = true;
  group.add(spill);

  group.userData.animateRide = (elapsed: number) => {
    pivot.position.set(0, sphereY + Math.sin(elapsed * 0.8 + seed) * 0.03, 0);
    sphere.rotation.y = elapsed * 0.6;
    pivot.rotation.y = elapsed * 0.25;
  };
  group.userData.animateRide(0);

  group.userData.nightLightOffset = new THREE.Vector3(0, tipY, 0);
  group.userData.nightLightColor = 0xffb070;
  group.userData.nightLightPriority = 2;
  return group;
}
