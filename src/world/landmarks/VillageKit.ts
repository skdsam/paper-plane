import * as THREE from 'three';
import type { SharedMaterialKit } from '../../assets/MaterialLibrary';
import { mergeStaticGroupByMaterial } from '../../utils/mergeByMaterial';
import { createSeededRandom } from '../../utils/random';
import { LANDMARK_COORDS, sampleTerrainHeight } from '../WorldFields';

interface SmokePuff {
  sprite: THREE.Sprite;
  origin: THREE.Vector3;
  phase: number;
  speed: number;
  driftX: number;
  driftZ: number;
}

/**
 * Cotswold English Village + Square Crenellated Church Bell Tower
 * compiled by material slot (~11 draw calls total + soft chimney smoke sprites).
 */
export class VillageKit {
  readonly group = new THREE.Group();
  private readonly smokePuffs: SmokePuff[] = [];
  private readonly flowerMaterials: THREE.MeshStandardMaterial[] = [];
  private readonly disposableGeos: THREE.BufferGeometry[] = [];
  private compiledStatic: THREE.Group;

  constructor(materials: SharedMaterialKit, seed = 42) {
    this.group.name = 'CotswoldVillage';
    const rng = createSeededRandom(seed + 303);

    for (const hex of ['#f25f84', '#ff99b8', '#ffd24c', '#c374f7', '#ff794f']) {
      this.flowerMaterials.push(
        new THREE.MeshStandardMaterial({
          color: hex,
          roughness: 0.82,
          metalness: 0.0,
          flatShading: true,
        }),
      );
    }

    const staging = new THREE.Group();

    // 1. Three Cotswold stone cottages on the left midground terrace
    for (const spec of LANDMARK_COORDS.cottages) {
      const y = sampleTerrainHeight(spec.x, spec.z);
      const { cottage, smokeWorldOrigin } = this.buildCottage(
        materials,
        spec.x,
        y,
        spec.z,
        spec.rotY,
        spec.scale,
      );
      staging.add(cottage);

      if (spec.hasSmoke) {
        for (let i = 0; i < 6; i += 1) {
          const mat = materials.smokeSprite.clone();
          const sprite = new THREE.Sprite(mat);
          sprite.position.copy(smokeWorldOrigin);
          this.group.add(sprite);
          this.smokePuffs.push({
            sprite,
            origin: smokeWorldOrigin.clone(),
            phase: i / 6 + rng() * 0.1,
            speed: 0.22 + rng() * 0.05,
            driftX: 1.8 + rng() * 0.7,
            driftZ: 0.6 + rng() * 0.35,
          });
        }
      }

      if (spec.hasGarden) {
        this.buildGardenFlowers(staging, spec.x, spec.z, spec.rotY, rng);
      }
    }

    // 2. Low dry-stone garden perimeter wall & wooden paddock gate
    this.buildDryStoneWallAndGate(staging, materials, rng);

    // 3. Distant-left square limestone church bell tower rising above the village trees
    const church = this.buildChurchTower(materials);
    const cy = sampleTerrainHeight(LANDMARK_COORDS.church.x, LANDMARK_COORDS.church.z);
    church.position.set(LANDMARK_COORDS.church.x, cy - 0.5, LANDMARK_COORDS.church.z);
    church.rotation.y = 0.24;
    church.scale.setScalar(0.84);
    staging.add(church);

    // Compile all static village geometry by material slot (drops ~260 draw calls to ~11!)
    this.compiledStatic = mergeStaticGroupByMaterial(staging, 'CotswoldVillageStatic');
    this.group.add(this.compiledStatic);

    // Dispose temporary unmerged geometries
    for (const g of this.disposableGeos) g.dispose();
    this.disposableGeos.length = 0;
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.disposableGeos.push(g);
    return g;
  }

