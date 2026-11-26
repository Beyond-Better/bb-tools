# Testing Guidelines for BB Plugins

This document outlines testing requirements and best practices for BB plugins and tools. Following
these guidelines ensures consistent quality and reliability across all plugin components.

## Core Principles

1. **Use Existing Tests as Templates**
   - Find similar tool tests to use as reference
   - Maintain consistent structure and style
   - Only modify what's necessary for new functionality

2. **Plugin Structure**
   ```
   your-plugin.bbplugin/
   ├── manifest.json          # Plugin metadata
   └── your-tool.tool/       # Tool directory
       ├── tool.ts           # Main tool implementation
       ├── info.json         # Tool metadata and examples
       ├── formatter.browser.tsx  # Browser-specific formatting
       ├── formatter.console.ts   # Console-specific formatting
       └── tool.test.ts      # Tool tests
   ```

3. **Test Coverage Requirements**
   - Plugin manifest validation
   - Tool discovery and loading
   - Basic functionality
   - Edge cases
   - Error scenarios
   - Input validation
   - Formatter output (browser and console)
   - Styling constants usage

## Writing Tests

### Basic Structure

```typescript
import { assertEquals, assertThrows } from '@std/assert';
import { withTestProject } from '@beyondbetter/tools/testing';
import YourTool from './tool.ts';
import type { IConversationInteraction, IProjectEditor } from '@beyondbetter/tools';

Deno.test({
  name: 'YourTool - Basic functionality',
  async fn() {
    await withTestProject(async (projectEditor) => {
      const tool = new YourTool();
      // Test implementation
    });
  },
});
```

### Test Categories

1. **Core Functionality**
   ```typescript
   Deno.test({
     name: 'YourTool - Successfully processes input',
     async fn() {
       await withTestProject(async (projectEditor) => {
         const tool = new YourTool();
         const result = await tool.runTool(
           mockInteraction,
           mockToolUse,
           projectEditor,
         );
         assertEquals(result.toolResults, expectedResults);
       });
     },
   });
   ```

2. **Input Validation**
   ```typescript
   Deno.test({
     name: 'YourTool - Validates input correctly',
     fn() {
       const tool = new YourTool();
       const valid = tool.validateInput({
         validParam: 'value',
       });
       assertEquals(valid, true);
     },
   });
   ```

3. **Error Handling**
   ```typescript
   Deno.test({
     name: 'YourTool - Handles errors appropriately',
     async fn() {
       await withTestProject(async (projectEditor) => {
         const tool = new YourTool();
         await assertThrows(
           async () => {
             await tool.runTool(
               mockInteraction,
               invalidToolUse,
               projectEditor,
             );
           },
           Error,
           'Expected error message',
         );
       });
     },
   });
   ```

4. **Formatter Tests**
   ```typescript
   // Browser formatter
   Deno.test({
     name: 'YourTool - Formats browser output correctly',
     fn() {
       const tool = new YourTool();
       const result = tool.formatLogEntryToolUse(
         mockInput,
         'browser',
       );

       // Verify title formatting
       assertEquals(
         result.title,
         LLMTool.TOOL_TAGS_BROWSER.content.title('Tool Use', 'Your Tool'),
       );

       // Verify content structure
       const content = result.content as JSX.Element;
       assertNotEquals(
         content.props.children.find(
           (child) => child.type === LLMTool.TOOL_TAGS_BROWSER.base.label,
         ),
         undefined,
       );
     },
   });

   // Console formatter
   Deno.test({
     name: 'YourTool - Formats console output correctly',
     fn() {
       const tool = new YourTool();
       const result = tool.formatLogEntryToolUse(
         mockInput,
         'console',
       );

       // Verify title formatting
       assertEquals(
         result.title,
         LLMTool.TOOL_STYLES_CONSOLE.content.title('Tool Use', 'Your Tool'),
       );

       // Verify content includes styled elements
       assertStringIncludes(
         result.content,
         LLMTool.TOOL_STYLES_CONSOLE.base.label('Parameters'),
       );
     },
   });
   ```

## Test Utilities

### Mock Objects

```typescript
// Mock conversation interaction
const mockInteraction: IConversationInteraction = {
  getFileMetadata: () => mockMetadata,
  readProjectFileContent: async () => mockContent,
  // ... other required methods
};

// Mock tool use
const mockToolUse: LLMAnswerToolUse = {
  toolUseId: 'test-use',
  toolName: 'your_tool',
  toolInput: {
    // Tool-specific parameters
  },
  toolValidation: { validated: true, results: '' },
};
```

### Test Project Setup

`@beyondbetter/tools/testing` (`testing.ts`) exports `withTestProject`, which runs a test with a
project editor rooted in a temporary directory and removes it afterwards, and
`createTestProjectEditor(projectRoot)`, the editor it uses: `IProjectEditor` on the real file
system, rejecting paths outside the root. The examples' `tool.test.ts` files use it.

```typescript
import { withTestProject } from '@beyondbetter/tools/testing';

await withTestProject(async (projectEditor) => {
  const path = await projectEditor.resolveProjectFilePath('test.html');
  await Deno.writeTextFile(path, '<html>Test</html>');
  // run the tool with projectEditor
});
```

## Testing Best Practices

1. **Test Organization**
   - Group related tests together
   - Use descriptive test names
   - Keep tests focused and atomic
   - Clean up resources properly

2. **Assertions**
   - Use appropriate assertion methods
   - Test exact values where possible
   - Include meaningful error messages
   - Test both positive and negative cases

3. **Resource Management**
   - Clean up temporary files
   - Close open handles
   - Use try/finally blocks
   - Handle async operations properly

4. **Mock Data**
   - Use realistic test data
   - Cover edge cases
   - Test with various input sizes
   - Include invalid data tests

5. **Formatter Testing**
   - Test TOOL_TAGS_BROWSER usage
   - Test TOOL_STYLES_CONSOLE usage
   - Verify proper JSX structure
   - Check styled content formatting
   - Test error state formatting
   - Verify label and container usage

## Running Tests

```bash
# Run all tests
deno test

# Run specific test file
deno test your-tool/tool.test.ts

# Run tests with coverage
deno test --coverage
```

## Test Coverage Requirements

1. **Core Functionality**
   - All public methods tested
   - All parameters validated
   - Success cases covered
   - Error cases covered

2. **Edge Cases**
   - Boundary conditions
   - Invalid inputs
   - Resource limits
   - Timeout scenarios

3. **Integration Points**
   - File system interactions
   - Project editor usage
   - Conversation interaction
   - Resource management

4. **Formatting**
   - Browser output styling
   - Console output styling
   - Various content types
   - Error messages
   - Label and container usage
   - List formatting

## Continuous Integration

The package uses GitHub Actions for CI/CD:

1. Tests run on:
   - Pull requests
   - Main branch pushes
   - Release tags

2. Coverage reports are generated
3. Linting is performed
4. Type checking is verified

## See Also

- [CREATING_TOOLS.md](./CREATING_TOOLS.md) - Tool creation guide
- [README.md](../README.md) - Package overview
- [tools.md](./tools.md) - Tool reference
