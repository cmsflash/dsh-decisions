/** Carries the user's answers and questions from a view to the owning thread, and tracks whether the thread read them. */
import { randomUUID } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'
import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { AttachmentStore } from '@deepseek-ai/dsh-attachment'
import type SessionController from '@deepseek-ai/dsh-api-session-controller'
import type { PromptContentPart, SessionRequestId } from '@deepseek-ai/dsh-api-session-controller/types'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { LlmRuntime, UserMessage } from '@deepseek-ai/dsh-llm'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { RemoteError } from '@deepseek-ai/dsh-typert-protocol'
import { isArchived, legacyCopy } from './archive.ts'
import { DecisionsError } from './errors.ts'
import { formatLabel } from './labels.ts'
import { answerMessage, askMessage, followUpMessage, stopMessage } from './messages.ts'
import type { DecisionStore } from './store.ts'
import { nowInstant } from './time.ts'
import type {
  AnswerRequest, AnswerResult, AskRequest, AskResult, AttachedImage, CancelAnswerRequest, CancelAnswerResult, DecisionAnswer, DecisionAnswerId,
  DecisionItemId, DecisionRecord, Delivery as DeliveryState, FollowUpRequest, Instant, QaFamilyRecord, QuestionResult, SendChatRequest, SendChatResult,
} from './types.ts'

/** What the delivery reads from the plugin's settings. */
export interface DeliveryOptions {
  /** How many times a failed delivery is tried again before it is left for the next start. */
  readonly retries: number
  /** Wait before the first retry, in milliseconds; each later wait is twice the one before. */
  readonly retryDelayMs: number
}

type StopTarget = { readonly kind: 'stop'; readonly itemId: DecisionItemId; readonly answerId: DecisionAnswerId }

type StoredTarget =
  | { readonly kind: 'answer'; readonly itemId: DecisionItemId; readonly answerId: DecisionAnswerId }
  | StopTarget
  | { readonly kind: 'entry'; readonly itemId: DecisionItemId; readonly entryIndex: number }

type Target = StoredTarget | { readonly kind: 'ask' }

/** One message the thread has not read yet. */
interface Tracked {
  readonly sessionId: SessionId
  readonly requestId: SessionRequestId
  readonly target: Target
  /** The turn whose step claimed the message from the inbox. */
  claimedTurn?: number
  /** The exact original, recovered after later claims or a restart when a cancelled claim did not return it. */
  original?: UserMessage
  /** How many turns claimed the message and ended without logging it. */
  losses: number
}

/** A tracked message as the store holds it now. */
interface Located {
  readonly delivery: DeliveryState
  readonly archived: boolean
  readonly write: (next: DeliveryState) => Promise<unknown>
  readonly text: () => string
  /** Images sent after the text in the same message. */
  readonly images: readonly AttachedImage[]
}

const STAGES = { recorded: 0, sent: 1, read: 2 } as const

function carries(message: UserMessage, requestId: SessionRequestId): boolean {
  const source = message.source
  return source.kind === 'user' && 'rpcId' in source && source.rpcId === requestId
}

function badRequest(message: string): RemoteError<'gateway/bad-request'> {
  return new RemoteError('gateway/bad-request', message, {})
}

/**
 * Records each action in the store first, then admits an ordinary steered user message to the thread. It follows
 * each message from `recorded` through `sent` to `read`, and sends again what a crash or a cancelled turn lost.
 */
export class Delivery {
  private controller: SessionController | undefined
  private readonly unread = new Map<string, Tracked>()
  private readonly flights = new Set<{ readonly requestId: string; readonly done: Promise<void> }>()
  private readonly tasks = new Set<Promise<void>>()
  private readonly stopping = new AbortController()
  private chain: Promise<void> = Promise.resolve()
  /** Messages of the Q&A input the thread has not logged yet. The store holds nothing for them. */
  private readonly asks = new Map<SessionRequestId, { readonly text: string; delivery: DeliveryState }>()
  /** Stop orders a running thread has read; each takes effect when that thread's turn ends. */
  private readonly stops = new Map<SessionId, StopTarget[]>()
  /** Above zero while this service removes a pending message itself, so the removal is not taken for the user's. */
  private removing = 0

