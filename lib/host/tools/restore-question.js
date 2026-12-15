import { defineTool } from '@deepseek-ai/dsh-tools';
import { isArchived } from "../archive.js";
import { textOutput } from "./deps.js";
import { finish, guardCaller, invalid, labelOf, requireItem, requireNotArchived } from "./shared.js";
const name = 'restore_question';
/** Restore only the named question or follow-up in the caller's thread. */
export function restoreQuestionTool(deps) {
    return defineTool({
        name,
        description: 'Unarchive a question or undo its drop only on explicit user request. Never restore just to answer it.',
        parameters: {
            id: { type: 'string', required: true, description: 'Question (Q3) or individual follow-up (Q3.1, D2.1).' },
            words: { type: 'string', required: true, description: 'The user’s restore request verbatim.' },
        },
        output: textOutput,
        async execute({ id, words }, exec) {
            const session = guardCaller(deps, exec, name).id;
            if (!words.trim())
                invalid('Give the user’s explicit restore request.');
            const { store } = deps;
            const { item, entryIndex } = requireItem(store, session, id);
            if (item.kind === 'log' || (item.kind === 'decision' && entryIndex === undefined)) {
                invalid('Give a question or follow-up ID, not a decision or logged call.');
            }
            const label = labelOf(store, item, entryIndex);
            let dropped;
            if (entryIndex === undefined) {
                dropped = item.state === 'dropped';
                if (!dropped && !isArchived(item))
                    return finish(store, session, `${label} is already live. Nothing changed.`, deps.timeZone);
            }
            else {
                requireNotArchived(store, item);
                const entries = item.kind === 'qa' ? item.entries : item.followUps;
                const entry = entries.find(candidate => candidate.index === entryIndex);
                dropped = entry.dropped !== undefined;
                if (!dropped && entry.archivedAt === undefined)
                    return finish(store, session, `${label} is already live. Nothing changed.`, deps.timeZone);
            }
            await store.restore(item.id, 'thread', entryIndex);
            return finish(store, session, dropped ? `Undid the drop of ${label}.` : `Unarchived ${label}.`, deps.timeZone);
        },
    });
}
//# sourceMappingURL=restore-question.js.map