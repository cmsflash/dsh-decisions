import { spawn, spawnSync } from 'node:child_process'
import { createWriteStream } from 'node:fs'
import { mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { homedir, tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { ChildProcess } from 'node:child_process'
import type { WriteStream } from 'node:fs'
import type { Server, ServerResponse } from 'node:http'
import type { Browser, BrowserContext, Locator, Page } from 'playwright'
import type { TestContext } from 'vitest'
import { chromium } from 'playwright'
import { expect } from 'vitest'
import type { ImportedDecision, ImportedEntry, ImportedQuestion, ThreadView } from '../../src/host/types.ts'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const REGISTRY = path.join(process.env.HOME ?? '', '.agents/skills/dev-servers/scripts/dev_servers.py')
const CHAT = 'Message or run a task, / commands, @ files or sessions'

type JsonObject = Record<string, unknown>

export interface ModelTool {
  readonly name?: string
  readonly function?: { readonly name?: string }
}

interface ModelMessage {
  readonly role?: string
  readonly content?: string | readonly { readonly text?: string }[]
  readonly tool_calls?: readonly { readonly function: { readonly name: string } }[]
}

export interface ModelRequest {
  readonly url?: string | undefined
  readonly body?: {
    readonly messages?: readonly ModelMessage[]
    readonly tools?: readonly ModelTool[]
  } & JsonObject | undefined
}

interface Gate {
  readonly promise: Promise<void>
  readonly release: () => void
}

export type ModelReply =
  | { readonly kind: 'text'; readonly text: string; readonly gate?: Gate }
  | { readonly kind: 'tool'; readonly name: string; readonly args: JsonObject; readonly gate?: Gate }

interface WorkspaceCreated {
  readonly workspace?: { readonly workspaceId?: string; readonly id?: string }
  readonly workspaceId?: string
  readonly id?: string
}

export interface SessionListValue {
  readonly items: readonly { readonly sessionId: string; readonly running: boolean }[]
}

interface Geometry {
  readonly height: number
  readonly paddingTop: string
  readonly paddingBottom: string
  readonly marginTop: string
  readonly marginBottom: string
}

function registry(...args: string[]) {
  const result = spawnSync('python3', [REGISTRY, ...args], { encoding: 'utf8' })
  if (result.status !== 0) throw new Error(`dev server registry failed: ${result.stdout}${result.stderr}`)
  return result.stdout.trim()
}

function nextPort() {
  const port = Number(registry('next', '--bare'))
  if (Number.isInteger(port) && port !== 8216 && port !== 8217) return port
  for (let candidate = 8218; candidate <= 8299; candidate += 1) {
    if (spawnSync('python3', [REGISTRY, 'check', String(candidate)], { stdio: 'ignore' }).status === 0) return candidate
  }
  throw new Error(`No usable loopback port: ${port}`)
}

function sleep(milliseconds: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, milliseconds))
}

function deferred() {
  let resolve!: () => void
  const promise = new Promise<void>(ok => { resolve = ok })
  return { promise, release: () => { resolve() } }
}

export function textReply(text = 'Done.'): ModelReply {
  return { kind: 'text', text }
}

export function toolReply(name: string, args: JsonObject): ModelReply {
  return { kind: 'tool', name, args }
}

export function gatedReply(reply: ModelReply = textReply()): ModelReply & { readonly gate: Gate } {
  const gate = deferred()
  return { ...reply, gate }
}

class FakeModel {
  readonly requests: ModelRequest[] = []
  readonly server: Server
  script: ModelReply[] = []
  private readonly gates = new Set<Gate>()

