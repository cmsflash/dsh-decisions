import { AgentToolRegistry } from '@deepseek-ai/dsh-tools/pipeline';
import { watchSkillLoads } from "./enable.js";
import { answerQuestionTool } from "./answer-question.js";
import { dropItemsTool } from "./drop-items.js";
import { logCallTool } from "./log-call.js";
import { raiseDecisionTool } from "./raise-decision.js";
import { readDecisionsTool } from "./read-decisions.js";
import { recordAnswerTool } from "./record-answer.js";
import { recordQuestionTool } from "./record-question.js";
import { reviseDecisionTool } from "./revise-decision.js";
import { updateDecisionTool } from "./update-decision.js";
const TOOLS = [
    raiseDecisionTool, reviseDecisionTool, recordAnswerTool, updateDecisionTool, answerQuestionTool, recordQuestionTool, dropItemsTool,
    logCallTool, readDecisionsTool,
];
/**
 * Register the tools for the lifetime of the plugin context. They are declared only to a top-level thread whose
 * record is enabled, so a thread that keeps no decisions pays no prompt tokens: the registry is included once, and
 * an agent's own set of the tools is filled when its thread turns enabled.
 * @param ctx - the plugin context that owns the registrations.
 * @param deps - the store and resolved settings.
 */
export function registerTools(ctx, deps) {
    const registry = new AgentToolRegistry();
    const tools = TOOLS.map(factory => factory(deps));
    ctx.effect(() => {
        const disposers = tools.map(tool => registry.register(tool));
        return () => { for (const dispose of disposers)
            dispose(); };
    }, 'decisions: register the nine tools');
    ctx.tools.include(registry);
    watchSkillLoads(deps, registry, tools.map(tool => tool.name));
}
//# sourceMappingURL=index.js.map