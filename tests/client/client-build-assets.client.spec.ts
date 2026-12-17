/** The emitted Web bundle is app-hosted only and keeps its stylesheets private per file. */
import { createHash } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'

it('keeps only expected app imports and no Host modules in the emitted graph', async () => {
  const externals = JSON.parse(await readFile(new URL('../../lib/client.externals.json', import.meta.url), 'utf8'))
  expect(externals).toEqual([
    '@deepseek-ai/dsh-client-store', '@deepseek-ai/dsh-client-ui-primitives/client', 'react', 'react/jsx-runtime', 'zod',
  ])
  const metadata = JSON.parse(await readFile(new URL('../../lib/client.meta.json', import.meta.url), 'utf8'))
  const sources = Object.keys(metadata.inputs)
  expect(sources).not.toEqual(expect.arrayContaining([
    'src/host/index.ts', 'node:crypto', 'node:util', 'node:timers/promises',
  ]))
  for (const source of sources) {
    expect(source, source).not.toMatch(/(?:^|\/)(?:delivery|store|errors|spec|tools)\.ts$|dsh-(?:llm|storage)|^node:/u)
  }
})

it('inlines only the pure runtime helpers absent from the app module table and records their content', async () => {
  const metadata = JSON.parse(await readFile(new URL('../../lib/client.meta.json', import.meta.url), 'utf8'))
  const sources = Object.keys(metadata.inputs).filter(source => source.startsWith('dsh:/'))
  expect(sources.sort()).toEqual([
    'dsh:/packages/core/session/src/types.ts',
    'dsh:/packages/typert/protocol/src/remote-info.ts',
    'dsh:/packages/util/brand/src/index.ts',
    'dsh:/packages/util/workspace-path/src/file-address.ts',
    'dsh:/packages/util/workspace-path/src/index.ts',
  ])
  const provenance = JSON.parse(await readFile(new URL('../../lib/checkout.json', import.meta.url), 'utf8'))
  expect(provenance.checkoutCommit).toMatch(/^[0-9a-f]{40}$/u)
  expect(Object.keys(provenance.inlinedSources).sort()).toEqual(sources.map(source => source.slice('dsh:/'.length)).sort())

  const { checkout } = JSON.parse(await readFile(new URL('../../.dsh/checkout.json', import.meta.url), 'utf8'))
  for (const [name, expected] of Object.entries(provenance.inlinedSources)) {
    const text = await readFile(path.join(checkout, name), 'utf8')
    expect(createHash('sha256').update(text).digest('hex'), name).toBe(expected)
  }
})

it('contains no selected checkout path or home directory anywhere in committed lib', async () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
  const { checkout } = JSON.parse(await readFile(path.join(root, '.dsh/checkout.json'), 'utf8'))
  const pending = [path.join(root, 'lib')]
  const forbidden = [checkout, homedir(), ...['home', 'Users'].map(part => `${path.sep}${part}${path.sep}`)]
  while (pending.length > 0) {
    const target = pending.pop()!
    for (const entry of await readdir(target, { withFileTypes: true })) {
      const file = path.join(target, entry.name)
      if (entry.isDirectory()) pending.push(file)
      else {
        const source = await readFile(file, 'utf8')
        for (const value of forbidden) expect(source.includes(value), `${file} contains ${value}`).toBe(false)
      }
    }
  }
})

it('keeps embedded source text out of the emitted source map', async () => {
  const map = JSON.parse(await readFile(new URL('../../lib/client.js.map', import.meta.url), 'utf8'))
  expect(map.sourcesContent).toBeUndefined()
})

it('emits CSS Modules selectors, including the macOS page clearance, with no wrapper syntax left', async () => {
  const bundle = await readFile(new URL('../../lib/client.js', import.meta.url), 'utf8')
  expect(bundle).not.toContain(':global(')
  expect(bundle).not.toContain(':local(')
  expect(bundle).toContain(JSON.stringify(`[data-platform=darwin] .page_pageHeaderInner {\n  padding-top: calc(28px + var(--dsh-frame-top-clearance, 0px));\n}`).slice(1, -1))
})

it('gives repeated class names within each file distinct names between files', async () => {
  const bundle = await readFile(new URL('../../lib/client.js', import.meta.url), 'utf8')
  for (const file of [
    'archive/archive.module.css', 'decisions/decisions.module.css', 'qa/qa.module.css', 'page/page.module.css',
    'shared/ArchiveButton.module.css', 'shared/ItemMarkdown.module.css', 'shared/InlineInput.module.css',
  ]) {
    expect(bundle).toContain(`src/client/${file}`)
  }
  for (const prefix of ['archive_', 'decisions_', 'qa_', 'page_', 'ArchiveButton_', 'ItemMarkdown_', 'InlineInput_']) {
    expect(bundle).toContain(`"${prefix}`)
  }
})
