/**
 * Checks a tool's `info.json`, so a mistake such as a misspelled `residencyPolicy` shows while you
 * build or test the tool. BB itself doesn't refuse such a file: it ignores fields it doesn't know,
 * and a tool with an unknown `residencyPolicy` counts as allowed.
 *
 * In a test:
 *
 * ```ts
 * import { assertToolInfo } from '@beyondbetter/tools/tool-info';
 *
 * Deno.test('MyTool - info.json is valid', async () => {
 *   await assertToolInfo(new URL('./info.json', import.meta.url));
 * });
 * ```
 *
 * From the command line, for a plugin, a tool directory or an `info.json`:
 *
 * ```bash
 * deno run --allow-read jsr:@beyondbetter/tools/check-tool-info my-plugin.bbplugin
 * ```
 *
 * The rules are in `tool_info_schema.json`. They cover tools only, not `manifest.json` or a data
 * source's `info.json`.
 *
 * @module
 */

import { basename, fromFileUrl, join, resolve } from '@std/path';
import { Ajv, type ErrorObject } from 'ajv';
import type { ToolConfigSchema } from './llm_tool.ts';
import schema from './tool_info_schema.json' with { type: 'json' };

/** Fields of LLMToolMetadata that BB fills in when it loads a tool, whatever info.json says */
const SET_BY_BB = ['path', 'error', 'mcpData'];

/** What BB reads of a configSchema; it takes, and ignores, all other JSON Schema keywords */
const CONFIG_SCHEMA_FIELDS = Object.keys(
  {
    type: true,
    title: true,
    description: true,
    deprecated: true,
    secret: true,
    properties: true,
    additionalProperties: true,
    items: true,
    default: true,
    'x-default-text': true,
  } satisfies Record<keyof ToolConfigSchema, true>,
);

// verbose: errors carry the value and the part of the schema it broke, which the messages quote
const validate = new Ajv({ allErrors: true, verbose: true, allowUnionTypes: true }).compile(schema);

/** The number of single-character edits between two words, a swap of neighbours counting as one */
function editDistance(a: string, b: string): number {
  const rows = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) rows[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      rows[i][j] = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        rows[i][j] = Math.min(rows[i][j], rows[i - 2][j - 2] + 1);
      }
    }
  }
  return rows[a.length][b.length];
}

/** ' (did you mean "x"?)' when one of `accepted` is close to `written`, else nothing */
function didYouMean(written: unknown, accepted: readonly string[]): string {
  if (typeof written !== 'string') return '';
  const [closest] = accepted
    .map((name) => ({ name, distance: editDistance(written.toLowerCase(), name.toLowerCase()) }))
    .sort((a, b) => a.distance - b.distance);
  return closest && closest.distance <= Math.max(1, Math.floor(closest.name.length / 3))
    ? ` (did you mean "${closest.name}"?)`
    : '';
}

/** `/examples/0/input` as `examples[0].input` */
function fieldName(instancePath: string, child?: string): string {
  const keys = instancePath.split('/').slice(1).map((key) =>
    key.replaceAll('~1', '/').replaceAll('~0', '~')
  );
  if (child !== undefined) keys.push(child);
  return keys.reduce(
    (name, key) => /^\d+$/.test(key) ? `${name}[${key}]` : name ? `${name}.${key}` : key,
    '',
  );
}

function quoted(names: readonly unknown[]): string {
  return names.map((name) => JSON.stringify(name)).join(', ');
}

/** A value as the messages show it, cut short */
function shown(value: unknown): string {
  // Not JSON.stringify for the rest: it returns undefined for undefined and throws for a bigint
  const text = typeof value === 'string' || typeof value === 'object'
    ? JSON.stringify(value)
    : String(value);
  return text.length > 80 ? `${text.slice(0, 80)}...` : text;
}

