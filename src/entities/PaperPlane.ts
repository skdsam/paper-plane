import * as THREE from 'three';
import type { SharedMaterialKit } from '../assets/MaterialLibrary';
import type { FlightInputState } from '../core/InputController';
import { LANDMARK_COORDS, WATER_LEVEL, sampleTerrainHeight } from '../world/WorldFields';

const TRAIL_SEGMENTS = 48;

interface TrailRibbon {
  mesh: THREE.Mesh;
  geometry: THREE.BufferGeometry;
  positions: Float32Array;
  points: THREE.Vector3[];
  rights: THREE.Vector3[];
}

/**
 * Reference-matched origami dart paper plane with authentic DOUBLE BOTTOM FOLD
 * (threejs-procedural-geometry + 3d-paper-material + threejs-procedural-vfx):
 *
 * Cross-section at trailing edge (left to right) matching paper-plane-concept.png:
 *   Left Wingtip
 *     -> Sunlit Left Upper Wing -> Left Inner Spine Ridge
 *     -> Deep Left Double-Fold Keel Panel -> Crisp Bottom Keel Spine Tip
 *     -> Deep Right Double-Fold Keel Panel (cool periwinkle shadow) -> Right Inner Spine Ridge
 *     -> Sunlit Right Upper Wing (with dual crimson wingtip stripes) -> Right Wingtip
 *   PLUS recessed dark-shaded left & right under-wing triangular overhang pockets
 *   that visibly frame the double bottom fold from behind!
 */
export class PaperPlane {
  readonly group = new THREE.Group();
  readonly visualRoot = new THREE.Group();
  readonly trailGroup = new THREE.Group();
  readonly contactShadowMesh: THREE.Mesh;

  readonly position = LANDMARK_COORDS.planeStart.clone();
  readonly velocity = new THREE.Vector3(0, 0, -13.5);

  // Reference glide attitude matched to paper-plane-concept.png:
  // Gentle left bank dips left wing low-left and lifts red-striped right wing slightly higher
  yaw = 0.055;
  pitch = -0.055;
  roll = 0.14;
  speed = 13.8;
  boostCharge = 1.0;

  private readonly leftTipLocal = new THREE.Vector3(-1.46, -0.09, 0.56);
  private readonly rightTipLocal = new THREE.Vector3(1.46, -0.09, 0.56);
  private readonly leftTrail: TrailRibbon;
  private readonly rightTrail: TrailRibbon;
  private readonly trailMaterial: THREE.ShaderMaterial;
  private readonly innerKeelLeftMat: THREE.MeshStandardMaterial;
  private readonly innerKeelRightMat: THREE.MeshStandardMaterial;
  private readonly underPocketMat: THREE.MeshStandardMaterial;
  private readonly disposableGeos: THREE.BufferGeometry[] = [];
  private trailTimer = 0;

  private readonly tmpVecA = new THREE.Vector3();
  private readonly tmpVecB = new THREE.Vector3();
  private readonly tmpRight = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpEuler = new THREE.Euler(0, 0, 0, 'YXZ');

