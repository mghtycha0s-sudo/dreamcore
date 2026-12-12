import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { AdjacencyContext } from '../AdjacencyResolver';
import { TERRACE_STEP } from '../../state/worldState';
import { createDeepWindow, createRibbedGlass } from '../shaders/architectureGlass';
import { dreamFxUniforms, elsewhereMaterial, pastelMaterial, sharedLampMaterial, StaticGeometryBatcher } from './buildingBuilders';
import { buildPenthouse } from './penthouseBuilder';
import { surrealMode } from '../surrealFlag';
import {
  STATION_EAVE, moonBrass, moonStone, stationBrass, stationCream, stationFrame, stationGable,
  stationGlazing, stationRoofHeight, stationStone, stationVault
} from './stationArchitecture';

const SIDES = [
  { dx: 0, dz: -1, angle: Math.PI },
  { dx: 1, dz: 0, angle: Math.PI / 2 },
  { dx: 0, dz: 1, angle: 0 },
  { dx: -1, dz: 0, angle: -Math.PI / 2 }
] as const;
const WIDTH = 0.96;
const EDGE = WIDTH / 2;
const WALKWAY = 0.38;

let glass: THREE.ShaderMaterial | undefined;
let deepWindow: THREE.ShaderMaterial | undefined;
let stationSign: THREE.MeshBasicMaterial | undefined;

function stationSignMaterial(): THREE.MeshBasicMaterial {
  if (stationSign) return stationSign;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 48;
  const ink = canvas.getContext('2d')!;
  ink.fillStyle = '#304440';
  ink.fillRect(0, 0, canvas.width, canvas.height);
  ink.strokeStyle = '#bdab83';
  ink.lineWidth = 2;
  ink.strokeRect(4, 4, 248, 40);
  ink.font = 'bold 26px Georgia, serif';
  ink.textAlign = 'center';
  ink.textBaseline = 'middle';
  ink.fillStyle = '#eee1c6';
  ink.fillText('B A H N H O F', 128, 25);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return stationSign = new THREE.MeshBasicMaterial({ map });
}

