import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { PaperPlane } from '../entities/PaperPlane';
import { LANDMARK_COORDS, WATER_LEVEL, sampleTerrainHeight } from '../world/WorldFields';

export type CameraMode = 'reference' | 'chase' | 'orbit';

/**
 * Authored camera direction system (threejs-camera-direction):
 * - 'reference': Exact 47° panoramic composition matched to paper-plane-concept.png.
 * - 'chase': Aspect-aware damped third-person glider follow rig (automatically widens FOV
 *   and pulls back gracefully on narrow portrait mobile viewports!).
 * - 'orbit': Interactive OrbitControls for inspecting the village, stone bridge, and windmill.
 */
export class CameraRig {
  mode: CameraMode = 'reference';
  readonly orbit: OrbitControls;

  private readonly desiredPos = new THREE.Vector3();
  private readonly desiredLook = new THREE.Vector3();
  private readonly currentLook = LANDMARK_COORDS.cameraLookAt.clone();
  private readonly idlePos = LANDMARK_COORDS.cameraStart.clone();
  private readonly idleLook = LANDMARK_COORDS.cameraLookAt.clone();
  private readonly tmpBack = new THREE.Vector3();
  private readonly tmpForward = new THREE.Vector3();
  private readonly desktopFov = 47;

  constructor(
    readonly camera: THREE.PerspectiveCamera,
    domElement: HTMLElement,
  ) {
    this.camera.fov = this.desktopFov;
    this.camera.near = 0.25;
    this.camera.far = 750;
    this.camera.updateProjectionMatrix();

    this.orbit = new OrbitControls(this.camera, domElement);
    this.orbit.enableDamping = true;
    this.orbit.dampingFactor = 0.08;
    this.orbit.maxDistance = 170;
    this.orbit.minDistance = 2.2;
    this.orbit.maxPolarAngle = Math.PI * 0.49;
    this.orbit.enabled = false;

    this.snapToReference();
  }

  private getAdaptiveBaseFov(): number {
    // On portrait mobile viewports (aspect < 1), widen vertical FOV so wingspan + valley read comfortably
    return this.camera.aspect < 1.0 ? 58 : this.desktopFov;
  }

  setMode(mode: CameraMode, plane?: PaperPlane): void {
    this.mode = mode;
    this.orbit.enabled = mode === 'orbit';
    if (mode === 'reference') {
      this.snapToReference();
    } else if (mode === 'orbit' && plane) {
      this.orbit.target.copy(plane.position);
      this.orbit.update();
    }
  }

  setIdleView(pos: THREE.Vector3, lookAt: THREE.Vector3): void {
    this.idlePos.copy(pos);
    this.idleLook.copy(lookAt);
  }

  resetIdleViewToReference(): void {
    this.idlePos.copy(LANDMARK_COORDS.cameraStart);
    this.idleLook.copy(LANDMARK_COORDS.cameraLookAt);
  }

  snapToReference(): void {
    this.camera.fov = this.getAdaptiveBaseFov();
    this.camera.position.copy(this.idlePos);
    this.currentLook.copy(this.idleLook);
    this.camera.lookAt(this.currentLook);
    this.camera.updateProjectionMatrix();
  }

  snapToOverview(pos: THREE.Vector3, lookAt: THREE.Vector3, fov = 45): void {
    this.orbit.enabled = false;
    this.camera.fov = fov;
    this.camera.position.copy(pos);
    this.currentLook.copy(lookAt);
    this.camera.lookAt(lookAt);
    this.camera.updateProjectionMatrix();
  }

  snapToChase(plane: PaperPlane): void {
    this.camera.fov = this.getAdaptiveBaseFov();
    this.camera.updateProjectionMatrix();
    this.computeChaseTargets(plane);
    this.camera.position.copy(this.desiredPos);
    this.currentLook.copy(this.desiredLook);
    this.camera.lookAt(this.currentLook);
  }

  update(delta: number, plane: PaperPlane): void {
    const baseFov = this.getAdaptiveBaseFov();

    if (this.mode === 'reference') {
      if (Math.abs(this.camera.fov - baseFov) > 0.01) {
        this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, baseFov, 1 - Math.exp(-delta * 6));
        this.camera.updateProjectionMatrix();
      }
      this.camera.position.lerp(this.idlePos, 1 - Math.exp(-delta * 8));
      this.currentLook.lerp(this.idleLook, 1 - Math.exp(-delta * 8));
      this.camera.lookAt(this.currentLook);
      return;
    }

    if (this.mode === 'orbit') {
      this.orbit.update();
      return;
    }

    this.computeChaseTargets(plane);
    const posAlpha = 1 - Math.exp(-delta * 7.2);
    const lookAlpha = 1 - Math.exp(-delta * 10.5);

    this.camera.position.lerp(this.desiredPos, posAlpha);
    const camGround = Math.max(
      WATER_LEVEL + 0.8,
      sampleTerrainHeight(this.camera.position.x, this.camera.position.z) + 1.2,
    );
    if (this.camera.position.y < camGround) {
      this.camera.position.y = camGround;
    }

    this.currentLook.lerp(this.desiredLook, lookAlpha);
    this.camera.lookAt(this.currentLook);

    const speedRatio = THREE.MathUtils.clamp((plane.speed - 12) / 14, 0, 1);
    const targetFov = baseFov + speedRatio * 7.0;
    if (Math.abs(this.camera.fov - targetFov) > 0.02) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, 1 - Math.exp(-delta * 4.5));
      this.camera.updateProjectionMatrix();
    }
  }

  private computeChaseTargets(plane: PaperPlane): void {
    const yawQuat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), plane.yaw);
    this.tmpBack.set(0, 0, 1).applyQuaternion(yawQuat);
    this.tmpForward.set(0, 0, -1).applyQuaternion(yawQuat);

    const portraitPull = this.camera.aspect < 1.0 ? 1.48 : 1.0;

    this.desiredPos
      .copy(plane.position)
      .addScaledVector(this.tmpBack, 4.35 * portraitPull)
      .add(new THREE.Vector3(0, (1.68 - plane.pitch * 0.85) * (portraitPull > 1 ? 1.15 : 1), 0));

    this.desiredLook
      .copy(plane.position)
      .addScaledVector(this.tmpForward, 14.5)
      .add(new THREE.Vector3(0, -1.9 + plane.pitch * 6.0, 0));
  }

  dispose(): void {
    this.orbit.dispose();
  }
}
