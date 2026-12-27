import * as THREE from 'three';
import type { PaperNote } from '../utils/messageLink';
import {
  createContactShadowTexture,
  createPaperTextures,
  createSmokePuffTexture,
  createStoneMasonryTextures,
  createTerracottaRoofTextures,
} from './ProceduralTextures';

export interface SharedMaterialKit {
  paperTop: THREE.MeshPhysicalMaterial;
  paperUnder: THREE.MeshStandardMaterial;
  paintPaperMessage: (note: PaperNote | null) => void;
  bridgeStone: THREE.MeshStandardMaterial;
  cottageStone: THREE.MeshStandardMaterial;
  cottagePlaster: THREE.MeshStandardMaterial;
  churchStone: THREE.MeshStandardMaterial;
  windmillPlaster: THREE.MeshStandardMaterial;
  windmillCap: THREE.MeshStandardMaterial;
  terracottaRoof: THREE.MeshStandardMaterial;
  woodDark: THREE.MeshStandardMaterial;
  woodWarm: THREE.MeshStandardMaterial;
  sailCanvas: THREE.MeshStandardMaterial;
  windowGlass: THREE.MeshStandardMaterial;
  rockGray: THREE.MeshStandardMaterial;
  treeBark: THREE.MeshStandardMaterial;
  foliageCanopy: THREE.MeshStandardMaterial;
  hedgerowFoliage: THREE.MeshStandardMaterial;
  sheepWool: THREE.MeshStandardMaterial;
  sheepFace: THREE.MeshStandardMaterial;
  cloudFaceted: THREE.MeshStandardMaterial;
  contactShadow: THREE.MeshBasicMaterial;
  smokeSprite: THREE.SpriteMaterial;
  dispose: () => void;
}

/**
 * Coherent pastoral stylized PBR material library.
 * All materials share lighting calibration, roughness/metalness contrast,
 * and clean disposal ownership (per threejs-aaa-graphics-builder & threejs-materials-lighting).
 */
