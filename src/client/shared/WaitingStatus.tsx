/** The plain status line under an unanswered question while its thread is answering. */
import type { ReactElement } from 'react'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import css from './WaitingStatus.module.css'

/** Props of the answering line beneath an unanswered question. */
export interface WaitingStatusProps {
  readonly t: TranslateNS<'decisions'>
}

/**
 * Tell whether an unanswered entry should display the answering line.
 * @param answered - whether the entry already has an answer or a dispatched thread.
 * @param running - whether the owning thread is currently running.
 * @param threadArchived - whether the owning thread is archived.
 * @returns `true` while the owning live thread is running and the entry has no answer yet.
 */
export function shouldShowWaitingStatus(
  answered: boolean,
  running: boolean,
  threadArchived = false,
): boolean {
  return !answered && !threadArchived && running
}

/**
 * Render the plain gray answering line beneath an unanswered question.
 * @param props - translator.
 * @returns one gray line in normal body font.
 */
export function WaitingStatus({ t }: WaitingStatusProps): ReactElement {
  return (
    <div className={css.waitRow} role="status" data-waiting-status="active">
      {t('waiting.answering')}
    </div>
  )
}
