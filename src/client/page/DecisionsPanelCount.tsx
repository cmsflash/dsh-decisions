/** Trailing open-decision count for the global Decisions sidebar entry. */
import { useMemo, type ReactNode } from 'react'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type { CatalogState } from '../contract.ts'
import { waitingOnUserCount } from './model.ts'
import css from './page.module.css'

/** Injected catalog source for the sidebar count. */
export interface DecisionsPanelCountInjected {
  readonly hooks: { readonly catalog: ObservableSnapshot<CatalogState> }
}

/** Full props of the sidebar decision count. */
export type DecisionsPanelCountProps = PropsRuntime<'sidebar.panellist.trailing'> & InjectFace<DecisionsPanelCountInjected> & PropsLocale<'decisions'>

/** Largest count spelled out in the row; larger counts show as this number followed by `+`. */
const MAX_SHOWN = 99

/**
 * Render the number of non-archived decisions waiting on the user, or nothing at zero.
 * The visible number is decorative; the hidden sentence describes the row's button.
 * @param props - the catalog and workspace hooks, row width state, and localized copy.
 * @returns the count, or null.
 */
export function DecisionsPanelCount({ useCatalog, useWorkspaces, wide, t }: DecisionsPanelCountProps): ReactNode {
  const catalog = useCatalog(state => state)
  const archivedIds = useWorkspaces(state => state.archivedSessionIds)
  const count = useMemo(() => waitingOnUserCount(catalog, new Set(archivedIds)), [catalog, archivedIds])
  if (count === 0) return null
  return (
    <span className={css.navCount} data-decisions-nav-count="" data-wide={wide ? '' : undefined}>
      <span aria-hidden="true">{count > MAX_SHOWN ? `${MAX_SHOWN}+` : count}</span>
      <span className={css.visuallyHidden}>{t('page.navCountAria', { count })}</span>
    </span>
  )
}
