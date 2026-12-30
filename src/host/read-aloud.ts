/** Spoken text resolution and optional Host registration with `@dsh-external/dsh-read-aloud`. */
import type { Context } from '@deepseek-ai/cordis'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { draftReplies, withoutHeadings } from './markdown.ts'
import type { DecisionStore, StoreChange } from './store.ts'
import type { DecisionItemId, DecisionRecord, ItemRecord, QaEntry, QaFamilyRecord } from './types.ts'

/** Source name registered on `ctx.readAloud`. */
export const READ_ALOUD_SOURCE = 'decisions'

/** One labelled spoken section of a decision reading. */
export interface SpokenPart {
  readonly text: string
  readonly label?: string
}

/** Spoken content returned to `ReadAloudService.sourceAudio`. */
export interface SpokenContent {
  readonly text: string
  readonly kind: 'markdown'
  readonly parts?: readonly SpokenPart[]
}

/** Structural subset of `@dsh-external/dsh-read-aloud`'s `ReadAloudService`. */
export interface ReadAloudHostService {
  registerSource?: (
    name: string,
    resolver: (request: { readonly sessionId: SessionId; readonly key: string }, signal: AbortSignal) => Promise<SpokenContent | undefined>,
  ) => () => void
  pregenerateSource?: (
    request: { readonly sessionId: SessionId; readonly source: string; readonly key: string },
  ) => void
}

const KEY_PATTERN = /^([^:]+):(core|entry:(\d+)|option:([A-Z]))$/u
const DEFAULT_LETTERS = { decision: 'D', qa: 'Q' } as const

function spokenOptionsList(letters: readonly string[]): string {
  const named = letters.map(letter => `Option ${letter}`)
  return named.length === 1 ? named[0]! : `${named.slice(0, -1).join(', ')} and ${named.at(-1)!}`
}

function optionSpeech(option: DecisionRecord['options'][number]): string {
  return `Option ${option.letter}. ${withoutHeadings(option.text)}`
}

function decisionCoreSpeech(item: DecisionRecord, label: string): string {
  const parts: string[] = [`${label}. ${item.title}`]
  if (item.comment !== undefined) {
    parts.push(`Comment by ${item.comment.author}.\n\n${withoutHeadings(item.comment.text)}`)
  }
  parts.push(`Context.\n\n${withoutHeadings(item.context)}`)
  parts.push(`Options.\n${item.options.map(option => `- Option ${option.letter}. ${withoutHeadings(option.text)}`).join('\n')}`)
  const replies = draftReplies(item)
  if (replies.length === 1) {
    const reply = replies[0]!
    parts.push(`Draft reply for ${spokenOptionsList(reply.letters)}.\n\n${withoutHeadings(reply.text)}`)
  } else if (replies.length > 1) {
    parts.push(`Draft replies.\n${replies.map(reply => `- For ${spokenOptionsList(reply.letters)}. ${withoutHeadings(reply.text)}`).join('\n')}`)
  }
  parts.push(`Recommendation. Option ${item.recommendation.option}. ${withoutHeadings(item.recommendation.reason)}`)
  return parts.join('\n\n')
}

function decisionCoreParts(item: DecisionRecord, label: string): readonly SpokenPart[] {
  const intro: string[] = [`${label}. ${item.title}`]
  if (item.comment !== undefined) {
    intro.push(`Comment by ${item.comment.author}.\n\n${withoutHeadings(item.comment.text)}`)
  }
  intro.push(`Context.\n\n${withoutHeadings(item.context)}`)
  intro.push('Options.')
  const parts: SpokenPart[] = [{ label: 'intro', text: intro.join('\n\n') }]
  for (const option of item.options) {
    parts.push({ label: `option:${option.letter}`, text: optionSpeech(option) })
  }
  const tail: string[] = []
  const replies = draftReplies(item)
  if (replies.length === 1) {
    const reply = replies[0]!
    tail.push(`Draft reply for ${spokenOptionsList(reply.letters)}.\n\n${withoutHeadings(reply.text)}`)
  } else if (replies.length > 1) {
    tail.push(`Draft replies.\n${replies.map(reply => `- For ${spokenOptionsList(reply.letters)}. ${withoutHeadings(reply.text)}`).join('\n')}`)
  }
  tail.push(`Recommendation. Option ${item.recommendation.option}. ${withoutHeadings(item.recommendation.reason)}`)
  parts.push({ label: 'recommendation', text: tail.join('\n\n') })
  return parts
}

