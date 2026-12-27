import * as T from 'three';
import type { PaperNote } from '../utils/messageLink';

const V = T.Vector3;
const V2 = T.Vector2;
const tip = new V(0, 0, -1.5);
const smooth = T.MathUtils.smoothstep;

// Desk camera views from (0.01, 4.95, -0.94) looking toward (0, 0.19, 0):
// screen-left is +X, screen-right is -X, screen-top is +Z, screen-bottom is -Z.
const sheetUv = (p: T.Vector3) => new V2((1 - p.x) / 2, (p.z + 1.5) / 3);
const STRIPE_UV = new V2(0.98, 0.02);

type Face = { points: T.Vector3[]; uvs: T.Vector2[]; shade: number };

const sheet = (side: number): Face => {
  const points = [tip.clone(), new V(side, 0, -1.5), new V(side, 0, 1.5), new V(0, 0, 1.5)];
  return {
    points,
    uvs: points.map(sheetUv),
    shade: 0,
  };
};

// Clip every layer against the same crease, preserving interpolated UVs so typed handwriting
// stays geometrically locked to the cotton paper across every single fold.
function fold(faces: Face[], side: number, slope: number, amount: number) {
  const axis = new V(side * slope, 0, 1).normalize();
  const distance = (p: T.Vector3) => side * p.x - slope * (p.z - tip.z);
  const result: Face[] = [];
  for (const { points, uvs, shade } of faces) {
    const fixed: T.Vector3[] = [];
    const fixedUvs: T.Vector2[] = [];
    const moving: T.Vector3[] = [];
    const movingUvs: T.Vector2[] = [];
    points.forEach((p, i) => {
      const next = (i + 1) % points.length;
      const q = points[next];
      const uvP = uvs[i];
      const uvQ = uvs[next];
      const a = distance(p);
      const b = distance(q);
      if (a <= 0) {
        fixed.push(p);
        fixedUvs.push(uvP);
      }
      if (a >= 0) {
        moving.push(p.clone());
        movingUvs.push(uvP.clone());
      }
      if (a * b < 0) {
        const ratio = a / (a - b);
        const cut = p.clone().lerp(q, ratio);
        const cutUv = uvP.clone().lerp(uvQ, ratio);
        fixed.push(cut);
        fixedUvs.push(cutUv);
        moving.push(cut.clone());
        movingUvs.push(cutUv.clone());
      }
    });
    if (fixed.length >= 3) result.push({ points: fixed, uvs: fixedUvs, shade });
    if (moving.length >= 3) {
      for (const p of moving) {
        p.sub(tip).applyAxisAngle(axis, side * amount * Math.PI).add(tip);
        p.y += (slope === 1 ? 0.005 : 0.016) * amount;
      }
      result.push({ points: moving, uvs: movingUvs, shade: shade + 1 });
    }
  }
  return result;
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const lines: string[] = [];
  const paragraphs = text.replace(/\r\n/g, '\n').split('\n');
  for (const para of paragraphs) {
    if (lines.length >= maxLines) break;
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      if (lines.length > 0 && lines.length < maxLines) lines.push('');
      continue;
    }
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        if (current) {
          lines.push(current);
          if (lines.length >= maxLines) break;
        }
        // Handle single very long words without spaces cleanly
        if (ctx.measureText(word).width > maxWidth) {
          let chunk = '';
          for (const ch of word) {
            if (ctx.measureText(chunk + ch).width > maxWidth && chunk) {
              lines.push(chunk);
              chunk = ch;
              if (lines.length >= maxLines) break;
            } else {
              chunk += ch;
            }
          }
          current = chunk;
        } else {
          current = word;
        }
      }
    }
    if (current && lines.length < maxLines) lines.push(current);
  }
  return lines.slice(0, maxLines);
}

