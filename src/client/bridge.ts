/**
 * The `decisionsBridge` service: what another plugin of the page, such as the Creator Micro pad, needs to read the
 * items, answer them and bring one into view without rendering the views itself.
 */
import type { Context } from '@deepseek-ai/cordis'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { DecisionItemId } from '../host/types.ts'
import type { AreaDeps, CatalogState, DecisionsActions, DecisionsViewId, ThreadBodiesState } from './contract.ts'

/** A text box of an item: the decision's own-answer box, or the follow-up box of a decision or question. */
export type ItemBox = 'answer' | 'follow-up'

/** How strongly the marked item is outlined. */
export type MarkEmphasis = 'active' | 'quiet'

/** What the bridge gives other plugins. */
export interface DecisionsBridge {
  readonly catalog: ObservableSnapshot<CatalogState>
  /** Full item bodies of one thread; subscribing fetches them. */
  bodies(sessionId: SessionId): ObservableSnapshot<ThreadBodiesState>
  readonly actions: Pick<DecisionsActions, 'answer' | 'cancelAnswer'>
  /**
   * Select a view of the open thread, then bring an item into view and focus one of its boxes.
   * @returns false when the view's tab or the item is not on the page.
   */
  show(view: DecisionsViewId, itemId?: DecisionItemId, box?: ItemBox): Promise<boolean>
  /** Scroll an item into view when its view is already shown; nothing otherwise. */
  reveal(itemId: DecisionItemId): void
  /**
   * Outline one item wherever it is shown, or none.
   * @param emphasis - `active` (default) while the other plugin is in use; `quiet` once it has gone idle.
   */
  mark(itemId: DecisionItemId | null, emphasis?: MarkEmphasis): void
}

const WAIT_MS = 1500

function waitFor<T>(find: () => T | null | undefined): Promise<T | null> {
  const found = find()
  if (found != null) return Promise.resolve(found)
  return new Promise((resolve) => {
    const started = performance.now()
    const poll = (): void => {
      const value = find()
      if (value != null) { resolve(value); return }
      if (performance.now() - started > WAIT_MS) { resolve(null); return }
      requestAnimationFrame(poll)
    }
    requestAnimationFrame(poll)
  })
}

const VIEW_ROOT: Readonly<Record<DecisionsViewId, string>> = {
  decisions: '[data-decisions-view]',
  qa: '[data-qa-view]',
  'on-the-go': '[data-on-the-go-view]',
}

function itemElement(itemId: DecisionItemId, root: ParentNode = document): HTMLElement | null {
  return [...root.querySelectorAll<HTMLElement>('article[data-item-id]')].find(element => element.getAttribute('data-item-id') === itemId) ?? null
}

const MARK = 'data-bridge-active'

/** Stretch the marked item's box sideways over any wide table that leaves the item's column. */
function fitMark(element: HTMLElement): void {
  const own = element.getBoundingClientRect()
  let left = own.left
  let right = own.right
  for (const wide of element.querySelectorAll<HTMLElement>('.md-table-wide')) {
    const rect = wide.getBoundingClientRect()
    if (rect.width === 0) continue
    left = Math.min(left, rect.left)
    right = Math.max(right, rect.right)
  }
  const markLeft = `${Math.round(left - own.left)}px`
  const markRight = `${Math.round(own.right - right)}px`
  if (element.style.getPropertyValue('--mark-left') !== markLeft) element.style.setProperty('--mark-left', markLeft)
  if (element.style.getPropertyValue('--mark-right') !== markRight) element.style.setProperty('--mark-right', markRight)
}

// The focus-ring variable is not defined everywhere these views render, and an undefined variable voids the whole
// declaration, so the brand colour stands behind it.
// Wide tables reach out of the item into the page gutters, and an outline on the item would cut through them, so the
// box is a pseudo-element stretched by `--mark-left`/`--mark-right` to the widest descendant.
const MARK_STYLE = `article[data-item-id] { scroll-margin-top: 16px; }
article[${MARK}] { position: relative; isolation: isolate; }
article[${MARK}]::after {
  content: "";
  position: absolute;
  inset: -4px calc(var(--mark-right, 0px) - 4px) -4px calc(var(--mark-left, 0px) - 4px);
  border: 2px solid var(--dsw-focus-ring-color, var(--dsw-alias-brand-primary, #3d6bff));
  border-radius: 6px;
  pointer-events: none;
}
article[${MARK}="quiet"]::after {
  z-index: -1;
  border-color: transparent;
  background: color-mix(in srgb, var(--dsw-focus-ring-color, var(--dsw-alias-brand-primary, #3d6bff)) 5%, transparent);
}`

/**
 * Create the bridge for one plugin lifetime.
 * @param ctx - the plugin context, for the view labels.
 * @param deps - the shared data sources and actions.
 * @returns the bridge and its disposer.
 */
export function createBridge(ctx: Context, deps: AreaDeps): { readonly bridge: DecisionsBridge; dispose(): void } {
  const t = ctx.locale.bind('decisions')
  const style = document.createElement('style')
  style.dataset.plugin = '@dsh-external/dsh-decisions/bridge'
  style.textContent = MARK_STYLE
  document.head.appendChild(style)
  let marked: DecisionItemId | null = null
  let emphasis: MarkEmphasis = 'active'
  // The views re-render their items, so the attribute is put back on whichever element carries the id now.
  const applyMark = (): void => {
    for (const element of document.querySelectorAll(`[${MARK}]`)) {
      if (element.getAttribute('data-item-id') !== marked) element.removeAttribute(MARK)
    }
    const element = marked === null ? null : itemElement(marked)
    if (element != null && element.getAttribute(MARK) !== emphasis) element.setAttribute(MARK, emphasis)
    if (element != null) fitMark(element)
  }
  const onResize = (): void => { if (marked !== null) applyMark() }
  window.addEventListener('resize', onResize)
  const observer = new MutationObserver(applyMark)
  observer.observe(document.body, { childList: true, subtree: true })
  const bridge: DecisionsBridge = {
    catalog: deps.catalog.state,
    bodies: sessionId => deps.bodies.of(sessionId),
    actions: { answer: deps.actions.answer, cancelAnswer: deps.actions.cancelAnswer },
    async show(view, itemId, box) {
      const label = t(view === 'decisions' ? 'view.decisions' : 'view.qa')
      // The conversation offers plugins no way to select a view, so press its tab.
      const tab = [...document.querySelectorAll<HTMLElement>('[data-conversation-tabs] [role="tab"]')]
        .find(element => element.textContent?.trim() === label)
      if (tab === undefined) return false
      if (tab.getAttribute('aria-selected') !== 'true') tab.click()
      const root = await waitFor(() => document.querySelector(VIEW_ROOT[view]))
      if (root === null || itemId === undefined) return root !== null
      const item = await waitFor(() => itemElement(itemId, root))
      if (item === null) return false
      item.scrollIntoView({ block: box === undefined ? 'start' : 'center', behavior: 'smooth' })
      if (box !== undefined) item.querySelector<HTMLTextAreaElement>(`[data-box="${box}"] textarea`)?.focus({ preventScroll: true })
      return true
    },
    reveal(itemId) {
      itemElement(itemId)?.scrollIntoView({ block: 'start', behavior: 'smooth' })
    },
    mark(itemId, next = 'active') {
      marked = itemId
      emphasis = next
      applyMark()
    },
  }
  return {
    bridge,
    dispose: () => {
      observer.disconnect()
      window.removeEventListener('resize', onResize)
      marked = null
      applyMark()
      style.remove()
    },
  }
}
