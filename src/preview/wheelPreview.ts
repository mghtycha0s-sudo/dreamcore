import * as THREE from 'three';
// Load the registry first, in the same order as the game, so the builder modules
// (which import each other) initialise without a circular-import error
import '../engine/buildingRegistry';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { dreamFxUniforms } from '../engine/builders/buildingBuilders';
import { buildFerrisWheel, buildGrandFerrisWheel } from '../engine/builders/parkBuilders';
import { buildLightFerrisWheel, buildLightGrandFerrisWheel, buildLightWheelWithSpokes } from '../engine/builders/surreal/lightFerrisWheel';
import { buildArchLightWheel, buildBuiltFerrisWheel, buildBuiltGrandFerrisWheel, buildWatersideLightWheel, buildWatersideWheel } from '../engine/builders/surreal/builtFerrisWheel';
import { buildSurrealFerrisWheel, buildSurrealGrandFerrisWheel } from '../engine/builders/surreal/surrealFerrisWheel';
import { buildBlossomWheel } from '../engine/builders/surreal/blossomWheel';
import { buildReturnWheel, returnWheelColors } from '../engine/builders/surreal/returnWheel';

/*
 * Riesenrad-Vorschau (dev page `riesenrad-vorschau.html`): every wheel design
 * side by side, each with its colour variants, big or small, by day or night,
 * so the user can choose. Reads and writes nothing of the game's state.
 */

interface Model {
  name: string;
  note: string;
  colors: string[];
  build(seed: number, big: boolean): THREE.Group;
}

const HOUSE = ['Lachs', 'Pfirsich', 'Rosa'];
const waterside: Model = {
  name: 'Bogenrad · Ufer', note: 'Heller Putz, farbige Ringe und warm leuchtende Bullaugen.',
  colors: ['Seeglas', 'Aprikose', 'Lavendel', 'Muschel', 'Perlmutt'],
  build: buildWatersideWheel
};
const watersideLight: Model = {
  name: 'Ufer-Rad · Leicht', note: 'Ufer-Rad mit hellerem Turm und Innenring, ohne Sockel-Tablett: nur eine kleine Bühne zwischen den Türmen.',
  colors: ['Seeglas', 'Aprikose', 'Lavendel', 'Muschel', 'Perlmutt'],
  build: buildWatersideLightWheel
};
const archLight: Model = {
  name: 'Bogenrad · Leicht', note: 'Bogenrad in seinen Hausfarben, aber ohne Sockel-Tablett: nur eine kleine Bühne zwischen den Türmen.',
  colors: ['Lachs', 'Pfirsich', 'Rosa', 'Perlmutt'],
  build: buildArchLightWheel
};
const blossom: Model = {
  name: 'Blütenrad', note: 'Im Spiel: geschwungene Porzellanspeichen, Glaskabinen und ein leuchtender Mond in der Mitte.',
  colors: ['Lachs', 'Pfirsich', 'Rosa', 'Perlmutt'],
  build: buildBlossomWheel
};
const returnWheel: Model = {
  name: 'Saturnrad', note: 'Ein offener Perlmuttring über den Arkaden. Ein Lichtpunkt umkreist die schwebende Perle.',
  colors: returnWheelColors,
  build: buildReturnWheel
};
const MODELS: Model[] = [
  {
    name: 'Original', note: 'Im Spiel: das ursprüngliche Riesenrad.', colors: ['Rosa/Flieder', 'Flieder/Blau', 'Mint/Pfirsich'],
    build: (seed, big) => (big ? buildGrandFerrisWheel(seed) : buildFerrisWheel(seed))
  },
  {
    name: 'Mondrad', note: 'Im Spiel: mystischer Entwurf mit Perlmuttkugeln und Gold.', colors: ['Rosé', 'Flieder', 'Pfirsich'],
    build: (seed, big) => (big ? buildSurrealGrandFerrisWheel(seed, 1) : buildSurrealFerrisWheel(seed, 1))
  },
  {
    name: 'Lichterrad', note: 'Studie: Original-Form in Putz und Hausfarben.', colors: [...HOUSE, 'Perlmutt'],
    build: (seed, big) => (big ? buildLightGrandFerrisWheel(seed, 1) : buildLightFerrisWheel(seed, 1))
  },
  {
    name: 'Lichterrad · Kräftige Speichen', note: 'Lichterrad mit halb so vielen, dicken Putz-Speichen und kleinem Innenring.',
    colors: [...HOUSE, 'Perlmutt'],
    build: (seed, big) => buildLightWheelWithSpokes(seed, big, 'bold')
  },
  blossom,
  {
    name: 'Bogenrad', note: 'Im Spiel: Putzring mit Fenstern, Rippentürme, Hausfarben und Perlmutt.', colors: [...HOUSE, 'Perlmutt'],
    build: (seed, big) => (big ? buildBuiltGrandFerrisWheel(seed, 1) : buildBuiltFerrisWheel(seed, 1))
  },
  waterside,
  watersideLight,
  archLight,
  returnWheel,
];

