import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

/**
 * Pastoral sunlight grading & optical foreground-corner depth-of-field bokeh pass:
 * - Preserves razor-sharp clarity across the hero paper plane, cottages, sheep, bridge, river, wheat & windmill.
 * - Gently softens ONLY the extreme close bottom-left / bottom-right launch-grove foliage corners,
 *   replicating the natural shallow-focus foreground depth framing of paper-plane-concept.png!
 * - Adds subtle warm golden sunlight veil peeking behind the top-left overhanging tree branch.
 */
const PastoralGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uResolution: { value: new THREE.Vector2(1280, 720) },
    uSaturation: { value: 1.09 },
    uContrast: { value: 1.03 },
    uWarmth: { value: 0.036 },
    uVignette: { value: 0.11 },
    uSunGlowStrength: { value: 0.24 },
    uCornerDofStrength: { value: 1.0 },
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
    varying vec2 vUv;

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

      // Clean warm daylight contrast & color harmony
      col = max(col, vec3(0.0));
      col = mix(vec3(0.32), col, uContrast);
      col = max(col, vec3(0.0));

      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(luma), col, uSaturation);

      // Subtle warm golden lift in sunlit highlights while keeping sky blues crystal pure
      float hiMask = smoothstep(0.25, 1.15, luma);
      col.r *= 1.0 + uWarmth * hiMask;
      col.g *= 1.0 + uWarmth * 0.55 * hiMask;
      col.b *= 1.0 - uWarmth * 0.10 * hiMask;

      // Golden morning sun-bloom peeking warmly through the top-left overhanging tree branch
      float sunCorner = 1.0 - smoothstep(0.0, 0.36, length((vUv - vec2(0.03, 0.96)) * vec2(1.15, 1.35)));
      col += vec3(1.0, 0.84, 0.44) * sunCorner * sunCorner * uSunGlowStrength;

      // Whisper-soft optical edge framing
      float dist = distance(vUv, vec2(0.5));
      float vig = mix(1.0, smoothstep(0.90, 0.36, dist), uVignette);
      col *= vig;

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
 *   double-tone-maps the sky, river, or wheat!
 * - High-threshold selective UnrealBloomPass (1.42) softly blooms genuine HDR river sparkles & top-left sun glow
 *   while keeping crisp white paper wings and clouds halo-free!
 */
export class RenderPipeline {
  postEnabled = true;
  readonly lastFrameStats: FrameRenderStats = { calls: 0, triangles: 0 };

  private readonly composer: EffectComposer;
  private readonly bloomPass: UnrealBloomPass;
  private readonly gradePass: ShaderPass;
  private readonly renderTarget: THREE.WebGLRenderTarget;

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

    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.18, 0.32, 1.42);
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
