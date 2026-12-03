// @vitest-environment jsdom
import { MarkdownDelegateProvider } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { MarkdownDelegate } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, onTestFinished, vi } from 'vitest'
import { ItemMarkdown, itemMarkdownLabels, ItemMarkdownScope, localPathMediaUrl } from '../../src/client/shared/ItemMarkdown.tsx'
import { IMAGE_ALT, IMAGE_MARKDOWN } from './markdown-images.fixture.ts'
import { diagramCount, MERMAID_FENCE, NON_MERMAID_FENCE, startMermaidObserver } from './mermaid-observer.fixture.ts'
const labels = itemMarkdownLabels({ copy: 'Copy', copied: 'Copied', code: 'Code', wrap: 'Wrap lines', unwrap: 'Do not wrap lines', footnotes: 'Footnotes' })

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('forwards recognized file mentions, context menus and image preview delegates', () => {
  const getFile = vi.fn()
  const onMenu = vi.fn()
  const openExternal = vi.fn()
  const fileImages = {
    resolve: () => 'https://example.test/api/file',
    resourceAddress: (path: string) => `dsh-resource://file/session/session-one/${path}`,
    fileDrag: {
      prepare: async () => ({ start: () => true, release: () => undefined }),
      reportFailure: vi.fn(),
    },
    labels: { open: 'View full image', loading: 'Loading image…', failed: 'Image preview unavailable', dialog: 'Local image', close: 'Close image' },
  }
  const delegate: MarkdownDelegate = {
    fileImages,
    openFile: getFile,
    openExternalLink: openExternal,
    getTriggerProps: () => ({ onContextMenu: onMenu }),
  }
  const fileMentions = {
    resolve: vi.fn((value: string) => value === 'diagram.md'
      ? { label: 'Open diagram file', title: 'Open the diagram source', open: getFile }
      : undefined),
  }
  render(
    <MarkdownDelegateProvider {...delegate}>
      <ItemMarkdownScope delegate={{ openFile: delegate.openFile }} fileMentions={fileMentions}>
        <ItemMarkdown text={`[diagram source](/workspaces/example/diagram.md)\n\n[resource diagram](dsh-resource://file/session/session-one/workspaces/example/diagram.md)\n\n[external diagram](https://example.test/)\n\n\`diagram.md\`\n\n\`unknown.md\`\n\n${IMAGE_MARKDOWN}`} labels={labels} />
      </ItemMarkdownScope>
    </MarkdownDelegateProvider>,
  )
  fireEvent.click(screen.getByRole('button', { name: 'diagram source' }))
  expect(getFile).toHaveBeenNthCalledWith(1, '/workspaces/example/diagram.md', undefined)
  fireEvent.click(screen.getByRole('button', { name: 'Open diagram file' }))
  expect(getFile).toHaveBeenCalledTimes(2)
  expect(screen.getByRole('link', { name: 'resource diagram' }).getAttribute('href')).toBe('dsh-resource://file/session/session-one/workspaces/example/diagram.md')
  fireEvent.click(screen.getByRole('link', { name: 'external diagram' }))
  expect(openExternal).toHaveBeenCalledWith('https://example.test/')
  expect(fileMentions.resolve).toHaveBeenCalledWith('diagram.md')
  expect(screen.getByText('unknown.md').closest('button')).toBeNull()
  fireEvent.contextMenu(screen.getByRole('img', { name: IMAGE_ALT }))
  expect(onMenu).toHaveBeenCalledOnce()
  fireEvent.click(screen.getByRole('button', { name: `View full image: ${IMAGE_ALT}` }))
  expect(screen.getByRole('dialog', { name: 'Local image' })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Close image' }))
  expect(screen.queryByRole('dialog')).toBeNull()
  fireEvent.error(screen.getByRole('img', { name: IMAGE_ALT }))
  expect(screen.getByText(new RegExp(`Image preview unavailable.*${IMAGE_ALT}`))).toBeTruthy()
})

it('delegates a fence with its normalized language, source and metadata', () => {
  const renderCode = vi.fn(({ lang, code, meta, streaming }: { lang: string; code: string; meta?: string | undefined; streaming: boolean }) => (
    <output data-testid="custom-fence">{lang.toLowerCase()}:{meta ?? ''}:{code}:{streaming ? 'live' : 'settled'}</output>
  ))
  render(<ItemMarkdownScope delegate={{ renderCode }}>
    <ItemMarkdown text={'```mermaid title=2\nflowchart LR\n A --> B\n```'} labels={labels} />
  </ItemMarkdownScope>)
  expect(renderCode).toHaveBeenCalledOnce()
  expect(screen.getByTestId('custom-fence').textContent).toBe('mermaid:title=2:flowchart LR\n A --> B:settled')
})

it('uses file-reader controls, math, task lists, footnotes and safe HTML by default', async () => {
  const clipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
  onTestFinished(() => {
    if (clipboard === undefined) Reflect.deleteProperty(navigator, 'clipboard')
    else Object.defineProperty(navigator, 'clipboard', clipboard)
  })
  const writeText = vi.fn().mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
  const text = [
    '| Option | Value |',
    '| --- | --- |',
    '| Diagram | A |', '',
    '```js',
    'const x = 1',
    '```', '',
    'Inline $\\alpha$ and $1+1$.', '',
    '- [ ] Todo',
    '- [x] Done', '',
    'A note[^n].', '',
    '[^n]: Footnote text.', '',
    '<script>unsafe()</script>',
  ].join('\n')
  const { container } = render(<ItemMarkdownScope><ItemMarkdown text={text} labels={labels} /></ItemMarkdownScope>)
  const table = container.querySelector('table')!
  expect(within(table).getByText('Diagram')).toBeTruthy()
  fireEvent.click(container.querySelector('[aria-label="Copy"]')!)
  await vi.waitFor(() => {
    expect(container.querySelector('[aria-label="Copied"]')).not.toBeNull()
    expect(writeText).toHaveBeenCalledWith('| Option  | Value |\n| ------- | ----- |\n| Diagram | A     |\n')
  })
  const wrap = screen.getByLabelText('Wrap lines')
  expect(wrap.getAttribute('aria-pressed')).toBe('true')
  fireEvent.click(wrap)
  await vi.waitFor(() => { expect(wrap.getAttribute('aria-pressed')).toBe('false') })
  expect(container.querySelector('code')).not.toBeNull()
  expect(container.textContent).toContain('α')
  expect(container.textContent).not.toContain('$')
  const checks = [...container.querySelectorAll<HTMLInputElement>('input[type=checkbox]')]
  expect(checks).toHaveLength(2)
  expect(checks.every(input => input.disabled)).toBe(true)
  expect(checks.filter(input => input.checked)).toHaveLength(1)
  expect(container.querySelector('section[data-footnotes] h2')).not.toBeNull()
  expect(container.textContent).toContain('Footnote text')
  expect(container.querySelector('script')).toBeNull()
  expect(container.textContent).toContain('<script>unsafe()</script>')
})

it('keeps unknown relative paths and malformed escapes as inert alt text', () => {
  const { container } = render(<ItemMarkdown text={'![not a file](diagram.png) ![bad escape](</workspaces/example/%E0%A4%.png>)'} labels={labels} />)
  expect(container.querySelector('img')).toBeNull()
  expect(container.textContent).toContain('not a file')
  expect(container.textContent).toContain('bad escape')
})

it('leaves an unreadably escaped image path without a file URL', () => {
  expect(localPathMediaUrl('https://example.test/', '/workspaces/example/%E0%A4%.png')).toBeUndefined()
})

it('omits raw HTML when the caller opts out of it', () => {
  const { container } = render(<ItemMarkdown text="<strong>Not a rendered tag</strong>" labels={labels} omitHtml={true} />)
  expect(container.querySelector('strong')).toBeNull()
  expect(container.textContent).toBe('Not a rendered tag')
})

it('lets the installed Mermaid observer enhance only a matching settled fence', async () => {
  const observer = await startMermaidObserver()
  const { container } = render(<ItemMarkdown text={`${MERMAID_FENCE}\n\n${NON_MERMAID_FENCE}`} labels={labels} />)
  await vi.waitFor(() => { expect(diagramCount(container)).toBe(1) })
  expect(observer.render).toHaveBeenCalledOnce()
  expect(container.querySelectorAll('pre')).toHaveLength(1)
  expect(container.querySelector('pre')?.textContent).toContain('const value = 1')
})
