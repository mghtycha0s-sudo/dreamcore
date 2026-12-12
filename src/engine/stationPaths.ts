import { GRID_SIZE, cellIndex, isInsideGrid, storeyType, type PlacedBuilding } from '../state/worldState';
import { getBuildingDefinition, isPathTile, isWalkableTile } from './buildingRegistry';
import { COASTER_SIDES as SIDES } from './coasterNetwork';
import { RAIL_STATION, crossingPathSides, isRailCrossing, type RailRoute } from './railNetwork';

/** Walking distance in tile steps from the station to the centre of the gate. */
const PARK_FORECOURT_DISTANCE = 4;

export interface StationLayout {
  platformSide: number;
  accessSides: number;
  halls: number;
  vaultSide?: number;
  counters: number;
  park: boolean;
  deckHeight: number;
}

export interface StationPaths {
  edges: Uint8Array;
  stations: Map<number, StationLayout>;
  hallDoors: Map<number, number>;
  hallLinks: Map<number, number>;
  hallVaults: Map<number, number>;
  counterSides: Map<number, number>;
  forecourts: Set<number>;
}

/** Resolve physical openings first, then trace the same pedestrian edges the residents use. */
export function resolveStationPaths(buildings: readonly PlacedBuilding[], occupancy: ReadonlyMap<number, string>,
  rails: ReadonlyMap<string, RailRoute>, levels?: readonly number[]): StationPaths {
  const size = GRID_SIZE * GRID_SIZE;
  const openings = new Uint8Array(size);
  const edges = new Uint8Array(size);
  const byId = new Map(buildings.map(b => [b.id, b]));
  const owner = (i: number) => byId.get(occupancy.get(i) ?? '');
  const level = (i: number) => levels?.[i] ?? 0;
  const neighbor = (i: number, side: number) => {
    const [dx, dz] = SIDES[side];
    const x = i % GRID_SIZE + dx, z = Math.floor(i / GRID_SIZE) + dz;
    return isInsideGrid(x, z) ? cellIndex(x, z) : -1;
  };
  const gates: number[] = [];
  const stations = new Map<number, StationLayout>();
  const hallDoors = new Map<number, number>();
  const hallLinks = new Map<number, number>();
  const hallVaults = new Map<number, number>();
  const counterSides = new Map<number, number>();
  const forecourts = new Set<number>();
  for (const [i, id] of occupancy) {
    const b = byId.get(id)!;
    const def = getBuildingDefinition(b.type)!;
    if (!isPathTile(b) && !isWalkableTile(def, b.rotation, i % GRID_SIZE - b.gridX, Math.floor(i / GRID_SIZE) - b.gridZ)) continue;
    const gate = b.type === 'park_gate' || b.type === 'park_entrance';
    // A level crossing is only walked across the rails
    openings[i] = gate || b.type === 'dream_bridge' ? (b.rotation % 2 ? 10 : 5)
      : isRailCrossing(b) ? crossingPathSides(rails.get(b.id)) : 15;
    if (gate) gates.push(i);
  }
  for (const b of buildings) {
    if (b.type !== RAIL_STATION) continue;
    const i = cellIndex(b.gridX, b.gridZ);
    const front = (b.rotation + 2) % 4;
    const deckHeight = (rails.get(b.id)?.height ?? 0.05) - 0.015;
    let halls = 0, counters = 0;
    for (let side = 0; side < 4; side++) {
      const j = neighbor(i, side), next = owner(j);
      if (!next || level(i) !== level(j) || deckHeight > 0.16) continue;
      const flag = 1 << ((side + 2) % 4);
      switch (storeyType(next, 0)) {
        case 'glass_hall':
          halls |= 1 << side;
          hallLinks.set(j, (hallLinks.get(j) ?? 0) | flag);
          break;
        case 'market_shop':
          counters |= 1 << side;
          counterSides.set(j, (counterSides.get(j) ?? 0) | flag);
          break;
      }
    }
    const rear = (front + 2) % 4;
    const annex = halls | counters;
    const platformSide = !(annex & (1 << front)) && (annex & (1 << rear)) ? rear : front;
    stations.set(i, { platformSide, accessSides: annex, halls, counters, park: false, deckHeight });
    // A public approach can meet either end or either side of the tracks.
    openings[i] = 15;
  }
  for (const [i, station] of stations) {
    const front = station.platformSide;
    for (const side of [front, (front + 2) % 4, (front + 1) % 4, (front + 3) % 4]) {
      if (!(station.halls & (1 << side))) continue;
      const hall = neighbor(i, side);
      if (owner(hall)?.level !== 1) continue;
      const other = hallVaults.get(hall);
      if (other !== undefined && other % 2 !== side % 2) continue;
      station.vaultSide = side;
      hallVaults.set(hall, (side + 2) % 4);
      break;
    }
  }
  for (const [i, doors] of hallLinks) {
    let mask = doors;
    for (let side = 0; side < 4; side++) {
      const j = neighbor(i, side);
      if (j >= 0 && !stations.has(j) && !hallLinks.has(j) && level(i) === level(j) &&
        (openings[j] & (1 << ((side + 2) % 4)))) mask |= 1 << side;
    }
    hallDoors.set(i, mask);
    openings[i] = mask;
  }
  for (const i of occupancy.keys()) {
    for (let side = 0; side < 4; side++) {
      if (!(openings[i] & (1 << side))) continue;
      const j = neighbor(i, side);
      if (j < 0 || !(openings[j] & (1 << ((side + 2) % 4)))) continue;
      const a = owner(i)!, b = owner(j)!;
      if (a.type === RAIL_STATION && b.type === RAIL_STATION) continue;
      if (a.type === 'dream_bridge' || b.type === 'dream_bridge') {
        if (a.type !== 'dream_bridge' && level(i) !== 0 || b.type !== 'dream_bridge' && level(j) !== 0) continue;
      } else if (level(i) !== level(j) && !(Math.abs(level(i) - level(j)) === 1 && isPathTile(a) && isPathTile(b) &&
        !isRailCrossing(a) && !isRailCrossing(b))) continue;
      edges[i] |= 1 << side;
    }
  }
  // Only gates with a way through can form a forecourt with a nearby station.
  const queue = gates.filter(i => edges[i] === openings[i]);
  const seen = new Set(queue);
  const distance = new Uint8Array(size);
  const approach = new Map<number, number>();
  for (let k = 0; k < queue.length; k++) {
    const i = queue[k];
    const station = stations.get(i);
    if (station) { station.park = true; continue; }
    if (distance[i] >= PARK_FORECOURT_DISTANCE) continue;
    for (let side = 0; side < 4; side++) {
      if (!(edges[i] & (1 << side))) continue;
      const j = neighbor(i, side);
      if (!seen.has(j)) {
        const path = owner(i)?.type === 'dream_path' ? i : approach.get(i);
        if (path !== undefined) {
          if (stations.has(j)) forecourts.add(path);
          if (hallDoors.has(j)) approach.set(j, path);
        }
        distance[j] = distance[i] + 1;
        seen.add(j);
        queue.push(j);
      }
    }
  }
  // A plain stop retains its existing waiting spot on the adjoining street.
  for (const [i, station] of stations) {
    station.accessSides |= edges[i];
    if (!station.halls && !station.counters && !station.park) {
      stations.delete(i);
      for (let side = 0; side < 4; side++) {
        const j = neighbor(i, side);
        if (j >= 0) edges[j] &= ~(1 << ((side + 2) % 4));
      }
      edges[i] = 0;
    }
  }
  return { edges, stations, hallDoors, hallLinks, hallVaults, counterSides, forecourts };
}
