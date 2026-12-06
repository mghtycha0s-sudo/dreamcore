import * as THREE from 'three';

type Part = THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
interface DrawGroup {
  sources: Part[];
  mesh: THREE.BatchedMesh | THREE.InstancedMesh;
  matrices: THREE.Matrix4[];
}

// Builders already merge primitives by material within a building. Submit those
// meshes together across a neighbourhood, keeping the originals for picking.
export class BuildingBatches {
  readonly root = new THREE.Group();
  private groups = new Map<string, DrawGroup>();

  sync(buildings: THREE.Group, boats: THREE.Group): void {
    const next = new Map<string, Part[]>();
    const gather = (owner: THREE.Object3D, area: string) => {
      owner.traverse(node => {
        if (!(node instanceof THREE.Mesh)) return;
        const part = node as Part;
        const kind = part.userData.instanceKind;
        if (!kind && !part.userData.batchStatic) return;
        const key = [part.material.uuid, kind ?? area, part.castShadow, part.receiveShadow].join('/');
        const list = next.get(key);
        if (list) list.push(part);
        else next.set(key, [part]);
        part.visible = false;
      });
    };
    for (const owner of buildings.children) {
      gather(owner, `${Math.floor(owner.position.x / 16)},${Math.floor(owner.position.z / 16)}`);
    }
    for (const boat of boats.children) gather(boat, 'boats');

    for (const [key, group] of this.groups) {
      const sources = next.get(key);
      if (sources?.length === group.sources.length && sources.every((s, i) => s === group.sources[i])) {
        next.delete(key);
        continue;
      }
      this.root.remove(group.mesh);
      group.mesh.dispose();
      this.groups.delete(key);
    }
    for (const [key, sources] of next) {
      const first = sources[0];
      let mesh: THREE.InstancedMesh | THREE.BatchedMesh;
      if (first.userData.instanceKind) {
        mesh = new THREE.InstancedMesh(first.geometry, first.material, sources.length);
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      } else {
        const vertices = sources.reduce((n, s) => n + s.geometry.attributes.position.count, 0);
        const batch = new THREE.BatchedMesh(sources.length, vertices, 0, first.material);
        batch.sortObjects = false;
        for (const source of sources) batch.addInstance(batch.addGeometry(source.geometry));
        mesh = batch;
      }
      mesh.castShadow = first.castShadow;
      mesh.receiveShadow = first.receiveShadow;
      mesh.frustumCulled = false;
      this.root.add(mesh);
      this.groups.set(key, { mesh, sources, matrices: [] });
    }
  }

  update(): void {
    for (const { mesh, sources, matrices } of this.groups.values()) {
      let changed = false;
      for (let i = 0; i < sources.length; i++) {
        const pose = sources[i].matrixWorld;
        if (matrices[i]?.equals(pose)) continue;
        (matrices[i] ??= new THREE.Matrix4()).copy(pose);
        mesh.setMatrixAt(i, pose);
        changed = true;
      }
      if (changed && mesh instanceof THREE.InstancedMesh) mesh.instanceMatrix.needsUpdate = true;
    }
  }

  dispose(): void {
    for (const { mesh } of this.groups.values()) mesh.dispose();
    this.groups.clear();
    this.root.clear();
  }
}