const stage = document.getElementById('stage')!;
const panel = document.getElementById('panel')!;

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
stage.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(32, window.innerWidth / window.innerHeight, 0.1, 200);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI * 0.47;

const hemi = new THREE.HemisphereLight(0xfff3ea, 0x8fae80, 1);
const sun = new THREE.DirectionalLight(0xfff0dc, 2.4);
sun.position.set(-8, 14, 9);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 50 });
scene.add(hemi, sun, sun.target);

const ground = new THREE.Mesh(new THREE.PlaneGeometry(220, 220), new THREE.MeshStandardMaterial({ color: 0x86b866, roughness: 0.95 }));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

// A grid of five per row that grows with the number of wheels, so none overlap
const COLS = 5, SPACING_X = 6.2, SPACING_Z = 7.4;
const ROWS = Math.ceil(MODELS.length / COLS);
const slots = MODELS.map((_, i) => {
  const row = Math.floor(i / COLS);
  const inRow = Math.min(COLS, MODELS.length - row * COLS);
  return new THREE.Vector3((i % COLS - (inRow - 1) / 2) * SPACING_X, 0, (row - (ROWS - 1) / 2) * SPACING_Z);
});

const state = { big: true, night: false, focus: -1, seeds: MODELS.map(() => 0) };
const groups: (THREE.Group | null)[] = MODELS.map(() => null);
const labels = MODELS.map(model => {
  const el = document.createElement('div');
  el.className = 'label';
  el.textContent = model.name;
  document.body.appendChild(el);
  return el;
});

function dispose(group: THREE.Group): void {
  group.traverse(obj => {
    if (obj instanceof THREE.Mesh) obj.geometry.dispose();
  });
}

function rebuild(i: number): void {
  const old = groups[i];
  if (old) {
    scene.remove(old);
    dispose(old);
  }
  const group = MODELS[i].build(state.seeds[i], state.big);
  group.position.copy(slots[i]);
  group.traverse(obj => {
    if (obj instanceof THREE.Mesh) obj.castShadow = obj.receiveShadow = true;
  });
  scene.add(group);
  groups[i] = group;
}

function setLight(): void {
  const night = state.night;
  scene.background = new THREE.Color(night ? 0x3a3360 : 0xd9cbe6);
  hemi.intensity = night ? 0.6 : 1;
  hemi.color.set(night ? 0x8f86c8 : 0xfff3ea);
  sun.intensity = night ? 0.7 : 2.4;
  sun.color.set(night ? 0x9d9be0 : 0xfff0dc);
  (ground.material as THREE.MeshStandardMaterial).color.set(night ? 0x4f7258 : 0x86b866);
  dreamFxUniforms.uGlow.value = night ? 1 : 0.2;
  dreamFxUniforms.uMood.value = night ? 0.95 : 0.35;
}

function frameAll(): void {
  state.focus = -1;
  controls.target.set(0, 1.25, 0.65);
  const aspect = (window.innerWidth - panel.offsetWidth - 24) / window.innerHeight;
  const distance = Math.max(24, 50 / Math.max(0.35, aspect) + 4) * (0.6 + 0.12 * ROWS);
  camera.position.set(-0.075, 0.6, 0.8).multiplyScalar(distance).add(controls.target);
}

function frame(i: number): void {
  state.focus = i;
  const p = slots[i];
  controls.target.set(p.x, state.big ? 1.78 : 1.23, p.z);
  const aspect = (window.innerWidth - panel.offsetWidth - 24) / window.innerHeight;
  const scale = (state.big ? 1.15 : 0.86) * Math.max(1, 0.91 / aspect);
  camera.position.set(-3.4, 2.45, 7.7).multiplyScalar(scale).add(controls.target);
}

function setSize(big: boolean): void {
  if (state.big === big) return;
  state.big = big;
  MODELS.forEach((_, i) => rebuild(i));
  if (state.focus >= 0) frame(state.focus);
  renderPanel();
}

