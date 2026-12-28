import * as THREE from 'three';
import {
  WATER_LEVEL,
  fbm2D,
  sampleField,
  sampleTerrainHeight,
  sampleTerrainNormal,
} from './WorldFields';

/**
 * Velvety SMOOTH-SHADED pastoral English countryside terrain + panoramic layered blue-slate mountain horizon.
 *
 * Key craft match to paper-plane-concept.png:
 * - Uses indexed smooth-shaded geometry with analytic normals (ZERO harsh zigzag polygon seams on meadows or riverbanks!)
 * - Injects a lightweight world-space painterly meadow grass-blade & golden wheat-furrow micro-grain shader
 *   via `onBeforeCompile` so the sunlit grass feels soft, velvety, and directional under the gliding paper plane!
 */
export class TerrainSystem {
  readonly group = new THREE.Group();
  readonly terrainMesh: THREE.Mesh;
  readonly mountainRing: THREE.Group;
  readonly terrainMaterial: THREE.MeshStandardMaterial;
  readonly terrainUniforms = {
    uTime: { value: 0 },
  };
  private readonly biomeDebugMaterial: THREE.MeshBasicMaterial;
  private readonly normalDebugMaterial: THREE.MeshNormalMaterial;

  constructor() {
    this.group.name = 'CountrysideTerrain';

    const terrainGeo = this.buildSmoothValleyGeometry();
    this.terrainMaterial = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.90,
      metalness: 0.0,
      flatShading: false, // Smooth velvety rolling English hills — zero polygon seams!
      envMapIntensity: 0.32,
    });

    // Inject world-space lush meadow grass micro-grain, rolling sunlit pasture waves &
    // slow-drifting AAA cumulus cloud shadows across the English countryside hills!
    this.terrainMaterial.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.terrainUniforms.uTime;
      shader.vertexShader =
        'varying vec3 vTerrainWorldPos;\n' +
        shader.vertexShader.replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
           vTerrainWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
        );

      shader.fragmentShader =
        `uniform float uTime;
         varying vec3 vTerrainWorldPos;
         float tHash21(vec2 p) {
           p = fract(p * vec2(127.1, 311.7));
           p += dot(p, p + 34.23);
           return fract(p.x * p.y);
         }
         float tNoise(vec2 p) {
           vec2 i = floor(p);
           vec2 f = fract(p);
           vec2 u = f * f * (3.0 - 2.0 * f);
           return mix(
             mix(tHash21(i), tHash21(i + vec2(1.0, 0.0)), u.x),
             mix(tHash21(i + vec2(0.0, 1.0)), tHash21(i + vec2(1.0, 1.0)), u.x),
             u.y
           );
         }\n` +
        shader.fragmentShader.replace(
          '#include <color_fragment>',
          `#include <color_fragment>
           vec2 wp = vTerrainWorldPos.xz;
           float camDist = length(cameraPosition - vTerrainWorldPos);
           float detailFade = 1.0 - smoothstep(18.0, 105.0, camDist);

           // Directional velvety grass-blade grain & organic meadow clumping
           float bladeFine = tNoise(vec2(wp.x * 4.4, wp.y * 1.55)) * 0.55 + tNoise(vec2(wp.x * 11.5, wp.y * 4.1)) * 0.45;
           float pastureWave = sin(wp.x * 0.32 - wp.y * 0.15 + tNoise(wp * 0.08) * 2.2) * 0.5 + 0.5;
           float clumpVar = tNoise(wp * 0.24);

           // Slow-drifting AAA cumulus cloud shadows sweeping gracefully across distant & midground hills!
           vec2 cloudP = wp * 0.0155 + vec2(-uTime * 0.028, uTime * 0.008);
           float cShadowRaw = tNoise(cloudP) * 0.65 + tNoise(cloudP * 2.15 + vec2(4.2, 1.7)) * 0.35;
           float cloudShadow = smoothstep(0.56, 0.80, cShadowRaw);
           // Keep foreground launch meadow bright while dapple-shading rolling hills & far fields
           float shadowZone = smoothstep(6.0, -34.0, wp.y) * 0.85 + 0.15;
           vec3 coolCloudTint = mix(vec3(1.0), vec3(0.76, 0.84, 0.94), cloudShadow * 0.34 * shadowZone);

           float grassMod = 0.91 + pastureWave * 0.12 + (clumpVar - 0.5) * 0.11 + (bladeFine - 0.5) * 0.18 * detailFade;
           diffuseColor.rgb *= grassMod * coolCloudTint;`,
        );
    };
    this.terrainMaterial.customProgramCacheKey = () => 'velvet-pastoral-meadow-aaa-v2';

    this.biomeDebugMaterial = new THREE.MeshBasicMaterial({
      vertexColors: true,
    });
    this.normalDebugMaterial = new THREE.MeshNormalMaterial({
      flatShading: false,
    });

    this.terrainMesh = new THREE.Mesh(terrainGeo, this.terrainMaterial);
    this.terrainMesh.name = 'ValleyGround';
    this.terrainMesh.receiveShadow = true;
    this.terrainMesh.castShadow = false;
    this.group.add(this.terrainMesh);

    this.mountainRing = this.buildDistantMountainRanges();
    this.group.add(this.mountainRing);
  }

  private buildSmoothValleyGeometry(): THREE.BufferGeometry {
    const width = 440;
    const depth = 280;
    const segX = 126;
    const segZ = 94;

    // Keep indexed for ultra-smooth shading & minimal vertex/triangle budget!
    const geo = new THREE.PlaneGeometry(width, depth, segX, segZ);
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, 0, -72);

    const pos = geo.getAttribute('position');
    const normAttr = geo.getAttribute('normal');
    const colors = new Float32Array(pos.count * 3);

    // Rich sunlit pastoral palette matched directly to paper-plane-concept.png
    const meadowSunlit = new THREE.Color('#77b626');
    const meadowRich = new THREE.Color('#4f8f1c');
    const meadowDeep = new THREE.Color('#306615');
    const meadowWarm = new THREE.Color('#92c934');
    const bankEarth = new THREE.Color('#5a6e2d');
    const riverBed = new THREE.Color('#19586c');
    const wheatGold = new THREE.Color('#e0a324');
    const wheatWarm = new THREE.Color('#f2c33d');
    const wheatShadow = new THREE.Color('#bc8016');
    const rockSoil = new THREE.Color('#848c60');
    const villageLawn = new THREE.Color('#76b428');
    const farPasture = new THREE.Color('#529444');
    const tmp = new THREE.Color();
    const nVec = new THREE.Vector3();

    for (let i = 0; i < pos.count; i += 1) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = sampleTerrainHeight(x, z);
      pos.setY(i, y);

      // Exact analytic smooth terrain normal!
      sampleTerrainNormal(x, z, nVec);
      normAttr.setXYZ(i, nVec.x, nVec.y, nVec.z);

      const field = sampleField(x, z);
      const slope = 1 - nVec.y;
      const macroVar = fbm2D(x * 0.04 + 3.1, z * 0.04 + 1.7);
      const stripeWave = Math.sin(x * 0.22 - z * 0.12) * 0.5 + 0.5;

      tmp.copy(meadowRich).lerp(meadowSunlit, THREE.MathUtils.clamp(macroVar * 1.15, 0, 1));
      tmp.lerp(meadowWarm, stripeWave * 0.22 * THREE.MathUtils.smoothstep(z, -45, 25));

      if (slope > 0.1) {
        tmp.lerp(meadowDeep, THREE.MathUtils.clamp((slope - 0.1) * 1.35, 0, 0.34));
      }

      if (field.villageWeight > 0.15) {
        tmp.lerp(villageLawn, field.villageWeight * 0.45);
      }

      // Lush warm golden wheat ground under the waving wheat stalks & distant patchwork fields
      if (field.wheatWeight > 0.01) {
        const rowStriation = Math.sin(x * 0.58 + z * 0.32) * 0.5 + 0.5;
        const wCol = wheatGold.clone().lerp(wheatWarm, rowStriation * 0.55);
        wCol.lerp(wheatShadow, (1 - macroVar) * 0.26);
        tmp.lerp(wCol, field.wheatWeight);
      }

      // Subtle mossy-gravel transition right around windmill hill rock crags (while hill stays green!)
      if (field.rockWeight > 0.22) {
        const rMix = THREE.MathUtils.smoothstep(field.rockWeight, 0.24, 0.72);
        tmp.lerp(rockSoil, rMix * 0.55);
      }

      // Smooth mossy-to-teal riverbank transition
      if (y < WATER_LEVEL + 0.42) {
        const wetMix = 1 - THREE.MathUtils.smoothstep(y, WATER_LEVEL - 0.45, WATER_LEVEL + 0.42);
        tmp.lerp(bankEarth, wetMix * 0.52);
      }
      if (y < WATER_LEVEL - 0.15) {
        const deepMix = 1 - THREE.MathUtils.smoothstep(y, WATER_LEVEL - 1.25, WATER_LEVEL - 0.15);
        tmp.lerp(riverBed, deepMix * 0.85);
      }

      if (z < -98) {
        const farT = THREE.MathUtils.smoothstep(z, -98, -190);
        tmp.lerp(farPasture, farT * 0.35 * (1 - field.wheatWeight * 0.62));
      }

      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeBoundingSphere();
    return geo;
  }

  /**
   * Three wide panoramic hazy blue-slate distant mountain ranges wrapping the far horizon cleanly.
   */
  private buildDistantMountainRanges(): THREE.Group {
    const group = new THREE.Group();
    group.name = 'DistantMountains';

    const layers: Array<{
      radius: number;
      baseY: number;
      peakAmp: number;
      freqA: number;
      freqB: number;
      phase: number;
      topColor: string;
      bottomColor: string;
      segments: number;
    }> = [
      {
        radius: 255,
        baseY: 5.5,
        peakAmp: 12.0,
        freqA: 7,
        freqB: 15,
        phase: 0.4,
        topColor: '#5f9cb8',
        bottomColor: '#87bdd6',
        segments: 80,
      },
      {
        radius: 325,
        baseY: 8.5,
        peakAmp: 19.0,
        freqA: 5,
        freqB: 11,
        phase: 1.9,
        topColor: '#75a9d1',
        bottomColor: '#a2cde8',
        segments: 72,
      },
      {
        radius: 400,
        baseY: 11.2,
        peakAmp: 24.5,
        freqA: 4,
        freqB: 9,
        phase: 3.1,
        topColor: '#8ec0e3',
        bottomColor: '#bee2f7',
        segments: 64,
      },
    ];

    for (const layer of layers) {
      const positions: number[] = [];
      const colors: number[] = [];
      const indices: number[] = [];
      const topC = new THREE.Color(layer.topColor);
      const botC = new THREE.Color(layer.bottomColor);

      for (let i = 0; i <= layer.segments; i += 1) {
        const theta = (i / layer.segments) * Math.PI * 2;
        const x = Math.sin(theta) * layer.radius;
        const z = -65 - Math.cos(theta) * layer.radius;

        const centerDip =
          1 - 0.24 * Math.exp(-Math.pow(Math.sin(theta) * 2.4, 2)) * Math.max(0, Math.cos(theta));
        const hProfile =
          (Math.sin(theta * layer.freqA + layer.phase) * 0.52 +
            Math.cos(theta * layer.freqB - layer.phase * 1.3) * 0.32 +
            Math.sin(theta * (layer.freqA + layer.freqB) + 0.7) * 0.16) *
            0.5 +
          0.5;
        const ridgeY = layer.baseY + hProfile * layer.peakAmp * centerDip;

        positions.push(x, ridgeY, z);
        colors.push(topC.r, topC.g, topC.b);

        positions.push(x, -18, z);
        colors.push(botC.r, botC.g, botC.b);
      }

      for (let i = 0; i < layer.segments; i += 1) {
        const a = i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        indices.push(a, c, b, b, c, d);
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      geo.setIndex(indices);
      geo.computeVertexNormals();

      const mat = new THREE.MeshBasicMaterial({
        vertexColors: true,
        side: THREE.DoubleSide,
        fog: false,
      });

      const mesh = new THREE.Mesh(geo, mat);
      mesh.renderOrder = -5;
      group.add(mesh);
    }

    return group;
  }

  update(elapsedSeconds: number): void {
    this.terrainUniforms.uTime.value = elapsedSeconds;
  }

  setDebugMode(mode: 'final' | 'normals' | 'biome'): void {
    if (mode === 'normals') {
      this.terrainMesh.material = this.normalDebugMaterial;
    } else if (mode === 'biome') {
      this.terrainMesh.material = this.biomeDebugMaterial;
    } else {
      this.terrainMesh.material = this.terrainMaterial;
    }
  }

  dispose(): void {
    this.terrainMesh.geometry.dispose();
    this.terrainMaterial.dispose();
    this.biomeDebugMaterial.dispose();
    this.normalDebugMaterial.dispose();
    this.mountainRing.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.isMesh) {
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      }
    });
  }
}
