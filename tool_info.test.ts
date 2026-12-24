import { assertEquals, assertRejects, assertStringIncludes } from '@std/assert';
import { join } from '@std/path';
import type {
  LLMToolMetadata,
  SystemPromptAdditionConfig,
  ToolConfigSchema,
  ToolDataSourceRequirement,
} from './llm_tool.ts';
import { assertToolInfo, checkToolInfo, validateToolInfo } from './tool_info.ts';
import schema from './tool_info_schema.json' with { type: 'json' };

/** true when both types have the same field names, so the compiler refuses a schema that misses one */
type SameFields<A, B> = [keyof A] extends [keyof B] ? [keyof B] extends [keyof A] ? true : never
  : never;
/** true when T has every field of B; it may have more */
type HasFields<T, B> = [keyof B] extends [keyof T] ? true : never;
type InfoFields = Omit<LLMToolMetadata, 'path' | 'error' | 'mcpData'>;
const { properties, definitions } = schema;
const addition = definitions.systemPromptAddition.properties;
const _sameFields: [
  SameFields<Omit<typeof properties, '$schema'>, InfoFields>,
  HasFields<typeof definitions.configSchema.properties, ToolConfigSchema>,
  SameFields<
    typeof properties.pluginData.properties,
    NonNullable<LLMToolMetadata['pluginData']>
  >,
  SameFields<
    typeof properties.requiredDataSourceCapabilities.properties,
    ToolDataSourceRequirement
  >,
  SameFields<typeof addition, SystemPromptAdditionConfig>,
  SameFields<
    typeof addition.conditions.properties,
    NonNullable<SystemPromptAdditionConfig['conditions']>
  >,
] = [true, true, true, true, true, true];

const VALID = { name: 'my_tool', description: 'Does something' };

Deno.test('validateToolInfo - name and description are enough', () => {
  assertEquals(validateToolInfo(VALID), []);
});

Deno.test('validateToolInfo - accepts every field in each form BB reads', () => {
  // Required, so that a field added to the metadata has to be added here
  const info: Required<InfoFields> & { $schema: string } = {
    ...VALID,
    $schema: './tool_info_schema.json',
    toolId: 'plugin:my_tool',
    aliasNames: ['old_tool'],
    version: '1.0.0',
    protocolType: 'bb',
    loadedFrom: 'plugin',
    author: 'Me',
    license: 'MIT',
    purpose: 'Testing',
    title: 'My tool',
    toolSets: ['core'],
    category: 'files',
    capabilities: ['read'],
    enabled: true,
    mutates: false,
    startsAgentRuns: false,
    runsIn: ['local', 'remote'],
    residencyPolicy: 'soft-warn',
    deprecated: { since: '1', removeIn: '2', reason: 'old' },
    replacedBy: 'new_tool',
    retired: false,
    config: { anything: [1] },
    configSchema: {
      type: 'object',
      properties: {
        apiKey: { type: ['string', 'null'], secret: true },
        models: {
          type: 'array',
          title: 'Models to ask',
          default: [],
          'x-default-text': 'All available models',
        },
        mode: { type: 'string', deprecated: true },
      },
      additionalProperties: { type: 'array', items: { type: 'string' } },
    },
    requiredConfig: ['apiKey'],
    requiredDataSourceCapabilities: { allOf: ['read'], anyOf: ['write'], plainTextOnly: true },
    pluginData: {
      pluginName: 'p',
      version: '1.0.0',
      author: 'Me',
      description: 'A plugin',
      license: 'MIT',
      bbVersion: '>=0.9.0',
    },
    examples: [{ description: 'One', input: { a: 1 } }],
    systemPromptAdditions: [{
      content: 'Text',
      variables: { a: 'x', b: ['y'] },
      conditions: { roles: ['chat'] },
    }],
  };
  assertEquals(validateToolInfo(info), []);
  assertEquals(
    validateToolInfo({
      ...VALID,
      toolSets: 'core',
      deprecated: true,
      configSchema: { additionalProperties: false },
      systemPromptAdditions: { content: 'Text' },
    }),
    [],
  );
});

Deno.test('validateToolInfo - names the missing or empty required field', () => {
  assertEquals(validateToolInfo({ name: ' ' }), [
    '"description" is missing; it is required',
    '"name" is empty; it needs some text',
  ]);
});

Deno.test('validateToolInfo - a misspelled residencyPolicy lists the accepted values', () => {
  assertEquals(validateToolInfo({ ...VALID, residencyPolicy: 'blockd' }), [
    '"residencyPolicy" is "blockd" (did you mean "blocked"?); accepted values: ' +
    '"blocked", "soft-warn", "soft-admin-only", "allowed"',
  ]);
  const [other] = validateToolInfo({ ...VALID, residencyPolicy: 'internal' });
  assertEquals(other.includes('did you mean'), false);
});

