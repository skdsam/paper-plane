import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Compiles a static procedural assembly (bridge, cottage, church, windmill parts)
 * by material slot into one merged BufferGeometry per material
 * (threejs-procedural-architecture: compile by material slot to crush draw calls
 * without sacrificing material separation).
 */
export function mergeStaticGroupByMaterial(source: THREE.Group, namePrefix: string): THREE.Group {
  source.updateMatrixWorld(true);
  const buckets = new Map<
    THREE.Material,
    { geos: THREE.BufferGeometry[]; castShadow: boolean; receiveShadow: boolean }
  >();

  source.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || Array.isArray(mesh.material)) return;

    const cloned = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
    cloned.applyMatrix4(mesh.matrixWorld);

    // Normalize attributes so mergeGeometries succeeds cleanly across Box/Extrude/Cylinder/Cone mixes
    if (!cloned.getAttribute('normal')) cloned.computeVertexNormals();
    if (!cloned.getAttribute('uv')) {
      const count = cloned.getAttribute('position').count;
      cloned.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    // Drop non-standard attributes unless shared across the bucket
    for (const key of Object.keys(cloned.attributes)) {
      if (key !== 'position' && key !== 'normal' && key !== 'uv' && key !== 'color') {
        cloned.deleteAttribute(key);
      }
    }

    const mat = mesh.material;
    let bucket = buckets.get(mat);
    if (!bucket) {
      bucket = { geos: [], castShadow: false, receiveShadow: false };
      buckets.set(mat, bucket);
    }
    bucket.geos.push(cloned);
    bucket.castShadow = bucket.castShadow || mesh.castShadow;
    bucket.receiveShadow = bucket.receiveShadow || mesh.receiveShadow;
  });

  const out = new THREE.Group();
  out.name = namePrefix;
  let slotIndex = 0;

  for (const [mat, bucket] of buckets.entries()) {
    // Ensure consistent presence of `color` attribute across all geometries in this material slot
    const anyColor = bucket.geos.some((g) => Boolean(g.getAttribute('color')));
    if (anyColor) {
      for (const g of bucket.geos) {
        if (!g.getAttribute('color')) {
          const count = g.getAttribute('position').count;
          const white = new Float32Array(count * 3).fill(1);
          g.setAttribute('color', new THREE.BufferAttribute(white, 3));
        }
      }
    }

    const merged = mergeGeometries(bucket.geos, false);
    for (const g of bucket.geos) g.dispose();
    if (!merged) continue;

    const mesh = new THREE.Mesh(merged, mat);
    mesh.name = `${namePrefix}_slot${slotIndex++}`;
    mesh.castShadow = bucket.castShadow;
    mesh.receiveShadow = bucket.receiveShadow;
    out.add(mesh);
  }

  return out;
}
