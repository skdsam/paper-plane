import * as THREE from 'three';
import type { PaperNote } from '../utils/messageLink';
import {
  createContactShadowTexture,
  createPaperTextures,
  createSmokePuffTexture,
  createStoneMasonryTextures,
  createTerracottaRoofTextures,
  createWeatheredWoodTextures,
  createWindowPaneTexture,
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
  windowGlass: THREE.MeshPhysicalMaterial;
  rockGray: THREE.MeshStandardMaterial;
  treeBark: THREE.MeshStandardMaterial;
  foliageCanopy: THREE.MeshStandardMaterial;
  hedgerowFoliage: THREE.MeshStandardMaterial;
  sheepWool: THREE.MeshStandardMaterial;
  sheepFace: THREE.MeshStandardMaterial;
  cloudFaceted: THREE.MeshStandardMaterial;
  contactShadow: THREE.MeshBasicMaterial;
  smokeSprite: THREE.SpriteMaterial;
  update: (elapsedSeconds: number, sunDirection: THREE.Vector3) => void;
  dispose: () => void;
}

/**
 * Injects world-space shoreline moss/moisture grounding AO + subtle warm sunlit grazing sheen
 * into Cotswold masonry materials so bridges, cottages, and lake foundations look rooted in nature.
 */
function attachMasonryGroundingShader(
  material: THREE.MeshStandardMaterial,
  mossHeight: number,
  cacheKey: string,
): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uMossHeight = { value: mossHeight };
    shader.vertexShader =
      'varying vec3 vMasonryWorldPos;\n' +
      shader.vertexShader.replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
         vMasonryWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
      );
    shader.fragmentShader =
      `uniform float uMossHeight;
       varying vec3 vMasonryWorldPos;\n` +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         float dampT = 1.0 - smoothstep(-0.2, uMossHeight, vMasonryWorldPos.y);
         float mossVar = 0.55 + 0.45 * sin(vMasonryWorldPos.x * 1.9 + vMasonryWorldPos.z * 2.3);
         vec3 mossTint = vec3(0.56, 0.66, 0.48);
         diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * mossTint, clamp(dampT * (0.38 + 0.24 * mossVar), 0.0, 0.58));`,
      );
  };
  material.customProgramCacheKey = () => cacheKey;
}

/**
 * Injects AAA stylized foliage backlit subsurface translucency (SSS) + subtle wind breath
 * into instanced oak canopies and pastoral hedgerows (zero extra draw calls!).
 */
function attachFoliageSssAndWind(
  material: THREE.MeshStandardMaterial,
  uniforms: { uTime: { value: number }; uSunDir: { value: THREE.Vector3 } },
  swayAmp: number,
  cacheKey: string,
): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uSunDir = uniforms.uSunDir;
    shader.uniforms.uSwayAmp = { value: swayAmp };

    shader.vertexShader =
      `uniform float uTime;
       uniform float uSwayAmp;
       varying vec3 vFoliageWorldPos;
       varying vec3 vFoliageWorldNormal;\n` +
      shader.vertexShader
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           #ifdef USE_INSTANCING
             float wPhase = instanceMatrix[3].x * 0.22 + instanceMatrix[3].z * 0.19;
           #else
             float wPhase = position.x * 0.6 + position.z * 0.5;
           #endif
           float hLift = clamp(position.y * 0.22, 0.0, 1.3);
           transformed.x += sin(uTime * 1.65 + wPhase + position.y * 0.5) * uSwayAmp * hLift;
           transformed.z += cos(uTime * 1.25 + wPhase * 1.3) * uSwayAmp * 0.65 * hLift;`,
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
           #ifdef USE_INSTANCING
             vec4 fWp = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
             vFoliageWorldNormal = normalize(mat3(modelMatrix * instanceMatrix) * objectNormal);
           #else
             vec4 fWp = modelMatrix * vec4(transformed, 1.0);
             vFoliageWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
           #endif
           vFoliageWorldPos = fWp.xyz;`,
        );

    shader.fragmentShader =
      `uniform vec3 uSunDir;
       varying vec3 vFoliageWorldPos;
       varying vec3 vFoliageWorldNormal;\n` +
      shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
         vec3 fV = normalize(cameraPosition - vFoliageWorldPos);
         vec3 fL = normalize(uSunDir);
         vec3 fN = normalize(vFoliageWorldNormal);
         // Backlit leaf subsurface translucency when sun strikes crowns from behind or above
         float backTrans = pow(clamp(dot(fV, -fL), 0.0, 1.0), 3.0);
         float sunWrap = clamp(dot(fN, fL) * 0.5 + 0.5, 0.0, 1.0);
         float rimLeaf = pow(1.0 - clamp(abs(dot(fN, fV)), 0.0, 1.0), 2.5);
         vec3 sssCol = vec3(0.42, 0.58, 0.07) * (backTrans * 0.34 + rimLeaf * sunWrap * 0.24);
         totalEmissiveRadiance += sssCol;`,
      );
  };
  material.customProgramCacheKey = () => cacheKey;
}

