// @vitest-environment jsdom
/** Full mount against the released Host and through its upgrade to the archive Host. */
import { useEffect, useState } from 'react'
import { LocaleRuntime } from '@deepseek-ai/dsh-client-locale/client'
import { ConversationViewRegistry } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { PropsRenderSlots } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SessionReference } from '@deepseek-ai/dsh-api-session-controller/client'
import { apply as clientApply, inject } from '../../src/client/index.ts'
import { SlotTestRuntime } from '@deepseek-ai/dsh-client-test-runtime'
import { cleanup, screen } from '@testing-library/react'
import { afterEach, expect, it, onTestFinished, vi } from 'vitest'
import type { DecisionsFollowFrame } from '../../src/host/types.ts'
import { realReleasedActions, archivedDone } from './released-host-fixture.client.ts'
import { SID, summary, threadSummary } from './view-read-fixtures.client.ts'

type ViewName = 'decisions' | 'qa' | 'global'
type TestRootProps = PropsRenderSlots<'conversation.view' | 'main'> & {
  readonly reference: SessionReference
  readonly bound: (show: (view: ViewName) => void) => void
}

function followFrame(items: Extract<DecisionsFollowFrame, { readonly type: 'baseline' }>['items']): DecisionsFollowFrame {
  return { type: 'baseline', threads: [threadSummary()], items: items }
}

function TestFrame({ reference, bound, renderSlot, SessionProvider }: TestRootProps) {
  const [selected, setSelected] = useState<ViewName>('decisions')
  useEffect(() => { bound(setSelected) }, [bound])
  return <>
    <div hidden={selected !== 'decisions'}><SessionProvider session={reference}>
      {renderSlot('conversation.view', { viewRequest: null, completeViewRequest: () => {}, inspectCall: undefined, inspectRequest: undefined, openView: () => {} }, { only: 'decisions' })}
    </SessionProvider></div>
    <div hidden={selected !== 'qa'}><SessionProvider session={reference}>
      {renderSlot('conversation.view', { viewRequest: null, completeViewRequest: () => {}, inspectCall: undefined, inspectRequest: undefined, openView: () => {} }, { only: 'qa' })}
    </SessionProvider></div>
    <div hidden={selected !== 'global'}>{renderSlot('main', {}, { entryKey: 'decisions' })}</div>
  </>
}

async function mounted() {
  const service = realReleasedActions('released', [archivedDone])
  const capabilityProbes = vi.spyOn(service, 'archivedCount')
  const itemRequests = vi.spyOn(service, 'item')
  const firstLost = Promise.withResolvers<void>()
  const live = [summary(1), summary(2, { move: 'thread', state: 'answered' }), summary(3, { move: 'none', state: 'answered' }),
    summary(4, { state: 'closed', move: 'none' }), summary(5, { state: 'dropped', move: 'none' }),
    summary(1, { kind: 'qa', id: 'dui_qa_1' as never }), summary(2, { state: 'dropped', move: 'none', kind: 'qa', id: 'dui_qa_2' as never })]
  const initial = followFrame(live)
  const current = followFrame([])
  service.follow = (signal: AbortSignal) => ({
    async *[Symbol.asyncIterator]() {
      yield initial
      if (service.currentGeneration() === 'released') await firstLost.promise
      yield current
      await new Promise<void>((resolve) => { signal.addEventListener('abort', () => { resolve() }, { once: true }) })
    },
  })
  const runtime = await SlotTestRuntime.create()
  onTestFinished(() => runtime.dispose())
  runtime.remote.provideNamespaces({ decisions: service })
  vi.spyOn(runtime.remote, '$mount').mockResolvedValue(async () => {})
  const locale = new LocaleRuntime(runtime.ctx)
  runtime.ctx.provide('locale', locale)
  runtime.slots.installLocale(locale)
  runtime.ctx.provide('conversation', {} as never)
  runtime.ctx.provide('uiConversation', { views: new ConversationViewRegistry(runtime.ctx) } as never)
  runtime.ctx.provide('uiWorkspace', { openSession: vi.fn() } as never)
  runtime.ctx.provide('layout', {} as never)
  runtime.ctx.provide('sidebarRight', {} as never)
  await runtime.sessions.add({ id: SID, summary: { title: 'Mixed-version thread', displayTitle: 'Mixed-version thread' } })
  const reference = runtime.sessions.retain(SID)
  await reference.ready
  await runtime.root.declare({
    'conversation.view': { kind: 'list', scope: 'session' }, main: { kind: 'keyed', scope: 'root' },
  }, (props) => <TestFrame {...props} reference={reference} bound={register} />)
  let show = (_view: ViewName): void => {}
  const register = (control: (view: ViewName) => void): void => { show = control }
  await runtime.mount({ inject: [...inject], apply: clientApply })
  runtime.renderRoot()
  return {
    service, itemRequests, capabilityProbes,
    show(view: ViewName): void { show(view) },
    restart() {
      service.completeDone()
      service.setGeneration('current')
      firstLost.reject(Object.assign(new Error('Host generation changed'), { code: 'gateway/carrier-lost' }))
    },
  }
}

afterEach(cleanup)

it('shows Archive in an empty archive scope when the reconnect probe finishes after the rows render', async () => {
  const b = await mounted()
  b.show('qa')
  await screen.findByRole('textbox', { name: 'Follow up on Q1…' })
  const probe = Promise.withResolvers<Awaited<ReturnType<typeof b.service.archivedCount>>>()
  b.capabilityProbes.mockReturnValueOnce(probe.promise)
  b.restart()
  await vi.waitFor(() => { expect(b.capabilityProbes).toHaveBeenCalledTimes(2) })
  expect(screen.queryByRole('button', { name: 'Archive Q1' })).toBeNull()
  probe.resolve({ ok: true, value: { decision: 1, qa: 0, log: 0 } })
  await screen.findByRole('button', { name: 'Archive Q1' })
  expect(screen.queryByRole('button', { name: /^Archived/u })).toBeNull()
})

it('renders the released Host without archive controls or an object-form crash, then upgrades in place', async () => {
  const rejections: string[] = []
  const onRejection = (reason: unknown): void => { rejections.push(String(reason)) }
  process.on('unhandledRejection', onRejection)
  onTestFinished(() => { process.off('unhandledRejection', onRejection) })
  const b = await mounted()
  await screen.findByRole('heading', { level: 2, name: 'D1. Decision 1' })
  expect(screen.getByText('D3 · A')).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Archive D1' })).toBeNull()
  expect(screen.queryByRole('button', { name: /^Archived/u })).toBeNull()
  expect(b.itemRequests.mock.calls.every(call => typeof call[0] === 'string')).toBe(true)
  expect(b.capabilityProbes).toHaveBeenCalledOnce()

  b.show('qa')
  await screen.findByRole('textbox', { name: 'Follow up on Q1…' })
  expect(screen.queryByRole('button', { name: 'Archive Q1' })).toBeNull()
  expect(screen.queryByRole('button', { name: /^Archived/u })).toBeNull()
  b.show('global')
  await screen.findByRole('button', { name: 'D1. Decision 1' })
  expect(screen.queryByRole('button', { name: 'Archive D1' })).toBeNull()

  b.restart()
  b.show('decisions')
  await screen.findByRole('button', { name: 'Archive D1' })
  expect(screen.queryByText(/Carried out/u)).toBeNull()
  await screen.findByRole('button', { name: 'Archived (1)' })
  expect(b.itemRequests.mock.calls.some(call => JSON.stringify(call[0]) === JSON.stringify({ id: 'dui_3', withArchive: true }))).toBe(true)
  expect(rejections).toEqual([])
})
