import * as THREE from 'three';
import type { SharedMaterialKit } from '../../assets/MaterialLibrary';
import { mergeStaticGroupByMaterial } from '../../utils/mergeByMaterial';
import { LANDMARK_COORDS, WATER_LEVEL, getRiverTangentAngle } from '../WorldFields';

/**
 * Authored twin-arch rustic English stone bridge compiled by material slot (~3 draw calls total)
 * (threejs-procedural-architecture + threejs-procedural-geometry).
 */
export function createStoneBridge(materials: SharedMaterialKit): THREE.Group {
  const buildGroup = new THREE.Group();

  const totalSpan = 20.4;
  const halfSpan = totalSpan * 0.5;
  const bridgeWidth = 4.4;
  const archRadius = 2.48;
  const archCenterOffset = 3.45;
  const archSpringY = 0.02;
  const deckCrownY = 3.12;
  const deckEndY = 2.08;

  const tempGeos: THREE.BufferGeometry[] = [];
  const track = <T extends THREE.BufferGeometry>(g: T): T => {
    tempGeos.push(g);
    return g;
  };

  // 1. Main bridge spandrel wall with dual arched cutouts & humped deck profile
  const wallShape = new THREE.Shape();
  wallShape.moveTo(-halfSpan, -2.0);
  wallShape.lineTo(-archCenterOffset - archRadius, -2.0);
  wallShape.lineTo(-archCenterOffset - archRadius, archSpringY);
  wallShape.absarc(-archCenterOffset, archSpringY, archRadius, Math.PI, 0, true);
  wallShape.lineTo(-archCenterOffset + archRadius, -2.0);
  wallShape.lineTo(archCenterOffset - archRadius, -2.0);
  wallShape.lineTo(archCenterOffset - archRadius, archSpringY);
  wallShape.absarc(archCenterOffset, archSpringY, archRadius, Math.PI, 0, true);
  wallShape.lineTo(archCenterOffset + archRadius, -2.0);
  wallShape.lineTo(halfSpan, -2.0);
  wallShape.lineTo(halfSpan, deckEndY);
  wallShape.quadraticCurveTo(0, deckCrownY + 0.55, -halfSpan, deckEndY);
  wallShape.closePath();

  const bridgeBodyGeo = track(
    new THREE.ExtrudeGeometry(wallShape, {
      depth: bridgeWidth,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.06,
      bevelSegments: 1,
      curveSegments: 18,
    }),
  );
  bridgeBodyGeo.translate(0, 0, -bridgeWidth * 0.5);
  const uv = bridgeBodyGeo.getAttribute('uv');
  for (let i = 0; i < uv.count; i += 1) {
    uv.setXY(i, uv.getX(i) * 0.14, uv.getY(i) * 0.14);
  }

  const bodyMesh = new THREE.Mesh(bridgeBodyGeo, materials.bridgeStone);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  buildGroup.add(bodyMesh);

  // 2. Sculpted parapet walls
  const parapetShape = new THREE.Shape();
  parapetShape.moveTo(-halfSpan - 0.15, deckEndY - 0.12);
  parapetShape.quadraticCurveTo(0, deckCrownY + 0.45, halfSpan + 0.15, deckEndY - 0.12);
  parapetShape.lineTo(halfSpan + 0.15, deckEndY + 0.85);
  parapetShape.quadraticCurveTo(0, deckCrownY + 1.44, -halfSpan - 0.15, deckEndY + 0.85);
  parapetShape.closePath();

  const parapetGeo = track(
    new THREE.ExtrudeGeometry(parapetShape, {
      depth: 0.46,
      bevelEnabled: true,
      bevelThickness: 0.05,
      bevelSize: 0.05,
      bevelSegments: 1,
      curveSegments: 20,
    }),
  );
  const pUv = parapetGeo.getAttribute('uv');
  for (let i = 0; i < pUv.count; i += 1) {
    pUv.setXY(i, pUv.getX(i) * 0.16, pUv.getY(i) * 0.16);
  }

  for (const side of [-1, 1]) {
    const parapet = new THREE.Mesh(parapetGeo, materials.bridgeStone);
    parapet.position.z = side * (bridgeWidth * 0.5 - 0.18) - 0.23;
    parapet.castShadow = true;
    parapet.receiveShadow = true;
    buildGroup.add(parapet);
  }

  // Coping stone cap blocks along both parapets
  const capGeo = track(new THREE.BoxGeometry(1.18, 0.22, 0.62));
  const numCaps = 16;
  for (let i = 0; i <= numCaps; i += 1) {
    const t = i / numCaps;
    const x = THREE.MathUtils.lerp(-halfSpan + 0.3, halfSpan - 0.3, t);
    const u = (t - 0.5) * 2;
    const y = deckCrownY + 1.14 - u * u * (deckCrownY + 0.32 - deckEndY);
    const slopeAngle = Math.atan2(-2 * u * (deckCrownY + 0.32 - deckEndY), totalSpan * 0.5);

    for (const side of [-1, 1]) {
      const cap = new THREE.Mesh(capGeo, materials.churchStone);
      cap.position.set(x, y, side * (bridgeWidth * 0.5 - 0.18));
      cap.rotation.z = slopeAngle;
      cap.castShadow = true;
      cap.receiveShadow = true;
      buildGroup.add(cap);
    }
  }

  // 3. Radial stone voussoir arch rings
  const voussoirGeo = track(new THREE.BoxGeometry(0.46, 0.56, 0.32));
  const voussoirsPerArch = 13;
  for (const centerX of [-archCenterOffset, archCenterOffset]) {
    for (let i = 0; i < voussoirsPerArch; i += 1) {
      const a = THREE.MathUtils.lerp(Math.PI * 0.06, Math.PI * 0.94, i / (voussoirsPerArch - 1));
      const vx = centerX + Math.cos(a) * (archRadius + 0.12);
      const vy = archSpringY + Math.sin(a) * (archRadius + 0.12);
      const isKeystone = i === Math.floor(voussoirsPerArch / 2);

      for (const side of [-1, 1]) {
        const stone = new THREE.Mesh(
          voussoirGeo,
          isKeystone ? materials.cottageStone : materials.churchStone,
        );
        stone.position.set(vx, vy, side * (bridgeWidth * 0.5 + 0.04));
        stone.rotation.z = a - Math.PI * 0.5;
        if (isKeystone) stone.scale.set(1.22, 1.32, 1.18);
        stone.castShadow = true;
        stone.receiveShadow = true;
        buildGroup.add(stone);
      }
    }
  }

  // 4. Central triangular cutwater piers
  const cutwaterGeo = track(new THREE.CylinderGeometry(0.15, 0.92, 2.8, 3));
  for (const side of [-1, 1]) {
    const pier = new THREE.Mesh(cutwaterGeo, materials.bridgeStone);
    pier.position.set(0, 0.65, side * (bridgeWidth * 0.5 + 0.38));
    pier.rotation.y = side > 0 ? 0 : Math.PI;
    pier.castShadow = true;
    pier.receiveShadow = true;
    buildGroup.add(pier);
  }

  // 5. End stone bollards
  const postGeo = track(new THREE.BoxGeometry(0.75, 1.35, 0.75));
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const post = new THREE.Mesh(postGeo, materials.churchStone);
      post.position.set(
        sx * (halfSpan - 0.1),
        deckEndY + 0.45,
        sz * (bridgeWidth * 0.5 - 0.12),
      );
      post.castShadow = true;
      post.receiveShadow = true;
      buildGroup.add(post);
    }
  }

  const riverAngle = getRiverTangentAngle(LANDMARK_COORDS.bridge.z);
  buildGroup.position.set(LANDMARK_COORDS.bridge.x, WATER_LEVEL, LANDMARK_COORDS.bridge.z);
  buildGroup.rotation.y = -riverAngle * 0.52;

  const compiled = mergeStaticGroupByMaterial(buildGroup, 'TwinArchStoneBridge');
  for (const g of tempGeos) g.dispose();
  return compiled;
}