  constructor() {
    this.server = createServer((request, response) => {
      if (request.method === 'GET') {
        response.writeHead(200, { 'content-type': 'application/json' })
        response.end(JSON.stringify({
          object: 'list',
          data: [
            { id: 'fake-1', object: 'model', owned_by: 'browser-test' },
            {
              id: 'fake-2', object: 'model', owned_by: 'browser-test', name: 'Browser Fake 2',
              context_window: 128000, max_tokens: 4096, reasoning_efforts: ['low', 'medium', 'high'],
            },
          ],
        }))
        return
      }
      const chunks: Buffer[] = []
      request.on('data', chunk => { chunks.push(chunk) })
      request.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8')
        const body = text === '' ? undefined : JSON.parse(text)
        this.requests.push({ url: request.url, body })
        const reply = this.script.shift() ?? textReply()
        void this.respond(response, reply)
      })
    })
  }

  async respond(response: ServerResponse, reply: ModelReply): Promise<void> {
    if (reply.gate !== undefined) {
      this.gates.add(reply.gate)
      await reply.gate.promise
      this.gates.delete(reply.gate)
    }
    if (response.destroyed) return
    response.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'close' })
    const base = { id: `chatcmpl-${this.requests.length}`, object: 'chat.completion.chunk', created: Math.floor(Date.now() / 1000), model: 'fake-1' }
    const emit = (payload: JsonObject): void => { response.write(`data: ${JSON.stringify({ ...base, ...payload })}\n\n`) }
    emit({ choices: [{ index: 0, delta: { role: 'assistant', content: '' }, finish_reason: null }] })
    if (reply.kind === 'tool') {
      emit({ choices: [{ index: 0, delta: { tool_calls: [{ index: 0, id: `call_${this.requests.length}`, type: 'function', function: { name: reply.name, arguments: JSON.stringify(reply.args) } }] }, finish_reason: null }] })
      emit({ choices: [{ index: 0, delta: {}, finish_reason: 'tool_calls' }] })
    } else {
      emit({ choices: [{ index: 0, delta: { content: reply.text }, finish_reason: null }] })
      emit({ choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] })
    }
    emit({ choices: [], usage: { prompt_tokens: 10, completion_tokens: 8, total_tokens: 18 } })
    response.end('data: [DONE]\n\n')
  }

  async start(port: number): Promise<void> {
    await new Promise<void>((resolve, reject) => { this.server.once('error', reject).listen(port, '127.0.0.1', () => { resolve() }) })
  }

  releaseAll() {
    for (const gate of this.gates) gate.release()
  }

  contains(text: string): boolean {
    return this.requests.some(({ body }) => (body?.messages ?? []).some(message =>
      message.role === 'user' && (typeof message.content === 'string' ? message.content :
        (message.content ?? []).map(part => part.text ?? '').join('')) === text))
  }

  async close(): Promise<void> {
    this.releaseAll()
    const closed = new Promise(resolve => this.server.close(resolve))
    this.server.closeAllConnections()
    await closed
  }
}

class HostProcess {
  private generation = 0
  private child: ChildProcess | undefined
  private log: WriteStream | undefined
  private exited?: Promise<{ readonly code: number | null; readonly signal: NodeJS.Signals | null }>
  private readonly fixture: BrowserFixture
  startupUrl = ''
  registered = false

  constructor(fixture: BrowserFixture) {
    this.fixture = fixture
    this.generation = 0
  }

