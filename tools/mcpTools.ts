/**
 * The MCP server's tools as plain functions: each takes its arguments and returns the text an MCP client reads.
 * No SDK and no `fs` here, so tests call them directly; `tools/mcpServer.ts` registers them with the SDK and serves
 * them over stdio or Streamable HTTP. Like the command line tool, they use exactly the modules the browser uses.
 */
import { checkDiagram, diffSummary, loadDiagram, checkDrift, renderJson, renderSvgPages } from './cliCore';
import { importMermaidOrBlueprint, serializeToBlueprintMarkdown } from '../src/core/parser';
import { pageList } from '../src/core/pages';
import { createShareUrl, docHasImages, LARGE_URL_WARNING_THRESHOLD } from '../src/studio/shareLink';
import { convertCompose } from '../src/importers/compose';
import { convertKubernetes } from '../src/importers/kubernetes';
import { convertOpenApi } from '../src/importers/openapi';
import { convertAsyncApi } from '../src/importers/asyncapi';
import { convertExcalidraw } from '../src/importers/excalidraw';
import { convertTraces } from '../src/importers/traces';
import { convertDrawio, readDrawio } from '../src/importers/drawio';
import {
  looksLikeAsyncApi,
  looksLikeCompose,
  looksLikeDrawio,
  looksLikeExcalidraw,
  looksLikeKubernetes,
  looksLikeOpenApi,
  looksLikeTrace,
} from '../src/importers/sniff';
import type { DiagramDocument, ImportIssue } from '../src/types';

/** Where share links open. Override with the `CONDUITCRAFT_BASE_URL` environment variable for a self-hosted studio. */
export const DEFAULT_STUDIO_URL = 'https://josephse.github.io/ConduitCraft/';

/** What a tool returns: text for the model, `isError` when the input could not be used. */
export interface ToolResult {
  text: string;
  isError?: boolean;
}

const fail = (text: string): ToolResult => ({ text, isError: true });

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Components and wires across every page, top level only (nested levels are inside their components). */
function counts(doc: DiagramDocument): { components: number; wires: number; pages: number } {
  const pages = pageList(doc);
  let components = doc.nodes.length;
  let wires = doc.edges.length;
  for (const page of doc.pages ?? []) {
    components += page.nodes.length;
    wires += page.edges.length;
  }
  return { components, wires, pages: pages.length };
}

function describeDoc(doc: DiagramDocument): string {
  const c = counts(doc);
  const title = doc.title?.trim() ? `"${doc.title.trim()}"` : 'Untitled diagram';
  return `${title}: ${plural(c.components, 'component')}, ${plural(c.wires, 'wire')}${c.pages > 1 ? `, ${plural(c.pages, 'page')}` : ''}`;
}

function formatIssues(issues: ImportIssue[]): string[] {
  return issues.map((i) => `- ${i.level}${i.line ? ` (line ${i.line})` : ''}: ${i.message}`);
}

/** Loads the diagram text or explains, for the model, why it could not. */
function load(text: string): { ok: true; doc: DiagramDocument; issues: ImportIssue[] } | { ok: false; result: ToolResult } {
  if (!text || !text.trim()) return { ok: false, result: fail('The diagram text is empty. Pass a Blueprint file, Blueprint JSON or a Mermaid flowchart.') };
  const loaded = loadDiagram(text);
  if (!loaded.ok) {
    return {
      ok: false,
      result: fail(
        `The diagram could not be read: ${loaded.error}.\n\nCall get_blueprint_rules for the Blueprint format, fix the file, and try again.`,
      ),
    };
  }
  return loaded;
}

// ---------------------------------------------------------------------------------------------------------------
// get_blueprint_rules

/** The conversion rules (docs/llm-rules.md), passed in by the server so this module stays free of `fs`. */
export function getBlueprintRules(rulesText: string): ToolResult {
  return { text: rulesText };
}

// ---------------------------------------------------------------------------------------------------------------
// validate_blueprint

export function validateBlueprint(blueprint: string): ToolResult {
  const loaded = load(blueprint);
  if (!loaded.ok) return loaded.result;
  const { doc, issues: importIssues } = loaded;
  const review = checkDiagram(doc);
  const lines: string[] = [`Valid. ${describeDoc(doc)}.`];
  const importWarnings = importIssues.filter((i) => i.level !== 'info');
  if (importWarnings.length) {
    lines.push('', 'While reading the file:', ...formatIssues(importWarnings));
  }
  if (review.issues.length === 0) {
    lines.push('', 'Review rules: no findings.');
  } else {
    const order = { error: 0, warning: 1, info: 2 } as const;
    lines.push('', `Review rules: ${plural(review.errors, 'error')}, ${plural(review.warnings, 'warning')}.`);
    for (const i of [...review.issues].sort((a, b) => order[a.level] - order[b.level])) {
      lines.push(`- ${i.level}${i.where ? ` in ${i.where}` : ''}: ${i.message} [${i.code}]`);
    }
  }
  return { text: lines.join('\n') };
}

