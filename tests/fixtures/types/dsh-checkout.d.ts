/** Type declarations for DSH's runtime test helpers, without compiling their source into this test project. */
declare module '@dsh-checkout/agent-loop-test-adapter' {
  import type { GenerateOptions, LlmModelReasoningInfo, StreamChunk } from '@deepseek-ai/dsh-llm'
  import { LlmAdapter } from '@deepseek-ai/dsh-llm'

  type ScriptEntry = StreamChunk[] | ((options: GenerateOptions) => StreamChunk[]) | 'hang' | 'hang-slow' | { hangAfter: StreamChunk[] }
  export class MockAdapter extends LlmAdapter {
    requests: GenerateOptions[]
    constructor(script: ScriptEntry[], reasoning?: LlmModelReasoningInfo, defaultMaxTokens?: number)
  }
  export function textResponse(text: string): StreamChunk[]
  export function maxTokensResponse(text: string): StreamChunk[]
  export function toolCallResponse(rawCallId: string, name: string, args: object, text?: string): StreamChunk[]
}

declare module '@dsh-checkout/storage-domain-test-memory' {
  import type { KvFacet, StorageBackend } from '@deepseek-ai/dsh-storage'

  export interface MemoryMedium {
    tables: Map<string, Map<string, unknown>>
    global: unknown
  }
  export class MemoryMediaPool {
    readonly media: Map<string, MemoryMedium>
    readonly versions: Map<string, number>
    failNextWrites: number
    consumeInjectedFailure(): void
  }
  export class MemoryStorageBackend implements StorageBackend {
    readonly kv: KvFacet
    constructor(pool?: MemoryMediaPool)
    close(): Promise<void>
  }
}

declare module '@dsh-checkout/session-controller-test-remote' {
  import type { Context } from '@deepseek-ai/cordis'
  import type { SessionId, SessionRequestId } from '@deepseek-ai/dsh-session/types'

  export function createSessionTestController(ctx: Context, options: {
    readonly nativeOpen: boolean
    readonly cwd: string
    readonly defaultModelSelection: () => { readonly provider: string; readonly model: string }
  }): Promise<{
    prompt(request: {
      readonly requestId: SessionRequestId
      readonly sessionId: SessionId
      readonly mode: 'steer'
      readonly content: readonly { readonly type: 'text'; readonly text: string }[]
    }, signal?: AbortSignal): Promise<unknown>
  }>
}
