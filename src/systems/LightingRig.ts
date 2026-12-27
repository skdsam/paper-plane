import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

/**
 * Warm golden late-morning pastoral lighting rig tuned directly to paper-plane-concept.png:
 * - Warm golden sun from upper-left casting crisp, readable long shadows down-right across the meadow.
 * - Clean azure-sky / warm-meadow HemisphereLight so shaded tree facets and grass shadows read as
 *   rich luminous emerald-teal rather than harsh muddy black.
 * - Soft golden-sky bounce fill + subtle PMREM IBL for crisp specular highlights on roofs, windows & paper.
 */
export class LightingRig {
  readonly sunDirection = new THREE.Vector3(-0.72, 0.44, -0.54).normalize();
  readonly sunLight: THREE.DirectionalLight;
  readonly hemiLight: THREE.HemisphereLight;
  readonly rimLight: THREE.DirectionalLight;

  private readonly shadowExtent = 92;
  private readonly shadowMapSize = 2048;
  private readonly shadowDistance = 135;
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;
  private readonly snappedFocus = new THREE.Vector3();

  constructor(scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
    // 1. Luminous cerulean sky -> warm sunlit olive-meadow ground fill
    this.hemiLight = new THREE.HemisphereLight(0x9edbff, 0x3b6420, 0.92);
    scene.add(this.hemiLight);

    // 2. Strong warm golden sun from upper-left
    this.sunLight = new THREE.DirectionalLight(0xfff1c4, 3.15);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(this.shadowMapSize, this.shadowMapSize);
    this.sunLight.shadow.bias = -0.00032;
    this.sunLight.shadow.normalBias = 0.04;

    const cam = this.sunLight.shadow.camera;
    cam.near = 10;
    cam.far = 310;
    cam.left = -this.shadowExtent;
    cam.right = this.shadowExtent;
    cam.top = this.shadowExtent;
    cam.bottom = -this.shadowExtent;
    cam.updateProjectionMatrix();

    scene.add(this.sunLight);
    scene.add(this.sunLight.target);

    // 3. Soft sky-bounce counter light from right-back so shaded facets keep crisp clean color
    this.rimLight = new THREE.DirectionalLight(0xb2e2ff, 0.36);
    this.rimLight.position.set(62, 28, 45);
    scene.add(this.rimLight);

    // 4. Subtle PMREM IBL baked once at startup
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    this.envRenderTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = this.envRenderTarget.texture;
    scene.environmentIntensity = 0.28;
    roomEnv.dispose();
    pmrem.dispose();

    this.updateShadowFocus(new THREE.Vector3(0, 4, -18));
  }

  updateShadowFocus(focusPoint: THREE.Vector3): void {
    const texelWorldSize = (this.shadowExtent * 2) / this.shadowMapSize;
    this.snappedFocus.set(
      Math.round(focusPoint.x / texelWorldSize) * texelWorldSize,
      Math.round(focusPoint.y / texelWorldSize) * texelWorldSize,
      Math.round(focusPoint.z / texelWorldSize) * texelWorldSize,
    );

    this.sunLight.target.position.copy(this.snappedFocus);
    this.sunLight.position
      .copy(this.snappedFocus)
      .addScaledVector(this.sunDirection, this.shadowDistance);
    this.sunLight.target.updateMatrixWorld();
  }

  setSunElevationAzimuth(elevationDeg: number, azimuthDeg: number): void {
    const elev = THREE.MathUtils.degToRad(elevationDeg);
    const azim = THREE.MathUtils.degToRad(azimuthDeg);
    this.sunDirection.set(
      Math.cos(elev) * Math.sin(azim),
      Math.sin(elev),
      Math.cos(elev) * Math.cos(azim),
    ).normalize();
    this.updateShadowFocus(this.snappedFocus);
  }

  dispose(): void {
    this.envRenderTarget?.dispose();
    this.envRenderTarget = null;
  }
}
