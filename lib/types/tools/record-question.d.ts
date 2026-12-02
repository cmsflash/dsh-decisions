/** The `record_question` tool. */
import { type ToolDefinition } from '@deepseek-ai/dsh-tools';
import { type ToolDeps } from './deps.ts';
/** Name the model calls the tool by. */
export declare const RECORD_QUESTION = "record_question";
/**
 * Define `record_question`.
 * @param deps - the store, the plugin context and resolved settings.
 * @returns the tool definition.
 */
export declare function recordQuestionTool(deps: ToolDeps): ToolDefinition;
//# sourceMappingURL=record-question.d.ts.map