  /**
   * @param ctx - the plugin context; listeners and the start-up scan live as long as it does.
   * @param store - the store every action is recorded in.
   * @param options - resolved settings.
   */
  constructor(
    protected readonly ctx: Context,
    protected readonly store: DecisionStore,
    protected readonly options: DeliveryOptions,
  ) {
    ctx.on('agent/inbox/discarded', ({ agent, message }) => {
      if (this.removing > 0) return
      for (const tracked of this.unread.values()) {
        if (tracked.sessionId === agent.id && carries(message, tracked.requestId)) this.background(this.discarded(tracked))
      }
    }, { global: true })
    ctx.on('agent/inbox/claimed', ({ agent, message, turn }) => {
      for (const tracked of this.unread.values()) {
        if (tracked.sessionId === agent.id && carries(message, tracked.requestId)) {
          tracked.claimedTurn = turn
          tracked.original = message
        }
      }
    }, { global: true })
    ctx.on('session/event', (session, event) => {
      if (event.type === 'user/message') {
        const source = event.data.source
        if (source.kind !== 'user' || !('rpcId' in source)) return
        const tracked = this.unread.get(source.rpcId)
        if (tracked?.sessionId !== session.id) return
        this.unread.delete(tracked.requestId)
        this.background(this.advance(tracked, 'read', new Date(event.time).toISOString()))
        if (tracked.target.kind === 'stop') this.awaitTurnEnd(session.id, tracked.target)
      } else if (event.type === 'turn/end') {
        for (const target of this.stops.get(session.id) ?? []) this.background(this.stopped(target, new Date(event.time).toISOString()))
        this.stops.delete(session.id)
        for (const tracked of this.unread.values()) {
          if (tracked.sessionId === session.id && tracked.claimedTurn === event.data.turn) this.background(this.lost(tracked))
        }
      }
    }, { global: true })
    ctx.inject(['sessionController'], (inner) => {
      inner.effect(() => {
        this.controller = inner.sessionController
        this.background(this.scan())
        return () => { this.controller = undefined }
      })
    })
  }

  /**
   * Wait until every in-flight delivery, background task and stage write started so far has finished.
   * @returns once no delivery work is pending.
   */
  async settled(): Promise<void> {
    while (this.tasks.size > 0 || this.flights.size > 0) {
      await Promise.all([...this.tasks, ...[...this.flights].map(flight => flight.done)])
    }
    await this.chain
  }

  /**
   * Stop sending and wait for every delivery under way and its stage write. The owner calls it before closing the store.
   * @returns once nothing of this service writes to the store any more.
   */
  async stop(): Promise<void> {
    this.stopping.abort()
    await this.settled()
  }

  /**
   * Record the user's answer to an open decision, then deliver it to the owning thread.
   * @param request - a clicked letter or typed text for one open decision.
   * @returns the recorded answer, or why nothing was recorded.
   */
  async answer(request: AnswerRequest): Promise<AnswerResult> {
    this.ready()
    const item = this.decision(request.itemId)
    if (this.store.archivedItem(item.id) !== undefined) return { outcome: 'not_open', item }
    const words = wordsOf(request)
    if (item.state !== 'open') return { outcome: 'not_open', item }
    const images = await this.checkImages(item.sessionId, request.images)
    if (request.revision !== item.revision) return { outcome: 'stale', item }
    const sessionId = item.sessionId
    if (this.archived(sessionId)) return { outcome: 'archived', item }
    const thread = this.store.threadOrDefault(sessionId)
    if (request.option !== undefined && !item.options.some(option => option.letter === request.option)) {
      throw badRequest(`${formatLabel(thread.letters.decision, item.number)} has no option ${request.option}.`)
    }
    await this.store.enable(sessionId, 'view')
    const requestId = brandString<SessionRequestId>(`dui-${randomUUID()}`)
    let recorded: { item: DecisionRecord; answer: DecisionAnswer }
    try {
      recorded = await this.store.recordAnswer(item.id, {
        words,
        images,
        options: request.option === undefined ? [] : [request.option],
        revision: request.revision,
        givenIn: request.from,
        delivery: { requestId, stage: 'recorded' },
      })
    } catch (error: unknown) {
      if (!(error instanceof DecisionsError)) throw error
      return { outcome: error.code === 'DECISIONS_STALE_REVISION' ? 'stale' : 'not_open', item: this.decision(item.id) }
    }
    const tracked = this.track(sessionId, requestId, { kind: 'answer', itemId: item.id, answerId: recorded.answer.id })
    const label = formatLabel(thread.letters.decision, item.number)
    await this.store.tell(sessionId, { what: 'answered', labels: [label], answerId: recorded.answer.id })
    // A stop order the thread has not read is withdrawn: the new answer alone says what holds.
    this.withdrawStop(sessionId, item.answers.at(-1))
    this.background(this.resend(tracked, request.clientTimeZone))
    return { outcome: 'recorded', answerId: recorded.answer.id, item: this.decision(item.id) }
  }

