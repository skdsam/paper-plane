import * as THREE from 'three';

export type BiomeKind = 'river' | 'bank' | 'meadow' | 'wheat' | 'village' | 'rock' | 'farHill';

export interface FieldSample {
  height: number;
  riverDistance: number;
  riverHalfWidth: number;
  isRiver: boolean;
  wheatWeight: number;
  rockWeight: number;
  villageWeight: number;
  biome: BiomeKind;
}

/**
 * Calibrated English countryside composition matched directly to paper-plane-concept.png:
 * - Wide gentle sunlit valley rolling seamlessly out to panoramic blue-slate mountain ridges.
 * - Left midground: 3 clustered Cotswold stone cottages with visible front stone garden wall,
 *   wooden paddock gate, blooming pink/yellow flower gardens, and curling chimney smoke;
 *   square crenellated church bell tower rising gracefully behind the village treeline.
 * - Center-left: Wide open sunlit green sheep paddock with 7–8 grazing white sheep.
 * - Center-right: Twin-arch rustic stone bridge crossing the bright sparkling winding river.
 * - Right side: Sweeping foreground waving golden wheat field -> crisp hedgerow -> mid golden hillside ->
 *   lush GREEN windmill hill with pale faceted limestone outcrops & iconic tower windmill!
 */
export const LANDMARK_COORDS = {
  bridge: { x: 4.5, z: -30.0 },
  windmill: { x: 35.5, z: -72.0 },
  church: { x: -35.5, z: -64.0 },
  lakeCenter: { x: 4.0, z: -124.0 },
  lakeHouse: { x: 4.0, z: -150.0 },
  startHouse: { x: 0.0, z: 36.2 },
  cottages: [
    // Hero front cottage at crisp 3/4 view showing front facade, timber windows, doorway, garden wall, gate & rose beds!
    { x: -19.2, z: -13.0, rotY: 0.36, scale: 0.92, hasGarden: true, hasSmoke: true },
    // Cozy second cottage tucked right behind & slightly right of Cottage 1 with curling white smoke!
    { x: -17.6, z: -22.2, rotY: 0.42, scale: 0.82, hasGarden: true, hasSmoke: true },
    // Third far-left village cottage peeking cleanly from the left frame edge
    { x: -30.5, z: -9.5, rotY: 0.56, scale: 0.84, hasGarden: false, hasSmoke: false },
  ],
  paddockCenter: { x: -8.2, z: -17.5 },
  planeStart: new THREE.Vector3(-0.04, 10.12, 22.65),
  cameraStart: new THREE.Vector3(0.0, 11.45, 26.8),
  cameraLookAt: new THREE.Vector3(0.35, 2.55, -24.0),
} as const;

export const WATER_LEVEL = 0.0;

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function hash2(ix: number, iz: number): number {
  const h = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return h - Math.floor(h);
}

