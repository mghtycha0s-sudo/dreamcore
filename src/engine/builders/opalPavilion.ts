import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { withCloudShadow } from '../shaders/cloudShadow';
import { withMaterialShimmer } from '../shaders/materialShimmer';
import { addSeat } from '../seats';
import {
  PAVING_HEIGHT,
  StaticGeometryBatcher,
  orbMaterial,
  pastelMaterial,
  pavingMaterial
} from './buildingBuilders';
import { moonPalette } from './moonHouse';
import { moonBrass } from './stationArchitecture';

const UP = new THREE.Vector3(0, 1, 0);

// Roof ring sits lower and airier than the Sonnenhof canopy (1.165) and classic pavilion (1.64).
const ROOF_OUTER_HALF = 0.88;
const ROOF_CORNER_RADIUS = 0.36;
const ROOF_HOLE_RADIUS = 0.50;
const ROOF_SOFFIT_Y = 0.892;
const ROOF_MAIN_Y = 0.916;
const ROOF_TOP_Y = 0.988;

const PILLAR_BOTTOM_XZ = 0.57;
const PILLAR_TOP_XZ = 0.66;
const PILLAR_BASE_Y = 0.088;
const PILLAR_TOP_Y = 0.856; // Leaves a 0.036-unit shadow gap below ROOF_SOFFIT_Y

const LANTERN_Y = 0.74;
const BENCH_X = 0.62;
const SEAT_Y = 0.245;

let ceramicWhiteMat: THREE.MeshPhysicalMaterial | undefined;
function ceramicWhite(): THREE.MeshPhysicalMaterial {
  return ceramicWhiteMat ??= withMaterialShimmer(withCloudShadow(new THREE.MeshPhysicalMaterial({
    color: 0xfaf0e2,
    roughness: 0.34,
    metalness: 0.04,
    clearcoat: 0.62,
    clearcoatRoughness: 0.26
  })), 'ceramic');
}

let apricotSoffitMat: THREE.MeshPhysicalMaterial | undefined;
function apricotSoffit(): THREE.MeshPhysicalMaterial {
  return apricotSoffitMat ??= withMaterialShimmer(withCloudShadow(new THREE.MeshPhysicalMaterial({
    color: 0xf7b993,
    roughness: 0.38,
    metalness: 0.04,
    clearcoat: 0.48,
    clearcoatRoughness: 0.30
  })), 'ceramic');
}

/** Indexed rounded-square slab with an optional circular cutout, lying in XZ. */
function roundedRingGeometry(
  half: number,
  corner: number,
  depth: number,
  bevel: number,
  holeRadius = 0
): THREE.BufferGeometry {
  const s = half - corner;
  const plan = new THREE.Shape();
  plan.moveTo(-s, -half);
  plan.lineTo(s, -half);
  plan.quadraticCurveTo(half, -half, half, -s);
  plan.lineTo(half, s);
  plan.quadraticCurveTo(half, half, s, half);
  plan.lineTo(-s, half);
  plan.quadraticCurveTo(-half, half, -half, s);
  plan.lineTo(-half, -s);
  plan.quadraticCurveTo(-half, -half, -s, -half);
  if (holeRadius > 0) {
    const cutout = new THREE.Path();
    cutout.absarc(0, 0, holeRadius, 0, Math.PI * 2, true);
    plan.holes.push(cutout);
  }
  const geo = new THREE.ExtrudeGeometry(plan, {
    depth,
    bevelEnabled: bevel > 0,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelSegments: 3,
    curveSegments: 24
  }).rotateX(-Math.PI / 2);
  // ExtrudeGeometry is non-indexed; index it so StaticGeometryBatcher can merge with cylinders/tori.
  return mergeVertices(geo);
}

/** RoundedBoxGeometry is non-indexed; index it to merge cleanly in any material bucket. */
function roundedBox(w: number, h: number, d: number, radius: number): THREE.BufferGeometry {
  return mergeVertices(new RoundedBoxGeometry(w, h, d, 2, radius));
}

/** Tapered cylinder between two 3D points. */
function strut(
  batch: StaticGeometryBatcher,
  material: THREE.Material,
  from: THREE.Vector3,
  to: THREE.Vector3,
  topRadius: number,
  bottomRadius: number,
  sides = 12
): void {
  const dir = new THREE.Vector3().subVectors(to, from);
  const len = dir.length();
  const geo = new THREE.CylinderGeometry(topRadius, bottomRadius, len, sides, 1);
  geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, dir.normalize()));
  geo.translate((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2);
  batch.add(material, geo);
}