  /**
   * Cancel an answer: a full undo while the thread has not read it, a stop order once it has.
   * @param request - the answer to cancel.
   * @returns whether it was undone unread, stopped, or too late.
   */
  async cancelAnswer(request: CancelAnswerRequest): Promise<CancelAnswerResult> {
    this.ready()
    const first = this.decision(request.itemId).answers.find(candidate => candidate.id === request.answerId)
    if (first === undefined) throw badRequest(`No answer has the id ${request.answerId}.`)
    await Promise.all([...this.flights].filter(flight => flight.requestId === first.delivery?.requestId).map(flight => flight.done))
    const item = this.decision(request.itemId)
    const answer = item.answers.at(-1)
    if (item.consequence !== undefined) return { outcome: 'too_late', item }
    if (item.state !== 'answered' || answer?.id !== request.answerId || answer.cancel !== undefined || this.archived(item.sessionId)) {
      return { outcome: 'not_cancellable', item }
    }
    const at = nowInstant()
    const delivery = answer.delivery
    if (delivery !== undefined && (delivery.stage === 'recorded' || this.removePending(item.sessionId, delivery.requestId))) {
      this.unread.delete(delivery.requestId)
      return { outcome: 'undone', item: legacyCopy(await this.retract(item, answer.id, { at, kind: 'undone' })) }
    }
    const requestId = brandString<SessionRequestId>(`${delivery?.requestId ?? `dui-${randomUUID()}`}:cancel`)
    await this.retract(item, answer.id, { at, kind: 'stop', delivery: { requestId, stage: 'recorded' } })
    this.background(this.resend(this.track(item.sessionId, requestId, { kind: 'stop', itemId: item.id, answerId: answer.id })))
    return { outcome: 'stop_sent', item: this.decision(item.id) }
  }

  /**
   * Record the user's follow-up question, then deliver it to the owning thread.
   * @param request - a question under a decision or a question family.
   * @returns the recorded entry's label, or why nothing was recorded.
   */
  async followUp(request: FollowUpRequest): Promise<QuestionResult> {
    this.ready()
    const item = this.conversation(request.itemId)
    if (this.store.archivedItem(item.id) !== undefined) return { outcome: 'not_open', item }
    const question = questionOf(request.text, request.images)
    if (item.state === 'dropped') return { outcome: 'not_open', item }
    if (this.archived(item.sessionId)) return { outcome: 'archived', item }
    const images = await this.checkImages(item.sessionId, request.images)
    await this.store.enable(item.sessionId, 'view')
    const requestId = brandString<SessionRequestId>(`dui-${randomUUID()}`)
    const { entry } = await this.store.addFollowUp(item.id, {
      question, images, askedIn: request.from, delivery: { requestId, stage: 'recorded' },
    })
    const letters = this.store.threadOrDefault(item.sessionId).letters
    const label = formatLabel(item.kind === 'decision' ? letters.decision : letters.qa, item.number, entry.index)
    await this.store.tell(item.sessionId, { what: 'asked', labels: [label] })
    this.background(this.resend(this.track(item.sessionId, requestId, { kind: 'entry', itemId: item.id, entryIndex: entry.index }), request.clientTimeZone))
    return { outcome: 'recorded', label, item: this.conversation(item.id) }
  }

  /**
   * Deliver what the user typed in the Q&A input. Nothing is recorded: the thread records each question the text holds.
   * @param request - the text and the thread it goes to.
   * @returns `sent` once the thread's inbox holds the message; a hand-over that fails is a `decisions/not-delivered` error.
   */
  async ask(request: AskRequest): Promise<AskResult> {
    this.ready()
    const question = questionOf(request.text)
    if (this.archived(request.sessionId)) return { outcome: 'archived', item: null }
    await this.store.enable(request.sessionId, 'view')
    const requestId = brandString<SessionRequestId>(`dui-${randomUUID()}`)
    const text = askMessage(question)
    // Kept in memory until the thread logs the message, so that a turn which claims it and is cancelled sends it again.
    this.asks.set(requestId, { text, delivery: { requestId, stage: 'recorded' } })
    const tracked = this.track(request.sessionId, requestId, { kind: 'ask' })
    if (await this.attempt(tracked, text, request.clientTimeZone)) return { outcome: 'sent', item: null }
    this.forget(tracked)
    throw new RemoteError('decisions/not-delivered', 'The question was not delivered to the thread. Send it again.', {
      sessionId: request.sessionId,
    })
  }

