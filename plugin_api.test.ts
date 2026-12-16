/**
 * The plugin-facing API end to end: a plugin tool, written only against this package's types,
 * finds a data source, then reads, writes and lists its resources. It runs here against the test
 * project editor; the same calls work on BB's own project editor and data sources.
 */

import { assert, assertEquals, assertRejects, assertStringIncludes } from '@std/assert';
import { join } from '@std/path';
import LLMTool, {
  type DataSourceConnection,
  type IConversationInteraction,
  type IProjectEditor,
  type LLMAnswerToolUse,
  type LLMToolInputSchema,
  type LLMToolLogEntryFormattedResult,
  type LLMToolMetadata,
  type LLMToolRunResult,
  type ToolUsageStats,
} from '@beyondbetter/tools';
import { createTestDataSourceConnection, withTestProject } from '@beyondbetter/tools/testing';

interface AppendNoteInput {
  /** Name or id of the data source; the primary one when absent */
  dataSource?: string;
  /** File to append to, relative to the data source root */
  path: string;
  line: string;
}

/** Appends a line to a file and reports the files beside it */
class AppendNoteTool extends LLMTool {
  get inputSchema(): LLMToolInputSchema {
    return {
      type: 'object',
      properties: {
        dataSource: { type: 'string' },
        path: { type: 'string' },
        line: { type: 'string' },
      },
      required: ['path', 'line'],
    };
  }

  async runTool(
    _interaction: IConversationInteraction,
    toolUse: LLMAnswerToolUse,
    projectEditor: IProjectEditor,
  ): Promise<LLMToolRunResult> {
    const { dataSource, path, line } = toolUse.toolInput as unknown as AppendNoteInput;

    // Find the data source
    const { primaryDsConnection: dsConnection, notFound } = projectEditor.getDsConnectionsById(
      dataSource ? [dataSource] : undefined,
    );
    if (!dsConnection) throw new Error(`No data source ${notFound.join(', ')}`);
    for (const capability of ['read', 'write', 'list'] as const) {
      if (!dsConnection.hasCapability(capability)) {
        throw new Error(`Data source ${dsConnection.name} does not allow ${capability}`);
      }
    }

    const accessor = await dsConnection.getResourceAccessor();
    if (!accessor.writeResource) throw new Error(`Data source ${dsConnection.name} is read-only`);
    const uri = dsConnection.getUriForResource(path);

    // Read
    let existing = '';
    try {
      const { content } = await accessor.loadResource(uri);
      existing = typeof content === 'string' ? content : new TextDecoder().decode(content);
    } catch {
      // a new file
    }

    // Write
    const written = await accessor.writeResource(uri, `${existing}${line}\n`, {
      createMissingDirectories: true,
    });

    // List
    const dir = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
    const { resources } = await accessor.listResources({ path: dir });
    const files = resources.filter((resource) => resource.type !== 'directory');
    const listing = files.map((resource) => resource.uri).join('\n');

    return {
      toolResults: `Appended to ${written.uri}\n${listing}`,
      toolResponse: `Appended a line to ${path}`,
      bbResponse: { data: { uri: written.uri, files: files.length } },
    };
  }

  formatLogEntryToolUse(): LLMToolLogEntryFormattedResult {
    return { title: 'Append note', content: '', preview: '' };
  }

  formatLogEntryToolResult(): LLMToolLogEntryFormattedResult {
    return { title: 'Append note', content: '', preview: '' };
  }
}

function createTool(): AppendNoteTool {
  const metadata = { name: 'append_note', loadedFrom: 'plugin' } as unknown as LLMToolMetadata;
  return new AppendNoteTool('append_note', 'Append a line to a file', {}, metadata);
}

function toolUse(toolInput: AppendNoteInput): LLMAnswerToolUse {
  return {
    toolUseId: 'use-1',
    toolName: 'append_note',
    toolInput: toolInput as unknown as LLMAnswerToolUse['toolInput'],
    toolValidation: { validated: true, results: '' },
  };
}

const interaction: IConversationInteraction = {
  getToolUsageStats: (): ToolUsageStats => ({
    toolCounts: new Map(),
    toolResults: new Map(),
    lastToolUse: '',
    lastToolSuccess: true,
  }),
};

Deno.test('plugin API - a tool reads, writes and lists a resource of the primary data source', async () => {
  await withTestProject(async (projectEditor, projectRoot) => {
    await Deno.mkdir(join(projectRoot, 'notes'));
    await Deno.writeTextFile(join(projectRoot, 'notes', 'today.md'), 'first\n');
    await Deno.writeTextFile(join(projectRoot, 'notes', 'other.md'), '');

    const result = await createTool().runTool(
      interaction,
      toolUse({ path: 'notes/today.md', line: 'second' }),
      projectEditor,
    );

    assertEquals(
      await Deno.readTextFile(join(projectRoot, 'notes', 'today.md')),
      'first\nsecond\n',
    );
    assertStringIncludes(
      result.toolResults as string,
      'Appended to bb+filesystem+local+file:./notes/today.md',
    );
    assertStringIncludes(result.toolResults as string, 'file:./notes/other.md');
    assertEquals(result.bbResponse, {
      data: { uri: 'bb+filesystem+local+file:./notes/today.md', files: 2 },
    });
  });
});

Deno.test('plugin API - a tool finds another data source by name and by URI prefix', async () => {
  const otherRoot = await Deno.makeTempDir();
  try {
    const other = createTestDataSourceConnection(otherRoot, { name: 'docs', isPrimary: false });
    await withTestProject(async (projectEditor) => {
      await createTool().runTool(
        interaction,
        toolUse({ dataSource: 'docs', path: 'new.md', line: 'hello' }),
        projectEditor,
      );
      assertEquals(await Deno.readTextFile(join(otherRoot, 'new.md')), 'hello\n');

      const found: DataSourceConnection | undefined = projectEditor.getDsConnectionForPrefix(
        'bb+filesystem+docs',
      );
      assert(found);
      const accessor = await found.getResourceAccessor();
      const { content } = await accessor.loadResource(found.getUriForResource('new.md'));
      assertEquals(content, 'hello\n');
    }, { additionalDsConnections: [other] });
  } finally {
    await Deno.remove(otherRoot, { recursive: true });
  }
});

Deno.test('plugin API - a tool sees what a data source does not allow', async () => {
  await withTestProject(async (projectEditor) => {
    await assertRejects(
      () => createTool().runTool(interaction, toolUse({ path: 'a.md', line: 'x' }), projectEditor),
      Error,
      'does not allow write',
    );
  }, { dataSource: { capabilities: ['read', 'list'] } });
});

Deno.test('plugin API - an unknown data source is reported', async () => {
  await withTestProject(async (projectEditor) => {
    await assertRejects(
      () =>
        createTool().runTool(
          interaction,
          toolUse({ dataSource: 'nope', path: 'a.md', line: 'x' }),
          projectEditor,
        ),
      Error,
      'No data source nope',
    );
  });
});
