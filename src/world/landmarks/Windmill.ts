import * as THREE from 'three';
import type { SharedMaterialKit } from '../../assets/MaterialLibrary';
import { mergeStaticGroupByMaterial } from '../../utils/mergeByMaterial';
import { createSeededRandom } from '../../utils/random';
import { LANDMARK_COORDS, sampleTerrainHeight } from '../WorldFields';

/**
 * Iconic hilltop stone-and-plaster English tower windmill with rotating wooden lattice sails
 * and exposed faceted gray rocky hillside outcrops — compiled by material slot (~7 draw calls total!)
 * and dimensioned so ALL 4 sails stand completely clear inside the upper-right sky in the Reference Shot!
 */
export class Windmill {
  readonly group = new THREE.Group();
  readonly sailHub = new THREE.Group();
  private baseAngle = THREE.MathUtils.degToRad(45);
  private readonly compiledParts: THREE.Group[] = [];

  constructor(materials: SharedMaterialKit, seed = 42) {
    this.group.name = 'HillsideWindmill';
    const rng = createSeededRandom(seed + 404);
    const tempGeos: THREE.BufferGeometry[] = [];
    const track = <T extends THREE.BufferGeometry>(g: T): T => {
      tempGeos.push(g);
      return g;
    };

    const wx = LANDMARK_COORDS.windmill.x;
    const wz = LANDMARK_COORDS.windmill.z;
    const wy = sampleTerrainHeight(wx, wz);

    // 1. Static tower + cap + windows assembly
    const towerStaging = new THREE.Group();
    const towerH = 9.4;
    const baseR = 3.25;
    const topR = 2.05;

    const plinth = new THREE.Mesh(
      track(new THREE.CylinderGeometry(baseR + 0.14, baseR + 0.5, 2.3, 12)),
      materials.bridgeStone,
    );
    plinth.position.y = 0.8;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    towerStaging.add(plinth);

    const towerMesh = new THREE.Mesh(
      track(new THREE.CylinderGeometry(topR, baseR, towerH, 12)),
      materials.windmillPlaster,
    );
    towerMesh.position.y = towerH * 0.5 + 1.05;
    towerMesh.castShadow = true;
    towerMesh.receiveShadow = true;
    towerStaging.add(towerMesh);

    const collar = new THREE.Mesh(
      track(new THREE.CylinderGeometry(topR + 0.22, topR + 0.1, 0.5, 12)),
      materials.woodDark,
    );
    collar.position.y = towerH + 1.05;
    collar.castShadow = true;
    towerStaging.add(collar);

    const cap = new THREE.Mesh(
      track(new THREE.ConeGeometry(topR + 0.52, 3.2, 12)),
      materials.windmillCap,
    );
    cap.position.y = towerH + 2.85;
    cap.castShadow = true;
    cap.receiveShadow = true;
    towerStaging.add(cap);

    const finial = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.08, 0.14, 1.15, 6)),
      materials.woodDark,
    );
    finial.position.y = towerH + 4.9;
    towerStaging.add(finial);

    const door = new THREE.Mesh(
      track(new THREE.BoxGeometry(1.18, 2.0, 0.42)),
      materials.woodDark,
    );
    door.position.set(0, 1.85, baseR - 0.18);
    towerStaging.add(door);

    const winGeo = track(new THREE.BoxGeometry(0.78, 1.02, 0.32));
    for (const [wyOff, ang] of [
      [5.4, 0.0],
      [5.4, -1.05],
      [8.0, 0.45],
      [8.0, -0.85],
    ]) {
      const rAtH = THREE.MathUtils.lerp(baseR, topR, (wyOff - 1.05) / towerH);
      const w = new THREE.Mesh(winGeo, materials.woodDark);
      w.position.set(Math.sin(ang) * (rAtH - 0.05), wyOff, Math.cos(ang) * (rAtH - 0.05));
      w.rotation.y = ang;
      towerStaging.add(w);
    }

    const towerRoot = new THREE.Group();
    towerRoot.position.set(wx, wy - 0.75, wz);
    towerRoot.rotation.y = -0.34;
    this.group.add(towerRoot);

    const compiledTower = mergeStaticGroupByMaterial(towerStaging, 'WindmillTowerStatic');
    towerRoot.add(compiledTower);
    this.compiledParts.push(compiledTower);

    // 2. Rotating Wooden Lattice Sail Assembly compiled into 3 draw calls!
    const sailStaging = new THREE.Group();
    const bossGeo = track(new THREE.CylinderGeometry(0.42, 0.5, 1.1, 8));
    bossGeo.rotateX(Math.PI / 2);
    const boss = new THREE.Mesh(bossGeo, materials.woodDark);
    boss.castShadow = true;
    sailStaging.add(boss);

    const sailLength = 8.9;
    const sailWidth = 1.65;
    const sparGeo = track(new THREE.BoxGeometry(0.26, sailLength, 0.22));
    const railGeo = track(new THREE.BoxGeometry(0.13, sailLength * 0.82, 0.11));
    const barGeo = track(new THREE.BoxGeometry(sailWidth, 0.1, 0.08));
    const clothGeo = track(new THREE.PlaneGeometry(sailWidth * 0.78, sailLength * 0.76));

    for (let i = 0; i < 4; i += 1) {
      const blade = new THREE.Group();
      blade.rotation.z = (i * Math.PI) / 2;

      const spar = new THREE.Mesh(sparGeo, materials.woodWarm);
      spar.position.y = sailLength * 0.5;
      spar.castShadow = true;
      blade.add(spar);

      const frame = new THREE.Group();
      frame.position.set(0.46, sailLength * 0.56, 0.05);
      frame.rotation.y = 0.14;

      const leftEdge = new THREE.Mesh(railGeo, materials.woodWarm);
      leftEdge.position.x = -sailWidth * 0.5;
      const rightEdge = new THREE.Mesh(railGeo, materials.woodWarm);
      rightEdge.position.x = sailWidth * 0.5;
      frame.add(leftEdge, rightEdge);

      const rungCount = 10;
      for (let r = 0; r < rungCount; r += 1) {
        const ty = THREE.MathUtils.lerp(-sailLength * 0.39, sailLength * 0.39, r / (rungCount - 1));
        const bar = new THREE.Mesh(barGeo, materials.woodWarm);
        bar.position.y = ty;
        bar.castShadow = true;
        frame.add(bar);
      }

      const cloth = new THREE.Mesh(clothGeo, materials.sailCanvas);
      cloth.position.z = -0.04;
      cloth.castShadow = true;
      frame.add(cloth);

      blade.add(frame);
      sailStaging.add(blade);
    }

    const compiledSails = mergeStaticGroupByMaterial(sailStaging, 'WindmillSailsCompiled');
    this.compiledParts.push(compiledSails);

    this.sailHub.name = 'WindmillSailHub';
    this.sailHub.position.set(0, towerH + 1.95, topR + 0.38);
    this.sailHub.rotation.x = -0.09;
    this.sailHub.rotation.z = this.baseAngle;
    this.sailHub.add(compiledSails);
    towerRoot.add(this.sailHub);

    // 3. Exposed faceted rocky hillside outcrops merged into 1 single draw call
    const rockCompiled = this.buildHillsideRockOutcrops(materials.rockGray, rng, track);
    this.group.add(rockCompiled);
    this.compiledParts.push(rockCompiled);

    for (const g of tempGeos) g.dispose();
  }

  private buildHillsideRockOutcrops(
    rockMat: THREE.MeshStandardMaterial,
    rng: () => number,
    track: <T extends THREE.BufferGeometry>(g: T) => T,
  ): THREE.Group {
    const raw = new THREE.DodecahedronGeometry(1.0, 1);
    const baseRock = track(raw.toNonIndexed());
    raw.dispose();

    const pos = baseRock.getAttribute('position');
    const colors = new Float32Array(pos.count * 3);
    const sunlitTop = new THREE.Color('#e0d8c8');
    const midSlate = new THREE.Color('#b0aca0');
    const deepCrevice = new THREE.Color('#777970');
    const tmp = new THREE.Color();

    for (let i = 0; i < pos.count; i += 1) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const j = 0.86 + 0.22 * Math.sin(x * 3.1 + y * 2.7 + z * 4.3);
      pos.setXYZ(i, x * j * 1.35, y * j * 0.78, z * j * 1.1);

      const hNorm = THREE.MathUtils.clamp((y + 0.8) / 1.6, 0, 1);
      tmp.copy(deepCrevice).lerp(midSlate, Math.min(1, hNorm * 1.4));
      if (hNorm > 0.55) tmp.lerp(sunlitTop, (hNorm - 0.55) * 1.8);
      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }
    baseRock.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    baseRock.computeVertexNormals();

    const staging = new THREE.Group();
    const outcrops: Array<[number, number, number, number, number]> = [
      [25.5, -65.0, 4.4, 2.3, 3.2],
      [29.4, -63.0, 3.8, 2.0, 2.8],
      [22.8, -68.2, 3.4, 1.8, 2.6],
      [28.0, -69.0, 4.0, 2.2, 3.0],
      [33.0, -61.5, 2.9, 1.6, 2.4],
      [21.2, -64.0, 2.5, 1.4, 2.1],
      [37.0, -61.0, 2.6, 1.4, 2.2],
    ];

    for (const [rx, rz, sx, sy, sz] of outcrops) {
      const mesh = new THREE.Mesh(baseRock, rockMat);
      const ry = sampleTerrainHeight(rx, rz);
      mesh.position.set(rx, ry - sy * 0.22, rz);
      mesh.scale.set(sx, sy, sz);
      mesh.rotation.set(
        (rng() - 0.5) * 0.35,
        rng() * Math.PI * 2,
        (rng() - 0.5) * 0.3,
      );
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      staging.add(mesh);
    }

    return mergeStaticGroupByMaterial(staging, 'WindmillHillRocks');
  }

  update(elapsedSeconds: number): void {
    this.sailHub.rotation.z = this.baseAngle - elapsedSeconds * 0.38;
  }

  stabilizeVisuals(): void {
    this.sailHub.rotation.z = this.baseAngle;
  }

  dispose(): void {
    for (const group of this.compiledParts) {
      group.traverse((obj) => {
        const m = obj as THREE.Mesh;
        if (m.isMesh) m.geometry.dispose();
      });
    }
  }
}
