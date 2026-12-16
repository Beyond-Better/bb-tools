import type { DataSourceAccessMethod } from './data_source.ts';

/**
 * Resource access for the BB Tools Framework: how a plugin tool reads, writes and lists the
 * resources (files, pages, documents) of a data source.
 *
 * A tool gets a {@link ResourceAccessor} from a data source connection
 * (`await dsConnection.getResourceAccessor()`) and passes it resource URIs built with
 * `dsConnection.getUriForResource(path)`. This is the plugin-facing part of BB's resource accessor:
 * read (`loadResource`), write (`writeResource`) and list (`listResources`). BB's accessors have
 * more members (edit, move, delete, search); plugins should not rely on them.
 *
 * KEEP IN SYNC with bb-saas: mirrors `api/src/dataSources/interfaces/resourceAccessor.ts` and the
 * resource types in `shared/src/types/dataSourceResource.types.ts` as seen by tools. When those
 * change, update this file and publish a new version; see docs/keeping-in-sync.md.
 *
 * @module
 */

/**
 * Kind of resource. Mirrors BB's `ResourceType`.
 */
export type ResourceType =
  | 'url'
  | 'file'
  | 'directory'
  | 'memory'
  | 'api'
  | 'database'
  | 'vector_search'
  | 'mcp'
  | 'workspace'
  | 'page';

/**
 * How a resource's content is encoded: a string (`'text'`) or raw bytes (`'binary'`).
 */
export type ResourceContentType = 'text' | 'binary';

/**
 * Metadata BB keeps for a resource, as returned by {@link ResourceAccessor.loadResource},
 * {@link ResourceAccessor.listResources} and {@link ResourceAccessor.writeResource}.
 *
 * @example
 * ```ts
 * const { metadata } = await accessor.loadResource(uri);
 * console.log(`${metadata.name}: ${metadata.size} bytes, ${metadata.mimeType}`);
 * ```
 */
export interface ResourceMetadata {
  accessMethod?: DataSourceAccessMethod;
  /** Display name, usually the file name or page title */
  name?: string;
  /** Kind of resource (file, directory, page, ...) */
  type: ResourceType;
  /**
   * URI of the resource. Depending on the data source and operation this is the full BB URI or the
   * provider-relative part (e.g. `file:./src/a.ts` for filesystem listings).
   */
  uri: string;
  uriTemplate?: string;
  /** MIME type of the resource */
  mimeType: string;
  /** How the content is encoded: a string or raw bytes */
  contentType: ResourceContentType;
  extraType?: 'directory' | 'file' | 'page' | 'row' | 'block';
  description?: string;
  /** Size in bytes, when the data source knows it */
  size?: number;
  lastModified: Date;
  error?: string | null;
  /** Data source specific metadata */
  [key: string]: unknown;
}

/**
 * Options for {@link ResourceAccessor.loadResource}.
 */
export interface ResourceLoadOptions {
  /**
   * Content representation for structured data sources (Notion, Google Docs): `plainText`
   * (markdown), `structured` (blocks) or `both`. Filesystem data sources ignore it.
   */
  contentFormat?: 'plainText' | 'structured' | 'both';
  /** Load the content as bytes */
  isBinary?: boolean;
  /** Encoding for text content */
  encoding?: string;
  /** Range of bytes to load, for large resources */
  range?: { start: number; end?: number };
  /** Whether to include metadata in the result */
  includeMetadata?: boolean;
}

/**
 * Result of {@link ResourceAccessor.loadResource}.
 */
export interface ResourceLoadResult {
  /** The content: a string for text, bytes for binary resources */
  content: string | Uint8Array;
  metadata: ResourceMetadata;
  /** True when only part of the content was loaded (see `range`) */
  isPartial?: boolean;
}

/**
 * Options for {@link ResourceAccessor.listResources}.
 */
