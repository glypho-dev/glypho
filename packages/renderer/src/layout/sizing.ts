import type { Node, Shape } from '@glypho/parser';

/** Vertical distance between label lines — must match the SVG/React text renderers */
export const LINE_HEIGHT = 18;
/** Labels wider than this (px) are auto-wrapped at word boundaries (~30 average chars) */
export const MAX_LABEL_WIDTH = 240;

const PADDING_X = 20;
const PADDING_Y = 12;
const MIN_WIDTH = 50;
const MIN_HEIGHT = 32;

const SHAPE_WIDTH_MULTIPLIER: Record<Shape, number> = {
  r: 1,
  d: 1.4,
  c: 1,
  o: 1.15,
  p: 1.1,
  h: 1.3,
};

const SHAPE_HEIGHT_MULTIPLIER: Record<Shape, number> = {
  r: 1,
  d: 1.4,
  c: 1,
  o: 1.3,
  p: 1,
  h: 1,
};

// Approximate glyph advance widths at font-size 14 for a generic sans-serif.
// Buckets, not metrics: the goal is that wide scripts (CJK ≈ 1em) and narrow
// ASCII no longer share one flat 8px estimate.
const NARROW_CHARS = new Set("ijlftr.,:;!'\"|()[]{} -".split(''));
const WIDE_CHARS = new Set('mwMW@%&'.split(''));
const NARROW_WIDTH = 5;
const REGULAR_WIDTH = 8;
const UPPERCASE_WIDTH = 9.5;
const WIDE_WIDTH = 12;
const CJK_WIDTH = 14;
const EMOJI_WIDTH = 16;

function isCjk(cp: number): boolean {
  return (cp >= 0x1100 && cp <= 0x115f)   // Hangul Jamo
    || (cp >= 0x2e80 && cp <= 0x303e)     // CJK radicals, punctuation
    || (cp >= 0x3041 && cp <= 0x33ff)     // Kana, CJK misc
    || (cp >= 0x3400 && cp <= 0x4dbf)     // CJK ext A
    || (cp >= 0x4e00 && cp <= 0x9fff)     // CJK unified
    || (cp >= 0xa000 && cp <= 0xa4cf)     // Yi
    || (cp >= 0xac00 && cp <= 0xd7a3)     // Hangul syllables
    || (cp >= 0xf900 && cp <= 0xfaff)     // CJK compat
    || (cp >= 0xfe30 && cp <= 0xfe4f)     // CJK compat forms
    || (cp >= 0xff00 && cp <= 0xff60)     // Fullwidth forms
    || (cp >= 0xffe0 && cp <= 0xffe6)     // Fullwidth signs
    || (cp >= 0x20000 && cp <= 0x3fffd);  // CJK ext B+
}

function isEmoji(cp: number): boolean {
  return (cp >= 0x1f000)                  // Emoji, symbols, pictographs
    || (cp >= 0x2600 && cp <= 0x27bf)     // Misc symbols, dingbats
    || (cp >= 0x2b00 && cp <= 0x2bff);    // Misc symbols and arrows
}

function charWidth(ch: string): number {
  const cp = ch.codePointAt(0)!;
  if (cp === 0x200d || cp === 0xfe0f) return 0; // ZWJ, variation selector
  if (cp < 0x80) {
    if (NARROW_CHARS.has(ch)) return NARROW_WIDTH;
    if (WIDE_CHARS.has(ch)) return WIDE_WIDTH;
    if (cp >= 0x41 && cp <= 0x5a) return UPPERCASE_WIDTH;
    return REGULAR_WIDTH;
  }
  if (isCjk(cp)) return CJK_WIDTH;
  if (isEmoji(cp)) return EMOJI_WIDTH;
  return REGULAR_WIDTH;
}

/** Approximate rendered width in px of a single line of label text */
export function measureLine(line: string): number {
  let width = 0;
  for (const ch of line) width += charWidth(ch);
  return width;
}

/**
 * Split a label into display lines: manual newlines are respected, and any
 * line wider than MAX_LABEL_WIDTH is greedily word-wrapped (glyph-wrapped for
 * unbroken runs like CJK or long tokens). The layout sizing and the SVG/React
 * node renderers must both use this so text stays inside its node.
 */
export function wrapLabel(label: string, maxWidth: number = MAX_LABEL_WIDTH): string[] {
  const out: string[] = [];
  for (const manual of label.split('\n')) {
    if (measureLine(manual) <= maxWidth) {
      out.push(manual);
    } else {
      out.push(...wrapLine(manual, maxWidth));
    }
  }
  return out;
}

function wrapLine(line: string, maxWidth: number): string[] {
  const lines: string[] = [];
  let current = '';

  const flush = () => {
    if (current) {
      lines.push(current);
      current = '';
    }
  };

  for (const word of line.split(' ')) {
    const candidate = current ? current + ' ' + word : word;
    if (measureLine(candidate) <= maxWidth) {
      current = candidate;
      continue;
    }
    flush();
    if (measureLine(word) <= maxWidth) {
      current = word;
      continue;
    }
    // Single run wider than the limit (e.g. CJK, long identifier) — break by glyph
    for (const ch of word) {
      if (current && measureLine(current + ch) > maxWidth) flush();
      current += ch;
    }
  }
  flush();
  return lines.length > 0 ? lines : [''];
}

