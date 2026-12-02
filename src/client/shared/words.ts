/** The localized words the views write an item's Markdown with. */
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { QaEntry } from '../../host/types.ts'
import { formatCommentDate, formatTime } from '../decisions/format.ts'
import { verbatim, type ItemWords } from '../../host/markdown.ts'
import { linkableUrl } from './safeUrl.ts'

function fieldWords(t: TranslateNS<'decisions'>): Pick<ItemWords,
  'comment' | 'context' | 'options' | 'draftReply' | 'followUps' | 'recommendation' | 'origin' | 'time' | 'commentDate' | 'commentUrl'> {
  return {
    comment: t('decisions.comment'), context: t('decisions.context'), options: t('decisions.options'),
    draftReply: t('decisions.draftReply'), followUps: t('decisions.followUps'), recommendation: t('decisions.recommendation'),
    origin: origin => t('decisions.origin', { thread: verbatim(origin.thread), label: origin.label }),
    time: instant => formatTime(instant),
    commentDate: date => formatCommentDate(date),
    commentUrl: url => linkableUrl(url) === undefined ? undefined : new URL(url).href,
  }
}

/**
 * Build the words of a decision's Markdown.
 * @param t - the `decisions` namespace translator.
 * @returns the words. An unanswered follow-up has no answer line: see {@link answeredEntries}.
 */
export function decisionWords(t: TranslateNS<'decisions'>): ItemWords {
  return {
    ...fieldWords(t),
    question: (_label, time) => t('decisions.followUp.question', { time }),
    answer: t('decisions.followUp.answer'),
    pending: '',
    dispatched: thread => t('decisions.dispatched', { thread: verbatim(thread) }),
  }
}

/**
 * Build the words of a Q&A family's Markdown.
 * @param t - the `decisions` namespace translator.
 * @returns the words. An unanswered question has no answer line: see {@link answeredEntries}.
 */
export function qaWords(t: TranslateNS<'decisions'>): ItemWords {
  return {
    ...fieldWords(t),
    question: (label, time) => t('qa.question', { label: label as string, time }),
    answer: t('qa.answer'),
    pending: '',
    dispatched: thread => t('qa.dispatched', { thread: verbatim(thread) }),
  }
}

/**
 * Find the questions that have an answer line.
 * @param entries - the questions of a decision or a family.
 * @returns the indexes of those the thread answered or dispatched. The old files wrote no `A.` line before that, so a
 * view draws none.
 */
export function answeredEntries(entries: readonly QaEntry[]): ReadonlySet<number> {
  return new Set(entries.filter(entry => entry.answer !== undefined || entry.dispatchedTo !== undefined).map(entry => entry.index))
}
