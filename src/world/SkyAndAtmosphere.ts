import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createSeededRandom } from '../utils/random';

interface CloudCluster {
  mesh: THREE.Mesh;
  baseX: number;
  baseY: number;
  driftSpeed: number;
  bobPhase: number;
  bobAmp: number;
  wrapSpan: number;
}

/**
 * Cheerful sunlit summer sky dome + rich layered drifting faceted cumulus clouds
 * (3d-sky-background + threejs-atmosphere-aerial-perspective):
 * - Custom directional sunlight cloud shader so EVERY cumulus puff genuinely catches
 *   warm golden-ivory top-left sunlight (#fff9e0 / #fffef6) across its upper sunlit domes
 *   while transitioning smoothly through warm apricot-cream mid-facets (#f4e6d8) into
 *   soft sky-periwinkle blue shaded bases & flanks (#9cbbe0)!
 * - 24 layered floating clouds across 3 parallax sky bands (foreground-high towers,
 *   mid-sky floating puffs, and low distant horizon cloud shelves) smoothly gliding
 *   across the scene in real time!
 */
export class SkyAndAtmosphere {
  readonly skyDome: THREE.Mesh;
  readonly cloudGroup = new THREE.Group();
  readonly skyUniforms: {
    uZenithColor: { value: THREE.Color };
    uMidSkyColor: { value: THREE.Color };
    uHorizonColor: { value: THREE.Color };
    uGroundHazeColor: { value: THREE.Color };
    uSunColor: { value: THREE.Color };
    uSunDir: { value: THREE.Vector3 };
    uApplyOutput: { value: number };
  };
  readonly cloudUniforms: {
    uSunDir: { value: THREE.Vector3 };
    uSunTopColor: { value: THREE.Color };
    uMidCreamColor: { value: THREE.Color };
    uShadowBlueColor: { value: THREE.Color };
    uApplyOutput: { value: number };
  };

  private readonly clouds: CloudCluster[] = [];
  private readonly disposableGeos: THREE.BufferGeometry[] = [];
  private readonly cloudMaterial: THREE.ShaderMaterial;

