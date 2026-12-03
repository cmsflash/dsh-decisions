/** Refusals of the decision store and its tools. */
import { HarnessError } from '@deepseek-ai/dsh-llm'

/** Why a mutation or a tool call was refused. */
export type DecisionsRefusal =
  | 'DECISIONS_ROOT_ONLY' | 'DECISIONS_UNKNOWN_LABEL' | 'DECISIONS_NOT_OPEN'
  | 'DECISIONS_STALE_REVISION' | 'DECISIONS_DROPPED' | 'DECISIONS_ARCHIVED'
  | 'DECISIONS_ANSWER_CANCELLED' | 'DECISIONS_INVALID_CONTENT' | 'DECISIONS_ARCHIVE_FAILED'

/** A refused mutation. Its message is the whole sentence the model reads after `Error: `. */
export class DecisionsError extends HarnessError {
  declare readonly code: DecisionsRefusal

  /**
   * @param message - the sentence saying what is true now.
   * @param code - the refusal the caller routes on.
   * @param options - standard Error options.
   */
  constructor(message: string, code: DecisionsRefusal, options?: ErrorOptions) {
    super(message, code, options)
    this.name = 'DecisionsError'
  }
}
