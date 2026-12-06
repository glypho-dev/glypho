import type { Node } from './types.js';

/**
 * The text a node shows, for export formats with a single label per node
 * (Mermaid, DOT, JSON Canvas): the label, then the subtitle on its own line.
 */
export function nodeDisplayText(node: Pick<Node, 'id' | 'label' | 'subtitle'>): string {
  const label = node.label ?? node.id;
  return node.subtitle ? label + '\n' + node.subtitle : label;
}
