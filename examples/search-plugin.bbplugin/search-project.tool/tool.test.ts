/**
 * Tests for the Search Project tool.
 * Verifies the result shape, input validation and output formatting.
 *
 * The tool searches the test project's filesystem data source, a temporary directory.
 *
 * @module
 */

import { assert, assertEquals, assertRejects, assertStringIncludes } from '@std/assert';
import { join } from '@std/path';
import type {
  IConversationInteraction,
  LLMAnswerToolUse,
  LLMToolMetadata,
} from '@beyondbetter/tools';
import { withTestProject } from '@beyondbetter/tools/testing';
import { assertToolInfo } from '@beyondbetter/tools/tool-info';
import SearchProjectTool from './tool.ts';
import info from './info.json' with { type: 'json' };

/** The tool as BB constructs it: name, description, config and its info.json metadata */
function createTool(): SearchProjectTool {
  const metadata = { ...info, loadedFrom: 'plugin' } as unknown as LLMToolMetadata;
  return new SearchProjectTool(info.name, info.description, {}, metadata);
}

function createToolUse(toolInput: Record<string, unknown>): LLMAnswerToolUse {
  return {
    toolUseId: 'test-use',
    toolName: 'search_project',
    toolInput,
    toolValidation: { validated: true, results: '' },
  };
}

/** The tool doesn't use the interaction */
const interaction = {} as IConversationInteraction;

Deno.test({
  name: 'SearchProjectTool - info.json is valid',
  async fn() {
    await assertToolInfo(new URL('./info.json', import.meta.url));
  },
});

Deno.test({
  name: 'SearchProjectTool - Basic functionality',
  async fn() {
    await withTestProject(async (projectEditor, projectRoot) => {
      await Deno.mkdir(join(projectRoot, 'src', 'utils'), { recursive: true });
      await Deno.writeTextFile(join(projectRoot, 'src', 'a.ts'), 'export function search() {}\n');
      await Deno.writeTextFile(join(projectRoot, 'src', 'utils', 'b.ts'), 'const FUNCTION = 1;\n');
      await Deno.writeTextFile(join(projectRoot, 'src', 'c.ts'), 'const x = 1;\n');
      await Deno.writeTextFile(join(projectRoot, 'README.md'), 'function docs\n');

      const result = await createTool().runTool(
        interaction,
        createToolUse({ filePattern: '**/*.ts', contentPattern: 'function' }),
        projectEditor,
      );

      assertEquals(typeof result.toolResults, 'string');
      assertStringIncludes(result.toolResults as string, 'content pattern "function"');
      assertStringIncludes(result.toolResults as string, 'file pattern "**/*.ts"');
      assertStringIncludes(
        result.toolResults as string,
        '<files>\nsrc/a.ts\nsrc/utils/b.ts\n</files>',
      );
      assertStringIncludes(result.toolResponse, 'Found 2 files');
      assertStringIncludes(result.bbResponse as string, 'BB found 2 files');
    });
  },
});

Deno.test({
  name: 'SearchProjectTool - case sensitivity, file patterns and size',
  async fn() {
    await withTestProject(async (projectEditor, projectRoot) => {
      await Deno.mkdir(join(projectRoot, 'docs', 'deep'), { recursive: true });
      await Deno.writeTextFile(join(projectRoot, 'docs', 'a.md'), 'Class\n');
      await Deno.writeTextFile(join(projectRoot, 'docs', 'deep', 'b.md'), 'class\n');
      await Deno.writeTextFile(join(projectRoot, 'top.md'), 'x'.repeat(100));

      const run = async (toolInput: Record<string, unknown>) =>
        (await createTool().runTool(interaction, createToolUse(toolInput), projectEditor))
          .toolResults as string;

      assertStringIncludes(
        await run({ contentPattern: 'Class', caseSensitive: true }),
        '<files>\ndocs/a.md\n</files>',
      );
      assertStringIncludes(
        await run({ contentPattern: 'Class' }),
        '<files>\ndocs/a.md\ndocs/deep/b.md\n</files>',
      );
      // `**/` after a directory: subdirectories only
      assertStringIncludes(
        await run({ filePattern: 'docs/**/*' }),
        '<files>\ndocs/deep/b.md\n</files>',
      );
      assertStringIncludes(await run({ filePattern: 'docs/*' }), '<files>\ndocs/a.md\n</files>');
      assertStringIncludes(await run({ sizeMin: 50 }), '<files>\ntop.md\n</files>');
    });
  },
});

Deno.test({
  name: 'SearchProjectTool - refuses a data source it may not list',
  async fn() {
    await withTestProject(async (projectEditor) => {
      await assertRejects(
        () => createTool().runTool(interaction, createToolUse({ filePattern: '*' }), projectEditor),
        Error,
        'does not allow listing',
      );
    }, { dataSource: { capabilities: ['read'] } });
  },
});

Deno.test({
  name: 'SearchProjectTool - Browser formatter',
  fn() {
    const result = createTool().formatLogEntryToolUse(
      { filePattern: '*.ts', contentPattern: 'function', caseSensitive: true },
      'browser',
    );

    // JSX elements
    assertEquals(typeof result.title, 'object');
    assertEquals(typeof result.content, 'object');
    assertEquals(result.preview, 'Searching project files with specified criteria');
  },
});

Deno.test({
  name: 'SearchProjectTool - Console formatter',
  fn() {
    const result = createTool().formatLogEntryToolUse(
      { filePattern: '*.ts', contentPattern: 'function', caseSensitive: true },
      'console',
    );

    assertEquals(typeof result.title, 'string');
    assertStringIncludes(result.content as string, 'function');
    assertStringIncludes(result.content as string, '*.ts');
    assertEquals(result.preview, 'Searching project files with specified criteria');
  },
});

Deno.test({
  name: 'SearchProjectTool - Input validation',
  fn() {
    const tool = createTool();

    assert(
      tool.validateInput({ filePattern: '*.ts', contentPattern: 'function', caseSensitive: true }),
    );
    assert(!tool.validateInput({ filePattern: '*.ts', caseSensitive: 'yes' }));
    assert(!tool.validateInput({ sizeMin: 'large' }));
  },
});

Deno.test({
  name: 'SearchProjectTool - Result formatting',
  fn() {
    const tool = createTool();
    const resultContent = '2 files match the search criteria: content pattern "function"\n' +
      '<files>\nsrc/file1.ts\nsrc/file2.ts\n</files>';

    const browserResult = tool.formatLogEntryToolResult(resultContent, 'browser');
    assertEquals(typeof browserResult.title, 'object');
    assertEquals(typeof browserResult.content, 'object');
    assertEquals(browserResult.preview, 'Found 2 files');

    const consoleResult = tool.formatLogEntryToolResult(resultContent, 'console');
    assertEquals(typeof consoleResult.title, 'string');
    assertStringIncludes(consoleResult.content as string, 'src/file1.ts');
    assertEquals(consoleResult.preview, 'Found 2 files');

    const errorResult = tool.formatLogEntryToolResult(
      'Error: unreadable directory\n\n0 files match the search criteria: file pattern "*.ts"',
      'console',
    );
    assertEquals(errorResult.preview, 'Search completed with 1 error(s)');
  },
});
