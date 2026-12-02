/** Resolve local Markdown links against a thread's current working directory and open them in the right Sidebar. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-documentpreview/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { fileAddressFor, resolveWorkspacePath } from '@deepseek-ai/dsh-util-workspace-path'

/**
 * Create local-file openers for item views.
 * @param ctx - Client plugin context with Session state and right-Sidebar navigation.
 * @returns a factory for one thread's opener, including optional line navigation.
 */
export function createOpenFile(ctx: Context): (sessionId: SessionId) => (path: string, options?: { line?: number }) => void {
  return sessionId => (path, options) => {
    const cwd = ctx.sessions.list.getSnapshot().byId[sessionId]?.cwd
    const current = ctx.sessions.binding(sessionId)?.session.projections.faceOf('workingDirectory').getSnapshot() as string | null | undefined
    const url = fileAddressFor(sessionId, cwd, resolveWorkspacePath(current ?? undefined, path))
    if (options?.line === undefined) ctx.sidebarRight.openResource(url)
    else ctx.sidebarRight.openResource(url, { params: { line: options.line } })
  }
}
