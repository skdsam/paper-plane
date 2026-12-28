import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { SharedMaterialKit } from '../assets/MaterialLibrary';
import { mergeStaticGroupByMaterial } from '../utils/mergeByMaterial';
import { createSeededRandom } from '../utils/random';
import {
  LANDMARK_COORDS,
  getRiverCenterX,
  getRiverHalfWidth,
  getWheatWeight,
  sampleField,
  sampleTerrainHeight,
} from './WorldFields';

/**
 * Pastoral vegetation, waving golden wheat, lush meadow grass tufts & launch-grove framing
 * (threejs-procedural-vegetation):
 * - Sun-drenched sculptural faceted oak/elm trees (#a6dc34 sunlit crowns -> #5ea022 mid -> #2e681c shade)
 *   placed so the Cotswold cottages, stone wall, wooden gate, flower gardens, sheep & bridge read cleanly!
 * - Organic overlapping leafy hedgerows (non-uniform clusters, never beaded balls).
 * - Single-tone-map linear HDR waving golden harvest wheat ocean across the right hillside.
 * - Delicate organic top-left overhanging tree branch with dense sunlit olive-gold leaf clusters.
 * - Soft lush sunlit meadow grass tufts & wildflowers scattered across the foreground meadow.
 */
export class VegetationSystem {
  readonly group = new THREE.Group();
  readonly wheatUniforms: {
    uTime: { value: number };
    uSunDir: { value: THREE.Vector3 };
    uWindStrength: { value: number };
    uFogColor: { value: THREE.Color };
    uFogDensity: { value: number };
    uApplyOutput: { value: number };
  };

  private readonly disposables: Array<{ dispose: () => void }> = [];

  constructor(
    materials: SharedMaterialKit,
    sunDirection: THREE.Vector3,
    seed = 42,
  ) {
    this.group.name = 'CountrysideVegetation';
    const rng = createSeededRandom(seed + 707);

    this.wheatUniforms = {
      uTime: { value: 0 },
      uSunDir: { value: sunDirection.clone().normalize() },
      uWindStrength: { value: 0.24 },
      uFogColor: { value: new THREE.Color('#b6e3f8').convertSRGBToLinear() },
      uFogDensity: { value: 0.00205 },
      uApplyOutput: { value: 0 },
    };

    this.buildInstancedTrees(materials, rng);
    this.buildHedgerows(materials, rng);
    this.buildGoldenWheatField(rng);
    this.buildForegroundGrassTufts(rng);
    this.buildMeadowWildflowersAndBoulders(materials, rng);
    this.buildLaunchGroveForegroundFraming(materials, rng);
  }

  setPostEnabled(postEnabled: boolean): void {
    this.wheatUniforms.uApplyOutput.value = postEnabled ? 0 : 1;
  }

  private track<T extends { dispose: () => void }>(item: T): T {
    this.disposables.push(item);
    return item;
  }

  private createFacetedTreeCanopyGeometry(seedOffset: number): THREE.BufferGeometry {
    const rng = createSeededRandom(seedOffset);
    const lobes: THREE.BufferGeometry[] = [];
    const lobeSpecs: Array<[number, number, number, number, number, number]> = [
      [0, 3.55, 0, 1.94, 1.72, 1.94],
      [-0.36, 4.68, 0.22, 1.32, 1.18, 1.3],
      [-1.22, 3.22, 0.68, 1.34, 1.14, 1.26],
      [1.2, 3.35, -0.54, 1.3, 1.15, 1.26],
      [0.86, 2.82, 0.88, 1.14, 1.0, 1.12],
      [-0.84, 3.06, -0.92, 1.16, 1.04, 1.14],
    ];

    // Warm sunlit olive-lime crown -> rich pastoral emerald -> clean warm-emerald underside (no black mud!)
    const topSun = new THREE.Color('#a6dc34');
    const midLeaf = new THREE.Color('#5da022');
    const deepShade = new THREE.Color('#2d671c');
    const tmp = new THREE.Color();

    for (const [lx, ly, lz, sx, sy, sz] of lobeSpecs) {
      const raw = new THREE.IcosahedronGeometry(1.0, 1);
      const geo = raw.toNonIndexed();
      raw.dispose();

      const pos = geo.getAttribute('position');
      const colors = new Float32Array(pos.count * 3);

      for (let i = 0; i < pos.count; i += 3) {
        const cx = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3;
        const cy = (pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2)) / 3;
        const cz = (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3;

        for (let v = 0; v < 3; v += 1) {
          const px = pos.getX(i + v);
          const py = pos.getY(i + v);
          const pz = pos.getZ(i + v);
          const jitter = 0.93 + 0.13 * Math.sin(px * 4.3 + py * 3.7 + pz * 5.1 + seedOffset);
          pos.setXYZ(i + v, lx + px * sx * jitter, ly + py * sy * jitter, lz + pz * sz * jitter);
        }

        const worldY = ly + cy * sy;
        const hNorm = THREE.MathUtils.clamp((worldY - 2.0) / 3.6, 0, 1);
        const sunBias = THREE.MathUtils.clamp(-cx * 0.30 - cz * 0.20, -0.2, 0.26);
        const t = THREE.MathUtils.clamp(hNorm + sunBias + (rng() - 0.5) * 0.06, 0, 1);

        if (t > 0.48) {
          tmp.copy(midLeaf).lerp(topSun, (t - 0.48) / 0.52);
        } else {
          tmp.copy(deepShade).lerp(midLeaf, t / 0.48);
        }

        for (let v = 0; v < 3; v += 1) {
          const idx = (i + v) * 3;
          colors[idx] = tmp.r;
          colors[idx + 1] = tmp.g;
          colors[idx + 2] = tmp.b;
        }
      }

      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      geo.computeVertexNormals();
      lobes.push(geo);
    }

    const merged = mergeGeometries(lobes, false);
    for (const l of lobes) l.dispose();
    if (!merged) throw new Error('Failed to merge tree canopy geometry');
    return this.track(merged);
  }