  constructor(
    scene: THREE.Scene,
    sunDirection: THREE.Vector3,
    _unusedCloudMaterial: THREE.MeshStandardMaterial,
    seed = 42,
  ) {
    scene.fog = new THREE.FogExp2(0xb6e3f8, 0.00205);

    this.skyUniforms = {
      uZenithColor: { value: new THREE.Color('#0f86de').convertSRGBToLinear() },
      uMidSkyColor: { value: new THREE.Color('#39baf4').convertSRGBToLinear() },
      uHorizonColor: { value: new THREE.Color('#d8f4ff').convertSRGBToLinear() },
      uGroundHazeColor: { value: new THREE.Color('#a4d8f0').convertSRGBToLinear() },
      uSunColor: { value: new THREE.Color('#ffefc0').convertSRGBToLinear() },
      uSunDir: { value: sunDirection.clone().normalize() },
      uApplyOutput: { value: 0 },
    };

    const skyGeo = new THREE.SphereGeometry(540, 40, 24);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      toneMapped: false,
      uniforms: this.skyUniforms,
      vertexShader: /* glsl */ `
        varying vec3 vWorldDir;
        void main() {
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        varying vec3 vWorldDir;
        uniform vec3 uZenithColor;
        uniform vec3 uMidSkyColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uGroundHazeColor;
        uniform vec3 uSunColor;
        uniform vec3 uSunDir;
        uniform float uApplyOutput;

        float skyHash(vec2 p) {
          p = fract(p * vec2(127.1, 311.7));
          p += dot(p, p + 34.23);
          return fract(p.x * p.y);
        }

        float skyNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(skyHash(i), skyHash(i + vec2(1.0, 0.0)), u.x),
            mix(skyHash(i + vec2(0.0, 1.0)), skyHash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        void main() {
          vec3 dir = normalize(vWorldDir);
          float h = clamp(dir.y, -0.3, 1.0);
          vec3 sunDir = normalize(uSunDir);
          float sunDot = max(dot(dir, sunDir), 0.0);

          vec3 sky;
          if (h >= 0.0) {
            float midMix = smoothstep(0.0, 0.15, h);
            float topMix = smoothstep(0.08, 0.48, h);
            sky = mix(uHorizonColor, uMidSkyColor, midMix);
            sky = mix(sky, uZenithColor, topMix);

            // Delicate painted high-altitude cirrus wisps sweeping gently across the azure sky
            vec2 cirrusUv = dir.xz / (h + 0.24) * 1.45;
            float c1 = skyNoise(cirrusUv * vec2(1.2, 2.8));
            float c2 = skyNoise(cirrusUv * vec2(2.6, 5.4) + vec2(c1 * 1.2, 3.1));
            float cirrus = smoothstep(0.62, 0.88, c1 * 0.58 + c2 * 0.42)
              * smoothstep(0.08, 0.28, h) * (1.0 - smoothstep(0.55, 0.92, h));
            vec3 cirrusCol = mix(vec3(0.95, 0.97, 1.02), uSunColor * 1.15, pow(sunDot, 2.0) * 0.45);
            sky = mix(sky, cirrusCol, cirrus * 0.22);
          } else {
            sky = mix(uHorizonColor, uGroundHazeColor, smoothstep(0.0, -0.25, h));
          }

          // Rayleigh + Mie golden solar aureole & crisp sun disc
          float mieWide = pow(sunDot, 2.8) * 0.18;
          float broadGlow = pow(sunDot, 6.0) * 0.28;
          float tightHalo = pow(sunDot, 32.0) * 0.50;
          float sunDisc = smoothstep(0.9968, 0.9994, sunDot) * 1.65;
          sky += uSunColor * (mieWide + broadGlow + tightHalo + sunDisc);

          // Warm sunlit atmospheric mist hugging the horizon line
          float horizonBand = exp(-abs(h) * 14.5) * (0.24 + 0.22 * pow(sunDot, 2.0));
          vec3 warmMist = mix(vec3(0.92, 0.96, 1.0), vec3(1.06, 0.97, 0.84), pow(sunDot, 1.5) * 0.65);
          sky += warmMist * horizonBand;

          if (uApplyOutput > 0.5) {
            sky = sky / (sky + vec3(0.85));
            sky = pow(max(sky, vec3(0.0)), vec3(1.0 / 2.2));
          }
          gl_FragColor = vec4(sky, 1.0);
        }
      `,
    });

    this.skyDome = new THREE.Mesh(skyGeo, skyMat);
    this.skyDome.frustumCulled = false;
    this.skyDome.renderOrder = -10;
    scene.add(this.skyDome);

    // Custom sunlit stylized cumulus cloud shader:
    // Catches warm golden-cream top sunlight across upper & left-facing facets,
    // soft warm-peach midtones, and clean sky-periwinkle blue undersides + silver sun rim!
    this.cloudUniforms = {
      uSunDir: { value: sunDirection.clone().normalize() },
      uSunTopColor: { value: new THREE.Color('#fff9e2').convertSRGBToLinear() },
      uMidCreamColor: { value: new THREE.Color('#f4e8dc').convertSRGBToLinear() },
      uShadowBlueColor: { value: new THREE.Color('#95b7dd').convertSRGBToLinear() },
      uApplyOutput: { value: 0 },
    };

    this.cloudMaterial = new THREE.ShaderMaterial({
      uniforms: this.cloudUniforms,
      fog: false,
      toneMapped: false,
      vertexShader: /* glsl */ `
        attribute float aCloudHeight;
        varying vec3 vWorldNormal;
        varying vec3 vWorldPos;
        varying float vCloudH;

        void main() {
          vCloudH = aCloudHeight;
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;

        uniform vec3 uSunDir;
        uniform vec3 uSunTopColor;
        uniform vec3 uMidCreamColor;
        uniform vec3 uShadowBlueColor;
        uniform float uApplyOutput;

        varying vec3 vWorldNormal;
        varying vec3 vWorldPos;
        varying float vCloudH;

        void main() {
          vec3 N = normalize(vWorldNormal);
          // Warm key light slightly biased upward & left so every cloud top blazes warm sunlit cream!
          vec3 L = normalize(vec3(uSunDir.x * 0.9, max(uSunDir.y, 0.56), uSunDir.z * 0.5 + 0.25));
          vec3 V = normalize(cameraPosition - vWorldPos);

          // Crisp directional facet illumination + vertical top-dome sunlight exposure
          float sunFace = dot(N, L) * 0.5 + 0.5;
          float topCap = smoothstep(-0.35, 0.72, N.y);
          float heightLift = smoothstep(0.0, 1.0, vCloudH);

          // Combined painterly sunlit energy: 0 = cool blue shaded base, 1 = luminous golden-cream top
          float lit = clamp(sunFace * 0.52 + topCap * 0.34 + heightLift * 0.28 - 0.12, 0.0, 1.0);

          vec3 col;
          if (lit > 0.48) {
            col = mix(uMidCreamColor, uSunTopColor, smoothstep(0.48, 0.96, lit));
          } else {
            col = mix(uShadowBlueColor, uMidCreamColor, smoothstep(0.06, 0.48, lit));
          }

          // Extra warm golden top-sunlight catch + silver-lining forward scatter + soft meadow underside bounce!
          float goldenCatch = pow(max(dot(N, L), 0.0), 2.2) * smoothstep(0.25, 0.9, vCloudH) * smoothstep(0.05, 0.85, N.y);
          float silverRim = pow(max(dot(-V, L), 0.0), 4.0) * (1.0 - abs(dot(N, V))) * smoothstep(0.2, 0.9, vCloudH);
          float meadowBounce = clamp(-N.y * 0.75 + 0.15, 0.0, 1.0) * (1.0 - vCloudH * 0.72);
          col += vec3(0.35, 0.27, 0.12) * goldenCatch;
          col += vec3(0.34, 0.29, 0.18) * silverRim * 0.6;
          col += vec3(0.032, 0.058, 0.022) * meadowBounce;

          // Delicate forward-scattered silver-gold cloud rim facing the upper-left sun
          float rim = pow(1.0 - max(dot(N, V), 0.0), 2.6) * max(dot(V, -L) * 0.5 + 0.5, 0.0);
          col += vec3(0.18, 0.16, 0.10) * rim * heightLift;

          // Subtle airy distant sky blend for very far horizon clouds
          float dist = length(cameraPosition - vWorldPos);
          float farFade = smoothstep(235.0, 360.0, dist) * 0.22;
          col = mix(col, vec3(0.70, 0.86, 0.96), farFade);

          if (uApplyOutput > 0.5) {
            col = col / (col + vec3(0.85));
            col = pow(max(col, vec3(0.0)), vec3(1.0 / 2.2));
          }
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });

    this.cloudGroup.name = 'StylizedClouds';
    this.populateClouds(seed);
    scene.add(this.cloudGroup);
  }

  setPostEnabled(postEnabled: boolean): void {
    this.skyUniforms.uApplyOutput.value = postEnabled ? 0 : 1;
    this.cloudUniforms.uApplyOutput.value = postEnabled ? 0 : 1;
  }

  private buildTieredCumulusCluster(
    style: 'tower' | 'bank' | 'puff' | 'wisp',
    scale: number,
    rng: () => number,
  ): THREE.BufferGeometry {
    const parts: THREE.BufferGeometry[] = [];
    const puffList: Array<[number, number, number, number, number, number]> = [];

    if (style === 'tower') {
      puffList.push(
        [-22, 0.2, 0, 10.5, 4.0, 6.0],
        [-11, 1.3, 1.5, 11.5, 5.6, 6.8],
        [0, 1.8, 0, 12.6, 6.4, 7.2],
        [12, 1.1, -1.0, 11.2, 5.2, 6.4],
        [23, 0.0, 0.5, 9.2, 3.6, 5.4],
        [-6, 7.6, 0.8, 8.8, 7.6, 6.2],
        [3.5, 10.0, -0.5, 10.2, 9.2, 6.8],
        [11.5, 5.8, 1.2, 7.4, 6.0, 5.6],
        [-15.5, 4.8, -0.8, 6.6, 4.8, 5.0],
        [-33, -0.8, 0, 8.6, 1.5, 3.2],
        [33, -0.6, 0, 8.2, 1.5, 3.0],
      );
    } else if (style === 'bank') {
      puffList.push(
        [-20, 0.0, 0, 10.5, 3.8, 5.5],
        [-8, 1.4, 1.0, 11.8, 5.4, 6.2],
        [5, 2.2, -0.5, 12.4, 6.4, 6.5],
        [18, 0.8, 0.8, 10.5, 4.8, 5.8],
        [-1, 7.0, 0.4, 8.6, 6.4, 5.6],
        [10, 5.6, -0.8, 7.4, 5.4, 5.0],
        [-31, -0.7, 0, 8.8, 1.4, 2.8],
        [29, -0.5, 0, 8.2, 1.4, 2.8],
      );
    } else if (style === 'puff') {
      // Charming sculpted floating cumulus tuft (like the mid-sky & horizon floating clouds in the image!)
      puffList.push(
        [-10, 0.0, 0, 7.2, 2.8, 4.4],
        [0, 1.8, 0.4, 8.6, 5.2, 5.0],
        [9.5, 0.4, -0.3, 6.8, 3.0, 4.2],
        [-2.5, 4.8, 0.2, 5.2, 4.2, 4.0],
        [-17, -0.5, 0, 5.5, 1.2, 2.4],
        [16.5, -0.4, 0, 5.4, 1.2, 2.4],
      );
    } else {
      // Sleek elongated sunlit sky wisp
      puffList.push(
        [-16, 0.0, 0, 9.8, 1.9, 3.8],
        [-4, 1.1, 0.5, 8.8, 3.0, 4.0],
        [6, 1.4, -0.4, 8.2, 3.2, 3.8],
        [17, 0.1, 0.2, 9.2, 1.8, 3.6],
      );
    }

    // Track min/max Y across this cluster so aCloudHeight normalizes 0 (flat shadow base) -> 1 (sunlit top peak)
    let minY = Infinity;
    let maxY = -Infinity;

    for (const [px, py, pz, rx, ry, rz] of puffList) {
      const raw = new THREE.IcosahedronGeometry(1, 1);
      const geo = raw.toNonIndexed();
      raw.dispose();

      const pos = geo.getAttribute('position');
      const rotY = rng() * Math.PI * 2;
      const cosR = Math.cos(rotY);
      const sinR = Math.sin(rotY);

      for (let v = 0; v < pos.count; v += 1) {
        const ox = pos.getX(v);
        let oy = pos.getY(v);
        const oz = pos.getZ(v);
        const vx = ox * cosR - oz * sinR;
        const vz = ox * sinR + oz * cosR;
        oy = oy < 0 ? oy * 0.34 : oy * 1.14;
        const fy = (py + oy * ry) * scale;
        pos.setXYZ(v, (px + vx * rx) * scale, fy, (pz + vz * rz) * scale);
        if (fy < minY) minY = fy;
        if (fy > maxY) maxY = fy;
      }

      geo.computeVertexNormals(); // Crisp faceted flat-shaded per-triangle normals!
      parts.push(geo);
    }

    const merged = mergeGeometries(parts, false);
    for (const p of parts) p.dispose();
    if (!merged) throw new Error('Failed to merge cumulus cloud cluster');

    // Compute normalized per-triangle vertical height attribute for clean top-sunlight shading
    const mPos = merged.getAttribute('position');
    const heights = new Float32Array(mPos.count);
    const spanY = Math.max(0.1, maxY - minY);
    for (let i = 0; i < mPos.count; i += 3) {
      const avgY = (mPos.getY(i) + mPos.getY(i + 1) + mPos.getY(i + 2)) / 3;
      const hNorm = THREE.MathUtils.clamp((avgY - minY) / spanY, 0, 1);
      heights[i] = hNorm;
      heights[i + 1] = hNorm;
      heights[i + 2] = hNorm;
    }
    merged.setAttribute('aCloudHeight', new THREE.BufferAttribute(heights, 1));
    this.disposableGeos.push(merged);
    return merged;
  }

  private populateClouds(seed: number): void {
    const rng = createSeededRandom(seed + 77);

    // Rich 24-cloud layered pastoral sky directly echoing paper-plane-concept.png:
    // - Grand sunlit cumulus monuments upper-left-center & far-right
    // - Floating sculpted cumulus puffs scattered naturally across mid-sky & upper-right
    // - Picturesque chain of sunlit low-horizon cloud puffs drifting above the distant blue mountains
    const specs: Array<{
      x: number;
      y: number;
      z: number;
      scale: number;
      style: 'tower' | 'bank' | 'puff' | 'wisp';
      speed: number;
    }> = [
      // === HIGH HERO SKY BAND ===
      { x: -34, y: 41, z: -206, scale: 1.48, style: 'tower', speed: 2.3 },
      { x: -124, y: 36, z: -195, scale: 1.25, style: 'bank', speed: 2.5 },
      { x: 142, y: 41, z: -196, scale: 1.46, style: 'tower', speed: 2.4 },
      { x: 86, y: 66, z: -202, scale: 1.08, style: 'wisp', speed: 2.8 },
      { x: -82, y: 60, z: -208, scale: 0.95, style: 'wisp', speed: 2.7 },
      { x: 18, y: 64, z: -215, scale: 0.85, style: 'puff', speed: 2.6 },

      // === MID-SKY FLOATING PUFFS (mirroring the buoyant scattered clouds around the windmill & sky!) ===
      { x: -78, y: 33, z: -222, scale: 0.78, style: 'puff', speed: 1.9 },
      { x: 32, y: 45, z: -224, scale: 0.74, style: 'puff', speed: 2.0 },
      { x: 64, y: 48, z: -220, scale: 0.86, style: 'puff', speed: 2.1 },
      { x: 96, y: 37, z: -218, scale: 0.82, style: 'puff', speed: 1.95 },
      { x: -160, y: 42, z: -205, scale: 1.05, style: 'bank', speed: 2.2 },
      { x: 195, y: 39, z: -205, scale: 1.1, style: 'bank', speed: 2.2 },

      // === LOW DISTANT HORIZON CLOUD BELT (lining the blue mountain skyline!) ===
      { x: -145, y: 21, z: -255, scale: 0.72, style: 'puff', speed: 1.35 },
      { x: -94, y: 20, z: -260, scale: 0.68, style: 'puff', speed: 1.3 },
      { x: -50, y: 22, z: -262, scale: 0.64, style: 'puff', speed: 1.25 },
      { x: -10, y: 19, z: -265, scale: 0.60, style: 'wisp', speed: 1.2 },
      { x: 24, y: 22, z: -258, scale: 0.68, style: 'puff', speed: 1.3 },
      { x: 62, y: 21, z: -256, scale: 0.65, style: 'wisp', speed: 1.3 },
      { x: 112, y: 22, z: -252, scale: 0.74, style: 'puff', speed: 1.35 },
      { x: 165, y: 23, z: -245, scale: 0.82, style: 'puff', speed: 1.4 },

      // === 360-DEGREE SURROUNDING SKY CLOUDS FOR FREE FLIGHT ===
      { x: -175, y: 48, z: -70, scale: 1.25, style: 'bank', speed: 2.2 },
      { x: 175, y: 48, z: -65, scale: 1.28, style: 'bank', speed: 2.2 },
      { x: -75, y: 54, z: 90, scale: 1.2, style: 'tower', speed: 2.3 },
      { x: 85, y: 52, z: 95, scale: 1.2, style: 'bank', speed: 2.3 },
    ];

    for (const spec of specs) {
      const geo = this.buildTieredCumulusCluster(spec.style, spec.scale, rng);
      const mesh = new THREE.Mesh(geo, this.cloudMaterial);
      mesh.position.set(spec.x, spec.y, spec.z);
      this.cloudGroup.add(mesh);
      this.clouds.push({
        mesh,
        baseX: spec.x,
        baseY: spec.y,
        driftSpeed: spec.speed * (0.9 + rng() * 0.2),
        bobPhase: rng() * Math.PI * 2,
        bobAmp: 0.35 + rng() * 0.35,
        wrapSpan: 440,
      });
    }
  }

  update(cameraPosition: THREE.Vector3, elapsedSeconds: number, sunDirection: THREE.Vector3): void {
    this.skyDome.position.copy(cameraPosition);
    this.skyUniforms.uSunDir.value.copy(sunDirection).normalize();
    this.cloudUniforms.uSunDir.value.copy(sunDirection).normalize();

    // Smooth continuous cloud drift across the countryside sky + gentle buoyant vertical float!
    for (const cloud of this.clouds) {
      const shifted = cloud.baseX + elapsedSeconds * cloud.driftSpeed;
      const half = cloud.wrapSpan * 0.5;
      cloud.mesh.position.x =
        ((((shifted + half) % cloud.wrapSpan) + cloud.wrapSpan) % cloud.wrapSpan) - half;
      cloud.mesh.position.y =
        cloud.baseY + Math.sin(elapsedSeconds * 0.45 + cloud.bobPhase) * cloud.bobAmp;
    }
  }

  dispose(): void {
    this.skyDome.geometry.dispose();
    (this.skyDome.material as THREE.Material).dispose();
    this.cloudMaterial.dispose();
    for (const g of this.disposableGeos) g.dispose();
  }
}