  /**
   * Deliver a direct user chat message to the thread (not wrapped as `QA:`).
   * @param request - the text and target thread.
   * @returns `sent` once admitted to the thread's inbox, or `archived`.
   */
  async sendChat(request: SendChatRequest): Promise<SendChatResult> {
    this.ready()
    const text = questionOf(request.text)
    if (this.archived(request.sessionId)) return { outcome: 'archived' }
    const requestId = brandString<SessionRequestId>(`dui-${randomUUID()}`)
    this.asks.set(requestId, { text, delivery: { requestId, stage: 'recorded' } })
    const tracked = this.track(request.sessionId, requestId, { kind: 'ask' })
    if (await this.attempt(tracked, text, request.clientTimeZone)) return { outcome: 'sent' }
    this.forget(tracked)
    throw new RemoteError('decisions/not-delivered', 'The message was not delivered to the thread. Send it again.', {
      sessionId: request.sessionId,
    })
  }

  private attachments(): AttachmentStore {
    const attachments = this.ctx.get('attachments')
    /* v8 ignore next -- the session controller that delivers every message requires the attachment store. */
    if (attachments === undefined) throw new RemoteError('gateway/internal', 'The Host has no attachment store; images cannot be sent.', {})
    return attachments
  }

  /** Refuse images the thread's message could not carry, so that a recorded message is not refused on delivery. */
  private async checkImages(sessionId: SessionId, images: readonly AttachedImage[] | undefined): Promise<readonly AttachedImage[]> {
    if (images === undefined || images.length === 0) return []
    const model = await this.textOnlyModel(sessionId)
    if (model !== undefined) {
      throw new RemoteError('decisions/images-unreadable', `This thread's model, ${model}, cannot read images.`, { model })
    }
    const attachments = this.attachments()
    const limits = attachments.imageLimits
    if (images.length > limits.maxImagesPerMessage) throw badRequest(`Attach at most ${limits.maxImagesPerMessage} images.`)
    if (images.reduce((sum, image) => sum + image.bytes, 0) > limits.maxMessageImageBytes) throw badRequest('The images are too large to send together.')
    const checked: AttachedImage[] = []
    for (const image of images) {
      try {
        checked.push((await attachments.readImage(image)).ref)
      } catch (error: unknown) {
        throw badRequest(`An attached image could not be read: ${String(error)}`)
      }
    }
    return checked
  }

  /** @returns the thread's current model when it is known not to read images. */
  private async textOnlyModel(sessionId: SessionId): Promise<string | undefined> {
    const current = (await this.resolve(sessionId)).model.current()
    const llm: LlmRuntime | undefined = this.ctx.get('llm')
    /* v8 ignore next -- a resolved thread always has a model, and the LLM runtime is part of every Host. */
    if (current === undefined || llm === undefined) return undefined
    const info = await llm.resolveModelInfo(current.provider, current.model)
    return info.inputModalities !== undefined && !info.inputModalities.includes('image') ? current.model : undefined
  }

  private ready(): SessionController {
    if (this.controller === undefined) throw new RemoteError('gateway/internal', 'Session activation is not ready.', {})
    return this.controller
  }

  private conversation(id: DecisionItemId): DecisionRecord | QaFamilyRecord {
    const item = this.store.readableItem(id)
    if (item === undefined) throw badRequest(`No item has the id ${id}.`)
    if (item.kind === 'log') throw badRequest(`The item ${id} is a logged call, not a decision or a question.`)
    return legacyCopy(item)
  }

  private decision(id: DecisionItemId): DecisionRecord {
    const item = this.conversation(id)
    if (item.kind !== 'decision') throw badRequest(`The item ${id} is not a decision.`)
    return item
  }

  private archived(sessionId: SessionId): boolean {
    return this.ctx.get('workspaceRegistry')?.archivedSessionIds.includes(sessionId) ?? false
  }

  private track(sessionId: SessionId, requestId: SessionRequestId, target: Target): Tracked {
    const tracked: Tracked = { sessionId, requestId, target, losses: 0 }
    this.unread.set(requestId, tracked)
    return tracked
  }

  private background(work: Promise<void>): void {
    const task = work.catch((error: unknown) => {
      this.ctx.logger.warn(`decisions: a delivery task failed: ${String(error)}`)
    })
    this.tasks.add(task)
    void task.finally(() => { this.tasks.delete(task) })
  }

  private locate(tracked: Tracked): Located | undefined {
    return tracked.target.kind === 'ask' ? this.locateAsk(tracked.requestId) : this.locateStored(tracked.target)
  }

