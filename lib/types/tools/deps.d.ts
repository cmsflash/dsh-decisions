/** What the tools share: their dependencies and the one output form. */
import type { Context } from '@deepseek-ai/cordis';
import type { ContentBlock } from '@deepseek-ai/dsh-llm';
import type { Agent } from '@deepseek-ai/dsh-agent';
import type { DecisionStore } from '../store.ts';
import type { Instant } from '../types.ts';
/** What every tool and the skill watcher receive. */
export interface ToolDeps {
    readonly ctx: Context;
    readonly store: DecisionStore;
    /** Name of the skill whose load declares the tools to a thread. */
    readonly skill: string;
    /** IANA zone of the times in tool results. */
    readonly timeZone: string;
    /** Whether a message of the user's own, not one this plugin delivered, reached the agent's thread after a time. */
    readonly userSpokeSince: (agent: Agent, since: Instant) => Promise<boolean>;
}
/** Every tool returns one short text block. */
export declare const textOutput: {
    readonly schema: {
        readonly type: "object";
        readonly additionalProperties: false;
        readonly properties: {
            readonly text: {
                readonly type: "string";
                readonly required: true;
            };
        };
    };
    readonly render: (_args: unknown, value: {
        readonly text: string;
    }) => ContentBlock[];
};
//# sourceMappingURL=deps.d.ts.map