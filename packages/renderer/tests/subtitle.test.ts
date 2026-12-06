import { describe, it, expect } from 'vitest';
import type { Node } from '@glypho/parser';
import {
  layoutNodeText, measureNode, measureLine, wrapLabel,
  LINE_HEIGHT, MAX_LABEL_WIDTH, SUBTITLE_FONT_SIZE, SUBTITLE_LINE_HEIGHT,
} from '../src/layout/sizing.js';
import { render } from '../src/svg/render-svg.js';

function textElements(svg: string, nodeId: string): string[] {
  const group = svg.match(new RegExp(`<g [^>]*data-node-id="${nodeId}">(.*?)</g>`))?.[1] ?? '';
  return group.match(/<text [^>]*>[^<]*<\/text>/g) ?? [];
}

function yOf(text: string): number {
  return parseFloat(text.match(/ y="([^"]+)"/)![1]);
}

describe('layoutNodeText', () => {
  it('lays out a plain label exactly as before subtitles existed', () => {
    const { lines, height } = layoutNodeText({ id: 'a', label: 'one\ntwo\nthree' });
    expect(height).toBe(3 * LINE_HEIGHT);
    expect(lines.map(l => l.offsetY)).toEqual([-LINE_HEIGHT, 0, LINE_HEIGHT]);
    expect(lines.every(l => !l.bold && !l.subtitle && l.fontSize === 14)).toBe(true);
  });

  it('puts subtitle lines under a bold label', () => {
    const { lines } = layoutNodeText({ id: 'a', label: 'Title', subtitle: 'Sub' });
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatchObject({ text: 'Title', bold: true, subtitle: false, fontSize: 14 });
    expect(lines[1]).toMatchObject({ text: 'Sub', bold: false, subtitle: true, fontSize: SUBTITLE_FONT_SIZE });
    expect(lines[1].offsetY).toBeGreaterThan(lines[0].offsetY);
  });

  it('centres the whole block on the node', () => {
    const { lines, height } = layoutNodeText({ id: 'a', label: 'Title', subtitle: 'one\ntwo' });
    const top = lines[0].offsetY - LINE_HEIGHT / 2;
    const bottom = lines[lines.length - 1].offsetY + SUBTITLE_LINE_HEIGHT / 2;
    expect(top).toBeCloseTo(-height / 2);
    expect(bottom).toBeCloseTo(height / 2);
  });

  it('respects manual line breaks in the subtitle', () => {
    const { lines } = layoutNodeText({ id: 'a', label: 'Title', subtitle: 'one\ntwo' });
    expect(lines.map(l => l.text)).toEqual(['Title', 'one', 'two']);
  });

  it('wraps a long subtitle so it renders within the label width', () => {
    const subtitle = 'checked by the finance team before any payout is released to the vendor';
    const { lines, width } = layoutNodeText({ id: 'a', label: 'Approved?', subtitle });
    const subtitleLines = lines.filter(l => l.subtitle);
    expect(subtitleLines.length).toBeGreaterThan(1);
    expect(subtitleLines.map(l => l.text).join(' ')).toBe(subtitle);
    expect(width).toBeLessThanOrEqual(MAX_LABEL_WIDTH);
  });

  it('fits more subtitle text per line than label text, since it is set smaller', () => {
    // 6 words fit a 240px label line, 7 fit a subtitle line
    const text = 'word '.repeat(42).trim();
    const asLabel = layoutNodeText({ id: 'a', label: text }).lines.length;
    const asSubtitle = layoutNodeText({ id: 'a', label: 'T', subtitle: text }).lines.length - 1;
    expect(asSubtitle).toBeLessThan(asLabel);
  });

  it('treats an empty subtitle as no subtitle', () => {
    const { lines } = layoutNodeText({ id: 'a', label: 'Title', subtitle: '' });
    expect(lines).toHaveLength(1);
    expect(lines[0].bold).toBe(false);
  });
});

describe('wrapLabel maxWidth', () => {
  it('defaults to MAX_LABEL_WIDTH', () => {
    const text = 'word '.repeat(30).trim();
    expect(wrapLabel(text)).toEqual(wrapLabel(text, MAX_LABEL_WIDTH));
  });

  it('wraps to the given width', () => {
    const lines = wrapLabel('word '.repeat(30).trim(), 100);
    expect(lines.every(l => measureLine(l) <= 100)).toBe(true);
  });
});

