import * as THREE from 'three';

/**
 * Authored sunlit golden window-delivery target guiding the player straight into the
 * open bedroom window of either the Lake House (outbound) or Start House (return reply).
 *
 * Hidden in Reference Shot / clean capture mode so paper-plane-concept.png parity stays pure.
 */
export class DeliveryBeacon {
  readonly group = new THREE.Group();
  readonly windowPosition = new THREE.Vector3();
  readonly triggerRadius = 6.2;

  private readonly ringGroup = new THREE.Group();
  private readonly outerRing: THREE.Mesh;
  private readonly innerDiamond: THREE.Mesh;
  private readonly skyBeam: THREE.Mesh;
  private readonly ringMat: THREE.MeshStandardMaterial;
  private readonly beamMat: THREE.MeshBasicMaterial;
  private readonly disposables: Array<{ dispose: () => void }> = [];

  constructor() {
    this.group.name = 'WindowDeliveryBeacon';
    this.group.visible = false;

    const ringGeo = this.track(new THREE.TorusGeometry(2.55, 0.14, 8, 24));
    this.ringMat = this.track(
      new THREE.MeshStandardMaterial({
        color: '#ffd75e',
        emissive: '#ffb82e',
        emissiveIntensity: 1.35,
        roughness: 0.35,
        metalness: 0.15,
      }),
    );
    this.outerRing = new THREE.Mesh(ringGeo, this.ringMat);
    this.ringGroup.add(this.outerRing);

    const diamondGeo = this.track(new THREE.OctahedronGeometry(0.54, 0));
    const diamondMat = this.track(
      new THREE.MeshStandardMaterial({
        color: '#fffdf5',
        emissive: '#ffe49e',
        emissiveIntensity: 0.95,
        roughness: 0.4,
        flatShading: true,
      }),
    );
    this.innerDiamond = new THREE.Mesh(diamondGeo, diamondMat);
    this.innerDiamond.scale.set(1.15, 0.85, 0.4);
    this.ringGroup.add(this.innerDiamond);

    this.group.add(this.ringGroup);

    // Tall soft sunlit sky-column rising above the target house so you can spot the destination across the valley
    const colGeo = this.track(new THREE.CylinderGeometry(0.65, 2.2, 26, 10, 1, true));
    this.beamMat = this.track(
      new THREE.MeshBasicMaterial({
        color: '#ffe89c',
        transparent: true,
        opacity: 0.14,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    this.skyBeam = new THREE.Mesh(colGeo, this.beamMat);
    this.skyBeam.position.set(0, 13.5, 0);
    this.group.add(this.skyBeam);
  }

  private track<T extends { dispose: () => void }>(item: T): T {
    this.disposables.push(item);
    return item;
  }

  /**
   * Aligns the golden beacon right in front of the active open window.
   * @param windowCenter Exact world center of the open house window.
   * @param outwardDir Unit vector pointing outward from the window facade (+Z for Lake House, -Z for Start House).
   * @param isReturn True when guiding a reply back to the Start House.
   */
  setTarget(windowCenter: THREE.Vector3, outwardDir: THREE.Vector3, isReturn: boolean): void {
    this.windowPosition.copy(windowCenter);
    this.group.position.copy(windowCenter);

    // Frame the guiding ring 2.1 m right in front of the open window facing the incoming glider
    this.ringGroup.position.copy(outwardDir).multiplyScalar(2.1);
    const yaw = Math.atan2(outwardDir.x, outwardDir.z);
    this.ringGroup.rotation.set(0, yaw, 0);

    // Warm golden honey for outbound Lake House; crisp sky-gold tint for return Start House
    this.ringMat.color.set(isReturn ? '#7ce2ff' : '#ffd75e');
    this.ringMat.emissive.set(isReturn ? '#2fb4f0' : '#ffb82e');
    this.beamMat.color.set(isReturn ? '#a8eeff' : '#ffe89c');
  }

  setActive(active: boolean): void {
    this.group.visible = active;
  }

  distanceTo(planePosition: THREE.Vector3): number {
    return planePosition.distanceTo(this.windowPosition);
  }

  update(elapsedSeconds: number): void {
    if (!this.group.visible) return;
    const pulse = 1 + Math.sin(elapsedSeconds * 2.8) * 0.05;
    this.outerRing.scale.setScalar(pulse);
    this.outerRing.rotation.z = elapsedSeconds * 0.55;
    this.innerDiamond.rotation.y = elapsedSeconds * 1.6;
    this.innerDiamond.position.y = Math.sin(elapsedSeconds * 2.6) * 0.22;
  }

  checkDelivery(planePosition: THREE.Vector3): boolean {
    if (!this.group.visible) return false;
    return planePosition.distanceTo(this.windowPosition) <= this.triggerRadius;
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
  }
}
