/**
 * The decisions service beside a real session controller, agent loop, JSONL session log and JSON storage on a
 * temporary root, with a scripted model. `restart` disposes everything and boots again on the same root.
 */
import { createHash } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { mountAgentLoopTestDependencies, mountAgentLoopTestHarness } from '@deepseek-ai/dsh-agent-loop-testkit'
import type { SessionRequestId } from '@deepseek-ai/dsh-api-session-controller/types'
import type { AttachmentId, ImageAttachmentRef } from '@deepseek-ai/dsh-attachment/types'
import { brandString } from '@deepseek-ai/dsh-brand'
import { LlmAdapter, type GenerateOptions, type LlmResolvedModelInfo, type StreamChunk, type UserMessage } from '@deepseek-ai/dsh-llm'
import { SESSION_FORMAT_VERSION, SessionId, SessionLogOffset, type SessionEvent } from '@deepseek-ai/dsh-session'
import * as JsonlPersistence from '@deepseek-ai/dsh-session-persistence-jsonl'
import SessionQuery from '@deepseek-ai/dsh-session-query'
import Storage from '@deepseek-ai/dsh-storage'
import * as StorageDomain from '@deepseek-ai/dsh-storage-domain'
import * as StorageJson from '@deepseek-ai/dsh-storage-json'
import { onTestFinished, vi } from 'vitest'
import { createSessionTestController } from '@dsh-checkout/session-controller-test-remote'
import { textResponse } from '@dsh-checkout/agent-loop-test-adapter'
import Decisions from '../../src/host/index.ts'
import type { DecisionRecord, DecisionStore } from '../../src/host/index.ts'
import { content } from './store.fixture.ts'

export const TIME_ZONE = 'America/Los_Angeles'
export const thread = SessionId('thread-one')
const selection = { provider: 'mock', model: 'mock' }

/** Stored session reads without full-text search. */
class ReadOnlySessionQuery extends SessionQuery {
  searchSessions(): never { throw new Error('Unexpected full-text Session search') }
  searchEvents(): never { throw new Error('Unexpected full-text event search') }
}

/** A model that answers `ok` unless the spec queued a held call. */
export class ScriptedModel extends LlmAdapter {
  readonly requests: GenerateOptions[] = []
  /** Report the model as reading text only. */
  textOnly = false
  private readonly held: Promise<undefined>[] = []
  private readonly gates: (() => void)[] = []

  /** Let every held call finish. */
  releaseAll(): void {
    for (const release of this.gates) release()
  }

  /**
   * Make the next unscripted model call wait.
   * @returns the function that lets the call finish.
   */
  hold(): () => void {
    const gate = Promise.withResolvers<undefined>()
    this.held.push(gate.promise)
    this.gates.push(() => { gate.resolve(undefined) })
    return () => { gate.resolve(undefined) }
  }

  override resolveModel(provider: string, model: string): Promise<LlmResolvedModelInfo> {
    return Promise.resolve({ provider, id: model, name: model, ...this.textOnly ? { inputModalities: ['text' as const] } : {} })
  }

  async * stream(options: GenerateOptions): AsyncIterable<StreamChunk> {
    this.requests.push(options)
    await this.held.shift()
    for (const chunk of textResponse('ok')) yield chunk
  }

  /** User-authored text in request order, excluding runtime-context snapshots and repeats. */
  userTexts(): string[] {
    const seen = new Set<string>()
    for (const request of this.requests) {
      for (const message of request.messages) {
        if (message.role !== 'user') continue
        for (const block of message.content) {
          if (block.type === 'text' && !block.text.startsWith('Current runtime context.') && !block.text.startsWith('<system-reminder>')) seen.add(block.text)
        }
      }
    }
    return [...seen]
  }
}

/** Images stored by the fixture's attachment store, by id. */
export class TestImages {
  readonly stored = new Map<string, { readonly ref: ImageAttachmentRef; readonly data: Uint8Array }>()

  /**
   * Store an image as an upload would.
   * @param seed - distinct bytes for a distinct image.
   * @param name - optional display name.
   * @returns the stored reference.
   */
  add(seed: string, name?: string): ImageAttachmentRef {
    const data = new TextEncoder().encode(`png:${seed}`)
    const ref: ImageAttachmentRef = {
      attachmentId: brandString<AttachmentId>(`sha256:${createHash('sha256').update(data).digest('hex')}`),
      mediaType: 'image/png', bytes: data.byteLength, width: 10, height: 10, ...name === undefined ? {} : { name },
    }
    this.stored.set(ref.attachmentId, { ref, data })
    return ref
  }
}