  private locateStored(target: StoredTarget): Located | undefined {
    return target.kind === 'entry' ? this.locateEntry(target.itemId, target.entryIndex) : this.locateAnswer(target)
  }

  private locateAsk(requestId: SessionRequestId): Located | undefined {
    const ask = this.asks.get(requestId)
    if (ask === undefined) return undefined
    return {
      delivery: ask.delivery,
      archived: false,
      write: (next) => {
        if (next.stage === 'read') this.asks.delete(requestId)
        else ask.delivery = next
        return Promise.resolve()
      },
      text: () => ask.text,
      images: [],
    }
  }

  private forget(tracked: Tracked): void {
    this.unread.delete(tracked.requestId)
    this.asks.delete(tracked.requestId)
  }

  private locateEntry(itemId: DecisionItemId, entryIndex: number): Located | undefined {
    const item = this.store.readableItem(itemId)
    if (item === undefined || item.kind === 'log' || (item.state === 'dropped' && !isArchived(item))) return undefined
    const entry = (item.kind === 'decision' ? item.followUps : item.entries).find(candidate => candidate.index === entryIndex)
    if (entry?.delivery === undefined || entry.dropped !== undefined) return undefined
    const thread = this.store.threadOrDefault(item.sessionId)
    return {
      delivery: entry.delivery,
      archived: isArchived(item) || entry.archivedAt !== undefined,
      write: next => this.store.setEntryDelivery(item.id, entry.index, next),
      text: () => followUpMessage(item, entry, thread),
      images: entry.images ?? [],
    }
  }

  private locateAnswer(target: Extract<Target, { kind: 'answer' | 'stop' }>): Located | undefined {
    const item = this.store.readableItem(target.itemId)
    if (item?.kind !== 'decision' || (item.state === 'dropped' && !isArchived(item))) return undefined
    const answer = item.answers.find(candidate => candidate.id === target.answerId)
    const thread = this.store.threadOrDefault(item.sessionId)
    if (target.kind === 'answer') {
      if (answer?.delivery === undefined || answer.cancel !== undefined) return undefined
      return {
        delivery: answer.delivery,
        archived: isArchived(item),
        write: next => this.store.setAnswerDelivery(item.id, answer.id, next),
        text: () => answerMessage(item, answer, thread),
        images: answer.images ?? [],
      }
    }
    const cancel = answer?.cancel
    if (answer === undefined || cancel?.kind !== 'stop' || cancel.delivery === undefined || item.answers.at(-1) !== answer) return undefined
    return {
      delivery: cancel.delivery,
      archived: isArchived(item),
      write: next => this.store.cancelAnswer(item.id, answer.id, { ...cancel, delivery: next }),
      text: () => stopMessage(item, answer, thread),
      images: [],
    }
  }

  /** Stages only move forward, except that a lost message returns to `recorded`. */
  private advance(tracked: Tracked, stage: DeliveryState['stage'], at: Instant = nowInstant()): Promise<void> {
    const work = this.chain.then(async () => {
      const located = this.locate(tracked)
      if (located?.delivery.requestId !== tracked.requestId) {
        this.unread.delete(tracked.requestId)
        return
      }
      const { delivery, write } = located
      if (stage === 'recorded') {
        await write({ requestId: delivery.requestId, stage })
      } else if (STAGES[delivery.stage] < STAGES[stage]) {
        const sentAt = delivery.sentAt ?? at
        await write(stage === 'sent' ? { ...delivery, stage, sentAt } : { ...delivery, stage, sentAt, readAt: at })
      }
    })
    this.chain = work.catch((error: unknown) => {
      this.ctx.logger.warn(`decisions: the delivery stage of ${tracked.requestId} was not stored: ${String(error)}`)
    })
    return this.chain
  }

  private async deliver(tracked: Tracked, text: string, clientTimeZone?: string): Promise<void> {
    const controller = this.ready()
    /* v8 ignore next -- the record is gone only when a drop races this send; the words then go alone. */
    const attached = this.locate(tracked)?.images ?? []
    // The thread may have switched to a model that cannot read images after the message was recorded.
    const textOnly = attached.length > 0 && await this.textOnlyModel(tracked.sessionId) !== undefined
    const images = textOnly ? [] : await this.encoded(attached)
    const said = textOnly ? `${text}\n\n${unreadImagesNote(attached.length)}` : text
    await controller.prompt({
      requestId: tracked.requestId, sessionId: tracked.sessionId, mode: 'steer',
      content: [{ type: 'text', text: said }, ...images], ...clientTimeZone === undefined ? {} : { clientTimeZone },
    }, this.stopping.signal)
    const agent = await this.resolve(tracked.sessionId)
    const pending = this.pending(agent, tracked.requestId)
    // A claim that ended without logging has its original here or in the restored inbox. Re-steer it: prompt admission
    // deduplicates its request id, including after a cancel removed it. A normal first admit has no original yet.
    if (tracked.original !== undefined && this.unread.has(tracked.requestId) && tracked.claimedTurn === undefined) {
      this.restore(agent, pending, tracked.original)
    }
    await this.ctx.sessions.flush(agent.session)
  }

