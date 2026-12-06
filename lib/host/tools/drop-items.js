/** The `drop_items` tool. */
import { defineTool } from '@deepseek-ai/dsh-tools';
import { DecisionsError } from "../errors.js";
import { textOutput } from "./deps.js";
import { compact, finish, guardCaller, invalid, labelOf, parseTime, requireItem, requireNotArchived } from "./shared.js";
import { isArchived } from "../archive.js";
/** Name the model calls the tool by. */
export const DROP_ITEMS = 'drop_items';
const DESCRIPTION = 'Record a drop the user typed in chat. Dropping a question drops its follow-ups.';
const parameters = {
    ids: { type: 'array', items: { type: 'string' }, required: true, description: 'Labels such as D19, Q3, Q3.1.' },
    words: { type: 'string', required: true, description: 'The user\'s message verbatim.' },
    at: { type: 'string', description: 'Time of the user\'s message, as ISO 8601 with offset, such as 2026-11-28T21:14:00-08:00.' },
};
function listed(labels) {
    return labels.length === 1 ? `${labels[0]}` : `${labels.slice(0, -1).join(', ')} and ${labels.at(-1)}`;
}
async function drop(deps, args, exec) {
    const sessionId = guardCaller(deps, exec, DROP_ITEMS).id;
    if (args.ids.length === 0)
        invalid('Give at least one label to drop.');
    if (args.words.trim() === '')
        invalid('drop_items needs words: the user\'s message verbatim.');
    const said = compact({ words: args.words, at: parseTime('at', args.at) });
    const targets = args.ids.map((id) => {
        const found = requireItem(deps.store, sessionId, id);
        if (found.item.kind === 'log') {
            requireNotArchived(deps.store, found.item);
            throw new DecisionsError(`${labelOf(deps.store, found.item)} is a logged call, not a decision or a question.`, 'DECISIONS_UNKNOWN_LABEL');
        }
        const whole = found.entryIndex === undefined;
        const entries = found.item.kind === 'decision' ? found.item.followUps : found.item.entries;
        const entry = whole ? undefined : entries.find(candidate => candidate.index === found.entryIndex);
        const archivedTarget = whole
            ? isArchived(found.item) && found.item.state !== 'dropped'
            : entry.archivedAt !== undefined;
        const gone = whole
            ? found.item.state === 'dropped' || isArchived(found.item)
            : entry.dropped !== undefined || entry.archivedAt !== undefined;
        return { ...found, whole, gone, archivedTarget, label: labelOf(deps.store, found.item, whole ? undefined : found.entryIndex) };
    });
    const fresh = targets.filter(target => !target.gone);
    for (const target of fresh)
        await deps.store.drop(target.item.id, 'thread', target.entryIndex, said);
    const alreadyItems = targets.filter(target => target.gone);
    const already = alreadyItems.map(target => target.label);
    const phrases = fresh.map((target) => {
        if (target.item.kind !== 'qa' || !target.whole)
            return target.label;
        const followUps = target.item.entries.filter(entry => entry.index > 0 && entry.dropped === undefined && entry.archivedAt === undefined)
            .map(entry => labelOf(deps.store, target.item, entry.index));
        return followUps.length === 0 ? target.label : `${target.label} (with ${followUps.join(', ')})`;
    });
    const repeats = already.length === 0 ? [] : [`${listed(already)} ${already.length === 1 ? 'was' : 'were'} already ${alreadyItems.every(target => target.archivedTarget) ? 'archived' : 'dropped'}. Nothing changed${phrases.length === 0 ? '' : ' there'}.`];
    const sentences = [
        ...phrases.length === 0 ? [] : [`Dropped ${listed(phrases)}.`],
        ...repeats,
    ];
    return await finish(deps.store, sessionId, sentences.join(' '), deps.timeZone);
}
/**
 * Define `drop_items`.
 * @param deps - the store, the plugin context and resolved settings.
 * @returns the tool definition.
 */
export function dropItemsTool(deps) {
    return defineTool({
        name: DROP_ITEMS,
        description: DESCRIPTION,
        parameters,
        output: textOutput,
        execute: (args, exec) => drop(deps, args, exec),
    });
}
//# sourceMappingURL=drop-items.js.map