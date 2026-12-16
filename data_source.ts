import type { ResourceAccessor } from './resource_accessor.ts';

/**
 * Data source types and interfaces for the BB Tools Framework.
 * Provides the plugin-facing part of BB's data source connections.
 *
 * A data source connection is one configured data source of a project (a directory, a Notion
 * workspace, a Google Drive, ...). A tool finds one through the project editor
 * (`projectEditor.dsConnections`, `getDsConnectionsById`, `getDsConnectionForPrefix`), checks what it
 * may do with `hasCapability`, builds resource URIs with `getUriForResource` and reads, writes and
 * lists resources through `getResourceAccessor()`.
 *
 * BB's connections have more members (the user context, auth, provider internals); plugins should
 * not rely on them.
 *
 * KEEP IN SYNC with bb-saas: mirrors `api/src/dataSources/interfaces/dataSourceConnection.ts` and
 * `shared/src/types/dataSource.types.ts` as seen by tools. When those change, update this file and
 * publish a new version; see docs/keeping-in-sync.md.
 *
 * @module
 */

/**
 * Data source provider types supported by BB.
 * Identifies the underlying provider technology; other strings name providers added later
 * (including MCP server types).
 *
 * @example
 * ```ts
 * const type: DataSourceProviderType = 'filesystem';
 * ```
 */
export type DataSourceProviderType =
  | 'filesystem'
  | 'contentstore'
  | 'database'
  | 'notion'
  | 'google'
  | 'mcp'
  // deno-lint-ignore ban-types
  | (string & {});

/**
 * Data source access methods.
 * Indicates how BB interacts with the data source.
 *
 * @example
 * ```ts
 * const method: DataSourceAccessMethod = 'bb';
 * ```
 */
export type DataSourceAccessMethod = 'bb' | 'mcp';

/**
 * Operations a data source may support or allow.
 * Check one with `dsConnection.hasCapability(capability)` before using it.
 *
 * @example
 * ```ts
 * const capabilities: DataSourceCapability[] = ['read', 'write', 'list'];
 * ```
 */
export type DataSourceCapability =
  | 'read'
  | 'write'
  | 'list'
  | 'search'
  | 'move'
  | 'delete'
  | 'edit'
  | 'execute'
  | 'listen';

/**
 * Data source configuration.
 * Provider-specific settings; only the filesystem root is described here.
 *
 * @example
 * ```ts
 * const root = dsConnection.config.dataSourceRoot; // filesystem data sources only
 * ```
 */
export interface DataSourceConfig {
  /** Root directory of a filesystem data source */
  dataSourceRoot?: string;
}

/**
 * Data source connection interface.
 * Represents a configured data source of the project, as seen by tools.
 *
 * @example
 * ```ts
 * async function readme(ds: DataSourceConnection): Promise<string | undefined> {
 *   if (!ds.enabled || !ds.hasCapability('read')) return undefined;
 *   const accessor = await ds.getResourceAccessor();
 *   const { content } = await accessor.loadResource(ds.getUriForResource('README.md'));
 *   return typeof content === 'string' ? content : new TextDecoder().decode(content);
 * }
 * ```
 */
export interface DataSourceConnection {
  /**
   * Unique identifier for this connection.
   *
   * @example
   * ```ts
   * const id = dsConnection.id; // 'ds-abc123'
   * ```
   */
  readonly id: string;

  /**
   * Human-readable name for this connection.
   *
   * @example
   * ```ts
   * const name = dsConnection.name; // 'project-files'
   * ```
   */
  readonly name: string;

  /**
   * The connection's own description, set by the user (at most 2000 characters).
   * When absent, the provider's description applies.
   *
   * @example
   * ```ts
   * const about = dsConnection.customDescription ?? 'No description';
   * ```
   */
  readonly customDescription?: string;

  /**
   * Provider type (filesystem, google, notion, etc.).
   *
   * @example
   * ```ts
   * if (dsConnection.providerType === 'filesystem') {
   *   // Handle filesystem-specific logic
   * }
   * ```
   */
  readonly providerType: DataSourceProviderType;

  /**
   * Access method (bb or mcp).
   *
   * @example
   * ```ts
   * const method = dsConnection.accessMethod; // 'bb'
   * ```
   */
  readonly accessMethod: DataSourceAccessMethod;

  /**
   * Operations the connection's provider supports. This is not what the connection allows: use
   * {@link DataSourceConnection.hasCapability} for that.
   *
   * @example
   * ```ts
   * const canSearch = dsConnection.capabilities.includes('search');
   * ```
   */
  readonly capabilities: DataSourceCapability[];

  /**
   * Provider-specific configuration.
   *
   * @example
   * ```ts
   * if (dsConnection.providerType === 'filesystem') {
   *   const root = dsConnection.config.dataSourceRoot;
   * }
   * ```
   */
  readonly config: DataSourceConfig;

  /**
   * Whether this connection is currently enabled.
   *
   * @example
   * ```ts
   * if (!dsConnection.enabled) {
   *   console.warn('Data source is disabled');
   * }
   * ```
   */
  readonly enabled: boolean;

  /**
   * Whether this is the primary data source.
   *
   * @example
   * ```ts
   * if (dsConnection.isPrimary) {
   *   console.log('This is the default data source');
   * }
   * ```
   */
  readonly isPrimary: boolean;

  /**
   * A fixed URI prefix for resources in this data source. BB currently leaves it unset and derives
   * the prefix from `accessMethod`, `providerType` and `name`, with the name lowercased and cleaned
   * (whitespace turned into `-`, characters other than letters, digits, `_` and `-` removed), so a
   * data source named `Project Files` has the prefix `bb+filesystem+project-files`: don't rely on it. To find the prefix of a resource URI, take its first three `+`-separated parts.
   */
  readonly uriPrefix?: string;

  /**
   * A URI template for resources in this data source. BB currently leaves it unset; build URIs with
   * {@link DataSourceConnection.getUriForResource}.
   */
  readonly uriTemplate?: string;

  /**
   * Whether the connection allows an operation: its capability grant includes it and its provider
   * supports it. Resource accessor calls check this too, and throw when it is false.
   *
   * @param capability The operation to check
   *
   * @example
   * ```ts
   * if (!dsConnection.hasCapability('write')) {
   *   throw new Error(`Data source ${dsConnection.name} is read-only`);
   * }
   * ```
   */
  hasCapability(capability: DataSourceCapability): boolean;

  /**
   * Build the full BB URI of a resource in this data source.
   *
   * @param resourcePath A path relative to the data source root (`src/config.ts`), a path with the
   *   provider's scheme (`file:./src/config.ts`), or a full URI of this data source (returned as it
   *   is). A full URI of another data source throws.
   * @returns The URI to pass to the resource accessor
   *
   * @example
   * ```ts
   * const uri = dsConnection.getUriForResource('src/config.ts');
   * // 'bb+filesystem+project-files+file:./src/config.ts'
   * ```
   */
  getUriForResource(resourcePath: string): string;

  /**
   * Get the resource accessor that reads, writes and lists this data source's resources.
   *
   * @example
   * ```ts
   * const accessor = await dsConnection.getResourceAccessor();
   * const { resources } = await accessor.listResources({ path: 'src' });
   * ```
   */
  getResourceAccessor(): Promise<ResourceAccessor>;
}
