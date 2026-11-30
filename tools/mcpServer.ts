/**
 * ConduitCraft as an MCP server: lets an AI assistant (Microsoft 365 Copilot, GitHub Copilot, Claude, any MCP client)
 * validate, render, import, compare and share ConduitCraft diagrams. The tools live in `tools/mcpTools.ts`; this file
 * registers them with the MCP SDK and serves them.
 *
 *   pnpm mcp                 Streamable HTTP on http://127.0.0.1:8787/mcp (for Microsoft 365 Copilot via a dev tunnel)
 *   pnpm mcp --port 9000     another port (or PORT=9000)
 *   pnpm mcp --stdio         stdio, for local clients that start the server themselves (VS Code, Claude Desktop)
 *
 * The HTTP server is stateless: every POST gets a fresh server and transport, so it runs behind any proxy, tunnel or
 * serverless host. It has no authentication; see docs/m365-copilot.md before exposing it beyond a dev tunnel.
 */
import { readFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import { pathToFileURL } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';
import {
  checkSourceDrift,
  createShareLink,
  DEFAULT_STUDIO_URL,
  diffDiagrams,
  getBlueprintRules,
  importSource,
  renderDiagram,
  SOURCE_KINDS,
  validateBlueprint,
  type ToolResult,
} from './mcpTools';

const VERSION = (JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string }).version;
const RULES = readFileSync(new URL('../docs/llm-rules.md', import.meta.url), 'utf8');
const STUDIO_URL = process.env.CONDUITCRAFT_BASE_URL || DEFAULT_STUDIO_URL;

const INSTRUCTIONS = `ConduitCraft is an architecture diagramming studio. A diagram is a Blueprint file: YAML front matter (title, zones, nodes, edges, simulations) and optionally a Mermaid block.
To draw a diagram from a description, an image or a whiteboard photo: call get_blueprint_rules once, write the Blueprint file by those rules, call validate_blueprint and fix any errors, then call create_share_link and give the user the link and the file.
To start from Docker Compose, Kubernetes, OpenAPI, AsyncAPI, an OpenTelemetry or Jaeger trace, draw.io, Excalidraw or Mermaid text: call import_source.
Never invent components, wires or numbers that the user's source does not show.`;

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;

const BLUEPRINT_ARG = z
  .string()
  .describe('The diagram: a Blueprint file (YAML front matter between --- lines), Blueprint JSON, or a Mermaid flowchart.');

const toContent = (result: ToolResult) => ({
  content: [{ type: 'text' as const, text: result.text }],
  ...(result.isError ? { isError: true } : {}),
});

/** A new MCP server with every ConduitCraft tool registered. */
export function buildServer(): McpServer {
  const server = new McpServer({ name: 'conduitcraft', title: 'ConduitCraft', version: VERSION }, { instructions: INSTRUCTIONS });

  server.registerTool(
    'get_blueprint_rules',
    {
      title: 'Get the Blueprint format rules',
      description:
        'Returns the rules for writing a ConduitCraft Blueprint file: the YAML schema, component kinds, wires, zones, frames, scenarios, and what may and may not be inferred. Call this once before writing or editing a Blueprint by hand, for example to convert an architecture image, a whiteboard photo or a written description.',
      annotations: READ_ONLY,
    },
    async () => toContent(getBlueprintRules(RULES)),
  );

  server.registerTool(
    'validate_blueprint',
    {
      title: 'Validate a diagram',
      description:
        'Parses a Blueprint file, Blueprint JSON or Mermaid flowchart and runs the ConduitCraft Review rules on every page: single points of failure, cycles, orphans, queues without a dead-letter queue, caches with no store, synchronous calls into external services and more. Returns parse errors with line numbers, or the component and wire counts and every finding. Call it after writing a Blueprint and fix errors before sharing.',
      inputSchema: { blueprint: BLUEPRINT_ARG },
      annotations: READ_ONLY,
    },
    async ({ blueprint }) => toContent(validateBlueprint(blueprint)),
  );

  server.registerTool(
    'create_share_link',
    {
      title: 'Create a share link',
      description:
        'Turns a diagram into a link that opens it in the ConduitCraft studio, where the user can edit it, run traffic, fail components and export it. The whole diagram is compressed into the link; nothing is uploaded. Give the user this link whenever you produce or change a diagram.',
      inputSchema: {
        blueprint: BLUEPRINT_ARG,
        omit_images: z.boolean().optional().describe('Leave out embedded logos and custom icons to make the link shorter.'),
      },
      annotations: READ_ONLY,
    },
    async ({ blueprint, omit_images }) => toContent(await createShareLink(blueprint, STUDIO_URL, omit_images ?? false)),
  );

  server.registerTool(
    'render_diagram',
    {
      title: 'Render a diagram',
      description:
        'Renders a diagram as an SVG picture of one page, a Blueprint file (blueprint_markdown, the editable format) or Blueprint JSON. Use blueprint_markdown to tidy or convert a diagram into the standard file; use svg only when the user asks for the picture source. For a PNG, GIF or interactive HTML page, give the user a share link: the studio exports those.',
      inputSchema: {
        blueprint: BLUEPRINT_ARG,
        format: z.enum(['svg', 'blueprint_markdown', 'blueprint_json']).describe('What to produce.'),
        scheme: z.enum(['light', 'dark']).optional().describe('Colour scheme for svg. Default light.'),
        page: z.number().int().min(1).optional().describe('Page number for svg, from 1. Default 1.'),
      },
      annotations: READ_ONLY,
    },
    async ({ blueprint, format, scheme, page }) => toContent(renderDiagram(blueprint, format, scheme ?? 'light', page ?? 1)),
  );

  server.registerTool(
    'import_source',
    {
      title: 'Import a system description',
      description:
        "Converts a machine-readable system description into a ConduitCraft diagram with the studio's own importers: Docker Compose, Kubernetes manifests, OpenAPI, AsyncAPI, OpenTelemetry or Jaeger trace JSON, draw.io XML, Excalidraw JSON or a Mermaid flowchart. Returns a share link and the Blueprint file. Not for images or prose: for those, call get_blueprint_rules and write the Blueprint.",
      inputSchema: {
        text: z.string().describe('The full text of the source file.'),
        file_name: z.string().optional().describe('The file name, such as docker-compose.yml; helps pick the importer.'),
        kind: z.enum(SOURCE_KINDS).optional().describe('Which importer to use. Default auto, which guesses from the name and text.'),
        title: z.string().optional().describe('Diagram title. Default: the file name.'),
      },
      annotations: READ_ONLY,
    },
    async ({ text, file_name, kind, title }) =>
      toContent(await importSource(text, { fileName: file_name, kind, title, baseUrl: STUDIO_URL })),
  );

  server.registerTool(
    'diff_diagrams',
    {
      title: 'Compare two diagrams',
      description:
        'Summarises what changed between two versions of a diagram, page by page: components and wires added, removed or changed, and pages added or removed.',
      inputSchema: {
        before: BLUEPRINT_ARG.describe('The older version of the diagram.'),
        after: BLUEPRINT_ARG.describe('The newer version of the diagram.'),
      },
      annotations: READ_ONLY,
    },
    async ({ before, after }) => toContent(diffDiagrams(before, after)),
  );

  server.registerTool(
    'check_drift',
    {
      title: 'Check a diagram against its source',
      description:
        'Compares a diagram that was imported from a Docker Compose, Kubernetes, OpenAPI or AsyncAPI file with a newer copy of that file, and lists what the diagram no longer matches.',
      inputSchema: {
        blueprint: BLUEPRINT_ARG,
        source_text: z.string().describe('The current text of the source file.'),
        source_file_name: z.string().describe('The source file name, such as docker-compose.yml.'),
        kind: z.enum(['docker-compose', 'kubernetes', 'openapi', 'asyncapi']).optional().describe('Importer to use. Default: guessed.'),
      },
      annotations: READ_ONLY,
    },
    async ({ blueprint, source_text, source_file_name, kind }) =>
      toContent(checkSourceDrift(blueprint, source_text, source_file_name, kind)),
  );

  return server;
}

