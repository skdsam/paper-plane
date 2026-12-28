import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

/**
 * AAA Filmic Pastoral Finishing Shader (threejs-aaa-graphics-builder + threejs-exposure-color-grading):
 * - Cinematic warm-highlight / cool-shadow split-tone grading (luminous honey sunlight + rich cerulean shadow depth)
 * - Dynamic screen-space solar atmospheric veil tracking the real sun position (plus warm upper-left morning framing)
 * - Optical foreground-corner depth-of-field bokeh (active cleanly in Reference Shot mode)
 * - Subtle airspeed clarity lift during boost & imperceptible filmic anti-banding dither on smooth azure sky gradients
 */
const PastoralGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uResolution: { value: new THREE.Vector2(1280, 720) },
    uSaturation: { value: 1.11 },
    uContrast: { value: 1.045 },
    uWarmth: { value: 0.044 },
    uVignette: { value: 0.12 },
    uSunGlowStrength: { value: 0.22 },
    uCornerDofStrength: { value: 1.0 },
    uSunScreenPos: { value: new THREE.Vector2(0.06, 0.94) },
    uSunVisibility: { value: 1.0 },
    uSpeedBoost: { value: 0.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    precision highp float;
    uniform sampler2D tDiffuse;
    uniform vec2 uResolution;
    uniform float uSaturation;
    uniform float uContrast;
    uniform float uWarmth;
    uniform float uVignette;
    uniform float uSunGlowStrength;
    uniform float uCornerDofStrength;
    uniform vec2 uSunScreenPos;
    uniform float uSunVisibility;
    uniform float uSpeedBoost;
    varying vec2 vUv;

    float ditherHash(vec2 p) {
      return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
    }

    void main() {
      // Soft photographic lens bokeh restricted ONLY to extreme lower-left & lower-right foreground foliage corners
      float bl = 1.0 - smoothstep(0.08, 0.30, length((vUv - vec2(0.02, 0.08)) * vec2(1.15, 0.72)));
      float br = 1.0 - smoothstep(0.07, 0.26, length((vUv - vec2(0.98, 0.08)) * vec2(1.22, 0.74)));
      float dofMask = clamp(max(bl, br), 0.0, 1.0) * uCornerDofStrength;

      vec4 texel = texture2D(tDiffuse, vUv);
      vec3 col = texel.rgb;

      if (dofMask > 0.01) {
        vec2 px = (1.0 / max(uResolution, vec2(1.0))) * (dofMask * 4.2);
        vec3 acc = col * 0.24;
        acc += texture2D(tDiffuse, vUv + vec2( px.x,  0.0)).rgb * 0.11;
        acc += texture2D(tDiffuse, vUv + vec2(-px.x,  0.0)).rgb * 0.11;
        acc += texture2D(tDiffuse, vUv + vec2( 0.0,  px.y)).rgb * 0.11;
        acc += texture2D(tDiffuse, vUv + vec2( 0.0, -px.y)).rgb * 0.11;
        acc += texture2D(tDiffuse, vUv + vec2( px.x * 0.75,  px.y * 0.75)).rgb * 0.08;
        acc += texture2D(tDiffuse, vUv + vec2(-px.x * 0.75,  px.y * 0.75)).rgb * 0.08;
        acc += texture2D(tDiffuse, vUv + vec2( px.x * 0.75, -px.y * 0.75)).rgb * 0.08;
        acc += texture2D(tDiffuse, vUv + vec2(-px.x * 0.75, -px.y * 0.75)).rgb * 0.08;
        col = mix(col, acc, dofMask * 0.88);
      }

      // Clean warm daylight contrast & subtle filmic split-tone color harmony
      col = max(col, vec3(0.0));
      col = mix(vec3(0.32), col, uContrast);
      col = max(col, vec3(0.0));

      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(luma), col, uSaturation);

      // Filmic split-toning: crisp cool cerulean-indigo depth in shadows, warm golden honey in highlights!
      float shadowMask = 1.0 - smoothstep(0.06, 0.42, luma);
      float hiMask = smoothstep(0.26, 1.18, luma);
      col.r *= 1.0 - shadowMask * 0.032 + uWarmth * hiMask;
      col.g *= 1.0 - shadowMask * 0.008 + uWarmth * 0.58 * hiMask;
      col.b *= 1.0 + shadowMask * 0.055 - uWarmth * 0.10 * hiMask;

      // Dynamic sun-aligned golden atmospheric lens veil (tracks the true sun across outbound & return flights!)
      vec2 aspectVec = vec2(uResolution.x / max(uResolution.y, 1.0), 1.0);
      float sunDist = length((vUv - uSunScreenPos) * aspectVec);
      float sunVeil = exp(-sunDist * 2.4) * uSunVisibility;
      float cornerKiss = (1.0 - smoothstep(0.0, 0.36, length((vUv - vec2(0.03, 0.96)) * vec2(1.15, 1.35))));
      float glowTerm = max(sunVeil * 0.85, cornerKiss * cornerKiss * 0.92 * uCornerDofStrength);
      col += vec3(1.0, 0.86, 0.50) * glowTerm * uSunGlowStrength;

      // Whisper-soft optical edge framing (tightens imperceptibly during high-speed breeze boost)
      float dist = distance(vUv, vec2(0.5));
      float vigAmt = uVignette + uSpeedBoost * 0.055;
      float vig = mix(1.0, smoothstep(0.92, 0.34, dist), vigAmt);
      col *= vig;

      // Ultra-fine filmic dither eliminates 8-bit sky gradient banding cleanly
      col += ditherHash(vUv * uResolution) * (1.2 / 255.0);

      gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(64.0)), 1.0);
    }
  `,
};

export interface FrameRenderStats {
  calls: number;
  triangles: number;
}

/**
 * Single-tone-map HDR finishing pipeline (threejs-image-pipeline, threejs-bloom, threejs-exposure-color-grading):
 * - All custom ShaderMaterials output pure linear HDR radiance (toneMapped: false) so RenderPass never
 *   double-tone-maps the sky, river, or wheat.
 * - High-threshold selective UnrealBloomPass (1.28) softly blooms genuine HDR river sparkles, dock lanterns,
 *   glowing open windows & sun aura while keeping crisp white paper wings halo-free.
 */
export class RenderPipeline {
  postEnabled = true;
  readonly lastFrameStats: FrameRenderStats = { calls: 0, triangles: 0 };

  private readonly composer: EffectComposer;
  private readonly bloomPass: UnrealBloomPass;
  private readonly gradePass: ShaderPass;
  private readonly renderTarget: THREE.WebGLRenderTarget;
  private readonly tmpSunWorld = new THREE.Vector3();
  private readonly tmpCamForward = new THREE.Vector3();

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.PerspectiveCamera,
  ) {
    const width = Math.max(1, renderer.domElement.clientWidth || window.innerWidth);
    const height = Math.max(1, renderer.domElement.clientHeight || window.innerHeight);

    this.renderTarget = new THREE.WebGLRenderTarget(width, height, {
      type: THREE.HalfFloatType,
      samples: 4,
    });

    this.composer = new EffectComposer(renderer, this.renderTarget);
    this.composer.addPass(new RenderPass(scene, camera));

    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.22, 0.42, 1.28);
    this.composer.addPass(this.bloomPass);

    this.gradePass = new ShaderPass(PastoralGradeShader);
    this.gradePass.uniforms.uResolution.value.set(width, height);
    this.composer.addPass(this.gradePass);

    // OutputPass runs ACES Filmic tone mapping + sRGB conversion ONCE
    this.composer.addPass(new OutputPass());
  }

  setBloomStrength(strength: number): void {
    this.bloomPass.enabled = strength > 0;
    this.bloomPass.strength = strength;
  }

  setCornerDofEnabled(enabled: boolean): void {
    this.gradePass.uniforms.uCornerDofStrength.value = enabled ? 1.0 : 0.0;
  }

  /** Projects the directional sun into screen UV so the warm solar veil responds naturally to camera turns. */
  updateLighting(
    camera: THREE.PerspectiveCamera,
    sunDirection: THREE.Vector3,
    speedBoostRatio = 0,
  ): void {
    camera.getWorldDirection(this.tmpCamForward);
    const alignment = this.tmpCamForward.dot(sunDirection);
    const vis = THREE.MathUtils.smoothstep(alignment, -0.15, 0.72);
    this.gradePass.uniforms.uSunVisibility.value = vis;
    this.gradePass.uniforms.uSpeedBoost.value = THREE.MathUtils.clamp(speedBoostRatio, 0, 1);

    if (vis > 0.005) {
      this.tmpSunWorld.copy(camera.position).addScaledVector(sunDirection, 400);
      this.tmpSunWorld.project(camera);
      this.gradePass.uniforms.uSunScreenPos.value.set(
        THREE.MathUtils.clamp(this.tmpSunWorld.x * 0.5 + 0.5, -0.25, 1.25),
        THREE.MathUtils.clamp(this.tmpSunWorld.y * 0.5 + 0.5, -0.25, 1.25),
      );
    }
  }

  setSize(width: number, height: number, dpr: number): void {
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(width, height);
    this.bloomPass.resolution.set(width, height);
    this.gradePass.uniforms.uResolution.value.set(width * dpr, height * dpr);
  }

  render(): void {
    this.renderer.info.autoReset = false;
    this.renderer.info.reset();

    if (this.postEnabled) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    this.lastFrameStats.calls = this.renderer.info.render.calls;
    this.lastFrameStats.triangles = this.renderer.info.render.triangles;
    this.renderer.info.autoReset = true;
  }

  dispose(): void {
    this.renderTarget.dispose();
    this.bloomPass.dispose();
    this.composer.dispose();
  }
}
