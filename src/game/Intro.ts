import { createFoldGuide } from './FoldGuide';
import * as THREE from 'three';
import type { PaperPlane } from '../entities/PaperPlane';
import {
  buildShareUrl,
  hasNoteContent,
  sanitizeNote,
  type FlightLeg,
  type PaperNote,
} from '../utils/messageLink';
import { LANDMARK_COORDS } from '../world/WorldFields';
import { createSheet } from './FoldingSheet';
import { buildRoom } from './IntroRoom';

const ease = THREE.MathUtils.smoothstep;
const V = THREE.Vector3;
const UP = new V(0, 1, 0);

export interface LaunchFraming {
  planeStart: THREE.Vector3;
  cameraStart: THREE.Vector3;
  cameraLookAt: THREE.Vector3;
  planeYaw: number;
  planePitch: number;
  planeRoll: number;
}

export interface IntroContext {
  renderer: THREE.WebGLRenderer;
  camera: THREE.PerspectiveCamera;
  world: THREE.Scene;
  plane: PaperPlane;
  /** Outbound throws out Start House (-Z); Return throws out Lake House (+Z). */
  launchLeg: FlightLeg;
  launchFraming: LaunchFraming;
  /** When present, starts with the 3D reverse-unfold cutscene on the desk to read the delivered plane! */
  incomingNote?: PaperNote | null;
  /** Optional initial draft when entering directly into write & fold mode. */
  initialNote?: PaperNote | null;
  onNoteChanged?: (note: PaperNote) => void;
  /** Invoked when the recipient finishes reading and grabs a fresh sheet to write & fold a reply. */
  onStartReply?: (replySeed: PaperNote, nextLeg: FlightLeg) => LaunchFraming;
  /** Invoked right before the throw moves the interior room into the outdoor world so exterior facade hides cleanly. */
  onBeginOutdoorThrow?: (leg: FlightLeg) => void;
  resize(): void;
  renderWorld(elapsed: number, bloom: number): void;
  done(): void;
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable;
}

// Use the playable dart's own wing surfaces, underside and paper edges.
// The hinge runs from the nose to the raised shoulder on each side.
function wingHinges(plane: PaperPlane) {
  const surfaces = plane.visualRoot.children
    .filter((child): child is THREE.Mesh => child instanceof THREE.Mesh)
    .map(({ geometry }) => ({ geometry, rest: geometry.getAttribute('position').clone() }));
  const nose = new V(0, 0.16, -1.28);
  const point = new V();
  let flat = true;
  return (left: number, right: number) => {
    if (flat && !left && !right) return;
    flat = !left && !right;
    const axes = [-1, 1].map((s) => new V(0.145 * s, 0.055, 0.66).sub(nose).normalize());
    for (const { geometry, rest } of surfaces) {
      const pos = geometry.getAttribute('position');
      for (let i = 0; i < rest.count; i++) {
        point.fromBufferAttribute(rest, i);
        if (Math.abs(point.x) > 0.16) {
          const positive = point.x > 0;
          point
            .sub(nose)
            .applyAxisAngle(axes[positive ? 1 : 0], positive ? right : -left)
            .add(nose);
        }
        pos.setXYZ(i, point.x, point.y, point.z);
      }
      pos.needsUpdate = true;
      geometry.computeVertexNormals();
      geometry.computeBoundingSphere();
    }
  };
}

interface IntroNoteComposer {
  panel: HTMLElement;
  toggle: HTMLButtonElement;
  setLeg(leg: FlightLeg): void;
  setDraft(note: PaperNote): void;
  setAvailable(visible: boolean): void;
  setOpen(open: boolean): void;
  isOpen(): boolean;
  focusBody(): void;
  dispose(): void;
}

