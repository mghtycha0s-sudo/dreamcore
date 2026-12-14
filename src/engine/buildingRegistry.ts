import type { AdjacencyContext } from './AdjacencyResolver';
import * as THREE from 'three';
import { buildHouseModuleMesh } from './builders/houseModuleBuilder';
import { buildGlassHallMesh } from './builders/glassHallBuilder';
import { buildShopModule } from './builders/shopModuleBuilder';
import { buildDreamPathMesh } from './builders/dreamPathBuilder';
import { buildDreamGroveMesh } from './builders/natureBuilder';
import { buildCypressTreeMesh, buildPineTreeMesh, buildWillowTreeMesh } from './builders/singleTrees';
import { buildLanternPavilion, buildMoonObservatory } from './builders/dreamLandmarks';
import { buildCrescentObservatory } from './builders/moonObservatory';
import { buildMemoryDoor } from './builders/memoryDoor';
import { buildOpalPavilion } from './builders/opalPavilion';
import { buildDreamChapel } from './builders/chapelBuilder';
import { buildOpalChapel, buildSilentChapel } from './builders/silentChapel';
import { buildSurrealChapel } from './builders/surreal/surrealChapel';
import {
  buildFerrisWheel,
  buildGrandFerrisWheel,
  buildLargeSlidePool,
  buildParkGate,
  buildSlidePool,
  buildSlideTower,
  buildSlideTrack,
  buildSlideTube,
  buildSpiralSlide,
  buildWaveSlides
} from './builders/parkBuilders';
import { buildBuiltCoaster, buildBuiltRibbonCoaster } from './builders/surreal/builtCoaster';
import { buildParkEntrance, buildParkFence } from './builders/parkGateBuilders';
import {
  buildCandyflossStand, buildParkBench, buildParkLantern, buildQueueRail, buildSnackStand
} from './builders/parkFurnitureBuilders';
import { DIVING_TOWER, POOL_TILE, SLIDE_CHANNEL, SLIDE_LARGE_POOL, SLIDE_POOL, SLIDE_TOWER, SLIDE_TUBE } from './slideNetwork';
import { buildDivingTower, buildPoolBasin } from './builders/poolBuilders';
import { buildPoolrooms } from './builders/poolrooms';
import { buildOculusSanctuary } from './builders/templeBuilder';
import { buildPillarRotunda, buildRibPyramid } from './builders/templeProposals';
import { buildDawnTemple } from './builders/dawnTemple';
import { buildSunCourt } from './builders/sunCourt';
import { buildMirrorLighthouse } from './builders/lighthouseBuilder';
import { COASTER_LOOP, COASTER_STATION, COASTER_TRACK } from './coasterNetwork';
import { buildCoasterLoop, buildCoasterStation, buildCoasterTrack } from './builders/coasterBuilders';
import { RAIL_STATION, RAIL_TRACK } from './railNetwork';
import { buildPlayground } from './builders/playgroundBuilder';
import { buildDreamPlayground } from './builders/surreal/dreamPlayground';
import { buildBlossomFerrisWheel, buildBlossomGrandFerrisWheel } from './builders/surreal/blossomWheel';
import { buildReturnWheel } from './builders/surreal/returnWheel';
import { buildBlossomCarousel } from './builders/surreal/blossomCarousel';
import { buildBuiltCarousel } from './builders/surreal/builtCarousel';
import { buildSurrealCarousel } from './builders/surreal/surrealCarousel';
import { buildBuiltSwingRide } from './builders/surreal/builtSwingRide';
import { buildSurrealSwingRide } from './builders/surreal/surrealSwingRide';
import { buildMoonSwingRide } from './builders/surreal/moonSwingRide';
import { buildPorcelainWaveSlides } from './builders/surreal/porcelainWaveSlides';
import { buildBuiltTeacups } from './builders/surreal/builtTeacups';
import { buildSurrealTeacups } from './builders/surreal/surrealTeacups';
import { buildPorcelainTeacups } from './builders/surreal/porcelainTeacups';
import { buildBuiltFerrisWheel, buildBuiltGrandFerrisWheel } from './builders/surreal/builtFerrisWheel';
import { buildSurrealCoaster, buildSurrealRibbonCoaster } from './builders/surreal/surrealCoaster';
import { buildMoonSpiralCoaster } from './builders/surreal/moonSpiralCoaster';
import { buildPorcelainSpiralSlide } from './builders/surreal/porcelainSpiralSlide';
import { buildSurrealFerrisWheel, buildSurrealGrandFerrisWheel } from './builders/surreal/surrealFerrisWheel';
import { buildRailStation, buildRailTrack } from './builders/railBuilders';
import {
  buildDreamBridgeMesh,
  buildDreamDoorMesh,
  buildFloatingOrbMesh,
  buildMonolithArchMesh,
  buildPinkSpireMesh
} from './builders/buildingBuilders';
import {
  buildBlossomTreeMesh,
  BLOSSOM_FORMS,
  buildDreamPoolMesh,
  buildFloatingRockMesh,
  buildHandlessClockMesh,
  buildPearlSphereMesh,
  buildPhoneBoothMesh,
  buildStairTowerMesh,
  buildVendingMachineMesh,
  buildPlainWaterColumn,
  buildWoodenPierMesh
} from './builders/liminalBuilders';

export type BuildingCategory = 'city' | 'decor' | 'nature' | 'water' | 'park' | 'pool';
// 'any' = hovers above meadow or water alike (floating orbs).
export type PlacementRule = 'land' | 'water' | 'shore' | 'any';

export interface BuildingDefinition {
  id: string;
  label: string;
  description: string;
  iconSvg: string;
  category: BuildingCategory;
  footprint: { w: number; d: number };
  placementRule: PlacementRule;
  maxLevel: number;
  providesMoisture?: number;
  isWalkable?: boolean;
  /** Retired from the build menu; already placed ones still load and work. */
  retired?: boolean;
  /** A walkable gate between two solid ends: only the middle tile can be entered. */
  walkableCentreOnly?: boolean;
  /**
   * Open structure the player may walk into in the walk mode (temples, pavilions,
   * playgrounds). The walk camera scans its model for floors and walls.
   */
  walkInside?: boolean;
  /** No decorative rocks or shrubs beside it: they would sit inside the furniture. */
  noGroundDecor?: boolean;
  autoOrientToWater?: boolean;
  autoSpanBanks?: boolean;
  supportsVariantCycle?: boolean;
  /**
   * Variants picked by `seed % variantCount`: a click steps through them in order,
   * a newly placed one starts with the first (the one the preview shows).
   */
  variantCount?: number;
  /**
   * Looks a click stores in `treeForm` and leaves the seed untouched, so that
   * buildings from older saves keep theirs.
   */
  formCount?: number;
  /** Levels are storeys: demolishing removes the top storey first. */
  stackable?: boolean;
  /** Height of the dashed preview box while placing. */
  previewHeight?: number;
  /**
   * Alternative looks the player picks in the build menu (small preview menu).
   * The choice is stored on the building and drawn the same in both views; a
   * click on a placed one then only changes its colour. The first is the default.
   */
  designs?: readonly BuildingDesign[];
  buildMesh: (seed: number, level: number, adjacency?: AdjacencyContext) => THREE.Group;
}

export interface BuildingDesign {
  id: string;
  label: string;
  buildMesh: (seed: number, level: number, adjacency?: AdjacencyContext) => THREE.Group;
  /**
   * No longer offered in the build menu. Buildings that already carry this
   * design keep their look (saves stay valid); new ones cannot pick it.
   */
  hidden?: boolean;
}

