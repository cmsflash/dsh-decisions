/** The one-click archive control shown beside an open item's heading. */
import { useLayoutEffect, useRef, type ReactElement } from 'react'
import { holdTop } from './useHeldTop.ts'
import { IconArchiveOutlineRegular, IconLoadingOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { DecisionItemId } from '../../host/types.ts'
import { swallowClicks } from './swallowClicks.ts'
import { focusEntryHeading, focusItemHeading } from './archive-focus.ts'
import css from './ArchiveButton.module.css'

/** Props of one item's or follow-up's archive control. */
export interface ArchiveButtonProps {
  readonly itemId: DecisionItemId
  /** Zero archives the root answer, positive indices archive follow-ups. */
  readonly entryIndex?: number | undefined
  readonly label: string
  readonly t: TranslateNS<'decisions'>
  readonly pending: boolean
  readonly onArchive: () => Promise<boolean>
  readonly onEmpty: () => void
}

/** Resolve the list whose controls need the removal guard. @param element - the clicked control. @returns the containing view or page, or the element itself. */
export function archiveRootOf(element: HTMLElement): HTMLElement {
  return element.closest<HTMLElement>('[data-decisions-view], [data-qa-view], [data-decisions-page]')
    ?? element.closest<HTMLElement>('section[aria-label], article') ?? element
}

function nextControl(button: HTMLElement, root: HTMLElement, selector: string): HTMLElement | undefined {
  const controls = [...root.querySelectorAll<HTMLElement>(selector)]
  const current = controls.indexOf(button)
  if (current === -1) return undefined
  return [...controls.slice(current + 1), ...controls.slice(0, current)].find(control => control !== button)
}

/**
 * Render the shared archive glyph as an always-visible button, guarding the list against the row that moves under the pointer.
 * @param props - the item or follow-up identity, accessible label, pending state and callbacks.
 * @returns the control; success focuses the next peer or the archive disclosure when none remains.
 */
export function ArchiveButton(props: ArchiveButtonProps): ReactElement {
  const button = useRef<HTMLButtonElement>(null)
  const afterRemoval = useRef<() => void>(undefined)
  useLayoutEffect(() => () => {
    if (afterRemoval.current) queueMicrotask(afterRemoval.current)
  }, [])
  const isEntry = props.entryIndex !== undefined
  const click = async (): Promise<void> => {
    const control = button.current
    /* v8 ignore next 2 -- a committed component cannot receive a click after its button ref is detached */
    if (control === null) return
    const root = archiveRootOf(control)
    const scope = isEntry ? (control.closest<HTMLElement>('[data-follow-ups], [data-item-id], [data-page-item]') ?? root) : root
    const next = props.entryIndex === 0 ? scope : nextControl(control, scope, isEntry ? '[data-archive-entry-control]:not([data-answer-only])' : '[data-archive-control]')
    const advance = !isEntry && root.hasAttribute('data-qa-view') && next !== undefined
      && (control.compareDocumentPosition(next) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
    const { left, right, top, bottom } = control.getBoundingClientRect()
    if (!await props.onArchive()) return
    swallowClicks(root, { left, right, top, bottom })
    if (next === undefined) {
      props.onEmpty()
      return
    }
    if (advance) {
      const align = (): void => {
        if (!next.isConnected) return
        focusItemHeading(next.closest<HTMLElement>('[data-item-id]') ?? next, { preventScroll: true })
        holdTop(next, top)
      }
      // The live update can remove the row before the archive request resolves, or React can commit it afterward.
      if (control.isConnected) afterRemoval.current = align
      else align()
    } else if (isEntry) {
      focusEntryHeading(next.closest<HTMLElement>('[data-follow-up], [data-qa-entry]') ?? next)
    } else {
      focusItemHeading(next.closest<HTMLElement>('[data-item-id], [data-page-item]') ?? next)
    }
  }
  return (
    <button ref={button} type="button" className={css.control}
      data-archive-control={isEntry ? undefined : props.itemId}
      data-archive-entry-control={isEntry ? `${props.itemId}:${props.entryIndex}` : undefined}
      data-answer-only={props.entryIndex === 0 ? '' : undefined}
      title={props.t('archive.action', { label: props.label })}
      aria-label={props.t('archive.action', { label: props.label })} aria-busy={props.pending} disabled={props.pending}
      onClick={(event) => { event.preventDefault(); event.stopPropagation(); void click() }}>
      {props.pending
        ? <IconLoadingOutlineRegular className={css.spinner} />
        : <IconArchiveOutlineRegular />}
    </button>
  )
}
