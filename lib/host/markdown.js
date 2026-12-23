const FENCE = /^\s*(?:```|~~~)/u;
const HEADING = /^ {0,3}#{1,6}[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/u;
/**
 * Write the headings inside an item's text as bold lines, as the old files allow no heading inside an item.
 * @param text - Markdown of one field.
 * @returns the text with every heading line outside a code fence made a bold line.
 */
export function withoutHeadings(text) {
    const lines = [];
    let fenced = false;
    for (const line of text.split('\n')) {
        const fence = FENCE.test(line);
        if (fence)
            fenced = !fenced;
        const heading = fence || fenced ? null : HEADING.exec(line);
        if (heading === null) {
            lines.push(line);
            continue;
        }
        const words = heading[1].replace(/^\*\*(.*)\*\*$/u, '$1');
        lines.push(words === '' ? '' : `**${words}**`);
    }
    return lines.join('\n');
}
const SPECIAL = /[\\`*_~$[\]<>&|]/gu;
const LINE_START = /^(?:#{1,6}(?=\s|$)|[-+=]|\d+(?=[.)]))/u;
/**
 * Write text a person typed so that Markdown shows it exactly as typed.
 * @param text - the words, verbatim.
 * @returns Markdown whose rendered text is the words: every character Markdown reads as markup is escaped, a line break
 * stays a line break and an empty line a paragraph break.
 */
export function verbatim(text) {
    const lines = text.trim().split(/\r\n?|\n/u).map((line) => {
        const escaped = line.trim().replace(SPECIAL, '\\$&');
        const start = LINE_START.exec(escaped);
        if (start === null)
            return escaped;
        const marker = start[0];
        return /^\d/u.test(marker) ? `${marker}\\${escaped.slice(marker.length)}` : `\\${escaped}`;
    });
    return lines.map((line, index) => line !== '' && (lines[index + 1] ?? '') !== '' ? `${line}\\` : line).join('\n');
}
function bullet(lead, text) {
    return `- ${lead}${withoutHeadings(text).replace(/\n(?=[^\n])/gu, '\n  ')}`;
}
/**
 * Collect the draft replies of a decision, one per distinct text.
 * @param item - the decision.
 * @returns each draft with the letters of every option that carries it, in option order.
 */
export function draftReplies(item) {
    const drafts = new Map();
    for (const option of item.options) {
        if (option.draftReply === undefined)
            continue;
        drafts.set(option.draftReply, [...drafts.get(option.draftReply) ?? [], option.letter]);
    }
    return [...drafts].map(([text, letters]) => ({ letters, text }));
}
/** A draft names its options; one whose own text starts by naming options needs no second naming. */
function draftLead(letters, text) {
    if (/^(?:for\s+)?\([A-Z]\)/iu.test(text))
        return '';
    const named = letters.map(letter => `(${letter})`);
    return named.length === 1 ? `${named[0]} ` : `${named.slice(0, -1).join(', ')} and ${named.at(-1)}: `;
}
/**
 * Write one question and its answer.
 * @param entry - the question.
 * @param label - the question's own label, or undefined for a decision's follow-up.
 * @param words - the words and formats.
 * @param origin - where the question was relayed from.
 * @returns the two paragraphs. A question a person typed is written verbatim; an imported one is the old file's Markdown.
 */
export function entryMarkdown(entry, label, words, origin = entry.origin) {
    const time = origin === undefined ? words.time(entry.askedAt) : `${words.time(entry.askedAt)}; ${words.origin(origin)}`;
    const answer = entry.answer === undefined
        ? (entry.dispatchedTo === undefined ? words.pending : words.dispatched(entry.dispatchedTo))
        : withoutHeadings(entry.answer);
    return {
        index: entry.index,
        question: `**${words.question(label, time)}** ${entry.askedIn === 'import' ? withoutHeadings(entry.question) : verbatim(entry.question)}`,
        answer: `**${words.answer}** ${answer}`,
    };
}
/**
 * Write a decision.
 * @param item - the decision.
 * @param label - its label, for example `D8`.
 * @param words - the words and formats.
 * @returns the pieces, in file order: one draft reply runs on after its label, several are bullets, and a dropped
 * follow-up is left out.
 */
export function decisionMarkdown(item, label, words) {
    const replies = draftReplies(item);
    const leads = replies.map(draft => draftLead(draft.letters, draft.text));
    let drafts;
    if (replies.length === 1)
        drafts = `**${words.draftReply}** ${leads[0]}${withoutHeadings(replies[0].text)}`;
    if (replies.length > 1)
        drafts = [`**${words.draftReply}**`, ...replies.map((draft, index) => bullet(leads[index], draft.text))].join('\n');
    let comment;
    if (item.comment !== undefined) {
        const source = `${verbatim(item.comment.author)}, ${verbatim(words.commentDate(item.comment.date))}`;
        const url = words.commentUrl(item.comment.url);
        const shown = url === undefined
            ? `${source} (${verbatim(item.comment.url)})`
            : `[${source}](<${url.replaceAll('<', '%3C').replaceAll('>', '%3E')}>)`;
        comment = `**${words.comment}** ${shown}: ${withoutHeadings(item.comment.text)}`;
    }
    return {
        heading: `## ${label}. ${item.title}`,
        comment,
        context: `**${words.context}** ${withoutHeadings(item.context)}`,
        options: [`**${words.options}**`, ...item.options.map(option => bullet(`(${option.letter}) `, option.text))].join('\n'),
        drafts,
        followUpsLabel: `**${words.followUps}**`,
        followUps: item.followUps.filter(entry => entry.dropped === undefined && entry.archivedAt === undefined).map(entry => entryMarkdown(entry, undefined, words)),
        recommendation: `**${words.recommendation}** (${item.recommendation.option}): ${withoutHeadings(item.recommendation.reason)}`,
    };
}
/**
 * Join pieces as the old files separate them.
 * @param pieces - Markdown pieces; undefined ones are left out.
 * @returns one text with a blank line between pieces.
 */
export function joined(pieces) {
    return pieces.filter(piece => piece !== undefined).join('\n\n');
}
/**
 * Write a decision as one text.
 * @param markdown - the pieces of the decision.
 * @returns the item as `decisions/export` writes it; the follow-ups label only when there are follow-ups.
 */
export function decisionText(markdown) {
    return joined([
        markdown.heading, markdown.comment, markdown.context, markdown.options, markdown.drafts,
        ...markdown.followUps.length === 0 ? [] : [markdown.followUpsLabel],
        ...markdown.followUps.flatMap(entry => [entry.question, entry.answer]),
        markdown.recommendation,
    ]);
}
/** A root remains visible even when its answer is archived. */
export function questionVisible(entry) {
    return entry.dropped === undefined && (entry.index === 0 || entry.archivedAt === undefined);
}
/**
 * Write a Q&A family.
 * @param item - the family.
 * @param label - its label, for example `Q3`.
 * @param words - the words and formats.
 * @returns one entry per question that was not dropped, in order.
 */
export function familyMarkdown(item, label, words) {
    return item.entries.filter(questionVisible).map(entry => ({
        ...entryMarkdown(entry, entry.index === 0 ? label : `${label}.${entry.index}`, words, entry.origin ?? (entry.index === 0 ? item.links.origin : undefined)),
        ...entry.archivedAt === undefined ? {} : { answerHidden: true },
    }));
}
/**
 * Write a Q&A family as one text.
 * @param entries - the entries of the family.
 * @returns the family as `decisions/export` writes it.
 */
export function familyText(entries) {
    return joined(entries.flatMap(entry => [entry.question, entry.answerHidden ? undefined : entry.answer]));
}
//# sourceMappingURL=markdown.js.map