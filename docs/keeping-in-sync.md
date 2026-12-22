# Keeping bb-tools in sync with bb-saas

bb-tools is the package plugin tools are written against. Its files are hand-written copies (shims)
of classes and types in bb-saas, the BB API. BB loads a plugin tool by duck typing: it imports the
built `tool.js`, calls `new module.default(name, description, toolConfig, metadata)` and then calls
methods on the result. Nothing checks that the tool's class matches the API's `LLMTool`, so when the
API starts calling a member this package doesn't provide, plugin tools built on it fail at runtime,
not at build time.

**When the API changes one of the files below, update the matching shim here and publish a new
version.** bb-saas reminds you with a `KEEP IN SYNC` comment at the top of each source file in the
table.

| bb-tools file       | Mirrors (bb-saas)                                                                                                         | Kind               | Drift breaks                                                                    |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------- | ------------------ | ------------------------------------------------------------------------------- |
| `llm_tool.ts`       | `api/src/llms/llmTool.ts`; `LLMToolMetadata` and its types in `api/src/llms/llmToolManager.ts`; `ToolDataSourceRequirement` in `api/src/llms/utils/toolDataSourceRequirements.utils.ts` | base class + types | **Runtime**: a member the API calls but the class lacks throws for every plugin |
| `interaction.ts`    | `api/src/llms/interactions/conversationInteraction.ts` (and `baseInteraction.ts`), plugin-facing members only            | interface          | Compile only: a plugin calling a member the API dropped fails when it runs it   |
| `project_editor.ts` | `api/src/editor/projectEditor.ts`, plugin-facing members only (`testing.ts` implements it for tests; change both together) | interface          | Same as above                                                                   |
| `data_source.ts`    | `api/src/dataSources/interfaces/dataSourceConnection.ts` (plugin-facing members) and the provider/capability types in `shared/src/types/dataSource.types.ts` | interface + types  | Same as above                                                                   |
| `resource_accessor.ts` | `api/src/dataSources/interfaces/resourceAccessor.ts` (read, write, list) and the resource types in `shared/src/types/dataSourceResource.types.ts` | interface + types  | Same as above                                                                   |
| `message.ts`        | `api/src/llms/llmMessage.ts` (content parts, `LLMAnswerToolUse`)                                                          | types              | Type errors in plugins; wrong shapes in tool results                            |
| `types.ts`          | `shared/src/types.ts` (token usage, file metadata, tool stats)                                                            | types              | Type errors in plugins                                                          |
| `llm_tool_tags.tsx` | `api/src/llms/llmToolTags.tsx` (`TOOL_TAGS_BROWSER`, `TOOL_STYLES_*`)                                                     | formatting helpers | Nothing at runtime (each plugin bundles its own copy); looks differ from BB's   |
| `tool_info_schema.json` | `LLMToolMetadata` as above, without the fields BB sets itself. bb-saas has a copy, `api/tests/lib/toolInfoSchema.json`, that its test of the built-in tools uses (`api/tests/t/llms/toolInfoFiles.test.ts`) | rules for `info.json` | Nothing at runtime; the check refuses a field BB reads, or accepts one it doesn't |
| `docs/plugin-manifest-schema.json` | the manifest fields BB reads: `api/src/llms/llmToolRegistry.ts` (`loadPluginPackageMetadata`, `loadPluginToolSets`); `toolSets` rules in `api/src/llms/utils/pluginToolSets.utils.ts` | JSON schema + docs | Nothing at runtime; authors are told rules BB doesn't apply (e.g. which tool set ids it skips) |

## Checklist for a change to the API's LLMTool

1. Compare `llm_tool.ts` with bb-saas `api/src/llms/llmTool.ts`: every public member the API calls
   on a tool must exist here with the same name and a compatible signature, and every abstract
   member a tool must implement must be abstract here too. Find what the API calls with, in bb-saas:
   `grep -rn "tool\.\w*(" api/src/llms/llmToolManager.ts api/src/llms/interactions api/src/utils/toolFeedbackHelper.utils.ts`.
   A member the API calls unguarded (no `?.`) is the one that breaks plugins.
2. Compare `LLMToolMetadata` with bb-saas `api/src/llms/llmToolManager.ts`; copy new fields and the
   types they use.
3. Export new public types from `mod.ts`.
4. Add new fields and accepted values to `tool_info_schema.json`, copy that file to bb-saas
   `api/tests/lib/toolInfoSchema.json` (only the formatting differs), and add the field to the table in
   [CREATING_TOOLS.md](./CREATING_TOOLS.md#tool-metadata-infojson). In both repositories a test file
   fails its type check while a field name of the metadata type is missing from the schema; bb-saas's
   test also compares the residency policies and data source capabilities with its own lists.
   `required` lists only what BB's loader can't do without: `name` and `description`.
5. Check: `deno task check`, `deno task test` and `deno check examples/mod.ts examples/*/*/tool.ts`.
6. Smoke test from bb-saas: build a plugin whose tool extends this package's `LLMTool`
   (`deno task build:plugin <plugin-dir>`), import the built `tool.js`, construct it as above and
   call the members the API calls. bb-saas `docs/development/guides/building-plugins.md` describes
   the build.
7. Bump the version and publish; then raise the `@beyondbetter/tools` version in bb-saas
   `import_map.json` if BB's own docs or examples need the new release.

## The plugin-facing API

CNG decided on 2026-12-02 (bb-saas-abo9a) that plugins get a minimal API, not a copy of BB's
internals. `project_editor.ts`, `interaction.ts`, `data_source.ts` and `resource_accessor.ts` mirror
only these members of the API's classes; everything else on them (the user context, the
orchestrator, change tracking, collaboration resources and revisions, auth) is internal:

