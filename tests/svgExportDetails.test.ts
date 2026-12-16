import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { renderDiagramSvg } from '../src/exporter/diagramSvg.ts';
import { generateStandaloneHtml } from '../src/exporter/standaloneHtml.ts';
import { createBlankDocument, createNodeFromStencil } from '../src/templates/presets.ts';

// A16b. The SVG export shows what the canvas shows: icon, eyebrow, footer label and chip, text inside shapes, and
// the colour scheme.
function docWith(shape?: 'diamond' | 'card') {
  const doc = createBlankDocument();
  const node = createNodeFromStencil('service', 'svc', 100, 100);
  node.title = 'Sorter';
  node.eyebrow = 'SERVICE';
  node.footerLeft = 'Planner API';
  node.chip = 'API';
  node.icon = 'code';
  if (shape) node.shape = shape;
  doc.nodes = [node];
  return doc;
}

describe('SVG export details', () => {
  it('keeps Blueprint card, diamond, drum and pipe outlines transparent in the vector export', () => {
    const doc = createBlankDocument();
    doc.style = 'blueprint';
    doc.nodes = [
      createNodeFromStencil('service', 80, 80, 0),
      { ...createNodeFromStencil('gate', 400, 80, 1), shape: 'diamond' },
      createNodeFromStencil('store', 720, 80, 2),
      createNodeFromStencil('queue', 1040, 80, 3),
    ];
    const svg = renderDiagramSvg(doc);
    const shapes = [...svg.matchAll(/<(rect|polygon|path|ellipse) [^>]*fill="none" stroke="#f4f8ff" stroke-width="1.75"/g)];
    assert.deepEqual(shapes.map((match) => match[1]), ['rect', 'polygon', 'path', 'ellipse', 'path', 'ellipse']);
  });

  it('draws the icon, eyebrow, footer label and chip of a card', () => {
    const svg = renderDiagramSvg(docWith('card'));
    assert.match(svg, /<polyline points="16 18 22 12 16 6"/, 'the code icon');
    for (const text of ['SERVICE', 'Planner API', '>API<']) assert.ok(svg.includes(text), text);
  });

  it('keeps the text of a diamond centred inside it', () => {
    const doc = docWith('diamond');
    const svg = renderDiagramSvg(doc);
    const cx = doc.nodes[0].x + doc.nodes[0].width / 2;
    assert.ok(svg.includes(`<text x="${cx}"`), 'text anchored at the shape centre');
    assert.ok(svg.includes('text-anchor="middle"'));
  });

  it('has a different look in dark and light', () => {
    const doc = docWith();
    const light = renderDiagramSvg(doc, undefined, undefined, 'light');
    const dark = renderDiagramSvg(doc, undefined, undefined, 'dark');
    assert.notEqual(light, dark);
    assert.ok(light.includes('fill="#ECEFEE"'));
    assert.ok(dark.includes('fill="#1D1F21"'));
    assert.equal(renderDiagramSvg(doc), light, 'light is the default');
  });

  it('exports flowchart titles at 14px/500 with wrapped multiline tspans and matching standalone HTML styling', () => {
    const doc = createBlankDocument();
    doc.diagramKind = 'flowchart';
    const d1 = createNodeFromStencil('flow-decision', 80, 60, 0);
    d1.id = 'd1';
    d1.title = 'Passport about to be printed?';
    const pill = createNodeFromStencil('flow-terminal', 80, 220, 1);
    pill.id = 'p1';
    pill.title = 'Passport Printed, new passport number allocated';
    pill.width = 244;
    const step = createNodeFromStencil('flow-step', 80, 340, 2);
    step.id = 's1';
    step.title = 'Line one\nLine two';
    doc.nodes = [d1, pill, step];

    const svg = renderDiagramSvg(doc);
    assert.match(svg, /font-family="'Instrument Sans'[^"]*" font-size="14" font-weight="500"/);
    assert.doesNotMatch(svg, /font-size="17" font-weight="600"/);
    assert.match(svg, /<tspan x="/);
    assert.ok(svg.includes('Passport about to be'));
    assert.ok(svg.includes('printed?'));
    assert.ok(svg.includes('Passport Printed, new'));
    assert.ok(svg.includes('passport number allocated'));
    assert.ok(svg.includes('Line one') && svg.includes('Line two'));

    const html = generateStandaloneHtml(doc);
    assert.match(html, /data-diagram-kind="flowchart"/);
    assert.match(html, /--cc-flow-title-size:\s*14px/);
    assert.match(html, /--cc-flow-title-weight:\s*500/);
    assert.match(html, /--cc-flow-title-line-height:\s*1\.2/);
    assert.doesNotMatch(html, /html\[data-diagram-kind="flowchart"\] \.arch-node \.node-title \{[^}]*17px/);
    assert.match(html, /padding:\s*7px 19px/);
  });
});
