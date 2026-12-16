import { assert, assertEquals, assertFalse, assertRejects, assertThrows } from '@std/assert';
import { join } from '@std/path';
import {
  createTestDataSourceConnection,
  createTestProjectEditor,
  withTestProject,
} from './testing.ts';

Deno.test('createTestProjectEditor - ids and a primary filesystem data source at the root', async () => {
  await withTestProject((projectEditor, projectRoot) => {
    assertEquals(projectEditor.projectId, 'test-project');
    assertEquals(projectEditor.workspaceId, 'test-workspace');
    assertEquals(projectEditor.dsConnections.length, 1);

    const ds = projectEditor.dsConnections[0];
    assertEquals(ds.providerType, 'filesystem');
    assertEquals(ds.uriPrefix, undefined); // as in BB
    assertEquals(ds.config.dataSourceRoot, projectRoot);
    assert(ds.isPrimary && ds.enabled);
    assertEquals(projectEditor.getDsConnectionForPrefix('bb+filesystem+local'), ds);
    assertEquals(projectEditor.getDsConnectionForPrefix('bb+filesystem+other'), undefined);
    return Promise.resolve();
  });
});

Deno.test('createTestProjectEditor - accepts the project id as its second argument', async () => {
  const root = await Deno.makeTempDir();
  try {
    assertEquals(createTestProjectEditor(root, 'proj-1').projectId, 'proj-1');
  } finally {
    await Deno.remove(root, { recursive: true });
  }
});

Deno.test('createTestProjectEditor - getDsConnectionsById resolves ids, names and all', async () => {
  const otherRoot = await Deno.makeTempDir();
  try {
    const other = createTestDataSourceConnection(otherRoot, { name: 'other', isPrimary: false });
    const disabled = createTestDataSourceConnection(otherRoot, {
      name: 'off',
      isPrimary: false,
      enabled: false,
    });
    await withTestProject((projectEditor) => {
      const [primary] = projectEditor.dsConnections;

      const byDefault = projectEditor.getDsConnectionsById();
      assertEquals(byDefault.primaryDsConnection, primary);
      assertEquals(byDefault.dsConnections, [primary]);

      const all = projectEditor.getDsConnectionsById(['all']);
      assertEquals(all.dsConnections, [primary, other]);

      const some = projectEditor.getDsConnectionsById(['other', 'ds-test-local', 'off', 'x']);
      assertEquals(some.dsConnections, [other, primary]);
      assertEquals(some.primaryDsConnection, primary);
      assertEquals(some.notFound, ['off', 'x']);

      const notPrimary = projectEditor.getDsConnectionsById(['other']);
      assertEquals(notPrimary.primaryDsConnection, other);
      return Promise.resolve();
    }, { additionalDsConnections: [other, disabled] });
  } finally {
    await Deno.remove(otherRoot, { recursive: true });
  }
});

Deno.test('test data source - getUriForResource', async () => {
  await withTestProject((projectEditor) => {
    const ds = projectEditor.dsConnections[0];
    assertEquals(ds.getUriForResource('src/a.ts'), 'bb+filesystem+local+file:./src/a.ts');
    assertEquals(ds.getUriForResource('./src/a.ts'), 'bb+filesystem+local+file:./src/a.ts');
    assertEquals(ds.getUriForResource('file:./a.ts'), 'bb+filesystem+local+file:./a.ts');
    assertEquals(
      ds.getUriForResource('bb+filesystem+local+file:./a.ts'),
      'bb+filesystem+local+file:./a.ts',
    );
    assertThrows(() => ds.getUriForResource('bb+filesystem+other+file:./a.ts'));
    return Promise.resolve();
  });
});

