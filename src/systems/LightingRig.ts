import * as THREE from 'three';

/**
 * AAA Stylized Pastoral Lighting Rig & Sky-Matched PMREM IBL (threejs-aaa-graphics-builder):
 * - Bakes a true outdoor sunlit sky + golden sun disc + cumulus bounce + emerald meadow hemisphere
 *   into a PMREM cubemap at startup (replacing generic gray indoor RoomEnvironment!), giving windows,
 *   terracotta roofs, stone masonry, timber, and folded paper authentic outdoor sky/sun reflections.
 * - Texel-snapped 2048x2048 golden directional sun casting crisp stable shadows across the valley.
 * - Cool-azure / olive-meadow HemisphereLight + gentle sky-bounce rim fill so shadows stay luminous.
 */
export class LightingRig {
  readonly sunDirection = new THREE.Vector3(-0.72, 0.44, -0.54).normalize();
  readonly sunLight: THREE.DirectionalLight;
  readonly hemiLight: THREE.HemisphereLight;
  readonly rimLight: THREE.DirectionalLight;

  private readonly shadowExtent = 92;
  private readonly shadowMapSize = 2048;
  private readonly shadowDistance = 135;
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;
  private readonly snappedFocus = new THREE.Vector3();

  constructor(scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
    // 1. Luminous azure-sky -> warm olive-meadow ground hemisphere fill
    this.hemiLight = new THREE.HemisphereLight(0xa2dcff, 0x457322, 0.98);
    scene.add(this.hemiLight);

    // 2. Strong warm golden late-morning sun from upper-left
    this.sunLight = new THREE.DirectionalLight(0xfff0c2, 3.25);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(this.shadowMapSize, this.shadowMapSize);
    this.sunLight.shadow.bias = -0.00024;
    this.sunLight.shadow.normalBias = 0.032;

    const cam = this.sunLight.shadow.camera;
    cam.near = 10;
    cam.far = 310;
    cam.left = -this.shadowExtent;
    cam.right = this.shadowExtent;
    cam.top = this.shadowExtent;
    cam.bottom = -this.shadowExtent;
    cam.updateProjectionMatrix();

    scene.add(this.sunLight);
    scene.add(this.sunLight.target);

    // 3. Soft sky-bounce counter light so shaded tree/cottage facets keep crisp cool-luminous color
    this.rimLight = new THREE.DirectionalLight(0xc2e7ff, 0.44);
    this.rimLight.position.set(62, 28, 45);
    scene.add(this.rimLight);

    // 4. Procedural Outdoor Sky-Matched PMREM Environment baked once at startup (zero per-frame cost!)
    this.envRenderTarget = this.bakeOutdoorSkyEnvironment(renderer);
    scene.environment = this.envRenderTarget.texture;
    scene.environmentIntensity = 0.58;

    this.updateShadowFocus(new THREE.Vector3(0, 4, -18));
  }

  private bakeOutdoorSkyEnvironment(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
    const envScene = new THREE.Scene();
    const sunDir = this.sunDirection.clone().normalize();

    const domeGeo = new THREE.SphereGeometry(40, 32, 20);
    const domeMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: {
        uSunDir: { value: sunDir },
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        varying vec3 vDir;
        uniform vec3 uSunDir;
        void main() {
          vec3 d = normalize(vDir);
          float y = d.y;
          vec3 zenith = vec3(0.06, 0.36, 0.84);
          vec3 midSky = vec3(0.22, 0.64, 0.96);
          vec3 horizon = vec3(0.86, 0.95, 1.00);
          vec3 meadow = vec3(0.22, 0.42, 0.08);
          vec3 groundDeep = vec3(0.11, 0.24, 0.06);

          vec3 col;
          if (y >= 0.0) {
            col = mix(horizon, midSky, smoothstep(0.0, 0.22, y));
            col = mix(col, zenith, smoothstep(0.18, 0.72, y));
          } else {
            col = mix(horizon * 0.75, meadow, smoothstep(0.0, -0.22, y));
            col = mix(col, groundDeep, smoothstep(-0.2, -0.85, y));
          }

          // Warm golden solar lobe + crisp HDR specular sun highlight for window glass & tiles
          float sunDot = max(dot(d, normalize(uSunDir)), 0.0);
          col += vec3(1.0, 0.92, 0.72) * pow(sunDot, 5.0) * 0.55;
          col += vec3(5.5, 4.9, 3.6) * smoothstep(0.965, 0.996, sunDot);

          // Soft bright cumulus bounce band near the upper horizon
          float cloudBand = exp(-pow((y - 0.16) / 0.11, 2.0)) * (0.45 + 0.55 * sin(d.x * 5.0 + d.z * 3.0));
          col = mix(col, vec3(1.05, 1.03, 0.98), clamp(cloudBand * 0.35, 0.0, 0.42));

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });

    const dome = new THREE.Mesh(domeGeo, domeMat);
    envScene.add(dome);

    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const rt = pmrem.fromScene(envScene, 0.035);

    domeGeo.dispose();
    domeMat.dispose();
    pmrem.dispose();
    return rt;
  }

  updateShadowFocus(focusPoint: THREE.Vector3): void {
    const texelWorldSize = (this.shadowExtent * 2) / this.shadowMapSize;
    this.snappedFocus.set(
      Math.round(focusPoint.x / texelWorldSize) * texelWorldSize,
      Math.round(focusPoint.y / texelWorldSize) * texelWorldSize,
      Math.round(focusPoint.z / texelWorldSize) * texelWorldSize,
    );

    this.sunLight.target.position.copy(this.snappedFocus);
    this.sunLight.position
      .copy(this.snappedFocus)
      .addScaledVector(this.sunDirection, this.shadowDistance);
    this.sunLight.target.updateMatrixWorld();
  }

  setSunElevationAzimuth(elevationDeg: number, azimuthDeg: number): void {
    const elev = THREE.MathUtils.degToRad(elevationDeg);
    const azim = THREE.MathUtils.degToRad(azimuthDeg);
    this.sunDirection.set(
      Math.cos(elev) * Math.sin(azim),
      Math.sin(elev),
      Math.cos(elev) * Math.cos(azim),
    ).normalize();
    this.updateShadowFocus(this.snappedFocus);
  }

  dispose(): void {
    this.envRenderTarget?.dispose();
    this.envRenderTarget = null;
  }
}
