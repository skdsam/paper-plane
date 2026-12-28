import * as THREE from 'three';
import { createSeededRandom } from '../utils/random';

interface BurstParticle {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Euler;
  spin: THREE.Vector3;
  life: number;
  maxLife: number;
  scale: number;
}

/**
 * AAA Living Countryside Atmosphere & Event-Driven VFX System (threejs-aaa-graphics-builder):
 * 1) Floating golden sunlit meadow pollen & breeze motes drifting around the gliding camera (1 Points draw call).
 * 2) Graceful flock of 9 soaring countryside swallows circling lazily above the valley & lake
 *    with vertex-animated wingbeats (1 InstancedMesh draw call, ~108 triangles total!).
 * 3) Celebratory origami petal/sparkle burst triggered when flying through the Lake House or Start House window!
 */
export class VfxSystem {
  readonly group = new THREE.Group();

  private readonly motePoints: THREE.Points;
  private readonly moteUniforms: {
    uTime: { value: number };
    uCameraPos: { value: THREE.Vector3 };
    uBoost: { value: number };
    uPixelRatio: { value: number };
  };

  private readonly birdMesh: THREE.InstancedMesh;
  private readonly birdUniforms: { uTime: { value: number } };
  private readonly birdSpecs: Array<{
    centerX: number;
    centerZ: number;
    radiusX: number;
    radiusZ: number;
    altitude: number;
    speed: number;
    phase: number;
    scale: number;
  }> = [];

  private readonly burstMesh: THREE.InstancedMesh;
  private readonly burstParticles: BurstParticle[] = [];
  private readonly dummy = new THREE.Object3D();
  private readonly disposables: Array<{ dispose: () => void }> = [];

