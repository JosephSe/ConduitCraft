import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import {
  checkSourceDrift,
  createShareLink,
  DEFAULT_STUDIO_URL,
  diffDiagrams,
  importSource,
  MAX_RENDER_CHARS,
  renderDiagram,
  sniffKind,
  validateBlueprint,
} from '../tools/mcpTools.ts';
import { startHttpServer } from '../tools/mcpServer.ts';
import { decodeSharedDiagramFromHash, SHARE_HASH_PREFIX } from '../src/studio/shareLink.ts';
import { loadDiagram } from '../tools/cliCore.ts';
import { serializeBlueprintJson } from '../src/exporter/blueprintJson.ts';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const sample = read('src/examples/sample-blueprint.md');
const showcase = read('src/examples/flash-sale-ticketing.blueprint.json');
const compose = read('tests/fixtures/compose/docker-compose.yml');

/** The share link printed in a tool's text. */
const linkIn = (text: string): string => {
  const match = text.match(/https:\/\/\S+#share=\S+/);
  assert.ok(match, `no share link in: ${text.slice(0, 200)}`);
  return match[0];
};

describe('MCP tools', () => {
  it('validate_blueprint counts the diagram and lists Review findings', () => {
    const result = validateBlueprint(showcase);
    assert.equal(result.isError, undefined);
    assert.match(result.text, /^Valid\. "Marquee: Flash-Sale Ticketing": 36 components, 43 wires, 3 pages\./);
    assert.match(result.text, /single point of failure.*\[spof\]/);
  });

  it('validate_blueprint reports a broken file as an error with its line, and points at the rules', () => {
    const result = validateBlueprint('---\ntitle: "x"\nnodes:\n  a: [\n---');
    assert.equal(result.isError, true);
    assert.match(result.text, /line \d+/);
    assert.match(result.text, /get_blueprint_rules/);
    assert.equal(validateBlueprint('   ').isError, true);
  });

  it('create_share_link makes a link the studio decodes back into the same diagram', async () => {
    const result = await createShareLink(showcase);
    const url = linkIn(result.text);
    assert.ok(url.startsWith(`${DEFAULT_STUDIO_URL}${SHARE_HASH_PREFIX}`));
    const decoded = await decodeSharedDiagramFromHash(url.slice(url.indexOf('#')));
    assert.ok(decoded);
    const original = loadDiagram(showcase);
    assert.ok(original.ok);
    assert.equal(decoded.title, original.doc.title);
    assert.equal(decoded.nodes.length, original.doc.nodes.length);
    assert.equal(decoded.pages?.length, original.doc.pages?.length);
  });

  it('create_share_link uses another studio when asked', async () => {
    const result = await createShareLink(sample, 'https://studio.example.test/cc/');
    assert.ok(linkIn(result.text).startsWith('https://studio.example.test/cc/#share='));
  });

  it('render_diagram returns an SVG page, the Blueprint file and JSON, and refuses a missing page', () => {
    assert.match(renderDiagram(sample, 'svg').text, /^<\?xml[\s\S]*<svg[\s\S]*<\/svg>\s*$/);
    const markdown = renderDiagram(sample, 'blueprint_markdown').text;
    assert.ok(markdown.startsWith('---\n'));
    assert.equal(loadDiagram(markdown).ok, true);
    assert.equal(JSON.parse(renderDiagram(sample, 'blueprint_json').text).document.title, 'Sample Architecture Flow');
    const missing = renderDiagram(sample, 'svg', 'light', 4);
    assert.equal(missing.isError, true);
    assert.match(missing.text, /no page 4/);
    assert.ok(renderDiagram(showcase, 'svg', 'dark', 3).text.length < MAX_RENDER_CHARS);
  });

  it('import_source guesses the importer, even for a paste with no file name', () => {
    assert.equal(sniffKind('docker-compose.yml', compose), 'docker-compose');
    assert.equal(sniffKind('', compose), 'docker-compose');
    assert.equal(sniffKind('', read('tests/fixtures/kubernetes/shop.yaml')), 'kubernetes');
    assert.equal(sniffKind('', read('tests/fixtures/openapi/petstore.yaml')), 'openapi');
    assert.equal(sniffKind('', read('tests/fixtures/asyncapi/orders-v3.yaml')), 'asyncapi');
    assert.equal(sniffKind('', read('tests/fixtures/traces/otlp.json')), 'trace');
    assert.equal(sniffKind('', read('tests/fixtures/traces/jaeger.json')), 'trace');
    assert.equal(sniffKind('', read('tests/fixtures/drawio/container.drawio')), 'drawio');
    assert.equal(sniffKind('', read('tests/fixtures/excalidraw/scene.excalidraw')), 'excalidraw');
    assert.equal(sniffKind('', 'flowchart LR\n  a --> b'), 'mermaid');
  });

  for (const [name, path] of [
    ['Docker Compose', 'tests/fixtures/compose/docker-compose.yml'],
    ['Kubernetes', 'tests/fixtures/kubernetes/shop.yaml'],
    ['OpenAPI', 'tests/fixtures/openapi/petstore.yaml'],
    ['AsyncAPI', 'tests/fixtures/asyncapi/orders-v3.yaml'],
    ['an OpenTelemetry trace', 'tests/fixtures/traces/otlp.json'],
    ['draw.io', 'tests/fixtures/drawio/multipage.drawio'],
    ['Excalidraw', 'tests/fixtures/excalidraw/scene.excalidraw'],
  ] as const) {
    it(`import_source turns ${name} into a valid Blueprint and a working link`, async () => {
      const result = await importSource(read(path), { fileName: path.split('/').pop() });
      assert.equal(result.isError, undefined, result.text);
      const blueprint = result.text.slice(result.text.indexOf('\n---\n') + 1);
      const loaded = loadDiagram(blueprint);
      assert.ok(loaded.ok, loaded.ok ? '' : loaded.error);
      assert.ok(loaded.doc.nodes.length > 0);
      const url = linkIn(result.text);
      assert.ok(await decodeSharedDiagramFromHash(url.slice(url.indexOf('#'))));
    });
  }

  it('import_source imports Mermaid and says so when nothing is found', async () => {
    const mermaid = await importSource('flowchart LR\n  web[Web] --> api[API]\n  api --> db[(Orders DB)]', { title: 'Shop' });
    assert.match(mermaid.text, /^Imported as mermaid\. "Shop": 3 components, 2 wires\./);
    const nothing = await importSource('just some words about a system');
    assert.equal(nothing.isError, true);
  });

  it('diff_diagrams counts what changed', () => {
    assert.match(diffDiagrams(sample, sample).text, /^no changes\./);
    const loaded = loadDiagram(sample);
    assert.ok(loaded.ok);
    const fewer = serializeBlueprintJson({ ...loaded.doc, nodes: loaded.doc.nodes.slice(1) });
    assert.match(diffDiagrams(sample, fewer).text, /^1 component removed/);
    assert.equal(diffDiagrams('', showcase).isError, true);
  });

  it('check_drift compares an imported diagram with a newer source file', async () => {
    const imported = await importSource(compose, { fileName: 'docker-compose.yml' });
    const blueprint = imported.text.slice(imported.text.indexOf('\n---\n') + 1);
    assert.match(checkSourceDrift(blueprint, compose, 'docker-compose.yml').text, /^No drift\./);
    const grown = compose.replace('  queue:\n', '  mailer:\n    image: busybox\n    networks: [back]\n  queue:\n');
    assert.notEqual(grown, compose);
    assert.match(checkSourceDrift(blueprint, grown, 'docker-compose.yml').text, /^Drifted\./);
    assert.equal(checkSourceDrift(blueprint, 'not a source file', 'notes.txt').isError, true);
  });
});

describe('MCP server over Streamable HTTP', () => {
  let http: Server;
  let client: Client;

  before(async () => {
    http = await startHttpServer(0);
    const { port } = http.address() as AddressInfo;
    client = new Client({ name: 'test', version: '1.0.0' });
    await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${port}/mcp`)));
  });

  after(async () => {
    await client.close();
    await new Promise<void>((resolve) => http.close(() => resolve()));
  });

  it('lists the seven tools, all read-only, with the server instructions', async () => {
    const { tools } = await client.listTools();
    assert.deepEqual(
      tools.map((t) => t.name).sort(),
      ['check_drift', 'create_share_link', 'diff_diagrams', 'get_blueprint_rules', 'import_source', 'render_diagram', 'validate_blueprint'],
    );
    for (const tool of tools) assert.equal(tool.annotations?.readOnlyHint, true, tool.name);
    assert.match(client.getInstructions() ?? '', /get_blueprint_rules/);
  });

  it('calls tools end to end', async () => {
    const rules = await client.callTool({ name: 'get_blueprint_rules', arguments: {} });
    assert.match((rules.content as Array<{ text: string }>)[0].text, /^# ConduitCraft conversion rules for LLMs/);
    const share = await client.callTool({ name: 'create_share_link', arguments: { blueprint: sample } });
    assert.ok(linkIn((share.content as Array<{ text: string }>)[0].text));
    const bad = await client.callTool({ name: 'validate_blueprint', arguments: { blueprint: '---\nnodes: [\n---' } });
    assert.equal(bad.isError, true);
  });

  it('answers health checks and refuses GET on the MCP endpoint', async () => {
    const { port } = http.address() as AddressInfo;
    const health = await fetch(`http://127.0.0.1:${port}/healthz`);
    assert.equal(health.status, 200);
    assert.equal((await health.json()).name, 'conduitcraft');
    assert.equal((await fetch(`http://127.0.0.1:${port}/mcp`)).status, 405);
    assert.equal((await fetch(`http://127.0.0.1:${port}/nope`)).status, 404);
  });
});