  private createTreeTrunkGeometry(): THREE.BufferGeometry {
    const parts: THREE.BufferGeometry[] = [];
    const main = new THREE.CylinderGeometry(0.24, 0.45, 3.05, 7, 1).toNonIndexed();
    main.translate(0, 1.32, 0);
    parts.push(main);

    const forkA = new THREE.CylinderGeometry(0.12, 0.22, 1.32, 6).toNonIndexed();
    forkA.rotateZ(0.42);
    forkA.translate(-0.44, 2.7, 0.12);
    parts.push(forkA);

    const forkB = new THREE.CylinderGeometry(0.11, 0.2, 1.22, 6).toNonIndexed();
    forkB.rotateZ(-0.38);
    forkB.rotateX(0.25);
    forkB.translate(0.4, 2.6, -0.15);
    parts.push(forkB);

    const merged = mergeGeometries(parts, false);
    for (const p of parts) p.dispose();
    if (!merged) throw new Error('Failed to merge tree trunk geometry');
    merged.computeVertexNormals();
    return this.track(merged);
  }

  private buildInstancedTrees(materials: SharedMaterialKit, rng: () => number): void {
    const canopyGeoA = this.createFacetedTreeCanopyGeometry(11);
    const canopyGeoB = this.createFacetedTreeCanopyGeometry(29);
    const trunkGeo = this.createTreeTrunkGeometry();

    // Curated hero trees matched directly to paper-plane-concept.png:
    // Left foreground trees sit BELOW the cottages so the hero cottage, stone wall, wooden gate,
    // blooming pink/yellow flower gardens, and Cottage 2 are 100% OPEN & CLEAR!
    const heroTrees: Array<{ x: number; z: number; scale: number; tint: string }> = [
      // Left foreground sunlit oak cluster BELOW the stone garden wall (keeps cottages, gate & pink flowers 100% open!)
      { x: -6.8, z: 7.4, scale: 0.86, tint: '#ffffff' },
      { x: -12.8, z: 10.6, scale: 0.84, tint: '#f6fede' },
      // Mid-center sculptural round oak standing right at the bend of the paddock hedgerow
      { x: -1.6, z: -8.8, scale: 0.86, tint: '#f1fad2' },
      // Iconic tall tree behind the sheep paddock & left of the stone bridge
      { x: -5.4, z: -27.2, scale: 1.18, tint: '#e9f6c6' },
      // Small charming pair of low leafy trees on the foreground left riverbank (just right of plane!)
      { x: 4.8, z: 4.0, scale: 0.52, tint: '#e4f4b8' },
      { x: 6.8, z: 2.2, scale: 0.58, tint: '#f2fad0' },
      // Iconic prominent round oak tree on the RIGHT riverbank bordering the golden wheat field!
      { x: 20.6, z: -10.8, scale: 1.34, tint: '#f8fedc' },
      { x: 16.0, z: -18.5, scale: 0.88, tint: '#eaf6c2' },
      { x: 25.2, z: -2.0, scale: 0.94, tint: '#f4fcce' },
      { x: 16.8, z: -28.0, scale: 0.90, tint: '#e6f5bd' },
      { x: 29.2, z: -23.5, scale: 0.84, tint: '#f0facc' },
      // Small sunny right-foreground tree hugging the right bank
      { x: 13.8, z: 10.6, scale: 0.68, tint: '#f6fdd4' },
      // Lush village trees framing BEHIND the 2 cottages & flanking the church bell tower
      { x: -16.8, z: -28.5, scale: 1.32, tint: '#f1fad0' },
      { x: -22.0, z: -33.0, scale: 1.24, tint: '#eaf6c6' },
      { x: -29.5, z: -18.5, scale: 1.18, tint: '#f6feda' },
      { x: -34.5, z: -26.0, scale: 1.24, tint: '#ecf7c8' },
      { x: -27.5, z: -45.0, scale: 1.2, tint: '#e9f5c4' },
      { x: -42.5, z: -51.0, scale: 1.35, tint: '#e2f2bc' },
      { x: -30.5, z: -58.0, scale: 1.12, tint: '#e8f5c4' },
      // Charming small dark-emerald round trees dotting the green Windmill Hill crest!
      { x: 24.0, z: -70.5, scale: 0.72, tint: '#edf7c6' },
      { x: 45.2, z: -71.5, scale: 0.76, tint: '#e6f4bc' },
      { x: 51.0, z: -69.0, scale: 0.68, tint: '#eef8c8' },
      { x: 15.8, z: -50.5, scale: 1.02, tint: '#eef8ca' },
      { x: 48.5, z: -53.5, scale: 0.98, tint: '#f3fad2' },
      { x: 37.5, z: -48.5, scale: 0.84, tint: '#e8f4be' },
      // Far river valley trees meandering behind the bridge
      { x: -4.8, z: -48.5, scale: 1.0, tint: '#e4f3be' },
      { x: 8.8, z: -51.5, scale: 0.94, tint: '#eef8ca' },
      { x: 11.5, z: -67.5, scale: 1.02, tint: '#e4f2be' },
      { x: -13.0, z: -65.5, scale: 1.06, tint: '#eaf6c6' },
      // Wooded cove framing the Lakeside Delivery House (clear sightline across the lake!)
      { x: -11.5, z: -151.0, scale: 1.22, tint: '#eef8cc' },
      { x: 19.5, z: -150.5, scale: 1.18, tint: '#f3fad4' },
      { x: -19.5, z: -141.0, scale: 1.08, tint: '#e6f4be' },
      { x: 26.0, z: -140.0, scale: 1.06, tint: '#edf7c8' },
    ];

    const placements: Array<{ x: number; z: number; scale: number; variant: number; tint: THREE.Color }> = [];
    for (let i = 0; i < heroTrees.length; i += 1) {
      const t = heroTrees[i];
      placements.push({
        x: t.x,
        z: t.z,
        scale: t.scale,
        variant: i % 2,
        tint: new THREE.Color(t.tint),
      });
    }

    const tints = ['#f9fee0', '#eff9ce', '#e6f4be', '#ddefb2', '#f3fbd4'];
    for (let attempt = 0; attempt < 360 && placements.length < 152; attempt += 1) {
      const x = (rng() - 0.5) * 230;
      const z = -165 + rng() * 200;

      // Protect all hero sightlines cleanly!
      if (z > -2 && Math.abs(x) < 16) continue;
      if (z > -26 && z < 8 && x < -10 && x > -34) continue; // open sightline to cottages, stone wall, gate & garden!
      if (z > -26 && z < -8 && x > -15 && x < 2) continue; // open sunny sheep paddock!
      if (Math.hypot(x - LANDMARK_COORDS.bridge.x, z - LANDMARK_COORDS.bridge.z) < 12.5) continue;
      if (Math.hypot(x - LANDMARK_COORDS.windmill.x, z - LANDMARK_COORDS.windmill.z) < 13.0) continue;
      if (Math.hypot(x - LANDMARK_COORDS.church.x, z - LANDMARK_COORDS.church.z) < 8.5) continue;
      if (Math.hypot(x - LANDMARK_COORDS.lakeHouse.x, z - LANDMARK_COORDS.lakeHouse.z) < 15.5) continue;
      if (Math.hypot(x - LANDMARK_COORDS.startHouse.x, z - LANDMARK_COORDS.startHouse.z) < 14.5) continue;
      if (z > -32 && z < 20 && Math.abs(x - getRiverCenterX(z)) < getRiverHalfWidth(z) + 5.8) continue;

      const field = sampleField(x, z);
      if (field.isRiver || field.riverDistance < field.riverHalfWidth + 2.2) continue;
      if (field.rockWeight > 0.3) continue;
      if (z > -48 && x > getRiverCenterX(z) + 10 && field.wheatWeight > 0.45) continue;

      let tooClose = false;
      for (const p of placements) {
        if (Math.hypot(x - p.x, z - p.z) < 6.8) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;

      placements.push({
        x,
        z,
        scale: 0.74 + rng() * 0.56,
        variant: rng() > 0.5 ? 1 : 0,
        tint: new THREE.Color(tints[Math.floor(rng() * tints.length)]),
      });
    }

    const countA = placements.filter((p) => p.variant === 0).length;
    const countB = placements.length - countA;

    const canopyInstA = new THREE.InstancedMesh(canopyGeoA, materials.foliageCanopy, countA);
    const canopyInstB = new THREE.InstancedMesh(canopyGeoB, materials.foliageCanopy, countB);
    const trunkInst = new THREE.InstancedMesh(trunkGeo, materials.treeBark, placements.length);

    canopyInstA.name = 'TreesCanopyA';
    canopyInstB.name = 'TreesCanopyB';
    trunkInst.name = 'TreesTrunks';

    for (const inst of [canopyInstA, canopyInstB, trunkInst]) {
      inst.castShadow = true;
      inst.receiveShadow = true;
    }

    const dummy = new THREE.Object3D();
    let idxA = 0;
    let idxB = 0;

    placements.forEach((p, idx) => {
      const y = sampleTerrainHeight(p.x, p.z) - 0.25;
      dummy.position.set(p.x, y, p.z);
      dummy.rotation.set((rng() - 0.5) * 0.07, rng() * Math.PI * 2, (rng() - 0.5) * 0.07);
      const sx = p.scale * (0.92 + rng() * 0.16);
      const sy = p.scale * (0.92 + rng() * 0.18);
      dummy.scale.set(sx, sy, sx);
      dummy.updateMatrix();

      trunkInst.setMatrixAt(idx, dummy.matrix);
      if (p.variant === 0) {
        canopyInstA.setMatrixAt(idxA, dummy.matrix);
        canopyInstA.setColorAt(idxA, p.tint);
        idxA += 1;
      } else {
        canopyInstB.setMatrixAt(idxB, dummy.matrix);
        canopyInstB.setColorAt(idxB, p.tint);
        idxB += 1;
      }
    });

    trunkInst.instanceMatrix.needsUpdate = true;
    canopyInstA.instanceMatrix.needsUpdate = true;
    canopyInstB.instanceMatrix.needsUpdate = true;
    if (canopyInstA.instanceColor) canopyInstA.instanceColor.needsUpdate = true;
    if (canopyInstB.instanceColor) canopyInstB.instanceColor.needsUpdate = true;

    this.group.add(trunkInst, canopyInstA, canopyInstB);
  }

  /**
   * Sculpted continuous English country hedgerows built from elongated overlapping multi-lobe clusters
   * (reads as organic trimmed boxwood/hawthorn hedges rather than individual round spheres).
   */
  private buildHedgerows(materials: SharedMaterialKit, rng: () => number): void {
    const parts: THREE.BufferGeometry[] = [];
    const subLobes: Array<[number, number, number, number, number, number]> = [
      [-0.55, 0.0, 0.05, 0.85, 0.72, 0.72],
      [0.0, 0.12, -0.05, 0.92, 0.82, 0.78],
      [0.55, -0.02, 0.04, 0.82, 0.68, 0.72],
    ];
    const topC = new THREE.Color('#84be28');
    const midC = new THREE.Color('#4d891c');
    const botC = new THREE.Color('#275515');
    const tmp = new THREE.Color();

    for (const [lx, ly, lz, sx, sy, sz] of subLobes) {
      const raw = new THREE.IcosahedronGeometry(1.0, 0);
      const geo = raw.toNonIndexed();
      raw.dispose();
      const pos = geo.getAttribute('position');
      const cols = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i += 3) {
        let cy = 0;
        for (let v = 0; v < 3; v += 1) {
          const px = pos.getX(i + v);
          const py = pos.getY(i + v);
          const pz = pos.getZ(i + v);
          pos.setXYZ(i + v, lx + px * sx, ly + py * sy, lz + pz * sz);
          cy += py;
        }
        cy /= 3;
        const t = THREE.MathUtils.clamp((cy + 0.85) / 1.7, 0, 1);
        if (t > 0.5) tmp.copy(midC).lerp(topC, (t - 0.5) * 2);
        else tmp.copy(botC).lerp(midC, t * 2);
        for (let v = 0; v < 3; v += 1) {
          const idx = (i + v) * 3;
          cols[idx] = tmp.r;
          cols[idx + 1] = tmp.g;
          cols[idx + 2] = tmp.b;
        }
      }
      geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
      geo.computeVertexNormals();
      parts.push(geo);
    }

    const hedgeClusterGeo = mergeGeometries(parts, false);
    for (const p of parts) p.dispose();
    if (!hedgeClusterGeo) throw new Error('Failed to merge hedgerow cluster');
    this.track(hedgeClusterGeo);

    const hedgePaths: Array<Array<[number, number]>> = [
      // Paddock front hedgerow curving gently between foreground meadow and sheep paddock
      [
        [-13.0, -9.2],
        [-8.0, -8.4],
        [-3.2, -8.5],
        [0.8, -9.8],
      ],
      // Far paddock hedgerow before mid-left wheat field
      [
        [-17.0, -25.8],
        [-10.5, -25.8],
        [-3.5, -26.8],
      ],
      // Right riverbank hedgerow framing the golden wheat field along the sparkling water
      [
        [16.0, -21.5],
        [18.2, -13.5],
        [20.8, -5.5],
        [23.2, 3.0],
        [25.6, 12.2],
      ],
      // Cross-hillside hedgerow separating lower foreground wheat from upper hillside wheat
      [
        [19.5, -24.5],
        [32.0, -23.0],
        [46.0, -20.0],
        [64.0, -16.0],
      ],
      // Foot of green windmill hill hedgerow
      [
        [14.5, -49.5],
        [28.0, -49.0],
        [44.0, -47.0],
        [66.0, -43.5],
      ],
      // Far-left hillside field divider
      [
        [-46.0, -54.0],
        [-29.0, -50.5],
        [-13.0, -49.0],
      ],
    ];

    const matrices: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();

    for (const path of hedgePaths) {
      for (let i = 0; i < path.length - 1; i += 1) {
        const [x1, z1] = path[i];
        const [x2, z2] = path[i + 1];
        const dist = Math.hypot(x2 - x1, z2 - z1);
        const angle = Math.atan2(x2 - x1, z2 - z1) - Math.PI * 0.5;
        const steps = Math.max(2, Math.round(dist / 1.9));
        for (let s = 0; s <= steps; s += 1) {
          const t = s / steps;
          const x = THREE.MathUtils.lerp(x1, x2, t) + (rng() - 0.5) * 0.28;
          const z = THREE.MathUtils.lerp(z1, z2, t) + (rng() - 0.5) * 0.28;
          const y = sampleTerrainHeight(x, z);
          dummy.position.set(x, y + 0.42, z);
          dummy.rotation.set(0, angle + (rng() - 0.5) * 0.24, 0);
          const sc = 0.88 + rng() * 0.36;
          dummy.scale.set(sc * 1.12, sc * (0.82 + rng() * 0.3), sc * 0.96);
          dummy.updateMatrix();
          matrices.push(dummy.matrix.clone());
        }
      }
    }

    const hedgeInst = new THREE.InstancedMesh(hedgeClusterGeo, materials.hedgerowFoliage, matrices.length);
    hedgeInst.name = 'PastoralHedgerows';
    hedgeInst.castShadow = true;
    hedgeInst.receiveShadow = true;
    matrices.forEach((m, i) => hedgeInst.setMatrixAt(i, m));
    hedgeInst.instanceMatrix.needsUpdate = true;
    this.group.add(hedgeInst);
  }