  async start(): Promise<void> {
    const { checkout, home, modelPort, port, env } = this.fixture
    this.generation += 1
    const logPath = path.join(home, `server-${this.generation}.log`)
    await writeFile(logPath, '')
    const log = createWriteStream(logPath, { flags: 'a' })
    const overlay = path.join(home, 'model.yml')
    await writeFile(overlay, [
      '- id: llm-deepseek', '  disabled: true',
      '- id: llm-pi-ai', '  config:', '    providers:', '      fake:', '        displayName: Browser Fake',
      '        apiKeyEnv: GATE_MODEL_API_KEY', '        api: openai-completions', `        baseURL: http://127.0.0.1:${modelPort}/v1`,
      '        models:', '          - id: fake-1', '            name: Browser Fake 1', '            contextWindow: 128000', '            maxTokens: 4096',
      '          - id: fake-2', '            name: Browser Fake 2', '            contextWindow: 128000', '            maxTokens: 4096',
      '            reasoningEfforts:', '              low: low', '              medium: medium', '              high: high',
      '            compat:', '              supportsReasoningEffort: true', '              thinkingFormat: openai',
      '- id: agent-default-model', '  config:', '    provider: fake', '    model: fake-1', '',
    ].join('\n'))
    const child = spawn(process.execPath, [
      'apps/cli/lib/bin.js', '--patch', 'apps/web/tests/pin-browse-picker.overlay.yml', '--patch', overlay,
      '--profile', 'web', '--no-open', '--host', '127.0.0.1', '--port', String(port),
    ], { cwd: checkout, env, stdio: ['ignore', 'pipe', 'pipe'] })
    this.child = child
    this.log = log
    this.exited = new Promise(resolve => { child.once('exit', (code, signal) => { resolve({ code, signal }) }) })
    child.stdout.pipe(log)
    child.stderr.pipe(log)
    const deadline = Date.now() + 60_000
    let startupUrl: string | undefined
    while (Date.now() < deadline) {
      if (child.exitCode !== null || child.signalCode !== null) throw new Error(`Host exited during startup; see ${logPath}`)
      const match = /dsh web: (http:\/\/127\.0\.0\.1:\d+\/\?token=\S+)/.exec(await readFile(logPath, 'utf8'))
      if (match) { startupUrl = match[1]; break }
      await sleep(100)
    }
    if (startupUrl === undefined) throw new Error(`Host printed no startup URL; see ${logPath}`)
    this.startupUrl = startupUrl
    registry('register', '--thread', 'Plugin Browser Tests', '--harness', 'dsh', '--app', 'dsh decisions browser Host', '--path', checkout, '--port', String(port))
    this.registered = true
  }

  async stop(): Promise<void> {
    if (this.child !== undefined && this.child.exitCode === null && this.child.signalCode === null) {
      this.child.kill('SIGTERM')
      const outcome = await Promise.race([this.exited, sleep(15_000).then(() => undefined)])
      if (outcome === undefined) {
        this.child.kill('SIGKILL')
        await this.exited
      }
    }
    if (this.log !== undefined) {
      const log = this.log
      const ended = new Promise<boolean>(resolve => { log.once('finish', () => { resolve(true) }) })
      log.end()
      if (!await Promise.race([ended, sleep(5_000).then(() => false)])) log.destroy()
    }
    if (this.registered) {
      registry('unregister', '--port', String(this.fixture.port))
      this.registered = false
    }
    this.child = undefined
    this.log = undefined
  }
}

export function importedDecision(number: number, title: string, overrides: Partial<ImportedDecision> = {}): ImportedDecision {
  return {
    number, title, context: `${title} context.`,
    options: [{ letter: 'A', text: 'Proceed', draftReply: 'Proceeding.' }, { letter: 'B', text: 'Wait' }],
    recommendation: { option: 'A', reason: 'The browser fixture can proceed.' }, followUps: [], ...overrides,
  }
}

export function importedQuestion(number: number, question: string, answer?: string, extraEntries: ImportedEntry[] = []): ImportedQuestion {
  return {
    number,
    entries: [{ index: 0, question, askedAt: '2026-01-15T01:00:00.000Z', ...(answer === undefined ? {} : { answer }) }, ...extraEntries],
  }
}

export class BrowserFixture {
  readonly task: TestContext
  readonly checkout: string
  home = ''
  model!: FakeModel
  modelPort!: number
  port!: number
  modelRegistered = false
  host!: HostProcess
  base = ''
  env: NodeJS.ProcessEnv = {}
  browser?: Browser
  context!: BrowserContext
  page!: Page
  consoleErrors: string[] = []
  workspaceId = ''

  constructor(task: TestContext) {
    this.task = task
    const checkout = process.env.DSH_BROWSER_CHECKOUT
    if (!checkout) throw new Error('DSH_BROWSER_CHECKOUT is required; use pnpm test:browser --checkout <built tree>')
    this.checkout = checkout
    this.home = ''
  }

