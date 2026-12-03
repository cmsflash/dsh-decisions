/** Markdown of an item, rendered with the component and container styles of the file viewer. */
import { createContext, useContext, useMemo } from 'react'
import type { ReactElement, ReactNode } from 'react'
import { MarkdownDelegateProvider, MarkdownText, useMarkdownDelegate } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { MarkdownDelegate, MarkdownFileMentions, MarkdownLabels, MarkdownPathImages } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { fileMediaUrl } from '@deepseek-ai/dsh-util-workspace-path'
import { withoutHeadings } from '../../host/markdown.ts'
import type { EntryMarkdown } from '../../host/markdown.ts'
import type { QaEntry } from '../../host/types.ts'
import styles from './ItemMarkdown.module.css'

const FileMentionsContext = createContext<MarkdownFileMentions | undefined>(undefined)
const FENCE = /^\s*(?:`{3}|~{3})/u

/**
 * Keep short labels inline, while giving a field that starts with a fence room to open its block.
 * @param label - the field's Markdown label, normally bold.
 * @param content - field content with title hierarchies already stripped.
 * @returns content on the same line, or below a blank line before a leading fence.
 */
export function labelledMarkdown(label: string, content: string): string {
  return `${label}${FENCE.test(content) ? '\n\n' : ' '}${content}`
}

/**
 * Preserve dispatched answers, while placing a fence below its existing answer label.
 * @param entry - a rendered entry carrying its question and answer label.
 * @param source - the stored entry, whose answer may still be pending.
 * @returns the presented response, preserving its pending or dispatched label.
 */
export function presentedEntryAnswer(entry: Pick<EntryMarkdown, 'answer'>, source: Pick<QaEntry, 'answer'>): string {
  if (source.answer === undefined) return entry.answer
  const label = /^\*\*[^*]+\*\*/u.exec(entry.answer)![0]
  return labelledMarkdown(label, withoutHeadings(source.answer))
}

/** Copy chat's local image decoding; unsupported or malformed paths leave the image text. */
export function localPathMediaUrl(base: string, value: string): string | undefined {
  let path: string
  try { path = decodeURIComponent(value.split(/[?#]/u)[0]!) }
  catch { return undefined }
  return fileMediaUrl(base, path)
}

/** Copy of the Markdown chrome, from the caller's dictionary. */
export interface ItemMarkdownCopy {
  readonly copy: string
  readonly copied: string
  readonly code: string
  readonly wrap: string
  readonly unwrap: string
  readonly footnotes: string
}

/**
 * Build the labels `MarkdownText` requires.
 * @param copy - localized strings for code fences and footnotes.
 * @returns the complete Markdown chrome copy.
 */
export function itemMarkdownLabels(copy: ItemMarkdownCopy): MarkdownLabels {
  return {
    code: {
      copyLabel: copy.copy, copiedLabel: copy.copied,
      toolbarLabels: { codeLabel: copy.code, wrapLabel: copy.wrap, unwrapLabel: copy.unwrap },
    },
    footnotes: copy.footnotes,
  }
}

/**
 * Scope link handling for every `ItemMarkdown` below.
 * @param props.openFile - opens a local link; without it local links stay text.
 * @param props.openExternalLink - opens an HTTP(S) link; without it the anchor keeps its native behavior.
 * @param props.children - the view.
 * @returns the scoped tree.
 */
export function ItemMarkdownScope(props: {
  readonly delegate?: Readonly<MarkdownDelegate>
  readonly fileMentions?: MarkdownFileMentions
  readonly openFile?: ((path: string, options?: { line?: number }) => void) | undefined
  readonly openExternalLink?: ((url: string) => void) | undefined
  readonly children: ReactNode
}): ReactElement {
  const outer = useMarkdownDelegate()
  return (
    <MarkdownDelegateProvider {...outer} {...props.delegate}
      openFile={props.openFile ?? props.delegate?.openFile ?? outer.openFile}
      openExternalLink={props.openExternalLink ?? props.delegate?.openExternalLink ?? outer.openExternalLink}
    >
      <FileMentionsContext.Provider value={props.fileMentions}>{props.children}</FileMentionsContext.Provider>
    </MarkdownDelegateProvider>
  )
}

/**
 * Hold items in the file viewer's document container.
 * @param props.children - the items.
 * @returns the container, with the padding and font family of the viewer's Markdown document.
 */
export function ItemDocument(props: { readonly children: ReactNode }): ReactElement {
  return <div className={styles.document} data-item-document="">{props.children}</div>
}

/**
 * Render one piece of an item's Markdown as the file viewer renders a document.
 * @param props.text - Markdown source.
 * @param props.labels - Markdown chrome copy; keep its identity stable across renders.
 * @param props.headed - whether the piece starts with the item's heading.
 * @returns the rendered piece in a block whose margins are those its first and last block have inside a document.
 */
export function ItemMarkdown(props: {
  readonly text: string
  readonly labels: MarkdownLabels
  readonly headed?: boolean
  readonly fileMentions?: MarkdownFileMentions
  readonly omitHtml?: boolean
}): ReactElement {
  const pathImages = useMemo<MarkdownPathImages>(() => ({ resolve: value => localPathMediaUrl(document.baseURI, value) }), [])
  const mentioned = useContext(FileMentionsContext)
  return (
    <div className={props.headed === true ? `${styles.piece} ${styles.headed}` : styles.piece}>
      <MarkdownText text={props.text} labels={props.labels} pathImages={pathImages} fileMentions={props.fileMentions ?? mentioned}
        {...(props.omitHtml === undefined ? {} : { omitHtml: props.omitHtml })} />
    </div>
  )
}