  /**
   * Lush waving golden harvest wheat ocean across the right-foreground hillside.
   * Outputs clean single-tone-map linear HDR color (toneMapped: false) so harvest gold stays vibrant!
   */
  private buildGoldenWheatField(rng: () => number): void {
    const positions: number[] = [];
    const normals: number[] = [];
    const heights: number[] = [];
    const indices: number[] = [];

    const bladesPerCluster = 5;
    const stalkH = 0.78;
    const segs = 2;

    for (let b = 0; b < bladesPerCluster; b += 1) {
      const ang = (b / bladesPerCluster) * Math.PI * 2 + (b % 2) * 0.42;
      const ox = Math.cos(ang) * (0.18 + (b % 2) * 0.18);
      const oz = Math.sin(ang) * (0.18 + ((b + 1) % 2) * 0.18);
      const hScale = 0.84 + (b % 3) * 0.12;
      const bladeYaw = ang + 0.55;
      const cos = Math.cos(bladeYaw);
      const sin = Math.sin(bladeYaw);
      const baseIndex = positions.length / 3;

      for (let s = 0; s <= segs; s += 1) {
        const t = s / segs;
        const earSwell = t >= 0.5 ? 1.55 : 1.0;
        const halfW = 0.088 * (1 - t * 0.44) * earSwell;
        const lean = Math.pow(t, 1.8) * 0.13;
        const y = t * stalkH * hScale;

        for (const side of [-1, 1]) {
          const lx = side * halfW;
          const lz = lean;
          positions.push(ox + lx * cos - lz * sin, y, oz + lx * sin + lz * cos);
          normals.push(sin, 0.55, cos);
          heights.push(t);
        }
      }

      for (let s = 0; s < segs; s += 1) {
        const r = baseIndex + s * 2;
        indices.push(r, r + 1, r + 2, r + 1, r + 3, r + 2);
      }
    }

    const wheatGeo = this.track(new THREE.BufferGeometry());
    wheatGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    wheatGeo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    wheatGeo.setAttribute('aBladeT', new THREE.Float32BufferAttribute(heights, 1));
    wheatGeo.setIndex(indices);
    wheatGeo.computeBoundingSphere();

    const instances: Array<{ x: number; y: number; z: number; yaw: number; scale: number; phase: number }> = [];
    for (let z = 24; z >= -48; z -= 1.32) {
      const rx = getRiverCenterX(z);
      const rw = getRiverHalfWidth(z);
      const xStart = rx + rw + 4.4;
      const xEnd = 74;
      const xStep = z > -22 ? 1.3 : 1.95;

      for (let x = xStart; x <= xEnd; x += xStep) {
        const jx = x + (rng() - 0.5) * 0.72;
        const jz = z + (rng() - 0.5) * 0.72;
        const w = getWheatWeight(jx, jz);
        if (w < 0.42) continue;

        const y = sampleTerrainHeight(jx, jz);
        instances.push({
          x: jx,
          y: y - 0.06,
          z: jz,
          yaw: rng() * Math.PI * 2,
          scale: (0.82 + rng() * 0.26) * THREE.MathUtils.clamp(w * 1.15, 0.72, 1.05),
          phase: rng(),
        });
      }
    }

    const wheatMat = this.track(
      new THREE.ShaderMaterial({
        uniforms: this.wheatUniforms,
        side: THREE.DoubleSide,
        toneMapped: false,
        vertexShader: /* glsl */ `
          attribute float aBladeT;
          attribute float aSeed;

          uniform float uTime;
          uniform float uWindStrength;

          varying float vBladeT;
          varying float vGust;
          varying float vSeed;
          varying vec3 vWorldPos;
          varying vec3 vWorldNormal;

          void main() {
            vBladeT = aBladeT;
            vSeed = aSeed;

            vec3 instOrigin = vec3(instanceMatrix[3].xyz);
            float gustWave = sin(instOrigin.x * 0.14 + instOrigin.z * 0.11 - uTime * 2.1 + aSeed * 1.4) * 0.5 + 0.5;
            float chop = sin(instOrigin.x * 0.45 - uTime * 3.8 + aSeed * 6.283) * 0.5 + 0.5;
            float bend = (0.28 + gustWave * 0.72 + chop * 0.15) * uWindStrength;
            vGust = gustWave;

            float shaped = pow(aBladeT, 1.65);
            vec3 local = position;
            local.x += bend * shaped * 0.45;
            local.z += bend * shaped * 0.24;
            local.y -= bend * shaped * 0.09;

            vec4 worldPos = modelMatrix * instanceMatrix * vec4(local, 1.0);
            vWorldPos = worldPos.xyz;
            vWorldNormal = normalize(mat3(modelMatrix * instanceMatrix) * normal);
            gl_Position = projectionMatrix * viewMatrix * worldPos;
          }
        `,
        fragmentShader: /* glsl */ `
          precision highp float;

          uniform vec3 uSunDir;
          uniform vec3 uFogColor;
          uniform float uFogDensity;
          uniform float uApplyOutput;

          varying float vBladeT;
          varying float vGust;
          varying float vSeed;
          varying vec3 vWorldPos;
          varying vec3 vWorldNormal;

          void main() {
            // Single-tone-map linear harvest gold (matches paper-plane-concept.png's rich honey-amber wheat!)
            vec3 rootCol = vec3(0.32, 0.14, 0.012);
            vec3 midCol  = vec3(0.84, 0.44, 0.045);
            vec3 tipCol  = vec3(1.18, 0.80, 0.16);

            vec3 col = mix(rootCol, midCol, smoothstep(0.0, 0.50, vBladeT));
            col = mix(col, tipCol, smoothstep(0.42, 1.0, vBladeT));

            float rowFurrow = sin(vWorldPos.x * 0.92 + vWorldPos.z * 0.45) * 0.11;
            col *= (0.86 + vSeed * 0.24 + vGust * 0.16 * vBladeT + rowFurrow);

            vec3 N = normalize(vWorldNormal);
            vec3 L = normalize(uSunDir);
            float wrap = clamp((dot(N, L) + 0.55) / 1.55, 0.0, 1.0);
            col *= (0.54 + 0.64 * wrap);

            float dist = length(cameraPosition - vWorldPos);
            float fogFactor = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
            col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

            if (uApplyOutput > 0.5) {
              col = col / (col + vec3(0.85));
              col = pow(max(col, vec3(0.0)), vec3(1.0 / 2.2));
            }
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      }),
    );

    const instMesh = new THREE.InstancedMesh(wheatGeo, wheatMat, instances.length);
    instMesh.name = 'WavingGoldenWheatField';

    const seeds = new Float32Array(instances.length);
    const dummy = new THREE.Object3D();

    instances.forEach((item, i) => {
      dummy.position.set(item.x, item.y, item.z);
      dummy.rotation.set(0, item.yaw, 0);
      dummy.scale.set(item.scale, item.scale, item.scale);
      dummy.updateMatrix();
      instMesh.setMatrixAt(i, dummy.matrix);
      seeds[i] = item.phase;
    });

    wheatGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 1));
    instMesh.instanceMatrix.needsUpdate = true;
    this.group.add(instMesh);
  }

  /**
   * Thick, lush carpet of sunlit meadow grass blades across the foreground meadow & paddock
   * (threejs-procedural-vegetation):
   * - 4,200 overlapping 5-blade curved fan tufts (21k tris total in ONE draw call, no shadow-pass doubling!)
   * - Custom wind-sway vertex shader + sunlit lime-tip / rich emerald-root shading that blends seamlessly
   *   with the smooth meadow terrain and bends gently in rolling countryside breezes!
   */
  private buildForegroundGrassTufts(rng: () => number): void {
    const positions: number[] = [];
    const normals: number[] = [];
    const bladeT: number[] = [];
    const indices: number[] = [];

    const bladesPerTuft = 5;
    for (let b = 0; b < bladesPerTuft; b += 1) {
      const ang = (b / bladesPerTuft) * Math.PI * 2 + (b % 2) * 0.35;
      const ox = Math.cos(ang) * (0.08 + (b % 2) * 0.11);
      const oz = Math.sin(ang) * (0.08 + ((b + 1) % 2) * 0.11);
      const h = 0.28 + (b % 3) * 0.08;
      const lean = 0.13 + (b % 2) * 0.05;
      const w = 0.052;
      const px = -Math.sin(ang) * w;
      const pz = Math.cos(ang) * w;
      const base = positions.length / 3;

      positions.push(
        ox - px, 0, oz - pz,
        ox + px, 0, oz + pz,
        ox + Math.cos(ang) * lean, h, oz + Math.sin(ang) * lean,
      );
      normals.push(
        Math.cos(ang) * 0.25, 0.94, Math.sin(ang) * 0.25,
        Math.cos(ang) * 0.25, 0.94, Math.sin(ang) * 0.25,
        Math.cos(ang) * 0.35, 0.90, Math.sin(ang) * 0.35,
      );
      bladeT.push(0, 0, 1);
      indices.push(base, base + 1, base + 2);
    }

    const tuftGeo = this.track(new THREE.BufferGeometry());
    tuftGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    tuftGeo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    tuftGeo.setAttribute('aBladeT', new THREE.Float32BufferAttribute(bladeT, 1));
    tuftGeo.setIndex(indices);
    tuftGeo.computeBoundingSphere();

    const tuftMat = this.track(
      new THREE.ShaderMaterial({
        uniforms: this.wheatUniforms,
        side: THREE.DoubleSide,
        toneMapped: false,
        vertexShader: /* glsl */ `
          attribute float aBladeT;
          attribute float aSeed;

          uniform float uTime;
          uniform float uWindStrength;

          varying float vBladeT;
          varying float vSeed;
          varying float vGust;
          varying vec3 vWorldPos;

          void main() {
            vBladeT = aBladeT;
            vSeed = aSeed;

            vec3 instOrigin = vec3(instanceMatrix[3].xyz);
            float gust = sin(instOrigin.x * 0.18 + instOrigin.z * 0.15 - uTime * 2.2 + aSeed * 2.0) * 0.5 + 0.5;
            vGust = gust;
            float sway = (0.2 + gust * 0.8) * uWindStrength * aBladeT;

            vec3 local = position;
            local.x += sway * 0.34;
            local.z += sway * 0.22;

            vec4 worldPos = modelMatrix * instanceMatrix * vec4(local, 1.0);
            vWorldPos = worldPos.xyz;
            gl_Position = projectionMatrix * viewMatrix * worldPos;
          }
        `,
        fragmentShader: /* glsl */ `
          precision highp float;

          uniform vec3 uFogColor;
          uniform float uFogDensity;
          uniform float uApplyOutput;

          varying float vBladeT;
          varying float vSeed;
          varying float vGust;
          varying vec3 vWorldPos;

          void main() {
            // Thick velvety lush pastoral grass palette matched to smooth terrain + sunlit yellow-lime tips!
            vec3 rootCol = vec3(0.065, 0.22, 0.015);
            vec3 midCol  = vec3(0.16, 0.44, 0.025);
            vec3 tipCol  = vec3(0.42, 0.72, 0.055);

            vec3 col = mix(rootCol, midCol, smoothstep(0.0, 0.45, vBladeT));
            col = mix(col, tipCol, smoothstep(0.35, 1.0, vBladeT));

            // Natural dappled meadow shade variation + sunlit breeze sheen across blade tips
            float dapple = 0.82 + vSeed * 0.30 + vGust * 0.14 * vBladeT;
            // Subtle darker shade right beneath left foreground trees & hedgerow band
            float treeShade = 1.0 - 0.32 * exp(-pow((vWorldPos.x + 5.8) / 4.2, 2.0) - pow((vWorldPos.z - 8.2) / 3.8, 2.0));
            col *= dapple * treeShade;

            float dist = length(cameraPosition - vWorldPos);
            float fogFactor = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
            col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

            if (uApplyOutput > 0.5) {
              col = col / (col + vec3(0.85));
              col = pow(max(col, vec3(0.0)), vec3(1.0 / 2.2));
            }
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      }),
    );

    const matrices: THREE.Matrix4[] = [];
    const seeds: number[] = [];
    const dummy = new THREE.Object3D();

    // Dense foreground carpet right underneath & ahead of the paper plane (z = -24 to +24)
    for (let i = 0; i < 4200; i += 1) {
      // Bias extra density right across the foreground meadow & paddock visible in hero view
      const nearBias = rng() < 0.72;
      const x = nearBias ? -15 + rng() * 25 : -24 + rng() * 34;
      const z = nearBias ? -8 + rng() * 31 : -26 + rng() * 48;
      const rx = getRiverCenterX(z);
      const rw = getRiverHalfWidth(z);
      if (Math.abs(x - rx) < rw + 1.35) continue;
      if (x > rx + rw + 3.2 && getWheatWeight(x, z) > 0.35) continue;

      const y = sampleTerrainHeight(x, z) - 0.03;
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      const s = 0.85 + rng() * 0.95;
      dummy.scale.set(s, s * (0.85 + rng() * 0.35), s);
      dummy.updateMatrix();
      matrices.push(dummy.matrix.clone());
      seeds.push(rng());
    }

    tuftGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(new Float32Array(seeds), 1));
    const grassInst = new THREE.InstancedMesh(tuftGeo, tuftMat, matrices.length);
    grassInst.name = 'ForegroundMeadowTufts';
    matrices.forEach((m, i) => grassInst.setMatrixAt(i, m));
    grassInst.instanceMatrix.needsUpdate = true;
    this.group.add(grassInst);
  }