export interface DeliveryFixture {
  readonly ctx: Context
  /** Present when the fixture was booted with an attachment store. */
  readonly images: TestImages
  readonly service: Decisions
  readonly store: DecisionStore
  readonly model: ScriptedModel
  /** Sessions the workspace registry reports as archived. */
  readonly archived: SessionId[]
  readonly warnings: string[]
  /** Write a stored session that no agent has loaded, optionally with an inherited prefix of the given length. */
  readonly storeSession: (id: SessionId, events?: readonly SessionEvent[], inheritedEventCount?: number) => Promise<void>
  /** A decision D<n> with options A and B in the given thread. */
  readonly raise: (sessionId?: SessionId) => Promise<DecisionRecord>
  /** The live agent of a thread; fails when the thread is cold. */
  readonly agent: (sessionId?: SessionId) => Agent
  /** Wait until the thread is idle and the stage writes its turn caused have been stored. */
  readonly settle: (sessionId?: SessionId) => Promise<void>
  /** Send a chat message to a thread as the user. */
  readonly chat: (text: string, sessionId?: SessionId) => Promise<void>
  /** The thread's logged user messages. */
  readonly logged: (sessionId?: SessionId) => UserMessage[]
  readonly decision: (item: DecisionRecord) => DecisionRecord
  /** Dispose the decisions service alone and start it again, as a plugin reload does. */
  readonly reload: () => Promise<DeliveryFixture>
  /** Dispose everything and boot again on the same root, as a Host restart does. */
  readonly restart: (options?: BootOptions) => Promise<DeliveryFixture>
}

export interface BootOptions {
  /** Leave out the session controller, as while the Web profile is still starting. */
  readonly controller?: false
  /** Sessions the workspace registry reports as archived from the start. */
  readonly archived?: readonly SessionId[]
  /** Make the workspace registry fail when asked for its archived sessions. */
  readonly brokenRegistry?: true
  /** How many times a failed delivery is retried; the fixture's default is none. */
  readonly retries?: number
  /** Milliseconds before the first retry; the fixture's default is 1. */
  readonly retryDelayMs?: number
}