function createSheetInkTexture() {
  if (typeof document === 'undefined') {
    return {
      texture: null as T.CanvasTexture | null,
      paintMessage: (_note: PaperNote | null) => {},
    };
  }

  // Exact 2:3 aspect ratio matching the 2.0 x 3.0 flat paper sheet
  const width = 768;
  const height = 1152;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return {
      texture: null as T.CanvasTexture | null,
      paintMessage: (_note: PaperNote | null) => {},
    };
  }

  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 4;

  const paintBaseStock = () => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);

    // Subtle deterministic paper grain so vertex-colored cream stock looks tactile
    let s = 1337;
    const rand = () => {
      s = (s * 16807) % 2147483647;
      return (s - 1) / 2147483646;
    };
    ctx.lineWidth = 1;
    for (let i = 0; i < 420; i += 1) {
      const x = rand() * width;
      const y = rand() * height;
      const len = 10 + rand() * 24;
      const a = rand() * Math.PI * 2;
      ctx.strokeStyle = rand() > 0.5 ? 'rgba(224,218,205,0.22)' : 'rgba(255,255,255,0.28)';
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
      ctx.stroke();
    }
  };

  const paintMessage = (note: PaperNote | null) => {
    paintBaseStock();

    const to = note?.to.trim() ?? '';
    const body = note?.body.trim() ?? '';
    const from = note?.from.trim() ?? '';
    if (!to && !body && !from) {
      texture.needsUpdate = true;
      return;
    }

    const marginLeft = 106;
    const marginRight = 92;
    const maxWidth = width - marginLeft - marginRight;
    const startY = 232;
    const lineHeight = 56;

    // Gentle stationery ruled lines once the sender begins writing
    ctx.save();
    ctx.strokeStyle = 'rgba(155, 179, 212, 0.34)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 13; i += 1) {
      const y = startY + i * lineHeight + 10;
      ctx.beginPath();
      ctx.moveTo(marginLeft - 12, y);
      ctx.lineTo(width - marginRight + 12, y);
      ctx.stroke();
    }

    // Greeting line
    let cursorY = startY;
    ctx.fillStyle = '#203661';
    ctx.textAlign = 'left';
    if (to) {
      ctx.font = 'italic 700 42px Georgia, "Times New Roman", serif';
      ctx.fillText(`Dear ${to},`, marginLeft, cursorY, maxWidth);
      cursorY += lineHeight * 1.15;
    }

    // Handwritten note body
    if (body) {
      ctx.font = 'italic 400 36px Georgia, "Times New Roman", serif';
      ctx.fillStyle = '#243a66';
      const lines = wrapTextLines(ctx, body, maxWidth, 10);
      for (const line of lines) {
        ctx.fillText(line, marginLeft, cursorY);
        cursorY += lineHeight;
      }
    }

    // Sender sign-off
    if (from) {
      cursorY = Math.min(height - 132, Math.max(cursorY + 20, startY + lineHeight * 3));
      ctx.font = 'italic 700 38px Georgia, "Times New Roman", serif';
      ctx.fillStyle = '#2a4373';
      ctx.textAlign = 'right';
      ctx.fillText(`— ${from}`, width - marginRight, cursorY, maxWidth);
    }
    ctx.restore();

    texture.needsUpdate = true;
  };

  paintBaseStock();
  texture.needsUpdate = true;
  return { texture, paintMessage };
}