Deno.test('validateToolInfo - an unknown field is an error, with a hint when one is close', () => {
  const [misspelled] = validateToolInfo({ ...VALID, residencyPolcy: 'blocked' });
  assertStringIncludes(
    misspelled,
    '"residencyPolcy" is not a known field (did you mean "residencyPolicy"?); accepted fields: name,',
  );
  const [unrelated] = validateToolInfo({ ...VALID, repository: 'x' });
  assertStringIncludes(unrelated, '"repository" is not a known field; accepted fields: name,');
  assertEquals(validateToolInfo({ ...VALID, path: 'x' }), [
    '"path" is set by BB when it loads the tool; leave it out',
  ]);
});

Deno.test('validateToolInfo - wrong types and nested mistakes name the full field', () => {
  assertEquals(validateToolInfo({ ...VALID, mutates: 'no', toolSets: 5 }), [
    '"toolSets" is 5; accepted type: string or array',
    '"mutates" is "no"; accepted type: boolean',
  ]);
  assertEquals(validateToolInfo({ ...VALID, examples: [{ description: 'One' }] }), [
    '"examples[0].input" is missing; it is required',
  ]);
  assertEquals(
    validateToolInfo({
      ...VALID,
      configSchema: { properties: { apiKey: { type: 'string', secert: true } } },
    }),
    [
      '"configSchema.properties.apiKey.secert" is not a known field (did you mean "secret"?); ' +
      'accepted fields: type, title, description, deprecated, secret, properties, ' +
      'additionalProperties, items, default, x-default-text and the other JSON Schema keywords',
    ],
  );
  const [capability] = validateToolInfo({
    ...VALID,
    requiredDataSourceCapabilities: { allOf: ['raed'] },
  });
  assertStringIncludes(
    capability,
    '"requiredDataSourceCapabilities.allOf[0]" is "raed" (did you mean "read"?)',
  );
  assertEquals(validateToolInfo({ ...VALID, systemPromptAdditions: [{}] }), [
    '"systemPromptAdditions[0].content" is missing; it is required',
  ]);
});

Deno.test('validateToolInfo - null is a field left out, except for the required ones', () => {
  const { name: _name, description: _description, ...optional } = schema.properties;
  const nulls = Object.fromEntries(Object.keys(optional).map((field) => [field, null]));
  assertEquals(validateToolInfo({ ...VALID, ...nulls }), []);
  assertEquals(validateToolInfo({ ...VALID, name: null }), [
    '"name" is null; accepted type: string',
  ]);
});

Deno.test('validateToolInfo - a configSchema may be any JSON Schema', () => {
  assertEquals(
    validateToolInfo({
      ...VALID,
      configSchema: {
        $schema: 'https://json-schema.org/draft/2020-12/schema',
        $id: 'config',
        $comment: 'c',
        title: 'Settings',
        type: 'object',
        required: ['mode'],
        additionalProperties: false,
        'x-order': ['mode'],
        $defs: { level: { type: 'integer', minimum: 0, exclusiveMaximum: 10 } },
        properties: {
          mode: { type: 'string', enum: ['x', 'y'], default: 'x', examples: ['y'] },
          url: { type: 'string', format: 'uri', pattern: '^https:', maxLength: 200 },
          level: { $ref: '#/$defs/level' },
          names: { type: 'array', items: { const: 'a' }, uniqueItems: true, minItems: 1 },
          pair: { type: 'array', items: [{ type: 'string' }, true] },
          any: true,
          auth: { oneOf: [{ type: 'string', secret: true }, { not: { type: 'null' } }] },
        },
        dependencies: { url: ['mode'], mode: { required: ['level'] } },
      },
    }),
    [],
  );
});

Deno.test('validateToolInfo - a misspelled secret is found anywhere in a configSchema', () => {
  const wrong = { type: 'string', secert: true };
  for (
    const configSchema of [
      { properties: { apiKey: wrong } },
      { additionalProperties: wrong },
      { items: wrong },
      { items: [wrong] },
      { anyOf: [wrong] },
      { oneOf: [wrong] },
      { allOf: [{ properties: { apiKey: wrong } }] },
      { not: wrong },
      { $defs: { key: wrong } },
      { definitions: { key: wrong } },
      { patternProperties: { Key$: wrong } },
      { dependencies: { a: wrong } },
      { if: wrong },
    ]
  ) {
    const problems = validateToolInfo({ ...VALID, configSchema });
    assertEquals(problems.length, 1, JSON.stringify(configSchema));
    assertStringIncludes(problems[0], 'secert" is not a known field (did you mean "secret"?)');
  }
});

