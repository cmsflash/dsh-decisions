/** The Include Reports switch of a Manager's Decisions view. */
import type { ReactElement } from 'react'
import { Switch } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { ViewExtensionProps } from '../contract.ts'
import css from './page.module.css'

/**
 * Show the Include Reports switch only when this view's thread has nested Reports.
 * @param props - owning thread and the runtime its Decisions view supplies.
 * @returns the switch, an unavailable-composition sentence, or nothing outside a Manager's Decisions view.
 */
export function IncludeReports({ sessionId, view, runtime }: ViewExtensionProps): ReactElement | null {
  if (view !== 'decisions' || runtime === undefined) return null
  const parents = runtime.workspaces(state => state.sessionParents)
  const checked = runtime.includeReports(preferences => preferences[sessionId] === true)
  if (parents === undefined) return <div className={css.notice}>{runtime.t('page.reportsUnavailable')}</div>
  const nested = Object.values(parents).includes(sessionId)
  if (!nested) return null
  return (
    <label className={css.includeReports}>
      <span>{runtime.t('page.includeReports')}</span>
      <Switch checked={checked} onChange={runtime.setIncludeReports} label={runtime.t('page.includeReports')} />
    </label>
  )
}