function createIntroNoteComposer(
  initialNote: PaperNote | null | undefined,
  initialLeg: FlightLeg,
  onLiveChange: (liveNote: PaperNote, cleanNote: PaperNote) => void,
): IntroNoteComposer {
  const seed = sanitizeNote(initialNote ?? {});
  let leg: FlightLeg = initialLeg;
  let available = false;
  let open = false;
  let feedbackTimer: number | null = null;

  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'intro-note-toggle';
  toggle.textContent = hasNoteContent(seed) ? 'Edit / Share note' : 'Write a message';
  toggle.hidden = true;

  const panel = document.createElement('section');
  panel.className = 'intro-note-panel';
  panel.setAttribute('aria-label', 'Write a message on the paper');
  panel.hidden = true;

  panel.innerHTML = `
    <div class="paper-stripes" aria-hidden="true"></div>
    <div class="intro-note-head">
      <div>
        <p class="intro-eyebrow" data-intro-note="eyebrow">Message on the paper</p>
        <h2 class="intro-note-title" data-intro-note="title">Write before you fold</h2>
      </div>
      <button type="button" class="icon-close" data-intro-note="close" aria-label="Hide message panel">&times;</button>
    </div>
    <div class="intro-row">
      <label class="field-label">
        <span>To</span>
        <input type="text" maxlength="40" placeholder="Friend's name" autocomplete="off" data-intro-note="to" />
      </label>
      <label class="field-label">
        <span>From</span>
        <input type="text" maxlength="40" placeholder="Your name" autocomplete="off" data-intro-note="from" />
      </label>
    </div>
    <label class="field-label field-body">
      <div class="field-meta">
        <span>Your note</span>
        <span class="char-count" data-intro-note="count">0 / 260</span>
      </div>
      <textarea rows="3" maxlength="260" placeholder="Type a note onto the sheet... then fold &amp; fly it to the Lake House window!" data-intro-note="body"></textarea>
    </label>
    <p class="intro-note-tip" data-intro-note="tip">Your words appear live on the paper and fold inside.</p>
    <div class="intro-actions">
      <button type="button" class="btn-secondary" data-intro-note="copy">Copy Share Link</button>
      <button type="button" class="btn-primary" data-intro-note="done">Done</button>
    </div>
    <p class="share-feedback" aria-live="polite" data-intro-note="feedback"></p>
  `;

  document.body.append(panel, toggle);

  const eyebrowEl = panel.querySelector<HTMLElement>('[data-intro-note="eyebrow"]')!;
  const titleEl = panel.querySelector<HTMLElement>('[data-intro-note="title"]')!;
  const tipEl = panel.querySelector<HTMLElement>('[data-intro-note="tip"]')!;
  const toInput = panel.querySelector<HTMLInputElement>('[data-intro-note="to"]')!;
  const fromInput = panel.querySelector<HTMLInputElement>('[data-intro-note="from"]')!;
  const bodyInput = panel.querySelector<HTMLTextAreaElement>('[data-intro-note="body"]')!;
  const countEl = panel.querySelector<HTMLElement>('[data-intro-note="count"]')!;
  const copyBtn = panel.querySelector<HTMLButtonElement>('[data-intro-note="copy"]')!;
  const doneBtn = panel.querySelector<HTMLButtonElement>('[data-intro-note="done"]')!;
  const closeBtn = panel.querySelector<HTMLButtonElement>('[data-intro-note="close"]')!;
  const feedbackEl = panel.querySelector<HTMLElement>('[data-intro-note="feedback"]')!;

  const syncLegCopy = () => {
    const isReturn = leg === 'return';
    eyebrowEl.textContent = isReturn ? 'Fresh paper · Lake House' : 'Message on the paper';
    titleEl.textContent = isReturn ? 'Write your reply to fold' : 'Write before you fold';
    bodyInput.placeholder = isReturn
      ? 'Write your reply onto the fresh sheet... then fold & fly it back to the Start House window!'
      : 'Type a note onto the sheet... then fold & fly it to the Lake House window!';
    tipEl.textContent = isReturn
      ? 'Fold the reply & fly it back to the Start House window to deliver.'
      : 'Your words appear live on the paper and fold inside.';
    copyBtn.textContent = isReturn ? 'Copy Reply Link' : 'Copy Share Link';
  };

  const setDraft = (note: PaperNote) => {
    const clean = sanitizeNote(note);
    toInput.value = clean.to;
    fromInput.value = clean.from;
    bodyInput.value = clean.body;
    countEl.textContent = `${clean.body.length} / 260`;
    toggle.textContent = hasNoteContent(clean) ? 'Edit / Share note' : 'Write a message';
    feedbackEl.textContent = '';
  };

  setDraft(seed);
  syncLegCopy();

  const getLiveNote = (): PaperNote => ({
    to: toInput.value.slice(0, 40),
    body: bodyInput.value.slice(0, 260),
    from: fromInput.value.slice(0, 40),
    leg,
  });

  const syncVisibility = () => {
    toggle.hidden = !available || open;
    panel.hidden = !(available && open);
    toggle.setAttribute('aria-expanded', String(available && open));
  };

  const showFeedback = (message: string, warn = false) => {
    feedbackEl.textContent = message;
    feedbackEl.style.color = warn ? '#b53a24' : '#216e32';
    if (feedbackTimer !== null) window.clearTimeout(feedbackTimer);
    feedbackTimer = window.setTimeout(() => {
      feedbackEl.textContent = '';
    }, 4500);
  };

  const handleInput = () => {
    const live = getLiveNote();
    const clean = sanitizeNote(live);
    countEl.textContent = `${live.body.length} / 260`;
    toggle.textContent = hasNoteContent(clean) ? 'Edit / Share note' : 'Write a message';
    onLiveChange(live, clean);
  };

  toInput.addEventListener('input', handleInput);
  fromInput.addEventListener('input', handleInput);
  bodyInput.addEventListener('input', handleInput);

  const setOpen = (next: boolean) => {
    open = next;
    syncVisibility();
  };

  toggle.addEventListener('click', () => {
    setOpen(!open);
    if (open) bodyInput.focus();
  });

  closeBtn.addEventListener('click', () => setOpen(false));
  doneBtn.addEventListener('click', () => {
    (document.activeElement as HTMLElement | null)?.blur();
    setOpen(false);
  });

  copyBtn.addEventListener('click', async () => {
    const clean = sanitizeNote(getLiveNote());
    if (!hasNoteContent(clean)) {
      showFeedback('Type a short message first to create your link.', true);
      bodyInput.focus();
      return;
    }
    const shareUrl = buildShareUrl(clean);
    try {
      window.history.replaceState(null, '', shareUrl);
    } catch {
      // Ignore history restrictions in sandboxed iframes
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      showFeedback('Link copied! Now fold & fly to deliver, or share right away.');
    } catch {
      showFeedback('Link added to address bar — copy the URL to send!');
    }
  });

  return {
    panel,
    toggle,
    setLeg(nextLeg: FlightLeg) {
      leg = nextLeg;
      syncLegCopy();
    },
    setDraft,
    setAvailable(visible: boolean) {
      if (available === visible) return;
      available = visible;
      if (!visible) open = false;
      syncVisibility();
    },
    setOpen,
    isOpen: () => available && open,
    focusBody() {
      bodyInput.focus();
    },
    dispose() {
      if (feedbackTimer !== null) window.clearTimeout(feedbackTimer);
      panel.remove();
      toggle.remove();
    },
  };
}