  /** Prompt admission takes image bytes, not stored references; it stores them again under the same content address. */
  private async encoded(images: readonly AttachedImage[]): Promise<PromptContentPart[]> {
    const parts: PromptContentPart[] = []
    for (const image of images) {
      const stored = await this.attachments().readImage(image, this.stopping.signal)
      parts.push({
        type: 'image', mediaType: stored.ref.mediaType, data: Buffer.from(stored.data).toString('base64'),
        ...image.name === undefined ? {} : { name: image.name },
      })
    }
    return parts
  }

  private async resolve(sessionId: SessionId): Promise<Agent> {
    const found = await this.ready().resolveAgent(sessionId)
    if ('error' in found) throw found.error
    return found.agent
  }

  /** A failed delivery leaves the message `recorded` and is tried again in the background. */
  private send(tracked: Tracked, text: string, clientTimeZone?: string): Promise<void> {
    const done = (async () => {
      const arrived = await this.attempt(tracked, text, clientTimeZone)
      if (!arrived && this.options.retries > 0) this.background(this.retry(tracked, clientTimeZone))
    })()
    const flight = { requestId: tracked.requestId, done }
    this.flights.add(flight)
    void done.finally(() => { this.flights.delete(flight) })
    return done
  }

  private async attempt(tracked: Tracked, text: string, clientTimeZone?: string): Promise<boolean> {
    const losses = tracked.losses
    try {
      await this.deliver(tracked, text, clientTimeZone)
    } catch (error: unknown) {
      this.ctx.logger.warn(`decisions: ${tracked.requestId} was not delivered to ${tracked.sessionId}: ${String(error)}`)
      // A thread that is not running has nothing to stop, so the cancel is in effect without the order.
      if (tracked.target.kind === 'stop' && !this.running(tracked.sessionId)) await this.stopped(tracked.target, nowInstant())
      return false
    }
    // A turn that lost the message during this delivery has put it back to `recorded`.
    if (tracked.losses === losses) await this.advance(tracked, 'sent')
    return true
  }

  /** After the last retry the message stays `recorded`; the start-up scan sends it. */
  private async retry(tracked: Tracked, clientTimeZone?: string): Promise<void> {
    for (let tried = 0; tried < this.options.retries; tried++) {
      try {
        await sleep(this.options.retryDelayMs * 2 ** tried, undefined, { signal: this.stopping.signal })
      } catch (_error: unknown) { /* The service is stopping; the next start sends the message. */
        return
      }
      const located = this.unread.has(tracked.requestId) ? this.locate(tracked) : undefined
      if (located?.delivery.stage !== 'recorded' || located.archived || this.archived(tracked.sessionId)) return
      if (await this.attempt(tracked, located.text(), clientTimeZone)) return
    }
    this.ctx.logger.warn(
      `decisions: ${tracked.requestId} was not delivered to ${tracked.sessionId} after ${this.options.retries} retries; it stays recorded until the next start.`,
    )
  }

  /**
   * A pending message left the inbox and this service did not remove it. An edit or a re-steer puts it back within the
   * same call, so the check waits one microtask.
   */
  private async discarded(tracked: Tracked): Promise<void> {
    await Promise.resolve()
    const agent = this.ctx.agents.get(tracked.sessionId)
    const back = tracked.claimedTurn !== undefined || (agent !== undefined && this.pending(agent, tracked.requestId) !== undefined)
    const target = tracked.target
    if (back || !this.unread.has(tracked.requestId) || target.kind === 'stop') return
    await Promise.all([...this.flights].filter(flight => flight.requestId === tracked.requestId).map(flight => flight.done))
    if (this.locate(tracked)?.delivery.requestId !== tracked.requestId) return
    this.forget(tracked)
    // Nothing is stored for the Q&A input's message: removing it from the queue is all there is to undo.
    if (target.kind === 'ask') return
    if (target.kind === 'entry') await this.store.drop(target.itemId, 'user', target.entryIndex)
    else await this.retract(this.decision(target.itemId), target.answerId, { at: nowInstant(), kind: 'undone' })
  }

