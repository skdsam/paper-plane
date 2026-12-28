import { playIntro, type LaunchFraming } from './Intro';
import * as THREE from 'three';
import { createMaterialLibrary, type SharedMaterialKit } from '../assets/MaterialLibrary';
import { InputController } from '../core/InputController';
import { Loop } from '../core/Loop';
import { createRenderer, resizeRenderer } from '../core/Renderer';
import { PaperPlane } from '../entities/PaperPlane';
import { CameraRig, type CameraMode } from '../systems/CameraRig';
import { DebugTools, type GraphicsTuning } from '../systems/DebugTools';
import { Hud } from '../systems/Hud';
import { LightingRig } from '../systems/LightingRig';
import { RenderPipeline } from '../systems/RenderPipeline';
import { VfxSystem } from '../systems/VfxSystem';
import {
  hasNoteContent,
  readNoteFromUrl,
  sanitizeNote,
  type FlightLeg,
  type PaperNote,
} from '../utils/messageLink';
import { createSeededRandom } from '../utils/random';
import { DeliveryBeacon } from '../world/DeliveryBeacon';
import { RiverSystem } from '../world/RiverSystem';
import { SkyAndAtmosphere } from '../world/SkyAndAtmosphere';
import { TerrainSystem } from '../world/TerrainSystem';
import { VegetationSystem } from '../world/VegetationSystem';
import { LANDMARK_COORDS, WATER_LEVEL, sampleTerrainHeight } from '../world/WorldFields';
import { DeliveryHouses } from '../world/landmarks/DeliveryHouses';
import { PastoralSheep } from '../world/landmarks/PastoralSheep';
import { createStoneBridge } from '../world/landmarks/StoneBridge';
import { VillageKit } from '../world/landmarks/VillageKit';
import { Windmill } from '../world/landmarks/Windmill';

const VALID_TEST_STATES = new Set([
  'reference-shot',
  'no-post',
  'active-play',
  'windmill-overview',
  'debug-normals',
  'compose-intro',
  'unfold-letter',
  'lake-house-overview',
  'return-start-overview',
  'deliver-lake-window',
  'deliver-start-window',
]);

const OUTWARD_PLUS_Z = new THREE.Vector3(0, 0, 1);
const OUTWARD_MINUS_Z = new THREE.Vector3(0, 0, -1);

/**
 * Main orchestrator for the Paper Plane Countryside prototype.
 * Integrates the full two-way pen-pal loop:
 *   Write on 3D desk paper -> Fold -> Throw out Start House window -> Fly into Lake House window (Delivered!)
 *   -> Share link opens with 3D Reverse-Unfold Cutscene -> Read -> Fresh Paper Reply -> Fold -> Throw out Lake House window
 *   -> Fly back into Start House window (Reply Delivered!) -> Full infinite loop!
 */
export class Game {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(45, 16 / 9, 0.25, 700);
  private readonly input: InputController;
  private readonly materials: SharedMaterialKit;
  private readonly lighting: LightingRig;
  private readonly sky: SkyAndAtmosphere;
  private readonly terrain: TerrainSystem;
  private readonly river: RiverSystem;
  private readonly bridge: THREE.Group;
  private readonly deliveryHouses: DeliveryHouses;
  private readonly deliveryBeacon: DeliveryBeacon;
  private readonly village: VillageKit;
  private readonly windmill: Windmill;
  private readonly sheep: PastoralSheep;
  private readonly vegetation: VegetationSystem;
  private readonly plane: PaperPlane;
  private readonly cameraRig: CameraRig;
  private readonly pipeline: RenderPipeline;
  private readonly vfx: VfxSystem;
  private readonly hud: Hud;
  private readonly debugTools: DebugTools;
  private readonly loop: Loop;

  private readonly tuning: GraphicsTuning = {
    cameraMode: 'reference',
    debugView: 'final',
    postProcessing: true,
    exposure: 1.0,
    bloomStrength: 0.22,
    sunElevation: 26,
    sunAzimuth: -127,
    windStrength: 0.24,
    maxDpr: 2,
  };

  private rng = createSeededRandom(42);
  private frame = 0;
  private elapsed = 0;
  private flying = false;
  private pausedForScreenshot = false;
  private reducedMotion = false;
  private cleanHud = false;
  private activeLeg: FlightLeg = 'outbound';
  private currentNote: PaperNote = { to: '', body: '', from: '', leg: 'outbound' };
  private incomingSharedNote: PaperNote | null = null;
  private noteDelivered = false;
  private intro?: ReturnType<typeof playIntro>;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = createRenderer(canvas);
    this.renderer.toneMappingExposure = this.tuning.exposure;

