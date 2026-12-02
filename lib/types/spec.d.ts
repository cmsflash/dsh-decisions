/** Storage domain of the decision store and the schemas every stored record must pass. */
import { z } from 'zod';
import { SessionId } from '@deepseek-ai/dsh-session/types';
import type { ArchivedItemRecord, DecisionItemId, ItemRecord, ThreadRecord } from './types.ts';
/** Schema of one archived item, retaining the complete live record. */
export declare const archivedItemSchema: z.ZodType<ArchivedItemRecord>;
/** Schema of one stored item, discriminated on `kind`. */
export declare const itemSchema: z.ZodType<ItemRecord>;
/** Schema of one stored thread record. */
export declare const threadSchema: z.ZodType<ThreadRecord>;
/**
 * One file per record. A record that fails its schema is moved aside and skipped, so one bad file never stops
 * the store from opening; later fields must stay optional or defaulted while version 1 is accepted.
 */
export declare const decisionsDomain: {
    name: string;
    version: number;
    compatibleVersions: number[];
    layout: "per-record";
    invalidRecords: "backup-and-skip";
    /** Value conversion runs once; per-record stamps alone cannot distinguish it from a restored finished record. */
    global: {
        schema: z.ZodObject<{
            archiveMigration: z.ZodNumber;
        }, z.core.$strict>;
        initial: {
            archiveMigration: number;
        };
    };
    tables: {
        threads: import("@deepseek-ai/dsh-storage-domain").DomainTableSpec<SessionId, ThreadRecord>;
        items: import("@deepseek-ai/dsh-storage-domain").DomainTableSpec<DecisionItemId, ItemRecord>;
        archive: import("@deepseek-ai/dsh-storage-domain").DomainTableSpec<DecisionItemId, ArchivedItemRecord>;
    };
};
//# sourceMappingURL=spec.d.ts.map