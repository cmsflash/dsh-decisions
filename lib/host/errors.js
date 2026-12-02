/** Refusals of the decision store and its tools. */
import { HarnessError } from '@deepseek-ai/dsh-llm';
/** A refused mutation. Its message is the whole sentence the model reads after `Error: `. */
export class DecisionsError extends HarnessError {
    /**
     * @param message - the sentence saying what is true now.
     * @param code - the refusal the caller routes on.
     * @param options - standard Error options.
     */
    constructor(message, code, options) {
        super(message, code, options);
        this.name = 'DecisionsError';
    }
}
//# sourceMappingURL=errors.js.map