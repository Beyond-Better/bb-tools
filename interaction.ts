import type { ToolUsageStats } from './types.ts';

/**
 * Interaction module for the BB Tools Framework.
 * Provides the plugin-facing part of BB's conversation interaction, the first argument of
 * `runTool`.
 *
 * Plugins get very little from the interaction: project content is read and written through data
 * sources (`projectEditor.dsConnections` and their resource accessors, see `IProjectEditor`),
 * not through the interaction. BB's interaction classes have many more members (resource revisions,
 * message building, the orchestrator, the user context); they are internal, and plugins should not
 * rely on them.
 *
 * KEEP IN SYNC with bb-saas: mirrors `api/src/llms/interactions/conversationInteraction.ts` and
 * `baseInteraction.ts` as seen by tools. When those change, update this file and publish a new
 * version; see docs/keeping-in-sync.md.
 *
 * @module
 */

/**
 * What a tool may use of the interaction it runs in.
 *
 * @example
 * ```ts
 * class MyTool extends LLMTool {
 *   async runTool(
 *     interaction: IConversationInteraction,
 *     toolUse: LLMAnswerToolUse,
 *     projectEditor: IProjectEditor
 *   ) {
 *     const stats = interaction.getToolUsageStats();
 *     const usedBefore = stats.toolCounts.get(toolUse.toolName) ?? 0;
 *     return { toolResults, toolResponse, bbResponse };
 *   }
 * }
 * ```
 */
export interface IConversationInteraction {
  /**
   * Tool usage statistics for this interaction so far.
   *
   * @example
   * ```ts
   * const stats = interaction.getToolUsageStats();
   * console.log(`Last tool: ${stats.lastToolUse} (${stats.lastToolSuccess ? 'ok' : 'failed'})`);
   * ```
   */
  getToolUsageStats(): ToolUsageStats;
}
