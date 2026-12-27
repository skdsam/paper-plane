import type { CameraMode } from './CameraRig';

export interface HudCallbacks {
  onStartFlight: () => void;
  onSelectCamera: (mode: CameraMode) => void;
  onReset: () => void;
  onToggleDebug: () => void;
}

/**
 * Minimal, genre-matched pastoral HUD (threejs-game-ui-designer):
 * - Keeps the valley, paper plane, river, cottages, and windmill 100% unobstructed.
 * - Offers clean one-click camera mode & flight launch pills plus flight airspeed/altitude telemetry.
 * - Cleanly hides in reference-shot / clean-capture mode.
 */
export class Hud {
  private readonly root: HTMLElement;
  private readonly speedEl: HTMLElement;
  private readonly altEl: HTMLElement;
  private readonly boostFillEl: HTMLElement;
  private readonly telemetryEl: HTMLElement;
  private readonly launchBtn: HTMLButtonElement;
  private readonly modeButtons: NodeListOf<HTMLButtonElement>;
  private readonly resetBtn: HTMLButtonElement;
  private readonly debugBtn: HTMLButtonElement;
  private readonly hintEl: HTMLElement;

  constructor(callbacks: HudCallbacks) {
    this.root = this.require('#hud-overlay');
    this.speedEl = this.require('#hud-speed');
    this.altEl = this.require('#hud-altitude');
    this.boostFillEl = this.require('#hud-boost-fill');
    this.telemetryEl = this.require('#hud-telemetry');
    this.launchBtn = this.require('#btn-launch') as HTMLButtonElement;
    this.resetBtn = this.require('#btn-reset') as HTMLButtonElement;
    this.debugBtn = this.require('#btn-debug') as HTMLButtonElement;
    this.hintEl = this.require('#hud-controls-hint');
    this.modeButtons = document.querySelectorAll<HTMLButtonElement>('[data-cam-mode]');

    this.launchBtn.addEventListener('click', () => callbacks.onStartFlight());
    this.resetBtn.addEventListener('click', () => callbacks.onReset());
    this.debugBtn.addEventListener('click', () => callbacks.onToggleDebug());
    this.modeButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.camMode as CameraMode | undefined;
        if (mode) callbacks.onSelectCamera(mode);
      });
    });
  }

  setCleanMode(hidden: boolean): void {
    this.root.classList.toggle('hud-hidden', hidden);
  }

  update(
    speedMetersPerSec: number,
    altitudeMeters: number,
    boostRatio: number,
    cameraMode: CameraMode,
    flying: boolean,
  ): void {
    const kmh = Math.round(speedMetersPerSec * 3.6);
    this.speedEl.textContent = `${kmh}`;
    this.altEl.textContent = `${Math.max(0, Math.round(altitudeMeters))}`;
    this.boostFillEl.style.transform = `scaleX(${Math.max(0.02, Math.min(1, boostRatio)).toFixed(3)})`;

    this.telemetryEl.classList.toggle('is-active', flying);
    this.launchBtn.classList.toggle('is-selected', cameraMode === 'chase');
    this.hintEl.textContent = flying
      ? 'WASD / Arrows steer · Space boost · V view · R reset · G inspector'
      : 'WASD / Arrows to fly · V camera · G inspector';

    this.modeButtons.forEach((btn) => {
      btn.classList.toggle('is-selected', btn.dataset.camMode === cameraMode);
    });
  }

  private require(selector: string): HTMLElement {
    const el = document.querySelector<HTMLElement>(selector);
    if (!el) throw new Error(`Missing HUD element: ${selector}`);
    return el;
  }
}
