#!/usr/bin/env -S deno run --allow-read
/**
 * Command that checks the `info.json` of tools: prints every problem and exits with 1 when there
 * are any. See `tool_info.ts` for what it checks and for the same check in a test.
 *
 * ```bash
 * deno run --allow-read jsr:@beyondbetter/tools/check-tool-info my-plugin.bbplugin
 * ```
 *
 * @module
 */

import { checkToolInfo } from './tool_info.ts';

if (import.meta.main) {
  if (Deno.args.length === 0 || Deno.args.some((arg) => arg.startsWith('-'))) {
    console.error('Usage: check-tool-info <plugin-dir | tool-dir | info.json>...');
    Deno.exit(1);
  }
  let checked = 0;
  const problems: string[] = [];
  for (const path of Deno.args) {
    try {
      const result = await checkToolInfo(path);
      checked += result.files.length;
      problems.push(...result.problems);
    } catch (error) {
      problems.push(
        error instanceof Deno.errors.NotFound ? `${path}: not found` : (error as Error).message,
      );
    }
  }
  for (const problem of problems) console.error(problem);
  if (problems.length > 0) Deno.exit(1);
  console.log(`info.json valid (${checked} ${checked === 1 ? 'tool' : 'tools'} checked)`);
}
