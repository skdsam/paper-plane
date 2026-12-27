import {
  buildShareUrl,
  hasNoteContent,
  sanitizeNote,
  type PaperNote,
} from '../utils/messageLink';
import type { CameraMode } from './CameraRig';

export interface HudCallbacks {
  onStartFlight: () => void;
  onSelectCamera: (mode: CameraMode) => void;
  onReset: () => void;
  onToggleDebug: () => void;
  onNoteChanged: (note: PaperNote) => void;
  onOpenLetter: () => void;
  onCloseLetter: () => void;
}

/**
 * Minimal pastoral HUD + Intro Paper Message Composer + Unfolded Letter Reveal
 * (threejs-game-ui-designer):
 * - Allows typing a message directly in the intro stationery card, live-inking it onto the paper plane,
 *   and generating a zero-backend shareable `#note=...` link.
 * - Greets recipients opening a shared link with a delivery prompt and unfolds the creased cotton-rag
 *   paper letter once delivered (or clicked).
 */
export class Hud {
  private readonly root: HTMLElement;
  private readonly speedEl: HTMLElement;
  private readonly altEl: HTMLElement;
  private readonly boostFillEl: HTMLElement;
  private readonly telemetryEl: HTMLElement;
  private readonly launchBtn: HTMLButtonElement;
  private readonly composeToggleBtn: HTMLButtonElement;
  private readonly openNoteBtn: HTMLButtonElement;
  private readonly modeButtons: NodeListOf<HTMLButtonElement>;
  private readonly resetBtn: HTMLButtonElement;
  private readonly debugBtn: HTMLButtonElement;
  private readonly hintEl: HTMLElement;
  private readonly deliveryBannerEl: HTMLElement;

  // Intro stationery card elements
  private readonly introCard: HTMLElement;
  private readonly composeView: HTMLElement;
  private readonly receiveView: HTMLElement;
  private readonly receiveTitleEl: HTMLElement;
  private readonly toInput: HTMLInputElement;
  private readonly fromInput: HTMLInputElement;
  private readonly bodyInput: HTMLTextAreaElement;
  private readonly charCountEl: HTMLElement;
  private readonly shareFeedbackEl: HTMLElement;

  // Unfolded paper letter reveal modal elements
  private readonly letterModal: HTMLElement;
  private readonly letterGreetingEl: HTMLElement;
  private readonly letterBodyEl: HTMLElement;
  private readonly letterSignatureEl: HTMLElement;

  private introVisible = false;
  private receiveMode = false;
  private currentNote: PaperNote = { to: '', body: '', from: '' };
  private feedbackTimer: number | null = null;

  constructor(private readonly callbacks: HudCallbacks) {
    this.root = this.require('#hud-overlay');
    this.speedEl = this.require('#hud-speed');
    this.altEl = this.require('#hud-altitude');
    this.boostFillEl = this.require('#hud-boost-fill');
    this.telemetryEl = this.require('#hud-telemetry');
    this.launchBtn = this.require('#btn-launch') as HTMLButtonElement;
    this.composeToggleBtn = this.require('#btn-compose-toggle') as HTMLButtonElement;
    this.openNoteBtn = this.require('#btn-open-note') as HTMLButtonElement;
    this.resetBtn = this.require('#btn-reset') as HTMLButtonElement;
    this.debugBtn = this.require('#btn-debug') as HTMLButtonElement;
    this.hintEl = this.require('#hud-controls-hint');
    this.deliveryBannerEl = this.require('#delivery-banner');
    this.modeButtons = document.querySelectorAll<HTMLButtonElement>('[data-cam-mode]');

    this.introCard = this.require('#intro-card');
    this.composeView = this.require('#intro-compose-view');
    this.receiveView = this.require('#intro-receive-view');
    this.receiveTitleEl = this.require('#receive-title');
    this.toInput = this.require('#note-to') as HTMLInputElement;
    this.fromInput = this.require('#note-from') as HTMLInputElement;
    this.bodyInput = this.require('#note-body') as HTMLTextAreaElement;
    this.charCountEl = this.require('#note-char-count');
    this.shareFeedbackEl = this.require('#share-feedback');

    this.letterModal = this.require('#letter-modal');
    this.letterGreetingEl = this.require('#letter-greeting');
    this.letterBodyEl = this.require('#letter-body');
    this.letterSignatureEl = this.require('#letter-signature');

    this.bindEvents();
  }