  constructor(materials: SharedMaterialKit) {
    this.group.name = 'PaperPlaneRoot';
    this.visualRoot.name = 'PaperPlaneMeshGroup';
    this.trailGroup.name = 'WingtipVortexTrails';

    // Distinct paper crease lighting tones matching the exact origami fold contrast in paper-plane-concept.png:
    // 1. Left bottom-fold keel wall catches soft luminous cool-white bounced sky light
    this.innerKeelLeftMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#dfe8f6'),
      roughness: 0.9,
      metalness: 0.0,
      envMapIntensity: 0.28,
      side: THREE.DoubleSide,
    });

    // 2. Right bottom-fold keel wall sits in crisp periwinkle-blue shadow
    this.innerKeelRightMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#95aed4'),
      roughness: 0.92,
      metalness: 0.0,
      envMapIntensity: 0.22,
      side: THREE.DoubleSide,
    });

    // 3. Recessed under-wing overhang pockets tucked behind the double keel folds
    this.underPocketMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#667ea8'),
      roughness: 0.94,
      metalness: 0.0,
      envMapIntensity: 0.18,
      side: THREE.DoubleSide,
    });

    const { topGeo, leftKeelGeo, rightKeelGeo, underPocketGeo, edgeGeo } =
      this.createDoubleFoldDartGeometries();

    const topWings = new THREE.Mesh(topGeo, materials.paperTop);
    topWings.name = 'PaperPlaneTopWings';
    topWings.castShadow = true;
    topWings.receiveShadow = true;

    const leftKeel = new THREE.Mesh(leftKeelGeo, this.innerKeelLeftMat);
    leftKeel.name = 'PaperPlaneLeftDoubleFold';
    leftKeel.castShadow = true;
    leftKeel.receiveShadow = true;

    const rightKeel = new THREE.Mesh(rightKeelGeo, this.innerKeelRightMat);
    rightKeel.name = 'PaperPlaneRightDoubleFold';
    rightKeel.castShadow = true;
    rightKeel.receiveShadow = true;

    const underPocket = new THREE.Mesh(underPocketGeo, this.underPocketMat);
    underPocket.name = 'PaperPlaneUnderWingPockets';
    underPocket.castShadow = true;
    underPocket.receiveShadow = true;

    const paperThickness = new THREE.Mesh(edgeGeo, materials.paperUnder);
    paperThickness.name = 'PaperPlaneThicknessRim';
    paperThickness.castShadow = false;

    this.visualRoot.add(topWings, leftKeel, rightKeel, underPocket, paperThickness);
    this.group.add(this.visualRoot);

    // Delicate double-filament swirling white wingtip vortex ribbon shader
    this.trailMaterial = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uColor: { value: new THREE.Color('#ffffff') },
        uOpacity: { value: 0.64 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform vec3 uColor;
        uniform float uOpacity;
        varying vec2 vUv;

        void main() {
          float w = vUv.x;
          float f1 = exp(-pow((w - 0.36) * 6.8, 2.0));
          float f2 = exp(-pow((w - 0.68) * 8.2, 2.0)) * 0.72;
          float mist = exp(-pow((w - 0.5) * 3.0, 2.0)) * 0.22;
          float profile = clamp(f1 + f2 + mist, 0.0, 1.0);

          float headFade = smoothstep(0.0, 0.05, vUv.y);
          float tailFade = pow(max(1.0 - vUv.y, 0.0), 1.35);
          float alpha = clamp(profile * headFade * tailFade * uOpacity, 0.0, 1.0);
          gl_FragColor = vec4(uColor, alpha);
        }
      `,
    });

    this.leftTrail = this.createTrailRibbon('LeftWingtipTrail');
    this.rightTrail = this.createTrailRibbon('RightWingtipTrail');
    this.trailGroup.add(this.leftTrail.mesh, this.rightTrail.mesh);

    const shadowGeo = new THREE.PlaneGeometry(3.2, 3.2);
    shadowGeo.rotateX(-Math.PI / 2);
    this.disposableGeos.push(shadowGeo);
    this.contactShadowMesh = new THREE.Mesh(shadowGeo, materials.contactShadow);
    this.contactShadowMesh.name = 'PaperPlaneGroundShadow';

    this.resetToReferencePose();
  }

  /**
   * Sculpted authentic DOUBLE-BOTTOM-FOLD origami dart geometry matched closely to paper-plane-concept.png:
   * - Top silhouette: crisp central apex peak at nose -> sweeping outer left & right wings with subtle crease break.
   * - Double bottom fold: TWO crisp angled keel halves dropping from stepped inner wing shoulders
   *   down to a twin-pinched central spine crease, PLUS dark recessed under-wing fold flaps tucked cleanly
   *   under both left and right wings (producing the unmistakable layered 3D origami belly silhouette!).
   */
  private createDoubleFoldDartGeometries(): {
    topGeo: THREE.BufferGeometry;
    leftKeelGeo: THREE.BufferGeometry;
    rightKeelGeo: THREE.BufferGeometry;
    underPocketGeo: THREE.BufferGeometry;
    edgeGeo: THREE.BufferGeometry;
  } {
    const nose = new THREE.Vector3(0, 0.16, -1.28);

    // Outer swept wings
    const leftTip = new THREE.Vector3(-1.46, -0.09, 0.56);
    const rightTip = new THREE.Vector3(1.46, -0.09, 0.56);
    const leftMid = new THREE.Vector3(-0.74, -0.01, 0.62);
    const rightMid = new THREE.Vector3(0.74, -0.01, 0.62);

    // Upper central crease ridge (slightly stepped shoulder where the outer wings fold down into the double keel)
    const leftRidge = new THREE.Vector3(-0.145, 0.055, 0.66);
    const rightRidge = new THREE.Vector3(0.145, 0.055, 0.66);
    const centerUpperValley = new THREE.Vector3(0.0, 0.015, 0.64);

    // DOUBLE BOTTOM FOLD:
    // 1) Left & right inner keel walls angle sharply down from the upper ridge to the pinched bottom spine!
    // 2) Secondary outer bottom fold pleats flare out slightly below the wing shoulders (forming the double bottom fold!)
    const leftKeelEdge = new THREE.Vector3(-0.022, -0.43, 0.78);
    const rightKeelEdge = new THREE.Vector3(0.022, -0.43, 0.78);
    const keelNose = new THREE.Vector3(0, 0.08, -1.22);

    // Stepped double-fold underside pleat corners visible underneath both left & right wings!
    const leftPleatOuter = new THREE.Vector3(-0.42, -0.14, 0.68);
    const rightPleatOuter = new THREE.Vector3(0.42, -0.14, 0.68);
    const leftPleatInner = new THREE.Vector3(-0.15, -0.08, 0.69);
    const rightPleatInner = new THREE.Vector3(0.15, -0.08, 0.69);

    const uvOf = (v: THREE.Vector3): [number, number] => {
      const u = THREE.MathUtils.clamp((v.x / 1.46) * 0.5 + 0.5, 0, 1);
      const t = THREE.MathUtils.clamp((0.78 - v.z) / (0.78 + 1.28), 0, 1);
      return [u, t];
    };

    const pushTri = (
      arrPos: number[],
      arrUv: number[],
      a: THREE.Vector3,
      b: THREE.Vector3,
      c: THREE.Vector3,
    ) => {
      arrPos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
      const ua = uvOf(a);
      const ub = uvOf(b);
      const uc = uvOf(c);
      arrUv.push(ua[0], ua[1], ub[0], ub[1], uc[0], uc[1]);
    };

    // 1. Crisp sunlit upper wings (carries cotton-rag paper texture + dual red stripes on right wing!)
    const topPos: number[] = [];
    const topUv: number[] = [];
    pushTri(topPos, topUv, nose, leftTip, leftMid);
    pushTri(topPos, topUv, nose, leftMid, leftRidge);
    pushTri(topPos, topUv, nose, rightRidge, rightMid);
    pushTri(topPos, topUv, nose, rightMid, rightTip);
    // Subtle top bevel into the central spine seam
    pushTri(topPos, topUv, nose, leftRidge, centerUpperValley);
    pushTri(topPos, topUv, nose, centerUpperValley, rightRidge);

    const topGeo = new THREE.BufferGeometry();
    topGeo.setAttribute('position', new THREE.Float32BufferAttribute(topPos, 3));
    topGeo.setAttribute('uv', new THREE.Float32BufferAttribute(topUv, 2));
    topGeo.computeVertexNormals();
    this.disposableGeos.push(topGeo);

    // 2. LEFT HALF of the Double Bottom Fold (sunlit cool-white central fin + outer stepped fold face)
    const leftKeelPos: number[] = [];
    const leftKeelUv: number[] = [];
    // Inner left central spine wall (runs from center valley sharply down to leftKeelEdge)
    pushTri(leftKeelPos, leftKeelUv, nose, centerUpperValley, leftKeelEdge);
    // Outer left keel wall (sloping cleanly from leftKeelEdge up to leftPleatInner)
    pushTri(leftKeelPos, leftKeelUv, keelNose, leftKeelEdge, leftPleatInner);
    // Left stepped bottom pleat lip catching subtle cool bounce
    pushTri(leftKeelPos, leftKeelUv, keelNose, leftPleatInner, leftRidge);

    const leftKeelGeo = new THREE.BufferGeometry();
    leftKeelGeo.setAttribute('position', new THREE.Float32BufferAttribute(leftKeelPos, 3));
    leftKeelGeo.setAttribute('uv', new THREE.Float32BufferAttribute(leftKeelUv, 2));
    leftKeelGeo.computeVertexNormals();
    this.disposableGeos.push(leftKeelGeo);

    // 3. RIGHT HALF of the Double Bottom Fold (crisp periwinkle-blue shaded twin keel fin!)
    const rightKeelPos: number[] = [];
    const rightKeelUv: number[] = [];
    // Inner right central spine wall (runs from center valley down to rightKeelEdge)
    pushTri(rightKeelPos, rightKeelUv, nose, rightKeelEdge, centerUpperValley);
    // Outer right keel wall (sloping cleanly from rightKeelEdge up to rightPleatInner)
    pushTri(rightKeelPos, rightKeelUv, keelNose, rightPleatInner, rightKeelEdge);
    // Right stepped bottom pleat lip
    pushTri(rightKeelPos, rightKeelUv, keelNose, rightRidge, rightPleatInner);
    // Crisp closed paper thickness bridge along the bottom spine tip between leftKeelEdge & rightKeelEdge
    pushTri(rightKeelPos, rightKeelUv, keelNose, leftKeelEdge, rightKeelEdge);

    const rightKeelGeo = new THREE.BufferGeometry();
    rightKeelGeo.setAttribute('position', new THREE.Float32BufferAttribute(rightKeelPos, 3));
    rightKeelGeo.setAttribute('uv', new THREE.Float32BufferAttribute(rightKeelUv, 2));
    rightKeelGeo.computeVertexNormals();
    this.disposableGeos.push(rightKeelGeo);

    // 4. Deep shaded under-wing double-fold shadow pockets tucked beneath BOTH wings!
    // (Creates the exact dark slate-blue triangular shadow pockets visible right under both wings in the reference!)
    const thick = new THREE.Vector3(0, -0.017, 0);
    const noseB = nose.clone().add(thick);
    const leftRidgeB = leftRidge.clone().add(thick);
    const rightRidgeB = rightRidge.clone().add(thick);
    const leftTipB = leftTip.clone().add(thick);
    const rightTipB = rightTip.clone().add(thick);
    const leftMidB = leftMid.clone().add(thick);
    const rightMidB = rightMid.clone().add(thick);

    const underPos: number[] = [];
    const underUv: number[] = [];
    // Left dark recessed double-fold wing underside pocket
    pushTri(underPos, underUv, noseB, leftPleatInner, leftPleatOuter);
    pushTri(underPos, underUv, noseB, leftPleatOuter, leftMidB);
    pushTri(underPos, underUv, noseB, leftMidB, leftTipB);
    // Right dark recessed double-fold wing underside pocket
    pushTri(underPos, underUv, noseB, rightPleatOuter, rightPleatInner);
    pushTri(underPos, underUv, noseB, rightMidB, rightPleatOuter);
    pushTri(underPos, underUv, noseB, rightTipB, rightMidB);

    const underPocketGeo = new THREE.BufferGeometry();
    underPocketGeo.setAttribute('position', new THREE.Float32BufferAttribute(underPos, 3));
    underPocketGeo.setAttribute('uv', new THREE.Float32BufferAttribute(underUv, 2));
    underPocketGeo.computeVertexNormals();
    this.disposableGeos.push(underPocketGeo);

    // 5. Physical paper sheet-thickness edge strips along trailing & leading edges
    const edgePos: number[] = [];
    const edgeUv: number[] = [];
    const addQuadEdge = (p0: THREE.Vector3, p1: THREE.Vector3, q0: THREE.Vector3, q1: THREE.Vector3) => {
      pushTri(edgePos, edgeUv, p0, q0, p1);
      pushTri(edgePos, edgeUv, p1, q0, q1);
    };
    addQuadEdge(leftTip, leftMid, leftTipB, leftMidB);
    addQuadEdge(leftMid, leftRidge, leftMidB, leftRidgeB);
    addQuadEdge(rightRidge, rightMid, rightRidgeB, rightMidB);
    addQuadEdge(rightMid, rightTip, rightMidB, rightTipB);
    addQuadEdge(nose, leftTip, noseB, leftTipB);
    addQuadEdge(rightTip, nose, rightTipB, noseB);

    const edgeGeo = new THREE.BufferGeometry();
    edgeGeo.setAttribute('position', new THREE.Float32BufferAttribute(edgePos, 3));
    edgeGeo.setAttribute('uv', new THREE.Float32BufferAttribute(edgeUv, 2));
    edgeGeo.computeVertexNormals();
    this.disposableGeos.push(edgeGeo);

    return { topGeo, leftKeelGeo, rightKeelGeo, underPocketGeo, edgeGeo };
  }

  private createTrailRibbon(name: string): TrailRibbon {
    const vertCount = TRAIL_SEGMENTS * 2;
    const positions = new Float32Array(vertCount * 3);
    const uvs = new Float32Array(vertCount * 2);
    const indices: number[] = [];

    for (let i = 0; i < TRAIL_SEGMENTS; i += 1) {
      const t = i / (TRAIL_SEGMENTS - 1);
      uvs[i * 4] = 0;
      uvs[i * 4 + 1] = t;
      uvs[i * 4 + 2] = 1;
      uvs[i * 4 + 3] = t;
      if (i < TRAIL_SEGMENTS - 1) {
        const a = i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        indices.push(a, c, b, b, c, d);
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    this.disposableGeos.push(geometry);

    const mesh = new THREE.Mesh(geometry, this.trailMaterial);
    mesh.name = name;
    mesh.frustumCulled = false;

    const points = Array.from({ length: TRAIL_SEGMENTS }, () => new THREE.Vector3());
    const rights = Array.from({ length: TRAIL_SEGMENTS }, () => new THREE.Vector3(1, 0, 0));

    return { mesh, geometry, positions, points, rights };
  }

  resetToReferencePose(): void {
    this.position.copy(LANDMARK_COORDS.planeStart);
    this.yaw = 0.055;
    this.pitch = -0.055;
    this.roll = 0.14;
    this.speed = 13.8;
    this.boostCharge = 1.0;

    this.syncTransform();
    this.seedReferenceTrails();
    this.updateContactShadow();
  }

  /**
   * Launches or positions the paper plane smoothly outside a house window
   * (e.g. Lake House window facing +Z across the lake for a return flight back home).
   */
  spawnFromWindow(origin: THREE.Vector3, yaw: number, pitch = -0.04): void {
    this.position.copy(origin);
    this.yaw = yaw;
    this.pitch = pitch;
    this.roll = 0.0;
    this.speed = 15.2;
    this.boostCharge = 1.0;

    this.syncTransform();
    this.seedDirectionalTrails();
    this.updateContactShadow();
  }

  private seedDirectionalTrails(): void {
    this.group.updateMatrixWorld(true);
    const leftStart = this.leftTipLocal.clone().applyMatrix4(this.group.matrixWorld);
    const rightStart = this.rightTipLocal.clone().applyMatrix4(this.group.matrixWorld);
    const backDir = new THREE.Vector3(0, 0, 1).applyQuaternion(this.group.quaternion).normalize();
    const wingRight = new THREE.Vector3(1, 0, 0).applyQuaternion(this.group.quaternion).normalize();

    for (let i = 0; i < TRAIL_SEGMENTS; i += 1) {
      const t = i / (TRAIL_SEGMENTS - 1);
      const dist = t * 3.6;
      this.leftTrail.points[i].copy(leftStart).addScaledVector(backDir, dist);
      this.leftTrail.rights[i].copy(wingRight);
      this.rightTrail.points[i].copy(rightStart).addScaledVector(backDir, dist);
      this.rightTrail.rights[i].copy(wingRight);
    }

    this.rebuildTrailGeometry(this.leftTrail);
    this.rebuildTrailGeometry(this.rightTrail);
  }

  setTrailStrength(strength: number): void {
    this.trailMaterial.uniforms.uOpacity.value = .64 * strength;
  }

  private seedReferenceTrails(): void {
    this.group.updateMatrixWorld(true);
    const leftStart = this.leftTipLocal.clone().applyMatrix4(this.group.matrixWorld);
    const rightStart = this.rightTipLocal.clone().applyMatrix4(this.group.matrixWorld);

    for (let i = 0; i < TRAIL_SEGMENTS; i += 1) {
      const t = i / (TRAIL_SEGMENTS - 1);
      const backDist = t * 3.85;

      const curveLeftX = -Math.sin(t * Math.PI * 0.68) * 0.55 - t * 0.25;
      const swoopLeftY = -Math.pow(t, 1.25) * 1.38;

      const curveRightX = -t * 0.88 - Math.sin(t * Math.PI) * 0.22;
      const swoopRightY = -Math.pow(t, 1.15) * 1.85;

      this.leftTrail.points[i].set(
        leftStart.x + curveLeftX,
        leftStart.y + swoopLeftY,
        leftStart.z + backDist,
      );
      this.leftTrail.rights[i].set(1, 0.22, 0).normalize();

      this.rightTrail.points[i].set(
        rightStart.x + curveRightX,
        rightStart.y + swoopRightY,
        rightStart.z + backDist,
      );
      this.rightTrail.rights[i].set(1, -0.22, 0).normalize();
    }

    this.rebuildTrailGeometry(this.leftTrail);
    this.rebuildTrailGeometry(this.rightTrail);
  }

  updateFlight(
    delta: number,
    elapsed: number,
    input: FlightInputState,
    freeFlyActive: boolean,
    reducedMotion: boolean,
    idleAnchor?: { position: THREE.Vector3; yaw: number; pitch: number; roll: number },
  ): void {
    if (!freeFlyActive) {
      const hoverAmp = reducedMotion ? 0 : 1;
      const basePos = idleAnchor ? idleAnchor.position : LANDMARK_COORDS.planeStart;
      const baseYaw = idleAnchor ? idleAnchor.yaw : 0.055;
      const basePitch = idleAnchor ? idleAnchor.pitch : -0.055;
      const baseRoll = idleAnchor ? idleAnchor.roll : 0.14;
      this.position.set(
        basePos.x + Math.sin(elapsed * 0.9) * 0.05 * hoverAmp,
        basePos.y + Math.sin(elapsed * 1.5) * 0.045 * hoverAmp,
        basePos.z,
      );
      this.yaw = baseYaw + Math.sin(elapsed * 0.7) * 0.014 * hoverAmp;
      this.pitch = basePitch + Math.cos(elapsed * 1.2) * 0.012 * hoverAmp;
      this.roll = baseRoll + Math.sin(elapsed * 0.9) * 0.022 * hoverAmp;
      this.syncTransform();
      if (idleAnchor) {
        this.seedDirectionalTrails();
      } else {
        this.seedReferenceTrails();
      }
      this.updateContactShadow();
      return;
    }

    const targetRoll = -input.turn * 0.72;
    this.roll = THREE.MathUtils.lerp(this.roll, targetRoll, 1 - Math.exp(-delta * 6.5));
    this.yaw += this.roll * 1.35 * delta;

    const targetPitch = THREE.MathUtils.clamp(input.pitch * 0.58 - 0.04, -0.62, 0.56);
    this.pitch = THREE.MathUtils.lerp(this.pitch, targetPitch, 1 - Math.exp(-delta * 5.2));

    const gravityAccel = -Math.sin(this.pitch) * 14.5;
    let boostAccel = 0;
    if (input.boost && this.boostCharge > 0.05) {
      boostAccel = 16.0;
      this.boostCharge = Math.max(0, this.boostCharge - delta * 0.55);
    } else {
      this.boostCharge = Math.min(1, this.boostCharge + delta * 0.28);
    }

    const cruiseSpeed = 14.5;
    const dragAccel = (cruiseSpeed - this.speed) * 0.72;
    this.speed = THREE.MathUtils.clamp(
      this.speed + (gravityAccel + dragAccel + boostAccel) * delta,
      8.5,
      26.0,
    );

    this.syncTransform();
    const forward = this.tmpVecA.set(0, 0, -1).applyQuaternion(this.group.quaternion).normalize();
    this.velocity.copy(forward).multiplyScalar(this.speed);
    this.position.addScaledVector(this.velocity, delta);

    const groundY = Math.max(WATER_LEVEL + 0.35, sampleTerrainHeight(this.position.x, this.position.z));
    const minAltitude = groundY + 1.15;
    if (this.position.y < minAltitude) {
      this.position.y = minAltitude;
      if (this.pitch < 0.06) this.pitch = THREE.MathUtils.lerp(this.pitch, 0.14, 0.35);
    }
    if (this.position.y > 46) {
      this.position.y = 46;
      if (this.pitch > -0.05) this.pitch = -0.05;
    }

    const distFromCenter = Math.hypot(this.position.x, this.position.z + 55);
    if (distFromCenter > 135) {
      const toCenterAngle = Math.atan2(-this.position.x, -(this.position.z + 55));
      const angleDiff = Math.atan2(
        Math.sin(toCenterAngle - this.yaw),
        Math.cos(toCenterAngle - this.yaw),
      );
      this.yaw += angleDiff * delta * 1.4;
    }

    if (!reducedMotion) {
      this.visualRoot.rotation.z = Math.sin(elapsed * 6.5) * 0.012;
      this.visualRoot.position.y = Math.sin(elapsed * 3.8) * 0.015;
    } else {
      this.visualRoot.rotation.z = 0;
      this.visualRoot.position.y = 0;
    }

    this.syncTransform();
    this.updateDynamicTrails(delta);
    this.updateContactShadow();
  }

  private syncTransform(): void {
    this.group.position.copy(this.position);
    this.tmpEuler.set(this.pitch, this.yaw, this.roll, 'YXZ');
    this.tmpQuat.setFromEuler(this.tmpEuler);
    this.group.quaternion.copy(this.tmpQuat);
    this.group.updateMatrixWorld(true);
  }

  private updateDynamicTrails(delta: number): void {
    this.trailTimer += delta;
    const sampleInterval = 0.022;

    const leftNow = this.tmpVecA.copy(this.leftTipLocal).applyMatrix4(this.group.matrixWorld);
    const rightNow = this.tmpVecB.copy(this.rightTipLocal).applyMatrix4(this.group.matrixWorld);
    const wingRight = this.tmpRight.set(1, 0, 0).applyQuaternion(this.group.quaternion).normalize();

    if (this.trailTimer >= sampleInterval) {
      this.trailTimer = 0;
      for (let i = TRAIL_SEGMENTS - 1; i > 0; i -= 1) {
        this.leftTrail.points[i].copy(this.leftTrail.points[i - 1]);
        this.leftTrail.rights[i].copy(this.leftTrail.rights[i - 1]);
        this.rightTrail.points[i].copy(this.rightTrail.points[i - 1]);
        this.rightTrail.rights[i].copy(this.rightTrail.rights[i - 1]);
      }
    }

    this.leftTrail.points[0].copy(leftNow);
    this.leftTrail.rights[0].copy(wingRight);
    this.rightTrail.points[0].copy(rightNow);
    this.rightTrail.rights[0].copy(wingRight);

    this.rebuildTrailGeometry(this.leftTrail);
    this.rebuildTrailGeometry(this.rightTrail);
  }

  private rebuildTrailGeometry(trail: TrailRibbon): void {
    const pos = trail.positions;
    for (let i = 0; i < TRAIL_SEGMENTS; i += 1) {
      const t = i / (TRAIL_SEGMENTS - 1);
      const halfWidth = 0.048 + t * 0.095;
      const p = trail.points[i];
      const r = trail.rights[i];
      const base = i * 6;

      pos[base] = p.x - r.x * halfWidth;
      pos[base + 1] = p.y - r.y * halfWidth;
      pos[base + 2] = p.z - r.z * halfWidth;

      pos[base + 3] = p.x + r.x * halfWidth;
      pos[base + 4] = p.y + r.y * halfWidth;
      pos[base + 5] = p.z + r.z * halfWidth;
    }
    const attr = trail.geometry.getAttribute('position') as THREE.BufferAttribute;
    attr.needsUpdate = true;
  }

  private updateContactShadow(): void {
    const gx = this.position.x + 1.4;
    const gz = this.position.z + 1.2;
    const gy = Math.max(WATER_LEVEL + 0.04, sampleTerrainHeight(gx, gz) + 0.08);
    const altitude = Math.max(0.5, this.position.y - gy);

    this.contactShadowMesh.position.set(gx, gy, gz);
    this.contactShadowMesh.rotation.y = this.yaw;
    const spread = THREE.MathUtils.clamp(0.85 + altitude * 0.075, 0.85, 2.4);
    this.contactShadowMesh.scale.set(spread, 1, spread * 1.15);
    const mat = this.contactShadowMesh.material as THREE.MeshBasicMaterial;
    mat.opacity = THREE.MathUtils.clamp(0.48 - altitude * 0.025, 0.06, 0.48);
  }

  stabilizeVisuals(): void {
    this.visualRoot.rotation.set(0, 0, 0);
    this.visualRoot.position.set(0, 0, 0);
  }

  dispose(): void {
    for (const g of this.disposableGeos) g.dispose();
    this.trailMaterial.dispose();
    this.innerKeelLeftMat.dispose();
    this.innerKeelRightMat.dispose();
    this.underPocketMat.dispose();
  }
}