describe('measureNode with a subtitle', () => {
  it('is taller than the same node without one', () => {
    const plain = measureNode({ id: 'a', shape: 'r', label: 'Title' });
    const withSub = measureNode({ id: 'a', shape: 'r', label: 'Title', subtitle: 'Sub' });
    expect(withSub.height).toBeGreaterThan(plain.height);
  });

  it('is shorter than a two-line label, because subtitle lines are smaller', () => {
    const twoLines = measureNode({ id: 'a', shape: 'r', label: 'Title\nSub' });
    const withSub = measureNode({ id: 'a', shape: 'r', label: 'Title', subtitle: 'Sub' });
    expect(withSub.height).toBeLessThanOrEqual(twoLines.height);
  });

  it('grows wide enough for a subtitle longer than the label', () => {
    const plain = measureNode({ id: 'a', shape: 'r', label: 'API' });
    const withSub = measureNode({ id: 'a', shape: 'r', label: 'API', subtitle: 'public REST gateway' });
    expect(withSub.width).toBeGreaterThan(plain.width);
  });

  it('keeps circles square', () => {
    const node: Node = { id: 'a', shape: 'c', label: 'Postgres', subtitle: 'primary replica' };
    const { width, height } = measureNode(node);
    expect(width).toBe(height);
  });
});

describe('SVG output for a subtitle', () => {
  const source = 'main:r "Main Node Title" "Node subtitle or description"\nnext:r "Next Step"\nmain>next';

  it('draws the label bold and the subtitle smaller and lighter', () => {
    const { svg, errors } = render(source);
    expect(errors).toEqual([]);
    const [title, subtitle] = textElements(svg, 'main');
    expect(title).toContain('>Main Node Title</text>');
    expect(title).toContain('font-size="14"');
    expect(title).toContain('font-weight="bold"');
    expect(title).not.toContain('fill-opacity');
    expect(subtitle).toContain('>Node subtitle or description</text>');
    expect(subtitle).toContain(`font-size="${SUBTITLE_FONT_SIZE}"`);
    expect(subtitle).toContain('fill-opacity="0.7"');
    expect(subtitle).not.toContain('font-weight');
    expect(yOf(subtitle)).toBeGreaterThan(yOf(title));
  });

  it('keeps the text inside the node box', () => {
    const { svg } = render(source);
    const group = svg.match(/<g [^>]*data-node-id="main">(.*?)<\/g>/)![1];
    const height = parseFloat(group.match(/<rect [^>]*height="([^"]+)"/)![1]);
    const [title, subtitle] = textElements(svg, 'main');
    expect(yOf(title) - LINE_HEIGHT / 2).toBeGreaterThanOrEqual(0);
    expect(yOf(subtitle) + SUBTITLE_LINE_HEIGHT / 2).toBeLessThanOrEqual(height);
  });

  it('leaves nodes without a subtitle unchanged', () => {
    const { svg } = render(source);
    const [text] = textElements(svg, 'next');
    expect(text).not.toContain('font-weight');
    expect(text).not.toContain('fill-opacity');
    expect(text).toContain('font-size="14"');
  });

  it('matches the SVG file snapshot across shapes, wrapping and colors', async () => {
    const { svg, errors } = render([
      '>TB',
      'main:r "Main Node Title" "Node subtitle or description"',
      'next:r "Next Step"',
      'dec:d "Approved?" "checked by the finance team before any payout is released to the vendor"',
      'db:c Postgres "primary" #08f',
      'api:p "API" """REST',
      'v2""" #f60',
      'main>next',
      'next>dec',
      'dec>db yes',
      'dec>api no',
    ].join('\n'));
    expect(errors).toEqual([]);
    await expect(svg).toMatchFileSnapshot('__snapshots__/subtitle.svg');
  });

  it('escapes subtitle text', () => {
    const { svg, errors } = render('a:r "Title" "<script>alert(1)</script> & \\"more\\""');
    expect(errors).toEqual([]);
    expect(svg).not.toContain('<script>');
    expect(svg).toContain('&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;more&quot;');
  });
});