interface UnfoldReaderOverlay {
  panel: HTMLElement;
  statusBanner: HTMLElement;
  showStatus(text: string): void;
  hideStatus(): void;
  showLetter(note: PaperNote): void;
  hideLetter(): void;
  dispose(): void;
}

function createUnfoldReaderOverlay(
  onWriteReply: () => void,
  onJustFly: () => void,
): UnfoldReaderOverlay {
  const statusBanner = document.createElement('div');
  statusBanner.className = 'fold-label';
  statusBanner.setAttribute('role', 'status');
  statusBanner.hidden = true;

  const panel = document.createElement('section');
  panel.className = 'intro-read-panel';
  panel.setAttribute('aria-label', 'Unfolded paper plane message');
  panel.hidden = true;

  panel.innerHTML = `
    <div class="paper-stripes" aria-hidden="true"></div>
    <p class="intro-eyebrow" data-unfold="stamp">Delivered to the Lake House</p>
    <h2 class="unfold-greeting" data-unfold="greeting">Hello,</h2>
    <p class="unfold-body" data-unfold="body"></p>
    <p class="unfold-signature" data-unfold="signature"></p>
    <p class="intro-note-tip" data-unfold="hint">Grab a fresh sheet of paper to write a reply and fly it back!</p>
    <div class="intro-actions">
      <button type="button" class="btn-secondary" data-unfold="fly">Just Glide</button>
      <button type="button" class="btn-primary" data-unfold="reply">Write a Reply</button>
    </div>
  `;

  document.body.append(statusBanner, panel);

  const stampEl = panel.querySelector<HTMLElement>('[data-unfold="stamp"]')!;
  const greetingEl = panel.querySelector<HTMLElement>('[data-unfold="greeting"]')!;
  const bodyEl = panel.querySelector<HTMLElement>('[data-unfold="body"]')!;
  const sigEl = panel.querySelector<HTMLElement>('[data-unfold="signature"]')!;
  const hintEl = panel.querySelector<HTMLElement>('[data-unfold="hint"]')!;
  const replyBtn = panel.querySelector<HTMLButtonElement>('[data-unfold="reply"]')!;
  const flyBtn = panel.querySelector<HTMLButtonElement>('[data-unfold="fly"]')!;

  replyBtn.addEventListener('click', onWriteReply);
  flyBtn.addEventListener('click', onJustFly);

  return {
    panel,
    statusBanner,
    showStatus(text: string) {
      statusBanner.innerText = text;
      statusBanner.hidden = false;
    },
    hideStatus() {
      statusBanner.hidden = true;
    },
    showLetter(note: PaperNote) {
      const clean = sanitizeNote(note);
      const isReturn = clean.leg === 'return';
      stampEl.textContent = isReturn
        ? 'Reply Returned to the Start House'
        : 'Delivered to the Lake House';
      greetingEl.textContent = clean.to ? `Dear ${clean.to},` : 'A paper plane arrived,';
      bodyEl.textContent = clean.body;
      sigEl.textContent = clean.from ? `— ${clean.from}` : '';
      sigEl.classList.toggle('is-hidden', !clean.from);
      hintEl.textContent = isReturn
        ? 'Grab a fresh sheet to write back & fly across the lake again!'
        : 'Grab a fresh sheet to write a reply & fly it back to the Start House!';
      replyBtn.textContent = isReturn ? 'Write Back (New Paper)' : 'Write a Reply';
      statusBanner.hidden = true;
      panel.hidden = false;
    },
    hideLetter() {
      panel.hidden = true;
    },
    dispose() {
      statusBanner.remove();
      panel.remove();
    },
  };
}

