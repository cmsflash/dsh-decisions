import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  BrowserFixture, CHAT, clickGuard, gatedReply, importedDecision, importedQuestion, markerGeometry,
  plainParagraph, textReply, toolReply,
} from './harness.ts'
import type { DecisionRecord, ImportedDecision, ImportedQuestion, ThreadView } from '../../src/host/types.ts'
import type { ModelReply, SessionListValue } from './harness.ts'
import type { Locator, Page } from 'playwright'
import { writeFixtureImage } from './image.fixture.ts'
import { COLLAPSE_DURATION_MS } from '../../src/client/page/collapse-motion.ts'

interface SeedOptions {
  readonly decisions?: ImportedDecision[]
  readonly questions?: ImportedQuestion[]
  readonly touch?: boolean
  readonly initialScript?: ModelReply[]
  readonly leaveRunning?: boolean
  readonly restarting?: boolean
  readonly mermaid?: boolean
}

let fixture: BrowserFixture
let serial = 0

beforeEach((context) => { fixture = new BrowserFixture(context) })

afterEach(async () => {
  const errors = fixture.consoleErrors ?? []
  if (fixture.task.task.result?.state === 'fail' && fixture.page) {
    console.error(`[browser failure DOM]\n${(await fixture.page.locator('body').innerText()).slice(0, 8000)}`)
    await fixture.page.screenshot({ path: `${fixture.home}/failure.png`, fullPage: true }).catch(() => {})
  }
  if (fixture.home) await fixture.stop()
  expect(errors).toEqual([])
})

async function seeded({ decisions = [], questions = [], touch = false, initialScript, leaveRunning = false, restarting = false, mermaid = false }: SeedOptions = {}) {
  await fixture.start({ touch, restarting, mermaid })
  if (initialScript) fixture.model.script = initialScript
  const title = `Browser T${++serial}`
  const sessionId = await fixture.newThread(title)
  await fixture.import(sessionId, { decisions, questions })
  await fixture.prompt(sessionId, 'Initialize the browser fixture.')
  await fixture.waitModel('Initialize the browser fixture.')
  if (!leaveRunning) await expect.poll(async () => {
    const list = await fixture.api<SessionListValue>('session/list', { _request: {} })
    return list.items.find(item => item.sessionId === sessionId)?.running
  }).toBe(false)
  await fixture.openThread(title, fixture.page, touch)
  return { sessionId, title }
}

async function cardBox(root: Page | Locator) {
  const box = await root.locator('[data-composer-card]').boundingBox()
  if (!box) throw new Error('No visible composer card')
  return box
}

async function archiveAlignment(root: Locator, summary = false): Promise<void> {
  await root.evaluate(async (element) => {
    let left = Number.NaN
    let stable = 0
    for (let frames = 0; frames < 120 && stable < 4; frames += 1) {
      const next = element.getBoundingClientRect().left
      stable = next === left ? stable + 1 : 0
      left = next
      await new Promise(requestAnimationFrame)
    }
  })
  const measured = await root.evaluate((element, isSummary) => {
    const icon = element.querySelector<HTMLElement>('[data-archive-control]')
    const heading = element.querySelector<HTMLElement>(isSummary ? '[aria-expanded]' : 'h2, [data-qa-entry] strong')
    if (!icon || !heading) throw new Error('Missing an archive icon or its first heading line')
    const range = document.createRange()
    range.selectNodeContents(heading.firstElementChild ?? heading)
    const lines = range.getClientRects()
    const declaredLineHeight = Number.parseFloat(getComputedStyle(heading).lineHeight)
    const maximumLineHeight = Number.isFinite(declaredLineHeight) ? Math.max(24, declaredLineHeight * 2) : 24
    const line = [...lines].find(candidate => candidate.height <= maximumLineHeight) ?? lines[0] ?? heading.getBoundingClientRect()
    const box = icon.getBoundingClientRect()
    const scope = element.closest('[data-decisions-view], [data-qa-view], [data-decisions-page]') ?? element
    const firstLineCenter = line.y + line.height / 2
    const iconCenter = box.y + box.height / 2
    const scopeBox = scope.getBoundingClientRect()
    return {
      delta: Math.abs(firstLineCenter - iconCenter),
      firstLineCenter, iconCenter,
      firstLineRight: line.x + line.width,
      left: scopeBox.left, right: scopeBox.right, viewport: innerWidth,
      documentWidth: document.documentElement.scrollWidth,
      headingPadding: getComputedStyle(heading).paddingRight,
      row: element.getAttribute('data-decision') ?? element.getAttribute('data-qa') ?? element.getAttribute('data-item-id') ?? element.getAttribute('data-page-item'),
    }
  }, summary)
  console.log(`[archive geometry ${summary ? 'collapsed' : 'expanded'}] ${JSON.stringify(measured)}`)
  expect(measured.delta).toBeLessThanOrEqual(2)
  expect(measured.left).toBeGreaterThanOrEqual(0)
  expect(measured.right).toBeLessThanOrEqual(measured.viewport)
  expect(measured.firstLineRight).toBeLessThanOrEqual(measured.right)
  expect(measured.documentWidth).toBeLessThanOrEqual(measured.viewport)
  expect(measured.headingPadding).toBe('0px')
}

async function bbox(locator: Locator) {
  const box = await locator.boundingBox()
  if (box === null) throw new Error('Expected the row or marker to be visible for geometry measurement')
  return box
}

async function expectStableLanding(page: Page, row: Locator, answer: () => Promise<void>): Promise<void> {
  const pane = page.locator('[data-decisions-page] > div')
  const clip = await pane.evaluate(el => {
    const { x, y } = el.getBoundingClientRect()
    return { x, y, width: el.clientWidth, height: el.clientHeight }
  })
  // Pause on insertion so a slow screenshot cannot accidentally compare two already-settled frames.
  const landing = await row.evaluateHandle((item, duration) => {
    const host = item.closest('[data-decisions-page]')!
    const held: Animation[] = []
    const observer = new MutationObserver(() => {
      if (!item.hasAttribute('data-collapse-animating')) return
      observer.disconnect()
      for (const animation of host.getAnimations({ subtree: true })) {
        if (animation.effect?.getTiming().duration !== duration) continue
        animation.pause()
        animation.currentTime = duration - 10
        held.push(animation)
      }
    })
    observer.observe(item, { attributes: true, attributeFilter: ['data-collapse-animating'] })
    return { held, observer }
  }, COLLAPSE_DURATION_MS)
  try {
    await answer()
    await page.waitForFunction(({ held }) => held.length > 0 && held.every(a => a.playState === 'paused'), landing)
    await pane.locator('[data-collapse-overlay]').waitFor({ state: 'detached' })
    await expect.poll(() => row.evaluate(el => el.getAnimations({ subtree: true })
      .some(animation => animation.playState === 'running'))).toBe(false)
    const before = await page.screenshot({ clip })
    await landing.evaluate(({ held }) => { for (const animation of held) animation.finish() })
    await expect.poll(() => row.getAttribute('data-collapse-animating')).toBeNull()
    const after = await page.screenshot({ clip })
    expect(before.equals(after), 'the last animation frame and the settled list must look identical').toBe(true)
  } finally {
    await landing.evaluate(({ observer }) => observer.disconnect())
    await landing.dispose()
  }
}

async function touchDiagnostics(page: Page, stage: string): Promise<void> {
  const diagnostics = await page.evaluate(() => {
    const scope = document.querySelector<HTMLElement>('[data-decisions-view], [data-qa-view], [data-decisions-page]')
    const tabs = document.querySelector<HTMLElement>('[data-conversation-tabs]')
    const subject = scope ?? tabs ?? document.body
    const elements = new Set<HTMLElement>([document.body, document.documentElement, subject])
    for (let node: HTMLElement | null = subject; node !== null; node = node.parentElement) elements.add(node)
    for (const selector of ['header', '[class*="frame"]', '[data-conversation-tabs]']) {
      const element = document.querySelector<HTMLElement>(selector)
      if (element) elements.add(element)
    }
    return {
      horizontal: {
        bodyLeft: document.body.scrollLeft, documentLeft: document.documentElement.scrollLeft,
        documentWidth: document.documentElement.scrollWidth, windowX: scrollX,
        viewport: visualViewport ? { pageLeft: visualViewport.pageLeft, offsetLeft: visualViewport.offsetLeft, width: visualViewport.width, scale: visualViewport.scale } : null,
      },
      elements: [...elements].map(element => {
        const style = getComputedStyle(element)
        const rect = element.getBoundingClientRect()
        return {
          tag: element.tagName, className: element.className, left: rect.left, right: rect.right, width: rect.width,
          transform: style.transform, position: style.position, overflowX: style.overflowX, overflowY: style.overflowY,
          scrollSnapType: style.getPropertyValue('scroll-snap-type'),
          scrollLeft: element.scrollLeft, scrollWidth: element.scrollWidth, clientWidth: element.clientWidth,
        }
      }),
    }
  })
  console.log(`[touch DOM ${stage}] ${JSON.stringify(diagnostics)}`)
}

const MERMAID_DIAGRAM = '```mermaid\ngraph LR\n A --> B\n C --> D\n```'