  async start({ touch = false, restarting = false, mermaid = false }: { touch?: boolean; restarting?: boolean; mermaid?: boolean } = {}): Promise<this> {
    this.home = await mkdtemp(path.join(tmpdir(), 'dsh-decisions-browser-'))
    this.model = new FakeModel()
    this.modelPort = nextPort()
    await this.model.start(this.modelPort)
    registry('register', '--thread', 'Plugin Browser Tests', '--harness', 'dsh', '--app', 'dsh decisions browser fake model', '--path', this.home, '--port', String(this.modelPort))
    this.modelRegistered = true
    this.port = nextPort()
    this.env = { ...process.env, DSH_HOME: this.home, GATE_MODEL_API_KEY: 'browser-test', CI: 'true' }
    for (const name of ['DSH_PROFILE', 'DSH_PROFILE_DIR', 'DSH_WEB_URL', 'DSH_SESSION_ID', 'DSH_SHELL', 'LITELLM_BASE_URL']) delete this.env[name]
    const xdg = path.join(this.home, 'xdg')
    await mkdir(path.join(this.home, 'Documents'), { recursive: true })
    await mkdir(xdg, { recursive: true })
    await writeFile(path.join(xdg, 'user-dirs.dirs'), `XDG_DOCUMENTS_DIR="${path.join(this.home, 'Documents')}"\n`)
    this.env.XDG_CONFIG_HOME = xdg
    if (mermaid) {
      const source = await realpath(process.env.DSH_MERMAID_DIR ?? path.join(homedir(), '.dsh', 'profiles', 'web', 'node_modules', 'dsh-mermaid'))
      const local = path.join(this.home, 'plugins', 'dsh-mermaid')
      await mkdir(path.dirname(local), { recursive: true })
      await symlink(source, local, 'dir')
      const install = spawnSync(process.execPath, ['apps/cli/lib/bin.js', 'plugin', '--profile', 'web', 'add', `link:${local}`], {
        cwd: this.checkout, env: this.env, encoding: 'utf8', timeout: 60_000,
      })
      if (install.status !== 0) throw new Error(`Mermaid plugin install failed: ${install.stdout}${install.stderr}`)
    }
    const install = spawnSync(process.execPath, ['apps/cli/lib/bin.js', 'plugin', '--profile', 'web', 'add', `link:${ROOT}`], {
      cwd: this.checkout, env: this.env, encoding: 'utf8', timeout: 60_000,
    })
    if (install.status !== 0) throw new Error(`Plugin install failed: ${install.stdout}${install.stderr}`)
    this.host = new HostProcess(this)
    await this.host.start()
    this.base = `http://127.0.0.1:${this.port}/`
    this.browser = await chromium.launch({ channel: 'chrome', headless: true })
    this.context = await this.browser.newContext({
      viewport: touch ? { width: 390, height: 844 } : { width: 1280, height: 800 },
      ...(touch ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}),
      locale: 'en-US', timezoneId: 'America/Los_Angeles', colorScheme: 'dark',
    })
    this.page = await this.context.newPage()
    this.consoleErrors = []
    this.attachErrorWatch(this.page, { restarting })
    await this.page.goto(this.host.startupUrl, { waitUntil: 'load' })
    await this.page.locator('[class*="frame"]').first().waitFor({ timeout: 30_000 })
    const notice = this.page.getByRole('button', { name: 'Continue', exact: true })
    if (await notice.count()) {
      await notice.click()
      await this.page.getByRole('dialog').waitFor({ state: 'detached' })
    }
    await this.page.getByRole('button', { name: 'Decisions', exact: true }).waitFor({ timeout: 30_000 })
    const workspacePath = path.join(this.home, 'workspace')
    await mkdir(workspacePath, { recursive: true })
    const created = await this.api<WorkspaceCreated>('workspace/create', { request: { path: workspacePath } })
    const workspaceId = created.workspace?.workspaceId ?? created.workspace?.id ?? created.workspaceId ?? created.id
    if (!workspaceId) throw new Error(`Workspace create returned no id: ${JSON.stringify(created)}`)
    this.workspaceId = workspaceId
    return this
  }

  attachErrorWatch(page: Page, { restarting = false }: { restarting?: boolean } = {}): void {
    page.on('pageerror', error => { this.consoleErrors.push(`pageerror: ${String(error)}`) })
    page.on('console', message => {
      if (message.type() !== 'error') return
      const text = message.text()
      const url = message.location().url
      // The Host's offline monitor probes an endpoint that is absent on this build; it is not a plugin failure.
      if (url.endsWith('/api/offline-probe') && /Failed to load resource/.test(text)) return
      if (restarting && text.includes('[session-status] Reminders could not be synchronized')) return
      if (restarting && /WebSocket|ERR_CONNECTION_REFUSED|ERR_INCOMPLETE_CHUNKED_ENCODING|ERR_CONNECTION_RESET|ERR_NETWORK_CHANGED|Connection closed|network|fetch/u.test(text)) return
      this.consoleErrors.push(`${text} (${url})`)
    })
  }

  async api<T = unknown>(endpoint: string, args: JsonObject = {}): Promise<T> {
    return await this.page.evaluate(async ({ endpoint, args }: { endpoint: string; args: JsonObject }) => {
      const response = await fetch(`/api/${endpoint}`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ type: 'client-request', rpcId: crypto.randomUUID(), method: endpoint, payload: { args } }),
      })
      const receipt = await response.json()
      const result = receipt.result
      if (!response.ok || result?.ok === false) throw new Error(`${endpoint}: ${JSON.stringify(receipt)}`)
      return result?.ok === true ? result.value : receipt
    }, { endpoint, args }) as Promise<T>
  }

  async newPage(options: { restarting?: boolean } = {}): Promise<Page> {
    const page = await this.context.newPage()
    this.attachErrorWatch(page, options)
    await page.goto(this.base, { waitUntil: 'load' })
    await page.locator('[class*="frame"]').first().waitFor({ timeout: 30_000 })
    return page
  }

  async newThread(title: string, { enableTools = true }: { enableTools?: boolean } = {}): Promise<string> {
    const sessionId = `session-${crypto.randomUUID()}`
    await this.api('session/create', { request: { sessionId, workspaceId: this.workspaceId } })
    await this.api('session/selectModel', { request: { sessionId, provider: 'fake', model: 'fake-1' } })
    await this.api('session/rename', { request: { sessionId, title } })
    if (enableTools) await this.api('decisions/enable', { sessionId })
    return sessionId
  }

  async import(sessionId: string, { decisions = [], questions = [] }: { decisions?: ImportedDecision[]; questions?: ImportedQuestion[] }) {
    const maximum = (items: { readonly number: number }[]): number => Math.max(0, ...items.map(item => item.number))
    const result = await this.api<{ outcome: string }>('decisions/import', { request: {
      sessionId, decisions, questions,
      next: { decision: maximum(decisions) + 1, qa: maximum(questions) + 1, log: 1 },
      legacy: { migratedAt: '2026-01-15T00:00:00.000Z' },
    } })
    if (result.outcome !== 'imported') throw new Error(`Import failed: ${JSON.stringify(result)}`)
    return result
  }

  async thread(sessionId: string): Promise<ThreadView> {
    return await this.api<ThreadView>('decisions/thread', { sessionId })
  }

  async prompt(sessionId: string, text: string) {
    return await this.api('session/prompt', { request: {
      requestId: crypto.randomUUID(), sessionId, mode: 'steer', clientTimeZone: 'America/Los_Angeles',
      content: [{ type: 'text', text }],
    } })
  }

  async openThread(title: string, page: Page = this.page, touch = false): Promise<void> {
    const act = async (locator: ReturnType<Page['getByText']>): Promise<void> => { if (touch) await locator.tap(); else await locator.click() }
    const notice = page.getByRole('button', { name: 'Continue', exact: true })
    if (await notice.count() && await notice.first().isVisible()) {
      await act(notice.first())
      await page.getByRole('dialog').waitFor({ state: 'detached' })
    }
    if (touch && await page.locator('[data-conversation-tabs]').count()) {
      await act(page.getByRole('button', { name: 'Back', exact: true }).first())
      await page.locator('[data-conversation-tabs]').waitFor({ state: 'detached' })
    }
    const target = page.getByText(title, { exact: true }).first()
    for (let step = 0; step < 30 && await target.count() === 0; step += 1) {
      const collapsed = page.locator('[role="treeitem"][aria-expanded="false"]').last()
      if (await collapsed.count()) await act(collapsed)
      else {
        const more = page.getByText(/^Show \d+ more sessions$/u).first()
        if (!await more.count()) break
        await act(more)
      }
    }
    await target.waitFor({ timeout: 30_000 })
    await act(target)
    await page.locator('[data-conversation-tabs]').waitFor({ timeout: 30_000 })
  }

  async openTab(name: string, page: Page = this.page, touch = false): Promise<void> {
    const act = async (locator: ReturnType<Page['getByRole']>): Promise<void> => { if (touch) await locator.tap(); else await locator.click() }
    const tab = page.getByRole('tab', { name: new RegExp(`^${name}(?:$|\\s)`, 'u') })
    if (await tab.count()) await act(tab.first())
    else {
      await act(page.getByRole('button', { name: 'More conversation views' }))
      await act(page.getByRole('menuitem', { name, exact: true }).or(page.getByRole('menuitemradio', { name, exact: true })).first())
    }
  }

  async openGlobal(page: Page = this.page, touch = false): Promise<void> {
    const notice = page.getByRole('button', { name: 'Continue', exact: true })
    if (await notice.count() && await notice.first().isVisible()) {
      if (touch) await notice.first().tap()
      else await notice.first().click()
      await page.getByRole('dialog').waitFor({ state: 'detached' })
    }
    if (touch && await page.locator('[data-conversation-tabs]').count()) {
      await page.getByRole('button', { name: 'Back', exact: true }).first().tap()
      await page.getByRole('button', { name: 'Decisions', exact: true }).first().waitFor({ state: 'visible' })
    }
    await (touch ? page.getByRole('button', { name: 'Decisions', exact: true }).tap() : page.getByRole('button', { name: 'Decisions', exact: true }).click())
    await page.locator('[data-decisions-page]').waitFor({ timeout: 30_000 })
  }

  async hasComposerSeam(page: Page = this.page): Promise<boolean> {
    return await page.evaluate(async () => {
      const graph: { entries: { id: string; url: string }[] } | undefined = Reflect.get(window, '__DSH_BOOT__')
      const entry = graph?.entries?.find(row => row.id === '@deepseek-ai/dsh-client-ui-conversation')
      if (!entry) throw new Error('The boot graph has no ui-conversation entry')
      const response = await fetch(entry.url)
      if (!response.ok) throw new Error(`Could not read ui-conversation from ${entry.url}: ${response.status}`)
      const source = await response.text()
      return source.includes('composerModes') && source.includes('data-composer-mode')
    })
  }

  async requireSeam(): Promise<boolean> {
    if (await this.hasComposerSeam()) return true
    if (process.env.DSH_EXPECT_SEAM === '1') throw new Error('--expect-seam requires the composer-mode API, but it is absent from this checkout')
    console.log(`[browser] SKIP ${this.task.task.name}: checkout has no composer-mode API (detected from ui-conversation in the page)`)
    this.task.skip('checkout has no composer-mode API')
  }

  async requireNoSeam(): Promise<boolean> {
    if (!await this.hasComposerSeam()) return true
    if (process.env.DSH_EXPECT_SEAM === '1') this.task.skip('the plain-base fallback is not part of an --expect-seam run')
    console.log(`[browser] SKIP ${this.task.task.name}: checkout has the composer-mode API; plain-base behavior is not applicable`)
    this.task.skip('checkout has the composer-mode API')
  }

  async waitModel(text: string): Promise<void> {
    await expect.poll(() => this.model.contains(text), { timeout: 30_000 }).toBe(true)
  }

  async waitDelivery(sessionId: string, stage: string): Promise<void> {
    await expect.poll(async () => {
      const view = await this.thread(sessionId)
      return view.items.flatMap(item => item.kind === 'decision' ? item.answers : []).at(-1)?.delivery?.stage
    }).toBe(stage)
  }

  async stop(): Promise<void> {
    const errors = []
    if (this.browser) await this.browser.close().catch(error => { errors.push(error) })
    if (this.host) await this.host.stop().catch(error => { errors.push(error) })
    if (this.model) await this.model.close().catch(error => { errors.push(error) })
    if (this.modelRegistered) {
      try {
        registry('unregister', '--port', String(this.modelPort))
        this.modelRegistered = false
      } catch (error) { errors.push(error) }
    }
    if (this.task.task.result?.state === 'pass' || this.task.task.result?.state === 'skip') {
      await rm(this.home, { recursive: true, force: true })
    } else {
      console.error(`[browser] retained scratch home for diagnosis: ${this.home}`)
    }
    if (errors.length > 0) throw new AggregateError(errors, 'Browser fixture cleanup failed')
  }
}

