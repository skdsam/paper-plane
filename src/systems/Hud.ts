import {
  buildShareUrl,
  hasNoteContent,
  sanitizeNote,
  type FlightLeg,
  type PaperNote,
} from '../utils/messageLink';
import type { CameraMode } from './CameraRig';

export interface HudCallbacks {
  onStartFlight: (leg?: FlightLeg) => void;
  onSelectCamera: (mode: CameraMode) => void;
  onReset: () => void;
  onToggleDebug: () => void;
  onNoteChanged: (note: PaperNote) => void;
  onPrepareLeg: (leg: FlightLeg) => void;
  onOpenLetter: () => void;
  onCloseLetter: () => void;
}

/**
 * Minimal pastoral HUD + Two-Way Paper Message Composer + Unfolded Letter Reveal
 * (threejs-game-ui-designer):
 * - Supports writing an outbound note (Start House -> Lake House open window) OR a return reply
 *   (Lake House open window -> Start House open window), with zero-backend `#note=...` sharing.
 * - Shows live distance to the active open house window during flight and unfolds the cotton-rag
 *   letter upon delivery, inviting the other person to write a reply and fly it back to the start.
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

  // Stationery card elements
  private readonly introCard: HTMLElement;
  private readonly composeView: HTMLElement;
  private readonly composeEyebrowEl: HTMLElement;
  private readonly composeTitleEl: HTMLElement;
  private readonly copyLinkBtn: HTMLButtonElement;
  private readonly foldGlideBtn: HTMLButtonElement;
  private readonly receiveView: HTMLElement;
  private readonly receiveEyebrowEl: HTMLElement;
  private readonly receiveTitleEl: HTMLElement;
  private readonly receiveCopyEl: HTMLElement;
  private readonly receiveFlyBtn: HTMLButtonElement;
  private readonly toInput: HTMLInputElement;
  private readonly fromInput: HTMLInputElement;
  private readonly bodyInput: HTMLTextAreaElement;
  private readonly charCountEl: HTMLElement;
  private readonly shareFeedbackEl: HTMLElement;

  // Unfolded paper letter reveal modal elements
  private readonly letterModal: HTMLElement;
  private readonly letterStampEl: HTMLElement;
  private readonly letterGreetingEl: HTMLElement;
  private readonly letterBodyEl: HTMLElement;
  private readonly letterSignatureEl: HTMLElement;
  private readonly letterReplyBtn: HTMLButtonElement;

  private introVisible = false;
  private receiveMode = false;
  private activeLeg: FlightLeg = 'outbound';
  private currentNote: PaperNote = { to: '', body: '', from: '', leg: 'outbound' };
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
    this.composeEyebrowEl = this.require('#intro-compose-eyebrow');
    this.composeTitleEl = this.require('#intro-compose-title');
    this.copyLinkBtn = this.require('#btn-copy-link') as HTMLButtonElement;
    this.foldGlideBtn = this.require('#btn-fold-glide') as HTMLButtonElement;
    this.receiveView = this.require('#intro-receive-view');
    this.receiveEyebrowEl = this.require('#receive-eyebrow');
    this.receiveTitleEl = this.require('#receive-title');
    this.receiveCopyEl = this.require('#receive-copy');
    this.receiveFlyBtn = this.require('#btn-receive-fly') as HTMLButtonElement;
    this.toInput = this.require('#note-to') as HTMLInputElement;
    this.fromInput = this.require('#note-from') as HTMLInputElement;
    this.bodyInput = this.require('#note-body') as HTMLTextAreaElement;
    this.charCountEl = this.require('#note-char-count');
    this.shareFeedbackEl = this.require('#share-feedback');

    this.letterModal = this.require('#letter-modal');
    this.letterStampEl = this.require('#letter-stamp');
    this.letterGreetingEl = this.require('#letter-greeting');
    this.letterBodyEl = this.require('#letter-body');
    this.letterSignatureEl = this.require('#letter-signature');
    this.letterReplyBtn = this.require('#btn-letter-reply') as HTMLButtonElement;

    this.bindEvents();
  }

  private bindEvents(): void {
    this.launchBtn.addEventListener('click', () => {
      this.setIntroVisible(false);
      this.callbacks.onStartFlight(this.activeLeg);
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
        leg: this.activeLeg,
      });
      this.charCountEl.textContent = `${this.bodyInput.value.length} / 260`;
      this.callbacks.onNoteChanged(this.currentNote);
    };
    this.toInput.addEventListener('input', onEdit);
    this.fromInput.addEventListener('input', onEdit);
    this.bodyInput.addEventListener('input', onEdit);

    this.require('#btn-intro-dismiss').addEventListener('click', () => this.setIntroVisible(false));
    this.require('#btn-receive-dismiss').addEventListener('click', () => this.setIntroVisible(false));

    this.foldGlideBtn.addEventListener('click', () => {
      this.setIntroVisible(false);
      this.callbacks.onStartFlight(this.activeLeg);
    });

    this.require('#btn-preview-unfold').addEventListener('click', () => {
      if (!hasNoteContent(this.currentNote)) {
        this.showShareFeedback('Type a short message first to unfold it!', true);
        this.bodyInput.focus();
        return;
      }
      this.callbacks.onOpenLetter();
    });

    this.copyLinkBtn.addEventListener('click', () => {
      void this.copyShareLink();
    });

    this.receiveFlyBtn.addEventListener('click', () => {
      this.setIntroVisible(false);
      this.callbacks.onStartFlight(this.activeLeg);
    });

    this.require('#btn-receive-open').addEventListener('click', () => {
      this.setIntroVisible(false);
      this.callbacks.onOpenLetter();
    });

    this.require('#btn-letter-close').addEventListener('click', () => {
      this.hideUnfoldedLetter();
      this.callbacks.onCloseLetter();
    });

    this.letterReplyBtn.addEventListener('click', () => {
      // Flip flight leg (Lake House -> Start House return reply, or Start House -> Lake House new note)
      const nextLeg: FlightLeg = this.activeLeg === 'outbound' ? 'return' : 'outbound';
      const replyTo = this.currentNote.from;
      const replyFrom = this.currentNote.to;
      this.hideUnfoldedLetter();
      this.loadNote({ to: replyTo, body: '', from: replyFrom, leg: nextLeg }, false);
      this.callbacks.onNoteChanged(this.currentNote);
      this.callbacks.onPrepareLeg(nextLeg);
      this.setIntroVisible(true);
      this.bodyInput.focus();
      this.callbacks.onCloseLetter();
    });
  }

  loadNote(note: PaperNote | null, isIncomingSharedLink: boolean): void {
    const clean = sanitizeNote(note ?? {});
    this.currentNote = clean;
    this.activeLeg = clean.leg ?? 'outbound';
    this.receiveMode = isIncomingSharedLink && hasNoteContent(clean);

    this.toInput.value = clean.to;
    this.fromInput.value = clean.from;
    this.bodyInput.value = clean.body;
    this.charCountEl.textContent = `${clean.body.length} / 260`;

    this.syncLegLabels();
    this.syncIntroViews();
  }

  private syncLegLabels(): void {
    const isReturn = this.activeLeg === 'return';
    const recipient = this.currentNote.to;

    this.composeEyebrowEl.textContent = isReturn
      ? 'Reply from the Lake House'
      : 'Folded Paper Message';
    this.composeTitleEl.textContent = isReturn
      ? 'Write a reply to fly back'
      : 'Write a note to send';
    this.copyLinkBtn.textContent = isReturn ? 'Copy Reply Link' : 'Copy Share Link';
    this.foldGlideBtn.textContent = isReturn ? 'Fly Back to Start' : 'Fly to Lake House';
    this.bodyInput.placeholder = isReturn
      ? 'Write your reply at the Lake House... then fly it back into the Start House window or copy the reply link!'
      : 'Type a note to fold into the paper plane... then fly it to the Lake House window or copy the link!';

    this.receiveEyebrowEl.textContent = isReturn ? 'Reply from the Lake House' : 'Special Delivery';
    this.receiveTitleEl.textContent = isReturn
      ? recipient
        ? `A reply is flying back to ${recipient}`
        : 'A reply is flying back home'
      : recipient
        ? `A paper plane arrived for ${recipient}`
        : 'A paper plane arrived for you';
    this.receiveCopyEl.textContent = isReturn
      ? 'Launch from the Lake House window and glide back across the valley into the Start House open window to read the reply.'
      : 'Fly the paper plane across the lake and straight into the Lake House open window to deliver and unfold your message.';
    this.receiveFlyBtn.textContent = isReturn ? 'Fly Back Home' : 'Glide to Window';
  }

  private syncIntroViews(): void {
    this.composeView.classList.toggle('is-hidden', this.receiveMode);
    this.receiveView.classList.toggle('is-hidden', !this.receiveMode);
  }

  setIntroVisible(visible: boolean): void {
    this.introVisible = visible;
    this.introCard.classList.toggle('is-collapsed', !visible);
    this.syncTouchControlsVisibility();
  }

  showUnfoldedLetter(note: PaperNote, deliveredAtWindow = false): void {
    this.setIntroVisible(false);
    const clean = sanitizeNote(note);
    const leg = clean.leg ?? this.activeLeg;
    const isReturn = leg === 'return';
    const hasMessage = hasNoteContent(clean);

    if (deliveredAtWindow) {
      this.letterStampEl.textContent = isReturn
        ? 'Returned to the Start House Window'
        : 'Delivered to the Lake House Window';
    } else {
      this.letterStampEl.textContent = isReturn
        ? 'Unfolded Reply Plane'
        : 'Unfolded Paper Plane';
    }

    if (hasMessage) {
      this.letterGreetingEl.textContent = clean.to ? `Dear ${clean.to},` : 'A note for you,';
      this.letterBodyEl.textContent = clean.body;
      this.letterSignatureEl.textContent = clean.from ? `— ${clean.from}` : '';
      this.letterSignatureEl.classList.toggle('is-hidden', !clean.from);
    } else {
      this.letterGreetingEl.textContent = isReturn
        ? 'Welcome back to the Start House!'
        : 'Delivered to the Lake House!';
      this.letterBodyEl.textContent = isReturn
        ? 'You flew right back through the Start House window! Write a fresh note to glide back across the lake.'
        : 'Your paper plane swooped right through the Lake House window! Write a reply now to fly back across the valley to the start point.';
      this.letterSignatureEl.textContent = '';
      this.letterSignatureEl.classList.add('is-hidden');
    }

    this.letterReplyBtn.textContent = isReturn
      ? 'Write New Note'
      : 'Write Reply & Fly Back';
    this.letterModal.classList.remove('is-hidden');
    this.syncTouchControlsVisibility();
  }

  hideUnfoldedLetter(): void {
    this.letterModal.classList.add('is-hidden');
    this.syncTouchControlsVisibility();
  }

  private syncTouchControlsVisibility(): void {
    const modalOpen = this.introVisible || this.isLetterOpen();
    document.body.classList.toggle('ui-modal-open', modalOpen);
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
    activeLeg: FlightLeg,
    targetDistanceMeters: number,
  ): void {
    const kmh = Math.round(speedMetersPerSec * 3.6);
    this.speedEl.textContent = `${kmh}`;
    this.altEl.textContent = `${Math.max(0, Math.round(altitudeMeters))}`;
    this.boostFillEl.style.transform = `scaleX(${Math.max(0.02, Math.min(1, boostRatio)).toFixed(3)})`;

    this.telemetryEl.classList.toggle('is-active', flying);
    this.launchBtn.classList.toggle('is-selected', cameraMode === 'chase');
    this.openNoteBtn.classList.toggle('is-hidden', !hasNoteContent(this.currentNote));

    const showBanner = flying && deliveryPending;
    this.deliveryBannerEl.classList.toggle('is-hidden', !showBanner);
    if (showBanner) {
      const dist = Math.max(0, Math.round(targetDistanceMeters));
      if (activeLeg === 'return') {
        this.deliveryBannerEl.textContent =
          dist <= 38
            ? 'Almost home — fly through the open Start House window!'
            : `Fly your reply back to the Start House window · ${dist} m`;
      } else {
        this.deliveryBannerEl.textContent =
          dist <= 38
            ? 'Right ahead — fly through the open Lake House window!'
            : `Fly across the lake into the Lake House window · ${dist} m`;
      }
    }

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

    const shareUrl = buildShareUrl({ ...this.currentNote, leg: this.activeLeg });
    try {
      window.history.replaceState(null, '', shareUrl);
    } catch {
      // Ignore history restrictions in sandboxed embeds
    }

    try {
      await navigator.clipboard.writeText(shareUrl);
      this.showShareFeedback(
        this.activeLeg === 'return'
          ? 'Reply link copied! Send it back to fly home, or click Fly Back to Start.'
          : 'Shareable link copied! Send it to a friend to fly to the Lake House & reply.',
      );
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