  /** A thread that was never told of the answer is not told of its retraction either: the untaken notice is taken back. */
  private async retract(item: DecisionRecord, answerId: DecisionAnswerId, cancel: NonNullable<DecisionAnswer['cancel']>): Promise<DecisionRecord> {
    const stored = await this.store.cancelAnswer(item.id, answerId, cancel)
    if (cancel.kind === 'undone' && await this.store.untell(item.sessionId, answerId)) return stored
    const label = formatLabel(this.store.threadOrDefault(item.sessionId).letters.decision, item.number)
    await this.store.tell(item.sessionId, { what: 'retracted', labels: [label], answerId })
    return stored
  }

  private running(sessionId: SessionId): boolean {
    return this.ctx.agents.get(sessionId)?.status === 'running'
  }

  private awaitTurnEnd(sessionId: SessionId, target: StopTarget): void {
    this.stops.set(sessionId, [...this.stops.get(sessionId) ?? [], target])
  }

  /** Writes `stoppedAt` once; a later call for the same cancel changes nothing. */
  private stopped(target: StopTarget, at: Instant): Promise<void> {
    const work = this.chain.then(async () => {
      const cancel = this.decision(target.itemId).answers.find(answer => answer.id === target.answerId)?.cancel
      if (cancel?.kind === 'stop' && cancel.stoppedAt === undefined) {
        await this.store.cancelAnswer(target.itemId, target.answerId, { ...cancel, stoppedAt: at })
      }
    })
    this.chain = work.catch((error: unknown) => {
      this.ctx.logger.warn(`decisions: the stop of ${target.answerId} was not stored: ${String(error)}`)
    })
    return this.chain
  }

  private removeOwn(agent: Agent, message: UserMessage): boolean {
    this.removing += 1
    try {
      return agent.inbox.remove(message.id)
    } finally {
      this.removing -= 1
    }
  }

  private restore(agent: Agent, pending: UserMessage | undefined, original: UserMessage): void {
    if (pending !== undefined) this.removeOwn(agent, pending)
    agent.steer(pending ?? original)
  }

  private resend(tracked: Tracked, clientTimeZone?: string): Promise<void> {
    const located = this.locate(tracked)
    if (located !== undefined && !located.archived && located.delivery.stage !== 'read') return this.send(tracked, located.text(), clientTimeZone)
    return Promise.resolve()
  }

  private pending(agent: Agent, requestId: SessionRequestId): UserMessage | undefined {
    return [...agent.inbox.nextStep, ...agent.inbox.nextTurn].find(message => carries(message, requestId))
  }

  private removePending(sessionId: SessionId, requestId: SessionRequestId): boolean {
    const agent = this.ctx.agents.get(sessionId)
    const message = agent === undefined ? undefined : this.pending(agent, requestId)
    return agent !== undefined && message !== undefined && this.removeOwn(agent, message)
  }

  private withdrawStop(sessionId: SessionId, previous: DecisionAnswer | undefined): void {
    const stop = previous?.cancel?.kind === 'stop' ? previous.cancel.delivery : undefined
    if (stop !== undefined && this.removePending(sessionId, stop.requestId)) this.unread.delete(stop.requestId)
  }

  /** The turn that claimed the message ended without logging it. */
  private async lost(tracked: Tracked): Promise<void> {
    delete tracked.claimedTurn
    tracked.losses += 1
    await this.advance(tracked, 'recorded')
    if (tracked.losses > 1) {
      const kept = tracked.target.kind === 'ask' ? 'nothing is stored for it, and the user must send it again' : 'it stays recorded'
      this.ctx.logger.warn(`decisions: ${tracked.requestId} was lost twice by ${tracked.sessionId}; ${kept}.`)
      if (tracked.target.kind === 'ask') this.forget(tracked)
    }
    // An unopened claim may return to the queue. Remove it when the delivery is archived, dropped or given up.
    const located = this.locate(tracked)
    if (tracked.losses > 1 || this.archived(tracked.sessionId) || !this.unread.has(tracked.requestId)
      || located === undefined || located.archived) {
      this.removePending(tracked.sessionId, tracked.requestId)
      return
    }
    await this.resend(tracked)
  }

