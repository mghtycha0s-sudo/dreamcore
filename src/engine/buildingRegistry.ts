import type { AdjacencyContext } from './AdjacencyResolver';
import * as THREE from 'three';
import { buildSandstonePathMesh } from './builders/sandstonePathBuilder';
import { buildPalmGroveMesh } from './builders/natureBuilder';
import {
  buildCanalBridgeMesh,
  buildColumnTempleMesh,
  buildMarketplaceMesh,
  buildMudHouseMesh,
  buildNileDockMesh,
  buildOasisFarmMesh,
  buildObeliskMesh,
  buildPyramidMesh,
  buildSphinxMesh
} from './builders/buildingBuilders';

export type BuildingCategory = 'city' | 'monument' | 'nature' | 'water';
export type PlacementRule = 'land' | 'water' | 'shore';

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
  spawnsResidents?: number;
  autoOrientToWater?: boolean;
  autoSpanBanks?: boolean;
  supportsVariantCycle?: boolean;
  buildMesh: (seed: number, level: number, adjacency?: AdjacencyContext) => THREE.Group;
}

// Central Single Source of Truth for all placeable structures.
export const BUILDING_REGISTRY: Record<string, BuildingDefinition> = {
  mud_house: {
    id: 'mud_house',
    label: 'Lehmhaus',
    description: 'Lehmziegel-Wohnhaus mit Flachdach, Leiter & buntem Sonnensegel (Land, 1×1)',
    iconSvg:
      '<path d="M4 20h16V9.5L18 6H6L4 9.5V20zm5.5-6h5v6h-5v-6zM7 10h2.5v2H7v-2zm7.5 0H17v2h-2.5v-2z" stroke="currentColor" stroke-width="1.7" fill="none" stroke-linejoin="round"/>',
    category: 'city',
    footprint: { w: 1, d: 1 },
    placementRule: 'land',
    maxLevel: 1,
    spawnsResidents: 2,
    supportsVariantCycle: true,
    buildMesh: buildMudHouseMesh
  },
  marketplace: {
    id: 'marketplace',
    label: 'Marktplatz',
    description: 'Bunter Basar mit Stoffzelten, Teppichen, Gewürzkörben & Amphoren (Land, 2×1)',
    iconSvg:
      '<path d="M3 10l2-5h14l2 5M4 10v9h16v-9M9 19v-5h6v5M3 10c1.5 2 3.5 2 5 0 1.5 2 3.5 2 5 0 1.5 2 3.5 2 5 0 1.2 1.6 2.3 1.8 3 0" stroke="currentColor" stroke-width="1.65" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
    category: 'city',
    footprint: { w: 2, d: 1 },
    placementRule: 'land',
    maxLevel: 1,
    spawnsResidents: 1,
    supportsVariantCycle: true,
    buildMesh: buildMarketplaceMesh
  },
  sandstone_path: {
    id: 'sandstone_path',
    label: 'Sandstein-Weg',
    description: 'Gepflasterter Weg mit automatischen Anschlüssen. Vier Wegkacheln bilden einen Dorfplatz.',
    iconSvg: '<path d="M3 19l4-14h10l4 14H3zm2-6h14M6 9h12m-7-4v4m3 0v4m-5 0-1 6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>',
    category: 'city',
    footprint: { w: 1, d: 1 },
    placementRule: 'land',
    maxLevel: 1,
    isWalkable: true,
    supportsVariantCycle: true,
    buildMesh: buildSandstonePathMesh
  },
  canal_bridge: {
    id: 'canal_bridge',
    label: 'Kanalbrücke',
    description: 'Geschwungene Sandstein-Bogenbrücke über Kanäle (Wasser, 1×1)',
    iconSvg:
      '<path d="M2 16c4-5 16-5 20 0M2 12c4-5 16-5 20 0M5 10v7M12 8.5v7M19 10v7" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round"/>',
    category: 'water',
    footprint: { w: 1, d: 1 },
    placementRule: 'water',
    maxLevel: 1,
    isWalkable: true,
    autoSpanBanks: true,
    buildMesh: buildCanalBridgeMesh
  },
  nile_dock: {
    id: 'nile_dock',
    label: 'Nil-Anlegestelle',
    description: 'Holzsteg mit Kisten, Amphoren & Sonnensegel direkt am Ufer (Ufer, 1×2)',
    iconSvg:
      '<path d="M3 16h18M6 16v4M12 16v4M18 16v4M5 12h8l-1-4H6l-1 4zm9 1h4v3h-4v-3z" stroke="currentColor" stroke-width="1.7" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
    category: 'water',
    footprint: { w: 1, d: 2 },
    placementRule: 'shore',
    maxLevel: 1,
    spawnsResidents: 1,
    autoOrientToWater: true,
    supportsVariantCycle: true,
    buildMesh: buildNileDockMesh
  },
  obelisk: {
    id: 'obelisk',
    label: 'Obelisk',
    description: 'Schlanker Sandstein-Monolith auf gestuftem Sockel (Land, 1×1)',
    iconSvg:
      '<path d="M12 3l2.2 3.2L15 18H9l.8-11.8L12 3zm-4.5 15h9v3h-9v-3z" stroke="currentColor" stroke-width="1.7" fill="none" stroke-linejoin="round"/>',
    category: 'monument',
    footprint: { w: 1, d: 1 },
    placementRule: 'land',
    maxLevel: 1,
    supportsVariantCycle: true,
    buildMesh: buildObeliskMesh
  },
  column_temple: {
    id: 'column_temple',
    label: 'Säulentempel',
    description: 'Eingangspylon, Papyrus-Säulenreihe & zwei flackernde Feuerschalen (Land, 2×2)',
    iconSvg:
      '<path d="M3 20h18M5 20V9l2-4h2l1 15M19 20V9l-2-4h-2l-1 15M9.5 11h5M12 11v9" stroke="currentColor" stroke-width="1.7" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
    category: 'monument',
    footprint: { w: 2, d: 2 },
    placementRule: 'land',
    maxLevel: 1,
    buildMesh: buildColumnTempleMesh
  },
  sphinx: {
    id: 'sphinx',
    label: 'Sphinx',
    description: 'Monumentale Löwenstatue mit Pharaonenhaupt, Nemes-Kopftuch & Opferstele (Land, 2×1)',
    iconSvg:
      '<path d="M3 19h18v-2H3v2zm2-2v-3c0-1.5 1.2-2.5 3-2.5h4l1.5-4.5c.4-1.2 1.5-2 2.8-2 1.5 0 2.7 1.2 2.7 2.7V13h1.5c.8 0 1.5.7 1.5 1.5V17H5z" stroke="currentColor" stroke-width="1.65" fill="none" stroke-linejoin="round"/>',
    category: 'monument',
    footprint: { w: 2, d: 1 },
    placementRule: 'land',
    maxLevel: 1,
    isWalkable: false,
    buildMesh: buildSphinxMesh
  },
  pyramid: {
    id: 'pyramid',
    label: 'Pyramide',
    description: 'Monumentalgrab (Land, 3×3) – erneuter Klick baut bis Stufe 3 aus!',
    iconSvg:
      '<path d="M12 4L3 19h18L12 4zm0 0l4 15M9.2 9h5.6" stroke="currentColor" stroke-width="1.7" fill="none" stroke-linejoin="round"/>',
    category: 'monument',
    footprint: { w: 3, d: 3 },
    placementRule: 'land',
    maxLevel: 3,
    buildMesh: buildPyramidMesh
  },
  oasis_farm: {
    id: 'oasis_farm',
    label: 'Oasen-Acker',
    description: 'Fruchtbare Getreide- & Gemüsefurchen mit Bewässerungsrinne (Land, 1×1)',
    iconSvg:
      '<path d="M3 19h18M4 15c2-2 4-2 6 0s4 2 6 0 3-1.5 4-.5M7 12V7m0 0L5 9m2-2l2 2m5 3V6m0 0l-2 2m2-2l2 2m4 4V8" stroke="currentColor" stroke-width="1.7" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
    category: 'nature',
    footprint: { w: 1, d: 1 },
    placementRule: 'land',
    maxLevel: 1,
    providesMoisture: 1.4,
    supportsVariantCycle: true,
    buildMesh: buildOasisFarmMesh
  },
  palm_grove: {
    id: 'palm_grove',
    label: 'Palmenhain',
    description: 'Prozeduraler Dattelpalmenhain – spendet sanfte Oasenfeuchtigkeit (Land, 1×1)',
    iconSvg:
      '<path d="M12 21v-9m0 0c-2-4-6-5-8-3 2-1 5 0 8 3zm0 0c2-4 6-5 8-3-2-1-5 0-8 3zm0 0c-1-5-4-8-7-8 3 1 5 4 7 8zm0 0c1-5 4-8 7-8-3 1-5 4-7 8z" stroke="currentColor" stroke-width="1.7" fill="none" stroke-linecap="round"/>',
    category: 'nature',
    footprint: { w: 1, d: 1 },
    placementRule: 'land',
    maxLevel: 1,
    providesMoisture: 2.4,
    supportsVariantCycle: true,
    buildMesh: buildPalmGroveMesh
  }
};

export function getBuildingDefinition(id: string): BuildingDefinition | undefined {
  const key = id === 'market' ? 'marketplace' : id === 'temple' ? 'column_temple' : id;
  return Object.hasOwn(BUILDING_REGISTRY, key) ? BUILDING_REGISTRY[key] : undefined;
}

export function getAllBuildingDefinitions(): BuildingDefinition[] {
  return Object.values(BUILDING_REGISTRY);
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