export function createSheet() {
  const geometry = new T.BufferGeometry();
  const positions = new T.BufferAttribute(new Float32Array(3072), 3);
  const colors = new T.BufferAttribute(new Float32Array(3072), 3);
  const uvs = new T.BufferAttribute(new Float32Array(2048), 2);
  geometry.setAttribute('position', positions);
  geometry.setAttribute('color', colors);
  geometry.setAttribute('uv', uvs);

  const ink = createSheetInkTexture();
  const material = new T.MeshStandardMaterial({
    vertexColors: true,
    map: ink.texture,
    side: T.DoubleSide,
    roughness: 0.91,
  });

  const paper = new T.Mesh(geometry, material);
  paper.frustumCulled = false;
  paper.castShadow = paper.receiveShadow = true;
  const palette = [0xfffbef, 0xebe6d9, 0xfff5dd, 0xd1c4ae, 0xce2523].map((c) => new T.Color(c));

  function update(t: number) {
    let count = 0;
    const crease = smooth(t, 1.6, 2.55) - smooth(t, 2.85, 3.8);
    const body = smooth(t, 9, 10.2);
    const hands: T.Vector3[] = [];
    for (const s of [-1, 1]) {
      const first = smooth(t, s < 0 ? 4 : 5.2, s < 0 ? 5 : 6.2);
      const second = smooth(t, s < 0 ? 6.5 : 7.7, s < 0 ? 7.5 : 8.7);
      const wing = smooth(t, s < 0 ? 10.5 : 11.7, s < 0 ? 11.5 : 12.7);
      const spine = s * (1.49 * body + (s > 0 ? 3.09 * crease : 0));
      const hinge = new V(s * 0.095, 0, 1).normalize();
      const outside = (p: T.Vector3) => s * p.x > 0.095 * (p.z - tip.z) + 1e-6;
      const transform = (p: T.Vector3, rotate = outside(p)) => {
        if (rotate) p.sub(tip).applyAxisAngle(hinge, -s * 1.55 * wing).add(tip);
        return p.applyAxisAngle(new V(0, 0, 1), spine);
      };
      let faces = [sheet(s)];
      if (first) faces = fold(faces, s, 1, first);
      if (second) faces = fold(faces, s, Math.SQRT2 - 1, second);
      if (wing) faces = fold(faces, s, 0.095, 0);
      if (s > 0) {
        for (const x of [0.77, 0.87]) {
          const stripe = [
            new V(x, 0.004, 1.498),
            new V(x + 0.055, 0.004, 1.498),
            new V(x + 0.055, 0.004, 1.14),
            new V(x, 0.004, 1.14),
          ];
          faces.push({
            points: stripe,
            uvs: [STRIPE_UV, STRIPE_UV, STRIPE_UV, STRIPE_UV],
            shade: 4,
          });
        }
      }
      for (const { points, uvs: faceUvs, shade } of faces) {
        // Rotate entire faces, including the hinge vertices of stacked layers.
        const rotate = points.some(outside);
        points.forEach((p) => transform(p, rotate));
        const color = palette[shade];
        for (let i = 2; i < points.length; i++) {
          const indices = [0, i - 1, i];
          for (const idx of indices) {
            const v = points[idx];
            const uv = faceUvs[idx];
            positions.setXYZ(count, v.x, v.y, v.z);
            colors.setXYZ(count, color.r, color.g, color.b);
            uvs.setXY(count, uv.x, uv.y);
            count += 1;
          }
        }
      }
      const hand = new V(s * 1.17, 0.07, 0.66);
      if (t < 3.95 && s > 0) {
        const grip = smooth(t, 1.2, 1.6) - smooth(t, 3.8, 3.95);
        hand.lerp(transform(new V(0.93, 0, 0.55)), grip);
      }
      for (const [begin, slope, x, z] of [
        [s < 0 ? 4 : 5.2, 1, 0.9, -1.4],
        [s < 0 ? 6.5 : 7.7, Math.SQRT2 - 1, 0.93, -0.42],
      ]) {
        const grip = smooth(t, begin - 0.35, begin) - smooth(t, begin + 1, begin + 1.35);
        const target = new V(s * x, 0, z)
          .sub(tip)
          .applyAxisAngle(new V(s * slope, 0, 1).normalize(), s * Math.PI * smooth(t, begin, begin + 1))
          .add(tip);
        hand.lerp(target, grip);
      }
      hand.lerp(transform(new V(s * 0.91, 0, 0.98)), smooth(t, 8.75, 9));
      hand.y += 0.069;
      hand.x += s * 0.11 * body * (1 - wing);
      hand.z += s * 0.14 * body * (1 - wing);
      hands.push(hand);
    }
    geometry.setDrawRange(0, count);
    positions.needsUpdate = colors.needsUpdate = uvs.needsUpdate = true;
    geometry.computeVertexNormals();
    return hands;
  }

  return {
    paper,
    update,
    setMessage: ink.paintMessage,
    disposeTexture: () => ink.texture?.dispose(),
  };
}
