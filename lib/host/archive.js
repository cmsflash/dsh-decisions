/** Archive lifecycle rules, version-1 conversion and paged archive reads. */
import { RemoteError } from '@deepseek-ai/dsh-typert-protocol';
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;
/** Whether a readable item is its archive copy. @param item - live or archived item. @returns true for the archive copy. */
export function isArchived(item) {
    return 'archivedAt' in item && 'archivedReason' in item;
}
/** The finished state that archives an item, if it has one. @param item - live item. @returns its archive reason. */
export function archiveReasonOf(item) {
    if (item.kind === 'decision') {
        if (item.state === 'dropped')
            return 'dropped';
        if (item.state === 'closed')
            return 'closed';
        if (item.state === 'answered' && item.consequence?.status === 'done')
            return 'done';
        return undefined;
    }
    return item.kind === 'qa' && item.state === 'dropped' ? 'dropped' : undefined;
}
/** Add archive fields without changing the record's own fields. @param item - live item. @returns its archive copy. */
export function archivedCopy(item, reason, at) {
    return { ...item, archivedAt: at, archivedReason: reason };
}
/** Remove the two archive fields. @param item - archive copy. @returns the original live record. */
export function liveCopy(item) {
    return Object.fromEntries(Object.entries(item).filter(([key]) => key !== 'archivedAt' && key !== 'archivedReason'));
}
/** Keep an existing method's released result when its record is now archived. @param item - readable record. @returns field-free record. */
export function legacyCopy(item) {
    return isArchived(item) ? liveCopy(item) : item;
}
function finishedAt(item, reason, fallback) {
    /* v8 ignore next 2 -- logged calls never have a finished archive reason. */
    if (item.kind === 'log')
        return fallback;
    const what = reason === 'done' ? 'done' : reason === 'closed' ? 'closed' : 'dropped';
    return item.history.findLast(entry => entry.what === what && entry.entryIndex === undefined)?.at ?? fallback;
}
/**
 * Convert finished version-1 records and repair archive-first moves. A record in both tables resolves to `archive`.
 * @param domain - opened version-2 domain accepting version 1.
 * @param now - fallback archive time and clock for this conversion.
 * @returns after every duplicate and finished record has been reconciled.
 */
export async function migrateArchive(domain, now) {
    const live = domain.table('items');
    const archive = domain.table('archive');
    for (const [id] of archive.entries()) {
        if (live.get(id) !== undefined)
            await live.delete(id);
    }
    if (domain.global.get().archiveMigration !== 0)
        return;
    for (const [id, item] of [...live.entries()]) {
        const reason = archiveReasonOf(item);
        if (reason === undefined)
            continue;
        const archived = archivedCopy(item, reason, finishedAt(item, reason, now()));
        await archive.put(id, archived);
        await live.delete(id);
    }
    await domain.global.set({ archiveMigration: 1 });
}
function cursorOf(offset) {
    return Buffer.from(JSON.stringify({ offset }), 'utf8').toString('base64url');
}
function offsetOf(cursor) {
    if (cursor === undefined)
        return 0;
    let value;
    try {
        value = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    }
    catch (_error) { /* Invalid cursors receive the same bad-request response as invalid offsets. */ }
    if (typeof value === 'object' && value !== null && 'offset' in value) {
        const offset = value.offset;
        if (typeof offset === 'number' && Number.isSafeInteger(offset) && offset >= 0)
            return offset;
    }
    throw new RemoteError('gateway/bad-request', 'The archive cursor is invalid. Omit it to start from the newest item.', {});
}
/**
 * Read one archive page, newest archive time first.
 * @param items - every archived record.
 * @param request - thread/kind filters, page size and cursor.
 * @returns the matching page and a cursor when more records remain.
 */
export function archivePage(items, request) {
    const matches = items
        .filter(item => request.sessionId === undefined || item.sessionId === request.sessionId)
        .filter(item => request.kind === undefined || item.kind === request.kind)
        .sort((a, b) => b.archivedAt.localeCompare(a.archivedAt) || b.id.localeCompare(a.id));
    const offset = offsetOf(request.cursor);
    const limit = Math.min(Math.max(request.limit ?? DEFAULT_LIMIT, 1), MAX_LIMIT);
    const page = matches.slice(offset, offset + limit);
    const end = offset + page.length;
    return { items: page, total: matches.length, ...end < matches.length ? { nextCursor: cursorOf(end) } : {} };
}
//# sourceMappingURL=archive.js.map