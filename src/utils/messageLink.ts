export type FlightLeg = 'outbound' | 'return';

export interface PaperNote {
  to: string;
  body: string;
  from: string;
  leg?: FlightLeg;
}

const MAX_NAME_LEN = 40;
const MAX_BODY_LEN = 260;

export function sanitizeNote(raw: Partial<PaperNote>): PaperNote {
  return {
    to: (raw.to ?? '').trim().slice(0, MAX_NAME_LEN),
    body: (raw.body ?? '').trim().slice(0, MAX_BODY_LEN),
    from: (raw.from ?? '').trim().slice(0, MAX_NAME_LEN),
    leg: raw.leg === 'return' ? 'return' : 'outbound',
  };
}

export function hasNoteContent(note: PaperNote | null | undefined): boolean {
  return Boolean(note && note.body.trim().length > 0);
}

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(encoded: string): string {
  const normalized = encoded.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  const binary = atob(normalized + pad);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

/**
 * Encodes a folded paper message (and outbound vs. Lake-House return leg) cleanly
 * into a shareable static URL (`#note=...`) with zero backend required.
 */
export function encodeNoteToken(note: PaperNote): string {
  const clean = sanitizeNote(note);
  const compact: Record<string, string> = {};
  if (clean.to) compact.t = clean.to;
  if (clean.body) compact.b = clean.body;
  if (clean.from) compact.f = clean.from;
  if (clean.leg === 'return') compact.l = 'r';
  return toBase64Url(JSON.stringify(compact));
}

export function decodeNoteToken(token: string): PaperNote | null {
  try {
    const parsed = JSON.parse(fromBase64Url(token)) as {
      t?: unknown;
      b?: unknown;
      f?: unknown;
      l?: unknown;
    };
    if (!parsed || typeof parsed !== 'object') return null;
    const note = sanitizeNote({
      to: typeof parsed.t === 'string' ? parsed.t : '',
      body: typeof parsed.b === 'string' ? parsed.b : '',
      from: typeof parsed.f === 'string' ? parsed.f : '',
      leg: parsed.l === 'r' ? 'return' : 'outbound',
    });
    return hasNoteContent(note) ? note : null;
  } catch {
    return null;
  }
}

export function buildShareUrl(note: PaperNote, baseHref = window.location.href): string {
  const url = new URL(baseHref);
  url.search = '';
  const clean = sanitizeNote(note);
  if (hasNoteContent(clean)) {
    url.hash = `note=${encodeNoteToken(clean)}`;
  } else {
    url.hash = '';
  }
  return url.toString();
}

export function readNoteFromUrl(href = window.location.href): PaperNote | null {
  try {
    const url = new URL(href);
    const hash = url.hash.startsWith('#') ? url.hash.slice(1) : url.hash;
    const hashParams = new URLSearchParams(hash);
    const fromHash = hashParams.get('note');
    if (fromHash) return decodeNoteToken(fromHash);

    const fromQuery = url.searchParams.get('note');
    if (fromQuery) return decodeNoteToken(fromQuery);
    return null;
  } catch {
    return null;
  }
}
