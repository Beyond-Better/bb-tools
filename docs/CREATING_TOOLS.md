# Creating BB Plugins

This guide provides comprehensive instructions for creating new plugins for the Beyond Better (BB) ecosystem. Each plugin can contain one or more tools and/or datasources, packaged in a structured `.bbplugin` directory.

## Overview

BB plugins use a structured directory format that enables:
- Easy distribution and installation
- Multiple tools and datasources in a single package
- Clear metadata and versioning
- OS-level file association for double-click installation

**Note**: The standalone `.tool` directory structure is deprecated but still supported. All new development should use the `.bbplugin` structure.

## Plugin Structure

### Basic Plugin Package

```
your-plugin.bbplugin/
├── manifest.json          # Required: Plugin metadata
├── your-tool.tool/       # Tool directory
│   ├── tool.ts          # Tool implementation
│   ├── info.json        # Tool metadata
│   ├── formatter.browser.tsx    # Browser formatting
│   ├── formatter.console.ts     # Console formatting
│   └── tool.test.ts     # Tool tests
└── another-tool.tool/   # Additional tools (optional)
    ├── tool.ts
    ├── info.json
    ├── formatter.browser.tsx
    ├── formatter.console.ts
    └── tool.test.ts
```

### Multi-Component Plugin

```
advanced-plugin.bbplugin/
├── manifest.json          # Required: Plugin metadata
├── search-tool.tool/     # Tool component
│   ├── tool.ts
│   ├── info.json
│   └── ...
└── api-datasource.datasource/  # Data source component (see Data Sources below)
    ├── provider.ts      # The provider class, a named export
    └── info.json        # Data source metadata
```

## Step-by-Step Guide

1. **Choose a Reference Plugin**
   - Select an existing plugin similar to your planned functionality
   - Use it as a template throughout development

2. **Gather Information**
   ```typescript
   // Plugin Planning Template
   {
     pluginName: string;         // Plugin package name
     version: string;            // Semantic version
     description: string;        // Plugin purpose
     author: string;            // Creator name
     license: string;           // License type
     tools: {
       toolName: string;        // Tool name
       description: string;     // Tool purpose
       inputSchema: JSONSchema4; // Parameters
       expectedOutput: string;  // Return value
       requiredActions: string[]; // Functionality
       errorScenarios: string[]; // Error cases
     }[];
     datasources?: {...}[];     // Data source components (see Data Sources)
   }
   ```

3. **Create Plugin Package Structure**
   ```bash
   mkdir -p your-plugin.bbplugin/your-tool.tool
   ```

