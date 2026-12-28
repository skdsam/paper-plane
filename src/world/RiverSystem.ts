import * as THREE from 'three';
import { createSeededRandom } from '../utils/random';
import {
  LANDMARK_COORDS,
  WATER_LEVEL,
  getRiverCenterX,
  getRiverHalfWidth,
  sampleTerrainHeight,
} from './WorldFields';

/**
 * Glossy mirror-reflective & sparkling river optics system (threejs-water-optics):
 * - Pure linear HDR output (toneMapped: false) so OutputPass is the single tone-mapper,
 *   eliminating crushed dark water and unlocking dazzling sunlit sparkle glints!
 * - Vibrant cerulean-turquoise water body reflecting the bright sky, drifting cumulus clouds,
 *   emerald bank foliage, and the twin-arch stone bridge directly underneath z = -30.
 * - Crisp horizontal rippled sunlight glitter shimmering downstream from beneath the bridge arches!
 */
export class RiverSystem {
  readonly group = new THREE.Group();
  readonly waterMesh: THREE.Mesh;
  readonly uniforms: {
    uTime: { value: number };
    uSunDir: { value: THREE.Vector3 };
    uSunColor: { value: THREE.Color };
    uSkyZenith: { value: THREE.Color };
    uSkyHorizon: { value: THREE.Color };
    uDeepColor: { value: THREE.Color };
    uShallowColor: { value: THREE.Color };
    uBridgeZ: { value: number };
    uBridgeX: { value: number };
    uFogColor: { value: THREE.Color };
    uFogDensity: { value: number };
    uApplyOutput: { value: number };
  };

  private readonly rockGeo: THREE.BufferGeometry;
  private readonly reedGeo: THREE.BufferGeometry;
  private readonly reedMat: THREE.MeshStandardMaterial;

