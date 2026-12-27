import * as THREE from 'three';
import type { SharedMaterialKit } from '../../assets/MaterialLibrary';
import { mergeStaticGroupByMaterial } from '../../utils/mergeByMaterial';
import { createSeededRandom } from '../../utils/random';
import { sampleTerrainHeight } from '../WorldFields';

interface SheepActor {
  root: THREE.Group;
  headPivot: THREE.Group;
  phase: number;
  basePitch: number;
}

/**
 * Pastoral low-poly white sheep grazing peacefully in the sunlit green paddock
 * between the Cotswold cottages and the winding river — compiled cleanly to minimize draw calls.
 */
export class PastoralSheep {
  readonly group = new THREE.Group();
  private readonly sheep: SheepActor[] = [];
  private readonly compiledBodies: THREE.Group;
  private readonly disposableGeos: THREE.BufferGeometry[] = [];

  constructor(materials: SharedMaterialKit, seed = 42) {
    this.group.name = 'PastoralSheepFlock';
    const rng = createSeededRandom(seed + 606);

    const tempGeos: THREE.BufferGeometry[] = [];
    const trackTemp = <T extends THREE.BufferGeometry>(g: T): T => {
      tempGeos.push(g);
      return g;
    };

    const bodyGeo = trackTemp(new THREE.IcosahedronGeometry(0.56, 1));
    const puffGeo = trackTemp(new THREE.DodecahedronGeometry(0.36, 0));
    const legGeo = trackTemp(new THREE.BoxGeometry(0.11, 0.46, 0.11));
    const headGeo = trackTemp(new THREE.BoxGeometry(0.34, 0.3, 0.44));
    const earGeo = trackTemp(new THREE.BoxGeometry(0.18, 0.08, 0.1));

    // Shared compiled head geometry per material so grazing heads animate cleanly in tiny draw count
    const headStaging = new THREE.Group();
    const headMesh = new THREE.Mesh(headGeo, materials.sheepFace);
    headMesh.position.set(0, -0.02, 0.2);
    headMesh.castShadow = true;
    headStaging.add(headMesh);
    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(earGeo, materials.sheepFace);
      ear.position.set(side * 0.22, 0.04, 0.12);
      ear.rotation.z = -side * 0.35;
      headStaging.add(ear);
    }
    const woolCap = new THREE.Mesh(puffGeo, materials.sheepWool);
    woolCap.position.set(0, 0.14, 0.08);
    woolCap.scale.set(0.55, 0.4, 0.55);
    headStaging.add(woolCap);
    const compiledHeadPrototype = mergeStaticGroupByMaterial(headStaging, 'SheepHeadProto');
    compiledHeadPrototype.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) this.disposableGeos.push(m.geometry);
    });

    const shadowGeo = new THREE.PlaneGeometry(1.5, 1.5);
    shadowGeo.rotateX(-Math.PI / 2);
    this.disposableGeos.push(shadowGeo);

    // Wide-open sunny green paddock positions matched directly to paper-plane-concept.png
    const specs: Array<[number, number, number, number]> = [
      [-11.8, -13.2, 0.85, 1.08],
      [-8.6, -14.8, -0.55, 1.05],
      [-6.5, -17.5, 1.35, 1.12],
      [-4.2, -16.4, -1.1, 1.0],
      [-10.4, -19.2, 0.35, 0.96],
      [-6.0, -21.2, 2.25, 1.06],
      [-12.5, -17.8, -0.25, 0.98],
      [-7.8, -12.4, 1.75, 0.88],
    ];

    const bodiesStaging = new THREE.Group();
    const shadowInst = new THREE.InstancedMesh(shadowGeo, materials.contactShadow, specs.length);
    shadowInst.name = 'SheepContactShadows';
    const dummy = new THREE.Object3D();

    specs.forEach(([sx, sz, rotY, sc], idx) => {
      const y = sampleTerrainHeight(sx, sz);

      dummy.position.set(sx, y + 0.05, sz);
      dummy.rotation.set(0, rotY, 0);
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      shadowInst.setMatrixAt(idx, dummy.matrix);

      // Static wool body + legs staged into ONE compiled flock mesh (2 draw calls for ALL 8 sheep bodies!)
      const bRoot = new THREE.Group();
      bRoot.position.set(sx, y, sz);
      bRoot.rotation.y = rotY;
      bRoot.scale.setScalar(sc);

      const body = new THREE.Mesh(bodyGeo, materials.sheepWool);
      body.position.set(0, 0.68, 0);
      body.scale.set(0.86, 0.82, 1.28);
      body.castShadow = true;
      body.receiveShadow = true;
      bRoot.add(body);

      const rump = new THREE.Mesh(puffGeo, materials.sheepWool);
      rump.position.set(0, 0.7, -0.45);
      rump.scale.set(1.05, 0.95, 1.0);
      rump.castShadow = true;
      bRoot.add(rump);

      const chest = new THREE.Mesh(puffGeo, materials.sheepWool);
      chest.position.set(0, 0.72, 0.42);
      chest.scale.set(0.95, 0.92, 0.92);
      chest.castShadow = true;
      bRoot.add(chest);

      for (const lx of [-0.22, 0.22]) {
        for (const lz of [-0.34, 0.34]) {
          const leg = new THREE.Mesh(legGeo, materials.sheepFace);
          leg.position.set(lx, 0.23, lz);
          leg.castShadow = true;
          bRoot.add(leg);
        }
      }
      bodiesStaging.add(bRoot);

      // Animated head pivot sharing prototype geometries
      const actorRoot = new THREE.Group();
      actorRoot.position.set(sx, y, sz);
      actorRoot.rotation.y = rotY;
      actorRoot.scale.setScalar(sc);

      const headPivot = compiledHeadPrototype.clone();
      headPivot.position.set(0, 0.72, 0.62);
      const basePitch = rng() > 0.35 ? 0.55 : 0.08;
      headPivot.rotation.x = basePitch;
      actorRoot.add(headPivot);

      this.group.add(actorRoot);
      this.sheep.push({
        root: actorRoot,
        headPivot,
        phase: rng() * Math.PI * 2,
        basePitch,
      });
    });

    shadowInst.instanceMatrix.needsUpdate = true;
    this.group.add(shadowInst);

    this.compiledBodies = mergeStaticGroupByMaterial(bodiesStaging, 'SheepBodiesCompiled');
    this.group.add(this.compiledBodies);

    for (const g of tempGeos) g.dispose();
  }

  update(elapsedSeconds: number): void {
    for (const actor of this.sheep) {
      actor.headPivot.rotation.x =
        actor.basePitch + Math.sin(elapsedSeconds * 1.3 + actor.phase) * 0.16;
    }
  }

  dispose(): void {
    this.compiledBodies.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.isMesh) m.geometry.dispose();
    });
    for (const g of this.disposableGeos) g.dispose();
  }
}