function renderPanel(): void {
  panel.innerHTML = '';
  const h = document.createElement('h1');
  h.textContent = 'RIESENRAD-VORSCHAU';
  const hint = document.createElement('p');
  hint.className = 'hint';
  hint.textContent = 'Ziehen dreht die Kamera, Rechtsklick verschiebt, Mausrad zoomt.';
  panel.append(h, hint);

  const row = (items: [string, boolean, () => void][]) => {
    const r = document.createElement('div');
    r.className = 'row';
    for (const [text, on, act] of items) {
      const b = document.createElement('button');
      b.textContent = text;
      if (on) b.className = 'on';
      b.onclick = act;
      r.append(b);
    }
    panel.append(r);
  };
  row([
    ['Groß', state.big, () => setSize(true)],
    ['Klein', !state.big, () => setSize(false)]
  ]);
  row([
    ['Tag', !state.night, () => { state.night = false; setLight(); renderPanel(); }],
    ['Nacht', state.night, () => { state.night = true; setLight(); renderPanel(); }],
    ['Alle zeigen', state.focus < 0, () => { frameAll(); renderPanel(); }]
  ]);

  const featured = [returnWheel, archLight, blossom, waterside, watersideLight];
  const order = [...featured, ...MODELS.filter(model => !featured.includes(model))];
  order.forEach(model => {
    const i = MODELS.indexOf(model);
    const card = document.createElement('div');
    card.className = 'card' + (state.focus === i ? ' focus' : '');
    const name = document.createElement('div');
    name.className = 'name';
    name.textContent = model.name;
    const note = document.createElement('div');
    note.className = 'note';
    note.textContent = model.note;
    const controlsRow = document.createElement('div');
    controlsRow.className = 'controls';
    const count = model.colors.length;
    const label = document.createElement('span');
    label.textContent = model.colors[state.seeds[i] % count];
    const step = (d: number) => {
      state.seeds[i] = (state.seeds[i] + d + count) % count;
      rebuild(i);
      renderPanel();
    };
    const prev = document.createElement('button');
    prev.textContent = '◀';
    prev.onclick = () => step(-1);
    const next = document.createElement('button');
    next.textContent = '▶';
    next.onclick = () => step(1);
    const look = document.createElement('button');
    look.textContent = 'Ansehen';
    look.onclick = () => { frame(i); renderPanel(); };
    controlsRow.append('Farbe', prev, label, next, look);
    card.append(name, note, controlsRow);
    panel.append(card);
    groups[i]!.visible = state.focus < 0 || state.focus === i;
  });
}

MODELS.forEach((_, i) => rebuild(i));
setLight();
function openView(): void {
  if (location.hash === '#bluetenrad') frame(MODELS.indexOf(blossom));
  else if (location.hash === '#saturnrad' || location.hash === '#wiederkehr') frame(MODELS.indexOf(returnWheel));
  else if (location.hash === '#ufer') frame(MODELS.indexOf(waterside));
  else if (location.hash === '#ufer-leicht') frame(MODELS.indexOf(watersideLight));
  else if (location.hash === '#bogen-leicht') frame(MODELS.indexOf(archLight));
  else frameAll();
  renderPanel();
}
openView();
window.addEventListener('hashchange', openView);

function sizeView(): void {
  // Keep the centre of the composition in the free space beside the controls.
  const w = window.innerWidth, h = window.innerHeight;
  camera.setViewOffset(w, h, -(panel.offsetWidth + 24) / 2, 0, w, h);
  renderer.setSize(window.innerWidth, window.innerHeight);
}
sizeView();
window.addEventListener('resize', () => {
  sizeView();
  if (state.focus < 0) frameAll();
});

const clock = new THREE.Clock();
const tmp = new THREE.Vector3();
renderer.setAnimationLoop(() => {
  const t = clock.getElapsedTime();
  dreamFxUniforms.uTime.value = t;
  for (const g of groups) (g?.userData.animateRide as ((e: number) => void) | undefined)?.(t);
  controls.update();
  renderer.render(scene, camera);
  // Labels float above each wheel
  MODELS.forEach((_, i) => {
    tmp.copy(slots[i]).setY(state.big ? 4.3 : 3.1).project(camera);
    const el = labels[i];
    const visible = state.focus < 0 && tmp.z < 1;
    el.style.display = visible ? '' : 'none';
    el.style.left = `${(tmp.x * 0.5 + 0.5) * window.innerWidth}px`;
    el.style.top = `${(-tmp.y * 0.5 + 0.5) * window.innerHeight}px`;
  });
});