export async function plainParagraph(page: Page, countSelector: string, bodySelector: string): Promise<void> {
  const result = await page.locator(countSelector).evaluate((element, body) => {
    const otherElement = document.querySelector(body)
    if (!otherElement) throw new Error(`Missing comparison paragraph ${body}`)
    const own = getComputedStyle(element)
    const other = getComputedStyle(otherElement)
    return {
      font: own.font === other.font, fontSize: own.fontSize === other.fontSize,
      color: own.color === other.color, fontWeight: own.fontWeight === other.fontWeight,
      marginTop: own.marginTop === other.marginTop, marginBottom: own.marginBottom === other.marginBottom,
      border: own.border, background: own.background, position: own.position,
    }
  }, bodySelector)
  expect(result).toMatchObject({ font: true, fontSize: true, color: true, fontWeight: true, marginTop: true, marginBottom: true, position: 'static' })
  expect(result.border.startsWith('0px')).toBe(true)
  expect(result.background).toContain('rgba(0, 0, 0, 0)')
}

export async function clickGuard(page: Page): Promise<void> {
  // The item surface intentionally ignores pointer clicks for 150 ms after answering or archiving to catch clicks aimed at its old layout.
  await page.waitForTimeout(160)
}

export async function markerGeometry(item: Locator): Promise<{ marker: Geometry; chain: (Geometry & { tag: string; data: string | null; class: string | null })[] }> {
  return await item.evaluate(element => {
    const rect = (target: Element): Geometry => {
      const box = target.getBoundingClientRect()
      const style = getComputedStyle(target)
      return { height: box.height, paddingTop: style.paddingTop, paddingBottom: style.paddingBottom, marginTop: style.marginTop, marginBottom: style.marginBottom }
    }
    const marker = element.matches('[data-marker]') ? element : element.querySelector('[data-marker]')
    if (!marker) throw new Error('No marker to measure')
    const chain: (Geometry & { tag: string; data: string | null; class: string | null })[] = []
    for (let node: Element | SVGElement | null = marker; node && node !== document.body; node = node.parentElement) {
      chain.push({ tag: node.tagName, data: node.getAttribute('data-page-item') ?? node.getAttribute('data-decision') ?? node.getAttribute('data-marker'), class: node.getAttribute('class'), ...rect(node) })
    }
    return { marker: rect(marker), chain }
  })
}

export { CHAT }
