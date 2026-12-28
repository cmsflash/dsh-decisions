/** One decision: the full item while it is open, one line while its answer can be retracted, then nothing. */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactElement, type ReactNode } from 'react'
import type { MarkdownLabels } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import { decisionMarkdown, joined } from '../../host/markdown.ts'
import type { DecisionRecord } from '../../host/types.ts'
import type { DecisionsActions } from '../contract.ts'
import { ItemMarkdown } from '../shared/ItemMarkdown.tsx'
import { usePersistedDraft } from '../shared/drafts.ts'
import { swallowClicks } from '../shared/swallowClicks.ts'
import { useHeldTop } from '../shared/useHeldTop.ts'
import { ArchiveButton } from '../shared/ArchiveButton.tsx'
import { ReadAloudButton, useReadAloudSupport } from '../shared/read-aloud.tsx'
import { archiveFailureMessage } from '../shared/archive-failure.ts'
import { decisionWords } from '../shared/words.ts'
import { AnswerMarker } from './AnswerMarker.tsx'
import css from './decisions.module.css'
import { FollowUps } from './FollowUps.tsx'
import { ImageStrip } from '../shared/images.tsx'
import { itemOperations } from './item-actions.ts'
import { markerOf } from './marker-state.ts'
import { OptionList } from './OptionList.tsx'
import type { ItemNotice, ItemUi } from './view-store.ts'
import type { CollapseTrigger } from '../page/collapse-motion.ts'

const NOTICE_KEY = {
  stale: 'decisions.notice.stale',
  archived: 'decisions.notice.archived',
  failed: 'decisions.notice.failed',
} as const satisfies Record<Exclude<ItemNotice, 'archive-failed'>, string>

/** Callbacks an owning global row passes so it can scroll back to the collapsed marker after an answer. */
export interface CollapseReveal {
  readonly start: (element: HTMLElement, trigger: CollapseTrigger) => void
  readonly cancel: () => void
  readonly shown: (element: HTMLElement) => void
  readonly reopened: () => void
  readonly settled: () => void
}

/** Props of one decision. The item reads nothing else from where it is mounted. */
export interface DecisionItemProps {
  readonly item: DecisionRecord
  /** The item's label, for example `D8`. */
  readonly label: string
  readonly t: TranslateNS<'decisions'>
  readonly labels: MarkdownLabels
  /** The surface the item is on; sent with every answer and follow-up. */
  readonly from: 'view' | 'page'
  /** The item's view state. */
  readonly ui: ItemUi
  /** Change the item's view state. */
  readonly onUi: (patch: Partial<ItemUi>) => void
  /** The requests of the `decisions` Remote. */
  readonly requests: DecisionsActions
  /** Focus the Archived disclosure when this was the view's last open item. */
  readonly onEmptyArchive: () => void
  /** Remove an owning global summary row when the archive request succeeds. */
  readonly onRemoved?: (() => void) | undefined
  /** Coordinate jumping back to a collapsed global row once the user's answer shrinks it. */
  readonly collapseReveal?: CollapseReveal | undefined
  readonly threadArchived?: boolean
  readonly threadRunning?: boolean
}

/**
 * Render one decision and send what the user does to it.
 * @param props - the decision, its label, the copy, its view state and the requests.
 * @returns the item as the file writes it, with its options as buttons and its two boxes; or, once answered, the one
 * line that retracts the answer on a click and brings the item back as it was; or nothing once the answer can no
 * longer be retracted.
 */
