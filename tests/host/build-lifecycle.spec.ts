/** Failure preservation and non-mutating validation of the committed client and Host artifacts. */
import { spawnSync } from 'node:child_process'
import { cp, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { expect, it, onTestFinished } from 'vitest'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const { checkout } = JSON.parse(await readFile(path.join(root, '.dsh/checkout.json'), 'utf8'))

async function scratch() {
  const stage = await mkdtemp(path.join(tmpdir(), 'dsh-decisions-build-test-'))
  onTestFinished(async () => { await rm(stage, { recursive: true, force: true }) })
  await cp(root, stage, { recursive: true, filter: entry => !entry.split(path.sep).some(part => ['.git', '.dsh', 'lib', 'node_modules', 'coverage'].includes(part)) })
  await cp(path.join(root, 'lib'), path.join(stage, 'lib'), { recursive: true })
  await symlink(path.join(root, 'node_modules'), path.join(stage, 'node_modules'), 'dir')
  return stage
}

it('leaves the previous lib untouched when compilation fails', async () => {
  const stage = await scratch()
  const target = path.join(stage, 'lib/host/remote-parse.js')
  const original = await readFile(target, 'utf8')
  await writeFile(path.join(stage, 'src/host/invalid.ts'), 'export const invalid: string = 42\n')
  const result = spawnSync(process.execPath, ['scripts/build.mjs', '--checkout', checkout], { cwd: stage, encoding: 'utf8', timeout: 90_000 })
  expect(result.status).not.toBe(0)
  expect(await readFile(target, 'utf8')).toBe(original)
}, 120_000)

it('reports stale output without publishing over it in check mode', async () => {
  const stage = await scratch()
  const target = path.join(stage, 'lib/host/remote-parse.js')
  const original = await readFile(target, 'utf8')
  const stale = `${original}// deliberately stale\n`
  await writeFile(target, stale)
  const { runBuild } = await import(pathToFileURL(path.join(stage, 'scripts/build.mjs')).href)
  const differences = await runBuild(checkout, { publish: false })
  expect(differences).toEqual(['changed host/remote-parse.js'])
  expect(await readFile(target, 'utf8')).toBe(stale)
}, 120_000)

it('accepts a different checkout commit when every inlined source is identical', async () => {
  const stage = await scratch()
  const file = path.join(stage, 'lib/checkout.json')
  const committed = JSON.parse(await readFile(file, 'utf8'))
  committed.checkoutCommit = 'a'.repeat(40)
  await writeFile(file, JSON.stringify(committed, null, 2))
  const { runBuild } = await import(pathToFileURL(path.join(stage, 'scripts/build.mjs')).href)
  const differences = await runBuild(checkout, { publish: false })
  expect(differences).toEqual([])
  expect(JSON.parse(await readFile(file, 'utf8'))).toEqual(committed)
}, 120_000)

it('rejects a changed inlined source with the existing rebuild message', async () => {
  const stage = await scratch()
  const file = path.join(stage, 'lib/checkout.json')
  const committed = JSON.parse(await readFile(file, 'utf8'))
  const [source] = Object.keys(committed.inlinedSources)
  if (source === undefined) throw new Error('Expected an inlined source in the fixture')
  committed.inlinedSources[source] = '0'.repeat(64)
  await writeFile(file, JSON.stringify(committed, null, 2))
  const { rejectBuildDifferences, runBuild } = await import(pathToFileURL(path.join(stage, 'scripts/build.mjs')).href)
  const differences = await runBuild(checkout, { publish: false })
  expect(differences).toEqual(['changed checkout.json'])
  expect(() => { rejectBuildDifferences(differences) }).toThrow('rebuild with `pnpm run build --checkout <tree>` and commit')
  expect(JSON.parse(await readFile(file, 'utf8'))).toEqual(committed)
}, 120_000)
