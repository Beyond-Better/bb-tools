/**
 * Test helpers for BB plugin tools.
 *
 * `withTestProject` runs a test against a project editor whose primary data source is a filesystem
 * data source rooted in a temporary directory, removed afterwards. The data source's resource
 * accessor reads, writes and lists real files under that directory, like BB's filesystem data
 * source, and rejects paths outside it.
 *
 * ```ts
 * import { withTestProject } from '@beyondbetter/tools/testing';
 *
 * Deno.test('MyTool - reads a project file', async () => {
 *   await withTestProject(async (projectEditor, projectRoot) => {
 *     await Deno.writeTextFile(`${projectRoot}/a.txt`, 'hello');
 *     // run the tool with projectEditor
 *   });
 * });
 * ```
 *
 * @module
 */

import { dirname, isAbsolute, join, normalize, relative, resolve, SEPARATOR } from '@std/path';
import type {
  DataSourceCapability,
  DataSourceConnection,
  DataSourceProviderType,
} from './data_source.ts';
import type { IProjectEditor } from './project_editor.ts';
import type {
  ResourceAccessor,
  ResourceListResult,
  ResourceMetadata,
  ResourceWriteResult,
} from './resource_accessor.ts';

/** What BB's filesystem provider supports; the connection's grant decides what it allows */
const FILESYSTEM_CAPABILITIES: DataSourceCapability[] = [
  'read',
  'write',
  'list',
  'search',
  'move',
  'delete',
  'edit',
  'execute',
];

/**
 * A data source name as BB puts it in a URI prefix (bb-saas `sanitizeForUri`): lowercased,
 * whitespace runs turned into `-`, and anything but letters, digits, `_` and `-` removed.
 */
function sanitizeNameForUri(name: string): string {
  return name.toLowerCase().replace(/\s+/g, '-').replace(/[^\w-]/g, '');
}

/** Options for {@link createTestDataSourceConnection} */
export interface TestDataSourceOptions {
  /** Connection id (default `ds-test-<name>`) */
  id?: string;
  /**
   * Connection name (default `local`). Its URI prefix uses it as BB does: lowercased, whitespace
   * turned into `-`, and any character other than letters, digits, `_` and `-` removed, so `My Docs`
   * gives `bb+filesystem+my-docs`.
   */
  name?: string;
  /** Whether it is the project's primary data source (default true) */
  isPrimary?: boolean;
  /** Whether it is enabled (default true) */
  enabled?: boolean;
  /** The capabilities the connection is granted (default read, write and list) */
  capabilities?: DataSourceCapability[];
}

/**
 * A filesystem data source connection for tests, rooted at `root`. URIs look like BB's
 * (`bb+filesystem+<name>+file:./<path>`, with the name lowercased and cleaned as BB does), and
 * `getDsConnectionForPrefix` finds it by `bb+filesystem+<name>`. Its accessor reads, writes and
 * lists the files under `root`, throws for paths outside it (also through symlinks, which listings
 * leave out), and refuses operations the connection isn't granted.
 */