    const stick = document.querySelector<HTMLElement>('#touch-stick');
    const knob = document.querySelector<HTMLElement>('#touch-knob');
    const boostButton = document.querySelector<HTMLElement>('#dash-button');
    this.input = new InputController(stick, knob, boostButton);

    // 1. Shared material library + lighting rig
    this.materials = createMaterialLibrary();
    this.lighting = new LightingRig(this.scene, this.renderer);
    this.lighting.setSunElevationAzimuth(this.tuning.sunElevation, this.tuning.sunAzimuth);

    // 2. Sky dome, horizon aerial perspective & sculpted low-poly cumulus clouds
    this.sky = new SkyAndAtmosphere(
      this.scene,
      this.lighting.sunDirection,
      this.materials.cloudFaceted,
      42,
    );

    // 3. Valley terrain + far lake basin + distant layered blue-slate mountain ranges
    this.terrain = new TerrainSystem();
    this.scene.add(this.terrain.group);

    // 4. Winding sparkling river opening into the far lake + stone bridge + Lake & Start delivery houses
    this.river = new RiverSystem(this.lighting.sunDirection, this.materials.rockGray, 42);
    this.scene.add(this.river.group);

    this.bridge = createStoneBridge(this.materials);
    this.scene.add(this.bridge);

    this.deliveryHouses = new DeliveryHouses(this.materials);
    this.scene.add(this.deliveryHouses.group);

    this.deliveryBeacon = new DeliveryBeacon();
    this.scene.add(this.deliveryBeacon.group);

    // 5. Cotswold village, church tower, hillside windmill, and grazing sheep flock
    this.village = new VillageKit(this.materials, 42);
    this.scene.add(this.village.group);

    this.windmill = new Windmill(this.materials, 42);
    this.scene.add(this.windmill.group);

    this.sheep = new PastoralSheep(this.materials, 42);
    this.scene.add(this.sheep.group);

    // 6. Instanced trees, hedgerows, dense waving golden wheat, wildflowers & launch grove framing
    this.vegetation = new VegetationSystem(this.materials, this.lighting.sunDirection, 42);
    this.scene.add(this.vegetation.group);

    // 7. Hero folded paper plane, wingtip vortex trails & dynamic ground shadow
    this.plane = new PaperPlane(this.materials);
    this.scene.add(this.plane.group);
    this.scene.add(this.plane.trailGroup);
    this.scene.add(this.plane.contactShadowMesh);

    // 8. Camera rig, living atmosphere VFX & ordered HDR post-processing pipeline
    this.cameraRig = new CameraRig(this.camera, canvas);
    this.vfx = new VfxSystem(42);
    this.scene.add(this.vfx.group);
    this.pipeline = new RenderPipeline(this.renderer, this.scene, this.camera);
    this.pipeline.setBloomStrength(this.tuning.bloomStrength);

    // 9. Minimal pastoral HUD, paper message composer, window delivery modal & graphics debug inspector
    const incoming = readNoteFromUrl();
    if (incoming) {
      this.currentNote = incoming;
      this.incomingSharedNote = incoming;
      this.activeLeg = incoming.leg ?? 'outbound';
      this.noteDelivered = false;
    }

    this.hud = new Hud({
      onStartFlight: (leg) => this.startFlight(leg ?? this.activeLeg),
      onSelectCamera: (mode) => this.selectCameraMode(mode),
      onReset: () => this.resetToReference(),
      onToggleDebug: () => this.debugTools.toggle(),
      onNoteChanged: (note) => this.handleNoteChanged(note, false),
      onPrepareLeg: (leg) => this.prepareLegStaging(leg),
      onPlayUnfoldCutscene: (note) => this.launchUnfoldCutscene(note),
      onOpenLetter: () => this.openUnfoldedLetter(false),
      onCloseLetter: () => {
        // Resumes flight smoothly when modal closes
      },
    });
    this.hud.loadNote(this.currentNote, Boolean(this.incomingSharedNote));
    if (hasNoteContent(this.currentNote)) {
      this.materials.paintPaperMessage(this.currentNote);
    }

    this.syncDeliveryBeaconTarget();
    this.debugTools = new DebugTools(this.tuning, () => this.applyTuning());

    if (this.activeLeg === 'return') {
      this.prepareLegStaging('return');
    }