  private buildMeadowWildflowersAndBoulders(materials: SharedMaterialKit, rng: () => number): void {
    const petalGeo = this.track(new THREE.CircleGeometry(0.11, 5));
    petalGeo.rotateX(-Math.PI / 2);

    const flowerMat = this.track(new THREE.MeshBasicMaterial({ color: 0xffffff }));
    const flowerSpecs: Array<{ x: number; y: number; z: number; scale: number; color: THREE.Color }> = [];
    const white = new THREE.Color('#fffdf4');
    const yellow = new THREE.Color('#ffe25a');

    for (let c = 0; c < 48; c += 1) {
      const cx = -15 + rng() * 26;
      const cz = -12 + rng() * 34;
      const rx = getRiverCenterX(cz);
      const rw = getRiverHalfWidth(cz);
      if (Math.abs(cx - rx) < rw + 1.8) continue;

      const countInPatch = 4 + Math.floor(rng() * 5);
      for (let k = 0; k < countInPatch; k += 1) {
        const fx = cx + (rng() - 0.5) * 2.2;
        const fz = cz + (rng() - 0.5) * 2.2;
        const fy = sampleTerrainHeight(fx, fz) + 0.05;
        flowerSpecs.push({
          x: fx,
          y: fy,
          z: fz,
          scale: 0.65 + rng() * 0.72,
          color: rng() > 0.34 ? white : yellow,
        });
      }
    }

    const flowerInst = new THREE.InstancedMesh(petalGeo, flowerMat, flowerSpecs.length);
    flowerInst.name = 'MeadowWildflowers';
    const dummy = new THREE.Object3D();
    flowerSpecs.forEach((f, i) => {
      dummy.position.set(f.x, f.y, f.z);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      dummy.scale.setScalar(f.scale);
      dummy.updateMatrix();
      flowerInst.setMatrixAt(i, dummy.matrix);
      flowerInst.setColorAt(i, f.color);
    });
    flowerInst.instanceMatrix.needsUpdate = true;
    if (flowerInst.instanceColor) flowerInst.instanceColor.needsUpdate = true;
    this.group.add(flowerInst);

    // Foreground sculpted pale-warm meadow boulder right below-left of paper plane (matches image!)
    const rawRock = new THREE.DodecahedronGeometry(0.58, 0);
    const boulderGeo = rawRock.toNonIndexed();
    rawRock.dispose();
    const pos = boulderGeo.getAttribute('position');
    const cols = new Float32Array(pos.count * 3);
    const topC = new THREE.Color('#cfc9be');
    const botC = new THREE.Color('#7d7a73');
    const tmp = new THREE.Color();
    for (let i = 0; i < pos.count; i += 1) {
      const y = pos.getY(i);
      pos.setY(i, y * 0.72);
      tmp.copy(botC).lerp(topC, THREE.MathUtils.clamp((y + 0.58) / 1.16, 0, 1));
      cols[i * 3] = tmp.r;
      cols[i * 3 + 1] = tmp.g;
      cols[i * 3 + 2] = tmp.b;
    }
    boulderGeo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    boulderGeo.computeVertexNormals();

    const boulderStaging = new THREE.Group();
    const meadowBoulders: Array<[number, number, number]> = [
      [-1.7, 14.8, 0.92],
      [-6.8, 16.2, 0.72],
      [4.5, 11.8, 0.68],
      [-9.8, 2.0, 0.78],
    ];
    for (const [bx, bz, sc] of meadowBoulders) {
      const rock = new THREE.Mesh(boulderGeo, materials.rockGray);
      rock.position.set(bx, sampleTerrainHeight(bx, bz) + 0.08, bz);
      rock.scale.set(sc * 1.2, sc * 0.85, sc);
      rock.rotation.set(0.15, rng() * Math.PI * 2, 0.1);
      rock.castShadow = true;
      rock.receiveShadow = true;
      boulderStaging.add(rock);
    }
    const compiledBoulders = mergeStaticGroupByMaterial(boulderStaging, 'MeadowBoulders');
    compiledBoulders.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) this.track(m.geometry);
    });
    boulderGeo.dispose();
    this.group.add(compiledBoulders);
  }

  /**
   * Refined Launch Grove foreground framing matched directly to paper-plane-concept.png:
   * - Delicate organic curving wooden bough in upper-left corner with 18 smaller sunlit backlit leaf clusters!
   * - Compact bottom-left & bottom-right lush foreground foliage crowns (softened gently by our corner bokeh pass!).
   */
  private buildLaunchGroveForegroundFraming(
    materials: SharedMaterialKit,
    rng: () => number,
  ): void {
    const staging = new THREE.Group();
    const tempGeos: THREE.BufferGeometry[] = [];
    const trackTemp = <T extends THREE.BufferGeometry>(g: T): T => {
      tempGeos.push(g);
      return g;
    };

    // 1. Delicate curving sunlit wooden bough entering ONLY the top-left corner, anchored into a real oak tree!
    const anchorTrunkBaseY = sampleTerrainHeight(-4.95, 24.45) - 0.35;
    const trunkCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-4.95, anchorTrunkBaseY, 24.45),
      new THREE.Vector3(-4.72, anchorTrunkBaseY + 3.4, 24.25),
      new THREE.Vector3(-4.1, 10.95, 24.0),
    ]);
    const anchorTrunkGeo = trackTemp(new THREE.TubeGeometry(trunkCurve, 8, 0.22, 6, false));
    staging.add(new THREE.Mesh(anchorTrunkGeo, materials.treeBark));

    // Full sunlit oak crown crowning the anchor trunk (sits cleanly left of reference camera, frames Start House yard on return!)
    const yardOakGeo = this.createFacetedTreeCanopyGeometry(73);
    const yardOakCrown = new THREE.Mesh(yardOakGeo, materials.foliageCanopy);
    yardOakCrown.position.set(-5.0, anchorTrunkBaseY + 3.4, 24.55);
    yardOakCrown.scale.set(0.92, 0.96, 0.92);
    staging.add(yardOakCrown);

    const branchCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-4.1, 10.95, 24.0),
      new THREE.Vector3(-3.0, 11.82, 23.45),
      new THREE.Vector3(-2.15, 12.28, 23.05),
      new THREE.Vector3(-1.55, 12.52, 22.85),
    ]);
    const branchGeo = trackTemp(new THREE.TubeGeometry(branchCurve, 10, 0.068, 6, false));
    staging.add(new THREE.Mesh(branchGeo, materials.treeBark));

    const twigCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-2.9, 11.90, 23.4),
      new THREE.Vector3(-2.25, 12.40, 23.1),
      new THREE.Vector3(-1.7, 12.64, 22.9),
    ]);
    const twigGeo = trackTemp(new THREE.TubeGeometry(twigCurve, 6, 0.040, 5, false));
    staging.add(new THREE.Mesh(twigGeo, materials.treeBark));

    const twigCurveB = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-3.35, 11.55, 23.6),
      new THREE.Vector3(-2.72, 11.78, 23.38),
      new THREE.Vector3(-2.35, 11.92, 23.22),
    ]);
    const twigGeoB = trackTemp(new THREE.TubeGeometry(twigCurveB, 6, 0.032, 5, false));
    staging.add(new THREE.Mesh(twigGeoB, materials.treeBark));

    // Smaller, delicate warm backlit olive-gold leaves (20 crisp sculpted clusters!)
    const leafGeo = trackTemp(new THREE.IcosahedronGeometry(0.24, 0).toNonIndexed());
    const lPos = leafGeo.getAttribute('position');
    const lCols = new Float32Array(lPos.count * 3);
    const warmTip = new THREE.Color('#d2eb42');
    const oliveMid = new THREE.Color('#74a822');
    const deepTwig = new THREE.Color('#3b6916');
    const tmp = new THREE.Color();
    for (let i = 0; i < lPos.count; i += 1) {
      const y = lPos.getY(i);
      const x = lPos.getX(i);
      const t = THREE.MathUtils.clamp((y - x * 0.4 + 0.24) / 0.48, 0, 1);
      if (t > 0.5) tmp.copy(oliveMid).lerp(warmTip, (t - 0.5) * 2);
      else tmp.copy(deepTwig).lerp(oliveMid, t * 2);
      lCols[i * 3] = tmp.r;
      lCols[i * 3 + 1] = tmp.g;
      lCols[i * 3 + 2] = tmp.b;
    }
    leafGeo.setAttribute('color', new THREE.BufferAttribute(lCols, 3));
    leafGeo.computeVertexNormals();

    const overheadLeaves: Array<[number, number, number, number]> = [
      [-3.55, 12.34, 23.58, 1.15],
      [-3.18, 12.48, 23.42, 1.05],
      [-2.82, 12.38, 23.3, 0.96],
      [-2.52, 12.58, 23.2, 1.02],
      [-2.18, 12.48, 23.06, 0.94],
      [-1.88, 12.64, 22.96, 0.92],
      [-1.56, 12.56, 22.85, 0.86],
      [-1.28, 12.70, 22.78, 0.78],
      [-3.12, 11.96, 23.48, 0.88],
      [-2.75, 12.04, 23.34, 0.84],
      [-2.38, 11.94, 23.22, 0.84],
      [-2.18, 11.92, 23.16, 0.78],
      [-2.05, 12.14, 23.1, 0.82],
      [-1.78, 12.28, 22.98, 0.76],
      [-1.45, 12.38, 22.86, 0.72],
      [-3.68, 11.90, 23.66, 0.95],
      [-3.4, 11.62, 23.58, 0.82],
      [-2.62, 12.74, 23.22, 0.85],
      [-2.02, 12.78, 23.02, 0.8],
    ];

    for (const [lx, ly, lz, sc] of overheadLeaves) {
      const leaf = new THREE.Mesh(leafGeo, materials.foliageCanopy);
      leaf.position.set(lx, ly, lz);
      leaf.scale.set(sc * 1.25, sc * 0.65, sc * 0.92);
      leaf.rotation.set(rng() * 0.7, rng() * Math.PI, rng() * 0.7);
      staging.add(leaf);
    }

    // 2. Lush soft-framing bottom-left & bottom-right foreground foliage crowns (softened by corner bokeh!)
    const cornerCanopyGeo = this.createFacetedTreeCanopyGeometry(88);
    const cornerSpecs: Array<[number, number, number, number]> = [
      [-4.25, 4.95, 22.2, 0.76],
      [-5.55, 4.7, 20.6, 0.86],
      [4.35, 4.88, 22.2, 0.76],
      [5.65, 4.65, 20.6, 0.84],
    ];

    for (const [cx, cy, cz, sc] of cornerSpecs) {
      const crown = new THREE.Mesh(cornerCanopyGeo, materials.foliageCanopy);
      crown.position.set(cx, cy, cz);
      crown.scale.setScalar(sc);
      crown.rotation.y = rng() * Math.PI * 2;
      staging.add(crown);
    }

    const compiledGrove = mergeStaticGroupByMaterial(staging, 'LaunchGroveFraming');
    compiledGrove.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) this.track(m.geometry);
    });
    for (const g of tempGeos) g.dispose();
    this.group.add(compiledGrove);
  }

  update(elapsedSeconds: number, sunDirection: THREE.Vector3): void {
    this.wheatUniforms.uTime.value = elapsedSeconds;
    this.wheatUniforms.uSunDir.value.copy(sunDirection).normalize();
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
  }
}
