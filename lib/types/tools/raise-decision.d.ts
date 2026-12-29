/** The `raise_decision` tool, and the decision fields `revise_decision` shares with it. */
import { type ToolDefinition } from '@deepseek-ai/dsh-tools';
import type { DecisionContentInput, DecisionExtraInput } from '../store.ts';
import { type ToolDeps } from './deps.ts';
/** Name the model calls the tool by. */
export declare const RAISE_DECISION = "raise_decision";
/** The schemas of the decision fields, without descriptions: each tool says what a field means when that tool sets it. */
export declare const DECISION_FIELDS: {
    comment: {
        readonly type: "object";
        readonly additionalProperties: false;
        readonly properties: {
            readonly author: {
                readonly type: "string";
                readonly required: true;
            };
            readonly date: {
                readonly type: "string";
                readonly required: true;
            };
            readonly url: {
                readonly type: "string";
                readonly required: true;
            };
            readonly text: {
                readonly type: "string";
                readonly required: true;
            };
        };
    };
    options: {
        readonly type: "array";
        readonly items: {
            readonly type: "object";
            readonly additionalProperties: false;
            readonly properties: {
                readonly text: {
                    readonly type: "string";
                    readonly required: true;
                };
                readonly draft_reply: {
                    readonly type: "string";
                };
                readonly irreversible: {
                    readonly type: "boolean";
                };
            };
        };
    };
    recommendation: {
        readonly type: "object";
        readonly additionalProperties: false;
        readonly properties: {
            readonly option: {
                readonly type: "string";
                readonly required: true;
            };
            readonly reason: {
                readonly type: "string";
                readonly required: true;
            };
        };
    };
    urgency: {
        readonly type: "object";
        readonly additionalProperties: false;
        readonly properties: {
            readonly tier: {
                readonly type: "string";
                readonly enum: readonly ["now", "soon", "no_clock", "low"];
                readonly required: true;
            };
            readonly reason: {
                readonly type: "string";
            };
        };
    };
    origin: {
        readonly type: "object";
        readonly additionalProperties: false;
        readonly properties: {
            readonly thread: {
                readonly type: "string";
                readonly required: true;
            };
            readonly label: {
                readonly type: "string";
                readonly required: true;
            };
        };
    };
};
interface OptionArg {
    readonly text: string;
    readonly draft_reply?: string | undefined;
    readonly irreversible?: boolean | undefined;
}
/** The decision fields a raise or a revision may carry, as the tools name them. */
export interface DecisionFieldArgs {
    readonly title?: string | undefined;
    readonly summary?: string | undefined;
    readonly context?: string | undefined;
    readonly comment?: DecisionContentInput['comment'] | undefined;
    readonly options?: readonly OptionArg[] | undefined;
    readonly recommendation?: DecisionContentInput['recommendation'] | undefined;
    readonly waiting_on?: string | undefined;
    readonly urgency?: {
        readonly tier: 'now' | 'soon' | 'no_clock' | 'low';
        readonly reason?: string | undefined;
    } | undefined;
    readonly replaces?: readonly string[] | undefined;
    readonly origin?: DecisionExtraInput['origin'] | undefined;
}
/**
 * Read the content fields a call gave.
 * @param args - the call's arguments.
 * @returns the content fields in the store's names; a field the call left out is absent.
 */
export declare function contentOf(args: DecisionFieldArgs): Partial<DecisionContentInput>;
/**
 * Read the fields a call gave beside the content.
 * @param args - the call's arguments.
 * @returns those fields in the store's names.
 */
export declare function extraOf(args: DecisionFieldArgs): DecisionExtraInput;
/**
 * Define `raise_decision`.
 * @param deps - the store, the plugin context and resolved settings.
 * @returns the tool definition.
 */
export declare function raiseDecisionTool(deps: ToolDeps): ToolDefinition;
export {};
//# sourceMappingURL=raise-decision.d.ts.map