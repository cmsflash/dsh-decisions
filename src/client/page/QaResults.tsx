/** Searchable Q&A bodies loaded twenty threads at a time on the global page. */
import { useMemo, useState, type ReactElement } from 'react'
import { IconSearchOutlineRegular, Input } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { QaFamilyRecord } from '../../host/types.ts'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { familyMarkdown, joined } from '../../host/markdown.ts'
import { ItemDocument, ItemMarkdown, ItemMarkdownScope, presentedEntryAnswer } from '../shared/ItemMarkdown.tsx'
import { answeredEntries, qaWords } from '../shared/words.ts'
import css from './page.module.css'
import { qaMatches } from './model.ts'
import { EMPTY_THREAD_BODIES, pageMarkdownLabels, type PageItemFace } from './shared.ts'

const BATCH_SIZE = 20

function QaFamilyResult({ item, label, t }: { readonly item: QaFamilyRecord; readonly label: string; readonly t: PageItemFace['t'] }): ReactElement {
  const labels = useMemo(() => pageMarkdownLabels(t), [t])
  const words = useMemo(() => qaWords(t), [t])
  const answered = answeredEntries(item.entries)
  return (
    <details className={css.qaFamily}>
      <summary>{`${label}. ${item.entries[0]?.question ?? item.about ?? label}`}</summary>
      <ItemDocument>
        {familyMarkdown(item, label, words).map(entry => (
          <section key={entry.index} data-qa-entry={entry.index}>
            <ItemMarkdown text={joined([entry.question,
              answered.has(entry.index) ? presentedEntryAnswer(entry, item.entries.find(source => source.index === entry.index)!) : undefined])} labels={labels} />
          </section>
        ))}
      </ItemDocument>
    </details>
  )
}

function QaThread({ sessionId, title, query, face }: {
  readonly sessionId: SessionId
  readonly title: string
  readonly query: string
  readonly face: PageItemFace
}): ReactElement | null {
  const bodies = face.bodies(sessionId, state => state ?? EMPTY_THREAD_BODIES)
  if (bodies.view === undefined) {
    return bodies.status === 'error'
      ? <div className={css.notice} role="alert">{face.t('page.loadError')} <button type="button" className={css.button} onClick={() => { face.refresh(sessionId) }}>{face.t('page.retry')}</button></div>
      : <div className={css.qaLoading} role="status">{face.t('page.qaThreadLoading', { thread: title })}</div>
  }
  const letter = bodies.view.thread?.letters.qa ?? 'Q'
  const families = bodies.view.items.filter((item): item is QaFamilyRecord => item.kind === 'qa' && item.state === 'live' && qaMatches(item, query))
  if (families.length === 0) return null
  const openFile = face.openFile === undefined ? undefined : (path: string, options?: { line?: number }): void => {
    face.openFile?.(sessionId, path, options)
  }
  return (
    <ItemMarkdownScope openFile={openFile} openExternalLink={face.openExternalLink}>
      <section className={css.threadGroup}>
        <h3 className={css.threadTitle}>{title}</h3>
        {families.map(item => (
          <div key={item.id}>
            <QaFamilyResult item={item} label={`${letter}${item.number}`} t={face.t} />
            <button type="button" className={css.openThread} onClick={() => { face.openItem(sessionId) }}>{face.t('page.openThread')}</button>
          </div>
        ))}
      </section>
    </ItemMarkdownScope>
  )
}

/** Q&A browser props. */
export interface QaResultsProps {
  readonly sessionIds: readonly SessionId[]
  readonly titleOf: (sessionId: SessionId) => string
  readonly face: PageItemFace
}

/**
 * Render every live Q&A family matching a text query, fetching bodies in batches of twenty threads.
 * @param props - live threads, their titles and the shared item face.
 * @returns the search controls, families and loading/error states.
 */
export function QaResults({ sessionIds, titleOf, face }: QaResultsProps): ReactElement {
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(BATCH_SIZE)
  const shown = sessionIds.slice(0, limit)
  return (
    <div>
      <div className={css.searchField}>
        <Input type="search" icon={<IconSearchOutlineRegular />} aria-label={face.t('page.qaSearchLabel')}
          placeholder={face.t('page.qaSearchPlaceholder')} value={query} onChange={(event) => { setQuery(event.target.value) }} />
      </div>
      {sessionIds.length === 0 && <div className={css.empty} role="status">{face.t('page.qaEmpty')}</div>}
      {shown.length > 0 && <div className={css.loadingNote} role="status">{face.t('page.qaLoadingCount', { count: shown.length })}</div>}
      {shown.map(sessionId => <QaThread key={sessionId} sessionId={sessionId} title={titleOf(sessionId)} query={query} face={face} />)}
      {shown.length < sessionIds.length && (
        <button type="button" className={css.button} onClick={() => { setLimit(current => current + BATCH_SIZE) }}>
          {face.t('page.qaLoadMore', { count: Math.min(BATCH_SIZE, sessionIds.length - shown.length) })}
        </button>
      )}
    </div>
  )
}