async function expectFence(root: Locator, diagram: boolean): Promise<void> {
  const nested = root.locator('.md-code-block')
  const fence = await nested.count() === 0 ? root : nested.first()
  await fence.scrollIntoViewIfNeeded()
  if (diagram) {
    await fence.locator('.dsh-mermaid svg').waitFor({ state: 'visible', timeout: 30_000 })
    await fence.locator('pre').filter({ hasText: 'graph LR' }).waitFor({ state: 'hidden', timeout: 30_000 })
    expect(await fence.getByText('graph LR', { exact: false }).count()).toBe(0)
  } else {
    await fence.locator('pre').waitFor({ state: 'visible', timeout: 30_000 })
    expect(await fence.locator('pre').textContent()).toContain('graph LR')
    expect(await root.locator('.dsh-mermaid').count()).toBe(0)
  }
  expect(await root.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
  const document = root.locator('xpath=ancestor::*[@data-item-document][1]')
  if (await document.count()) expect(await document.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
  if (diagram) {
    const widths = await fence.evaluate(node => ({
      allowed: node.getBoundingClientRect().width,
      actual: node.querySelector('svg')?.getBoundingClientRect().width ?? Infinity,
    }))
    expect(widths.actual).toBeLessThanOrEqual(widths.allowed + 1)
  }
}

describe('Decisions browser suite', () => {
  it('renders ordered badge-free tabs, plain count lines and bordered items', async () => {
    const { sessionId } = await seeded({
      decisions: [
        importedDecision(1, 'Which registry holds the eval images?', {
          comment: { author: 'Rin', date: 'Jan 14', url: 'https://example.com/comment', text: 'Please pick one.' },
          options: [
            { letter: 'A', text: 'Keep GitHub', draftReply: 'Stay.' },
            { letter: 'B', text: 'Move to Artifact Registry', irreversible: true },
            { letter: 'C', text: 'Mirror to both' },
          ],
          followUps: [
            { index: 1, question: 'How long does the move take?', answer: 'About two hours.' },
            { index: 2, question: 'Which follow-up is still owed by the Billing thread?' },
          ],
          urgency: { tier: 'low' },
        }),
        importedDecision(2, 'Launch the Friday run?', { urgency: { tier: 'now' }, waitingOn: 'Billing' }),
      ],
      questions: [importedQuestion(1, 'What is ISTIO?', 'A **service mesh**.')],
    })
    const page = fixture.page
    expect((await page.getByRole('tab').allTextContents()).slice(0, 4)).toEqual(['Chat', 'Decisions', 'Q&A', 'Trajectory'])
    expect(await page.locator('[data-conversation-tabs]').getByText(/\d+/u).count()).toBe(0)
    expect(await page.locator('[data-conversation-tabs] [aria-label*="decisions waiting on you"], [data-conversation-tabs] [aria-label^="Questions:"]').count()).toBe(0)
    await fixture.openTab('Decisions')
    await expect.poll(() => page.locator('[data-view-count="decisions"]').textContent()).toBe('Open decisions: 2')
    const item = page.locator('[data-decision="D1"]')
    expect(await item.locator('h2').textContent()).toBe('D1. Which registry holds the eval images?')
    expect(await item.innerText()).toContain('Rin, Jan 14')
    expect(await item.innerText()).toContain('Options.')
    const options = item.locator('[data-option]')
    expect(await options.count()).toBe(3)
    expect(await options.evaluateAll(rows => rows.map(row => Math.round(row.getBoundingClientRect().height)))).toEqual([44, 44, 44])
    expect(await options.first().evaluate(row => [getComputedStyle(row).userSelect, getComputedStyle(row).cursor])).toEqual(['none', 'pointer'])
    const list = options.first().locator('xpath=ancestor::ul[1]')
    expect(await list.evaluate(element => getComputedStyle(element).borderTopStyle)).toBe('solid')
    expect(await list.evaluate(element => getComputedStyle(element).borderTopLeftRadius)).toBe('12px')
    expect(await list.locator('textarea[placeholder="Say something else…"]').count()).toBe(1)
    await plainParagraph(page, '[data-view-count="decisions"]', '[data-decision="D2"] p')
    await fixture.openTab('Q&A')
    await expect.poll(() => page.locator('[data-view-count="qa"]').textContent()).toBe('Live questions: 1')
    await plainParagraph(page, '[data-view-count="qa"]', '[data-qa="Q1"] p')

    const emptyTitle = 'Browser empty counts'
    const emptyId = await fixture.newThread(emptyTitle)
    await fixture.prompt(emptyId, 'Initialize the empty count view.')
    await fixture.waitModel('Initialize the empty count view.')
    await fixture.openThread(emptyTitle)
    await fixture.openTab('Decisions')
    expect(await page.locator('[data-view-count="decisions"]').count()).toBe(0)
    await fixture.openTab('Q&A')
    expect(await page.locator('[data-view-count="qa"]').count()).toBe(0)
    expect((await fixture.thread(sessionId)).items).toHaveLength(3)
  })

  it('answer and read retraction keep the marker in place and deliver exact messages', async () => {
    const { sessionId } = await seeded({
      decisions: [importedDecision(1, 'Choose the rollout option'), importedDecision(2, 'Choose the follow-up option')],
    })
    const page = fixture.page
    await fixture.openTab('Decisions')
    const item = page.locator('[data-decision="D1"]')
    await item.locator('[data-option="A"]').scrollIntoViewIfNeeded()
    const before = (await item.boundingBox())!.y
    await item.locator('[data-option="A"]').dblclick()
    const marker = item.locator('[data-marker="answered"]')
    await marker.waitFor({ timeout: 30_000 })
    expect(await item.getAttribute('data-state')).toBe('answered')
    await expect.poll(() => page.locator('[data-view-count="decisions"]').textContent()).toBe('Open decisions: 1')
    expect(Math.abs((await item.boundingBox())!.y - before)).toBeLessThanOrEqual(1)
    expect(await page.evaluate(() => String(getSelection()))).toBe('')
    await fixture.waitModel('D1: A')
    await fixture.waitDelivery(sessionId, 'read')
    const view = await fixture.thread(sessionId)
    expect(decision(view, 1).answers.map(answer => answer.words)).toEqual(['A'])
    await clickGuard(page)
    await marker.click()
    await item.locator('[data-option="A"]').waitFor({ timeout: 30_000 })
    await expect.poll(() => page.locator('[data-view-count="decisions"]').textContent()).toBe('Open decisions: 2')
    expect(Math.abs((await item.boundingBox())!.y - before)).toBeLessThanOrEqual(1)
    await fixture.waitModel('D1 retracted from A')

    const typed = 'Use "both"\nfor Friday'
    const other = page.locator('[data-decision="D2"]')
    const input = other.locator('textarea[placeholder="Say something else…"]')
    await input.fill(typed)
    await input.press('Enter')
    await other.locator('[data-marker="answered"]').waitFor({ timeout: 30_000 })
    await fixture.waitModel(`D2: "${typed}"`)
    expect(await other.locator('textarea[placeholder="Say something else…"]').count()).toBe(0)
    expect(fakemodelRequests(fixture)).toBe(4)
  })

  it('Q&A composer matches chat, keeps drafts, and lists only the scripted record_question', async () => {
    const { sessionId } = await seeded({
      questions: [
        importedQuestion(1, 'What is ISTIO?', 'A service mesh.', [{ index: 1, question: 'Does it work on ARM?' }]),
        importedQuestion(2, 'Why did the gateway return 502?'),
      ],
    })
    await fixture.requireSeam()
    const page = fixture.page
    const chat = page.locator('[data-composer-card] [contenteditable="true"]').first()
    await chat.fill('Keep this chat draft')
    const chatBox = await cardBox(page)
    await fixture.openTab('Q&A')
    await expect.poll(() => page.locator('[data-view-count="qa"]').textContent()).toBe('Live questions: 2')
    expect(await page.locator('[data-qa="Q1"]').innerText()).toMatch(/Q1 \(.+\)\./u)
    expect(await page.locator('[data-qa="Q1"]').innerText()).toContain('A. A service mesh.')
    const mode = page.locator('[data-composer-mode="decisions-qa"]')
    await mode.waitFor({ timeout: 30_000 })
    await expect.poll(async () => JSON.stringify(await cardBox(mode))).toBe(JSON.stringify(chatBox))
    const editor = mode.locator('[contenteditable="true"]')
    expect(await editor.getAttribute('aria-label')).toBe('Ask a question…')
    expect(await mode.locator('[data-slot="conversation.input.model"]').count()).toBe(1)
    expect(await mode.locator('[data-slot="conversation.input.permission"]').count()).toBe(1)
    expect(await mode.locator('[data-slot="conversation.input.plan"]').count()).toBe(1)
    expect(await mode.getByRole('button', { name: 'Send message', exact: true }).count()).toBe(1)
    expect(await mode.locator('[data-composer-file-input]').count()).toBe(0)
    const text = 'How does rollback work?'
    const held = gatedReply(toolReply('record_question', { words: text, asked_at: '2026-12-01T23:00:00-08:00' }))
    fixture.model.script = [held, textReply()]
    await editor.fill(text)
    await editor.press('Enter')
    await fixture.waitModel(`QA: "${text}"`)
    expect(await page.locator('[data-qa]').count()).toBe(2)
    held.gate.release()
    await page.locator('[data-qa="Q3"]').waitFor({ timeout: 30_000 })
    await expect.poll(() => page.locator('[data-view-count="qa"]').textContent()).toBe('Live questions: 3')
    await fixture.openTab('Chat')
    expect(await page.getByRole('textbox', { name: CHAT, exact: true }).textContent()).toBe('Keep this chat draft')
    expect((await fixture.thread(sessionId)).items.filter(item => item.kind === 'qa')).toHaveLength(3)
  })

  it('unread retraction removes the queued answer and delivers neither message', async () => {
    const initial = gatedReply()
    const { sessionId } = await seeded({
      decisions: [importedDecision(1, 'Retract before the model reads')],
      initialScript: [initial, textReply()], leaveRunning: true,
    })
    const page = fixture.page
    await fixture.openTab('Decisions')
    const item = page.locator('[data-decision="D1"]')
    await item.locator('[data-option="A"]').click()
    const marker = item.locator('[data-marker="answered"]')
    await marker.waitFor({ timeout: 30_000 })
    await fixture.waitDelivery(sessionId, 'sent')
    await clickGuard(page)
    await marker.click()
    await item.locator('[data-option="A"]').waitFor({ timeout: 30_000 })
    initial.gate.release()
    await expect.poll(async () => {
      const list = await fixture.api<SessionListValue>('session/list', { _request: {} })
      return list.items.find(item => item.sessionId === sessionId)?.running
    }).toBe(false)
    const view = await fixture.thread(sessionId)
    const answer = decision(view, 1).answers[0]!
    expect(answer.cancel?.kind).toBe('undone')
    expect(fixture.model.contains('D1: A')).toBe(false)
    expect(fixture.model.contains('D1 retracted from A')).toBe(false)
  })

  it('decision follow-up records immediately and answer_question resolves D3.1 in place', async () => {
    await seeded({ decisions: [importedDecision(1, 'First choice'), importedDecision(2, 'Second choice'), importedDecision(3, 'Third choice')] })
    const page = fixture.page
    await fixture.openTab('Decisions')
    const item = page.locator('[data-decision="D3"]')
    const text = 'How long does the move take?'
    const held = gatedReply(toolReply('answer_question', { id: 'D3.1', answer: 'About two hours, mostly CI changes.' }))
    fixture.model.script = [held, textReply()]
    const follow = item.locator('textarea[placeholder="Ask a follow-up…"]')
    await follow.fill(text)
    await follow.press('Enter')
    await fixture.waitModel(`D3 follow-up: "${text}"`)
    const entry = item.locator('[data-follow-up="1"]')
    await entry.waitFor({ timeout: 30_000 })
    expect(await entry.innerText()).not.toContain('A. About two hours')
    await expect.poll(() => item.getAttribute('data-state')).toBe('open')
    held.gate.release()
    await expect.poll(() => entry.innerText()).toContain('A. About two hours, mostly CI changes.')
    await expect.poll(() => item.getAttribute('data-state')).toBe('open')
  })

  it('update_decision acting removes the answered decision from the view at once', async () => {
    await seeded({ decisions: [importedDecision(1, 'Publish the rollout')] })
    const page = fixture.page
    await fixture.openTab('Decisions')
    const item = page.locator('[data-decision="D1"]')
    fixture.model.script = [
      toolReply('update_decision', { id: 'D1', action: 'acting', consequence: 'Publishing the rollout.' }),
      toolReply('update_decision', { id: 'D1', action: 'done', consequence: 'Published the rollout.' }),
      textReply(),
    ]
    await item.locator('[data-option="A"]').click()
    await fixture.waitModel('D1: A')
    await expect.poll(() => item.count(), { timeout: 30_000 }).toBe(0)
    expect(await page.locator('[data-view-count="decisions"]').count()).toBe(0)
    expect(await page.getByText('None.', { exact: true }).count()).toBe(1)
  })

  it('auto-loads decisions-md for top-level threads and detached Reports while keeping attached Reports opt-in', async () => {
    const { mkdir, writeFile } = await import('node:fs/promises')
    const path = await import('node:path')
    await fixture.start()
    const skill = path.join(fixture.home, 'agents/skills/decisions-md')
    await mkdir(skill, { recursive: true })
    await writeFile(path.join(skill, 'SKILL.md'), [
      '---', 'name: decisions-md',
      'description: Keep user-only questions as decisions and Q&A.',
      '---', '',
      'Use `raise_decision` for a user-only decision with concrete options.',
    ].join('\n'))
    const decisionTools = ['answer_question', 'drop_items', 'log_call', 'raise_decision', 'read_decisions', 'record_answer', 'record_question', 'restore_question', 'revise_decision', 'update_decision']
    type RecordedRequest = (typeof fixture.model.requests)[number]
    const toolNamesOf = (request: RecordedRequest): string[] =>
      (request.body?.tools ?? []).map(tool => tool.function?.name ?? tool.name ?? '').sort()
    const textOf = (request: RecordedRequest): string =>
      (request.body?.messages ?? []).map(message => typeof message.content === 'string'
        ? message.content : (message.content ?? []).map(part => part.text ?? '').join('')).join('\n')

    const topTitle = 'Top-level auto-load'
    const topId = await fixture.newThread(topTitle, { enableTools: false })
    const detachedTitle = 'Detached auto-load'
    const detachedId = await fixture.newThread(detachedTitle, { enableTools: false })
    const attachedTitle = 'Attached opt-in'
    const attachedId = await fixture.newThread(attachedTitle, { enableTools: false })
    await fixture.api('workspace/setSessionParent', { request: { sessionId: detachedId, parentSessionId: topId } })
    await fixture.api('workspace/setSessionAttachment', { request: { sessionId: detachedId, parentSessionId: topId, attachment: 'detached' } })
    await fixture.api('workspace/setSessionParent', { request: { sessionId: attachedId, parentSessionId: topId } })

    fixture.model.script = [
      toolReply('raise_decision', {
        title: 'Raised automatically on step 1', context: 'Auto-loaded on top-level thread.',
        options: [{ text: 'Proceed', draft_reply: 'Proceeding.' }, { text: 'Wait' }],
        recommendation: { option: 'A', reason: 'Tools and skill are ready on step 1.' },
      }),
      textReply(),
    ]
    await fixture.prompt(topId, 'Raise D1 immediately on top-level thread.')
    await fixture.waitModel('Raise D1 immediately on top-level thread.')
    await expect.poll(() => fixture.model.requests.length).toBeGreaterThanOrEqual(2)
    expect(toolNamesOf(fixture.model.requests[0]!)).toEqual(expect.arrayContaining(decisionTools))
    expect(textOf(fixture.model.requests[0]!)).toContain('<skill_content name="decisions-md">')
    await expect.poll(async () => (await fixture.api<SessionListValue>('session/list', { _request: {} })).items.find(item => item.sessionId === topId)?.running).toBe(false)
    await fixture.openThread(topTitle)
    await fixture.openTab('Decisions')
    await fixture.page.getByText('D1. Raised automatically on step 1', { exact: true }).waitFor({ timeout: 30_000 })

    const beforeDetached = fixture.model.requests.length
    fixture.model.script = [textReply('Detached received skill.')]
    await fixture.prompt(detachedId, 'Check detached report auto-load.')
    await fixture.waitModel('Check detached report auto-load.')
    const detachedReq = fixture.model.requests[beforeDetached]!
    expect(toolNamesOf(detachedReq)).toEqual(expect.arrayContaining(decisionTools))
    expect(textOf(detachedReq)).toContain('<skill_content name="decisions-md">')
    await expect.poll(async () => (await fixture.api<SessionListValue>('session/list', { _request: {} })).items.find(item => item.sessionId === detachedId)?.running).toBe(false)
    await fixture.openThread(detachedTitle)
    await fixture.openTab('Decisions')
    await fixture.page.getByText('None.', { exact: true }).waitFor({ timeout: 30_000 })

    const beforeAttachedWarmup = fixture.model.requests.length
    fixture.model.script = [textReply('Attached stayed opt-in.')]
    await fixture.prompt(attachedId, 'Initial attached report turn.')
    await fixture.waitModel('Initial attached report turn.')
    const attachedWarmup = fixture.model.requests[beforeAttachedWarmup]!
    expect(toolNamesOf(attachedWarmup).filter(name => decisionTools.includes(name))).toEqual([])
    expect(textOf(attachedWarmup)).not.toContain('<skill_content name="decisions-md">')
    await expect.poll(async () => (await fixture.api<SessionListValue>('session/list', { _request: {} })).items.find(item => item.sessionId === attachedId)?.running).toBe(false)
    await fixture.openThread(attachedTitle)
    await fixture.openTab('Decisions')
    await fixture.page.getByText('This thread keeps no decisions here.', { exact: true }).waitFor({ timeout: 30_000 })

    const beforeAttached = fixture.model.requests.length
    fixture.model.script = [
      toolReply('skill', { name: 'decisions-md' }),
      toolReply('raise_decision', {
        title: 'Raised through the real skill loader', context: 'The fixture skill is loaded.',
        options: [{ text: 'Proceed', draft_reply: 'Proceeding.' }, { text: 'Wait' }],
        recommendation: { option: 'A', reason: 'The nine-tool contract is active.' },
      }),
      textReply(),
    ]
    await fixture.prompt(attachedId, 'Load decisions-md before raising the decision.')
    await fixture.waitModel('Load decisions-md before raising the decision.')
    await expect.poll(() => fixture.model.requests.length).toBeGreaterThanOrEqual(beforeAttached + 3)
    const attachedFirst = fixture.model.requests[beforeAttached]!
    const attachedSecond = fixture.model.requests[beforeAttached + 1]!
    expect(toolNamesOf(attachedFirst).filter(name => decisionTools.includes(name))).toEqual([])
    expect(textOf(attachedFirst)).not.toContain('<skill_content name="decisions-md">')
    expect(attachedSecond.body!.messages!.flatMap(message => message.tool_calls ?? []).map(call => call.function.name)).toEqual(['skill'])
    expect(toolNamesOf(attachedSecond)).toEqual(expect.arrayContaining(decisionTools))
    await expect.poll(async () => (await fixture.api<SessionListValue>('session/list', { _request: {} })).items.find(item => item.sessionId === attachedId)?.running).toBe(false)
    await fixture.openThread(attachedTitle)
    await fixture.openTab('Decisions')
    await fixture.page.getByText('D1. Raised through the real skill loader', { exact: true }).waitFor({ timeout: 30_000 })
  }, 90_000)

  it('Q&A composer keeps the session permission and model controls interactive', async () => {
    await seeded({ questions: [importedQuestion(1, 'Existing question')] })
    await fixture.requireSeam()
    const page = fixture.page
    await fixture.openTab('Q&A')
    const mode = page.locator('[data-composer-mode="decisions-qa"]')
    await mode.waitFor({ timeout: 30_000 })
    const permission = mode.locator('[data-slot="conversation.input.permission"]')
    const permissionTrigger = permission.getByRole('button')
    const before = await permissionTrigger.getAttribute('aria-label')
    const target = before?.includes('Read Only') ? 'Workspace Write' : 'Read Only'
    await permissionTrigger.click()
    await page.getByRole('menuitem', { name: target, exact: true }).click()
    await expect.poll(() => permissionTrigger.getAttribute('aria-label')).toBe(`Access mode, current: ${target}`)
    const model = mode.locator('[data-slot="conversation.input.model"]')
    const modelTrigger = model.getByRole('button')
    const menu = page.locator('[data-model-menu]')
    await modelTrigger.click()
    await menu.getByText('Model', { exact: true }).click()
    await menu.getByTitle('Browser Fake 2', { exact: true }).click()
    await expect.poll(() => modelTrigger.textContent()).toContain('Browser Fake 2')
    await modelTrigger.click()
    await menu.getByText('Effort', { exact: true }).click()
    await menu.getByRole('menuitemradio', { name: 'High', exact: true }).click()
    await expect.poll(() => modelTrigger.textContent()).toContain('High')
    const text = 'Which model answers this?'
    const editor = mode.locator('[contenteditable="true"]')
    await editor.fill(text)
    await editor.press('Enter')
    await fixture.waitModel(`QA: "${text}"`)
    const request = fixture.model.requests.find(candidate =>
      (candidate.body?.messages ?? []).some(message => message.role === 'user'
        && (typeof message.content === 'string'
          ? message.content
          : (message.content ?? []).map(part => part.text ?? '').join('')) === `QA: "${text}"`))
    expect(request?.body).toMatchObject({ model: 'fake-2', reasoning_effort: 'high' })
  })

  it('390px touch Q&A composer keeps the chat card, session controls, and separate drafts', async () => {
    await seeded({ questions: [importedQuestion(1, 'Touch question')], touch: true })
    await fixture.requireSeam()
    const page = fixture.page
    const chat = page.locator('[data-composer-card] [contenteditable="true"]').first()
    await chat.fill('Touch chat draft')
    const chatBox = await cardBox(page)
    await fixture.openTab('Q&A', page, true)
    const mode = page.locator('[data-composer-mode="decisions-qa"]')
    await mode.waitFor({ timeout: 30_000 })
    const qaBox = await cardBox(mode)
    expect(Math.abs(qaBox.width - chatBox.width)).toBeLessThanOrEqual(1)
    expect(Math.abs(qaBox.height - chatBox.height)).toBeLessThanOrEqual(1)
    expect(Math.abs(qaBox.y - chatBox.y)).toBeLessThanOrEqual(1)
    expect(qaBox.x).toBeGreaterThanOrEqual(0)
    expect(qaBox.x + qaBox.width).toBeLessThanOrEqual(390)
    const editor = mode.locator('[contenteditable="true"]')
    expect(await editor.getAttribute('aria-label')).toBe('Ask a question…')
    expect(await editor.evaluate(element => getComputedStyle(element).fontSize)).toBe('16px')
    expect(await mode.locator('[data-slot="conversation.input.model"]').count()).toBe(1)
    expect(await mode.locator('[data-slot="conversation.input.permission"]').count()).toBe(1)
    expect(await mode.locator('[data-slot="conversation.input.plan"]').count()).toBe(1)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await editor.fill('Touch Q&A draft')
    await mode.getByRole('button', { name: 'Send message', exact: true }).tap()
    await fixture.waitModel('QA: "Touch Q&A draft"')
    await fixture.openTab('Chat', page, true)
    expect(await page.getByRole('textbox', { name: CHAT, exact: true }).textContent()).toBe('Touch chat draft')
  })

  it('a failed Q&A send keeps its text and shows the composer toast', async () => {
    await seeded({ questions: [importedQuestion(1, 'Existing question', 'Existing answer.')] })
    await fixture.requireSeam()
    const page = fixture.page
    await fixture.openTab('Q&A')
    await page.route('**/api/decisions/ask', async route => {
      await route.fulfill({
        status: 200, contentType: 'application/json',
        body: JSON.stringify({ type: 'server-response', rpcId: 'browser-failure', result: { ok: false, error: { code: 'browser/deliberate', message: 'Deliberate test failure.' } } }),
      })
    })
    const editor = fixture.page.locator('[data-composer-mode="decisions-qa"] [contenteditable="true"]')
    await editor.fill('Keep this failed question')
    await editor.press('Enter')
    await page.getByText('Could not send the question. Try again.', { exact: true }).waitFor({ timeout: 30_000 })
    expect(await editor.innerText()).toBe('Keep this failed question')
    expect(fixture.model.contains('QA: "Keep this failed question"')).toBe(false)
  })

  it('Q&A mode stays in the main column beside a fullscreen embedded chat', async () => {
    const { title } = await seeded({
      questions: [importedQuestion(1, 'Main-column question')],
      initialScript: [toolReply('subagent', { description: 'Sidebar chat proof', prompt: 'Reply done and call no tools.', name: 'sidebar-proof' })],
    })
    await fixture.requireSeam()
    const page = fixture.page
    await fixture.openTab('Q&A')
    const switcher = page.getByRole('button', { name: `Switch subagent: ${title}`, exact: true })
    if (!await switcher.count()) {
      console.log('[browser] SKIP fullscreen chat: no subagent switcher is available in this composition')
      fixture.task.skip('no subagent switcher is available')
    }
    await switcher.click()
    const opener = page.getByRole('button', { name: /Open .+ in sidebar$/u }).first()
    if (!await opener.count()) {
      console.log('[browser] SKIP fullscreen chat: the subagent row exposes no sidebar chat opener')
      fixture.task.skip('the subagent row exposes no sidebar chat opener')
    }
    await opener.click()
    await page.locator('[data-sidebar-chat]').waitFor({ timeout: 30_000 })
    await page.getByRole('button', { name: 'Fullscreen', exact: true }).click()
    await page.locator('[data-rightbar-fullscreen]').waitFor({ timeout: 30_000 })
    const qaInputs = page.getByRole('textbox', { name: 'Ask a question…', exact: true })
    expect(await qaInputs.count()).toBe(1)
    expect(await page.locator('[data-composer-mode="decisions-qa"]').count()).toBe(1)
    expect(await page.locator('[data-sidebar-chat] [data-composer-mode]').count()).toBe(0)
    expect(await page.locator('[data-sidebar-chat]').getByRole('textbox', { name: CHAT, exact: true }).count()).toBe(1)
  })

  it('global page groups rows, answers by id, filters Q&A and lists read-only archives', async () => {
    await fixture.start()
    const rows = [
      {
        title: 'Page manager', decisions: [importedDecision(1, 'Manager choose rollout', { urgency: { tier: 'now' } }), importedDecision(2, 'Wait for evaluation', { waitingOn: 'Evaluation' })],
        questions: [importedQuestion(1, 'Manager CPU limit?')],
      },
      {
        title: 'Page report', decisions: [importedDecision(1, 'Report choose rollout')],
        questions: [importedQuestion(1, 'Report CPU limit?')],
      },
      {
        title: 'Archived decisions', decisions: [importedDecision(1, 'Archived rollout')],
        questions: [importedQuestion(1, 'Archived question?', 'Archived answer.')],
      },
    ]
    const ids = []
    for (const row of rows) {
      const sessionId = await fixture.newThread(row.title)
      await fixture.import(sessionId, { decisions: row.decisions, questions: row.questions })
      const initial = `Initialize ${row.title}.`
      await fixture.prompt(sessionId, initial)
      await fixture.waitModel(initial)
      await expect.poll(async () => (await fixture.api<SessionListValue>('session/list', { _request: {} })).items.find(item => item.sessionId === sessionId)?.running).toBe(false)
      ids.push(sessionId)
    }
    const manager = ids[0]!
    const report = ids[1]!
    const archived = ids[2]!
    for (const [sessionId, prompt, answer] of [
      [manager, 'Answer the manager Q1.', 'Sixteen worker nodes.'],
      [report, 'Answer the report Q1.', 'ARM has sixty-four cores.'],
    ] as const) {
      fixture.model.script = [toolReply('answer_question', { id: 'Q1', answer }), textReply()]
      await fixture.prompt(sessionId, prompt)
      await fixture.waitModel(prompt)
      await expect.poll(async () => (await fixture.api<SessionListValue>('session/list', { _request: {} })).items.find(item => item.sessionId === sessionId)?.running).toBe(false)
    }
    await fixture.api('workspace/setSessionParent', { request: { sessionId: report, parentSessionId: manager } })
    await fixture.api('workspace/archiveSession', { request: { sessionId: archived } })
    const page = fixture.page
    await fixture.openGlobal()
    expect(await page.evaluate(() => {
      const content = document.querySelector('[data-decisions-page]')?.firstElementChild?.firstElementChild
      if (!(content instanceof HTMLElement)) throw new Error('Missing the global page content')
      document.documentElement.setAttribute('data-platform', 'darwin')
      content.style.setProperty('--dsh-frame-top-clearance', '52px')
      const padding = getComputedStyle(content).paddingTop
      document.documentElement.removeAttribute('data-platform')
      content.style.removeProperty('--dsh-frame-top-clearance')
      return padding
    })).toBe('80px')
    await expect.poll(() => page.getByText('3 open in 2 threads; 1 waiting on a Report').count()).toBe(1)
    expect(await page.locator('[data-page-item]').count()).toBe(3)
    const managerView = await fixture.thread(manager)
    const itemId = decision(managerView, 1).id
    let row = page.locator(`[data-page-item="${itemId}"]`)
    await row.getByRole('button', { name: 'D1. Manager choose rollout', exact: true }).click()
    await row.locator('[data-option="A"]').waitFor({ timeout: 30_000 })
    const before = (await bbox(row)).y
    await row.locator('[data-option="A"]').click()
    await row.locator('[data-marker="answered"]').waitFor({ timeout: 30_000 })
    expect(await page.locator(`[data-page-item="${itemId}"]`).count()).toBe(1)
    expect(Math.abs((await bbox(row)).y - before)).toBeLessThanOrEqual(1)
    expect(await row.locator('[data-marker]').getAttribute('aria-label')).toBe('Retract the answer A to D1')
    if (process.env.DSH_BROWSER_MEASURE === '1') console.log(`[marker global 1280 ${fixture.checkout}] ${JSON.stringify(await markerGeometry(row))}`)
    await expect.poll(() => page.getByText('2 open in 2 threads; 1 waiting on a Report').count()).toBe(1)
    await clickGuard(page)
    await row.locator('[data-marker="answered"]').click()
    await row.locator('[data-option="A"]').waitFor({ timeout: 30_000 })
    await expect.poll(() => page.getByText('3 open in 2 threads; 1 waiting on a Report').count()).toBe(1)
    await fixture.api('decisions/drop', { request: { itemId } })
    await expect.poll(() => row.count()).toBe(0)
    await fixture.api('decisions/restore', { request: { itemId } })
    await expect.poll(() => row.count()).toBe(1)

    const reportView = await fixture.thread(report)
    const reportId = decision(reportView, 1).id
    const reportRow = page.locator(`[data-page-item="${reportId}"]`)
    await reportRow.getByRole('button', { name: 'D1. Report choose rollout', exact: true }).click()
    await expect.poll(() => reportRow.getByText('Report choose rollout context.').count()).toBe(1)
    expect(await reportRow.locator('xpath=..').evaluate(element => element.style.getPropertyValue('--page-depth'))).toBe('1')
    await page.getByText('Archived threads (1)', { exact: true }).click()
    const archivedId = decision(await fixture.thread(archived), 1).id
    const archivedRow = page.locator(`[data-page-item="${archivedId}"]`)
    await archivedRow.getByRole('button', { name: 'D1. Archived rollout', exact: true }).click()
    await expect.poll(() => archivedRow.getByText('Restore the thread to answer.').count()).toBe(1)
    expect(await archivedRow.locator('[data-option]').count()).toBe(0)

    await page.getByRole('tab', { name: 'Q&A', exact: true }).click()
    await expect.poll(() => page.getByText('Live questions: 2; threads: 2; with new answers: 2').count()).toBe(1)
    await page.getByRole('searchbox', { name: 'Search questions and answers' }).fill('sixty-four')
    await expect.poll(() => page.getByRole('button', { name: 'Q1. Report CPU limit?', exact: true }).count()).toBe(1)
    expect(await page.getByRole('button', { name: /Manager worker/ }).count()).toBe(0)
    await page.getByRole('button', { name: 'Q1. Report CPU limit?', exact: true }).click()
    await expect.poll(() => page.getByText('ARM has sixty-four cores.').count()).toBe(1)
    expect(await page.getByText('Sixteen worker nodes.').count()).toBe(0)
    await page.getByRole('button', { name: 'Open in thread', exact: true }).click()
    await page.locator('[data-conversation-tabs]').waitFor({ timeout: 30_000 })
    expect(await page.getByRole('tab', { name: 'Chat', exact: true }).getAttribute('aria-selected')).toBe('true')
    expect(await page.locator('[data-qa-view]').count()).toBe(0)

    await fixture.openThread('Page manager')
    await fixture.openTab('Decisions')
    const include = page.getByRole('switch', { name: 'Include Reports', exact: true })
    await include.click()
    await expect.poll(() => include.getAttribute('aria-checked')).toBe('true')
    await expect.poll(() => page.getByRole('heading', { name: 'Reports', exact: true }).count()).toBe(1)
    await expect.poll(() => page.getByText('Report choose rollout').count()).toBeGreaterThan(0)
    const item = page.locator(`[data-item-id="${itemId}"]`)
    await item.locator('[data-option="A"]').click()
    await item.locator('[data-marker="answered"]').waitFor({ timeout: 30_000 })
    if (process.env.DSH_BROWSER_MEASURE === '1') console.log(`[marker thread 1280 ${fixture.checkout}] ${JSON.stringify(await markerGeometry(item))}`)
  }, 90_000)

  it('390px touch rows keep 44px targets with no overflow or paint under Back', async () => {
    await fixture.start({ touch: true })
    const sessionId = await fixture.newThread('Touch global')
    await fixture.import(sessionId, {
      decisions: Array.from({ length: 14 }, (_, index) => importedDecision(index + 1, `Touch decision ${index + 1}`)),
    })
    const archived = await fixture.newThread('Touch archived')
    await fixture.import(archived, { decisions: [importedDecision(1, 'Archived touch decision')] })
    await fixture.api('workspace/archiveSession', { request: { sessionId: archived } })
    const page = fixture.page
    await fixture.openGlobal(page, true)
    expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true)
    const firstId = decision(await fixture.thread(sessionId), 1).id
    const firstRow = page.locator(`[data-page-item="${firstId}"]`)
    await firstRow.getByRole('button', { name: 'D1. Touch decision 1', exact: true }).tap()
    expect(await firstRow.getByRole('button', { name: 'Open in thread', exact: true }).evaluate(row => row.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44)
    expect(await page.getByRole('button', { name: 'Waiting on me', exact: true }).evaluate(row => row.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44)
    expect(await page.getByRole('button', { name: 'All open', exact: true }).evaluate(row => row.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44)
    expect(await firstRow.locator('[data-option="A"]').evaluate(row => row.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44)
    await firstRow.locator('[data-option="A"]').tap()
    await firstRow.locator('[data-marker="answered"]').waitFor({ timeout: 30_000 })
    if (process.env.DSH_BROWSER_MEASURE === '1') console.log(`[marker global 390 ${fixture.checkout}] ${JSON.stringify(await markerGeometry(firstRow))}`)
    await page.getByText('Archived threads (1)', { exact: true }).tap()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    expect(await page.locator('[data-page-item]').evaluateAll(items => items.flatMap(item => [...item.querySelectorAll('*')].filter(node => {
      if (node.childElementCount || !(node.textContent ?? '').trim()) return false
      const rect = node.getBoundingClientRect()
      return rect.width > 0 && (rect.left < 0 || rect.right > innerWidth)
    }).map(node => ({ id: item.getAttribute('data-page-item'), text: node.textContent, rect: node.getBoundingClientRect().toJSON() }))))).toEqual([])
    const visibleCovered = () => page.evaluate(() => {
      const button = [...document.querySelectorAll('button')].find(element => element.getAttribute('aria-label') === 'Back')
      const scroller = [...document.querySelectorAll('div')].find(element => element.scrollHeight > element.clientHeight + 50 && getComputedStyle(element).overflowY !== 'visible')
      if (!button || !scroller) return ['missing Back or scroller']
      const br = button.getBoundingClientRect()
      const sr = scroller.getBoundingClientRect()
      const covered = []
      for (const node of document.querySelectorAll('article[data-page-item] *')) {
        if (node.childElementCount || !(node.textContent ?? '').trim()) continue
        const rect = node.getBoundingClientRect()
        const ix = Math.max(0, Math.min(rect.right, br.right) - Math.max(rect.left, br.left))
        const iy = Math.max(0, Math.min(rect.bottom, br.bottom, sr.bottom) - Math.max(rect.top, br.top, sr.top))
        if (ix > 0 && iy > 0) covered.push(node.textContent.trim().slice(0, 40))
      }
      return covered
    })
    expect(await visibleCovered()).toEqual([])
    await page.setViewportSize({ width: 390, height: 460 })
    for (const pixels of [300, 600, 1200] as const) {
      const before = await page.evaluate((pixels: number) => {
        const scroller = [...document.querySelectorAll('div')].find(element => element.scrollHeight > element.clientHeight + 50 && getComputedStyle(element).overflowY !== 'visible')
        const position = scroller?.scrollTop ?? 0
        if (scroller) scroller.scrollTop += pixels
        return position
      }, pixels)
      expect(before).toBeGreaterThanOrEqual(0)
      expect(await visibleCovered()).toEqual([])
    }
  }, 90_000)

  it('390px touch decisions keep marker and input targets usable in place', async () => {
    await seeded({ decisions: [importedDecision(1, 'Touch response')], touch: true })
    const page = fixture.page
    await fixture.openTab('Decisions', page, true)
    const item = page.locator('[data-decision="D1"]')
    const option = item.locator('[data-option="A"]')
    expect(await option.evaluate(row => row.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44)
    const follow = item.locator('textarea[placeholder="Ask a follow-up…"]')
    expect(await follow.evaluate(element => getComputedStyle(element).fontSize)).toBe('16px')
    expect(await follow.evaluate(element => element.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44)
    await option.scrollIntoViewIfNeeded()
    const before = (await item.boundingBox())!.y
    await option.tap()
    const marker = item.locator('[data-marker="answered"]')
    await marker.waitFor({ timeout: 30_000 })
    expect(await marker.evaluate(element => element.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44)
    await expect.poll(async () => Math.abs((await item.boundingBox())!.y - before)).toBeLessThanOrEqual(1)
    if (process.env.DSH_BROWSER_MEASURE === '1') console.log(`[marker top 390 ${fixture.checkout}] ${JSON.stringify({ before, after: (await item.boundingBox())!.y })}`)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    expect(await page.locator('[data-decision]').evaluateAll(items => items.filter(row => row.scrollWidth > row.clientWidth).length)).toBe(0)
    if (process.env.DSH_BROWSER_MEASURE === '1') console.log(`[marker thread 390 ${fixture.checkout}] ${JSON.stringify(await markerGeometry(item))}`)
  })

  it.each([false, true])('global markers hold the row top at natural height (touch: %s)', async (touch) => {
    const { sessionId } = await seeded({ decisions: [importedDecision(1, 'Height parent 1'), importedDecision(2, 'Height parent 2')], touch })
    const page = fixture.page
    await fixture.openGlobal(page, touch)
    const summaries = await fixture.thread(sessionId)
    const firstId = decision(summaries, 1).id
    const secondId = decision(summaries, 2).id
    const first = page.locator(`[data-page-item="${firstId}"]`)
    const second = page.locator(`[data-page-item="${secondId}"]`)
    const legacy = await page.addStyleTag({ content: '[data-page-item] { margin: 0; }' })
    const collapsedBefore = await bbox(first)
    const collapsedNextBefore = await bbox(second)
    await legacy.evaluate(style => { style.parentNode?.removeChild(style) })
    const collapsed = await bbox(first)
    const collapsedNext = await bbox(second)
    const pageScrollTop = () => page.evaluate(() => [window.scrollY, document.querySelector<HTMLElement>('.page_pageScroll')?.scrollTop ?? 0])
    const scrollBefore = await pageScrollTop()
    console.log(`[collapsed row comparison] ${JSON.stringify({ touch, before: { height: collapsedBefore.height, nextGap: collapsedNextBefore.y - collapsedBefore.y - collapsedBefore.height }, after: { height: collapsed.height, nextGap: collapsedNext.y - collapsed.y - collapsed.height } })}`)
    if (touch) await first.getByRole('button', { name: 'D1. Height parent 1', exact: true }).tap()
    else await first.getByRole('button', { name: 'D1. Height parent 1', exact: true }).click()
    await first.locator('[data-option="A"]').waitFor({ timeout: 30_000 })
    await page.evaluate(async () => { await document.fonts.ready; await new Promise<void>(resolve => { requestAnimationFrame(() => { resolve() }) }) })
    const before = await bbox(first)
    const nextBefore = await bbox(second)
    if (touch) await first.locator('[data-option="A"]').tap()
    else await first.locator('[data-option="A"]').click()
    const marker = first.locator('[data-marker="answered"]')
    await marker.waitFor()
    await page.evaluate(async () => { await document.fonts.ready; await new Promise<void>(resolve => { requestAnimationFrame(() => { resolve() }) }) })
    const markerBox = await bbox(marker)
    const target = touch ? 44 : 24
    const after = await bbox(first)
    const next = await bbox(second)
    const heading = await bbox(first.locator('xpath=preceding-sibling::*[1]'))
    expect(Math.abs(after.height - target)).toBeLessThanOrEqual(1)
    expect(Math.abs(markerBox.height - target)).toBeLessThanOrEqual(1)
    expect(Math.abs(after.y - before.y)).toBeLessThanOrEqual(1)
    expect(Math.abs(markerBox.y - heading.y - heading.height - 16)).toBeLessThanOrEqual(1)
    expect(Math.abs(next.y - (markerBox.y + markerBox.height) - 32)).toBeLessThanOrEqual(1)
    expect(await pageScrollTop()).toEqual(scrollBefore)
    expect(await page.locator('[data-decisions-page] [data-held-space]').count()).toBe(0)
    console.log(`[global marker geometry] ${JSON.stringify({ touch, target, before: { height: before.height, top: before.y, nextTop: nextBefore.y }, after: { height: after.height, top: after.y, nextTop: next.y, spaceAbove: markerBox.y - heading.y - heading.height, spaceBelow: next.y - markerBox.y - markerBox.height, scroll: await pageScrollTop() } })}`)
    await (touch ? second.getByRole('button', { name: 'D2. Height parent 2', exact: true }).tap() : second.getByRole('button', { name: 'D2. Height parent 2', exact: true }).click())
    const secondBefore = await bbox(second)
    await expect.poll(() => second.locator('[data-option="B"]').count()).toBe(1)
    if (touch) await second.locator('[data-option="B"]').tap()
    else await second.locator('[data-option="B"]').click()
    const secondMarker = second.locator('[data-marker="answered"]')
    await secondMarker.waitFor()
    await page.evaluate(async () => { await document.fonts.ready; await new Promise<void>(resolve => { requestAnimationFrame(() => { resolve() }) }) })
    const together = await bbox(secondMarker)
    const firstAgain = await bbox(marker)
    expect(Math.abs(together.height - target)).toBeLessThanOrEqual(1)
    expect(Math.abs(together.y - secondBefore.y)).toBeLessThanOrEqual(1)
    expect(Math.abs(together.y - firstAgain.y - firstAgain.height - 32)).toBeLessThanOrEqual(1)
    expect(await pageScrollTop()).toEqual(scrollBefore)
    console.log(`[adjacent global markers] ${JSON.stringify({ touch, first: firstAgain, second: together, gap: together.y - firstAgain.y - firstAgain.height, secondTopChange: together.y - secondBefore.y })}`)
    await clickGuard(page)
    await marker.click()
    await first.locator('[data-option="A"]').waitFor({ timeout: 30_000 })
    await page.evaluate(async () => { await document.fonts.ready; await new Promise<void>(resolve => { requestAnimationFrame(() => { resolve() }) }) })
    await expect.poll(async () => (await bbox(first)).height).toBeCloseTo(before.height, 0)
    expect(Math.abs((await bbox(first)).y - before.y)).toBeLessThanOrEqual(1)
    expect(Math.abs((await bbox(second)).y - nextBefore.y)).toBeLessThanOrEqual(1)
    expect(await pageScrollTop()).toEqual(scrollBefore)
  })

  it('measures the real gap between two thread markers for the global-row rule', async () => {
    await seeded({ decisions: [importedDecision(1, 'Thread marker 1'), importedDecision(2, 'Thread marker 2')] })
    const page = fixture.page
    await fixture.openTab('Decisions')
    await page.locator('[data-decision="D1"]').locator('[data-option="A"]').click()
    await clickGuard(page)
    await page.locator('[data-decision="D2"]').locator('[data-option="B"]').click()
    await expect.poll(() => page.locator('[data-decisions-view] [data-marker="answered"]').count()).toBe(2)
    const markers = page.locator('[data-decisions-view] [data-marker="answered"]')
    const first = await bbox(markers.first())
    const second = await bbox(markers.last())
    console.log(`[thread marker gap] ${JSON.stringify({ first, second, gap: second.y - (first.y + first.height) })}`)
  })

  it('loads local Markdown images in a decision follow-up and a Q&A answer within the item width', async () => {
    await fixture.start({ touch: true })
    const file = await writeFixtureImage(fixture.home)
    const title = `Browser T${++serial}`
    const sessionId = await fixture.newThread(title)
    await fixture.import(sessionId, {
      decisions: [importedDecision(1, 'Show the saved diagram', {
        context: 'A local answer diagram supplied by the file service.',
        followUps: [{ index: 1, question: 'What is shown below?', answer: `![Follow-up figure](<${file}>)` }],
      })],
      questions: [importedQuestion(1, 'Where is the diagram?', `![QA figure](<${file}>)`)],
    })
    await fixture.prompt(sessionId, 'Initialize the browser fixture.')
    await fixture.waitModel('Initialize the browser fixture.')
    await expect.poll(async () => (await fixture.api<SessionListValue>('session/list', { _request: {} })).items.find(item => item.sessionId === sessionId)?.running).toBe(false)
    const page = fixture.page
    await fixture.openThread(title, page, true)
    await fixture.openTab('Decisions', page, true)
    const followed = page.getByRole('img', { name: 'Follow-up figure' })
    await expect.poll(() => followed.evaluate(image => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
    expect(await followed.evaluate(image => (image as HTMLImageElement).naturalWidth)).toBe(512)
    expect(await followed.getAttribute('src')).toContain('/api/file?path=')
    expect(await followed.evaluate(image => getComputedStyle(image).maxWidth)).toBe('100%')
    expect(await page.locator('[data-decision="D1"]').evaluate(item => item.scrollWidth <= item.clientWidth)).toBe(true)
    await fixture.openTab('Q&A', page, true)
    const question = page.getByRole('img', { name: 'QA figure' })
    await expect.poll(() => question.evaluate(image => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
    expect(await page.locator('[data-qa="Q1"]').evaluate(item => item.scrollWidth <= item.clientWidth)).toBe(true)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  })

  it('displays images attached via record_question and answer_question in the Q&A view', async () => {
    await fixture.start()
    const file = await writeFixtureImage(fixture.home)
    const title = `Browser T${++serial}`
    const sessionId = await fixture.newThread(title)
    fixture.model.script = [
      toolReply('record_question', {
        words: 'What does this diagram show?',
        asked_at: '2026-12-01T23:00:00-08:00',
        images: [file],
      }),
      toolReply('answer_question', {
        id: 'Q1',
        answer: 'It shows the pipeline.',
        answer_images: [file],
      }),
      textReply('Recorded and answered with images.'),
    ]
    await fixture.prompt(sessionId, 'QA with attached images.')
    await fixture.waitModel('QA with attached images.')
    await expect.poll(async () => (await fixture.api<SessionListValue>('session/list', { _request: {} })).items.find(item => item.sessionId === sessionId)?.running).toBe(false)
    const page = fixture.page
    await fixture.openThread(title, page)
    await fixture.openTab('Q&A', page)
    const strips = page.locator('[data-qa="Q1"] [data-images]')
    await expect.poll(() => strips.count()).toBe(2)
    const thumbs = page.locator('[data-qa="Q1"] [data-images] img')
    await expect.poll(() => thumbs.count()).toBe(2)
    for (const index of [0, 1]) {
      const thumb = thumbs.nth(index)
      await expect.poll(() => thumb.evaluate(image => (image as HTMLImageElement).naturalWidth)).toBe(512)
      expect(await thumb.getAttribute('alt')).toBe('fixture-diagram.png')
      const tabs = page.context().pages().length
      await thumb.click()
      const preview = page.locator('dialog[open]')
      await preview.waitFor({ timeout: 3000 })
      const full = preview.locator('img')
      const width = await full.evaluate(el => el.clientWidth)
      expect(width).toBeGreaterThan(64)
      await preview.getByText('+', { exact: true }).click()
      await expect.poll(async () => Math.abs(await full.evaluate(el => el.clientWidth) - width * 2)).toBeLessThanOrEqual(2)
      await preview.getByText('+', { exact: true }).click()
      await expect.poll(async () => Math.abs(await full.evaluate(el => el.clientWidth) - width * 3)).toBeLessThanOrEqual(2)
      await full.hover()
      await page.mouse.wheel(240, 0)
      await expect.poll(() => full.evaluate(el => el.parentElement?.scrollLeft)).toBeGreaterThan(0)
      expect(page.context().pages().length).toBe(tabs)
      const [original] = await Promise.all([page.waitForEvent('popup'), preview.locator('a').click()])
      await original.locator('img').waitFor()
      await original.close()
      if (index === 0) await page.keyboard.press('Escape')
      else await preview.getByText('×').click()
      await preview.waitFor({ state: 'hidden' })
      expect(await thumb.evaluate(el => el.parentElement === document.activeElement)).toBe(true)
      await thumb.click()
      await page.mouse.click(2, 2)
      await preview.waitFor({ state: 'hidden', timeout: 3000 })
    }
  })

  for (const touch of [false, true]) {
    it(`renders the real Mermaid plugin in both views and global content (touch: ${touch})`, async () => {
      await seeded({
        touch,
        mermaid: true,
        decisions: [importedDecision(1, 'Diagram in context', {
          context: MERMAID_DIAGRAM,
          followUps: [{ index: 1, question: 'What follows?', answer: MERMAID_DIAGRAM }],
        })],
        questions: [importedQuestion(1, 'Which relationship is shown?', MERMAID_DIAGRAM)],
      })
      const page = fixture.page
      await fixture.openTab('Decisions', page, touch)
      await expectFence(page.locator('[data-decision="D1"] .md-code-block').first(), true)
      await expectFence(page.locator('[data-follow-up="1"]'), true)
      await fixture.openTab('Q&A', page, touch)
      await expectFence(page.locator('[data-qa="Q1"]'), true)
      await fixture.openGlobal(page, touch)
      const toggle = page.getByRole('button', { name: 'D1. Diagram in context', exact: true })
      if (touch) await toggle.tap()
      else await toggle.click()
      await expectFence(page.locator('[data-page-item] .md-code-block').first(), true)
      const qaTab = page.getByRole('tab', { name: 'Q&A', exact: true })
      if (touch) await qaTab.tap()
      else await qaTab.click()
      const qaToggle = page.getByRole('button', { name: 'Q1. Which relationship is shown?', exact: true })
      if (touch) await qaToggle.tap()
      else await qaToggle.click()
      await expectFence(page.locator('[data-page-item]').filter({ hasText: 'Which relationship is shown?' }).locator('.md-code-block').first(), true)
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    })
  }

  it('renders Mermaid in an archived Q&A through the Host archive flow', async () => {
    await seeded({
      mermaid: true, questions: [importedQuestion(1, 'Which relationship is shown?', MERMAID_DIAGRAM)],
    })
    const page = fixture.page
    await fixture.openTab('Q&A')
    const requests = fakemodelRequests(fixture)
    await page.getByRole('button', { name: 'Archive Q1', exact: true }).click()
    const disclosure = page.getByRole('button', { name: 'Archived (1)', exact: true })
    await disclosure.waitFor({ state: 'visible', timeout: 30_000 })
    await disclosure.click()
    const row = page.locator('[data-archive-item]').filter({ has: page.getByRole('button', { name: 'Restore Q1', exact: true }) })
    await row.getByRole('button', { name: 'Q1. Which relationship is shown?', exact: true }).click()
    await expectFence(row.locator('[data-qa-entry="Q1"]'), true)
    expect(fakemodelRequests(fixture)).toBe(requests)
  }, 90_000)

  it.each([{ touch: false, label: 'desktop' }, { touch: true, label: 'touch' }])('keeps archive bodies in the item document column: $label', async ({ touch }) => {
    const { sessionId } = await seeded({
      decisions: [importedDecision(1, 'Archive section choice'), importedDecision(2, 'Live comparison item')],
      questions: [importedQuestion(1, 'Archived relationship?'), importedQuestion(2, 'Live relationship?')], touch,
    })
    const page = fixture.page
    const hit = async (locator: Locator): Promise<void> => { if (touch) await locator.tap(); else await locator.click() }
    await fixture.openTab('Decisions', page, touch)
    await hit(page.getByRole('button', { name: 'Archive D1', exact: true }))
    await hit(page.getByRole('button', { name: 'Archived (1)', exact: true }))
    await archiveColumns(page.locator('[data-decision="D2"]'), page.getByRole('region', { name: 'Archived', exact: true }))

    await fixture.openTab('Q&A', page, touch)
    await hit(page.getByRole('button', { name: 'Archive Q1', exact: true }))
    await hit(page.getByRole('button', { name: 'Archived (1)', exact: true }))
    await archiveColumns(page.locator('[data-qa="Q2"]'), page.getByRole('region', { name: 'Archived', exact: true }))

    const report = await fixture.newThread('Archive column report')
    await fixture.import(report, { decisions: [importedDecision(1, 'Report archive'), importedDecision(2, 'Report comparison item')] })
    await fixture.api('workspace/setSessionParent', { request: { sessionId: report, parentSessionId: sessionId } })
    await fixture.openTab('Decisions', page, touch)
    await page.getByRole('switch', { name: 'Include Reports', exact: true }).click()
    const reportChoice = page.locator('[data-decision="D1"]').filter({ hasText: 'Report archive' })
    await reportChoice.waitFor({ state: 'visible', timeout: 30_000 })
    await hit(reportChoice.getByRole('button', { name: 'Archive D1', exact: true }))
    const reportArchive = page.locator(`[data-archive-scope="${report}"]`).locator('..')
    await hit(reportArchive.getByRole('button', { name: 'Archived (1)', exact: true }))
    await archiveColumns(page.locator('[data-decision="D2"]').filter({ hasText: 'Report comparison item' }), reportArchive)

    await fixture.openGlobal(page, touch)
    await hit(page.getByRole('button', { name: 'Archived items (2)', exact: true }))
    await archiveColumns(page.locator('[data-page-item]').filter({ hasText: 'Live comparison item' }), page.getByRole('region', { name: 'Archived items', exact: true }))
    await hit(page.getByRole('tab', { name: 'Q&A', exact: true }))
    await hit(page.getByRole('button', { name: 'Archived items (1)', exact: true }))
    await archiveColumns(page.locator('[data-page-item]').filter({ hasText: 'Live relationship?' }), page.getByRole('region', { name: 'Archived items', exact: true }))
  }, 90_000)

  it('keeps the Mermaid fence as a readable code block without the Mermaid plugin', async () => {
    await seeded({
      decisions: [importedDecision(1, 'Diagram without the plugin', { context: MERMAID_DIAGRAM })],
      questions: [importedQuestion(1, 'Which relationship is shown?', MERMAID_DIAGRAM)],
    })
    const page = fixture.page
    await fixture.openTab('Decisions')
    await expectFence(page.locator('[data-decision="D1"] .md-code-block').first(), false)
    await fixture.openTab('Q&A')
    await expectFence(page.locator('[data-qa="Q1"]'), false)
  })

  it('Host restart recovers open thread and global views without a document reload', async () => {
    const { sessionId, title } = await seeded({
      decisions: [importedDecision(1, 'Survive the restart'), importedDecision(2, 'Remain open')], restarting: true,
    })
    const threadPage = fixture.page
    await fixture.openTab('Decisions')
    await expect.poll(() => threadPage.locator('[data-view-count="decisions"]').textContent()).toBe('Open decisions: 2')
    const globalPage = await fixture.newPage({ restarting: true })
    await fixture.openGlobal(globalPage)
    await globalPage.locator('[data-page-item]').first().waitFor({ timeout: 30_000 })
    const documents: string[][] = []
    const reopens: string[][] = []
    for (const [index, page] of [threadPage, globalPage].entries()) {
      documents[index] = []
      reopens[index] = []
      page.on('request', request => { if (request.resourceType() === 'document') documents[index]!.push(request.url()) })
      page.on('websocket', socket => socket.on('framesent', frame => {
        if (typeof frame.payload === 'string' && frame.payload.includes('decisions/follow')) reopens[index]!.push(frame.payload)
      }))
    }
    await fixture.host.stop()
    await fixture.host.start()
    for (const page of [threadPage, globalPage]) {
      await page.getByText('Live updates stopped. Reconnecting…', { exact: true }).waitFor({ state: 'detached', timeout: 30_000 })
      await page.getByText('The catalog is disconnected. These rows may be stale.', { exact: true }).waitFor({ state: 'detached', timeout: 30_000 })
    }
    fixture.model.script = [toolReply('raise_decision', {
      title: 'Raised after restart', context: 'The replacement Host is running.',
      options: [{ text: 'Proceed', draft_reply: 'Proceeding.' }, { text: 'Wait' }],
      recommendation: { option: 'A', reason: 'The view recovered.' },
    }), textReply()]
    await fixture.prompt(sessionId, 'Raise the post-restart decision.')
    await fixture.waitModel('Raise the post-restart decision.')
    await expect.poll(async () => (await fixture.api<SessionListValue>('session/list', { _request: {} })).items.find(item => item.sessionId === sessionId)?.running).toBe(false)
    await expect.poll(() => threadPage.locator('[data-view-count="decisions"]').textContent()).toBe('Open decisions: 3')
    await threadPage.getByText('D3. Raised after restart', { exact: true }).waitFor({ timeout: 30_000 })
    await expect.poll(() => globalPage.getByText('3 open in 1 threads; 0 waiting on a Report').count()).toBe(1)
    expect(documents.flat()).toEqual([])
    expect(reopens[0]!.length).toBeGreaterThan(0)
    expect(reopens[1]!.length).toBeGreaterThan(0)
    await fixture.openThread(title)
  }, 90_000)

  it('without composer modes Q&A has no bottom input and chat stays ordinary', async () => {
    const { sessionId } = await seeded({ questions: [importedQuestion(1, 'Base question', 'Base answer.')] })
    await fixture.requireNoSeam()
    const page = fixture.page
    await fixture.openTab('Q&A')
    await page.locator('[data-qa="Q1"]').waitFor({ timeout: 30_000 })
    await expect.poll(() => page.locator('[data-view-count="qa"]').textContent()).toBe('Live questions: 1')
    expect(await page.locator('[data-composer-mode="decisions-qa"]').count()).toBe(0)
    expect(await page.getByRole('textbox', { name: 'Ask a question…', exact: true }).count()).toBe(0)
    expect(await page.locator('textarea[placeholder="Follow up on Q1…"]').count()).toBe(1)
    const chat = page.locator('[data-composer-card] [contenteditable="true"]').first()
    expect(await chat.getAttribute('aria-label')).toBe(CHAT)
    const typed = 'plain chat remains plain chat'
    await chat.fill(typed)
    await chat.press('Enter')
    await fixture.waitModel(typed)
    expect(fixture.model.contains(`QA: "${typed}"`)).toBe(false)
    expect((await fixture.thread(sessionId)).items.filter(item => item.kind === 'qa')).toHaveLength(1)
  })

  it('tab switches at 100 ms work, while the second click of a double-click sends one answer', async () => {
    await seeded({ decisions: [importedDecision(1, 'Fast tabs'), importedDecision(2, 'Double-click choice')] })
    const page = fixture.page
    await fixture.openTab('Decisions')
    const first = page.locator('[data-decision="D1"]')
    await first.locator('[data-option="A"]').click()
    await first.locator('[data-marker="answered"]').waitFor({ timeout: 30_000 })
    const sent = Date.now()
    await page.waitForTimeout(100)
    await page.getByRole('tab', { name: 'Chat', exact: true }).click()
    const switched = Date.now() - sent
    await expect.poll(() => page.getByRole('tab', { name: 'Chat', exact: true }).getAttribute('aria-selected')).toBe('true')
    expect(switched).toBeLessThan(400)
    console.log(`[click timing thread->Chat] ${JSON.stringify({ delayMs: switched })}`)
    await fixture.openTab('Decisions')
    await first.locator('[data-marker="answered"]').waitFor({ timeout: 30_000 })
    await page.locator('[data-decision="D2"]').locator('[data-option="B"]').dblclick()
    await page.locator('[data-decision="D2"]').locator('[data-marker="answered"]').waitFor({ timeout: 30_000 })
    await fixture.waitModel('D2: B')
    await expect.poll(() => page.locator('[data-decision="D1"]').getAttribute('data-state')).toBe('answered')
    await expect.poll(() => page.locator('[data-decision="D2"]').getAttribute('data-state')).toBe('answered')
    expect(fakemodelRequests(fixture)).toBe(3)
  })

  it('the global page Q&A tab responds 100 ms after a row answer without retracting it', async () => {
    const { sessionId } = await seeded({ decisions: [importedDecision(1, 'Global tab timing')] })
    const page = fixture.page
    await fixture.openGlobal()
    const id = decision(await fixture.thread(sessionId), 1).id
    const row = page.locator(`[data-page-item="${id}"]`)
    await row.getByRole('button', { name: 'D1. Global tab timing', exact: true }).click()
    await row.locator('[data-option="A"]').click()
    await row.locator('[data-marker="answered"]').waitFor({ timeout: 30_000 })
    const sent = Date.now()
    await page.waitForTimeout(100)
    await page.getByRole('tab', { name: 'Q&A', exact: true }).click()
    const switched = Date.now() - sent
    await expect.poll(() => page.getByRole('tab', { name: 'Q&A', exact: true }).getAttribute('aria-selected')).toBe('true')
    expect(switched).toBeLessThan(400)
    console.log(`[click timing global->Q&A] ${JSON.stringify({ delayMs: switched })}`)
    await page.getByRole('tab', { name: 'Decisions', exact: true }).click()
    await expect.poll(() => row.locator('[data-marker="answered"]').count()).toBe(1)
    expect(decision(await fixture.thread(sessionId), 1).answers[0]?.words).toBe('A')
    expect(fakemodelRequests(fixture)).toBe(2)
  })
  it.each([
    { kind: 'decision', global: false, label: 'D1', tab: 'Decisions' },
    { kind: 'qa', global: false, label: 'Q1', tab: 'Q&A' },
    { kind: 'decision', global: true, label: 'D1', tab: 'Decisions' },
    { kind: 'qa', global: true, label: 'Q1', tab: 'Q&A' },
  ] as const)('archives and restores a $kind without waking the thread (global: $global)', async ({ kind, global, label, tab }) => {
    const { sessionId } = await seeded({
      decisions: [importedDecision(1, 'Archive without a turn')],
      questions: [importedQuestion(1, 'Archive question without a turn?')],
    })
    const page = fixture.page
    const requestCount = fakemodelRequests(fixture)
    const targetId = (await fixture.thread(sessionId)).items.find(item => item.kind === kind && item.number === 1)?.id ?? ''
    expect(targetId).not.toBe('')
    if (global) {
      await fixture.openGlobal()
      if (tab === 'Q&A') await page.getByRole('tab', { name: 'Q&A', exact: true }).click()
    }
    else await fixture.openTab(tab)
    await page.getByRole('button', { name: `Archive ${label}`, exact: true }).first().click()
    await expect.poll(() => page.getByRole('button', { name: global ? 'Archived items (1)' : 'Archived (1)', exact: true }).count()).toBe(1)
    expect(fakemodelRequests(fixture)).toBe(requestCount)
    await expect.poll(async () => (await fixture.api<SessionListValue>('session/list', { _request: {} })).items.find(item => item.sessionId === sessionId)?.running).toBe(false)
    await page.getByRole('button', { name: global ? 'Archived items (1)' : 'Archived (1)', exact: true }).click()
    await page.getByRole('button', { name: `Restore ${label}`, exact: true }).click()
    await expect.poll(() => page.locator(`[data-item-id="${targetId}"], [data-page-item="${targetId}"]`).count()).toBeGreaterThan(0)
    await expect.poll(() => page.evaluate(() => document.activeElement?.textContent ?? '')).toContain(label)
    await expect.poll(() => page.getByRole('button', { name: global ? 'Archived items (1)' : 'Archived (1)', exact: true }).count()).toBe(0)
    const view = await fixture.thread(sessionId)
    expect(view.items.some(item => item.kind === kind && item.number === 1)).toBe(true)
    expect(fakemodelRequests(fixture)).toBe(requestCount)
    if (global) {
      const summary = kind === 'decision' ? '1 open in 1 threads; 0 waiting on a Report' : 'Live questions: 1; threads: 1; with new answers: 0'
      expect(await page.getByText(summary).count()).toBeGreaterThan(0)
    } else {
      await expect.poll(() => page.locator(`[data-view-count="${kind === 'decision' ? 'decisions' : 'qa'}"]`).textContent()).toBe(`${kind === 'decision' ? 'Open decisions' : 'Live questions'}: 1`)
    }
  }, 90_000)

  it.each([false, true])('keeps Q&A archive controls usable after one failed request and retries without a reload (touch: %s)', async touch => {
    const { sessionId } = await seeded({
      touch,
      questions: [
        importedQuestion(1, 'Keep this question?', 'Yes.', [{ index: 1, question: 'And this follow-up?', answer: 'Yes.' }]),
        importedQuestion(2, 'Another question?'),
      ],
    })
    const page = fixture.page
    const requests = fakemodelRequests(fixture)
    // Tapping during the sidebar transition can scroll the conversation horizontally in Chromium.
    if (touch) await page.waitForFunction(() => document.getAnimations().every(a => !(a instanceof CSSTransition) || a.transitionProperty !== 'transform'))
    await fixture.openTab('Q&A', page, touch)
    const archive = (label: string) => page.getByRole('button', { name: `Archive ${label}`, exact: true })
    const click = (label: string) => touch ? archive(label).tap() : archive(label).click()
    const release = Promise.withResolvers<void>()
    await page.route('**/api/decisions/archive', async route => {
      const { rpcId } = route.request().postDataJSON() as { rpcId: string }
      await release.promise
      await route.fulfill({ json: {
        type: 'server-response', rpcId,
        result: { ok: false, error: { code: 'gateway/bad-request', message: 'Private failure detail', details: {} } },
      } })
    }, { times: 1 })
    try {
      await click('Q1')
      await expect.poll(() => archive('Q1').isDisabled()).toBe(true)
      expect(await archive('Q2').isEnabled()).toBe(true)
    } finally {
      release.resolve()
    }
    const notice = page.locator('[data-qa="Q1"]').getByRole('alert')
    await notice.waitFor()
    expect(await archive('Q1').isEnabled()).toBe(true)
    expect(await archive('Q1.1').isEnabled()).toBe(true)
    expect(await notice.innerText()).toBe('Could not archive Q1 (gateway/bad-request). Try again.')
    expect(await notice.evaluate(element => {
      const { left, right } = element.getBoundingClientRect()
      return left >= 0 && right <= innerWidth && element.scrollWidth <= element.clientWidth
    })).toBe(true)
    await click('Q2')
    await page.getByRole('button', { name: 'Archived (1)', exact: true }).waitFor()
    expect((await fixture.thread(sessionId)).items.map(item => item.number)).toEqual([1])
    expect(await notice.isVisible()).toBe(true)
    if (touch) await click('Q1')
    else await archive('Q1').press('Enter')
    await page.getByRole('button', { name: 'Archived (2)', exact: true }).waitFor()
    expect((await fixture.thread(sessionId)).items).toEqual([])
    expect(await notice.count()).toBe(0)
    expect(fakemodelRequests(fixture)).toBe(requests)
  })

  it('removes a done decision at once, lists only its archive after reload, and restores it live', async () => {
    const { sessionId } = await seeded({ decisions: [importedDecision(1, 'Publish the rollout'), importedDecision(2, 'Formatting reference')] })
    const page = fixture.page
    await fixture.openTab('Decisions')
    expect(await page.getByRole('button', { name: /^Archived \(/u }).count()).toBe(0)
    const item = page.locator('[data-decision="D1"]')
    fixture.model.script = [
      toolReply('update_decision', { id: 'D1', action: 'acting', consequence: 'Publishing the rollout.' }),
      toolReply('update_decision', { id: 'D1', action: 'done', consequence: 'Published the rollout.' }),
      textReply(),
    ]
    await item.locator('[data-option="A"]').click()
    await expect.poll(() => item.count(), { timeout: 30_000 }).toBe(0)
    await expect.poll(() => page.locator('[data-view-count="decisions"]').textContent()).toBe('Open decisions: 1')
    await expect.poll(() => page.getByRole('button', { name: 'Archived (1)', exact: true }).count()).toBe(1)
    await page.reload({ waitUntil: 'load' })
    await page.getByRole('tab', { name: /^Decisions(?:$|\s)/u }).waitFor({ timeout: 30_000 })
    await fixture.openTab('Decisions')
    expect(await page.locator('[data-decision="D1"]').count()).toBe(0)
    await page.getByRole('button', { name: 'Archived (1)', exact: true }).click()
    const row = page.locator('[data-archive-item]').filter({ has: page.getByRole('button', { name: 'Restore D1', exact: true }) })
    await row.waitFor({ timeout: 30_000 })
    expect(await row.count()).toBe(1)
    expect(await row.innerText()).toContain('Done ')
    await row.getByRole('button', { name: 'D1. Publish the rollout', exact: true }).click()
    expect(await row.locator('h2').innerText()).toBe('D1. Publish the rollout')
    await plainParagraph(page, '[data-archive-item] [data-item-document] p:first-of-type', '[data-decision="D2"] p')
    expect(await row.innerText()).toContain('Published the rollout.')
    expect(await row.locator('[data-option], textarea').count()).toBe(0)
    await row.getByRole('button', { name: 'Restore D1', exact: true }).click()
    await page.locator('[data-decision="D1"] h2').waitFor({ timeout: 30_000 })
    await expect.poll(() => page.locator('[data-view-count="decisions"]').textContent()).toBe('Open decisions: 2')
    await expect.poll(() => page.evaluate(() => document.activeElement?.textContent)).toBe('D1. Publish the rollout')
    expect(decision(await fixture.thread(sessionId), 1).state).toBe('open')
  }, 90_000)

  it('keeps the next Q&A archive button under a stationary pointer through the end of the list', async () => {
    await seeded({ questions: [
      importedQuestion(1, 'Earlier question?', 'Earlier text. '.repeat(300)),
      importedQuestion(2, 'Long answer?', 'Long text. '.repeat(400)),
      importedQuestion(3, 'Wrapping question? '.repeat(10), 'Short answer.'),
      importedQuestion(4, 'Last question?', 'Done.'),
    ] })
    const page = fixture.page
    await fixture.openTab('Q&A')
    const archive = (number: number) => page.getByRole('button', { name: `Archive Q${number}`, exact: true })
    await archive(2).evaluate(button => button.scrollIntoView({ block: 'center' }))
    const first = await bbox(archive(2))
    await page.mouse.move(first.x + first.width / 2, first.y + first.height / 2)
    for (const number of [2, 3]) {
      await page.mouse.down()
      await page.mouse.up()
      await archive(number).waitFor({ state: 'detached' })
      await clickGuard(page)
      const next = await bbox(archive(number + 1))
      expect(next.x).toBe(first.x)
      expect(Math.abs(next.y - first.y)).toBeLessThan(1)
    }
  })

  it('keeps the Q&A view from jumping to the top when archiving the last question', async () => {
    await seeded({ questions: [
      importedQuestion(1, 'First question?', 'First answer. '.repeat(300)),
      importedQuestion(2, 'Second question?', 'Second answer. '.repeat(300)),
      importedQuestion(3, 'Third question?', 'Third answer. '.repeat(300)),
      importedQuestion(4, 'Last question?', 'Short tail.'),
    ] })
    const page = fixture.page
    await fixture.openTab('Q&A')
    const scrollTopOf = () => page.evaluate(() => {
      const target = document.querySelector<HTMLElement>('[data-qa-view]')
      let total = 0
      for (let el = target?.querySelector<HTMLElement>('[data-qa]')?.parentElement ?? null; el !== null; el = el.parentElement) {
        total += el.scrollTop
      }
      return total
    })
    const archive4 = page.getByRole('button', { name: 'Archive Q4', exact: true })
    await archive4.evaluate(button => button.scrollIntoView({ block: 'center' }))
    const before = await scrollTopOf()
    const lastHeight = await page.locator('[data-qa="Q4"]').evaluate(el => el.getBoundingClientRect().height)
    expect(before).toBeGreaterThan(500)
    await archive4.click()
    await archive4.waitFor({ state: 'detached' })
    const after = await scrollTopOf()
    expect(after).toBeGreaterThan(before - lastHeight - 80)
    await expect.poll(() => page.evaluate(() => document.activeElement?.closest('[data-qa]')?.getAttribute('data-qa'))).toBe('Q3')
  })

  it('drops a question family, finds it in Q&A archive and restores it by number', async () => {
    const { sessionId } = await seeded({ questions: [importedQuestion(1, 'Drop this family?')] })
    const page = fixture.page
    await fixture.openTab('Q&A')
    fixture.model.script = [toolReply('drop_items', { ids: ['Q1'], words: 'Drop Q1' }), textReply()]
    await fixture.prompt(sessionId, 'Drop Q1')
    await fixture.waitModel('Drop Q1')
    await expect.poll(() => page.getByRole('button', { name: 'Archived (1)', exact: true }).count()).toBe(1)
    expect(await page.locator('[data-qa="Q1"]').count()).toBe(0)
    await page.getByRole('button', { name: 'Archived (1)', exact: true }).click()
    expect(await page.locator('[data-archive-item]').innerText()).toContain('Dropped ')
    await page.getByRole('button', { name: 'Restore Q1', exact: true }).click()
    await page.locator('[data-qa="Q1"]').waitFor({ timeout: 30_000 })
    await expect.poll(() => page.locator('[data-view-count="qa"]').textContent()).toBe('Live questions: 1')
    await expect.poll(() => page.evaluate(() => document.activeElement?.textContent)).toContain('Q1')
    expect((await fixture.thread(sessionId)).items.some(item => item.kind === 'qa' && item.number === 1 && item.state === 'live')).toBe(true)
  }, 90_000)

  it('keeps archive and restore controls 44px at 390px with no horizontal overflow', async () => {
    await seeded({
      decisions: [importedDecision(1, 'Touch archive decision with a long but wrapping title')],
      questions: [importedQuestion(1, 'Touch archive question with a long but wrapping question?')], touch: true,
    })
    const page = fixture.page
    await fixture.openTab('Decisions', page, true)
    const archive = page.getByRole('button', { name: 'Archive D1', exact: true })
    expect(await archive.evaluate(button => [button.getBoundingClientRect().width, button.getBoundingClientRect().height])).toEqual([44, 44])
    await archive.tap()
    const disclosure = page.getByRole('button', { name: 'Archived (1)', exact: true })
    expect(await disclosure.evaluate(button => button.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44)
    await disclosure.tap()
    const restore = page.getByRole('button', { name: 'Restore D1', exact: true })
    expect(await restore.evaluate(button => button.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await restore.tap()
    await page.locator('[data-decision="D1"]').waitFor({ timeout: 30_000 })
    await fixture.openTab('Q&A', page, true)
    const archiveQa = page.getByRole('button', { name: 'Archive Q1', exact: true })
    expect(await archiveQa.evaluate(button => button.getBoundingClientRect().height)).toBe(44)
    await archiveQa.tap()
    await page.getByRole('button', { name: 'Archived (1)', exact: true }).tap()
    await page.getByRole('button', { name: 'Restore Q1', exact: true }).tap()
    await page.locator('[data-qa="Q1"]').waitFor({ timeout: 30_000 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  }, 90_000)

  it.each([{ touch: false, title: 'desktop' }, { touch: true, title: 'touch' }])('archive icons sit on the first heading line in every surface: $title', async ({ touch }) => {
    const { sessionId } = await seeded({
      decisions: [importedDecision(1, 'Single-line choice'), importedDecision(2, 'A much longer archive choice '.repeat(24))],
      questions: [importedQuestion(1, 'A much longer archive question '.repeat(24))], touch,
    })
    const page = fixture.page
    expect(await page.evaluate(() => innerWidth)).toBe(touch ? 390 : 1280)
    if (touch) await touchDiagnostics(page, 'after seeded openThread, before Decisions')
    await fixture.openTab('Decisions', page, touch)
    if (touch) await touchDiagnostics(page, 'after Decisions, before measurements')
    if (touch) {
      const reset = await page.evaluate(() => {
        const changed: { className: string; before: number; after: number }[] = []
        let node = document.querySelector<HTMLElement>('[data-conversation-tabs]')?.parentElement ?? null
        while (node !== null) {
          const { overflowX } = getComputedStyle(node)
          if ((overflowX === 'auto' || overflowX === 'hidden') && node.scrollLeft !== 0) {
            const before = node.scrollLeft
            node.scrollLeft = 0
            changed.push({ className: node.className, before, after: node.scrollLeft })
          }
          node = node.parentElement
        }
        return changed
      })
      console.log(`[touch horizontal reset] ${JSON.stringify(reset)}`)
      await touchDiagnostics(page, 'after resetting conversation-root scroll offset')
    }
    await archiveAlignment(page.locator('[data-decision="D1"]'))
    await archiveAlignment(page.locator('[data-decision="D2"]'))
    await fixture.openTab('Q&A', page, touch)
    await archiveAlignment(page.locator('[data-qa="Q1"]'))
    const report = await fixture.newThread('Geometry report')
    await fixture.import(report, { decisions: [importedDecision(1, 'Report archive choice')] })
    await fixture.api('workspace/setSessionParent', { request: { sessionId: report, parentSessionId: sessionId } })
    await fixture.openTab('Decisions', page, touch)
    const reportId = decision(await fixture.thread(report), 1).id
    await page.getByRole('switch', { name: 'Include Reports', exact: true }).click()
    await page.locator(`[data-item-id="${reportId}"]`).waitFor({ timeout: 30_000 })
    await archiveAlignment(page.locator(`[data-item-id="${reportId}"]`))
    await fixture.openGlobal(page, touch)
    const firstId = decision(await fixture.thread(sessionId), 1).id
    const secondId = decision(await fixture.thread(sessionId), 2).id
    for (const id of [firstId, secondId]) {
      const row = page.locator(`[data-page-item="${id}"]`)
      await archiveAlignment(row, true)
      await row.locator('[aria-expanded]').first().click()
      await archiveAlignment(row)
    }
    await page.getByRole('tab', { name: 'Q&A', exact: true }).click()
    const question = page.locator('[data-page-item]').filter({ hasText: 'much longer archive question' }).first()
    await archiveAlignment(question, true)
    await question.locator('[aria-expanded]').first().click()
    await archiveAlignment(question)
  }, 90_000)

  it('blocks the covered next archive pointer and admits a disjoint pointer', async () => {
    await seeded({ decisions: [importedDecision(1, 'First removal target'), importedDecision(2, 'Next removal target')] })
    const page = fixture.page
    await fixture.openTab('Decisions')
    const first = await bbox(page.getByRole('button', { name: 'Archive D1', exact: true }))
    const hit = { x: first.x + first.width / 2, y: first.y + first.height / 2 }
    await page.getByRole('button', { name: 'Archive D1', exact: true }).click({ noWaitAfter: true })
    await page.getByRole('button', { name: 'Archived (1)', exact: true }).waitFor()
    const next = page.getByRole('button', { name: 'Archive D2', exact: true })
    const moved = await bbox(next)
    console.log(`[archive pointer] ${JSON.stringify({ captured: first, moved, hit })}`)
    expect(hit.x).toBeGreaterThanOrEqual(moved.x)
    expect(hit.x).toBeLessThanOrEqual(moved.x + moved.width)
    expect(hit.y).toBeGreaterThanOrEqual(moved.y)
    expect(hit.y).toBeLessThanOrEqual(moved.y + moved.height)
    await next.evaluate((button) => {
      button.setAttribute('data-pointer-hits', '0')
      button.addEventListener('click', (event) => {
        button.setAttribute('data-pointer-hits', String(Number(button.getAttribute('data-pointer-hits')) + 1))
        button.setAttribute('data-pointer-detail', String((event as MouseEvent).detail))
      })
    })
    await page.mouse.click(hit.x, hit.y)
    await expect.poll(() => next.getAttribute('data-pointer-hits')).toBe('0')
    expect(await next.getAttribute('data-pointer-detail')).toBeNull()
    const disclosure = page.getByRole('button', { name: 'Archived (1)', exact: true })
    const disclosureBox = await bbox(disclosure)
    const outsideHit = { x: disclosureBox.x + disclosureBox.width / 2, y: disclosureBox.y + disclosureBox.height / 2 }
    console.log(`[archive outside pointer] ${JSON.stringify({ captured: first, disclosureBox, outsideHit })}`)
    expect(outsideHit.x < first.x || outsideHit.x > first.x + first.width || outsideHit.y < first.y || outsideHit.y > first.y + first.height).toBe(true)
    await disclosure.evaluate((button) => {
      button.setAttribute('data-outside-hits', '0')
      button.addEventListener('click', () => { button.setAttribute('data-outside-hits', '1') })
    })
    await page.mouse.click(outsideHit.x, outsideHit.y)
    await expect.poll(() => disclosure.getAttribute('data-outside-hits')).toBe('1')
  }, 90_000)

  it('suppresses the covered next Restore pointer and admits an outside control', async () => {
    const { sessionId } = await seeded({ decisions: [importedDecision(1, 'First removal target'), importedDecision(2, 'Next removal target')] })
    const page = fixture.page
    await page.setViewportSize({ width: 1280, height: 640 })
    await fixture.openTab('Decisions')
    await page.evaluate(async () => {
      await new Promise(requestAnimationFrame)
      await new Promise(requestAnimationFrame)
      console.log(`[pointer viewport] ${JSON.stringify({ width: innerWidth, height: innerHeight })}`)
    })
    await page.getByRole('button', { name: 'Archive D1', exact: true }).click()
    await page.getByRole('button', { name: 'Archived (1)', exact: true }).waitFor()
    await page.waitForTimeout(600)
    const next = page.getByRole('button', { name: 'Archive D2', exact: true })
    await next.click()
    await page.getByRole('button', { name: 'Archived (2)', exact: true }).waitFor()
    await page.getByRole('button', { name: 'Archived (2)', exact: true }).click()
    const secondRestore = page.getByRole('button', { name: 'Restore D2', exact: true })
    await secondRestore.waitFor()
    const restore = page.getByRole('button', { name: 'Restore D1', exact: true })
    const restoreBox = await bbox(restore)
    const restoreHit = { x: restoreBox.x + restoreBox.width / 2, y: restoreBox.y + restoreBox.height / 2 }
    await restore.click({ noWaitAfter: true })
    await page.locator('[data-decision="D1"]').waitFor()
    const movedRestore = await bbox(secondRestore)
    console.log(`[restore pointer] ${JSON.stringify({ captured: restoreBox, moved: movedRestore, restoreHit })}`)
    const scrolled = await secondRestore.evaluate((button, captured) => {
      let scroller = button.parentElement
      while (scroller !== null) {
        const { overflowY } = getComputedStyle(scroller)
        if ((overflowY === 'auto' || overflowY === 'scroll') && scroller.scrollHeight > scroller.clientHeight) {
          const before = scroller.scrollTop
          scroller.scrollTop = 0
          const origin = button.getBoundingClientRect().y
          const wanted = origin - captured.top
          scroller.scrollTop = wanted
          return { before, wanted, after: scroller.scrollTop, maximum: scroller.scrollHeight - scroller.clientHeight }
        }
        scroller = scroller.parentElement
      }
      return null
    }, { top: restoreBox.y, height: restoreBox.height })
    const alignedRestore = await bbox(secondRestore)
    console.log(`[restore pointer aligned] ${JSON.stringify({ captured: restoreBox, aligned: alignedRestore, restoreHit, scrolled })}`)
    expect(restoreHit.x).toBeGreaterThanOrEqual(alignedRestore.x)
    expect(restoreHit.x).toBeLessThanOrEqual(alignedRestore.x + alignedRestore.width)
    expect(restoreHit.y).toBeGreaterThanOrEqual(alignedRestore.y)
    expect(restoreHit.y).toBeLessThanOrEqual(alignedRestore.y + alignedRestore.height)
    await secondRestore.evaluate((button) => {
      button.setAttribute('data-restore-pointer-hits', '0')
      button.addEventListener('click', (event) => {
        button.setAttribute('data-restore-pointer-hits', '1')
        button.setAttribute('data-restore-pointer-detail', String((event as MouseEvent).detail))
      })
    })
    await page.mouse.click(restoreHit.x, restoreHit.y)
    await expect.poll(() => page.locator('[data-restore-pointer-hits]').getAttribute('data-restore-pointer-hits')).toBe('0')
    console.log(`[restore remaining archive] ${JSON.stringify({
      disclosure: await page.locator('[data-archive-disclosure]').allTextContents(),
      count: await fixture.api('decisions/archivedCount', { request: { kind: 'decision', sessionId } }),
    })}`)
    await expect.poll(async () => (await fixture.api<{ decision: number }>('decisions/archivedCount', { request: { kind: 'decision', sessionId } })).decision).toBe(1)
    const remaining = page.locator('[data-archive-disclosure]')
    const remainingBox = await bbox(remaining)
    const outsideHit = { x: remainingBox.x + remainingBox.width / 2, y: remainingBox.y + remainingBox.height / 2 }
    expect(outsideHit.x < restoreBox.x || outsideHit.x > restoreBox.x + restoreBox.width
      || outsideHit.y < restoreBox.y || outsideHit.y > restoreBox.y + restoreBox.height).toBe(true)
    await remaining.evaluate((button) => {
      button.setAttribute('data-restore-outside-hits', '0')
      button.addEventListener('click', () => { button.setAttribute('data-restore-outside-hits', '1') })
    })
    await page.mouse.click(outsideHit.x, outsideHit.y)
    await expect.poll(() => remaining.getAttribute('data-restore-outside-hits')).toBe('1')
    await expect.poll(() => remaining.getAttribute('aria-expanded')).toBe('false')
  }, 90_000)

  it('persists Q&A, decision, and global search inputs across tab switches, thread switches, and reload', async () => {
    const { title } = await seeded({
      decisions: [importedDecision(1, 'Persisted decision')],
      questions: [importedQuestion(1, 'Persisted question', 'An answer about sixty-four cores.')],
    })
    await fixture.requireSeam()
    const otherTitle = `Other T${++serial}`
    const otherSessionId = await fixture.newThread(otherTitle)
    await fixture.prompt(otherSessionId, 'Initialize the second browser thread.')
    await fixture.waitModel('Initialize the second browser thread.')
    await expect.poll(async () => {
      const list = await fixture.api<SessionListValue>('session/list', { _request: {} })
      return list.items.find(item => item.sessionId === otherSessionId)?.running
    }).toBe(false)
    const page = fixture.page

    await fixture.openTab('Q&A')
    const qaComposer = page.locator('[data-composer-mode="decisions-qa"] [contenteditable="true"]')
    await qaComposer.waitFor({ timeout: 30_000 })
    await qaComposer.fill('Unsent bottom Q&A draft')
    const qaFollowUp = page.locator('[data-qa="Q1"] textarea[placeholder="Follow up on Q1…"]')
    await qaFollowUp.fill('Unsent Q1 follow-up draft')

    await fixture.openTab('Decisions')
    const decisionOption = page.locator('[data-decision="D1"] textarea[placeholder="Say something else…"]')
    const decisionFollow = page.locator('[data-decision="D1"] textarea[placeholder="Ask a follow-up…"]')
    await decisionOption.fill('Unsent custom decision draft')
    await decisionFollow.fill('Unsent decision follow-up draft')

    await fixture.openTab('Chat')
    await fixture.openTab('Q&A')
    await expect.poll(() => qaComposer.textContent()).toBe('Unsent bottom Q&A draft')
    expect(await qaFollowUp.inputValue()).toBe('Unsent Q1 follow-up draft')

    await fixture.openThread(otherTitle)
    await fixture.openThread(title)
    await fixture.openTab('Q&A')
    await expect.poll(() => qaComposer.textContent()).toBe('Unsent bottom Q&A draft')
    expect(await qaFollowUp.inputValue()).toBe('Unsent Q1 follow-up draft')

    await fixture.openTab('Decisions')
    expect(await decisionOption.inputValue()).toBe('Unsent custom decision draft')
    expect(await decisionFollow.inputValue()).toBe('Unsent decision follow-up draft')

    await page.getByRole('button', { name: 'Decisions', exact: true }).click()
    await page.getByRole('tab', { name: 'Q&A', exact: true }).click()
    const qaSearch = page.getByRole('searchbox', { name: 'Search questions and answers', exact: true })
    await qaSearch.fill('sixty-four')
    await page.getByRole('tab', { name: 'Decisions', exact: true }).click()
    await page.getByRole('tab', { name: 'Q&A', exact: true }).click()
    expect(await qaSearch.inputValue()).toBe('sixty-four')

    await page.reload({ waitUntil: 'load' })
    await page.locator('[class*="frame"]').first().waitFor({ timeout: 30_000 })
    await page.getByRole('button', { name: 'Decisions', exact: true }).click()
    await page.getByRole('tab', { name: 'Q&A', exact: true }).click()
    expect(await page.getByRole('searchbox', { name: 'Search questions and answers', exact: true }).inputValue()).toBe('sixty-four')

    await fixture.openThread(title)
    await fixture.openTab('Q&A')
    await expect.poll(() => page.locator('[data-composer-mode="decisions-qa"] [contenteditable="true"]').textContent()).toBe('Unsent bottom Q&A draft')
    const reloadedFollowUp = page.locator('[data-qa="Q1"] textarea[placeholder="Follow up on Q1…"]')
    expect(await reloadedFollowUp.inputValue()).toBe('Unsent Q1 follow-up draft')
    fixture.model.script = [toolReply('answer_question', { id: 'Q1.1', answer: 'Answered after reload.' }), textReply()]
    await reloadedFollowUp.press('Enter')
    await fixture.waitModel('Q1 follow-up: "Unsent Q1 follow-up draft"')
    await expect.poll(() => reloadedFollowUp.inputValue()).toBe('')
    await fixture.openTab('Chat')
    await fixture.openTab('Q&A')
    expect(await reloadedFollowUp.inputValue()).toBe('')
  }, 90_000)

  it('widens four-or-more-column tables up to the pane in Decisions, Q&A, and the global page', async () => {
    const makeTable = (marker: string, cols: number, cell: string): string => {
      const header = [marker, ...Array.from({ length: cols - 1 }, (_, i) => `C${String(i + 2).padStart(2, '0')}`)]
      const row = Array.from({ length: cols }, (_, i) => `${cell}${String(i + 1).padStart(2, '0')}`)
      return [`| ${header.join(' | ')} |`, `|${' --- |'.repeat(cols)}`, `| ${row.join(' | ')} |`].join('\n')
    }
    const tablesBlock = (prefix: string): string => [
      'Summary of tables:',
      '',
      makeTable(`${prefix}_FILL`, 3, 'fill'),
      '',
      makeTable(`${prefix}_SHORT`, 4, 's'),
      '',
      makeTable(`${prefix}_MID`, 10, 'medium'),
      '',
      makeTable(`${prefix}_WIDE`, 16, 'widecell'),
      '',
      '- List item before a wide table:',
      '',
      `  | ${prefix}_LIST | B | C | D |`,
      '  | --- | --- | --- | --- |',
      '  | 1 | 2 | 3 | 4 |',
    ].join('\n')

    await seeded({
      decisions: [importedDecision(1, 'Wide table comparison', {
        context: tablesBlock('DEC'),
        options: [
          { letter: 'A', text: `Option A with a table:\n\n${makeTable('DEC_OPT', 6, 'opt')}` },
          { letter: 'B', text: 'Keep the baseline.' },
        ],
      })],
      questions: [importedQuestion(1, 'Compare all sixteen columns.', tablesBlock('QA'))],
    })

    const { page } = fixture
    await page.setViewportSize({ width: 1680, height: 960 })

    const readTables = (rootSelector: string, scrollSelector: string, markers: string[]) => page.evaluate(
      ({ rootSelector: rootSel, scrollSelector: scrollSel, markers: names }) => {
        const root = document.querySelector<HTMLElement>(rootSel)
        const scroll = document.querySelector<HTMLElement>(scrollSel)
        if (!root || !scroll) throw new Error(`missing ${rootSel} or ${scrollSel}`)
        const scrollRect = scroll.getBoundingClientRect()
        const blocks = [...root.querySelectorAll<HTMLElement>('[class*="tableBlock"]')]
        const boxes = Object.fromEntries(names.map((marker) => {
          const block = blocks.find(candidate => candidate.textContent?.includes(marker) ?? false)
          if (!block) throw new Error(`missing table ${marker}`)
          const scroller = block.querySelector<HTMLElement>('[class*="tableScroll"]')
          const table = scroller?.querySelector('table')
          if (!scroller || !table) throw new Error(`missing scroller/table for ${marker}`)
          const b = block.getBoundingClientRect()
          const s = scroller.getBoundingClientRect()
          const t = table.getBoundingClientRect()
          return [marker, {
            wide: block.classList.contains('md-table-wide'),
            blockLeft: b.left, blockRight: b.right,
            scrollerLeft: s.left, scrollerRight: s.right,
            tableLeft: t.left, tableRight: t.right, tableWidth: t.width,
            overflow: scroller.scrollWidth - scroller.clientWidth,
          }]
        }))
        return {
          paneLeft: scrollRect.left,
          paneRight: scrollRect.left + scroll.clientWidth,
          scrollOverflow: scroll.scrollWidth - scroll.clientWidth,
          docOverflow: document.documentElement.scrollWidth - window.innerWidth,
          boxes,
        }
      },
      { rootSelector, scrollSelector, markers },
    )

    const assertDesktopBreakout = (measured: Awaited<ReturnType<typeof readTables>>, prefix: string, edge: number) => {
      const fill = measured.boxes[`${prefix}_FILL`]!
      const short = measured.boxes[`${prefix}_SHORT`]!
      const mid = measured.boxes[`${prefix}_MID`]!
      const wide = measured.boxes[`${prefix}_WIDE`]!
      expect(measured.scrollOverflow).toBeLessThanOrEqual(1)
      expect(measured.docOverflow).toBeLessThanOrEqual(1)
      expect(fill.wide).toBe(false)
      expect(short.wide).toBe(true)
      expect(mid.wide).toBe(true)
      expect(wide.wide).toBe(true)
      // Short 4-col table is never narrower than the fill table and aligns with its left edge.
      expect(Math.abs(short.tableLeft - fill.tableLeft)).toBeLessThan(1.5)
      expect(short.tableWidth).toBeGreaterThan(fill.tableWidth - 1.5)
      expect(short.tableWidth).toBeLessThan(fill.tableWidth + 1.5)
      // Medium 10-col table widens past the column and moves left before scrolling.
      expect(mid.scrollerRight).toBeGreaterThan(fill.tableRight + 8)
      expect(mid.scrollerLeft).toBeGreaterThanOrEqual(measured.paneLeft + edge - 1.5)
      expect(mid.scrollerRight).toBeLessThanOrEqual(measured.paneRight - edge + 1.5)
      // Wide 16-col table spans the usable pane width and scrolls inside its wrapper only.
      expect(Math.abs(wide.scrollerLeft - (measured.paneLeft + edge))).toBeLessThan(1.5)
      expect(Math.abs(wide.scrollerRight - (measured.paneRight - edge))).toBeLessThan(1.5)
      expect(wide.overflow).toBeGreaterThan(20)
    }

    // 1. Per-thread Decisions view
    await fixture.openTab('Decisions')
    await page.locator('[data-decision="D1"]').waitFor({ timeout: 15_000 })
    const dec = await readTables('[data-decisions-view]', '.decisions_scroll', ['DEC_FILL', 'DEC_SHORT', 'DEC_MID', 'DEC_WIDE', 'DEC_LIST', 'DEC_OPT'])
    console.log(`[wide tables decisions desktop] ${JSON.stringify(dec)}`)
    assertDesktopBreakout(dec, 'DEC', 12)
    // Listed wide table starts at its list item indent.
    const listIndent = await page.locator('[data-decisions-view] li', { hasText: 'DEC_LIST' }).evaluate((li) => {
      const style = getComputedStyle(li)
      return li.getBoundingClientRect().left + Number.parseFloat(style.paddingLeft) + Number.parseFloat(style.borderLeftWidth)
    })
    expect(dec.boxes.DEC_LIST!.tableLeft).toBeGreaterThan(dec.boxes.DEC_FILL!.tableLeft + 8)
    expect(Math.abs(dec.boxes.DEC_LIST!.tableLeft - listIndent)).toBeLessThan(1.5)
    // Option-row table stays contained inside the bordered option list.
    const optionsBox = await page.locator('[data-decisions-view] .decisions_options').boundingBox()
    expect(optionsBox).not.toBeNull()
    expect(dec.boxes.DEC_OPT!.scrollerLeft).toBeGreaterThanOrEqual(optionsBox!.x - 1.5)
    expect(dec.boxes.DEC_OPT!.scrollerRight).toBeLessThanOrEqual(optionsBox!.x + optionsBox!.width + 1.5)

    // 2. Per-thread Q&A view
    await fixture.openTab('Q&A')
    await page.locator('[data-qa="Q1"]').waitFor({ timeout: 15_000 })
    const qa = await readTables('[data-qa-view]', '.qa_scroll', ['QA_FILL', 'QA_SHORT', 'QA_MID', 'QA_WIDE'])
    console.log(`[wide tables qa desktop] ${JSON.stringify(qa)}`)
    assertDesktopBreakout(qa, 'QA', 12)

    // 3. Global Decisions page (Decisions tab + Q&A tab)
    await page.getByRole('button', { name: 'Decisions', exact: true }).click()
    await page.locator('[data-decisions-page]').waitFor({ timeout: 15_000 })
    await page.locator('[data-decisions-page] button[aria-expanded="false"]').first().click()
    await page.locator('[data-decisions-page] [data-decision="D1"]').waitFor({ timeout: 15_000 })
    const pageEdge = await page.locator('.page_pageContent').evaluate(el => Number.parseFloat(getComputedStyle(el).paddingLeft))
    const globalDec = await readTables('[data-decisions-page]', '.page_pageScroll', ['DEC_FILL', 'DEC_SHORT', 'DEC_MID', 'DEC_WIDE', 'DEC_OPT'])
    console.log(`[wide tables global decisions desktop] ${JSON.stringify({ pageEdge, ...globalDec })}`)
    assertDesktopBreakout(globalDec, 'DEC', pageEdge)
    const globalOptionsBox = await page.locator('[data-decisions-page] .decisions_options').boundingBox()
    expect(globalOptionsBox).not.toBeNull()
    expect(globalDec.boxes.DEC_OPT!.scrollerLeft).toBeGreaterThanOrEqual(globalOptionsBox!.x - 1.5)
    expect(globalDec.boxes.DEC_OPT!.scrollerRight).toBeLessThanOrEqual(globalOptionsBox!.x + globalOptionsBox!.width + 1.5)

    await page.getByRole('tab', { name: 'Q&A', exact: true }).click()
    await page.locator('[data-decisions-page] [id="decisions-page-qa-panel"] button[aria-expanded="false"]').first().click()
    await page.locator('[data-decisions-page] [data-qa-entry="0"]').waitFor({ timeout: 15_000 })
    const globalQa = await readTables('[data-decisions-page]', '.page_pageScroll', ['QA_FILL', 'QA_SHORT', 'QA_MID', 'QA_WIDE'])
    console.log(`[wide tables global qa desktop] ${JSON.stringify({ pageEdge, ...globalQa })}`)
    assertDesktopBreakout(globalQa, 'QA', pageEdge)

    // 4. Narrow phone viewport: stays inside viewport with no page overflow.
    await page.setViewportSize({ width: 390, height: 844 })
    const narrowGlobalQa = await readTables('[data-decisions-page]', '.page_pageScroll', ['QA_FILL', 'QA_WIDE'])
    expect(narrowGlobalQa.scrollOverflow).toBeLessThanOrEqual(1)
    expect(narrowGlobalQa.docOverflow).toBeLessThanOrEqual(1)
    expect(narrowGlobalQa.boxes.QA_WIDE!.scrollerLeft).toBeGreaterThanOrEqual(0)
    expect(narrowGlobalQa.boxes.QA_WIDE!.scrollerRight).toBeLessThanOrEqual(390.5)
  }, 120_000)

  it.each([false, true])('archives only the root answer across visits and reveals a revision (touch: %s)', async (touch) => {
    const { sessionId } = await seeded({ touch, questions: [
      importedQuestion(1,
        'Why did the training run stop?', 'The worker ran out of memory.\n\nThe logs show the last completed step was 420.',
        [{ index: 1, question: 'Can we resume?', answer: 'Yes, from step 400.' }]),
      importedQuestion(2,
        'Is the checkpoint valid?', 'Yes, all shards passed checksum verification.'),
    ] })
    const { page } = fixture
    if (!touch) await page.emulateMedia({ colorScheme: 'light' })
    const initial = fakemodelRequests(fixture)
    if (touch) await page.waitForFunction(() => document.getAnimations().every(a => !(a instanceof CSSTransition) || a.transitionProperty !== 'transform'))
    await fixture.openTab('Q&A', page, touch)
    const family = page.locator('[data-qa="Q1"]')
    const standalone = page.locator('[data-qa="Q2"]')
    await standalone.getByRole('button', { name: 'Archive Q2', exact: true }).waitFor()
    expect(await standalone.innerText()).toContain('all shards passed checksum verification')
    expect(await standalone.getByRole('button', { name: 'Archive answer to Q2', exact: true }).count()).toBe(0)
    const archive = family.getByRole('button', { name: 'Archive answer to Q1', exact: true })
    await archive.waitFor()
    const heading = await bbox(family.getByRole('button', { name: 'Archive Q1', exact: true }))
    const answer = await bbox(archive)
    expect((await bbox(family)).x).toBeGreaterThanOrEqual(0)
    expect(answer.y).toBeGreaterThanOrEqual(heading.y + heading.height)
    if (touch) await archive.tap()
    else await archive.click()
    await expect.poll(() => family.innerText()).not.toContain('out of memory')
    await page.getByRole('button', { name: 'Archived (1)' }).waitFor()
    await page.reload({ waitUntil: 'load' })
    await family.locator('textarea[placeholder="Follow up on Q1…"]').waitFor()
    expect(await family.innerText()).toContain('Why did the training run stop?')
    expect(await family.innerText()).toContain('Yes, from step 400.')
    expect(await family.innerText()).not.toContain('out of memory')
    await page.getByRole('button', { name: 'Archived (1)' }).click()
    await page.getByRole('button', { name: /answer to Q1\. Why did/ }).click()
    const archived = page.locator('[data-archive-item]')
    expect(await archived.innerText()).toContain('out of memory')
    expect(await archived.innerText()).not.toContain('Can we resume?')
    await archived.getByRole('button', { name: 'Restore answer to Q1' }).click()
    await archive.waitFor()
    expect(await family.innerText()).toContain('out of memory')
    await archive.click()
    await archive.waitFor({ state: 'detached' })
    expect(fakemodelRequests(fixture)).toBe(initial)
    fixture.model.script = [toolReply('answer_question', { id: 'Q1', answer: 'Revised diagnosis.' }), textReply()]
    await fixture.prompt(sessionId, 'Revise the root answer.')
    await expect.poll(() => family.innerText(), { timeout: 15_000 }).toContain('Revised diagnosis.')
    await page.locator('[data-archive-disclosure="qa"]').waitFor({ state: 'detached' })
  }, 90_000)

  it('archives and restores decision and Q&A follow-ups inline across views and reload without waking the thread', async () => {
    const { title } = await seeded({
      decisions: [importedDecision(1, 'Follow-up archive decision', {
        followUps: [
          { index: 1, question: 'First decision follow-up?', answer: 'First decision answer.' },
          { index: 2, question: 'Second decision follow-up?', answer: 'Second decision answer.' },
        ],
      })],
      questions: [{
        number: 1,
        entries: [
          { index: 0, question: 'Root Q&A question?', answer: 'Root Q&A answer.' },
          { index: 1, question: 'First Q&A follow-up?', answer: 'First Q&A answer.' },
          { index: 2, question: 'Second Q&A follow-up?', answer: 'Second Q&A answer.' },
        ],
      }],
    })
    const page = fixture.page
    const beforeRequests = fakemodelRequests(fixture)

    await fixture.openTab('Decisions')
    const d1 = page.locator('[data-decision="D1"]')
    await d1.locator('[data-follow-up="1"]').waitFor({ timeout: 30_000 })
    await d1.getByRole('button', { name: 'Archive D1.1', exact: true }).click()
    await expect.poll(() => d1.locator('[data-follow-up="1"]').count()).toBe(0)
    expect(await d1.locator('[data-follow-up="2"]').count()).toBe(1)
    expect(fakemodelRequests(fixture)).toBe(beforeRequests)

    const decDisclosure = d1.getByRole('button', { name: 'Archived follow-ups (1)', exact: true })
    await decDisclosure.waitFor({ timeout: 10_000 })
    await decDisclosure.click()
    await d1.getByRole('button', { name: 'D1.1. First decision follow-up?', exact: true }).click()
    await expect.poll(() => d1.textContent()).toContain('First decision answer.')

    await page.reload({ waitUntil: 'load' })
    await page.locator('[class*="frame"]').first().waitFor({ timeout: 30_000 })
    await fixture.openThread(title)
    await fixture.openTab('Decisions')
    await d1.getByRole('button', { name: 'Archived follow-ups (1)', exact: true }).click()
    await d1.getByRole('button', { name: 'Restore D1.1', exact: true }).click()
    await expect.poll(() => d1.locator('[data-follow-up="1"]').count()).toBe(1)
    await expect.poll(() => d1.getByRole('button', { name: /^Archived follow-ups/u }).count()).toBe(0)

    await fixture.openTab('Q&A')
    const q1 = page.locator('[data-qa="Q1"]')
    await q1.locator('[data-qa-entry="Q1.1"]').waitFor({ timeout: 30_000 })
    await q1.getByRole('button', { name: 'Archive Q1.1', exact: true }).click()
    await expect.poll(() => q1.locator('[data-qa-entry="Q1.1"]').count()).toBe(0)
    expect(await q1.locator('[data-qa-entry="Q1"]').count()).toBe(1)
    expect(await q1.locator('[data-qa-entry="Q1.2"]').count()).toBe(1)
    expect(fakemodelRequests(fixture)).toBe(beforeRequests)
    await q1.getByRole('button', { name: 'Archived follow-ups (1)', exact: true }).click()
    await q1.getByRole('button', { name: 'Restore Q1.1', exact: true }).click()
    await expect.poll(() => q1.locator('[data-qa-entry="Q1.1"]').count()).toBe(1)

    await page.getByRole('button', { name: 'Decisions', exact: true }).click()
    await page.getByRole('tab', { name: 'Q&A', exact: true }).click()
    await page.getByRole('button', { name: 'Q1. Root Q&A question?', exact: true }).click()
    await page.getByRole('button', { name: 'Archive Q1.2', exact: true }).click()
    await expect.poll(() => page.getByRole('button', { name: 'Archived follow-ups (1)', exact: true }).count()).toBe(1)
    await page.getByRole('button', { name: 'Archived follow-ups (1)', exact: true }).click()
    await page.getByRole('button', { name: 'Restore Q1.2', exact: true }).click()
    await expect.poll(() => page.getByRole('button', { name: 'Archived follow-ups (1)', exact: true }).count()).toBe(0)
    expect(fakemodelRequests(fixture)).toBe(beforeRequests)
  }, 90_000)

  it.each([false, true])('keeps the global page heading, count, view switcher, and Q&A search pinned while scrolling (touch: %s)', async (touch) => {
    const decisions = Array.from({ length: 18 }, (_, index) => importedDecision(index + 1, `Scrollable decision ${index + 1}`))
    const questions = Array.from({ length: 18 }, (_, index) => importedQuestion(index + 1, `Scrollable question ${index + 1}?`,
      index === 17 ? 'Needle answer sixty-four.' : `Answer ${index + 1}.`))
    await seeded({ decisions, questions, touch })
    const page = fixture.page
    await fixture.openGlobal(page, touch)
    const header = page.locator('[data-decisions-page] [data-page-header]')
    const headerInner = page.locator('[data-decisions-page] .page_pageHeaderInner')
    const scroller = page.locator('[data-decisions-page] .page_pageScroll')
    const content = page.locator('[data-decisions-page] .page_pageContent')
    const filters = page.getByRole('group', { name: 'Decision filter' })
    await expect.poll(() => page.getByText('18 open in 1 threads; 0 waiting on a Report').count()).toBe(1)
    await headerInner.evaluate(async (element) => {
      let left = Number.NaN
      let stable = 0
      for (let frames = 0; frames < 120 && stable < 4; frames += 1) {
        const next = element.getBoundingClientRect().left
        stable = next === left ? stable + 1 : 0
        left = next
        await new Promise(requestAnimationFrame)
      }
    })

    const innerBefore = await bbox(headerInner)
    const contentBefore = await bbox(content)
    const headerBefore = await bbox(header)
    const filtersBefore = await bbox(filters)
    console.log(`[sticky header alignment] ${JSON.stringify({ touch, headerInner: innerBefore, content: contentBefore, leftDelta: innerBefore.x - contentBefore.x, rightDelta: (innerBefore.x + innerBefore.width) - (contentBefore.x + contentBefore.width) })}`)
    expect(Math.abs(innerBefore.x - contentBefore.x)).toBeLessThanOrEqual(1)
    expect(Math.abs((innerBefore.x + innerBefore.width) - (contentBefore.x + contentBefore.width))).toBeLessThanOrEqual(1)

    const scrolled = await scroller.evaluate((el) => { el.scrollTop = 420; return el.scrollTop })
    expect(scrolled).toBeGreaterThan(200)
    const headerAfter = await bbox(header)
    const filtersAfter = await bbox(filters)
    expect(Math.abs(headerAfter.y - headerBefore.y)).toBeLessThanOrEqual(1)
    expect(Math.abs(headerAfter.height - headerBefore.height)).toBeLessThanOrEqual(1)
    expect(filtersAfter.y).toBeLessThan(filtersBefore.y - 150)
    expect(filtersAfter.y + filtersAfter.height).toBeLessThanOrEqual(headerAfter.y + headerAfter.height + 1)

    const tablistBefore = await bbox(page.locator('[data-page-header] [role="tablist"]'))
    await page.getByRole('tab', { name: 'Q&A', exact: true }).click()
    const qaSearch = page.getByRole('searchbox', { name: 'Search questions and answers' })
    await qaSearch.waitFor({ timeout: 15_000 })
    await expect.poll(() => page.locator('#decisions-page-qa-panel [data-page-item]').count()).toBe(18)
    expect(await scroller.evaluate(el => el.scrollTop)).toBe(0)
    const tablistAfter = await bbox(page.locator('[data-page-header] [role="tablist"]'))
    expect(Math.abs(tablistAfter.x - tablistBefore.x)).toBeLessThanOrEqual(1)
    expect(Math.abs(tablistAfter.y - tablistBefore.y)).toBeLessThanOrEqual(1)
    const searchBefore = await bbox(qaSearch)
    if (!touch) {
      const headingBox = await bbox(page.getByRole('heading', { name: 'Decisions' }))
      const tabBox = await bbox(page.getByRole('tab', { name: 'Q&A', exact: true }))
      expect(Math.abs((headingBox.y + headingBox.height / 2) - (tabBox.y + tabBox.height / 2))).toBeLessThanOrEqual(4)
      expect(Math.abs((tabBox.y + tabBox.height / 2) - (searchBefore.y + searchBefore.height / 2))).toBeLessThanOrEqual(4)
      expect(searchBefore.x + searchBefore.width).toBeLessThan(tablistAfter.x)
    }
    const qaScrolled = await scroller.evaluate((el) => { el.scrollTop = 420; return el.scrollTop })
    expect(qaScrolled).toBeGreaterThan(200)
    const searchAfter = await bbox(qaSearch)
    expect(Math.abs(searchAfter.y - searchBefore.y)).toBeLessThanOrEqual(1)
    await qaSearch.fill('sixty-four')
    await expect.poll(() => page.locator('#decisions-page-qa-panel [data-page-item]').count()).toBe(1)
    expect(await page.getByRole('button', { name: 'Q18. Scrollable question 18?' }).count()).toBe(1)
  }, 90_000)

  it('shows the count of decisions waiting on the user in the Decisions sidebar row and hides it at zero', async () => {
    const first = await seeded({
      decisions: [
        importedDecision(1, 'Pick the first rollout target'),
        importedDecision(2, 'Pick the second rollout target'),
        importedDecision(3, 'Wait for Billing to finish', { waitingOn: 'Billing' }),
      ],
      questions: [importedQuestion(1, 'Unrelated Q&A?', 'Does not count.')],
    })
    const secondTitle = 'Sidebar count second'
    const secondId = await fixture.newThread(secondTitle)
    await fixture.import(secondId, {
      decisions: [importedDecision(1, 'Approve the second thread change')],
    })
    await fixture.prompt(secondId, 'Initialize the second thread.')
    await fixture.waitModel('Initialize the second thread.')
    const page = fixture.page
    const navRow = page.getByRole('button', { name: 'Decisions', exact: true })
    const navCount = navRow.locator('[data-decisions-nav-count]')
    const visibleCount = navCount.locator('[aria-hidden="true"]')

    await expect.poll(() => visibleCount.textContent()).toBe('3')
    expect(await navCount.textContent()).toContain('3 decisions waiting on you')

    await fixture.openThread(secondTitle)
    await fixture.openTab('Decisions')
    await page.locator('[data-decision="D1"] [data-option="A"]').click()
    await expect.poll(() => visibleCount.textContent()).toBe('2')

    await fixture.openThread(first.title)
    await fixture.openTab('Decisions')
    await page.locator('[data-decision="D1"] [data-option="A"]').click()
    await expect.poll(() => visibleCount.textContent()).toBe('1')

    await clickGuard(page)
    await page.locator('[data-decision="D2"] [data-option="A"]').click()
    await expect.poll(() => navCount.count()).toBe(0)

    await clickGuard(page)
    await page.locator('[data-decision="D2"] [data-marker="answered"]').click()
    await expect.poll(() => visibleCount.textContent()).toBe('1')
  }, 90_000)

  it.each([false, true])('global page jumps back to a long collapsed decision instead of landing decisions below (touch: %s)', async (touch) => {
    const longContext = Array.from({ length: 40 }, (_, index) =>
      `Paragraph ${index + 1}: detailed evidence and rollout measurements that push the options far below the heading.`,
    ).join('\n\n')
    const longFollowUps = Array.from({ length: 12 }, (_, index) => ({
      index: index + 1,
      question: `Follow-up question ${index + 1} that sits below the options?`,
      answer: `Follow-up answer ${index + 1} with enough detail to keep later decisions out of the viewport when answering.`,
    }))
    const { sessionId } = await seeded({
      touch,
      decisions: Array.from({ length: 16 }, (_, index) => importedDecision(
        index + 1,
        `Scrollback decision ${index + 1}`,
        index === 2 ? { context: longContext, followUps: longFollowUps } : index === 4 ? { context: longContext } : {},
      )),
    })
    const page = fixture.page
    await fixture.openGlobal(page, touch)
    const view = await fixture.thread(sessionId)
    const thirdId = decision(view, 3).id
    const fourthId = decision(view, 4).id
    const fifthId = decision(view, 5).id
    const hit = async (locator: Locator): Promise<void> => { if (touch) await locator.tap(); else await locator.click() }
    const geometry = async (itemId: string) => page.evaluate((id) => {
      const scroller = document.querySelector<HTMLElement>('[data-decisions-page] > div')
      const row = document.querySelector<HTMLElement>(`[data-page-item="${id}"]`)
      if (!scroller || !row) throw new Error(`Missing scroller or row ${id}`)
      const sr = scroller.getBoundingClientRect()
      const rr = row.getBoundingClientRect()
      return { scrollTop: scroller.scrollTop, scrollerTop: sr.top, scrollerBottom: sr.bottom, rowTop: rr.top, rowBottom: rr.bottom }
    }, itemId)

    // Resolve a long expanded decision by option click after scrolling down past its top.
    const third = page.locator(`[data-page-item="${thirdId}"]`)
    await hit(third.getByRole('button', { name: 'D3. Scrollback decision 3', exact: true }))
    const thirdOption = third.locator('[data-option="A"]')
    await thirdOption.waitFor({ timeout: 30_000 })
    await thirdOption.scrollIntoViewIfNeeded()
    const beforeThird = await geometry(thirdId)
    expect(beforeThird.rowTop, 'the expanded decision top is well above the viewport').toBeLessThan(beforeThird.scrollerTop - 200)
    await expectStableLanding(page, third, () => hit(thirdOption))
    await third.locator('[data-marker="answered"]').waitFor({ timeout: 30_000 })
    await expect.poll(async () => {
      const g = await geometry(thirdId)
      return g.rowTop >= g.scrollerTop && g.rowTop <= g.scrollerTop + 24
    }).toBe(true)
    const afterThird = await geometry(thirdId)
    const afterFourth = await geometry(fourthId)
    expect(afterThird.rowBottom).toBeLessThanOrEqual(afterThird.scrollerBottom)
    expect(afterFourth.rowTop, 'the next decision is visible right below the collapsed one').toBeGreaterThan(afterThird.rowBottom)
    expect(afterFourth.rowTop).toBeLessThan(afterThird.scrollerBottom)
    expect(await page.locator('[data-decisions-page] [data-held-space]').count()).toBe(0)

    // Resolve another long expanded decision by submitting text in "Say something else…".
    const fifth = page.locator(`[data-page-item="${fifthId}"]`)
    await fifth.scrollIntoViewIfNeeded()
    await hit(fifth.getByRole('button', { name: 'D5. Scrollback decision 5', exact: true }))
    const fifthInput = fifth.locator('textarea[placeholder="Say something else…"]')
    await fifthInput.waitFor({ timeout: 30_000 })
    await fifthInput.scrollIntoViewIfNeeded()
    const beforeFifth = await geometry(fifthId)
    expect(beforeFifth.rowTop).toBeLessThan(beforeFifth.scrollerTop - 200)
    await fifthInput.fill('Wait for the West Coast window before starting')
    await expectStableLanding(page, fifth, () => fifthInput.press('Enter'))
    await fifth.locator('[data-marker="answered"]').waitFor({ timeout: 30_000 })
    await expect.poll(async () => {
      const g = await geometry(fifthId)
      return g.rowTop >= g.scrollerTop && g.rowTop <= g.scrollerTop + 24
    }).toBe(true)
    expect(await page.locator('[data-decisions-page] [data-held-space]').count()).toBe(0)
  }, 90_000)

  it('visualizes slow decision resolution, follow-up submission/wait, and pending bottom-composer Q&A asks', async () => {
    const answerGate = gatedReply(textReply('Got D1.'))
    const followGate = gatedReply(toolReply('answer_question', { id: 'Q1', answer: 'Yes, ARM64 shares the same pull queue.' }))
    const askGate = gatedReply(toolReply('record_question', {
      words: 'Why did Run 6 retry twice?',
      asked_at: '2026-12-21T19:02:00-08:00',
      answer: 'Two preemptions triggered checkpoint resumes.',
    }))
    await seeded({
      decisions: [importedDecision(1, 'Retry policy for failed sandbox pulls')],
      questions: [importedQuestion(1, 'Why did startup spike?', 'Four-at-a-time pulls saturated disk I/O.')],
    })
    const { page } = fixture

    // 1. Slow decisions/answer RPC: lock + sibling dim at 0ms, visible non-white busy fill, spinning letter without shifting text.
    let releaseAnswerRpc!: () => void
    const answerRpcHeld = new Promise<void>((resolve) => { releaseAnswerRpc = resolve })
    await page.route('**/api/decisions/answer', async (route) => {
      await answerRpcHeld
      await route.continue()
    }, { times: 1 })
    fixture.model.script = [answerGate]
    await fixture.openTab('Decisions')
    const d1 = page.locator('[data-decision="D1"]')
    await d1.waitFor({ timeout: 30_000 })
    const optA = d1.locator('[data-option="A"]')
    const optB = d1.locator('[data-option="B"]')
    const textLeftBefore = await optA.locator('[data-option-char]').evaluate(el => el.closest('[data-option]')!.lastElementChild!.getBoundingClientRect().left)
    await optA.click()
    await expect.poll(() => optA.getAttribute('aria-busy')).toBe('true')
    expect(await optB.getAttribute('data-dimmed')).toBe('true')
    await page.waitForTimeout(250)
    expect(await optA.locator('[data-pending-spinner], [data-state]').count()).toBe(0)
    const optionSpinner = await optA.evaluate((el) => {
      const svg = el.querySelector<SVGSVGElement>('svg[data-icon="dsw-icon-loading-outline-regular"]')
      const style = svg ? getComputedStyle(svg) : null
      const textLeft = el.lastElementChild!.getBoundingClientRect().left
      return {
        icon: svg?.getAttribute('data-icon') ?? null,
        animationName: style?.animationName ?? null,
        animationDuration: style?.animationDuration ?? null,
        animationIterationCount: style?.animationIterationCount ?? null,
        textLeft,
      }
    })
    expect(optionSpinner.icon).toBe('dsw-icon-loading-outline-regular')
    expect(optionSpinner.animationName).toContain('decisions_spin')
    expect(optionSpinner.animationDuration).toBe('1s')
    expect(optionSpinner.animationIterationCount).toBe('infinite')
    expect(Math.abs(optionSpinner.textLeft - textLeftBefore)).toBeLessThanOrEqual(0.5)
    const bg = await optA.evaluate(el => ({ row: getComputedStyle(el).backgroundColor, page: getComputedStyle(document.body).backgroundColor }))
    expect(bg.row).not.toBe('rgba(0, 0, 0, 0)')
    expect(bg.row).not.toBe(bg.page)
    releaseAnswerRpc()
    await d1.locator('[data-marker="answered"]').waitFor({ timeout: 30_000 })
    answerGate.gate.release()
    await expect.poll(async () => {
      const list = await fixture.api<SessionListValue>('session/list', { _request: {} })
      return list.items.every(item => !item.running)
    }).toBe(true)

    // 1b. Slow custom text decisions/answer RPC swaps the answer box's send button arrow to the spinning loading icon.
    await d1.locator('[data-marker="answered"]').click()
    await d1.locator('[data-box="answer"]').waitFor({ timeout: 30_000 })
    const customGate = gatedReply(textReply('Got custom D1.'))
    let releaseCustomRpc!: () => void
    const customRpcHeld = new Promise<void>((resolve) => { releaseCustomRpc = resolve })
    await page.route('**/api/decisions/answer', async (route) => {
      await customRpcHeld
      await route.continue()
    }, { times: 1 })
    fixture.model.script = [customGate]
    const answerBox = d1.locator('[data-box="answer"]')
    await answerBox.locator('textarea').fill('Proceed with canary')
    await answerBox.locator('button[type="submit"]').click()
    await expect.poll(() => answerBox.getAttribute('data-sending')).toBe('true')
    const customSpinner = await answerBox.locator('button[type="submit"] svg').evaluate((el) => {
      const style = getComputedStyle(el)
      return {
        icon: el.getAttribute('data-icon'),
        animationName: style.animationName,
        animationDuration: style.animationDuration,
        animationIterationCount: style.animationIterationCount,
      }
    })
    expect(customSpinner.icon).toBe('dsw-icon-loading-outline-regular')
    expect(customSpinner.animationName).toContain('InlineInput_spin')
    expect(customSpinner.animationDuration).toBe('1s')
    expect(customSpinner.animationIterationCount).toBe('infinite')
    releaseCustomRpc()
    await d1.locator('[data-marker="answered"]').waitFor({ timeout: 30_000 })
    customGate.gate.release()
    await expect.poll(async () => {
      const list = await fixture.api<SessionListValue>('session/list', { _request: {} })
      return list.items.every(item => !item.running)
    }).toBe(true)

    // 2. Slow decisions/followUp RPC (no spinner) + plain gray normal-font "Answering" while thread runs, cleared once answered.
    let releaseFollowRpc!: () => void
    const followRpcHeld = new Promise<void>((resolve) => { releaseFollowRpc = resolve })
    await page.route('**/api/decisions/followUp', async (route) => {
      await followRpcHeld
      await route.continue()
    }, { times: 1 })
    fixture.model.script = [followGate, textReply('Answered Q1.1.')]
    await fixture.openTab('Q&A')
    const q1 = page.locator('[data-qa="Q1"]')
    await q1.waitFor({ timeout: 30_000 })
    const followBox = q1.locator('[data-box="follow-up"]')
    await followBox.locator('textarea').fill('Does this also affect ARM64 pools?')
    await followBox.locator('textarea').press('Enter')
    await expect.poll(() => followBox.getAttribute('data-sending')).toBe('true')
    await page.waitForTimeout(250)
    expect(await followBox.locator('[data-pending-spinner], [data-state]').count()).toBe(0)
    releaseFollowRpc()
    const followStatus = q1.locator('[data-waiting-status="active"]')
    await followStatus.waitFor({ timeout: 30_000 })
    await expect.poll(() => followStatus.innerText()).toBe('Answering')
    const followStyle = await followStatus.evaluate((el) => {
      const statusStyle = getComputedStyle(el)
      const paragraph = el.closest('[data-qa-entry]')!.querySelector('p')!
      const bodyStyle = getComputedStyle(paragraph)
      return {
        children: el.childElementCount,
        fontSize: statusStyle.fontSize,
        bodyFontSize: bodyStyle.fontSize,
        fontWeight: statusStyle.fontWeight,
        color: statusStyle.color,
        bodyColor: bodyStyle.color,
        animationName: statusStyle.animationName,
      }
    })
    expect(followStyle.children).toBe(0)
    expect(followStyle.fontSize).toBe(followStyle.bodyFontSize)
    expect(followStyle.fontWeight).toBe('400')
    expect(followStyle.color).not.toBe(followStyle.bodyColor)
    expect(followStyle.animationName).toBe('none')
    followGate.gate.release()
    await expect.poll(() => q1.innerText()).toContain('ARM64 shares the same pull queue.')
    expect(await q1.locator('[data-waiting-status]').count()).toBe(0)
    await expect.poll(async () => {
      const list = await fixture.api<SessionListValue>('session/list', { _request: {} })
      return list.items.every(item => !item.running)
    }).toBe(true)

    // 3. Bottom-composer Q&A ask shows inline muted Q (time). + plain "Queued for thread" until record_question lands.
    fixture.model.script = [askGate, textReply('Recorded Q2.')]
    const composer = page.locator('[data-composer-card] [contenteditable="true"]').first()
    await composer.click()
    await composer.fill('Why did Run 6 retry twice?')
    await composer.press('Enter')
    const pendingAsk = page.locator('[data-pending-ask]')
    await pendingAsk.waitFor({ timeout: 30_000 })
    expect(await pendingAsk.innerText()).toContain('Why did Run 6 retry twice?')
    const pendingStatus = pendingAsk.locator('[data-waiting-status="active"]')
    await pendingStatus.waitFor({ timeout: 30_000 })
    expect(await pendingStatus.innerText()).toBe('Queued for thread')
    askGate.gate.release()
    await page.locator('[data-qa="Q2"]').waitFor({ timeout: 30_000 })
    expect(await page.locator('[data-pending-ask]').count()).toBe(0)

    // 4. Slow decisions/archive RPC swaps the archive glyph to a spinning loading icon until the item leaves.
    let releaseArchiveRpc!: () => void
    const archiveRpcHeld = new Promise<void>((resolve) => { releaseArchiveRpc = resolve })
    await page.route('**/api/decisions/archive', async (route) => {
      await archiveRpcHeld
      await route.continue()
    }, { times: 1 })
    const archiveQ1 = q1.locator('[data-archive-control]')
    expect(await archiveQ1.locator('svg').getAttribute('data-icon')).toBe('dsw-icon-archive-outline-regular')
    await archiveQ1.click()
    await expect.poll(() => archiveQ1.getAttribute('aria-busy')).toBe('true')
    const spinner = await archiveQ1.locator('svg').evaluate((el) => {
      const style = getComputedStyle(el)
      return {
        icon: el.getAttribute('data-icon'),
        animationName: style.animationName,
        animationDuration: style.animationDuration,
        animationIterationCount: style.animationIterationCount,
      }
    })
    expect(spinner.icon).toBe('dsw-icon-loading-outline-regular')
    expect(spinner.animationName).toContain('ArchiveButton_spin')
    expect(spinner.animationDuration).toBe('1s')
    expect(spinner.animationIterationCount).toBe('infinite')
    releaseArchiveRpc()
    await expect.poll(() => page.locator('[data-qa="Q1"]').count()).toBe(0)
  }, 90_000)

  it('animates On the Go decision resolution and swipes in the next decision and Q&A', async () => {
    await seeded({
      decisions: [
        importedDecision(1, 'Ship OTG resolution animation now?', {
          context: 'First decision context.',
          options: [
            { letter: 'A', text: '**Ship now** — deploy the animation.' },
            { letter: 'B', text: 'Wait until tomorrow.' },
          ],
          recommendation: { option: 'A', reason: 'Ready to go.' },
        }),
        importedDecision(2, 'Enable follow-up swipe next?', {
          context: 'Second decision context.',
          options: [
            { letter: 'A', text: 'Keep current swipe.' },
            { letter: 'B', text: '**Tune easing** — smoother deceleration.' },
          ],
          recommendation: { option: 'B', reason: 'Feels crisper.' },
        }),
      ],
      questions: [
        importedQuestion(1, 'How fast is the swipe-in?', 'Confirm holds 380ms, then slides in 280ms.'),
      ],
    })
    const page = fixture.page
    await page.getByRole('tab', { name: 'On the Go' }).click()
    await expect.poll(() => page.locator('[data-on-the-go-deck]').count()).toBe(1)
    await expect.poll(() => page.locator('[data-otg-summary]').textContent()).toContain('Ship OTG resolution animation')

    // Observe resolving phase transitions via MutationObserver so short phases are never missed
    await page.evaluate(() => {
      const deck = document.querySelector<HTMLElement>('[data-on-the-go-deck]')!
      const log: { phase: string | null; exit: string | null; chosen: string | null; enterFrom: string | null; enterKind: string | null; enterText: string | null }[] = []
      const record = () => {
        const phase = deck.getAttribute('data-otg-resolving')
        const exit = deck.querySelector('[data-otg-slide="active"]')?.getAttribute('data-otg-exit') ?? null
        const chosen = deck.querySelector('[data-otg-option-chosen="true"]')?.getAttribute('data-otg-option') ?? null
        const enterSlide = deck.querySelector('[data-otg-slide="entering"]')
        const enterKind = enterSlide?.querySelector('[data-otg-slide-kind]')?.getAttribute('data-otg-slide-kind') ?? null
        log.push({
          phase,
          exit,
          chosen,
          enterFrom: enterSlide?.getAttribute('data-otg-enter-from') ?? null,
          enterKind,
          enterText: enterSlide?.textContent ?? null,
        })
      }
      const obs = new MutationObserver(record)
      obs.observe(deck, { attributes: true, attributeFilter: ['data-otg-resolving'], childList: true, subtree: true })
      ;(window as unknown as { __otgLog: typeof log; __otgObs: MutationObserver }).__otgLog = log
      ;(window as unknown as { __otgObs: MutationObserver }).__otgObs = obs
    })

    // 1. Resolve D1 -> fades non-chosen chrome, exits upward, then slides in D2 from right
    await page.locator('[data-otg-option="A"]').click()
    await expect.poll(() => page.locator('[data-otg-summary]').textContent()).toContain('Enable follow-up swipe next')
    await expect.poll(() => page.locator('[data-on-the-go-deck]').getAttribute('data-otg-resolving')).toBeNull()

    const log1 = await page.evaluate(() => {
      const w = window as unknown as { __otgLog: { phase: string | null; exit: string | null; chosen: string | null; enterFrom: string | null; enterKind: string | null; enterText: string | null }[] }
      const copy = [...w.__otgLog]
      w.__otgLog.length = 0
      return copy
    })
    expect(log1.some(entry => entry.phase === 'exiting' && entry.exit === 'up' && entry.chosen === 'A')).toBe(true)
    expect(log1.some(entry => entry.phase === 'entering' && entry.enterFrom === 'right' && entry.enterKind === 'decision' && entry.enterText?.includes('Enable follow-up swipe next'))).toBe(true)

    // 2. Resolve D2 -> exits upward then slides in Q1 (Q&A) from right
    await page.locator('[data-otg-option="B"]').click()
    await expect.poll(() => page.locator('[data-on-the-go-deck]').getAttribute('data-otg-kind')).toBe('qa-root')
    await expect.poll(() => page.locator('[data-on-the-go-deck]').getAttribute('data-otg-resolving')).toBeNull()

    const log2 = await page.evaluate(() => {
      const w = window as unknown as { __otgLog: { phase: string | null; exit: string | null; chosen: string | null; enterFrom: string | null; enterKind: string | null; enterText: string | null }[]; __otgObs: MutationObserver }
      w.__otgObs.disconnect()
      return [...w.__otgLog]
    })
    expect(log2.some(entry => entry.phase === 'exiting' && entry.exit === 'up' && entry.chosen === 'B')).toBe(true)
    expect(log2.some(entry => entry.phase === 'entering' && entry.enterFrom === 'right' && entry.enterKind === 'qa-root' && entry.enterText?.includes('How fast is the swipe-in?'))).toBe(true)
  }, 90_000)

  it('animates On the Go drop downward and slides in the next item from the right', async () => {
    await seeded({
      questions: [
        importedQuestion(1, 'First answered question?', 'Yes, archive this root answer.'),
        importedQuestion(2, 'Second live question?', 'Next item in the queue.'),
      ],
    })
    const page = fixture.page
    await page.getByRole('tab', { name: 'On the Go' }).click()
    await expect.poll(() => page.locator('[data-otg-summary]').textContent()).toContain('First answered question?')

    await page.evaluate(() => {
      const deck = document.querySelector<HTMLElement>('[data-on-the-go-deck]')!
      const log: { phase: string | null; kind: string | null; exit: string | null; enterFrom: string | null; enterKind: string | null; enterText: string | null }[] = []
      const record = () => {
        const enterSlide = deck.querySelector('[data-otg-slide="entering"]')
        const enterKind = enterSlide?.querySelector('[data-otg-slide-kind]')?.getAttribute('data-otg-slide-kind') ?? null
        log.push({
          phase: deck.getAttribute('data-otg-resolving'),
          kind: deck.getAttribute('data-otg-dismiss-kind'),
          exit: deck.querySelector('[data-otg-slide="active"]')?.getAttribute('data-otg-exit') ?? null,
          enterFrom: enterSlide?.getAttribute('data-otg-enter-from') ?? null,
          enterKind,
          enterText: enterSlide?.textContent ?? null,
        })
      }
      const obs = new MutationObserver(record)
      obs.observe(deck, { attributes: true, attributeFilter: ['data-otg-resolving', 'data-otg-dismiss-kind'], childList: true, subtree: true })
      ;(window as unknown as { __otgArchiveLog: typeof log; __otgArchiveObs: MutationObserver }).__otgArchiveLog = log
      ;(window as unknown as { __otgArchiveObs: MutationObserver }).__otgArchiveObs = obs
    })

    await page.locator('[data-otg-action="drop"]').click()
    await expect.poll(() => page.locator('[data-otg-summary]').textContent()).toContain('Second live question?')
    await expect.poll(() => page.locator('[data-on-the-go-deck]').getAttribute('data-otg-resolving')).toBeNull()

    const log = await page.evaluate(() => {
      const w = window as unknown as { __otgArchiveLog: { phase: string | null; kind: string | null; exit: string | null; enterFrom: string | null; enterKind: string | null; enterText: string | null }[]; __otgArchiveObs: MutationObserver }
      w.__otgArchiveObs.disconnect()
      return [...w.__otgArchiveLog]
    })
    expect(log.some(entry => entry.phase === 'exiting' && entry.kind === 'archive' && entry.exit === 'down')).toBe(true)
    expect(log.some(entry => entry.phase === 'entering' && entry.kind === 'archive' && entry.enterFrom === 'right' && entry.enterKind === 'qa-root' && entry.enterText?.includes('Second live question?'))).toBe(true)
  }, 90_000)

  it('keeps On the Go slide and active dictation uninterrupted when live feed updates insert items ahead', async () => {
    const { sessionId } = await seeded({
      decisions: [
        importedDecision(1, 'First queued decision', { urgency: { tier: 'soon', reason: 'Queued' } }),
        importedDecision(2, 'Target dictated decision', { urgency: { tier: 'low', reason: 'Later' } }),
      ],
    })
    const { page } = fixture

    // Stub browser microphone + MediaRecorder and fulfill STT transcription over the live RPC route.
    await page.evaluate(() => {
      const fakeStream = { getTracks: () => [{ stop: () => {} }] }
      Object.defineProperty(navigator, 'mediaDevices', {
        value: { getUserMedia: async () => fakeStream },
        configurable: true,
      })
      class StubMediaRecorder {
        state = 'inactive'
        mimeType = 'audio/webm'
        private listeners = new Map<string, ((ev: unknown) => void)[]>()
        static isTypeSupported() { return true }
        addEventListener(type: string, fn: (ev: unknown) => void) {
          this.listeners.set(type, [...this.listeners.get(type) ?? [], fn])
        }
        start() { this.state = 'recording' }
        stop() {
          this.state = 'inactive'
          for (const fn of this.listeners.get('dataavailable') ?? []) fn({ data: new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/webm' }) })
          for (const fn of this.listeners.get('stop') ?? []) fn({})
        }
      }
      ;(window as unknown as { MediaRecorder: unknown }).MediaRecorder = StubMediaRecorder
    })
    await page.route('**/api/decisions/transcribe', async (route) => {
      const { rpcId } = route.request().postDataJSON() as { rpcId: string }
      await route.fulfill({
        json: { type: 'server-response', rpcId, result: { ok: true, value: { text: 'Ship after checks' } } },
      })
    })

    // 1. Thread-level On the Go: navigate to D2 (2 / 2), start Custom option dictation, then insert urgent D3 ahead via live tool call.
    await page.getByRole('tab', { name: 'On the Go' }).click()
    await page.locator('[data-otg-summary]').waitFor({ timeout: 30_000 })
    expect(await page.locator('[data-otg-summary]').innerText()).toBe('First queued decision')
    expect(await page.locator('[data-on-the-go-deck]').innerText()).toContain('1 / 2')

    const deck = page.locator('[data-on-the-go-deck]')
    await deck.focus()
    await page.keyboard.press('ArrowRight')
    await expect.poll(() => page.locator('[data-otg-summary]').innerText()).toBe('Target dictated decision')
    expect(await deck.innerText()).toContain('2 / 2')

    await page.locator('[data-otg-action="custom"]').click()
    const recordingBtn = page.locator('[data-otg-action="custom"][data-otg-recording="true"]')
    await recordingBtn.waitFor({ timeout: 15_000 })
    await expect.poll(() => recordingBtn.isDisabled()).toBe(false)

    fixture.model.script = [
      toolReply('raise_decision', {
        title: 'Urgent inserted decision',
        context: 'Inserted ahead of D1 and D2 while dictating.',
        options: [{ text: 'Handle now' }, { text: 'Defer' }],
        recommendation: { option: 'A', reason: 'Urgent.' },
        urgency: { tier: 'now', reason: 'Blocking' },
      }),
      textReply('Raised urgent D3.'),
    ]
    await fixture.prompt(sessionId, 'Raise urgent decision while dictating.')
    await fixture.waitModel('Raise urgent decision while dictating.')

    // Live feed delivered D3 ahead of D2: total and current index update (2 / 2 -> 3 / 3) while D2 and recording stay untouched.
    await expect.poll(() => deck.innerText()).toContain('3 / 3')
    expect(await page.locator('[data-otg-summary]').innerText()).toBe('Target dictated decision')
    expect(await recordingBtn.isVisible()).toBe(true)
    expect(await recordingBtn.isDisabled()).toBe(false)

    // Finish dictation and verify the answer lands on D2 (not D3 or D1).
    fixture.model.script = [textReply('Noted D2 answer.')]
    await recordingBtn.click()
    await expect.poll(async () => {
      const view = await fixture.thread(sessionId)
      return decision(view, 2).answers.at(-1)?.words
    }).toBe('Ship after checks')

    // 2. Global On the Go: start dictating a follow-up on D1 while a second thread posts a brand-new decision ahead.
    await page.getByRole('button', { name: /Decisions/ }).first().click()
    await page.locator('[data-decisions-page]').waitFor({ timeout: 30_000 })
    await page.getByRole('tab', { name: 'On the Go' }).click()
    const globalDeck = page.locator('[data-global-on-the-go] [data-on-the-go-deck]')
    await globalDeck.locator('[data-otg-summary]').waitFor({ timeout: 30_000 })
    // Move to D1 ("First queued decision", 2 / 2 after D3 urgent and D2 answered) and start Follow-up dictation.
    await globalDeck.focus()
    await page.keyboard.press('ArrowRight')
    await expect.poll(() => globalDeck.locator('[data-otg-summary]').innerText()).toBe('First queued decision')
    await expect.poll(() => globalDeck.innerText()).toContain('2 / 2')

    await globalDeck.locator('[data-otg-action="follow-up"]').click()
    const globalRecBtn = globalDeck.locator('[data-otg-action="follow-up"][data-otg-recording="true"]')
    await globalRecBtn.waitFor({ timeout: 15_000 })
    await expect.poll(() => globalRecBtn.isDisabled()).toBe(false)

    // Create a newer thread with an open decision (sorts ahead of Browser T1 in sessions.ids).
    const secondId = await fixture.newThread('Browser T2 Newer')
    await fixture.import(secondId, {
      decisions: [importedDecision(1, 'Newer thread decision', { urgency: { tier: 'now', reason: 'Newer' } })],
    })
    // Global OTG inserts the newer thread's decision ahead: 2 / 2 -> 3 / 3 while D1 and active recording stay untouched.
    await expect.poll(() => globalDeck.innerText()).toContain('3 / 3')
    expect(await globalDeck.locator('[data-otg-summary]').innerText()).toBe('First queued decision')
    expect(await globalRecBtn.isVisible()).toBe(true)
    expect(await globalRecBtn.isDisabled()).toBe(false)

    fixture.model.script = [textReply('Noted D1 follow-up.')]
    await globalRecBtn.click()
    await expect.poll(async () => {
      const view = await fixture.thread(sessionId)
      return decision(view, 1).followUps.at(-1)?.question
    }).toBe('Ship after checks')

    // 3. D1: B — live revise_decision stops item-bound Custom dictation with an explicit notice, while Dictate chat stays alive if the decision closes.
    await globalDeck.locator('[data-otg-action="custom"]').click()
    const customRec = globalDeck.locator('[data-otg-action="custom"][data-otg-recording="true"]')
    await customRec.waitFor({ timeout: 15_000 })
    await expect.poll(() => customRec.isDisabled()).toBe(false)

    fixture.model.script = [
      toolReply('revise_decision', {
        id: 'D1',
        title: 'First queued decision revised',
        summary: 'First queued decision revised',
      }),
      textReply('Revised D1.'),
    ]
    await fixture.prompt(sessionId, 'Revise D1 while dictating custom answer.')
    await fixture.waitModel('Revise D1 while dictating custom answer.')

    await expect.poll(() => globalDeck.getByRole('alert').innerText()).toBe('Dictation stopped — D1 was updated.')
    expect(await customRec.count()).toBe(0)
    expect(await globalDeck.locator('[data-otg-summary]').innerText()).toBe('First queued decision revised')

    // Start Dictate chat on D1, then close D1 remotely: thread-level chat dictation stays alive and delivers to the thread.
    await globalDeck.locator('[data-otg-action="chat"]').click()
    const chatRec = globalDeck.locator('[data-otg-action="chat"][data-otg-recording="true"]')
    await chatRec.waitFor({ timeout: 15_000 })
    await expect.poll(() => chatRec.isDisabled()).toBe(false)

    fixture.model.script = [
      toolReply('update_decision', { id: 'D1', action: 'close', reason: 'moot', consequence: 'Closed while user dictates chat.' }),
      textReply('Closed D1.'),
    ]
    await fixture.prompt(sessionId, 'Close D1 while user dictates chat.')
    await fixture.waitModel('Close D1 while user dictates chat.')

    await expect.poll(async () => {
      const view = await fixture.thread(sessionId)
      return view.items.some(item => item.kind === 'decision' && item.number === 1 && item.state === 'open')
    }).toBe(false)
    expect(await chatRec.isVisible()).toBe(true)
    expect(await chatRec.isDisabled()).toBe(false)

    fixture.model.script = [textReply('Received chat dictation.')]
    await chatRec.click()
    await fixture.waitModel('Ship after checks')
    await expect.poll(() => chatRec.count()).toBe(0)
  }, 120_000)

  it('sends a Q&A follow-up directly from an expanded row on the global Q&A page and renders its live answer', async () => {
    await seeded({
      questions: [
        importedQuestion(1, 'Why did the eval time out?', 'The worker hit the 600s step deadline.'),
      ],
    })
    const { page } = fixture
    await page.getByRole('button', { name: 'Decisions', exact: true }).click()
    await page.locator('[data-decisions-page]').waitFor({ timeout: 15_000 })
    await page.getByRole('tab', { name: 'Q&A', exact: true }).click()
    const row = page.locator('[data-decisions-page] [id="decisions-page-qa-panel"] [data-page-item]').first()
    await row.waitFor({ timeout: 15_000 })
    await row.locator('button[aria-expanded="false"]').click()

    const box = row.getByRole('textbox', { name: 'Follow up on Q1…' })
    await box.waitFor({ timeout: 15_000 })

    fixture.model.script = [
      toolReply('answer_question', { id: 'Q1', answer: 'Increasing the deadline to 900s cleared it.' }),
      textReply('Answered Q1.1.'),
    ]
    await box.fill('Does 900s fix it?')
    await box.press('Enter')

    await fixture.waitModel('Q1 follow-up: "Does 900s fix it?"')
    await expect.poll(async () => await box.inputValue()).toBe('')
    await row.locator('[data-qa-entry="1"]').waitFor({ timeout: 15_000 })
    await expect.poll(async () => await row.locator('[data-qa-entry="1"]').innerText()).toContain('Does 900s fix it?')
    await expect.poll(async () => await row.locator('[data-qa-entry="1"]').innerText()).toContain('Increasing the deadline to 900s cleared it.')

    // Narrow mobile viewport: follow-up input stays within bounds without horizontal overflow.
    await page.setViewportSize({ width: 390, height: 844 })
    const narrowBox = await box.boundingBox()
    expect(narrowBox).not.toBeNull()
    expect(narrowBox!.x).toBeGreaterThanOrEqual(0)
    expect(narrowBox!.x + narrowBox!.width).toBeLessThanOrEqual(390.5)
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(overflow).toBeLessThanOrEqual(1)
  }, 120_000)
})

function fakemodelRequests(fixture: BrowserFixture): number {
  return fixture.model.requests.filter(request => request.url?.includes('chat/completions')).length
}

function decision(view: ThreadView, number: number): DecisionRecord {
  const item = view.items.find(item => item.kind === 'decision' && item.number === number)
  if (item?.kind !== 'decision') throw new Error(`Missing D${number}`)
  return item
}
  async function archiveColumns(reference: Locator, archive: Locator): Promise<void> {
    const measured = await reference.evaluate((element) => {
      const heading = element.querySelector<HTMLElement>('h2, [data-qa-entry] strong, [aria-expanded]')
      if (heading === null) throw new Error('An item heading is required for archive column comparison')
      const range = document.createRange()
      range.selectNodeContents(heading.firstElementChild ?? heading)
      const line = [...range.getClientRects()][0] ?? heading.getBoundingClientRect()
      return { left: line.x, right: (heading.closest<HTMLElement>('[class*="summaryHeading"]') ?? element).getBoundingClientRect().right }
    })
    const actual = await archive.evaluate((section) => {
      const firstLine = (element: HTMLElement | null): number => {
        if (element === null) throw new Error('Missing an archive label, reason or Restore control')
        const range = document.createRange()
        range.selectNodeContents(element)
        return ([...range.getClientRects()][0] ?? element.getBoundingClientRect()).x
      }
      const rule = section.getBoundingClientRect()
      const record = section.querySelector<HTMLElement>('[data-archive-item]')
      return {
        disclosure: firstLine(section.querySelector<HTMLElement>('[data-archive-disclosure]')),
        label: firstLine(record?.querySelector<HTMLElement>('[aria-expanded]') ?? null),
        reason: firstLine(record?.querySelector<HTMLElement>('[class*="reason"]') ?? null),
        restore: record?.querySelector<HTMLElement>('[aria-label^="Restore "]')?.getBoundingClientRect().right,
        ruleLeft: rule.left, ruleRight: rule.right,
      }
    })
    console.log(`[archive column] ${JSON.stringify({ reference: measured, actual })}`)
    expect(Math.abs(actual.disclosure - measured.left)).toBeLessThanOrEqual(1)
    expect(Math.abs(actual.label - measured.left)).toBeLessThanOrEqual(1)
    expect(Math.abs(actual.reason - measured.left)).toBeLessThanOrEqual(1)
    expect(Math.abs(actual.ruleLeft - measured.left)).toBeLessThanOrEqual(1)
    expect(Math.abs(actual.ruleRight - measured.right)).toBeLessThanOrEqual(1)
    expect(actual.restore).toBeDefined()
    expect(Math.abs(actual.restore! - measured.right)).toBeLessThanOrEqual(1)
  }
