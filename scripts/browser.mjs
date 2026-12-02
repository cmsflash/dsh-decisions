import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { checkoutArgument } from './paths.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const checkout = checkoutArgument()
const env = { ...process.env, DSH_BROWSER_CHECKOUT: checkout }
for (const name of ['DSH_HOME', 'DSH_PROFILE', 'DSH_PROFILE_DIR', 'DSH_WEB_URL', 'DSH_SESSION_ID', 'DSH_SHELL', 'LITELLM_BASE_URL']) delete env[name]
if (process.argv.includes('--expect-seam')) env.DSH_EXPECT_SEAM = '1'
const forwarded = process.argv.slice(2).filter((argument, index, all) => argument !== '--checkout' && argument !== '--expect-seam' && all[index - 1] !== '--checkout')
const result = spawnSync(process.execPath, ['node_modules/vitest/vitest.mjs', 'run', '--config', 'vitest.browser.config.ts', ...forwarded], {
  cwd: root, env, stdio: 'inherit',
})
process.exit(result.status ?? 1)