/**
 * AAA Coherent Pastoral Stylized PBR Material Library (threejs-aaa-graphics-builder):
 * - Full albedo + bump + roughness maps for Cotswold stone, terracotta roof tiles, weathered timber, and cotton-rag paper.
 * - Sky-reflective clearcoat cottage glass with warm interior hearth glow.
 * - Backlit subsurface-scattering (SSS) foliage with organic breeze sway & stone grounding moss AO.
 */
export function createMaterialLibrary(): SharedMaterialKit {
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(obj: T): T => {
    disposables.push(obj);
    return obj;
  };

  const sharedShaderUniforms = {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(-0.72, 0.44, -0.54).normalize() },
  };

  const paperMaps = createPaperTextures(101);
  track(paperMaps.albedo);
  track(paperMaps.bump);
  track(paperMaps.roughness);

  const bridgeStoneMaps = createStoneMasonryTextures('#b8ae9e', '#766f65', 3.5, 1.8, 211);
  track(bridgeStoneMaps.albedo);
  track(bridgeStoneMaps.bump);
  track(bridgeStoneMaps.roughness);

  const cottageStoneMaps = createStoneMasonryTextures('#ddd2be', '#9f9482', 2.4, 1.6, 223);
  track(cottageStoneMaps.albedo);
  track(cottageStoneMaps.bump);
  track(cottageStoneMaps.roughness);

  const churchStoneMaps = createStoneMasonryTextures('#c8beac', '#8b8275', 2.0, 4.0, 239);
  track(churchStoneMaps.albedo);
  track(churchStoneMaps.bump);
  track(churchStoneMaps.roughness);

  const roofMaps = createTerracottaRoofTextures(3.5, 2.5, 307);
  track(roofMaps.albedo);
  track(roofMaps.bump);
  track(roofMaps.roughness);

  const woodWarmMaps = createWeatheredWoodTextures('#9b6539', 2, 2, 419);
  track(woodWarmMaps.albedo);
  track(woodWarmMaps.bump);
  track(woodWarmMaps.roughness);

  const woodDarkMaps = createWeatheredWoodTextures('#5d3b22', 2, 2, 431);
  track(woodDarkMaps.albedo);
  track(woodDarkMaps.bump);
  track(woodDarkMaps.roughness);

  const windowPaneTex = track(createWindowPaneTexture());
  const shadowTex = track(createContactShadowTexture());
  const smokeTex = track(createSmokePuffTexture());

  // Hero paper plane: crisp cotton-rag tooth, warm sunlit subsurface translucency & soft sheen
  const paperTop = track(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#f6f8fc'),
      map: paperMaps.albedo,
      bumpMap: paperMaps.bump,
      bumpScale: 0.011,
      roughnessMap: paperMaps.roughness,
      roughness: 0.88,
      metalness: 0.0,
      sheen: 0.42,
      sheenRoughness: 0.65,
      sheenColor: new THREE.Color('#fff1d2'),
      envMapIntensity: 0.48,
      side: THREE.DoubleSide,
    }),
  );

  paperTop.onBeforeCompile = (shader) => {
    shader.uniforms.uSunDir = sharedShaderUniforms.uSunDir;
    shader.fragmentShader =
      'uniform vec3 uSunDir;\n' +
      shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
         vec3 pN = normalize(vNormal);
         vec3 pV = normalize(vViewPosition);
         float rimPaper = pow(1.0 - saturate(abs(dot(pN, pV))), 2.6);
         // Delicate sunlit cotton-paper backlit warmth without washing out crisp white creases
         totalEmissiveRadiance += vec3(0.085, 0.072, 0.048) * rimPaper;`,
      );
  };
  paperTop.customProgramCacheKey = () => 'paper-plane-aaa-sheen-v3';

  const paperUnder = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#9cb4d6'),
      bumpMap: paperMaps.bump,
      bumpScale: 0.008,
      roughness: 0.92,
      metalness: 0.0,
      envMapIntensity: 0.38,
      side: THREE.DoubleSide,
    }),
  );

  const bridgeStone = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#cac0b1'),
      map: bridgeStoneMaps.albedo,
      bumpMap: bridgeStoneMaps.bump,
      bumpScale: 0.11,
      roughnessMap: bridgeStoneMaps.roughness,
      roughness: 0.92,
      metalness: 0.0,
      envMapIntensity: 0.52,
    }),
  );
  attachMasonryGroundingShader(bridgeStone, 1.55, 'bridge-stone-moss-v1');

  const cottageStone = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#f4ead9'),
      map: cottageStoneMaps.albedo,
      bumpMap: cottageStoneMaps.bump,
      bumpScale: 0.07,
      roughnessMap: cottageStoneMaps.roughness,
      roughness: 0.88,
      metalness: 0.0,
      envMapIntensity: 0.48,
    }),
  );
  attachMasonryGroundingShader(cottageStone, 1.25, 'cottage-stone-moss-v1');

  const cottagePlaster = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#f2e8d5'),
      roughness: 0.88,
      metalness: 0.0,
      envMapIntensity: 0.45,
    }),
  );

  const churchStone = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#d2c8b8'),
      map: churchStoneMaps.albedo,
      bumpMap: churchStoneMaps.bump,
      bumpScale: 0.08,
      roughnessMap: churchStoneMaps.roughness,
      roughness: 0.92,
      metalness: 0.0,
      envMapIntensity: 0.48,
    }),
  );
  attachMasonryGroundingShader(churchStone, 1.1, 'church-stone-moss-v1');

  const windmillPlaster = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#eadec8'),
      map: cottageStoneMaps.albedo,
      bumpMap: cottageStoneMaps.bump,
      bumpScale: 0.055,
      roughnessMap: cottageStoneMaps.roughness,
      roughness: 0.88,
      metalness: 0.0,
      envMapIntensity: 0.52,
    }),
  );

  const windmillCap = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#bc532c'),
      roughness: 0.72,
      metalness: 0.04,
      flatShading: true,
      envMapIntensity: 0.58,
    }),
  );

  const terracottaRoof = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#ffffff'),
      map: roofMaps.albedo,
      bumpMap: roofMaps.bump,
      bumpScale: 0.12,
      roughnessMap: roofMaps.roughness,
      roughness: 0.82,
      metalness: 0.03,
      envMapIntensity: 0.62,
    }),
  );

  const woodDark = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#ffffff'),
      map: woodDarkMaps.albedo,
      bumpMap: woodDarkMaps.bump,
      bumpScale: 0.05,
      roughnessMap: woodDarkMaps.roughness,
      roughness: 0.86,
      metalness: 0.0,
      envMapIntensity: 0.44,
    }),
  );

  const woodWarm = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#ffffff'),
      map: woodWarmMaps.albedo,
      bumpMap: woodWarmMaps.bump,
      bumpScale: 0.06,
      roughnessMap: woodWarmMaps.roughness,
      roughness: 0.82,
      metalness: 0.0,
      envMapIntensity: 0.50,
    }),
  );

  const sailCanvas = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#fbf4e4'),
      roughness: 0.84,
      metalness: 0.0,
      side: THREE.DoubleSide,
      envMapIntensity: 0.52,
    }),
  );

  // AAA sky-reflective clearcoat cottage glass with warm hearth glow!
  const windowGlass = track(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#d2e8f6'),
      map: windowPaneTex,
      emissive: new THREE.Color('#ffbe62'),
      emissiveMap: windowPaneTex,
      emissiveIntensity: 0.48,
      roughness: 0.12,
      metalness: 0.08,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      envMapIntensity: 1.65,
    }),
  );

  const rockGray = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#aba79d'),
      bumpMap: bridgeStoneMaps.bump,
      bumpScale: 0.04,
      roughness: 0.88,
      metalness: 0.0,
      flatShading: true,
      vertexColors: true,
      envMapIntensity: 0.48,
    }),
  );

  const treeBark = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#8e6036'),
      map: woodDarkMaps.albedo,
      bumpMap: woodDarkMaps.bump,
      bumpScale: 0.05,
      roughness: 0.9,
      metalness: 0.0,
      flatShading: true,
      envMapIntensity: 0.36,
    }),
  );

  const foliageCanopy = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#ffffff'),
      vertexColors: true,
      roughness: 0.80,
      metalness: 0.0,
      flatShading: true,
      envMapIntensity: 0.48,
    }),
  );
  attachFoliageSssAndWind(foliageCanopy, sharedShaderUniforms, 0.075, 'foliage-canopy-sss-v1');

  const hedgerowFoliage = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#ffffff'),
      vertexColors: true,
      roughness: 0.84,
      metalness: 0.0,
      flatShading: true,
      envMapIntensity: 0.44,
    }),
  );
  attachFoliageSssAndWind(hedgerowFoliage, sharedShaderUniforms, 0.032, 'hedgerow-sss-v1');

  const sheepWool = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#f8f5ec'),
      roughness: 0.94,
      metalness: 0.0,
      flatShading: true,
      envMapIntensity: 0.48,
    }),
  );

  const sheepFace = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#3b3632'),
      roughness: 0.86,
      metalness: 0.0,
      flatShading: true,
      envMapIntensity: 0.38,
    }),
  );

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
    update: (elapsedSeconds: number, sunDirection: THREE.Vector3) => {
      sharedShaderUniforms.uTime.value = elapsedSeconds;
      sharedShaderUniforms.uSunDir.value.copy(sunDirection).normalize();
    },
    dispose: () => {
      for (const item of disposables) item.dispose();
    },
  };
}