Deno.test('test data source - lowercases and cleans its name in the URI prefix, as BB', async () => {
  const otherRoot = await Deno.makeTempDir();
  try {
    const docs = createTestDataSourceConnection(otherRoot, { name: 'Docs', isPrimary: false });
    const myDocs = createTestDataSourceConnection(otherRoot, {
      name: 'My Team Docs!',
      isPrimary: false,
    });
    assertEquals(docs.name, 'Docs');
    assertEquals(docs.getUriForResource('a.md'), 'bb+filesystem+docs+file:./a.md');
    assertEquals(myDocs.getUriForResource('a.md'), 'bb+filesystem+my-team-docs+file:./a.md');
    assertThrows(() => docs.getUriForResource('bb+filesystem+Docs+file:./a.md'));
    assertThrows(() => createTestDataSourceConnection(otherRoot, { name: '!!!' }));
    await withTestProject((projectEditor) => {
      assertEquals(projectEditor.getDsConnectionForPrefix('bb+filesystem+docs'), docs);
      assertEquals(projectEditor.getDsConnectionForPrefix('bb+filesystem+my-team-docs'), myDocs);
      assertEquals(projectEditor.getDsConnectionForPrefix('bb+filesystem+Docs'), undefined);
      return Promise.resolve();
    }, { additionalDsConnections: [docs, myDocs] });
  } finally {
    await Deno.remove(otherRoot, { recursive: true });
  }
});

Deno.test('test data source - reads, writes and lists files under the root', async () => {
  await withTestProject(async (projectEditor, projectRoot) => {
    const ds = projectEditor.dsConnections[0];
    const accessor = await ds.getResourceAccessor();
    assert(accessor.writeResource);

    const uri = ds.getUriForResource('dir/a.txt');
    const written = await accessor.writeResource(uri, 'hello', { createMissingDirectories: true });
    assert(written.success);
    assertEquals(written.bytesWritten, 5);
    assertEquals(await Deno.readTextFile(join(projectRoot, 'dir', 'a.txt')), 'hello');

    const loaded = await accessor.loadResource(uri);
    assertEquals(loaded.content, 'hello');
    assertEquals(loaded.metadata.contentType, 'text');
    assertEquals(loaded.metadata.size, 5);

    await Deno.writeFile(join(projectRoot, 'bin.dat'), new Uint8Array([0xff, 0xfe, 0x00]));
    const binary = await accessor.loadResource(ds.getUriForResource('bin.dat'));
    assert(binary.content instanceof Uint8Array);
    assertEquals(binary.metadata.contentType, 'binary');

    await assertRejects(
      () => accessor.writeResource!(uri, 'again', { overwrite: false }),
      Error,
      'overwrite is false',
    );
    await assertRejects(() => accessor.loadResource(ds.getUriForResource('missing.txt')));
    await assertRejects(() => accessor.loadResource(ds.getUriForResource('dir')));

    // As BB's filesystem data source: the listed directory itself first
    const top = await accessor.listResources();
    assertEquals(top.resources.map((r) => r.uri), ['file:./', 'file:./bin.dat', 'file:./dir']);
    assertEquals(top.resources[2].type, 'directory');

    const deep = await accessor.listResources({ depth: 2 });
    assertEquals(deep.resources.map((r) => r.uri), [
      'file:./',
      'file:./bin.dat',
      'file:./dir',
      'file:./dir/a.txt',
    ]);

    const inDir = await accessor.listResources({ path: 'dir' });
    assertEquals(inDir.resources.map((r) => r.uri), ['file:./dir', 'file:./dir/a.txt']);

    const page1 = await accessor.listResources({ depth: 2, pageSize: 3 });
    assertEquals(page1.resources.length, 3);
    assertEquals(page1.pagination?.nextPageToken, '3');
    const page2 = await accessor.listResources({
      depth: 2,
      pageSize: 3,
      pageToken: page1.pagination?.nextPageToken,
    });
    assertEquals(page2.resources.map((r) => r.uri), ['file:./dir/a.txt']);
    assertEquals(page2.pagination, undefined);
  });
});

Deno.test('test data source - rejects paths outside the root, also via .., but not ..foo', async () => {
  await withTestProject(async (projectEditor, projectRoot) => {
    const ds = projectEditor.dsConnections[0];
    const accessor = await ds.getResourceAccessor();

    for (const path of ['../a.txt', 'dir/../../a.txt', '/elsewhere/a.txt']) {
      await assertRejects(
        () => accessor.loadResource(ds.getUriForResource(path)),
        Error,
        'outside the data source root',
      );
      await assertRejects(
        () => accessor.writeResource!(ds.getUriForResource(path), 'x'),
        Error,
        'outside the data source root',
      );
    }
    await assertRejects(() => accessor.listResources({ path: '..' }), Error, 'outside');

    // A root file may be named like `..foo`
    await accessor.writeResource!(ds.getUriForResource('..foo'), 'ok');
    assertEquals(await Deno.readTextFile(join(projectRoot, '..foo')), 'ok');
    assertEquals((await accessor.loadResource(ds.getUriForResource('..foo'))).content, 'ok');
  });
});