const ICON = (d: string) =>
  `<path d="${d}" stroke="currentColor" stroke-width="1.7" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;

/** Queue rails: a path tile with railings, laid over an existing path. */
export const PARK_QUEUE = 'park_queue';

/** Paving that behaves like a dream path (connections, stairs). */
export function isPathType(type: string | undefined): boolean {
  return type === 'dream_path' || type === PARK_QUEUE;
}

/** Whether this placed tile is walkway: a path, queue rails, or a bench / rail crossing set onto a path. */
export function isPathTile(b: { type: string; coveredPaths?: readonly unknown[] } | undefined): boolean {
  return Boolean(b && (isPathType(b.type) || ((b.type === 'park_bench' || b.type === RAIL_TRACK) && b.coveredPaths?.length)));
}

/**
 * A bench on a path backs onto an edge the path does not use, so people can pass.
 * `pathSides` is a grid mask (N=1, E=2, S=4, W=8).
 */
export function benchRotation(rotation: number, pathSides: number): number {
  // The bench's back is on grid side `rotation`: keep it, flip it, then try the others
  const turn = [0, 2, 1, 3].find(t => !(pathSides & (1 << ((rotation + t) % 4)))) ?? 0;
  return (rotation + turn) % 4;
}

// Central Single Source of Truth for all placeable dream structures.
export const BUILDING_REGISTRY: Record<string, BuildingDefinition> = {
  pastel_house: {
    id: 'pastel_house',
    label: 'Wohnmodul',
    description: 'Pastellhaus oder Mondhaus mit rundem Fenster. Pro Geschoss eine Variante wählen und auf freie Felder, Wohnmodule oder Glashallen setzen (bis 4 Geschosse).',
    iconSvg: ICON('M4 20h16V10H4v10zm3-7h3v3H7v-3zm7 0h3v3h-3v-3zM4 10h16M9 20v-3h2v3M14 10V6h6v4'),
    category: 'city',
    footprint: { w: 1, d: 1 },
    placementRule: 'land',
    maxLevel: 4,
    stackable: true,
    supportsVariantCycle: true,
    previewHeight: 0.7,
    designs: [
      { id: 'pastel', label: 'Pastellhaus', buildMesh: buildHouseModuleMesh },
      { id: 'moon', label: 'Mondhaus', buildMesh: (seed, level, context) => buildHouseModuleMesh(seed, level, context, true) }
    ],
    buildMesh: buildHouseModuleMesh
  },
  glass_hall: {
    id: 'glass_hall',
    label: 'Glashalle',
    description: 'Geriffeltes Glas, Galerien und Balkone. Auf eine Glashalle oder ein Wohnmodul klicken, um ein Glasgeschoss aufzusetzen (bis 4 Geschosse). Zwei erhöhte Galerien über einer freien Kachel verbinden sich per Glassteg.',
    iconSvg: ICON('M3 20h18M4 20V9l8-5 8 5v11M4 9h16M4 14h16m-12-5v11m8-11v11m-4-16v16'),
    category: 'city',
    footprint: { w: 1, d: 1 },
    placementRule: 'land',
    maxLevel: 4,
    stackable: true,
    supportsVariantCycle: true,
    previewHeight: 0.73,
    buildMesh: buildGlassHallMesh
  },
  market_shop: {
    id: 'market_shop',
    label: 'Ladenmodul',
    description: 'Café, Blumenladen oder Kiosk. Läden verbinden sich auf derselben Höhe, auch mit einer Glashalle. Darüber passen Wohn- und Glasgeschosse.',
    iconSvg: ICON('M3 9l2-5h14l2 5M3 9v3h18V9H3zm2 3v8h14v-8M8 4l-1 5m5-5v5m4-5l1 5m-8 11v-5h6v5'),
    category: 'city',
    footprint: { w: 1, d: 1 },
    placementRule: 'land',
    maxLevel: 4,
    stackable: true,
    supportsVariantCycle: true,
    previewHeight: 0.54,
    buildMesh: buildShopModule
  },
  pink_spire: {
    id: 'pink_spire',
    label: 'Spire-Turm',
    description: 'Gerippter Retro-Turm in Rosa & Koralle – erneuter Klick erhöht ihn, vier Türme im 2×2 verschmelzen zum Mega-Spire (Land, 1×1)',
    iconSvg: ICON('M12 2l2 6v12h-4V8l2-6zM10 11h4M10 14h4M10 17h4M7 20h10'),
    category: 'decor',
    footprint: { w: 1, d: 1 },
    placementRule: 'land',
    maxLevel: 2,
    supportsVariantCycle: true,
    previewHeight: 2.6,
    buildMesh: buildPinkSpireMesh
  },
  monolith_arch: {
    id: 'monolith_arch',
    walkInside: true,
    label: 'Monolith-Bogen',
    description: 'Übergroßer, glatter Torbogen, aus dessen Innerem warm-oranges Licht schimmert (Land, 2×1)',
    iconSvg: ICON('M4 20V11a8 8 0 0 1 16 0v9h-4v-9a4 4 0 0 0-8 0v9H4z'),
    category: 'decor',
    footprint: { w: 2, d: 1 },
    placementRule: 'land',
    maxLevel: 1,
    supportsVariantCycle: true,
    previewHeight: 2.2,
    buildMesh: buildMonolithArchMesh
  },
  floating_orb: {
    id: 'floating_orb',
    label: 'Schwebender Orb',
    description: 'Warm leuchtende Kugel, die über einem Sockel oder frei über dem Wasser pulsiert (Land & Wasser, 1×1)',
    iconSvg: ICON('M12 4a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9zM8 18h8M10 21h4M12 13v2'),
    category: 'decor',
    footprint: { w: 1, d: 1 },
    placementRule: 'any',
    maxLevel: 1,
    supportsVariantCycle: true,
    previewHeight: 1.5,
    buildMesh: buildFloatingOrbMesh
  },
  dream_door: {
    id: 'dream_door',
    label: 'Tür ins Nichts',
    description: 'Ein fremder Himmel oder ein vertrautes Zimmer mit Regen am Fenster. Mit einem Klick die Variante wechseln (Land, 1×1).',
    iconSvg: ICON('M6 21V4h10v17M6 21h12M16 4l3 2v13l-3 2M13 12h.5M3 21h18'),
    category: 'decor',
    footprint: { w: 1, d: 1 },
    placementRule: 'land',
    maxLevel: 1,
    supportsVariantCycle: true,
    previewHeight: 1.3,
    designs: [
      { id: 'memory', label: 'Tür der Erinnerung', buildMesh: buildMemoryDoor },
      { id: 'classic', label: 'Tür ins Nichts', buildMesh: buildDreamDoorMesh }
    ],
    buildMesh: buildDreamDoorMesh
  },
  dream_path: {
    id: 'dream_path',
    label: 'Traum-Pfad',
    description: 'Glatter Flieder-Steinweg mit leuchtenden Pollern – schließt nahtlos an Bauten an, vier Kacheln bilden einen Platz',
    iconSvg: ICON('M3 19l4-14h10l4 14H3zm2-6h14M6 9h12M7.5 5.5v1M16.5 5.5v1'),
    category: 'city',
    footprint: { w: 1, d: 1 },
    placementRule: 'land',
    maxLevel: 1,
    isWalkable: true,
    supportsVariantCycle: true,
    previewHeight: 0.14,
    buildMesh: buildDreamPathMesh
  },
  dream_bridge: {
    id: 'dream_bridge',
    label: 'Bogenbrücke',
    description: 'Schlichte Stein-Bogenbrücke mit Laternen über Wasserläufe (Wasser, 1×1)',
    iconSvg: ICON('M2 16c4-5 16-5 20 0M2 12h20M5 12v7M19 12v7M5 9v3M19 9v3'),
    category: 'water',
    footprint: { w: 1, d: 1 },
    placementRule: 'water',
    maxLevel: 1,
    isWalkable: true,
    autoSpanBanks: true,
    previewHeight: 0.8,
    buildMesh: buildDreamBridgeMesh
  },
  dream_pool: {
    id: 'dream_pool',
    label: 'Poolcore-Becken',
    description: 'Gekacheltes Becken mit flirrenden Lichtnetzen, nachts von innen beleuchtet – manchmal leer, mit einem vergessenen Orb (Land, 2×2)',
    iconSvg: ICON('M3 8h18v10H3V8zm3 0V5m0 2h3M6 5h3M3 13c2-1.3 4-1.3 6 0s4 1.3 6 0 4-1.3 6 0'),
    category: 'decor',
    footprint: { w: 2, d: 2 },
    placementRule: 'land',
    maxLevel: 1,
    supportsVariantCycle: true,
    previewHeight: 0.5,
    buildMesh: buildDreamPoolMesh
  },
  vending_machine: {
    id: 'vending_machine',
    label: 'Leuchtautomat',
    description: 'Summender Getränkeautomat mitten in der Wiese, Neonschrift in unlesbaren Zeichen (Land, 1×1)',
    iconSvg: ICON('M6 3h12v18H6V3zm2 3h8M8 9h8v6H8V9zm2 0v6m4-6v6M9 18h4'),
    category: 'decor',
    footprint: { w: 1, d: 1 },
    placementRule: 'land',
    maxLevel: 1,
    supportsVariantCycle: true,
    previewHeight: 0.9,
    buildMesh: buildVendingMachineMesh
  },
  phone_booth: {
    id: 'phone_booth',
    label: 'Telefonzelle',
    description: 'Alte Fernsprechzelle in Pastell, der Hörer baumelt noch an seiner Schnur (Land, 1×1)',
    iconSvg: ICON('M5 21h14M7 21V6h10v15M6 6h12M9 6l1-3h4l1 3M10 10h4M10 10v2m4-2v2m-1 0c0 3-2 2-2 5'),
    category: 'decor',
    footprint: { w: 1, d: 1 },
    placementRule: 'land',
    maxLevel: 1,
    supportsVariantCycle: true,
    previewHeight: 1.1,
    buildMesh: buildPhoneBoothMesh
  },
  handless_clock: {
    id: 'handless_clock',
    label: 'Uhr ohne Zeiger',
    description: 'Schlanke Straßenuhr in Pastell mit zwölf Stundenstrichen – Zeiger hatte sie nie (Land, 1×1)',
    iconSvg: ICON('M12 3a6 6 0 1 1 0 12 6 6 0 0 1 0-12zM12 15v6M8 21h8M12 5v1M12 12v1M8 9h1M15 9h1'),
    category: 'decor',
    footprint: { w: 1, d: 1 },
    placementRule: 'land',
    maxLevel: 1,
    supportsVariantCycle: true,
    previewHeight: 1.5,
    buildMesh: buildHandlessClockMesh
  },
  lantern_pavilion: {
    id: 'lantern_pavilion',
    walkInside: true,
    label: 'Laternenpavillon',
    description: 'Offener Pavillon mit Sitzbänken und einer warmen Laterne. Als Opallicht mit schwebendem Keramikring. An zwei Seiten lässt sich ein Traumpfad anschließen.',
    iconSvg: ICON('M2 9l4-4h12l4 4H2zm3 1v9m14-9v9M3 19h18M12 9v3m-2 2l2-2 2 2-2 2z'),
    category: 'decor',
    footprint: { w: 2, d: 2 },
    placementRule: 'land',
    maxLevel: 1,
    supportsVariantCycle: true,
    previewHeight: 1.7,
    designs: [
      { id: 'opal', label: 'Opallicht', buildMesh: buildOpalPavilion },
      { id: 'classic', label: 'Klassisch', buildMesh: buildLanternPavilion, hidden: true }
    ],
    // Older saves have no design field and must keep the original silhouette.
    buildMesh: buildLanternPavilion
  },
  dream_chapel: {
    id: 'dream_chapel',
    walkInside: true,
    label: 'Traumkapelle',
    description: 'Die Opalkapelle hat eine zarte Fensterrose und milchige Seitenfenster. In der Kapelle der Stille leuchtet auch das Dach. Beide gibt es in sechs Farben. Zum Wechseln die ausgewählte Kapelle erneut anklicken.',
    iconSvg: ICON('M12 2l3 5v3l4 3v8H5v-8l4-3V7zM10 21v-3a2 2 0 014 0v3M5 13h14'),
    category: 'decor',
    footprint: { w: 2, d: 3 },
    placementRule: 'land',
    maxLevel: 1,
    supportsVariantCycle: true,
    previewHeight: 2.94,
    designs: [
      { id: 'opal', label: 'Opalkapelle', buildMesh: buildOpalChapel },
      { id: 'silence', label: 'Kapelle der Stille', buildMesh: buildSilentChapel },
      { id: 'classic', label: 'Klassische Kapelle', buildMesh: buildDreamChapel },
      { id: 'echo', label: 'Echo-Monolith', buildMesh: buildSurrealChapel }
    ],
    buildMesh: buildSurrealChapel
  },
  oculus_sanctuary: {
    id: 'oculus_sanctuary',
    walkInside: true,
    label: 'Okulus-Sanktuarium',
    description: 'Wahrzeichen aus pfirsichrosa Stein: Auf einem gestuften Sockel mit vier Freitreppen steht eine Pyramide mit kreisrundem Durchbruch, in dessen Mitte eine leuchtende Kugel schwebt. Ringsum ein Säulengang mit Obelisken und ein stiller Wassergraben mit vier Brücken. Klick: Variante (Türkis-Gold, Korallenrosa mit Begleitkugeln, Perlmutt mit Goldring).',
    iconSvg: ICON('M12 3L4 19h16zM12 15.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5M2 21h20M3 19c0-5 4-8 9-8'),
    category: 'decor',
    footprint: { w: 4, d: 4 },
    placementRule: 'land',
    maxLevel: 1,
    supportsVariantCycle: true,
    noGroundDecor: true,
    previewHeight: 2.6,
    retired: true, // taken out of the build menu; placed ones stay as they are
    buildMesh: buildOculusSanctuary
  },
  rib_pyramid: {
    id: 'rib_pyramid',
    walkInside: true,
    label: 'Tempel',
    description: 'Im Sonnenhof schwebt eine goldene Sonne über dem offenen Dach. Auch als Rippen-Pyramide und Säulenrund wählbar. Erneut auf den ausgewählten Tempel klicken, um die Farbe zu wechseln.',
    iconSvg: ICON('M3 19V4Q7 7 7 15H17Q17 7 21 4V19M8 18h8M2 21h20M12 4v2M8 12a4 4 0 1 1 8 0'),
    category: 'decor',
    footprint: { w: 3, d: 3 },
    placementRule: 'land',
    maxLevel: 1,
    supportsVariantCycle: true,
    noGroundDecor: true,
    previewHeight: 2.52,
    designs: [
      { id: 'sun_court', label: 'Sonnenhof', buildMesh: buildSunCourt },
      { id: 'dawn', label: 'Tempel der Morgenröte', buildMesh: buildDawnTemple, hidden: true },
      { id: 'ribbed', label: 'Rippen-Pyramide', buildMesh: buildRibPyramid },
      { id: 'rotunda', label: 'Säulenrund', buildMesh: buildPillarRotunda }
    ],
    // Older saves have no design field and must keep the original silhouette.
    buildMesh: buildRibPyramid
  },
  pillar_rotunda: {
    id: 'pillar_rotunda',
    walkInside: true,
    label: 'Säulenrund',
    description: 'Tempel-Vorschlag B: sechs gerippte Säulen auf einer runden Plattform tragen einen flachen Ring. In der Mitte schwebt eine Kugel über einem Sockel, ringsum laden Steinbänke die Träumer zum Sitzen ein. Klick: Variante (Rosa, Lachs, Aprikose).',
    iconSvg: ICON('M4 7h16M5 7v11M9.5 7v11M14.5 7v11M19 7v11M3 19h18M12 4.5a1.2 1.2 0 100-.01'),
    category: 'decor',
    footprint: { w: 3, d: 3 },
    placementRule: 'land',
    maxLevel: 1,
    supportsVariantCycle: true,
    noGroundDecor: true,
    previewHeight: 1.6,
    retired: true, // now the Tempel design 'rotunda'; placed ones stay as they are
    buildMesh: buildPillarRotunda
  },
  moon_observatory: {
    id: 'moon_observatory',
    walkInside: true,
    label: 'Mondobservatorium',
    description: 'Die Sichelwarte trägt eine schwebende Mondsichel über einer offenen Perlmuttkuppel mit Sternenhimmel. Erneut auf die ausgewählte Sternwarte klicken, um ihre Farbe zu wechseln.',
    iconSvg: ICON('M3 21h18M5 21v-9h14v9M5 12a7 7 0 0 1 11-6M11 12l6-8 3 2-5 6m-5 9v-4h4v4'),
    category: 'decor',
    footprint: { w: 2, d: 2 },
    placementRule: 'land',
    maxLevel: 1,
    supportsVariantCycle: true,
    previewHeight: 2.26,
    designs: [
      { id: 'crescent', label: 'Sichelwarte', buildMesh: buildCrescentObservatory },
      { id: 'classic', label: 'Klassische Sternwarte', buildMesh: buildMoonObservatory, hidden: true }
    ],
    buildMesh: buildMoonObservatory
  },
  stair_tower: {
    id: 'stair_tower',
    label: 'Treppe ins Nirgendwo',
    description: 'Wendeltreppe, die oben einfach aufhört – erneuter Klick lässt sie weiter in den Himmel wachsen (Land, 1×1)',
    iconSvg: ICON('M12 3v18M7 19h5M9 16h7M8 13h5M10 10h6M8 7h5M10 4h4'),
    category: 'decor',
    footprint: { w: 1, d: 1 },
    placementRule: 'land',
    maxLevel: 2,
    supportsVariantCycle: true,
    previewHeight: 1.6,
    buildMesh: buildStairTowerMesh
  },
  pearl_sphere: {
    id: 'pearl_sphere',
    label: 'Versunkene Perle',
    description: 'Riesige Perle, halb in Moos gesunken, die Farben wandern wie auf einer Seifenblase (Land, 2×2)',
    iconSvg: ICON('M4 17a8 8 0 1 1 16 0M2 17h20M9 9.5a3.5 3.5 0 0 1 3-1.5'),
    category: 'decor',
    footprint: { w: 2, d: 2 },
    placementRule: 'land',
    maxLevel: 1,
    supportsVariantCycle: true,
    previewHeight: 1.0,
    buildMesh: buildPearlSphereMesh
  },
  floating_rock: {
    id: 'floating_rock',
    label: 'Schwebefels',
    description: 'Kleine Felsinsel mit Zypresse, die lautlos über Wiese oder Wasser schwebt (Land & Wasser, 1×1)',
    iconSvg: ICON('M5 9h14l-4 8h-6L5 9zm7-6c1.2 2 1.5 3.6 1.5 5h-3c0-1.4.3-3 1.5-5zM9 20h1M14 21h1'),
    category: 'nature',
    footprint: { w: 1, d: 1 },
    placementRule: 'any',
    maxLevel: 1,
    supportsVariantCycle: true,
    previewHeight: 1.8,
    buildMesh: buildFloatingRockMesh
  },
  blossom_tree: {
    id: 'blossom_tree',
    label: 'Blütenbaum',
    description: 'Pastellfarbene Blütenkrone, die sich im Traumwind wiegt – nachts glimmen einzelne Blüten (Land, 1×1). Klick auf den Baum: nächste Variante (Farben und gestaffelte Kronen).',
    iconSvg: ICON('M12 21v-7m0 0l-3-3m3 3l3-2M7 9a3 3 0 0 1 5-3 3 3 0 0 1 5 3 3 3 0 0 1-2 5H9a3 3 0 0 1-2-5z'),
    category: 'nature',
    footprint: { w: 1, d: 1 },
    placementRule: 'land',
    maxLevel: 1,
    providesMoisture: 0.8,
    supportsVariantCycle: true,
    formCount: BLOSSOM_FORMS,
    previewHeight: 1.0,
    buildMesh: buildBlossomTreeMesh
  },
  cypress_tree: {
    id: 'cypress_tree',
    label: 'Zypresse',
    description: 'Ein einzelner schlanker Baum (Land, 1×1). Klick auf den Baum: nächste Variante (Traum, Säule, Salbei, Flieder).',
    iconSvg: ICON('M12 2c2 3 3.200 7 3.200 10.500S14 18 12 18s-3.200-2-3.200-5.500S10 5 12 2zM12 18v4'),
    category: 'nature',
    footprint: { w: 1, d: 1 },
    placementRule: 'land',
    maxLevel: 1,
    providesMoisture: 0.8,
    noGroundDecor: true,
    supportsVariantCycle: true,
    variantCount: buildCypressTreeMesh.variants,
    previewHeight: 1.55,
    buildMesh: buildCypressTreeMesh
  },
  pine_tree: {
    id: 'pine_tree',
    label: 'Pinie',
    description: 'Ein einzelner Baum mit weicher, breiter Krone (Land, 1×1). Klick auf den Baum: nächste Variante (Schirm, hoch und blau, breit und flieder).',
    iconSvg: ICON('M12 22v-9M12 13l-3-3M4 10c0-3 3-4 4-3 1-4 7-4 8 0 2-1 4 1 4 3H4z'),
    category: 'nature',
    footprint: { w: 1, d: 1 },
    placementRule: 'land',
    maxLevel: 1,
    providesMoisture: 0.8,
    noGroundDecor: true,
    supportsVariantCycle: true,
    variantCount: buildPineTreeMesh.variants,
    previewHeight: 1.55,
    buildMesh: buildPineTreeMesh
  },
  willow_tree: {
    id: 'willow_tree',
    label: 'Trauerweide',
    description: 'Herabhängende Zweige, auf freiem Land oder direkt am Ufer (Land, 1×1). Klick auf den Baum: nächste Variante (Salbei, Silberblau, Flieder).',
    iconSvg: ICON('M12 22V9M5 18c-1-9 3-14 7-14s8 5 7 14M8 15c0-4 1-7 4-7s4 3 4 7'),
    category: 'nature',
    footprint: { w: 1, d: 1 },
    placementRule: 'land',
    maxLevel: 1,
    providesMoisture: 0.8,
    noGroundDecor: true,
    supportsVariantCycle: true,
    variantCount: buildWillowTreeMesh.variants,
    previewHeight: 1.4,
    buildMesh: buildWillowTreeMesh
  },
  water_column: {
    id: 'water_column',
    label: 'Wassersäule',
    description: 'Wasser, das in einer Glasröhre nach oben fließt und in einer kleinen Wolke verschwindet (Wasser, 1×1)',
    iconSvg: ICON('M10 21V6m4 15V6M8 4c1-1.5 7-1.5 8 0M10 15l2-2 2 2M10 10l2-2 2 2M5 21h14'),
    category: 'water',
    footprint: { w: 1, d: 1 },
    placementRule: 'water',
    maxLevel: 1,
    supportsVariantCycle: true,
    previewHeight: 2.8,
    buildMesh: buildPlainWaterColumn
  },
  mirror_lighthouse: {
    id: 'mirror_lighthouse',
    label: 'Spiegel-Leuchtturm',
    description: 'Schlanker, gerippter Pastellturm im Wasser mit roségoldenen Spiegelringen, Galerie und Laterne. An der Spitze schwebt eine warm leuchtende Kugel, die sich langsam dreht (Wasser, 1×1). Klick: Variante (Rosa, Flieder, Lachs).',
    iconSvg: ICON('M10 21l1-12h2l1 12M9.5 9h5M12 3.5a2 2 0 100 4 2 2 0 000-4M5 21h14M7 6l-2-1M17 6l2-1'),
    category: 'water',
    footprint: { w: 1, d: 1 },
    placementRule: 'water',
    maxLevel: 1,
    supportsVariantCycle: true,
    previewHeight: 3.2,
    buildMesh: buildMirrorLighthouse
  },
  wooden_pier: {
    id: 'wooden_pier',
    label: 'Holzsteg',
    description: 'Verwitterter Bootssteg mit Laterne, manchmal liegt ein leeres Ruderboot daneben (Wasser, 1×1)',
    iconSvg: ICON('M8 3v18M16 3v18M8 6h8M8 10h8M8 14h8M8 18h8M3 20c1.5-1 3-1 4.5 0'),
    category: 'water',
    footprint: { w: 1, d: 1 },
    placementRule: 'water',
    maxLevel: 1,
    isWalkable: true,
    supportsVariantCycle: true,
    previewHeight: 0.4,
    buildMesh: buildWoodenPierMesh
  },
  [POOL_TILE]: {
    id: POOL_TILE,
    label: 'Becken',
    description: 'Pool-Kacheln ziehen wie Wege: Nebeneinander werden sie ein Becken, so groß und verwinkelt du willst. Rutschen können hineinmünden.',
    iconSvg: ICON('M3 7h18v10H3zM3 12c2-1.5 4 1.5 6 0s4 1.5 6 0 4 1.5 6 0M8 7v10M16 7v10'),
    category: 'pool',
    footprint: { w: 1, d: 1 },
    placementRule: 'land',
    maxLevel: 1,
    noGroundDecor: true,
    previewHeight: 0.24,
    buildMesh: buildPoolBasin
  },
  poolrooms: {
    id: 'poolrooms',
    label: 'Poolrooms',
    description: 'Offene Schwimmhalle mit scheinbar endlosen Bogengängen und einem schwebenden Lichtring. Mit R drehen. Erneut auf die ausgewählte Halle klicken, um ihre Farbe zu wechseln.',
    iconSvg: ICON('M2 14V4h20v10M3 13v-3a4 4 0 0 1 8 0v3m2 0v-3a4 4 0 0 1 8 0v3M2 16q2-2 5 0t5 0 5 0 5 0M2 20q2-2 5 0t5 0 5 0 5 0'),
    category: 'pool',
    footprint: { w: 4, d: 3 },
    placementRule: 'land',
    maxLevel: 1,
    noGroundDecor: true,
    supportsVariantCycle: true,
    previewHeight: 1.84,
    buildMesh: buildPoolrooms
  },
  [DIVING_TOWER]: {
    id: DIVING_TOWER,
    label: 'Sprungturm',
    description: 'Plattform und Sprungbrett, die über das Becken ragen. Neben ein Becken setzen, der Turm dreht sich zum Wasser.',
    iconSvg: ICON('M5 21V5m4 16V5M5 5h4m0 3h9M5 12h4M5 17h4M13 15h7M13 18c1.5 1 3 1 4.5 0s3-1 4.5 0'),
    category: 'pool',
    footprint: { w: 1, d: 1 },
    placementRule: 'land',
    maxLevel: 1,
    supportsVariantCycle: true,
    previewHeight: 1.3,
    buildMesh: buildDivingTower
  },
  [SLIDE_TOWER]: {
    id: SLIDE_TOWER,
    label: 'Rutschenturm',
    description: 'Start einer eigenen Wasserrutsche. Die Höhe passt sich der Strecke und dem Gelände an.',
    iconSvg: ICON('M3 21h18M6 21V6h9m-9 4h3m-3 4h3m-3 4h3m0-16h7l3 4H6zM15 6c0 3 6 2 6 7'),
    category: 'pool',
    footprint: { w: 1, d: 1 },
    placementRule: 'land',
    maxLevel: 1,
    supportsVariantCycle: true,
    previewHeight: 1.95,
    buildMesh: buildSlideTower
  },
  [SLIDE_CHANNEL]: {
    id: SLIDE_CHANNEL,
    label: 'Rutschenrinne',
    description: 'Offene Rinne ziehen. Kurven, Gefälle und Stützen entstehen entlang der Strecke. Schließt auch an geschlossene Röhren an.',
    iconSvg: ICON('M3 5h4c6 0 2 9 8 9h6m-18-5h4c3 0 0 9 8 9h6m-14-1v4m9-3v3'),
    category: 'pool',
    footprint: { w: 1, d: 1 },
    placementRule: 'any',
    maxLevel: 1,
    previewHeight: 0.63,
    buildMesh: buildSlideTrack
  },
  [SLIDE_TUBE]: {
    id: SLIDE_TUBE,
    label: 'Rutschenröhre',
    description: 'Geschlossene, lichtdurchlässige Röhre ziehen. Kann mitten in eine offene Rinnenstrecke übergehen.',
    iconSvg: ICON('M3 5h4c6 0 2 9 8 9h6m-18-5h4c3 0 0 9 8 9h6M3 5v4m18 5v4M9 10l3-1m1 6l3-1'),
    category: 'pool',
    footprint: { w: 1, d: 1 },
    placementRule: 'any',
    maxLevel: 1,
    previewHeight: 0.72,
    buildMesh: buildSlideTube
  },
  [SLIDE_POOL]: {
    id: SLIDE_POOL,
    label: 'Auslaufbecken',
    description: 'Ende für eine eigene Wasserrutsche. Das Wasser läuft, sobald die Rinne den Turm mit dem Becken verbindet.',
    iconSvg: ICON('M3 11c0-3 4-5 9-5s9 2 9 5-4 5-9 5-9-2-9-5zm0 0v3c0 3 4 5 9 5s9-2 9-5v-3m-14 0c2-2 3 2 5 0s3-2 5 0'),
    category: 'pool',
    footprint: { w: 1, d: 1 },
    placementRule: 'land',
    maxLevel: 1,
    previewHeight: 0.36,
    buildMesh: buildSlidePool
  },
  [SLIDE_LARGE_POOL]: {
    id: SLIDE_LARGE_POOL,
    label: 'Großes Auslaufbecken',
    description: 'Tiefblaues Becken mit markiertem Einlauf. Mit R drehen und die Rutsche am Einlauf anschließen.',
    iconSvg: ICON('M2 12c0-3 5-6 10-6s10 3 10 6-5 6-10 6S2 15 2 12zm3 1c2-3 3-3 5 0s3 3 5 0 3-3 5 0M6 4l3 4'),
    category: 'pool',
    footprint: { w: 2, d: 2 },
    placementRule: 'land',
    maxLevel: 1,
    previewHeight: 0.39,
    buildMesh: buildLargeSlidePool
  },
  park_spiral_slide: {
    id: 'park_spiral_slide',
    label: 'Spiralrutsche',
    description: 'Eine glänzende Rutsche windet sich um eine beleuchtete Säule und mündet ins eigene Becken. Bei der Porzellanschnecke schraubt sich eine Porzellanröhre mit Perlmutt-Innenseite um einen weichen Turm mit opalem Dach.',
    iconSvg: ICON('M7 3h7a4 4 0 010 8H9a2 2 0 000 4h6a3 3 0 013 3v2M7 3v17m-3 0h16'),
    category: 'pool',
    footprint: { w: 2, d: 3 },
    placementRule: 'land',
    maxLevel: 1,
    supportsVariantCycle: true,
    previewHeight: 2.4,
    designs: [
      // What was built before the picker (same in both views, as slides without a design)
      { id: 'classic', label: 'Spiralrutsche', buildMesh: buildSpiralSlide },
      { id: 'porcelain', label: 'Porzellanschnecke', buildMesh: buildPorcelainSpiralSlide }
    ],
    buildMesh: buildSpiralSlide
  },
  park_wave_slides: {
    id: 'park_wave_slides',
    label: 'Wellenrutschen',
    description: 'Zwei nebeneinanderliegende Wasserbahnen mit gemeinsamem Auslaufbecken. Bei den Porzellanwellen gleiten drei glasierte Bahnen in ruhigen Wellen von einem Starthäuschen mit opalem Oberlicht in ein Becken mit Perlmuttrand.',
    iconSvg: ICON('M4 5c6-1 4 6 8 6s3 8 8 8M4 9c4 0 2 6 6 6s3 5 5 5m-11 0h16'),
    category: 'pool',
    footprint: { w: 2, d: 3 },
    placementRule: 'land',
    maxLevel: 1,
    supportsVariantCycle: true,
    previewHeight: 1.9,
    designs: [
      // What was built before the picker (same as wave slides without a design)
      { id: 'classic', label: 'Wellenrutschen', buildMesh: buildWaveSlides },
      { id: 'porcelain', label: 'Porzellanwellen', buildMesh: buildPorcelainWaveSlides }
    ],
    buildMesh: buildWaveSlides
  },
  park_coaster: {
    id: 'park_coaster',
    label: 'Achterbahn',
    description: 'Eine Rundstrecke mit drei Wagen für Träumer. Als Turmbahn fährt sie als Acht durch einen Torturm, als Portalbahn auf einem rosé Schienenband durch leuchtende Ringe, als Mondspirale um einen Perlmuttmond.',
    iconSvg: ICON('M3 17c5 0 4-10 8-10s3 9 10 9M3 20h18M7 20v-6m4 6V7m4 13v-7m4 7v-4'),
    category: 'park',
    footprint: { w: 4, d: 3 },
    placementRule: 'land',
    maxLevel: 1,
    supportsVariantCycle: true,
    previewHeight: 2.85,
    designs: [
      { id: 'tower', label: 'Turmbahn', buildMesh: buildBuiltCoaster },
      { id: 'portal_ribbon', label: 'Portalbahn', buildMesh: buildSurrealRibbonCoaster },
      { id: 'moon_spiral', label: 'Mondspirale', buildMesh: buildMoonSpiralCoaster },
      // Not chosen by the player; only kept so built ones keep their look
      { id: 'portal', label: 'Portalbahn · klassische Schiene', buildMesh: buildSurrealCoaster, hidden: true },
      { id: 'tower_ribbon', label: 'Turmbahn · Schienenband', buildMesh: buildBuiltRibbonCoaster, hidden: true }
    ],
    buildMesh: buildSurrealCoaster
  },
  [COASTER_STATION]: {
    id: COASTER_STATION,
    label: 'Achterbahn-Station',
    description: 'Bahnsteig mit Zug für eine eigene Achterbahn. Mit R drehen, dann die Schienen als Rundkurs zurück zur Station ziehen.',
    iconSvg: ICON('M3 20h18M4 20V9l8-5 8 5v11M4 14h16M8 14v-3h3v3m2 0v-3h3v3'),
    category: 'park',
    footprint: { w: 1, d: 1 },
    placementRule: 'land',
    maxLevel: 1,
    previewHeight: 0.9,
    // The station's design decides the look of its whole circuit (track and loops follow it).
    designs: [
      { id: 'classic', label: 'Klassische Schiene', buildMesh: buildCoasterStation },
      { id: 'ribbon', label: 'Schienenband', buildMesh: (seed, level, ctx) => buildCoasterStation(seed, level, ctx, true) }
    ],
    buildMesh: buildCoasterStation
  },
  [COASTER_TRACK]: {
    id: COASTER_TRACK,
    label: 'Achterbahnschiene',
    description: 'Schienen ziehen. Ist der Rundkurs geschlossen, entstehen Lifthügel und Abfahrten von selbst, und der Zug fährt los.',
    iconSvg: ICON('M3 17c5 0 4-10 8-10s3 9 10 9M3 20h18M7 20v-6m4 6V7m4 13v-7'),
    category: 'park',
    footprint: { w: 1, d: 1 },
    placementRule: 'any',
    maxLevel: 1,
    previewHeight: 0.5,
    buildMesh: buildCoasterTrack
  },
  [COASTER_LOOP]: {
    id: COASTER_LOOP,
    label: 'Looping',
    description: 'Auf ein gerades Stück Achterbahnschiene setzen: Der Zug fährt einmal kopfüber im Kreis. Am besten nach einer Abfahrt.',
    iconSvg: ICON('M3 19h6c0-4-4-6-4-10a5 5 0 0110 0c0 4-4 6-4 10h6M3 22h18'),
    category: 'park',
    footprint: { w: 1, d: 1 },
    placementRule: 'any',
    maxLevel: 1,
    previewHeight: 0.95,
    buildMesh: buildCoasterLoop
  },
  [RAIL_TRACK]: {
    id: RAIL_TRACK,
    label: 'Bahngleis',
    description: 'Gleise ziehen wie Wege. Über Terrassenkanten steigt die Strecke sanft an, über tieferem Gelände läuft sie auf einem Viadukt.',
    iconSvg: ICON('M8 2l-3 20M16 2l3 20M6.5 7h11M6 12h12M5.5 17h13'),
    category: 'city',
    footprint: { w: 1, d: 1 },
    placementRule: 'any',
    maxLevel: 1,
    previewHeight: 0.3,
    buildMesh: buildRailTrack
  },
  [RAIL_STATION]: {
    id: RAIL_STATION,
    label: 'Bahnhof',
    description: 'Mit R drehen und ins Gleis setzen. Eine angrenzende eingeschossige Glashalle auf gleicher Höhe bildet einen Glasbahnhof. Ein Klick wechselt zwischen zwei Schwebehöhen der Uhr und einem freien Dach. Der Zug hält an jedem Bahnhof seiner Strecke.',
    iconSvg: ICON('M3 10l9-6 9 6M5 10v9h14v-9M3 21h18M9 19v-5h6v5'),
    category: 'city',
    footprint: { w: 1, d: 1 },
    placementRule: 'land',
    maxLevel: 1,
    previewHeight: 0.7,
    buildMesh: buildRailStation
  },
  park_ferris_wheel: {
    id: 'park_ferris_wheel',
    label: 'Riesenrad',
    description: 'Pastellfarbenes Rad mit zehn hängenden Gondeln, in denen Träumer mitfahren. Nachts zeichnet eine Lichterkette den Radkranz nach.',
    iconSvg: ICON('M12 3a8 8 0 100 16 8 8 0 000-16zm0 0v16M4 11h16M6.3 5.3l11.4 11.4m0-11.4L6.3 16.7M8 21l4-10 4 10'),
    category: 'park',
    footprint: { w: 3, d: 2 },
    placementRule: 'land',
    maxLevel: 1,
    supportsVariantCycle: true,
    previewHeight: 2.8,
    designs: [
      { id: 'original', label: 'Riesenrad', buildMesh: buildFerrisWheel },
      { id: 'return', label: 'Saturnrad', buildMesh: seed => buildReturnWheel(seed, false) },
      { id: 'blossom', label: 'Blütenrad', buildMesh: buildBlossomFerrisWheel },
      { id: 'arch', label: 'Bogenrad', buildMesh: buildBuiltFerrisWheel },
      { id: 'moon', label: 'Mondrad', buildMesh: buildSurrealFerrisWheel }
    ],
    buildMesh: buildFerrisWheel
  },
  park_ferris_wheel_large: {
    id: 'park_ferris_wheel_large',
    label: 'Großes Riesenrad',
    description: 'Ein hohes Rad mit sechzehn Gondeln, das ganz langsam über den Park hinausdreht. Weithin sichtbar, nachts ein leuchtender Ring.',
    iconSvg: ICON('M12 2a8 8 0 100 16 8 8 0 000-16zm0 0v16M4 10h16M6.3 4.3l11.4 11.4m0-11.4L6.3 15.7M6 22l6-12 6 12M3 22h18'),
    category: 'park',
    footprint: { w: 4, d: 3 },
    placementRule: 'land',
    maxLevel: 1,
    supportsVariantCycle: true,
    previewHeight: 4.2,
    designs: [
      { id: 'original', label: 'Riesenrad', buildMesh: buildGrandFerrisWheel },
      { id: 'return', label: 'Saturnrad', buildMesh: seed => buildReturnWheel(seed, true) },
      { id: 'blossom', label: 'Blütenrad', buildMesh: buildBlossomGrandFerrisWheel },
      { id: 'arch', label: 'Bogenrad', buildMesh: buildBuiltGrandFerrisWheel },
      { id: 'moon', label: 'Mondrad', buildMesh: buildSurrealGrandFerrisWheel }
    ],
    buildMesh: buildGrandFerrisWheel
  },
  park_carousel: {
    id: 'park_carousel',
    label: 'Karussell',
    description: 'Unter einem gestreiften Pastelldach galoppieren Pferdchen auf goldenen Stangen, innen schaukeln Mondsicheln. Nachts leuchtet jeder Bogen am Dachrand. Das Blütenkarussell trägt eine flache Blüte aus Creme und Rosé mit einem opalen Herz.',
    iconSvg: ICON('M3 9l9-5 9 5H3zm9-5V2m0 7v11M7 9v8m10-8v8M4 17h6m4 0h6M5 21h14'),
    category: 'park',
    footprint: { w: 2, d: 2 },
    placementRule: 'land',
    maxLevel: 1,
    supportsVariantCycle: true,
    previewHeight: 2,
    designs: [
      // What was built before the picker: the Markisenkarussell in Surreal-Test,
      // the striped original in Original (same as carousels without a design)
      {
        id: 'classic', label: 'Karussell',
        buildMesh: buildBuiltCarousel
      },
      { id: 'star', label: 'Sternenkarussell', buildMesh: buildSurrealCarousel },
      { id: 'blossom', label: 'Blütenkarussell', buildMesh: buildBlossomCarousel }
    ],
    buildMesh: buildBuiltCarousel
  },
  park_swing_ride: {
    id: 'park_swing_ride',
    label: 'Kettenkarussell',
    description: 'Zehn Sitze an Ketten. Die Krone steigt am Turm empor, und die Träumer fliegen im weiten Bogen hinaus. In der Mondwiege trägt ein schlanker Turm eine opale Mondsichel mit einer leuchtenden Perle, die Träumer schweben in Blütenkelchen unter einem schmalen Porzellanring.',
    iconSvg: ICON('M4 8l8-5 8 5H4zm8 0v13M8 21h8M6 8l-3 8m15-8l3 8M1 16h4m14 0h4'),
    category: 'park',
    footprint: { w: 2, d: 2 },
    placementRule: 'land',
    maxLevel: 1,
    supportsVariantCycle: true,
    previewHeight: 2,
    designs: [
      // What was built before the picker: the Markisen-Kettenflieger in Surreal-Test,
      // the lacquered original in Original (same as swing rides without a design)
      {
        id: 'classic', label: 'Kettenkarussell',
        buildMesh: buildBuiltSwingRide
      },
      { id: 'float', label: 'Schwebeschaukel', buildMesh: buildSurrealSwingRide },
      { id: 'moon', label: 'Mondwiege', buildMesh: buildMoonSwingRide }
    ],
    buildMesh: buildBuiltSwingRide
  },
  park_teacups: {
    id: 'park_teacups',
    label: 'Teetassen',
    description: 'Fünf große Tassen kreisen um eine Teekanne und drehen sich dabei um sich selbst. Beim Teekränzchen drehen sich vier Porzellantassen mit Goldrand auf einer großen Untertasse, in der Mitte steht eine Teekanne auf einem Stövchen, darüber schwebt ein leuchtender Dampfring.',
    iconSvg: ICON('M4 10h13v2a6.5 6.5 0 01-13 0v-2zm13 1h1a2.5 2.5 0 010 5h-2.5M3 21h16M8 7c-1.2-1.4 1.2-2.6 0-4m5 4c-1.2-1.4 1.2-2.6 0-4'),
    category: 'park',
    footprint: { w: 2, d: 2 },
    placementRule: 'land',
    maxLevel: 1,
    supportsVariantCycle: true,
    previewHeight: 0.7,
    designs: [
      // What was built before the picker: the Teehaus-Tassen in Surreal-Test,
      // the lacquered original in Original (same as teacups without a design)
      {
        id: 'classic', label: 'Teetassen',
        buildMesh: buildBuiltTeacups
      },
      { id: 'moon_bowls', label: 'Mondschalen', buildMesh: buildSurrealTeacups },
      { id: 'porcelain', label: 'Teekränzchen', buildMesh: buildPorcelainTeacups }
    ],
    buildMesh: buildBuiltTeacups
  },
  park_gate: {
    id: 'park_gate',
    label: 'Parktor',
    retired: true, // replaced by the 3×1 Park-Eingangstor
    description: 'Gepflasterter Eingang mit einem fremden Himmel im Oberlicht. Kann direkt auf Traumpfaden stehen und verbindet Wege vor und hinter dem Bogen.',
    iconSvg: ICON('M3 21h18M5 21V10m14 11V10M5 10c3-4 11-4 14 0M3 7l2-4 2 4H3zm14 0l2-4 2 4h-4z'),
    category: 'park',
    footprint: { w: 2, d: 1 },
    placementRule: 'land',
    maxLevel: 1,
    isWalkable: true,
    supportsVariantCycle: true,
    previewHeight: 1.6,
    buildMesh: buildParkGate
  },
  park_entrance: {
    id: 'park_entrance',
    label: 'Park-Eingangstor',
    description: 'Zwei Kassenhäuschen unter einem Bogen mit Mond und Sternen. Durch die mittlere Kachel führt der Weg; sie kann direkt auf Traumpfaden stehen. Zäune schließen seitlich an.',
    iconSvg: ICON('M2 21h20M4 21v-8h4v8m8 0v-8h4v8M4 13C5 3 19 3 20 13M8 13c1-5 7-5 8 0M12 3v2'),
    category: 'park',
    footprint: { w: 3, d: 1 },
    placementRule: 'land',
    maxLevel: 1,
    isWalkable: true,
    walkableCentreOnly: true,
    supportsVariantCycle: true,
    previewHeight: 2,
    buildMesh: buildParkEntrance
  },
  park_fence: {
    id: 'park_fence',
    label: 'Parkzaun',
    description: 'Pastellgeländer mit runden Pfostenkappen. Als Linie ziehen; Ecken, Abzweige und Enden entstehen von selbst und schließen ans Parktor an.',
    iconSvg: ICON('M5 21V8m7 13V8m7 13V8M3 12h18M3 17h18M5 4v1m7-1v1m7-1v1'),
    category: 'park',
    footprint: { w: 1, d: 1 },
    placementRule: 'land',
    maxLevel: 1,
    previewHeight: 0.5,
    buildMesh: buildParkFence
  },
  park_snack: {
    id: 'park_snack',
    label: 'Imbissbude',
    description: 'Kleiner Pastellkiosk mit gestreifter Markise, Tresen und Tafel. Träumer vom Weg kommen an den Tresen.',
    iconSvg: ICON('M3 10l2-5h14l2 5H3zm2 0v11m14-11v11M5 15h14M8 15v6m8-6v6M9 5l-1 5m7-5l1 5M12 5V3'),
    category: 'park',
    footprint: { w: 1, d: 1 },
    placementRule: 'land',
    maxLevel: 1,
    supportsVariantCycle: true,
    noGroundDecor: true,
    previewHeight: 0.65,
    buildMesh: buildSnackStand
  },
  park_candyfloss: {
    id: 'park_candyfloss',
    label: 'Zuckerwattestand',
    description: 'Wagen mit großer Glasschale, rosa und blauen Wattewolken am Stiel und einer kleinen Lampe.',
    iconSvg: ICON('M4 14h16v4H4v-4zm3 6a1.5 1.5 0 100-.1m10 .1a1.5 1.5 0 100-.1M8 14c-4-1-3-6 1-6 0-5 7-5 7 0 4 0 4 5 0 6M12 14v-3'),
    category: 'park',
    footprint: { w: 1, d: 1 },
    placementRule: 'land',
    maxLevel: 1,
    supportsVariantCycle: true,
    noGroundDecor: true,
    previewHeight: 0.8,
    buildMesh: buildCandyflossStand
  },
  [PARK_QUEUE]: {
    id: PARK_QUEUE,
    label: 'Schlangengitter',
    description: 'Warteschlangen-Geländer. Über Traumpfade ziehen: Die Gasse biegt und verzweigt sich von selbst und bleibt begehbar.',
    iconSvg: ICON('M3 7h14v10H7M3 7v-2m7 2V5m7 2V5M7 17v-2m7 4v-2M3 12h9'),
    category: 'park',
    footprint: { w: 1, d: 1 },
    placementRule: 'land',
    maxLevel: 1,
    isWalkable: true,
    noGroundDecor: true,
    previewHeight: 0.3,
    buildMesh: buildQueueRail
  },
  park_playground: {
    id: 'park_playground',
    walkInside: true,
    label: 'Traum-Spielplatz',
    description: 'Kletterturm mit Rutsche, Schaukel, Wippe und Sandkasten in Pastellputz. Träumer schaukeln, wippen und ruhen auf den Bänken.',
    iconSvg: ICON('M4 21L7 6h7l3 15M8.5 6v8m4-8v8M7.5 14h2m2.5 0h2M3 21h18M17 21c0-3 2-4 4-4'),
    category: 'park',
    footprint: { w: 2, d: 2 },
    placementRule: 'land',
    maxLevel: 1,
    supportsVariantCycle: true,
    noGroundDecor: true,
    previewHeight: 0.85,
    buildMesh: buildPlayground,
    designs: [
      { id: 'classic', label: 'Traum-Spielplatz', buildMesh: buildPlayground },
      { id: 'garden', label: 'Kindheitsgarten', buildMesh: buildDreamPlayground }
    ]
  },
  park_bench: {
    id: 'park_bench',
    label: 'Parkbank',
    description: 'Pastellbank für zwei Träumer. Neben dem Weg oder direkt darauf, dann rückt sie an den Rand. Mit R drehen.',
    iconSvg: ICON('M3 14h18M3 17h18M5 17v4m14-4v4M5 14V7h14v7M5 10h14'),
    category: 'park',
    footprint: { w: 1, d: 1 },
    placementRule: 'land',
    maxLevel: 1,
    supportsVariantCycle: true,
    noGroundDecor: true,
    previewHeight: 0.35,
    buildMesh: buildParkBench
  },
  park_lantern: {
    id: 'park_lantern',
    label: 'Parklaterne',
    description: 'Schlanke Pastelllaterne, die abends warm leuchtet.',
    iconSvg: ICON('M9 21h6M12 21V10M9 10h6l1-5H8l1 5zm-1-5l4-3 4 3'),
    category: 'park',
    footprint: { w: 1, d: 1 },
    placementRule: 'land',
    maxLevel: 1,
    supportsVariantCycle: true,
    noGroundDecor: true,
    previewHeight: 0.95,
    buildMesh: buildParkLantern
  },
  dream_grove: {
    id: 'dream_grove',
    label: 'Zypressenhain',
    description: 'Ein kleiner Hain aus Zypressen, Pinien und Büschen. Lässt die Wiese satter wachsen (Land, 1×1). Klick auf den Hain: nächste Variante.',
    iconSvg: ICON('M12 2c2.2 3.5 3 7 3 10s-1.3 5-3 5-3-2-3-5 .8-6.5 3-10zM12 17v4M6 21V11c-1.5 2-2 4-2 5.5S5 19 6 19M18 21v-8c1.5 2 2 3.5 2 4.5'),
    category: 'nature',
    footprint: { w: 1, d: 1 },
    placementRule: 'land',
    maxLevel: 1,
    providesMoisture: 1.6,
    supportsVariantCycle: true,
    previewHeight: 1.3,
    buildMesh: buildDreamGroveMesh
  }
};

export function getBuildingDefinition(id: string): BuildingDefinition | undefined {
  return Object.hasOwn(BUILDING_REGISTRY, id) ? BUILDING_REGISTRY[id] : undefined;
}

export function getAllBuildingDefinitions(): BuildingDefinition[] {
  return Object.values(BUILDING_REGISTRY);
}

/** A design id that this type offers, or undefined (then its default look). */
export function validDesign(type: string, design: unknown): string | undefined {
  const designs = getBuildingDefinition(type)?.designs;
  return typeof design === 'string' && designs?.some(d => d.id === design) ? design : undefined;
}

export function isKnownBuildingType(id: string): boolean {
  return getBuildingDefinition(id) !== undefined;
}

export function getEffectiveFootprint(
  def: BuildingDefinition,
  rotation: number
): { w: number; d: number } {
  const r = ((rotation % 4) + 4) % 4;
  if (r % 2 === 1) {
    return { w: def.footprint.d, d: def.footprint.w };
  }
  return { w: def.footprint.w, d: def.footprint.d };
}

/** Whether Träumer can walk on the footprint tile at offset (dx, dz) from the anchor. */
export function isWalkableTile(
  def: BuildingDefinition,
  rotation: number,
  dx: number,
  dz: number
): boolean {
  if (!def.isWalkable) return false;
  if (!def.walkableCentreOnly) return true;
  const { w, d } = getEffectiveFootprint(def, rotation);
  return dx === Math.floor(w / 2) && dz === Math.floor(d / 2);
}

/** Base height a structure stands on: water structures sit at the water plane. */
export function isWaterBased(def: BuildingDefinition): boolean {
  return def.placementRule === 'water';
}