async function boot(root: string, live: Set<Context>, options: BootOptions): Promise<DeliveryFixture> {
  const ctx = new Context()
  live.add(ctx)
  const warnings: string[] = []
  await mountAgentLoopTestDependencies(ctx, { workingDirectory: true })
  await ctx.plugin(JsonlPersistence, { root: join(root, 'sessions'), compression: 'none' })
  await ctx.plugin(ReadOnlySessionQuery, {})
  await mountAgentLoopTestHarness(ctx)
  const model = new ScriptedModel()
  ctx.llm.registerAdapter(['mock'], model)
  ctx.provide('agentDefaultModel', { currentSelection: () => selection, saveSelection: async () => {} } as never)
  ctx.provide('fileUploads', {
    registerAgentResolver: () => () => {},
    resolve: () => undefined,
    bindPrompt: () => ({ commit: () => {}, [Symbol.dispose]: () => {} }),
    retirePrompt: () => {},
  } as never)
  const archived: SessionId[] = [...options.archived ?? []]
  ctx.provide('workspaceRegistry', {
    get archivedSessionIds(): SessionId[] {
      if (options.brokenRegistry) throw new Error('registry closed')
      return archived
    },
  } as never)
  const images = new TestImages()
  ctx.provide('attachments', {
    imageLimits: { maxImageBytes: 1000, maxImagesPerMessage: 3, maxMessageImageBytes: 100, maxImagePixels: 10_000, maxImageDimension: 100, mediaTypes: ['image/png'] },
    readImage: async (ref: ImageAttachmentRef) => {
      const found = images.stored.get(ref.attachmentId)
      if (found === undefined) throw new Error(`no image ${ref.attachmentId}`)
      return { ref: found.ref, data: found.data }
    },
    admitPromptContent: async (content: readonly { readonly type: string; readonly data?: string }[]) => content.map((part) => {
      if (part.type !== 'image') return part
      const found = [...images.stored.values()].find(image => Buffer.from(image.data).toString('base64') === part.data)
      if (found === undefined) throw new Error('unknown image bytes')
      return { type: 'image', attachment: found.ref }
    }),
  } as never)
  await ctx.plugin(Storage)
  await ctx.plugin(StorageJson, { root: join(root, 'storage') })
  await ctx.plugin(StorageDomain, { backend: 'json' })
  const controller = options.controller === false
    ? undefined
    : await createSessionTestController(ctx, { nativeOpen: false, cwd: root, defaultModelSelection: () => selection })
  vi.spyOn(ctx.logger, 'warn').mockImplementation((message: unknown) => { warnings.push(String(message)) })
  ctx.effect(() => () => { model.releaseAll() })
  const config = { timeZone: TIME_ZONE, deliveryRetries: options.retries ?? 0, deliveryRetryDelayMs: options.retryDelayMs ?? 1 }
  const fiber = await ctx.plugin(Decisions, Decisions.Config.parse(config))
  const service = ctx.decisions
  const store = service.store
  const agent = (sessionId: SessionId = thread): Agent => {
    const found = ctx.agents.get(sessionId)
    if (found === undefined) throw new Error(`thread ${sessionId} is not live`)
    return found
  }
  const fixture: DeliveryFixture = {
    ctx, images, service, store, model, archived, warnings, agent,
    storeSession: async (id, events = [], inheritedEventCount) => {
      await using writer = await ctx.sessionPersistence.create({
        version: SESSION_FORMAT_VERSION, id, createdAt: 1, cwd: root,
        isSeeded: inheritedEventCount !== undefined, delegationDepth: 0,
      }, inheritedEventCount === undefined ? {} : { inheritedEventCount: SessionLogOffset(inheritedEventCount) })
      if (events.length > 0) await writer.append([...events])
      await writer.flush()
    },
    raise: async (sessionId = thread) => await ctx.decisions.store.raiseDecision(sessionId, content(), {}),
    settle: async (sessionId = thread) => {
      const delivery = Reflect.get(ctx.decisions, 'delivery') as { settled: () => Promise<void> }
      for (let round = 0; round < 3; round++) {
        await delivery.settled()
        await ctx.agents.get(sessionId)?.whenIdle()
        await delivery.settled()
        await new Promise<void>((resolve) => { setTimeout(resolve, 0) })
        await ctx.decisions.store.settled()
      }
    },
    chat: async (text, sessionId = thread) => {
      if (controller === undefined) throw new Error('this fixture has no session controller')
      const requestId = brandString<SessionRequestId>(`chat-${text}`)
      await controller.prompt({ requestId, sessionId, mode: 'steer', content: [{ type: 'text', text }] }, new AbortController().signal)
    },
    logged: (sessionId = thread) => agent(sessionId).session.snapshotEvents()
      .flatMap(event => event.type === 'user/message' && event.data.source.kind === 'user'
        && 'rpcId' in event.data.source ? [event.data] : []),
    decision: (item) => {
      const found = ctx.decisions.store.readableItem(item.id)
      if (found?.kind !== 'decision') throw new Error(`${item.id} is not a stored decision`)
      return found
    },
    reload: async () => {
      await fiber.dispose()
      await ctx.plugin(Decisions, Decisions.Config.parse(config))
      return { ...fixture, service: ctx.decisions, store: ctx.decisions.store }
    },
    restart: async (next = {}) => {
      live.delete(ctx)
      await ctx.fiber.dispose()
      return await boot(root, live, next)
    },
  }
  return fixture
}

/**
 * Boot the fixture on a fresh temporary root that the test's teardown removes, with one stored, cold thread.
 * @param options - what to leave out or run before the decisions service starts.
 * @returns the booted fixture.
 */
export async function deliveryFixture(options: BootOptions = {}): Promise<DeliveryFixture> {
  const root = await mkdtemp(join(tmpdir(), 'dsh-decisions-delivery-'))
  const live = new Set<Context>()
  onTestFinished(async () => {
    for (const ctx of live) await ctx.fiber.dispose()
    vi.restoreAllMocks()
    await rm(root, { recursive: true, force: true })
  })
  const fixture = await boot(root, live, options)
  await fixture.storeSession(thread)
  return fixture
}
