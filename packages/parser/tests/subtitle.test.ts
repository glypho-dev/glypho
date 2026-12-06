import { describe, it, expect } from 'vitest';
import { parse, graphToGlypho, graphToMermaid, graphToDot, graphToJsonCanvas } from '../src/index.js';
import type { Graph, Node } from '../src/types.js';

function graphOf(nodes: Node[]): Graph {
  return { nodes, edges: [], groups: [], positions: [], styles: [] };
}

describe('node subtitles', () => {
  describe('parsing', () => {
    it('reads a second quoted string as the subtitle', () => {
      const { graph, errors } = parse('main:r "Main Node Title" "Node subtitle or description"');
      expect(errors).toEqual([]);
      expect(graph.nodes[0]).toMatchObject({
        id: 'main', shape: 'r', label: 'Main Node Title', subtitle: 'Node subtitle or description',
      });
    });

    it('leaves subtitle unset when there is only a label', () => {
      const { graph } = parse('main:r "Main Node Title"');
      expect(graph.nodes[0]).not.toHaveProperty('subtitle');
    });

    it('accepts a subtitle after a bare-word label', () => {
      const { graph, errors } = parse('db:c Postgres "primary"');
      expect(errors).toEqual([]);
      expect(graph.nodes[0]).toMatchObject({ label: 'Postgres', subtitle: 'primary' });
    });

    it('accepts a subtitle after a numeric label', () => {
      const { graph, errors } = parse('n:r 42 "the answer"');
      expect(errors).toEqual([]);
      expect(graph.nodes[0]).toMatchObject({ label: '42', subtitle: 'the answer' });
    });

    it('accepts a subtitle on a node without a shape', () => {
      const { graph, errors } = parse('main "Title" "Sub"');
      expect(errors).toEqual([]);
      expect(graph.nodes[0]).toMatchObject({ id: 'main', label: 'Title', subtitle: 'Sub' });
      expect(graph.nodes[0].shape).toBeUndefined();
    });

    it('parses the color after the subtitle', () => {
      const { graph, errors } = parse('api:p "API" "REST v2" #f60');
      expect(errors).toEqual([]);
      expect(graph.nodes[0]).toMatchObject({ label: 'API', subtitle: 'REST v2', color: '#f60' });
    });

    it('accepts a trailing comment after the subtitle', () => {
      const { graph, errors } = parse('a:r "Title" "Sub" // note');
      expect(errors).toEqual([]);
      expect(graph.nodes[0].subtitle).toBe('Sub');
    });

    it('reads escapes in a subtitle', () => {
      const { graph } = parse('a:r "Title" "one\\ntwo"');
      expect(graph.nodes[0].subtitle).toBe('one\ntwo');
    });

    it('reads a triple-quoted subtitle', () => {
      const { graph, errors } = parse('a:r "Title" """one\ntwo"""\nb:r');
      expect(errors).toEqual([]);
      expect(graph.nodes[0].subtitle).toBe('one\ntwo');
      expect(graph.nodes.map(n => n.id)).toEqual(['a', 'b']);
    });

    it('reads a subtitle after a triple-quoted label', () => {
      const { graph, errors } = parse('a:r """Line 1\nLine 2""" "Sub"');
      expect(errors).toEqual([]);
      expect(graph.nodes[0]).toMatchObject({ label: 'Line 1\nLine 2', subtitle: 'Sub' });
    });

    it('accepts non-ASCII text in a subtitle', () => {
      const { graph, errors } = parse('a:r "Tokyo" "東京"');
      expect(errors).toEqual([]);
      expect(graph.nodes[0].subtitle).toBe('東京');
    });

    it('drops an empty subtitle', () => {
      const { graph, errors } = parse('a:r "Title" ""');
      expect(errors).toEqual([]);
      expect(graph.nodes[0]).not.toHaveProperty('subtitle');
    });
  });

  describe('errors', () => {
    it('still rejects a bare second word with the multi-word label hint', () => {
      const { errors } = parse('login:r User Login');
      expect(errors).toHaveLength(1);
      expect(errors[0].message).toMatch(/multi-word labels must be quoted: "User Login"/);
    });

    it('rejects a bare word after the subtitle', () => {
      const { errors } = parse('a:r "Title" "Sub" extra');
      expect(errors).toHaveLength(1);
      expect(errors[0]).toMatchObject({ line: 1, column: 19 });
      expect(errors[0].message).toMatch(/Unexpected 'extra' after subtitle/);
    });

    it('rejects a third string', () => {
      const { errors } = parse('a:r "Title" "Sub" "Third"');
      expect(errors).toHaveLength(1);
      expect(errors[0].message).toMatch(/after end of statement/);
    });

    it('does not allow a subtitle on an edge', () => {
      const { errors } = parse('a>b "label" "sub"');
      expect(errors).toHaveLength(1);
      expect(errors[0].message).toMatch(/after end of statement/);
    });

    it('does not allow a subtitle on a group', () => {
      const { errors } = parse('@g "Group" "sub"{a b}');
      expect(errors.length).toBeGreaterThan(0);
    });
  });

  describe('graphToGlypho', () => {
    it('writes the subtitle as a second quoted string', () => {
      const out = graphToGlypho(graphOf([{ id: 'a', shape: 'r', label: 'Main Node Title', subtitle: 'Node subtitle' }]));
      expect(out).toBe('a:r "Main Node Title" "Node subtitle"');
    });

    it('quotes a single-word subtitle', () => {
      const out = graphToGlypho(graphOf([{ id: 'db', shape: 'c', label: 'Postgres', subtitle: 'primary' }]));
      expect(out).toBe('db:c Postgres "primary"');
    });

    it('places the subtitle before the color', () => {
      const out = graphToGlypho(graphOf([{ id: 'a', shape: 'p', label: 'API', subtitle: 'REST v2', color: '#f60' }]));
      expect(out).toBe('a:p API "REST v2" #f60');
    });

    it('writes the id as the label when only a subtitle is set', () => {
      const out = graphToGlypho(graphOf([{ id: 'a', subtitle: 'details' }]));
      expect(out).toBe('a:r a "details"');
      expect(parse(out).graph.nodes[0]).toMatchObject({ label: 'a', subtitle: 'details' });
    });

    for (const subtitle of ['plain', 'two words', '42', 'say "hi"', 'back\\slash', 'a\nb', 'a\nb """ c', 'ends\nin "', '日本語']) {
      it(`round-trips the subtitle ${JSON.stringify(subtitle)}`, () => {
        const src = graphToGlypho(graphOf([{ id: 'n', shape: 'r', label: 'Title', subtitle }]));
        const { graph, errors } = parse(src);
        expect(errors).toEqual([]);
        expect(graph.nodes[0]).toMatchObject({ label: 'Title', subtitle });
      });
    }

    it('round-trips a source with subtitles unchanged', () => {
      const src = '>TB\nmain:r "Main Node Title" "Node subtitle or description"\nnext:r "Next Step"\nmain>next';
      expect(graphToGlypho(parse(src).graph)).toBe(src);
    });
  });

  describe('exports to single-label formats', () => {
    const graph = graphOf([{ id: 'a', shape: 'r', label: 'Title', subtitle: 'Sub "text"' }]);

    it('Mermaid puts the subtitle on its own line', () => {
      expect(graphToMermaid(graph)).toContain('a["Title<br/>Sub &quot;text&quot;"]');
    });

    it('DOT puts the subtitle on its own line', () => {
      expect(graphToDot(graph)).toContain('label="Title\\nSub \\"text\\""');
    });

    it('JSON Canvas puts the subtitle on its own line', () => {
      const canvas = JSON.parse(graphToJsonCanvas(graph));
      expect(canvas.nodes[0].text).toBe('Title\nSub "text"');
    });

    it('uses the id as the first line when only a subtitle is set', () => {
      const idOnly = graphOf([{ id: 'a', subtitle: 'details' }]);
      expect(graphToMermaid(idOnly)).toContain('a["a<br/>details"]');
      expect(graphToDot(idOnly)).toContain('label="a\\ndetails"');
      expect(JSON.parse(graphToJsonCanvas(idOnly)).nodes[0].text).toBe('a\ndetails');
    });
  });
});
