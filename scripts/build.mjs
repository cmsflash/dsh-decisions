import { spawnSync } from 'node:child_process'
import { isDeepStrictEqual } from 'node:util'
import { existsSync } from 'node:fs'
import { cp, mkdtemp, readFile, readdir, rename, rm, symlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { checkoutArgument, generatePaths } from './paths.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

async function filesUnder(directory) {
  if (!existsSync(directory)) return []
  const files = []
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const target = path.join(directory, entry.name)
    if (entry.isDirectory()) files.push(...await filesUnder(target))
    else files.push(target)
  }
  return files
}

export async function compareBuildOutputs(committed, rebuilt) {
  const [left, right] = await Promise.all([filesUnder(committed), filesUnder(rebuilt)])
  const relative = file => path.relative(file.startsWith(committed) ? committed : rebuilt, file)
  const names = [...new Set([...left, ...right].map(relative))].sort()
  const differences = []
  for (const name of names) {
    if (name === 'checkout.json') continue
    const [a, b] = [path.join(committed, name), path.join(rebuilt, name)]
    if (!existsSync(a)) differences.push(`added ${name}`)
    else if (!existsSync(b)) differences.push(`removed ${name}`)
    else if (!Buffer.from(await readFile(a)).equals(await readFile(b))) differences.push(`changed ${name}`)
  }
  const oldProvenance = JSON.parse(await readFile(path.join(committed, 'checkout.json'), 'utf8'))
  const newProvenance = JSON.parse(await readFile(path.join(rebuilt, 'checkout.json'), 'utf8'))
  if (!isDeepStrictEqual(oldProvenance.inlinedSources, newProvenance.inlinedSources)) differences.push('changed checkout.json')
  return differences
}

async function stageRoot(source) {
  const stage = await mkdtemp(path.join(root, '.build-staging-'))
  const excluded = new Set(['.git', '.dsh', '.worktrees', 'coverage', 'node_modules', 'lib', 'test-results'])
  for (const entry of await readdir(source)) {
    if (excluded.has(entry) || entry.startsWith('.build-staging-') || entry.startsWith('lib.backup-')) continue
    await cp(path.join(source, entry), path.join(stage, entry), { recursive: true })
  }
  await symlink(path.join(source, 'node_modules'), path.join(stage, 'node_modules'), 'dir')
  return stage
}

async function prepare(checkout) {
  await generatePaths(checkout)
  const compiler = path.join(root, 'node_modules/typescript/bin/tsc')
  if (!existsSync(compiler)) throw new Error('Missing TypeScript. Run pnpm install first.')
  const result = spawnSync(process.execPath, [compiler, '-p', path.join(root, 'tsconfig.host.json')], { cwd: root, stdio: 'inherit' })
  if (result.status !== 0) throw new Error('Host declaration/typecheck failed')
  if (existsSync(path.join(root, 'src/client/index.ts'))) {
    const { buildClient } = await import('./client-build.mjs')
    await buildClient(checkout)
  } else {
    console.log('[dsh-decisions] client entry absent; skipped Web bundle')
  }
}

async function trimOutput(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name)
    if (entry.isDirectory()) { await trimOutput(file); continue }
    if (!file.endsWith('.js') && !file.endsWith('.d.ts')) continue
    const source = await readFile(file, 'utf8')
    const trimmed = source.replace(/[ \t]+$/gmu, '')
    if (trimmed !== source) await writeFile(file, trimmed)
  }
}

async function publish(directory) {
  const committed = path.join(root, 'lib')
  if (!existsSync(committed)) {
    await rename(directory, committed)
    return
  }
  const backup = `${committed}.backup-${crypto.randomUUID()}`
  await rename(committed, backup)
  try {
    await rename(directory, committed)
    await rm(backup, { recursive: true, force: true })
  } catch (error) {
    await rm(committed, { recursive: true, force: true }).catch(() => {})
    await rename(backup, committed)
    throw error
  }
}

export async function runBuild(checkout, { publish: shouldPublish = true } = {}) {
  const stage = await stageRoot(root)
  try {
    const env = { ...process.env, DSH_BUILD_INTERNAL: '1', DSH_BASELINE_REPO: root }
    const result = spawnSync(process.execPath, ['scripts/build.mjs', '--checkout', checkout], { cwd: stage, env, stdio: 'inherit' })
    if (result.status !== 0) throw new Error(`Build failed in ${stage}; the existing lib directory was not changed`)
    const differences = await compareBuildOutputs(path.join(root, 'lib'), path.join(stage, 'lib'))
    if (shouldPublish) await publish(path.join(stage, 'lib'))
    return differences
  } finally {
    await rm(stage, { recursive: true, force: true })
  }
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const checkout = checkoutArgument()
  if (process.env.DSH_BUILD_INTERNAL === '1') {
    await prepare(checkout)
    await trimOutput(path.join(root, 'lib'))
  } else {
    const differences = await runBuild(checkout)
    console.log(`[dsh-decisions] published lib atomically (${differences.length} changed entries)`)
  }
}

/** Reject generated artifacts whose bytes or inlined inputs differ from the committed output. */
export function rejectBuildDifferences(differences) {
  if (differences.length > 0) throw new Error(`The client bundle was built against a different DSH source: rebuild with \`pnpm run build --checkout <tree>\` and commit\n${differences.join('\n')}`)
}