export interface ResourceListOptions {
  /** Path (relative to the data source root) of the directory or container to list */
  path?: string;
  /** How many levels to descend, for hierarchical data sources (default 1) */
  depth?: number;
  /** Maximum number of resources per page */
  pageSize?: number;
  /** Token from a previous result's pagination, to fetch the next page */
  pageToken?: string;
  /** Resource types to include (e.g. files, directories) */
  includeTypes?: string[];
}

/**
 * Pagination of a resource listing.
 */
export interface PaginationInfo {
  nextPageToken?: string;
  totalCount?: number;
  pageSize?: number;
  currentPage?: number;
}

/**
 * Result of {@link ResourceAccessor.listResources}.
 */
export interface ResourceListResult {
  resources: ResourceMetadata[];
  uriTemplate?: string;
  /** Token for the next page, when there is one */
  nextPageToken?: string;
  /** Whether more resources are available */
  hasMore?: boolean;
  pagination?: PaginationInfo;
  /** True when the data source's own limit cut the listing short */
  truncated?: boolean;
}

/**
 * Options for {@link ResourceAccessor.writeResource}.
 */
export interface ResourceWriteOptions {
  /** Create missing parent directories (filesystem data sources) */
  createMissingDirectories?: boolean;
  /** Overwrite an existing resource; `false` fails when it exists */
  overwrite?: boolean;
  /** Name or title of a new resource, for data sources that need one (Notion pages, Google Docs) */
  resourceName?: string;
  /** Encoding for text content */
  encoding?: string;
  /** MIME type to set on the resource */
  contentType?: string;
  /** Additional metadata to set on the resource */
  metadata?: Record<string, unknown>;
}

/**
 * Result of {@link ResourceAccessor.writeResource}.
 */
export interface ResourceWriteResult {
  success: boolean;
  /** URI of the written resource */
  uri: string;
  metadata: ResourceMetadata;
  bytesWritten?: number;
  /** Notices about a write that succeeded, for the tool to pass on */
  warnings?: string[];
  /** What a merging write changed, when the data source reports it */
  summary?: string;
}

/**
 * Reads, writes and lists the resources of one data source connection.
 *
 * Every call checks the connection's capability grant and throws when the operation is not allowed,
 * so check `dsConnection.hasCapability('read' | 'write' | 'list')` first to report a clear error.
 * `writeResource` is optional: data sources that cannot be written have none.
 *
 * @example
 * ```ts
 * const dsConnection = projectEditor.dsConnections.find((ds) => ds.isPrimary);
 * if (dsConnection?.hasCapability('read')) {
 *   const accessor = await dsConnection.getResourceAccessor();
 *   const { content } = await accessor.loadResource(dsConnection.getUriForResource('README.md'));
 * }
 * ```
 */
export interface ResourceAccessor {
  /** Access method of the connection */
  readonly accessMethod: DataSourceAccessMethod;

  /**
   * Load a resource's content and metadata. Needs the `read` capability.
   *
   * @param resourceUri URI of the resource, from `dsConnection.getUriForResource(path)`
   * @param options Load options
   */
  loadResource(resourceUri: string, options?: ResourceLoadOptions): Promise<ResourceLoadResult>;

  /**
   * List resources of the data source. Needs the `list` capability.
   *
   * Filesystem data sources list the directory itself first, then its files and directories
   * `depth` levels down; skip entries whose `type` is `'directory'` when you want files only.
   * When a page is full, the next page's token is in `pagination.nextPageToken` (some data sources
   * set `nextPageToken` instead); the next page may be empty.
   *
   * @param options Which directory or container to list, depth and paging
   */
  listResources(options?: ResourceListOptions): Promise<ResourceListResult>;

  /**
   * Write a resource, creating or replacing it. Needs the `write` capability; absent on data
   * sources that cannot be written.
   *
   * @param resourceUri URI of the resource, from `dsConnection.getUriForResource(path)`
   * @param content Text or bytes to write
   * @param options Write options
   */
  writeResource?(
    resourceUri: string,
    content: string | Uint8Array,
    options?: ResourceWriteOptions,
  ): Promise<ResourceWriteResult>;
}
