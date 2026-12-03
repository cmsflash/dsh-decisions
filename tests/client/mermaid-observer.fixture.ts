import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import path from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { expect, onTestFinished, vi } from 'vitest'

export const MERMAID_FENCE = '```mermaid\ngraph LR\n A --> B\n```'
export const FOLLOWUP_MERMAID_FENCE = '```mermaid\ngraph LR\n F --> G\n```'
export const NON_MERMAID_FENCE = '```js\nconst value = 1\n```'
const PLUGINS = ['.dsh', 'profiles', 'web', 'node_modules', 'dsh-mermaid']

class ViewportProbe {
  readonly callback: (entries: readonly { readonly target: Element; readonly isIntersecting: boolean }[]) => void
  constructor(callback: ViewportProbe['callback']) { this.callback = callback }
  observe(_target: Element): void {}
  unobserve(_target: Element): void {}
  disconnect(): void {}
  reveal(target: Element): void { this.callback([{ target, isIntersecting: true }]) }
}

/** Load the installed plugin's public client entry, replacing only its Mermaid engine. */
export async function startMermaidObserver({ viewportGated = false }: { readonly viewportGated?: boolean } = {}): Promise<{
  readonly render: ReturnType<typeof vi.fn>
  readonly reveal: (root: ParentNode) => Promise<void>
}> {
  const dir = process.env.DSH_MERMAID_DIR ?? path.join(homedir(), ...PLUGINS)
  const ctx = new Context()
  const previous = new Map<string, PropertyDescriptor | undefined>()
  for (const key of ['fetch', 'mermaid', '__ModuleLoader__', 'IntersectionObserver']) previous.set(key, Object.getOwnPropertyDescriptor(window, key))
  onTestFinished(async () => {
    await ctx.fiber.dispose()
    for (const [key, descriptor] of previous) {
      if (descriptor === undefined) Reflect.deleteProperty(window, key)
      else Object.defineProperty(window, key, descriptor)
    }
  })
  const render = vi.fn(async () => ({ svg: '<svg viewBox="0 0 300 80" data-observer-diagram="true"><text>diagram</text></svg>' }))
  const put = (key: string, value: unknown) => Object.defineProperty(window, key, { configurable: true, writable: true, value })
  put('fetch', async () => ({ ok: false, status: 404 }))
  let probe: ViewportProbe | undefined
  if (viewportGated) put('IntersectionObserver', class extends ViewportProbe {
    constructor(callback: ViewportProbe['callback']) { super(callback); probe = this }
  })
  put('mermaid', { initialize: vi.fn(), render })
  let apply: unknown
  put('__ModuleLoader__', {
    load: (entry: { factory: (require: () => void) => { apply?: unknown } }) => {
      apply = entry.factory(() => {}).apply
    },
  })
  const source = await readFile(path.join(dir, 'lib', 'client.js'), 'utf8')
  window.eval(source)
  if (typeof apply !== 'function') throw new Error('The public Mermaid client did not provide apply(ctx)')
  apply(ctx)
  return {
    render,
    async reveal(root) {
      await vi.waitFor(() => {
        expect(root.querySelector('.md-code-block')).not.toBeNull()
        expect(probe).toBeDefined()
      })
      const fence = root.querySelector('.md-code-block')
      if (fence === null || probe === undefined) throw new Error('Expected a tracked Mermaid fence to reveal')
      probe.reveal(fence)
    },
  }
}

export function diagramCount(root: ParentNode): number {
  return root.querySelectorAll('.dsh-mermaid svg').length
}
