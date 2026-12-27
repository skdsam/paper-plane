import * as THREE from 'three';
import { LANDMARK_COORDS } from './WorldFields';

/**
 * Authored sunlit golden origami delivery ring floating above the twin-arch stone bridge.
 * Appears ONLY during active flight when a folded paper message is ready to be delivered,
 * keeping the Reference Shot 100% faithful to paper-plane-concept.png!
 */
export class DeliveryBeacon {
  readonly group = new THREE.Group();
  readonly targetPosition = new THREE.Vector3(
    LANDMARK_COORDS.bridge.x,
    7.6,
    LANDMARK_COORDS.bridge.z,
  );
  readonly triggerRadius = 5.4;

  private readonly outerRing: THREE.Mesh;
  private readonly innerDiamond: THREE.Mesh;
  private readonly glowColumn: THREE.Mesh;
  private readonly disposables: Array<{ dispose: () => void }> = [];

  constructor() {
    this.group.name = 'MessageDeliveryBeacon';
    this.group.position.copy(this.targetPosition);
    this.group.visible = false;

    const ringGeo = this.track(new THREE.TorusGeometry(3.4, 0.16, 10, 32));
    const ringMat = this.track(
      new THREE.MeshStandardMaterial({
        color: '#ffd75e',
        emissive: '#ffb82e',
        emissiveIntensity: 1.35,
        roughness: 0.35,
        metalness: 0.2,
      }),
    );
    this.outerRing = new THREE.Mesh(ringGeo, ringMat);
    this.group.add(this.outerRing);

    // Floating folded-envelope diamond marker inside the ring
    const diamondGeo = this.track(new THREE.OctahedronGeometry(0.68, 0));
    const diamondMat = this.track(
      new THREE.MeshStandardMaterial({
        color: '#fffdf5',
        emissive: '#ffe49e',
        emissiveIntensity: 0.9,
        roughness: 0.4,
        flatShading: true,
      }),
    );
    this.innerDiamond = new THREE.Mesh(diamondGeo, diamondMat);
    this.innerDiamond.scale.set(1.15, 0.85, 0.42);
    this.group.add(this.innerDiamond);

    // Soft translucent rising golden breeze column guiding the player's eye from the launch meadow
    const colGeo = this.track(new THREE.CylinderGeometry(1.1, 2.6, 14, 16, 1, true));
    const colMat = this.track(
      new THREE.MeshBasicMaterial({
        color: '#ffe89c',
        transparent: true,
        opacity: 0.14,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    this.glowColumn = new THREE.Mesh(colGeo, colMat);
    this.glowColumn.position.y = -3.0;
    this.group.add(this.glowColumn);
  }

  private track<T extends { dispose: () => void }>(item: T): T {
    this.disposables.push(item);
    return item;
  }

  setActive(active: boolean): void {
    this.group.visible = active;
  }

  update(elapsedSeconds: number): void {
    if (!this.group.visible) return;
    this.group.position.y = this.targetPosition.y + Math.sin(elapsedSeconds * 1.9) * 0.38;
    this.outerRing.rotation.z = elapsedSeconds * 0.45;
    this.innerDiamond.rotation.y = elapsedSeconds * 1.4;
    this.innerDiamond.position.y = Math.sin(elapsedSeconds * 2.8) * 0.25;
  }

  checkDelivery(planePosition: THREE.Vector3): boolean {
    if (!this.group.visible) return false;
    return planePosition.distanceTo(this.group.position) <= this.triggerRadius;
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
  }
}
