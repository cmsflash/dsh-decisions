import { moveOf } from "./item-move.js";
function unfinishedDelivery(item) {
    const latest = item.answers.at(-1);
    if (latest?.cancel?.kind === 'undone')
        return false;
    return (latest?.delivery?.stage ?? 'read') !== 'read'
        || (latest?.cancel?.delivery?.stage ?? 'read') !== 'read';
}
/**
 * Decide why an item is finished, without claiming that the Host has stored it in the archive.
 * @param item - a stored decision/question, or its catalog summary.
 * Only the latest non-undone answer may retain an outstanding message: older answers and withdrawn stops no longer can
 * reach a reader. @returns why it finished, or `undefined` while follow-ups or that answer's delivery remain outstanding.
 */
export function archiveReasonOf(item) {
    if (item.kind === 'qa')
        return item.state === 'dropped' ? 'dropped' : undefined;
    if (item.kind === 'log' || (item.state !== 'closed' && item.state !== 'answered' && item.state !== 'dropped'))
        return undefined;
    if (item.state === 'dropped')
        return 'dropped';
    if (!('move' in item) && unfinishedDelivery(item))
        return undefined;
    if (moveOf(item) !== 'none')
        return undefined;
    if (item.state === 'closed')
        return 'closed';
    return 'done';
}
//# sourceMappingURL=archive-state.js.map