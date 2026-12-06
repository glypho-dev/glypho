import type { Shape, Style } from '@glypho/parser';
import type { LayoutNode } from '../layout/types.js';
import { resolveNodeStyle } from '../styles/resolve.js';
import { DEFAULT_TEXT_COLOR } from '../styles/defaults.js';
import { layoutNodeText, SUBTITLE_OPACITY } from '../layout/sizing.js';
import { renderShape } from './shapes.js';
import { escapeXml } from './escape.js';

export function renderNode(layoutNode: LayoutNode, styles: Style[]): string {
  const { node, x, y, width, height } = layoutNode;
  const shape: Shape = node.shape ?? 'r';
  const style = resolveNodeStyle(node, styles);
  const { lines } = layoutNodeText(node);

  const textLines = lines.map(line => {
    const extra = (line.bold ? ' font-weight="bold"' : '')
      + (line.subtitle ? ` fill-opacity="${SUBTITLE_OPACITY}"` : '');
    return `<text x="${width / 2}" y="${height / 2 + line.offsetY}" text-anchor="middle" dominant-baseline="central" fill="${DEFAULT_TEXT_COLOR}" font-size="${line.fontSize}" font-family="system-ui, sans-serif"${extra}>${escapeXml(line.text)}</text>`;
  }).join('');

  return `<g transform="translate(${x}, ${y})" data-node-id="${escapeXml(node.id)}">${renderShape(shape, width, height, style)}${textLines}</g>`;
}