  private buildCottage(
    materials: SharedMaterialKit,
    wx: number,
    wy: number,
    wz: number,
    rotY: number,
    scale: number,
  ): { cottage: THREE.Group; smokeWorldOrigin: THREE.Vector3 } {
    const root = new THREE.Group();
    root.position.set(wx, wy, wz);
    root.rotation.y = rotY;
    root.scale.setScalar(scale);

    const w = 7.4;
    const d = 5.0;
    const wallH = 3.55;
    const roofPeakH = 3.15;

    const body = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(w, wallH + 1.8, d)),
      materials.cottageStone,
    );
    body.position.y = (wallH - 1.8) * 0.5;
    body.castShadow = true;
    body.receiveShadow = true;
    root.add(body);

    const gableShape = new THREE.Shape();
    gableShape.moveTo(-d * 0.5, 0);
    gableShape.lineTo(d * 0.5, 0);
    gableShape.lineTo(0, roofPeakH);
    gableShape.closePath();

    const gableGeo = this.trackGeo(
      new THREE.ExtrudeGeometry(gableShape, { depth: w - 0.06, bevelEnabled: false }),
    );
    gableGeo.rotateY(Math.PI / 2);
    gableGeo.translate(-(w - 0.06) * 0.5, wallH, 0);
    const gable = new THREE.Mesh(gableGeo, materials.cottageStone);
    gable.castShadow = true;
    gable.receiveShadow = true;
    root.add(gable);

    const slopeLen = Math.hypot(d * 0.5 + 0.55, roofPeakH + 0.25);
    const roofAngle = Math.atan2(roofPeakH, d * 0.5);
    const roofPanelGeo = this.trackGeo(new THREE.BoxGeometry(w + 0.85, 0.26, slopeLen));

    for (const side of [-1, 1]) {
      const panel = new THREE.Mesh(roofPanelGeo, materials.terracottaRoof);
      panel.position.set(0, wallH + roofPeakH * 0.5 + 0.08, side * (d * 0.25 + 0.14));
      panel.rotation.x = side * roofAngle;
      panel.castShadow = true;
      panel.receiveShadow = true;
      root.add(panel);
    }

    const ridge = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(w + 0.92, 0.28, 0.34)),
      materials.windmillCap,
    );
    ridge.position.set(0, wallH + roofPeakH + 0.14, 0);
    ridge.castShadow = true;
    root.add(ridge);

    const trimGeo = this.trackGeo(new THREE.BoxGeometry(w + 0.88, 0.18, 0.16));
    for (const side of [-1, 1]) {
      const fascia = new THREE.Mesh(trimGeo, materials.woodDark);
      fascia.position.set(0, wallH - 0.05, side * (d * 0.5 + 0.42));
      root.add(fascia);
    }

    // Stone chimney + clay pots
    const chimney = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(1.12, 2.75, 1.12)),
      materials.cottageStone,
    );
    chimney.position.set(-w * 0.34, wallH + roofPeakH - 0.15, -0.35);
    chimney.castShadow = true;
    chimney.receiveShadow = true;
    root.add(chimney);

    const chimCap = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(1.32, 0.22, 1.32)),
      materials.churchStone,
    );
    chimCap.position.set(-w * 0.34, wallH + roofPeakH + 1.25, -0.35);
    root.add(chimCap);

    const potGeo = this.trackGeo(new THREE.CylinderGeometry(0.16, 0.21, 0.48, 7));
    for (const ox of [-0.24, 0.24]) {
      const pot = new THREE.Mesh(potGeo, materials.terracottaRoof);
      pot.position.set(-w * 0.34 + ox, wallH + roofPeakH + 1.56, -0.35);
      root.add(pot);
    }

    // Recessed front door + pitched porch awning
    const doorFrame = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(1.22, 2.1, 0.22)),
      materials.woodDark,
    );
    doorFrame.position.set(0.35, 1.05, d * 0.5 + 0.04);
    root.add(doorFrame);

    const door = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(0.95, 1.9, 0.26)),
      materials.woodWarm,
    );
    door.position.set(0.35, 0.98, d * 0.5 + 0.05);
    root.add(door);

    const porchRoof = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(1.85, 0.18, 0.92)),
      materials.terracottaRoof,
    );
    porchRoof.position.set(0.35, 2.38, d * 0.5 + 0.42);
    porchRoof.rotation.x = 0.35;
    porchRoof.castShadow = true;
    root.add(porchRoof);

    // Multi-pane windows
    const winPositions: Array<[number, number, number, number]> = [
      [-2.05, 1.55, d * 0.5 + 0.06, 0],
      [2.25, 1.55, d * 0.5 + 0.06, 0],
      [-2.05, 3.05, d * 0.5 + 0.06, 0],
      [2.25, 3.05, d * 0.5 + 0.06, 0],
      [w * 0.5 + 0.06, 1.65, 0.0, Math.PI / 2],
      [w * 0.5 + 0.06, 4.15, 0.0, Math.PI / 2],
      [-w * 0.5 - 0.06, 1.65, 0.0, -Math.PI / 2],
    ];

    const winFrameGeo = this.trackGeo(new THREE.BoxGeometry(1.12, 1.05, 0.16));
    const winGlassGeo = this.trackGeo(new THREE.BoxGeometry(0.92, 0.86, 0.2));
    const winMullionVGeo = this.trackGeo(new THREE.BoxGeometry(0.08, 0.88, 0.24));
    const winMullionHGeo = this.trackGeo(new THREE.BoxGeometry(0.94, 0.08, 0.24));
    const sillGeo = this.trackGeo(new THREE.BoxGeometry(1.26, 0.14, 0.28));

    for (const [x, y, z, ry] of winPositions) {
      const wg = new THREE.Group();
      wg.position.set(x, y, z);
      wg.rotation.y = ry;
      wg.add(
        new THREE.Mesh(winFrameGeo, materials.cottagePlaster),
        new THREE.Mesh(winGlassGeo, materials.windowGlass),
        new THREE.Mesh(winMullionVGeo, materials.cottagePlaster),
        new THREE.Mesh(winMullionHGeo, materials.cottagePlaster),
      );
      const sill = new THREE.Mesh(sillGeo, materials.churchStone);
      sill.position.y = -0.54;
      wg.add(sill);
      root.add(wg);
    }

    root.updateMatrixWorld(true);
    const smokeWorldOrigin = new THREE.Vector3(-w * 0.34, wallH + roofPeakH + 1.95, -0.35).applyMatrix4(
      root.matrixWorld,
    );

    return { cottage: root, smokeWorldOrigin };
  }

  private buildDryStoneWallAndGate(
    staging: THREE.Group,
    materials: SharedMaterialKit,
    rng: () => number,
  ): void {
    // Low dry-stone Cotswold garden wall curving right in front of Cottage 1 (with wooden gate!)
    // and wrapping cleanly along the left border of the sunny green sheep paddock
    const wallPoints: Array<[number, number]> = [
      [-26.5, -5.2],
      [-22.2, -6.4],
      [-18.6, -7.8],
      // Wooden garden gate right in front of Cottage 1's front door!
      [-15.4, -9.2],
      [-13.4, -12.6],
      [-13.2, -16.8],
      [-14.5, -21.5],
      [-17.2, -25.8],
    ];

    const blockGeo = this.trackGeo(new THREE.BoxGeometry(1.0, 1.0, 1.0));
    const capGeo = this.trackGeo(new THREE.BoxGeometry(1.0, 0.18, 0.82));

    for (let i = 0; i < wallPoints.length - 1; i += 1) {
      if (i === 2) {
        const [gx1, gz1] = wallPoints[i];
        const [gx2, gz2] = wallPoints[i + 1];
        const mx = (gx1 + gx2) * 0.5;
        const mz = (gz1 + gz2) * 0.5;
        const my = sampleTerrainHeight(mx, mz);
        const angle = Math.atan2(gx2 - gx1, gz2 - gz1);

        const gateGroup = new THREE.Group();
        gateGroup.position.set(mx, my, mz);
        gateGroup.rotation.y = angle + Math.PI * 0.5;

        const postGeo = this.trackGeo(new THREE.BoxGeometry(0.24, 1.35, 0.24));
        const pL = new THREE.Mesh(postGeo, materials.woodDark);
        pL.position.set(-1.1, 0.62, 0);
        const pR = new THREE.Mesh(postGeo, materials.woodDark);
        pR.position.set(1.1, 0.62, 0);
        gateGroup.add(pL, pR);

        const railGeo = this.trackGeo(new THREE.BoxGeometry(2.05, 0.13, 0.08));
        for (const ry of [0.35, 0.72, 1.05]) {
          const rail = new THREE.Mesh(railGeo, materials.woodWarm);
          rail.position.set(0, ry, 0);
          gateGroup.add(rail);
        }
        const picketGeo = this.trackGeo(new THREE.BoxGeometry(0.11, 1.02, 0.07));
        for (let px = -0.82; px <= 0.85; px += 0.28) {
          const picket = new THREE.Mesh(picketGeo, materials.woodWarm);
          picket.position.set(px, 0.68, 0.04);
          gateGroup.add(picket);
        }
        gateGroup.traverse((o) => {
          if ((o as THREE.Mesh).isMesh) {
            o.castShadow = true;
            o.receiveShadow = true;
          }
        });
        staging.add(gateGroup);
        continue;
      }

      const [x1, z1] = wallPoints[i];
      const [x2, z2] = wallPoints[i + 1];
      const segLen = Math.hypot(x2 - x1, z2 - z1);
      const subSegs = Math.max(1, Math.round(segLen / 2.2));

      for (let s = 0; s < subSegs; s += 1) {
        const mx = THREE.MathUtils.lerp(x1, x2, (s + 0.5) / subSegs);
        const mz = THREE.MathUtils.lerp(z1, z2, (s + 0.5) / subSegs);
        const my = sampleTerrainHeight(mx, mz);
        const len = segLen / subSegs + 0.14;
        const rot = Math.atan2(x2 - x1, z2 - z1);

        const wall = new THREE.Mesh(blockGeo, materials.bridgeStone);
        const h = 1.02 + rng() * 0.14;
        wall.scale.set(0.66, h + 0.5, len);
        wall.position.set(mx, my + h * 0.5 - 0.25, mz);
        wall.rotation.y = rot;
        wall.castShadow = true;
        wall.receiveShadow = true;
        staging.add(wall);

        const cap = new THREE.Mesh(capGeo, materials.churchStone);
        cap.scale.set(0.82, 1, len * 1.02);
        cap.position.set(mx, my + h + 0.02, mz);
        cap.rotation.y = rot;
        cap.castShadow = true;
        cap.receiveShadow = true;
        staging.add(cap);
      }
    }
  }

  private buildGardenFlowers(
    staging: THREE.Group,
    cx: number,
    cz: number,
    rotY: number,
    rng: () => number,
  ): void {
    const bushGeo = this.trackGeo(new THREE.DodecahedronGeometry(0.62, 0));
    const blossomGeo = this.trackGeo(new THREE.IcosahedronGeometry(0.24, 0));
    const bushMat = new THREE.MeshStandardMaterial({
      color: '#34721c',
      roughness: 0.88,
      flatShading: true,
    });
    this.flowerMaterials.push(bushMat);

    const offsets: Array<[number, number, number]> = [
      [-3.8, 3.8, 1.45],
      [-1.9, 4.4, 1.35],
      [2.6, 4.1, 1.32],
      [4.5, 3.3, 1.25],
      [-4.8, 1.9, 1.2],
      [5.2, 1.0, 1.18],
      [1.2, 4.9, 1.15],
    ];

    const cos = Math.cos(rotY);
    const sin = Math.sin(rotY);

    for (const [ox, oz, sc] of offsets) {
      const wx = cx + ox * cos + oz * sin;
      const wz = cz - ox * sin + oz * cos;
      const wy = sampleTerrainHeight(wx, wz);

      const cluster = new THREE.Group();
      cluster.position.set(wx, wy + 0.25, wz);

      const bush = new THREE.Mesh(bushGeo, bushMat);
      bush.scale.set(sc * 1.25, sc * 0.85, sc * 1.1);
      bush.castShadow = true;
      bush.receiveShadow = true;
      cluster.add(bush);

      for (let b = 0; b < 6; b += 1) {
        const ang = (b / 6) * Math.PI * 2 + rng() * 0.5;
        const r = 0.26 + rng() * 0.42;
        const fMat = this.flowerMaterials[Math.floor(rng() * (this.flowerMaterials.length - 1))];
        const bloom = new THREE.Mesh(blossomGeo, fMat);
        bloom.position.set(
          Math.cos(ang) * r * sc,
          (0.28 + rng() * 0.34) * sc,
          Math.sin(ang) * r * sc,
        );
        bloom.scale.setScalar((0.8 + rng() * 0.6) * sc);
        cluster.add(bloom);
      }

      staging.add(cluster);
    }
  }

  private buildChurchTower(materials: SharedMaterialKit): THREE.Group {
    const tower = new THREE.Group();
    const w = 5.2;
    const h = 15.2;

    const shaft = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(w, h, w)),
      materials.churchStone,
    );
    shaft.position.y = h * 0.5;
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    tower.add(shaft);

    // Subtle mid-tower stone string-course band for classic English parish bell tower detail
    const midBelt = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(w + 0.36, 0.32, w + 0.36)),
      materials.cottageStone,
    );
    midBelt.position.y = h * 0.62;
    tower.add(midBelt);

    const buttressGeo = this.trackGeo(new THREE.BoxGeometry(1.05, h * 0.74, 1.05));
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const b = new THREE.Mesh(buttressGeo, materials.churchStone);
        b.position.set(sx * (w * 0.5 - 0.1), h * 0.37, sz * (w * 0.5 - 0.1));
        b.castShadow = true;
        b.receiveShadow = true;
        tower.add(b);
      }
    }

    const belt = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(w + 0.52, 0.45, w + 0.52)),
      materials.cottageStone,
    );
    belt.position.y = h - 0.2;
    tower.add(belt);

    const merlonGeo = this.trackGeo(new THREE.BoxGeometry(1.02, 1.2, 0.62));
    const pinnacleGeo = this.trackGeo(new THREE.ConeGeometry(0.52, 2.2, 4));
    const half = w * 0.5;
    for (const side of [-1, 1]) {
      for (const offset of [-1.68, 0, 1.68]) {
        const mFB = new THREE.Mesh(merlonGeo, materials.churchStone);
        mFB.position.set(offset, h + 0.6, side * (half - 0.2));
        mFB.castShadow = true;
        tower.add(mFB);

        const mLR = new THREE.Mesh(merlonGeo, materials.churchStone);
        mLR.rotation.y = Math.PI / 2;
        mLR.position.set(side * (half - 0.2), h + 0.6, offset);
        mLR.castShadow = true;
        tower.add(mLR);
      }
    }

    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const pin = new THREE.Mesh(pinnacleGeo, materials.cottageStone);
        pin.position.set(sx * (half - 0.24), h + 1.85, sz * (half - 0.24));
        pin.rotation.y = Math.PI / 4;
        pin.castShadow = true;
        tower.add(pin);
      }
    }

    const archGeo = this.trackGeo(new THREE.BoxGeometry(1.2, 2.5, 0.24));
    const archTopGeo = this.trackGeo(new THREE.CylinderGeometry(0.6, 0.6, 0.24, 6));
    archTopGeo.rotateX(Math.PI / 2);
    for (let f = 0; f < 4; f += 1) {
      const wg = new THREE.Group();
      wg.rotation.y = (f * Math.PI) / 2;
      const body = new THREE.Mesh(archGeo, materials.woodDark);
      body.position.set(0, h - 3.5, half + 0.04);
      const top = new THREE.Mesh(archTopGeo, materials.woodDark);
      top.position.set(0, h - 2.25, half + 0.04);
      wg.add(body, top);
      tower.add(wg);
    }

    return tower;
  }

  update(elapsedSeconds: number): void {
    for (const puff of this.smokePuffs) {
      const t = (elapsedSeconds * puff.speed + puff.phase) % 1;
      puff.sprite.position.set(
        puff.origin.x + t * puff.driftX + Math.sin(elapsedSeconds * 1.4 + puff.phase * 8) * 0.28 * t,
        puff.origin.y + t * 5.0,
        puff.origin.z + t * puff.driftZ,
      );
      const scale = 0.72 + t * 2.45;
      puff.sprite.scale.set(scale, scale, 1);
      const fadeIn = THREE.MathUtils.smoothstep(t, 0, 0.16);
      const fadeOut = 1 - THREE.MathUtils.smoothstep(t, 0.42, 1.0);
      puff.sprite.material.opacity = fadeIn * fadeOut * 0.64;
    }
  }

  dispose(): void {
    this.compiledStatic.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.isMesh) m.geometry.dispose();
    });
    for (const mat of this.flowerMaterials) mat.dispose();
    for (const puff of this.smokePuffs) puff.sprite.material.dispose();
  }
}