  constructor(seed = 42) {
    this.group.name = 'CountrysideVfx';
    const rng = createSeededRandom(seed + 919);

    // === 1. Sunlit Golden Meadow Pollen Motes ===
    const moteCount = 140;
    const offsets = new Float32Array(moteCount * 3);
    const sizes = new Float32Array(moteCount);
    const phases = new Float32Array(moteCount);

    for (let i = 0; i < moteCount; i += 1) {
      offsets[i * 3] = (rng() - 0.5) * 44;
      offsets[i * 3 + 1] = (rng() - 0.5) * 20;
      offsets[i * 3 + 2] = (rng() - 0.5) * 44;
      sizes[i] = 2.4 + rng() * 3.6;
      phases[i] = rng() * Math.PI * 2;
    }

    const moteGeo = this.track(new THREE.BufferGeometry());
    moteGeo.setAttribute('position', new THREE.BufferAttribute(offsets, 3));
    moteGeo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    moteGeo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

    this.moteUniforms = {
      uTime: { value: 0 },
      uCameraPos: { value: new THREE.Vector3() },
      uBoost: { value: 0 },
      uPixelRatio: { value: 1 },
    };

    const moteMat = this.track(
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: this.moteUniforms,
        vertexShader: /* glsl */ `
          attribute float aSize;
          attribute float aPhase;
          uniform float uTime;
          uniform vec3 uCameraPos;
          uniform float uBoost;
          uniform float uPixelRatio;
          varying float vAlpha;

          void main() {
            vec3 span = vec3(44.0, 20.0, 44.0);
            vec3 drift = vec3(
              sin(uTime * 0.45 + aPhase) * 2.2 + uTime * 0.55,
              sin(uTime * 0.72 + aPhase * 1.7) * 0.9 + uTime * 0.14,
              cos(uTime * 0.38 + aPhase * 1.3) * 1.8
            );
            vec3 rel = mod(position + drift - uCameraPos + span * 0.5, span) - span * 0.5;
            vec3 worldPos = uCameraPos + rel;

            // Keep motes above water and smoothly faded near box edges & extreme camera proximity
            worldPos.y = max(worldPos.y, 1.2);
            float dist = length(worldPos - uCameraPos);
            float nearFade = smoothstep(2.6, 6.2, dist);
            float farFade = 1.0 - smoothstep(14.0, 22.0, dist);
            float twinkle = 0.62 + 0.38 * sin(uTime * 2.4 + aPhase * 3.0);
            vAlpha = nearFade * farFade * twinkle * (0.42 + uBoost * 0.25);

            vec4 mv = viewMatrix * vec4(worldPos, 1.0);
            gl_Position = projectionMatrix * mv;
            gl_PointSize = clamp(aSize * uPixelRatio * (18.0 / max(-mv.z, 1.0)), 1.5, 9.0);
          }
        `,
        fragmentShader: /* glsl */ `
          precision highp float;
          varying float vAlpha;
          void main() {
            float d = length(gl_PointCoord - vec2(0.5));
            if (d > 0.5) discard;
            float glow = pow(1.0 - d * 2.0, 2.2);
            gl_FragColor = vec4(vec3(1.0, 0.94, 0.72), glow * vAlpha);
          }
        `,
      }),
    );

    this.motePoints = new THREE.Points(moteGeo, moteMat);
    this.motePoints.name = 'SunlitMeadowPollen';
    this.motePoints.frustumCulled = false;
    this.group.add(this.motePoints);

    // === 2. Soaring Countryside Swallows ===
    // Ultra-clean 6-triangle origami-styled swallow silhouette with vertex wingbeat shader!
    const birdPos = new Float32Array([
      // Body keel
      0, 0, -0.45, -0.1, 0, 0.25, 0.1, 0, 0.25,
      // Tail fork
      0, 0, 0.2, -0.18, 0.02, 0.52, 0.18, 0.02, 0.52,
      // Left inner & outer wing
      -0.06, 0, -0.15, -0.68, 0.05, 0.02, -0.06, 0, 0.18,
      -0.68, 0.05, 0.02, -1.18, 0.02, 0.18, -0.24, 0.02, 0.16,
      // Right inner & outer wing
      0.06, 0, -0.15, 0.06, 0, 0.18, 0.68, 0.05, 0.02,
      0.68, 0.05, 0.02, 0.24, 0.02, 0.16, 1.18, 0.02, 0.18,
    ]);
    const birdGeo = this.track(new THREE.BufferGeometry());
    birdGeo.setAttribute('position', new THREE.BufferAttribute(birdPos, 3));
    birdGeo.computeVertexNormals();

    this.birdUniforms = { uTime: { value: 0 } };
    const birdMat = this.track(
      new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        uniforms: this.birdUniforms,
        vertexShader: /* glsl */ `
          attribute float aPhase;
          uniform float uTime;
          varying float vWing;
          void main() {
            vec3 p = position;
            float span = abs(p.x);
            // Smooth gliding cycle: gentle rhythmic flaps mixed with brief soaring pauses
            float cycle = sin(uTime * 6.2 + aPhase);
            float glideEnv = smoothstep(-0.35, 0.55, sin(uTime * 0.85 + aPhase * 1.7));
            p.y += span * span * cycle * 0.42 * (0.28 + 0.72 * glideEnv);
            vWing = span;
            gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          precision highp float;
          varying float vWing;
          void main() {
            vec3 bodyCol = vec3(0.95, 0.97, 1.0);
            vec3 tipCol = vec3(0.28, 0.36, 0.48);
            vec3 col = mix(bodyCol, tipCol, smoothstep(0.35, 1.1, vWing));
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      }),
    );

    const birdCount = 9;
    const birdPhases = new Float32Array(birdCount);
    for (let i = 0; i < birdCount; i += 1) {
      birdPhases[i] = rng() * Math.PI * 2;
      const overLake = i >= 5;
      this.birdSpecs.push({
        centerX: overLake ? 4 + (rng() - 0.5) * 18 : -2 + (rng() - 0.5) * 28,
        centerZ: overLake ? -118 + (rng() - 0.5) * 20 : -46 + (rng() - 0.5) * 26,
        radiusX: 16 + rng() * 18,
        radiusZ: 12 + rng() * 14,
        altitude: 19 + rng() * 12,
        speed: (0.14 + rng() * 0.08) * (i % 2 === 0 ? 1 : -1),
        phase: rng() * Math.PI * 2,
        scale: 0.46 + rng() * 0.22,
      });
    }
    birdGeo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(birdPhases, 1));

    this.birdMesh = new THREE.InstancedMesh(birdGeo, birdMat, birdCount);
    this.birdMesh.name = 'CountrysideSwallows';
    this.birdMesh.frustumCulled = false;
    this.group.add(this.birdMesh);

    // === 3. Window Delivery Celebration Origami Confetti Burst ===
    const confettiCount = 36;
    const confettiGeo = this.track(new THREE.OctahedronGeometry(0.18, 0));
    confettiGeo.scale(1.4, 0.24, 1.0);
    const confettiMat = this.track(
      new THREE.MeshStandardMaterial({
        color: '#ffffff',
        emissive: '#ffd56a',
        emissiveIntensity: 0.7,
        roughness: 0.45,
        flatShading: true,
      }),
    );
    this.burstMesh = new THREE.InstancedMesh(confettiGeo, confettiMat, confettiCount);
    this.burstMesh.name = 'DeliveryCelebrationBurst';
    this.burstMesh.visible = false;

    const palette = ['#fffdf5', '#ffd75e', '#f25f84', '#7ce2ff', '#a8e858'].map(
      (hex) => new THREE.Color(hex),
    );
    for (let i = 0; i < confettiCount; i += 1) {
      this.burstParticles.push({
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        rot: new THREE.Euler(),
        spin: new THREE.Vector3(),
        life: 0,
        maxLife: 1,
        scale: 0,
      });
      this.burstMesh.setColorAt(i, palette[i % palette.length]);
    }
    if (this.burstMesh.instanceColor) this.burstMesh.instanceColor.needsUpdate = true;
    this.group.add(this.burstMesh);
  }

  private track<T extends { dispose: () => void }>(item: T): T {
    this.disposables.push(item);
    return item;
  }

  triggerDeliveryBurst(origin: THREE.Vector3): void {
    const rng = createSeededRandom(Math.floor(origin.x * 13 + origin.z * 29) + 77);
    for (const p of this.burstParticles) {
      const ang = rng() * Math.PI * 2;
      const spd = 2.6 + rng() * 5.2;
      p.pos.copy(origin);
      p.vel.set(Math.cos(ang) * spd, 1.8 + rng() * 4.4, Math.sin(ang) * spd);
      p.rot.set(rng() * 6, rng() * 6, rng() * 6);
      p.spin.set((rng() - 0.5) * 9, (rng() - 0.5) * 9, (rng() - 0.5) * 9);
      p.life = 0.001;
      p.maxLife = 1.1 + rng() * 0.7;
      p.scale = 0.75 + rng() * 0.7;
    }
    this.burstMesh.visible = true;
  }

  update(
    delta: number,
    elapsedSeconds: number,
    cameraPosition: THREE.Vector3,
    pixelRatio: number,
    boostRatio: number,
  ): void {
    this.moteUniforms.uTime.value = elapsedSeconds;
    this.moteUniforms.uCameraPos.value.copy(cameraPosition);
    this.moteUniforms.uPixelRatio.value = pixelRatio;
    this.moteUniforms.uBoost.value = boostRatio;

    // Update soaring swallows
    this.birdUniforms.uTime.value = elapsedSeconds;
    for (let i = 0; i < this.birdSpecs.length; i += 1) {
      const b = this.birdSpecs[i];
      const ang = elapsedSeconds * b.speed + b.phase;
      const x = b.centerX + Math.cos(ang) * b.radiusX;
      const z = b.centerZ + Math.sin(ang) * b.radiusZ;
      const dx = -Math.sin(ang) * b.radiusX * b.speed;
      const dz = Math.cos(ang) * b.radiusZ * b.speed;
      const y = b.altitude + Math.sin(elapsedSeconds * 0.7 + b.phase) * 1.15;

      this.dummy.position.set(x, y, z);
      this.dummy.rotation.set(0, Math.atan2(-dx, -dz), b.speed > 0 ? 0.22 : -0.22);
      this.dummy.scale.setScalar(b.scale);
      this.dummy.updateMatrix();
      this.birdMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.birdMesh.instanceMatrix.needsUpdate = true;

    // Update active delivery burst
    if (this.burstMesh.visible) {
      let anyAlive = false;
      for (let i = 0; i < this.burstParticles.length; i += 1) {
        const p = this.burstParticles[i];
        if (p.life > 0 && p.life < p.maxLife) {
          anyAlive = true;
          p.life += delta;
          p.vel.y -= 4.8 * delta;
          p.vel.multiplyScalar(1 - Math.min(0.6, delta * 1.4));
          p.pos.addScaledVector(p.vel, delta);
          p.rot.x += p.spin.x * delta;
          p.rot.y += p.spin.y * delta;
          p.rot.z += p.spin.z * delta;
          const fade = 1 - THREE.MathUtils.smoothstep(p.life / p.maxLife, 0.55, 1.0);
          this.dummy.position.copy(p.pos);
          this.dummy.rotation.copy(p.rot);
          this.dummy.scale.setScalar(p.scale * fade);
        } else {
          this.dummy.scale.setScalar(0);
        }
        this.dummy.updateMatrix();
        this.burstMesh.setMatrixAt(i, this.dummy.matrix);
      }
      this.burstMesh.instanceMatrix.needsUpdate = true;
      if (!anyAlive) this.burstMesh.visible = false;
    }
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
  }
}