// ---------------------------------------------------------------------------------------------------------------
// create_share_link

export async function shareLinkFor(
  doc: DiagramDocument,
  baseUrl: string,
  omitImages = false,
): Promise<{ url: string; note: string }> {
  const share = await createShareUrl(doc, { omitImages, baseUrl });
  const notes: string[] = [];
  if (share.isLarge) {
    notes.push(
      `The link is ${(share.url.length / 1024).toFixed(1)} KB, longer than the ${LARGE_URL_WARNING_THRESHOLD / 1024} KB many apps keep; it may be cut off when pasted. Offer the Blueprint file as well.`,
    );
  }
  if (!omitImages && docHasImages(doc)) {
    notes.push('The diagram has embedded pictures; pass omit_images to make the link shorter.');
  }
  return { url: share.url, note: notes.join(' ') };
}

export async function createShareLink(blueprint: string, baseUrl = DEFAULT_STUDIO_URL, omitImages = false): Promise<ToolResult> {
  const loaded = load(blueprint);
  if (!loaded.ok) return loaded.result;
  const { url, note } = await shareLinkFor(loaded.doc, baseUrl, omitImages);
  return {
    text: [
      `Share link for ${describeDoc(loaded.doc)}. It opens the diagram in the ConduitCraft studio; nothing is uploaded, the whole diagram is in the link.`,
      '',
      url,
      ...(note ? ['', note] : []),
    ].join('\n'),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// render_diagram

export type RenderFormat = 'svg' | 'blueprint_markdown' | 'blueprint_json';

/**
 * The largest text a render returns. An assistant's context is the wrong place for a big picture; past this the tool
 * says to use the share link (the studio exports PNG, SVG, GIF and interactive HTML) or the command line tool.
 * The interactive HTML export is not offered at all: it is about a megabyte, all of it script and fonts.
 */
export const MAX_RENDER_CHARS = 200_000;

export function renderDiagram(blueprint: string, format: RenderFormat, scheme: 'light' | 'dark' = 'light', page = 1): ToolResult {
  const loaded = load(blueprint);
  if (!loaded.ok) return loaded.result;
  const { doc } = loaded;
  switch (format) {
    case 'svg': {
      const pages = renderSvgPages(doc, scheme);
      const chosen = pages.find((p) => p.number === page);
      if (!chosen) return fail(`There is no page ${page}; the diagram has ${plural(pages.length, 'page')}.`);
      if (chosen.svg.length > MAX_RENDER_CHARS) {
        return fail(
          `The SVG of page ${page} is ${(chosen.svg.length / 1024).toFixed(0)} KB, too large to return here. Give the user a share link instead; the studio exports SVG, PNG, GIF and interactive HTML.`,
        );
      }
      return { text: chosen.svg };
    }
    case 'blueprint_json':
      return { text: renderJson(doc) };
    case 'blueprint_markdown':
      return { text: serializeToBlueprintMarkdown(doc) };
    default:
      return fail(`Unknown format "${String(format)}". Use svg, blueprint_markdown or blueprint_json.`);
  }
}

// ---------------------------------------------------------------------------------------------------------------
// import_source

export const SOURCE_KINDS = [
  'auto',
  'mermaid',
  'docker-compose',
  'kubernetes',
  'openapi',
  'asyncapi',
  'trace',
  'excalidraw',
  'drawio',
] as const;
export type SourceKind = (typeof SOURCE_KINDS)[number];

/** The importer `auto` picks, from the file name and the text, in the order the studio checks them. */
export function sniffKind(fileName: string, text: string): Exclude<SourceKind, 'auto'> {
  if (looksLikeDrawio(fileName, text)) return 'drawio';
  if (looksLikeExcalidraw(fileName, text)) return 'excalidraw';
  if (looksLikeTrace(fileName, text)) return 'trace';
  if (looksLikeOpenApi(fileName, text)) return 'openapi';
  if (looksLikeAsyncApi(fileName, text)) return 'asyncapi';
  // The YAML checks look at the extension; a bare paste has none, so try them as if it were a .yaml file.
  const yamlName = /\.ya?ml$/i.test(fileName) ? fileName : `${fileName || 'pasted'}.yaml`;
  if (looksLikeKubernetes(yamlName, text)) return 'kubernetes';
  if (looksLikeCompose(yamlName, text)) return 'docker-compose';
  return 'mermaid';
}

async function convertSource(
  kind: Exclude<SourceKind, 'auto'>,
  text: string,
  title: string,
): Promise<{ doc: DiagramDocument; issues: ImportIssue[] }> {
  switch (kind) {
    case 'docker-compose':
      return convertCompose(text, title);
    case 'kubernetes':
      return convertKubernetes(text, title);
    case 'openapi':
      return convertOpenApi(text, title);
    case 'asyncapi':
      return convertAsyncApi(text, title);
    case 'trace':
      return convertTraces(text, title);
    case 'excalidraw':
      return convertExcalidraw(text, title);
    case 'drawio': {
      const result = convertDrawio(await readDrawio(text), 'tabs', title);
      const doc = result.docs[0];
      if (!doc) throw new Error('The draw.io file has no pages.');
      return { doc, issues: result.issues };
    }
    case 'mermaid':
      return importMermaidOrBlueprint(text);
  }
}

export async function importSource(
  text: string,
  options: { fileName?: string; kind?: SourceKind; title?: string; baseUrl?: string } = {},
): Promise<ToolResult> {
  if (!text || !text.trim()) return fail('The source text is empty.');
  const fileName = options.fileName ?? '';
  const kind = !options.kind || options.kind === 'auto' ? sniffKind(fileName, text) : options.kind;
  const title = options.title?.trim() || fileName.replace(/\.[^.]+$/, '') || 'Imported diagram';
  let converted: { doc: DiagramDocument; issues: ImportIssue[] };
  try {
    converted = await convertSource(kind, text, title);
  } catch (err) {
    return fail(`The ${kind} importer could not read the text: ${err instanceof Error ? err.message : String(err)}`);
  }
  const { doc, issues } = converted;
  const errors = issues.filter((i) => i.level === 'error');
  if (errors.length) return fail([`The ${kind} importer reported errors:`, ...formatIssues(errors)].join('\n'));
  if (counts(doc).components === 0) {
    return fail(
      `The ${kind} importer found no components.${options.kind ? '' : ' If the kind was guessed wrongly, pass kind explicitly.'} For an image or prose description, call get_blueprint_rules and write the Blueprint yourself.`,
    );
  }
  // A title the caller gives wins; otherwise keep the importer's own, and fall back to the file name.
  if (options.title?.trim()) doc.title = options.title.trim();
  else if (!doc.title?.trim()) doc.title = title;
  const { url, note } = await shareLinkFor(doc, options.baseUrl ?? DEFAULT_STUDIO_URL);
  const warnings = issues.filter((i) => i.level === 'warning');
  return {
    text: [
      `Imported as ${kind}. ${describeDoc(doc)}.`,
      ...(warnings.length ? ['', 'Importer warnings:', ...formatIssues(warnings)] : []),
      '',
      'Open in the studio:',
      url,
      ...(note ? [note] : []),
      '',
      'Blueprint file (save as name.blueprint.md):',
      '',
      serializeToBlueprintMarkdown(doc),
    ].join('\n'),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// diff_diagrams

export function diffDiagrams(before: string, after: string): ToolResult {
  const a = load(before);
  if (!a.ok) return fail(`Before: ${a.result.text}`);
  const b = load(after);
  if (!b.ok) return fail(`After: ${b.result.text}`);
  return { text: `${diffSummary(a.doc, b.doc)}.\n\nBefore: ${describeDoc(a.doc)}.\nAfter: ${describeDoc(b.doc)}.` };
}

// ---------------------------------------------------------------------------------------------------------------
// check_drift

export function checkSourceDrift(blueprint: string, sourceText: string, sourceFileName: string, kind?: string): ToolResult {
  const loaded = load(blueprint);
  if (!loaded.ok) return loaded.result;
  if (!sourceText?.trim()) return fail('The source file text is empty.');
  try {
    const drift = checkDrift(loaded.doc, sourceFileName || 'source.yaml', sourceText, kind);
    return { text: `${drift.drifted ? 'Drifted.' : 'No drift.'}\n${drift.lines.join('\n')}` };
  } catch (err) {
    return fail(err instanceof Error ? err.message : String(err));
  }
}
