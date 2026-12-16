/**
 * Search Project Tool for BB Tools Framework.
 * Provides functionality to search project files by content pattern (grep),
 * file name pattern (glob), modification date, and file size.
 *
 * It shows how a plugin tool reaches project content: it finds the project's primary data source
 * (`projectEditor.getDsConnectionsById()`), checks what it may do (`hasCapability`), lists files
 * with the data source's resource accessor (`listResources`) and reads them (`loadResource`).
 *
 * Features:
 * - Content search with regex support
 * - File name pattern matching with globs
 * - Date range filtering
 * - File size filtering
 * - Case sensitivity control
 *
 * @example
 * ```ts
 * const tool = new SearchProjectTool(
 *   'search_project',
 *   'Search project files',
 *   {}
 * );
 *
 * // Search TypeScript files modified in 2024
 * await tool.runTool(interaction, {
 *   id: 'tool-1',
 *   name: 'search_project',
 *   toolInput: {
 *     filePattern: '**\/*.ts',
 *     dateAfter: '2024-01-01',
 *     dateBefore: '2024-12-31'
 *   }
 * }, projectEditor);
 * ```
 *
 * @module
 */

import LLMTool, {
  type DataSourceConnection,
  type IConversationInteraction,
  type IProjectEditor,
  type LLMAnswerToolUse,
  type LLMToolInputSchema,
  type LLMToolLogEntryFormattedResult,
  type LLMToolRunResult,
  type ResourceAccessor,
  type ResourceMetadata,
} from '@beyondbetter/tools';

import {
  formatLogEntryToolResult as formatLogEntryToolResultBrowser,
  formatLogEntryToolUse as formatLogEntryToolUseBrowser,
} from './formatter.browser.tsx';
import {
  formatLogEntryToolResult as formatLogEntryToolResultConsole,
  formatLogEntryToolUse as formatLogEntryToolUseConsole,
} from './formatter.console.ts';

/**
 * Input parameters for project search operations.
 * Supports multiple search criteria that can be combined.
 *
 * @example
 * ```ts
 * const input: SearchProjectInput = {
 *   contentPattern: 'function.*search',
 *   caseSensitive: true,
 *   filePattern: '**\/*.ts',
 *   dateAfter: '2024-01-01',
 *   sizeMax: 1048576
 * };
 * ```
 */
export interface SearchProjectInput {
  contentPattern?: string;
  caseSensitive?: boolean;
  filePattern?: string;
  dateAfter?: string;
  dateBefore?: string;
  sizeMin?: number;
  sizeMax?: number;
}

/**
 * Tool for searching project files using various criteria.
 * Supports content search, file patterns, date ranges, and size filters.
 *
 * Key Features:
 * - Regex-based content search
 * - Glob pattern file matching
 * - Date range filtering
 * - File size filtering
 * - Case sensitivity control
 * - Error handling and reporting
 *
 * @example
 * ```ts
 * const search = new SearchProjectTool(
 *   'search_project',
 *   'Search project files',
 *   {},
 *   { resourceIntensive: true }
 * );
 *
 * // Search for TypeScript files containing 'export'
 * await search.runTool(interaction, {
 *   id: 'tool-1',
 *   name: 'search_project',
 *   toolInput: {
 *     contentPattern: 'export',
 *     filePattern: '**\/*.ts'
 *   }
 * }, projectEditor);
 * ```
 */
