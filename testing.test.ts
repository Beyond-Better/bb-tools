import { assert, assertEquals, assertRejects } from '@std/assert';
import { join } from '@std/path';
import { createTestProjectEditor, withTestProject } from './testing.ts';

Deno.test('createTestProjectEditor - accepts paths inside the root, also names starting with ..', async () => {
  await withTestProject(async (projectEditor) => {
    const root = projectEditor.projectRoot;
    for (
      const path of ['a.txt', '..foo', '..foo/bar.txt', 'dir/../b.txt', '.', join(root, '..foo')]
    ) {
      assert(await projectEditor.isPathWithinProject(path), path);
    }
    assertEquals(await projectEditor.resolveProjectFilePath('..foo'), join(root, '..foo'));
  });
});

Deno.test('createTestProjectEditor - rejects paths outside the root', async () => {
  const projectEditor = createTestProjectEditor(await Deno.makeTempDir());
  try {
    for (const path of ['..', '../a.txt', 'dir/../../a.txt', '/elsewhere/a.txt']) {
      assert(!(await projectEditor.isPathWithinProject(path)), path);
    }
    await assertRejects(() => projectEditor.resolveProjectFilePath('../a.txt'));
  } finally {
    await Deno.remove(projectEditor.projectRoot, { recursive: true });
  }
});