export function measureText(text: string): { width: number; height: number } {
  const lines = text.split('\n');
  return {
    width: Math.max(...lines.map(measureLine)),
    height: lines.length * LINE_HEIGHT,
  };
}

/** Node label text renders at 14px; the glyph estimates above are calibrated for it */
export const NODE_FONT_SIZE = 14;
/** A subtitle is set smaller than the label it sits under */
export const SUBTITLE_FONT_SIZE = 12;
export const SUBTITLE_LINE_HEIGHT = 16;
/** Subtitles share the label's text colour, lightened so they recede on any fill */
export const SUBTITLE_OPACITY = 0.7;
/** Space between the last label line and the first subtitle line */
const SUBTITLE_GAP = 2;
/** A label above a subtitle is set bold, which runs wider than the regular estimate */
const BOLD_WIDTH_FACTOR = 1.08;

export interface NodeTextLine {
  text: string;
  /** Vertical centre of the line, relative to the centre of the node */
  offsetY: number;
  fontSize: number;
  bold: boolean;
  subtitle: boolean;
}

/**
 * Lay out a node's text block: the label lines, then the subtitle lines if
 * the node has one. The sizing and the SVG/React node renderers all read this
 * one function, so the text always fits the box that was measured for it.
 */
export function layoutNodeText(node: Node): { lines: NodeTextLine[]; width: number; height: number } {
  const hasSubtitle = !!node.subtitle;
  const titleScale = hasSubtitle ? BOLD_WIDTH_FACTOR : 1;
  const subtitleScale = SUBTITLE_FONT_SIZE / NODE_FONT_SIZE;

  const titleLines = wrapLabel(node.label ?? node.id, MAX_LABEL_WIDTH / titleScale);
  const subtitleLines = hasSubtitle ? wrapLabel(node.subtitle!, MAX_LABEL_WIDTH / subtitleScale) : [];

  const height = titleLines.length * LINE_HEIGHT
    + (hasSubtitle ? SUBTITLE_GAP + subtitleLines.length * SUBTITLE_LINE_HEIGHT : 0);
  const width = Math.max(
    ...titleLines.map(line => measureLine(line) * titleScale),
    ...subtitleLines.map(line => measureLine(line) * subtitleScale),
  );

  const lines: NodeTextLine[] = [];
  let top = -height / 2;
  for (const text of titleLines) {
    lines.push({ text, offsetY: top + LINE_HEIGHT / 2, fontSize: NODE_FONT_SIZE, bold: hasSubtitle, subtitle: false });
    top += LINE_HEIGHT;
  }
  top += SUBTITLE_GAP;
  for (const text of subtitleLines) {
    lines.push({ text, offsetY: top + SUBTITLE_LINE_HEIGHT / 2, fontSize: SUBTITLE_FONT_SIZE, bold: false, subtitle: true });
    top += SUBTITLE_LINE_HEIGHT;
  }

  return { lines, width, height };
}

export function measureNode(node: Node): { width: number; height: number } {
  const { width: textWidth, height: textHeight } = layoutNodeText(node);

  const shape: Shape = node.shape ?? 'r';
  const wMul = SHAPE_WIDTH_MULTIPLIER[shape];
  const hMul = SHAPE_HEIGHT_MULTIPLIER[shape];

  let width = Math.max((textWidth + PADDING_X * 2) * wMul, MIN_WIDTH);
  let height = Math.max((textHeight + PADDING_Y * 2) * hMul, MIN_HEIGHT);

  // Circle: make it square (use max dimension)
  if (shape === 'c') {
    const size = Math.max(width, height);
    width = size;
    height = size;
  }

  return { width: Math.ceil(width), height: Math.ceil(height) };
}

/** Edge labels render at 13px; glyph estimates above are calibrated for NODE_FONT_SIZE */
export const EDGE_LABEL_FONT_SIZE = 13;
export const EDGE_LABEL_LINE_HEIGHT = 16;
const EDGE_LABEL_PADDING_X = 8;
const EDGE_LABEL_PADDING_Y = 2;

/**
 * Size an edge label's background box. Shares wrapLabel with node labels so
 * manual `\n` breaks and the auto-wrap width apply to both; the layout, the
 * SVG/React renderers and the viewBox all read this one measurement.
 */
export function measureEdgeLabel(label: string): { width: number; height: number; lines: string[] } {
  const lines = wrapLabel(label);
  const textWidth = Math.max(...lines.map(measureLine)) * (EDGE_LABEL_FONT_SIZE / 14);
  return {
    width: Math.ceil(textWidth + EDGE_LABEL_PADDING_X * 2),
    height: lines.length * EDGE_LABEL_LINE_HEIGHT + EDGE_LABEL_PADDING_Y * 2,
    lines,
  };
}