  private bindEvents(): void {
    this.launchBtn.addEventListener('click', () => {
      this.setIntroVisible(false);
      this.callbacks.onStartFlight();
    });
    this.resetBtn.addEventListener('click', () => this.callbacks.onReset());
    this.debugBtn.addEventListener('click', () => this.callbacks.onToggleDebug());
    this.composeToggleBtn.addEventListener('click', () => {
      this.receiveMode = false;
      this.syncIntroViews();
      this.setIntroVisible(!this.introVisible);
    });
    this.openNoteBtn.addEventListener('click', () => this.callbacks.onOpenLetter());

    this.modeButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.camMode as CameraMode | undefined;
        if (mode) this.callbacks.onSelectCamera(mode);
      });
    });

    const onEdit = () => {
      this.currentNote = sanitizeNote({
        to: this.toInput.value,
        body: this.bodyInput.value,
        from: this.fromInput.value,
      });
      this.charCountEl.textContent = `${this.bodyInput.value.length} / 260`;
      this.callbacks.onNoteChanged(this.currentNote);
    };
    this.toInput.addEventListener('input', onEdit);
    this.fromInput.addEventListener('input', onEdit);
    this.bodyInput.addEventListener('input', onEdit);

    this.require('#btn-intro-dismiss').addEventListener('click', () => this.setIntroVisible(false));
    this.require('#btn-receive-dismiss').addEventListener('click', () => this.setIntroVisible(false));

    this.require('#btn-fold-glide').addEventListener('click', () => {
      this.setIntroVisible(false);
      this.callbacks.onStartFlight();
    });

    this.require('#btn-preview-unfold').addEventListener('click', () => {
      if (!hasNoteContent(this.currentNote)) {
        this.showShareFeedback('Type a short message first to unfold it!', true);
        this.bodyInput.focus();
        return;
      }
      this.callbacks.onOpenLetter();
    });

    this.require('#btn-copy-link').addEventListener('click', () => {
      void this.copyShareLink();
    });

    this.require('#btn-receive-fly').addEventListener('click', () => {
      this.setIntroVisible(false);
      this.callbacks.onStartFlight();
    });

    this.require('#btn-receive-open').addEventListener('click', () => {
      this.setIntroVisible(false);
      this.callbacks.onOpenLetter();
    });

    this.require('#btn-letter-close').addEventListener('click', () => {
      this.hideUnfoldedLetter();
      this.callbacks.onCloseLetter();
    });

    this.require('#btn-letter-reply').addEventListener('click', () => {
      // Pre-address reply back to the original sender!
      const replyTo = this.currentNote.from;
      const replyFrom = this.currentNote.to;
      this.hideUnfoldedLetter();
      this.loadNote({ to: replyTo, body: '', from: replyFrom }, false);
      this.callbacks.onNoteChanged(this.currentNote);
      this.setIntroVisible(true);
      this.bodyInput.focus();
      this.callbacks.onCloseLetter();
    });
  }

  loadNote(note: PaperNote | null, isIncomingSharedLink: boolean): void {
    const clean = sanitizeNote(note ?? {});
    this.currentNote = clean;
    this.receiveMode = isIncomingSharedLink && hasNoteContent(clean);

    this.toInput.value = clean.to;
    this.fromInput.value = clean.from;
    this.bodyInput.value = clean.body;
    this.charCountEl.textContent = `${clean.body.length} / 260`;
    this.receiveTitleEl.textContent = clean.to
      ? `A paper plane arrived for ${clean.to}`
      : 'A paper plane arrived for you';

    this.syncIntroViews();
  }

  private syncIntroViews(): void {
    this.composeView.classList.toggle('is-hidden', this.receiveMode);
    this.receiveView.classList.toggle('is-hidden', !this.receiveMode);
  }

  setIntroVisible(visible: boolean): void {
    this.introVisible = visible;
    this.introCard.classList.toggle('is-collapsed', !visible);
  }

  showUnfoldedLetter(note: PaperNote): void {
    this.setIntroVisible(false);
    const clean = sanitizeNote(note);
    this.letterGreetingEl.textContent = clean.to ? `Dear ${clean.to},` : 'A note for you,';
    this.letterBodyEl.textContent =
      clean.body || 'Folded across the English countryside — write your own message to send back!';
    this.letterSignatureEl.textContent = clean.from ? `— ${clean.from}` : '';
    this.letterSignatureEl.classList.toggle('is-hidden', !clean.from);
    this.letterModal.classList.remove('is-hidden');
  }

  hideUnfoldedLetter(): void {
    this.letterModal.classList.add('is-hidden');
  }

  isLetterOpen(): boolean {
    return !this.letterModal.classList.contains('is-hidden');
  }

  setCleanMode(hidden: boolean): void {
    this.root.classList.toggle('hud-hidden', hidden);
    if (hidden) {
      this.hideUnfoldedLetter();
    }
  }

  update(
    speedMetersPerSec: number,
    altitudeMeters: number,
    boostRatio: number,
    cameraMode: CameraMode,
    flying: boolean,
    deliveryPending: boolean,
  ): void {
    const kmh = Math.round(speedMetersPerSec * 3.6);
    this.speedEl.textContent = `${kmh}`;
    this.altEl.textContent = `${Math.max(0, Math.round(altitudeMeters))}`;
    this.boostFillEl.style.transform = `scaleX(${Math.max(0.02, Math.min(1, boostRatio)).toFixed(3)})`;

    this.telemetryEl.classList.toggle('is-active', flying);
    this.launchBtn.classList.toggle('is-selected', cameraMode === 'chase');
    this.openNoteBtn.classList.toggle('is-hidden', !hasNoteContent(this.currentNote));
    this.deliveryBannerEl.classList.toggle('is-hidden', !(flying && deliveryPending));

    this.hintEl.textContent = flying
      ? 'WASD / Arrows steer · Space boost · V view · R reset · G inspector'
      : 'WASD / Arrows to fly · V camera · G inspector';

    this.modeButtons.forEach((btn) => {
      btn.classList.toggle('is-selected', btn.dataset.camMode === cameraMode);
    });
  }

  private async copyShareLink(): Promise<void> {
    if (!hasNoteContent(this.currentNote)) {
      this.showShareFeedback('Type a message first to create your shareable plane link.', true);
      this.bodyInput.focus();
      return;
    }

    const shareUrl = buildShareUrl(this.currentNote);
    try {
      window.history.replaceState(null, '', shareUrl);
    } catch {
      // Ignore history restrictions in sandboxed embeds
    }

    try {
      await navigator.clipboard.writeText(shareUrl);
      this.showShareFeedback('Shareable link copied! Send it to a friend to fly & unfold.');
    } catch {
      this.showShareFeedback('Link updated in address bar — copy the URL to send!');
    }
  }

  private showShareFeedback(message: string, isWarn = false): void {
    this.shareFeedbackEl.textContent = message;
    this.shareFeedbackEl.style.color = isWarn ? '#b53a24' : '#216e32';
    if (this.feedbackTimer !== null) window.clearTimeout(this.feedbackTimer);
    this.feedbackTimer = window.setTimeout(() => {
      this.shareFeedbackEl.textContent = '';
    }, 4500);
  }

  private require(selector: string): HTMLElement {
    const el = document.querySelector<HTMLElement>(selector);
    if (!el) throw new Error(`Missing HUD element: ${selector}`);
    return el;
  }
}
