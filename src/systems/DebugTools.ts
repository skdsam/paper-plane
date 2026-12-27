import GUI from 'lil-gui';
import type { CameraMode } from './CameraRig';

export type DebugViewMode = 'final' | 'normals' | 'biome';

export interface GraphicsTuning {
  cameraMode: CameraMode;
  debugView: DebugViewMode;
  postProcessing: boolean;
  exposure: number;
  bloomStrength: number;
  sunElevation: number;
  sunAzimuth: number;
  windStrength: number;
  maxDpr: number;
}

/**
 * Perceptual graphics inspector (threejs-visual-validation & threejs-skill-router):
 * Exposes deterministic visual validation modes (Final, No-Post Baseline, Normals, Biome),
 * lighting controls, wind, and camera modes grouped by perceptual role.
 * Starts collapsed/hidden until toggled with `G` or the HUD Inspector pill.
 */
export class DebugTools {
  private readonly gui: GUI;
  private hidden = true;

  constructor(
    tuning: GraphicsTuning,
    onChange: () => void,
  ) {
    this.gui = new GUI({ title: 'Paper Plane — Graphics Inspector', width: 270 });

    const viewFolder = this.gui.addFolder('Visual Validation');
    viewFolder
      .add(tuning, 'cameraMode', ['reference', 'chase', 'orbit'])
      .name('Camera Rig')
      .onChange(onChange);
    viewFolder
      .add(tuning, 'debugView', ['final', 'normals', 'biome'])
      .name('Terrain Debug')
      .onChange(onChange);
    viewFolder
      .add(tuning, 'postProcessing')
      .name('Post Processing')
      .onChange(onChange);

    const lightFolder = this.gui.addFolder('Lighting & Grading');
    lightFolder.add(tuning, 'exposure', 0.7, 1.45, 0.02).name('Exposure').onChange(onChange);
    lightFolder.add(tuning, 'bloomStrength', 0, 0.75, 0.02).name('Bloom Strength').onChange(onChange);
    lightFolder.add(tuning, 'sunElevation', 12, 65, 1).name('Sun Elevation').onChange(onChange);
    lightFolder.add(tuning, 'sunAzimuth', -165, -95, 1).name('Sun Azimuth').onChange(onChange);

    const worldFolder = this.gui.addFolder('Environment');
    worldFolder.add(tuning, 'windStrength', 0, 0.65, 0.02).name('Wheat Breeze').onChange(onChange);
    worldFolder.add(tuning, 'maxDpr', 1, 2, 0.25).name('Max DPR').onChange(onChange);

    this.setHidden(true);
  }

  toggle(): void {
    this.setHidden(!this.hidden);
  }

  setHidden(hidden: boolean): void {
    this.hidden = hidden;
    this.gui.domElement.style.display = hidden ? 'none' : '';
  }

  refreshDisplay(): void {
    this.gui.controllersRecursive().forEach((c) => c.updateDisplay());
  }

  dispose(): void {
    this.gui.destroy();
  }
}