Deno.test('test data source - rejects paths that leave the root through a symlink', async () => {
  const outside = await Deno.makeTempDir();
  try {
    await Deno.writeTextFile(join(outside, 'secret.txt'), 'secret');
    await withTestProject(async (projectEditor, projectRoot) => {
      const ds = projectEditor.dsConnections[0];
      const accessor = await ds.getResourceAccessor();
      await Deno.writeTextFile(join(projectRoot, 'a.txt'), 'a');
      await Deno.mkdir(join(projectRoot, 'sub'));
      await Deno.writeTextFile(join(projectRoot, 'sub', 'b.txt'), 'b');
      await Deno.symlink(outside, join(projectRoot, 'out-dir'));
      await Deno.symlink(join(outside, 'secret.txt'), join(projectRoot, 'out-file.txt'));
      await Deno.symlink(join(outside, 'missing.txt'), join(projectRoot, 'dangling.txt'));
      await Deno.symlink(join(projectRoot, 'sub'), join(projectRoot, 'in-dir'));
      await Deno.symlink(join(projectRoot, 'a.txt'), join(projectRoot, 'in-file.txt'));

      for (
        const path of ['out-dir/secret.txt', 'out-file.txt', 'out-dir/new.txt', 'dangling.txt']
      ) {
        await assertRejects(
          () => accessor.loadResource(ds.getUriForResource(path)),
          Error,
          'through a symlink',
        );
        await assertRejects(
          () => accessor.writeResource!(ds.getUriForResource(path), 'x'),
          Error,
          'through a symlink',
        );
      }
      await assertRejects(
        () =>
          accessor.writeResource!(ds.getUriForResource('out-dir/deep/new.txt'), 'x', {
            createMissingDirectories: true,
          }),
        Error,
        'through a symlink',
      );
      await assertRejects(() => accessor.listResources({ path: 'out-dir' }), Error, 'symlink');
      assertEquals(await Deno.readTextFile(join(outside, 'secret.txt')), 'secret');
      assertFalse(await Deno.stat(join(outside, 'new.txt')).then(() => true, () => false));
      assertFalse(await Deno.stat(join(outside, 'missing.txt')).then(() => true, () => false));
      assertFalse(await Deno.stat(join(outside, 'deep')).then(() => true, () => false));

      // Symlinks that stay inside the root work, and listings leave out the ones that don't
      assertEquals(
        (await accessor.loadResource(ds.getUriForResource('in-dir/b.txt'))).content,
        'b',
      );
      assertEquals((await accessor.loadResource(ds.getUriForResource('in-file.txt'))).content, 'a');
      await accessor.writeResource!(ds.getUriForResource('in-dir/c.txt'), 'c');
      assertEquals(await Deno.readTextFile(join(projectRoot, 'sub', 'c.txt')), 'c');
      const names = (await accessor.listResources()).resources.map((r) => r.name);
      assertEquals(names, ['', 'a.txt', 'in-dir', 'in-file.txt', 'sub']);
    });
  } finally {
    await Deno.remove(outside, { recursive: true });
  }
});

Deno.test('test data source - refuses operations it is not granted', async () => {
  await withTestProject(async (projectEditor) => {
    const ds = projectEditor.dsConnections[0];
    assert(ds.hasCapability('read'));
    assertFalse(ds.hasCapability('write'));
    assertFalse(ds.hasCapability('listen')); // granted, but the provider doesn't support it
    const accessor = await ds.getResourceAccessor();
    await assertRejects(
      () => accessor.writeResource!(ds.getUriForResource('a.txt'), 'x'),
      Error,
      "does not allow 'write'",
    );
    await assertRejects(() => accessor.listResources(), Error, "does not allow 'list'");
  }, { dataSource: { capabilities: ['read', 'listen'] } });
});