| bb-tools type              | Members                                                                                                                       |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `IProjectEditor`           | `projectId`, `workspaceId`, `dsConnections`, `getDsConnectionForPrefix()`, `getDsConnectionsById()`                           |
| `DataSourceConnection`     | `id`, `name`, `customDescription`, `providerType`, `accessMethod`, `capabilities`, `config` (`dataSourceRoot` only), `enabled`, `isPrimary`, `uriPrefix`, `uriTemplate`, `hasCapability()`, `getUriForResource()`, `getResourceAccessor()` |
| `ResourceAccessor`         | `accessMethod`, `loadResource()`, `writeResource()` (optional, as in the API), `listResources()`                              |
| `IConversationInteraction` | `getToolUsageStats()`                                                                                                         |

Each must stay assignable from the API's own type: a plugin is handed BB's real objects. To check,
type-check a file like this with bb-saas's `api/deno.jsonc` (`deno check --config api/deno.jsonc
<file>`, run from bb-saas `api/`; paths to this repo are absolute):

```ts
import type ProjectEditor from 'api/editor/projectEditor.ts';
import type LLMConversationInteraction from 'api/llms/conversationInteraction.ts';
import type { DataSourceConnection as Real } from 'api/dataSources/interfaces/dataSourceConnection.ts';
import type { ResourceAccessor as RealAccessor } from 'api/dataSources/interfaces/resourceAccessor.ts';
import type { IProjectEditor } from '/path/to/bb-tools/project_editor.ts';
import type { IConversationInteraction } from '/path/to/bb-tools/interaction.ts';
import type { DataSourceConnection } from '/path/to/bb-tools/data_source.ts';
import type { ResourceAccessor } from '/path/to/bb-tools/resource_accessor.ts';

export function compat(pe: ProjectEditor, ci: LLMConversationInteraction, ds: Real, ra: RealAccessor) {
  const a: IProjectEditor = pe;
  const b: IConversationInteraction = ci;
  const c: DataSourceConnection = ds;
  const d: ResourceAccessor = ra;
  return [a, b, c, d];
}
```

Adding a member to the plugin-facing API is a decision for CNG, not a sync step.

## Known drift (2026-12-16)

`llm_tool.ts` was brought up to date with the API on 2026-11-22 (bb-saas-caiu). On 2026-12-16
(bb-saas-abo9a) `project_editor.ts`, `interaction.ts` and `data_source.ts` were rewritten to the
plugin-facing API above, and `resource_accessor.ts` added. This removed members that no longer
existed in BB or are internal to it:

- `IProjectEditor`: `projectRoot`, `changedFiles`, `changeContents`, `logAndCommitChanges`,
  `prepareFilesForConversation`, `resolveProjectFilePath` and `isPathWithinProject` (gone from the
  API's `ProjectEditor` since the file-based model became data sources).
- `IConversationInteraction`: `getFileMetadata` and `tokenUsageConversation` (gone from the API);
  `projectEditor` and `createResourceContentBlocks` (protected in the API; tools get the project
  editor as `runTool`'s third argument); `readResourceContent`, `storeResourceRevision`,
  `getResourceRevision`, `addResourceForMessage`, `addResourcesForMessage` and `updateToolStats`
  (internal: the collaboration's resource revisions and BB's own tool statistics).
- `DataSourceConnection`: `readonly` (never on the API's connection; use `hasCapability('write')`)
  and `config`'s index signature (the API's `DataSourceConfig` has none).

Not drift, but easy to trip over: the API's connections declare `uriPrefix` and `uriTemplate` but
never set them (`getUriPrefix()`, which is internal, derives the prefix), so the shim documents them
as unset and `testing.ts` leaves them unset too. The test accessor also lists like the API's
filesystem accessor (the listed directory first; the next page's token in `pagination`). This was
checked on 2026-12-16 by running plugin code typed only with these files against a real
`ProjectEditor`, interaction and filesystem data source from bb-saas's API test setup.

Still behind:

- `llm_tool_tags.tsx`: differs from the API's `llmToolTags.tsx` in about 100 lines.

## Possible next step

bb-saas keeps a copy of `tool_info_schema.json` because its first use there came before a bb-tools
release that has the file. Once BB uses such a release, its test can import `validateToolInfo` from
`@beyondbetter/tools/tool-info` and the copy can go.
