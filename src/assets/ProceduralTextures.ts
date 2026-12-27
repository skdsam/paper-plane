import * as THREE from 'three';
import type { PaperNote } from '../utils/messageLink';
import { createSeededRandom } from '../utils/random';

export interface PaperTextureBundle {
  albedo: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
  paintMessage: (note: PaperNote | null) => void;
}

export interface StoneTextureBundle {
  albedo: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
}

export interface RoofTextureBundle {
  albedo: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
}

function makeCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas context unavailable');
  return [canvas, ctx];
}

function configureTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  repeatX = 1,
  repeatY = 1,
  wrap = true,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * High-craft paper texture bundle inspired by 3d-paper-material:
 * - Warm cotton-rag white albedo with organic formation clouds, subtle fold crease toning,
 *   and the signature dual crimson stripes near the right wingtip (u > 0.72).
 * - Fine fiber & paper-tooth micro bump map.
 * - Subtle matte roughness variation.
 */
export function createPaperTextures(seed = 101): PaperTextureBundle {
  const size = 1024;
  const rng = createSeededRandom(seed);

  const [albedoCanvas, aCtx] = makeCanvas(size, size);
  const [bumpCanvas, bCtx] = makeCanvas(size, size);
  const [roughCanvas, rCtx] = makeCanvas(size, size);

  // Base crisp warm-white paper stock
  aCtx.fillStyle = '#f8f9fc';
  aCtx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  rCtx.fillStyle = '#cfcfcf';
  rCtx.fillRect(0, 0, size, size);

  // Soft paper formation clouds (organic pulp density variation)
  for (let i = 0; i < 180; i += 1) {
    const x = rng() * size;
    const y = rng() * size;
    const radius = 24 + rng() * 95;
    const bright = rng() > 0.5;
    const grad = aCtx.createRadialGradient(x, y, 2, x, y, radius);
    grad.addColorStop(0, bright ? 'rgba(255,255,255,0.12)' : 'rgba(205,216,232,0.11)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    aCtx.fillStyle = grad;
    aCtx.fillRect(x - radius, y - radius, radius * 2, radius * 2);

    const bGrad = bCtx.createRadialGradient(x, y, 2, x, y, radius * 0.8);
    bGrad.addColorStop(0, bright ? 'rgba(155,155,155,0.16)' : 'rgba(105,105,105,0.16)');
    bGrad.addColorStop(1, 'rgba(128,128,128,0)');
    bCtx.fillStyle = bGrad;
    bCtx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  }

  // Fine warped cellulose fibers (laid grain + short paper tooth)
  for (let i = 0; i < 2400; i += 1) {
    const x = rng() * size;
    const y = rng() * size;
    const len = 8 + rng() * 26;
    const angle = (rng() - 0.5) * Math.PI * 2;
    const dx = Math.cos(angle) * len;
    const dy = Math.sin(angle) * len;

    aCtx.strokeStyle = rng() > 0.5 ? 'rgba(255,255,255,0.22)' : 'rgba(196,208,224,0.14)';
    aCtx.lineWidth = 0.6 + rng() * 0.9;
    aCtx.beginPath();
    aCtx.moveTo(x, y);
    aCtx.lineTo(x + dx, y + dy);
    aCtx.stroke();

    bCtx.strokeStyle = rng() > 0.5 ? 'rgba(176,176,176,0.28)' : 'rgba(92,92,92,0.25)';
    bCtx.lineWidth = 0.7 + rng() * 1.1;
    bCtx.beginPath();
    bCtx.moveTo(x, y);
    bCtx.lineTo(x + dx, y + dy);
    bCtx.stroke();

    rCtx.strokeStyle = rng() > 0.5 ? 'rgba(232,232,232,0.18)' : 'rgba(182,182,182,0.16)';
    rCtx.lineWidth = 1.0;
    rCtx.beginPath();
    rCtx.moveTo(x, y);
    rCtx.lineTo(x + dx, y + dy);
    rCtx.stroke();
  }

  // Subtle vertical crease shading down center UV (u = 0.5)
  const creaseGrad = aCtx.createLinearGradient(size * 0.46, 0, size * 0.54, 0);
  creaseGrad.addColorStop(0, 'rgba(170,192,222,0)');
  creaseGrad.addColorStop(0.5, 'rgba(165,186,216,0.22)');
  creaseGrad.addColorStop(1, 'rgba(170,192,222,0)');
  aCtx.fillStyle = creaseGrad;
  aCtx.fillRect(size * 0.46, 0, size * 0.08, size);

  // Subtle crease groove in bump map along u = 0.5
  bCtx.strokeStyle = 'rgba(40,40,40,0.55)';
  bCtx.lineWidth = 3;
  bCtx.beginPath();
  bCtx.moveTo(size * 0.5, 0);
  bCtx.lineTo(size * 0.5, size);
  bCtx.stroke();

  // Signature dual crimson/red stripes near right wingtip!
  // UV convention for paper plane top wings:
  //   u = 0.0 (left wingtip) -> 0.5 (center fold) -> 1.0 (right wingtip)
  //   v = 0.0 (trailing edge) -> 1.0 (nose tip)
  // In paper-plane-concept.png, two crisp red stripes run parallel along the right wing near the tip
  // cutting cleanly from the leading edge to the trailing edge (slightly angled parallel to wingtip).
  aCtx.save();
  aCtx.fillStyle = '#d62d20';
  // First (inner) red stripe near right wingtip
  aCtx.beginPath();
  aCtx.moveTo(size * 0.808, 0);
  aCtx.lineTo(size * 0.834, 0);
  aCtx.lineTo(size * 0.880, size);
  aCtx.lineTo(size * 0.854, size);
  aCtx.closePath();
  aCtx.fill();

  // Second (outer) red stripe parallel to the first
  aCtx.beginPath();
  aCtx.moveTo(size * 0.855, 0);
  aCtx.lineTo(size * 0.880, 0);
  aCtx.lineTo(size * 0.926, size);
  aCtx.lineTo(size * 0.901, size);
  aCtx.closePath();
  aCtx.fill();

  // Very slight ink wicking micro-texture along stripe edges
  aCtx.globalCompositeOperation = 'source-atop';
  for (let i = 0; i < 320; i += 1) {
    const x = size * (0.79 + rng() * 0.16);
    const y = rng() * size;
    aCtx.fillStyle = rng() > 0.5 ? 'rgba(255,235,230,0.12)' : 'rgba(140,18,12,0.12)';
    aCtx.fillRect(x, y, 2 + rng() * 4, 1 + rng() * 2);
  }
  aCtx.restore();

  // Inked stripe slightly lowers roughness
  rCtx.save();
  rCtx.fillStyle = 'rgba(165,165,165,0.65)';
  rCtx.beginPath();
  rCtx.moveTo(size * 0.808, 0);
  rCtx.lineTo(size * 0.880, 0);
  rCtx.lineTo(size * 0.926, size);
  rCtx.lineTo(size * 0.854, size);
  rCtx.closePath();
  rCtx.fill();
  rCtx.restore();

  // Preserve crisp clean base stock image so repainting a custom message onto the folded paper is instant!
  const [baseSnapshotCanvas, snapCtx] = makeCanvas(size, size);
  snapCtx.drawImage(albedoCanvas, 0, 0);

  const albedoTex = configureTexture(albedoCanvas, true, 1, 1, false);
  const bumpTex = configureTexture(bumpCanvas, false, 1, 1, false);
  const roughTex = configureTexture(roughCanvas, false, 1, 1, false);

  /**
   * Pens faint, tactile handwritten message lines along the folded paper wings so the player can
   * genuinely glimpse their personal message folded into the plane (while keeping white stock & red stripes crisp!).
   */
  const paintMessage = (note: PaperNote | null): void => {
    aCtx.clearRect(0, 0, size, size);
    aCtx.drawImage(baseSnapshotCanvas, 0, 0);

    if (note && note.body.trim().length > 0) {
      aCtx.save();
      // Subtle translucent slate-indigo fountain ink peeking softly along the left wing panel
      aCtx.fillStyle = 'rgba(42, 62, 102, 0.42)';
      aCtx.font = 'italic 600 22px Georgia, "Times New Roman", serif';
      aCtx.textAlign = 'left';

      const lines: string[] = [];
      if (note.to) lines.push(`Dear ${note.to},`);
      const words = note.body.split(/\s+/);
      let current = '';
      for (const word of words) {
        const next = current ? `${current} ${word}` : word;
        if (next.length > 26 && current) {
          lines.push(current);
          current = word;
        } else {
          current = next;
        }
        if (lines.length >= 5) break;
      }
      if (current && lines.length < 5) lines.push(current);
      if (note.from && lines.length < 6) lines.push(`— ${note.from}`);

      // Paint gently angled along the left folded wing surface (u: 0.16..0.46, v: 0.42..0.80)
      aCtx.translate(size * 0.18, size * 0.56);
      aCtx.rotate(-0.18);
      lines.forEach((line, idx) => {
        aCtx.fillText(line, 0, idx * 30, size * 0.28);
      });
      aCtx.restore();
    }

    albedoTex.needsUpdate = true;
  };

  return {
    albedo: albedoTex,
    bump: bumpTex,
    roughness: roughTex,
    paintMessage,
  };
}

/**
 * Weathered Cotswold limestone / rustic stone wall texture for bridge, cottages, walls, church, windmill.
 */
export function createStoneMasonryTextures(
  baseHex = '#cfc4b2',
  mortarHex = '#8c8376',
  repeatX = 3,
  repeatY = 2,
  seed = 202,
): StoneTextureBundle {
  const size = 512;
  const rng = createSeededRandom(seed);
  const [aCanvas, aCtx] = makeCanvas(size, size);
  const [bCanvas, bCtx] = makeCanvas(size, size);

  aCtx.fillStyle = mortarHex;
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#383838';
  bCtx.fillRect(0, 0, size, size);

  const base = new THREE.Color(baseHex);
  const rows = 10;
  const rowH = size / rows;

  for (let r = 0; r < rows; r += 1) {
    let x = -((r % 2) * 32 + rng() * 14);
    const y = r * rowH;
    while (x < size) {
      const w = 44 + rng() * 54;
      const h = rowH - 4 - rng() * 2;
      const shade = 0.88 + rng() * 0.22;
      const warm = (rng() - 0.5) * 0.06;
      const c = base.clone().multiplyScalar(shade);
      c.r = Math.min(1, Math.max(0, c.r + warm));
      c.b = Math.min(1, Math.max(0, c.b - warm * 0.8));

      const drawBlock = (ox: number) => {
        aCtx.fillStyle = `#${c.getHexString()}`;
        aCtx.beginPath();
        aCtx.roundRect(ox + 2, y + 2, w - 4, h, 4);
        aCtx.fill();

        // Top sunlit bevel highlight on each stone block
        aCtx.fillStyle = 'rgba(255,252,240,0.16)';
        aCtx.fillRect(ox + 4, y + 3, w - 8, 3);

        const bumpVal = Math.floor(155 + rng() * 70);
        bCtx.fillStyle = `rgb(${bumpVal},${bumpVal},${bumpVal})`;
        bCtx.beginPath();
        bCtx.roundRect(ox + 2, y + 2, w - 4, h, 4);
        bCtx.fill();
      };

      drawBlock(x);
      if (x + w > size) drawBlock(x - size);
      if (x < 0) drawBlock(x + size);
      x += w;
    }
  }

  // Subtle moss & weathering speckles
  for (let i = 0; i < 420; i += 1) {
    const x = rng() * size;
    const y = rng() * size;
    const rad = 2 + rng() * 9;
    aCtx.fillStyle =
      rng() > 0.72
        ? 'rgba(92,126,56,0.13)'
        : rng() > 0.5
          ? 'rgba(70,62,52,0.09)'
          : 'rgba(255,248,232,0.08)';
    aCtx.beginPath();
    aCtx.arc(x, y, rad, 0, Math.PI * 2);
    aCtx.fill();
  }

  return {
    albedo: configureTexture(aCanvas, true, repeatX, repeatY, true),
    bump: configureTexture(bCanvas, false, repeatX, repeatY, true),
  };
}

/**
 * Terracotta English clay roof tiles with warm orange-rust tonal variation and crisp shingle courses.
 */
export function createTerracottaRoofTextures(repeatX = 4, repeatY = 3, seed = 303): RoofTextureBundle {
  const size = 512;
  const rng = createSeededRandom(seed);
  const [aCanvas, aCtx] = makeCanvas(size, size);
  const [bCanvas, bCtx] = makeCanvas(size, size);

  aCtx.fillStyle = '#7e3118';
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#303030';
  bCtx.fillRect(0, 0, size, size);

  const rows = 14;
  const cols = 12;
  const rowH = size / rows;
  const colW = size / cols;
  const base = new THREE.Color('#df7438');

  for (let r = 0; r < rows; r += 1) {
    const shift = (r % 2) * (colW * 0.5);
    const y = r * rowH;
    for (let c = -1; c <= cols; c += 1) {
      const x = c * colW + shift;
      const tileColor = base.clone();
      const v = 0.85 + rng() * 0.28;
      tileColor.multiplyScalar(v);
      tileColor.r = Math.min(1, tileColor.r + (rng() - 0.45) * 0.08);
      tileColor.g = Math.min(1, tileColor.g + (rng() - 0.5) * 0.05);

      aCtx.fillStyle = `#${tileColor.getHexString()}`;
      aCtx.fillRect(x + 1.5, y + 1, colW - 3, rowH - 2.5);

      // Highlight ridge & cast bottom shadow lip
      aCtx.fillStyle = 'rgba(255,215,170,0.18)';
      aCtx.fillRect(x + 2, y + 2, colW - 4, 3);
      aCtx.fillStyle = 'rgba(58,18,8,0.34)';
      aCtx.fillRect(x + 1.5, y + rowH - 4.5, colW - 3, 3.5);

      const g = Math.floor(145 + rng() * 65);
      bCtx.fillStyle = `rgb(${g},${g},${g})`;
      bCtx.fillRect(x + 2, y + 2, colW - 4, rowH - 4);
      bCtx.fillStyle = '#242424';
      bCtx.fillRect(x + 1, y + rowH - 3.5, colW - 2, 3.5);
    }
  }

  return {
    albedo: configureTexture(aCanvas, true, repeatX, repeatY, true),
    bump: configureTexture(bCanvas, false, repeatX, repeatY, true),
  };
}

/**
 * Soft radial contact shadow decal for grounding the flying paper plane and grazing sheep.
 */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const [canvas, ctx] = makeCanvas(size, size);
  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.06, size / 2, size / 2, size * 0.48);
  grad.addColorStop(0, 'rgba(18, 36, 14, 0.55)');
  grad.addColorStop(0.55, 'rgba(22, 42, 16, 0.26)');
  grad.addColorStop(1, 'rgba(22, 42, 16, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return configureTexture(canvas, true, 1, 1, false);
}

/**
 * Soft puffy smoke puff sprite for cottage chimneys.
 */
export function createSmokePuffTexture(): THREE.CanvasTexture {
  const size = 128;
  const [canvas, ctx] = makeCanvas(size, size);
  const grad = ctx.createRadialGradient(size * 0.46, size * 0.44, 6, size * 0.5, size * 0.5, size * 0.46);
  grad.addColorStop(0, 'rgba(255, 255, 255, 0.85)');
  grad.addColorStop(0.45, 'rgba(244, 248, 255, 0.45)');
  grad.addColorStop(1, 'rgba(230, 240, 252, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return configureTexture(canvas, true, 1, 1, false);
}
