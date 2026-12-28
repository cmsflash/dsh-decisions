/** Focus targets shared by archiving and restoring an item. */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { DecisionItemId } from '../../host/types.ts'
import type { SessionId } from '@deepseek-ai/dsh-session/types'

/**
 * Focus the heading of one live item, making it programmatically focusable without adding a tab stop.
 * @param item - the item's article or global summary row.
 * @param options - prevent focus scrolling when the caller positions the row.
 * @returns whether a heading existed and received focus.
 */
export function focusItemHeading(item: HTMLElement, options?: FocusOptions): boolean {
  const heading = item.querySelector<HTMLElement>('h2, [data-qa-entry] strong, [aria-expanded], summary')
  if (heading === null) return false
  if (heading.tagName !== 'BUTTON' && heading.tagName !== 'SUMMARY' && heading.tagName !== 'A') heading.tabIndex = -1
  heading.focus(options)
  return document.activeElement === heading
}

/**
 * Focus a restored item only after its live row exists; archived rows deliberately use another attribute.
 * @param itemId - the restored record's stable id.
 * @returns whether a live heading received focus.
 */
export function focusRestoredHeading(itemId: DecisionItemId): boolean {
  const rows = [...document.querySelectorAll<HTMLElement>('[data-item-id], [data-page-item]')]
  const item = rows.find(row => (row.getAttribute('data-item-id') ?? row.getAttribute('data-page-item')) === itemId)
  return item === undefined ? false : focusItemHeading(item)
}

/**
 * Focus the heading of one live follow-up entry without adding a tab stop.
 * @param entry - the follow-up container.
 * @param options - prevent focus scrolling when the caller keeps the viewport in place.
 * @returns whether a question heading existed and received focus.
 */
export function focusEntryHeading(entry: HTMLElement, options?: FocusOptions): boolean {
  const heading = entry.querySelector<HTMLElement>('strong')
  if (heading === null) return false
  heading.tabIndex = -1
  heading.focus(options)
  return document.activeElement === heading
}

/**
 * Focus a restored follow-up once its live entry exists.
 * @param itemId - owning item id.
 * @param entryIndex - restored follow-up index.
 * @returns whether the live entry received focus.
 */
export function focusRestoredEntry(itemId: DecisionItemId, entryIndex: number): boolean {
  const key = `${itemId}:${entryIndex}`
  const entries = [...document.querySelectorAll<HTMLElement>('[data-follow-up-item]')]
  const entry = entries.find(candidate => candidate.getAttribute('data-follow-up-item') === key)
  return entry === undefined ? false : focusEntryHeading(entry)
}

/**
 * Track focus moves when archiving the last live follow-up or restoring an archived follow-up.
 * @param itemId - owning decision or Q&A family id.
 * @returns callbacks to focus the inline archived follow-ups disclosure or a restored follow-up.
 */
export function useFollowUpFocus(itemId: DecisionItemId): {
  readonly focusArchive: () => void
  readonly focusRestored: (entryIndex: number) => void
} {
  const [pendingArchive, setPendingArchive] = useState(false)
  const [restored, setRestored] = useState<number | undefined>()
  useEffect(() => {
    if (!pendingArchive) return
    const disclosures = [...document.querySelectorAll<HTMLElement>('[data-archive-followups]')]
    const disclosure = disclosures.find(candidate => candidate.getAttribute('data-archive-followups') === itemId)
    if (disclosure === undefined) return
    disclosure.focus()
    setPendingArchive(false)
  })
  useEffect(() => {
    if (restored !== undefined && focusRestoredEntry(itemId, restored)) setRestored(undefined)
  })
  const focusArchive = useCallback(() => { setPendingArchive(true) }, [])
  return { focusArchive, focusRestored: setRestored }
}

/**
 * Track one request to focus the archive disclosure after the last live row leaves.
 * @returns the root ref and callbacks for archived disclosure and restored-item focus.
 */
export function useArchiveFocus(defaultSessionId?: SessionId): {
  readonly root: (node: HTMLElement | null) => void
  readonly focusArchive: (sessionId?: SessionId) => void
  readonly focusRestored: (itemId: DecisionItemId) => void
} {
  const root = useRef<HTMLElement>(null)
  const [pending, setPending] = useState<SessionId | null | undefined>()
  useEffect(() => {
    if (pending === undefined) return
    const disclosures = [...(root.current?.querySelectorAll<HTMLElement>('[data-archive-disclosure]') ?? [])]
    const disclosure = disclosures.find(candidate => pending === null || candidate.getAttribute('data-archive-scope') === pending)
    if (disclosure === undefined) return
    disclosure.focus()
    setPending(undefined)
  })
  const focusArchive = useCallback((sessionId?: SessionId) => { setPending(sessionId ?? defaultSessionId ?? null) }, [defaultSessionId])
  const [restored, setRestored] = useState<DecisionItemId | undefined>()
  useEffect(() => {
    if (restored !== undefined && focusRestoredHeading(restored)) setRestored(undefined)
  })
  return { root: (node) => { root.current = node }, focusArchive, focusRestored: setRestored }
}