export function createTestDataSourceConnection(
  root: string,
  options: TestDataSourceOptions = {},
): DataSourceConnection {
  const name = options.name ?? 'local';
  if (!sanitizeNameForUri(name)) {
    throw new Error(
      `Test data source name ${name} has no letters, digits, - or _ for its URI prefix`,
    );
  }
  const rootPath = resolve(root);
  const granted = options.capabilities ?? ['read', 'write', 'list'];
  const providerType: DataSourceProviderType = 'filesystem';
  const uriPrefix = `bb+${providerType}+${sanitizeNameForUri(name)}`;

  const connection: DataSourceConnection = {
    id: options.id ?? `ds-test-${name}`,
    name,
    providerType,
    accessMethod: 'bb',
    capabilities: [...FILESYSTEM_CAPABILITIES],
    config: { dataSourceRoot: rootPath },
    enabled: options.enabled ?? true,
    isPrimary: options.isPrimary ?? true,
    // uriPrefix and uriTemplate stay unset, as in BB
    hasCapability(capability) {
      return granted.includes(capability) && FILESYSTEM_CAPABILITIES.includes(capability);
    },
    getUriForResource(resourcePath) {
      if (/^(?:bb|mcp)\+/.test(resourcePath)) {
        if (resourcePath.startsWith(`${uriPrefix}+`)) return resourcePath;
        throw new Error(`${resourcePath} is not a resource of data source ${name}`);
      }
      const withScheme = /^[a-zA-Z][a-zA-Z0-9+\-.]*:/.test(resourcePath)
        ? resourcePath
        : `file:./${resourcePath.replace(/^\.\//, '')}`;
      return `${uriPrefix}+${withScheme}`;
    },
    getResourceAccessor() {
      return Promise.resolve(accessor);
    },
  };

  const requireCapability = (capability: DataSourceCapability, operation: string) => {
    if (!connection.hasCapability(capability)) {
      throw new Error(
        `Datasource '${name}' does not allow '${capability}' (needed for ${operation})`,
      );
    }
  };

  /** The path relative to the root that a URI (or plain path) names; throws outside the root */
  const relativePathOf = (resourceUri: string): string => {
    let path = resourceUri;
    if (path.startsWith(`${uriPrefix}+`)) path = path.slice(uriPrefix.length + 1);
    else if (/^(?:bb|mcp)\+/.test(path)) {
      throw new Error(`${resourceUri} is not a resource of data source ${name}`);
    }
    path = path.replace(/^file:(?:\/\/)?/, '').replace(/^\.\//, '');
    const rel = relative(rootPath, normalize(isAbsolute(path) ? path : join(rootPath, path)));
    // `..` as a whole path segment only: a root file may be named like `..foo`
    if (rel === '..' || rel.startsWith(`..${SEPARATOR}`) || isAbsolute(rel)) {
      throw new Error(`Path ${path} is outside the data source root`);
    }
    return rel;
  };

  /** The root's own location on disk, with symlinks resolved (a temp dir may be under a link) */
  let rootRealPath: Promise<string> | undefined;
  /** Whether `absolutePath` (which exists) resolves, symlinks followed, to inside the root */
  const resolvesWithinRoot = async (absolutePath: string): Promise<boolean> => {
    rootRealPath ??= Deno.realPath(rootPath);
    const real = await Deno.realPath(absolutePath).catch(() => undefined);
    if (real === undefined) return false; // a dangling symlink
    const rel = relative(await rootRealPath, real);
    return !(rel === '..' || rel.startsWith(`..${SEPARATOR}`) || isAbsolute(rel));
  };

  /**
   * Throws if the root-relative path `rel` leads outside the root through a symlink. Checks the path
   * itself if it exists, else its deepest existing parent, so a write can't land outside either.
   */
  const requireWithinRootOnDisk = async (rel: string): Promise<void> => {
    let current = join(rootPath, rel);
    while (true) {
      const exists = await Deno.lstat(current).then(() => true, () => false);
      if (exists) {
        if (!(await resolvesWithinRoot(current))) {
          throw new Error(`Path ${rel} leads outside the data source root through a symlink`);
        }
        return;
      }
      const parent = dirname(current);
      if (parent === current) return;
      current = parent;
    }
  };

  const metadataFor = (rel: string, info: Deno.FileInfo, isText = true): ResourceMetadata => ({
    accessMethod: 'bb',
    name: rel === '' ? '' : rel.split(SEPARATOR).pop(),
    type: info.isDirectory ? 'directory' : 'file',
    extraType: info.isDirectory ? 'directory' : 'file',
    uri: `file:./${rel.split(SEPARATOR).join('/')}`,
    mimeType: info.isDirectory
      ? 'application/directory'
      : isText
      ? 'text/plain'
      : 'application/octet-stream',
    contentType: isText ? 'text' : 'binary',
    size: info.size,
    lastModified: info.mtime ?? new Date(),
  });

  const accessor: ResourceAccessor = {
    accessMethod: 'bb',

    async loadResource(resourceUri, options = {}) {
      requireCapability('read', 'loadResource');
      const rel = relativePathOf(resourceUri);
      await requireWithinRootOnDisk(rel);
      const absolutePath = join(rootPath, rel);
      const info = await Deno.stat(absolutePath).catch(() => undefined);
      if (!info) throw new Error(`File not found: ${rel}`);
      if (info.isDirectory) throw new Error(`Cannot load a directory as a file: ${rel}`);
      const bytes = await Deno.readFile(absolutePath);
      if (!options.isBinary) {
        try {
          const content = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
          return { content, metadata: { ...metadataFor(rel, info), uri: resourceUri } };
        } catch {
          // not UTF-8 text: return the bytes
        }
      }
      return {
        content: bytes,
        metadata: { ...metadataFor(rel, info, false), uri: resourceUri },
      };
    },

    async writeResource(resourceUri, content, options = {}): Promise<ResourceWriteResult> {
      requireCapability('write', 'writeResource');
      const rel = relativePathOf(resourceUri);
      await requireWithinRootOnDisk(rel);
      const absolutePath = join(rootPath, rel);
      const exists = await Deno.stat(absolutePath).then(() => true, () => false);
      if (exists && options.overwrite === false) {
        throw new Error(`File already exists and overwrite is false: ${rel}`);
      }
      if (options.createMissingDirectories) {
        await Deno.mkdir(dirname(absolutePath), { recursive: true });
      }
      const bytes = typeof content === 'string' ? new TextEncoder().encode(content) : content;
      await Deno.writeFile(absolutePath, bytes);
      const info = await Deno.stat(absolutePath);
      return {
        success: true,
        uri: resourceUri,
        metadata: { ...metadataFor(rel, info, typeof content === 'string'), uri: resourceUri },
        bytesWritten: bytes.byteLength,
      };
    },

    async listResources(options = {}): Promise<ResourceListResult> {
      requireCapability('list', 'listResources');
      const { path = '', depth = 1, pageSize, pageToken } = options;
      const baseRel = relativePathOf(path || '.');
      await requireWithinRootOnDisk(baseRel);
      const baseInfo = await Deno.stat(join(rootPath, baseRel)).catch(() => undefined);
      if (!baseInfo) throw new Error(`Directory not found: ${path}`);
      if (!baseInfo.isDirectory) throw new Error(`Path is not a directory: ${path}`);

      // Like BB's filesystem data source: the listed directory itself first, then what is in it,
      // `depth` levels down; a full page gives the next page's token in `pagination`
      const all: ResourceMetadata[] = [metadataFor(baseRel, baseInfo)];
      const walk = async (dirRel: string, level: number) => {
        const entries = [];
        for await (const entry of Deno.readDir(join(rootPath, dirRel))) entries.push(entry);
        entries.sort((a, b) => a.name.localeCompare(b.name));
        for (const entry of entries) {
          const rel = dirRel ? join(dirRel, entry.name) : entry.name;
          // Leave out symlinks that lead outside the root, or nowhere
          if (entry.isSymlink && !(await resolvesWithinRoot(join(rootPath, rel)))) continue;
          const info = await Deno.stat(join(rootPath, rel));
          all.push(metadataFor(rel, info));
          if (info.isDirectory && level < depth) await walk(rel, level + 1);
        }
      };
      if (depth >= 1) await walk(baseRel, 1);

      const start = pageToken ? Number(pageToken) : 0;
      const resources = all.slice(start, pageSize ? start + pageSize : undefined);
      return {
        resources,
        ...(pageSize && resources.length === pageSize
          ? { pagination: { nextPageToken: String(start + pageSize) } }
          : {}),
      };
    },
  };

  return connection;
}

/** Options for {@link createTestProjectEditor} */
export interface TestProjectEditorOptions {
  /** Project id (default `test-project`) */
  projectId?: string;
  /** Workspace id (default `test-workspace`) */
  workspaceId?: string;
  /** Options for the primary filesystem data source rooted at the project root */
  dataSource?: TestDataSourceOptions;
  /** More data source connections, e.g. from {@link createTestDataSourceConnection} */
  additionalDsConnections?: DataSourceConnection[];
}

/**
 * A project editor for tests. Its primary data source is a filesystem data source rooted at
 * `projectRoot` (see {@link createTestDataSourceConnection}).
 *
 * @param projectRoot Root directory of the project's primary data source
 * @param options Project and data source options, or (as before) the project id
 */
export function createTestProjectEditor(
  projectRoot: string,
  options: TestProjectEditorOptions | string = {},
): IProjectEditor {
  const opts = typeof options === 'string' ? { projectId: options } : options;
  const dsConnections = [
    createTestDataSourceConnection(projectRoot, opts.dataSource),
    ...(opts.additionalDsConnections ?? []),
  ];
  const enabled = () => dsConnections.filter((ds) => ds.enabled);
  const primary = () => enabled().find((ds) => ds.isPrimary);

  return {
    projectId: opts.projectId ?? 'test-project',
    workspaceId: opts.workspaceId ?? 'test-workspace',
    dsConnections,
    getDsConnectionForPrefix(uriPrefix) {
      // As BB: the connection's own prefix if it has one, else access method, provider and name
      return dsConnections.find((ds) =>
        (ds.uriPrefix ?? `${ds.accessMethod}+${ds.providerType}+${sanitizeNameForUri(ds.name)}`) ===
          uriPrefix
      );
    },
    getDsConnectionsById(dataSourceIds) {
      const primaryDsConnection = primary();
      if (!dataSourceIds || dataSourceIds.length === 0) {
        return {
          primaryDsConnection,
          dsConnections: primaryDsConnection ? [primaryDsConnection] : [],
          notFound: [],
        };
      }
      if (dataSourceIds.includes('all')) {
        return { primaryDsConnection, dsConnections: enabled(), notFound: [] };
      }
      const found: DataSourceConnection[] = [];
      const notFound: string[] = [];
      for (const idOrName of dataSourceIds) {
        const ds = enabled().find((ds) => ds.id === idOrName || ds.name === idOrName);
        if (ds) found.push(ds);
        else notFound.push(idOrName);
      }
      return {
        primaryDsConnection: primaryDsConnection && found.includes(primaryDsConnection)
          ? primaryDsConnection
          : found[0],
        dsConnections: found,
        notFound,
      };
    },
  };
}

/**
 * Run `fn` with a project editor whose primary data source is rooted in a new temporary directory
 * (passed as `projectRoot`), removed afterwards (also when `fn` throws).
 */
export async function withTestProject<T>(
  fn: (projectEditor: IProjectEditor, projectRoot: string) => Promise<T>,
  options: TestProjectEditorOptions = {},
): Promise<T> {
  const tempDir = await Deno.makeTempDir({ prefix: 'bb-tools-test-' });
  try {
    return await fn(createTestProjectEditor(tempDir, options), tempDir);
  } finally {
    await Deno.remove(tempDir, { recursive: true }).catch(() => {});
  }
}