Deno.test('validateToolInfo - a wrong type is reported once', () => {
  assertEquals(validateToolInfo({ ...VALID, systemPromptAdditions: 'Text' }), [
    '"systemPromptAdditions" is "Text"; accepted type: object or array',
  ]);
  assertEquals(validateToolInfo({ ...VALID, configSchema: 5 }), [
    '"configSchema" is 5; accepted type: object',
  ]);
  assertEquals(validateToolInfo({ ...VALID, configSchema: { items: 5 } }), [
    '"configSchema.items" is 5; accepted type: boolean or object or array',
  ]);
});

Deno.test('validateToolInfo - content that is not an object', () => {
  assertEquals(validateToolInfo([]), ['the content is []; accepted type: object']);
  assertEquals(validateToolInfo(null), ['the content is null; accepted type: object']);
  assertEquals(validateToolInfo(undefined), ['the content is undefined; accepted type: object']);
  assertEquals(validateToolInfo(1n), ['the content is 1; accepted type: object']);
});

/** Run `fn` with a plugin directory holding these files */
async function withPlugin(
  files: Record<string, string>,
  fn: (directory: string) => Promise<void>,
): Promise<void> {
  const root = await Deno.makeTempDir();
  try {
    const directory = join(root, 'test.bbplugin');
    await Deno.mkdir(directory);
    for (const [name, content] of Object.entries(files)) {
      const [folder] = name.split('/').slice(0, -1);
      if (folder) await Deno.mkdir(join(directory, folder), { recursive: true });
      await Deno.writeTextFile(join(directory, name), content);
    }
    await fn(directory);
  } finally {
    await Deno.remove(root, { recursive: true });
  }
}

Deno.test('checkToolInfo - checks the tools a plugin lists, and names the file of each problem', async () => {
  await withPlugin({
    'manifest.json': JSON.stringify({ tools: ['a.tool', 'b.tool', 'c.tool', 'gone.tool'] }),
    'a.tool/info.json': JSON.stringify(VALID),
    'b.tool/info.json': JSON.stringify({ name: 'b' }),
    'c.tool/info.json': '{ nope',
    'draft.tool/info.json': '{}',
  }, async (directory) => {
    const { files, problems } = await checkToolInfo(directory);
    assertEquals(files.length, 4);
    assertEquals(problems.length, 3);
    assertEquals(
      problems[0],
      `${join(directory, 'b.tool', 'info.json')}: "description" is missing; it is required`,
    );
    assertStringIncludes(problems[1], `${join('c.tool', 'info.json')}: not valid JSON`);
    assertStringIncludes(problems[2], `${join('gone.tool', 'info.json')}: file not found`);
    await assertRejects(() => assertToolInfo(directory), Error, 'not valid JSON');
  });
});

Deno.test('checkToolInfo - takes a tool directory, a file, and a directory without a manifest', async () => {
  await withPlugin({ 'a.tool/info.json': JSON.stringify(VALID) }, async (directory) => {
    const file = join(directory, 'a.tool', 'info.json');
    for (const path of [directory, join(directory, 'a.tool'), file]) {
      assertEquals(await checkToolInfo(path), { files: [file], problems: [] });
    }
  });
  await withPlugin({ 'notes.txt': '' }, async (directory) => {
    await assertRejects(() => checkToolInfo(directory), Error, 'nothing to check');
  });
});

Deno.test('checkToolInfo - takes "." inside a tool or plugin directory', async () => {
  await withPlugin({ 'a.tool/info.json': JSON.stringify(VALID) }, async (directory) => {
    const previous = Deno.cwd();
    try {
      Deno.chdir(join(directory, 'a.tool'));
      assertEquals(await checkToolInfo('.'), { files: ['info.json'], problems: [] });
      assertEquals((await checkToolInfo('..')).files, [join('..', 'a.tool', 'info.json')]);
      Deno.chdir(directory);
      assertEquals((await checkToolInfo('.')).files, [join('a.tool', 'info.json')]);
    } finally {
      Deno.chdir(previous);
    }
  });
});

Deno.test('checkToolInfo - a plugin with only data sources has nothing to check', async () => {
  await withPlugin({ 'manifest.json': '{"tools": []}' }, async (directory) => {
    assertEquals(await checkToolInfo(directory), { files: [], problems: [] });
  });
});