const MAX_BODY_BYTES = 4 * 1024 * 1024;

function readJsonBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error('body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : undefined);
      } catch {
        reject(new Error('invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

/** Starts the stateless Streamable HTTP server. Resolves once it is listening. */
export function startHttpServer(port: number, host = '127.0.0.1'): Promise<Server> {
  const http = createServer(async (req, res) => {
    const path = (req.url ?? '/').split('?')[0];
    if (req.method === 'GET' && (path === '/' || path === '/healthz')) {
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ ok: true, name: 'conduitcraft', version: VERSION }));
      return;
    }
    if (path !== '/mcp') {
      res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found. The MCP endpoint is /mcp.');
      return;
    }
    if (req.method !== 'POST') {
      // Stateless: no server-to-client stream and no sessions to delete.
      res.writeHead(405, { allow: 'POST', 'content-type': 'application/json' }).end(
        JSON.stringify({ jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed.' }, id: null }),
      );
      return;
    }
    let body: unknown;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      res.writeHead(400, { 'content-type': 'application/json' }).end(
        JSON.stringify({ jsonrpc: '2.0', error: { code: -32700, message: (err as Error).message }, id: null }),
      );
      return;
    }
    const server = buildServer();
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on('close', () => {
      void transport.close();
      void server.close();
    });
    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, body);
    } catch (err) {
      console.error('MCP request failed:', err);
      if (!res.headersSent) {
        res.writeHead(500, { 'content-type': 'application/json' }).end(
          JSON.stringify({ jsonrpc: '2.0', error: { code: -32603, message: 'Internal server error.' }, id: null }),
        );
      }
    }
  });
  return new Promise((resolve, reject) => {
    http.once('error', reject);
    http.listen(port, host, () => resolve(http));
  });
}

async function main(argv: string[]): Promise<void> {
  if (argv.includes('--stdio')) {
    await buildServer().connect(new StdioServerTransport());
    console.error(`ConduitCraft MCP server ${VERSION} on stdio`);
    return;
  }
  const portFlag = argv.indexOf('--port');
  const port = Number(portFlag >= 0 ? argv[portFlag + 1] : process.env.PORT || 8787);
  const hostFlag = argv.indexOf('--host');
  const host = hostFlag >= 0 ? argv[hostFlag + 1] : process.env.HOST || '127.0.0.1';
  if (!Number.isInteger(port) || port <= 0) throw new Error(`Bad port: ${port}`);
  await startHttpServer(port, host);
  console.error(`ConduitCraft MCP server ${VERSION} on http://${host}:${port}/mcp (share links open ${STUDIO_URL})`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}