  constructor(
    sunDirection: THREE.Vector3,
    rockMaterial: THREE.MeshStandardMaterial,
    seed = 42,
  ) {
    this.group.name = 'RiverSystem';

    this.uniforms = {
      uTime: { value: 0 },
      uSunDir: { value: sunDirection.clone().normalize() },
      uSunColor: { value: new THREE.Color('#fff9e2').convertSRGBToLinear() },
      uSkyZenith: { value: new THREE.Color('#199ee8').convertSRGBToLinear() },
      uSkyHorizon: { value: new THREE.Color('#d8f4ff').convertSRGBToLinear() },
      uDeepColor: { value: new THREE.Color('#147190').convertSRGBToLinear() },
      uShallowColor: { value: new THREE.Color('#2c9db8').convertSRGBToLinear() },
      uBridgeZ: { value: LANDMARK_COORDS.bridge.z },
      uBridgeX: { value: LANDMARK_COORDS.bridge.x },
      uFogColor: { value: new THREE.Color('#b6e3f8').convertSRGBToLinear() },
      uFogDensity: { value: 0.00205 },
      uApplyOutput: { value: 0 },
    };

    const waterGeo = this.buildRiverRibbonGeometry();
    const waterMat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      transparent: true,
      depthWrite: true,
      toneMapped: false,
      vertexShader: /* glsl */ `
        attribute float aBankFactor;
        varying vec3 vWorldPos;
        varying float vBankFactor;
        varying vec2 vRiverUv;

        void main() {
          vBankFactor = aBankFactor;
          vRiverUv = uv;
          vec4 worldPos = modelMatrix * vec4(position, 1.0);
          vWorldPos = worldPos.xyz;
          gl_Position = projectionMatrix * viewMatrix * worldPos;
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;

        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform vec3 uSkyZenith;
        uniform vec3 uSkyHorizon;
        uniform vec3 uDeepColor;
        uniform vec3 uShallowColor;
        uniform float uBridgeZ;
        uniform float uBridgeX;
        uniform vec3 uFogColor;
        uniform float uFogDensity;
        uniform float uApplyOutput;

        varying vec3 vWorldPos;
        varying float vBankFactor;
        varying vec2 vRiverUv;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        float vnoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
            mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        // Multi-band derivative-filtered water normal transitioning from brisk river flow to silky glassy lake swells!
        vec3 evaluateWaterNormal(vec2 xz, float t, float footprint, float lakeBlend) {
          float flowSpeed = mix(1.45, 0.38, lakeBlend);
          vec2 flow = vec2(0.0, -t * flowSpeed);
          vec2 p = xz + flow;

          float nx = 0.0;
          float nz = 0.0;

          // Broad glossy lake & river swell
          float k1 = mix(0.66, 0.42, lakeBlend);
          float amp1 = mix(0.058, 0.036, lakeBlend);
          float ph1 = dot(p, vec2(0.84, 0.54)) * k1 - t * mix(1.1, 0.65, lakeBlend);
          nx += 0.84 * k1 * amp1 * cos(ph1);
          nz += 0.54 * k1 * amp1 * cos(ph1);

          // Cross-wave diamond ripple
          float k2 = mix(1.38, 0.92, lakeBlend);
          float amp2 = mix(0.048, 0.028, lakeBlend);
          float ph2 = dot(p, vec2(-0.46, 0.89)) * k2 - t * mix(1.5, 0.9, lakeBlend);
          float aa2 = 1.0 - smoothstep(0.15, 2.2, footprint * k2);
          nx += -0.46 * k2 * amp2 * cos(ph2) * aa2;
          nz += 0.89 * k2 * amp2 * cos(ph2) * aa2;

          // Fine crisp sparkling capillary wave
          float k3 = 2.65;
          float ph3 = dot(p, vec2(0.58, -0.81)) * k3 - t * 2.05;
          float aa3 = 1.0 - smoothstep(0.1, 1.7, footprint * k3);
          nx += 0.58 * k3 * 0.032 * cos(ph3) * aa3;
          nz += -0.81 * k3 * 0.032 * cos(ph3) * aa3;

          float aaMicro = 1.0 - smoothstep(0.05, 1.35, footprint * 3.4);
          float nScale = mix(1.0, 0.62, lakeBlend);
          float nA = vnoise(vec2(p.x * 1.3, p.y * 2.3) + vec2(t * 0.2, -t * 0.48));
          float nB = vnoise(vec2(p.x * 1.3 + 0.16, p.y * 2.3) + vec2(t * 0.2, -t * 0.48));
          float nC = vnoise(vec2(p.x * 1.3, p.y * 2.3 + 0.16) + vec2(t * 0.2, -t * 0.48));
          nx += (nB - nA) * 0.42 * nScale * aaMicro;
          nz += (nC - nA) * 0.42 * nScale * aaMicro;

          return normalize(vec3(-nx, 1.0, -nz));
        }

        void main() {
          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 L = normalize(uSunDir);
          float lakeBlend = smoothstep(-88.0, -112.0, vWorldPos.z);

          float footprint = length(fwidth(vWorldPos.xz));
          vec3 N = evaluateWaterNormal(vWorldPos.xz, uTime, footprint, lakeBlend);

          float NdotV = max(dot(N, V), 0.001);
          float fresnel = 0.08 + 0.92 * pow(1.0 - NdotV, 3.8);

          // Mirror-bright sunlit summer sky & luminous reflected cumulus clouds
          vec3 R = reflect(-V, N);
          float ry = clamp(R.y, 0.0, 1.0);
          vec3 skyRefl = mix(uSkyHorizon * 0.88, uSkyZenith * 0.94, smoothstep(0.0, 0.48, ry));

          float cloudPatch = vnoise(vec2(vWorldPos.x * 0.075, vWorldPos.z * 0.06) + R.xz * 1.8 + vec2(uTime * 0.032, 0.0));
          float cloudRefl = smoothstep(0.48, 0.78, cloudPatch) * 0.36;
          skyRefl = mix(skyRefl, vec3(0.95, 0.96, 0.98), cloudRefl);

          // Jewel-like Beer-Lambert turquoise-to-emerald water body with sunlit shallow shore caustics!
          float depthT = smoothstep(0.04, 0.46, vBankFactor);
          vec3 shallowTint = mix(vec3(0.24, 0.46, 0.34), uShallowColor, smoothstep(0.02, 0.22, vBankFactor));
          float caustA = vnoise(vWorldPos.xz * 1.45 + vec2(uTime * 0.32, -uTime * 0.55));
          float caustB = vnoise(vWorldPos.xz * 2.25 - vec2(uTime * 0.28, uTime * 0.42));
          float caustics = smoothstep(0.54, 0.84, caustA * 0.55 + caustB * 0.45) * (1.0 - depthT) * 0.34;
          vec3 waterBody = mix(shallowTint + vec3(0.22, 0.32, 0.20) * caustics, uDeepColor, depthT);

          // Lush warm-emerald reflected riverbank trees along both edges
          float edgeBounce = 1.0 - smoothstep(0.02, 0.34, vBankFactor);
          float treeDapple = 0.55 + 0.45 * vnoise(vec2(vWorldPos.x * 0.32, vWorldPos.z * 0.22));
          vec3 bankReflColor = vec3(0.055, 0.24, 0.065) * treeDapple;
          skyRefl = mix(skyRefl, bankReflColor, edgeBounce * 0.62);

          // Soft warm terracotta/amber reflection of the Lake House shimmering on the far lake shore!
          float houseDist = length(vWorldPos.xz - vec2(4.0, -142.0));
          float houseRefl = exp(-pow(houseDist / 11.5, 2.0)) * lakeBlend;
          skyRefl = mix(skyRefl, vec3(0.92, 0.64, 0.36), houseRefl * 0.24 * (0.5 + 0.5 * N.z * 4.0));

          float reflMix = clamp(fresnel * mix(1.08, 1.18, lakeBlend) + mix(0.14, 0.22, lakeBlend), 0.26, 0.82);
          vec3 col = mix(waterBody, skyRefl, reflMix);

          // Crisp twin-arch stone bridge shadow & reflected arches directly under z = uBridgeZ
          float bridgeBand = exp(-pow((vWorldPos.z - uBridgeZ) / 3.8, 2.0));
          float centerPierShadow = 0.56 + 0.44 * exp(-pow((vWorldPos.x - uBridgeX) / 2.2, 2.0));
          col *= (1.0 - bridgeBand * 0.54 * centerPierShadow);

          // Delicate rippled sky-sheen across the river & silky shimmer on the lake
          float rippleH = smoothstep(0.52, 0.84, vnoise(vec2(vWorldPos.x * 0.62 + N.x * 4.2, vWorldPos.z * 2.4 - uTime * mix(1.1, 0.45, lakeBlend))));
          col = mix(col, uSkyHorizon * 0.96, rippleH * mix(0.22, 0.14, lakeBlend) * depthT * (1.0 - bridgeBand * 0.75));

          // Disciplined anisotropic solar glints that sparkle cleanly into HDR bloom!
          vec3 glitterSunDir = normalize(vec3(0.14, 0.28, -0.95));
          vec3 valleySunH = normalize(glitterSunDir + V);
          vec3 trueSunH = normalize(L + V);
          float nDotH = max(max(dot(N, valleySunH), 0.0), max(dot(N, trueSunH), 0.0) * 0.88);
          float broadSheen = pow(nDotH, 28.0) * 0.24;
          float sharpSpec = pow(nDotH, 110.0) * 0.72;

          vec2 sparkleUv = vec2(vWorldPos.x * 1.1 + N.x * 4.8, vWorldPos.z * 3.4 - uTime * 1.35 + N.z * 4.2);
          float sA = vnoise(sparkleUv);
          float sB = vnoise(sparkleUv * 2.4 + vec2(17.3, -uTime * 1.9));
          float waveBars = smoothstep(0.68, 0.88, sA * 0.58 + sB * 0.42);
          float starGlints = smoothstep(0.77, 0.92, sA * 0.5 + sB * 0.5) * pow(nDotH, 12.0);

          float streamCenter = smoothstep(0.20, 0.68, vBankFactor) * (1.0 - bridgeBand * 0.88);
          float bridgeShimmerZone = 0.12 + 0.82 * exp(-pow((vWorldPos.z - (uBridgeZ + 10.0)) / 9.5, 2.0));
          float upstreamShimmer = 0.42 * smoothstep(uBridgeZ - 4.0, uBridgeZ - 26.0, vWorldPos.z);

          float totalGlint = (broadSheen * 0.35 + sharpSpec * 0.65 + waveBars * 0.56 + starGlints * 1.75) *
                             streamCenter * (bridgeShimmerZone + upstreamShimmer);
          col += vec3(1.22, 1.16, 0.98) * totalGlint;

          // Delicate lacy shoreline ripples kissing both banks & lake shore
          float foamNoise = vnoise(vec2(vWorldPos.x * 1.6, vWorldPos.z * 2.1 - uTime * 0.95));
          float bankFoam = (1.0 - smoothstep(0.01, 0.10, vBankFactor)) * smoothstep(0.35, 0.72, foamNoise);
          col = mix(col, vec3(0.90, 0.96, 0.99), bankFoam * 0.52);

          // Coherent sun-inscattered aerial perspective fog
          float dist = length(cameraPosition - vWorldPos);
          float fogFactor = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
          float sunFogBias = pow(max(dot(-V, L), 0.0), 3.0);
          vec3 aerialFog = mix(uFogColor, vec3(0.96, 0.92, 0.82), sunFogBias * 0.25);
          col = mix(col, aerialFog, clamp(fogFactor, 0.0, 1.0));

          if (uApplyOutput > 0.5) {
            col = col / (col + vec3(0.85));
            col = pow(max(col, vec3(0.0)), vec3(1.0 / 2.2));
          }

          float alpha = smoothstep(0.0, 0.045, vBankFactor);
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });

    this.waterMesh = new THREE.Mesh(waterGeo, waterMat);
    this.waterMesh.name = 'WindingRiverWater';
    this.waterMesh.receiveShadow = true;
    this.group.add(this.waterMesh);

    this.rockGeo = this.createFacetedStoneGeometry();
    this.reedGeo = this.createReedClusterGeometry();
    this.reedMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.85,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });

    this.populateBankDetails(rockMaterial, seed);
  }

  setPostEnabled(postEnabled: boolean): void {
    this.uniforms.uApplyOutput.value = postEnabled ? 0 : 1;
  }

  private buildRiverRibbonGeometry(): THREE.BufferGeometry {
    const zStart = 50;
    const zEnd = -146.2;
    const lengthSegs = 160;
    const widthSegs = 12;

    const positions: number[] = [];
    const uvs: number[] = [];
    const bankFactors: number[] = [];
    const indices: number[] = [];

    for (let iz = 0; iz <= lengthSegs; iz += 1) {
      const tz = iz / lengthSegs;
      const z = THREE.MathUtils.lerp(zStart, zEnd, tz);
      const centerX = getRiverCenterX(z);
      const rw = getRiverHalfWidth(z);
      const halfW = rw > 0.08 ? rw + 1.95 : 0;

      for (let ix = 0; ix <= widthSegs; ix += 1) {
        const tx = ix / widthSegs;
        const side = (tx - 0.5) * 2;
        const x = centerX + side * halfW;
        positions.push(x, WATER_LEVEL, z);
        uvs.push(tx, tz * 18);
        bankFactors.push(1 - Math.abs(side));
      }
    }

    const row = widthSegs + 1;
    for (let iz = 0; iz < lengthSegs; iz += 1) {
      for (let ix = 0; ix < widthSegs; ix += 1) {
        const a = iz * row + ix;
        const b = a + 1;
        const c = a + row;
        const d = c + 1;
        // Counter-clockwise upward (+Y) front-face winding!
        indices.push(a, b, c, b, d, c);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setAttribute('aBankFactor', new THREE.Float32BufferAttribute(bankFactors, 1));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    return geo;
  }

  private createFacetedStoneGeometry(): THREE.BufferGeometry {
    const raw = new THREE.DodecahedronGeometry(0.56, 0);
    const geo = raw.toNonIndexed();
    raw.dispose();
    const pos = geo.getAttribute('position');
    const colors = new Float32Array(pos.count * 3);
    const topC = new THREE.Color('#c7c1b4');
    const botC = new THREE.Color('#77736a');
    const tmp = new THREE.Color();

    for (let i = 0; i < pos.count; i += 1) {
      const y = pos.getY(i);
      pos.setY(i, y * 0.6);
      tmp.copy(botC).lerp(topC, THREE.MathUtils.clamp(y + 0.5, 0, 1));
      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    return geo;
  }

  private createReedClusterGeometry(): THREE.BufferGeometry {
    const positions: number[] = [];
    const colors: number[] = [];
    const indices: number[] = [];
    const baseC = new THREE.Color('#326a1d');
    const tipC = new THREE.Color('#9ac73c');

    const blades = 5;
    for (let b = 0; b < blades; b += 1) {
      const ang = (b / blades) * Math.PI * 2 + 0.3;
      const ox = Math.cos(ang) * 0.14;
      const oz = Math.sin(ang) * 0.14;
      const h = 0.72 + (b % 3) * 0.22;
      const lean = 0.16;
      const w = 0.064;
      const perpX = -Math.sin(ang) * w;
      const perpZ = Math.cos(ang) * w;
      const base = positions.length / 3;

      positions.push(
        ox - perpX, 0, oz - perpZ,
        ox + perpX, 0, oz + perpZ,
        ox + Math.cos(ang) * lean, h, oz + Math.sin(ang) * lean,
      );
      colors.push(
        baseC.r, baseC.g, baseC.b,
        baseC.r, baseC.g, baseC.b,
        tipC.r, tipC.g, tipC.b,
      );
      indices.push(base, base + 1, base + 2);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  private populateBankDetails(rockMaterial: THREE.MeshStandardMaterial, seed: number): void {
    const rng = createSeededRandom(seed + 515);
    const rockMatrices: THREE.Matrix4[] = [];
    const reedMatrices: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();

    for (let z = 34; z >= -143; z -= 2.2) {
      if (Math.abs(z - LANDMARK_COORDS.bridge.z) < 4.8) continue;
      const rx = getRiverCenterX(z);
      const rw = getRiverHalfWidth(z);
      if (rw < 1.2) continue;

      for (const side of [-1, 1]) {
        const edgeX = rx + side * (rw + 0.35);
        // Leave the Lake House jetty cove clear along the far shoreline
        if (z < -137 && Math.abs(edgeX - LANDMARK_COORDS.lakeHouse.x) < 9.5) continue;
        if (rng() > 0.36) {
          const x = rx + side * (rw + 0.25 + rng() * 1.45);
          const y = Math.max(WATER_LEVEL - 0.15, sampleTerrainHeight(x, z));
          dummy.position.set(x, y, z + (rng() - 0.5) * 1.6);
          dummy.rotation.set(rng() * 0.35, rng() * Math.PI * 2, rng() * 0.35);
          const s = 0.55 + rng() * 0.92;
          dummy.scale.set(s * (0.9 + rng() * 0.45), s * (0.6 + rng() * 0.36), s);
          dummy.updateMatrix();
          rockMatrices.push(dummy.matrix.clone());
        }

        if (rng() > 0.24) {
          const x = rx + side * (rw + 0.4 + rng() * 1.9);
          const y = Math.max(WATER_LEVEL - 0.04, sampleTerrainHeight(x, z) - 0.04);
          dummy.position.set(x, y, z + (rng() - 0.5) * 1.8);
          dummy.rotation.set(0, rng() * Math.PI * 2, 0);
          const s = 0.8 + rng() * 0.8;
          dummy.scale.set(s, s, s);
          dummy.updateMatrix();
          reedMatrices.push(dummy.matrix.clone());
        }
      }
    }

    const rocksInst = new THREE.InstancedMesh(this.rockGeo, rockMaterial, rockMatrices.length);
    rocksInst.name = 'RiverBankRocks';
    rocksInst.castShadow = false;
    rocksInst.receiveShadow = true;
    rockMatrices.forEach((m, i) => rocksInst.setMatrixAt(i, m));
    rocksInst.instanceMatrix.needsUpdate = true;
    this.group.add(rocksInst);

    const reedsInst = new THREE.InstancedMesh(this.reedGeo, this.reedMat, reedMatrices.length);
    reedsInst.name = 'RiverBankReeds';
    reedsInst.receiveShadow = true;
    reedMatrices.forEach((m, i) => reedsInst.setMatrixAt(i, m));
    reedsInst.instanceMatrix.needsUpdate = true;
    this.group.add(reedsInst);
  }

  update(elapsedSeconds: number, sunDirection: THREE.Vector3): void {
    this.uniforms.uTime.value = elapsedSeconds;
    this.uniforms.uSunDir.value.copy(sunDirection).normalize();
  }

  dispose(): void {
    this.waterMesh.geometry.dispose();
    (this.waterMesh.material as THREE.Material).dispose();
    this.rockGeo.dispose();
    this.reedGeo.dispose();
    this.reedMat.dispose();
  }
}