export function playIntro({
  renderer,
  world,
  camera,
  plane,
  launchLeg,
  launchFraming,
  incomingNote,
  initialNote,
  onNoteChanged,
  onStartReply,
  onBeginOutdoorThrow,
  resize,
  renderWorld,
  done,
}: IntroContext) {
  const studio = new THREE.Scene();
  const room = new THREE.Group();
  studio.add(room);
  const pose = buildRoom(room, studio);
  const { paper, update, setMessage, disposeTexture } = createSheet();
  studio.add(paper);

  const wings = wingHinges(plane);
  const dart = plane.group;
  const local = new V();
  const view = new THREE.PerspectiveCamera(45, 1, 0.04, 100);
  const menu = camera.clone();
  const roomQuat = new THREE.Quaternion();
  const throwQuat = new THREE.Quaternion();
  const throwEuler = new THREE.Euler(0, 0, 0, 'YXZ');

  let activeLeg: FlightLeg = launchLeg;
  let framing: LaunchFraming = launchFraming;
  let stopped = false;
  let frame = 0;
  let previous = 0;
  let outdoorThrowNotified = false;

  // Mode state machine:
  // - 'unfolding': 3D reverse-unfold cutscene (t: 12.7 -> 3.85) on desk when opening a shared link
  // - 'reading': Flat sheet with sender's ink revealed on the desk + "Write a Reply" card
  // - 'fold': Normal bedroom intro (write live onto flat sheet -> 8 folds -> throw out window!)
  const deliveredNote = incomingNote && hasNoteContent(incomingNote) ? sanitizeNote(incomingNote) : null;
  let phase: 'unfolding' | 'reading' | 'fold' = deliveredNote ? 'unfolding' : 'fold';
  let elapsed = phase === 'unfolding' ? 12.7 : 0;
  let paperSlideRemaining = 0;
  let composerAutoOpened = false;

  if (deliveredNote) {
    setMessage(deliveredNote);
  } else if (initialNote) {
    setMessage(initialNote);
  }

  const guide = createFoldGuide();
  const skip = document.createElement('button');
  skip.className = 'intro-skip';
  skip.textContent = phase === 'unfolding' ? 'Skip unfold' : 'Skip intro';
  document.body.append(skip);
  document.body.classList.add('introducing');

  function requestRedraw() {
    if (stopped) return;
    if (guide.waiting || phase === 'reading') {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(draw);
    }
  }

  const composer = createIntroNoteComposer(
    deliveredNote ? null : initialNote,
    activeLeg,
    (liveNote, cleanNote) => {
      setMessage(liveNote);
      onNoteChanged?.(cleanNote);
      requestRedraw();
    },
  );

  const reader = createUnfoldReaderOverlay(
    () => beginFreshPaperReply(),
    () => finish(),
  );

  if (phase === 'unfolding' && deliveredNote) {
    const senderLabel = deliveredNote.from ? `From ${deliveredNote.from}` : 'A message arrived';
    reader.showStatus(`Unfolding your paper plane…\n${senderLabel}`);
  }

  function beginFreshPaperReply() {
    if (!deliveredNote) return;
    const nextLeg: FlightLeg = deliveredNote.leg === 'outbound' ? 'return' : 'outbound';
    const replySeed = sanitizeNote({
      to: deliveredNote.from,
      body: '',
      from: deliveredNote.to,
      leg: nextLeg,
    });
    activeLeg = nextLeg;
    if (onStartReply) {
      framing = onStartReply(replySeed, nextLeg);
    }
    reader.hideLetter();
    reader.hideStatus();

    // Slide a fresh clean paper sheet onto the desk pre-addressed to the sender!
    phase = 'fold';
    elapsed = 1.6;
    paperSlideRemaining = 0.36;
    composerAutoOpened = true;
    paper.visible = true;
    if (dart.parent === studio) studio.remove(dart);
    wings(0, 0);

    setMessage(replySeed);
    composer.setLeg(nextLeg);
    composer.setDraft(replySeed);
    composer.setAvailable(true);
    composer.setOpen(window.innerWidth > 680);
    onNoteChanged?.(replySeed);
    skip.textContent = 'Skip intro';

    previous = performance.now();
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(draw);
  }

  function renderStudioAtDesk(t: number, slideOffsetZ = 0) {
    paper.position.set(0, 0, slideOffsetZ);
    const hands = update(Math.min(t, 10.25));
    const lift = ease(t, 13, 14.45);
    const launch = ease(t, 14.45, 15.2);
    local.set(
      0.64 * lift - 0.36 * launch,
      0.44 + 1.3 * lift + 0.26 * launch,
      0.58 * lift - 2.42 * launch,
    );

    if (t >= 10.25) {
      paper.visible = false;
      if (t < 13 && dart.parent !== studio) studio.add(dart);
      const left = 1.46 * (1 - ease(t, 10.5, 11.5));
      const right = 1.46 * (1 - ease(t, 11.7, 12.7));
      wings(left, right);
      dart.position.copy(local);
      dart.rotation.set(0.12 * lift - 0.16 * launch, 0, -0.11 * lift, 'YXZ');
      hands.forEach((hand, i) => {
        const side = i ? 1 : -1;
        hand
          .set(side * 1.12, -0.05, 0.59)
          .sub(new V(0, 0.16, -1.28))
          .applyAxisAngle(new V(side * 0.145, -0.105, 1.94).normalize(), i ? right : -left)
          .add(new V(0, 0.16, -1.28))
          .add(local);
        hand.y += 0.08;
      });
    } else {
      paper.visible = true;
      if (dart.parent === studio) studio.remove(dart);
      wings(0, 0);
    }

    hands[0].lerp(new V(-1.52, 0.14, 1.35), ease(t, 12.7, 13.3));
    const grip = new V(0.09, -0.32, 0.42).applyEuler(dart.rotation).add(local);
    hands[1].lerp(grip, ease(t, 12.7, 13.28));
    hands[1].lerp(new V(0.49, 1.56, -0.12), ease(t, 14.65, 15.16));
    hands[1].lerp(new V(1.18, 0.24, 1.28), ease(t, 15.2, 16.45));
    pose(t, hands);

    view.aspect = camera.aspect;
    const narrow = Math.max(0, 1 - camera.aspect);
    view.fov = 46 + 34 * narrow;
    view.updateProjectionMatrix();

    if (t < 1.45) {
      view.position.set(0.38, 3.15, -2.42);
      view.lookAt(0, 1.68 - 0.32 * t, 1.44);
    } else {
      const angle = t < 10.25 ? 0.47 * ease(t, 8.4, 10.1) : 0.72;
      view.position.set(
        0.01 + 4.9 * Math.sin(angle),
        4.95 * Math.cos(angle),
        t < 10.25 ? -0.94 : -0.38,
      );
      view.lookAt(0, t < 10.25 ? 0.19 : 0.51, 0);
    }

    renderer.render(studio, view);
  }

  function finishUnfoldCutscene() {
    if (phase !== 'unfolding' || !deliveredNote) return;
    phase = 'reading';
    elapsed = 3.85;
    skip.textContent = 'Skip to valley';
    reader.showLetter(deliveredNote);
    requestRedraw();
  }

  function draw(now: number) {
    const dt = previous ? Math.min(0.28, (now - previous) / 1000) : 0;
    previous = now;
    resize();

    // === PHASE 1: 3D Reverse-Unfold Cutscene on the Desk ===
    if (phase === 'unfolding') {
      // Unfold briskly & cinematically from t = 12.7 -> 3.85 (~3.1 seconds total!)
      elapsed = Math.max(3.85, elapsed - dt * 2.85);
      renderStudioAtDesk(elapsed);
      if (elapsed <= 3.85) {
        finishUnfoldCutscene();
        return;
      }
      frame = requestAnimationFrame(draw);
      return;
    }

    // === PHASE 2: Reading the Unfolded Paper Flat on the Desk ===
    if (phase === 'reading') {
      renderStudioAtDesk(3.85);
      return;
    }

    // === PHASE 3: Fresh Paper Write -> Interactive 8-Step Fold -> Window Throw ===
    if (paperSlideRemaining > 0) {
      paperSlideRemaining = Math.max(0, paperSlideRemaining - dt);
      const slideT = paperSlideRemaining / 0.36;
      const slideZ = slideT * slideT * 1.45;
      renderStudioAtDesk(1.6, slideZ);
      if (paperSlideRemaining > 0) {
        frame = requestAnimationFrame(draw);
        return;
      }
    }

    if (dt > 0) {
      elapsed = Math.min(guide.stopTime, elapsed + dt);
    }
    const t = elapsed;

    // Offer the non-blocking message composer while the paper is on the desk (t in [1.45, 12.8))
    const canCompose = t >= 1.45 && t < 12.8;
    composer.setAvailable(canCompose);
    if (canCompose && !composerAutoOpened && t >= 1.6) {
      composerAutoOpened = true;
      if (window.innerWidth > 680) {
        composer.setOpen(true);
      }
    }

    if (t < 13) {
      renderStudioAtDesk(t, 0);
      if (t === guide.stopTime) {
        guide.show(view, renderer.domElement);
        return;
      }
    } else {
      // Outdoor window throw! Works identically for Start House (-Z) AND Lake House (+Z)!
      const isReturn = activeLeg === 'return';
      const roomYaw = isReturn ? Math.PI : 0;
      roomQuat.setFromAxisAngle(UP, roomYaw);
      const origin = framing.planeStart.clone().add(new V(0, -2, isReturn ? -11.5 : 11.5));

      if (!outdoorThrowNotified) {
        outdoorThrowNotified = true;
        onBeginOutdoorThrow?.(activeLeg);
      }

      const hands = update(10.25);
      const lift = ease(t, 13, 14.45);
      const launch = ease(t, 14.45, 15.2);
      const flight = THREE.MathUtils.clamp((t - 15.2) / 2.5, 0, 1);
      const settle = 1 - (1 - flight) ** 2;
      local.set(
        0.64 * lift - 0.36 * launch,
        0.44 + 1.3 * lift + 0.26 * launch,
        0.58 * lift - 2.42 * launch,
      );
      hands[0].lerp(new V(-1.52, 0.14, 1.35), ease(t, 12.7, 13.3));
      const grip = new V(0.09, -0.32, 0.42)
        .applyEuler(new THREE.Euler(0.12 * lift - 0.16 * launch, 0, -0.11 * lift, 'YXZ'))
        .add(local);
      hands[1].lerp(grip, ease(t, 12.7, 13.28));
      hands[1].lerp(new V(0.49, 1.56, -0.12), ease(t, 14.65, 15.16));
      hands[1].lerp(new V(1.18, 0.24, 1.28), ease(t, 15.2, 16.45));
      pose(t, hands);

      view.aspect = camera.aspect;
      const narrow = Math.max(0, 1 - camera.aspect);
      view.fov = 46 + 34 * narrow;
      view.updateProjectionMatrix();

      if (room.parent !== world) {
        world.add(room, dart);
        room.position.copy(origin);
        room.rotation.set(0, roomYaw, 0);
      }

      const time = t - 13;
      const idleAnchor = isReturn
        ? {
            position: framing.planeStart,
            yaw: framing.planeYaw,
            pitch: framing.planePitch,
            roll: framing.planeRoll,
          }
        : undefined;
      plane.updateFlight(0, time, { turn: 0, pitch: 0, boost: false }, false, false, idleAnchor);
      const idle = dart.quaternion.clone();

      const worldLocal = local.clone().applyQuaternion(roomQuat).add(origin);
      dart.position.copy(worldLocal).lerp(plane.position, settle);
      throwEuler.set(0.12 * lift - 0.16 * launch, roomYaw, -0.11 * lift, 'YXZ');
      throwQuat.setFromEuler(throwEuler);
      dart.quaternion.copy(throwQuat).slerp(idle, settle);
      plane.setTrailStrength(ease(flight, 0.67, 1));
      plane.contactShadowMesh.visible = flight > 0.65;

      const orbit = ease(t, 13.1, 15.1);
      const angle = (1 - orbit) * 1.26 + 0.35 - 0.28 * ease(t, 15.16, 15.85);
      const distance = 4.55 + narrow * 2 * ease(t, 14.8, 15.5);
      const focus = dart.position.clone();
      focus.y += 0.77 * (1 - lift);
      focus.z += (isReturn ? -0.68 : 0.68) * (1 - lift);

      const camOffset = new V(Math.sin(angle) * distance, 1.19, Math.cos(angle) * distance).applyQuaternion(
        roomQuat,
      );
      camera.position.copy(focus).add(camOffset);
      camera.lookAt(focus);

      const match = ease(flight, 0.1, 1);
      menu.position.copy(framing.cameraStart);
      menu.lookAt(framing.cameraLookAt);
      camera.position.lerp(menu.position, match);
      camera.quaternion.slerp(menu.quaternion, match);
      camera.fov = THREE.MathUtils.lerp(view.fov, camera.aspect < 1 ? 58 : 47, match);
      camera.updateProjectionMatrix();

      room.visible = isReturn
        ? camera.position.z < origin.z + 2.96
        : camera.position.z > origin.z - 2.96;

      renderWorld(time, ease(t, 17.7, 18.1));
      if (t >= 18.1) return finish();
    }

    frame = requestAnimationFrame(draw);
  }

  function resume() {
    if (phase !== 'fold' || !guide.waiting) return;
    composer.setOpen(false);
    cancelAnimationFrame(frame);
    guide.activate();
    previous = performance.now();
    frame = requestAnimationFrame(draw);
  }

  window.addEventListener('resize', requestRedraw);
  guide.line.onclick = resume;

  function key(e: KeyboardEvent) {
    if (isEditableElement(e.target) || isEditableElement(document.activeElement)) {
      if (e.key === 'Escape') {
        (document.activeElement as HTMLElement | null)?.blur();
        composer.setOpen(false);
        e.stopImmediatePropagation();
      }
      return;
    }
    if (e.key === 'Tab') return;
    e.stopImmediatePropagation();
    if (e.key === 'Escape') {
      if (phase === 'unfolding') finishUnfoldCutscene();
      else finish();
      return;
    }
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (e.repeat) return;
      if (e.target === skip) {
        if (phase === 'unfolding') finishUnfoldCutscene();
        else finish();
      } else if (e.target === composer.toggle) {
        composer.setOpen(!composer.isOpen());
      } else if (phase === 'unfolding') {
        finishUnfoldCutscene();
      } else if (phase === 'fold') {
        resume();
      }
    }
  }

  function cleanup() {
    stopped = true;
    cancelAnimationFrame(frame);
    window.removeEventListener('keydown', key, true);
    document.body.classList.remove('introducing');
    window.removeEventListener('resize', requestRedraw);
    guide.dispose();
    composer.dispose();
    reader.dispose();
    skip.remove();
    wings(0, 0);
    if (dart.parent !== world) world.add(dart);
    plane.setTrailStrength(1);
    plane.contactShadowMesh.visible = true;
    room.rotation.set(0, 0, 0);
    studio.add(room);
    disposeTexture();
    const resources = new Set<THREE.BufferGeometry | THREE.Material>();
    studio.traverse((node) => {
      if (node instanceof THREE.Mesh) {
        resources.add(node.geometry);
        resources.add(node.material);
      }
      if (node instanceof THREE.DirectionalLight) node.shadow.dispose();
    });
    resources.forEach((resource) => resource.dispose());
  }

  function finish() {
    if (stopped) return;
    cleanup();
    done();
  }

  skip.onclick = () => {
    if (phase === 'unfolding') finishUnfoldCutscene();
    else finish();
  };

  window.addEventListener('keydown', key, true);
  frame = requestAnimationFrame(draw);
  return { finish, cleanup };
}

void LANDMARK_COORDS;
