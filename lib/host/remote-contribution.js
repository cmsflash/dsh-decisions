/** Hand-written client descriptors for the gateway's decorator-marker Host dispatch. */
import { z } from 'zod';
import { createTypertRemoteInfo } from '@deepseek-ai/dsh-typert-protocol/remote-info';
import { remoteRequestSchemas } from "./remote-schemas.js";
import { remoteResultSchemas, resultJsonSchema } from "./remote-results.js";
const PACKAGE = '@dsh-external/dsh-decisions';
function codec(symbol, schema) {
    return {
        mode: 'strict', typeSymbol: `${PACKAGE}#${symbol}`, create: () => schema,
        jsonSchema: inputProjection(schema),
    };
}
function result(name) {
    return resultJsonSchema(name === 'follow' ? 'frame' : `result/${name}`, remoteResultSchemas[name]);
}
function inputProjection(schema) {
    const projected = z.toJSONSchema(schema, { io: 'input' });
    return JSON.parse(JSON.stringify(projected), (_key, value) => {
        if (typeof value === 'object' && value !== null && !Array.isArray(value)
            && Reflect.get(value, 'type') === 'object') {
            return { ...value, additionalProperties: true };
        }
        return value;
    });
}
function parameter(name, schema) {
    return {
        name, source: 'json',
        codec: { mode: 'strict', typeSymbol: `${PACKAGE}#parameter/${name}`, create: () => schema, jsonSchema: inputProjection(schema) },
        strictCodec: codec(`parameter/${name}`, schema),
    };
}
function unary(name) {
    return {
        service: 'decisions', invocation: { kind: 'direct' },
        parameters: [parameter(name === 'thread' || name === 'markSeen' || name === 'enable' ? 'sessionId' : name === 'item' ? 'id' : 'request', remoteRequestSchemas[name])],
        result: result(name),
    };
}
const spec = {
    package: PACKAGE,
    methods: {
        'decisions/follow': {
            service: 'decisions', mode: 'stream', invocation: { kind: 'direct' }, parameters: [], cancellation: { parameter: 'signal' },
            result: result('follow'),
        },
        'decisions/archived': unary('archived'),
        'decisions/archivedCount': unary('archivedCount'),
        'decisions/archive': unary('archive'),
        'decisions/archiveEntry': unary('archiveEntry'),
        'decisions/thread': unary('thread'),
        'decisions/item': unary('item'),
        'decisions/history': unary('history'),
        'decisions/answer': unary('answer'),
        'decisions/cancelAnswer': unary('cancelAnswer'),
        'decisions/followUp': unary('followUp'),
        'decisions/ask': unary('ask'),
        'decisions/sendChat': unary('sendChat'),
        'decisions/transcribe': unary('transcribe'),
        'decisions/agents': unary('agents'),
        'decisions/drop': unary('drop'),
        'decisions/restore': unary('restore'),
        'decisions/markSeen': unary('markSeen'),
        'decisions/export': unary('export'),
        'decisions/enable': unary('enable'),
        'decisions/import': unary('import'),
    },
};
/** Public `/api` endpoint names, including their implementation parameter order. */
export const DECISIONS_REMOTE_METHODS = Object.freeze(Object.keys(spec.methods));
export default createTypertRemoteInfo(spec, z);
//# sourceMappingURL=remote-contribution.js.map