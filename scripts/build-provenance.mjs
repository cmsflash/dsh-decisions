import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const lib = path.join(root, 'lib')
const provenancePath = path.join(lib, 'checkout.json')

function replaceCheckoutPaths(value, checkout) {
  if (typeof value === 'string') {
    let result = value
    const prefixes = [checkout, path.relative(root, checkout), path.relative(lib, checkout)].sort((left, right) => right.length - left.length)
    for (const prefix of prefixes) result = result.replaceAll(`${prefix}/`, 'dsh:/')
    return result
  }
  if (Array.isArray(value)) return value.map(item => replaceCheckoutPaths(item, checkout))
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [replaceCheckoutPaths(key, checkout), replaceCheckoutPaths(item, checkout)]))
  }
  return value
}

function digest(text) {
  return createHash('sha256').update(text).digest('hex')
}

export async function normalizeClientArtifacts(checkout, metadata) {
  const normalized = replaceCheckoutPaths(metadata, checkout)
  const bundlePath = path.join(lib, 'client.js')
  await writeFile(bundlePath, replaceCheckoutPaths(await readFile(bundlePath, 'utf8'), checkout))
  const mapPath = path.join(lib, 'client.js.map')
  const map = replaceCheckoutPaths(JSON.parse(await readFile(mapPath, 'utf8')), checkout)
  // Mapped source text can contain illustrative absolute paths; the public virtual source names are enough.
  delete map.sourcesContent
  await writeFile(mapPath, `${JSON.stringify(map, null, 2)}\n`)
  normalized.outputs['lib/client.js'].bytes = (await readFile(bundlePath)).byteLength
  normalized.outputs['lib/client.js.map'].bytes = (await readFile(mapPath)).byteLength
  await writeFile(path.join(lib, 'client.meta.json'), `${JSON.stringify(normalized, null, 2)}\n`)
}

export async function writeClientProvenance(checkout, metadata) {
  const commit = spawnSync('git', ['-C', checkout, 'rev-parse', 'HEAD'], { encoding: 'utf8' })
  if (commit.status !== 0 || !/^[0-9a-f]{40}$/u.test(commit.stdout.trim())) throw new Error(`Cannot read DSH checkout commit: ${commit.stderr}`)
  const sources = {}
  for (const input of Object.keys(metadata.inputs)) {
    const absolute = path.resolve(root, input)
    const relative = path.relative(checkout, absolute)
    if (relative.startsWith('..') || path.isAbsolute(relative)) continue
    sources[relative] = digest(await readFile(absolute, 'utf8'))
  }
  const names = Object.keys(sources).sort()
  if (names.length === 0) throw new Error('The client bundle has no inlined DSH sources for provenance')
  const ordered = Object.fromEntries(names.map(name => [name, sources[name]]))
  await writeFile(provenancePath, `${JSON.stringify({ checkoutCommit: commit.stdout.trim(), inlinedSources: ordered }, null, 2)}\n`)
}

async function filesUnder(directory) {
  const files = []
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const target = path.join(directory, entry.name)
    if (entry.isDirectory()) files.push(...await filesUnder(target))
    else files.push(target)
  }
  return files
}

export async function verifyClientFreshness(checkout) {
  const provenance = JSON.parse(await readFile(provenancePath, 'utf8'))
  const changed = []
  for (const [name, expected] of Object.entries(provenance.inlinedSources)) {
    const actual = digest(await readFile(path.join(checkout, name), 'utf8'))
    if (actual !== expected) changed.push(name)
  }
  if (changed.length > 0) {
    throw new Error(`The client bundle was built against a different DSH source (${changed.join(', ')}). Rebuild with \`pnpm run build --checkout <tree>\` and commit the changed lib output.`)
  }
  const forbidden = [homedir(), checkout, path.relative(root, checkout), path.relative(lib, checkout)].filter(Boolean)
  const leaks = []
  for (const file of await filesUnder(lib)) {
    const text = await readFile(file, 'utf8')
    for (const value of forbidden) if (text.includes(value)) leaks.push(`${path.relative(root, file)} contains ${value}`)
  }
  if (leaks.length > 0) throw new Error(`Committed client artifacts name a local checkout or home directory:\n${leaks.join('\n')}`)
  console.log(`[dsh-decisions] lib was built against ${provenance.checkoutCommit}; inlined sources from this checkout are identical; artifact paths are checkout-independent`)
}