export function createMaterialLibrary(): SharedMaterialKit {
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(obj: T): T => {
    disposables.push(obj);
    return obj;
  };

  const paperMaps = createPaperTextures(101);
  track(paperMaps.albedo);
  track(paperMaps.bump);
  track(paperMaps.roughness);

  const bridgeStoneMaps = createStoneMasonryTextures('#b8ae9e', '#766f65', 3.5, 1.8, 211);
  track(bridgeStoneMaps.albedo);
  track(bridgeStoneMaps.bump);

  const cottageStoneMaps = createStoneMasonryTextures('#ddd2be', '#9f9482', 2.4, 1.6, 223);
  track(cottageStoneMaps.albedo);
  track(cottageStoneMaps.bump);

  const churchStoneMaps = createStoneMasonryTextures('#c8beac', '#8b8275', 2.0, 4.0, 239);
  track(churchStoneMaps.albedo);
  track(churchStoneMaps.bump);

  const roofMaps = createTerracottaRoofTextures(3.5, 2.5, 307);
  track(roofMaps.albedo);
  track(roofMaps.bump);

  const shadowTex = track(createContactShadowTexture());
  const smokeTex = track(createSmokePuffTexture());

  // Hero paper plane material: crisp warm cotton-rag tooth, subtle edge sheen, disciplined brightness (never blooms out!)
  const paperTop = track(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#f4f6fa'),
      map: paperMaps.albedo,
      bumpMap: paperMaps.bump,
      bumpScale: 0.008,
      roughnessMap: paperMaps.roughness,
      roughness: 0.9,
      metalness: 0.0,
      sheen: 0.25,
      sheenRoughness: 0.72,
      sheenColor: new THREE.Color('#fff4de'),
      envMapIntensity: 0.35,
      side: THREE.DoubleSide,
    }),
  );

  // Delicate grazing-edge sunlit paper warmth (kept low so the white paper never blows out in HDR)
  paperTop.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
       float rimPaper = pow(1.0 - saturate(abs(dot(normalize(vNormal), normalize(vViewPosition)))), 3.0);
       totalEmissiveRadiance += vec3(0.055, 0.05, 0.04) * rimPaper;`,
    );
  };
  paperTop.customProgramCacheKey = () => 'paper-plane-sheen-v2';

  const paperUnder = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#9cb4d6'),
      bumpMap: paperMaps.bump,
      bumpScale: 0.006,
      roughness: 0.92,
      metalness: 0.0,
      envMapIntensity: 0.3,
      side: THREE.DoubleSide,
    }),
  );

  const bridgeStone = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#c8bfb0'),
      map: bridgeStoneMaps.albedo,
      bumpMap: bridgeStoneMaps.bump,
      bumpScale: 0.08,
      roughness: 0.9,
      metalness: 0.0,
      flatShading: false,
      envMapIntensity: 0.55,
    }),
  );

  const cottageStone = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#f2e8d6'),
      map: cottageStoneMaps.albedo,
      bumpMap: cottageStoneMaps.bump,
      bumpScale: 0.05,
      roughness: 0.86,
      metalness: 0.0,
      envMapIntensity: 0.45,
    }),
  );

  const cottagePlaster = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#efe4d0'),
      roughness: 0.92,
      metalness: 0.0,
      envMapIntensity: 0.45,
    }),
  );

  const churchStone = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#cfc6b6'),
      map: churchStoneMaps.albedo,
      bumpMap: churchStoneMaps.bump,
      bumpScale: 0.06,
      roughness: 0.92,
      metalness: 0.0,
      envMapIntensity: 0.5,
    }),
  );

  const windmillPlaster = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#e6d9c2'),
      map: cottageStoneMaps.albedo,
      bumpMap: cottageStoneMaps.bump,
      bumpScale: 0.04,
      roughness: 0.88,
      metalness: 0.0,
      envMapIntensity: 0.55,
    }),
  );

  const windmillCap = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#b8522b'),
      roughness: 0.82,
      metalness: 0.02,
      flatShading: true,
      envMapIntensity: 0.5,
    }),
  );

  const terracottaRoof = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#ffffff'),
      map: roofMaps.albedo,
      bumpMap: roofMaps.bump,
      bumpScale: 0.09,
      roughness: 0.78,
      metalness: 0.02,
      envMapIntensity: 0.45,
    }),
  );

  const woodDark = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#5a3922'),
      roughness: 0.86,
      metalness: 0.0,
      flatShading: true,
      envMapIntensity: 0.4,
    }),
  );

  const woodWarm = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#8e5c34'),
      roughness: 0.82,
      metalness: 0.0,
      flatShading: true,
      envMapIntensity: 0.45,
    }),
  );

  const sailCanvas = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#f7f1e1'),
      roughness: 0.85,
      metalness: 0.0,
      side: THREE.DoubleSide,
      envMapIntensity: 0.55,
    }),
  );

  const windowGlass = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#58768c'),
      emissive: new THREE.Color('#ffcf84'),
      emissiveIntensity: 0.35,
      roughness: 0.22,
      metalness: 0.15,
      envMapIntensity: 1.1,
    }),
  );

  const rockGray = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#a6a39a'),
      roughness: 0.9,
      metalness: 0.0,
      flatShading: true,
      vertexColors: true,
      envMapIntensity: 0.45,
    }),
  );

  const treeBark = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#784d27'),
      roughness: 0.9,
      metalness: 0.0,
      flatShading: true,
      envMapIntensity: 0.35,
    }),
  );

  // Vertex-colored faceted foliage material with warm sunlight translucency tint
  const foliageCanopy = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#ffffff'),
      vertexColors: true,
      roughness: 0.84,
      metalness: 0.0,
      flatShading: true,
      envMapIntensity: 0.45,
    }),
  );

  const hedgerowFoliage = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#ffffff'),
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.0,
      flatShading: true,
      envMapIntensity: 0.4,
    }),
  );

  const sheepWool = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#f6f3e8'),
      roughness: 0.94,
      metalness: 0.0,
      flatShading: true,
      envMapIntensity: 0.5,
    }),
  );

  const sheepFace = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#3b3632'),
      roughness: 0.88,
      metalness: 0.0,
      flatShading: true,
      envMapIntensity: 0.35,
    }),
  );

  // Sculpted low-poly clouds: warm sunlit cream top, cool sky-lavender shadow underside via vertex colors + soft emissive lift
  const cloudFaceted = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#ffffff'),
      vertexColors: true,
      emissive: new THREE.Color('#d2e4f8'),
      emissiveIntensity: 0.32,
      roughness: 0.95,
      metalness: 0.0,
      flatShading: true,
      fog: false,
      envMapIntensity: 0.3,
    }),
  );

  const contactShadow = track(
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.55,
    }),
  );

  const smokeSprite = track(
    new THREE.SpriteMaterial({
      map: smokeTex,
      color: new THREE.Color('#ffffff'),
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
    }),
  );

  return {
    paperTop,
    paperUnder,
    paintPaperMessage: paperMaps.paintMessage,
    bridgeStone,
    cottageStone,
    cottagePlaster,
    churchStone,
    windmillPlaster,
    windmillCap,
    terracottaRoof,
    woodDark,
    woodWarm,
    sailCanvas,
    windowGlass,
    rockGray,
    treeBark,
    foliageCanopy,
    hedgerowFoliage,
    sheepWool,
    sheepFace,
    cloudFaceted,
    contactShadow,
    smokeSprite,
    dispose: () => {
      for (const item of disposables) item.dispose();
    },
  };
}
