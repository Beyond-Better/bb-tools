/**
 * Test helpers for BB plugin tools.
 *
 * `withTestProject` runs a test against a project editor rooted in a temporary directory, removed
 * afterwards. The editor implements {@link IProjectEditor} on the real file system: paths resolve
 * against the project root, and paths outside it are rejected.
 *
 * ```ts
 * import { withTestProject } from '@beyondbetter/tools/testing';
 *
 * Deno.test('MyTool - reads a project file', async () => {
 *   await withTestProject(async (projectEditor) => {
 *     await Deno.writeTextFile(await projectEditor.resolveProjectFilePath('a.txt'), 'hello');
 *     // run the tool with projectEditor
 *   });
 * });
 * ```
 *
 * @module
 */

import { isAbsolute, join, normalize, relative, resolve, SEPARATOR } from '@std/path';
import type { IProjectEditor } from './project_editor.ts';

/**
 * A project editor for tests, rooted at `projectRoot`. `logAndCommitChanges` records the files in
 * `changedFiles` and `changeContents`; `prepareFilesForConversation` reports each file's size and
 * modification time; it has no data sources.
 */
export function createTestProjectEditor(
  projectRoot: string,
  projectId = 'test-project',
): IProjectEditor {
  const root = resolve(projectRoot);
  const absolutePath = (filePath: string) =>
    normalize(isAbsolute(filePath) ? filePath : join(root, filePath));
  const isWithin = (filePath: string) => {
    const rel = relative(root, absolutePath(filePath));
    // `..` as a whole path segment only: a root file may be named like `..foo`
    return rel !== '..' && !rel.startsWith(`..${SEPARATOR}`) && !isAbsolute(rel);
  };

  const editor: IProjectEditor = {
    projectId,
    projectRoot: root,
    changedFiles: new Set(),
    changeContents: new Map(),
    logAndCommitChanges(_interaction, files, contents) {
      files.forEach((file, index) => {
        editor.changedFiles.add(file);
        editor.changeContents.set(file, contents[index] ?? '');
      });
      return Promise.resolve();
    },
    async prepareFilesForConversation(fileNames) {
      const prepared = [];
      for (const fileName of fileNames) {
        const info = await Deno.stat(absolutePath(fileName));
        prepared.push({
          fileName,
          metadata: {
            type: 'text' as const,
            size: info.size,
            lastModified: info.mtime ?? new Date(),
          },
        });
      }
      return prepared;
    },
    resolveProjectFilePath(filePath) {
      if (!isWithin(filePath)) {
        return Promise.reject(new Error(`Path ${filePath} is outside the project root`));
      }
      return Promise.resolve(absolutePath(filePath));
    },
    isPathWithinProject(filePath) {
      return Promise.resolve(isWithin(filePath));
    },
    getDsConnectionsById() {
      return { primaryDsConnection: undefined, dsConnections: [], notFound: [] };
    },
  };
  return editor;
}

/**
 * Run `fn` with a project editor rooted in a new temporary directory, removed afterwards (also
 * when `fn` throws).
 */
export async function withTestProject<T>(
  fn: (projectEditor: IProjectEditor) => Promise<T>,
): Promise<T> {
  const tempDir = await Deno.makeTempDir({ prefix: 'bb-tools-test-' });
  try {
    return await fn(createTestProjectEditor(tempDir));
  } finally {
    await Deno.remove(tempDir, { recursive: true }).catch(() => {});
  }
}
