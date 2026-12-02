import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { checkoutArgument, generatePaths } from './paths.mjs'
import { verifyClientFreshness } from './build-provenance.mjs'
import { runBuild } from './build.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const checkout = checkoutArgument()
for (const name of ['DSH_HOME', 'DSH_PROFILE', 'DSH_PROFILE_DIR', 'DSH_WEB_URL', 'DSH_SESSION_ID', 'DSH_SHELL', 'LITELLM_BASE_URL']) {
  delete process.env[name]
}
function run(command, args) {
  const result = spawnSync(command, args, { cwd: root, env: process.env, stdio: 'inherit' })
  if (result.status !== 0) process.exit(result.status ?? 1)
}
await generatePaths(checkout)
const tsc = path.join(root, 'node_modules/typescript/bin/tsc')
run(process.execPath, [tsc, '--noEmit', '-p', 'tsconfig.host.json'])
if (existsSync(path.join(root, 'src/client/index.ts'))) run(process.execPath, [tsc, '--noEmit', '-p', 'tsconfig.client.json'])
run(process.execPath, [tsc, '--noEmit', '-p', 'tsconfig.tests.host.json'])
run(process.execPath, [tsc, '--noEmit', '-p', 'tsconfig.tests.client.json'])
if (existsSync(path.join(root, 'lib/checkout.json'))) await verifyClientFreshness(checkout)
const differences = await runBuild(checkout, { publish: false })
if (differences.length > 0) throw new Error(`The client bundle was built against a different DSH source: rebuild with \`pnpm run build --checkout <tree>\` and commit\n${differences.join('\n')}`)
const hasBaseline = spawnSync('git', ['rev-parse', '--verify', 'HEAD'], { cwd: root, stdio: 'ignore' }).status === 0
if (hasBaseline) {
  run('git', ['diff', '--exit-code', 'lib'])
  run('git', ['diff', '--cached', '--exit-code', 'lib'])
  const untracked = spawnSync('git', ['ls-files', '--others', '--exclude-standard', 'lib'], { cwd: root, encoding: 'utf8' })
  if (untracked.status !== 0 || untracked.stdout.trim() !== '') {
    console.error(untracked.status === 0 ? `Untracked build output:\n${untracked.stdout}` : untracked.stderr)
    process.exit(untracked.status || 1)
  }
} else {
  console.log('[dsh-decisions] no committed lib baseline yet; freshness checks start with the first commit')
}
run(process.execPath, ['node_modules/vitest/vitest.mjs', 'run', '--coverage'])
run(process.execPath, ['node_modules/vitest/vitest.mjs', 'run', 'tests/host/wire-names.spec.ts'])
if (existsSync(path.join(root, 'src/client/index.ts'))) {
  run(process.execPath, ['node_modules/vitest/vitest.mjs', 'run', '--config', 'vitest.client.config.ts', '--coverage'])
}
if (process.argv.includes('--no-browser')) {
  console.log('[dsh-decisions] browser suite skipped by --no-browser')
} else if (existsSync(path.join(root, 'tests/browser/index.spec.ts'))) {
  run(process.execPath, ['scripts/browser.mjs', '--checkout', checkout, ...process.argv.includes('--expect-seam') ? ['--expect-seam'] : []])
} else {
  console.log('[dsh-decisions] browser suite absent; skipped')
}
