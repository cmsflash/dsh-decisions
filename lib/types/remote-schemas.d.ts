/** Structural request parsers shared by the Host methods and the hand-written client contribution. */
import { z } from 'zod';
import { SessionId } from '@deepseek-ai/dsh-session/types';
import type { DecisionAnswerId, DecisionItemId, ImportedDecision, ImportedQuestion } from './types.ts';
/** Schemas for each method's JSON arguments; `follow` has only transport cancellation. */
export declare const remoteRequestSchemas: {
    readonly thread: z.ZodPipe<z.ZodString, z.ZodTransform<SessionId, string>>;
    readonly item: z.ZodUnion<readonly [z.ZodPipe<z.ZodString, z.ZodTransform<DecisionItemId, string>>, z.ZodObject<{
        id: z.ZodPipe<z.ZodString, z.ZodTransform<DecisionItemId, string>>;
        withArchive: z.ZodLiteral<true>;
    }, z.core.$strip>]>;
    readonly history: z.ZodObject<{
        sessionId: z.ZodPipe<z.ZodString, z.ZodTransform<SessionId, string>>;
        limit: z.ZodExactOptional<z.ZodNumber>;
        cursor: z.ZodExactOptional<z.ZodString>;
        withArchive: z.ZodExactOptional<z.ZodBoolean>;
    }, z.core.$strip>;
    readonly answer: z.ZodObject<{
        itemId: z.ZodPipe<z.ZodString, z.ZodTransform<DecisionItemId, string>>;
        revision: z.ZodNumber;
        option: z.ZodExactOptional<z.ZodString>;
        text: z.ZodExactOptional<z.ZodString>;
        images: z.ZodExactOptional<z.ZodArray<z.ZodObject<{
            attachmentId: z.ZodPipe<z.ZodString, z.ZodTransform<import("@deepseek-ai/dsh-attachment").AttachmentId, string>>;
            name: z.ZodExactOptional<z.ZodString>;
            originalDimensions: z.ZodExactOptional<z.ZodObject<{
                width: z.ZodNumber;
                height: z.ZodNumber;
            }, z.core.$strip>>;
            width: z.ZodNumber;
            height: z.ZodNumber;
            mediaType: z.ZodEnum<{
                "image/png": "image/png";
                "image/jpeg": "image/jpeg";
                "image/webp": "image/webp";
                "image/gif": "image/gif";
            }>;
            bytes: z.ZodNumber;
        }, z.core.$strip>>>;
        from: z.ZodEnum<{
            view: "view";
            page: "page";
        }>;
        clientTimeZone: z.ZodExactOptional<z.ZodString>;
    }, z.core.$strip>;
    readonly cancelAnswer: z.ZodObject<{
        itemId: z.ZodPipe<z.ZodString, z.ZodTransform<DecisionItemId, string>>;
        answerId: z.ZodPipe<z.ZodString, z.ZodTransform<DecisionAnswerId, string>>;
    }, z.core.$strip>;
    readonly followUp: z.ZodObject<{
        itemId: z.ZodPipe<z.ZodString, z.ZodTransform<DecisionItemId, string>>;
        text: z.ZodString;
        images: z.ZodExactOptional<z.ZodArray<z.ZodObject<{
            attachmentId: z.ZodPipe<z.ZodString, z.ZodTransform<import("@deepseek-ai/dsh-attachment").AttachmentId, string>>;
            name: z.ZodExactOptional<z.ZodString>;
            originalDimensions: z.ZodExactOptional<z.ZodObject<{
                width: z.ZodNumber;
                height: z.ZodNumber;
            }, z.core.$strip>>;
            width: z.ZodNumber;
            height: z.ZodNumber;
            mediaType: z.ZodEnum<{
                "image/png": "image/png";
                "image/jpeg": "image/jpeg";
                "image/webp": "image/webp";
                "image/gif": "image/gif";
            }>;
            bytes: z.ZodNumber;
        }, z.core.$strip>>>;
        from: z.ZodEnum<{
            view: "view";
            page: "page";
        }>;
        clientTimeZone: z.ZodExactOptional<z.ZodString>;
    }, z.core.$strip>;
    readonly ask: z.ZodObject<{
        sessionId: z.ZodPipe<z.ZodString, z.ZodTransform<SessionId, string>>;
        text: z.ZodString;
        from: z.ZodEnum<{
            view: "view";
            page: "page";
        }>;
        clientTimeZone: z.ZodExactOptional<z.ZodString>;
    }, z.core.$strip>;
    readonly sendChat: z.ZodObject<{
        sessionId: z.ZodPipe<z.ZodString, z.ZodTransform<SessionId, string>>;
        text: z.ZodString;
        from: z.ZodEnum<{
            view: "view";
            page: "page";
        }>;
        clientTimeZone: z.ZodExactOptional<z.ZodString>;
    }, z.core.$strip>;
    readonly transcribe: z.ZodObject<{
        audioBase64: z.ZodString;
        mimeType: z.ZodString;
        language: z.ZodExactOptional<z.ZodString>;
    }, z.core.$strip>;
    readonly agents: z.ZodObject<{
        sessionIds: z.ZodArray<z.ZodPipe<z.ZodString, z.ZodTransform<SessionId, string>>>;
    }, z.core.$strip>;
    readonly drop: z.ZodObject<{
        itemId: z.ZodPipe<z.ZodString, z.ZodTransform<DecisionItemId, string>>;
        entryIndex: z.ZodExactOptional<z.ZodNumber>;
        answerOnly: z.ZodExactOptional<z.ZodLiteral<true>>;
        withArchive: z.ZodExactOptional<z.ZodBoolean>;
    }, z.core.$strip>;
    readonly restore: z.ZodObject<{
        itemId: z.ZodPipe<z.ZodString, z.ZodTransform<DecisionItemId, string>>;
        entryIndex: z.ZodExactOptional<z.ZodNumber>;
        answerOnly: z.ZodExactOptional<z.ZodLiteral<true>>;
    }, z.core.$strip>;
    readonly archived: z.ZodObject<{
        limit: z.ZodExactOptional<z.ZodNumber>;
        cursor: z.ZodExactOptional<z.ZodString>;
        sessionId: z.ZodExactOptional<z.ZodPipe<z.ZodString, z.ZodTransform<SessionId, string>>>;
        kind: z.ZodExactOptional<z.ZodEnum<{
            decision: "decision";
            qa: "qa";
            log: "log";
        }>>;
    }, z.core.$strip>;
    readonly archivedCount: z.ZodObject<{
        sessionId: z.ZodExactOptional<z.ZodPipe<z.ZodString, z.ZodTransform<SessionId, string>>>;
        kind: z.ZodExactOptional<z.ZodEnum<{
            decision: "decision";
            qa: "qa";
            log: "log";
        }>>;
    }, z.core.$strip>;
    readonly archive: z.ZodObject<{
        itemId: z.ZodPipe<z.ZodString, z.ZodTransform<DecisionItemId, string>>;
    }, z.core.$strip>;
    readonly archiveEntry: z.ZodObject<{
        itemId: z.ZodPipe<z.ZodString, z.ZodTransform<DecisionItemId, string>>;
        entryIndex: z.ZodNumber;
        answeredAt: z.ZodExactOptional<z.ZodString>;
    }, z.core.$strip>;
    readonly markSeen: z.ZodPipe<z.ZodString, z.ZodTransform<SessionId, string>>;
    readonly export: z.ZodObject<{
        sessionId: z.ZodPipe<z.ZodString, z.ZodTransform<SessionId, string>>;
        title: z.ZodExactOptional<z.ZodString>;
        what: z.ZodEnum<{
            qa: "qa";
            log: "log";
            item: "item";
            decisions: "decisions";
        }>;
        itemId: z.ZodExactOptional<z.ZodPipe<z.ZodString, z.ZodTransform<DecisionItemId, string>>>;
    }, z.core.$strip>;
    readonly enable: z.ZodPipe<z.ZodString, z.ZodTransform<SessionId, string>>;
    readonly import: z.ZodObject<{
        sessionId: z.ZodPipe<z.ZodString, z.ZodTransform<SessionId, string>>;
        letters: z.ZodExactOptional<z.ZodObject<{
            decision: z.ZodExactOptional<z.ZodString>;
            qa: z.ZodExactOptional<z.ZodString>;
            log: z.ZodExactOptional<z.ZodString>;
        }, z.core.$strip>>;
        next: z.ZodObject<{
            decision: z.ZodNumber;
            qa: z.ZodNumber;
            log: z.ZodNumber;
        }, z.core.$strip>;
        decisions: z.ZodArray<z.ZodType<ImportedDecision, unknown, z.core.$ZodTypeInternals<ImportedDecision, unknown>>>;
        questions: z.ZodArray<z.ZodType<ImportedQuestion, unknown, z.core.$ZodTypeInternals<ImportedQuestion, unknown>>>;
        legacy: z.ZodObject<{
            migratedAt: z.ZodString;
            decisionsPath: z.ZodExactOptional<z.ZodString>;
            qaPath: z.ZodExactOptional<z.ZodString>;
            logPath: z.ZodExactOptional<z.ZodString>;
        }, z.core.$strip>;
        dryRun: z.ZodExactOptional<z.ZodBoolean>;
    }, z.core.$strip>;
};
//# sourceMappingURL=remote-schemas.d.ts.map