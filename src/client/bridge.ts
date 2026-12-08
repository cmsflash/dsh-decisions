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
  /** Outline one item wherever it is shown, or none. */
  mark(itemId: DecisionItemId | null): void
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

const VIEW_ROOT: Readonly<Record<DecisionsViewId, string>> = { decisions: '[data-decisions-view]', qa: '[data-qa-view]' }

function itemElement(itemId: DecisionItemId, root: ParentNode = document): HTMLElement | null {
  return [...root.querySelectorAll<HTMLElement>('article[data-item-id]')].find(element => element.getAttribute('data-item-id') === itemId) ?? null
}

const MARK = 'data-bridge-active'

// The focus-ring variable is not defined everywhere these views render, and an undefined variable voids the whole
// declaration, so the brand colour stands behind it.
const MARK_STYLE = `article[data-item-id] { scroll-margin-top: 16px; }
article[${MARK}] {
  outline: 2px solid var(--dsw-focus-ring-color, var(--dsw-alias-brand-primary, #3d6bff));
  outline-offset: 4px;
  border-radius: 6px;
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
  // The views re-render their items, so the attribute is put back on whichever element carries the id now.
  const applyMark = (): void => {
    for (const element of document.querySelectorAll(`[${MARK}]`)) {
      if (element.getAttribute('data-item-id') !== marked) element.removeAttribute(MARK)
    }
    if (marked !== null) itemElement(marked)?.setAttribute(MARK, '')
  }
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
    mark(itemId) {
      marked = itemId
      applyMark()
    },
  }
  return {
    bridge,
    dispose: () => {
      observer.disconnect()
      marked = null
      applyMark()
      style.remove()
    },
  }
}
