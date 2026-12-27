export interface FlightInputState {
  turn: number; // -1 left .. +1 right
  pitch: number; // -1 dive .. +1 climb
  boost: boolean;
}

export interface InputActions {
  onToggleCameraMode?: () => void;
  onReset?: () => void;
  onToggleDebug?: () => void;
  onTogglePost?: () => void;
}

/**
 * Keyboard + responsive touch input controller for smooth glider flight and camera/debug shortcuts.
 */
export class InputController {
  private readonly keys = new Set<string>();
  private touchTurn = 0;
  private touchPitch = 0;
  private touchBoost = false;
  private stickPointerId: number | null = null;
  private actions: InputActions = {};

  constructor(
    private readonly stickElement: HTMLElement | null,
    private readonly knobElement: HTMLElement | null,
    private readonly boostButton: HTMLElement | null,
  ) {
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);

    if (this.stickElement) {
      this.stickElement.addEventListener('pointerdown', this.handleStickDown);
      window.addEventListener('pointermove', this.handleStickMove);
      window.addEventListener('pointerup', this.handleStickUp);
      window.addEventListener('pointercancel', this.handleStickUp);
    }

    if (this.boostButton) {
      this.boostButton.addEventListener('pointerdown', this.handleBoostDown);
      window.addEventListener('pointerup', this.handleBoostUp);
    }
  }

  setActions(actions: InputActions): void {
    this.actions = actions;
  }

  getState(): FlightInputState {
    const left = this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0;
    const right = this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0;
    const up = this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0;
    const down = this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0;
    const boost =
      this.touchBoost ||
      this.keys.has('Space') ||
      this.keys.has('ShiftLeft') ||
      this.keys.has('ShiftRight');

    const keyTurn = right - left;
    const keyPitch = up - down;

    return {
      turn: Math.abs(this.touchTurn) > 0.05 ? this.touchTurn : keyTurn,
      pitch: Math.abs(this.touchPitch) > 0.05 ? this.touchPitch : keyPitch,
      boost,
    };
  }

  hasFlightInput(): boolean {
    const s = this.getState();
    return Math.abs(s.turn) > 0.05 || Math.abs(s.pitch) > 0.05 || s.boost;
  }

  dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    if (this.stickElement) {
      this.stickElement.removeEventListener('pointerdown', this.handleStickDown);
      window.removeEventListener('pointermove', this.handleStickMove);
      window.removeEventListener('pointerup', this.handleStickUp);
      window.removeEventListener('pointercancel', this.handleStickUp);
    }
    if (this.boostButton) {
      this.boostButton.removeEventListener('pointerdown', this.handleBoostDown);
      window.removeEventListener('pointerup', this.handleBoostUp);
    }
  }

  private isTypingTarget(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    const tag = target.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable;
  }

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (this.isTypingTarget(event.target)) return;
    if (event.repeat) return;
    this.keys.add(event.code);

    if (event.code === 'KeyV') this.actions.onToggleCameraMode?.();
    if (event.code === 'KeyR') this.actions.onReset?.();
    if (event.code === 'KeyG') this.actions.onToggleDebug?.();
    if (event.code === 'KeyP') this.actions.onTogglePost?.();
  };

  private readonly handleKeyUp = (event: KeyboardEvent): void => {
    if (this.isTypingTarget(event.target)) return;
    this.keys.delete(event.code);
  };

  private readonly handleBlur = (): void => {
    this.keys.clear();
    this.touchTurn = 0;
    this.touchPitch = 0;
    this.touchBoost = false;
  };

  private readonly handleStickDown = (event: PointerEvent): void => {
    if (!this.stickElement) return;
    this.stickPointerId = event.pointerId;
    this.updateStickFromEvent(event);
  };

  private readonly handleStickMove = (event: PointerEvent): void => {
    if (this.stickPointerId !== event.pointerId) return;
    this.updateStickFromEvent(event);
  };

  private readonly handleStickUp = (event: PointerEvent): void => {
    if (this.stickPointerId !== event.pointerId) return;
    this.stickPointerId = null;
    this.touchTurn = 0;
    this.touchPitch = 0;
    if (this.knobElement) {
      this.knobElement.style.transform = 'translate(-50%, -50%)';
    }
  };

  private updateStickFromEvent(event: PointerEvent): void {
    if (!this.stickElement) return;
    const rect = this.stickElement.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    const maxR = rect.width * 0.36;
    const dx = event.clientX - cx;
    const dy = event.clientY - cy;
    const len = Math.hypot(dx, dy);
    const clampedLen = Math.min(len, maxR);
    const nx = len > 0.001 ? (dx / len) * (clampedLen / maxR) : 0;
    const ny = len > 0.001 ? (dy / len) * (clampedLen / maxR) : 0;

    this.touchTurn = nx;
    this.touchPitch = -ny;
    if (this.knobElement) {
      this.knobElement.style.transform = `translate(calc(-50% + ${nx * maxR}px), calc(-50% + ${ny * maxR}px))`;
    }
  }

  private readonly handleBoostDown = (): void => {
    this.touchBoost = true;
  };

  private readonly handleBoostUp = (): void => {
    this.touchBoost = false;
  };
}
