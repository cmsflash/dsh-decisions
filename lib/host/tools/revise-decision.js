/** The `revise_decision` tool. */
import { defineTool } from '@deepseek-ai/dsh-tools';
import { textOutput } from "./deps.js";
import { contentOf, DECISION_FIELDS, extraOf } from "./raise-decision.js";
import { finish, guardCaller, requireDecision, requireOpen } from "./shared.js";
/** Name the model calls the tool by. */
export const REVISE_DECISION = 'revise_decision';
const DESCRIPTION = 'Rewrite a decision that is still open. A field you leave out keeps its value; the fields have the form raise_decision gives them.';
const parameters = {
    id: { type: 'string', required: true, description: 'Id of the open decision, such as D12.' },
    title: { type: 'string' },
    context: { type: 'string' },
    options: { ...DECISION_FIELDS.options, description: 'The whole new list; the Host letters it again.' },
    recommendation: DECISION_FIELDS.recommendation,
    comment: DECISION_FIELDS.comment,
    waiting_on: { type: 'string', description: 'An empty string clears it.' },
    urgency: DECISION_FIELDS.urgency,
    origin: DECISION_FIELDS.origin,
};
async function revise(deps, args, exec) {
    const { store, timeZone } = deps;
    const sessionId = guardCaller(deps, exec, REVISE_DECISION).id;
    const { item, label } = requireDecision(store, sessionId, args.id);
    requireOpen(item, label, timeZone);
    const revised = await store.rewriteDecision(item.id, contentOf(args), extraOf(args));
    const sentence = revised.revision === item.revision
        ? `${label} updated; its content is unchanged (revision ${revised.revision}).`
        : `${label} revised (revision ${revised.revision}).`;
    return await finish(store, sessionId, sentence, timeZone);
}
/**
 * Define `revise_decision`.
 * @param deps - the store, the plugin context and resolved settings.
 * @returns the tool definition.
 */
export function reviseDecisionTool(deps) {
    return defineTool({
        name: REVISE_DECISION,
        description: DESCRIPTION,
        parameters,
        output: textOutput,
        execute: (args, exec) => revise(deps, args, exec),
    });
}
//# sourceMappingURL=revise-decision.js.map