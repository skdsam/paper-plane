import * as THREE from 'three';
import type { SharedMaterialKit } from '../../assets/MaterialLibrary';
import { mergeStaticGroupByMaterial } from '../../utils/mergeByMaterial';
import { LANDMARK_COORDS, WATER_LEVEL, sampleTerrainHeight } from '../WorldFields';

interface CurtainRig {
  mesh: THREE.Mesh;
  side: number;
  baseRotY: number;
  phase: number;
}

interface ChimneySmoke {
  sprite: THREE.Sprite;
  origin: THREE.Vector3;
  phase: number;
}

/**
 * Authored two-way delivery houses for the Paper Plane countryside loop:
 * 1) Lakeside Cottage at the far end of the sunlit lake (facing +Z back across the water)
 *    with a wide-open upstairs fly-in bedroom window, glowing warm interior alcove,
 *    open shutters, fluttering curtains, wooden lakeside dock/jetty, lantern, and bobbing rowboat.
 * 2) Start House behind the launch ridge (facing -Z down the valley) with a matching
 *    open upstairs fly-in bedroom window for returning a reply back to the start point.
 *
 * All static architecture per house is compiled by material slot via mergeStaticGroupByMaterial
 * to keep desktop & mobile draw-call and triangle budgets ultra-lean.
 */
export class DeliveryHouses {
  readonly group = new THREE.Group();
  readonly lakeHouseGroup = new THREE.Group();
  readonly startHouseGroup = new THREE.Group();

  /** Exact world-space center of the Lake House open upstairs fly-in window. */
  readonly lakeWindowTarget: THREE.Vector3;
  /** Safe airborne launch point right outside the Lake House window facing +Z across the lake. */
  readonly lakeLaunchPosition: THREE.Vector3;
  /** Exact world-space center of the Start House open upstairs fly-in window. */
  readonly startWindowTarget: THREE.Vector3;

  private readonly curtains: CurtainRig[] = [];
  private readonly smokePuffs: ChimneySmoke[] = [];
  private readonly rowboatGroup: THREE.Group;
  private readonly rowboatBaseY: number;
  private readonly ownedMaterials: THREE.Material[] = [];
  private readonly ownedGeos: THREE.BufferGeometry[] = [];