export function valueNoise2D(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

export function fbm2D(x: number, z: number): number {
  return (
    valueNoise2D(x, z) * 0.55 +
    valueNoise2D(x * 2.03 + 13.4, z * 2.03 + 7.1) * 0.3 +
    valueNoise2D(x * 4.11 + 29.2, z * 4.11 + 19.7) * 0.15
  );
}

export function getRiverCenterX(z: number): number {
  const softRef = Math.log(1 + Math.exp(-5 * 0.08));
  const softNow = Math.log(1 + Math.exp((z + 25) * 0.08));
  const downstreamSweep = (softNow - softRef) * 3.15;
  const u = z + 30;
  const meander = Math.sin(u * 0.056) * 3.4 - Math.sin(u * 0.023) * 1.65;
  const riverX = 4.5 + downstreamSweep + meander;
  // Gently align the far end of the river into the sunlit lake basin facing the Lake House
  const lakePull = smoothstep(-88, -118, z);
  return THREE.MathUtils.lerp(riverX, LANDMARK_COORDS.lakeCenter.x, lakePull);
}

export function getRiverTangentAngle(z: number): number {
  const eps = 0.5;
  const dx = getRiverCenterX(z + eps) - getRiverCenterX(z - eps);
  return Math.atan2(dx, eps * 2);
}

export function getRiverHalfWidth(z: number): number {
  const downstreamWiden = smoothstep(-58, 28, z) * 2.4;
  const farNarrow = smoothstep(-52, -165, z) * 1.6;
  const bridgePinch = Math.exp(-Math.pow((z + 30) / 14, 2)) * 0.55;
  const baseRiver = Math.max(2.9, 5.2 + downstreamWiden - farNarrow - bridgePinch);

  // Far end of the river blooms into a serene oval countryside lake ending cleanly at the Lake House shore
  const riverEndFade = 1 - smoothstep(-136, -145.5, z);
  const uLake = (z - LANDMARK_COORDS.lakeCenter.z) / 22.5;
  const lakeBasin =
    Math.abs(uLake) < 1 ? 24.5 * Math.sqrt(Math.max(0, 1 - uLake * uLake)) : 0;
  const riverMouthJoin = smoothstep(-90, -104, z) * riverEndFade * 3.8;
  return Math.max(baseRiver * riverEndFade + riverMouthJoin, lakeBasin);
}

/**
 * Clean terraced golden wheat field mask matching paper-plane-concept.png:
 * - Sweeping right-foreground & right-midground waving wheat hillside
 * - Mid-left golden field right behind the sheep paddock & left of the stone bridge
 * - Mid-right sunlit golden band BELOW the lush green windmill hill (windmill hill itself stays GREEN grass!)
 * - Distant rolling valley patchwork fields
 */
export function getWheatWeight(x: number, z: number): number {
  const rx = getRiverCenterX(z);
  const rw = getRiverHalfWidth(z);
  const bankClear = smoothstep(rw + 2.6, rw + 5.2, Math.abs(x - rx));

  // Keep the entire grassy Windmill Hill dome lush vibrant GREEN grass (just like paper-plane-concept.png!)
  const windmillGreenHill =
    1 -
    smoothstep(
      0.18,
      0.62,
      Math.exp(-(Math.pow((x - 35.5) / 22.0, 2) + Math.pow((z + 72.0) / 17.5, 2))),
    );

  // 1. Primary right-foreground & right-midground sweeping wheat field
  const rightFieldX = smoothstep(rx + rw + 2.8, rx + rw + 5.6, x) * (1 - smoothstep(82, 98, x));
  const rightFieldZ = smoothstep(-52, -45, z) * (1 - smoothstep(26, 36, z));
  const foregroundRightWheat = rightFieldX * rightFieldZ * windmillGreenHill;

  // 2. Mid-left golden wheat parcel right behind the sheep paddock
  const midLeftX = smoothstep(-28, -21, x) * (1 - smoothstep(-2.0, 1.5, x));
  const midLeftZ = smoothstep(-58, -50, z) * (1 - smoothstep(-28, -24, z));
  const midLeftWheat = midLeftX * midLeftZ * bankClear;

  // 3. Clean sunlit golden field band hugging the lower-right shoulder beneath the green windmill hill
  const midRightBandX = smoothstep(rx + rw + 4.5, rx + rw + 8.0, x) * (1 - smoothstep(94, 110, x));
  const midRightBandZ = smoothstep(-64, -56, z) * (1 - smoothstep(-48, -42, z));
  const midRightBand = midRightBandX * midRightBandZ * windmillGreenHill;

  // 4. Far panoramic patchwork golden fields across distant rolling English downs
  const farMask = smoothstep(-82, -96, z) * (1 - smoothstep(-175, -190, z)) * bankClear * windmillGreenHill;
  const cellX = Math.floor((x + 12 * Math.sin(z * 0.022)) / 28);
  const cellZ = Math.floor((z + 10 * Math.cos(x * 0.018)) / 24);
  const parcelPick = hash2(cellX + 17, cellZ + 31) > 0.52 ? 1 : 0;
  const farPatchwork = farMask * parcelPick;

  return THREE.MathUtils.clamp(
    Math.max(foregroundRightWheat, midLeftWheat, midRightBand, farPatchwork * 0.9),
    0,
    1,
  );
}

/** Rocky outcrop footprint on the front-left green flank of the windmill hill. */
export function getRockWeight(x: number, z: number): number {
  const d1 = Math.pow((x - 27.5) / 7.8, 2) + Math.pow((z + 66.5) / 5.2, 2);
  const d2 = Math.pow((x - 33.5) / 5.5, 2) + Math.pow((z + 62.5) / 3.8, 2);
  return THREE.MathUtils.clamp(Math.exp(-d1) * 1.1 + Math.exp(-d2) * 0.7, 0, 1);
}

export function getVillageWeight(x: number, z: number): number {
  const d = Math.pow((x + 23.0) / 13.5, 2) + Math.pow((z + 14.5) / 13.0, 2);
  return Math.exp(-d);
}

export function sampleTerrainHeight(x: number, z: number): number {
  const rx = getRiverCenterX(z);
  const rw = getRiverHalfWidth(z);
  const distRiver = Math.abs(x - rx);

  const valleyWall = Math.pow(Math.min(distRiver, 130) / 54, 1.3) * 2.9;
  const foregroundSlope = smoothstep(-8, 32, z) * 2.35 * (1 - smoothstep(2, 16, x - rx + 8));

  const macroHills =
    (fbm2D(x * 0.014 + 4.2, z * 0.014 + 9.1) - 0.45) * 4.4 +
    Math.sin(x * 0.024 + z * 0.013) * 1.0;

  const rightSideSlope = smoothstep(rx + 6, rx + 70, x) * smoothstep(-64, 24, z) * 5.0;

  // Lush rounded grassy Windmill Knoll at (+35.5, -72)
  const windmillHill =
    10.6 * Math.exp(-(Math.pow(x - 35.5, 2) / 450 + Math.pow(z + 72.0, 2) / 320));

  const churchKnoll =
    3.5 * Math.exp(-(Math.pow(x + 36.0, 2) / 540 + Math.pow(z + 64.0, 2) / 480));

  const farValleyRise =
    smoothstep(-105, -195, z) *
    (5.8 +
      4.2 * Math.sin(x * 0.028 + 0.8) * Math.cos(z * 0.02) +
      (fbm2D(x * 0.018, z * 0.018) - 0.4) * 6.0);

  const edgeDist = Math.hypot(x * 0.85, (z + 65) * 0.72);
  const outerRise = smoothstep(145, 215, edgeDist) * 9.5;

  let h =
    1.35 +
    valleyWall +
    foregroundSlope +
    macroHills * 0.46 +
    rightSideSlope +
    windmillHill +
    churchKnoll +
    farValleyRise +
    outerRise;

  // Gentle cottage terrace
  const vWeight = getVillageWeight(x, z);
  const villageTarget = 3.15 + (x + 22) * -0.04;
  h = THREE.MathUtils.lerp(h, villageTarget, smoothstep(0.22, 0.82, vWeight) * 0.76);

  // Smooth sunny sheep paddock slope
  const paddockWeight = Math.exp(-(Math.pow((x + 8.2) / 10.5, 2) + Math.pow((z + 17.5) / 9.5, 2)));
  h = THREE.MathUtils.lerp(h, 1.75, paddockWeight * 0.74);

  // Bridge approach embankments
  const bridgeApproach =
    Math.exp(-Math.pow((z + 30.0) / 4.2, 2)) *
    smoothstep(rw + 0.6, rw + 4.4, distRiver) *
    (1 - smoothstep(rw + 9.0, rw + 16.5, distRiver));
  h = THREE.MathUtils.lerp(h, 2.05, bridgeApproach * 0.7);

  // Level grassy terrace at the far shoreline for the Lake House
  const lakeHouseWeight = Math.exp(
    -(
      Math.pow((x - LANDMARK_COORDS.lakeHouse.x) / 13.5, 2) +
      Math.pow((z - LANDMARK_COORDS.lakeHouse.z) / 9.0, 2)
    ),
  );
  h = THREE.MathUtils.lerp(h, 2.25, lakeHouseWeight * 0.85);

  // Cozy level lawn terrace behind the launch ridge for the Start House return window
  const startHouseWeight = Math.exp(
    -(
      Math.pow((x - LANDMARK_COORDS.startHouse.x) / 11.0, 2) +
      Math.pow((z - LANDMARK_COORDS.startHouse.z) / 6.6, 2)
    ),
  );
  h = THREE.MathUtils.lerp(h, 4.35, startHouseWeight * 0.82);

  // Soft, lush, gentle riverbanks & lake basin tucked smoothly to waterline
  const channelCut =
    rw > 0.05
      ? (1 - smoothstep(rw - 0.4, rw + 6.8, distRiver)) * smoothstep(0.05, 1.8, rw)
      : 0;
  const bedDepth = -1.35 + 0.14 * Math.sin(z * 0.14);
  h = THREE.MathUtils.lerp(h, bedDepth, channelCut);

  return h;
}

export function sampleField(x: number, z: number): FieldSample {
  const rx = getRiverCenterX(z);
  const rw = getRiverHalfWidth(z);
  const dist = Math.abs(x - rx);
  const height = sampleTerrainHeight(x, z);
  const isRiver = rw > 0.1 && dist < rw + 0.35 && height <= WATER_LEVEL + 0.12;
  const wheatWeight = getWheatWeight(x, z);
  const rockWeight = getRockWeight(x, z);
  const villageWeight = getVillageWeight(x, z);

  let biome: BiomeKind = 'meadow';
  if (isRiver) biome = 'river';
  else if (dist < rw + 2.4) biome = 'bank';
  else if (rockWeight > 0.38) biome = 'rock';
  else if (wheatWeight > 0.45) biome = 'wheat';
  else if (villageWeight > 0.45) biome = 'village';
  else if (z < -125) biome = 'farHill';

  return {
    height,
    riverDistance: dist,
    riverHalfWidth: rw,
    isRiver,
    wheatWeight,
    rockWeight,
    villageWeight,
    biome,
  };
}

export function sampleTerrainNormal(x: number, z: number, target = new THREE.Vector3()): THREE.Vector3 {
  const eps = 0.55;
  const hL = sampleTerrainHeight(x - eps, z);
  const hR = sampleTerrainHeight(x + eps, z);
  const hD = sampleTerrainHeight(x, z - eps);
  const hU = sampleTerrainHeight(x, z + eps);
  return target.set(hL - hR, 2 * eps, hD - hU).normalize();
}
