import type { DataSourceConnection } from './data_source.ts';

/**
 * Project module for the BB Tools Framework.
 * Provides the plugin-facing part of BB's project editor: which project and workspace a tool runs
 * in, and the project's data sources.
 *
 * A tool reaches project content through data sources, not through file paths: find a connection
 * here, then read, write and list its resources with the connection's resource accessor (see
 * {@link DataSourceConnection}).
 *
 * BB's project editor has many more members (the user context, the orchestrator, change tracking,
 * collaboration resources). Plugins should not rely on them: they are internal and change without
 * notice.
 *
 * KEEP IN SYNC with bb-saas: mirrors `api/src/editor/projectEditor.ts` as seen by tools. When that
 * changes, update this file and `testing.ts` and publish a new version; see docs/keeping-in-sync.md.
 *
 * @module
 */

/**
 * What a tool may use of the project it runs in: its identifiers and its data sources.
 *
 * @example Read a file from the primary data source
 * ```ts
 * async function readFile(projectEditor: IProjectEditor, path: string): Promise<string> {
 *   const { primaryDsConnection } = projectEditor.getDsConnectionsById();
 *   if (!primaryDsConnection?.hasCapability('read')) {
 *     throw new Error('The project has no readable primary data source');
 *   }
 *   const accessor = await primaryDsConnection.getResourceAccessor();
 *   const { content } = await accessor.loadResource(primaryDsConnection.getUriForResource(path));
 *   return typeof content === 'string' ? content : new TextDecoder().decode(content);
 * }
 * ```
 */
export interface IProjectEditor {
  /**
   * Unique identifier for the project.
   *
   * @example
   * ```ts
   * console.log(`Working on project: ${projectEditor.projectId}`);
   * ```
   */
  readonly projectId: string;

  /**
   * Identifier of the workspace the project belongs to.
   *
   * @example
   * ```ts
   * console.log(`Workspace: ${projectEditor.workspaceId}`);
   * ```
   */
  readonly workspaceId: string;

  /**
   * All of the project's data source connections, enabled or not. Check `enabled` (and
   * `hasCapability`) before using one.
   *
   * @example
   * ```ts
   * const filesystems = projectEditor.dsConnections.filter(
   *   (ds) => ds.enabled && ds.providerType === 'filesystem',
   * );
   * ```
   */
  readonly dsConnections: ReadonlyArray<DataSourceConnection>;

  /**
   * Find the data source connection a resource URI belongs to, from the URI's prefix: its first
   * three `+`-separated parts (access method, provider type and data source name).
   *
   * @param uriPrefix The URI prefix, such as `bb+filesystem+project-files` for
   *   `bb+filesystem+project-files+file:./src/a.ts`
   * @returns The connection, or undefined when no connection has that prefix
   *
   * @example
   * ```ts
   * const uri = 'bb+filesystem+project-files+file:./src/a.ts';
   * const ds = projectEditor.getDsConnectionForPrefix(uri.split('+').slice(0, 3).join('+'));
   * ```
   */
  getDsConnectionForPrefix(uriPrefix: string): DataSourceConnection | undefined;

  /**
   * Resolves data source identifiers (IDs or names) to enabled DataSourceConnection objects.
   * Supports the special identifier 'all' for every enabled connection. This is the usual way for a
   * tool to turn a `dataSources` input into connections.
   *
   * @param dataSourceIds Data source IDs or names, or ['all']; omit it for the primary data source
   * @returns Object containing:
   *   - primaryDsConnection: The primary data source if it was resolved, else the first resolved one
   *   - dsConnections: The resolved connections
   *   - notFound: IDs/names that could not be resolved
   *
   * @example Get specific data sources
   * ```ts
   * const { dsConnections, notFound } = projectEditor.getDsConnectionsById([
   *   'filesystem-local',
   *   'notion-work'
   * ]);
   * if (notFound.length > 0) {
   *   console.warn(`Could not find: ${notFound.join(', ')}`);
   * }
   * ```
   *
   * @example Get the primary data source (omit the parameter)
   * ```ts
   * const { primaryDsConnection } = projectEditor.getDsConnectionsById();
   * if (primaryDsConnection) {
   *   console.log(`Primary: ${primaryDsConnection.name}`);
   * }
   * ```
   */
  getDsConnectionsById(
    dataSourceIds?: Array<string>,
  ): {
    primaryDsConnection: DataSourceConnection | undefined;
    dsConnections: DataSourceConnection[];
    notFound: string[];
  };
}