export default class SearchProjectTool extends LLMTool {
  get inputSchema(): LLMToolInputSchema {
    return {
      type: 'object',
      properties: {
        contentPattern: {
          type: 'string',
          description: String
            .raw`A grep-compatible regular expression to search file contents. Examples:
* "function.*search" matches lines containing "function" followed by "search"
* "\bclass\b" matches the word "class" with word boundaries
* "import.*from" matches import statements
Special characters must be escaped with backslash:
* "\." for literal dot
* "\*" for literal asterisk
* "\?" for literal question mark
* "\(" and "\)" for parentheses
Leave empty to search only by file name, date, or size.`,
        },
        caseSensitive: {
          type: 'boolean',
          description:
            'Controls case sensitivity of the contentPattern regex. Default is false (case-insensitive). Examples:\n* true: "Class" matches "Class" but not "class"\n* false: "Class" matches both "Class" and "class"',
          default: false,
        },
        filePattern: {
          type: 'string',
          description:
            'Glob pattern(s) to filter files by name. IMPORTANT PATTERN RULES:\n\n1. Directory Traversal (`**`):\n   * ONLY use between directory separators\n   * Matches one or more directory levels\n   * Example: `src/**/*.ts` matches TypeScript files in src subdirectories\n   * CANNOT use within filenames\n\n2. Character Matching (`*`):\n   * Use within directory or file names\n   * Matches any characters except directory separator\n   * Example: `src/*.ts` matches TypeScript files in src directory only\n\n3. Common Patterns:\n   * `dir/*` - files IN directory only\n   * `dir/**/*` - files in subdirectories only\n   * `dir/*|dir/**/*` - files in directory AND subdirectories\n   * `**/*.test.ts` - test files at any depth\n   * `**/util/*.ts` - TypeScript files in any util directory\n\n4. Multiple Patterns:\n   * Use pipe | to separate\n   * Example: `*.ts|*.js` matches both TypeScript and JavaScript files\n   * Example: `src/*|test/*` matches files in both directories',
        },
        dateAfter: {
          type: 'string',
          description:
            'Include only files modified after this date. Must be in YYYY-MM-DD format. Example: "2024-01-01" for files modified after January 1st, 2024.',
        },
        dateBefore: {
          type: 'string',
          description:
            'Include only files modified before this date. Must be in YYYY-MM-DD format. Example: "2024-12-31" for files modified before December 31st, 2024.',
        },
        sizeMin: {
          type: 'number',
          description:
            'Include only files larger than this size in bytes. Examples:\n* 1024 for files larger than 1KB\n* 1048576 for files larger than 1MB',
        },
        sizeMax: {
          type: 'number',
          description:
            'Include only files smaller than this size in bytes. Examples:\n* 1024 for files smaller than 1KB\n* 1048576 for files smaller than 1MB',
        },
      },
    };
  }

  formatLogEntryToolUse(
    toolInput: LLMToolInputSchema,
    format: 'console' | 'browser',
  ): LLMToolLogEntryFormattedResult {
    return format === 'console'
      ? formatLogEntryToolUseConsole(toolInput)
      : formatLogEntryToolUseBrowser(toolInput);
  }

  formatLogEntryToolResult(
    resultContent: unknown,
    format: 'console' | 'browser',
  ): LLMToolLogEntryFormattedResult {
    return format === 'console'
      ? formatLogEntryToolResultConsole(resultContent)
      : formatLogEntryToolResultBrowser(resultContent);
  }

  async runTool(
    _interaction: IConversationInteraction,
    toolUse: LLMAnswerToolUse,
    projectEditor: IProjectEditor,
  ): Promise<LLMToolRunResult> {
    const input = toolUse.toolInput as SearchProjectInput;
    const {
      contentPattern,
      caseSensitive = false,
      filePattern,
      dateAfter,
      dateBefore,
      sizeMin,
      sizeMax,
    } = input;

    // Search the project's primary data source
    const { primaryDsConnection: dsConnection } = projectEditor.getDsConnectionsById();
    if (!dsConnection) {
      throw new Error('The project has no data source to search');
    }
    if (!dsConnection.hasCapability('list')) {
      throw new Error(`Data source ${dsConnection.name} does not allow listing its files`);
    }
    if (contentPattern && !dsConnection.hasCapability('read')) {
      throw new Error(`Data source ${dsConnection.name} does not allow reading its files`);
    }

    try {
      const { files, errorMessage } = await this.searchFiles(dsConnection, {
        contentPattern,
        caseSensitive,
        filePattern,
        dateAfter,
        dateBefore,
        sizeMin,
        sizeMax,
      });

      const searchCriteria = [
        contentPattern && `content pattern "${contentPattern}"`,
        contentPattern && `${caseSensitive ? 'case-sensitive' : 'case-insensitive'}`,
        filePattern && `file pattern "${filePattern}"`,
        dateAfter && `modified after ${dateAfter}`,
        dateBefore && `modified before ${dateBefore}`,
        sizeMin !== undefined && `minimum size ${sizeMin} bytes`,
        sizeMax !== undefined && `maximum size ${sizeMax} bytes`,
      ].filter(Boolean).join(', ');

      const toolResults = `${errorMessage ? `Error: ${errorMessage}\n\n` : ''}
${files.length} files match the search criteria: ${searchCriteria}
${files.length > 0 ? `\n<files>\n${files.join('\n')}\n</files>` : ''}`;

      const toolResponse =
        `Found ${files.length} files matching the search criteria: ${searchCriteria}`;
      const bbResponse =
        `BB found ${files.length} files matching the search criteria: ${searchCriteria}`;

      return { toolResults, toolResponse, bbResponse };
    } catch (error) {
      const errorMessage = `Error searching project: ${(error as Error).message}`;
      throw new Error(errorMessage);
    }
  }