function entrySpeech(entry: QaEntry | undefined, heading: string): SpokenContent | undefined {
  if (entry === undefined || entry.dropped !== undefined || entry.answer === undefined) return undefined
  return {
    kind: 'markdown',
    text: `${heading} ${entry.question}\n\nAnswer.\n\n${withoutHeadings(entry.answer)}`,
  }
}

function qaEntrySpeech(item: QaFamilyRecord, letter: string, index: number): SpokenContent | undefined {
  const entry = item.entries.find(candidate => candidate.index === index)
  const label = index === 0 ? `${letter}${item.number}` : `${letter}${item.number}.${index}`
  return entrySpeech(entry, `${label}.`)
}

/**
 * Resolve spoken Markdown for one decision core or one answered follow-up / Q&A entry.
 * @param store - the Host decision store.
 * @param request - owning session id and encoded target key (`<itemId>:core` or `<itemId>:entry:<n>`).
 * @returns Markdown prose for `dsh-read-aloud` to clean and synthesize, or `undefined` when missing/unanswered.
 */
export function resolveDecisionSpeech(
  store: Pick<DecisionStore, 'item' | 'archivedItem' | 'thread'>,
  request: { readonly sessionId: SessionId; readonly key: string },
): SpokenContent | undefined {
  const match = KEY_PATTERN.exec(request.key)
  if (match === null) return undefined
  const itemId = match[1] as DecisionItemId
  const item = store.item(itemId) ?? store.archivedItem(itemId)
  if (item === undefined || item.sessionId !== request.sessionId) return undefined
  const letters = store.thread(request.sessionId)?.letters ?? DEFAULT_LETTERS
  if (match[2] === 'core') {
    if (item.kind !== 'decision') return undefined
    const label = `${letters.decision}${item.number}`
    return { kind: 'markdown', text: decisionCoreSpeech(item, label), parts: decisionCoreParts(item, label) }
  }
  if (match[4] !== undefined) {
    if (item.kind !== 'decision') return undefined
    const option = item.options.find(candidate => candidate.letter === match[4])
    if (option === undefined) return undefined
    return { kind: 'markdown', text: optionSpeech(option) }
  }
  const index = Number(match[3])
  if (item.kind === 'decision') {
    return entrySpeech(item.followUps.find(candidate => candidate.index === index), 'Question.')
  }
  if (item.kind === 'qa') return qaEntrySpeech(item, letters.qa, index)
  return undefined
}

function pregenerableKeysOf(item: ItemRecord): readonly string[] {
  if (item.kind === 'log') return []
  const keys: string[] = []
  if (item.kind === 'decision' && item.state === 'open') keys.push(`${item.id}:core`)
  const entries = item.kind === 'decision' ? item.followUps : item.entries
  for (const entry of entries) {
    if (entry.answer !== undefined && entry.dropped === undefined && entry.archivedAt === undefined) {
      keys.push(`${item.id}:entry:${entry.index}`)
    }
  }
  return keys
}

/**
 * Optionally register the `'decisions'` reading source whenever `@dsh-external/dsh-read-aloud` provides `ctx.readAloud`,
 * and pre-generate audio for newly raised/rewritten open decisions and answered follow-ups/Q&As.
 * @param ctx - Host plugin context.
 * @param store - the opened decision store.
 */
export function registerDecisionsReadAloud(
  ctx: Context,
  store: Pick<DecisionStore, 'item' | 'archivedItem' | 'thread' | 'onChange'>,
  resolveAgent?: (sessionId: SessionId) => Promise<SpokenContent | undefined>,
): void {
  ctx.inject(['readAloud' as never], (scope: Context) => {
    const readAloud = scope.get('readAloud' as never) as ReadAloudHostService | undefined
    const register = readAloud?.registerSource
    if (typeof register !== 'function') return
    const pregenerate = readAloud?.pregenerateSource
    scope.effect(() => {
      const unregister = register.call(readAloud, READ_ALOUD_SOURCE, async request => {
        if (request.key.startsWith('agent:') && resolveAgent !== undefined) return await resolveAgent(request.sessionId)
        return resolveDecisionSpeech(store, request)
      })
      const unsubscribe = typeof pregenerate === 'function'
        ? store.onChange((change: StoreChange) => {
            if (change.item === undefined) return
            for (const key of pregenerableKeysOf(change.item)) {
              pregenerate.call(readAloud, { sessionId: change.item.sessionId, source: READ_ALOUD_SOURCE, key })
            }
          })
        : undefined
      return () => {
        unsubscribe?.()
        unregister()
      }
    }, 'decisions: read-aloud source')
  })
}
