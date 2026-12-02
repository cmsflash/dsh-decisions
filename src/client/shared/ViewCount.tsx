/** A view's live item count in the ordinary Markdown body paragraph style. */
import type { ReactElement, ReactNode } from 'react'
import styles from './ItemMarkdown.module.css'

/**
 * Render a count as plain text, with the margins of a middle Markdown block.
 * @param props.kind - which view owns the count.
 * @param props.children - localized label and number.
 * @returns a non-interactive body paragraph, or no special container styling of its own.
 */
export function ViewCount({ kind, children }: { readonly kind: 'decisions' | 'qa'; readonly children: ReactNode }): ReactElement {
  return <p className={`${styles.piece} ${styles.count}`} data-view-count={kind}>{children}</p>
}