  /**
   * Lists every file of the data source through its resource accessor and keeps those that match
   * the criteria. With a content pattern, each remaining text file is loaded and searched line by
   * line.
   *
   * @param dsConnection - Data source to search
   * @param criteria - Search criteria
   * @returns Matching file paths, and the files that could not be read
   * @private
   */
  private async searchFiles(
    dsConnection: DataSourceConnection,
    criteria: SearchProjectInput,
  ): Promise<{ files: string[]; errorMessage?: string }> {
    const accessor = await dsConnection.getResourceAccessor();
    const nameRegex = criteria.filePattern ? globToRegex(criteria.filePattern) : undefined;
    const contentRegex = criteria.contentPattern
      ? new RegExp(criteria.contentPattern, criteria.caseSensitive ? '' : 'i')
      : undefined;
    const after = criteria.dateAfter ? new Date(criteria.dateAfter) : undefined;
    const before = criteria.dateBefore ? new Date(criteria.dateBefore) : undefined;

    const files: string[] = [];
    const unreadable: string[] = [];
    for (const resource of await listAllResources(accessor)) {
      if (resource.type === 'directory' || resource.extraType === 'directory') continue;
      const path = resource.uri.replace(/^file:\.\//, '');
      const modified = new Date(resource.lastModified);
      if (nameRegex && !nameRegex.test(path)) continue;
      if (after && modified <= after) continue;
      if (before && modified >= before) continue;
      if (criteria.sizeMin !== undefined && (resource.size ?? 0) <= criteria.sizeMin) continue;
      if (criteria.sizeMax !== undefined && (resource.size ?? 0) >= criteria.sizeMax) continue;

      if (contentRegex) {
        try {
          const { content } = await accessor.loadResource(
            dsConnection.getUriForResource(resource.uri),
          );
          if (typeof content !== 'string') continue; // binary files have no lines to search
          if (!content.split('\n').some((line) => contentRegex.test(line))) continue;
        } catch {
          unreadable.push(path);
          continue;
        }
      }
      files.push(path);
    }

    return {
      files,
      errorMessage: unreadable.length > 0
        ? `Could not read ${unreadable.length} file(s): ${unreadable.join(', ')}`
        : undefined,
    };
  }
}

/** How deep listAllResources descends; deeper files are not searched */
const MAX_DEPTH = 32;

/** Every resource of the data source, following the accessor's pagination */
async function listAllResources(accessor: ResourceAccessor): Promise<ResourceMetadata[]> {
  const resources: ResourceMetadata[] = [];
  let pageToken: string | undefined;
  do {
    const result = await accessor.listResources({ depth: MAX_DEPTH, pageSize: 500, pageToken });
    resources.push(...result.resources);
    const next = result.nextPageToken ?? result.pagination?.nextPageToken;
    pageToken = result.resources.length > 0 && next !== pageToken ? next : undefined;
  } while (pageToken);
  return resources;
}

/**
 * Turns the tool's file patterns (globs separated by `|`) into one regular expression, matched
 * against the whole path. `*` and `?` stay within a path segment; `**\/` at the start matches any
 * number of directories (also none), elsewhere one or more, as the input schema describes.
 */
function globToRegex(patterns: string): RegExp {
  const toRegex = (glob: string) =>
    glob.split(/(\*\*\/|\*|\?)/).map((part, index) => {
      if (part === '**/') {
        return index === 1 && glob.startsWith('**/') ? '(?:[^/]+/)*' : '(?:[^/]+/)+';
      }
      if (part === '*') return '[^/]*';
      if (part === '?') return '[^/]';
      return part.replace(/[.+^${}()|[\]\\]/g, '\\$&');
    }).join('');
  return new RegExp(`^(?:${patterns.split('|').map(toRegex).join('|')})$`);
}
