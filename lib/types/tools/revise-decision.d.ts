/** The `revise_decision` tool. */
import { type ToolDefinition } from '@deepseek-ai/dsh-tools';
import { type ToolDeps } from './deps.ts';
/** Name the model calls the tool by. */
export declare const REVISE_DECISION = "revise_decision";
/**
 * Define `revise_decision`.
 * @param deps - the store, the plugin context and resolved settings.
 * @returns the tool definition.
 */
export declare function reviseDecisionTool(deps: ToolDeps): ToolDefinition;
//# sourceMappingURL=revise-decision.d.ts.map