export function DecisionItem(props: DecisionItemProps): ReactElement | null {
  const { item, label, t, ui, labels, collapseReveal } = props
  const [optionDraft, setOptionDraft] = usePersistedDraft(`decision.option.${item.id}`)
  const [followDraft, setFollowDraft] = usePersistedDraft(`decision.followUp.${item.id}`)
  const [archived, setArchived] = useState(false)
  const marker = markerOf(item)
  const words = useMemo(() => decisionWords(t), [t])
  const markdown = decisionMarkdown(item, label, words)
  const operations = itemOperations(item, { actions: props.requests, from: props.from, onUi: props.onUi, t })
  const busy = ui.pending !== null
  const place = marker.kind === 'open' ? 'open' : 'marker'
  const article = useRef<HTMLElement>(null)
  const shownPlace = useRef(place)
  useHeldTop(article, props.from === 'view' ? place : 'page')
  useLayoutEffect(() => {
    if (marker.kind === 'answered') collapseReveal?.shown(article.current as HTMLElement)
    else if (marker.kind === 'settled') collapseReveal?.settled()
    else collapseReveal?.reopened()
  }, [marker.kind, collapseReveal])
  const acted = useRef(false)
  useEffect(() => {
    const swapped = shownPlace.current !== place
    shownPlace.current = place
    if (busy) {
      acted.current = true
      return
    }
    // The control the user acted on is gone with the swap; without this, keyboard focus falls to the page.
    const refocus = swapped && acted.current
    acted.current = false
    const shown = article.current as HTMLElement
    const focused = document.activeElement
    if (!refocus || (focused !== document.body && !shown.contains(focused))) return
    shown.querySelector<HTMLElement>('button, [data-option]')?.focus()
  }, [place, busy])
  const cancelSwallow = useRef<() => void>(() => {})
  useEffect(() => () => { cancelSwallow.current() }, [])
  const notice = ui.notice !== null && <div className={css.notice} role="alert">{ui.notice === 'archive-failed' ? archiveFailureMessage(t, ui.noticeText, ui.noticeLabel ?? label, 'archive') : ui.noticeText ?? t(NOTICE_KEY[ui.notice])}</div>
  const archivable = props.requests.archiveSupported && props.threadArchived !== true
  const readAloud = useReadAloudSupport()
  const stopSpeech = (): void => {
    readAloud?.stopItem(item.sessionId, item.id, item.followUps.map(entry => entry.index))
  }
  const archivingIndex = ui.pending?.startsWith('archiveFollowUp:') ? Number(ui.pending.slice('archiveFollowUp:'.length)) : undefined
  const shell = (state: string, children: ReactNode): ReactElement => (
    <article ref={article} className={css.item} data-decision={label} data-item-id={item.id} data-state={state}
      data-archivable={props.requests.archiveSupported && props.threadArchived !== true && state === 'open' ? '' : undefined}>{children}{notice}</article>
  )
  if (archived || marker.kind === 'settled') return null
  if (marker.kind === 'answered') {
    return shell('answered', (
      <>
        <AnswerMarker answer={marker.answer} label={label} t={t} busy={busy} separateParts={collapseReveal !== undefined}
          onRetract={(answer) => { void operations.retract(answer.id) }} />
        <ImageStrip sessionId={item.sessionId} images={marker.answer.images} />
      </>
    ))
  }
  const sent = (): void => {
    cancelSwallow.current()
    cancelSwallow.current = swallowClicks(article.current as HTMLElement)
  }
  return shell('open', (
    <>
      <div className={css.itemControls} data-item-controls="">
        <ReadAloudButton sessionId={item.sessionId} itemId={item.id} label={label} />
        {props.requests.archiveSupported && props.threadArchived !== true && (
          <ArchiveButton itemId={item.id} label={label} t={t} pending={ui.pending === 'archive'}
            onArchive={async () => {
              const archived = await operations.archive()
              if (archived) {
                stopSpeech()
                setArchived(true)
                props.onRemoved?.()
              }
              return archived
            }} onEmpty={props.onEmptyArchive} />
        )}
      </div>
      <ItemMarkdown text={joined([
        markdown.heading,
        markdown.comment,
        markdown.context,
        collapseReveal === undefined ? `**${words.options}**` : undefined,
      ])} labels={labels} headed />
      {collapseReveal !== undefined && (
        <p className={css.optionsHeading}>
          <span className={css.optionsLabel} data-options-label="">{label}</span>
          {' '}
          <strong>{words.options}</strong>
        </p>
      )}
      <OptionList item={item} t={t} labels={labels} pending={ui.pending} draft={optionDraft} onDraft={setOptionDraft}
        imagesKey={`decision.option.${item.id}.images`}
        onOption={(letter) => {
          sent()
          stopSpeech()
          collapseReveal?.start(article.current as HTMLElement, { kind: 'option', letter })
          void operations.answerOption(letter).then((recorded) => { if (!recorded) collapseReveal?.cancel() })
        }}
        onText={async (text, images) => {
          sent()
          stopSpeech()
          collapseReveal?.start(article.current as HTMLElement, { kind: 'text' })
          const recorded = await operations.answerText(text, images)
          if (recorded) setOptionDraft('')
          else collapseReveal?.cancel()
          return recorded
        }} />
      {markdown.drafts !== undefined && <ItemMarkdown text={markdown.drafts} labels={labels} />}
      <FollowUps item={item} label={label} markdown={markdown} t={t} labels={labels} draft={followDraft} onDraft={setFollowDraft}
        imagesKey={`decision.followUp.${item.id}.images`} busy={busy} sending={ui.pending === 'followUp'}
        threadRunning={props.threadRunning} threadArchived={props.threadArchived}
        onAsk={async (text, images) => {
          const recorded = await operations.followUp(text, images)
          if (recorded) setFollowDraft('')
          return recorded
        }}
        archive={archivable ? {
          pendingIndex: archivingIndex,
          onArchive: async (entryIndex, entryLabel) => {
            const archived = await operations.archiveFollowUp(entryIndex, entryLabel)
            if (archived) readAloud?.stopEntry(item.sessionId, item.id, entryIndex)
            return archived
          },
          onRestore: operations.restoreFollowUp,
        } : undefined} />
      <ItemMarkdown text={markdown.recommendation} labels={labels} />
    </>
  ))
}
