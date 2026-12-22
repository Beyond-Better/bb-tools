/**
 * Tests for the Open in Browser tool.
 * Verifies the URL limit, local file path checks and output formatting.
 *
 * None of these tests opens a browser: the tool opens URLs through `npm:open`, which starts a
 * process, so only inputs the tool rejects before opening anything are run.
 *
 * @module
 */

import { assertEquals, assertRejects, assertStringIncludes } from '@std/assert';
import type {
  IConversationInteraction,
  LLMAnswerToolUse,
  LLMToolMetadata,
} from '@beyondbetter/tools';
import { withTestProject } from '@beyondbetter/tools/testing';
import { assertToolInfo } from '@beyondbetter/tools/tool-info';
import OpenInBrowserTool from './tool.ts';
import info from './info.json' with { type: 'json' };
import type { LLMToolOpenInBrowserResult } from './types.ts';

/** The tool as BB constructs it: name, description, config and its info.json metadata */
function createTool(): OpenInBrowserTool {
  const metadata = { ...info, loadedFrom: 'plugin' } as unknown as LLMToolMetadata;
  return new OpenInBrowserTool(info.name, info.description, {}, metadata);
}

function createToolUse(urls: string[], browser = 'default'): LLMAnswerToolUse {
  return {
    toolUseId: 'test-id',
    toolName: 'open_in_browser',
    toolInput: { urls, browser },
    toolValidation: { validated: true, results: '' },
  };
}

/** The tool doesn't use the interaction */
const interaction = {} as IConversationInteraction;

Deno.test({
  name: 'OpenInBrowserTool - info.json is valid',
  async fn() {
    await assertToolInfo(new URL('./info.json', import.meta.url));
  },
});

Deno.test({
  name: 'OpenInBrowserTool - rejects more than 6 URLs',
  async fn() {
    await withTestProject(async (projectEditor) => {
      const urls = ['1', '2', '3', '4', '5', '6', '7'].map((n) => `https://example.com/${n}`);
      await assertRejects(
        () => createTool().runTool(interaction, createToolUse(urls), projectEditor),
        Error,
        'Too many URLs',
      );
    });
  },
});

Deno.test({
  name: 'OpenInBrowserTool - reports missing and outside-project local files',
  async fn() {
    await withTestProject(async (projectEditor) => {
      const result = await createTool().runTool(
        interaction,
        createToolUse(['nonexistent.html', '../outside.html']),
        projectEditor,
      );

      const { opensSuccess, opensError } =
        (result.bbResponse as LLMToolOpenInBrowserResult['bbResponse']).data;
      assertEquals(opensSuccess, []);
      assertEquals(opensError.length, 2);
      assertStringIncludes(opensError[0], 'File nonexistent.html does not exist');
      assertStringIncludes(opensError[1], 'Path ../outside.html is outside data source local');
      assertStringIncludes(result.toolResponse, 'Encountered 2 error(s)');
    });
  },
});

Deno.test({
  name: 'OpenInBrowserTool - formats tool use',
  fn() {
    const tool = createTool();
    const input = { urls: ['https://example.com', 'file.html'], browser: 'firefox' };

    const browser = tool.formatLogEntryToolUse(input, 'browser');
    assertEquals(typeof browser.content, 'object');
    assertEquals(browser.preview, 'Opening 2 URL(s) in firefox');

    const console = tool.formatLogEntryToolUse(input, 'console');
    assertStringIncludes(console.content as string, 'https://example.com');
    assertStringIncludes(console.content as string, 'file.html');
    assertStringIncludes(console.content as string, 'firefox');
    assertEquals(
      tool.formatLogEntryToolUse({ urls: ['https://example.com'] }, 'console').preview,
      'Opening 1 URL(s) in default browser',
    );
  },
});

Deno.test({
  name: 'OpenInBrowserTool - formats tool results',
  fn() {
    const tool = createTool();
    const resultContent: LLMToolOpenInBrowserResult = {
      toolResult: [],
      bbResponse: {
        data: {
          opensSuccess: ['Successfully sent command to open https://example.com in firefox'],
          opensError: ['missing.html could not be opened - File missing.html does not exist'],
        },
      },
    };

    const browser = tool.formatLogEntryToolResult(resultContent, 'browser');
    assertEquals(typeof browser.content, 'object');
    assertEquals(browser.preview, 'Opened 1 URL');

    const console = tool.formatLogEntryToolResult(resultContent, 'console');
    assertStringIncludes(console.content as string, 'https://example.com');
    assertStringIncludes(console.content as string, 'missing.html could not be opened');
    assertEquals(console.preview, 'Opened 1 URL');
  },
});
