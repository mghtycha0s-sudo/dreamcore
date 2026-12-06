import type { WorldSnapshot } from '../state/worldState';
import { cellIndex, isInsideGrid } from '../state/worldState';
import { getBuildingDefinition, getEffectiveFootprint } from './buildingRegistry';

export const N = 1, E = 2, S = 4, W = 8;
const sides = [[0, -1, N], [1, 0, E], [0, 1, S], [-1, 0, W]] as const;
type Role = 'nw' | 'ne' | 'sw' | 'se';

export interface AdjacencyContext {
  rotation: number;
  sameTypeMask: number;
  localSameTypeMask: number;
  isLocalSeedPeak: boolean;
  pathConnectMask: number;
  localPathConnectMask: number;
  plazaNeighborMask: number;
  pavedNeighborMask?: number;
  waterMask: number;
  // Midpoints of actual shared unit edges, in mesh coordinates.
  contacts: { x: number; z: number; side: number; ownsEdge: boolean }[];
  cluster2x2: {
    isPartOf2x2: boolean;
    role: Role | null;
    isAnchor: boolean;
    centerX: number;
    centerZ: number;
    variant: number;
  };
}

function localMask(mask: number, rotation: number): number {
  return ((mask >> rotation) | (mask << (4 - rotation))) & 15;
}

function localPoint(x: number, z: number, rotation: number): [number, number] {
  switch (rotation) {
    case 1: return [z, -x];
    case 2: return [-x, -z];
    case 3: return [-z, x];
    default: return [x, z];
  }
}

const entranceMasks: Record<string, number> = {
  sandstone_path: 15, canal_bridge: N | S, marketplace: S, column_temple: S,
  mud_house: S, nile_dock: E
};

export class AdjacencyResolver {
  readonly occupancy = new Map<number, string>();
  readonly contexts = new Map<string, AdjacencyContext>();

  constructor(world: Pick<WorldSnapshot, 'buildings' | 'waterMask'>) {
    const tiles = world.buildings.flatMap(b => {
      const def = getBuildingDefinition(b.type);
      if (!def) return [];
      const { w, d } = getEffectiveFootprint(def, b.rotation);
      for (let z = b.gridZ; z < b.gridZ + d; z++) {
        for (let x = b.gridX; x < b.gridX + w; x++) {
          if (isInsideGrid(x, z)) this.occupancy.set(cellIndex(x, z), b.id);
        }
      }
      return [{ b, w, d, type: def.id }];
    });
    const byId = new Map(tiles.map(tile => [tile.b.id, tile]));
    const at = (x: number, z: number) => isInsideGrid(x, z)
      ? byId.get(this.occupancy.get(cellIndex(x, z)) ?? '') : undefined;

    for (const { b, w, d, type } of tiles) {
      const ctx: AdjacencyContext = {
        isLocalSeedPeak: true, rotation: b.rotation, sameTypeMask: 0, localSameTypeMask: 0,
        pathConnectMask: 0, localPathConnectMask: 0, plazaNeighborMask: 0, waterMask: 0, contacts: [],
        cluster2x2: { isPartOf2x2: false, role: null, isAnchor: false, centerX: 0, centerZ: 0, variant: 0 }
      };
      for (const [dx, dz, side] of sides) {
        const length = dx ? d : w;
        for (let i = 0; i < length; i++) {
          const x = b.gridX + (dx ? (dx > 0 ? w : -1) : i);
          const z = b.gridZ + (dz ? (dz > 0 ? d : -1) : i);
          if (!isInsideGrid(x, z)) continue;
          if (world.waterMask[cellIndex(x, z)]) ctx.waterMask |= side;
          const other = at(x, z);
          if (!other || other.b.id === b.id) continue;
          if (other.type === type) {
            ctx.sameTypeMask |= side;
            // Break equal-seed ties in reading order, independent of placement order.
            if (other.b.seed > b.seed || (other.b.seed === b.seed &&
              cellIndex(other.b.gridX, other.b.gridZ) < cellIndex(b.gridX, b.gridZ))) {
              ctx.isLocalSeedPeak = false;
            }
            const [lx, lz] = localPoint(x + 0.5 - dx / 2 - b.gridX - w / 2,
              z + 0.5 - dz / 2 - b.gridZ - d / 2, b.rotation);
            ctx.contacts.push({ x: lx, z: lz, side: localMask(side, b.rotation), ownsEdge: side === E || side === S });
          }
          const facing = localMask(localMask(side, 2), other.b.rotation);
          if (other.type === 'sandstone_path') ctx.pavedNeighborMask = (ctx.pavedNeighborMask ?? 0) | side;
          const joinsPaving = type === 'sandstone_path' &&
            (other.type === 'obelisk' || other.type === 'column_temple' || other.type === 'canal_bridge');
          if (joinsPaving || (entranceMasks[other.type] & facing)) ctx.pathConnectMask |= side;
        }
      }
      ctx.isLocalSeedPeak &&= ctx.sameTypeMask !== 0;
      ctx.localSameTypeMask = localMask(ctx.sameTypeMask, b.rotation);
      ctx.localPathConnectMask = localMask(ctx.pathConnectMask, b.rotation);
      this.contexts.set(b.id, ctx);
    }

    // Visit potential intersections in reading order. Four distinct owners also
    // handles rotated rectangular footprints meeting at the same vertex.
    tiles.sort((a, b) => (a.b.gridZ + a.d) - (b.b.gridZ + b.d) || (a.b.gridX + a.w) - (b.b.gridX + b.w));
    for (const nw of tiles) {
      const x = nw.b.gridX + nw.w, z = nw.b.gridZ + nw.d;
      const ne = at(x, z - 1), sw = at(x - 1, z), se = at(x, z);
      if (!ne || !sw || !se) continue;
      const members = [nw, ne, sw, se];
      if (new Set(members).size !== 4 || members.some(t => t.type !== nw.type ||
        this.contexts.get(t.b.id)!.cluster2x2.isPartOf2x2)) continue;
      const roles: Role[] = ['nw', 'ne', 'sw', 'se'];
      const variant = members.reduce((sum, t) => (sum + t.b.seed) & 3, 0);
      members.forEach(({ b, w, d }, i) => {
        const [centerX, centerZ] = localPoint(x - b.gridX - w / 2, z - b.gridZ - d / 2, b.rotation);
        this.contexts.get(b.id)!.cluster2x2 = { isPartOf2x2: true, isAnchor: i === 0,
          role: roles[i], centerX, centerZ, variant: i === 0 && nw.type === 'sandstone_path' ? variant : 0 };
      });
    }

    // A plaza opens its entire common edge to a neighbouring paved tile.
    for (const { b, type } of tiles) {
      const ctx = this.contexts.get(b.id)!;
      if (type !== 'sandstone_path' || !ctx.cluster2x2.isPartOf2x2) continue;
      for (const [dx, dz, side] of sides) {
        const other = at(b.gridX + dx, b.gridZ + dz);
        if (other?.type === type) {
          ctx.plazaNeighborMask |= side;
        }
      }
    }
  }
}