    this.input.setActions({
      onToggleCameraMode: () => this.cycleCameraMode(),
      onReset: () => this.resetToReference(),
      onToggleDebug: () => this.debugTools.toggle(),
      onTogglePost: () => {
        this.tuning.postProcessing = !this.tuning.postProcessing;
        this.applyTuning();
        this.debugTools.refreshDisplay();
      },
    });

    this.syncViewportSize(true);
    this.lighting.updateShadowFocus(new THREE.Vector3(0, 4, -12));
    this.sky.update(this.camera.position, 0, this.lighting.sunDirection);

    // Expose scene & renderer for console/Playwright verification (threejs-materials-lighting)
    Object.assign(window, { scene: this.scene, renderer: this.renderer, camera: this.camera });

    this.installTestHooks();
    this.publishDiagnostics();

    this.loop = new Loop(
      (delta, elapsed) => this.update(delta, elapsed),
      () => this.render(),
    );
  }

  private getLaunchFramingForLeg(leg: FlightLeg): LaunchFraming {
    if (leg === 'return') {
      const launch = this.deliveryHouses.lakeLaunchPosition.clone();
      return {
        planeStart: launch,
        cameraStart: new THREE.Vector3(launch.x, launch.y + 1.45, launch.z - 4.4),
        cameraLookAt: new THREE.Vector3(0.5, 4.2, -55.0),
        planeYaw: Math.PI,
        planePitch: -0.04,
        planeRoll: 0,
      };
    }
    return {
      planeStart: LANDMARK_COORDS.planeStart.clone(),
      cameraStart: LANDMARK_COORDS.cameraStart.clone(),
      cameraLookAt: LANDMARK_COORDS.cameraLookAt.clone(),
      planeYaw: 0.055,
      planePitch: -0.055,
      planeRoll: 0.14,
    };
  }

  start(): void {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.deliveryHouses.setStartHouseVisible(true);
      this.deliveryHouses.setLakeHouseVisible(true);
      if (this.incomingSharedNote) {
        this.hud.showUnfoldedLetter(this.incomingSharedNote, false);
      }
      this.loop.start();
      return;
    }

    // Both normal starts (write & fold) AND shared links (3D reverse-unfold cutscene -> fresh-paper reply -> fold & throw!)
    // run cleanly through the 3D bedroom studio!
    this.startBedroomSequence(this.incomingSharedNote);
  }

  private startBedroomSequence(incomingToUnfold: PaperNote | null): void {
    this.intro?.cleanup();
    this.loop.stop();
    this.hud.hideUnfoldedLetter();
    this.hud.setIntroVisible(false);

    // Hide exterior Start House only when throwing out the Start House window (outbound);
    // hide Lake House only when throwing out the Lake House window (return).
    this.deliveryHouses.setStartHouseVisible(true);
    this.deliveryHouses.setLakeHouseVisible(true);

    this.intro = playIntro({
      renderer: this.renderer,
      world: this.scene,
      camera: this.camera,
      plane: this.plane,
      launchLeg: this.activeLeg,
      launchFraming: this.getLaunchFramingForLeg(this.activeLeg),
      incomingNote: incomingToUnfold,
      initialNote: incomingToUnfold ? null : this.currentNote,
      onNoteChanged: (note) => this.handleNoteChanged(note, true),
      onStartReply: (replySeed, nextLeg) => {
        this.currentNote = sanitizeNote(replySeed);
        this.prepareLegStaging(nextLeg);
        this.hud.loadNote(this.currentNote, false);
        this.materials.paintPaperMessage(null);
        return this.getLaunchFramingForLeg(nextLeg);
      },
      onBeginOutdoorThrow: (leg) => {
        // Prevent Z-fighting between the interior bedroom throw room and the exterior house facade
        this.deliveryHouses.setStartHouseVisible(leg !== 'outbound');
        this.deliveryHouses.setLakeHouseVisible(leg !== 'return');
      },
      resize: () => this.syncViewportSize(),
      renderWorld: (elapsed, bloom) => {
        this.pipeline.setBloomStrength(this.tuning.bloomStrength * bloom);
        this.elapsed = elapsed;
        this.updateLandscape();
        this.render();
      },
      done: () => {
        this.deliveryHouses.setStartHouseVisible(true);
        this.deliveryHouses.setLakeHouseVisible(true);
        this.pipeline.setBloomStrength(this.tuning.bloomStrength);
        this.cameraRig.snapToReference();
        this.intro = undefined;
        this.loop.start();
      },
    });
  }

  private launchUnfoldCutscene(note: PaperNote): void {
    const clean = sanitizeNote(note);
    this.currentNote = clean;
    this.activeLeg = clean.leg ?? 'outbound';
    this.materials.paintPaperMessage(hasNoteContent(clean) ? clean : null);
    this.startBedroomSequence(clean);
  }

  private syncDeliveryBeaconTarget(): void {
    if (this.activeLeg === 'return') {
      this.deliveryBeacon.setTarget(
        this.deliveryHouses.startWindowTarget,
        OUTWARD_MINUS_Z,
        true,
      );
    } else {
      this.deliveryBeacon.setTarget(
        this.deliveryHouses.lakeWindowTarget,
        OUTWARD_PLUS_Z,
        false,
      );
    }
  }

  private getReturnIdlePose() {
    return {
      position: this.deliveryHouses.lakeLaunchPosition.clone(),
      yaw: Math.PI,
      pitch: -0.04,
      roll: 0,
    };
  }

  /**
   * Positions the plane & scenic idle camera cleanly for either:
   * - 'outbound': perched outside Start House facing -Z down the valley toward the Lake House
   * - 'return': perched right outside the Lake House open window facing +Z across the lake toward the Start House
   */
  private prepareLegStaging(leg: FlightLeg): void {
    this.activeLeg = leg;
    this.noteDelivered = false;
    this.flying = false;
    this.tuning.cameraMode = 'reference';
    this.syncDeliveryBeaconTarget();

    if (leg === 'return') {
      const framing = this.getLaunchFramingForLeg('return');
      this.plane.spawnFromWindow(framing.planeStart, framing.planeYaw, framing.planePitch);
      this.cameraRig.setIdleView(framing.cameraStart, framing.cameraLookAt);
      this.cameraRig.setMode('reference', this.plane);
      this.cameraRig.snapToReference();
      this.lighting.updateShadowFocus(new THREE.Vector3(framing.planeStart.x, 4, framing.planeStart.z + 24));
    } else {
      this.plane.resetToReferencePose();
      this.cameraRig.resetIdleViewToReference();
      this.cameraRig.setMode('reference', this.plane);
      this.cameraRig.snapToReference();
      this.lighting.updateShadowFocus(new THREE.Vector3(0, 4, -12));
    }
    this.pipeline.setCornerDofEnabled(leg === 'outbound');
    this.debugTools.refreshDisplay();
    this.publishDiagnostics();
  }

  private handleNoteChanged(note: PaperNote, fromIntro: boolean): void {
    this.currentNote = sanitizeNote(note);
    this.activeLeg = this.currentNote.leg ?? this.activeLeg;
    this.noteDelivered = false;
    this.syncDeliveryBeaconTarget();
    this.materials.paintPaperMessage(hasNoteContent(this.currentNote) ? this.currentNote : null);
    if (fromIntro) {
      this.hud.loadNote(this.currentNote, false);
    }
  }

  private openUnfoldedLetter(deliveredAtWindow = false): void {
    this.hud.showUnfoldedLetter(this.currentNote, deliveredAtWindow);
  }

  private startFlight(leg: FlightLeg = this.activeLeg): void {
    const legChanged = leg !== this.activeLeg;
    this.activeLeg = leg;
    this.syncDeliveryBeaconTarget();

    if (!this.flying || legChanged) {
      if (leg === 'return' && (legChanged || this.plane.position.z > -90)) {
        this.plane.spawnFromWindow(this.deliveryHouses.lakeLaunchPosition, Math.PI, -0.04);
      } else if (leg === 'outbound' && (legChanged || this.plane.position.z < -90)) {
        this.plane.resetToReferencePose();
      }
      this.noteDelivered = false;
      this.flying = true;
      this.hud.setIntroVisible(false);
      this.tuning.cameraMode = 'chase';
      this.cameraRig.setMode('chase', this.plane);
      this.cameraRig.snapToChase(this.plane);
      this.pipeline.setCornerDofEnabled(false);
      this.debugTools.refreshDisplay();
      this.publishDiagnostics();
    }
  }

  private resetToReference(): void {
    this.cleanHud = false;
    this.hud.hideUnfoldedLetter();
    this.hud.setCleanMode(false);
    this.deliveryBeacon.setActive(false);
    this.prepareLegStaging(this.activeLeg);
  }

  private selectCameraMode(mode: CameraMode): void {
    this.tuning.cameraMode = mode;
    if (mode === 'reference') {
      this.flying = false;
      if (this.activeLeg === 'return') {
        this.plane.spawnFromWindow(this.deliveryHouses.lakeLaunchPosition, Math.PI, -0.04);
      } else {
        this.plane.resetToReferencePose();
      }
    } else if (mode === 'chase') {
      this.flying = true;
      this.hud.setIntroVisible(false);
    }
    this.cameraRig.setMode(mode, this.plane);
    this.pipeline.setCornerDofEnabled(mode === 'reference' && this.activeLeg === 'outbound');
    this.debugTools.refreshDisplay();
  }

  private cycleCameraMode(): void {
    const order: CameraMode[] = ['reference', 'chase', 'orbit'];
    const next = order[(order.indexOf(this.tuning.cameraMode) + 1) % order.length];
    this.selectCameraMode(next);
  }

  private applyTuning(): void {
    this.renderer.toneMappingExposure = this.tuning.exposure;
    this.pipeline.postEnabled = this.tuning.postProcessing;
    this.pipeline.setBloomStrength(this.tuning.bloomStrength);
    this.pipeline.setCornerDofEnabled(
      this.tuning.cameraMode === 'reference' && this.activeLeg === 'outbound',
    );
    this.sky.setPostEnabled(this.tuning.postProcessing);
    this.river.setPostEnabled(this.tuning.postProcessing);
    this.vegetation.setPostEnabled(this.tuning.postProcessing);
    this.lighting.setSunElevationAzimuth(this.tuning.sunElevation, this.tuning.sunAzimuth);
    this.terrain.setDebugMode(this.tuning.debugView);
    this.vegetation.wheatUniforms.uWindStrength.value = this.tuning.windStrength;

    if (this.cameraRig.mode !== this.tuning.cameraMode) {
      this.selectCameraMode(this.tuning.cameraMode);
    }
    this.syncViewportSize(true);
  }

  private syncViewportSize(force = false): void {
    const isMobile = window.innerWidth <= 768;
    const dprCap = isMobile ? Math.min(this.tuning.maxDpr, 1.5) : this.tuning.maxDpr;
    const resized = resizeRenderer(this.renderer, this.camera, dprCap);
    if (resized || force) {
      const w = Math.max(1, Math.floor(this.canvas.clientWidth || window.innerWidth));
      const h = Math.max(1, Math.floor(this.canvas.clientHeight || window.innerHeight));
      const dpr = Math.min(window.devicePixelRatio || 1, dprCap);
      this.pipeline.setSize(w, h, dpr);
    }
  }

  private update(delta: number, _wallElapsed: number): void {
    this.frame += 1;
    this.syncViewportSize();

    if (this.pausedForScreenshot) {
      this.publishDiagnostics();
      return;
    }

    const letterOpen = this.hud.isLetterOpen();

    // Pressing any flight control immediately launches from the idle view into Free Glide!
    if (!letterOpen && !this.flying && this.tuning.cameraMode === 'reference' && this.input.hasFlightInput()) {
      this.startFlight(this.activeLeg);
    }

    const animDelta = this.reducedMotion ? 0 : delta;
    this.elapsed += animDelta;

    const inputState = this.input.getState();
    if (!letterOpen) {
      const idleAnchor = this.activeLeg === 'return' ? this.getReturnIdlePose() : undefined;
      this.plane.updateFlight(delta, this.elapsed, inputState, this.flying, this.reducedMotion, idleAnchor);
    }
    this.cameraRig.update(delta, this.plane);

    // Keep directional shadow frustum cleanly texel-snapped ahead of the glider in BOTH outbound (-Z) and return (+Z) directions
    const forwardX = -Math.sin(this.plane.yaw);
    const forwardZ = -Math.cos(this.plane.yaw);
    const shadowFocus = this.flying
      ? new THREE.Vector3(this.plane.position.x + forwardX * 22, 4, this.plane.position.z + forwardZ * 22)
      : this.activeLeg === 'return'
        ? new THREE.Vector3(this.deliveryHouses.lakeLaunchPosition.x, 4, this.deliveryHouses.lakeLaunchPosition.z + 24)
        : new THREE.Vector3(0, 4, -12);
    this.lighting.updateShadowFocus(shadowFocus);

    this.updateLandscape(animDelta);

    const deliveryPending = !this.noteDelivered;
    this.deliveryBeacon.setActive(this.flying && deliveryPending && !this.cleanHud);
    this.deliveryBeacon.update(this.elapsed);
    if (!letterOpen && this.flying && deliveryPending && this.deliveryBeacon.checkDelivery(this.plane.position)) {
      this.noteDelivered = true;
      this.deliveryBeacon.setActive(false);
      this.vfx.triggerDeliveryBurst(this.deliveryBeacon.windowPosition);
      this.openUnfoldedLetter(true);
    }

    const targetDist = this.deliveryBeacon.distanceTo(this.plane.position);
    const groundH = Math.max(WATER_LEVEL, sampleTerrainHeight(this.plane.position.x, this.plane.position.z));
    this.hud.setCleanMode(this.cleanHud);
    this.hud.update(
      this.plane.speed,
      this.plane.position.y - groundH,
      this.plane.boostCharge,
      this.cameraRig.mode,
      this.flying,
      deliveryPending,
      this.activeLeg,
      targetDist,
    );

    this.publishDiagnostics();
  }

  private updateLandscape(delta = 0.016): void {
    this.materials.update(this.elapsed, this.lighting.sunDirection);
    this.terrain.update(this.elapsed);
    this.sky.update(this.camera.position, this.elapsed, this.lighting.sunDirection);
    this.river.update(this.elapsed, this.lighting.sunDirection);
    this.deliveryHouses.update(this.elapsed);
    this.village.update(this.elapsed);
    this.windmill.update(this.elapsed);
    this.sheep.update(this.elapsed);
    this.vegetation.update(this.elapsed, this.lighting.sunDirection);
    const speedRatio = THREE.MathUtils.clamp((this.plane.speed - 14.5) / 11.5, 0, 1);
    this.vfx.update(delta, this.elapsed, this.camera.position, this.renderer.getPixelRatio(), speedRatio);
    this.pipeline.updateLighting(this.camera, this.lighting.sunDirection, speedRatio);
  }

  private render(): void {
    this.pipeline.render();
  }

  private installTestHooks(): void {
    window.__THREE_GAME_TEST_HOOKS__ = {
      seed: (value: number) => {
        this.rng = createSeededRandom(value);
        void this.rng;
      },
      setState: (name: string) => {
        if (!VALID_TEST_STATES.has(name)) {
          throw new Error(`Unknown test state: ${name}`);
        }

        this.intro?.finish();
        this.deliveryHouses.setStartHouseVisible(true);
        this.deliveryHouses.setLakeHouseVisible(true);
        // Reset shared visual knobs first so states never bleed into one another
        this.tuning.debugView = 'final';
        this.tuning.postProcessing = true;
        this.terrain.setDebugMode('final');
        this.pipeline.postEnabled = true;
        this.pipeline.setCornerDofEnabled(false);
        this.sky.setPostEnabled(true);
        this.river.setPostEnabled(true);
        this.vegetation.setPostEnabled(true);
        this.cleanHud = false;
        this.noteDelivered = false;
        this.deliveryBeacon.setActive(false);
        this.hud.setCleanMode(false);
        this.hud.hideUnfoldedLetter();
        this.hud.setIntroVisible(false);
        this.elapsed = 1.6;

        if (name === 'reference-shot' || name === 'no-post') {
          this.activeLeg = 'outbound';
          this.cameraRig.resetIdleViewToReference();
          this.syncDeliveryBeaconTarget();
          this.flying = false;
          this.cleanHud = true;
          this.hud.setCleanMode(true);
          this.materials.paintPaperMessage(null);
          this.tuning.cameraMode = 'reference';
          this.tuning.postProcessing = name !== 'no-post';
          this.pipeline.postEnabled = this.tuning.postProcessing;
          this.pipeline.setCornerDofEnabled(this.tuning.postProcessing);
          this.sky.setPostEnabled(this.tuning.postProcessing);
          this.river.setPostEnabled(this.tuning.postProcessing);
          this.vegetation.setPostEnabled(this.tuning.postProcessing);
          this.plane.resetToReferencePose();
          this.cameraRig.setMode('reference', this.plane);
          this.lighting.updateShadowFocus(new THREE.Vector3(0, 4, -12));
          this.windmill.stabilizeVisuals();
        } else if (name === 'active-play') {
          this.activeLeg = 'outbound';
          this.cameraRig.resetIdleViewToReference();
          this.syncDeliveryBeaconTarget();
          this.flying = true;
          this.cleanHud = false;
          this.hud.setCleanMode(false);
          this.tuning.cameraMode = 'chase';
          this.plane.position.set(-0.5, 8.6, -4.5);
          this.plane.yaw = -0.1;
          this.plane.pitch = -0.05;
          this.plane.roll = -0.18;
          this.plane.speed = 16.4;
          this.plane.boostCharge = 0.85;
          this.plane.updateFlight(0.016, this.elapsed, { turn: 0.22, pitch: 0, boost: false }, true, true);
          for (let i = 0; i < 34; i += 1) {
            this.plane.updateFlight(
              0.024,
              this.elapsed + i * 0.024,
              { turn: 0.16, pitch: -0.02, boost: false },
              true,
              true,
            );
          }
          this.cameraRig.setMode('chase', this.plane);
          this.cameraRig.snapToChase(this.plane);
          this.lighting.updateShadowFocus(new THREE.Vector3(this.plane.position.x, 4, this.plane.position.z - 22));
        } else if (name === 'windmill-overview') {
          this.activeLeg = 'outbound';
          this.flying = false;
          this.cleanHud = true;
          this.hud.setCleanMode(true);
          this.plane.resetToReferencePose();
          this.cameraRig.snapToOverview(
            new THREE.Vector3(-4, 21, -18),
            new THREE.Vector3(28, 14, -66),
            44,
          );
          this.lighting.updateShadowFocus(new THREE.Vector3(20, 8, -54));
        } else if (name === 'lake-house-overview') {
          this.flying = true;
          this.cleanHud = false;
          this.hud.setCleanMode(false);
          this.activeLeg = 'outbound';
          this.syncDeliveryBeaconTarget();
          this.deliveryBeacon.setActive(true);
          this.deliveryBeacon.update(this.elapsed);
          const win = this.deliveryHouses.lakeWindowTarget;
          this.plane.spawnFromWindow(new THREE.Vector3(win.x - 1.2, win.y + 1.2, win.z + 18), 0.06, -0.06);
          this.cameraRig.snapToOverview(
            new THREE.Vector3(win.x - 11.5, win.y + 5.8, win.z + 30.0),
            new THREE.Vector3(win.x, win.y - 0.6, win.z - 1.0),
            44,
          );
          this.lighting.updateShadowFocus(new THREE.Vector3(win.x, 4, win.z));
        } else if (name === 'return-start-overview') {
          this.flying = true;
          this.cleanHud = false;
          this.hud.setCleanMode(false);
          this.activeLeg = 'return';
          this.syncDeliveryBeaconTarget();
          this.deliveryBeacon.setActive(true);
          this.deliveryBeacon.update(this.elapsed);
          const win = this.deliveryHouses.startWindowTarget;
          this.plane.spawnFromWindow(new THREE.Vector3(win.x + 1.0, win.y + 0.8, win.z - 18), Math.PI - 0.05, -0.04);
          this.cameraRig.snapToOverview(
            new THREE.Vector3(win.x + 10.0, win.y + 4.8, win.z - 28.0),
            new THREE.Vector3(win.x, win.y - 0.8, win.z + 1.5),
            44,
          );
          this.lighting.updateShadowFocus(new THREE.Vector3(win.x, 4, win.z));
        } else if (name === 'deliver-lake-window') {
          // Place plane approaching straight into the Lake House open window so the next flight ticks trigger delivery!
          this.activeLeg = 'outbound';
          this.syncDeliveryBeaconTarget();
          this.deliveryBeacon.setActive(true);
          const win = this.deliveryHouses.lakeWindowTarget;
          this.plane.spawnFromWindow(new THREE.Vector3(win.x, win.y + 0.3, win.z + 8.0), 0, -0.03);
          this.flying = true;
          this.tuning.cameraMode = 'chase';
          this.cameraRig.setMode('chase', this.plane);
          this.cameraRig.snapToChase(this.plane);
          this.lighting.updateShadowFocus(new THREE.Vector3(win.x, 4, win.z));
        } else if (name === 'deliver-start-window') {
          // Place plane approaching straight into the Start House open window so the next flight ticks trigger return delivery!
          this.activeLeg = 'return';
          this.syncDeliveryBeaconTarget();
          this.deliveryBeacon.setActive(true);
          const win = this.deliveryHouses.startWindowTarget;
          this.plane.spawnFromWindow(new THREE.Vector3(win.x, win.y + 0.3, win.z - 8.0), Math.PI, -0.03);
          this.flying = true;
          this.tuning.cameraMode = 'chase';
          this.cameraRig.setMode('chase', this.plane);
          this.cameraRig.snapToChase(this.plane);
          this.lighting.updateShadowFocus(new THREE.Vector3(win.x, 4, win.z));
        } else if (name === 'debug-normals') {
          this.activeLeg = 'outbound';
          this.flying = false;
          this.cleanHud = true;
          this.hud.setCleanMode(true);
          this.tuning.debugView = 'normals';
          this.terrain.setDebugMode('normals');
          this.plane.resetToReferencePose();
          this.cameraRig.setMode('reference', this.plane);
          this.lighting.updateShadowFocus(new THREE.Vector3(0, 4, -12));
        } else if (name === 'compose-intro') {
          this.activeLeg = 'outbound';
          this.flying = false;
          this.cleanHud = false;
          this.hud.setCleanMode(false);
          this.tuning.cameraMode = 'reference';
          this.plane.resetToReferencePose();
          this.cameraRig.setMode('reference', this.plane);
          this.lighting.updateShadowFocus(new THREE.Vector3(0, 4, -12));
          this.hud.setIntroVisible(true);
        } else if (name === 'unfold-letter') {
          this.activeLeg = 'outbound';
          this.flying = false;
          this.cleanHud = false;
          this.hud.setCleanMode(false);
          this.tuning.cameraMode = 'reference';
          this.plane.resetToReferencePose();
          this.cameraRig.setMode('reference', this.plane);
          this.lighting.updateShadowFocus(new THREE.Vector3(0, 4, -12));
          const previewNote: PaperNote = hasNoteContent(this.currentNote)
            ? this.currentNote
            : {
                to: 'Alex',
                body: 'Meet me at the Lake House dock at sunset — fly a reply back to my window!',
                from: 'Sam',
                leg: 'outbound',
              };
          this.hud.showUnfoldedLetter(previewNote, true);
        }

        // Sync dynamic shaders & animations to deterministic timestamp before capture
        this.updateLandscape();

        const groundH = Math.max(WATER_LEVEL, sampleTerrainHeight(this.plane.position.x, this.plane.position.z));
        this.hud.update(
          this.plane.speed,
          this.plane.position.y - groundH,
          this.plane.boostCharge,
          this.cameraRig.mode,
          this.flying,
          !this.noteDelivered,
          this.activeLeg,
          this.deliveryBeacon.distanceTo(this.plane.position),
        );

        this.syncViewportSize(true);
        this.render();
        this.publishDiagnostics();
        return { state: name };
      },
      setPausedForScreenshot: (paused: boolean) => {
        this.pausedForScreenshot = paused;
      },
      setReducedMotion: (enabled: boolean) => {
        this.reducedMotion = enabled;
        if (enabled) {
          this.plane.stabilizeVisuals();
          this.windmill.stabilizeVisuals();
        }
        this.render();
        this.publishDiagnostics();
      },
      hideDebugUi: (hidden: boolean) => {
        this.debugTools.setHidden(hidden);
      },
    };
  }

  private publishDiagnostics(): void {
    const info = this.renderer.info;
    const hasNote = hasNoteContent(this.currentNote);
    window.__THREE_GAME_DIAGNOSTICS__ = {
      frame: this.frame,
      elapsed: this.elapsed,
      score: this.noteDelivered ? 1 : 0,
      targetScore: hasNote ? 1 : 0,
      complete: this.noteDelivered,
      player: {
        position: {
          x: Number(this.plane.position.x.toFixed(2)),
          y: Number(this.plane.position.y.toFixed(2)),
          z: Number(this.plane.position.z.toFixed(2)),
        },
        speed: Number(this.plane.speed.toFixed(2)),
      },
      renderer: {
        calls: this.pipeline.lastFrameStats.calls || info.render.calls,
        triangles: this.pipeline.lastFrameStats.triangles || info.render.triangles,
        geometries: info.memory.geometries,
        textures: info.memory.textures,
      },
      canvas: {
        clientWidth: this.canvas.clientWidth,
        clientHeight: this.canvas.clientHeight,
        width: this.canvas.width,
        height: this.canvas.height,
        dpr: this.renderer.getPixelRatio(),
      },
    };
  }

  dispose(): void {
    this.intro?.cleanup();
    this.loop.stop();
    this.input.dispose();
    this.debugTools.dispose();
    this.cameraRig.dispose();
    this.vfx.dispose();
    this.pipeline.dispose();
    this.lighting.dispose();
    this.sky.dispose();
    this.terrain.dispose();
    this.river.dispose();
    this.deliveryHouses.dispose();
    this.deliveryBeacon.dispose();
    this.village.dispose();
    this.windmill.dispose();
    this.sheep.dispose();
    this.vegetation.dispose();
    this.plane.dispose();
    this.materials.dispose();
    this.renderer.dispose();
    window.__THREE_GAME_DIAGNOSTICS__ = undefined;
    window.__THREE_GAME_TEST_HOOKS__ = undefined;
  }
}

void LANDMARK_COORDS;
