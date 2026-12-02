/** The `answer_question` tool. */
import { type ToolDefinition } from '@deepseek-ai/dsh-tools';
import { type ToolDeps } from './deps.ts';
/** Name the model calls the tool by. */
export declare const ANSWER_QUESTION = "answer_question";
/**
 * Define `answer_question`.
 * @param deps - the store, the plugin context and resolved settings.
 * @returns the tool definition.
 */
export declare function answerQuestionTool(deps: ToolDeps): ToolDefinition;
//# sourceMappingURL=answer-question.d.ts.map