4. **Create Plugin Manifest** (`manifest.json`)
   ```json
   {
     "name": "your-plugin",
     "version": "1.0.0",
     "author": "Your Name",
     "description": "A collection of useful tools for...",
     "license": "MIT",
     "tools": ["your-tool.tool", "another-tool.tool"],
     "datasources": [],
     "bbVersion": ">=0.9.0"
   }
   ```
   See [Plugin Manifest Schema](#plugin-manifest-schema) for complete specification, and
   [Tool Sets](#tool-sets) to give your tools tool sets of their own.

5. **Create Tool Metadata** (`your-tool.tool/info.json`)
   ```json
   {
     "name": "your_tool",
     "description": "Detailed description of your tool...",
     "version": "1.0.0",
     "author": "Your Name",
     "license": "MIT",
     "toolSets": ["research"],
     "examples": [
       {
         "description": "Example usage description",
         "input": {
           "param1": "value1"
         }
       }
     ]
   }
   ```
   Then check it: `deno run --allow-read jsr:@beyondbetter/tools/check-tool-info your-plugin.bbplugin`
   (see [Tool Metadata](#tool-metadata-infojson) for the fields).

6. **Implement Core Components**

   ```typescript
   import LLMTool, {
     type IConversationInteraction,
     type IProjectEditor,
     type LLMAnswerToolUse,
     type LLMToolInputSchema,
     type LLMToolLogEntryFormattedResult,
     type LLMToolRunResult,
   } from '@beyondbetter/tools';

   class YourTool extends LLMTool {
     get inputSchema() {
       return {
         type: 'object',
         properties: {
           // Define parameters
         },
         required: [],
       };
     }

     async runTool(
       interaction: IConversationInteraction,
       toolUse: LLMAnswerToolUse,
       projectEditor: IProjectEditor,
     ): Promise<LLMToolRunResult> {
       // Implement tool functionality
     }

     formatLogEntryToolUse(toolInput, format) {
       return format === 'console'
         ? formatLogEntryToolUseConsole(toolInput)
         : formatLogEntryToolUseBrowser(toolInput);
     }

     formatLogEntryToolResult(resultContent, format) {
       return format === 'console'
         ? formatLogEntryToolResultConsole(resultContent)
         : formatLogEntryToolResultBrowser(resultContent);
     }
   }
   ```

7. **Implement Formatters**

   Browser (formatter.browser.tsx):
   ```typescript
   /** @jsxImportSource preact */
   import LLMTool, {
     type LLMToolInputSchema,
     type LLMToolLogEntryFormattedResult,
   } from '@beyondbetter/tools';

   export function formatLogEntryToolUse(
     toolInput: LLMToolInputSchema,
   ): LLMToolLogEntryFormattedResult {
     return {
       title: LLMTool.TOOL_TAGS_BROWSER.content.title('Tool Use', 'Your Tool'),
       subtitle: LLMTool.TOOL_TAGS_BROWSER.content.subtitle('Processing...'),
       content: LLMTool.TOOL_TAGS_BROWSER.base.container(
         <>
           {LLMTool.TOOL_TAGS_BROWSER.base.label('Parameters')}
           {LLMTool.TOOL_TAGS_BROWSER.base.list([
             // Format parameters
           ])}
         </>,
       ),
       preview: 'Tool execution preview',
     };
   }
   ```

   Console (formatter.console.ts):
   ```typescript
   import { stripIndents } from 'common-tags';
   import LLMTool, {
     type LLMToolInputSchema,
     type LLMToolLogEntryFormattedResult,
   } from '@beyondbetter/tools';

   export function formatLogEntryToolUse(
     toolInput: LLMToolInputSchema,
   ): LLMToolLogEntryFormattedResult {
     return {
       title: LLMTool.TOOL_STYLES_CONSOLE.content.title('Tool Use', 'Your Tool'),
       subtitle: LLMTool.TOOL_STYLES_CONSOLE.content.subtitle('Processing...'),
       content: stripIndents`
         ${LLMTool.TOOL_STYLES_CONSOLE.base.label('Parameters')}
         ${
         LLMTool.TOOL_STYLES_CONSOLE.base.list([
           // Format parameters
         ]).join('\n')
       }`,
       preview: 'Tool execution preview',
     };
   }
   ```

## Plugin Manifest Schema

The `manifest.json` file is required at the root of every `.bbplugin` package. It provides metadata about the plugin and lists all included components.

### Schema Definition

```json
{
  "$schema": "http://json-schema.org/draft-07/schema#",
  "title": "BB Plugin Manifest",
  "type": "object",
  "required": ["name", "version", "description", "tools"],
  "properties": {
    "name": {
      "type": "string",
      "description": "Plugin package name (kebab-case recommended)",
      "pattern": "^[a-z0-9]+(-[a-z0-9]+)*$",
      "examples": ["my-plugin", "search-tools"]
    },
    "version": {
      "type": "string",
      "description": "Semantic version number",
      "pattern": "^\\d+\\.\\d+\\.\\d+(-[a-zA-Z0-9.-]+)?(\\+[a-zA-Z0-9.-]+)?$",
      "examples": ["1.0.0", "2.1.0-beta.1"]
    },
    "author": {
      "type": "string",
      "description": "Plugin creator name or organization",
      "examples": ["Your Name", "Your Organization"]
    },
    "description": {
      "type": "string",
      "description": "Brief description of plugin functionality",
      "minLength": 10,
      "maxLength": 500
    },
    "license": {
      "type": "string",
      "description": "License identifier (SPDX format recommended)",
      "examples": ["MIT", "Apache-2.0", "GPL-3.0"]
    },
    "tools": {
      "type": "array",
      "description": "List of tool directories included in plugin",
      "items": {
        "type": "string",
        "pattern": "^[a-z0-9_-]+\\.tool$",
        "examples": ["search-tool.tool", "format-tool.tool"]
      },
      "minItems": 0
    },
    "datasources": {
      "type": "array",
      "description": "List of data source directories included in plugin (see Data Sources below)",
      "items": {
        "type": "string",
        "pattern": "^[a-z0-9_-]+\\.datasource$",
        "examples": ["api-datasource.datasource"]
      },
      "minItems": 0,
      "default": []
    },
    "toolSets": {
      "type": "object",
      "description": "Tool sets of the plugin's own, keyed by id (see Tool Sets below)",
      "propertyNames": { "pattern": "^[a-z0-9]+([-_][a-z0-9]+)*$", "maxLength": 64 },
      "additionalProperties": {
        "type": "object",
        "required": ["name"],
        "properties": {
          "name": { "type": "string", "minLength": 1, "maxLength": 100 },
          "description": { "type": "string", "maxLength": 500 }
        },
        "additionalProperties": false
      }
    },
    "bbVersion": {
      "type": "string",
      "description": "Minimum BB version required (semver range)",
      "examples": [">=0.9.0", "^1.0.0"],
      "default": ">=0.9.0"
    },
    "homepage": {
      "type": "string",
      "format": "uri",
      "description": "Plugin homepage or repository URL"
    },
    "repository": {
      "type": "object",
      "description": "Repository information",
      "properties": {
        "type": {
          "type": "string",
          "enum": ["git", "svn", "hg"]
        },
        "url": {
          "type": "string",
          "format": "uri"
        }
      }
    },
    "keywords": {
      "type": "array",
      "description": "Keywords for plugin discovery",
      "items": {
        "type": "string"
      }
    }
  }
}
```

### Example Manifests

**Simple Plugin with One Tool:**
```json
{
  "name": "search-plugin",
  "version": "1.0.0",
  "author": "John Doe",
  "description": "Advanced search capabilities for BB",
  "license": "MIT",
  "tools": ["search-tool.tool"],
  "datasources": [],
  "bbVersion": ">=0.9.0"
}
```

**Multi-Tool Plugin:**
```json
{
  "name": "dev-tools",
  "version": "2.1.0",
  "author": "Dev Team",
  "description": "Collection of development utilities",
  "license": "Apache-2.0",
  "tools": [
    "search-tool.tool",
    "format-tool.tool",
    "lint-tool.tool"
  ],
  "datasources": [],
  "bbVersion": ">=1.0.0",
  "homepage": "https://github.com/user/dev-tools",
  "keywords": ["development", "utilities", "formatting"]
}
```

**Plugin with Tools and Datasources:**
```json
{
  "name": "api-integration",
  "version": "1.5.0",
  "author": "API Corp",
  "description": "Tools and datasources for API integration",
  "license": "MIT",
  "tools": ["api-query.tool", "api-test.tool"],
  "datasources": ["rest-api.datasource"],
  "bbVersion": ">=0.9.0",
  "repository": {
    "type": "git",
    "url": "https://github.com/apicorp/bb-api-integration"
  }
}
```

**Plugin with Its Own Tool Sets:**
```json
{
  "name": "patent-tools",
  "version": "1.0.0",
  "author": "IP Team",
  "description": "Search and manage patent records",
  "license": "MIT",
  "tools": ["patent_search.tool", "patent_update.tool"],
  "toolSets": {
    "patents": { "name": "Patent Tools", "description": "Search and read patent databases" },
    "patents-write": { "name": "Patent Tools (write)", "description": "Change patent records" }
  },
  "bbVersion": ">=0.9.0"
}
```

### Tool Sets

Users choose which tools a collaboration gets by selecting tool sets (globally, per project or per collaboration). A
tool joins tool sets through the `toolSets` list in its `info.json`: BB's built-in sets (`core`, `editing`,
`coding`, `research`, `data`, `integration`, `professional`, `utility`, ...) or sets the plugin declares in its
manifest, as above. A tool can be in several; a tool in no selected set isn't offered to the model.

```json
// patent_search.tool/info.json
"toolSets": ["patents", "professional"]
// patent_update.tool/info.json
"toolSets": ["patents-write"]
```

Rules for the manifest's `toolSets`:

- **Ids**: lowercase letters and digits, words joined by `-` or `_`, at most 64 characters. `all`, BB's built-in
  ids and ids starting with `custom_` or `mcp-` (used by custom and MCP server tool sets) can't be declared.
- **`name`** is required (at most 100 characters); **`description`** is optional (at most 500). The schema
  allows no other fields in an entry; BB ignores any it finds, with a warning in the API log, and still
  registers the set.
- An invalid entry, or an id BB or an earlier-loaded plugin already has, is skipped with a warning in the BB API log;
  the plugin's tools still load, and can still list that id to join the existing set.
- BB registers the sets before it loads any plugin tools, so a tool of another plugin can join them too. The tool
  set pickers in the BB app list them with the built-in sets, marked with the plugin's name.
- When the plugin is removed, its sets go with it; settings that still select them select nothing from them.
- Declare a set only when it has tools, and keep tools that change things in their own set (e.g. `patents-write`),
  so read-only setups can leave them out.

### Data Sources

A plugin can add data source types as well as tools (BB API since bb-saas-f47go.22). List each data source
directory of the package in the manifest's `datasources`:

```json
"datasources": ["records.datasource"]
```

```
records.datasource/
├── info.json      # Required: data source metadata
└── provider.ts    # The provider class, a named export (built: provider.js)
```

```json
// records.datasource/info.json
{
  "name": "records",
  "providerClass": "RecordsProvider",
  "version": "1.0.0",
  "author": "Your Name",
  "license": "MIT",
  "description": "My Service records as read-only resources",
  "productVariants": ["saas"],
  "capabilities": ["read", "list", "search"]
}
```

- **`name`** is the provider type (`providerType`): the `records` in `records://...` resource URIs. It must equal
  the provider's `providerType`. A built-in data source with the same name is replaced.
- **`providerClass`** names the class `provider.ts` exports. BB creates it with `new ProviderClass()` (no
  constructor arguments). bb-tools has no provider base class yet: extend BB's `BBDataSourceProvider`
  (`api/dataSources/bbDataSourceProvider.ts`) and return a `BBResourceAccessor`
  (`api/dataSources/bbResourceAccessor.ts`) through the bb-saas import map, as the bb-admin plugin's `adm` data
  source does (bb-saas `adm/plugin/bb-admin.bbplugin/adm.datasource/`).
- **`productVariants`** must include `saas`.
- **Entries** are directory names inside the package, not paths; others are skipped with a warning, and a data
  source directory the manifest doesn't list is not loaded.
- BB reads data sources when the API **starts**: restart it after installing, updating or removing the plugin.
- **Permission checks** use the acting user of the request or tool call (`getActingUserContext()` from bb-saas
  `api/auth/actingUserStore.ts`), never the connection's `userContext` (whoever loaded the project first); refuse
  when there is none. The store is shared with a built plugin's own copy, so this works built too.

Details: bb-saas `docs/development/guides/building-plugins.md` (Plugin data sources).

### Validation Requirements

1. **Plugin Name**: Must be kebab-case, lowercase alphanumeric with hyphens
2. **Version**: Must follow semantic versioning (major.minor.patch)
3. **Component Lists**: All listed tools/datasources must exist as directories (a data source entry that isn't
   a plain `<name>.datasource` directory name is skipped)
4. **Directory Names**: Must match the pattern in manifest exactly
5. **BB Version**: Should specify minimum compatible version
6. **Tool Sets**: Ids and names as in [Tool Sets](#tool-sets); a bad entry is skipped, not the plugin

## Tool Metadata (info.json)

`name` and `description` are required. Everything else is optional; give `version`, `author` and
`license` too when you share the tool. The types are those of `LLMToolMetadata` in `llm_tool.ts`.
`null` is the same as leaving an optional field out.

| Field | Type | Meaning |
| ----- | ---- | ------- |
| `name` | text | The name the model calls the tool by |
| `description` | text | What the tool does, for the model |
| `title` | text | Short name for people, e.g. "Find resources" |
| `purpose` | text | One line on what the tool is for |
| `version`, `author`, `license` | text | |
| `aliasNames` | list of text | Older names that still work |
| `toolSets` | text or list of text | See [Tool Sets](#tool-sets) |
| `category`, `capabilities` | text or list of text | Descriptive tags |
| `examples` | list of `{ description, input }` | Example calls, added to the description |
| `enabled` | true or false | Default true |
| `mutates` | true or false | Whether the tool changes anything |
| `startsAgentRuns` | true or false | The tool starts agent runs, so BB never repeats a call. Default false |
| `runsIn` | list of `local`, `remote` | Where BB must run for the tool to be offered; default everywhere |
| `residencyPolicy` | `blocked`, `soft-warn`, `soft-admin-only` or `allowed` | `blocked` for a tool that sends data to an outside service: a BB server set to keep data contained doesn't offer it. Default `allowed` |
| `requiredDataSourceCapabilities` | object | See below |
| `config` | anything | The settings a new entry starts with: adding the tool to the workspace's tool settings fills these in and stores them; projects and personas start empty. For the values your tool uses when nothing is set, use `default` in `configSchema` |
| `configSchema` | object | A JSON Schema of the settings; any JSON Schema keyword is accepted, and names starting with `x-`. BB itself uses only `type`, `title`, `description`, `deprecated`, `secret`, `properties`, `additionalProperties`, `items`, `default` and `x-default-text`: it doesn't check settings against the rest (e.g. `enum`), and settings the tool can't run without go in `requiredConfig`, not `required`. Mark keys and passwords `"secret": true`. See [Describing settings](#describing-settings) |
| `requiredConfig` | list of text | Settings the tool can't run without, as dot paths, e.g. `"apiKey"` |
| `systemPromptAdditions` | object or list of objects | Text added to the system prompt: `content`, and optionally `template`, `placement` (`start` or `end`), `priority`, `variables`, `conditions` |
| `deprecated` | true, false or `{ since, removeIn, reason }` | |
| `replacedBy` | text | The tool to use instead of a deprecated or retired one |
| `retired` | true or false | Only the formatters are kept, for old log entries |
| `toolId`, `protocolType`, `loadedFrom` | | BB fills these in; leave them out |
| `pluginData` | object | BB fills this in from `manifest.json`. Only a standalone `.tool` directory may give its own, e.g. `{ "pluginName": "My tools" }` |
| `$schema` | text | For your editor; BB ignores it |

No other fields are accepted, also not one of your own that the tool reads through `this.metadata`: put
such values in `config`, where BB passes any content on, or in the tool's code.

### Describing settings

Describe each setting in `configSchema`, and say with `default` what it is when nobody sets it:

```json
"configSchema": {
  "type": "object",
  "properties": {
    "maxResults": {
      "type": "number",
      "title": "Results at a time",
      "description": "How many results a search gives.",
      "default": 20
    },
    "models": {
      "type": "array",
      "items": { "type": "string" },
      "default": [],
      "x-default-text": "All available models"
    },
    "apiKey": { "type": "string", "secret": true }
  }
}
```

- When at least one setting states a default, the tool's settings in projects and personas show a
  field for each setting that is text, a number, true/false, or a list of text or numbers (`items` of
  type `string` or `number`). The rest stay in a text box, as do all of them when none states a
  default. `title` is the field's name (without one, BB makes it from the key), and `description` a
  line of help beside it.
- Mark a setting that no longer does anything `"deprecated": true`: BB doesn't offer it, but keeps a
  value someone stored.
- `default` is information for the people using your tool. BB doesn't pass it to the tool:
  `toolConfig` holds only what someone set, so your code still applies the default. Keep the two the
  same, for example with a test.
- Put `default` on each setting, not on the object around it.
- Add `x-default-text` when the value alone doesn't say what happens, such as an empty list that
  means everything.
- Leave `default` out for a setting without a fixed default, and for keys and passwords.
- Older BB versions ignore `title`, `deprecated`, `default` and `x-default-text`.

### Data source needs

A tool that works on a data source can declare the capabilities it needs in
`requiredDataSourceCapabilities`. BB then doesn't offer the tool in a project where no single data
source allows them:

```json
"requiredDataSourceCapabilities": { "allOf": ["read"], "anyOf": ["edit", "write"] }
```

- **`allOf`**: capabilities the data source must all allow.
- **`anyOf`**: capabilities of which it must allow at least one.
- **`plainTextOnly`**: `true` when the tool can't work on structured documents (Google Docs, Notion).

The capabilities are `read`, `write`, `list`, `search`, `move`, `delete`, `edit`, `execute` and
`listen`. This only hides the tool: it must still check `dsConnection.hasCapability()` on the data
source it uses. In TypeScript the type is `ToolDataSourceRequirement`.

### Checking info.json

BB doesn't refuse an `info.json` with a mistake in it. It ignores a field it doesn't know, and a tool
whose `residencyPolicy` is misspelled counts as allowed. Check the file while you build the tool:

```bash
# A plugin (the tools its manifest.json lists), one tool directory, or an info.json
deno run --allow-read jsr:@beyondbetter/tools/check-tool-info your-plugin.bbplugin
```

It prints each problem with the file, the field and what is accepted, and exits with 1 when there are
any:

```
your-plugin.bbplugin/your-tool.tool/info.json: "residencyPolicy" is "blockd" (did you mean "blocked"?); accepted values: "blocked", "soft-warn", "soft-admin-only", "allowed"
```

An unknown field is an error too. `deno task build:plugin` in this repository runs the same check and
stops on a problem. To run it with your tests, see
[TESTING.md](./TESTING.md#checking-infojson). It doesn't check `manifest.json` or a data source's
`info.json`.

## Tool Types and Considerations

### File Manipulation Tools

- Reach project content through data sources, never through file paths of your own: find the data
  source with `projectEditor.getDsConnectionsById()` (or `dsConnections`,
  `getDsConnectionForPrefix()`), check `dsConnection.hasCapability('read' | 'write' | 'list')`,
  build URIs with `dsConnection.getUriForResource(path)` and use
  `await dsConnection.getResourceAccessor()` to `loadResource`, `writeResource` and `listResources`
  (see [tools.md](./tools.md#1-data-source-tools) for what plugins may use)
- The accessor keeps paths inside the data source and refuses operations it isn't granted
- Files people attach to a chat (the uploads data source) are read only for every tool:
  `hasCapability('write')` is `false` there, and writing fails. Save a changed version as a new file in
  one of the project's data sources
- Handle file operations carefully
- Consider impact on project structure

### Data Retrieval Tools

- Implement proper error handling
- Consider performance implications
- Handle rate limiting where applicable
- Validate and sanitize inputs

### System Command Tools

- Implement proper timeouts
- Sanitize inputs carefully
- Handle errors gracefully
- Consider security implications

## Error Handling

1. Use structured error types
   ```typescript
   if (!dsConnection.hasCapability('write')) {
     throw new Error(`Data source ${dsConnection.name} does not allow writing`);
   }
   ```

2. Provide clear error messages
3. Handle both expected and unexpected errors
4. Clean up resources in error cases

## Testing Requirements

See [TESTING.md](./TESTING.md) for detailed testing guidelines. Key points:

1. Create comprehensive tests
2. Test both success and failure cases
3. Test formatters for both browser and console
4. Follow existing test patterns
5. Clean up test resources properly

## Documentation

1. Include JSDoc comments
   ```typescript
   /**
    * Performs specific tool functionality
    * @param {string} input - Description of input
    * @returns {Promise<r>} Description of result
    * @throws {Error} Description of error cases
    */
   ```

2. Update tool documentation
3. Include usage examples
4. Document error scenarios

## Plugin Distribution and Installation

### Installation Methods

1. **Double-Click Installation** (macOS/Windows)
   - Users can double-click `.bbplugin` files
   - OS file association opens BB DUI
   - Installation dialog shows plugin details
   - Plugin copied to configured directory
   - Requires BB API restart to load

2. **Manual Installation**
   - Copy `.bbplugin` directory to plugin directory
   - Default locations:
     - macOS: `~/.config/bb/plugins`
     - Windows: `%APPDATA%/bb/plugins`
     - Linux: `~/.config/bb/plugins`
   - Custom locations via `config.yaml`:
     ```yaml
     api:
       userPluginDirectories:
         - ./my-plugins
         - /absolute/path/to/plugins
     ```

3. **Plugin Discovery**
   - BB scans plugin directories on startup
   - Loads tools from: `plugins/*.bbplugin/*.tool`
   - Also supports legacy: `plugins/*.tool` (deprecated)
   - Tools registered with LLM for use

### Version Management

- Plugin versions follow semantic versioning
- BB detects version conflicts during installation
- Warns on downgrades or duplicate versions
- Users can choose to upgrade/replace existing plugins

### Packaging for Distribution

1. **Prepare Package**
   - Ensure all files are present
   - Validate manifest.json
   - Test all tools locally
   - Include README.md with usage instructions

2. **Distribution Options**
   - Direct file sharing (`.bbplugin` directory)
   - Archive formats (`.zip`, `.tar.gz`)
   - Version control repositories
   - Future: BB plugin marketplace

3. **Best Practices**
   - Include comprehensive documentation
   - Provide usage examples
   - List dependencies and requirements
   - Specify BB version compatibility
   - Include license information

## Best Practices

1. **Plugin Organization**
   - Group related tools in a single plugin
   - Use clear, descriptive plugin names
   - Keep manifest.json accurate and complete
   - Version plugins semantically
   - Document all included components

2. **Code Organization**
   - Keep related code together within each tool
   - Use clear file structure (tool.ts, info.json, formatters)
   - Follow naming conventions (kebab-case for directories)
   - Maintain consistent formatting across all tools
   - Separate tool-specific types into types.ts

3. **Implementation**
   - Follow existing patterns from example tools
   - Keep methods focused and single-purpose
   - Handle errors gracefully with clear messages
   - Clean up resources properly
   - Consider performance implications

4. **Testing**
   - Write comprehensive tests for each tool
   - Test edge cases and boundary conditions
   - Test error scenarios thoroughly
   - Maintain test consistency across plugin
   - Test installation and discovery process

5. **Documentation**
   - Keep manifest.json and info.json up to date
   - Include examples in tool info.json files
   - Document errors and edge cases
   - Explain complex logic with comments
   - Provide plugin-level README with overview

6. **Formatting**
   - Use TOOL_TAGS_BROWSER for browser output
   - Use TOOL_STYLES_CONSOLE for console output
   - Use JSX fragments (<>...</>) for browser components
   - Use stripIndents for console formatting
   - Provide clear labels and structure
   - Handle success and error states consistently

7. **Compatibility**
   - Specify minimum BB version in manifest
   - Test with target BB versions
   - Avoid BB internal APIs unless necessary
   - Handle version differences gracefully
   - Document any version-specific features

## Legacy Tool Structure (Deprecated)

**Note**: The standalone `.tool` directory structure is deprecated. While BB still supports it for backward compatibility, all new development should use the `.bbplugin` structure.

### Old Structure (Deprecated)
```
plugins/
├── search-tool.tool/      # Standalone tool (deprecated)
│   ├── tool.ts
│   ├── info.json
│   └── ...
└── format-tool.tool/      # Another standalone tool (deprecated)
    ├── tool.ts
    └── ...
```

### New Structure (Current)
```
plugins/
├── search-plugin.bbplugin/    # Plugin package (current)
│   ├── manifest.json
│   ├── search-tool.tool/
│   │   ├── tool.ts
│   │   └── ...
│   └── format-tool.tool/
│       ├── tool.ts
│       └── ...
└── other-plugin.bbplugin/     # Another plugin
    ├── manifest.json
    └── ...
```

### Migration Notes

**Why Migrate?**
- Improved organization and discoverability
- Support for multiple components (tools + datasources)
- Better version management
- Enable double-click installation
- Prepare for plugin marketplace
- Future: digital signatures and security

**Migration Steps:**
1. Create new `.bbplugin` directory
2. Move `.tool` directories into plugin directory
3. Create `manifest.json` with metadata
4. Test plugin discovery and loading
5. Update distribution method

**Backward Compatibility:**
- BB continues to discover standalone `.tool` directories
- No immediate migration required
- Consider migration for new features and better UX

## See Also

- [README.md](../README.md) - Package overview
- [TESTING.md](./TESTING.md) - Testing guidelines
- [tools.md](./tools.md) - Tool reference
- [Plugin Installation Guide](https://github.com/beyond-better/bb) - BB plugin installation documentation
