/** Markdown of an item, rendered with the component and container styles of the file viewer. */
import type { ReactElement, ReactNode } from 'react'
import { MarkdownDelegateProvider, MarkdownText, type MarkdownLabels } from '@deepseek-ai/dsh-client-ui-primitives/client'
import styles from './ItemMarkdown.module.css'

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
  readonly openFile?: ((path: string, options?: { line?: number }) => void) | undefined
  readonly openExternalLink?: ((url: string) => void) | undefined
  readonly children: ReactNode
}): ReactElement {
  return (
    <MarkdownDelegateProvider openFile={props.openFile} openExternalLink={props.openExternalLink}>
      {props.children}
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
export function ItemMarkdown(props: { readonly text: string; readonly labels: MarkdownLabels; readonly headed?: boolean }): ReactElement {
  return (
    <div className={props.headed === true ? `${styles.piece} ${styles.headed}` : styles.piece}>
      <MarkdownText text={props.text} labels={props.labels} />
    </div>
  )
}
