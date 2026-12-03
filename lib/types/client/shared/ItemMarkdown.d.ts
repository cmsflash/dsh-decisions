import type { ReactElement, ReactNode } from 'react';
import type { MarkdownDelegate, MarkdownFileMentions, MarkdownLabels } from '@deepseek-ai/dsh-client-ui-primitives/client';
import type { EntryMarkdown } from '../../host/markdown.ts';
import type { QaEntry } from '../../host/types.ts';
/**
 * Keep short labels inline, while giving a field that starts with a fence room to open its block.
 * @param label - the field's Markdown label, normally bold.
 * @param content - field content with title hierarchies already stripped.
 * @returns content on the same line, or below a blank line before a leading fence.
 */
export declare function labelledMarkdown(label: string, content: string): string;
/**
 * Preserve dispatched answers, while placing a fence below its existing answer label.
 * @param entry - a rendered entry carrying its question and answer label.
 * @param source - the stored entry, whose answer may still be pending.
 * @returns the presented response, preserving its pending or dispatched label.
 */
export declare function presentedEntryAnswer(entry: Pick<EntryMarkdown, 'answer'>, source: Pick<QaEntry, 'answer'>): string;
/** Copy chat's local image decoding; unsupported or malformed paths leave the image text. */
export declare function localPathMediaUrl(base: string, value: string): string | undefined;
/** Copy of the Markdown chrome, from the caller's dictionary. */
export interface ItemMarkdownCopy {
    readonly copy: string;
    readonly copied: string;
    readonly code: string;
    readonly wrap: string;
    readonly unwrap: string;
    readonly footnotes: string;
}
/**
 * Build the labels `MarkdownText` requires.
 * @param copy - localized strings for code fences and footnotes.
 * @returns the complete Markdown chrome copy.
 */
export declare function itemMarkdownLabels(copy: ItemMarkdownCopy): MarkdownLabels;
/**
 * Scope link handling for every `ItemMarkdown` below.
 * @param props.openFile - opens a local link; without it local links stay text.
 * @param props.openExternalLink - opens an HTTP(S) link; without it the anchor keeps its native behavior.
 * @param props.children - the view.
 * @returns the scoped tree.
 */
export declare function ItemMarkdownScope(props: {
    readonly delegate?: Readonly<MarkdownDelegate>;
    readonly fileMentions?: MarkdownFileMentions;
    readonly openFile?: ((path: string, options?: {
        line?: number;
    }) => void) | undefined;
    readonly openExternalLink?: ((url: string) => void) | undefined;
    readonly children: ReactNode;
}): ReactElement;
/**
 * Hold items in the file viewer's document container.
 * @param props.children - the items.
 * @returns the container, with the padding and font family of the viewer's Markdown document.
 */
export declare function ItemDocument(props: {
    readonly children: ReactNode;
}): ReactElement;
/**
 * Render one piece of an item's Markdown as the file viewer renders a document.
 * @param props.text - Markdown source.
 * @param props.labels - Markdown chrome copy; keep its identity stable across renders.
 * @param props.headed - whether the piece starts with the item's heading.
 * @returns the rendered piece in a block whose margins are those its first and last block have inside a document.
 */
export declare function ItemMarkdown(props: {
    readonly text: string;
    readonly labels: MarkdownLabels;
    readonly headed?: boolean;
    readonly fileMentions?: MarkdownFileMentions;
    readonly omitHtml?: boolean;
}): ReactElement;
//# sourceMappingURL=ItemMarkdown.d.ts.map