  constructor(materials: SharedMaterialKit) {
    this.group.name = 'DeliveryHouses';
    this.lakeHouseGroup.name = 'LakeHouse';
    this.startHouseGroup.name = 'StartHouse';

    const warmInteriorMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#ffe3a8',
        emissive: '#ffb84d',
        emissiveIntensity: 0.95,
        roughness: 0.9,
      }),
    );

    const shutterMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#3f7ea6',
        roughness: 0.78,
        flatShading: true,
      }),
    );

    const curtainMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#fffbf0',
        emissive: '#fff0d4',
        emissiveIntensity: 0.22,
        roughness: 0.92,
        side: THREE.DoubleSide,
      }),
    );

    const flowerPinkMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#f26689',
        roughness: 0.82,
        flatShading: true,
      }),
    );

    const gardenBushMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#3f841e',
        roughness: 0.84,
        flatShading: true,
      }),
    );

    const lanternGlowMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#fff4c4',
        emissive: '#ffbe44',
        emissiveIntensity: 1.6,
        roughness: 0.3,
      }),
    );

    const boatHullMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: '#c94c38',
        roughness: 0.8,
        flatShading: true,
      }),
    );

    // 1. Build the Lakefront Delivery House facing +Z across the lake
    const lakeX = LANDMARK_COORDS.lakeHouse.x;
    const lakeZ = LANDMARK_COORDS.lakeHouse.z;
    const lakeY = Math.max(WATER_LEVEL + 1.4, sampleTerrainHeight(lakeX, lakeZ));
    const lakeBuilt = this.buildHouseWithOpenWindow({
      name: 'LakeHouseStatic',
      materials,
      warmInteriorMat,
      shutterMat,
      curtainMat,
      flowerMat: flowerPinkMat,
      bushMat: gardenBushMat,
      lanternGlowMat,
      worldPos: new THREE.Vector3(lakeX, lakeY, lakeZ),
      rotY: 0,
      addLakesideDock: true,
      addSmoke: true,
      smokeParent: this.lakeHouseGroup,
    });
    this.lakeHouseGroup.add(lakeBuilt.compiledStatic, ...lakeBuilt.dynamicNodes);
    this.lakeWindowTarget = lakeBuilt.windowWorldCenter;
    this.lakeLaunchPosition = new THREE.Vector3(
      this.lakeWindowTarget.x,
      this.lakeWindowTarget.y + 0.8,
      this.lakeWindowTarget.z + 9.2,
    );

    // Moored wooden rowboat gently bobbing beside the lakeside jetty
    this.rowboatBaseY = WATER_LEVEL + 0.14;
    this.rowboatGroup = this.buildRowboat(materials, boatHullMat);
    this.rowboatGroup.position.set(lakeX + 3.4, this.rowboatBaseY, lakeZ + 9.2);
    this.rowboatGroup.rotation.y = 0.38;
    this.lakeHouseGroup.add(this.rowboatGroup);

    // 2. Build the Start House behind the launch ridge facing -Z down the valley
    const startX = LANDMARK_COORDS.startHouse.x;
    const startZ = LANDMARK_COORDS.startHouse.z;
    const startY = Math.max(WATER_LEVEL + 2.5, sampleTerrainHeight(startX, startZ));
    const startBuilt = this.buildHouseWithOpenWindow({
      name: 'StartHouseStatic',
      materials,
      warmInteriorMat,
      shutterMat,
      curtainMat,
      flowerMat: flowerPinkMat,
      bushMat: gardenBushMat,
      lanternGlowMat,
      worldPos: new THREE.Vector3(startX, startY, startZ),
      rotY: Math.PI,
      addLakesideDock: false,
      addSmoke: false,
      smokeParent: this.startHouseGroup,
    });
    this.startHouseGroup.add(startBuilt.compiledStatic, ...startBuilt.dynamicNodes);
    this.startWindowTarget = startBuilt.windowWorldCenter;

    this.group.add(this.lakeHouseGroup, this.startHouseGroup);
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.ownedMaterials.push(m);
    return m;
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.ownedGeos.push(g);
    return g;
  }

  setStartHouseVisible(visible: boolean): void {
    this.startHouseGroup.visible = visible;
  }

  setLakeHouseVisible(visible: boolean): void {
    this.lakeHouseGroup.visible = visible;
  }

  private buildHouseWithOpenWindow(opts: {
    name: string;
    materials: SharedMaterialKit;
    warmInteriorMat: THREE.MeshStandardMaterial;
    shutterMat: THREE.MeshStandardMaterial;
    curtainMat: THREE.MeshStandardMaterial;
    flowerMat: THREE.MeshStandardMaterial;
    bushMat: THREE.MeshStandardMaterial;
    lanternGlowMat: THREE.MeshStandardMaterial;
    worldPos: THREE.Vector3;
    rotY: number;
    addLakesideDock: boolean;
    addSmoke: boolean;
    smokeParent: THREE.Group;
  }): {
    compiledStatic: THREE.Group;
    dynamicNodes: THREE.Object3D[];
    windowWorldCenter: THREE.Vector3;
  } {
    const {
      name,
      materials,
      warmInteriorMat,
      shutterMat,
      curtainMat,
      flowerMat,
      bushMat,
      lanternGlowMat,
      worldPos,
      rotY,
      addLakesideDock,
      addSmoke,
      smokeParent,
    } = opts;

    const staging = new THREE.Group();
    const root = new THREE.Group();
    root.position.copy(worldPos);
    root.rotation.y = rotY;
    staging.add(root);

    const tempGeos: THREE.BufferGeometry[] = [];
    const tmpGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      tempGeos.push(g);
      return g;
    };

    const w = 10.6;
    const d = 7.0;
    const wallH = 6.0;
    const roofPeakH = 3.7;

    // Hero upstairs open window dimensions (centered on the front +Z wall!)
    const winW = 3.3;
    const winH = 2.45;
    const winBottomY = 3.15;
    const winCenterY = winBottomY + winH * 0.5;
    const winTopY = winBottomY + winH;
    const halfD = d * 0.5;

    // 1. Stone foundation plinth so house sits solidly into sloping shoreline terrain
    const plinth = new THREE.Mesh(
      tmpGeo(new THREE.BoxGeometry(w + 0.5, 2.4, d + 0.5)),
      materials.bridgeStone,
    );
    plinth.position.set(0, -1.1, 0);
    plinth.receiveShadow = true;
    root.add(plinth);

    // 2. Main house body constructed around a TRUE physical recessed open window!
    // Back half + full sides + front wall segments framing the open window opening cleanly:
    const backMass = new THREE.Mesh(
      tmpGeo(new THREE.BoxGeometry(w, wallH, d - 2.3)),
      materials.cottageStone,
    );
    backMass.position.set(0, wallH * 0.5, -1.15);
    backMass.castShadow = true;
    backMass.receiveShadow = true;
    root.add(backMass);

    // Front lower story below the open upstairs window
    const frontLower = new THREE.Mesh(
      tmpGeo(new THREE.BoxGeometry(w, winBottomY, 2.35)),
      materials.cottageStone,
    );
    frontLower.position.set(0, winBottomY * 0.5, halfD - 1.175);
    frontLower.castShadow = true;
    frontLower.receiveShadow = true;
    root.add(frontLower);

    // Left & right upper front piers flanking the open window opening
    const sidePierW = (w - winW) * 0.5;
    const upperPierH = wallH - winBottomY;
    const sidePierGeo = tmpGeo(new THREE.BoxGeometry(sidePierW, upperPierH, 2.35));
    for (const s of [-1, 1]) {
      const pier = new THREE.Mesh(sidePierGeo, materials.cottageStone);
      pier.position.set(s * (winW * 0.5 + sidePierW * 0.5), winBottomY + upperPierH * 0.5, halfD - 1.175);
      pier.castShadow = true;
      pier.receiveShadow = true;
      root.add(pier);
    }

    // Upper lintel strip above the open window
    const lintelH = Math.max(0.35, wallH - winTopY);
    const lintel = new THREE.Mesh(
      tmpGeo(new THREE.BoxGeometry(winW + 0.1, lintelH, 2.35)),
      materials.cottageStone,
    );
    lintel.position.set(0, winTopY + lintelH * 0.5, halfD - 1.175);
    lintel.castShadow = true;
    root.add(lintel);

    // 3. Cozy warm amber-lit interior bedroom alcove visible right inside the open window!
    const alcoveBack = new THREE.Mesh(
      tmpGeo(new THREE.BoxGeometry(winW - 0.12, winH - 0.1, 0.14)),
      warmInteriorMat,
    );
    alcoveBack.position.set(0, winCenterY, halfD - 2.22);
    root.add(alcoveBack);

    const alcoveFloor = new THREE.Mesh(
      tmpGeo(new THREE.BoxGeometry(winW - 0.1, 0.12, 2.2)),
      materials.woodWarm,
    );
    alcoveFloor.position.set(0, winBottomY + 0.06, halfD - 1.15);
    root.add(alcoveFloor);

    const alcoveCeil = new THREE.Mesh(
      tmpGeo(new THREE.BoxGeometry(winW - 0.1, 0.12, 2.2)),
      warmInteriorMat,
    );
    alcoveCeil.position.set(0, winTopY - 0.06, halfD - 1.15);
    root.add(alcoveCeil);

    const alcoveSideGeo = tmpGeo(new THREE.BoxGeometry(0.12, winH - 0.1, 2.2));
    for (const s of [-1, 1]) {
      const sideWall = new THREE.Mesh(alcoveSideGeo, warmInteriorMat);
      sideWall.position.set(s * (winW * 0.5 - 0.06), winCenterY, halfD - 1.15);
      root.add(sideWall);
    }

    // Little cozy writing desk silhouette inside the lit bedroom alcove!
    const desk = new THREE.Mesh(
      tmpGeo(new THREE.BoxGeometry(1.75, 0.62, 0.85)),
      materials.woodDark,
    );
    desk.position.set(0, winBottomY + 0.36, halfD - 1.45);
    root.add(desk);

    // 4. Crisp timber window trim, swung-open blue shutters, dormer hood & flower box!
    const jamGeo = tmpGeo(new THREE.BoxGeometry(0.18, winH + 0.24, 0.28));
    for (const s of [-1, 1]) {
      const jamb = new THREE.Mesh(jamGeo, materials.cottagePlaster);
      jamb.position.set(s * (winW * 0.5 + 0.06), winCenterY, halfD + 0.05);
      root.add(jamb);
    }
    const topTrim = new THREE.Mesh(
      tmpGeo(new THREE.BoxGeometry(winW + 0.42, 0.2, 0.32)),
      materials.cottagePlaster,
    );
    topTrim.position.set(0, winTopY + 0.08, halfD + 0.06);
    root.add(topTrim);

    const sill = new THREE.Mesh(
      tmpGeo(new THREE.BoxGeometry(winW + 0.55, 0.22, 0.58)),
      materials.woodWarm,
    );
    sill.position.set(0, winBottomY - 0.06, halfD + 0.2);
    sill.castShadow = true;
    root.add(sill);

    // Flower box & cheerful blossoms underneath the open window
    const flowerBox = new THREE.Mesh(
      tmpGeo(new THREE.BoxGeometry(winW * 0.78, 0.34, 0.42)),
      materials.woodDark,
    );
    flowerBox.position.set(0, winBottomY - 0.32, halfD + 0.26);
    root.add(flowerBox);

    const bloomGeo = tmpGeo(new THREE.DodecahedronGeometry(0.22, 0));
    for (let bx = -1.0; bx <= 1.05; bx += 0.5) {
      const bloom = new THREE.Mesh(bloomGeo, flowerMat);
      bloom.position.set(bx, winBottomY - 0.06, halfD + 0.32);
      bloom.scale.set(1.15, 0.85, 0.95);
      root.add(bloom);
    }

    // Swung-open wooden casement shutters framing the open window warmly
    const shutterGeo = tmpGeo(new THREE.BoxGeometry(0.88, winH - 0.06, 0.12));
    for (const s of [-1, 1]) {
      const shutter = new THREE.Mesh(shutterGeo, shutterMat);
      shutter.position.set(s * (winW * 0.5 + 0.52), winCenterY, halfD + 0.24);
      shutter.rotation.y = -s * 0.38;
      shutter.castShadow = true;
      root.add(shutter);
    }

    // Pitched dormer hood above the open window so it reads clearly across the whole lake!
    const hoodGeo = tmpGeo(new THREE.BoxGeometry(2.35, 0.2, 1.25));
    for (const s of [-1, 1]) {
      const hood = new THREE.Mesh(hoodGeo, materials.terracottaRoof);
      hood.position.set(s * 0.98, winTopY + 0.62, halfD + 0.45);
      hood.rotation.z = -s * 0.48;
      hood.castShadow = true;
      root.add(hood);
    }

    // 5. Gable walls + steep pitched terracotta roof + stone chimney
    const gableShape = new THREE.Shape();
    gableShape.moveTo(-halfD, 0);
    gableShape.lineTo(halfD, 0);
    gableShape.lineTo(0, roofPeakH);
    gableShape.closePath();

    const gableGeo = tmpGeo(
      new THREE.ExtrudeGeometry(gableShape, { depth: w - 0.06, bevelEnabled: false }),
    );
    gableGeo.rotateY(Math.PI / 2);
    gableGeo.translate(-(w - 0.06) * 0.5, wallH, 0);
    const gable = new THREE.Mesh(gableGeo, materials.cottageStone);
    gable.castShadow = true;
    gable.receiveShadow = true;
    root.add(gable);

    const slopeLen = Math.hypot(halfD + 0.72, roofPeakH + 0.28);
    const roofAngle = Math.atan2(roofPeakH, halfD);
    const roofPanelGeo = tmpGeo(new THREE.BoxGeometry(w + 1.15, 0.28, slopeLen));
    for (const side of [-1, 1]) {
      const panel = new THREE.Mesh(roofPanelGeo, materials.terracottaRoof);
      panel.position.set(0, wallH + roofPeakH * 0.5 + 0.08, side * (d * 0.25 + 0.16));
      panel.rotation.x = side * roofAngle;
      panel.castShadow = true;
      panel.receiveShadow = true;
      root.add(panel);
    }

    const ridge = new THREE.Mesh(
      tmpGeo(new THREE.BoxGeometry(w + 1.22, 0.3, 0.36)),
      materials.windmillCap,
    );
    ridge.position.set(0, wallH + roofPeakH + 0.16, 0);
    root.add(ridge);

    // Timber eaves fascia boards, half-timber belt course & corner posts for authentic Cotswold detail!
    const fasciaGeo = tmpGeo(new THREE.BoxGeometry(w + 1.18, 0.22, 0.18));
    for (const side of [-1, 1]) {
      const fascia = new THREE.Mesh(fasciaGeo, materials.woodDark);
      fascia.position.set(0, wallH - 0.06, side * (halfD + 0.58));
      root.add(fascia);
    }

    const beltBeam = new THREE.Mesh(
      tmpGeo(new THREE.BoxGeometry(w + 0.22, 0.22, d + 0.22)),
      materials.woodDark,
    );
    beltBeam.position.set(0, winBottomY - 0.38, 0);
    root.add(beltBeam);

    const cornerPostGeo = tmpGeo(new THREE.BoxGeometry(0.32, wallH + 0.1, 0.32));
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const post = new THREE.Mesh(cornerPostGeo, materials.woodDark);
        post.position.set(sx * (w * 0.5 + 0.02), wallH * 0.5, sz * (halfD + 0.02));
        root.add(post);
      }
    }

    const chimney = new THREE.Mesh(
      tmpGeo(new THREE.BoxGeometry(1.2, 3.1, 1.2)),
      materials.cottageStone,
    );
    chimney.position.set(-w * 0.34, wallH + roofPeakH - 0.1, -0.45);
    chimney.castShadow = true;
    root.add(chimney);

    const chimCap = new THREE.Mesh(
      tmpGeo(new THREE.BoxGeometry(1.42, 0.22, 1.42)),
      materials.churchStone,
    );
    chimCap.position.set(-w * 0.34, wallH + roofPeakH + 1.42, -0.45);
    root.add(chimCap);

    const pot = new THREE.Mesh(
      tmpGeo(new THREE.CylinderGeometry(0.22, 0.28, 0.58, 6)),
      materials.terracottaRoof,
    );
    pot.position.set(-w * 0.34, wallH + roofPeakH + 1.78, -0.45);
    root.add(pot);

    // 6. Ground-floor timber door, pitched porch canopy & crisp multi-pane glowing cottage windows!
    const doorFrame = new THREE.Mesh(
      tmpGeo(new THREE.BoxGeometry(1.52, 2.42, 0.22)),
      materials.woodDark,
    );
    doorFrame.position.set(0, 1.21, halfD + 0.04);
    root.add(doorFrame);

    const door = new THREE.Mesh(
      tmpGeo(new THREE.BoxGeometry(1.24, 2.22, 0.26)),
      materials.woodWarm,
    );
    door.position.set(0, 1.12, halfD + 0.06);
    root.add(door);

    const porchCanopy = new THREE.Mesh(
      tmpGeo(new THREE.BoxGeometry(2.25, 0.18, 1.1)),
      materials.terracottaRoof,
    );
    porchCanopy.position.set(0, 2.58, halfD + 0.52);
    porchCanopy.rotation.x = 0.36;
    porchCanopy.castShadow = true;
    root.add(porchCanopy);

    const lowerWinGeo = tmpGeo(new THREE.BoxGeometry(1.42, 1.24, 0.18));
    const lowerGlassGeo = tmpGeo(new THREE.BoxGeometry(1.16, 1.0, 0.22));
    const mullionVGeo = tmpGeo(new THREE.BoxGeometry(0.09, 1.04, 0.26));
    const mullionHGeo = tmpGeo(new THREE.BoxGeometry(1.18, 0.09, 0.26));
    const lowerSillGeo = tmpGeo(new THREE.BoxGeometry(1.58, 0.16, 0.34));

    for (const sx of [-3.2, 3.2]) {
      const frame = new THREE.Mesh(lowerWinGeo, materials.cottagePlaster);
      frame.position.set(sx, 1.65, halfD + 0.05);
      const glass = new THREE.Mesh(lowerGlassGeo, materials.windowGlass);
      glass.position.set(sx, 1.65, halfD + 0.07);
      const mV = new THREE.Mesh(mullionVGeo, materials.cottagePlaster);
      mV.position.set(sx, 1.65, halfD + 0.08);
      const mH = new THREE.Mesh(mullionHGeo, materials.cottagePlaster);
      mH.position.set(sx, 1.65, halfD + 0.08);
      const lSill = new THREE.Mesh(lowerSillGeo, materials.churchStone);
      lSill.position.set(sx, 1.02, halfD + 0.12);
      root.add(frame, glass, mV, mH, lSill);
    }

    // Lush ground-level garden flower hedges hugging the stone plinth corners so the house blends organically!
    const cornerBushGeo = tmpGeo(new THREE.DodecahedronGeometry(0.75, 0));
    for (const sx of [-4.6, 4.6]) {
      const bush = new THREE.Mesh(cornerBushGeo, bushMat);
      bush.position.set(sx, 0.35, halfD + 0.65);
      bush.scale.set(1.35, 0.85, 1.05);
      root.add(bush);

      const blossom = new THREE.Mesh(bloomGeo, flowerMat);
      blossom.position.set(sx, 0.86, halfD + 0.78);
      blossom.scale.setScalar(1.15);
      root.add(blossom);
    }

    // 7. Optional wooden lakeside jetty/dock, guard rails, mooring bollards & warm lantern post!
    if (addLakesideDock) {
      const dockY = WATER_LEVEL + 0.42 - worldPos.y;
      const dockDeck = new THREE.Mesh(
        tmpGeo(new THREE.BoxGeometry(3.4, 0.22, 9.2)),
        materials.woodWarm,
      );
      dockDeck.position.set(0, dockY, halfD + 4.9);
      dockDeck.castShadow = true;
      dockDeck.receiveShadow = true;
      root.add(dockDeck);

      // Side curb beams & mooring cleats along the wooden jetty
      const curbGeo = tmpGeo(new THREE.BoxGeometry(0.2, 0.24, 9.25));
      for (const px of [-1.62, 1.62]) {
        const curb = new THREE.Mesh(curbGeo, materials.woodDark);
        curb.position.set(px, dockY + 0.12, halfD + 4.9);
        root.add(curb);
      }

      // Stepped wooden walkway connecting front door to lakeside dock
      const stepDeck = new THREE.Mesh(
        tmpGeo(new THREE.BoxGeometry(2.6, 0.28, 2.2)),
        materials.woodWarm,
      );
      stepDeck.position.set(0, dockY * 0.45, halfD + 1.1);
      root.add(stepDeck);

      const pilingGeo = tmpGeo(new THREE.CylinderGeometry(0.19, 0.22, 2.6, 6));
      for (const px of [-1.48, 1.48]) {
        for (const pz of [halfD + 2.4, halfD + 5.8, halfD + 9.0]) {
          const piling = new THREE.Mesh(pilingGeo, materials.woodDark);
          piling.position.set(px, dockY - 0.65, pz);
          root.add(piling);
        }
      }

      // Warm dockside lantern post + top roof cap + glowing amber crystal at front-left jetty corner
      const lanternPost = new THREE.Mesh(
        tmpGeo(new THREE.CylinderGeometry(0.1, 0.13, 2.35, 6)),
        materials.woodDark,
      );
      lanternPost.position.set(-1.48, dockY + 1.18, halfD + 9.0);
      root.add(lanternPost);

      const lanternCap = new THREE.Mesh(
        tmpGeo(new THREE.ConeGeometry(0.38, 0.28, 4)),
        materials.woodDark,
      );
      lanternCap.position.set(-1.48, dockY + 2.68, halfD + 9.0);
      lanternCap.rotation.y = Math.PI / 4;
      root.add(lanternCap);

      const lanternLamp = new THREE.Mesh(
        tmpGeo(new THREE.OctahedronGeometry(0.28, 0)),
        lanternGlowMat,
      );
      lanternLamp.position.set(-1.48, dockY + 2.38, halfD + 9.0);
      root.add(lanternLamp);
    }

    root.updateMatrixWorld(true);
    const windowWorldCenter = new THREE.Vector3(0, winCenterY, halfD + 0.15).applyMatrix4(
      root.matrixWorld,
    );

    const compiledStatic = mergeStaticGroupByMaterial(staging, name);
    compiledStatic.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) this.trackGeo(m.geometry);
    });
    for (const g of tempGeos) g.dispose();

    // Animated lightweight billowing curtains inside left & right edges of the open window
    const dynamicNodes: THREE.Object3D[] = [];
    const curtainGeo = this.trackGeo(new THREE.PlaneGeometry(0.72, winH - 0.22, 1, 2));
    // Shift pivot to the outer window edge so rotating swings the curtain naturally in the breeze
    curtainGeo.translate(0.36, 0, 0);

    for (const side of [-1, 1]) {
      const mesh = new THREE.Mesh(curtainGeo, curtainMat);
      const localAnchor = new THREE.Vector3(
        side * (winW * 0.5 - 0.08),
        winCenterY,
        halfD - 0.16,
      ).applyMatrix4(root.matrixWorld);
      mesh.position.copy(localAnchor);
      const baseRotY = rotY + (side < 0 ? 0.35 : Math.PI - 0.35);
      mesh.rotation.y = baseRotY;
      dynamicNodes.push(mesh);
      this.curtains.push({
        mesh,
        side,
        baseRotY,
        phase: side * 1.4 + (addLakesideDock ? 0 : 2.1),
      });
    }

    if (addSmoke) {
      const smokeOrigin = new THREE.Vector3(-w * 0.34, wallH + roofPeakH + 2.05, -0.45).applyMatrix4(
        root.matrixWorld,
      );
      for (let i = 0; i < 4; i += 1) {
        const mat = materials.smokeSprite.clone();
        this.trackMat(mat);
        const sprite = new THREE.Sprite(mat);
        sprite.position.copy(smokeOrigin);
        smokeParent.add(sprite);
        this.smokePuffs.push({
          sprite,
          origin: smokeOrigin.clone(),
          phase: i / 4,
        });
      }
    }

    return { compiledStatic, dynamicNodes, windowWorldCenter };
  }

  private buildRowboat(
    materials: SharedMaterialKit,
    hullMat: THREE.MeshStandardMaterial,
  ): THREE.Group {
    const staging = new THREE.Group();
    const tempGeos: THREE.BufferGeometry[] = [];
    const tmpGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      tempGeos.push(g);
      return g;
    };

    const hull = new THREE.Mesh(tmpGeo(new THREE.BoxGeometry(1.35, 0.45, 2.75)), hullMat);
    hull.position.y = 0.08;
    staging.add(hull);

    const bow = new THREE.Mesh(tmpGeo(new THREE.ConeGeometry(0.68, 0.95, 4)), hullMat);
    bow.rotation.x = Math.PI / 2;
    bow.rotation.z = Math.PI / 4;
    bow.scale.set(1.0, 1.0, 0.48);
    bow.position.set(0, 0.14, 1.82);
    staging.add(bow);

    const bench = new THREE.Mesh(
      tmpGeo(new THREE.BoxGeometry(1.22, 0.1, 0.38)),
      materials.woodWarm,
    );
    bench.position.set(0, 0.32, 0);
    staging.add(bench);

    const compiled = mergeStaticGroupByMaterial(staging, 'LakesideRowboat');
    compiled.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) this.trackGeo(m.geometry);
    });
    for (const g of tempGeos) g.dispose();
    return compiled;
  }

  update(elapsedSeconds: number): void {
    for (const c of this.curtains) {
      c.mesh.rotation.y =
        c.baseRotY + Math.sin(elapsedSeconds * 2.2 + c.phase) * 0.24 * c.side;
      c.mesh.rotation.x = Math.sin(elapsedSeconds * 1.6 + c.phase) * 0.07;
    }

    this.rowboatGroup.position.y = this.rowboatBaseY + Math.sin(elapsedSeconds * 1.7) * 0.06;
    this.rowboatGroup.rotation.z = Math.sin(elapsedSeconds * 1.3) * 0.04;

    for (const puff of this.smokePuffs) {
      const t = (elapsedSeconds * 0.2 + puff.phase) % 1;
      puff.sprite.position.set(
        puff.origin.x + t * 2.2 + Math.sin(elapsedSeconds * 1.2 + puff.phase * 7) * 0.3 * t,
        puff.origin.y + t * 5.2,
        puff.origin.z + t * 0.9,
      );
      const scale = 0.8 + t * 2.5;
      puff.sprite.scale.set(scale, scale, 1);
      const fadeIn = THREE.MathUtils.smoothstep(t, 0, 0.18);
      const fadeOut = 1 - THREE.MathUtils.smoothstep(t, 0.45, 1.0);
      puff.sprite.material.opacity = fadeIn * fadeOut * 0.6;
    }
  }

  dispose(): void {
    for (const g of this.ownedGeos) g.dispose();
    for (const m of this.ownedMaterials) m.dispose();
  }
}