export function buildGlassHallMesh(seed: number, level: number, ctx?: AdjacencyContext): THREE.Group {
  const root = new THREE.Group();
  const hall = new THREE.Group();
  hall.rotation.y = (ctx?.rotation ?? 0) * Math.PI / 2;
  root.add(hall);

  const batch = new StaticGeometryBatcher();
  const concourse = Boolean(ctx?.stationHallLinks && !ctx.upperSection);
  const vaultSide = concourse && level === 1 && !ctx?.coveredSection ? ctx?.stationHallVault : undefined;
  const moon = surrealMode() && vaultSide !== undefined;
  const frame = moon ? moonStone() : concourse ? stationFrame() : pastelMaterial(0x365a56);
  const floorTile = concourse ? stationStone() : pastelMaterial(0xb9c9b9);
  const accent = moon ? moonBrass() : concourse ? stationBrass() : pastelMaterial(0xa87d4e);
  const plinth = concourse ? stationStone() : pastelMaterial(0xe8dbc4);
  const panes: THREE.BufferGeometry[] = [];
  const step = TERRACE_STEP;
  const roofY = level * step;
  const front = (2 + (ctx?.rotation ?? 0)) % 4;
  const merged = (side: number, floor: number) => {
    const joined = ctx?.joinedStoreys?.[floor];
    if (joined !== undefined) return (joined & (1 << side)) !== 0;
    const neighbor = ctx?.moduleSides?.[side];
    return neighbor && neighbor[0] <= floor && neighbor[1] > floor;
  };
  const box = (material: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number) => {
    batch.add(material, new THREE.BoxGeometry(w, h, d), { pos: [x, y, z] });
  };
  const pane = (w: number, h: number, x: number, y: number, z: number, yaw = 0, pitch = 0) => {
    panes.push(new THREE.PlaneGeometry(w, h).rotateX(pitch).rotateY(yaw).translate(x, y, z));
  };
  const rib = (points: THREE.Vector3[], material: THREE.Material, radius: number) => {
    const shape = new THREE.CatmullRomCurve3(points);
    batch.add(material, new THREE.TubeGeometry(shape, 12, radius, 6, false));
  };

  const addGlazing = () => {
    if (!panes.length) return;
    glass ??= createRibbedGlass(dreamFxUniforms.uTime, dreamFxUniforms.uGlow);
    const glazing = new THREE.Mesh(mergeGeometries(panes), concourse ? stationGlazing(moon) : glass);
    glazing.name = 'glass-hall-glazing';
    glazing.userData.noAO = true;
    hall.add(glazing);
    for (const geometry of panes) geometry.dispose();
  };

  // On top of a Wohnmodul the glass storey becomes a penthouse with a roof terrace.
  if (ctx?.penthouse) {
    buildPenthouse(hall, seed, level, ctx, pane);
    addGlazing();
    return root;
  }

  box(floorTile, 1, 0.046, 1, 0, 0.012, 0);
  const columnHeight = vaultSide === undefined ? roofY : STATION_EAVE;
  for (const x of [-0.454, 0.454]) {
    for (const z of [-0.454, 0.454]) {
      box(frame, 0.033, columnHeight, 0.033, x, columnHeight / 2, z);
      box(plinth, 0.066, 0.05, 0.066, x, 0.045, z);
      box(accent, 0.049, 0.027, 0.049, x, roofY - 0.031, z);
    }
  }
  for (let k = 1; k < level; k++) {
    const y = k * step;
    // Galleries leave the centre open to the ground floor.
    for (const sign of [-1, 1]) {
      box(floorTile, 1, 0.027, 0.20, 0, y - 0.0135, sign * 0.40);
      box(floorTile, 0.20, 0.027, 0.60, sign * 0.40, y - 0.0135, 0);
      box(accent, 0.62, 0.013, 0.012, 0, y + 0.133, sign * 0.30);
      box(accent, 0.012, 0.013, 0.62, sign * 0.30, y + 0.133, 0);
      for (const z of [-0.30, 0.30]) box(frame, 0.012, 0.13, 0.012, sign * 0.30, y + 0.065, z);
      pane(0.59, 0.083, 0, y + 0.067, sign * 0.30);
      pane(0.59, 0.083, sign * 0.30, y + 0.067, 0, Math.PI / 2);
    }
  }
  const top = level - 1;
  const openTop = SIDES.every((_, side) => !merged(side, top));
  const vault = ctx?.glassRoof ?? (openTop ? { axis: front % 2 ? 'x' : 'z', rise: 0.21 } as const : undefined);
  if (vaultSide !== undefined) {
    const otherEnd = (vaultSide + 2) % 4;
    const { dx, dz, angle } = SIDES[otherEnd];
    panes.push(stationVault(batch, vaultSide, [0, dx + dz > 0 ? 0.5 : -0.5]));
    if (!((ctx?.stationHallLinks ?? 0) & (1 << otherEnd))) {
      panes.push(stationGable().rotateY(angle).translate(dx * 0.5, STATION_EAVE, dz * 0.5));
    }
  } else if (ctx?.coveredSection) {
    box(plinth, WIDTH, 0.043, WIDTH, 0, roofY - 0.017, 0);
  } else if (vault) {
    const { axis, rise } = vault;
    const start = axis === 'x' ? 3 : 0;
    const end = (start + 2) % 4;
    const jointRise = 0.19;
    const yAt = (across: number, along: number) => {
      const crown = jointRise + (rise - jointRise) * Math.cos(along * Math.PI);
      return crown * Math.cos(across / EDGE * Math.PI / 2);
    };
    const point = (across: number, along: number) => {
      const y = roofY + yAt(across, along);
      return axis === 'x' ? new THREE.Vector3(along, y, across) : new THREE.Vector3(across, y, along);
    };
    const panel = new THREE.PlaneGeometry(WIDTH, 1, 12, 4);
    const points = panel.attributes.position;
    for (let i = 0; i < points.count; i++) {
      const p = point(points.getX(i), points.getY(i));
      points.setXYZ(i, p.x, p.y, p.z);
    }
    panel.computeVertexNormals();
    panes.push(panel);

    for (const along of [-0.5, 0, 0.5]) {
      const side = along < 0 ? start : end;
      const joined = along !== 0 && merged(side, top);
      const profile = Array.from({ length: 13 }, (_, i) => point(-EDGE + i * WIDTH / 12, along));
      if (!joined || along > 0) rib(profile, along === 0 ? frame : accent, along === 0 ? 0.012 : 0.015);
      if (along !== 0 && !joined) {
        const opening = new THREE.Shape().moveTo(-EDGE, 0);
        for (let i = 1; i < profile.length; i++) {
          const across = -EDGE + i * WIDTH / 12;
          opening.lineTo(across, yAt(across, along));
        }
        opening.closePath();
        const cap = new THREE.ShapeGeometry(opening);
        if (axis === 'x') cap.rotateY(Math.PI / 2).translate(along, roofY, 0);
        else cap.translate(0, roofY, along);
        panes.push(cap);
      }
    }
    for (const across of [-0.27, 0, 0.27]) {
      rib([-0.5, -0.25, 0, 0.25, 0.5].map(along => point(across, along)), frame, 0.009);
    }
  } else {
    pane(WIDTH, WIDTH, 0, roofY, 0, 0, -Math.PI / 2);
    box(frame, WIDTH, 0.020, 0.021, 0, roofY, 0);
    box(frame, 0.021, 0.020, WIDTH, 0, roofY, 0);
  }

  const pendantY = concourse ? columnHeight - 0.09 : roofY - 0.14;
  const cordTop = vaultSide !== undefined ? stationRoofHeight(vaultSide, 0, 0) : roofY + (ctx?.coveredSection ? 0 : vault?.rise ?? 0);
  const cordBottom = pendantY + 0.012;
  box(accent, 0.010, cordTop - cordBottom, 0.010, 0, (cordTop + cordBottom) / 2, 0);
  batch.add(accent, new THREE.CylinderGeometry(0.031, 0.052, 0.027, 12), { pos: [0, pendantY, 0] });
  batch.add(sharedLampMaterial, new THREE.SphereGeometry(0.035, 10, 8), { pos: [0, pendantY - 0.03, 0] });
  if (!concourse && (seed % 3 !== 0 || !ctx?.upperSection)) {
    const soil = pastelMaterial(0xa16a52);
    const leaf = pastelMaterial(0x659675);
    const side = seed % 2 === 0 ? -1 : 1;
    const x = side * 0.31;
    const z = -side * 0.26;
    batch.add(soil, new THREE.CylinderGeometry(0.077, 0.060, 0.087, 9), { pos: [x, 0.076, z] });
    for (const angle of [-0.55, 0.12, 0.65]) {
      batch.add(leaf, new THREE.SphereGeometry(0.062, 7, 5), {
        pos: [x + angle * 0.09, 0.18 - Math.abs(angle) * 0.035, z],
        scale: [0.47, 1.18, 0.42], rot: [0, 0, -angle]
      });
    }
  }

  SIDES.forEach(({ dx, dz, angle }, side) => {
    const flag = 1 << side;
    const bridge = ctx?.glassBridges?.find(link => link.side === flag);
    const place = (material: THREE.Material, span: number, height: number, depth: number, along: number, y: number, out: number) => {
      box(material, dx ? depth : span, height, dx ? span : depth,
        dx * out + dz * along, y, dz * out + dx * along);
    };
    const glassAt = (width: number, height: number, along: number, y: number, out: number) => {
      pane(width, height, dx * out + dz * along, y, dz * out + dx * along, angle);
    };

    for (let k = 0; k < level; k++) {
      if (merged(side, k)) continue;
      if (concourse && k === 0) {
        const stationSide = Boolean((ctx!.stationHallLinks ?? 0) & flag);
        const street = !stationSide && Boolean((ctx!.stationHallDoors ?? 0) & flag);
        const eave = vaultSide === undefined ? step : STATION_EAVE;
        if (stationSide || street) {
          // Keep the entire passage width clear from the street to the platform.
          for (const along of [-0.395, 0.395]) {
            place(plinth, 0.142, 0.075, 0.052, along, 0.057, EDGE);
            glassAt(0.13, eave - 0.12, along, (eave + 0.065) / 2, EDGE);
          }
          const spring = street ? 0.29 : 0.33;
          const rise = street && vaultSide !== undefined ? 0.135 : moon ? 0.19 : 0.095;
          const arch = Array.from({ length: 13 }, (_, i) => {
            const a = i * Math.PI / 12;
            const along = 0.326 * Math.cos(a);
            return new THREE.Vector3(dx * EDGE + dz * along, spring + rise * Math.sin(a), dz * EDGE + dx * along);
          });
          rib(arch, frame, moon ? 0.032 : 0.021);
          for (const along of [-0.326, 0.326]) place(frame, moon ? 0.064 : 0.036, spring, 0.048, along, spring / 2, EDGE);
          if (street) {
            const signY = vaultSide === undefined ? 0.452 : 0.484;
            place(frame, 0.40, 0.072, 0.033, 0, signY, EDGE + 0.011);
            const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.377, 0.064), stationSignMaterial());
            sign.position.set(dx * 0.511, signY, dz * 0.511);
            sign.rotation.y = angle;
            hall.add(sign);
            const gable = vaultSide !== undefined && vaultSide % 2 === side % 2;
            const clockY = gable ? (moon ? 0.763 : 0.702) : signY;
            const clockAlong = clockY === signY ? 0.33 : 0;
            const clock = (radius: number, material: THREE.Material, out: number) => {
              const geometry = new THREE.CylinderGeometry(radius, radius, 0.018, 20).rotateX(Math.PI / 2);
              batch.add(material, geometry, { pos: [dx * out + dz * clockAlong, clockY, dz * out + dx * clockAlong],
                rot: [0, angle, 0] });
            };
            const clockDepth = clockAlong ? 0.512 : 0.517;
            const large = moon && clockAlong === 0;
            clock(large ? 0.107 : 0.062, accent, clockDepth);
            clock(large ? 0.089 : 0.049, moon ? stationCream() : pastelMaterial(0xece1c9), clockDepth + 0.012);
            if (large) {
              for (let k = 0; k < 12; k++) {
                const a = k * Math.PI / 6;
                const r = k % 3 === 0 ? 0.015 : 0.009;
                place(accent, r, r, 0.006, 0.068 * Math.sin(a), clockY + 0.068 * Math.cos(a), clockDepth + 0.023);
              }
            }
            for (const along of [-0.37, 0.37]) place(sharedLampMaterial, 0.025, 0.053, 0.029, along, 0.295, 0.516);
          }
        } else {
          place(plinth, WIDTH, 0.086, 0.04, 0, 0.056, EDGE);
          for (const along of [-0.32, 0, 0.32]) glassAt(0.30, eave - 0.14, along, (eave + 0.085) / 2, EDGE);
          for (const along of [-0.16, 0.16]) place(frame, 0.018, eave - 0.075, 0.023, along, (eave + 0.075) / 2, EDGE);
          place(accent, WIDTH, 0.011, 0.025, 0, 0.224, EDGE);
        }
        place(frame, WIDTH, 0.025, 0.024, 0, eave - 0.018, EDGE);
        continue;
      }
      const y = k * step;
      const balcony = Boolean((ctx?.glassBalconies?.[k] ?? 0) & flag);
      const mixed = Boolean((ctx?.mixedStoreys?.[k] ?? 0) & flag);
      const retail = Boolean((ctx?.retailPassages?.[k] ?? 0) & flag);
      const open = bridge?.floor === k || balcony || mixed || (k === 0 && !ctx?.upperSection &&
        (side === front || Boolean(((ctx?.arcadeMask ?? 0) | (ctx?.stationHallDoors ?? 0)) & flag)));

      // Light stone band at every floor and under the roof, so storeys read as storeys
      if (k < level - 1) place(plinth, WIDTH + 0.08, 0.05, 0.05, 0, y + step - 0.005, EDGE + 0.012);
      else if (!ctx?.coveredSection) place(plinth, WIDTH + 0.08, 0.036, 0.046, 0, y + step - 0.012, EDGE + 0.01);
      else place(frame, WIDTH, 0.021, 0.027, 0, y + step - 0.01, EDGE);

      if (open) {
        for (const along of [-0.337, 0.337]) {
          glassAt(0.214, step - 0.06, along, y + step / 2, EDGE);
          place(frame, 0.018, 0.235, 0.021, along * 0.68, y + 0.118, EDGE);
        }
        const arch = Array.from({ length: 9 }, (_, i) => {
          const a = i * Math.PI / 8;
          const along = 0.229 * Math.cos(a);
          return new THREE.Vector3(dx * EDGE + dz * along, y + 0.235 + 0.151 * Math.sin(a), dz * EDGE + dx * along);
        });
        rib(arch, accent, 0.015);
        if (retail) {
          place(floorTile, 0.43, 0.032, 0.092, 0, y + 0.016, 0.525);
          place(sharedLampMaterial, 0.15, 0.013, 0.021, 0, y + 0.398, 0.478);
        } else if (mixed) {
          place(floorTile, 0.33, 0.035, 0.18, 0, y + 0.012, 0.54);
          place(frame, 0.36, 0.025, 0.18, 0, y + 0.39, 0.54);
          place(sharedLampMaterial, 0.14, 0.012, 0.025, 0, y + 0.375, 0.52);
        }
      } else {
        glassAt(0.92, step - 0.05, 0, y + step / 2, EDGE);
        place(frame, 0.013, step - 0.035, 0.016, (seed % 2 === 0 ? 1 : -1) * 0.12, y + step / 2, EDGE);
        place(accent, WIDTH, 0.016, 0.026, 0, y + 0.026, EDGE);
        if (k === 0 && side === (front + 2) % 4) {
          deepWindow ??= createDeepWindow(dreamFxUniforms.uTime, dreamFxUniforms.uGlow);
          const window = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.29), deepWindow);
          window.position.set(dx * 0.486, y + 0.23, dz * 0.486);
          window.rotation.y = angle;
          hall.add(window);
          place(frame, 0.29, 0.024, 0.04, 0, y + 0.079, 0.487);
          place(frame, 0.29, 0.024, 0.04, 0, y + 0.381, 0.487);
        }
      }

      if (balcony) {
        place(floorTile, 1, 0.031, 0.255, 0, y - 0.0155, 0.5875);
        place(accent, 1, 0.016, 0.016, 0, y + 0.135, 0.70);
        for (const along of [-0.45, 0, 0.45]) place(frame, 0.013, 0.135, 0.013, along, y + 0.0675, 0.70);
        glassAt(0.96, 0.09, 0, y + 0.071, 0.70);
      }
    }

    if (!bridge?.ownsSpan) return;
    const y = bridge.floor * step;
    place(floorTile, WALKWAY, 0.068, 1.06, 0, y - 0.032, 1);
    pane(WALKWAY, 1.02, dx, y + 0.36, dz, angle, -Math.PI / 2);
    for (const out of [0.52, 1, 1.48]) place(frame, WALKWAY + 0.03, 0.029, 0.034, 0, y + 0.36, out);
    for (const along of [-WALKWAY / 2, WALKWAY / 2]) {
      const x = dx + dz * along, z = dz + dx * along;
      pane(1.02, 0.30, x, y + 0.186, z, angle + Math.PI / 2);
      place(frame, 0.024, 0.023, 1.065, along, y + 0.36, 1);
      place(accent, 0.027, 0.025, 1.055, along, y + 0.09, 1);
      for (const out of [0.52, 1, 1.48]) place(frame, 0.028, 0.36, 0.028, along, y + 0.18, out);
    }
    place(sharedLampMaterial, 0.25, 0.016, 0.04, 0, y + 0.34, 1);
  });

  if (ctx?.courtFountain) {
    box(frame, 0.57, 0.105, 0.57, 0, 0.05, 1);
    const surface = new THREE.Mesh(new THREE.PlaneGeometry(0.51, 0.51), elsewhereMaterial(2));
    surface.rotation.x = -Math.PI / 2;
    surface.position.set(0, 0.105, 1);
    hall.add(surface);
  }

  batch.flushInto(hall);
  addGlazing();
  return root;
}