/**
 * Opallicht: a quiet, low ceramic pavilion with four outward-splayed pillars,
 * a floating rounded roof ring with an apricot-shimmering underside, and a
 * softly glowing elongated opal lantern suspended freely above the benches.
 */
export function buildOpalPavilion(seed: number): THREE.Group {
  const group = new THREE.Group();
  const batch = new StaticGeometryBatcher();

  const { wall, roof, accent } = moonPalette(seed);
  const plaster = pastelMaterial(wall);
  const roofTint = pastelMaterial(roof);
  const shade = pastelMaterial(accent);
  const ceramic = ceramicWhite();
  const apricot = apricotSoffit();
  const roseGold = moonBrass();
  const tile = pavingMaterial(1);
  const opal = orbMaterial(0xffcea6);

  // 1. Softly rounded terrace plinth & both rotatable N/S path connections (z = ±1)
  batch.add(tile, new THREE.BoxGeometry(1.70, PAVING_HEIGHT, 1.70), { pos: [0, PAVING_HEIGHT / 2, 0] });
  batch.add(roofTint, roundedRingGeometry(0.83, 0.22, 0.044, 0.012), { pos: [0, 0.036, 0] });
  batch.add(tile, roundedRingGeometry(0.75, 0.18, 0.014, 0.004), { pos: [0, 0.076, 0] });

  // Subtle floor ring directly beneath the opal lantern (keeps central sightline & walk clear)
  batch.add(roseGold, new THREE.TorusGeometry(0.35, 0.006, 5, 48), {
    pos: [0, 0.091, 0],
    rot: [-Math.PI / 2, 0, 0]
  });

  // North and South thresholds meeting adjacent dream_path tiles seamlessly
  for (const zSign of [-1, 1]) {
    batch.add(tile, new THREE.BoxGeometry(0.84, PAVING_HEIGHT, 0.24), {
      pos: [0, PAVING_HEIGHT / 2, zSign * 0.88]
    });
    batch.add(ceramic, roundedBox(0.78, 0.026, 0.14, 0.009), {
      pos: [0, 0.052, zSign * 0.80]
    });
  }

  // 2. Two serene benches on West and East sides (exact seat top at SEAT_Y = 0.245)
  for (const xSign of [-1, 1]) {
    const bx = xSign * BENCH_X;
    for (const bz of [-0.23, 0.23]) {
      batch.add(plaster, roundedBox(0.13, 0.125, 0.11, 0.016), { pos: [bx, 0.145, bz] });
    }
    batch.add(roseGold, new THREE.BoxGeometry(0.016, 0.014, 0.44), { pos: [bx, 0.155, 0] });
    // Cushion top: 0.222 + 0.046 / 2 = 0.245
    batch.add(roofTint, roundedBox(0.21, 0.046, 0.76, 0.018), { pos: [bx, 0.222, 0] });
    batch.add(roseGold, new THREE.BoxGeometry(0.012, 0.010, 0.68), {
      pos: [bx + xSign * 0.098, 0.200, 0]
    });
  }

  // 3. Four slender, slightly outward-splayed pillars with a shadow gap under the roof ring
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const bot = new THREE.Vector3(sx * PILLAR_BOTTOM_XZ, PILLAR_BASE_Y + 0.042, sz * PILLAR_BOTTOM_XZ);
      const top = new THREE.Vector3(sx * PILLAR_TOP_XZ, PILLAR_TOP_Y, sz * PILLAR_TOP_XZ);
      const dir = new THREE.Vector3().subVectors(top, bot).normalize();

      // Ceramic shoe + rose-gold collar at floor
      batch.add(ceramic, new THREE.CylinderGeometry(0.052, 0.068, 0.052, 16), {
        pos: [sx * PILLAR_BOTTOM_XZ, PILLAR_BASE_Y + 0.022, sz * PILLAR_BOTTOM_XZ]
      });
      batch.add(roseGold, new THREE.CylinderGeometry(0.055, 0.055, 0.011, 16), {
        pos: [sx * PILLAR_BOTTOM_XZ, PILLAR_BASE_Y + 0.050, sz * PILLAR_BOTTOM_XZ]
      });

      // Slender splayed shaft in the Mondhaus wall palette
      strut(batch, plaster, bot, top, 0.034, 0.045, 14);

      // Rose-gold capital collar just below the shadow gap
      const collarStart = top.clone().addScaledVector(dir, -0.022);
      strut(batch, roseGold, collarStart, top, 0.042, 0.037, 16);

      // Recessed dark shadow-gap pin connecting pillar top to the floating ring
      const pinTop = new THREE.Vector3(sx * PILLAR_TOP_XZ, ROOF_SOFFIT_Y + 0.008, sz * PILLAR_TOP_XZ);
      strut(batch, shade, top, pinTop, 0.017, 0.019, 10);
    }
  }

  // 4. Flat, rounded bright-ceramic roof ring with real circular cutout & apricot underside
  // Lower apricot-shimmering soffit plate + subtle inner apricot reveal
  batch.add(apricot, roundedRingGeometry(
    ROOF_OUTER_HALF - 0.035,
    ROOF_CORNER_RADIUS - 0.025,
    0.014,
    0.007,
    ROOF_HOLE_RADIUS - 0.004
  ), { pos: [0, ROOF_SOFFIT_Y + 0.007, 0] });
  batch.add(apricot, new THREE.TorusGeometry(ROOF_HOLE_RADIUS + 0.006, 0.018, 8, 56), {
    pos: [0, ROOF_SOFFIT_Y + 0.016, 0],
    rot: [-Math.PI / 2, 0, 0]
  });

  // Main bright ceramic roof ring
  batch.add(ceramic, roundedRingGeometry(
    ROOF_OUTER_HALF,
    ROOF_CORNER_RADIUS,
    0.046,
    0.015,
    ROOF_HOLE_RADIUS
  ), { pos: [0, ROOF_MAIN_Y + 0.015, 0] });

  // Subtle Mondhaus-tinted top collar inset into the ceramic roof deck
  batch.add(roofTint, new THREE.TorusGeometry(0.66, 0.018, 6, 64), {
    pos: [0, ROOF_TOP_Y - 0.004, 0],
    rot: [-Math.PI / 2, 0, 0],
    scale: [1, 1, 0.35]
  });

  // Delicate rose-gold inner cutout rim and open Moon-House-inspired roof orbit
  batch.add(roseGold, new THREE.TorusGeometry(ROOF_HOLE_RADIUS, 0.009, 6, 56), {
    pos: [0, ROOF_TOP_Y - 0.008, 0],
    rot: [-Math.PI / 2, 0, 0]
  });
  batch.add(roseGold, new THREE.TorusGeometry(0.575, 0.0075, 6, 64, Math.PI * 1.62).rotateZ(0.55), {
    pos: [0, ROOF_TOP_Y + 0.004, 0],
    rot: [-Math.PI / 2, 0, 0]
  });

  // 5. Elongated, softly glowing opal lantern suspended freely inside the circular cutout
  // Clear air around the lantern in isometric view (HOLE_RADIUS = 0.50, lantern r = 0.092)
  batch.add(opal, new THREE.SphereGeometry(0.092, 24, 18), {
    pos: [0, LANTERN_Y, 0],
    scale: [1, 1.65, 1]
  });
  batch.add(roseGold, new THREE.CylinderGeometry(0.020, 0.042, 0.022, 16), {
    pos: [0, LANTERN_Y + 0.156, 0]
  });
  batch.add(roseGold, new THREE.CylinderGeometry(0.036, 0.012, 0.020, 16), {
    pos: [0, LANTERN_Y - 0.156, 0]
  });
  batch.add(roseGold, new THREE.SphereGeometry(0.012, 10, 8), {
    pos: [0, LANTERN_Y - 0.172, 0]
  });
  batch.add(roseGold, new THREE.TorusGeometry(0.114, 0.0055, 6, 40), {
    pos: [0, LANTERN_Y, 0],
    rot: [-Math.PI / 2, 0, 0]
  });

  // Four hair-thin diagonal rose-gold filaments from the inner cutout rim to the lantern crown
  const crown = new THREE.Vector3(0, LANTERN_Y + 0.162, 0);
  const rimDiag = (ROOF_HOLE_RADIUS - 0.004) * Math.SQRT1_2;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const anchor = new THREE.Vector3(sx * rimDiag, ROOF_SOFFIT_Y + 0.034, sz * rimDiag);
      strut(batch, roseGold, crown, anchor, 0.004, 0.004, 6);
    }
  }

  batch.flushInto(group);

  // Indirect bounce light and existing single night PointLight centered on the opal lantern
  group.userData.bounceColor = plaster.color;
  group.userData.nightLightOffset = new THREE.Vector3(0, LANTERN_Y, 0);
  group.userData.nightLightColor = 0xffb47c;
  group.userData.nightLightPriority = 1.0;

  // Four usable seats on the two benches, matching buildLanternPavilion height & inward facing
  for (const x of [-BENCH_X, BENCH_X]) {
    for (const z of [-0.18, 0.18]) {
      addSeat(group, {
        object: group,
        local: new THREE.Vector3(x, SEAT_Y, z),
        face: new THREE.Vector3(-Math.sign(x), 0, 0),
        pose: 'sit'
      });
    }
  }

  return group;
}
