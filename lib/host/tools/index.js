import { createToolVisibility } from "./enable.js";
import { answerQuestionTool } from "./answer-question.js";
import { dropItemsTool } from "./drop-items.js";
import { logCallTool } from "./log-call.js";
import { raiseDecisionTool } from "./raise-decision.js";
import { readDecisionsTool } from "./read-decisions.js";
import { recordAnswerTool } from "./record-answer.js";
import { recordQuestionTool } from "./record-question.js";
import { restoreQuestionTool } from "./restore-question.js";
import { reviseDecisionTool } from "./revise-decision.js";
import { updateDecisionTool } from "./update-decision.js";
const TOOLS = [
    raiseDecisionTool, reviseDecisionTool, recordAnswerTool, updateDecisionTool, answerQuestionTool, recordQuestionTool, dropItemsTool, restoreQuestionTool,
    logCallTool, readDecisionsTool,
];
/**
 * Register the tools for the lifetime of the plugin context. They are declared automatically to every human-facing
 * top-level thread (un-nested threads and detached Reports) and to any attached Report that loads the skill or is
 * switched on from a view, while staying hidden from subagents and unenabled attached Reports.
 * @param ctx - the plugin context that owns the registrations.
 * @param deps - the store and resolved settings.
 */
export function registerTools(ctx, deps) {
    const tools = TOOLS.map(factory => factory(deps));
    const byName = new Map(tools.map(tool => [tool.name, tool]));
    const sees = createToolVisibility(deps);
    ctx.tools.include({
        get: (name, scope) => scope === undefined || sees(scope) ? byName.get(name) : undefined,
        getAll: scope => scope === undefined || sees(scope) ? tools : [],
    });
}
//# sourceMappingURL=index.js.map