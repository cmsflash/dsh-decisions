import type { AgentToolRegistry } from '@deepseek-ai/dsh-tools/pipeline';
import type { ToolDeps } from './deps.ts';
/**
 * Watch for loads of the configured skill, by the `skill` tool or by a typed skill invocation, and declare the
 * tools to the loading thread at once. Also declare them to a top-level thread whose record an earlier write or
 * another path (a view) already enabled: when its agent appears, and whenever its stored record turns enabled.
 * @param deps - the store, the plugin context that owns the listeners, and the skill name.
 * @param registry - the agent-scoped registry the tools are registered on.
 * @param names - the registered tool names to declare to an enabled thread.
 */
export declare function watchSkillLoads(deps: ToolDeps, registry: AgentToolRegistry, names: readonly string[]): void;
//# sourceMappingURL=enable.d.ts.map