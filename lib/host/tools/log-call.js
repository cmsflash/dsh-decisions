/** The `log_call` tool. */
import { defineTool } from '@deepseek-ai/dsh-tools';
import { formatLabel } from "../labels.js";
import { textOutput } from "./deps.js";
import { compact, finish, guardCaller, invalid, labelOf, parseTime, requireItem, requireNotArchived } from "./shared.js";
/** Name the model calls the tool by. */
export const LOG_CALL = 'log_call';
const DESCRIPTION = 'Log a call you made yourself within your scope, or an instruction the user gave that no decision covers.';
const parameters = {
    kind: { type: 'string', enum: ['call', 'instruction'], required: true, description: '`call` or `instruction`.' },
    title: { type: 'string', required: true, description: 'The call or instruction in a few words.' },
    text: { type: 'string', required: true, description: 'The call, or the user\'s words verbatim.' },
    reason: { type: 'string', description: 'Why, in one line.' },
    at: { type: 'string', description: 'When the call was made or the instruction given, as ISO 8601 with offset, such as 2026-11-28T21:14:00-08:00.' },
    replaces: { type: 'integer', description: 'Number of an earlier logged entry this one replaces, such as 14 for S14.' },
};
function required(name, value) {
    if (value.trim() === '') {
        invalid(`log_call needs ${name}: ${name === 'title' ? 'the call or instruction in a few words' : 'the call or the user\'s words verbatim'}.`);
    }
}
async function log(deps, args, exec) {
    const sessionId = guardCaller(deps, exec, LOG_CALL).id;
    required('title', args.title);
    required('text', args.text);
    if (args.replaces !== undefined) {
        const letter = deps.store.threadOrDefault(sessionId).letters.log;
        requireNotArchived(deps.store, requireItem(deps.store, sessionId, formatLabel(letter, args.replaces)).item);
    }
    const item = await deps.store.log(sessionId, compact({
        entryKind: args.kind,
        title: args.title,
        text: args.text,
        reason: args.reason,
        at: parseTime('at', args.at),
        replaces: args.replaces,
    }));
    return await finish(deps.store, sessionId, `${labelOf(deps.store, item)} logged.`, deps.timeZone);
}
/**
 * Define `log_call`.
 * @param deps - the store, the plugin context and resolved settings.
 * @returns the tool definition.
 */
export function logCallTool(deps) {
    return defineTool({
        name: LOG_CALL,
        description: DESCRIPTION,
        parameters,
        output: textOutput,
        execute: (args, exec) => log(deps, args, exec),
    });
}
//# sourceMappingURL=log-call.js.map