  /** Runs when sessions can first be activated: nothing can be delivered, cancelled or read through this service before. */
  private async scan(): Promise<void> {
    for (const item of this.store.allReadableItems()) {
      if (item.kind === 'log') continue
      const targets: StoredTarget[] = (item.kind === 'decision' ? item.followUps : item.entries)
        .map(entry => ({ kind: 'entry', itemId: item.id, entryIndex: entry.index }))
      if (item.kind === 'decision') {
        for (const answer of item.answers) {
          targets.push({ kind: 'answer', itemId: item.id, answerId: answer.id }, { kind: 'stop', itemId: item.id, answerId: answer.id })
        }
      }
      for (const target of targets) {
        const delivery = this.locateStored(target)?.delivery
        if (delivery !== undefined && delivery.stage !== 'read') this.track(item.sessionId, delivery.requestId, target)
      }
    }
    const threads = new Map<SessionId, Tracked[]>()
    for (const tracked of this.unread.values()) threads.set(tracked.sessionId, [...threads.get(tracked.sessionId) ?? [], tracked])
    for (const [sessionId, unread] of threads) {
      if (this.archived(sessionId)) continue
      try {
        await this.reconcile(sessionId, unread)
      } catch (error: unknown) {
        this.ctx.logger.warn(`decisions: the deliveries to ${sessionId} were not checked: ${String(error)}`)
      }
    }
    for (const item of this.store.allReadableItems()) {
      if (item.kind !== 'decision') continue
      for (const answer of item.answers) {
        const cancel = answer.cancel
        if (cancel?.kind !== 'stop' || cancel.delivery?.stage !== 'read' || cancel.stoppedAt !== undefined) continue
        const target: StopTarget = { kind: 'stop', itemId: item.id, answerId: answer.id }
        if (this.running(item.sessionId)) this.awaitTurnEnd(item.sessionId, target)
        else await this.stopped(target, nowInstant())
      }
    }
  }

  private async reconcile(sessionId: SessionId, unread: readonly Tracked[]): Promise<void> {
    const readAt = new Map<string, number>()
    const originals = new Map<string, UserMessage>()
    {
      using observed = await this.ctx.sessionQuery.observeSession(sessionId, { signal: this.stopping.signal })
      for (const event of observed.events) {
        if (event.seq < observed.inheritedEventCount) continue
        if (event.type === 'agent/inbox/spliced') {
          for (const message of event.data.inserted) {
            const source = message.source
            if (source.kind === 'user' && 'rpcId' in source) originals.set(source.rpcId, message)
          }
        } else if (event.type === 'user/message') {
          const source = event.data.source
          if (source.kind === 'user' && 'rpcId' in source) readAt.set(source.rpcId, event.time)
        }
      }
    }
    const waiting: Tracked[] = []
    for (const tracked of unread) {
      const time = readAt.get(tracked.requestId)
      if (time === undefined) {
        waiting.push(tracked)
        const original = originals.get(tracked.requestId)
        if (original !== undefined) tracked.original ??= original
        continue
      }
      this.unread.delete(tracked.requestId)
      await this.advance(tracked, 'read', new Date(time).toISOString())
    }
    if (waiting.length === 0) return
    const agent = await this.resolve(sessionId)
    const idle = agent.status === 'idle'
    const found = waiting.map(tracked => ({ tracked, message: this.pending(agent, tracked.requestId) }))
    // A restored inbox does not wake its thread. Steering the last pending message again does, and keeps the order.
    const last = found.filter(({ tracked }) => this.locate(tracked)?.archived !== true).findLast(({ message }) => message !== undefined)?.message
    if (last !== undefined) this.restore(agent, last, last)
    for (const { tracked, message } of found) {
      if (message !== undefined) await this.advance(tracked, 'sent')
    }
    // A running thread may hold the message between its claim and its log line; sending again would deliver it twice.
    if (!idle) return
    for (const { tracked, message } of found) {
      if (message === undefined) await this.resend(tracked)
    }
  }
}

function wordsOf(request: AnswerRequest): string {
  const text = request.text?.trim()
  const images = request.images?.length ?? 0
  if (request.option !== undefined && text === undefined && images === 0) return request.option
  if (request.option === undefined && text !== undefined && (text !== '' || images > 0)) return text
  throw badRequest('Give either option or text, and not an empty text; images go with text only.')
}

function unreadImagesNote(count: number): string {
  return `(The user attached ${count === 1 ? 'an image' : `${count} images`}, which this model cannot read.)`
}

function questionOf(text: string, images?: readonly AttachedImage[]): string {
  const question = text.trim()
  if (question === '' && (images?.length ?? 0) === 0) throw badRequest('The question is empty.')
  return question
}