function describe(error: ErrorObject): string {
  const { instancePath, keyword, params, data, parentSchema } = error;
  const field = fieldName(instancePath);
  switch (keyword) {
    case 'required':
      return `"${fieldName(instancePath, params.missingProperty)}" is missing; it is required`;
    case 'additionalProperties': {
      const name: string = params.additionalProperty;
      const unknown = `"${fieldName(instancePath, name)}"`;
      if (!instancePath && SET_BY_BB.includes(name)) {
        return `${unknown} is set by BB when it loads the tool; leave it out`;
      }
      const accepted = Object.keys(parentSchema?.properties ?? {});
      return `${unknown} is not a known field${didYouMean(name, accepted)}; accepted fields: ${
        instancePath.startsWith('/configSchema')
          ? `${CONFIG_SCHEMA_FIELDS.join(', ')} and the other JSON Schema keywords`
          : accepted.join(', ')
      }`;
    }
    case 'enum': {
      // null is accepted, as a field left out, but not worth suggesting
      const accepted = params.allowedValues.filter((value: unknown) => value !== null);
      return `"${field}" is ${shown(data)}${didYouMean(data, accepted)}; accepted values: ${
        quoted(accepted)
      }`;
    }
    case 'type':
      return `${field ? `"${field}"` : 'the content'} is ${shown(data)}; accepted type: ${
        [params.type].flat().filter((type) => type !== 'null').join(' or ')
      }`;
    case 'pattern':
      return `"${field}" is empty; it needs some text`;
    default:
      return `"${field}" ${error.message}`;
  }
}

/**
 * Check the parsed content of an `info.json`.
 *
 * @returns One message per problem, each naming the field and what is accepted; empty when valid
 *
 * @example
 * ```ts
 * validateToolInfo({ name: 'my_tool', description: 'Does it', residencyPolicy: 'blockd' });
 * // ['"residencyPolicy" is "blockd" (did you mean "blocked"?); accepted values: "blocked", ...']
 * ```
 */
export function validateToolInfo(info: unknown): string[] {
  if (validate(info)) return [];
  // An 'if' error only says that its 'then' or 'else' failed, which has errors of its own
  return (validate.errors ?? []).filter((error) => error.keyword !== 'if').map(describe);
}

async function readJson(path: string): Promise<unknown> {
  const text = await Deno.readTextFile(path);
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error(`${path}: not valid JSON: ${(error as Error).message}`);
  }
}

/** The names of the tool directories in a directory: those its manifest.json lists, if it has one */
async function toolDirectories(directory: string): Promise<string[]> {
  let manifest: unknown;
  try {
    manifest = await readJson(join(directory, 'manifest.json'));
  } catch (error) {
    if (!(error instanceof Deno.errors.NotFound)) throw error;
    const names: string[] = [];
    for await (const entry of Deno.readDir(directory)) {
      if (entry.isDirectory && entry.name.endsWith('.tool')) names.push(entry.name);
    }
    if (names.length === 0) {
      throw new Error(
        `${directory}: no manifest.json and no .tool directories, so nothing to check`,
      );
    }
    return names.sort();
  }
  const tools = (manifest as { tools?: unknown } | null)?.tools ?? [];
  if (!Array.isArray(tools) || !tools.every((name) => typeof name === 'string')) {
    throw new Error(
      `${join(directory, 'manifest.json')}: "tools" must be a list of directory names`,
    );
  }
  return tools;
}

/** Result of {@link checkToolInfo} */
export interface ToolInfoCheck {
  /** The info.json files checked */
  files: string[];
  /** One message per problem, each starting with the file; empty when all files are valid */
  problems: string[];
}

/**
 * Check the `info.json` files at `path` and report every problem.
 *
 * @param path An `info.json`, a `.tool` directory, a `.bbplugin` directory (the tools its
 *   `manifest.json` lists) or a directory of `.tool` directories
 */
export async function checkToolInfo(path: string | URL): Promise<ToolInfoCheck> {
  const target = path instanceof URL ? fromFileUrl(path) : path;
  // '.' and '..' say nothing about the kind of directory
  const name = basename(['.', '..'].includes(basename(target)) ? resolve(target) : target);
  let files: string[];
  if (!(await Deno.stat(target)).isDirectory) files = [target];
  else if (name.endsWith('.tool')) files = [join(target, 'info.json')];
  else files = (await toolDirectories(target)).map((name) => join(target, name, 'info.json'));

  const problems: string[] = [];
  for (const file of files) {
    try {
      const found = validateToolInfo(await readJson(file));
      problems.push(...found.map((problem) => `${file}: ${problem}`));
    } catch (error) {
      if (error instanceof Deno.errors.NotFound) problems.push(`${file}: file not found`);
      else problems.push((error as Error).message);
    }
  }
  return { files, problems };
}

/**
 * Throw when an `info.json` at `path` has a problem; the message lists them all. For tests.
 *
 * @param path As for {@link checkToolInfo}
 */
export async function assertToolInfo(path: string | URL): Promise<void> {
  const { problems } = await checkToolInfo(path);
  if (problems.length > 0) throw new Error(`Invalid tool info.json:\n  ${problems.join('\n  ')}`);
}
