import { createFoldGuide } from './FoldGuide';
import * as THREE from 'three';
import type { PaperPlane } from '../entities/PaperPlane';
import {
  buildShareUrl,
  hasNoteContent,
  sanitizeNote,
  type PaperNote,
} from '../utils/messageLink';
import { LANDMARK_COORDS } from '../world/WorldFields';
import { createSheet } from './FoldingSheet';
import { buildRoom } from './IntroRoom';

const ease = THREE.MathUtils.smoothstep;
const V = THREE.Vector3;

export interface IntroContext {
  renderer: THREE.WebGLRenderer;
  camera: THREE.PerspectiveCamera;
  world: THREE.Scene;
  plane: PaperPlane;
  initialNote?: PaperNote | null;
  onNoteChanged?: (note: PaperNote) => void;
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
  setAvailable(visible: boolean): void;
  setOpen(open: boolean): void;
  isOpen(): boolean;
  dispose(): void;
}

function createIntroNoteComposer(
  initialNote: PaperNote | null | undefined,
  onLiveChange: (liveNote: PaperNote, cleanNote: PaperNote) => void,
): IntroNoteComposer {
  const seed = sanitizeNote(initialNote ?? {});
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
        <p class="intro-eyebrow">Message on the paper</p>
        <h2 class="intro-note-title">Write before you fold</h2>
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
      <textarea rows="3" maxlength="260" placeholder="Type a note onto the sheet... then fold it up &amp; send the link!" data-intro-note="body"></textarea>
    </label>
    <p class="intro-note-tip">Your words appear live on the paper and fold inside.</p>
    <div class="intro-actions">
      <button type="button" class="btn-secondary" data-intro-note="copy">Copy Share Link</button>
      <button type="button" class="btn-primary" data-intro-note="done">Done</button>
    </div>
    <p class="share-feedback" aria-live="polite" data-intro-note="feedback"></p>
  `;

  document.body.append(panel, toggle);

  const toInput = panel.querySelector<HTMLInputElement>('[data-intro-note="to"]')!;
  const fromInput = panel.querySelector<HTMLInputElement>('[data-intro-note="from"]')!;
  const bodyInput = panel.querySelector<HTMLTextAreaElement>('[data-intro-note="body"]')!;
  const countEl = panel.querySelector<HTMLElement>('[data-intro-note="count"]')!;
  const copyBtn = panel.querySelector<HTMLButtonElement>('[data-intro-note="copy"]')!;
  const doneBtn = panel.querySelector<HTMLButtonElement>('[data-intro-note="done"]')!;
  const closeBtn = panel.querySelector<HTMLButtonElement>('[data-intro-note="close"]')!;
  const feedbackEl = panel.querySelector<HTMLElement>('[data-intro-note="feedback"]')!;

  toInput.value = seed.to;
  fromInput.value = seed.from;
  bodyInput.value = seed.body;
  countEl.textContent = `${seed.body.length} / 260`;

  const getLiveNote = (): PaperNote => ({
    to: toInput.value.slice(0, 40),
    body: bodyInput.value.slice(0, 260),
    from: fromInput.value.slice(0, 40),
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
      showFeedback('Link copied! Now fold the plane or send the link.');
    } catch {
      showFeedback('Link added to address bar — copy the URL to send!');
    }
  });

  return {
    panel,
    toggle,
    setAvailable(visible: boolean) {
      if (available === visible) return;
      available = visible;
      if (!visible) open = false;
      syncVisibility();
    },
    setOpen,
    isOpen: () => available && open,
    dispose() {
      if (feedbackTimer !== null) window.clearTimeout(feedbackTimer);
      panel.remove();
      toggle.remove();
    },
  };
}

export function playIntro({
  renderer,
  world,
  camera,
  plane,
  initialNote,
  onNoteChanged,
  resize,
  renderWorld,
  done,
}: IntroContext) {
  const studio = new THREE.Scene();
  const room = new THREE.Group();
  studio.add(room);
  const pose = buildRoom(room, studio);
  const { paper, update, setMessage, disposeTexture } = createSheet();
  if (initialNote) setMessage(initialNote);
  studio.add(paper);
  const wings = wingHinges(plane);
  const dart = plane.group;
  const origin = LANDMARK_COORDS.planeStart.clone().add(new V(0, -2, 11.5));
  const local = new V();
  const view = new THREE.PerspectiveCamera(45, 1, 0.04, 100);
  const menu = camera.clone();
  let stopped = false;
  let frame = 0;
  let elapsed = 0;
  let previous = 0;
  let composerAutoOpened = false;

  const guide = createFoldGuide();
  const skip = document.createElement('button');
  skip.className = 'intro-skip';
  skip.textContent = 'Skip intro';
  document.body.append(skip);
  document.body.classList.add('introducing');

  function redraw() {
    if (stopped) return;
    if (guide.waiting) {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(draw);
    }
  }

  const composer = createIntroNoteComposer(initialNote, (liveNote, cleanNote) => {
    setMessage(liveNote);
    onNoteChanged?.(cleanNote);
    redraw();
  });

  function draw(now: number) {
    // Shader compilation on the first outdoor frame must not skip the throw.
    if (previous) elapsed = Math.min(guide.stopTime, elapsed + Math.min(0.28, (now - previous) / 1000));
    previous = now;
    const t = elapsed;
    resize();
    const hands = update(Math.min(t, 10.25));
    const lift = ease(t, 13, 14.45);
    const launch = ease(t, 14.45, 15.2);
    const flight = THREE.MathUtils.clamp((t - 15.2) / 2.5, 0, 1);
    const settle = 1 - (1 - flight) ** 2;
    local.set(0.64 * lift - 0.36 * launch, 0.44 + 1.3 * lift + 0.26 * launch, 0.58 * lift - 2.42 * launch);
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

    // Offer the non-blocking message composer while the paper is on the desk (t in [1.45, 12.8))
    const canCompose = t >= 1.45 && t < 12.8;
    composer.setAvailable(canCompose);
    if (canCompose && !composerAutoOpened && t >= 1.6) {
      composerAutoOpened = true;
      // Open cleanly beside the desk on desktop; keep compact bottom-left pill on narrow mobile screens
      if (window.innerWidth > 680) {
        composer.setOpen(true);
      }
    }

    if (t < 13) {
      if (t < 1.45) {
        view.position.set(0.38, 3.15, -2.42);
        view.lookAt(0, 1.68 - 0.32 * t, 1.44);
      } else {
        const angle = t < 10.25 ? 0.47 * ease(t, 8.4, 10.1) : 0.72;
        view.position.set(0.01 + 4.9 * Math.sin(angle), 4.95 * Math.cos(angle), t < 10.25 ? -0.94 : -0.38);
        view.lookAt(0, t < 10.25 ? 0.19 : 0.51, 0);
      }
      renderer.render(studio, view);
      if (t === guide.stopTime) {
        guide.show(view, renderer.domElement);
        return;
      }
    } else {
      if (room.parent !== world) {
        world.add(room, dart);
        room.position.copy(origin);
      }
      // Evaluate the actual idle pose and its trails at the same world time
      // the game loop will continue from, then approach it from the window.
      const time = t - 13;
      plane.updateFlight(0, time, { turn: 0, pitch: 0, boost: false }, false, false);
      const idle = dart.quaternion.clone();
      dart.position.copy(local).add(origin).lerp(plane.position, settle);
      dart.rotation.set(0.12 * lift - 0.16 * launch, 0, -0.11 * lift, 'YXZ');
      dart.quaternion.slerp(idle, settle);
      plane.setTrailStrength(ease(flight, 0.67, 1));
      plane.contactShadowMesh.visible = flight > 0.65;

      const orbit = ease(t, 13.1, 15.1);
      const angle = (1 - orbit) * 1.26 + 0.35 - 0.28 * ease(t, 15.16, 15.85);
      const distance = 4.55 + narrow * 2 * ease(t, 14.8, 15.5);
      const focus = dart.position.clone();
      focus.y += 0.77 * (1 - lift);
      focus.z += 0.68 * (1 - lift);
      camera.position.copy(focus).add(new V(Math.sin(angle) * distance, 1.19, Math.cos(angle) * distance));
      camera.lookAt(focus);
      const match = ease(flight, 0.1, 1);
      menu.position.copy(LANDMARK_COORDS.cameraStart);
      menu.lookAt(LANDMARK_COORDS.cameraLookAt);
      camera.position.lerp(menu.position, match);
      camera.quaternion.slerp(menu.quaternion, match);
      camera.fov = THREE.MathUtils.lerp(view.fov, camera.aspect < 1 ? 58 : 47, match);
      camera.updateProjectionMatrix();
      room.visible = camera.position.z > origin.z - 2.96;
      // The bloom pass can flash on close foreground geometry during the move.
      // Restore the menu glow after reaching the reference camera.
      renderWorld(time, ease(t, 17.7, 18.1));
      if (t >= 18.1) return finish();
    }
    frame = requestAnimationFrame(draw);
  }

  function resume() {
    if (!guide.waiting) return;
    // Tuck the composer panel neatly into the bottom-left pill once folding starts
    composer.setOpen(false);
    cancelAnimationFrame(frame);
    guide.activate();
    previous = performance.now();
    frame = requestAnimationFrame(draw);
  }

  window.addEventListener('resize', redraw);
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
    if (e.key === 'Escape') finish();
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (e.repeat) return;
      if (e.target === skip) finish();
      else if (e.target === composer.toggle) composer.setOpen(!composer.isOpen());
      else resume();
    }
  }

  function cleanup() {
    stopped = true;
    cancelAnimationFrame(frame);
    window.removeEventListener('keydown', key, true);
    document.body.classList.remove('introducing');
    window.removeEventListener('resize', redraw);
    guide.dispose();
    composer.dispose();
    skip.remove();
    wings(0, 0);
    if (dart.parent !== world) world.add(dart);
    plane.setTrailStrength(1);
    plane.contactShadowMesh.visible = true;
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

  skip.onclick = finish;
  window.addEventListener('keydown', key, true);
  frame = requestAnimationFrame(draw);
  return { finish, cleanup };
}
