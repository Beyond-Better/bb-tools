/**
 * Tests for the Search Project tool.
 * Verifies the result shape, input validation and output formatting.
 *
 * The example's search helpers are placeholders that find nothing, so these tests check the shape
 * of what the tool returns, not real matches.
 *
 * @module
 */

import { assert, assertEquals, assertStringIncludes } from '@std/assert';
import type {
  IConversationInteraction,
  LLMAnswerToolUse,
  LLMToolMetadata,
} from '@beyondbetter/tools';
import { withTestProject } from '@beyondbetter/tools/testing';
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
  name: 'SearchProjectTool - Basic functionality',
  async fn() {
    await withTestProject(async (projectEditor) => {
      const result = await createTool().runTool(
        interaction,
        createToolUse({ filePattern: '*.ts', contentPattern: 'function' }),
        projectEditor,
      );

      assertEquals(typeof result.toolResults, 'string');
      assertStringIncludes(result.toolResults as string, 'content pattern "function"');
      assertStringIncludes(result.toolResults as string, 'file pattern "*.ts"');
      assertStringIncludes(result.toolResponse, 'Found 0 files');
      assertStringIncludes(result.bbResponse as string, 'BB found 0 files');
    });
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
