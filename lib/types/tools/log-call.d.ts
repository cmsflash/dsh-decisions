/** The `log_call` tool. */
import { type ToolDefinition } from '@deepseek-ai/dsh-tools';
import { type ToolDeps } from './deps.ts';
/** Name the model calls the tool by. */
export declare const LOG_CALL = "log_call";
/**
 * Define `log_call`.
 * @param deps - the store, the plugin context and resolved settings.
 * @returns the tool definition.
 */
export declare function logCallTool(deps: ToolDeps): ToolDefinition;
//# sourceMappingURL=log-call.d.ts.map