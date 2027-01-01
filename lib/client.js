window.__ModuleLoader__.load({ id: "@dsh-external/dsh-decisions", factory: (require) => {
var module = { exports: {} }; var exports = module.exports;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from2, except, desc) => {
  if (from2 && typeof from2 === "object" || typeof from2 === "function") {
    for (let key of __getOwnPropNames(from2))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from2[key], enumerable: !(desc = __getOwnPropDesc(from2, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/client/index.ts
var index_exports = {};
__export(index_exports, {
  apply: () => apply,
  inject: () => inject
});
module.exports = __toCommonJS(index_exports);

// src/host/remote-contribution.ts
var import_zod4 = require("zod");

// dsh:/packages/typert/protocol/src/remote-info.ts
function createTypertRemoteInfo(spec2, zod) {
  return new RemoteInfo(spec2, zod);
}
var RemoteInfo = class {
  constructor(spec2, zod) {
    this.spec = spec2;
    this.zod = zod;
  }
  index;
  get package() {
    return this.spec.package;
  }
  get descriptors() {
    return this.resolve().descriptors;
  }
  get methods() {
    return this.resolve().methods;
  }
  resolve() {
    if (this.index !== void 0) return this.index;
    const zod = this.zod;
    const descriptors = [];
    const methods = /* @__PURE__ */ Object.create(null);
    for (const [endpoint, definition] of Object.entries(this.spec.methods)) {
      const separator = endpoint.indexOf("/");
      const namespace = endpoint.slice(0, separator);
      const method = endpoint.slice(separator + 1);
      const parameters = definition.parameters.map((parameter2) => ({ ...parameter2, wire: parameter2.wire ?? parameter2.name }));
      const descriptor = {
        ...definition,
        id: `${this.spec.package}#${endpoint}`,
        namespace,
        method,
        parameters,
        result: definition.result.description === void 0 ? definition.result : new ResultValue(definition.result)
      };
      if (definition.invocation.kind === "direct") {
        const inputs = [];
        const direct = Object.assign(descriptor, {
          input(options) {
            const strict = options?.strict === true;
            return inputs[strict ? 1 : 0] ??= new NamedInput(parameters, strict, zod);
          },
          invoke(remote, input, signal) {
            const named = input;
            const values = parameters.map((parameter2) => named[parameter2.wire]);
            if (definition.cancellation !== void 0) values.push(signal);
            const receiver = Reflect.get(remote, namespace);
            const call = Reflect.get(receiver, method);
            return call.apply(receiver, values);
          }
        });
        methods[endpoint] = direct;
      }
      descriptors.push(descriptor);
    }
    return this.index = { descriptors, methods };
  }
};
function optional(parameter2) {
  return parameter2.source === "json" && parameter2.acceptsUndefined === true;
}
var NamedInput = class {
  constructor(parameters, strict, zod) {
    this.parameters = parameters;
    this.strict = strict;
    this.zod = zod;
  }
  schema;
  projection;
  codec(parameter2) {
    return this.strict ? parameter2.strictCodec : parameter2.codec;
  }
  create = () => this.schema ??= this.zod.strictObject(Object.fromEntries(this.parameters.map((parameter2) => {
    const value = this.codec(parameter2).create();
    return [parameter2.wire, optional(parameter2) ? value.optional() : value.nonoptional()];
  })));
  get jsonSchema() {
    return this.project().jsonSchema;
  }
  get jsonSchemaError() {
    return this.project().jsonSchemaError;
  }
  project() {
    if (this.projection !== void 0) return this.projection;
    const unavailable = this.parameters.find((parameter2) => this.codec(parameter2).jsonSchema === void 0);
    if (unavailable !== void 0) {
      return this.projection = { jsonSchemaError: this.codec(unavailable).jsonSchemaError ?? `No JSON Schema for parameter ${unavailable.wire}` };
    }
    return this.projection = {
      jsonSchema: {
        type: "object",
        properties: Object.fromEntries(this.parameters.map((parameter2) => [parameter2.wire, {
          ...this.codec(parameter2).jsonSchema,
          ...parameter2.description === void 0 ? {} : { description: parameter2.description }
        }])),
        required: this.parameters.filter((parameter2) => !optional(parameter2)).map((parameter2) => parameter2.wire),
        additionalProperties: false
      }
    };
  }
};
var ResultValue = class {
  constructor(spec2) {
    this.spec = spec2;
  }
  projection;
  get mode() {
    return this.spec.mode;
  }
  get typeSymbol() {
    return this.spec.typeSymbol;
  }
  get create() {
    return this.spec.create;
  }
  get decode() {
    return this.spec.decode;
  }
  get encode() {
    return this.spec.encode;
  }
  get description() {
    return this.spec.description;
  }
  get jsonSchemaError() {
    return this.spec.jsonSchemaError;
  }
  get jsonSchema() {
    if (this.projection === void 0) {
      const schema = this.spec.jsonSchema;
      this.projection = { value: schema === void 0 ? void 0 : { ...schema, description: this.spec.description } };
    }
    return this.projection.value;
  }
};

// src/host/remote-schemas.ts
var import_zod2 = require("zod");

// dsh:/packages/util/brand/src/index.ts
function brandString(value) {
  return value;
}

// dsh:/packages/core/session/src/types.ts
function SessionId(id) {
  return brandString(id);
}

// src/host/image-schema.ts
var import_zod = require("zod");
var dimensions = { width: import_zod.z.number().int().min(1), height: import_zod.z.number().int().min(1) };
var attachmentId = import_zod.z.string().regex(/^sha256:[0-9a-f]{64}$/u);
var imageFieldsShape = {
  attachmentId,
  mediaType: import_zod.z.enum(["image/png", "image/jpeg", "image/webp", "image/gif"]),
  bytes: import_zod.z.number().int().min(1),
  ...dimensions,
  name: import_zod.z.string().exactOptional(),
  originalDimensions: import_zod.z.object(dimensions).exactOptional()
};
var attachedImageShape = {
  ...imageFieldsShape,
  attachmentId: attachmentId.transform((value) => brandString(value))
};

// src/host/remote-schemas.ts
var sessionId = import_zod2.z.string().transform(SessionId);
var itemId = import_zod2.z.string().transform((value) => brandString(value));
var answerId = import_zod2.z.string().transform((value) => brandString(value));
var from = import_zod2.z.enum(["view", "page"]);
var clientTimeZone = import_zod2.z.string().exactOptional();
var origin = import_zod2.z.object({ thread: import_zod2.z.string(), label: import_zod2.z.string() }).exactOptional();
var images = import_zod2.z.array(import_zod2.z.object(attachedImageShape)).exactOptional();
var importedEntry = import_zod2.z.object({
  index: import_zod2.z.number(),
  question: import_zod2.z.string(),
  summary: import_zod2.z.string().exactOptional(),
  askedAt: import_zod2.z.string().exactOptional(),
  answer: import_zod2.z.string().exactOptional(),
  dispatchedTo: import_zod2.z.string().exactOptional(),
  origin
});
var importedDecision = import_zod2.z.object({
  number: import_zod2.z.number(),
  title: import_zod2.z.string(),
  summary: import_zod2.z.string().exactOptional(),
  comment: import_zod2.z.object({ author: import_zod2.z.string(), date: import_zod2.z.string(), url: import_zod2.z.string(), text: import_zod2.z.string() }).exactOptional(),
  context: import_zod2.z.string(),
  options: import_zod2.z.array(import_zod2.z.object({
    letter: import_zod2.z.string(),
    text: import_zod2.z.string(),
    draftReply: import_zod2.z.string().exactOptional(),
    irreversible: import_zod2.z.boolean().exactOptional()
  })),
  recommendation: import_zod2.z.object({ option: import_zod2.z.string(), reason: import_zod2.z.string() }),
  followUps: import_zod2.z.array(importedEntry),
  waitingOn: import_zod2.z.string().exactOptional(),
  urgency: import_zod2.z.object({ tier: import_zod2.z.enum(["now", "soon", "no_clock", "low"]), reason: import_zod2.z.string().exactOptional() }).exactOptional(),
  origin,
  raisedAt: import_zod2.z.string().exactOptional()
});
var importedQuestion = import_zod2.z.object({
  number: import_zod2.z.number(),
  about: import_zod2.z.string().exactOptional(),
  entries: import_zod2.z.array(importedEntry),
  origin
});
var historyRequest = import_zod2.z.object({
  sessionId,
  limit: import_zod2.z.number().exactOptional(),
  cursor: import_zod2.z.string().exactOptional(),
  withArchive: import_zod2.z.boolean().exactOptional()
});
var answerRequest = import_zod2.z.object({
  itemId,
  revision: import_zod2.z.number(),
  option: import_zod2.z.string().exactOptional(),
  text: import_zod2.z.string().exactOptional(),
  images,
  from,
  clientTimeZone
});
var cancelAnswerRequest = import_zod2.z.object({ itemId, answerId });
var followUpRequest = import_zod2.z.object({ itemId, text: import_zod2.z.string(), images, from, clientTimeZone });
var askRequest = import_zod2.z.object({ sessionId, text: import_zod2.z.string(), from, clientTimeZone });
var sendChatRequest = import_zod2.z.object({ sessionId, text: import_zod2.z.string(), from, clientTimeZone });
var transcribeRequest = import_zod2.z.object({ audioBase64: import_zod2.z.string(), mimeType: import_zod2.z.string(), language: import_zod2.z.string().exactOptional() });
var agentsRequest = import_zod2.z.object({ sessionIds: import_zod2.z.array(sessionId) });
var dropRequest = import_zod2.z.object({ itemId, entryIndex: import_zod2.z.number().exactOptional(), answerOnly: import_zod2.z.literal(true).exactOptional(), withArchive: import_zod2.z.boolean().exactOptional() });
var restoreRequest = import_zod2.z.object({ itemId, entryIndex: import_zod2.z.number().exactOptional(), answerOnly: import_zod2.z.literal(true).exactOptional() });
var archiveRequest = import_zod2.z.object({ itemId });
var archiveEntryRequest = import_zod2.z.object({ itemId, entryIndex: import_zod2.z.number().int().min(0), answeredAt: import_zod2.z.string().exactOptional() });
var itemRequest = import_zod2.z.union([itemId, import_zod2.z.object({ id: itemId, withArchive: import_zod2.z.literal(true) })]);
var archiveFilter = {
  sessionId: sessionId.exactOptional(),
  kind: import_zod2.z.enum(["decision", "qa", "log"]).exactOptional()
};
var archiveCountRequest = import_zod2.z.object(archiveFilter);
var archiveListRequest = import_zod2.z.object({
  ...archiveFilter,
  limit: import_zod2.z.number().exactOptional(),
  cursor: import_zod2.z.string().exactOptional()
});
var exportRequest = import_zod2.z.object({
  sessionId,
  title: import_zod2.z.string().exactOptional(),
  what: import_zod2.z.enum(["decisions", "qa", "log", "item"]),
  itemId: itemId.exactOptional()
});
var importRequest = import_zod2.z.object({
  sessionId,
  letters: import_zod2.z.object({ decision: import_zod2.z.string().exactOptional(), qa: import_zod2.z.string().exactOptional(), log: import_zod2.z.string().exactOptional() }).exactOptional(),
  next: import_zod2.z.object({ decision: import_zod2.z.number(), qa: import_zod2.z.number(), log: import_zod2.z.number() }),
  decisions: import_zod2.z.array(importedDecision),
  questions: import_zod2.z.array(importedQuestion),
  legacy: import_zod2.z.object({
    migratedAt: import_zod2.z.string(),
    decisionsPath: import_zod2.z.string().exactOptional(),
    qaPath: import_zod2.z.string().exactOptional(),
    logPath: import_zod2.z.string().exactOptional()
  }),
  dryRun: import_zod2.z.boolean().exactOptional()
});
var remoteRequestSchemas = {
  thread: sessionId,
  item: itemRequest,
  history: historyRequest,
  answer: answerRequest,
  cancelAnswer: cancelAnswerRequest,
  followUp: followUpRequest,
  ask: askRequest,
  sendChat: sendChatRequest,
  transcribe: transcribeRequest,
  agents: agentsRequest,
  drop: dropRequest,
  restore: restoreRequest,
  archived: archiveListRequest,
  archivedCount: archiveCountRequest,
  archive: archiveRequest,
  archiveEntry: archiveEntryRequest,
  markSeen: sessionId,
  export: exportRequest,
  enable: sessionId,
  import: importRequest
};

// src/host/remote-results.ts
var import_zod3 = require("zod");
var PACKAGE = "@dsh-external/dsh-decisions";
var actor = import_zod3.z.enum(["thread", "user", "host"]);
var givenIn = import_zod3.z.enum(["view", "page", "chat", "relay", "import"]);
var urgencyTier = import_zod3.z.enum(["now", "soon", "no_clock", "low"]);
var number = import_zod3.z.number().int().min(1);
var letter = import_zod3.z.string().regex(/^[A-Z]$/u);
var delivery = import_zod3.z.object({
  requestId: import_zod3.z.string(),
  stage: import_zod3.z.enum(["recorded", "sent", "read"]),
  sentAt: import_zod3.z.string().exactOptional(),
  readAt: import_zod3.z.string().exactOptional()
}).strip();
var origin2 = import_zod3.z.object({ thread: import_zod3.z.string(), label: import_zod3.z.string() }).strip();
var images2 = import_zod3.z.array(import_zod3.z.object(imageFieldsShape).strip()).exactOptional();
var links = import_zod3.z.object({
  origin: origin2.exactOptional(),
  supersedes: import_zod3.z.array(number).exactOptional(),
  supersededBy: number.exactOptional()
}).strip();
var decisionContent = import_zod3.z.object({
  title: import_zod3.z.string().min(1),
  summary: import_zod3.z.string().min(1).exactOptional(),
  comment: import_zod3.z.object({ author: import_zod3.z.string(), date: import_zod3.z.string(), url: import_zod3.z.string(), text: import_zod3.z.string() }).strip().exactOptional(),
  context: import_zod3.z.string(),
  options: import_zod3.z.array(import_zod3.z.object({
    letter,
    text: import_zod3.z.string(),
    draftReply: import_zod3.z.string().exactOptional(),
    irreversible: import_zod3.z.boolean().exactOptional()
  }).strip()),
  recommendation: import_zod3.z.object({ option: import_zod3.z.string(), reason: import_zod3.z.string() }).strip()
}).strip();
var qaEntry = import_zod3.z.object({
  index: import_zod3.z.number().int().min(0),
  question: import_zod3.z.string(),
  summary: import_zod3.z.string().min(1).exactOptional(),
  images: images2,
  askedAt: import_zod3.z.string(),
  askedIn: givenIn,
  answer: import_zod3.z.string().exactOptional(),
  answerImages: images2,
  answeredAt: import_zod3.z.string().exactOptional(),
  dispatchedTo: import_zod3.z.string().exactOptional(),
  dropped: import_zod3.z.object({ at: import_zod3.z.string(), by: actor }).strip().exactOptional(),
  archivedAt: import_zod3.z.string().exactOptional(),
  origin: origin2.exactOptional(),
  delivery: delivery.exactOptional()
}).strip();
var decisionAnswer = import_zod3.z.object({
  id: import_zod3.z.string(),
  at: import_zod3.z.string(),
  words: import_zod3.z.string(),
  images: images2,
  options: import_zod3.z.array(import_zod3.z.string()),
  revision: number,
  givenIn,
  relayedFrom: import_zod3.z.string().exactOptional(),
  delivery: delivery.exactOptional(),
  cancel: import_zod3.z.object({
    at: import_zod3.z.string(),
    kind: import_zod3.z.enum(["undone", "stop", "too_late"]),
    delivery: delivery.exactOptional(),
    stoppedAt: import_zod3.z.string().exactOptional()
  }).strip().exactOptional()
}).strip();
var historyEntry = import_zod3.z.object({
  at: import_zod3.z.string(),
  by: actor,
  what: import_zod3.z.enum([
    "raised",
    "rewritten",
    "follow_up_asked",
    "follow_up_answered",
    "follow_up_dispatched",
    "answered",
    "answer_cancelled",
    "acting",
    "done",
    "closed",
    "reopened",
    "dropped",
    "restored",
    "waiting_on",
    "urgency",
    "imported",
    "history_trimmed"
  ]),
  note: import_zod3.z.string().exactOptional(),
  entryIndex: import_zod3.z.number().int().min(1).exactOptional(),
  previous: decisionContent.exactOptional()
}).strip();
var decisionRecord = import_zod3.z.object({
  kind: import_zod3.z.literal("decision"),
  id: import_zod3.z.string(),
  sessionId: import_zod3.z.string(),
  number,
  ...decisionContent.shape,
  revision: number,
  followUps: import_zod3.z.array(qaEntry),
  waitingOn: import_zod3.z.string().exactOptional(),
  state: import_zod3.z.enum(["open", "answered", "dropped", "closed"]),
  droppedFrom: import_zod3.z.enum(["open", "answered", "closed"]).exactOptional(),
  closeReason: import_zod3.z.enum(["moot", "handed_over", "withdrawn", "superseded"]).exactOptional(),
  stateNote: import_zod3.z.string().exactOptional(),
  answers: import_zod3.z.array(decisionAnswer),
  consequence: import_zod3.z.object({ status: import_zod3.z.enum(["acting", "done"]), text: import_zod3.z.string(), at: import_zod3.z.string() }).strip().exactOptional(),
  urgency: import_zod3.z.object({ tier: urgencyTier, reason: import_zod3.z.string().exactOptional() }).strip().exactOptional(),
  links,
  raisedAt: import_zod3.z.string(),
  updatedAt: import_zod3.z.string(),
  closedAt: import_zod3.z.string().exactOptional(),
  history: import_zod3.z.array(historyEntry)
}).strip();
var qaFamilyRecord = import_zod3.z.object({
  kind: import_zod3.z.literal("qa"),
  id: import_zod3.z.string(),
  sessionId: import_zod3.z.string(),
  number,
  entries: import_zod3.z.array(qaEntry).min(1),
  about: import_zod3.z.string().exactOptional(),
  state: import_zod3.z.enum(["live", "dropped"]),
  links,
  raisedAt: import_zod3.z.string(),
  updatedAt: import_zod3.z.string(),
  history: import_zod3.z.array(historyEntry)
}).strip();
var logEntryRecord = import_zod3.z.object({
  kind: import_zod3.z.literal("log"),
  id: import_zod3.z.string(),
  sessionId: import_zod3.z.string(),
  number,
  entryKind: import_zod3.z.enum(["call", "instruction"]),
  title: import_zod3.z.string().min(1),
  text: import_zod3.z.string(),
  reason: import_zod3.z.string().exactOptional(),
  at: import_zod3.z.string(),
  replaces: number.exactOptional(),
  loggedAt: import_zod3.z.string()
}).strip();
var itemRecord = import_zod3.z.discriminatedUnion("kind", [decisionRecord, qaFamilyRecord, logEntryRecord]);
var questionRecord = import_zod3.z.discriminatedUnion("kind", [decisionRecord, qaFamilyRecord]);
var archiveFields = {
  archivedAt: import_zod3.z.string(),
  archivedReason: import_zod3.z.enum(["done", "closed", "dropped", "user"])
};
var archivedDecisionRecord = decisionRecord.extend(archiveFields).strip();
var archivedQaFamilyRecord = qaFamilyRecord.extend({ ...archiveFields, answerOnly: import_zod3.z.literal(true).exactOptional() }).strip();
var archivedLogEntryRecord = logEntryRecord.extend(archiveFields).strip();
var archivedItemRecord = import_zod3.z.discriminatedUnion("kind", [archivedDecisionRecord, archivedQaFamilyRecord, archivedLogEntryRecord]);
var readableItemRecord = import_zod3.z.union([archivedItemRecord, itemRecord]);
var archiveCounts = import_zod3.z.object({ decision: import_zod3.z.number().int().min(0), qa: import_zod3.z.number().int().min(0), log: import_zod3.z.number().int().min(0) }).strip();
var legacy = import_zod3.z.object({
  migratedAt: import_zod3.z.string(),
  decisionsPath: import_zod3.z.string().exactOptional(),
  qaPath: import_zod3.z.string().exactOptional(),
  logPath: import_zod3.z.string().exactOptional()
}).strip();
var threadSummary = import_zod3.z.object({
  sessionId: import_zod3.z.string(),
  enabled: import_zod3.z.boolean(),
  letters: import_zod3.z.object({ decision: letter, qa: letter, log: letter }).strip(),
  qaSeenAt: import_zod3.z.string().exactOptional(),
  legacy: legacy.exactOptional()
}).strip();
var itemSummary = import_zod3.z.object({
  id: import_zod3.z.string(),
  sessionId: import_zod3.z.string(),
  kind: import_zod3.z.enum(["decision", "qa", "log"]),
  number,
  label: import_zod3.z.string(),
  title: import_zod3.z.string(),
  summary: import_zod3.z.string().exactOptional(),
  state: import_zod3.z.enum(["open", "answered", "dropped", "closed", "live", "logged"]),
  move: import_zod3.z.enum(["user", "thread", "report", "none"]),
  urgency: urgencyTier.exactOptional(),
  unseenAnswer: import_zod3.z.boolean().exactOptional(),
  raisedAt: import_zod3.z.string(),
  importedAt: import_zod3.z.string().exactOptional(),
  updatedAt: import_zod3.z.string()
}).strip();
var follow = import_zod3.z.discriminatedUnion("type", [
  import_zod3.z.object({ type: import_zod3.z.literal("baseline"), threads: import_zod3.z.array(threadSummary), items: import_zod3.z.array(itemSummary) }).strip(),
  import_zod3.z.object({ type: import_zod3.z.literal("item"), item: itemSummary }).strip(),
  import_zod3.z.object({ type: import_zod3.z.literal("item-removed"), id: import_zod3.z.string(), sessionId: import_zod3.z.string() }).strip(),
  import_zod3.z.object({ type: import_zod3.z.literal("thread"), thread: threadSummary }).strip(),
  import_zod3.z.object({ type: import_zod3.z.literal("thread-removed"), sessionId: import_zod3.z.string() }).strip()
]);
var answer = import_zod3.z.discriminatedUnion("outcome", [
  import_zod3.z.object({ outcome: import_zod3.z.literal("recorded"), answerId: import_zod3.z.string(), item: decisionRecord }).strip(),
  import_zod3.z.object({ outcome: import_zod3.z.literal("stale"), item: decisionRecord }).strip(),
  import_zod3.z.object({ outcome: import_zod3.z.literal("not_open"), item: decisionRecord }).strip(),
  import_zod3.z.object({ outcome: import_zod3.z.literal("archived"), item: decisionRecord }).strip()
]);
var cancelAnswer = import_zod3.z.object({
  outcome: import_zod3.z.enum(["undone", "stop_sent", "too_late", "not_cancellable"]),
  item: decisionRecord
}).strip();
var followUp = import_zod3.z.discriminatedUnion("outcome", [
  import_zod3.z.object({ outcome: import_zod3.z.literal("recorded"), label: import_zod3.z.string(), item: questionRecord }).strip(),
  import_zod3.z.object({ outcome: import_zod3.z.literal("not_open"), item: questionRecord.nullable() }).strip(),
  import_zod3.z.object({ outcome: import_zod3.z.literal("archived"), item: questionRecord.nullable() }).strip(),
  import_zod3.z.object({ outcome: import_zod3.z.literal("sent"), item: import_zod3.z.literal(null) }).strip()
]);
var ask = import_zod3.z.object({ outcome: import_zod3.z.enum(["sent", "archived"]), item: import_zod3.z.literal(null) }).strip();
var agentThreadSnapshot = import_zod3.z.object({
  sessionId: import_zod3.z.string(),
  running: import_zod3.z.boolean(),
  lastHumanTurnAt: import_zod3.z.number().exactOptional(),
  lastAgentTurnAt: import_zod3.z.number().exactOptional(),
  question: import_zod3.z.string().exactOptional(),
  answer: import_zod3.z.string().exactOptional(),
  answerKey: import_zod3.z.string().exactOptional(),
  errorType: import_zod3.z.string().exactOptional()
}).strip();
var remoteResultSchemas = {
  follow,
  thread: import_zod3.z.object({ thread: threadSummary.nullable(), items: import_zod3.z.array(itemRecord) }).strip(),
  item: readableItemRecord.nullable(),
  history: import_zod3.z.object({ items: import_zod3.z.array(readableItemRecord), nextCursor: import_zod3.z.string().exactOptional() }).strip(),
  answer,
  cancelAnswer,
  followUp,
  ask,
  sendChat: import_zod3.z.object({ outcome: import_zod3.z.enum(["sent", "archived"]) }).strip(),
  transcribe: import_zod3.z.object({ text: import_zod3.z.string() }).strip(),
  agents: import_zod3.z.object({ threads: import_zod3.z.array(agentThreadSnapshot) }).strip(),
  drop: readableItemRecord,
  restore: itemRecord,
  archived: import_zod3.z.object({
    items: import_zod3.z.array(archivedItemRecord),
    total: import_zod3.z.number().int().min(0),
    nextCursor: import_zod3.z.string().exactOptional()
  }).strip(),
  archivedCount: archiveCounts,
  archive: archivedItemRecord,
  archiveEntry: questionRecord,
  markSeen: import_zod3.z.void(),
  export: import_zod3.z.object({ markdown: import_zod3.z.string() }).strip(),
  enable: import_zod3.z.void(),
  import: import_zod3.z.object({
    outcome: import_zod3.z.enum(["imported", "dry_run", "refused"]),
    labels: import_zod3.z.array(import_zod3.z.string()),
    problems: import_zod3.z.array(import_zod3.z.string())
  }).strip()
};
function resultJsonSchema(symbol, schema) {
  try {
    return {
      mode: "strict",
      typeSymbol: `${PACKAGE}#${symbol}`,
      create: () => schema,
      jsonSchema: import_zod3.z.toJSONSchema(schema)
    };
  } catch (error) {
    return {
      mode: "strict",
      typeSymbol: `${PACKAGE}#${symbol}`,
      create: () => schema,
      jsonSchemaError: `JSON Schema projection failed: ${String(error)}`
    };
  }
}

// src/host/remote-contribution.ts
var PACKAGE2 = "@dsh-external/dsh-decisions";
function codec(symbol, schema) {
  return {
    mode: "strict",
    typeSymbol: `${PACKAGE2}#${symbol}`,
    create: () => schema,
    jsonSchema: inputProjection(schema)
  };
}
function result(name) {
  return resultJsonSchema(name === "follow" ? "frame" : `result/${name}`, remoteResultSchemas[name]);
}
function inputProjection(schema) {
  const projected = import_zod4.z.toJSONSchema(schema, { io: "input" });
  return JSON.parse(JSON.stringify(projected), (_key, value) => {
    if (typeof value === "object" && value !== null && !Array.isArray(value) && Reflect.get(value, "type") === "object") {
      return { ...value, additionalProperties: true };
    }
    return value;
  });
}
function parameter(name, schema) {
  return {
    name,
    source: "json",
    codec: { mode: "strict", typeSymbol: `${PACKAGE2}#parameter/${name}`, create: () => schema, jsonSchema: inputProjection(schema) },
    strictCodec: codec(`parameter/${name}`, schema)
  };
}
function unary(name) {
  return {
    service: "decisions",
    invocation: { kind: "direct" },
    parameters: [parameter(name === "thread" || name === "markSeen" || name === "enable" ? "sessionId" : name === "item" ? "id" : "request", remoteRequestSchemas[name])],
    result: result(name)
  };
}
var spec = {
  package: PACKAGE2,
  methods: {
    "decisions/follow": {
      service: "decisions",
      mode: "stream",
      invocation: { kind: "direct" },
      parameters: [],
      cancellation: { parameter: "signal" },
      result: result("follow")
    },
    "decisions/archived": unary("archived"),
    "decisions/archivedCount": unary("archivedCount"),
    "decisions/archive": unary("archive"),
    "decisions/archiveEntry": unary("archiveEntry"),
    "decisions/thread": unary("thread"),
    "decisions/item": unary("item"),
    "decisions/history": unary("history"),
    "decisions/answer": unary("answer"),
    "decisions/cancelAnswer": unary("cancelAnswer"),
    "decisions/followUp": unary("followUp"),
    "decisions/ask": unary("ask"),
    "decisions/sendChat": unary("sendChat"),
    "decisions/transcribe": unary("transcribe"),
    "decisions/agents": unary("agents"),
    "decisions/drop": unary("drop"),
    "decisions/restore": unary("restore"),
    "decisions/markSeen": unary("markSeen"),
    "decisions/export": unary("export"),
    "decisions/enable": unary("enable"),
    "decisions/import": unary("import")
  }
};
var DECISIONS_REMOTE_METHODS = Object.freeze(Object.keys(spec.methods));
var remote_contribution_default = createTypertRemoteInfo(spec, import_zod4.z);

// src/client/bridge.ts
var WAIT_MS = 1500;
function waitFor(find) {
  const found = find();
  if (found != null) return Promise.resolve(found);
  return new Promise((resolve) => {
    const started = performance.now();
    const poll = () => {
      const value = find();
      if (value != null) {
        resolve(value);
        return;
      }
      if (performance.now() - started > WAIT_MS) {
        resolve(null);
        return;
      }
      requestAnimationFrame(poll);
    };
    requestAnimationFrame(poll);
  });
}
var VIEW_ROOT = {
  decisions: "[data-decisions-view]",
  qa: "[data-qa-view]",
  "on-the-go": "[data-on-the-go-view]"
};
function itemElement(itemId2, root = document) {
  return [...root.querySelectorAll("article[data-item-id]")].find((element) => element.getAttribute("data-item-id") === itemId2) ?? null;
}
var MARK = "data-bridge-active";
function fitMark(element) {
  const own = element.getBoundingClientRect();
  let left = own.left;
  let right = own.right;
  for (const wide of element.querySelectorAll(".md-table-wide")) {
    const rect = wide.getBoundingClientRect();
    if (rect.width === 0) continue;
    left = Math.min(left, rect.left);
    right = Math.max(right, rect.right);
  }
  const markLeft = `${Math.round(left - own.left)}px`;
  const markRight = `${Math.round(own.right - right)}px`;
  if (element.style.getPropertyValue("--mark-left") !== markLeft) element.style.setProperty("--mark-left", markLeft);
  if (element.style.getPropertyValue("--mark-right") !== markRight) element.style.setProperty("--mark-right", markRight);
}
var MARK_STYLE = `article[data-item-id] { scroll-margin-top: 16px; }
article[${MARK}] { position: relative; isolation: isolate; }
article[${MARK}]::after {
  content: "";
  position: absolute;
  inset: -4px calc(var(--mark-right, 0px) - 4px) -4px calc(var(--mark-left, 0px) - 4px);
  border: 2px solid var(--dsw-focus-ring-color, var(--dsw-alias-brand-primary, #3d6bff));
  border-radius: 6px;
  pointer-events: none;
}
article[${MARK}="quiet"]::after {
  z-index: -1;
  border-color: transparent;
  background: color-mix(in srgb, var(--dsw-focus-ring-color, var(--dsw-alias-brand-primary, #3d6bff)) 5%, transparent);
}`;
function createBridge(ctx, deps) {
  const t = ctx.locale.bind("decisions");
  const style = document.createElement("style");
  style.dataset.plugin = "@dsh-external/dsh-decisions/bridge";
  style.textContent = MARK_STYLE;
  document.head.appendChild(style);
  let marked = null;
  let emphasis = "active";
  const applyMark = () => {
    for (const element2 of document.querySelectorAll(`[${MARK}]`)) {
      if (element2.getAttribute("data-item-id") !== marked) element2.removeAttribute(MARK);
    }
    const element = marked === null ? null : itemElement(marked);
    if (element != null && element.getAttribute(MARK) !== emphasis) element.setAttribute(MARK, emphasis);
    if (element != null) fitMark(element);
  };
  const onResize = () => {
    if (marked !== null) applyMark();
  };
  window.addEventListener("resize", onResize);
  const observer = new MutationObserver(applyMark);
  observer.observe(document.body, { childList: true, subtree: true });
  const bridge = {
    catalog: deps.catalog.state,
    bodies: (sessionId2) => deps.bodies.of(sessionId2),
    actions: { answer: deps.actions.answer, cancelAnswer: deps.actions.cancelAnswer },
    async show(view, itemId2, box) {
      const label = t(view === "decisions" ? "view.decisions" : "view.qa");
      const tab = [...document.querySelectorAll('[data-conversation-tabs] [role="tab"]')].find((element) => element.textContent?.trim() === label);
      if (tab === void 0) return false;
      if (tab.getAttribute("aria-selected") !== "true") tab.click();
      const root = await waitFor(() => document.querySelector(VIEW_ROOT[view]));
      if (root === null || itemId2 === void 0) return root !== null;
      const item = await waitFor(() => itemElement(itemId2, root));
      if (item === null) return false;
      item.scrollIntoView({ block: box === void 0 ? "start" : "center", behavior: "smooth" });
      if (box !== void 0) item.querySelector(`[data-box="${box}"] textarea`)?.focus({ preventScroll: true });
      return true;
    },
    reveal(itemId2) {
      itemElement(itemId2)?.scrollIntoView({ block: "start", behavior: "smooth" });
    },
    mark(itemId2, next = "active") {
      marked = itemId2;
      emphasis = next;
      applyMark();
    }
  };
  return {
    bridge,
    dispose: () => {
      observer.disconnect();
      window.removeEventListener("resize", onResize);
      marked = null;
      applyMark();
      style.remove();
    }
  };
}

// src/client/data/images.ts
var IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];
function isImageFile(file) {
  return IMAGE_TYPES.includes(file.type);
}
function base64Bytes(data) {
  const binary = atob(data);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}
function createImageSupport(ctx) {
  const urls = /* @__PURE__ */ new Map();
  const remote = {};
  ctx.inject(["remote.session"], (inner) => {
    inner.effect(() => {
      remote.session = inner.remote.session;
      return () => {
        remote.session = void 0;
      };
    }, "decisions: session Remote for images");
  });
  const created = /* @__PURE__ */ new Set();
  ctx.effect(() => () => {
    for (const url of created) URL.revokeObjectURL(url);
    created.clear();
    urls.clear();
  }, "decisions: image URLs");
  const upload = async (sessionId2, file) => {
    const fileUpload = ctx.get("fileUpload");
    if (fileUpload === void 0) return { ok: false, message: "Uploads are not available on this page." };
    const name = file.name === "" ? void 0 : file.name;
    try {
      const result2 = await fileUpload.uploadImage(sessionId2, file, file.type, name);
      return result2.ok ? { ok: true, image: result2.value.image } : { ok: false, message: result2.error.message };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : String(error) };
    }
  };
  const load = (sessionId2, image) => {
    const cached = urls.get(image.attachmentId);
    if (cached !== void 0) return cached;
    const session = remote.session;
    if (session === void 0) return Promise.reject(new Error("The session Remote is not available."));
    const pending = session.attachment({ sessionId: sessionId2, attachment: image }).then((result2) => {
      if (!result2.ok) throw new Error(result2.error.message);
      const url = URL.createObjectURL(new Blob([base64Bytes(result2.value.data)], { type: result2.value.attachment.mediaType }));
      created.add(url);
      return url;
    });
    urls.set(image.attachmentId, pending);
    pending.catch(() => {
      urls.delete(image.attachmentId);
    });
    return pending;
  };
  return {
    // The upload service may load after this plugin; it is looked up when a box renders.
    get upload() {
      return ctx.get("fileUpload") === void 0 ? void 0 : upload;
    },
    load
  };
}

// src/client/data/read-aloud.ts
var READ_ALOUD_SOURCE = "decisions";
function decisionReadAloudKey(itemId2, entryIndex) {
  return entryIndex === void 0 ? `${itemId2}:core` : `${itemId2}:entry:${entryIndex}`;
}
function decisionOptionReadAloudKey(itemId2, letter2) {
  return `${itemId2}:option:${letter2}`;
}
function isReadAloudClient(value) {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value;
  return typeof candidate.state === "function" && typeof candidate.sourceKey === "function" && typeof candidate.toggleSource === "function" && typeof candidate.stopSource === "function";
}
function createReadAloudSupport(ctx) {
  let current;
  const listeners = /* @__PURE__ */ new Set();
  const set = (next) => {
    current = next;
    for (const listener of listeners) listener();
  };
  ctx.inject(["readAloudClient"], (inner) => {
    const candidate = inner.get("readAloudClient");
    if (!isReadAloudClient(candidate)) return;
    set(candidate);
    inner.effect(() => () => {
      set(void 0);
    }, "decisions: read-aloud client");
  });
  const client = {
    getSnapshot: () => current,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    }
  };
  return {
    client,
    stopItem(sessionId2, itemId2, entryIndices = []) {
      if (current !== void 0) {
        const prefix = current.sourceKey(READ_ALOUD_SOURCE, `${itemId2}:`);
        const active = current.state(sessionId2).getSnapshot().activeMessageId;
        if (active !== void 0 && active.startsWith(prefix)) {
          current.stopSource(sessionId2, READ_ALOUD_SOURCE, active.slice(current.sourceKey(READ_ALOUD_SOURCE, "").length));
        }
      }
      current?.stopSource(sessionId2, READ_ALOUD_SOURCE, decisionReadAloudKey(itemId2));
      for (const index of entryIndices) {
        current?.stopSource(sessionId2, READ_ALOUD_SOURCE, decisionReadAloudKey(itemId2, index));
      }
    },
    stopEntry(sessionId2, itemId2, entryIndex) {
      current?.stopSource(sessionId2, READ_ALOUD_SOURCE, decisionReadAloudKey(itemId2, entryIndex));
    },
    pauseAll(sessionId2) {
      if (current === void 0) return;
      if (typeof current.pauseAll === "function") {
        current.pauseAll();
        return;
      }
      if (sessionId2 === void 0) return;
      const view = current.state(sessionId2).getSnapshot();
      if (view.status !== "playing" && view.status !== "loading") return;
      const prefix = current.sourceKey(READ_ALOUD_SOURCE, "");
      if (view.activeMessageId !== void 0 && view.activeMessageId.startsWith(prefix)) {
        current.toggleSource(sessionId2, READ_ALOUD_SOURCE, view.activeMessageId.slice(prefix.length));
      }
    },
    stopKey(sessionId2, key) {
      current?.stopSource(sessionId2, READ_ALOUD_SOURCE, key);
    }
  };
}
function isLiveItem(item) {
  return item.kind === "decision" && item.state === "open" || item.kind === "qa" && item.state === "live";
}
function isLiveEntry(entry) {
  return entry.dropped === void 0 && entry.archivedAt === void 0;
}
function entriesOf(item) {
  return item.kind === "decision" ? item.followUps : item.kind === "qa" ? item.entries : [];
}
function watchCatalogReadAloud(catalog, readAloud) {
  let previous = catalog.state.getSnapshot();
  return catalog.state.subscribe(() => {
    const next = catalog.state.getSnapshot();
    for (const [sessionId2, rows] of previous.itemsBySession) {
      const nextById = new Map((next.itemsBySession.get(sessionId2) ?? []).map((row) => [row.id, row]));
      for (const row of rows) {
        if (!isLiveItem(row)) continue;
        const updated = nextById.get(row.id);
        if (updated === void 0 || !isLiveItem(updated)) readAloud.stopItem(sessionId2, row.id);
      }
    }
    previous = next;
  });
}
function stopRemovedItemAudio(sessionId2, previous, next, readAloud) {
  const nextById = new Map(next.map((item) => [item.id, item]));
  for (const prev of previous) {
    const updated = nextById.get(prev.id);
    if (isLiveItem(prev) && (updated === void 0 || !isLiveItem(updated))) {
      readAloud.stopItem(sessionId2, prev.id);
      continue;
    }
    if (updated === void 0) continue;
    const nextEntries = new Map(entriesOf(updated).map((entry) => [entry.index, entry]));
    for (const entry of entriesOf(prev)) {
      if (!isLiveEntry(entry)) continue;
      const currentEntry = nextEntries.get(entry.index);
      if (currentEntry === void 0 || !isLiveEntry(currentEntry)) {
        readAloud.stopEntry(sessionId2, prev.id, entry.index);
      }
    }
  }
}

// src/client/data/actions.ts
function createActions(ctx, archives) {
  const remote = ctx.remote.decisions;
  return {
    images: createImageSupport(ctx),
    readAloud: createReadAloudSupport(ctx),
    get archiveSupported() {
      return archives.supported;
    },
    archive: (request) => remote.archive(request),
    archiveEntry: (request) => remote.archiveEntry(request),
    archived: (request) => remote.archived(request),
    archivedCount: (request) => remote.archivedCount(request),
    restore: (request) => remote.restore(request),
    answer: (request) => remote.answer(request),
    cancelAnswer: (request) => remote.cancelAnswer(request),
    followUp: (request) => remote.followUp(request),
    ask: (request) => remote.ask(request),
    drop: (request) => remote.drop(request),
    sendChat: (request) => remote.sendChat(request),
    transcribe: (request) => remote.transcribe(request),
    agents: (request) => remote.agents(request),
    markSeen: (sessionId2) => remote.markSeen(sessionId2),
    enable: (sessionId2) => remote.enable(sessionId2)
  };
}

// src/client/data/catalog.ts
var import_dsh_client_store = require("@deepseek-ai/dsh-client-store");
var EMPTY = { status: "loading", threads: /* @__PURE__ */ new Map(), itemsBySession: /* @__PURE__ */ new Map() };
var NO_ITEMS = [];
var URGENCY_RANK = { now: 0, soon: 1, no_clock: 2, low: 3 };
var NO_URGENCY_RANK = 4;
var REOPEN_BASE_MS = 1e3;
var REOPEN_MAX_MS = 5e3;
function urgencyRank(tier) {
  return tier === void 0 ? NO_URGENCY_RANK : URGENCY_RANK[tier];
}
function withItems(state, sessionId2, change) {
  const itemsBySession = new Map(state.itemsBySession);
  const next = change(state.itemsBySession.get(sessionId2) ?? NO_ITEMS);
  if (next.length === 0) itemsBySession.delete(sessionId2);
  else itemsBySession.set(sessionId2, next);
  return { ...state, itemsBySession };
}
function applyFrame(state, frame) {
  switch (frame.type) {
    case "baseline": {
      const threads = new Map(frame.threads.map((thread) => [thread.sessionId, thread]));
      const liveIds = new Set(frame.items.map((item) => item.id));
      const itemsBySession = /* @__PURE__ */ new Map();
      for (const item of frame.items) {
        const items = itemsBySession.get(item.sessionId);
        if (items === void 0) itemsBySession.set(item.sessionId, [item]);
        else items.push(item);
      }
      for (const [sessionId2, rows] of state.itemsBySession) {
        const held = rows.filter((item) => item.move === "none" && !liveIds.has(item.id));
        if (held.length > 0) itemsBySession.set(sessionId2, [...itemsBySession.get(sessionId2) ?? [], ...held]);
      }
      return { status: "ready", threads, itemsBySession };
    }
    case "item": {
      const { item } = frame;
      return withItems(state, item.sessionId, (items) => {
        const at = items.findIndex((other) => other.id === item.id);
        return at === -1 ? [...items, item] : items.with(at, item);
      });
    }
    case "item-removed":
      if (state.itemsBySession.get(frame.sessionId)?.some((item) => item.id === frame.id) !== true) return state;
      return withItems(state, frame.sessionId, (items) => items.filter((item) => item.id !== frame.id));
    case "thread":
      return { ...state, threads: new Map(state.threads).set(frame.thread.sessionId, frame.thread) };
    case "thread-removed": {
      if (!state.threads.has(frame.sessionId)) return state;
      const threads = new Map(state.threads);
      threads.delete(frame.sessionId);
      return { ...state, threads };
    }
    /* v8 ignore next 2 -- closed union guard */
    default:
      return frame;
  }
}
function listedOpenDecisions(state, sessionId2) {
  return (state.itemsBySession.get(sessionId2) ?? NO_ITEMS).filter((item) => item.kind === "decision" && item.state === "open").sort((a, b) => urgencyRank(a.urgency) - urgencyRank(b.urgency) || a.number - b.number);
}
function liveQuestions(state, sessionId2, archived = false) {
  if (archived) return NO_ITEMS;
  return (state.itemsBySession.get(sessionId2) ?? NO_ITEMS).filter((item) => item.kind === "qa" && item.state === "live");
}
function newAnswerCount(state, sessionId2, archived = false) {
  return liveQuestions(state, sessionId2, archived).filter((item) => item.unseenAnswer === true).length;
}
function createCatalogSource(ctx) {
  const state = (0, import_dsh_client_store.createSnapshotStore)(EMPTY);
  let active;
  const follow2 = () => {
    let disposed = false;
    let stream;
    let cancelDelay;
    const isDisposed = () => disposed;
    const fail = () => {
      state.set({ ...state.getSnapshot(), status: "error" });
    };
    void (async () => {
      let failures = 0;
      while (!isDisposed()) {
        const current = ctx.remote.$stream({
          name: "Decisions catalog",
          open: (signal) => ctx.remote.decisions.follow(signal),
          ended: () => new Error("Decisions catalog stream ended"),
          carrierFailed: fail
        });
        stream = current;
        try {
          for await (const item of current) {
            state.set(applyFrame(state.getSnapshot(), item.value));
            if (item.value.type === "baseline") {
              item.accept();
              failures = 0;
            }
          }
        } catch {
          if (!isDisposed()) fail();
        } finally {
          await current.dispose();
          stream = void 0;
        }
        if (isDisposed()) break;
        const delay = Math.min(REOPEN_BASE_MS * 2 ** failures++, REOPEN_MAX_MS);
        await new Promise((resolve) => {
          const timer = setTimeout(() => {
            cancelDelay = void 0;
            resolve();
          }, delay);
          cancelDelay = () => {
            clearTimeout(timer);
            cancelDelay = void 0;
            resolve();
          };
        });
      }
    })();
    return () => {
      disposed = true;
      cancelDelay?.();
      void stream?.dispose();
    };
  };
  return {
    state,
    start: () => {
      const current = active ??= { stop: follow2(), users: 0 };
      current.users += 1;
      let released = false;
      return () => {
        if (released) return;
        released = true;
        current.users -= 1;
        if (current.users > 0) return;
        active = void 0;
        current.stop();
      };
    }
  };
}

// src/client/archive/state.ts
var EMPTY2 = {
  supported: false,
  status: "idle",
  total: 0,
  items: [],
  loadingMore: false,
  loadError: null,
  errorPage: null,
  restoring: /* @__PURE__ */ new Set(),
  restoreErrors: /* @__PURE__ */ new Map()
};
function hasArchivedItems(state) {
  return state?.supported ? state.total > 0 : void 0;
}

// src/client/shared/archive-failure.ts
var ARCHIVE_DIAGNOSTICS = [
  "gateway/bad-request",
  "gateway/cancelled",
  "gateway/internal",
  "gateway/invocation-unavailable",
  "gateway/input-invalid",
  "gateway/result-invalid",
  "gateway/peer-disposed",
  "gateway/service-unavailable",
  "DECISIONS_ARCHIVE_FAILED",
  "DECISIONS_INVALID_CONTENT"
];
function archiveFailureCode(error) {
  if (typeof error !== "object" || error === null || !("code" in error)) return void 0;
  return typeof error.code === "string" ? error.code : void 0;
}
function archiveFailureMessage(t, code, label, operation) {
  if (code === "session/not-found") return t("archive.sessionMissing");
  if (code === "gateway/bad-request" && operation === "restore") return t("archive.thread");
  if (code === "DECISIONS_ARCHIVED") return t("archive.refused");
  if (operation !== "archive") return t("archive.loadError");
  return code !== void 0 && ARCHIVE_DIAGNOSTICS.includes(code) ? t("archive.failedWithCode", { label, code }) : t("archive.failed", { label });
}

// src/client/data/archive.ts
function keyOf(scope) {
  return `${scope.kind}:${scope.sessionId ?? ""}`;
}
function liveSignature(state, scope) {
  if (scope.sessionId !== void 0) {
    return (state.itemsBySession.get(scope.sessionId) ?? []).map((item) => `${item.id}@${item.updatedAt}:${item.state}:${item.move}`).join("|");
  }
  return [...state.itemsBySession].map(([sessionId2, items]) => `${sessionId2}:${items.map((item) => `${item.id}@${item.updatedAt}:${item.state}:${item.move}`).join("|")}`).join("\n");
}
function createArchiveSource(ctx, catalog) {
  const entries = /* @__PURE__ */ new Map();
  const sources = /* @__PURE__ */ new Map();
  let enabled = false;
  let probing = false;
  let probeQueued = false;
  let connection = 0;
  let stop;
  let lastStatus = catalog.state.getSnapshot().status;
  const entryOf = (scope) => {
    const key = keyOf(scope);
    let entry = entries.get(key);
    if (entry === void 0) {
      entry = {
        scope,
        state: { ...EMPTY2, supported: enabled },
        opened: false,
        watchers: 0,
        countRequest: void 0,
        signature: void 0,
        listeners: /* @__PURE__ */ new Set()
      };
      entries.set(key, entry);
    }
    return entry;
  };
  const publish = (entry, state) => {
    entry.state = state;
    for (const listener of [...entry.listeners]) listener();
  };
  const support = (supported) => {
    enabled = supported;
    for (const entry of entries.values()) {
      if (!supported) {
        entry.countRequest = void 0;
        entry.signature = void 0;
        publish(entry, { ...entry.state, supported, status: "ready", total: 0 });
      } else publish(entry, { ...entry.state, supported });
    }
  };
  const probe = () => {
    if (probing) {
      probeQueued = true;
      return;
    }
    probing = true;
    const currentConnection = connection;
    void Promise.resolve().then(() => ctx.remote.decisions.archivedCount({ kind: "decision" })).then((result2) => {
      if (currentConnection !== connection) return;
      support(result2.ok);
      if (result2.ok) {
        for (const entry of entries.values()) {
          if (entry.watchers > 0) loadCount(entry.scope);
          if (entry.opened) refresh(entry.scope);
        }
      }
    }).catch(() => {
      if (currentConnection === connection) support(false);
    }).finally(() => {
      probing = false;
      if (probeQueued) {
        probeQueued = false;
        probe();
      }
    });
  };
  const loadCount = (scope) => {
    const entry = entryOf(scope);
    if (entry.countRequest !== void 0 || !enabled) return;
    const request = { ...scope };
    const signature = liveSignature(catalog.state.getSnapshot(), scope);
    entry.countRequest = request;
    entry.signature = signature;
    void Promise.resolve().then(() => ctx.remote.decisions.archivedCount(request)).catch((error) => ({ ok: false, error })).then((result2) => {
      if (entry.countRequest !== request) return;
      entry.countRequest = void 0;
      if (result2.ok) publish(entry, { ...entry.state, total: result2.value[scope.kind] });
      else if (archiveFailureCode(result2.error) === "gateway/invocation-unavailable") {
        support(false);
        return;
      } else entry.signature = void 0;
      if (entry.watchers > 0 && signature !== liveSignature(catalog.state.getSnapshot(), scope)) {
        loadCount(scope);
        if (entry.opened) load(scope);
      }
    });
  };
  const load = (scope, cursor) => {
    const entry = entryOf(scope);
    if (!enabled || entry.state.status === "loading" || entry.state.loadingMore) return;
    const first = cursor === void 0;
    const signature = liveSignature(catalog.state.getSnapshot(), scope);
    const limit = Math.max(20, entry.state.items.length);
    publish(entry, {
      ...entry.state,
      status: first ? "loading" : entry.state.status,
      loadingMore: !first,
      loadError: null,
      errorPage: null
    });
    const request = cursor === void 0 ? { ...scope, ...entry.state.items.length === 0 ? {} : { limit } } : { ...scope, cursor };
    void Promise.resolve().then(() => ctx.remote.decisions.archived(request)).then((result2) => {
      if (!result2.ok) {
        if (result2.error.code === "gateway/invocation-unavailable") {
          entry.countRequest = void 0;
          publish(entry, { ...entry.state, status: "ready", total: 0, items: [], loadingMore: false });
          return;
        }
        publish(entry, {
          ...entry.state,
          status: first ? "error" : "ready",
          loadingMore: false,
          loadError: result2.error.code,
          errorPage: first ? "first" : "next"
        });
        if (first && entry.opened && signature !== liveSignature(catalog.state.getSnapshot(), scope)) load(scope);
        return;
      }
      const items = first ? result2.value.items : [
        ...entry.state.items,
        ...result2.value.items.filter((item) => !entry.state.items.some((other) => other.id === item.id))
      ];
      const { nextCursor: _previousCursor, ...current } = entry.state;
      const ready2 = {
        ...current,
        status: "ready",
        total: result2.value.total,
        items,
        ...result2.value.nextCursor === void 0 ? {} : { nextCursor: result2.value.nextCursor },
        loadingMore: false,
        loadError: null,
        errorPage: null
      };
      publish(entry, ready2);
      if (first && entry.opened && signature !== liveSignature(catalog.state.getSnapshot(), scope)) load(scope);
    }).catch((error) => {
      publish(entry, {
        ...entry.state,
        status: first ? "error" : "ready",
        loadingMore: false,
        loadError: archiveFailureCode(error),
        errorPage: first ? "first" : "next"
      });
      if (first && entry.opened && signature !== liveSignature(catalog.state.getSnapshot(), scope)) load(scope);
    });
  };
  const refresh = (scope) => {
    const entry = entryOf(scope);
    if (!enabled || entry.state.status === "loading" || entry.state.loadingMore) return;
    const wanted = entry.state.items.length;
    if (wanted === 0) {
      load(scope);
      return;
    }
    publish(entry, { ...entry.state, status: "loading" });
    void (async () => {
      const items = [];
      let cursor;
      let total = wanted;
      let nextCursor;
      do {
        const request = {
          ...scope,
          limit: Math.min(50, Math.max(20, wanted)),
          ...cursor === void 0 ? {} : { cursor }
        };
        const result2 = await ctx.remote.decisions.archived(request);
        if (!result2.ok) throw new Error(result2.error.code);
        items.push(...result2.value.items);
        total = result2.value.total;
        nextCursor = result2.value.nextCursor;
        cursor = nextCursor;
      } while (nextCursor !== void 0 && items.length < wanted);
      const { nextCursor: _previousCursor, ...current } = entry.state;
      publish(entry, {
        ...current,
        status: "ready",
        total,
        items,
        ...nextCursor === void 0 ? {} : { nextCursor },
        loadingMore: false,
        loadError: null,
        errorPage: null
      });
    })().catch((error) => {
      publish(entry, { ...entry.state, status: "error", loadingMore: false, loadError: archiveFailureCode(error), errorPage: "first" });
    });
  };
  const ensureStarted = () => {
    if (stop !== void 0) return stop;
    probe();
    stop = catalog.state.subscribe(() => {
      const snapshot2 = catalog.state.getSnapshot();
      if (snapshot2.status === "error") {
        if (lastStatus !== "error") {
          connection += 1;
          support(false);
        }
        lastStatus = snapshot2.status;
        return;
      }
      if (snapshot2.status === "ready" && lastStatus === "error") probe();
      lastStatus = snapshot2.status;
      if (!enabled) return;
      for (const entry of entries.values()) {
        if (entry.watchers === 0 || entry.signature === liveSignature(snapshot2, entry.scope)) continue;
        loadCount(entry.scope);
        if (entry.opened) refresh(entry.scope);
      }
    });
    return stop;
  };
  const source = {
    get supported() {
      return enabled;
    },
    of(scope) {
      const key = keyOf(scope);
      let source2 = sources.get(key);
      if (source2 === void 0) {
        source2 = {
          getSnapshot: () => entryOf(scope).state,
          subscribe: (listener) => {
            const entry = entryOf(scope);
            entry.listeners.add(listener);
            entry.watchers += 1;
            ensureStarted();
            if (entry.watchers === 1 && entry.signature !== liveSignature(catalog.state.getSnapshot(), scope)) {
              loadCount(scope);
            }
            return () => {
              entry.listeners.delete(listener);
              entry.watchers = Math.max(0, entry.watchers - 1);
            };
          }
        };
        sources.set(key, source2);
      }
      return source2;
    },
    open(scope) {
      ensureStarted();
      entryOf(scope).opened = true;
      if (!enabled) return;
      loadCount(scope);
      load(scope);
    },
    close(scope) {
      entryOf(scope).opened = false;
    },
    more(scope) {
      if (!enabled) return;
      const cursor = entryOf(scope).state.nextCursor;
      if (cursor !== void 0) load(scope, cursor);
    },
    async restore(scope, itemId2) {
      if (!enabled) return false;
      const entry = entryOf(scope);
      if (entry.state.restoring.has(itemId2)) return false;
      const restoring = new Set(entry.state.restoring).add(itemId2);
      const restoreErrors = new Map(entry.state.restoreErrors);
      restoreErrors.delete(itemId2);
      publish(entry, { ...entry.state, restoring, restoreErrors });
      let message;
      try {
        const answerOnly = entry.state.items.find((item) => item.id === itemId2)?.answerOnly;
        const result2 = await ctx.remote.decisions.restore({ itemId: itemId2, ...answerOnly ? { answerOnly } : {} });
        if (!result2.ok) message = result2.error.code ?? "gateway/internal";
      } catch (error) {
        message = archiveFailureCode(error) ?? "gateway/internal";
      }
      const pending = new Set(entry.state.restoring);
      pending.delete(itemId2);
      const errors = new Map(entry.state.restoreErrors);
      if (message === void 0) errors.delete(itemId2);
      else errors.set(itemId2, message);
      publish(entry, {
        ...entry.state,
        items: message === void 0 ? entry.state.items.filter((item) => item.id !== itemId2) : entry.state.items,
        restoring: pending,
        restoreErrors: errors
      });
      if (message === void 0) loadCount(scope);
      return message === void 0;
    },
    start() {
      return ensureStarted();
    }
  };
  return source;
}

// src/client/data/threads.ts
var EMPTY3 = { status: "loading", view: void 0 };
var MAX_CACHED_THREADS = 32;
function signatureOf(catalog, sessionId2) {
  const enabled = catalog.threads.get(sessionId2)?.enabled === true;
  const items = (catalog.itemsBySession.get(sessionId2) ?? []).map((item) => `${item.id}@${item.updatedAt}:${item.state}:${item.move}`);
  return [String(enabled), ...items].join("\n");
}
function mergeBodies(live, previous, archived) {
  const records = new Map(live.map((item) => [item.id, item]));
  for (const item of archived) if (item != null) records.set(item.id, item);
  const oldIds = new Set(previous.map((item) => item.id));
  return [
    ...previous.flatMap((item) => {
      const current = records.get(item.id);
      return current === void 0 ? [] : [current];
    }),
    ...live.filter((item) => !oldIds.has(item.id))
  ];
}
function createThreadBodies(ctx, catalog, actions) {
  const entries = /* @__PURE__ */ new Map();
  const publish = (entry, state) => {
    entry.state = state;
    for (const listener of [...entry.listeners]) listener();
  };
  const fetch = (sessionId2, entry) => {
    const fetchNumber = ++entry.fetches;
    const snapshot2 = catalog.state.getSnapshot();
    entry.fetched = signatureOf(snapshot2, sessionId2);
    const previous = entry.state.view?.items ?? [];
    const reading = (snapshot2.itemsBySession.get(sessionId2) ?? []).filter((item) => item.kind !== "log");
    const prefetchedIds = reading.filter((item) => item.state === "dropped" || item.kind === "decision" && item.move === "none").map((item) => item.id);
    const prefetchedSet = new Set(prefetchedIds);
    if (entry.state.status !== "loading") publish(entry, { status: "loading", view: entry.state.view });
    const readItem = (id) => {
      if (actions?.archiveSupported !== true) return ctx.remote.decisions.item(id);
      return ctx.remote.decisions.item({ id, withArchive: true }).then((result2) => {
        if (result2?.ok === true || result2?.error?.code !== "gateway/bad-request") return result2;
        return ctx.remote.decisions.item(id);
      });
    };
    void Promise.all([
      ctx.remote.decisions.thread(sessionId2),
      ...prefetchedIds.map(readItem)
    ]).then(async ([result2, ...prefetched]) => {
      if (entries.get(sessionId2) !== entry || entry.fetches !== fetchNumber) return;
      if (!result2.ok) {
        publish(entry, { status: "error", view: entry.state.view });
        return;
      }
      const liveIds = new Set(result2.value.items.map((item) => item.id));
      const extraIds = reading.map((item) => item.id).filter((id) => !liveIds.has(id) && !prefetchedSet.has(id));
      const extra = extraIds.length === 0 ? [] : await Promise.all(extraIds.map(readItem));
      if (entries.get(sessionId2) !== entry || entry.fetches !== fetchNumber) return;
      const fetchedIds = [...prefetchedIds, ...extraIds];
      const archived = [...prefetched, ...extra];
      const failed = archived.some((item) => item?.ok !== true);
      const records = archived.map((item, index) => item?.ok === true ? item.value : previous.find((record) => record.id === fetchedIds[index]) ?? null);
      const merged = mergeBodies(result2.value.items, previous, records);
      if (actions?.readAloud !== void 0) stopRemovedItemAudio(sessionId2, previous, merged, actions.readAloud);
      publish(entry, {
        status: failed ? "error" : "ready",
        view: { ...result2.value, items: merged }
      });
    }).catch(() => {
      if (entries.get(sessionId2) !== entry || entry.fetches !== fetchNumber) return;
      publish(entry, { status: "error", view: entry.state.view });
    });
  };
  const follow2 = (sessionId2, entry) => {
    entry.unfollow = catalog.state.subscribe(() => {
      const snapshot2 = catalog.state.getSnapshot();
      if (signatureOf(snapshot2, sessionId2) !== entry.fetched || snapshot2.status === "ready" && entry.state.status === "error") {
        fetch(sessionId2, entry);
      }
    });
  };
  const touch = (sessionId2, entry) => {
    entries.delete(sessionId2);
    entries.set(sessionId2, entry);
  };
  const evict = () => {
    if (entries.size <= MAX_CACHED_THREADS) return;
    for (const [id, candidate] of entries) {
      if (entries.size <= MAX_CACHED_THREADS) break;
      if (candidate.listeners.size === 0) entries.delete(id);
    }
  };
  const open2 = (sessionId2) => {
    const existing = entries.get(sessionId2);
    if (existing !== void 0) {
      touch(sessionId2, existing);
      if (existing.unfollow === void 0) {
        follow2(sessionId2, existing);
        if (signatureOf(catalog.state.getSnapshot(), sessionId2) !== existing.fetched) fetch(sessionId2, existing);
      }
      return existing;
    }
    const entry = { state: EMPTY3, fetched: "", fetches: 0, listeners: /* @__PURE__ */ new Set(), unfollow: void 0 };
    entries.set(sessionId2, entry);
    follow2(sessionId2, entry);
    fetch(sessionId2, entry);
    return entry;
  };
  const sources = /* @__PURE__ */ new Map();
  return {
    of(sessionId2) {
      let source = sources.get(sessionId2);
      if (source === void 0) {
        source = {
          getSnapshot: () => entries.get(sessionId2)?.state ?? EMPTY3,
          subscribe: (listener) => {
            const entry = open2(sessionId2);
            entry.listeners.add(listener);
            return () => {
              entry.listeners.delete(listener);
              if (entry.listeners.size > 0 || entries.get(sessionId2) !== entry) return;
              entry.unfollow?.();
              entry.unfollow = void 0;
              if (entry.state.status === "ready" && entry.state.view !== void 0) {
                touch(sessionId2, entry);
                evict();
              } else {
                entries.delete(sessionId2);
              }
            };
          }
        };
        sources.set(sessionId2, source);
      }
      return source;
    },
    refresh(sessionId2) {
      const entry = entries.get(sessionId2);
      if (entry !== void 0 && entry.listeners.size > 0) fetch(sessionId2, entry);
    }
  };
}

// src/client/contract.ts
var VIEW_ORDER = { decisions: 4, qa: 6, "on-the-go": 8 };

// src/client/page/report-state.ts
var import_dsh_client_store2 = require("@deepseek-ai/dsh-client-store");
function createReportPreferenceStore() {
  const state = (0, import_dsh_client_store2.createSnapshotStore)({});
  return {
    state,
    set(sessionId2, included) {
      state.set({ ...state.getSnapshot(), [sessionId2]: included });
    }
  };
}

// dsh:/packages/util/workspace-path/src/file-address.ts
var FILE_ADDRESS_PREFIX = "dsh-resource://file/";
function encodeSegment(segment) {
  return encodeURIComponent(segment).replace(/%3A/gi, ":");
}
function encodePath(path) {
  return path.split("/").map(encodeSegment).join("/");
}
function sessionFileAddress(sessionId2, path) {
  const normalized = path.replace(/\\/g, "/").replace(/^(?:\.\/)+/, "");
  return `${FILE_ADDRESS_PREFIX}session/${encodeSegment(sessionId2)}/${encodePath(normalized)}`;
}

// dsh:/packages/util/workspace-path/src/index.ts
function isWindowsStylePath(value) {
  return /^[A-Za-z]:[/\\]/.test(value) || value.startsWith("\\\\");
}
function isAbsoluteWorkspacePath(path) {
  return path.startsWith("/") || isWindowsStylePath(path);
}
function resolveWorkspacePath(cwd, path) {
  if (isAbsoluteWorkspacePath(path)) return path;
  if (cwd === void 0 || cwd === "") return path;
  const separator = isWindowsStylePath(cwd) && cwd.includes("\\") ? "\\" : "/";
  const base = cwd.replace(/[/\\]+$/, "");
  const relative = path.replace(/^(?:\.?[/\\])+/, "");
  return `${base}${separator}${relative}`;
}
function fileAddressFor(sessionId2, cwd, path) {
  return sessionFileAddress(sessionId2, resolveWorkspacePath(cwd, path));
}
function fileMediaUrl(base, path) {
  if (!/^https?:/u.test(base) && !base.startsWith("dsh-app://app/") || !isAbsoluteWorkspacePath(path) || /^[/\\]{2}/u.test(path) || /[\u0000-\u001f\u007f]/u.test(path)) return void 0;
  return new URL(`api/file?path=${encodeURIComponent(path)}`, base).href;
}

// src/client/shared/openFile.ts
function createOpenFile(ctx) {
  return (sessionId2) => (path, options) => {
    const cwd = ctx.sessions.list.getSnapshot().byId[sessionId2]?.cwd;
    const current = ctx.sessions.binding(sessionId2)?.session.projections.faceOf("workingDirectory").getSnapshot();
    const url = fileAddressFor(sessionId2, cwd, resolveWorkspacePath(current ?? void 0, path));
    if (options?.line === void 0) ctx.sidebarRight.openResource(url);
    else ctx.sidebarRight.openResource(url, { params: { line: options.line } });
  };
}

// src/client/decisions/DecisionsView.tsx
var import_react15 = require("react");

// src/host/markdown.ts
var FENCE = /^\s*(?:```|~~~)/u;
var HEADING = /^ {0,3}#{1,6}[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/u;
var BLOCK_LINE = /^[ \t]*(?:`{3,}[^`\r\n]*$|~{3,}|>|[-*+][ \t]+|\d{1,9}[.)][ \t]+|\$\$[ \t]*$|(?:-[ \t]*){3,}$|(?:_[ \t]*){3,}$|(?:\*[ \t]*){3,}$)/u;
var TABLE_DELIMITER = /^[ \t]*\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/u;
var SETEXT_UNDERLINE = /^[ \t]*(?:=+|-+)[ \t]*$/u;
function startsWithBlock(content) {
  const trimmed = content.replace(/^(?:[ \t]*\r?\n)+/u, "");
  if (trimmed === "") return false;
  const lines = trimmed.split(/\r?\n/u, 2);
  const first = lines[0];
  if (BLOCK_LINE.test(first)) return true;
  const second = lines[1];
  if (second === void 0) return false;
  if (first.includes("|") && TABLE_DELIMITER.test(second)) return true;
  return SETEXT_UNDERLINE.test(second);
}
function labelledMarkdown(label, content) {
  if (!startsWithBlock(content)) return `${label} ${content}`;
  return `${label}

${content.replace(/^(?:[ \t]*\r?\n)+/u, "")}`;
}
function withoutHeadings(text) {
  const lines = [];
  let fenced = false;
  for (const line of text.split("\n")) {
    const fence = FENCE.test(line);
    if (fence) fenced = !fenced;
    const heading = fence || fenced ? null : HEADING.exec(line);
    if (heading === null) {
      lines.push(line);
      continue;
    }
    const words = heading[1].replace(/^\*\*(.*)\*\*$/u, "$1");
    lines.push(words === "" ? "" : `**${words}**`);
  }
  return lines.join("\n");
}
var SPECIAL = /[\\`*_~$[\]<>&|]/gu;
var LINE_START = /^(?:#{1,6}(?=\s|$)|[-+=]|\d+(?=[.)]))/u;
function verbatim(text) {
  const lines = text.trim().split(/\r\n?|\n/u).map((line) => {
    const escaped = line.trim().replace(SPECIAL, "\\$&");
    const start = LINE_START.exec(escaped);
    if (start === null) return escaped;
    const marker = start[0];
    return /^\d/u.test(marker) ? `${marker}\\${escaped.slice(marker.length)}` : `\\${escaped}`;
  });
  return lines.map((line, index) => line !== "" && (lines[index + 1] ?? "") !== "" ? `${line}\\` : line).join("\n");
}
function bullet(lead, text) {
  const body = withoutHeadings(text);
  if (lead !== "" && startsWithBlock(body)) {
    const trimmed = body.replace(/^(?:[ \t]*\r?\n)+/u, "");
    return `- ${lead.trimEnd()}

  ${trimmed.replace(/\n(?=[^\n])/gu, "\n  ")}`;
  }
  return `- ${lead}${body.replace(/\n(?=[^\n])/gu, "\n  ")}`;
}
function draftReplies(item) {
  const drafts = /* @__PURE__ */ new Map();
  for (const option of item.options) {
    if (option.draftReply === void 0) continue;
    drafts.set(option.draftReply, [...drafts.get(option.draftReply) ?? [], option.letter]);
  }
  return [...drafts].map(([text, letters]) => ({ letters, text }));
}
function draftLead(letters, text) {
  if (/^(?:for\s+)?\([A-Z]\)/iu.test(text)) return "";
  const named = letters.map((letter2) => `(${letter2})`);
  return named.length === 1 ? `${named[0]} ` : `${named.slice(0, -1).join(", ")} and ${named.at(-1)}: `;
}
function entryMarkdown(entry, label, words, origin3 = entry.origin) {
  const time = origin3 === void 0 ? words.time(entry.askedAt) : `${words.time(entry.askedAt)}; ${words.origin(origin3)}`;
  const answer2 = entry.answer === void 0 ? entry.dispatchedTo === void 0 ? words.pending : words.dispatched(entry.dispatchedTo) : withoutHeadings(entry.answer);
  const questionLabel = `**${words.question(label, time)}**`;
  return {
    index: entry.index,
    question: entry.askedIn === "import" ? labelledMarkdown(questionLabel, withoutHeadings(entry.question)) : `${questionLabel} ${verbatim(entry.question)}`,
    answer: entry.answer === void 0 ? `**${words.answer}** ${answer2}` : labelledMarkdown(`**${words.answer}**`, answer2)
  };
}
function decisionMarkdown(item, label, words) {
  const replies = draftReplies(item);
  const leads = replies.map((draft) => draftLead(draft.letters, draft.text));
  let drafts;
  if (replies.length === 1) {
    const lead = leads[0];
    const prefix = lead === "" ? `**${words.draftReply}**` : `**${words.draftReply}** ${lead.trimEnd()}`;
    drafts = labelledMarkdown(prefix, withoutHeadings(replies[0].text));
  }
  if (replies.length > 1) drafts = [`**${words.draftReply}**`, ...replies.map((draft, index) => bullet(leads[index], draft.text))].join("\n");
  let comment;
  if (item.comment !== void 0) {
    const source = `${verbatim(item.comment.author)}, ${verbatim(words.commentDate(item.comment.date))}`;
    const url = words.commentUrl(item.comment.url);
    const shown = url === void 0 ? `${source} (${verbatim(item.comment.url)})` : `[${source}](<${url.replaceAll("<", "%3C").replaceAll(">", "%3E")}>)`;
    comment = labelledMarkdown(`**${words.comment}** ${shown}:`, withoutHeadings(item.comment.text));
  }
  return {
    heading: `## ${label}. ${item.title}`,
    comment,
    context: labelledMarkdown(`**${words.context}**`, withoutHeadings(item.context)),
    options: [`**${words.options}**`, ...item.options.map((option) => bullet(`(${option.letter}) `, option.text))].join("\n"),
    drafts,
    followUpsLabel: `**${words.followUps}**`,
    followUps: item.followUps.filter((entry) => entry.dropped === void 0 && entry.archivedAt === void 0).map((entry) => entryMarkdown(entry, void 0, words)),
    recommendation: labelledMarkdown(`**${words.recommendation}** (${item.recommendation.option}):`, withoutHeadings(item.recommendation.reason))
  };
}
function joined(pieces) {
  return pieces.filter((piece) => piece !== void 0).join("\n\n");
}
function decisionText(markdown) {
  return joined([
    markdown.heading,
    markdown.comment,
    markdown.context,
    markdown.options,
    markdown.drafts,
    ...markdown.followUps.length === 0 ? [] : [markdown.followUpsLabel],
    ...markdown.followUps.flatMap((entry) => [entry.question, entry.answer]),
    markdown.recommendation
  ]);
}
function questionVisible(entry) {
  return entry.dropped === void 0 && (entry.index === 0 || entry.archivedAt === void 0);
}
function familyMarkdown(item, label, words) {
  const hasLiveFollowUp = item.entries.some((entry) => entry.index > 0 && questionVisible(entry));
  return item.entries.filter((entry) => questionVisible(entry) || entry.index === 0 && hasLiveFollowUp).map((entry) => ({
    ...entryMarkdown(entry, entry.index === 0 ? label : `${label}.${entry.index}`, words, entry.origin ?? (entry.index === 0 ? item.links.origin : void 0)),
    ...entry.archivedAt === void 0 && entry.dropped === void 0 ? {} : { answerHidden: true }
  }));
}

// src/client/shared/dictation.tsx
var import_react2 = require("react");
var import_client2 = require("@deepseek-ai/dsh-client-ui-primitives/client");

// src/client/on-the-go/recorder.ts
var WAVE_BAR_COUNT = 8;
var IDLE_WAVE_BARS = [0.22, 0.3, 0.24, 0.34, 0.26, 0.32, 0.24, 0.22];
var PREFERRED_MIMES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/mp4",
  "audio/ogg;codecs=opus"
];
function pickMimeType() {
  if (typeof MediaRecorder === "undefined" || typeof MediaRecorder.isTypeSupported !== "function") return void 0;
  return PREFERRED_MIMES.find((mime) => MediaRecorder.isTypeSupported(mime));
}
function bytesToBase64(bytes) {
  let binary = "";
  const chunk = 32768;
  for (let offset3 = 0; offset3 < bytes.length; offset3 += chunk) {
    binary += String.fromCharCode(...bytes.subarray(offset3, offset3 + chunk));
  }
  return btoa(binary);
}
function stopTracks(stream) {
  for (const track of stream.getTracks()) track.stop();
}
function createAudioMeter(stream) {
  if (typeof AudioContext !== "function") return void 0;
  try {
    const audioCtx = new AudioContext();
    const source = audioCtx.createMediaStreamSource(stream);
    const analyser = audioCtx.createAnalyser();
    analyser.fftSize = 64;
    analyser.smoothingTimeConstant = 0.65;
    source.connect(analyser);
    const samples = new Uint8Array(analyser.fftSize);
    const bucketSize = Math.max(1, Math.floor(samples.length / WAVE_BAR_COUNT));
    return {
      readLevels() {
        analyser.getByteTimeDomainData(samples);
        const bars = [];
        for (let bar = 0; bar < WAVE_BAR_COUNT; bar += 1) {
          let peak = 0;
          const start = bar * bucketSize;
          for (let offset3 = 0; offset3 < bucketSize; offset3 += 1) {
            const deviation = Math.abs(samples[start + offset3] - 128) / 128;
            if (deviation > peak) peak = deviation;
          }
          bars.push(Math.max(0.18, Math.min(1, peak * 3.2)));
        }
        return bars;
      },
      close() {
        void audioCtx.close();
      }
    };
  } catch (error) {
    void error;
    return void 0;
  }
}
async function startBrowserRecorder() {
  if (typeof navigator === "undefined" || navigator.mediaDevices?.getUserMedia === void 0 || typeof MediaRecorder === "undefined") {
    throw new Error("Microphone recording is not supported in this browser.");
  }
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const preferred = pickMimeType();
  let recorder;
  try {
    recorder = preferred === void 0 ? new MediaRecorder(stream) : new MediaRecorder(stream, { mimeType: preferred });
  } catch (error) {
    stopTracks(stream);
    throw error;
  }
  const chunks = [];
  let settled = false;
  const meter = createAudioMeter(stream);
  const release = () => {
    meter?.close();
    stopTracks(stream);
  };
  recorder.addEventListener("dataavailable", (event) => {
    if (event.data.size > 0) chunks.push(event.data);
  });
  recorder.start();
  return {
    ...meter === void 0 ? {} : { readLevels: meter.readLevels },
    stop: () => new Promise((resolve, reject) => {
      if (settled) {
        reject(new Error("Recorder already stopped."));
        return;
      }
      settled = true;
      recorder.addEventListener("stop", () => {
        release();
        const mimeType = recorder.mimeType || preferred || "audio/webm";
        const blob = new Blob(chunks, { type: mimeType });
        void blob.arrayBuffer().then(
          (buffer) => {
            resolve({ audioBase64: bytesToBase64(new Uint8Array(buffer)), mimeType });
          },
          reject
        );
      }, { once: true });
      recorder.addEventListener("error", () => {
        release();
        reject(new Error("Audio recording failed."));
      }, { once: true });
      recorder.stop();
    }),
    cancel() {
      if (settled) return;
      settled = true;
      if (recorder.state !== "inactive") recorder.stop();
      release();
    }
  };
}

// src/client/shared/read-aloud.tsx
var import_react = require("react");
var import_client = require("@deepseek-ai/dsh-client-ui-primitives/client");

// src/client/shared/ReadAloudButton.module.css
var ReadAloudButton_default = {
  control: "ReadAloudButton_control",
  active: "ReadAloudButton_active",
  paused: "ReadAloudButton_paused",
  loading: "ReadAloudButton_loading",
  "read-aloud-pulse": "ReadAloudButton_read-aloud-pulse",
  failed: "ReadAloudButton_failed",
  spinner: "ReadAloudButton_spinner",
  spin: "ReadAloudButton_spin"
};

// src/client/shared/read-aloud.tsx
var import_jsx_runtime = require("react/jsx-runtime");
var ReadAloudContext = (0, import_react.createContext)(void 0);
function PlayOutlineIcon() {
  return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("svg", { xmlns: "http://www.w3.org/2000/svg", viewBox: "0 0 16 16", fill: "none", strokeWidth: "1.35", "aria-hidden": "true", children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
    "path",
    {
      vectorEffect: "non-scaling-stroke",
      d: "M4.4 3.15C4.4 2.58 5.02 2.23 5.52 2.52L13.05 7.36C13.52 7.66 13.52 8.34 13.05 8.64L5.52 13.48C5.02 13.77 4.4 13.42 4.4 12.85V3.15Z",
      stroke: "currentColor",
      strokeLinejoin: "round"
    }
  ) });
}
function PauseOutlineIcon() {
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("svg", { xmlns: "http://www.w3.org/2000/svg", viewBox: "0 0 16 16", fill: "none", strokeWidth: "1.35", "aria-hidden": "true", children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("rect", { vectorEffect: "non-scaling-stroke", x: "3.5", y: "2.25", width: "2.9", height: "11.5", rx: "1.1", stroke: "currentColor" }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("rect", { vectorEffect: "non-scaling-stroke", x: "9.6", y: "2.25", width: "2.9", height: "11.5", rx: "1.1", stroke: "currentColor" })
  ] });
}
function ReadAloudProvider(props) {
  const { support, t } = props;
  const value = (0, import_react.useMemo)(() => support === void 0 ? void 0 : { support, t }, [support, t]);
  return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ReadAloudContext.Provider, { value, children: props.children });
}
function useReadAloudSupport() {
  return (0, import_react.useContext)(ReadAloudContext)?.support;
}
function ActiveReadAloudButton({ client, t, sessionId: sessionId2, itemId: itemId2, entryIndex, label }) {
  const partKey = decisionReadAloudKey(itemId2, entryIndex);
  const fullKey = client.sourceKey(READ_ALOUD_SOURCE, partKey);
  const store = client.state(sessionId2);
  const view = (0, import_react.useSyncExternalStore)(store.subscribe, store.getSnapshot);
  const status = view.activeMessageId === fullKey ? view.status : "idle";
  const text = status === "loading" ? t("readAloud.loading", { label }) : status === "playing" ? t("readAloud.pause", { label }) : status === "paused" ? t("readAloud.resume", { label }) : status === "error" ? t("readAloud.failed", { label }) : t("readAloud.play", { label });
  const variant = status === "playing" ? ReadAloudButton_default.active : status === "paused" ? ReadAloudButton_default.paused : status === "loading" ? ReadAloudButton_default.loading : status === "error" ? ReadAloudButton_default.failed : void 0;
  const className = variant === void 0 ? ReadAloudButton_default.control : `${ReadAloudButton_default.control} ${variant}`;
  return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
    "button",
    {
      type: "button",
      className,
      "data-read-aloud-control": entryIndex === void 0 ? itemId2 : void 0,
      "data-read-aloud-entry-control": entryIndex === void 0 ? void 0 : `${itemId2}:${entryIndex}`,
      "data-read-aloud-state": status,
      title: text,
      "aria-label": text,
      "aria-pressed": status === "playing",
      onClick: (event) => {
        event.preventDefault();
        event.stopPropagation();
        client.toggleSource(sessionId2, READ_ALOUD_SOURCE, partKey);
      },
      children: status === "loading" ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_client.IconLoadingOutlineRegular, { className: ReadAloudButton_default.spinner }) : status === "playing" ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(PauseOutlineIcon, {}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(PlayOutlineIcon, {})
    }
  );
}
function ReadAloudButton(props) {
  const context = (0, import_react.useContext)(ReadAloudContext);
  if (context === void 0) return null;
  return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(SubscribedReadAloudButton, { ...props, support: context.support, t: context.t });
}
function SubscribedReadAloudButton(props) {
  const client = (0, import_react.useSyncExternalStore)(props.support.client.subscribe, props.support.client.getSnapshot);
  if (client === void 0) return null;
  return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ActiveReadAloudButton, { ...props, client });
}

// src/client/shared/dictation.module.css
var dictation_default = {
  micButton: "dictation_micButton",
  dismiss: "dictation_dismiss",
  spinner: "dictation_spinner",
  "dictate-spin": "dictation_dictate-spin",
  error: "dictation_error"
};

// src/client/shared/dictation.tsx
var import_jsx_runtime2 = require("react/jsx-runtime");
function MicLevelIcon({ size, level = 0 }) {
  const clipId = (0, import_react2.useId)();
  const fillHeight = Math.max(0, Math.min(1, level)) * 9;
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(
    "svg",
    {
      xmlns: "http://www.w3.org/2000/svg",
      viewBox: "0 0 16 16",
      width: size,
      height: size,
      fill: "none",
      stroke: "currentColor",
      strokeWidth: "1",
      "aria-hidden": "true",
      children: [
        fillHeight > 0 && /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)(import_jsx_runtime2.Fragment, { children: [
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("defs", { children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("clipPath", { id: clipId, children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("rect", { x: "5", y: "1.5", width: "6", height: "9", rx: "3" }) }) }),
          /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
            "rect",
            {
              x: "5",
              y: 10.5 - fillHeight,
              width: "6",
              height: fillHeight,
              fill: "currentColor",
              stroke: "none",
              clipPath: `url(#${clipId})`,
              "data-mic-fill": ""
            }
          )
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("rect", { x: "5", y: "1.5", width: "6", height: "9", rx: "3", vectorEffect: "non-scaling-stroke" }),
        /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
          "path",
          {
            d: "M2.35 8.675C3.075 11.3 5.2 13.125 8 13.125C10.8 13.125 12.925 11.3 13.65 8.675M8 13.125V15",
            vectorEffect: "non-scaling-stroke"
          }
        )
      ]
    }
  );
}
function mergeTranscript(current, selection, spoken) {
  const start = Math.max(0, Math.min(selection.start, current.length));
  const end = Math.max(start, Math.min(selection.end, current.length));
  const before = current.slice(0, start);
  const after = current.slice(end);
  const lead = /[A-Za-z0-9]$/u.test(before) && /^[A-Za-z0-9]/u.test(spoken) ? " " : "";
  const trail = /[A-Za-z0-9]$/u.test(spoken) && /^[A-Za-z0-9]/u.test(after) ? " " : "";
  return {
    text: `${before}${lead}${spoken}${trail}${after}`,
    caret: before.length + lead.length + spoken.length
  };
}
function useDictationSession(options) {
  const { transcribe, t, resetKey } = options;
  const startFn = options.startRecorder ?? startBrowserRecorder;
  const [phase, setPhase] = (0, import_react2.useState)("idle");
  const [level, setLevel] = (0, import_react2.useState)(0);
  const [error, setError] = (0, import_react2.useState)(null);
  const recorderRef = (0, import_react2.useRef)(null);
  const phaseRef = (0, import_react2.useRef)("idle");
  const runRef = (0, import_react2.useRef)(0);
  const onTranscriptRef = (0, import_react2.useRef)(options.onTranscript);
  const onStartRef = (0, import_react2.useRef)(options.onStart);
  const onResetRef = (0, import_react2.useRef)(options.onReset);
  onTranscriptRef.current = options.onTranscript;
  onStartRef.current = options.onStart;
  onResetRef.current = options.onReset;
  phaseRef.current = phase;
  const cancel = (0, import_react2.useCallback)(() => {
    runRef.current += 1;
    recorderRef.current?.cancel();
    recorderRef.current = null;
    phaseRef.current = "idle";
    setLevel(0);
    setError(null);
    setPhase("idle");
    onResetRef.current?.();
  }, []);
  const dismissError = (0, import_react2.useCallback)(() => {
    phaseRef.current = "idle";
    setError(null);
    setPhase("idle");
    onResetRef.current?.();
  }, []);
  (0, import_react2.useEffect)(() => {
    const onKeyDown = (event) => {
      if (event.key !== "Escape") return;
      if (phaseRef.current === "idle" || phaseRef.current === "error") return;
      event.preventDefault();
      cancel();
    };
    const onVisibility = () => {
      if (document.hidden && (phaseRef.current === "requesting" || phaseRef.current === "recording")) cancel();
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("visibilitychange", onVisibility);
      runRef.current += 1;
      recorderRef.current?.cancel();
      recorderRef.current = null;
    };
  }, [cancel]);
  (0, import_react2.useEffect)(() => {
    if (phase !== "recording") return;
    const read = recorderRef.current?.readLevels;
    if (read === void 0) return;
    const timer = window.setInterval(() => {
      const levels = read();
      if (levels.length > 0) setLevel(Math.max(...levels));
    }, 60);
    return () => {
      window.clearInterval(timer);
    };
  }, [phase]);
  const previousResetKey = (0, import_react2.useRef)(resetKey);
  (0, import_react2.useEffect)(() => {
    if (previousResetKey.current === resetKey) return;
    previousResetKey.current = resetKey;
    cancel();
  }, [resetKey, cancel]);
  const start = (0, import_react2.useCallback)(() => {
    if (transcribe === void 0 || t === void 0) return;
    if (phaseRef.current === "requesting" || phaseRef.current === "recording" || phaseRef.current === "transcribing") return;
    const run = ++runRef.current;
    phaseRef.current = "requesting";
    onStartRef.current?.();
    setLevel(0);
    setError(null);
    setPhase("requesting");
    void startFn().then(
      (handle) => {
        if (run !== runRef.current) {
          handle.cancel();
          return;
        }
        recorderRef.current = handle;
        phaseRef.current = "recording";
        setPhase("recording");
      },
      () => {
        if (run !== runRef.current) return;
        phaseRef.current = "error";
        setError(t("dictate.noMic"));
        setPhase("error");
      }
    );
  }, [startFn, transcribe, t]);
  const stop = (0, import_react2.useCallback)(() => {
    const active = recorderRef.current;
    if (active === null || phaseRef.current !== "recording" || transcribe === void 0 || t === void 0) return;
    recorderRef.current = null;
    const run = runRef.current;
    phaseRef.current = "transcribing";
    setLevel(0);
    setPhase("transcribing");
    setError(null);
    void active.stop().then(
      async (clip) => {
        if (run !== runRef.current) return;
        const result2 = await transcribe({ audioBase64: clip.audioBase64, mimeType: clip.mimeType });
        if (run !== runRef.current) return;
        if (!result2.ok) {
          phaseRef.current = "error";
          setError(t("dictate.failed"));
          setPhase("error");
          return;
        }
        const spoken = result2.value.text.trim();
        if (spoken === "") {
          phaseRef.current = "error";
          setError(t("dictate.emptySpeech"));
          setPhase("error");
          return;
        }
        const rejection = onTranscriptRef.current(spoken);
        if (rejection !== null) {
          phaseRef.current = "error";
          setError(rejection);
          setPhase("error");
          return;
        }
        phaseRef.current = "idle";
        setError(null);
        setPhase("idle");
      },
      () => {
        if (run !== runRef.current) return;
        phaseRef.current = "error";
        setError(t("dictate.failed"));
        setPhase("error");
      }
    );
  }, [transcribe, t]);
  return { phase, level, error, start, stop, cancel, dismissError };
}
var DictationContext = (0, import_react2.createContext)(void 0);
function DictationProvider(props) {
  const { transcribe, t, startRecorder } = props;
  const value = (0, import_react2.useMemo)(
    () => transcribe === void 0 ? void 0 : { transcribe, t, startRecorder },
    [transcribe, t, startRecorder]
  );
  return /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(DictationContext.Provider, { value, children: props.children });
}
var ABSENT_INLINE = { blocking: false, button: null, notice: null };
function useInlineDictation(options) {
  const { area, value, onChange, disabled } = options;
  const context = (0, import_react2.useContext)(DictationContext);
  const readAloud = useReadAloudSupport();
  const valueRef = (0, import_react2.useRef)(value);
  const onChangeRef = (0, import_react2.useRef)(onChange);
  valueRef.current = value;
  onChangeRef.current = onChange;
  const captureRef = (0, import_react2.useRef)(null);
  const rafRef = (0, import_react2.useRef)(null);
  (0, import_react2.useEffect)(() => () => {
    if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
  }, []);
  const session = useDictationSession({
    transcribe: context?.transcribe,
    t: context?.t,
    startRecorder: context?.startRecorder,
    onStart: () => {
      readAloud?.pauseAll?.();
      const node = area.current;
      const end = valueRef.current.length;
      const selection = node !== null && document.activeElement === node ? { start: node.selectionStart, end: node.selectionEnd } : { start: end, end };
      captureRef.current = { value: valueRef.current, selection };
    },
    onTranscript: (spoken) => {
      const current = valueRef.current;
      const captured = captureRef.current;
      const node = area.current;
      const selection = captured !== null && captured.value === current ? captured.selection : node !== null && document.activeElement === node ? { start: node.selectionStart, end: node.selectionEnd } : { start: current.length, end: current.length };
      const merged = mergeTranscript(current, selection, spoken);
      onChangeRef.current(merged.text);
      rafRef.current = window.requestAnimationFrame(() => {
        rafRef.current = null;
        const target = area.current;
        if (target === null) return;
        target.focus();
        target.setSelectionRange(merged.caret, merged.caret);
      });
      return null;
    }
  });
  if (context === void 0) return ABSENT_INLINE;
  const { t } = context;
  const busy = session.phase === "requesting" || session.phase === "transcribing";
  const recording = session.phase === "recording";
  const blocking = busy || recording;
  const label = recording ? t("dictate.stop") : busy ? t("dictate.cancel") : t("dictate.start");
  const onClick = recording ? session.stop : busy ? session.cancel : session.start;
  const button = /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(
    "button",
    {
      type: "button",
      className: dictation_default.micButton,
      "aria-label": label,
      "aria-pressed": recording,
      title: label,
      disabled: disabled && !blocking,
      "data-dictate-button": "",
      "data-dictate-state": session.phase,
      onMouseDown: (event) => {
        event.preventDefault();
      },
      onClick,
      children: busy ? /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_client2.IconLoadingOutlineRegular, { className: dictation_default.spinner }) : /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(MicLevelIcon, { size: 16, level: recording ? Math.max(0.15, session.level) : 0 })
    }
  );
  const notice = session.phase === "error" && session.error !== null ? /* @__PURE__ */ (0, import_jsx_runtime2.jsxs)("div", { className: dictation_default.error, role: "alert", "data-dictate-error": "", children: [
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("span", { children: session.error }),
    /* @__PURE__ */ (0, import_jsx_runtime2.jsx)("button", { type: "button", className: dictation_default.dismiss, "aria-label": t("dictate.dismiss"), onClick: session.dismissError, children: /* @__PURE__ */ (0, import_jsx_runtime2.jsx)(import_client2.IconCloseOutlineRegular, { size: 12 }) })
  ] }) : null;
  return { blocking, button, notice };
}

// src/client/shared/images.tsx
var import_react5 = require("react");
var import_zod5 = require("zod");

// src/client/shared/drafts.ts
var import_react3 = require("react");
var DRAFT_KEY_PREFIX = "dsh.decisions.draft.v1.";
function readDraft(key) {
  try {
    return localStorage.getItem(`${DRAFT_KEY_PREFIX}${key}`) ?? "";
  } catch {
    return "";
  }
}
function writeDraft(key, text) {
  const storageKey = `${DRAFT_KEY_PREFIX}${key}`;
  try {
    if (text === "") localStorage.removeItem(storageKey);
    else localStorage.setItem(storageKey, text);
  } catch {
  }
}
function usePersistedDraft(key) {
  const [text, setText] = (0, import_react3.useState)(() => readDraft(key));
  const [trackedKey, setTrackedKey] = (0, import_react3.useState)(key);
  if (trackedKey !== key) {
    setTrackedKey(key);
    setText(readDraft(key));
  }
  const set = (0, import_react3.useCallback)((next) => {
    setText(next);
    writeDraft(key, next);
  }, [key]);
  return [text, set];
}

// src/client/shared/ItemMarkdown.tsx
var import_react4 = require("react");
var import_client3 = require("@deepseek-ai/dsh-client-ui-primitives/client");

// src/client/shared/ItemMarkdown.module.css
var ItemMarkdown_default = {
  document: "ItemMarkdown_document",
  piece: "ItemMarkdown_piece",
  count: "ItemMarkdown_count",
  headed: "ItemMarkdown_headed"
};

// src/client/shared/ItemMarkdown.tsx
var import_jsx_runtime3 = require("react/jsx-runtime");
var FileMentionsContext = (0, import_react4.createContext)(void 0);
function localPathMediaUrl(base, value) {
  let path;
  try {
    path = decodeURIComponent(value.split(/[?#]/u)[0]);
  } catch {
    return void 0;
  }
  return fileMediaUrl(base, path);
}
function itemMarkdownLabels(copy) {
  return {
    code: {
      copyLabel: copy.copy,
      copiedLabel: copy.copied,
      toolbarLabels: { codeLabel: copy.code, wrapLabel: copy.wrap, unwrapLabel: copy.unwrap }
    },
    footnotes: copy.footnotes
  };
}
function ItemMarkdownScope(props) {
  const outer = (0, import_client3.useMarkdownDelegate)();
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
    import_client3.MarkdownDelegateProvider,
    {
      ...outer,
      ...props.delegate,
      openFile: props.openFile ?? props.delegate?.openFile ?? outer.openFile,
      openExternalLink: props.openExternalLink ?? props.delegate?.openExternalLink ?? outer.openExternalLink,
      children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(FileMentionsContext.Provider, { value: props.fileMentions, children: props.children })
    }
  );
}
function ItemDocument(props) {
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { className: ItemMarkdown_default.document, "data-item-document": "", children: props.children });
}
function ItemMarkdown(props) {
  const pathImages = (0, import_react4.useMemo)(() => ({ resolve: (value) => localPathMediaUrl(document.baseURI, value) }), []);
  const mentioned = (0, import_react4.useContext)(FileMentionsContext);
  return /* @__PURE__ */ (0, import_jsx_runtime3.jsx)("div", { className: props.headed === true ? `${ItemMarkdown_default.piece} ${ItemMarkdown_default.headed}` : ItemMarkdown_default.piece, children: /* @__PURE__ */ (0, import_jsx_runtime3.jsx)(
    import_client3.MarkdownText,
    {
      text: props.text,
      labels: props.labels,
      pathImages,
      fileMentions: props.fileMentions ?? mentioned,
      ...props.omitHtml === void 0 ? {} : { omitHtml: props.omitHtml }
    }
  ) });
}

// src/client/shared/images.module.css
var images_default = {
  strip: "images_strip",
  draft: "images_draft",
  tile: "images_tile",
  image: "images_image",
  remove: "images_remove",
  attach: "images_attach",
  preview: "images_preview",
  controls: "images_controls",
  controlButton: "images_controlButton",
  zoomReadout: "images_zoomReadout",
  openLink: "images_openLink",
  divider: "images_divider",
  viewport: "images_viewport",
  previewImage: "images_previewImage"
};

// src/client/shared/images.tsx
var import_jsx_runtime4 = require("react/jsx-runtime");
var ImageContext = (0, import_react5.createContext)(void 0);
function ImagesProvider(props) {
  const { support, t } = props;
  const value = (0, import_react5.useMemo)(() => support === void 0 ? void 0 : { support, t }, [support, t]);
  return /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(ImageContext.Provider, { value, children: props.children });
}
function displayName(image, t) {
  return image.name ?? t("images.image");
}
function StoredImage({ sessionId: sessionId2, image, context }) {
  const [url, setUrl] = (0, import_react5.useState)(null);
  const dialog = (0, import_react5.useRef)(null);
  const [visible, setVisible] = (0, import_react5.useState)(false);
  const [zoom, setZoom] = (0, import_react5.useState)(1);
  const [failed, setFailed] = (0, import_react5.useState)(false);
  const { support, t } = context;
  (0, import_react5.useEffect)(() => {
    let live = true;
    setFailed(false);
    support.load(sessionId2, image).then(
      (loaded) => {
        if (live) setUrl(loaded);
      },
      () => {
        if (live) setFailed(true);
      }
    );
    return () => {
      live = false;
    };
  }, [support, sessionId2, image]);
  const name = displayName(image, t);
  if (failed) return /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: images_default.tile, "data-image-state": "error", title: t("images.loadFailed", { name }), children: name });
  if (url === null) return /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: images_default.tile, "data-image-state": "loading", "aria-label": name });
  const close = () => {
    dialog.current.close();
  };
  const backdropClose = (event) => {
    if (event.target === event.currentTarget) close();
  };
  const baseWidth = `min(${image.width}px, 92vw, (100dvh - 110px) * ${image.width / image.height})`;
  return /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(import_jsx_runtime4.Fragment, { children: [
    /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
      "a",
      {
        className: images_default.tile,
        href: url,
        target: "_blank",
        rel: "noopener noreferrer",
        title: t("images.open", { name }),
        "data-image-state": "ready",
        onClick: (event) => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          setVisible(true);
          dialog.current.showModal();
        },
        children: /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("img", { className: images_default.image, src: url, alt: name })
      }
    ),
    /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(
      "dialog",
      {
        ref: dialog,
        className: images_default.preview,
        "aria-label": name,
        onClose: () => {
          setVisible(false);
          setZoom(1);
        },
        onClick: backdropClose,
        children: [
          /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("div", { className: images_default.controls, children: [
            /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("button", { type: "button", className: images_default.controlButton, disabled: zoom === 1, onClick: () => setZoom(zoom - 1), children: "\u2212" }),
            /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("button", { type: "button", className: images_default.zoomReadout, disabled: zoom === 1, onClick: () => setZoom(1), children: [
              zoom * 100,
              "%"
            ] }),
            /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("button", { type: "button", className: images_default.controlButton, disabled: zoom === 5, onClick: () => setZoom(zoom + 1), children: "+" }),
            /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("span", { className: images_default.divider, "aria-hidden": "true" }),
            /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("a", { className: images_default.openLink, href: url, target: "_blank", rel: "noopener noreferrer", children: [
              t("images.open", { name }),
              " \u2197"
            ] }),
            /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("button", { type: "button", className: images_default.controlButton, "aria-label": t("images.close"), onClick: close, children: "\xD7" })
          ] }),
          visible && /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { className: images_default.viewport, onClick: backdropClose, children: /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("img", { className: images_default.previewImage, src: url, alt: name, style: { width: `calc(${baseWidth} * ${zoom})` } }) })
        ]
      }
    )
  ] });
}
function ImageStrip(props) {
  const context = (0, import_react5.useContext)(ImageContext);
  if (context === void 0 || props.images === void 0 || props.images.length === 0) return null;
  return /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { className: images_default.strip, "data-images": "", children: props.images.map((image, index) => /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(StoredImage, { sessionId: props.sessionId, image, context }, `${index}:${image.attachmentId}`)) });
}
function withImages(entries) {
  return entries.some((entry) => (entry.images?.length ?? 0) > 0 || (entry.answerImages?.length ?? 0) > 0);
}
function EntryText(props) {
  const questionImages = (props.images?.length ?? 0) > 0;
  const answerImages = (props.answerImages?.length ?? 0) > 0;
  if (!questionImages && !answerImages) {
    return /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(ItemMarkdown, { text: joined([props.question, props.answer]), labels: props.labels });
  }
  return /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(import_jsx_runtime4.Fragment, { children: [
    questionImages ? /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(import_jsx_runtime4.Fragment, { children: [
      /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(ItemMarkdown, { text: props.question, labels: props.labels }),
      /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(ImageStrip, { sessionId: props.sessionId, images: props.images }),
      props.answer !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(ItemMarkdown, { text: props.answer, labels: props.labels })
    ] }) : /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(ItemMarkdown, { text: joined([props.question, props.answer]), labels: props.labels }),
    answerImages && /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(ImageStrip, { sessionId: props.sessionId, images: props.answerImages })
  ] });
}
function sendFailureText(error, t) {
  if (error.code !== "decisions/images-unreadable") return void 0;
  const model = error.details?.model;
  return t("images.unreadable", { model: typeof model === "string" ? model : "" });
}
var savedImages = import_zod5.z.array(import_zod5.z.object(attachedImageShape));
function restore(key) {
  const saved = readDraft(key);
  if (saved === "") return [];
  try {
    const parsed = savedImages.safeParse(JSON.parse(saved));
    if (!parsed.success) return [];
    return parsed.data.map((image, index) => ({
      id: `saved:${index}:${image.attachmentId}`,
      name: image.name ?? "",
      status: "ready",
      image
    }));
  } catch (_error) {
    return [];
  }
}
function ready(items) {
  return items.flatMap((item) => item.status === "ready" ? [item.image] : []);
}
var nextId = 0;
function hasFiles(event) {
  return Array.from(event.dataTransfer.types).includes("Files");
}
function useImageInput(key, sessionId2) {
  const context = (0, import_react5.useContext)(ImageContext);
  const upload = context?.support.upload;
  const [items, setItems] = (0, import_react5.useState)(() => restore(key));
  const [trackedKey, setTrackedKey] = (0, import_react5.useState)(key);
  if (trackedKey !== key) {
    setTrackedKey(key);
    setItems(restore(key));
  }
  const live = (0, import_react5.useRef)(/* @__PURE__ */ new Set());
  const previews = (0, import_react5.useRef)(/* @__PURE__ */ new Set());
  const picker = (0, import_react5.useRef)(null);
  (0, import_react5.useEffect)(() => {
    live.current = new Set(items.map((item) => item.id));
    const images4 = ready(items);
    writeDraft(key, images4.length === 0 ? "" : JSON.stringify(images4));
  }, [items, key]);
  (0, import_react5.useEffect)(() => {
    const created = previews.current;
    return () => {
      for (const url of created) URL.revokeObjectURL(url);
      created.clear();
    };
  }, []);
  const images3 = ready(items);
  const blocking = items.some((item) => item.status !== "ready");
  if (context === void 0 || upload === void 0) {
    return { images: [], blocking: false, clear: () => {
    }, boxProps: {}, areaProps: {}, strip: null, button: null };
  }
  const add = (files) => {
    const added = files.filter(isImageFile).map((file) => {
      const preview = URL.createObjectURL(file);
      previews.current.add(preview);
      nextId += 1;
      return { id: `new:${nextId}`, name: file.name, preview, status: "uploading", file };
    });
    if (added.length === 0) return;
    setItems((current) => [...current, ...added.map(({ file: _file, ...item }) => item)]);
    for (const item of added) {
      live.current.add(item.id);
      void upload(sessionId2, item.file).then((outcome) => {
        if (!live.current.has(item.id)) return;
        setItems((current) => current.map((existing) => existing.id !== item.id ? existing : outcome.ok ? { ...existing, status: "ready", image: outcome.image } : { ...existing, status: "error", message: outcome.message }));
      });
    }
  };
  const remove = (id) => {
    live.current.delete(id);
    setItems((current) => {
      const removed = current.find((item) => item.id === id);
      if (removed?.preview !== void 0) {
        URL.revokeObjectURL(removed.preview);
        previews.current.delete(removed.preview);
      }
      return current.filter((item) => item.id !== id);
    });
  };
  const { t } = context;
  const strip = items.length === 0 ? null : /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("div", { className: images_default.draft, "data-draft-images": "", children: items.map((item) => {
    const name = item.name === "" ? t("images.image") : item.name;
    const title = item.status === "uploading" ? t("images.uploading", { name }) : item.status === "error" ? t("images.failed", { name, reason: item.message }) : name;
    return /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("span", { className: images_default.tile, "data-image-state": item.status, title, children: [
      item.preview === void 0 && item.status === "ready" ? /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(DraftStored, { sessionId: sessionId2, image: item.image, support: context.support, name }) : /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("img", { className: images_default.image, src: item.preview, alt: name }),
      /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("button", { type: "button", className: images_default.remove, "aria-label": t("images.remove", { name }), onClick: () => {
        remove(item.id);
      }, children: /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("svg", { viewBox: "0 0 12 12", width: "10", height: "10", "aria-hidden": "true", children: /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("path", { d: "M3 3l6 6M9 3l-6 6", fill: "none", stroke: "currentColor", strokeWidth: "1.5", strokeLinecap: "round" }) }) })
    ] }, item.id);
  }) });
  const button = /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)(import_jsx_runtime4.Fragment, { children: [
    /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
      "input",
      {
        ref: picker,
        type: "file",
        accept: IMAGE_TYPES.join(","),
        multiple: true,
        hidden: true,
        "data-image-picker": "",
        onChange: (event) => {
          add(Array.from(event.target.files));
          event.target.value = "";
        }
      }
    ),
    /* @__PURE__ */ (0, import_jsx_runtime4.jsx)(
      "button",
      {
        type: "button",
        className: images_default.attach,
        "aria-label": t("images.attach"),
        title: t("images.attach"),
        onClick: () => {
          picker.current?.click();
        },
        children: /* @__PURE__ */ (0, import_jsx_runtime4.jsxs)("svg", { viewBox: "0 0 16 16", width: "16", height: "16", "aria-hidden": "true", children: [
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("rect", { x: "2", y: "3", width: "12", height: "10", rx: "1.5", fill: "none", stroke: "currentColor", strokeWidth: "1.3" }),
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("circle", { cx: "5.75", cy: "6.25", r: "1.1", fill: "currentColor" }),
          /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("path", { d: "M2.5 11.5 6.5 8l2.5 2 2-1.5 2.5 2", fill: "none", stroke: "currentColor", strokeWidth: "1.3", strokeLinejoin: "round" })
        ] })
      }
    )
  ] });
  return {
    images: images3,
    blocking,
    clear: () => {
      for (const item of items) if (item.preview !== void 0) URL.revokeObjectURL(item.preview);
      live.current.clear();
      setItems([]);
    },
    boxProps: {
      onDragOver: (event) => {
        if (!hasFiles(event)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "copy";
      },
      onDrop: (event) => {
        if (!hasFiles(event)) return;
        event.preventDefault();
        add(Array.from(event.dataTransfer.files));
      }
    },
    areaProps: {
      onPaste: (event) => {
        const files = Array.from(event.clipboardData.files).filter(isImageFile);
        if (files.length === 0) return;
        event.preventDefault();
        add(files);
      }
    },
    strip,
    button
  };
}
function DraftStored({ sessionId: sessionId2, image, support, name }) {
  const [url, setUrl] = (0, import_react5.useState)(null);
  (0, import_react5.useEffect)(() => {
    let live = true;
    support.load(sessionId2, image).then((loaded) => {
      if (live) setUrl(loaded);
    }, () => {
    });
    return () => {
      live = false;
    };
  }, [support, sessionId2, image]);
  return url === null ? null : /* @__PURE__ */ (0, import_jsx_runtime4.jsx)("img", { className: images_default.image, src: url, alt: name });
}

// src/client/archive/ArchivedItems.tsx
var import_react11 = require("react");

// src/client/decisions/marker-state.ts
function markerOf(item) {
  const answer2 = standingAnswer(item);
  if (item.state !== "answered" || answer2 === void 0) return { kind: "open" };
  if (answer2.cancel !== void 0 || item.consequence !== void 0) return { kind: "settled" };
  return { kind: "answered", answer: answer2 };
}
function standingAnswer(item) {
  return item.answers.findLast((answer2) => answer2.cancel === void 0 || answer2.cancel.kind === "too_late");
}

// src/client/decisions/format.ts
function formatTime(instant, format = {}) {
  const date = new Date(instant);
  const zone = format.timeZone === void 0 ? {} : { timeZone: format.timeZone };
  const year = new Intl.DateTimeFormat("en-US", { year: "numeric", ...zone });
  const sameYear = year.format(date) === year.format(format.now ?? /* @__PURE__ */ new Date());
  return new Intl.DateTimeFormat(format.locale, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
    ...zone,
    ...sameYear ? {} : { year: "numeric" }
  }).format(date);
}
function formatCommentDate(date, format = {}) {
  return /^\d{4}-\d{2}-\d{2}T/u.test(date) && !Number.isNaN(Date.parse(date)) ? formatTime(date, format) : date;
}
function listedDecisions(items) {
  return items.filter((item) => item.kind === "decision" && (item.state === "open" || markerOf(item).kind === "answered")).sort((a, b) => urgencyRank(a.urgency?.tier) - urgencyRank(b.urgency?.tier) || a.number - b.number);
}
function keepsItsPlace(item, seen) {
  return seen.has(item.id) && item.state === "answered";
}

// src/client/decisions/decisions.module.css
var decisions_default = {
  root: "decisions_root",
  scroll: "decisions_scroll",
  chrome: "decisions_chrome",
  column: "decisions_column",
  toolbar: "decisions_toolbar",
  notice: "decisions_notice",
  unused: "decisions_unused",
  button: "decisions_button",
  skeleton: "decisions_skeleton",
  item: "decisions_item",
  itemControls: "decisions_itemControls",
  optionsHeading: "decisions_optionsHeading",
  optionsLabel: "decisions_optionsLabel",
  followUp: "decisions_followUp",
  followUpWithControl: "decisions_followUpWithControl",
  entryControls: "decisions_entryControls",
  options: "decisions_options",
  optionRow: "decisions_optionRow",
  option: "decisions_option",
  letter: "decisions_letter",
  letterText: "decisions_letterText",
  letterSpinner: "decisions_letterSpinner",
  spin: "decisions_spin",
  optionText: "decisions_optionText",
  markerButton: "decisions_markerButton",
  undo: "decisions_undo",
  title: "decisions_title"
};

// src/client/decisions/UndoIcon.tsx
var import_jsx_runtime5 = require("react/jsx-runtime");
function UndoIcon() {
  return /* @__PURE__ */ (0, import_jsx_runtime5.jsxs)(
    "svg",
    {
      className: decisions_default.undo,
      width: 14,
      height: 14,
      viewBox: "0 0 16 16",
      fill: "none",
      strokeWidth: 1,
      strokeLinecap: "round",
      strokeLinejoin: "round",
      "aria-hidden": "true",
      children: [
        /* @__PURE__ */ (0, import_jsx_runtime5.jsx)("path", { vectorEffect: "non-scaling-stroke", d: "M6 9.5L2.5 6L6 2.5", stroke: "currentColor" }),
        /* @__PURE__ */ (0, import_jsx_runtime5.jsx)(
          "path",
          {
            vectorEffect: "non-scaling-stroke",
            d: "M2.5 6H10C12.0711 6 13.75 7.67893 13.75 9.75C13.75 11.8211 12.0711 13.5 10 13.5H7",
            stroke: "currentColor"
          }
        )
      ]
    }
  );
}

// src/client/decisions/AnswerMarker.tsx
var import_jsx_runtime6 = require("react/jsx-runtime");
var QUOTED_ANSWER_LENGTH = 40;
function shownAnswer(answer2, t) {
  if (answer2.options.length > 0) return answer2.options.join(", ");
  const words = answer2.words.length > QUOTED_ANSWER_LENGTH ? `${answer2.words.slice(0, QUOTED_ANSWER_LENGTH)}\u2026` : answer2.words;
  return t("decisions.quoted", { text: words });
}
function markerText(answer2, label, t, consequence = "") {
  const values = { label, answer: shownAnswer(answer2, t) };
  if (consequence !== "") return t("decisions.marker.carriedOut", { ...values, text: consequence });
  return t("decisions.marker.answered", values);
}
function AnswerMarker(props) {
  const { answer: answer2, label, t } = props;
  const value = shownAnswer(answer2, t);
  return /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)(
    "button",
    {
      type: "button",
      className: decisions_default.markerButton,
      "data-marker": "answered",
      "aria-busy": props.busy,
      disabled: props.busy,
      "data-retracting": props.busy ? "true" : void 0,
      "aria-label": t("decisions.marker.retract", { label, answer: value }),
      onClick: () => {
        props.onRetract(answer2);
      },
      children: [
        /* @__PURE__ */ (0, import_jsx_runtime6.jsx)(UndoIcon, {}),
        props.separateParts ? /* @__PURE__ */ (0, import_jsx_runtime6.jsxs)("span", { children: [
          /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { "data-marker-part": "label", children: label }),
          /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { "data-marker-part": "separator", children: t("decisions.marker.answered", { label: "", answer: "" }) }),
          /* @__PURE__ */ (0, import_jsx_runtime6.jsx)("span", { "data-marker-part": "answer", children: value })
        ] }) : markerText(answer2, label, t)
      ]
    }
  );
}

// src/client/qa/QaEntries.tsx
var import_react9 = require("react");

// src/client/shared/ArchiveButton.tsx
var import_react8 = require("react");

// src/client/shared/useHeldTop.ts
var import_react6 = require("react");
var SPACE = "data-held-space";
function offset(element, target) {
  return element.getBoundingClientRect().top - target;
}
function heldSpace(scrollers) {
  const holder = scrollers[0];
  const existing = [...holder.children].find((child) => child instanceof HTMLElement && child.hasAttribute(SPACE));
  if (existing !== void 0) return existing;
  const space = holder.ownerDocument.createElement("div");
  space.setAttribute(SPACE, "");
  space.style.height = "0px";
  holder.append(space);
  const forget = () => {
    for (const scroller of scrollers) scroller.removeEventListener("scroll", release);
  };
  const release = () => {
    if (!space.isConnected) {
      forget();
      return;
    }
    const hidden = space.getBoundingClientRect().bottom - Math.min(...scrollers.map((scroller) => scroller.getBoundingClientRect().bottom));
    if (hidden <= 0) return;
    const left = Math.max(0, Number.parseFloat(space.style.height) - hidden);
    space.style.height = `${left}px`;
    if (left > 0) return;
    forget();
    space.remove();
  };
  for (const scroller of scrollers) scroller.addEventListener("scroll", release, { passive: true });
  return space;
}
function holdTop(element, topBefore) {
  const scrollers = [];
  for (let ancestor = element.parentElement; ancestor !== null; ancestor = ancestor.parentElement) {
    const overflow = getComputedStyle(ancestor).overflowY;
    if (overflow === "auto" || overflow === "scroll") scrollers.push(ancestor);
  }
  if (scrollers.length === 0) return;
  element.style.marginTop = "";
  const target = Math.max(topBefore, ...scrollers.map((scroller) => scroller.getBoundingClientRect().top));
  const scroll = () => {
    for (const scroller of scrollers) {
      if (Math.abs(offset(element, target)) < 1) return true;
      scroller.scrollTop += offset(element, target);
    }
    return Math.abs(offset(element, target)) < 1;
  };
  if (scroll()) return;
  const missing = offset(element, target);
  if (missing < 0) {
    for (let attempt = 0, margin = 0; attempt < 3 && offset(element, target) <= -1; attempt += 1) {
      margin -= offset(element, target);
      element.style.marginTop = `${margin}px`;
    }
    return;
  }
  const space = heldSpace(scrollers);
  space.style.height = `${Number.parseFloat(space.style.height) + missing}px`;
  scroll();
}
function useHeldTop(element, form, inner) {
  const held = () => {
    const container = element.current ?? void 0;
    return inner === void 0 ? container : container?.querySelector(inner) ?? container;
  };
  const topBefore = held()?.getBoundingClientRect().top;
  const drawn = (0, import_react6.useRef)(form);
  (0, import_react6.useLayoutEffect)(() => {
    if (drawn.current === form) return;
    drawn.current = form;
    holdTop(held(), topBefore);
  });
}

// src/client/shared/ArchiveButton.tsx
var import_client4 = require("@deepseek-ai/dsh-client-ui-primitives/client");

// src/client/shared/swallowClicks.ts
var SWALLOW_MS = 150;
function swallowClicks(item, region) {
  const surface = region === void 0 ? item.parentElement ?? item : item;
  const swallow = (event) => {
    if (region !== void 0) {
      if (!(event instanceof MouseEvent) || event.detail === 0 || event.clientX < region.left || event.clientX > region.right || event.clientY < region.top || event.clientY > region.bottom) return;
    }
    event.stopPropagation();
    event.preventDefault();
  };
  surface.addEventListener("click", swallow, true);
  const done = () => {
    clearTimeout(timer);
    surface.removeEventListener("click", swallow, true);
  };
  const timer = window.setTimeout(done, SWALLOW_MS);
  return done;
}

// src/client/shared/archive-focus.ts
var import_react7 = require("react");
function focusItemHeading(item, options) {
  const heading = item.querySelector("h2, [data-qa-entry] strong, [aria-expanded], summary");
  if (heading === null) return false;
  if (heading.tagName !== "BUTTON" && heading.tagName !== "SUMMARY" && heading.tagName !== "A") heading.tabIndex = -1;
  heading.focus(options);
  return document.activeElement === heading;
}
function focusRestoredHeading(itemId2) {
  const rows = [...document.querySelectorAll("[data-item-id], [data-page-item]")];
  const item = rows.find((row) => (row.getAttribute("data-item-id") ?? row.getAttribute("data-page-item")) === itemId2);
  return item === void 0 ? false : focusItemHeading(item);
}
function focusEntryHeading(entry, options) {
  const heading = entry.querySelector("strong");
  if (heading === null) return false;
  heading.tabIndex = -1;
  heading.focus(options);
  return document.activeElement === heading;
}
function focusRestoredEntry(itemId2, entryIndex) {
  const key = `${itemId2}:${entryIndex}`;
  const entries = [...document.querySelectorAll("[data-follow-up-item]")];
  const entry = entries.find((candidate) => candidate.getAttribute("data-follow-up-item") === key);
  return entry === void 0 ? false : focusEntryHeading(entry);
}
function useFollowUpFocus(itemId2) {
  const [pendingArchive, setPendingArchive] = (0, import_react7.useState)(false);
  const [restored, setRestored] = (0, import_react7.useState)();
  (0, import_react7.useEffect)(() => {
    if (!pendingArchive) return;
    const disclosures = [...document.querySelectorAll("[data-archive-followups]")];
    const disclosure = disclosures.find((candidate) => candidate.getAttribute("data-archive-followups") === itemId2);
    if (disclosure === void 0) return;
    disclosure.focus();
    setPendingArchive(false);
  });
  (0, import_react7.useEffect)(() => {
    if (restored !== void 0 && focusRestoredEntry(itemId2, restored)) setRestored(void 0);
  });
  const focusArchive = (0, import_react7.useCallback)(() => {
    setPendingArchive(true);
  }, []);
  return { focusArchive, focusRestored: setRestored };
}
function useArchiveFocus(defaultSessionId) {
  const root = (0, import_react7.useRef)(null);
  const [pending, setPending] = (0, import_react7.useState)();
  (0, import_react7.useEffect)(() => {
    if (pending === void 0) return;
    const disclosures = [...root.current?.querySelectorAll("[data-archive-disclosure]") ?? []];
    const disclosure = disclosures.find((candidate) => pending === null || candidate.getAttribute("data-archive-scope") === pending);
    if (disclosure === void 0) return;
    disclosure.focus();
    setPending(void 0);
  });
  const focusArchive = (0, import_react7.useCallback)((sessionId2) => {
    setPending(sessionId2 ?? defaultSessionId ?? null);
  }, [defaultSessionId]);
  const [restored, setRestored] = (0, import_react7.useState)();
  (0, import_react7.useEffect)(() => {
    if (restored !== void 0 && focusRestoredHeading(restored)) setRestored(void 0);
  });
  return { root: (node) => {
    root.current = node;
  }, focusArchive, focusRestored: setRestored };
}

// src/client/shared/ArchiveButton.module.css
var ArchiveButton_default = {
  control: "ArchiveButton_control",
  spinner: "ArchiveButton_spinner",
  spin: "ArchiveButton_spin"
};

// src/client/shared/ArchiveButton.tsx
var import_jsx_runtime7 = require("react/jsx-runtime");
function archiveRootOf(element) {
  return element.closest("[data-decisions-view], [data-qa-view], [data-decisions-page]") ?? element.closest("section[aria-label], article") ?? element;
}
function nextControl(button, root, selector) {
  const controls = [...root.querySelectorAll(selector)];
  const current = controls.indexOf(button);
  if (current === -1) return void 0;
  return controls[current + 1] ?? controls[current - 1];
}
function ArchiveButton(props) {
  const button = (0, import_react8.useRef)(null);
  const afterRemoval = (0, import_react8.useRef)(void 0);
  (0, import_react8.useLayoutEffect)(() => () => {
    if (afterRemoval.current) queueMicrotask(afterRemoval.current);
  }, []);
  const isEntry = props.entryIndex !== void 0;
  const click = async () => {
    const control = button.current;
    if (control === null) return;
    const root = archiveRootOf(control);
    const scope = isEntry ? control.closest("[data-follow-ups], [data-item-id], [data-page-item]") ?? root : root;
    const next = props.entryIndex === 0 ? scope : nextControl(control, scope, isEntry ? "[data-archive-entry-control]:not([data-answer-only])" : "[data-archive-control]");
    const advance = !isEntry && root.hasAttribute("data-qa-view") && next !== void 0 && (control.compareDocumentPosition(next) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    const { left, right, top, bottom } = control.getBoundingClientRect();
    if (!await props.onArchive()) return;
    swallowClicks(root, { left, right, top, bottom });
    if (next === void 0) {
      props.onEmpty();
      return;
    }
    if (advance) {
      const align = () => {
        if (!next.isConnected) return;
        focusItemHeading(next.closest("[data-item-id]") ?? next, { preventScroll: true });
        holdTop(next, top);
      };
      if (control.isConnected) afterRemoval.current = align;
      else align();
    } else if (isEntry) {
      focusEntryHeading(next.closest("[data-follow-up], [data-qa-entry]") ?? next, { preventScroll: true });
    } else {
      focusItemHeading(next.closest("[data-item-id], [data-page-item]") ?? next, { preventScroll: true });
    }
  };
  return /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(
    "button",
    {
      ref: button,
      type: "button",
      className: ArchiveButton_default.control,
      "data-archive-control": isEntry ? void 0 : props.itemId,
      "data-archive-entry-control": isEntry ? `${props.itemId}:${props.entryIndex}` : void 0,
      "data-answer-only": props.entryIndex === 0 ? "" : void 0,
      title: props.t("archive.action", { label: props.label }),
      "aria-label": props.t("archive.action", { label: props.label }),
      "aria-busy": props.pending,
      disabled: props.pending,
      onClick: (event) => {
        event.preventDefault();
        event.stopPropagation();
        void click();
      },
      children: props.pending ? /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(import_client4.IconLoadingOutlineRegular, { className: ArchiveButton_default.spinner }) : /* @__PURE__ */ (0, import_jsx_runtime7.jsx)(import_client4.IconArchiveOutlineRegular, {})
    }
  );
}

// src/client/shared/WaitingStatus.module.css
var WaitingStatus_default = {
  waitRow: "WaitingStatus_waitRow"
};

// src/client/shared/WaitingStatus.tsx
var import_jsx_runtime8 = require("react/jsx-runtime");
function shouldShowWaitingStatus(answered, delivery2, running, threadArchived = false) {
  return !answered && !threadArchived && (delivery2 !== void 0 || running);
}
function WaitingStatus({ stage, running, t }) {
  if (!running) {
    return /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("div", { className: WaitingStatus_default.waitRow, role: "status", "data-waiting-status": "idle", children: t("waiting.idle") });
  }
  const key = stage === "recorded" || stage === "sent" ? "waiting.queued" : "waiting.answering";
  return /* @__PURE__ */ (0, import_jsx_runtime8.jsx)("div", { className: WaitingStatus_default.waitRow, role: "status", "data-waiting-status": "active", children: t(key) });
}

// src/client/shared/safeUrl.ts
var LINK_PROTOCOLS = /* @__PURE__ */ new Set(["http:", "https:", "mailto:"]);
function linkableUrl(url) {
  try {
    return LINK_PROTOCOLS.has(new URL(url).protocol) ? url : void 0;
  } catch {
    return void 0;
  }
}

// src/client/shared/words.ts
function fieldWords(t) {
  return {
    comment: t("decisions.comment"),
    context: t("decisions.context"),
    options: t("decisions.options"),
    draftReply: t("decisions.draftReply"),
    followUps: t("decisions.followUps"),
    recommendation: t("decisions.recommendation"),
    origin: (origin3) => t("decisions.origin", { thread: verbatim(origin3.thread), label: origin3.label }),
    time: (instant) => formatTime(instant),
    commentDate: (date) => formatCommentDate(date),
    commentUrl: (url) => linkableUrl(url) === void 0 ? void 0 : new URL(url).href
  };
}
function decisionWords(t) {
  return {
    ...fieldWords(t),
    question: (_label, time) => t("decisions.followUp.question", { time }),
    answer: t("decisions.followUp.answer"),
    pending: "",
    dispatched: (thread) => t("decisions.dispatched", { thread: verbatim(thread) })
  };
}
function qaWords(t) {
  return {
    ...fieldWords(t),
    question: (label, time) => t("qa.question", { label, time }),
    answer: t("qa.answer"),
    pending: "",
    dispatched: (thread) => t("qa.dispatched", { thread: verbatim(thread) })
  };
}
function answeredEntries(entries) {
  return new Set(entries.filter((entry) => entry.answer !== void 0 || entry.dispatchedTo !== void 0).map((entry) => entry.index));
}

// src/client/qa/qa.module.css
var qa_default = {
  root: "qa_root",
  scroll: "qa_scroll",
  column: "qa_column",
  chrome: "qa_chrome",
  toolbar: "qa_toolbar",
  notice: "qa_notice",
  button: "qa_button",
  skeleton: "qa_skeleton",
  item: "qa_item",
  pendingAsk: "qa_pendingAsk",
  qaEntry: "qa_qaEntry",
  qaEntryWithControl: "qa_qaEntryWithControl",
  qaEntryControls: "qa_qaEntryControls",
  title: "qa_title"
};

// src/client/qa/QaEntries.tsx
var import_jsx_runtime9 = require("react/jsx-runtime");
function QaEntries(props) {
  const words = (0, import_react9.useMemo)(() => qaWords(props.t), [props.t]);
  const answered = answeredEntries(props.item.entries);
  const readAloud = useReadAloudSupport();
  const running = props.threadRunning === true;
  const entries = familyMarkdown(props.item, props.label, words);
  const hasFollowUps = entries.some((entry) => entry.index >= 1);
  return /* @__PURE__ */ (0, import_jsx_runtime9.jsx)(import_jsx_runtime9.Fragment, { children: entries.map((entry, index) => {
    const source = props.item.entries.find((record) => record.index === entry.index);
    const entryLabel = entry.index === 0 ? props.label : `${props.label}.${entry.index}`;
    const showFamilyArchive = props.archive !== void 0 && index === 0;
    const showEntryArchive = props.archiveEntry !== void 0 && entry.index >= 1;
    const hasAnswer = answered.has(entry.index);
    const visible = hasAnswer && (!entry.answerHidden || props.inArchive);
    const speakable = visible && source.answer !== void 0;
    const answerLabel = entry.index === 0 && hasFollowUps && visible && source.answer !== void 0 && props.archiveEntry !== void 0 ? props.t("archive.answer", { label: props.label }) : void 0;
    return /* @__PURE__ */ (0, import_jsx_runtime9.jsxs)(
      "section",
      {
        className: showFamilyArchive || showEntryArchive || speakable ? qa_default.qaEntryWithControl : qa_default.qaEntry,
        "data-qa-entry": props.entryIds === "index" ? entry.index : entryLabel,
        "data-follow-up-item": entry.index >= 1 ? `${props.item.id}:${entry.index}` : void 0,
        children: [
          (showFamilyArchive || showEntryArchive || speakable) && /* @__PURE__ */ (0, import_jsx_runtime9.jsxs)("div", { className: qa_default.qaEntryControls, children: [
            speakable && /* @__PURE__ */ (0, import_jsx_runtime9.jsx)(ReadAloudButton, { sessionId: props.item.sessionId, itemId: props.item.id, entryIndex: entry.index, label: entryLabel }),
            showFamilyArchive && /* @__PURE__ */ (0, import_jsx_runtime9.jsx)(
              ArchiveButton,
              {
                itemId: props.item.id,
                label: props.label,
                t: props.t,
                pending: props.archive.pending,
                onArchive: async () => {
                  const ok = await props.archive.run();
                  if (ok) readAloud?.stopItem(props.item.sessionId, props.item.id, props.item.entries.map((record) => record.index));
                  return ok;
                },
                onEmpty: props.archive.onEmpty
              }
            ),
            showEntryArchive && /* @__PURE__ */ (0, import_jsx_runtime9.jsx)(
              ArchiveButton,
              {
                itemId: props.item.id,
                entryIndex: entry.index,
                label: entryLabel,
                t: props.t,
                pending: props.archiveEntry.pendingIndex === entry.index,
                onArchive: async () => {
                  const ok = await props.archiveEntry.run(entry.index, entryLabel);
                  if (ok) readAloud?.stopEntry(props.item.sessionId, props.item.id, entry.index);
                  return ok;
                },
                onEmpty: props.archiveEntry.onEmpty
              }
            )
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime9.jsx)(
            EntryText,
            {
              question: entry.question,
              images: source.images,
              answerImages: visible && answerLabel === void 0 ? source.answerImages : void 0,
              sessionId: props.item.sessionId,
              labels: props.labels,
              answer: visible && answerLabel === void 0 ? entry.answer : void 0
            }
          ),
          answerLabel !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime9.jsxs)("div", { className: qa_default.qaEntryWithControl, children: [
            /* @__PURE__ */ (0, import_jsx_runtime9.jsx)(
              ArchiveButton,
              {
                itemId: props.item.id,
                entryIndex: 0,
                label: answerLabel,
                t: props.t,
                pending: props.archiveEntry.pendingIndex === 0,
                onArchive: async () => {
                  const ok = await props.archiveEntry.run(0, answerLabel);
                  if (ok) readAloud?.stopEntry(props.item.sessionId, props.item.id, 0);
                  return ok;
                },
                onEmpty: props.archiveEntry.onEmpty
              }
            ),
            /* @__PURE__ */ (0, import_jsx_runtime9.jsx)(ItemMarkdown, { text: entry.answer, labels: props.labels }),
            /* @__PURE__ */ (0, import_jsx_runtime9.jsx)(ImageStrip, { sessionId: props.item.sessionId, images: source.answerImages })
          ] }),
          shouldShowWaitingStatus(hasAnswer, source.delivery, running, props.threadArchived === true) && /* @__PURE__ */ (0, import_jsx_runtime9.jsx)(WaitingStatus, { stage: source.delivery?.stage, running, t: props.t })
        ]
      },
      entry.index
    );
  }) });
}

// src/client/archive/ArchivedFollowUps.tsx
var import_react10 = require("react");

// src/client/archive/archive.module.css
var archive_default = {
  archive: "archive_archive",
  followUpArchive: "archive_followUpArchive",
  disclosure: "archive_disclosure",
  recordToggle: "archive_recordToggle",
  action: "archive_action",
  more: "archive_more",
  body: "archive_body",
  itemControls: "archive_itemControls",
  threadGroup: "archive_threadGroup",
  threadTitle: "archive_threadTitle",
  archiveRecord: "archive_archiveRecord",
  followUpRecord: "archive_followUpRecord",
  recordHeading: "archive_recordHeading",
  itemLabel: "archive_itemLabel",
  itemTitle: "archive_itemTitle",
  reason: "archive_reason",
  answerLine: "archive_answerLine",
  notice: "archive_notice",
  expanded: "archive_expanded",
  skeleton: "archive_skeleton"
};

// src/client/archive/ArchivedFollowUps.tsx
var import_jsx_runtime10 = require("react/jsx-runtime");
function archivedEntriesOf(item) {
  const entries = item.kind === "decision" ? item.followUps : item.entries;
  return entries.filter((entry) => entry.index >= 1 && entry.dropped === void 0 && entry.archivedAt !== void 0).sort((a, b) => b.archivedAt.localeCompare(a.archivedAt) || b.index - a.index);
}
function ArchivedFollowUpRow({ item, entry, label, t, labels, restoring, error, onRestore }) {
  const [expanded, setExpanded] = (0, import_react10.useState)(false);
  const words = (0, import_react10.useMemo)(() => item.kind === "decision" ? decisionWords(t) : qaWords(t), [item.kind, t]);
  const entryLabel = `${label}.${entry.index}`;
  const written = (0, import_react10.useMemo)(
    () => entryMarkdown(entry, item.kind === "decision" ? void 0 : entryLabel, words),
    [entry, entryLabel, item.kind, words]
  );
  const hasAnswer = entry.answer !== void 0 || entry.dispatchedTo !== void 0;
  return /* @__PURE__ */ (0, import_jsx_runtime10.jsxs)("article", { className: archive_default.followUpRecord, "data-archived-follow-up": entryLabel, children: [
    /* @__PURE__ */ (0, import_jsx_runtime10.jsxs)("div", { className: archive_default.recordHeading, children: [
      /* @__PURE__ */ (0, import_jsx_runtime10.jsxs)(
        "button",
        {
          type: "button",
          className: archive_default.recordToggle,
          "aria-label": `${entryLabel}. ${entry.question}`,
          "aria-expanded": expanded,
          onClick: () => {
            setExpanded(!expanded);
          },
          children: [
            /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("span", { className: archive_default.itemLabel, children: entryLabel }),
            !expanded && /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("span", { className: archive_default.itemTitle, children: entry.question })
          ]
        }
      ),
      onRestore !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime10.jsx)(
        "button",
        {
          type: "button",
          className: archive_default.action,
          "aria-label": t("archive.restore", { label: entryLabel }),
          "aria-busy": restoring,
          disabled: restoring,
          onClick: (event) => {
            onRestore(entry.index, event.currentTarget);
          },
          children: t("archive.restoreShort")
        }
      )
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("div", { className: archive_default.reason, children: t("archive.reason.user", { time: formatTime(entry.archivedAt) }) }),
    error !== null && /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("div", { className: archive_default.notice, role: "alert", children: archiveFailureMessage(t, error, entryLabel, "restore") }),
    expanded && /* @__PURE__ */ (0, import_jsx_runtime10.jsxs)("div", { className: archive_default.expanded, children: [
      entry.answer !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("div", { className: archive_default.itemControls, children: /* @__PURE__ */ (0, import_jsx_runtime10.jsx)(ReadAloudButton, { sessionId: item.sessionId, itemId: item.id, entryIndex: entry.index, label: entryLabel }) }),
      /* @__PURE__ */ (0, import_jsx_runtime10.jsx)(
        EntryText,
        {
          question: written.question,
          images: entry.images,
          answerImages: entry.answerImages,
          sessionId: item.sessionId,
          labels,
          answer: hasAnswer ? written.answer : void 0
        }
      )
    ] })
  ] });
}
function ArchivedFollowUps(props) {
  const { item, label, t, labels, onRestore, onRestored } = props;
  const [expanded, setExpanded] = (0, import_react10.useState)(false);
  const [restoring, setRestoring] = (0, import_react10.useState)(/* @__PURE__ */ new Set());
  const [errors, setErrors] = (0, import_react10.useState)(/* @__PURE__ */ new Map());
  const entries = (0, import_react10.useMemo)(() => archivedEntriesOf(item), [item]);
  if (entries.length === 0) return null;
  const restore2 = onRestore === void 0 ? void 0 : (entryIndex, anchor) => {
    const root = archiveRootOf(anchor);
    const { left, right, top, bottom } = anchor.getBoundingClientRect();
    setRestoring((current) => new Set(current).add(entryIndex));
    setErrors((current) => {
      const next = new Map(current);
      next.delete(entryIndex);
      return next;
    });
    void onRestore(entryIndex).then((result2) => {
      setRestoring((current) => {
        const next = new Set(current);
        next.delete(entryIndex);
        return next;
      });
      if (!result2.ok) {
        setErrors((current) => new Map(current).set(entryIndex, result2.code));
        return;
      }
      swallowClicks(root, { left, right, top, bottom });
      onRestored?.(entryIndex);
    });
  };
  return /* @__PURE__ */ (0, import_jsx_runtime10.jsxs)("section", { className: archive_default.followUpArchive, "aria-label": t("archive.followUpsLabel"), children: [
    /* @__PURE__ */ (0, import_jsx_runtime10.jsx)(
      "button",
      {
        type: "button",
        className: archive_default.disclosure,
        "data-archive-followups": item.id,
        "aria-expanded": expanded,
        onClick: () => {
          setExpanded(!expanded);
        },
        children: t("archive.followUpsCounted", { count: entries.length })
      }
    ),
    expanded && /* @__PURE__ */ (0, import_jsx_runtime10.jsx)("div", { className: archive_default.body, children: entries.map((entry) => /* @__PURE__ */ (0, import_jsx_runtime10.jsx)(
      ArchivedFollowUpRow,
      {
        item,
        entry,
        label,
        t,
        labels,
        restoring: restoring.has(entry.index),
        error: errors.has(entry.index) ? errors.get(entry.index) : null,
        onRestore: restore2
      },
      entry.index
    )) })
  ] });
}

// src/client/archive/ArchivedItems.tsx
var import_jsx_runtime11 = require("react/jsx-runtime");
var REASON_KEY = {
  done: "archive.reason.done",
  closed: "archive.reason.closed",
  dropped: "archive.reason.dropped",
  user: "archive.reason.user"
};
function reasonLine(record, t) {
  return t(REASON_KEY[record.archivedReason], { time: formatTime(record.archivedAt) });
}
function DecisionBody({ record, label, t, labels }) {
  const words = (0, import_react11.useMemo)(() => decisionWords(t), [t]);
  const written = decisionMarkdown(record, label, words);
  const answered = answeredEntries(record.followUps);
  const answer2 = record.state === "answered" ? standingAnswer(record) : void 0;
  return /* @__PURE__ */ (0, import_jsx_runtime11.jsxs)(import_jsx_runtime11.Fragment, { children: [
    /* @__PURE__ */ (0, import_jsx_runtime11.jsx)("div", { className: archive_default.itemControls, children: /* @__PURE__ */ (0, import_jsx_runtime11.jsx)(ReadAloudButton, { sessionId: record.sessionId, itemId: record.id, label }) }),
    withImages(record.followUps) ? /* @__PURE__ */ (0, import_jsx_runtime11.jsxs)(import_jsx_runtime11.Fragment, { children: [
      /* @__PURE__ */ (0, import_jsx_runtime11.jsx)(ItemMarkdown, { labels, headed: true, text: joined([
        written.heading,
        written.comment,
        written.context,
        written.options,
        written.drafts,
        written.followUpsLabel
      ]) }),
      written.followUps.map((entry) => {
        const source = record.followUps.find((candidate) => candidate.index === entry.index);
        return /* @__PURE__ */ (0, import_jsx_runtime11.jsx)(
          EntryText,
          {
            question: entry.question,
            images: source.images,
            answerImages: source.answerImages,
            sessionId: record.sessionId,
            labels,
            answer: answered.has(entry.index) ? entry.answer : void 0
          },
          entry.index
        );
      }),
      /* @__PURE__ */ (0, import_jsx_runtime11.jsx)(ItemMarkdown, { labels, text: written.recommendation })
    ] }) : /* @__PURE__ */ (0, import_jsx_runtime11.jsx)(ItemMarkdown, { labels, headed: true, text: joined([
      written.heading,
      written.comment,
      written.context,
      written.options,
      written.drafts,
      written.followUps.length === 0 ? void 0 : written.followUpsLabel,
      ...written.followUps.flatMap((entry) => [entry.question, answered.has(entry.index) ? entry.answer : void 0]),
      written.recommendation
    ]) }),
    /* @__PURE__ */ (0, import_jsx_runtime11.jsx)(ArchivedFollowUps, { item: record, label, t, labels }),
    answer2 !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime11.jsx)("div", { className: archive_default.answerLine, children: markerText(answer2, label, t, record.consequence?.text) }),
    answer2 !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime11.jsx)(ImageStrip, { sessionId: record.sessionId, images: answer2.images })
  ] });
}
function QaBody({ record, label, t, labels }) {
  return /* @__PURE__ */ (0, import_jsx_runtime11.jsxs)(import_jsx_runtime11.Fragment, { children: [
    /* @__PURE__ */ (0, import_jsx_runtime11.jsx)(QaEntries, { item: record, label, t, labels, inArchive: true }),
    /* @__PURE__ */ (0, import_jsx_runtime11.jsx)(ArchivedFollowUps, { item: record, label, t, labels })
  ] });
}
function titleOf(record, label) {
  if (record.kind === "decision") return record.title;
  if (record.kind === "qa") return record.entries[0]?.question ?? record.about ?? label;
  return record.title;
}
function ArchivedRow({ record, letter: letter2, page, t, labels, openItem, openFile, openExternalLink, state, onRestore }) {
  const [expanded, setExpanded] = (0, import_react11.useState)(false);
  const label = `${letter2}${record.number}`;
  const rowLabel = record.answerOnly ? t("archive.answer", { label }) : label;
  const title = titleOf(record, label);
  const error = state.restoreErrors.get(record.id);
  const openItemFile = openFile === void 0 ? void 0 : (path, options) => {
    openFile(record.sessionId, path, options);
  };
  if (record.kind === "log") {
    return null;
  }
  return /* @__PURE__ */ (0, import_jsx_runtime11.jsxs)("article", { className: archive_default.archiveRecord, "data-archive-item": record.id, children: [
    /* @__PURE__ */ (0, import_jsx_runtime11.jsxs)("div", { className: archive_default.recordHeading, children: [
      /* @__PURE__ */ (0, import_jsx_runtime11.jsxs)(
        "button",
        {
          type: "button",
          className: archive_default.recordToggle,
          "aria-label": `${rowLabel}. ${title}`,
          "aria-expanded": expanded,
          onClick: () => {
            setExpanded(!expanded);
          },
          children: [
            /* @__PURE__ */ (0, import_jsx_runtime11.jsx)("span", { className: archive_default.itemLabel, children: rowLabel }),
            !expanded && /* @__PURE__ */ (0, import_jsx_runtime11.jsx)("span", { className: archive_default.itemTitle, children: title })
          ]
        }
      ),
      page && openItem !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime11.jsx)("button", { type: "button", className: archive_default.action, onClick: () => {
        openItem(record.sessionId);
      }, children: t("page.openThread") }),
      /* @__PURE__ */ (0, import_jsx_runtime11.jsx)(
        "button",
        {
          type: "button",
          className: archive_default.action,
          "aria-label": t("archive.restore", { label: rowLabel }),
          "aria-busy": state.restoring.has(record.id),
          disabled: state.restoring.has(record.id),
          onClick: (event) => {
            onRestore(record.id, event.currentTarget);
          },
          children: t("archive.restoreShort")
        }
      )
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime11.jsx)("div", { className: archive_default.reason, children: reasonLine(record, t) }),
    error !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime11.jsx)("div", { className: archive_default.notice, role: "alert", children: archiveFailureMessage(t, error, label, "restore") }),
    expanded && /* @__PURE__ */ (0, import_jsx_runtime11.jsx)(ItemMarkdownScope, { openFile: openItemFile, openExternalLink, children: /* @__PURE__ */ (0, import_jsx_runtime11.jsx)("div", { className: archive_default.expanded, children: /* @__PURE__ */ (0, import_jsx_runtime11.jsx)(ItemDocument, { children: record.kind === "decision" ? /* @__PURE__ */ (0, import_jsx_runtime11.jsx)(DecisionBody, { record, label, t, labels }) : /* @__PURE__ */ (0, import_jsx_runtime11.jsx)(QaBody, { record, label, t, labels }) }) }) })
  ] });
}
function depthStyle(depth) {
  return { "--archive-depth": depth };
}
function ArchivedItems(props) {
  const state = props.useArchive((current) => current) ?? EMPTY2;
  const [expanded, setExpanded] = (0, import_react11.useState)(false);
  const opened = (0, import_react11.useRef)(false);
  const close = (0, import_react11.useRef)(props.close);
  close.current = props.close;
  const [pendingFocus, setPendingFocus] = (0, import_react11.useState)();
  const labels = (0, import_react11.useMemo)(() => itemMarkdownLabels({
    copy: props.t("decisions.markdown.copy"),
    copied: props.t("decisions.markdown.copied"),
    code: props.t("decisions.markdown.code"),
    wrap: props.t("decisions.markdown.wrap"),
    unwrap: props.t("decisions.markdown.unwrap"),
    footnotes: props.t("decisions.markdown.footnotes")
  }), [props.t]);
  (0, import_react11.useEffect)(() => () => {
    if (opened.current) close.current();
  }, []);
  (0, import_react11.useEffect)(() => {
    if (pendingFocus !== void 0 && focusRestoredHeading(pendingFocus)) setPendingFocus(void 0);
  });
  const page = props.groups !== void 0;
  const groups = props.groups?.(state.items) ?? [];
  const exhaustedEmpty = state.status === "ready" && state.items.length === 0 && state.nextCursor === void 0;
  if (!state.supported || state.total === 0 && state.items.length === 0 || exhaustedEmpty && opened.current) return null;
  const toggle = () => {
    if (expanded) {
      setExpanded(false);
      opened.current = false;
      props.close();
      return;
    }
    setExpanded(true);
    opened.current = true;
    props.open();
  };
  const retry = () => {
    if (state.errorPage === "next") props.more();
    else props.open();
  };
  const restore2 = (itemId2, anchor) => {
    const root = archiveRootOf(anchor);
    const { left, right, top, bottom } = anchor.getBoundingClientRect();
    void props.restore(itemId2).then((restored) => {
      if (!restored) return;
      swallowClicks(root, { left, right, top, bottom });
      if (props.focusRestored === void 0) setPendingFocus(itemId2);
      else props.focusRestored(itemId2);
    });
  };
  const notice = state.loadError === null ? null : /* @__PURE__ */ (0, import_jsx_runtime11.jsxs)("div", { className: archive_default.notice, role: "alert", children: [
    archiveFailureMessage(props.t, state.loadError, "", "load"),
    " ",
    /* @__PURE__ */ (0, import_jsx_runtime11.jsx)("button", { type: "button", className: archive_default.action, onClick: retry, children: props.t("archive.retry") })
  ] });
  return /* @__PURE__ */ (0, import_jsx_runtime11.jsxs)("section", { className: archive_default.archive, "aria-label": page ? props.t("archive.pageLabel") : props.t("archive.label"), children: [
    /* @__PURE__ */ (0, import_jsx_runtime11.jsx)(
      "button",
      {
        type: "button",
        className: archive_default.disclosure,
        "data-archive-disclosure": props.scope.kind,
        "data-archive-scope": props.scope.sessionId ?? "",
        "aria-expanded": expanded,
        onClick: toggle,
        children: page ? props.t("archive.pageCounted", { count: state.total }) : props.t("archive.counted", { count: state.total })
      }
    ),
    expanded && /* @__PURE__ */ (0, import_jsx_runtime11.jsxs)("div", { className: archive_default.body, children: [
      state.status === "loading" && state.items.length === 0 && /* @__PURE__ */ (0, import_jsx_runtime11.jsxs)("div", { role: "status", "aria-label": props.t("archive.loading"), children: [
        /* @__PURE__ */ (0, import_jsx_runtime11.jsx)("div", { className: archive_default.skeleton }),
        /* @__PURE__ */ (0, import_jsx_runtime11.jsx)("div", { className: archive_default.skeleton })
      ] }),
      notice,
      groups.map((group) => /* @__PURE__ */ (0, import_jsx_runtime11.jsxs)("section", { className: archive_default.threadGroup, style: depthStyle(group.depth), children: [
        page && /* @__PURE__ */ (0, import_jsx_runtime11.jsx)("h3", { className: archive_default.threadTitle, children: group.title }),
        group.items.map((record) => /* @__PURE__ */ (0, import_jsx_runtime11.jsx)(
          ArchivedRow,
          {
            record,
            letter: props.letterFor(record.sessionId),
            page,
            t: props.t,
            labels,
            openItem: props.openItem,
            openFile: props.openFile,
            openExternalLink: props.openExternalLink,
            state,
            onRestore: restore2
          },
          record.id
        ))
      ] }, group.sessionId)),
      !page && state.items.map((record) => /* @__PURE__ */ (0, import_jsx_runtime11.jsx)(
        ArchivedRow,
        {
          record,
          letter: props.letterFor(record.sessionId),
          page: false,
          t: props.t,
          labels,
          openFile: props.openFile,
          openExternalLink: props.openExternalLink,
          state,
          onRestore: restore2
        },
        record.id
      )),
      state.status === "loading" && state.items.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime11.jsx)("div", { role: "status", children: props.t("archive.loading") }),
      state.nextCursor !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime11.jsx)("button", { type: "button", className: archive_default.more, "aria-busy": state.loadingMore, disabled: state.loadingMore, onClick: props.more, children: props.t("archive.more") })
    ] })
  ] });
}

// src/client/shared/ViewCount.tsx
var import_jsx_runtime12 = require("react/jsx-runtime");
function ViewCount({ kind, children }) {
  return /* @__PURE__ */ (0, import_jsx_runtime12.jsx)("p", { className: `${ItemMarkdown_default.piece} ${ItemMarkdown_default.count}`, "data-view-count": kind, children });
}

// src/client/decisions/DecisionItem.tsx
var import_react14 = require("react");

// src/client/decisions/OptionBox.tsx
var import_react13 = require("react");
var import_client5 = require("@deepseek-ai/dsh-client-ui-primitives/client");

// src/client/shared/InlineInput.module.css
var InlineInput_default = {
  box: "InlineInput_box",
  area: "InlineInput_area",
  send: "InlineInput_send",
  spinner: "InlineInput_spinner",
  spin: "InlineInput_spin"
};

// src/client/shared/useAutoGrow.ts
var import_react12 = require("react");
function useAutoGrow(area, text) {
  (0, import_react12.useLayoutEffect)(() => {
    const element = area.current;
    element.style.height = "auto";
    element.style.height = `${element.scrollHeight}px`;
  }, [area, text]);
}

// src/client/decisions/OptionBox.tsx
var import_jsx_runtime13 = require("react/jsx-runtime");
function OptionBox(props) {
  const text = props.value.trim();
  const images3 = useImageInput(props.imagesKey, props.sessionId);
  const area = (0, import_react13.useRef)(null);
  const dictation = useInlineDictation({ area, value: props.value, onChange: props.onChange, disabled: props.busy });
  const sending = props.sending === true;
  const blocked = props.busy || images3.blocking || dictation.blocking || text === "" && images3.images.length === 0;
  useAutoGrow(area, props.value);
  return /* @__PURE__ */ (0, import_jsx_runtime13.jsxs)(
    "form",
    {
      className: InlineInput_default.box,
      "data-box": props.box,
      "data-sending": sending ? "true" : void 0,
      "data-dimmed": props.dimmed === true ? "true" : void 0,
      ...images3.boxProps,
      onSubmit: (event) => {
        event.preventDefault();
        if (blocked) return;
        void props.onSend(text, images3.images).then((recorded) => {
          if (recorded) images3.clear();
        });
      },
      children: [
        images3.strip,
        /* @__PURE__ */ (0, import_jsx_runtime13.jsx)(
          "textarea",
          {
            ref: area,
            className: InlineInput_default.area,
            rows: 1,
            value: props.value,
            placeholder: props.placeholder,
            "aria-label": props.placeholder,
            readOnly: props.busy,
            ...images3.areaProps,
            onChange: (event) => {
              props.onChange(event.target.value);
            },
            onKeyDown: (event) => {
              if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing || Reflect.get(event.nativeEvent, "keyCode") === 229) return;
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }
          }
        ),
        images3.button,
        dictation.button,
        /* @__PURE__ */ (0, import_jsx_runtime13.jsx)("button", { type: "submit", className: InlineInput_default.send, "aria-label": props.sendLabel, disabled: blocked, children: sending && props.box === "answer" ? /* @__PURE__ */ (0, import_jsx_runtime13.jsx)(import_client5.IconLoadingOutlineRegular, { className: InlineInput_default.spinner }) : /* @__PURE__ */ (0, import_jsx_runtime13.jsx)("svg", { viewBox: "0 0 16 16", width: "16", height: "16", "aria-hidden": "true", children: /* @__PURE__ */ (0, import_jsx_runtime13.jsx)("path", { d: "M8 13V3M3.5 7.5 8 3l4.5 4.5", fill: "none", stroke: "currentColor", strokeWidth: "1.5", strokeLinecap: "round", strokeLinejoin: "round" }) }) }),
        dictation.notice
      ]
    }
  );
}

// src/client/decisions/FollowUps.tsx
var import_jsx_runtime14 = require("react/jsx-runtime");
function FollowUps(props) {
  const { item, label, markdown, t, archive } = props;
  const answered = answeredEntries(item.followUps);
  const focus = useFollowUpFocus(item.id);
  const running = props.threadRunning === true;
  return /* @__PURE__ */ (0, import_jsx_runtime14.jsxs)("section", { "data-follow-ups": "", children: [
    markdown.followUps.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime14.jsx)(ItemMarkdown, { text: markdown.followUpsLabel, labels: props.labels }),
    markdown.followUps.map((entry) => {
      const entryLabel = `${label}.${entry.index}`;
      const source = item.followUps.find((candidate) => candidate.index === entry.index);
      const hasAnswer = answered.has(entry.index);
      const speakable = source.answer !== void 0;
      return /* @__PURE__ */ (0, import_jsx_runtime14.jsxs)(
        "div",
        {
          className: archive !== void 0 || speakable ? decisions_default.followUpWithControl : decisions_default.followUp,
          "data-follow-up": entry.index,
          "data-follow-up-item": `${item.id}:${entry.index}`,
          children: [
            (archive !== void 0 || speakable) && /* @__PURE__ */ (0, import_jsx_runtime14.jsxs)("div", { className: decisions_default.entryControls, children: [
              speakable && /* @__PURE__ */ (0, import_jsx_runtime14.jsx)(ReadAloudButton, { sessionId: item.sessionId, itemId: item.id, entryIndex: entry.index, label: entryLabel }),
              archive !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime14.jsx)(
                ArchiveButton,
                {
                  itemId: item.id,
                  entryIndex: entry.index,
                  label: entryLabel,
                  t,
                  pending: archive.pendingIndex === entry.index,
                  onArchive: () => archive.onArchive(entry.index, entryLabel),
                  onEmpty: focus.focusArchive
                }
              )
            ] }),
            /* @__PURE__ */ (0, import_jsx_runtime14.jsx)(
              EntryText,
              {
                question: entry.question,
                sessionId: item.sessionId,
                labels: props.labels,
                images: source.images,
                answerImages: source.answerImages,
                answer: hasAnswer ? entry.answer : void 0
              }
            ),
            shouldShowWaitingStatus(hasAnswer, source.delivery, running, props.threadArchived === true) && /* @__PURE__ */ (0, import_jsx_runtime14.jsx)(WaitingStatus, { stage: source.delivery?.stage, running, t })
          ]
        },
        entry.index
      );
    }),
    /* @__PURE__ */ (0, import_jsx_runtime14.jsx)(
      OptionBox,
      {
        box: "follow-up",
        value: props.draft,
        onChange: props.onDraft,
        imagesKey: props.imagesKey,
        sessionId: item.sessionId,
        placeholder: t("decisions.followUpBox"),
        sendLabel: t("decisions.send"),
        busy: props.busy,
        sending: props.sending === true,
        dimmed: props.busy && props.sending !== true,
        onSend: props.onAsk
      }
    ),
    /* @__PURE__ */ (0, import_jsx_runtime14.jsx)(
      ArchivedFollowUps,
      {
        item,
        label,
        t,
        labels: props.labels,
        onRestore: archive?.onRestore,
        onRestored: focus.focusRestored
      }
    )
  ] });
}

// src/client/shared/timeZone.ts
function browserTimeZone() {
  return new Intl.DateTimeFormat().resolvedOptions().timeZone;
}

// src/client/decisions/item-actions.ts
function itemOperations(item, deps) {
  const { actions, from: from2, onUi } = deps;
  const answer2 = async (pending, choice) => {
    onUi({ pending, notice: null, noticeText: void 0 });
    const result2 = await actions.answer({ itemId: item.id, revision: item.revision, from: from2, clientTimeZone: browserTimeZone(), ...choice });
    if (!result2.ok) {
      onUi({ pending: null, notice: "failed", noticeText: sendFailureText(result2.error, deps.t) });
      return false;
    }
    const { outcome } = result2.value;
    onUi({ pending: null, record: result2.value.item, notice: outcome === "stale" || outcome === "archived" ? outcome : null });
    return outcome === "recorded";
  };
  return {
    answerOption: (letter2) => answer2(`option:${letter2}`, { option: letter2 }),
    answerText: (text, images3) => answer2("text", { text, ...images3.length === 0 ? {} : { images: images3 } }),
    followUp: async (text, images3) => {
      onUi({ pending: "followUp", notice: null, noticeText: void 0 });
      const result2 = await actions.followUp({
        itemId: item.id,
        text,
        ...images3.length === 0 ? {} : { images: images3 },
        from: from2,
        clientTimeZone: browserTimeZone()
      });
      if (!result2.ok) {
        onUi({ pending: null, notice: "failed", noticeText: sendFailureText(result2.error, deps.t) });
        return false;
      }
      const { outcome } = result2.value;
      const record = result2.value.item?.kind === "decision" ? { record: result2.value.item } : {};
      onUi({ pending: null, ...record, notice: outcome === "archived" ? "archived" : null });
      return outcome === "recorded";
    },
    retract: async (answerId2) => {
      onUi({ pending: "retract", notice: null });
      const result2 = await actions.cancelAnswer({ itemId: item.id, answerId: answerId2 });
      onUi(result2.ok ? { pending: null, record: result2.value.item } : { pending: null, notice: "failed" });
    },
    archive: async () => {
      onUi({ pending: "archive", notice: null, noticeText: void 0, noticeLabel: void 0 });
      try {
        const result2 = await actions.archive({ itemId: item.id });
        if (!result2.ok) {
          onUi({ pending: null, notice: "archive-failed", noticeText: result2.error.code });
          return false;
        }
      } catch (error) {
        onUi({ pending: null, notice: "archive-failed", noticeText: archiveFailureCode(error) });
        return false;
      }
      onUi({ pending: null });
      return true;
    },
    archiveFollowUp: async (entryIndex, entryLabel) => {
      onUi({ pending: `archiveFollowUp:${entryIndex}`, notice: null, noticeText: void 0, noticeLabel: void 0 });
      try {
        const result2 = await actions.archiveEntry({ itemId: item.id, entryIndex });
        if (!result2.ok) {
          onUi({ pending: null, notice: "archive-failed", noticeText: result2.error.code, noticeLabel: entryLabel });
          return false;
        }
        onUi({ pending: null, record: result2.value });
      } catch (error) {
        onUi({ pending: null, notice: "archive-failed", noticeText: archiveFailureCode(error), noticeLabel: entryLabel });
        return false;
      }
      return true;
    },
    restoreFollowUp: async (entryIndex) => {
      try {
        const result2 = await actions.restore({ itemId: item.id, entryIndex });
        if (!result2.ok) return { ok: false, code: result2.error.code };
        onUi({ pending: null, record: result2.value });
        return { ok: true };
      } catch (error) {
        return { ok: false, code: archiveFailureCode(error) };
      }
    }
  };
}

// src/client/decisions/OptionList.tsx
var import_client6 = require("@deepseek-ai/dsh-client-ui-primitives/client");
var import_jsx_runtime15 = require("react/jsx-runtime");
function OptionList(props) {
  const { item, t } = props;
  const busy = props.pending !== null;
  return /* @__PURE__ */ (0, import_jsx_runtime15.jsxs)("ul", { className: decisions_default.options, children: [
    item.options.map((option) => {
      const selected = props.pending === `option:${option.letter}`;
      const onClick = (event) => {
        if (busy || event.detail > 1) return;
        if (event.target instanceof Element && event.target.closest("a, button") !== null) return;
        props.onOption(option.letter);
      };
      const onKeyDown = (event) => {
        if (event.target !== event.currentTarget || event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        if (!busy) props.onOption(option.letter);
      };
      return /* @__PURE__ */ (0, import_jsx_runtime15.jsx)("li", { className: decisions_default.optionRow, children: /* @__PURE__ */ (0, import_jsx_runtime15.jsxs)(
        "div",
        {
          role: "button",
          tabIndex: 0,
          className: decisions_default.option,
          "data-option": option.letter,
          "aria-disabled": busy,
          "aria-busy": selected,
          "data-dimmed": busy && !selected ? "true" : void 0,
          onClick,
          onKeyDown,
          children: [
            /* @__PURE__ */ (0, import_jsx_runtime15.jsxs)("span", { className: decisions_default.letter, "data-loading": selected ? "true" : void 0, children: [
              /* @__PURE__ */ (0, import_jsx_runtime15.jsxs)("span", { className: decisions_default.letterText, children: [
                "(",
                /* @__PURE__ */ (0, import_jsx_runtime15.jsx)("span", { "data-option-char": "", children: option.letter }),
                ")"
              ] }),
              selected && /* @__PURE__ */ (0, import_jsx_runtime15.jsx)(import_client6.IconLoadingOutlineRegular, { className: decisions_default.letterSpinner })
            ] }),
            /* @__PURE__ */ (0, import_jsx_runtime15.jsx)("div", { className: decisions_default.optionText, children: /* @__PURE__ */ (0, import_jsx_runtime15.jsx)(ItemMarkdown, { text: /^[ \t]{0,3}(?:`{3}|~{3})/mu.test(option.text) ? verbatim(option.text) : withoutHeadings(option.text), labels: props.labels }) })
          ]
        }
      ) }, option.letter);
    }),
    /* @__PURE__ */ (0, import_jsx_runtime15.jsx)("li", { className: decisions_default.optionRow, children: /* @__PURE__ */ (0, import_jsx_runtime15.jsx)(
      OptionBox,
      {
        box: "answer",
        value: props.draft,
        onChange: props.onDraft,
        imagesKey: props.imagesKey,
        sessionId: item.sessionId,
        placeholder: t("decisions.optionBox"),
        sendLabel: t("decisions.send"),
        busy,
        sending: props.pending === "text",
        dimmed: busy && props.pending !== "text",
        onSend: props.onText
      }
    ) })
  ] });
}

// src/client/decisions/DecisionItem.tsx
var import_jsx_runtime16 = require("react/jsx-runtime");
var NOTICE_KEY = {
  stale: "decisions.notice.stale",
  archived: "decisions.notice.archived",
  failed: "decisions.notice.failed"
};
function DecisionItem(props) {
  const { item, label, t, ui, labels, collapseReveal } = props;
  const [optionDraft, setOptionDraft] = usePersistedDraft(`decision.option.${item.id}`);
  const [followDraft, setFollowDraft] = usePersistedDraft(`decision.followUp.${item.id}`);
  const [archived, setArchived] = (0, import_react14.useState)(false);
  const marker = markerOf(item);
  const words = (0, import_react14.useMemo)(() => decisionWords(t), [t]);
  const markdown = decisionMarkdown(item, label, words);
  const operations = itemOperations(item, { actions: props.requests, from: props.from, onUi: props.onUi, t });
  const busy = ui.pending !== null;
  const place = marker.kind === "open" ? "open" : "marker";
  const article = (0, import_react14.useRef)(null);
  const shownPlace = (0, import_react14.useRef)(place);
  useHeldTop(article, props.from === "view" ? place : "page");
  (0, import_react14.useLayoutEffect)(() => {
    if (marker.kind === "answered") collapseReveal?.shown(article.current);
    else if (marker.kind === "settled") collapseReveal?.settled();
    else collapseReveal?.reopened();
  }, [marker.kind, collapseReveal]);
  const acted = (0, import_react14.useRef)(false);
  (0, import_react14.useEffect)(() => {
    const swapped = shownPlace.current !== place;
    shownPlace.current = place;
    if (busy) {
      acted.current = true;
      return;
    }
    const refocus = swapped && acted.current;
    acted.current = false;
    const shown = article.current;
    const focused = document.activeElement;
    if (!refocus || focused !== document.body && !shown.contains(focused)) return;
    shown.querySelector("button, [data-option]")?.focus();
  }, [place, busy]);
  const cancelSwallow = (0, import_react14.useRef)(() => {
  });
  (0, import_react14.useEffect)(() => () => {
    cancelSwallow.current();
  }, []);
  const notice = ui.notice !== null && /* @__PURE__ */ (0, import_jsx_runtime16.jsx)("div", { className: decisions_default.notice, role: "alert", children: ui.notice === "archive-failed" ? archiveFailureMessage(t, ui.noticeText, ui.noticeLabel ?? label, "archive") : ui.noticeText ?? t(NOTICE_KEY[ui.notice]) });
  const archivable = props.requests.archiveSupported && props.threadArchived !== true;
  const readAloud = useReadAloudSupport();
  const stopSpeech = () => {
    readAloud?.stopItem(item.sessionId, item.id, item.followUps.map((entry) => entry.index));
  };
  const archivingIndex = ui.pending?.startsWith("archiveFollowUp:") ? Number(ui.pending.slice("archiveFollowUp:".length)) : void 0;
  const shell = (state, children) => /* @__PURE__ */ (0, import_jsx_runtime16.jsxs)(
    "article",
    {
      ref: article,
      className: decisions_default.item,
      "data-decision": label,
      "data-item-id": item.id,
      "data-state": state,
      "data-archivable": props.requests.archiveSupported && props.threadArchived !== true && state === "open" ? "" : void 0,
      children: [
        children,
        notice
      ]
    }
  );
  if (archived || marker.kind === "settled") return null;
  if (marker.kind === "answered") {
    return shell("answered", /* @__PURE__ */ (0, import_jsx_runtime16.jsxs)(import_jsx_runtime16.Fragment, { children: [
      /* @__PURE__ */ (0, import_jsx_runtime16.jsx)(
        AnswerMarker,
        {
          answer: marker.answer,
          label,
          t,
          busy,
          separateParts: collapseReveal !== void 0,
          onRetract: (answer2) => {
            void operations.retract(answer2.id);
          }
        }
      ),
      /* @__PURE__ */ (0, import_jsx_runtime16.jsx)(ImageStrip, { sessionId: item.sessionId, images: marker.answer.images })
    ] }));
  }
  const sent = () => {
    cancelSwallow.current();
    cancelSwallow.current = swallowClicks(article.current);
  };
  return shell("open", /* @__PURE__ */ (0, import_jsx_runtime16.jsxs)(import_jsx_runtime16.Fragment, { children: [
    /* @__PURE__ */ (0, import_jsx_runtime16.jsxs)("div", { className: decisions_default.itemControls, "data-item-controls": "", children: [
      /* @__PURE__ */ (0, import_jsx_runtime16.jsx)(ReadAloudButton, { sessionId: item.sessionId, itemId: item.id, label }),
      props.requests.archiveSupported && props.threadArchived !== true && /* @__PURE__ */ (0, import_jsx_runtime16.jsx)(
        ArchiveButton,
        {
          itemId: item.id,
          label,
          t,
          pending: ui.pending === "archive",
          onArchive: async () => {
            const archived2 = await operations.archive();
            if (archived2) {
              stopSpeech();
              setArchived(true);
              props.onRemoved?.();
            }
            return archived2;
          },
          onEmpty: props.onEmptyArchive
        }
      )
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime16.jsx)(ItemMarkdown, { text: joined([
      markdown.heading,
      markdown.comment,
      markdown.context,
      collapseReveal === void 0 ? `**${words.options}**` : void 0
    ]), labels, headed: true }),
    collapseReveal !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime16.jsxs)("p", { className: decisions_default.optionsHeading, children: [
      /* @__PURE__ */ (0, import_jsx_runtime16.jsx)("span", { className: decisions_default.optionsLabel, "data-options-label": "", children: label }),
      " ",
      /* @__PURE__ */ (0, import_jsx_runtime16.jsx)("strong", { children: words.options })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime16.jsx)(
      OptionList,
      {
        item,
        t,
        labels,
        pending: ui.pending,
        draft: optionDraft,
        onDraft: setOptionDraft,
        imagesKey: `decision.option.${item.id}.images`,
        onOption: (letter2) => {
          sent();
          stopSpeech();
          collapseReveal?.start(article.current, { kind: "option", letter: letter2 });
          void operations.answerOption(letter2).then((recorded) => {
            if (!recorded) collapseReveal?.cancel();
          });
        },
        onText: async (text, images3) => {
          sent();
          stopSpeech();
          collapseReveal?.start(article.current, { kind: "text" });
          const recorded = await operations.answerText(text, images3);
          if (recorded) setOptionDraft("");
          else collapseReveal?.cancel();
          return recorded;
        }
      }
    ),
    markdown.drafts !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime16.jsx)(ItemMarkdown, { text: markdown.drafts, labels }),
    /* @__PURE__ */ (0, import_jsx_runtime16.jsx)(
      FollowUps,
      {
        item,
        label,
        markdown,
        t,
        labels,
        draft: followDraft,
        onDraft: setFollowDraft,
        imagesKey: `decision.followUp.${item.id}.images`,
        busy,
        sending: ui.pending === "followUp",
        threadRunning: props.threadRunning,
        threadArchived: props.threadArchived,
        onAsk: async (text, images3) => {
          const recorded = await operations.followUp(text, images3);
          if (recorded) setFollowDraft("");
          return recorded;
        },
        archive: archivable ? {
          pendingIndex: archivingIndex,
          onArchive: async (entryIndex, entryLabel) => {
            const archived2 = await operations.archiveFollowUp(entryIndex, entryLabel);
            if (archived2) readAloud?.stopEntry(item.sessionId, item.id, entryIndex);
            return archived2;
          },
          onRestore: operations.restoreFollowUp
        } : void 0
      }
    ),
    /* @__PURE__ */ (0, import_jsx_runtime16.jsx)(ItemMarkdown, { text: markdown.recommendation, labels })
  ] }));
}

// src/client/decisions/view-store.ts
var import_dsh_client_store3 = require("@deepseek-ai/dsh-client-store");
var IDLE_ITEM = { pending: null, notice: null, record: null };
function createDecisionsViewStore() {
  return (0, import_dsh_client_store3.defineStore)({
    init: () => ({ items: {} }),
    actions: {
      setItem: (draft, itemId2, patch) => {
        draft.items[itemId2] = { ...IDLE_ITEM, ...draft.items[itemId2], ...patch };
      }
    }
  });
}
function latestRecord(fetched, returned) {
  return returned !== null && returned !== void 0 && returned.updatedAt >= fetched.updatedAt ? returned : fetched;
}

// src/client/decisions/DecisionsView.tsx
var import_jsx_runtime17 = require("react/jsx-runtime");
var SKELETON_ROWS = [0, 1, 2];
function DecisionsView(props) {
  const { t, sessionId: sessionId2, requests } = props;
  const bodies = props.useBodies((state) => state);
  const hasArchives = props.useArchive?.(hasArchivedItems);
  const openCount = props.useCatalog((state) => listedOpenDecisions(state, sessionId2).length);
  const stale = props.useCatalog((state) => state.status === "error");
  const threadArchived = props.useWorkspaces?.((state) => state.archivedSessionIds.includes(sessionId2)) ?? false;
  const threadRunning = props.useSessionStatus((state) => state.get(sessionId2)?.running === true);
  const autoEnabled = props.useWorkspaces?.(
    (state) => state.sessionParents?.[sessionId2] === void 0 || (state.detachedSessionIds ?? []).includes(sessionId2)
  ) ?? false;
  const title = props.useTitle((value) => value);
  const toolbar = props.useToolbar((entries) => entries);
  const panels = props.usePanels((entries) => entries);
  const ui = props.useStore((state) => state.items);
  const [enableFailed, setEnableFailed] = (0, import_react15.useState)(false);
  const [titleHover, setTitleHover] = (0, import_react15.useState)(false);
  const labels = (0, import_react15.useMemo)(() => itemMarkdownLabels({
    copy: t("decisions.markdown.copy"),
    copied: t("decisions.markdown.copied"),
    code: t("decisions.markdown.code"),
    wrap: t("decisions.markdown.wrap"),
    unwrap: t("decisions.markdown.unwrap"),
    footnotes: t("decisions.markdown.footnotes")
  }), [t]);
  const archiveFocus = useArchiveFocus(sessionId2);
  const view = bodies.view;
  const all = (0, import_react15.useMemo)(() => (view?.items ?? []).map((item) => item.kind === "decision" ? latestRecord(item, ui[item.id]?.record) : item), [view, ui]);
  const items = listedDecisions(all);
  const retry = /* @__PURE__ */ (0, import_jsx_runtime17.jsx)("button", { type: "button", className: decisions_default.button, onClick: props.refresh, children: t("decisions.retry") });
  const enable = () => {
    setEnableFailed(false);
    void requests.enable(sessionId2).then((result2) => {
      if (!result2.ok) setEnableFailed(true);
    });
  };
  const list = () => {
    if (view === void 0) {
      if (bodies.status === "error") return /* @__PURE__ */ (0, import_jsx_runtime17.jsx)("div", { className: decisions_default.chrome, children: /* @__PURE__ */ (0, import_jsx_runtime17.jsxs)("div", { className: decisions_default.notice, role: "alert", children: [
        t("decisions.loadError"),
        " ",
        retry
      ] }) });
      return /* @__PURE__ */ (0, import_jsx_runtime17.jsx)("div", { className: decisions_default.chrome, role: "status", "aria-label": t("decisions.loading"), children: SKELETON_ROWS.map((row) => /* @__PURE__ */ (0, import_jsx_runtime17.jsx)("div", { className: decisions_default.skeleton }, row)) });
    }
    const letter2 = view.thread?.letters.decision ?? "D";
    if (items.length === 0 && view.thread?.enabled !== true && !autoEnabled && view.items.length === 0) {
      return /* @__PURE__ */ (0, import_jsx_runtime17.jsxs)("div", { className: `${decisions_default.chrome} ${decisions_default.unused}`, children: [
        /* @__PURE__ */ (0, import_jsx_runtime17.jsx)("p", { children: t("decisions.notUsed") }),
        /* @__PURE__ */ (0, import_jsx_runtime17.jsx)("button", { type: "button", className: decisions_default.button, onClick: enable, children: t("decisions.enable") }),
        enableFailed && /* @__PURE__ */ (0, import_jsx_runtime17.jsx)("div", { className: decisions_default.notice, role: "alert", children: t("decisions.enableError") })
      ] });
    }
    return /* @__PURE__ */ (0, import_jsx_runtime17.jsxs)(import_jsx_runtime17.Fragment, { children: [
      bodies.status === "error" && /* @__PURE__ */ (0, import_jsx_runtime17.jsx)("div", { className: decisions_default.chrome, children: /* @__PURE__ */ (0, import_jsx_runtime17.jsxs)("div", { className: decisions_default.notice, role: "alert", children: [
        t("decisions.loadError"),
        " ",
        retry
      ] }) }),
      /* @__PURE__ */ (0, import_jsx_runtime17.jsxs)(ItemDocument, { children: [
        title !== "" && /* @__PURE__ */ (0, import_jsx_runtime17.jsx)("div", { className: decisions_default.title, onPointerEnter: () => {
          setTitleHover(true);
        }, onPointerLeave: () => {
          setTitleHover(false);
        }, children: /* @__PURE__ */ (0, import_jsx_runtime17.jsx)(ItemMarkdown, { text: `# ${t("decisions.title", { title: verbatim(title) })}`, labels }) }),
        items.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime17.jsx)(ViewCount, { kind: "decisions", children: t("decisions.openCount", { count: openCount }) }),
        items.length === 0 && /* @__PURE__ */ (0, import_jsx_runtime17.jsx)(ItemMarkdown, { text: t("decisions.empty"), labels }),
        items.map((item) => /* @__PURE__ */ (0, import_jsx_runtime17.jsx)(
          DecisionItem,
          {
            item,
            label: `${letter2}${item.number}`,
            t,
            labels,
            from: "view",
            ui: ui[item.id] ?? IDLE_ITEM,
            onUi: (patch) => {
              props.actions.setItem(item.id, patch);
            },
            requests,
            onEmptyArchive: archiveFocus.focusArchive,
            threadArchived,
            threadRunning
          },
          item.id
        )),
        hasArchives && /* @__PURE__ */ (0, import_jsx_runtime17.jsx)(
          ArchivedItems,
          {
            scope: { kind: "decision", sessionId: sessionId2 },
            useArchive: props.useArchive,
            open: props.openArchive,
            close: props.closeArchive,
            more: props.moreArchive,
            restore: props.restoreArchive,
            t,
            letterFor: () => letter2,
            openFile: props.openFileThread,
            openExternalLink: props.openExternalLink,
            focusRestored: archiveFocus.focusRestored
          }
        )
      ] })
    ] });
  };
  const runtime = {
    catalog: props.useCatalog,
    sessions: props.useSessions,
    workspaces: props.useWorkspaces,
    statuses: props.useSessionStatus,
    bodies: props.useThreadBodies,
    includeReports: props.useReportPreferences,
    archives: props.useArchives,
    setIncludeReports: props.setIncludeReports,
    requests,
    refresh: props.refreshThread,
    openItem: props.openItem,
    focusArchive: archiveFocus.focusArchive,
    focusRestored: archiveFocus.focusRestored,
    openArchive: props.openThreadArchive,
    closeArchive: props.closeThreadArchive,
    moreArchive: props.moreThreadArchive,
    restoreArchive: props.restoreThreadArchive,
    openFile: props.openFileThread,
    openExternalLink: props.openExternalLink,
    t
  };
  return /* @__PURE__ */ (0, import_jsx_runtime17.jsx)(ImagesProvider, { support: requests.images, t, children: /* @__PURE__ */ (0, import_jsx_runtime17.jsx)(ReadAloudProvider, { support: requests.readAloud, t, children: /* @__PURE__ */ (0, import_jsx_runtime17.jsx)(DictationProvider, { transcribe: requests.transcribe, t, children: /* @__PURE__ */ (0, import_jsx_runtime17.jsx)(ItemMarkdownScope, { openFile: props.openFile, openExternalLink: props.openExternalLink, children: /* @__PURE__ */ (0, import_jsx_runtime17.jsx)("div", { ref: archiveFocus.root, className: decisions_default.root, "data-decisions-view": "", children: /* @__PURE__ */ (0, import_jsx_runtime17.jsx)("div", { className: decisions_default.scroll, children: /* @__PURE__ */ (0, import_jsx_runtime17.jsxs)("div", { className: decisions_default.column, "data-titled": title === "" ? void 0 : "", "data-title-hover": titleHover ? "true" : void 0, children: [
    toolbar.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime17.jsx)("div", { className: `${decisions_default.chrome} ${decisions_default.toolbar}`, children: toolbar.map(({ id, value: Control }) => /* @__PURE__ */ (0, import_jsx_runtime17.jsx)(Control, { sessionId: sessionId2, view: "decisions", runtime }, id)) }),
    stale && /* @__PURE__ */ (0, import_jsx_runtime17.jsx)("div", { className: decisions_default.chrome, children: /* @__PURE__ */ (0, import_jsx_runtime17.jsx)("div", { className: decisions_default.notice, role: "status", children: t("decisions.stale") }) }),
    list(),
    /* @__PURE__ */ (0, import_jsx_runtime17.jsx)("div", { className: decisions_default.chrome, children: panels.map(({ id, value: Panel }) => /* @__PURE__ */ (0, import_jsx_runtime17.jsx)(Panel, { sessionId: sessionId2, view: "decisions", runtime }, id)) })
  ] }) }) }) }) }) }) });
}

// src/client/decisions/mount.ts
var mountDecisionsArea = (ctx, deps) => {
  const t = ctx.locale.bind("decisions");
  const openFile = createOpenFile(ctx);
  const store = createDecisionsViewStore();
  const reports = createReportPreferenceStore();
  ctx.effect(() => deps.catalog.start(), "decisions: catalog");
  ctx.slots.inject("conversation.view", () => ctx.slots.register({
    name: "conversation.view",
    id: "decisions",
    order: VIEW_ORDER.decisions,
    locale: "decisions",
    store,
    label: () => t("view.decisions"),
    inject: (sessionId2) => ({
      hooks: {
        catalog: deps.catalog.state,
        bodies: deps.bodies.of(sessionId2),
        title: {
          getSnapshot: () => ctx.sessions.list.getSnapshot().byId[sessionId2]?.title ?? "",
          subscribe: (listener) => ctx.sessions.list.subscribe(listener)
        },
        toolbar: deps.extensions.toolbar.entries,
        panels: deps.extensions.panels.entries,
        archive: deps.archives.of({ kind: "decision", sessionId: sessionId2 }),
        reportPreferences: reports.state
      },
      keyedHooks: {
        threadBodies: (key) => deps.bodies.of(SessionId(key)),
        archives: (key) => deps.archives.of({ kind: "decision", sessionId: SessionId(key) })
      },
      setIncludeReports: (included) => {
        reports.set(sessionId2, included);
      },
      openFile: openFile(sessionId2),
      openFileThread: (id, path, options) => {
        openFile(id)(path, options);
      },
      openItem: deps.openItem,
      openExternalLink: (url) => {
        window.open(url, "_blank", "noopener,noreferrer");
      },
      requests: deps.actions,
      refresh: () => {
        deps.bodies.refresh(sessionId2);
      },
      openArchive: () => {
        deps.archives.open({ kind: "decision", sessionId: sessionId2 });
      },
      closeArchive: () => {
        deps.archives.close({ kind: "decision", sessionId: sessionId2 });
      },
      moreArchive: () => {
        deps.archives.more({ kind: "decision", sessionId: sessionId2 });
      },
      restoreArchive: (itemId2) => deps.archives.restore({ kind: "decision", sessionId: sessionId2 }, itemId2),
      refreshThread: (id) => {
        deps.bodies.refresh(id);
      },
      openThreadArchive: (id) => {
        deps.archives.open({ kind: "decision", sessionId: id });
      },
      closeThreadArchive: (id) => {
        deps.archives.close({ kind: "decision", sessionId: id });
      },
      moreThreadArchive: (id) => {
        deps.archives.more({ kind: "decision", sessionId: id });
      },
      restoreThreadArchive: (id, itemId2) => deps.archives.restore({ kind: "decision", sessionId: id }, itemId2)
    })
  }, DecisionsView));
};

// src/client/extensions.ts
function createExtensionPoint() {
  let registered = [];
  let snapshot2 = [];
  const listeners = /* @__PURE__ */ new Set();
  const publish = (next) => {
    registered = next;
    snapshot2 = next;
    for (const listener of listeners) listener();
  };
  const entries = {
    getSnapshot: () => snapshot2,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    }
  };
  return {
    entries,
    register(id, order, value) {
      if (registered.some((entry2) => entry2.id === id)) throw new Error(`decisions: an extension "${id}" is already registered`);
      const entry = { id, order, value };
      const after = registered.findIndex((other) => other.order > order);
      publish(after === -1 ? [...registered, entry] : [...registered.slice(0, after), entry, ...registered.slice(after)]);
      return () => {
        if (registered.includes(entry)) publish(registered.filter((other) => other !== entry));
      };
    }
  };
}
function createViewExtensions() {
  return {
    toolbar: createExtensionPoint(),
    panels: createExtensionPoint()
  };
}

// src/client/locales/archive.ts
var archive_exports = {};
__export(archive_exports, {
  de: () => de,
  en: () => en,
  es: () => es,
  fr: () => fr,
  ja: () => ja,
  pt: () => pt,
  ru: () => ru,
  zh: () => zh
});
var en = {
  "archive.label": "Archived",
  "archive.counted": "Archived ({count})",
  "archive.followUpsLabel": "Archived follow-ups",
  "archive.followUpsCounted": "Archived follow-ups ({count})",
  "archive.pageLabel": "Archived items",
  "archive.pageCounted": "Archived items ({count})",
  "archive.loading": "Loading archived items\u2026",
  "archive.loadError": "Could not load archived items.",
  "archive.thread": "Restore the thread before restoring archived items.",
  "archive.sessionMissing": "This thread no longer exists. Open another thread and try again.",
  "archive.refused": "This item is already archived. Open the archive to restore it.",
  "archive.retry": "Retry",
  "archive.more": "Show more",
  "archive.restore": "Restore {label}",
  "archive.restoreShort": "Restore",
  "archive.action": "Archive {label}",
  "archive.answer": "answer to {label}",
  "archive.failed": "Could not archive {label}. Try again.",
  "archive.failedWithCode": "Could not archive {label} ({code}). Try again.",
  "archive.restoreFailed": "Could not restore {label}. Try again.",
  "archive.reason.done": "Done {time}",
  "archive.reason.closed": "Closed {time}",
  "archive.reason.dropped": "Dropped {time}",
  "archive.reason.user": "Archived {time}"
};
var zh = {
  "archive.label": "\u5DF2\u5F52\u6863",
  "archive.counted": "\u5DF2\u5F52\u6863\uFF08{count}\uFF09",
  "archive.followUpsLabel": "\u5DF2\u5F52\u6863\u8FFD\u95EE",
  "archive.followUpsCounted": "\u5DF2\u5F52\u6863\u8FFD\u95EE\uFF08{count}\uFF09",
  "archive.pageLabel": "\u5DF2\u5F52\u6863\u9879\u76EE",
  "archive.pageCounted": "\u5DF2\u5F52\u6863\u9879\u76EE\uFF08{count}\uFF09",
  "archive.loading": "\u6B63\u5728\u52A0\u8F7D\u5DF2\u5F52\u6863\u9879\u76EE\u2026",
  "archive.loadError": "\u65E0\u6CD5\u52A0\u8F7D\u5DF2\u5F52\u6863\u9879\u76EE\u3002",
  "archive.thread": "\u8BF7\u5148\u6062\u590D\u7EBF\u7A0B\uFF0C\u518D\u6062\u590D\u5DF2\u5F52\u6863\u9879\u76EE\u3002",
  "archive.sessionMissing": "\u6B64\u7EBF\u7A0B\u5DF2\u4E0D\u5B58\u5728\u3002\u8BF7\u6253\u5F00\u53E6\u4E00\u4E2A\u7EBF\u7A0B\u540E\u91CD\u8BD5\u3002",
  "archive.refused": "\u6B64\u9879\u76EE\u5DF2\u5F52\u6863\u3002\u8BF7\u6253\u5F00\u5F52\u6863\u5217\u8868\u6062\u590D\u5B83\u3002",
  "archive.retry": "\u91CD\u8BD5",
  "archive.more": "\u663E\u793A\u66F4\u591A",
  "archive.restore": "\u6062\u590D {label}",
  "archive.restoreShort": "\u6062\u590D",
  "archive.action": "\u5F52\u6863 {label}",
  "archive.answer": "{label} \u7684\u56DE\u7B54",
  "archive.failed": "\u65E0\u6CD5\u5F52\u6863 {label}\uFF0C\u8BF7\u91CD\u8BD5",
  "archive.failedWithCode": "\u65E0\u6CD5\u5F52\u6863 {label}\uFF08{code}\uFF09\uFF0C\u8BF7\u91CD\u8BD5",
  "archive.restoreFailed": "\u65E0\u6CD5\u6062\u590D {label}\uFF0C\u8BF7\u91CD\u8BD5",
  "archive.reason.done": "\u5DF2\u5B8C\u6210 {time}",
  "archive.reason.closed": "\u5DF2\u5173\u95ED {time}",
  "archive.reason.dropped": "\u5DF2\u4E22\u5F03 {time}",
  "archive.reason.user": "\u5DF2\u5F52\u6863 {time}"
};
var ja = {
  "archive.label": "\u30A2\u30FC\u30AB\u30A4\u30D6\u6E08\u307F",
  "archive.counted": "\u30A2\u30FC\u30AB\u30A4\u30D6\u6E08\u307F\uFF08{count}\uFF09",
  "archive.followUpsLabel": "\u30A2\u30FC\u30AB\u30A4\u30D6\u6E08\u307F\u306E\u30D5\u30A9\u30ED\u30FC\u30A2\u30C3\u30D7",
  "archive.followUpsCounted": "\u30A2\u30FC\u30AB\u30A4\u30D6\u6E08\u307F\u306E\u30D5\u30A9\u30ED\u30FC\u30A2\u30C3\u30D7\uFF08{count}\uFF09",
  "archive.pageLabel": "\u30A2\u30FC\u30AB\u30A4\u30D6\u6E08\u307F\u9805\u76EE",
  "archive.pageCounted": "\u30A2\u30FC\u30AB\u30A4\u30D6\u6E08\u307F\u9805\u76EE\uFF08{count}\uFF09",
  "archive.loading": "\u30A2\u30FC\u30AB\u30A4\u30D6\u6E08\u307F\u9805\u76EE\u3092\u8AAD\u307F\u8FBC\u307F\u4E2D\u2026",
  "archive.loadError": "\u30A2\u30FC\u30AB\u30A4\u30D6\u6E08\u307F\u9805\u76EE\u3092\u8AAD\u307F\u8FBC\u3081\u307E\u305B\u3093\u3067\u3057\u305F\u3002",
  "archive.thread": "\u30B9\u30EC\u30C3\u30C9\u3092\u5FA9\u5143\u3057\u3066\u304B\u3089\u3001\u30A2\u30FC\u30AB\u30A4\u30D6\u6E08\u307F\u9805\u76EE\u3092\u5FA9\u5143\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
  "archive.sessionMissing": "\u3053\u306E\u30B9\u30EC\u30C3\u30C9\u306F\u5B58\u5728\u3057\u307E\u305B\u3093\u3002\u5225\u306E\u30B9\u30EC\u30C3\u30C9\u3092\u958B\u3044\u3066\u518D\u8A66\u884C\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
  "archive.refused": "\u3053\u306E\u9805\u76EE\u306F\u3059\u3067\u306B\u30A2\u30FC\u30AB\u30A4\u30D6\u3055\u308C\u3066\u3044\u307E\u3059\u3002\u30A2\u30FC\u30AB\u30A4\u30D6\u3092\u958B\u3044\u3066\u5FA9\u5143\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
  "archive.retry": "\u518D\u8A66\u884C",
  "archive.more": "\u3055\u3089\u306B\u8868\u793A",
  "archive.restore": "{label} \u3092\u5FA9\u5143",
  "archive.restoreShort": "\u5FA9\u5143",
  "archive.action": "{label} \u3092\u30A2\u30FC\u30AB\u30A4\u30D6",
  "archive.answer": "{label} \u3078\u306E\u56DE\u7B54",
  "archive.failed": "{label} \u3092\u30A2\u30FC\u30AB\u30A4\u30D6\u3067\u304D\u307E\u305B\u3093\u3067\u3057\u305F\u3002\u3082\u3046\u4E00\u5EA6\u304A\u8A66\u3057\u304F\u3060\u3055\u3044\u3002",
  "archive.failedWithCode": "{label} \u3092\u30A2\u30FC\u30AB\u30A4\u30D6\u3067\u304D\u307E\u305B\u3093\u3067\u3057\u305F\uFF08{code}\uFF09\u3002\u3082\u3046\u4E00\u5EA6\u304A\u8A66\u3057\u304F\u3060\u3055\u3044\u3002",
  "archive.restoreFailed": "{label} \u3092\u5FA9\u5143\u3067\u304D\u307E\u305B\u3093\u3067\u3057\u305F\u3002\u3082\u3046\u4E00\u5EA6\u304A\u8A66\u3057\u304F\u3060\u3055\u3044\u3002",
  "archive.reason.done": "\u5B8C\u4E86 {time}",
  "archive.reason.closed": "\u30AF\u30ED\u30FC\u30BA {time}",
  "archive.reason.dropped": "\u7834\u68C4 {time}",
  "archive.reason.user": "\u30A2\u30FC\u30AB\u30A4\u30D6 {time}"
};
var es = {
  "archive.label": "Archivado",
  "archive.counted": "Archivado ({count})",
  "archive.followUpsLabel": "Seguimientos archivados",
  "archive.followUpsCounted": "Seguimientos archivados ({count})",
  "archive.pageLabel": "Elementos archivados",
  "archive.pageCounted": "Elementos archivados ({count})",
  "archive.loading": "Cargando elementos archivados\u2026",
  "archive.loadError": "No se pudieron cargar los elementos archivados.",
  "archive.thread": "Restaura el hilo antes de restaurar los elementos archivados.",
  "archive.sessionMissing": "Este hilo ya no existe. Abre otro hilo e int\xE9ntalo de nuevo.",
  "archive.refused": "Este elemento ya est\xE1 archivado. Abre el archivo para restaurarlo.",
  "archive.retry": "Reintentar",
  "archive.more": "Mostrar m\xE1s",
  "archive.restore": "Restaurar {label}",
  "archive.restoreShort": "Restaurar",
  "archive.action": "Archivar {label}",
  "archive.answer": "respuesta a {label}",
  "archive.failed": "No se pudo archivar {label}. Int\xE9ntalo de nuevo.",
  "archive.failedWithCode": "No se pudo archivar {label} ({code}). Int\xE9ntalo de nuevo.",
  "archive.restoreFailed": "No se pudo restaurar {label}. Int\xE9ntalo de nuevo.",
  "archive.reason.done": "Completado {time}",
  "archive.reason.closed": "Cerrado {time}",
  "archive.reason.dropped": "Descartado {time}",
  "archive.reason.user": "Archivado {time}"
};
var fr = {
  "archive.label": "Archiv\xE9",
  "archive.counted": "Archiv\xE9 ({count})",
  "archive.followUpsLabel": "Suivis archiv\xE9s",
  "archive.followUpsCounted": "Suivis archiv\xE9s ({count})",
  "archive.pageLabel": "\xC9l\xE9ments archiv\xE9s",
  "archive.pageCounted": "\xC9l\xE9ments archiv\xE9s ({count})",
  "archive.loading": "Chargement des \xE9l\xE9ments archiv\xE9s\u2026",
  "archive.loadError": "Impossible de charger les \xE9l\xE9ments archiv\xE9s.",
  "archive.thread": "Restaurez le fil avant de restaurer les \xE9l\xE9ments archiv\xE9s.",
  "archive.sessionMissing": "Ce fil n\u2019existe plus. Ouvrez un autre fil et r\xE9essayez.",
  "archive.refused": "Cet \xE9l\xE9ment est d\xE9j\xE0 archiv\xE9. Ouvrez les archives pour le restaurer.",
  "archive.retry": "R\xE9essayer",
  "archive.more": "Afficher plus",
  "archive.restore": "Restaurer {label}",
  "archive.restoreShort": "Restaurer",
  "archive.action": "Archiver {label}",
  "archive.answer": "la r\xE9ponse \xE0 {label}",
  "archive.failed": "Impossible d\u2019archiver {label}. R\xE9essayez.",
  "archive.failedWithCode": "Impossible d\u2019archiver {label} ({code}). R\xE9essayez.",
  "archive.restoreFailed": "Impossible de restaurer {label}. R\xE9essayez.",
  "archive.reason.done": "Termin\xE9 {time}",
  "archive.reason.closed": "Ferm\xE9 {time}",
  "archive.reason.dropped": "Abandonn\xE9 {time}",
  "archive.reason.user": "Archiv\xE9 {time}"
};
var de = {
  "archive.label": "Archiviert",
  "archive.counted": "Archiviert ({count})",
  "archive.followUpsLabel": "Archivierte R\xFCckfragen",
  "archive.followUpsCounted": "Archivierte R\xFCckfragen ({count})",
  "archive.pageLabel": "Archivierte Elemente",
  "archive.pageCounted": "Archivierte Elemente ({count})",
  "archive.loading": "Archivierte Elemente werden geladen\u2026",
  "archive.loadError": "Archivierte Elemente konnten nicht geladen werden.",
  "archive.thread": "Stelle zuerst den Thread wieder her und dann die archivierten Elemente.",
  "archive.sessionMissing": "Dieser Thread existiert nicht mehr. \xD6ffne einen anderen Thread und versuche es erneut.",
  "archive.refused": "Dieses Element ist bereits archiviert. \xD6ffne das Archiv, um es wiederherzustellen.",
  "archive.retry": "Erneut versuchen",
  "archive.more": "Mehr anzeigen",
  "archive.restore": "{label} wiederherstellen",
  "archive.restoreShort": "Wiederherstellen",
  "archive.action": "{label} archivieren",
  "archive.answer": "Antwort auf {label}",
  "archive.failed": "{label} konnte nicht archiviert werden. Versuche es erneut.",
  "archive.failedWithCode": "{label} konnte nicht archiviert werden ({code}). Versuche es erneut.",
  "archive.restoreFailed": "{label} konnte nicht wiederhergestellt werden. Versuche es erneut.",
  "archive.reason.done": "Erledigt {time}",
  "archive.reason.closed": "Geschlossen {time}",
  "archive.reason.dropped": "Verworfen {time}",
  "archive.reason.user": "Archiviert {time}"
};
var ru = {
  "archive.label": "\u0410\u0440\u0445\u0438\u0432",
  "archive.counted": "\u0410\u0440\u0445\u0438\u0432 ({count})",
  "archive.followUpsLabel": "\u0410\u0440\u0445\u0438\u0432\u043D\u044B\u0435 \u0443\u0442\u043E\u0447\u043D\u0435\u043D\u0438\u044F",
  "archive.followUpsCounted": "\u0410\u0440\u0445\u0438\u0432\u043D\u044B\u0435 \u0443\u0442\u043E\u0447\u043D\u0435\u043D\u0438\u044F ({count})",
  "archive.pageLabel": "\u0410\u0440\u0445\u0438\u0432\u043D\u044B\u0435 \u044D\u043B\u0435\u043C\u0435\u043D\u0442\u044B",
  "archive.pageCounted": "\u0410\u0440\u0445\u0438\u0432\u043D\u044B\u0435 \u044D\u043B\u0435\u043C\u0435\u043D\u0442\u044B ({count})",
  "archive.loading": "\u0417\u0430\u0433\u0440\u0443\u0437\u043A\u0430 \u0430\u0440\u0445\u0438\u0432\u043D\u044B\u0445 \u044D\u043B\u0435\u043C\u0435\u043D\u0442\u043E\u0432\u2026",
  "archive.loadError": "\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u0437\u0430\u0433\u0440\u0443\u0437\u0438\u0442\u044C \u0430\u0440\u0445\u0438\u0432\u043D\u044B\u0435 \u044D\u043B\u0435\u043C\u0435\u043D\u0442\u044B.",
  "archive.thread": "\u0421\u043D\u0430\u0447\u0430\u043B\u0430 \u0432\u043E\u0441\u0441\u0442\u0430\u043D\u043E\u0432\u0438\u0442\u0435 \u0442\u0440\u0435\u0434, \u0437\u0430\u0442\u0435\u043C \u0430\u0440\u0445\u0438\u0432\u043D\u044B\u0435 \u044D\u043B\u0435\u043C\u0435\u043D\u0442\u044B.",
  "archive.sessionMissing": "\u042D\u0442\u043E\u0442 \u0442\u0440\u0435\u0434 \u0431\u043E\u043B\u044C\u0448\u0435 \u043D\u0435 \u0441\u0443\u0449\u0435\u0441\u0442\u0432\u0443\u0435\u0442. \u041E\u0442\u043A\u0440\u043E\u0439\u0442\u0435 \u0434\u0440\u0443\u0433\u043E\u0439 \u0442\u0440\u0435\u0434 \u0438 \u043F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u0435 \u043F\u043E\u043F\u044B\u0442\u043A\u0443.",
  "archive.refused": "\u042D\u0442\u043E\u0442 \u044D\u043B\u0435\u043C\u0435\u043D\u0442 \u0443\u0436\u0435 \u0432 \u0430\u0440\u0445\u0438\u0432\u0435. \u041E\u0442\u043A\u0440\u043E\u0439\u0442\u0435 \u0430\u0440\u0445\u0438\u0432, \u0447\u0442\u043E\u0431\u044B \u0432\u043E\u0441\u0441\u0442\u0430\u043D\u043E\u0432\u0438\u0442\u044C \u0435\u0433\u043E.",
  "archive.retry": "\u041F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u044C",
  "archive.more": "\u041F\u043E\u043A\u0430\u0437\u0430\u0442\u044C \u0435\u0449\u0451",
  "archive.restore": "\u0412\u043E\u0441\u0441\u0442\u0430\u043D\u043E\u0432\u0438\u0442\u044C {label}",
  "archive.restoreShort": "\u0412\u043E\u0441\u0441\u0442\u0430\u043D\u043E\u0432\u0438\u0442\u044C",
  "archive.action": "\u0410\u0440\u0445\u0438\u0432\u0438\u0440\u043E\u0432\u0430\u0442\u044C {label}",
  "archive.answer": "\u043E\u0442\u0432\u0435\u0442 \u043D\u0430 {label}",
  "archive.failed": "\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u0430\u0440\u0445\u0438\u0432\u0438\u0440\u043E\u0432\u0430\u0442\u044C {label}. \u041F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u0435 \u043F\u043E\u043F\u044B\u0442\u043A\u0443.",
  "archive.failedWithCode": "\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u0430\u0440\u0445\u0438\u0432\u0438\u0440\u043E\u0432\u0430\u0442\u044C {label} ({code}). \u041F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u0435 \u043F\u043E\u043F\u044B\u0442\u043A\u0443.",
  "archive.restoreFailed": "\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u0432\u043E\u0441\u0441\u0442\u0430\u043D\u043E\u0432\u0438\u0442\u044C {label}. \u041F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u0435 \u043F\u043E\u043F\u044B\u0442\u043A\u0443.",
  "archive.reason.done": "\u0412\u044B\u043F\u043E\u043B\u043D\u0435\u043D\u043E {time}",
  "archive.reason.closed": "\u0417\u0430\u043A\u0440\u044B\u0442\u043E {time}",
  "archive.reason.dropped": "\u041E\u0442\u0431\u0440\u043E\u0448\u0435\u043D\u043E {time}",
  "archive.reason.user": "\u0410\u0440\u0445\u0438\u0432\u0438\u0440\u043E\u0432\u0430\u043D\u043E {time}"
};
var pt = {
  "archive.label": "Arquivado",
  "archive.counted": "Arquivado ({count})",
  "archive.followUpsLabel": "Acompanhamentos arquivados",
  "archive.followUpsCounted": "Acompanhamentos arquivados ({count})",
  "archive.pageLabel": "Itens arquivados",
  "archive.pageCounted": "Itens arquivados ({count})",
  "archive.loading": "Carregando itens arquivados\u2026",
  "archive.loadError": "N\xE3o foi poss\xEDvel carregar os itens arquivados.",
  "archive.thread": "Restaure a conversa antes de restaurar os itens arquivados.",
  "archive.sessionMissing": "Esta conversa j\xE1 n\xE3o existe. Abra outra conversa e tente novamente.",
  "archive.refused": "Este item j\xE1 est\xE1 arquivado. Abra o arquivo para restaur\xE1-lo.",
  "archive.retry": "Tentar novamente",
  "archive.more": "Mostrar mais",
  "archive.restore": "Restaurar {label}",
  "archive.restoreShort": "Restaurar",
  "archive.action": "Arquivar {label}",
  "archive.answer": "resposta a {label}",
  "archive.failed": "N\xE3o foi poss\xEDvel arquivar {label}. Tente novamente.",
  "archive.failedWithCode": "N\xE3o foi poss\xEDvel arquivar {label} ({code}). Tente novamente.",
  "archive.restoreFailed": "N\xE3o foi poss\xEDvel restaurar {label}. Tente novamente.",
  "archive.reason.done": "Conclu\xEDdo {time}",
  "archive.reason.closed": "Fechado {time}",
  "archive.reason.dropped": "Descartado {time}",
  "archive.reason.user": "Arquivado {time}"
};

// src/client/locales/decisions.ts
var decisions_exports = {};
__export(decisions_exports, {
  de: () => de2,
  en: () => en2,
  es: () => es2,
  fr: () => fr2,
  ja: () => ja2,
  pt: () => pt2,
  ru: () => ru2,
  zh: () => zh2
});
var en2 = {
  "decisions.title": "{title}: open decisions",
  "decisions.openCount": "Open decisions: {count}",
  "decisions.empty": "None.",
  "decisions.notUsed": "This thread keeps no decisions here.",
  "decisions.enable": "Keep decisions here",
  "decisions.enableError": "Could not switch this on. Try again.",
  "decisions.loading": "Loading decisions\u2026",
  "decisions.loadError": "Could not load the decisions of this thread.",
  "decisions.retry": "Retry",
  "decisions.stale": "Live updates stopped. Reconnecting\u2026",
  "decisions.comment": "Comment.",
  "decisions.context": "Context.",
  "decisions.options": "Options.",
  "decisions.draftReply": "Draft reply.",
  "decisions.followUps": "Follow-ups.",
  "decisions.recommendation": "Recommendation.",
  "decisions.origin": "relayed from {thread} {label}",
  "decisions.dispatched": 'Dispatched to "{thread}".',
  "decisions.followUp.question": "Q ({time}).",
  "decisions.followUp.answer": "A.",
  "decisions.quoted": '"{text}"',
  "decisions.marker.answered": "{label} \xB7 {answer}",
  "decisions.marker.carriedOut": "{label} \xB7 {answer} \xB7 {text}",
  "decisions.marker.retract": "Retract the answer {answer} to {label}",
  "decisions.optionBox": "Say something else\u2026",
  "decisions.followUpBox": "Ask a follow-up\u2026",
  "decisions.send": "Send",
  "decisions.notice.stale": "The thread changed this item. Check it and answer again.",
  "decisions.notice.archived": "This thread is archived. Restore it to answer.",
  "decisions.notice.failed": "Could not send this. Try again.",
  "decisions.markdown.copy": "Copy",
  "decisions.markdown.copied": "Copied",
  "decisions.markdown.code": "Code",
  "decisions.markdown.wrap": "Wrap lines",
  "decisions.markdown.unwrap": "Do not wrap lines",
  "decisions.markdown.footnotes": "Footnotes",
  "waiting.queued": "Queued for thread",
  "waiting.answering": "Answering",
  "waiting.idle": "Waiting for thread"
};
var zh2 = {
  "decisions.title": "{title}\uFF1A\u5F85\u5B9A\u51B3\u7B56",
  "decisions.openCount": "\u5F85\u5904\u7406\u51B3\u7B56\uFF1A{count}",
  "decisions.empty": "\u65E0\u3002",
  "decisions.notUsed": "\u6B64\u4F1A\u8BDD\u672A\u5728\u8FD9\u91CC\u4FDD\u5B58\u51B3\u7B56\u3002",
  "decisions.enable": "\u5728\u8FD9\u91CC\u4FDD\u5B58\u51B3\u7B56",
  "decisions.enableError": "\u672A\u80FD\u5F00\u542F\uFF0C\u8BF7\u91CD\u8BD5\u3002",
  "decisions.loading": "\u6B63\u5728\u52A0\u8F7D\u51B3\u7B56\u2026",
  "decisions.loadError": "\u65E0\u6CD5\u52A0\u8F7D\u6B64\u4F1A\u8BDD\u7684\u51B3\u7B56\u3002",
  "decisions.retry": "\u91CD\u8BD5",
  "decisions.stale": "\u5B9E\u65F6\u66F4\u65B0\u5DF2\u505C\u6B62\u3002\u6B63\u5728\u91CD\u65B0\u8FDE\u63A5\u2026",
  "decisions.comment": "\u8BC4\u8BBA\u3002",
  "decisions.context": "\u80CC\u666F\u3002",
  "decisions.options": "\u9009\u9879\u3002",
  "decisions.draftReply": "\u56DE\u590D\u8349\u7A3F\u3002",
  "decisions.followUps": "\u8FFD\u95EE\u3002",
  "decisions.recommendation": "\u5EFA\u8BAE\u3002",
  "decisions.origin": "\u6765\u81EA {thread} {label}",
  "decisions.dispatched": "\u5DF2\u8F6C\u4EA4\u7ED9\u201C{thread}\u201D\u3002",
  "decisions.followUp.question": "\u95EE\uFF08{time}\uFF09\u3002",
  "decisions.followUp.answer": "\u7B54\u3002",
  "decisions.quoted": "\u201C{text}\u201D",
  "decisions.marker.answered": "{label} \xB7 {answer}",
  "decisions.marker.carriedOut": "{label} \xB7 {answer} \xB7 {text}",
  "decisions.marker.retract": "\u64A4\u56DE\u5BF9 {label} \u7684\u7B54\u590D {answer}",
  "decisions.optionBox": "\u8BF4\u70B9\u522B\u7684\u2026",
  "decisions.followUpBox": "\u8FFD\u95EE\u2026",
  "decisions.send": "\u53D1\u9001",
  "decisions.notice.stale": "\u4F1A\u8BDD\u5DF2\u4FEE\u6539\u6B64\u9879\u3002\u8BF7\u68C0\u67E5\u540E\u91CD\u65B0\u56DE\u7B54\u3002",
  "decisions.notice.archived": "\u6B64\u4F1A\u8BDD\u5DF2\u5F52\u6863\u3002\u6062\u590D\u540E\u624D\u80FD\u56DE\u7B54\u3002",
  "decisions.notice.failed": "\u672A\u80FD\u53D1\u9001\uFF0C\u8BF7\u91CD\u8BD5\u3002",
  "decisions.markdown.copy": "\u590D\u5236",
  "decisions.markdown.copied": "\u5DF2\u590D\u5236",
  "decisions.markdown.code": "\u4EE3\u7801",
  "decisions.markdown.wrap": "\u81EA\u52A8\u6362\u884C",
  "decisions.markdown.unwrap": "\u53D6\u6D88\u81EA\u52A8\u6362\u884C",
  "decisions.markdown.footnotes": "\u811A\u6CE8",
  "waiting.queued": "\u5DF2\u6392\u961F\u7B49\u5F85\u4F1A\u8BDD",
  "waiting.answering": "\u6B63\u5728\u56DE\u7B54",
  "waiting.idle": "\u7B49\u5F85\u4F1A\u8BDD\u56DE\u590D"
};
var ja2 = {
  "decisions.title": "{title}\uFF1A\u672A\u6C7A\u306E\u6C7A\u5B9A",
  "decisions.openCount": "\u672A\u6C7A\u306E\u6C7A\u5B9A: {count}",
  "decisions.empty": "\u306A\u3057\u3002",
  "decisions.notUsed": "\u3053\u306E\u30B9\u30EC\u30C3\u30C9\u306F\u3053\u3053\u306B\u6C7A\u5B9A\u4E8B\u9805\u3092\u4FDD\u5B58\u3057\u3066\u3044\u307E\u305B\u3093\u3002",
  "decisions.enable": "\u3053\u3053\u306B\u6C7A\u5B9A\u4E8B\u9805\u3092\u4FDD\u5B58\u3059\u308B",
  "decisions.enableError": "\u6709\u52B9\u306B\u3067\u304D\u307E\u305B\u3093\u3067\u3057\u305F\u3002\u3082\u3046\u4E00\u5EA6\u304A\u8A66\u3057\u304F\u3060\u3055\u3044\u3002",
  "decisions.loading": "\u6C7A\u5B9A\u4E8B\u9805\u3092\u8AAD\u307F\u8FBC\u307F\u4E2D\u2026",
  "decisions.loadError": "\u3053\u306E\u30B9\u30EC\u30C3\u30C9\u306E\u6C7A\u5B9A\u4E8B\u9805\u3092\u8AAD\u307F\u8FBC\u3081\u307E\u305B\u3093\u3067\u3057\u305F\u3002",
  "decisions.retry": "\u518D\u8A66\u884C",
  "decisions.stale": "\u30E9\u30A4\u30D6\u66F4\u65B0\u304C\u505C\u6B62\u3057\u307E\u3057\u305F\u3002\u518D\u63A5\u7D9A\u3057\u3066\u3044\u307E\u3059\u2026",
  "decisions.comment": "\u30B3\u30E1\u30F3\u30C8\u3002",
  "decisions.context": "\u80CC\u666F\u3002",
  "decisions.options": "\u9078\u629E\u80A2\u3002",
  "decisions.draftReply": "\u8FD4\u4FE1\u306E\u4E0B\u66F8\u304D\u3002",
  "decisions.followUps": "\u8FFD\u52A0\u306E\u8CEA\u554F\u3002",
  "decisions.recommendation": "\u63A8\u5968\u3002",
  "decisions.origin": "{thread} {label}\u304B\u3089",
  "decisions.dispatched": "\u300C{thread}\u300D\u306B\u4F9D\u983C\u6E08\u307F\u3002",
  "decisions.followUp.question": "Q\uFF08{time}\uFF09\u3002",
  "decisions.followUp.answer": "A\u3002",
  "decisions.quoted": "\u300C{text}\u300D",
  "decisions.marker.answered": "{label} \xB7 {answer}",
  "decisions.marker.carriedOut": "{label} \xB7 {answer} \xB7 {text}",
  "decisions.marker.retract": "{label} \u3078\u306E\u56DE\u7B54 {answer} \u3092\u53D6\u308A\u6D88\u3059",
  "decisions.optionBox": "\u5225\u306E\u56DE\u7B54\u3092\u5165\u529B\u2026",
  "decisions.followUpBox": "\u8FFD\u52A0\u306E\u8CEA\u554F\u3092\u3059\u308B\u2026",
  "decisions.send": "\u9001\u4FE1",
  "decisions.notice.stale": "\u30B9\u30EC\u30C3\u30C9\u304C\u3053\u306E\u9805\u76EE\u3092\u5909\u66F4\u3057\u307E\u3057\u305F\u3002\u78BA\u8A8D\u3057\u3066\u3082\u3046\u4E00\u5EA6\u56DE\u7B54\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
  "decisions.notice.archived": "\u3053\u306E\u30B9\u30EC\u30C3\u30C9\u306F\u30A2\u30FC\u30AB\u30A4\u30D6\u3055\u308C\u3066\u3044\u307E\u3059\u3002\u56DE\u7B54\u3059\u308B\u306B\u306F\u5FA9\u5143\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
  "decisions.notice.failed": "\u9001\u4FE1\u3067\u304D\u307E\u305B\u3093\u3067\u3057\u305F\u3002\u3082\u3046\u4E00\u5EA6\u304A\u8A66\u3057\u304F\u3060\u3055\u3044\u3002",
  "decisions.markdown.copy": "\u30B3\u30D4\u30FC",
  "decisions.markdown.copied": "\u30B3\u30D4\u30FC\u3057\u307E\u3057\u305F",
  "decisions.markdown.code": "\u30B3\u30FC\u30C9",
  "decisions.markdown.wrap": "\u884C\u3092\u6298\u308A\u8FD4\u3059",
  "decisions.markdown.unwrap": "\u884C\u3092\u6298\u308A\u8FD4\u3055\u306A\u3044",
  "decisions.markdown.footnotes": "\u811A\u6CE8",
  "waiting.queued": "\u30B9\u30EC\u30C3\u30C9\u306E\u5F85\u6A5F\u4E2D",
  "waiting.answering": "\u56DE\u7B54\u4E2D",
  "waiting.idle": "\u30B9\u30EC\u30C3\u30C9\u306E\u5FDC\u7B54\u5F85\u3061"
};
var es2 = {
  "decisions.title": "{title}: decisiones abiertas",
  "decisions.openCount": "Decisiones abiertas: {count}",
  "decisions.empty": "Ninguna.",
  "decisions.notUsed": "Este hilo no guarda decisiones aqu\xED.",
  "decisions.enable": "Guardar decisiones aqu\xED",
  "decisions.enableError": "No se pudo activar. Int\xE9ntalo de nuevo.",
  "decisions.loading": "Cargando decisiones\u2026",
  "decisions.loadError": "No se pudieron cargar las decisiones de este hilo.",
  "decisions.retry": "Reintentar",
  "decisions.stale": "Las actualizaciones en vivo se detuvieron. Reconectando\u2026",
  "decisions.comment": "Comentario.",
  "decisions.context": "Contexto.",
  "decisions.options": "Opciones.",
  "decisions.draftReply": "Borrador de respuesta.",
  "decisions.followUps": "Preguntas de seguimiento.",
  "decisions.recommendation": "Recomendaci\xF3n.",
  "decisions.origin": "de {thread} {label}",
  "decisions.dispatched": "Enviado a \xAB{thread}\xBB.",
  "decisions.followUp.question": "P ({time}).",
  "decisions.followUp.answer": "R.",
  "decisions.quoted": "\xAB{text}\xBB",
  "decisions.marker.answered": "{label} \xB7 {answer}",
  "decisions.marker.carriedOut": "{label} \xB7 {answer} \xB7 {text}",
  "decisions.marker.retract": "Retirar la respuesta {answer} a {label}",
  "decisions.optionBox": "Di otra cosa\u2026",
  "decisions.followUpBox": "Haz una pregunta de seguimiento\u2026",
  "decisions.send": "Enviar",
  "decisions.notice.stale": "El hilo cambi\xF3 este elemento. Rev\xEDsalo y responde de nuevo.",
  "decisions.notice.archived": "Este hilo est\xE1 archivado. Rest\xE1uralo para responder.",
  "decisions.notice.failed": "No se pudo enviar. Int\xE9ntalo de nuevo.",
  "decisions.markdown.copy": "Copiar",
  "decisions.markdown.copied": "Copiado",
  "decisions.markdown.code": "C\xF3digo",
  "decisions.markdown.wrap": "Ajustar l\xEDneas",
  "decisions.markdown.unwrap": "No ajustar l\xEDneas",
  "decisions.markdown.footnotes": "Notas al pie",
  "waiting.queued": "En cola para el hilo",
  "waiting.answering": "Respondiendo",
  "waiting.idle": "Esperando al hilo"
};
var fr2 = {
  "decisions.title": "{title} : d\xE9cisions ouvertes",
  "decisions.openCount": "D\xE9cisions ouvertes : {count}",
  "decisions.empty": "Aucune.",
  "decisions.notUsed": "Ce fil ne conserve aucune d\xE9cision ici.",
  "decisions.enable": "Conserver les d\xE9cisions ici",
  "decisions.enableError": "Activation impossible. R\xE9essayez.",
  "decisions.loading": "Chargement des d\xE9cisions\u2026",
  "decisions.loadError": "Impossible de charger les d\xE9cisions de ce fil.",
  "decisions.retry": "R\xE9essayer",
  "decisions.stale": "Les mises \xE0 jour en direct sont arr\xEAt\xE9es. Reconnexion\u2026",
  "decisions.comment": "Commentaire.",
  "decisions.context": "Contexte.",
  "decisions.options": "Options.",
  "decisions.draftReply": "Brouillon de r\xE9ponse.",
  "decisions.followUps": "Questions de suivi.",
  "decisions.recommendation": "Recommandation.",
  "decisions.origin": "de {thread} {label}",
  "decisions.dispatched": "Transmis \xE0 \xAB {thread} \xBB.",
  "decisions.followUp.question": "Q ({time}).",
  "decisions.followUp.answer": "R.",
  "decisions.quoted": "\xAB {text} \xBB",
  "decisions.marker.answered": "{label} \xB7 {answer}",
  "decisions.marker.carriedOut": "{label} \xB7 {answer} \xB7 {text}",
  "decisions.marker.retract": "Retirer la r\xE9ponse {answer} \xE0 {label}",
  "decisions.optionBox": "Dites autre chose\u2026",
  "decisions.followUpBox": "Posez une question de suivi\u2026",
  "decisions.send": "Envoyer",
  "decisions.notice.stale": "Le fil a modifi\xE9 cet \xE9l\xE9ment. V\xE9rifiez-le et r\xE9pondez \xE0 nouveau.",
  "decisions.notice.archived": "Ce fil est archiv\xE9. Restaurez-le pour r\xE9pondre.",
  "decisions.notice.failed": "Envoi impossible. R\xE9essayez.",
  "decisions.markdown.copy": "Copier",
  "decisions.markdown.copied": "Copi\xE9",
  "decisions.markdown.code": "Code",
  "decisions.markdown.wrap": "Renvoyer les lignes",
  "decisions.markdown.unwrap": "Ne pas renvoyer les lignes",
  "decisions.markdown.footnotes": "Notes de bas de page",
  "waiting.queued": "En attente du fil",
  "waiting.answering": "R\xE9ponse en cours",
  "waiting.idle": "En attente du fil"
};
var de2 = {
  "decisions.title": "{title}: offene Entscheidungen",
  "decisions.openCount": "Offene Entscheidungen: {count}",
  "decisions.empty": "Keine.",
  "decisions.notUsed": "Dieser Thread speichert hier keine Entscheidungen.",
  "decisions.enable": "Entscheidungen hier speichern",
  "decisions.enableError": "Konnte nicht aktiviert werden. Versuche es erneut.",
  "decisions.loading": "Entscheidungen werden geladen\u2026",
  "decisions.loadError": "Die Entscheidungen dieses Threads konnten nicht geladen werden.",
  "decisions.retry": "Erneut versuchen",
  "decisions.stale": "Live-Aktualisierungen wurden angehalten. Verbindung wird wiederhergestellt\u2026",
  "decisions.comment": "Kommentar.",
  "decisions.context": "Kontext.",
  "decisions.options": "Optionen.",
  "decisions.draftReply": "Antwortentwurf.",
  "decisions.followUps": "R\xFCckfragen.",
  "decisions.recommendation": "Empfehlung.",
  "decisions.origin": "von {thread} {label}",
  "decisions.dispatched": "Weitergegeben an \u201E{thread}\u201C.",
  "decisions.followUp.question": "F ({time}).",
  "decisions.followUp.answer": "A.",
  "decisions.quoted": "\u201E{text}\u201C",
  "decisions.marker.answered": "{label} \xB7 {answer}",
  "decisions.marker.carriedOut": "{label} \xB7 {answer} \xB7 {text}",
  "decisions.marker.retract": "Antwort {answer} auf {label} zur\xFCckziehen",
  "decisions.optionBox": "Etwas anderes sagen\u2026",
  "decisions.followUpBox": "Eine R\xFCckfrage stellen\u2026",
  "decisions.send": "Senden",
  "decisions.notice.stale": "Der Thread hat diesen Eintrag ge\xE4ndert. Pr\xFCfe ihn und antworte erneut.",
  "decisions.notice.archived": "Dieser Thread ist archiviert. Stelle ihn wieder her, um zu antworten.",
  "decisions.notice.failed": "Senden fehlgeschlagen. Versuche es erneut.",
  "decisions.markdown.copy": "Kopieren",
  "decisions.markdown.copied": "Kopiert",
  "decisions.markdown.code": "Code",
  "decisions.markdown.wrap": "Zeilen umbrechen",
  "decisions.markdown.unwrap": "Zeilen nicht umbrechen",
  "decisions.markdown.footnotes": "Fu\xDFnoten",
  "waiting.queued": "F\xFCr Thread eingereiht",
  "waiting.answering": "Antwortet",
  "waiting.idle": "Wartet auf Thread"
};
var ru2 = {
  "decisions.title": "{title}: \u043E\u0442\u043A\u0440\u044B\u0442\u044B\u0435 \u0440\u0435\u0448\u0435\u043D\u0438\u044F",
  "decisions.openCount": "\u041E\u0442\u043A\u0440\u044B\u0442\u044B\u0435 \u0440\u0435\u0448\u0435\u043D\u0438\u044F: {count}",
  "decisions.empty": "\u041D\u0435\u0442.",
  "decisions.notUsed": "\u042D\u0442\u043E\u0442 \u0442\u0440\u0435\u0434 \u043D\u0435 \u0445\u0440\u0430\u043D\u0438\u0442 \u0437\u0434\u0435\u0441\u044C \u0440\u0435\u0448\u0435\u043D\u0438\u044F.",
  "decisions.enable": "\u0425\u0440\u0430\u043D\u0438\u0442\u044C \u0440\u0435\u0448\u0435\u043D\u0438\u044F \u0437\u0434\u0435\u0441\u044C",
  "decisions.enableError": "\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u0432\u043A\u043B\u044E\u0447\u0438\u0442\u044C. \u041F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u0435 \u043F\u043E\u043F\u044B\u0442\u043A\u0443.",
  "decisions.loading": "\u0417\u0430\u0433\u0440\u0443\u0437\u043A\u0430 \u0440\u0435\u0448\u0435\u043D\u0438\u0439\u2026",
  "decisions.loadError": "\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u0437\u0430\u0433\u0440\u0443\u0437\u0438\u0442\u044C \u0440\u0435\u0448\u0435\u043D\u0438\u044F \u044D\u0442\u043E\u0433\u043E \u0442\u0440\u0435\u0434\u0430.",
  "decisions.retry": "\u041F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u044C",
  "decisions.stale": "\u041E\u0431\u043D\u043E\u0432\u043B\u0435\u043D\u0438\u044F \u0432 \u0440\u0435\u0430\u043B\u044C\u043D\u043E\u043C \u0432\u0440\u0435\u043C\u0435\u043D\u0438 \u043E\u0441\u0442\u0430\u043D\u043E\u0432\u043B\u0435\u043D\u044B. \u0412\u044B\u043F\u043E\u043B\u043D\u044F\u0435\u0442\u0441\u044F \u043F\u043E\u0432\u0442\u043E\u0440\u043D\u043E\u0435 \u043F\u043E\u0434\u043A\u043B\u044E\u0447\u0435\u043D\u0438\u0435\u2026",
  "decisions.comment": "\u041A\u043E\u043C\u043C\u0435\u043D\u0442\u0430\u0440\u0438\u0439.",
  "decisions.context": "\u041A\u043E\u043D\u0442\u0435\u043A\u0441\u0442.",
  "decisions.options": "\u0412\u0430\u0440\u0438\u0430\u043D\u0442\u044B.",
  "decisions.draftReply": "\u0427\u0435\u0440\u043D\u043E\u0432\u0438\u043A \u043E\u0442\u0432\u0435\u0442\u0430.",
  "decisions.followUps": "\u0423\u0442\u043E\u0447\u043D\u044F\u044E\u0449\u0438\u0435 \u0432\u043E\u043F\u0440\u043E\u0441\u044B.",
  "decisions.recommendation": "\u0420\u0435\u043A\u043E\u043C\u0435\u043D\u0434\u0430\u0446\u0438\u044F.",
  "decisions.origin": "\u0438\u0437 {thread} {label}",
  "decisions.dispatched": "\u041F\u0435\u0440\u0435\u0434\u0430\u043D\u043E \u0432 \xAB{thread}\xBB.",
  "decisions.followUp.question": "\u0412 ({time}).",
  "decisions.followUp.answer": "\u041E.",
  "decisions.quoted": "\xAB{text}\xBB",
  "decisions.marker.answered": "{label} \xB7 {answer}",
  "decisions.marker.carriedOut": "{label} \xB7 {answer} \xB7 {text}",
  "decisions.marker.retract": "\u041E\u0442\u043E\u0437\u0432\u0430\u0442\u044C \u043E\u0442\u0432\u0435\u0442 {answer} \u043D\u0430 {label}",
  "decisions.optionBox": "\u0421\u043A\u0430\u0437\u0430\u0442\u044C \u0447\u0442\u043E-\u0442\u043E \u0434\u0440\u0443\u0433\u043E\u0435\u2026",
  "decisions.followUpBox": "\u0417\u0430\u0434\u0430\u0442\u044C \u0443\u0442\u043E\u0447\u043D\u044F\u044E\u0449\u0438\u0439 \u0432\u043E\u043F\u0440\u043E\u0441\u2026",
  "decisions.send": "\u041E\u0442\u043F\u0440\u0430\u0432\u0438\u0442\u044C",
  "decisions.notice.stale": "\u041F\u043E\u0442\u043E\u043A \u0438\u0437\u043C\u0435\u043D\u0438\u043B \u044D\u0442\u043E\u0442 \u043F\u0443\u043D\u043A\u0442. \u041F\u0440\u043E\u0432\u0435\u0440\u044C\u0442\u0435 \u0435\u0433\u043E \u0438 \u043E\u0442\u0432\u0435\u0442\u044C\u0442\u0435 \u0441\u043D\u043E\u0432\u0430.",
  "decisions.notice.archived": "\u042D\u0442\u043E\u0442 \u043F\u043E\u0442\u043E\u043A \u0432 \u0430\u0440\u0445\u0438\u0432\u0435. \u0412\u043E\u0441\u0441\u0442\u0430\u043D\u043E\u0432\u0438\u0442\u0435 \u0435\u0433\u043E, \u0447\u0442\u043E\u0431\u044B \u043E\u0442\u0432\u0435\u0442\u0438\u0442\u044C.",
  "decisions.notice.failed": "\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u043E\u0442\u043F\u0440\u0430\u0432\u0438\u0442\u044C. \u041F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u0435 \u043F\u043E\u043F\u044B\u0442\u043A\u0443.",
  "decisions.markdown.copy": "\u041A\u043E\u043F\u0438\u0440\u043E\u0432\u0430\u0442\u044C",
  "decisions.markdown.copied": "\u0421\u043A\u043E\u043F\u0438\u0440\u043E\u0432\u0430\u043D\u043E",
  "decisions.markdown.code": "\u041A\u043E\u0434",
  "decisions.markdown.wrap": "\u041F\u0435\u0440\u0435\u043D\u043E\u0441\u0438\u0442\u044C \u0441\u0442\u0440\u043E\u043A\u0438",
  "decisions.markdown.unwrap": "\u041D\u0435 \u043F\u0435\u0440\u0435\u043D\u043E\u0441\u0438\u0442\u044C \u0441\u0442\u0440\u043E\u043A\u0438",
  "decisions.markdown.footnotes": "\u0421\u043D\u043E\u0441\u043A\u0438",
  "waiting.queued": "\u0412 \u043E\u0447\u0435\u0440\u0435\u0434\u0438 \u043A \u0442\u0440\u0435\u0434\u0443",
  "waiting.answering": "\u041E\u0442\u0432\u0435\u0447\u0430\u0435\u0442",
  "waiting.idle": "\u041E\u0436\u0438\u0434\u0430\u043D\u0438\u0435 \u0442\u0440\u0435\u0434\u0430"
};
var pt2 = {
  "decisions.title": "{title}: decis\xF5es em aberto",
  "decisions.openCount": "Decis\xF5es em aberto: {count}",
  "decisions.empty": "Nenhuma.",
  "decisions.notUsed": "Esta conversa n\xE3o guarda decis\xF5es aqui.",
  "decisions.enable": "Guardar decis\xF5es aqui",
  "decisions.enableError": "N\xE3o foi poss\xEDvel ativar. Tente novamente.",
  "decisions.loading": "Carregando decis\xF5es\u2026",
  "decisions.loadError": "N\xE3o foi poss\xEDvel carregar as decis\xF5es desta conversa.",
  "decisions.retry": "Tentar novamente",
  "decisions.stale": "As atualiza\xE7\xF5es ao vivo pararam. Reconectando\u2026",
  "decisions.comment": "Coment\xE1rio.",
  "decisions.context": "Contexto.",
  "decisions.options": "Op\xE7\xF5es.",
  "decisions.draftReply": "Rascunho de resposta.",
  "decisions.followUps": "Perguntas de acompanhamento.",
  "decisions.recommendation": "Recomenda\xE7\xE3o.",
  "decisions.origin": "de {thread} {label}",
  "decisions.dispatched": 'Encaminhado para "{thread}".',
  "decisions.followUp.question": "P ({time}).",
  "decisions.followUp.answer": "R.",
  "decisions.quoted": '"{text}"',
  "decisions.marker.answered": "{label} \xB7 {answer}",
  "decisions.marker.carriedOut": "{label} \xB7 {answer} \xB7 {text}",
  "decisions.marker.retract": "Retirar a resposta {answer} a {label}",
  "decisions.optionBox": "Diga outra coisa\u2026",
  "decisions.followUpBox": "Fa\xE7a uma pergunta de acompanhamento\u2026",
  "decisions.send": "Enviar",
  "decisions.notice.stale": "O t\xF3pico alterou este item. Confira e responda de novo.",
  "decisions.notice.archived": "Este t\xF3pico est\xE1 arquivado. Restaure-o para responder.",
  "decisions.notice.failed": "N\xE3o foi poss\xEDvel enviar. Tente novamente.",
  "decisions.markdown.copy": "Copiar",
  "decisions.markdown.copied": "Copiado",
  "decisions.markdown.code": "C\xF3digo",
  "decisions.markdown.wrap": "Quebrar linhas",
  "decisions.markdown.unwrap": "N\xE3o quebrar linhas",
  "decisions.markdown.footnotes": "Notas de rodap\xE9",
  "waiting.queued": "Na fila do t\xF3pico",
  "waiting.answering": "Respondendo",
  "waiting.idle": "Aguardando o t\xF3pico"
};

// src/client/locales/dictate.ts
var dictate_exports = {};
__export(dictate_exports, {
  de: () => de3,
  en: () => en3,
  es: () => es3,
  fr: () => fr3,
  ja: () => ja3,
  pt: () => pt3,
  ru: () => ru3,
  zh: () => zh3
});
var en3 = {
  "dictate.start": "Dictate",
  "dictate.stop": "Stop and transcribe",
  "dictate.cancel": "Cancel dictation",
  "dictate.dismiss": "Dismiss",
  "dictate.retry": "Retry dictation",
  "dictate.insert": "Insert",
  "dictate.noMic": "Microphone access is unavailable",
  "dictate.emptySpeech": "No speech detected",
  "dictate.failed": "Transcription failed",
  "dictate.conflict": "Draft changed while transcribing"
};
var zh3 = {
  "dictate.start": "\u542C\u5199",
  "dictate.stop": "\u505C\u6B62\u5E76\u8F6C\u5199",
  "dictate.cancel": "\u53D6\u6D88\u542C\u5199",
  "dictate.dismiss": "\u5173\u95ED",
  "dictate.retry": "\u91CD\u8BD5\u542C\u5199",
  "dictate.insert": "\u63D2\u5165",
  "dictate.noMic": "\u65E0\u6CD5\u8BBF\u95EE\u9EA6\u514B\u98CE",
  "dictate.emptySpeech": "\u672A\u8BC6\u522B\u5230\u8BED\u97F3",
  "dictate.failed": "\u8F6C\u5199\u5931\u8D25",
  "dictate.conflict": "\u8F6C\u5199\u671F\u95F4\u8349\u7A3F\u5DF2\u53D8\u66F4"
};
var ja3 = { ...en3 };
var es3 = { ...en3 };
var fr3 = { ...en3 };
var de3 = { ...en3 };
var ru3 = { ...en3 };
var pt3 = { ...en3 };

// src/client/locales/images.ts
var images_exports = {};
__export(images_exports, {
  de: () => de4,
  en: () => en4,
  es: () => es4,
  fr: () => fr4,
  ja: () => ja4,
  pt: () => pt4,
  ru: () => ru4,
  zh: () => zh4
});
var en4 = {
  "images.attach": "Attach images",
  "images.image": "Image",
  "images.close": "Close",
  "images.open": "Open {name}",
  "images.remove": "Remove {name}",
  "images.uploading": "Uploading {name}\u2026",
  "images.failed": "Could not upload {name}: {reason}",
  "images.loadFailed": "Could not load {name}",
  "images.unreadable": "This thread's model, {model}, cannot read images. Remove the images, or switch the thread to a model that reads images."
};
var zh4 = {
  "images.attach": "\u9644\u52A0\u56FE\u7247",
  "images.image": "\u56FE\u7247",
  "images.close": "\u5173\u95ED",
  "images.open": "\u6253\u5F00 {name}",
  "images.remove": "\u79FB\u9664 {name}",
  "images.uploading": "\u6B63\u5728\u4E0A\u4F20 {name}\u2026",
  "images.failed": "\u65E0\u6CD5\u4E0A\u4F20 {name}\uFF1A{reason}",
  "images.loadFailed": "\u65E0\u6CD5\u52A0\u8F7D {name}",
  "images.unreadable": "\u6B64\u4F1A\u8BDD\u7684\u6A21\u578B {model} \u65E0\u6CD5\u8BFB\u53D6\u56FE\u7247\u3002\u8BF7\u79FB\u9664\u56FE\u7247\uFF0C\u6216\u5C06\u4F1A\u8BDD\u5207\u6362\u5230\u80FD\u8BFB\u53D6\u56FE\u7247\u7684\u6A21\u578B\u3002"
};
var ja4 = {
  "images.attach": "\u753B\u50CF\u3092\u6DFB\u4ED8",
  "images.image": "\u753B\u50CF",
  "images.close": "\u9589\u3058\u308B",
  "images.open": "{name}\u3092\u958B\u304F",
  "images.remove": "{name}\u3092\u524A\u9664",
  "images.uploading": "{name}\u3092\u30A2\u30C3\u30D7\u30ED\u30FC\u30C9\u4E2D\u2026",
  "images.failed": "{name}\u3092\u30A2\u30C3\u30D7\u30ED\u30FC\u30C9\u3067\u304D\u307E\u305B\u3093\u3067\u3057\u305F: {reason}",
  "images.loadFailed": "{name}\u3092\u8AAD\u307F\u8FBC\u3081\u307E\u305B\u3093\u3067\u3057\u305F",
  "images.unreadable": "\u3053\u306E\u30B9\u30EC\u30C3\u30C9\u306E\u30E2\u30C7\u30EB {model} \u306F\u753B\u50CF\u3092\u8AAD\u3081\u307E\u305B\u3093\u3002\u753B\u50CF\u3092\u524A\u9664\u3059\u308B\u304B\u3001\u753B\u50CF\u3092\u8AAD\u3081\u308B\u30E2\u30C7\u30EB\u306B\u5207\u308A\u66FF\u3048\u3066\u304F\u3060\u3055\u3044\u3002"
};
var es4 = {
  "images.attach": "Adjuntar im\xE1genes",
  "images.image": "Imagen",
  "images.close": "Cerrar",
  "images.open": "Abrir {name}",
  "images.remove": "Quitar {name}",
  "images.uploading": "Subiendo {name}\u2026",
  "images.failed": "No se pudo subir {name}: {reason}",
  "images.loadFailed": "No se pudo cargar {name}",
  "images.unreadable": "El modelo de este hilo, {model}, no puede leer im\xE1genes. Quita las im\xE1genes o cambia el hilo a un modelo que lea im\xE1genes."
};
var fr4 = {
  "images.attach": "Joindre des images",
  "images.image": "Image",
  "images.close": "Fermer",
  "images.open": "Ouvrir {name}",
  "images.remove": "Retirer {name}",
  "images.uploading": "Envoi de {name}\u2026",
  "images.failed": "Impossible d\u2019envoyer {name} : {reason}",
  "images.loadFailed": "Impossible de charger {name}",
  "images.unreadable": "Le mod\xE8le de ce fil, {model}, ne lit pas les images. Retirez les images ou passez le fil \xE0 un mod\xE8le qui les lit."
};
var de4 = {
  "images.attach": "Bilder anh\xE4ngen",
  "images.image": "Bild",
  "images.close": "Schlie\xDFen",
  "images.open": "{name} \xF6ffnen",
  "images.remove": "{name} entfernen",
  "images.uploading": "{name} wird hochgeladen\u2026",
  "images.failed": "{name} konnte nicht hochgeladen werden: {reason}",
  "images.loadFailed": "{name} konnte nicht geladen werden",
  "images.unreadable": "Das Modell dieses Threads, {model}, kann keine Bilder lesen. Entferne die Bilder oder wechsle zu einem Modell, das Bilder liest."
};
var ru4 = {
  "images.attach": "\u041F\u0440\u0438\u043A\u0440\u0435\u043F\u0438\u0442\u044C \u0438\u0437\u043E\u0431\u0440\u0430\u0436\u0435\u043D\u0438\u044F",
  "images.image": "\u0418\u0437\u043E\u0431\u0440\u0430\u0436\u0435\u043D\u0438\u0435",
  "images.close": "\u0417\u0430\u043A\u0440\u044B\u0442\u044C",
  "images.open": "\u041E\u0442\u043A\u0440\u044B\u0442\u044C {name}",
  "images.remove": "\u0423\u0434\u0430\u043B\u0438\u0442\u044C {name}",
  "images.uploading": "\u0417\u0430\u0433\u0440\u0443\u0437\u043A\u0430 {name}\u2026",
  "images.failed": "\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u0437\u0430\u0433\u0440\u0443\u0437\u0438\u0442\u044C {name}: {reason}",
  "images.loadFailed": "\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u043E\u0442\u043A\u0440\u044B\u0442\u044C {name}",
  "images.unreadable": "\u041C\u043E\u0434\u0435\u043B\u044C \u044D\u0442\u043E\u0439 \u0431\u0435\u0441\u0435\u0434\u044B, {model}, \u043D\u0435 \u0447\u0438\u0442\u0430\u0435\u0442 \u0438\u0437\u043E\u0431\u0440\u0430\u0436\u0435\u043D\u0438\u044F. \u0423\u0434\u0430\u043B\u0438\u0442\u0435 \u0438\u0437\u043E\u0431\u0440\u0430\u0436\u0435\u043D\u0438\u044F \u0438\u043B\u0438 \u0432\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u043C\u043E\u0434\u0435\u043B\u044C, \u043A\u043E\u0442\u043E\u0440\u0430\u044F \u0438\u0445 \u0447\u0438\u0442\u0430\u0435\u0442."
};
var pt4 = {
  "images.attach": "Anexar imagens",
  "images.image": "Imagem",
  "images.close": "Fechar",
  "images.open": "Abrir {name}",
  "images.remove": "Remover {name}",
  "images.uploading": "Enviando {name}\u2026",
  "images.failed": "N\xE3o foi poss\xEDvel enviar {name}: {reason}",
  "images.loadFailed": "N\xE3o foi poss\xEDvel carregar {name}",
  "images.unreadable": "O modelo desta conversa, {model}, n\xE3o l\xEA imagens. Remova as imagens ou mude a conversa para um modelo que leia imagens."
};

// src/client/locales/on-the-go.ts
var on_the_go_exports = {};
__export(on_the_go_exports, {
  de: () => de5,
  en: () => en5,
  es: () => es5,
  fr: () => fr5,
  ja: () => ja5,
  pt: () => pt5,
  ru: () => ru5,
  zh: () => zh5
});
var en5 = {
  "otg.empty": "Nothing open in On the Go.",
  "otg.emptyDecisions": "No open decisions for On the Go.",
  "otg.emptyQa": "No live Q&A for On the Go.",
  "otg.emptyAgents": "No active threads for On the Go.",
  "otg.loading": "Loading On the Go\u2026",
  "otg.fullText": "Full text",
  "otg.hideFullText": "Hide text",
  "otg.playDecision": "Play decision",
  "otg.playFollowUp": "Play follow-up",
  "otg.playQa": "Play Q&A",
  "otg.playAgent": "Play reply",
  "otg.continuousPlayOn": "Turn off continuous play",
  "otg.continuousPlayOff": "Turn on continuous play",
  "otg.pause": "Pause",
  "otg.resume": "Resume",
  "otg.loadingAudio": "Loading audio\u2026",
  "otg.audioFailed": "Retry audio",
  "otg.audioUnavailable": "Read-aloud unavailable",
  "otg.waitingAnswer": "Waiting for answer",
  "otg.recommended": "Rec",
  "otg.customOption": "Custom option",
  "otg.followUp": "Follow-up",
  "otg.moreFollowUp": "More follow-up",
  "otg.dictateChat": "Dictate chat",
  "otg.dictateAgent": "To agent",
  "otg.separateQuestion": "New question",
  "otg.pageOf": "{current} / {total}",
  "otg.openThread": "Open thread",
  "otg.sendFailed": "Could not send. Try again.",
  "otg.archived": "Restore the thread to respond.",
  "otg.kind.decision": "{label}",
  "otg.kind.decisionFollowUp": "Follow-up \xB7 {label}",
  "otg.kind.qaRoot": "Q&A \xB7 {label}",
  "otg.kind.qaFollowUp": "Q&A follow-up \xB7 {label}",
  "otg.urgent": "Urgent",
  "otg.drop": "Drop",
  "otg.dropAnswer": "Drop answer",
  "otg.dropFailed": "Could not drop. Try again.",
  "otg.followUpCount": "{count} follow-ups",
  "otg.optionPlaying": "Playing option {letter}",
  "otg.optionPause": "Pause option {letter}",
  "otg.optionResume": "Resume option {letter}",
  "otg.optionLoading": "Cancel loading option {letter}",
  "otg.dictate.tapToSend": "{time} \xB7 Tap to send",
  "otg.dictate.transcribing": "Transcribing\u2026",
  "otg.dictate.cancel": "Cancel",
  "otg.dictate.cancelRecording": "Cancel recording",
  "otg.dictate.noMic": "Microphone access is unavailable here.",
  "otg.dictate.emptySpeech": "No speech detected. Try again.",
  "otg.dictate.failed": "Transcription failed. Try again.",
  "otg.dictate.itemClosed": "Dictation stopped \u2014 {label} is no longer open.",
  "otg.dictate.itemRevised": "Dictation stopped \u2014 {label} was updated.",
  "otg.globalModeLabel": "On the Go category",
  "otg.globalDecisions": "Decisions",
  "otg.globalQa": "Q&A",
  "otg.globalAgents": "Agents",
  "otg.agentRunning": "Running",
  "otg.agentStopped": "Stopped",
  "otg.agentDetached": "Detached report",
  "otg.agentNoQuestion": "No human message yet",
  "otg.agentNoAnswer": "Waiting for assistant reply\u2026"
};
var zh5 = {
  "otg.empty": "\u968F\u884C\u6A21\u5F0F\u6682\u65E0\u5F85\u5904\u7406\u9879\u3002",
  "otg.emptyDecisions": "\u968F\u884C\u6A21\u5F0F\u6682\u65E0\u5F85\u51B3\u7B56\u9879\u3002",
  "otg.emptyQa": "\u968F\u884C\u6A21\u5F0F\u6682\u65E0\u8FDB\u884C\u4E2D\u7684\u95EE\u7B54\u3002",
  "otg.emptyAgents": "\u968F\u884C\u6A21\u5F0F\u6682\u65E0\u6D3B\u8DC3\u7EBF\u7A0B\u3002",
  "otg.loading": "\u6B63\u5728\u52A0\u8F7D\u968F\u884C\u6A21\u5F0F\u2026",
  "otg.fullText": "\u5168\u6587",
  "otg.hideFullText": "\u6536\u8D77",
  "otg.playDecision": "\u64AD\u653E\u51B3\u7B56",
  "otg.playFollowUp": "\u64AD\u653E\u8FFD\u95EE",
  "otg.playQa": "\u64AD\u653E\u95EE\u7B54",
  "otg.playAgent": "\u64AD\u653E\u56DE\u590D",
  "otg.continuousPlayOn": "\u5173\u95ED\u8FDE\u7EED\u64AD\u653E",
  "otg.continuousPlayOff": "\u5F00\u542F\u8FDE\u7EED\u64AD\u653E",
  "otg.pause": "\u6682\u505C",
  "otg.resume": "\u7EE7\u7EED\u64AD\u653E",
  "otg.loadingAudio": "\u52A0\u8F7D\u97F3\u9891\u2026",
  "otg.audioFailed": "\u91CD\u8BD5\u97F3\u9891",
  "otg.audioUnavailable": "\u6717\u8BFB\u4E0D\u53EF\u7528",
  "otg.waitingAnswer": "\u7B49\u5F85\u56DE\u7B54",
  "otg.recommended": "\u63A8\u8350",
  "otg.customOption": "\u81EA\u5B9A\u4E49\u9009\u9879",
  "otg.followUp": "\u8FFD\u95EE",
  "otg.moreFollowUp": "\u7EE7\u7EED\u8FFD\u95EE",
  "otg.dictateChat": "\u8BED\u97F3\u53D1\u804A\u5929",
  "otg.dictateAgent": "\u53D1\u7ED9 Agent",
  "otg.separateQuestion": "\u65B0\u63D0\u95EE",
  "otg.pageOf": "{current} / {total}",
  "otg.openThread": "\u6253\u5F00\u7EBF\u7A0B",
  "otg.sendFailed": "\u53D1\u9001\u5931\u8D25\uFF0C\u8BF7\u91CD\u8BD5\u3002",
  "otg.archived": "\u6062\u590D\u7EBF\u7A0B\u540E\u5373\u53EF\u56DE\u590D\u3002",
  "otg.kind.decision": "{label}",
  "otg.kind.decisionFollowUp": "\u8FFD\u95EE \xB7 {label}",
  "otg.kind.qaRoot": "\u95EE\u7B54 \xB7 {label}",
  "otg.kind.qaFollowUp": "\u95EE\u7B54\u8FFD\u95EE \xB7 {label}",
  "otg.urgent": "\u7D27\u6025",
  "otg.drop": "\u4E22\u5F03",
  "otg.dropAnswer": "\u4E22\u5F03\u56DE\u7B54",
  "otg.dropFailed": "\u4E22\u5F03\u5931\u8D25\uFF0C\u8BF7\u91CD\u8BD5\u3002",
  "otg.followUpCount": "{count} \u6761\u8FFD\u95EE",
  "otg.optionPlaying": "\u6B63\u5728\u6717\u8BFB\u9009\u9879 {letter}",
  "otg.optionPause": "\u6682\u505C\u9009\u9879 {letter}",
  "otg.optionResume": "\u7EE7\u7EED\u64AD\u653E\u9009\u9879 {letter}",
  "otg.optionLoading": "\u53D6\u6D88\u52A0\u8F7D\u9009\u9879 {letter}",
  "otg.dictate.tapToSend": "{time} \xB7 \u70B9\u51FB\u53D1\u9001",
  "otg.dictate.transcribing": "\u6B63\u5728\u8F6C\u5199\u2026",
  "otg.dictate.cancel": "\u53D6\u6D88",
  "otg.dictate.cancelRecording": "\u53D6\u6D88\u5F55\u97F3",
  "otg.dictate.noMic": "\u6B64\u5904\u65E0\u6CD5\u4F7F\u7528\u9EA6\u514B\u98CE\u3002",
  "otg.dictate.emptySpeech": "\u672A\u8BC6\u522B\u5230\u8BED\u97F3\uFF0C\u8BF7\u91CD\u8BD5\u3002",
  "otg.dictate.failed": "\u8F6C\u5199\u5931\u8D25\uFF0C\u8BF7\u91CD\u8BD5\u3002",
  "otg.dictate.itemClosed": "\u8BED\u97F3\u8F93\u5165\u5DF2\u505C\u6B62 \u2014 {label} \u5DF2\u5173\u95ED\u3002",
  "otg.dictate.itemRevised": "\u8BED\u97F3\u8F93\u5165\u5DF2\u505C\u6B62 \u2014 {label} \u5DF2\u66F4\u65B0\u3002",
  "otg.globalModeLabel": "\u968F\u884C\u6A21\u5F0F\u5206\u7C7B",
  "otg.globalDecisions": "\u51B3\u7B56",
  "otg.globalQa": "\u95EE\u7B54",
  "otg.globalAgents": "\u4EE3\u7406",
  "otg.agentRunning": "\u8FD0\u884C\u4E2D",
  "otg.agentStopped": "\u5DF2\u505C\u6B62",
  "otg.agentDetached": "\u72EC\u7ACB\u6C47\u62A5",
  "otg.agentNoQuestion": "\u6682\u65E0\u4EBA\u5DE5\u6D88\u606F",
  "otg.agentNoAnswer": "\u7B49\u5F85\u52A9\u624B\u56DE\u590D\u2026"
};
var ja5 = { ...en5 };
var es5 = { ...en5 };
var fr5 = { ...en5 };
var de5 = { ...en5 };
var ru5 = { ...en5 };
var pt5 = { ...en5 };

// src/client/locales/page.ts
var page_exports = {};
__export(page_exports, {
  de: () => de6,
  en: () => en6,
  es: () => es6,
  fr: () => fr6,
  ja: () => ja6,
  pt: () => pt6,
  ru: () => ru6,
  zh: () => zh6
});
var en6 = {
  "page.panel": "Decisions",
  "page.navCountAria": "{count} decisions waiting on you",
  "page.summary": "{count} open in {threads} threads; {reports} waiting on a Report",
  "page.viewsLabel": "Decision views",
  "page.loading": "Loading decisions",
  "page.retry": "Retry",
  "page.loadError": "Could not load this item.",
  "page.itemUnavailable": "This item is no longer available.",
  "page.archivedAnswer": "Restore the thread to answer.",
  "page.openThread": "Open in thread",
  "page.age.minutes": "{count} min open",
  "page.age.hours": "{count} h open",
  "page.age.days": "{count} d open",
  "page.imported": "Imported {date}",
  "page.move.user": "Your move",
  "page.move.thread": "Thread's move",
  "page.move.report": "Waiting on its Report",
  "page.move.none": "Nothing owed",
  "page.reportItems": "Reports",
  "page.includeReports": "Include Reports",
  "page.reportsUnavailable": "Thread nesting is not available in this composition.",
  "page.noReportItems": "No open decisions in nested Reports.",
  "page.filterLabel": "Decision filter",
  "page.waiting": "Waiting on me",
  "page.allOpen": "All open",
  "page.emptyWaiting": "No decisions are waiting on you.",
  "page.emptyOpen": "No open decisions.",
  "page.archivedSection": "Archived threads ({count})",
  "page.stale": "The catalog is disconnected. These rows may be stale.",
  "page.qaSearchLabel": "Search questions and answers",
  "page.qaSummary": "Live questions: {questions}; threads: {threads}; with new answers: {withNewAnswers}",
  "page.qaSearchPlaceholder": "Search Q&A",
  "page.qaEmpty": "No live Q&A.",
  "page.qaThreadLoading": "Loading {thread}\u2026",
  "page.qaLoadingCount": "Q&A bodies from {count} threads in this batch.",
  "page.qaLoadMore": "Load {count} more threads",
  "page.quiet": "Quiet",
  "page.quietSummary": "{count} root threads and detached reports with no open decisions or live Q&A.",
  "page.quietEmpty": "Every active root thread and detached report has an open decision or live Q&A.",
  "page.quietRoot": "Root thread",
  "page.quietDetached": "Detached report",
  "page.quietRunning": "Running",
  "page.quietIdle": "Idle"
};
var zh6 = {
  "page.panel": "\u51B3\u7B56",
  "page.navCountAria": "{count} \u9879\u51B3\u7B56\u7B49\u5F85\u4F60\u5904\u7406",
  "page.summary": "{threads} \u4E2A\u7EBF\u7A0B\u4E2D\u6709 {count} \u9879\u5F85\u51B3\u7B56\uFF1B{reports} \u9879\u7B49\u5F85 Report",
  "page.viewsLabel": "\u51B3\u7B56\u89C6\u56FE",
  "page.loading": "\u6B63\u5728\u52A0\u8F7D\u51B3\u7B56",
  "page.retry": "\u91CD\u8BD5",
  "page.loadError": "\u65E0\u6CD5\u52A0\u8F7D\u6B64\u9879\u3002",
  "page.itemUnavailable": "\u6B64\u9879\u5DF2\u4E0D\u53EF\u7528\u3002",
  "page.archivedAnswer": "\u6062\u590D\u7EBF\u7A0B\u540E\u5373\u53EF\u56DE\u7B54\u3002",
  "page.openThread": "\u5728\u7EBF\u7A0B\u4E2D\u6253\u5F00",
  "page.age.minutes": "\u5DF2\u5F00\u653E {count} \u5206\u949F",
  "page.age.hours": "\u5DF2\u5F00\u653E {count} \u5C0F\u65F6",
  "page.age.days": "\u5DF2\u5F00\u653E {count} \u5929",
  "page.imported": "\u5BFC\u5165\u4E8E {date}",
  "page.move.user": "\u7531\u4F60\u5904\u7406",
  "page.move.thread": "\u7531\u7EBF\u7A0B\u5904\u7406",
  "page.move.report": "\u7B49\u5F85 Report",
  "page.move.none": "\u65E0\u9700\u5904\u7406",
  "page.reportItems": "Reports",
  "page.includeReports": "\u5305\u542B Reports",
  "page.reportsUnavailable": "\u6B64\u7EC4\u5408\u4E0D\u63D0\u4F9B\u7EBF\u7A0B\u5D4C\u5957\u3002",
  "page.noReportItems": "\u5D4C\u5957 Reports \u4E2D\u6CA1\u6709\u5F85\u51B3\u7B56\u9879\u3002",
  "page.filterLabel": "\u51B3\u7B56\u7B5B\u9009",
  "page.waiting": "\u7B49\u5F85\u6211\u5904\u7406",
  "page.allOpen": "\u5168\u90E8\u5F85\u51B3\u7B56",
  "page.emptyWaiting": "\u6CA1\u6709\u7B49\u5F85\u4F60\u5904\u7406\u7684\u51B3\u7B56\u3002",
  "page.emptyOpen": "\u6CA1\u6709\u5F85\u51B3\u7B56\u9879\u3002",
  "page.archivedSection": "\u5DF2\u5F52\u6863\u7EBF\u7A0B\uFF08{count}\uFF09",
  "page.stale": "\u76EE\u5F55\u5DF2\u65AD\u5F00\u8FDE\u63A5\uFF0C\u8FD9\u4E9B\u884C\u53EF\u80FD\u5DF2\u8FC7\u671F\u3002",
  "page.qaSearchLabel": "\u641C\u7D22\u95EE\u9898\u548C\u7B54\u6848",
  "page.qaSummary": "\u6B63\u5728\u8FDB\u884C\u7684\u95EE\u9898\uFF1A{questions}\uFF1B\u7EBF\u7A0B\uFF1A{threads}\uFF1B\u6709\u65B0\u56DE\u7B54\uFF1A{withNewAnswers}",
  "page.qaSearchPlaceholder": "\u641C\u7D22\u95EE\u7B54",
  "page.qaEmpty": "\u6CA1\u6709\u8FDB\u884C\u4E2D\u7684\u95EE\u7B54\u3002",
  "page.qaThreadLoading": "\u6B63\u5728\u52A0\u8F7D {thread}\u2026",
  "page.qaLoadingCount": "\u672C\u6279\u52A0\u8F7D {count} \u4E2A\u7EBF\u7A0B\u7684\u95EE\u7B54\u6B63\u6587\u3002",
  "page.qaLoadMore": "\u518D\u52A0\u8F7D {count} \u4E2A\u7EBF\u7A0B",
  "page.quiet": "\u9759\u9ED8",
  "page.quietSummary": "{count} \u4E2A\u6CA1\u6709\u5F85\u51B3\u7B56\u9879\u6216\u8FDB\u884C\u4E2D\u95EE\u7B54\u7684\u6839\u7EBF\u7A0B\u4E0E\u72EC\u7ACB Report\u3002",
  "page.quietEmpty": "\u6240\u6709\u6D3B\u8DC3\u6839\u7EBF\u7A0B\u4E0E\u72EC\u7ACB Report \u90FD\u6709\u5F85\u51B3\u7B56\u9879\u6216\u8FDB\u884C\u4E2D\u95EE\u7B54\u3002",
  "page.quietRoot": "\u6839\u7EBF\u7A0B",
  "page.quietDetached": "\u72EC\u7ACB Report",
  "page.quietRunning": "\u8FD0\u884C\u4E2D",
  "page.quietIdle": "\u7A7A\u95F2"
};
var ja6 = {
  "page.panel": "\u6C7A\u5B9A\u4E8B\u9805",
  "page.navCountAria": "\u3042\u306A\u305F\u306E\u56DE\u7B54\u3092\u5F85\u3063\u3066\u3044\u308B\u6C7A\u5B9A {count} \u4EF6",
  "page.summary": "{threads} \u30B9\u30EC\u30C3\u30C9\u306B {count} \u4EF6\u306E\u672A\u6C7A\u4E8B\u9805\u3001{reports} \u4EF6\u304C Report \u5F85\u3061",
  "page.viewsLabel": "\u6C7A\u5B9A\u30D3\u30E5\u30FC",
  "page.loading": "\u6C7A\u5B9A\u4E8B\u9805\u3092\u8AAD\u307F\u8FBC\u307F\u4E2D",
  "page.retry": "\u518D\u8A66\u884C",
  "page.loadError": "\u3053\u306E\u9805\u76EE\u3092\u8AAD\u307F\u8FBC\u3081\u307E\u305B\u3093\u3067\u3057\u305F\u3002",
  "page.itemUnavailable": "\u3053\u306E\u9805\u76EE\u306F\u5229\u7528\u3067\u304D\u306A\u304F\u306A\u308A\u307E\u3057\u305F\u3002",
  "page.archivedAnswer": "\u56DE\u7B54\u3059\u308B\u306B\u306F\u30B9\u30EC\u30C3\u30C9\u3092\u5FA9\u5143\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
  "page.openThread": "\u30B9\u30EC\u30C3\u30C9\u3067\u958B\u304F",
  "page.age.minutes": "\u672A\u6C7A {count} \u5206",
  "page.age.hours": "\u672A\u6C7A {count} \u6642\u9593",
  "page.age.days": "\u672A\u6C7A {count} \u65E5",
  "page.imported": "{date}\u306B\u30A4\u30F3\u30DD\u30FC\u30C8",
  "page.move.user": "\u3042\u306A\u305F\u306E\u756A",
  "page.move.thread": "\u30B9\u30EC\u30C3\u30C9\u306E\u756A",
  "page.move.report": "Report \u5F85\u3061",
  "page.move.none": "\u5BFE\u5FDC\u4E0D\u8981",
  "page.reportItems": "Reports",
  "page.includeReports": "Reports \u3092\u542B\u3081\u308B",
  "page.reportsUnavailable": "\u3053\u306E\u69CB\u6210\u3067\u306F\u30B9\u30EC\u30C3\u30C9\u306E\u5165\u308C\u5B50\u3092\u5229\u7528\u3067\u304D\u307E\u305B\u3093\u3002",
  "page.noReportItems": "\u5165\u308C\u5B50\u306E Reports \u306B\u672A\u6C7A\u4E8B\u9805\u306F\u3042\u308A\u307E\u305B\u3093\u3002",
  "page.filterLabel": "\u6C7A\u5B9A\u30D5\u30A3\u30EB\u30BF\u30FC",
  "page.waiting": "\u81EA\u5206\u5F85\u3061",
  "page.allOpen": "\u3059\u3079\u3066\u306E\u672A\u6C7A\u4E8B\u9805",
  "page.emptyWaiting": "\u3042\u306A\u305F\u306E\u56DE\u7B54\u3092\u5F85\u3063\u3066\u3044\u308B\u6C7A\u5B9A\u306F\u3042\u308A\u307E\u305B\u3093\u3002",
  "page.emptyOpen": "\u672A\u6C7A\u4E8B\u9805\u306F\u3042\u308A\u307E\u305B\u3093\u3002",
  "page.archivedSection": "\u30A2\u30FC\u30AB\u30A4\u30D6\u6E08\u307F\u30B9\u30EC\u30C3\u30C9\uFF08{count}\uFF09",
  "page.stale": "\u30AB\u30BF\u30ED\u30B0\u304C\u5207\u65AD\u3055\u308C\u3066\u3044\u307E\u3059\u3002\u884C\u304C\u53E4\u3044\u53EF\u80FD\u6027\u304C\u3042\u308A\u307E\u3059\u3002",
  "page.qaSearchLabel": "\u8CEA\u554F\u3068\u56DE\u7B54\u3092\u691C\u7D22",
  "page.qaSummary": "\u9032\u884C\u4E2D\u306E\u8CEA\u554F: {questions}; \u30B9\u30EC\u30C3\u30C9: {threads}; \u65B0\u3057\u3044\u56DE\u7B54\u3042\u308A: {withNewAnswers}",
  "page.qaSearchPlaceholder": "Q&A \u3092\u691C\u7D22",
  "page.qaEmpty": "\u9032\u884C\u4E2D\u306E Q&A \u306F\u3042\u308A\u307E\u305B\u3093\u3002",
  "page.qaThreadLoading": "{thread} \u3092\u8AAD\u307F\u8FBC\u307F\u4E2D\u2026",
  "page.qaLoadingCount": "\u3053\u306E\u30D0\u30C3\u30C1\u3067\u306F {count} \u30B9\u30EC\u30C3\u30C9\u306E Q&A \u672C\u6587\u3092\u8AAD\u307F\u8FBC\u307F\u307E\u3059\u3002",
  "page.qaLoadMore": "\u3055\u3089\u306B {count} \u30B9\u30EC\u30C3\u30C9\u3092\u8AAD\u307F\u8FBC\u3080",
  "page.quiet": "Quiet",
  "page.quietSummary": en6["page.quietSummary"],
  "page.quietEmpty": en6["page.quietEmpty"],
  "page.quietRoot": en6["page.quietRoot"],
  "page.quietDetached": en6["page.quietDetached"],
  "page.quietRunning": en6["page.quietRunning"],
  "page.quietIdle": en6["page.quietIdle"]
};
var es6 = {
  "page.panel": "Decisiones",
  "page.navCountAria": "{count} decisiones esperando por ti",
  "page.summary": "{count} abiertas en {threads} hilos; {reports} esperando un Report",
  "page.viewsLabel": "Vistas de decisiones",
  "page.loading": "Cargando decisiones",
  "page.retry": "Reintentar",
  "page.loadError": "No se pudo cargar este elemento.",
  "page.itemUnavailable": "Este elemento ya no est\xE1 disponible.",
  "page.archivedAnswer": "Restaura el hilo para responder.",
  "page.openThread": "Abrir en el hilo",
  "page.age.minutes": "{count} min abierta",
  "page.age.hours": "{count} h abierta",
  "page.age.days": "{count} d abierta",
  "page.imported": "Importada el {date}",
  "page.move.user": "Tu turno",
  "page.move.thread": "Turno del hilo",
  "page.move.report": "Esperando su Report",
  "page.move.none": "Nada pendiente",
  "page.reportItems": "Reports",
  "page.includeReports": "Incluir Reports",
  "page.reportsUnavailable": "El anidamiento de hilos no est\xE1 disponible en esta composici\xF3n.",
  "page.noReportItems": "No hay decisiones abiertas en los Reports anidados.",
  "page.filterLabel": "Filtro de decisiones",
  "page.waiting": "Esperando por m\xED",
  "page.allOpen": "Todas las abiertas",
  "page.emptyWaiting": "No hay decisiones esperando por ti.",
  "page.emptyOpen": "No hay decisiones abiertas.",
  "page.archivedSection": "Hilos archivados ({count})",
  "page.stale": "El cat\xE1logo est\xE1 desconectado. Estas filas pueden estar desactualizadas.",
  "page.qaSearchLabel": "Buscar preguntas y respuestas",
  "page.qaSummary": "Preguntas activas: {questions}; hilos: {threads}; con respuestas nuevas: {withNewAnswers}",
  "page.qaSearchPlaceholder": "Buscar en Q&A",
  "page.qaEmpty": "No hay Q&A activas.",
  "page.qaThreadLoading": "Cargando {thread}\u2026",
  "page.qaLoadingCount": "Contenido de Q&A de {count} hilos en este lote.",
  "page.qaLoadMore": "Cargar {count} hilos m\xE1s",
  "page.quiet": "Quiet",
  "page.quietSummary": en6["page.quietSummary"],
  "page.quietEmpty": en6["page.quietEmpty"],
  "page.quietRoot": en6["page.quietRoot"],
  "page.quietDetached": en6["page.quietDetached"],
  "page.quietRunning": en6["page.quietRunning"],
  "page.quietIdle": en6["page.quietIdle"]
};
var fr6 = {
  "page.panel": "D\xE9cisions",
  "page.navCountAria": "{count} d\xE9cisions en attente de votre r\xE9ponse",
  "page.summary": "{count} ouvertes dans {threads} fils ; {reports} en attente d\u2019un Report",
  "page.viewsLabel": "Vues des d\xE9cisions",
  "page.loading": "Chargement des d\xE9cisions",
  "page.retry": "R\xE9essayer",
  "page.loadError": "Impossible de charger cet \xE9l\xE9ment.",
  "page.itemUnavailable": "Cet \xE9l\xE9ment n\u2019est plus disponible.",
  "page.archivedAnswer": "Restaurez le fil pour r\xE9pondre.",
  "page.openThread": "Ouvrir dans le fil",
  "page.age.minutes": "Ouverte depuis {count} min",
  "page.age.hours": "Ouverte depuis {count} h",
  "page.age.days": "Ouverte depuis {count} j",
  "page.imported": "Import\xE9e le {date}",
  "page.move.user": "\xC0 vous",
  "page.move.thread": "Au fil",
  "page.move.report": "En attente de son Report",
  "page.move.none": "Rien \xE0 faire",
  "page.reportItems": "Reports",
  "page.includeReports": "Inclure les Reports",
  "page.reportsUnavailable": "L\u2019imbrication des fils n\u2019est pas disponible dans cette composition.",
  "page.noReportItems": "Aucune d\xE9cision ouverte dans les Reports imbriqu\xE9s.",
  "page.filterLabel": "Filtre des d\xE9cisions",
  "page.waiting": "En attente de moi",
  "page.allOpen": "Toutes les ouvertes",
  "page.emptyWaiting": "Aucune d\xE9cision ne vous attend.",
  "page.emptyOpen": "Aucune d\xE9cision ouverte.",
  "page.archivedSection": "Fils archiv\xE9s ({count})",
  "page.stale": "Le catalogue est d\xE9connect\xE9. Ces lignes peuvent \xEAtre obsol\xE8tes.",
  "page.qaSearchLabel": "Rechercher des questions et r\xE9ponses",
  "page.qaSummary": "Questions actives : {questions} ; fils : {threads} ; avec nouvelles r\xE9ponses : {withNewAnswers}",
  "page.qaSearchPlaceholder": "Rechercher dans Q&A",
  "page.qaEmpty": "Aucune Q&A active.",
  "page.qaThreadLoading": "Chargement de {thread}\u2026",
  "page.qaLoadingCount": "Contenu Q&A de {count} fils dans ce lot.",
  "page.qaLoadMore": "Charger {count} fils suppl\xE9mentaires",
  "page.quiet": "Quiet",
  "page.quietSummary": en6["page.quietSummary"],
  "page.quietEmpty": en6["page.quietEmpty"],
  "page.quietRoot": en6["page.quietRoot"],
  "page.quietDetached": en6["page.quietDetached"],
  "page.quietRunning": en6["page.quietRunning"],
  "page.quietIdle": en6["page.quietIdle"]
};
var de6 = {
  "page.panel": "Entscheidungen",
  "page.navCountAria": "{count} Entscheidungen warten auf dich",
  "page.summary": "{count} offen in {threads} Threads; {reports} warten auf einen Report",
  "page.viewsLabel": "Entscheidungsansichten",
  "page.loading": "Entscheidungen werden geladen",
  "page.retry": "Erneut versuchen",
  "page.loadError": "Dieses Element konnte nicht geladen werden.",
  "page.itemUnavailable": "Dieses Element ist nicht mehr verf\xFCgbar.",
  "page.archivedAnswer": "Stelle den Thread wieder her, um zu antworten.",
  "page.openThread": "Im Thread \xF6ffnen",
  "page.age.minutes": "{count} Min. offen",
  "page.age.hours": "{count} Std. offen",
  "page.age.days": "{count} T offen",
  "page.imported": "Importiert am {date}",
  "page.move.user": "Du bist am Zug",
  "page.move.thread": "Thread ist am Zug",
  "page.move.report": "Wartet auf seinen Report",
  "page.move.none": "Nichts zu tun",
  "page.reportItems": "Reports",
  "page.includeReports": "Reports einbeziehen",
  "page.reportsUnavailable": "Thread-Verschachtelung ist in dieser Zusammensetzung nicht verf\xFCgbar.",
  "page.noReportItems": "Keine offenen Entscheidungen in verschachtelten Reports.",
  "page.filterLabel": "Entscheidungsfilter",
  "page.waiting": "Wartet auf mich",
  "page.allOpen": "Alle offenen",
  "page.emptyWaiting": "Keine Entscheidungen warten auf dich.",
  "page.emptyOpen": "Keine offenen Entscheidungen.",
  "page.archivedSection": "Archivierte Threads ({count})",
  "page.stale": "Der Katalog ist getrennt. Diese Zeilen k\xF6nnen veraltet sein.",
  "page.qaSearchLabel": "Fragen und Antworten suchen",
  "page.qaSummary": "Aktive Fragen: {questions}; Threads: {threads}; mit neuen Antworten: {withNewAnswers}",
  "page.qaSearchPlaceholder": "Q&A durchsuchen",
  "page.qaEmpty": "Keine aktiven Q&A.",
  "page.qaThreadLoading": "{thread} wird geladen\u2026",
  "page.qaLoadingCount": "Q&A-Inhalte von {count} Threads in diesem Stapel.",
  "page.qaLoadMore": "{count} weitere Threads laden",
  "page.quiet": "Quiet",
  "page.quietSummary": en6["page.quietSummary"],
  "page.quietEmpty": en6["page.quietEmpty"],
  "page.quietRoot": en6["page.quietRoot"],
  "page.quietDetached": en6["page.quietDetached"],
  "page.quietRunning": en6["page.quietRunning"],
  "page.quietIdle": en6["page.quietIdle"]
};
var ru6 = {
  "page.panel": "\u0420\u0435\u0448\u0435\u043D\u0438\u044F",
  "page.navCountAria": "\u0420\u0435\u0448\u0435\u043D\u0438\u0439, \u043E\u0436\u0438\u0434\u0430\u044E\u0449\u0438\u0445 \u0432\u0430\u0441: {count}",
  "page.summary": "{count} \u043E\u0442\u043A\u0440\u044B\u0442\u043E \u0432 {threads} \u0442\u0440\u0435\u0434\u0430\u0445; {reports} \u0436\u0434\u0443\u0442 Report",
  "page.viewsLabel": "\u041F\u0440\u0435\u0434\u0441\u0442\u0430\u0432\u043B\u0435\u043D\u0438\u044F \u0440\u0435\u0448\u0435\u043D\u0438\u0439",
  "page.loading": "\u0417\u0430\u0433\u0440\u0443\u0437\u043A\u0430 \u0440\u0435\u0448\u0435\u043D\u0438\u0439",
  "page.retry": "\u041F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u044C",
  "page.loadError": "\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u0437\u0430\u0433\u0440\u0443\u0437\u0438\u0442\u044C \u044D\u0442\u043E\u0442 \u044D\u043B\u0435\u043C\u0435\u043D\u0442.",
  "page.itemUnavailable": "\u042D\u0442\u043E\u0442 \u044D\u043B\u0435\u043C\u0435\u043D\u0442 \u0431\u043E\u043B\u044C\u0448\u0435 \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u0435\u043D.",
  "page.archivedAnswer": "\u0412\u043E\u0441\u0441\u0442\u0430\u043D\u043E\u0432\u0438\u0442\u0435 \u0442\u0440\u0435\u0434, \u0447\u0442\u043E\u0431\u044B \u043E\u0442\u0432\u0435\u0442\u0438\u0442\u044C.",
  "page.openThread": "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u0432 \u0442\u0440\u0435\u0434\u0435",
  "page.age.minutes": "\u041E\u0442\u043A\u0440\u044B\u0442\u043E {count} \u043C\u0438\u043D",
  "page.age.hours": "\u041E\u0442\u043A\u0440\u044B\u0442\u043E {count} \u0447",
  "page.age.days": "\u041E\u0442\u043A\u0440\u044B\u0442\u043E {count} \u0434\u043D",
  "page.imported": "\u0418\u043C\u043F\u043E\u0440\u0442\u0438\u0440\u043E\u0432\u0430\u043D\u043E {date}",
  "page.move.user": "\u0412\u0430\u0448 \u0445\u043E\u0434",
  "page.move.thread": "\u0425\u043E\u0434 \u0442\u0440\u0435\u0434\u0430",
  "page.move.report": "\u041E\u0436\u0438\u0434\u0430\u0435\u0442 \u0435\u0433\u043E Report",
  "page.move.none": "\u041D\u0438\u0447\u0435\u0433\u043E \u043D\u0435 \u0442\u0440\u0435\u0431\u0443\u0435\u0442\u0441\u044F",
  "page.reportItems": "Reports",
  "page.includeReports": "\u0412\u043A\u043B\u044E\u0447\u0438\u0442\u044C Reports",
  "page.reportsUnavailable": "\u0412\u043B\u043E\u0436\u0435\u043D\u043D\u043E\u0441\u0442\u044C \u0442\u0440\u0435\u0434\u043E\u0432 \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u043D\u0430 \u0432 \u044D\u0442\u043E\u0439 \u043A\u043E\u043D\u0444\u0438\u0433\u0443\u0440\u0430\u0446\u0438\u0438.",
  "page.noReportItems": "\u041D\u0435\u0442 \u043E\u0442\u043A\u0440\u044B\u0442\u044B\u0445 \u0440\u0435\u0448\u0435\u043D\u0438\u0439 \u0432\u043E \u0432\u043B\u043E\u0436\u0435\u043D\u043D\u044B\u0445 Reports.",
  "page.filterLabel": "\u0424\u0438\u043B\u044C\u0442\u0440 \u0440\u0435\u0448\u0435\u043D\u0438\u0439",
  "page.waiting": "\u0416\u0434\u0443\u0442 \u043C\u0435\u043D\u044F",
  "page.allOpen": "\u0412\u0441\u0435 \u043E\u0442\u043A\u0440\u044B\u0442\u044B\u0435",
  "page.emptyWaiting": "\u041D\u0435\u0442 \u0440\u0435\u0448\u0435\u043D\u0438\u0439, \u043E\u0436\u0438\u0434\u0430\u044E\u0449\u0438\u0445 \u0432\u0430\u0441.",
  "page.emptyOpen": "\u041D\u0435\u0442 \u043E\u0442\u043A\u0440\u044B\u0442\u044B\u0445 \u0440\u0435\u0448\u0435\u043D\u0438\u0439.",
  "page.archivedSection": "\u0410\u0440\u0445\u0438\u0432\u043D\u044B\u0435 \u0442\u0440\u0435\u0434\u044B ({count})",
  "page.stale": "\u041A\u0430\u0442\u0430\u043B\u043E\u0433 \u043E\u0442\u043A\u043B\u044E\u0447\u0451\u043D. \u0421\u0442\u0440\u043E\u043A\u0438 \u043C\u043E\u0433\u0443\u0442 \u0431\u044B\u0442\u044C \u0443\u0441\u0442\u0430\u0440\u0435\u0432\u0448\u0438\u043C\u0438.",
  "page.qaSearchLabel": "\u041F\u043E\u0438\u0441\u043A \u0432\u043E\u043F\u0440\u043E\u0441\u043E\u0432 \u0438 \u043E\u0442\u0432\u0435\u0442\u043E\u0432",
  "page.qaSummary": "\u0410\u043A\u0442\u0438\u0432\u043D\u044B\u0435 \u0432\u043E\u043F\u0440\u043E\u0441\u044B: {questions}; \u0442\u0440\u0435\u0434\u044B: {threads}; \u0441 \u043D\u043E\u0432\u044B\u043C\u0438 \u043E\u0442\u0432\u0435\u0442\u0430\u043C\u0438: {withNewAnswers}",
  "page.qaSearchPlaceholder": "\u041F\u043E\u0438\u0441\u043A \u0432 Q&A",
  "page.qaEmpty": "\u041D\u0435\u0442 \u0430\u043A\u0442\u0438\u0432\u043D\u044B\u0445 Q&A.",
  "page.qaThreadLoading": "\u0417\u0430\u0433\u0440\u0443\u0437\u043A\u0430 {thread}\u2026",
  "page.qaLoadingCount": "\u0422\u0435\u043A\u0441\u0442\u044B Q&A \u0438\u0437 {count} \u0442\u0440\u0435\u0434\u043E\u0432 \u0432 \u044D\u0442\u043E\u0439 \u043F\u0430\u0440\u0442\u0438\u0438.",
  "page.qaLoadMore": "\u0417\u0430\u0433\u0440\u0443\u0437\u0438\u0442\u044C \u0435\u0449\u0451 {count} \u0442\u0440\u0435\u0434\u043E\u0432",
  "page.quiet": "Quiet",
  "page.quietSummary": en6["page.quietSummary"],
  "page.quietEmpty": en6["page.quietEmpty"],
  "page.quietRoot": en6["page.quietRoot"],
  "page.quietDetached": en6["page.quietDetached"],
  "page.quietRunning": en6["page.quietRunning"],
  "page.quietIdle": en6["page.quietIdle"]
};
var pt6 = {
  "page.panel": "Decis\xF5es",
  "page.navCountAria": "{count} decis\xF5es aguardando por voc\xEA",
  "page.summary": "{count} abertas em {threads} threads; {reports} aguardando um Report",
  "page.viewsLabel": "Visualiza\xE7\xF5es de decis\xF5es",
  "page.loading": "Carregando decis\xF5es",
  "page.retry": "Tentar novamente",
  "page.loadError": "N\xE3o foi poss\xEDvel carregar este item.",
  "page.itemUnavailable": "Este item n\xE3o est\xE1 mais dispon\xEDvel.",
  "page.archivedAnswer": "Restaure o thread para responder.",
  "page.openThread": "Abrir no thread",
  "page.age.minutes": "Aberta h\xE1 {count} min",
  "page.age.hours": "Aberta h\xE1 {count} h",
  "page.age.days": "Aberta h\xE1 {count} d",
  "page.imported": "Importada em {date}",
  "page.move.user": "Sua vez",
  "page.move.thread": "Vez do thread",
  "page.move.report": "Aguardando seu Report",
  "page.move.none": "Nada pendente",
  "page.reportItems": "Reports",
  "page.includeReports": "Incluir Reports",
  "page.reportsUnavailable": "O aninhamento de threads n\xE3o est\xE1 dispon\xEDvel nesta composi\xE7\xE3o.",
  "page.noReportItems": "N\xE3o h\xE1 decis\xF5es abertas nos Reports aninhados.",
  "page.filterLabel": "Filtro de decis\xF5es",
  "page.waiting": "Aguardando por mim",
  "page.allOpen": "Todas as abertas",
  "page.emptyWaiting": "N\xE3o h\xE1 decis\xF5es aguardando por voc\xEA.",
  "page.emptyOpen": "N\xE3o h\xE1 decis\xF5es abertas.",
  "page.archivedSection": "Threads arquivados ({count})",
  "page.stale": "O cat\xE1logo est\xE1 desconectado. Estas linhas podem estar desatualizadas.",
  "page.qaSearchLabel": "Pesquisar perguntas e respostas",
  "page.qaSummary": "Perguntas ativas: {questions}; threads: {threads}; com respostas novas: {withNewAnswers}",
  "page.qaSearchPlaceholder": "Pesquisar em Q&A",
  "page.qaEmpty": "N\xE3o h\xE1 Q&A ativas.",
  "page.qaThreadLoading": "Carregando {thread}\u2026",
  "page.qaLoadingCount": "Conte\xFAdos de Q&A de {count} threads neste lote.",
  "page.qaLoadMore": "Carregar mais {count} threads",
  "page.quiet": "Quiet",
  "page.quietSummary": en6["page.quietSummary"],
  "page.quietEmpty": en6["page.quietEmpty"],
  "page.quietRoot": en6["page.quietRoot"],
  "page.quietDetached": en6["page.quietDetached"],
  "page.quietRunning": en6["page.quietRunning"],
  "page.quietIdle": en6["page.quietIdle"]
};

// src/client/locales/qa.ts
var qa_exports = {};
__export(qa_exports, {
  de: () => de7,
  en: () => en7,
  es: () => es7,
  fr: () => fr7,
  ja: () => ja7,
  pt: () => pt7,
  ru: () => ru7,
  zh: () => zh7
});
var en7 = {
  "qa.title": "{title}: Q&A",
  "qa.liveCount": "Live questions: {count}",
  "qa.empty": "None.",
  "qa.loading": "Loading Q&A\u2026",
  "qa.loadError": "Could not load the Q&A of this thread.",
  "qa.retry": "Retry",
  "qa.stale": "Live updates stopped. Reconnecting\u2026",
  "qa.archived": "This thread is archived. Restore it to ask a question.",
  "qa.sendFailed": "Could not send the question. Try again.",
  "qa.question": "{label} ({time}).",
  "qa.answer": "A.",
  "qa.dispatched": 'Dispatched to "{thread}".',
  "qa.followUp.placeholder": "Follow up on {label}\u2026",
  "qa.followUp.send": "Send the follow-up on {label}",
  "qa.composer.placeholder": "Ask a question\u2026",
  "qa.markdown.copy": "Copy",
  "qa.markdown.copied": "Copied",
  "qa.markdown.code": "Code",
  "qa.markdown.wrap": "Wrap lines",
  "qa.markdown.unwrap": "Do not wrap lines",
  "qa.markdown.footnotes": "Footnotes"
};
var zh7 = {
  "qa.title": "{title}\uFF1A\u95EE\u7B54",
  "qa.liveCount": "\u8FDB\u884C\u4E2D\u95EE\u9898\uFF1A{count}",
  "qa.empty": "\u65E0\u3002",
  "qa.loading": "\u6B63\u5728\u52A0\u8F7D\u95EE\u7B54\u2026",
  "qa.loadError": "\u65E0\u6CD5\u52A0\u8F7D\u6B64\u4F1A\u8BDD\u7684\u95EE\u7B54\u3002",
  "qa.retry": "\u91CD\u8BD5",
  "qa.stale": "\u5B9E\u65F6\u66F4\u65B0\u5DF2\u505C\u6B62\u3002\u6B63\u5728\u91CD\u65B0\u8FDE\u63A5\u2026",
  "qa.archived": "\u6B64\u4F1A\u8BDD\u5DF2\u5F52\u6863\u3002\u8BF7\u6062\u590D\u540E\u518D\u63D0\u95EE",
  "qa.sendFailed": "\u65E0\u6CD5\u53D1\u9001\u95EE\u9898\uFF0C\u8BF7\u91CD\u8BD5",
  "qa.question": "{label}\uFF08{time}\uFF09\u3002",
  "qa.answer": "\u7B54\u3002",
  "qa.dispatched": "\u5DF2\u8F6C\u4EA4\u7ED9\u201C{thread}\u201D\u3002",
  "qa.followUp.placeholder": "\u7EE7\u7EED\u8FFD\u95EE {label}\u2026",
  "qa.followUp.send": "\u53D1\u9001\u5BF9 {label} \u7684\u8FFD\u95EE",
  "qa.composer.placeholder": "\u63D0\u51FA\u4E00\u4E2A\u95EE\u9898\u2026",
  "qa.markdown.copy": "\u590D\u5236",
  "qa.markdown.copied": "\u5DF2\u590D\u5236",
  "qa.markdown.code": "\u4EE3\u7801",
  "qa.markdown.wrap": "\u81EA\u52A8\u6362\u884C",
  "qa.markdown.unwrap": "\u53D6\u6D88\u81EA\u52A8\u6362\u884C",
  "qa.markdown.footnotes": "\u811A\u6CE8"
};
var ja7 = {
  "qa.title": "{title}\uFF1AQ&A",
  "qa.liveCount": "\u9032\u884C\u4E2D\u306E\u8CEA\u554F: {count}",
  "qa.empty": "\u306A\u3057\u3002",
  "qa.loading": "Q&A\u3092\u8AAD\u307F\u8FBC\u307F\u4E2D\u2026",
  "qa.loadError": "\u3053\u306E\u30B9\u30EC\u30C3\u30C9\u306EQ&A\u3092\u8AAD\u307F\u8FBC\u3081\u307E\u305B\u3093\u3067\u3057\u305F\u3002",
  "qa.retry": "\u518D\u8A66\u884C",
  "qa.stale": "\u30E9\u30A4\u30D6\u66F4\u65B0\u304C\u505C\u6B62\u3057\u307E\u3057\u305F\u3002\u518D\u63A5\u7D9A\u3057\u3066\u3044\u307E\u3059\u2026",
  "qa.archived": "\u3053\u306E\u30B9\u30EC\u30C3\u30C9\u306F\u30A2\u30FC\u30AB\u30A4\u30D6\u3055\u308C\u3066\u3044\u307E\u3059\u3002\u5FA9\u5143\u3057\u3066\u304B\u3089\u8CEA\u554F\u3057\u3066\u304F\u3060\u3055\u3044\u3002",
  "qa.sendFailed": "\u8CEA\u554F\u3092\u9001\u4FE1\u3067\u304D\u307E\u305B\u3093\u3067\u3057\u305F\u3002\u3082\u3046\u4E00\u5EA6\u304A\u8A66\u3057\u304F\u3060\u3055\u3044\u3002",
  "qa.question": "{label}\uFF08{time}\uFF09\u3002",
  "qa.answer": "A\u3002",
  "qa.dispatched": "\u300C{thread}\u300D\u306B\u4F9D\u983C\u6E08\u307F\u3002",
  "qa.followUp.placeholder": "{label}\u306B\u8FFD\u52A0\u3067\u8CEA\u554F\u2026",
  "qa.followUp.send": "{label}\u3078\u306E\u8FFD\u52A0\u8CEA\u554F\u3092\u9001\u4FE1",
  "qa.composer.placeholder": "\u8CEA\u554F\u3092\u5165\u529B\u2026",
  "qa.markdown.copy": "\u30B3\u30D4\u30FC",
  "qa.markdown.copied": "\u30B3\u30D4\u30FC\u3057\u307E\u3057\u305F",
  "qa.markdown.code": "\u30B3\u30FC\u30C9",
  "qa.markdown.wrap": "\u884C\u3092\u6298\u308A\u8FD4\u3059",
  "qa.markdown.unwrap": "\u884C\u3092\u6298\u308A\u8FD4\u3055\u306A\u3044",
  "qa.markdown.footnotes": "\u811A\u6CE8"
};
var es7 = {
  "qa.title": "{title}: preguntas y respuestas",
  "qa.liveCount": "Preguntas activas: {count}",
  "qa.empty": "Ninguna.",
  "qa.loading": "Cargando preguntas y respuestas\u2026",
  "qa.loadError": "No se pudieron cargar las preguntas y respuestas de este hilo.",
  "qa.retry": "Reintentar",
  "qa.stale": "Las actualizaciones en vivo se detuvieron. Reconectando\u2026",
  "qa.archived": "Este hilo est\xE1 archivado. Rest\xE1uralo para hacer una pregunta.",
  "qa.sendFailed": "No se pudo enviar la pregunta. Int\xE9ntalo de nuevo.",
  "qa.question": "{label} ({time}).",
  "qa.answer": "R.",
  "qa.dispatched": "Enviado a \xAB{thread}\xBB.",
  "qa.followUp.placeholder": "Pregunta de seguimiento sobre {label}\u2026",
  "qa.followUp.send": "Enviar la pregunta de seguimiento sobre {label}",
  "qa.composer.placeholder": "Haz una pregunta\u2026",
  "qa.markdown.copy": "Copiar",
  "qa.markdown.copied": "Copiado",
  "qa.markdown.code": "C\xF3digo",
  "qa.markdown.wrap": "Ajustar l\xEDneas",
  "qa.markdown.unwrap": "No ajustar l\xEDneas",
  "qa.markdown.footnotes": "Notas al pie"
};
var fr7 = {
  "qa.title": "{title} : questions et r\xE9ponses",
  "qa.liveCount": "Questions actives : {count}",
  "qa.empty": "Aucune.",
  "qa.loading": "Chargement des questions et r\xE9ponses\u2026",
  "qa.loadError": "Impossible de charger les questions et r\xE9ponses de ce fil.",
  "qa.retry": "R\xE9essayer",
  "qa.stale": "Les mises \xE0 jour en direct sont arr\xEAt\xE9es. Reconnexion\u2026",
  "qa.archived": "Ce fil est archiv\xE9. Restaurez-le pour poser une question.",
  "qa.sendFailed": "Impossible d\u2019envoyer la question. R\xE9essayez.",
  "qa.question": "{label} ({time}).",
  "qa.answer": "R.",
  "qa.dispatched": "Transmis \xE0 \xAB {thread} \xBB.",
  "qa.followUp.placeholder": "Question de suivi sur {label}\u2026",
  "qa.followUp.send": "Envoyer la question de suivi sur {label}",
  "qa.composer.placeholder": "Posez une question\u2026",
  "qa.markdown.copy": "Copier",
  "qa.markdown.copied": "Copi\xE9",
  "qa.markdown.code": "Code",
  "qa.markdown.wrap": "Renvoyer les lignes",
  "qa.markdown.unwrap": "Ne pas renvoyer les lignes",
  "qa.markdown.footnotes": "Notes de bas de page"
};
var de7 = {
  "qa.title": "{title}: Fragen und Antworten",
  "qa.liveCount": "Aktive Fragen: {count}",
  "qa.empty": "Keine.",
  "qa.loading": "Fragen und Antworten werden geladen\u2026",
  "qa.loadError": "Die Fragen und Antworten dieses Threads konnten nicht geladen werden.",
  "qa.retry": "Erneut versuchen",
  "qa.stale": "Live-Aktualisierungen wurden angehalten. Verbindung wird wiederhergestellt\u2026",
  "qa.archived": "Dieser Thread ist archiviert. Stelle ihn wieder her, um eine Frage zu stellen.",
  "qa.sendFailed": "Die Frage konnte nicht gesendet werden. Versuche es erneut.",
  "qa.question": "{label} ({time}).",
  "qa.answer": "A.",
  "qa.dispatched": "Weitergegeben an \u201E{thread}\u201C.",
  "qa.followUp.placeholder": "R\xFCckfrage zu {label}\u2026",
  "qa.followUp.send": "R\xFCckfrage zu {label} senden",
  "qa.composer.placeholder": "Stelle eine Frage\u2026",
  "qa.markdown.copy": "Kopieren",
  "qa.markdown.copied": "Kopiert",
  "qa.markdown.code": "Code",
  "qa.markdown.wrap": "Zeilen umbrechen",
  "qa.markdown.unwrap": "Zeilen nicht umbrechen",
  "qa.markdown.footnotes": "Fu\xDFnoten"
};
var ru7 = {
  "qa.title": "{title}: \u0432\u043E\u043F\u0440\u043E\u0441\u044B \u0438 \u043E\u0442\u0432\u0435\u0442\u044B",
  "qa.liveCount": "\u0410\u043A\u0442\u0438\u0432\u043D\u044B\u0435 \u0432\u043E\u043F\u0440\u043E\u0441\u044B: {count}",
  "qa.empty": "\u041D\u0435\u0442.",
  "qa.loading": "\u0417\u0430\u0433\u0440\u0443\u0437\u043A\u0430 \u0432\u043E\u043F\u0440\u043E\u0441\u043E\u0432 \u0438 \u043E\u0442\u0432\u0435\u0442\u043E\u0432\u2026",
  "qa.loadError": "\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u0437\u0430\u0433\u0440\u0443\u0437\u0438\u0442\u044C \u0432\u043E\u043F\u0440\u043E\u0441\u044B \u0438 \u043E\u0442\u0432\u0435\u0442\u044B \u044D\u0442\u043E\u0433\u043E \u0442\u0440\u0435\u0434\u0430.",
  "qa.retry": "\u041F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u044C",
  "qa.stale": "\u041E\u0431\u043D\u043E\u0432\u043B\u0435\u043D\u0438\u044F \u0432 \u0440\u0435\u0430\u043B\u044C\u043D\u043E\u043C \u0432\u0440\u0435\u043C\u0435\u043D\u0438 \u043E\u0441\u0442\u0430\u043D\u043E\u0432\u043B\u0435\u043D\u044B. \u0412\u044B\u043F\u043E\u043B\u043D\u044F\u0435\u0442\u0441\u044F \u043F\u043E\u0432\u0442\u043E\u0440\u043D\u043E\u0435 \u043F\u043E\u0434\u043A\u043B\u044E\u0447\u0435\u043D\u0438\u0435\u2026",
  "qa.archived": "\u042D\u0442\u043E\u0442 \u0442\u0440\u0435\u0434 \u0437\u0430\u0430\u0440\u0445\u0438\u0432\u0438\u0440\u043E\u0432\u0430\u043D. \u0412\u043E\u0441\u0441\u0442\u0430\u043D\u043E\u0432\u0438\u0442\u0435 \u0435\u0433\u043E, \u0447\u0442\u043E\u0431\u044B \u0437\u0430\u0434\u0430\u0442\u044C \u0432\u043E\u043F\u0440\u043E\u0441.",
  "qa.sendFailed": "\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u043E\u0442\u043F\u0440\u0430\u0432\u0438\u0442\u044C \u0432\u043E\u043F\u0440\u043E\u0441. \u041F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u0435 \u043F\u043E\u043F\u044B\u0442\u043A\u0443.",
  "qa.question": "{label} ({time}).",
  "qa.answer": "\u041E.",
  "qa.dispatched": "\u041F\u0435\u0440\u0435\u0434\u0430\u043D\u043E \u0432 \xAB{thread}\xBB.",
  "qa.followUp.placeholder": "\u0423\u0442\u043E\u0447\u043D\u044F\u044E\u0449\u0438\u0439 \u0432\u043E\u043F\u0440\u043E\u0441 \u043A {label}\u2026",
  "qa.followUp.send": "\u041E\u0442\u043F\u0440\u0430\u0432\u0438\u0442\u044C \u0443\u0442\u043E\u0447\u043D\u044F\u044E\u0449\u0438\u0439 \u0432\u043E\u043F\u0440\u043E\u0441 \u043A {label}",
  "qa.composer.placeholder": "\u0417\u0430\u0434\u0430\u0439\u0442\u0435 \u0432\u043E\u043F\u0440\u043E\u0441\u2026",
  "qa.markdown.copy": "\u041A\u043E\u043F\u0438\u0440\u043E\u0432\u0430\u0442\u044C",
  "qa.markdown.copied": "\u0421\u043A\u043E\u043F\u0438\u0440\u043E\u0432\u0430\u043D\u043E",
  "qa.markdown.code": "\u041A\u043E\u0434",
  "qa.markdown.wrap": "\u041F\u0435\u0440\u0435\u043D\u043E\u0441\u0438\u0442\u044C \u0441\u0442\u0440\u043E\u043A\u0438",
  "qa.markdown.unwrap": "\u041D\u0435 \u043F\u0435\u0440\u0435\u043D\u043E\u0441\u0438\u0442\u044C \u0441\u0442\u0440\u043E\u043A\u0438",
  "qa.markdown.footnotes": "\u0421\u043D\u043E\u0441\u043A\u0438"
};
var pt7 = {
  "qa.title": "{title}: perguntas e respostas",
  "qa.liveCount": "Perguntas ativas: {count}",
  "qa.empty": "Nenhuma.",
  "qa.loading": "Carregando perguntas e respostas\u2026",
  "qa.loadError": "N\xE3o foi poss\xEDvel carregar as perguntas e respostas desta conversa.",
  "qa.retry": "Tentar novamente",
  "qa.stale": "As atualiza\xE7\xF5es ao vivo pararam. Reconectando\u2026",
  "qa.archived": "Esta conversa est\xE1 arquivada. Restaure-a para fazer uma pergunta.",
  "qa.sendFailed": "N\xE3o foi poss\xEDvel enviar a pergunta. Tente novamente.",
  "qa.question": "{label} ({time}).",
  "qa.answer": "R.",
  "qa.dispatched": 'Encaminhado para "{thread}".',
  "qa.followUp.placeholder": "Pergunta de acompanhamento sobre {label}\u2026",
  "qa.followUp.send": "Enviar a pergunta de acompanhamento sobre {label}",
  "qa.composer.placeholder": "Fa\xE7a uma pergunta\u2026",
  "qa.markdown.copy": "Copiar",
  "qa.markdown.copied": "Copiado",
  "qa.markdown.code": "C\xF3digo",
  "qa.markdown.wrap": "Quebrar linhas",
  "qa.markdown.unwrap": "N\xE3o quebrar linhas",
  "qa.markdown.footnotes": "Notas de rodap\xE9"
};

// src/client/locales/read-aloud.ts
var read_aloud_exports = {};
__export(read_aloud_exports, {
  de: () => de8,
  en: () => en8,
  es: () => es8,
  fr: () => fr8,
  ja: () => ja8,
  pt: () => pt8,
  ru: () => ru8,
  zh: () => zh8
});
var en8 = {
  "readAloud.play": "Read {label} aloud",
  "readAloud.pause": "Pause reading {label}",
  "readAloud.resume": "Resume reading {label}",
  "readAloud.loading": "Preparing audio for {label}\u2026",
  "readAloud.failed": "Could not play audio for {label}"
};
var zh8 = {
  "readAloud.play": "\u6717\u8BFB {label}",
  "readAloud.pause": "\u6682\u505C\u6717\u8BFB {label}",
  "readAloud.resume": "\u7EE7\u7EED\u6717\u8BFB {label}",
  "readAloud.loading": "\u6B63\u5728\u51C6\u5907 {label} \u7684\u8BED\u97F3\u2026",
  "readAloud.failed": "\u65E0\u6CD5\u64AD\u653E {label} \u7684\u8BED\u97F3"
};
var ja8 = {
  "readAloud.play": "{label} \u3092\u8AAD\u307F\u4E0A\u3052\u308B",
  "readAloud.pause": "{label} \u306E\u8AAD\u307F\u4E0A\u3052\u3092\u4E00\u6642\u505C\u6B62",
  "readAloud.resume": "{label} \u306E\u8AAD\u307F\u4E0A\u3052\u3092\u518D\u958B",
  "readAloud.loading": "{label} \u306E\u97F3\u58F0\u3092\u6E96\u5099\u4E2D\u2026",
  "readAloud.failed": "{label} \u306E\u97F3\u58F0\u3092\u518D\u751F\u3067\u304D\u307E\u305B\u3093\u3067\u3057\u305F"
};
var es8 = {
  "readAloud.play": "Leer {label} en voz alta",
  "readAloud.pause": "Pausar lectura de {label}",
  "readAloud.resume": "Reanudar lectura de {label}",
  "readAloud.loading": "Preparando audio de {label}\u2026",
  "readAloud.failed": "No se pudo reproducir el audio de {label}"
};
var fr8 = {
  "readAloud.play": "Lire {label} \xE0 voix haute",
  "readAloud.pause": "Mettre en pause la lecture de {label}",
  "readAloud.resume": "Reprendre la lecture de {label}",
  "readAloud.loading": "Pr\xE9paration de l\u2019audio pour {label}\u2026",
  "readAloud.failed": "Impossible de lire l\u2019audio pour {label}"
};
var de8 = {
  "readAloud.play": "{label} vorlesen",
  "readAloud.pause": "Vorlesen von {label} pausieren",
  "readAloud.resume": "Vorlesen von {label} fortsetzen",
  "readAloud.loading": "Audio f\xFCr {label} wird vorbereitet\u2026",
  "readAloud.failed": "Audio f\xFCr {label} konnte nicht abgespielt werden"
};
var ru8 = {
  "readAloud.play": "\u041F\u0440\u043E\u0447\u0438\u0442\u0430\u0442\u044C {label} \u0432\u0441\u043B\u0443\u0445",
  "readAloud.pause": "\u041F\u0440\u0438\u043E\u0441\u0442\u0430\u043D\u043E\u0432\u0438\u0442\u044C \u0447\u0442\u0435\u043D\u0438\u0435 {label}",
  "readAloud.resume": "\u041F\u0440\u043E\u0434\u043E\u043B\u0436\u0438\u0442\u044C \u0447\u0442\u0435\u043D\u0438\u0435 {label}",
  "readAloud.loading": "\u041F\u043E\u0434\u0433\u043E\u0442\u043E\u0432\u043A\u0430 \u0430\u0443\u0434\u0438\u043E \u0434\u043B\u044F {label}\u2026",
  "readAloud.failed": "\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u0432\u043E\u0441\u043F\u0440\u043E\u0438\u0437\u0432\u0435\u0441\u0442\u0438 \u0430\u0443\u0434\u0438\u043E \u0434\u043B\u044F {label}"
};
var pt8 = {
  "readAloud.play": "Ler {label} em voz alta",
  "readAloud.pause": "Pausar leitura de {label}",
  "readAloud.resume": "Retomar leitura de {label}",
  "readAloud.loading": "Preparando \xE1udio para {label}\u2026",
  "readAloud.failed": "N\xE3o foi poss\xEDvel reproduzir o \xE1udio de {label}"
};

// src/client/locales/shell.ts
var shell_exports = {};
__export(shell_exports, {
  de: () => de9,
  en: () => en9,
  es: () => es9,
  fr: () => fr9,
  ja: () => ja9,
  pt: () => pt9,
  ru: () => ru9,
  zh: () => zh9
});
var en9 = {
  "view.decisions": "Decisions",
  "view.qa": "Q&A",
  "view.onTheGo": "On the Go"
};
var zh9 = {
  "view.decisions": "\u51B3\u7B56",
  "view.qa": "\u95EE\u7B54",
  "view.onTheGo": "\u968F\u884C"
};
var ja9 = {
  "view.decisions": "\u6C7A\u5B9A",
  "view.qa": "Q&A",
  "view.onTheGo": "On the Go"
};
var es9 = {
  "view.decisions": "Decisiones",
  "view.qa": "Preguntas",
  "view.onTheGo": "On the Go"
};
var fr9 = {
  "view.decisions": "D\xE9cisions",
  "view.qa": "Questions",
  "view.onTheGo": "On the Go"
};
var de9 = {
  "view.decisions": "Entscheidungen",
  "view.qa": "Fragen",
  "view.onTheGo": "On the Go"
};
var ru9 = {
  "view.decisions": "\u0420\u0435\u0448\u0435\u043D\u0438\u044F",
  "view.qa": "\u0412\u043E\u043F\u0440\u043E\u0441\u044B",
  "view.onTheGo": "On the Go"
};
var pt9 = {
  "view.decisions": "Decis\xF5es",
  "view.qa": "Perguntas",
  "view.onTheGo": "On the Go"
};

// src/client/locales/index.ts
function join(first, second) {
  return { ...first, ...second };
}
var en10 = join(join(join(join(join(join(join(join(en9, en2), en7), en6), en), en4), en8), en5), en3);
function merge(locale) {
  return { ...shell_exports[locale], ...decisions_exports[locale], ...qa_exports[locale], ...page_exports[locale], ...archive_exports[locale], ...images_exports[locale], ...read_aloud_exports[locale], ...on_the_go_exports[locale], ...dictate_exports[locale] };
}
var dictionaries = {
  en: en10,
  zh: merge("zh"),
  ja: merge("ja"),
  es: merge("es"),
  fr: merge("fr"),
  de: merge("de"),
  ru: merge("ru"),
  pt: merge("pt")
};

// src/client/shared/ComposerVoiceInput.tsx
var import_react16 = require("react");
var import_client7 = require("@deepseek-ai/dsh-client-ui-primitives/client");

// src/client/shared/ComposerVoiceInput.module.css
var ComposerVoiceInput_default = {
  micButton: "ComposerVoiceInput_micButton",
  roundButton: "ComposerVoiceInput_roundButton",
  micAnchor: "ComposerVoiceInput_micAnchor",
  spinner: "ComposerVoiceInput_spinner",
  "composer-dictate-spin": "ComposerVoiceInput_composer-dictate-spin",
  captureRow: "ComposerVoiceInput_captureRow",
  activityMessage: "ComposerVoiceInput_activityMessage",
  inlineAction: "ComposerVoiceInput_inlineAction"
};

// src/client/shared/ComposerVoiceInput.tsx
var import_jsx_runtime18 = require("react/jsx-runtime");
function ComposerVoiceInput({
  sessionId: sessionId2,
  inputActions,
  activeInputActions,
  composerModeId,
  locked,
  onActiveChange,
  transcribe,
  startRecorder,
  onStartDictation,
  t
}) {
  const targetActions = activeInputActions ?? inputActions;
  const targetRef = (0, import_react16.useRef)(targetActions);
  targetRef.current = targetActions;
  const spanRef = (0, import_react16.useRef)(void 0);
  const [pending, setPending] = (0, import_react16.useState)("");
  const session = useDictationSession({
    transcribe,
    t,
    startRecorder,
    resetKey: `${sessionId2}:${composerModeId ?? ""}`,
    onStart: () => {
      onStartDictation?.();
      setPending("");
      spanRef.current = targetRef.current.captureInsertion();
    },
    onReset: () => {
      setPending("");
      spanRef.current = void 0;
    },
    onTranscript: (spoken) => {
      const actions = targetRef.current;
      const captured = spanRef.current;
      if (captured !== void 0 && actions.insertText(spoken, captured)) return null;
      if (actions.insertText(spoken, actions.captureInsertion())) return null;
      setPending(spoken);
      return t("dictate.conflict");
    }
  });
  const expanded = session.phase === "error";
  (0, import_react16.useLayoutEffect)(() => {
    onActiveChange(expanded);
    return () => {
      onActiveChange(false);
    };
  }, [expanded, onActiveChange]);
  if (!expanded) {
    const busy = session.phase === "requesting" || session.phase === "transcribing";
    const recording = session.phase === "recording";
    const label = recording ? t("dictate.stop") : busy ? t("dictate.cancel") : t("dictate.start");
    const onClick = recording ? session.stop : busy ? session.cancel : session.start;
    return /* @__PURE__ */ (0, import_jsx_runtime18.jsx)(import_client7.Tooltip, { label, side: "top", portal: true, children: /* @__PURE__ */ (0, import_jsx_runtime18.jsx)("span", { className: ComposerVoiceInput_default.micAnchor, children: /* @__PURE__ */ (0, import_jsx_runtime18.jsx)(
      "button",
      {
        type: "button",
        className: ComposerVoiceInput_default.micButton,
        disabled: locked && !recording && !busy,
        "aria-label": label,
        "aria-pressed": recording,
        "data-composer-dictate": "",
        "data-composer-dictate-phase": session.phase,
        onMouseDown: (event) => {
          event.preventDefault();
        },
        onClick,
        children: busy ? /* @__PURE__ */ (0, import_jsx_runtime18.jsx)(import_client7.IconLoadingOutlineRegular, { className: ComposerVoiceInput_default.spinner }) : /* @__PURE__ */ (0, import_jsx_runtime18.jsx)(MicLevelIcon, { size: 18, level: recording ? Math.max(0.15, session.level) : 0 })
      }
    ) }) });
  }
  return /* @__PURE__ */ (0, import_jsx_runtime18.jsxs)("div", { className: ComposerVoiceInput_default.captureRow, "data-composer-dictate-phase": "error", children: [
    /* @__PURE__ */ (0, import_jsx_runtime18.jsx)(
      "button",
      {
        type: "button",
        className: ComposerVoiceInput_default.roundButton,
        "aria-label": t("dictate.dismiss"),
        onClick: session.dismissError,
        children: /* @__PURE__ */ (0, import_jsx_runtime18.jsx)(import_client7.IconCloseOutlineRegular, { size: 14 })
      }
    ),
    /* @__PURE__ */ (0, import_jsx_runtime18.jsx)("span", { className: ComposerVoiceInput_default.activityMessage, role: "status", children: session.error }),
    pending !== "" ? /* @__PURE__ */ (0, import_jsx_runtime18.jsx)(
      import_client7.Button,
      {
        type: "button",
        className: ComposerVoiceInput_default.inlineAction,
        size: "sm",
        onClick: () => {
          if (targetRef.current.insertText(pending, targetRef.current.captureInsertion())) session.dismissError();
        },
        children: t("dictate.insert")
      }
    ) : /* @__PURE__ */ (0, import_jsx_runtime18.jsx)(
      "button",
      {
        type: "button",
        className: ComposerVoiceInput_default.roundButton,
        "aria-label": t("dictate.retry"),
        disabled: locked,
        onClick: session.start,
        children: /* @__PURE__ */ (0, import_jsx_runtime18.jsx)(MicLevelIcon, { size: 18, level: 0 })
      }
    )
  ] });
}

// src/client/on-the-go/OnTheGoView.tsx
var import_react18 = require("react");
var import_client9 = require("@deepseek-ai/dsh-client-ui-primitives/client");

// src/host/text-summary.ts
var MAX_SUMMARY_WORDS = 10;
function normalizeSummaryText(text) {
  return text.replaceAll(/\s+/gu, " ").trim();
}
function displaySummaryOf(sourceText, stored) {
  if (stored !== void 0 && stored.trim() !== "") return stored.trim();
  const clean = normalizeSummaryText(sourceText);
  if (clean === "") return "Image question";
  const words = clean.split(" ");
  return words.length <= MAX_SUMMARY_WORDS ? clean : `${words.slice(0, MAX_SUMMARY_WORDS).join(" ")}\u2026`;
}

// src/client/page/model.ts
function open(item) {
  return item.kind !== "log" && (item.state === "open" || item.state === "live");
}
function openDecision(item) {
  return item.kind === "decision" && item.state === "open";
}
var NONE_SEEN = /* @__PURE__ */ new Set();
function listedDecision(item, filter, seen) {
  if (item.kind !== "decision") return false;
  if (item.state === "open") return filter === "all" || item.move === "user" || seen.has(item.id);
  return keepsItsPlace(item, seen);
}
function byUrgencyThenAge(a, b) {
  return urgencyRank(a.urgency) - urgencyRank(b.urgency) || Date.parse(a.raisedAt) - Date.parse(b.raisedAt) || a.number - b.number;
}
function allItems(state) {
  return [...state.itemsBySession.values()].flatMap((items) => [...items]);
}
function seenWith(seen, groups) {
  const ids = groups.flatMap((group) => group.items.map((item) => item.id));
  return ids.every((id) => seen.has(id)) ? seen : /* @__PURE__ */ new Set([...seen, ...ids]);
}
function openTotals(state, archived) {
  const items = allItems(state).filter((item) => openDecision(item) && !archived.has(item.sessionId));
  return {
    decisions: items.length,
    threads: new Set(items.map((item) => item.sessionId)).size,
    reports: items.filter((item) => item.move === "report").length
  };
}
function waitingOnUserCount(state, archived) {
  let count = 0;
  for (const [sessionId2, items] of state.itemsBySession) {
    if (archived.has(sessionId2)) continue;
    for (const item of items) {
      if (openDecision(item) && item.move === "user") count += 1;
    }
  }
  return count;
}
function pageThreadTitle(sessions, sessionId2) {
  const summary = sessions.byId[sessionId2];
  return summary?.title?.trim() || summary?.displayTitle || sessionId2;
}
function orderedIds(sessions, wanted) {
  const known = sessions.ids.filter((id) => wanted.has(id));
  for (const id of wanted) if (!sessions.ids.includes(id)) known.push(id);
  return known;
}
function nestGroups(items, sessions, parents) {
  const children = /* @__PURE__ */ new Map();
  for (const id of orderedIds(sessions, new Set(items.keys()))) {
    const parent = parents[id];
    const owner = parent !== void 0 && parent !== id && items.has(parent) ? parent : void 0;
    const siblings = children.get(owner);
    if (siblings === void 0) children.set(owner, [id]);
    else siblings.push(id);
  }
  const groups = [];
  const visited = /* @__PURE__ */ new Set();
  const walk = (id, depth) => {
    visited.add(id);
    groups.push({ sessionId: id, title: pageThreadTitle(sessions, id), depth, items: items.get(id) });
    for (const child of children.get(id) ?? []) walk(child, depth + 1);
  };
  for (const id of children.get(void 0) ?? []) walk(id, 0);
  for (const id of items.keys()) {
    if (!visited.has(id)) groups.push({ sessionId: id, title: pageThreadTitle(sessions, id), depth: 0, items: items.get(id) });
  }
  return groups;
}
function archivedItemGroups(records, sessions, parents) {
  const items = /* @__PURE__ */ new Map();
  for (const record of records) items.set(record.sessionId, [...items.get(record.sessionId) ?? [], record]);
  return nestGroups(items, sessions, parents);
}
function decisionGroups(state, sessions, parents, archived, filter, seen = NONE_SEEN) {
  const items = /* @__PURE__ */ new Map();
  for (const [sessionId2, summaries] of state.itemsBySession) {
    if (archived.has(sessionId2)) continue;
    const selected = summaries.filter((item) => listedDecision(item, filter, seen)).sort(byUrgencyThenAge);
    if (selected.length > 0) items.set(sessionId2, selected);
  }
  return nestGroups(items, sessions, parents);
}
function nestedSessionIds(parents, sessionId2) {
  const links2 = Object.entries(parents);
  const result2 = [];
  const seen = /* @__PURE__ */ new Set([sessionId2]);
  const pending = [sessionId2];
  for (let current = pending.shift(); current !== void 0; current = pending.shift()) {
    for (const [child, parent] of links2) {
      if (parent !== current || seen.has(child)) continue;
      seen.add(child);
      result2.push(child);
      pending.push(child);
    }
  }
  return result2;
}
function reportGroups(state, sessions, parents, archived, sessionId2, seen = NONE_SEEN) {
  return nestedSessionIds(parents, sessionId2).flatMap((id) => {
    if (archived.has(id)) return [];
    const items = (state.itemsBySession.get(id) ?? []).filter((item) => listedDecision(item, "all", seen)).sort(byUrgencyThenAge);
    return items.length === 0 ? [] : [{ sessionId: id, title: pageThreadTitle(sessions, id), depth: 0, items }];
  });
}
function archivedGroups(state, archived, seen = NONE_SEEN) {
  const groups = [];
  for (const [sessionId2, items] of state.itemsBySession) {
    if (!archived.has(sessionId2)) continue;
    const selected = items.filter((item) => open(item) || seen.has(item.id) && item.state === "dropped").sort(byUrgencyThenAge);
    if (selected.length > 0) groups.push({ sessionId: sessionId2, title: sessionId2, depth: 0, items: selected });
  }
  return groups;
}
function qaSessionIds(state, archived) {
  return [...state.itemsBySession].flatMap(([sessionId2, items]) => !archived.has(sessionId2) && items.some((item) => item.kind === "qa" && item.state === "live") ? [sessionId2] : []);
}
function qaTotals(state, archived) {
  const ids = qaSessionIds(state, archived);
  return {
    questions: ids.reduce((total, id) => total + liveQuestions(state, id).length, 0),
    threads: ids.length,
    withNewAnswers: ids.reduce((total, id) => total + newAnswerCount(state, id), 0)
  };
}
function qaMatches(item, query) {
  const normalized = query.trim().toLocaleLowerCase();
  if (normalized === "") return true;
  return item.entries.some((entry) => questionVisible(entry) && (entry.question.toLocaleLowerCase().includes(normalized) || entry.archivedAt === void 0 && entry.dropped === void 0 && entry.answer?.toLocaleLowerCase().includes(normalized) === true));
}
function openAge(raisedAt, now) {
  const minutes = Math.max(0, Math.floor((now - Date.parse(raisedAt)) / 6e4));
  if (minutes < 60) return { unit: "minutes", count: minutes };
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return { unit: "hours", count: hours };
  return { unit: "days", count: Math.floor(hours / 24) };
}

// src/client/on-the-go/model.ts
var DEFAULT_LETTERS = { decision: "D", qa: "Q", log: "S" };
function byUrgencyThenAge2(a, b) {
  return urgencyRank(a.urgency?.tier) - urgencyRank(b.urgency?.tier) || Date.parse(a.raisedAt) - Date.parse(b.raisedAt) || a.number - b.number;
}
function threadOnTheGoPages(items, letters = DEFAULT_LETTERS, category = "all") {
  const pages = [];
  if (category === "all" || category === "decisions") {
    const decisions = items.filter((item) => item.kind === "decision" && item.state === "open").sort(byUrgencyThenAge2);
    for (const item of decisions) {
      const label = `${letters.decision}${item.number}`;
      pages.push({
        kind: "decision",
        key: `${item.id}:core`,
        sessionId: item.sessionId,
        label,
        summary: displaySummaryOf(item.title, item.summary),
        item
      });
      for (const entry of item.followUps) {
        if (!questionVisible(entry)) continue;
        pages.push({
          kind: "decision-followup",
          key: `${item.id}:entry:${entry.index}`,
          sessionId: item.sessionId,
          label: `${label}.${entry.index}`,
          parentLabel: label,
          summary: displaySummaryOf(entry.question, entry.summary),
          item,
          entry
        });
      }
    }
  }
  if (category === "all" || category === "qa") {
    const families = items.filter((item) => item.kind === "qa" && item.state === "live").sort((a, b) => a.number - b.number);
    for (const item of families) {
      const parentLabel = `${letters.qa}${item.number}`;
      for (const entry of item.entries) {
        if (!questionVisible(entry)) continue;
        if (entry.index === 0) {
          if (entry.archivedAt !== void 0) continue;
          pages.push({
            kind: "qa-root",
            key: `${item.id}:entry:0`,
            sessionId: item.sessionId,
            label: parentLabel,
            summary: displaySummaryOf(entry.question, entry.summary),
            item,
            entry
          });
        } else {
          pages.push({
            kind: "qa-followup",
            key: `${item.id}:entry:${entry.index}`,
            sessionId: item.sessionId,
            label: `${parentLabel}.${entry.index}`,
            parentLabel,
            summary: displaySummaryOf(entry.question, entry.summary),
            item,
            entry
          });
        }
      }
    }
  }
  return pages;
}
function shortOptionHint(text) {
  const plain = text.replaceAll(/\[([^\]]+)\]\([^)]*\)/gu, "$1").replaceAll(/[*_`#~>]/gu, "").replaceAll(/\s+/gu, " ").trim();
  const lead = plain.split(/\s+[—–-]\s+|\.\s+/u, 1)[0].trim();
  const words = lead.split(" ").slice(0, 3).join(" ");
  return words.length > 22 ? `${words.slice(0, 21).trimEnd()}\u2026` : words;
}
function formatElapsed(seconds) {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs < 10 ? `0${secs}` : secs}`;
}
function formatRelativeAge(timestampMs, nowMs) {
  if (timestampMs <= 0) return "";
  const seconds = Math.max(0, Math.floor((nowMs - timestampMs) / 1e3));
  if (seconds < 60) return "now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  return `${Math.floor(hours / 24)}d`;
}
function eligibleAgentSessions(sessions, parents, detachedIds, archived) {
  const detached = new Set(detachedIds);
  const rows = [];
  for (const sessionId2 of sessions.ids) {
    if (archived.has(sessionId2)) continue;
    const summary = sessions.byId[sessionId2];
    if (summary === void 0 || summary.blank === true) continue;
    const isDetached = detached.has(sessionId2);
    if (parents[sessionId2] !== void 0 && !isDetached) continue;
    rows.push({
      sessionId: sessionId2,
      title: pageThreadTitle(sessions, sessionId2),
      detached: isDetached,
      updatedAt: summary.updatedAt ?? 0
    });
  }
  return rows.sort((a, b) => b.updatedAt - a.updatedAt);
}
function agentOnTheGoPages(eligible, snapshots, statuses, labels) {
  const entries = eligible.map((row) => {
    const snapshot2 = snapshots.get(row.sessionId);
    const running = statuses.get(row.sessionId)?.running ?? snapshot2?.running ?? false;
    const sortAt = running ? snapshot2?.lastHumanTurnAt ?? row.updatedAt : snapshot2?.lastAgentTurnAt ?? row.updatedAt;
    const summary = snapshot2?.question === void 0 ? labels.noQuestion : displaySummaryOf(snapshot2.question);
    const page = {
      kind: "agent",
      key: `agent:${row.sessionId}`,
      sessionId: row.sessionId,
      label: running ? labels.running : labels.stopped,
      summary,
      running,
      detached: row.detached,
      sortAt,
      ...snapshot2?.question === void 0 ? {} : { question: snapshot2.question },
      ...snapshot2?.answer === void 0 ? {} : { answer: snapshot2.answer },
      ...snapshot2?.answerKey === void 0 ? {} : { answerKey: snapshot2.answerKey },
      ...snapshot2?.errorType === void 0 ? {} : { errorType: snapshot2.errorType }
    };
    return { page, updatedAt: row.updatedAt };
  });
  entries.sort((a, b) => b.page.sortAt - a.page.sortAt || b.updatedAt - a.updatedAt || a.page.sessionId.localeCompare(b.page.sessionId));
  return entries.map((entry) => entry.page);
}
function quietThreads(catalog, sessions, parents, detachedIds, archived) {
  return eligibleAgentSessions(sessions, parents, detachedIds, archived).filter((row) => {
    const items = catalog.itemsBySession.get(row.sessionId) ?? [];
    const hasOpenOrLive = items.some((item) => item.kind === "decision" && item.state === "open" || item.kind === "qa" && item.state === "live");
    return !hasOpenOrLive;
  });
}

// src/client/on-the-go/OnTheGoDeck.tsx
var import_react17 = require("react");
var import_client8 = require("@deepseek-ai/dsh-client-ui-primitives/client");

// src/client/on-the-go/chime.ts
var SEND_SWOOSH_LAYERS = [
  { duration: 0.16, attack: 0.042, peakGain: 3.36, hpFreq: 550, bpStart: 750, bpMid: 3100, bpMidAt: 0.12, bpEnd: 3800, q: 1.8, smooth: 0.48 },
  { duration: 0.12, attack: 0.03, peakGain: 1.4, hpFreq: 1800, bpStart: 2200, bpMid: 5200, bpMidAt: 0.09, bpEnd: 6e3, q: 2.6, smooth: 0.25 }
];
var ERROR_STEPS = [
  { freq: 330, start: 0, duration: 0.085, gain: 0.22, type: "triangle" },
  { freq: 261.63, start: 0.09, duration: 0.11, gain: 0.22, type: "triangle" }
];
function createSwooshBuffer(ctx, duration, smooth) {
  const length = Math.max(2, Math.ceil(ctx.sampleRate * duration));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const channel = buffer.getChannelData(0);
  let seed = 1369961417;
  let prev = 0;
  for (let i = 0; i < length; i += 1) {
    seed = Math.imul(seed, 1664525) + 1013904223 >>> 0;
    const white = seed / 2147483647 - 1;
    prev = smooth * prev + (1 - smooth) * white;
    const taper = Math.sin(Math.PI * i / (length - 1));
    channel[i] = prev * taper;
  }
  return buffer;
}
function scheduleSendSwoosh(ctx, base) {
  for (const layer of SEND_SWOOSH_LAYERS) {
    const source = ctx.createBufferSource();
    source.buffer = createSwooshBuffer(ctx, layer.duration, layer.smooth);
    const highpass = ctx.createBiquadFilter();
    highpass.type = "highpass";
    highpass.frequency.setValueAtTime(layer.hpFreq, base);
    highpass.Q.setValueAtTime(0.7, base);
    const bandpass = ctx.createBiquadFilter();
    bandpass.type = "bandpass";
    bandpass.Q.setValueAtTime(layer.q, base);
    bandpass.frequency.setValueAtTime(layer.bpStart, base);
    bandpass.frequency.exponentialRampToValueAtTime(layer.bpMid, base + layer.bpMidAt);
    bandpass.frequency.exponentialRampToValueAtTime(layer.bpEnd, base + layer.duration);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(1e-4, base);
    gain.gain.linearRampToValueAtTime(layer.peakGain, base + layer.attack);
    gain.gain.exponentialRampToValueAtTime(1e-4, base + layer.duration);
    source.connect(highpass);
    highpass.connect(bandpass);
    bandpass.connect(gain);
    gain.connect(ctx.destination);
    source.start(base);
    source.stop(base + layer.duration + 0.01);
  }
}
function scheduleErrorCue(ctx, base) {
  for (const step of ERROR_STEPS) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = step.type;
    osc.frequency.setValueAtTime(step.freq, base + step.start);
    gain.gain.setValueAtTime(1e-4, base + step.start);
    gain.gain.linearRampToValueAtTime(step.gain, base + step.start + 0.01);
    gain.gain.exponentialRampToValueAtTime(1e-4, base + step.start + step.duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(base + step.start);
    osc.stop(base + step.start + step.duration + 0.01);
  }
}
function createBrowserDictationCues() {
  let audioCtx = null;
  const ensureContext = () => {
    if (typeof AudioContext !== "function") return null;
    if (audioCtx === null || audioCtx.state === "closed") {
      try {
        audioCtx = new AudioContext();
      } catch (error) {
        void error;
        return null;
      }
    }
    if (audioCtx.state === "suspended") {
      void Promise.resolve(audioCtx.resume()).catch(() => {
      });
    }
    return audioCtx;
  };
  return {
    prime() {
      ensureContext();
    },
    play(kind) {
      const ctx = ensureContext();
      if (ctx === null) return;
      try {
        const base = ctx.currentTime;
        if (kind === "committed") scheduleSendSwoosh(ctx, base);
        else scheduleErrorCue(ctx, base);
      } catch (error) {
        void error;
      }
    },
    dispose() {
      const existing = audioCtx;
      audioCtx = null;
      if (existing !== null && existing.state !== "closed") {
        void Promise.resolve(existing.close()).catch(() => {
        });
      }
    }
  };
}

// src/client/on-the-go/icons.tsx
var import_jsx_runtime19 = require("react/jsx-runtime");
function PlayIcon() {
  return /* @__PURE__ */ (0, import_jsx_runtime19.jsx)("svg", { xmlns: "http://www.w3.org/2000/svg", viewBox: "0 0 24 24", fill: "currentColor", "aria-hidden": "true", children: /* @__PURE__ */ (0, import_jsx_runtime19.jsx)("path", { d: "M7.5 5.25c0-.88.97-1.41 1.72-.94l10.2 6.75a1.12 1.12 0 0 1 0 1.88l-10.2 6.75c-.75.47-1.72-.06-1.72-.94V5.25Z" }) });
}
function PauseIcon() {
  return /* @__PURE__ */ (0, import_jsx_runtime19.jsxs)("svg", { xmlns: "http://www.w3.org/2000/svg", viewBox: "0 0 24 24", fill: "currentColor", "aria-hidden": "true", children: [
    /* @__PURE__ */ (0, import_jsx_runtime19.jsx)("rect", { x: "6", y: "4.5", width: "4.2", height: "15", rx: "1.4" }),
    /* @__PURE__ */ (0, import_jsx_runtime19.jsx)("rect", { x: "13.8", y: "4.5", width: "4.2", height: "15", rx: "1.4" })
  ] });
}
function MicIcon() {
  return /* @__PURE__ */ (0, import_jsx_runtime19.jsxs)("svg", { xmlns: "http://www.w3.org/2000/svg", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "1.9", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", children: [
    /* @__PURE__ */ (0, import_jsx_runtime19.jsx)("rect", { x: "9", y: "2.5", width: "6", height: "11", rx: "3" }),
    /* @__PURE__ */ (0, import_jsx_runtime19.jsx)("path", { d: "M5 10.5a7 7 0 0 0 14 0" }),
    /* @__PURE__ */ (0, import_jsx_runtime19.jsx)("line", { x1: "12", y1: "17.5", x2: "12", y2: "21.5" }),
    /* @__PURE__ */ (0, import_jsx_runtime19.jsx)("line", { x1: "8.5", y1: "21.5", x2: "15.5", y2: "21.5" })
  ] });
}
function ChatIcon() {
  return /* @__PURE__ */ (0, import_jsx_runtime19.jsx)("svg", { xmlns: "http://www.w3.org/2000/svg", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "1.9", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", children: /* @__PURE__ */ (0, import_jsx_runtime19.jsx)("path", { d: "M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5Z" }) });
}
function FollowUpIcon() {
  return /* @__PURE__ */ (0, import_jsx_runtime19.jsxs)("svg", { xmlns: "http://www.w3.org/2000/svg", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "1.9", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", children: [
    /* @__PURE__ */ (0, import_jsx_runtime19.jsx)("polyline", { points: "9 14 4 9 9 4" }),
    /* @__PURE__ */ (0, import_jsx_runtime19.jsx)("path", { d: "M20 20v-7a4 4 0 0 0-4-4H4" })
  ] });
}
function PlusQuestionIcon() {
  return /* @__PURE__ */ (0, import_jsx_runtime19.jsxs)("svg", { xmlns: "http://www.w3.org/2000/svg", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "1.9", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", children: [
    /* @__PURE__ */ (0, import_jsx_runtime19.jsx)("circle", { cx: "12", cy: "12", r: "9" }),
    /* @__PURE__ */ (0, import_jsx_runtime19.jsx)("line", { x1: "12", y1: "8", x2: "12", y2: "16" }),
    /* @__PURE__ */ (0, import_jsx_runtime19.jsx)("line", { x1: "8", y1: "12", x2: "16", y2: "12" })
  ] });
}
function ArchiveIcon() {
  return /* @__PURE__ */ (0, import_jsx_runtime19.jsxs)("svg", { xmlns: "http://www.w3.org/2000/svg", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "1.9", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", children: [
    /* @__PURE__ */ (0, import_jsx_runtime19.jsx)("rect", { x: "3", y: "4", width: "18", height: "4.5", rx: "1.5" }),
    /* @__PURE__ */ (0, import_jsx_runtime19.jsx)("path", { d: "M4.5 8.5v9.5a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V8.5" }),
    /* @__PURE__ */ (0, import_jsx_runtime19.jsx)("line", { x1: "12", y1: "11.5", x2: "12", y2: "16.5" }),
    /* @__PURE__ */ (0, import_jsx_runtime19.jsx)("polyline", { points: "9.5 14 12 16.5 14.5 14" })
  ] });
}
function ContinuousPlayIcon() {
  return /* @__PURE__ */ (0, import_jsx_runtime19.jsxs)("svg", { xmlns: "http://www.w3.org/2000/svg", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "1.9", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", children: [
    /* @__PURE__ */ (0, import_jsx_runtime19.jsx)("polyline", { points: "17 2 21 6 17 10" }),
    /* @__PURE__ */ (0, import_jsx_runtime19.jsx)("path", { d: "M3 11V9a3 3 0 0 1 3-3h15" }),
    /* @__PURE__ */ (0, import_jsx_runtime19.jsx)("polyline", { points: "7 22 3 18 7 14" }),
    /* @__PURE__ */ (0, import_jsx_runtime19.jsx)("path", { d: "M21 13v2a3 3 0 0 1-3 3H3" })
  ] });
}
function CloseIcon() {
  return /* @__PURE__ */ (0, import_jsx_runtime19.jsxs)("svg", { xmlns: "http://www.w3.org/2000/svg", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "2.2", strokeLinecap: "round", "aria-hidden": "true", children: [
    /* @__PURE__ */ (0, import_jsx_runtime19.jsx)("line", { x1: "6", y1: "6", x2: "18", y2: "18" }),
    /* @__PURE__ */ (0, import_jsx_runtime19.jsx)("line", { x1: "18", y1: "6", x2: "6", y2: "18" })
  ] });
}
function DetachedPersonIcon() {
  return /* @__PURE__ */ (0, import_jsx_runtime19.jsxs)("svg", { xmlns: "http://www.w3.org/2000/svg", viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.45", strokeLinecap: "round", "aria-hidden": "true", children: [
    /* @__PURE__ */ (0, import_jsx_runtime19.jsx)("circle", { cx: "8", cy: "5", r: "2.5" }),
    /* @__PURE__ */ (0, import_jsx_runtime19.jsx)("path", { d: "M3.2 13.2a4.8 4.8 0 0 1 9.6 0" })
  ] });
}

// src/client/on-the-go/on-the-go.module.css
var on_the_go_default = {
  otgRoot: "on_the_go_otgRoot",
  modeBtn: "on_the_go_modeBtn",
  threadJump: "on_the_go_threadJump",
  peekBtn: "on_the_go_peekBtn",
  playBar: "on_the_go_playBar",
  continuousBtn: "on_the_go_continuousBtn",
  dropBtn: "on_the_go_dropBtn",
  playOrb: "on_the_go_playOrb",
  letterTile: "on_the_go_letterTile",
  voiceBtn: "on_the_go_voiceBtn",
  quietRow: "on_the_go_quietRow",
  globalWrap: "on_the_go_globalWrap",
  modeBar: "on_the_go_modeBar",
  modeBtnActive: "on_the_go_modeBtnActive",
  modeCount: "on_the_go_modeCount",
  otgDeck: "on_the_go_otgDeck",
  otg: "on_the_go_otg",
  archivedBanner: "on_the_go_archivedBanner",
  errorBanner: "on_the_go_errorBanner",
  swipeViewport: "on_the_go_swipeViewport",
  swipeTrack: "on_the_go_swipeTrack",
  swipeTrackAnimating: "on_the_go_swipeTrackAnimating",
  swipeSlide: "on_the_go_swipeSlide",
  swipeSlideExitUp: "on_the_go_swipeSlideExitUp",
  otgExitUp: "on_the_go_otgExitUp",
  swipeSlideExitDown: "on_the_go_swipeSlideExitDown",
  otgExitDown: "on_the_go_otgExitDown",
  swipeSlideEnterRight: "on_the_go_swipeSlideEnterRight",
  otgEnterFromRight: "on_the_go_otgEnterFromRight",
  swipeSlideEnterLeft: "on_the_go_swipeSlideEnterLeft",
  otgEnterFromLeft: "on_the_go_otgEnterFromLeft",
  swipeSlideEnterEmpty: "on_the_go_swipeSlideEnterEmpty",
  otgEnterEmpty: "on_the_go_otgEnterEmpty",
  swipeSlidePrev: "on_the_go_swipeSlidePrev",
  swipeSlideNext: "on_the_go_swipeSlideNext",
  swipeSlidePreview: "on_the_go_swipeSlidePreview",
  slideInner: "on_the_go_slideInner",
  slideFrame: "on_the_go_slideFrame",
  metaBar: "on_the_go_metaBar",
  badgeGroup: "on_the_go_badgeGroup",
  kindBadge: "on_the_go_kindBadge",
  urgentBadge: "on_the_go_urgentBadge",
  agentRunningBadge: "on_the_go_agentRunningBadge",
  agentStatusDot: "on_the_go_agentStatusDot",
  agentStatusDotRun: "on_the_go_agentStatusDotRun",
  detachedPillIcon: "on_the_go_detachedPillIcon",
  followUpBadge: "on_the_go_followUpBadge",
  metaActions: "on_the_go_metaActions",
  threadJumpPill: "on_the_go_threadJumpPill",
  threadJumpText: "on_the_go_threadJumpText",
  threadJumpArrow: "on_the_go_threadJumpArrow",
  decisionBody: "on_the_go_decisionBody",
  orbBody: "on_the_go_orbBody",
  heroSummary: "on_the_go_heroSummary",
  heroCentered: "on_the_go_heroCentered",
  peekOverlay: "on_the_go_peekOverlay",
  playSlot: "on_the_go_playSlot",
  continuousBtnActive: "on_the_go_continuousBtnActive",
  continuousOrbBtn: "on_the_go_continuousOrbBtn",
  continuousBarBtn: "on_the_go_continuousBarBtn",
  playBarPlaying: "on_the_go_playBarPlaying",
  orbStage: "on_the_go_orbStage",
  dropIcon: "on_the_go_dropIcon",
  playOrbPlaying: "on_the_go_playOrbPlaying",
  orbLabel: "on_the_go_orbLabel",
  tileGrid: "on_the_go_tileGrid",
  customTile: "on_the_go_customTile",
  letterTileRec: "on_the_go_letterTileRec",
  letterTileSpeaking: "on_the_go_letterTileSpeaking",
  otgTilePulse: "on_the_go_otgTilePulse",
  letterTilePaused: "on_the_go_letterTilePaused",
  speakingBars: "on_the_go_speakingBars",
  otgEqBar: "on_the_go_otgEqBar",
  letterTileSubmitting: "on_the_go_letterTileSubmitting",
  letterTileChosen: "on_the_go_letterTileChosen",
  letterTileFadeOut: "on_the_go_letterTileFadeOut",
  otgCommitTileFade: "on_the_go_otgCommitTileFade",
  voiceRow: "on_the_go_voiceRow",
  otgCommitFade: "on_the_go_otgCommitFade",
  recTag: "on_the_go_recTag",
  letterBadge: "on_the_go_letterBadge",
  bigLetter: "on_the_go_bigLetter",
  letterGlyphHidden: "on_the_go_letterGlyphHidden",
  transportGlyph: "on_the_go_transportGlyph",
  transportGlyphVisible: "on_the_go_transportGlyphVisible",
  transportCircle: "on_the_go_transportCircle",
  otgTransportPop: "on_the_go_otgTransportPop",
  transportCirclePlaying: "on_the_go_transportCirclePlaying",
  otgTransportHalo: "on_the_go_otgTransportHalo",
  transportCirclePaused: "on_the_go_transportCirclePaused",
  transportIcon: "on_the_go_transportIcon",
  transportSpinner: "on_the_go_transportSpinner",
  transportIconPlay: "on_the_go_transportIconPlay",
  tileHint: "on_the_go_tileHint",
  voiceBtnTall: "on_the_go_voiceBtnTall",
  voiceBtnPrimary: "on_the_go_voiceBtnPrimary",
  dimmed: "on_the_go_dimmed",
  letterTileRecording: "on_the_go_letterTileRecording",
  voiceBtnRecording: "on_the_go_voiceBtnRecording",
  voiceBtnCancel: "on_the_go_voiceBtnCancel",
  voiceBtnCancelFull: "on_the_go_voiceBtnCancelFull",
  voiceBtnFull: "on_the_go_voiceBtnFull",
  liveWave: "on_the_go_liveWave",
  recDot: "on_the_go_recDot",
  otgRecPulse: "on_the_go_otgRecPulse",
  liveWaveBar: "on_the_go_liveWaveBar",
  recSub: "on_the_go_recSub",
  btnText: "on_the_go_btnText",
  iconSm: "on_the_go_iconSm",
  iconMd: "on_the_go_iconMd",
  iconXl: "on_the_go_iconXl",
  recSpinner: "on_the_go_recSpinner",
  detachedIcon: "on_the_go_detachedIcon",
  pagerIndicator: "on_the_go_pagerIndicator",
  pagerDots: "on_the_go_pagerDots",
  pagerDot: "on_the_go_pagerDot",
  pagerDotActive: "on_the_go_pagerDotActive",
  pagerCount: "on_the_go_pagerCount",
  emptyState: "on_the_go_emptyState",
  spinner: "on_the_go_spinner",
  otgSpin: "on_the_go_otgSpin",
  quietSummary: "on_the_go_quietSummary",
  quietList: "on_the_go_quietList",
  quietDot: "on_the_go_quietDot",
  quietDotRun: "on_the_go_quietDotRun",
  quietMain: "on_the_go_quietMain",
  quietTitle: "on_the_go_quietTitle",
  quietTitleText: "on_the_go_quietTitleText",
  quietMeta: "on_the_go_quietMeta"
};

// src/client/on-the-go/swipe.ts
var SWIPE_SLOP_PX = 10;
var SWIPE_LOCK_RATIO = 1.15;
var SWIPE_GAP_PX = 16;
var SWIPE_SNAP_MS = 240;
var DISMISS_EXIT_MS = 380;
var DISMISS_ENTER_MS = 280;
var CONTINUOUS_PLAY_DELAY_MS = 5e3;
var SWIPE_VELOCITY_WINDOW_MS = 80;
var SWIPE_VELOCITY_PX_PER_MS = 0.35;
var SWIPE_FLICK_MIN_PX = 24;
var SWIPE_MIN_COMMIT_PX = 40;
var SWIPE_MAX_COMMIT_PX = 96;
var SWIPE_COMMIT_RATIO = 0.25;
function classifyMove(dx, dy) {
  if (Math.hypot(dx, dy) < SWIPE_SLOP_PX) return "pending";
  return Math.abs(dx) > Math.abs(dy) * SWIPE_LOCK_RATIO ? "horizontal" : "vertical";
}
function rubberBandOffset(dx, viewportWidth, canGoPrev, canGoNext) {
  if (dx > 0 && canGoPrev || dx < 0 && canGoNext) return dx;
  const basis = Math.max(viewportWidth * 0.45, 160);
  return dx * basis / (basis + Math.abs(dx) * 2.5);
}
function computeVelocity(samples) {
  if (samples.length < 2) return 0;
  const last = samples[samples.length - 1];
  const cutoff = last.t - SWIPE_VELOCITY_WINDOW_MS;
  let first = samples[samples.length - 2];
  for (let i = samples.length - 3; i >= 0; i -= 1) {
    if (samples[i].t < cutoff) break;
    first = samples[i];
  }
  const dt = Math.max(1, last.t - first.t);
  return (last.x - first.x) / dt;
}
function decideSwipeTarget(dx, velocityPxPerMs, viewportWidth, canGoPrev, canGoNext) {
  const commitPx = viewportWidth > 0 ? Math.max(SWIPE_MIN_COMMIT_PX, Math.min(SWIPE_MAX_COMMIT_PX, viewportWidth * SWIPE_COMMIT_RATIO)) : SWIPE_MIN_COMMIT_PX;
  if (canGoNext && (dx <= -commitPx || dx <= -SWIPE_FLICK_MIN_PX && velocityPxPerMs <= -SWIPE_VELOCITY_PX_PER_MS)) return 1;
  if (canGoPrev && (dx >= commitPx || dx >= SWIPE_FLICK_MIN_PX && velocityPxPerMs >= SWIPE_VELOCITY_PX_PER_MS)) return -1;
  return 0;
}
function prefersReducedMotion() {
  return typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

// src/client/on-the-go/OnTheGoDeck.tsx
var import_jsx_runtime20 = require("react/jsx-runtime");
function isThreadDictation(kind) {
  return kind === "chat" || kind === "ask";
}
function pageRevision(page) {
  return page.kind === "decision" || page.kind === "decision-followup" ? page.item.revision : void 0;
}
function agentReadAloudKey(page) {
  return page.answerKey === void 0 ? `agent:${page.sessionId}` : `agent:${page.answerKey}`;
}
function agentPeekMarkdown(page, emptyAnswer) {
  const sections = [];
  if (page.question !== void 0) {
    sections.push(`**Q.** ${page.question === "" ? displaySummaryOf("") : page.question}`);
  }
  sections.push(`**A.**

${page.answer ?? emptyAnswer}`);
  return joined(sections);
}
function slidePlaybackKey(page) {
  if (page.kind === "decision") return decisionReadAloudKey(page.item.id);
  if (page.kind === "agent") return page.answer === void 0 ? void 0 : agentReadAloudKey(page);
  return page.entry.answer === void 0 ? void 0 : decisionReadAloudKey(page.item.id, page.entry.index);
}
function findNextPlayableIndex(pages, fromIndex) {
  for (let i = fromIndex + 1; i < pages.length; i += 1) {
    if (slidePlaybackKey(pages[i]) !== void 0) return i;
  }
  return -1;
}
function resolveActiveIndex(pages, anchor) {
  if (pages.length === 0) return 0;
  if (anchor.key !== null) {
    const found = pages.findIndex((item) => item.key === anchor.key);
    if (found !== -1) return found;
  }
  return Math.min(anchor.fallbackIndex, pages.length - 1);
}
function remainingAfterDismiss(pages, dismissed) {
  return dismissed.kind === "resolve" ? pages.filter((item) => !item.key.startsWith(`${dismissed.page.item.id}:`)) : pages.filter((item) => item.key !== dismissed.page.key);
}
var NOOP_SUBSCRIBE = () => () => {
};
var IDLE_PLAYBACK = { activeMessageId: void 0, status: "idle", truncated: false };
var GET_IDLE_PLAYBACK = () => IDLE_PLAYBACK;
var GET_NO_CLIENT = () => void 0;
var MAX_VELOCITY_SAMPLES = 8;
var LONG_PRESS_MS = 420;
var LONG_PRESS_CLICK_SUPPRESS_MS = 400;
var METER_INTERVAL_MS = 65;
var SWIPE_CLICK_SUPPRESS_MS = 400;
function optionAudioStateOf(client, view, itemId2) {
  if (client === void 0 || view.status !== "playing" && view.status !== "loading" && view.status !== "paused") return null;
  const optionPrefix = client.sourceKey(READ_ALOUD_SOURCE, `${itemId2}:option:`);
  if (view.activeMessageId !== void 0 && view.activeMessageId.startsWith(optionPrefix)) {
    return { letter: view.activeMessageId.slice(optionPrefix.length), status: view.status, source: "option" };
  }
  const coreKey = client.sourceKey(READ_ALOUD_SOURCE, decisionReadAloudKey(itemId2));
  if (view.activeMessageId === coreKey && view.status !== "paused" && view.partLabel !== void 0 && view.partLabel.startsWith("option:")) {
    return { letter: view.partLabel.slice("option:".length), status: view.status, source: "core" };
  }
  return null;
}
function trySetPointerCapture(element, pointerId) {
  if (typeof element.setPointerCapture !== "function") return;
  try {
    element.setPointerCapture(pointerId);
  } catch (error) {
    void error;
  }
}
function tryReleasePointerCapture(element, pointerId) {
  if (typeof element.hasPointerCapture !== "function" || !element.hasPointerCapture(pointerId)) return;
  element.releasePointerCapture(pointerId);
}
function LiveWaveContent({ dictation, t }) {
  const busy = dictation.phase === "transcribing" || dictation.phase === "sending";
  return /* @__PURE__ */ (0, import_jsx_runtime20.jsxs)(import_jsx_runtime20.Fragment, { children: [
    busy ? /* @__PURE__ */ (0, import_jsx_runtime20.jsx)("span", { className: on_the_go_default.recSpinner, "aria-hidden": "true", children: /* @__PURE__ */ (0, import_jsx_runtime20.jsx)(import_client8.IconLoadingOutlineRegular, { className: on_the_go_default.spinner }) }) : /* @__PURE__ */ (0, import_jsx_runtime20.jsxs)("span", { className: on_the_go_default.liveWave, "data-otg-waveform": "", "aria-hidden": "true", children: [
      /* @__PURE__ */ (0, import_jsx_runtime20.jsx)("span", { className: on_the_go_default.recDot }),
      dictation.bars.map((level, idx) => /* @__PURE__ */ (0, import_jsx_runtime20.jsx)("span", { className: on_the_go_default.liveWaveBar, style: { transform: `scaleY(${level.toFixed(2)})` } }, idx))
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime20.jsx)("span", { className: on_the_go_default.recSub, children: busy ? t("otg.dictate.transcribing") : t("otg.dictate.tapToSend", { time: formatElapsed(dictation.elapsed) }) })
  ] });
}
function PlayControl({
  client,
  sessionId: sessionId2,
  partKey,
  variant,
  idleLabel,
  disabled,
  disabledLabel,
  dimmed,
  preview,
  leftCornerAction,
  cornerAction,
  onPlayTap,
  t
}) {
  const store = client?.state(sessionId2);
  const view = (0, import_react17.useSyncExternalStore)(store ? store.subscribe : NOOP_SUBSCRIBE, store ? store.getSnapshot : GET_IDLE_PLAYBACK);
  const fullKey = client?.sourceKey(READ_ALOUD_SOURCE, partKey);
  const status = client !== void 0 && view.activeMessageId === fullKey ? view.status : "idle";
  const unavailable = dimmed || disabled === true || client === void 0;
  const label = disabled === true ? disabledLabel : client === void 0 ? t("otg.audioUnavailable") : status === "loading" ? t("otg.loadingAudio") : status === "playing" ? t("otg.pause") : status === "paused" ? t("otg.resume") : status === "error" ? t("otg.audioFailed") : idleLabel;
  const toggle = () => {
    onPlayTap?.();
    client.toggleSource(sessionId2, READ_ALOUD_SOURCE, partKey);
  };
  const icon = status === "loading" ? variant === "orb" ? /* @__PURE__ */ (0, import_jsx_runtime20.jsx)(import_client8.IconLoadingOutlineMedium, { className: on_the_go_default.spinner }) : /* @__PURE__ */ (0, import_jsx_runtime20.jsx)(import_client8.IconLoadingOutlineRegular, { className: on_the_go_default.spinner }) : status === "playing" ? /* @__PURE__ */ (0, import_jsx_runtime20.jsx)(PauseIcon, {}) : /* @__PURE__ */ (0, import_jsx_runtime20.jsx)(PlayIcon, {});
  if (variant === "orb") {
    return /* @__PURE__ */ (0, import_jsx_runtime20.jsxs)("div", { className: dimmed ? `${on_the_go_default.orbStage} ${on_the_go_default.dimmed}` : on_the_go_default.orbStage, children: [
      leftCornerAction,
      cornerAction,
      /* @__PURE__ */ (0, import_jsx_runtime20.jsx)(
        "button",
        {
          type: "button",
          className: status === "playing" ? `${on_the_go_default.playOrb} ${on_the_go_default.playOrbPlaying}` : on_the_go_default.playOrb,
          disabled: unavailable,
          "aria-label": label,
          "aria-pressed": status === "playing",
          "data-otg-play": preview ? void 0 : "orb",
          tabIndex: preview ? -1 : void 0,
          onClick: toggle,
          children: /* @__PURE__ */ (0, import_jsx_runtime20.jsx)("span", { className: on_the_go_default.iconXl, children: icon })
        }
      ),
      /* @__PURE__ */ (0, import_jsx_runtime20.jsx)("span", { className: on_the_go_default.orbLabel, children: label })
    ] });
  }
  return /* @__PURE__ */ (0, import_jsx_runtime20.jsxs)(
    "button",
    {
      type: "button",
      className: status === "playing" ? `${on_the_go_default.playBar} ${on_the_go_default.playBarPlaying}` : on_the_go_default.playBar,
      disabled: unavailable,
      "aria-pressed": status === "playing",
      "data-otg-play": preview ? void 0 : "bar",
      tabIndex: preview ? -1 : void 0,
      onClick: toggle,
      children: [
        /* @__PURE__ */ (0, import_jsx_runtime20.jsx)("span", { className: on_the_go_default.iconMd, children: icon }),
        /* @__PURE__ */ (0, import_jsx_runtime20.jsx)("span", { className: on_the_go_default.btnText, children: label })
      ]
    }
  );
}
function OnTheGoSlide({
  page,
  preview,
  showPeek,
  onTogglePeek,
  disabledActions,
  readAloudClient,
  continuousPlay,
  onToggleContinuousPlay,
  onSlideInteract,
  threadTitle,
  onOpenThread,
  openFile,
  openExternalLink,
  labels,
  words,
  t,
  onAnswer,
  dictation,
  onStartDictation,
  onStopDictation,
  onCancelDictation,
  onDrop,
  dismissal
}) {
  const playbackStore = readAloudClient?.state(page.sessionId);
  const playbackView = (0, import_react17.useSyncExternalStore)(
    playbackStore ? playbackStore.subscribe : NOOP_SUBSCRIBE,
    playbackStore ? playbackStore.getSnapshot : GET_IDLE_PLAYBACK
  );
  const optionAudio = page.kind === "decision" ? optionAudioStateOf(readAloudClient, playbackView, page.item.id) : null;
  const followUpCount = page.kind === "decision" ? page.item.followUps.filter(questionVisible).length : 0;
  const longPressTimerRef = (0, import_react17.useRef)(void 0);
  const longPressOriginRef = (0, import_react17.useRef)(null);
  const longPressedLetterRef = (0, import_react17.useRef)(null);
  const longPressClearTimerRef = (0, import_react17.useRef)(void 0);
  const clearLongPressSuppression = () => {
    window.clearTimeout(longPressClearTimerRef.current);
    longPressClearTimerRef.current = void 0;
    longPressedLetterRef.current = null;
  };
  const cancelLongPress = () => {
    window.clearTimeout(longPressTimerRef.current);
    longPressTimerRef.current = void 0;
    longPressOriginRef.current = null;
  };
  const releaseLongPress = () => {
    cancelLongPress();
    if (longPressedLetterRef.current === null) return;
    window.clearTimeout(longPressClearTimerRef.current);
    longPressClearTimerRef.current = window.setTimeout(() => {
      longPressedLetterRef.current = null;
      longPressClearTimerRef.current = void 0;
    }, LONG_PRESS_CLICK_SUPPRESS_MS);
  };
  (0, import_react17.useEffect)(() => {
    cancelLongPress();
    clearLongPressSuppression();
    return () => {
      window.clearTimeout(longPressTimerRef.current);
      window.clearTimeout(longPressClearTimerRef.current);
    };
  }, [page.key]);
  const activeDictation = !preview && dictation !== null && dictation.page.key === page.key ? dictation : null;
  const isRecording = activeDictation !== null;
  const recordingKind = activeDictation?.target.kind ?? null;
  const recordingBusy = activeDictation !== null && (activeDictation.phase === "transcribing" || activeDictation.phase === "sending");
  const isExiting = !preview && dismissal?.phase === "exiting";
  const isResolveExiting = isExiting && dismissal.kind === "resolve";
  const isSubmitting = !preview && dismissal?.phase === "submitting";
  const isDismissing = isSubmitting || isExiting;
  const startOptionLongPress = (itemId2, letter2, event) => {
    clearLongPressSuppression();
    if (preview || isRecording || readAloudClient === void 0) return;
    cancelLongPress();
    longPressOriginRef.current = { x: event.clientX, y: event.clientY };
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTimerRef.current = void 0;
      longPressOriginRef.current = null;
      longPressedLetterRef.current = letter2;
      onSlideInteract();
      const optionKey = decisionOptionReadAloudKey(itemId2, letter2);
      const latest = optionAudioStateOf(readAloudClient, readAloudClient.state(page.sessionId).getSnapshot(), itemId2);
      if (latest !== null && latest.source === "option" && latest.letter === letter2) {
        readAloudClient.stopSource(page.sessionId, READ_ALOUD_SOURCE, optionKey);
      } else {
        readAloudClient.toggleSource(page.sessionId, READ_ALOUD_SOURCE, optionKey);
      }
    }, LONG_PRESS_MS);
  };
  const handleOptionClick = (itemId2, letter2) => {
    if (longPressedLetterRef.current === letter2) {
      clearLongPressSuppression();
      return;
    }
    if (readAloudClient !== void 0) {
      const latest = optionAudioStateOf(readAloudClient, readAloudClient.state(page.sessionId).getSnapshot(), itemId2);
      if (latest !== null && latest.source === "option" && latest.letter === letter2) {
        onSlideInteract();
        const optionKey = decisionOptionReadAloudKey(itemId2, letter2);
        if (latest.status === "loading") readAloudClient.stopSource(page.sessionId, READ_ALOUD_SOURCE, optionKey);
        else readAloudClient.toggleSource(page.sessionId, READ_ALOUD_SOURCE, optionKey);
        return;
      }
    }
    onAnswer(letter2);
  };
  const moveOptionLongPress = (event) => {
    const origin3 = longPressOriginRef.current;
    if (origin3 === null) return;
    if (Math.hypot(event.clientX - origin3.x, event.clientY - origin3.y) >= SWIPE_SLOP_PX) cancelLongPress();
  };
  const agentAge = page.kind === "agent" ? formatRelativeAge(page.sortAt, Date.now()) : "";
  const kindLabel = page.kind === "agent" ? agentAge === "" ? page.label : `${page.label} \xB7 ${agentAge}` : page.kind === "decision" ? t("otg.kind.decision", { label: page.label }) : page.kind === "decision-followup" ? t("otg.kind.decisionFollowUp", { label: page.label }) : page.kind === "qa-root" ? t("otg.kind.qaRoot", { label: page.label }) : t("otg.kind.qaFollowUp", { label: page.label });
  const interactiveDisabled = disabledActions || isRecording;
  const canDrop = onDrop !== void 0 && (page.kind === "decision-followup" || page.kind === "qa-followup" || page.kind === "qa-root" && page.entry.answer !== void 0);
  const dropLabel = page.kind === "qa-root" ? t("otg.dropAnswer") : t("otg.drop");
  const dropControl = canDrop ? /* @__PURE__ */ (0, import_jsx_runtime20.jsx)(
    "button",
    {
      type: "button",
      className: on_the_go_default.dropBtn,
      disabled: interactiveDisabled,
      tabIndex: preview ? -1 : void 0,
      "aria-label": dropLabel,
      title: dropLabel,
      "data-otg-action": preview ? void 0 : "drop",
      onClick: onDrop,
      children: /* @__PURE__ */ (0, import_jsx_runtime20.jsx)("span", { className: on_the_go_default.dropIcon, children: /* @__PURE__ */ (0, import_jsx_runtime20.jsx)(ArchiveIcon, {}) })
    }
  ) : void 0;
  const continuousLabel = continuousPlay ? t("otg.continuousPlayOn") : t("otg.continuousPlayOff");
  const continuousBtnClass = [
    on_the_go_default.continuousBtn,
    page.kind === "decision" ? on_the_go_default.continuousBarBtn : on_the_go_default.continuousOrbBtn,
    continuousPlay ? on_the_go_default.continuousBtnActive : ""
  ].filter(Boolean).join(" ");
  const continuousControl = /* @__PURE__ */ (0, import_jsx_runtime20.jsx)(
    "button",
    {
      type: "button",
      className: continuousBtnClass,
      disabled: readAloudClient === void 0 || isRecording || isDismissing,
      tabIndex: preview ? -1 : void 0,
      "aria-label": continuousLabel,
      "aria-pressed": continuousPlay,
      title: continuousLabel,
      "data-otg-action": preview ? void 0 : "continuous-play",
      "data-otg-continuous": continuousPlay ? "true" : "false",
      onClick: onToggleContinuousPlay,
      children: /* @__PURE__ */ (0, import_jsx_runtime20.jsx)("span", { className: page.kind === "decision" ? on_the_go_default.iconMd : on_the_go_default.dropIcon, children: /* @__PURE__ */ (0, import_jsx_runtime20.jsx)(ContinuousPlayIcon, {}) })
    }
  );
  const openFileForSession = openFile === void 0 ? void 0 : (path, options) => {
    openFile(page.sessionId, path, options);
  };
  const fullMarkdown = !preview && showPeek ? page.kind === "decision" ? decisionText(decisionMarkdown(page.item, page.label, words)) : page.kind === "agent" ? agentPeekMarkdown(page, t("otg.agentNoAnswer")) : (() => {
    const rendered = entryMarkdown(page.entry, page.label, words);
    return joined([rendered.question, rendered.answer]);
  })() : null;
  const renderVoiceRow = ({
    tall,
    leftLabel,
    leftTarget,
    rightLabel,
    rightAction,
    rightIcon,
    rightTarget
  }) => {
    const baseBtn = tall ? `${on_the_go_default.voiceBtn} ${on_the_go_default.voiceBtnTall}` : on_the_go_default.voiceBtn;
    const iconCls = tall ? on_the_go_default.iconMd : on_the_go_default.iconSm;
    if (recordingKind === "custom") {
      return /* @__PURE__ */ (0, import_jsx_runtime20.jsx)("div", { className: on_the_go_default.voiceRow, children: /* @__PURE__ */ (0, import_jsx_runtime20.jsxs)(
        "button",
        {
          type: "button",
          className: `${on_the_go_default.voiceBtn} ${on_the_go_default.voiceBtnCancelFull}`,
          disabled: recordingBusy,
          "data-otg-action": "cancel-dictation",
          onClick: onCancelDictation,
          children: [
            /* @__PURE__ */ (0, import_jsx_runtime20.jsx)("span", { className: on_the_go_default.iconSm, children: /* @__PURE__ */ (0, import_jsx_runtime20.jsx)(CloseIcon, {}) }),
            /* @__PURE__ */ (0, import_jsx_runtime20.jsx)("span", { className: on_the_go_default.btnText, children: t("otg.dictate.cancelRecording") })
          ]
        }
      ) });
    }
    const leftActive = recordingKind === "followUp";
    const rightActive = recordingKind === "chat" || recordingKind === "ask";
    return /* @__PURE__ */ (0, import_jsx_runtime20.jsxs)("div", { className: on_the_go_default.voiceRow, children: [
      rightActive ? /* @__PURE__ */ (0, import_jsx_runtime20.jsxs)(
        "button",
        {
          type: "button",
          className: `${baseBtn} ${on_the_go_default.voiceBtnCancel}`,
          disabled: recordingBusy,
          "data-otg-action": "cancel-dictation",
          onClick: onCancelDictation,
          children: [
            /* @__PURE__ */ (0, import_jsx_runtime20.jsx)("span", { className: iconCls, children: /* @__PURE__ */ (0, import_jsx_runtime20.jsx)(CloseIcon, {}) }),
            /* @__PURE__ */ (0, import_jsx_runtime20.jsx)("span", { className: on_the_go_default.btnText, children: t("otg.dictate.cancel") })
          ]
        }
      ) : leftActive ? /* @__PURE__ */ (0, import_jsx_runtime20.jsx)(
        "button",
        {
          type: "button",
          className: `${baseBtn} ${on_the_go_default.voiceBtnRecording}`,
          disabled: activeDictation.phase !== "recording",
          "data-otg-action": "follow-up",
          "data-otg-recording": "true",
          onClick: onStopDictation,
          children: /* @__PURE__ */ (0, import_jsx_runtime20.jsx)(LiveWaveContent, { dictation: activeDictation, t })
        }
      ) : /* @__PURE__ */ (0, import_jsx_runtime20.jsxs)(
        "button",
        {
          type: "button",
          className: baseBtn,
          disabled: disabledActions,
          tabIndex: preview ? -1 : void 0,
          "data-otg-action": preview ? void 0 : "follow-up",
          onClick: () => {
            onStartDictation(leftTarget);
          },
          children: [
            /* @__PURE__ */ (0, import_jsx_runtime20.jsx)("span", { className: iconCls, children: /* @__PURE__ */ (0, import_jsx_runtime20.jsx)(FollowUpIcon, {}) }),
            /* @__PURE__ */ (0, import_jsx_runtime20.jsx)("span", { className: on_the_go_default.btnText, children: leftLabel })
          ]
        }
      ),
      leftActive ? /* @__PURE__ */ (0, import_jsx_runtime20.jsxs)(
        "button",
        {
          type: "button",
          className: `${baseBtn} ${on_the_go_default.voiceBtnCancel}`,
          disabled: recordingBusy,
          "data-otg-action": "cancel-dictation",
          onClick: onCancelDictation,
          children: [
            /* @__PURE__ */ (0, import_jsx_runtime20.jsx)("span", { className: iconCls, children: /* @__PURE__ */ (0, import_jsx_runtime20.jsx)(CloseIcon, {}) }),
            /* @__PURE__ */ (0, import_jsx_runtime20.jsx)("span", { className: on_the_go_default.btnText, children: t("otg.dictate.cancel") })
          ]
        }
      ) : rightActive ? /* @__PURE__ */ (0, import_jsx_runtime20.jsx)(
        "button",
        {
          type: "button",
          className: `${baseBtn} ${on_the_go_default.voiceBtnRecording}`,
          disabled: activeDictation.phase !== "recording",
          "data-otg-action": rightAction,
          "data-otg-recording": "true",
          onClick: onStopDictation,
          children: /* @__PURE__ */ (0, import_jsx_runtime20.jsx)(LiveWaveContent, { dictation: activeDictation, t })
        }
      ) : /* @__PURE__ */ (0, import_jsx_runtime20.jsxs)(
        "button",
        {
          type: "button",
          className: `${baseBtn} ${on_the_go_default.voiceBtnPrimary}`,
          disabled: disabledActions,
          tabIndex: preview ? -1 : void 0,
          "data-otg-action": preview ? void 0 : rightAction,
          onClick: () => {
            onStartDictation(rightTarget);
          },
          children: [
            /* @__PURE__ */ (0, import_jsx_runtime20.jsx)("span", { className: iconCls, children: rightIcon }),
            /* @__PURE__ */ (0, import_jsx_runtime20.jsx)("span", { className: on_the_go_default.btnText, children: rightLabel })
          ]
        }
      )
    ] });
  };
  return /* @__PURE__ */ (0, import_jsx_runtime20.jsxs)("div", { className: on_the_go_default.slideInner, "data-otg-slide-kind": page.kind, "data-otg-slide-committing": isResolveExiting ? "true" : void 0, children: [
    /* @__PURE__ */ (0, import_jsx_runtime20.jsxs)("div", { className: isRecording ? `${on_the_go_default.metaBar} ${on_the_go_default.dimmed}` : on_the_go_default.metaBar, children: [
      /* @__PURE__ */ (0, import_jsx_runtime20.jsxs)("div", { className: on_the_go_default.badgeGroup, children: [
        /* @__PURE__ */ (0, import_jsx_runtime20.jsxs)(
          "span",
          {
            className: page.kind === "decision" && page.item.urgency?.tier === "now" || page.kind === "agent" && page.errorType !== void 0 ? `${on_the_go_default.kindBadge} ${on_the_go_default.urgentBadge}` : page.kind === "agent" && page.running ? `${on_the_go_default.kindBadge} ${on_the_go_default.agentRunningBadge}` : on_the_go_default.kindBadge,
            children: [
              page.kind === "agent" && /* @__PURE__ */ (0, import_jsx_runtime20.jsx)("span", { className: page.running ? `${on_the_go_default.agentStatusDot} ${on_the_go_default.agentStatusDotRun}` : on_the_go_default.agentStatusDot, "aria-hidden": "true" }),
              kindLabel,
              page.kind === "decision" && page.item.urgency?.tier === "now" ? ` \xB7 ${t("otg.urgent")}` : ""
            ]
          }
        ),
        followUpCount > 0 && /* @__PURE__ */ (0, import_jsx_runtime20.jsx)(
          "span",
          {
            className: on_the_go_default.followUpBadge,
            "data-otg-followup-count": preview ? void 0 : String(followUpCount),
            "aria-label": t("otg.followUpCount", { count: followUpCount }),
            children: followUpCount
          }
        ),
        threadTitle !== void 0 && onOpenThread !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime20.jsx)(
          "button",
          {
            type: "button",
            className: on_the_go_default.threadJump,
            disabled: isRecording,
            tabIndex: preview ? -1 : void 0,
            onClick: () => {
              onSlideInteract();
              onOpenThread(page.sessionId);
            },
            "aria-label": `${t("otg.openThread")}: ${threadTitle}`,
            children: /* @__PURE__ */ (0, import_jsx_runtime20.jsxs)("span", { className: on_the_go_default.threadJumpPill, children: [
              page.kind === "agent" && page.detached && /* @__PURE__ */ (0, import_jsx_runtime20.jsx)("span", { className: on_the_go_default.detachedPillIcon, "aria-label": t("otg.agentDetached"), children: /* @__PURE__ */ (0, import_jsx_runtime20.jsx)(DetachedPersonIcon, {}) }),
              /* @__PURE__ */ (0, import_jsx_runtime20.jsx)("span", { className: on_the_go_default.threadJumpText, children: threadTitle }),
              /* @__PURE__ */ (0, import_jsx_runtime20.jsx)("span", { className: on_the_go_default.threadJumpArrow, "aria-hidden": "true", children: "\u2197" })
            ] })
          }
        )
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime20.jsx)("div", { className: on_the_go_default.metaActions, children: /* @__PURE__ */ (0, import_jsx_runtime20.jsx)(
        "button",
        {
          type: "button",
          className: on_the_go_default.peekBtn,
          disabled: isRecording,
          tabIndex: preview ? -1 : void 0,
          "aria-expanded": !preview && showPeek,
          onClick: onTogglePeek,
          children: !preview && showPeek ? t("otg.hideFullText") : t("otg.fullText")
        }
      ) })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime20.jsxs)("div", { className: on_the_go_default.slideFrame, children: [
      page.kind === "decision" ? /* @__PURE__ */ (0, import_jsx_runtime20.jsxs)("div", { className: on_the_go_default.decisionBody, children: [
        /* @__PURE__ */ (0, import_jsx_runtime20.jsx)("h2", { className: on_the_go_default.heroSummary, "data-otg-summary": preview ? void 0 : "", children: page.summary }),
        /* @__PURE__ */ (0, import_jsx_runtime20.jsxs)("div", { className: isRecording ? `${on_the_go_default.playSlot} ${on_the_go_default.dimmed}` : on_the_go_default.playSlot, children: [
          continuousControl,
          /* @__PURE__ */ (0, import_jsx_runtime20.jsx)(
            PlayControl,
            {
              client: readAloudClient,
              sessionId: page.sessionId,
              partKey: decisionReadAloudKey(page.item.id),
              variant: "bar",
              idleLabel: t("otg.playDecision"),
              dimmed: isRecording,
              preview,
              onPlayTap: onSlideInteract,
              t
            }
          )
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime20.jsxs)(
          "div",
          {
            className: on_the_go_default.tileGrid,
            "data-otg-tiles": String(page.item.options.length + 1),
            role: "group",
            "aria-label": t("view.decisions"),
            children: [
              page.item.options.map((option) => {
                const isRec = page.item.recommendation.option.toUpperCase() === option.letter;
                const isChosen = isDismissing && dismissal.letter === option.letter;
                const isChosenExiting = isResolveExiting && isChosen;
                const isSubmittingTile = isSubmitting && isChosen;
                const isFadedTile = isResolveExiting && !isChosen;
                const optionState = optionAudio !== null && optionAudio.source === "option" && optionAudio.letter === option.letter ? optionAudio.status : "idle";
                const isCoreSpeaking = optionAudio !== null && optionAudio.source === "core" && optionAudio.letter === option.letter;
                const isSpeaking = optionState === "playing" || optionState === "loading" || isCoreSpeaking;
                const isPaused = optionState === "paused";
                const isOptionAudio = optionState !== "idle";
                const tileClasses = [
                  on_the_go_default.letterTile,
                  isRec ? on_the_go_default.letterTileRec : "",
                  isSpeaking ? on_the_go_default.letterTileSpeaking : "",
                  isPaused ? on_the_go_default.letterTilePaused : "",
                  isSubmittingTile ? on_the_go_default.letterTileSubmitting : "",
                  isChosenExiting ? on_the_go_default.letterTileChosen : "",
                  isFadedTile ? on_the_go_default.letterTileFadeOut : "",
                  isRecording ? on_the_go_default.dimmed : ""
                ].filter(Boolean).join(" ");
                const optionAriaLabel = optionState === "playing" ? t("otg.optionPause", { letter: option.letter }) : optionState === "paused" ? t("otg.optionResume", { letter: option.letter }) : optionState === "loading" ? t("otg.optionLoading", { letter: option.letter }) : void 0;
                return /* @__PURE__ */ (0, import_jsx_runtime20.jsxs)(
                  "button",
                  {
                    type: "button",
                    className: tileClasses,
                    disabled: interactiveDisabled,
                    tabIndex: preview ? -1 : void 0,
                    "aria-label": optionAriaLabel,
                    "data-otg-option": preview ? void 0 : option.letter,
                    "data-otg-option-speaking": isSpeaking && !preview ? "true" : void 0,
                    "data-otg-option-chosen": isChosenExiting ? "true" : void 0,
                    "data-otg-option-audio": isOptionAudio && !preview ? optionState : void 0,
                    onPointerDown: (event) => {
                      startOptionLongPress(page.item.id, option.letter, event);
                    },
                    onPointerMove: moveOptionLongPress,
                    onPointerUp: releaseLongPress,
                    onPointerCancel: releaseLongPress,
                    onContextMenu: (event) => {
                      if (readAloudClient !== void 0) event.preventDefault();
                    },
                    onKeyDown: (event) => {
                      if (event.key === "Enter" || event.key === " ") clearLongPressSuppression();
                    },
                    onClick: () => {
                      handleOptionClick(page.item.id, option.letter);
                    },
                    children: [
                      isRec && /* @__PURE__ */ (0, import_jsx_runtime20.jsx)("span", { className: on_the_go_default.recTag, children: t("otg.recommended") }),
                      isSpeaking && /* @__PURE__ */ (0, import_jsx_runtime20.jsxs)("span", { className: on_the_go_default.speakingBars, "aria-label": t("otg.optionPlaying", { letter: option.letter }), children: [
                        /* @__PURE__ */ (0, import_jsx_runtime20.jsx)("span", {}),
                        /* @__PURE__ */ (0, import_jsx_runtime20.jsx)("span", {}),
                        /* @__PURE__ */ (0, import_jsx_runtime20.jsx)("span", {})
                      ] }),
                      /* @__PURE__ */ (0, import_jsx_runtime20.jsxs)("span", { className: on_the_go_default.letterBadge, "data-otg-option-glyph": isOptionAudio ? optionState : "letter", children: [
                        /* @__PURE__ */ (0, import_jsx_runtime20.jsx)(
                          "span",
                          {
                            className: isOptionAudio ? `${on_the_go_default.bigLetter} ${on_the_go_default.letterGlyphHidden}` : on_the_go_default.bigLetter,
                            "aria-hidden": isOptionAudio ? "true" : void 0,
                            children: option.letter
                          }
                        ),
                        /* @__PURE__ */ (0, import_jsx_runtime20.jsx)(
                          "span",
                          {
                            className: isOptionAudio ? `${on_the_go_default.transportGlyph} ${on_the_go_default.transportGlyphVisible}` : on_the_go_default.transportGlyph,
                            "aria-hidden": "true",
                            children: isOptionAudio && /* @__PURE__ */ (0, import_jsx_runtime20.jsx)(
                              "span",
                              {
                                className: isPaused ? `${on_the_go_default.transportCircle} ${on_the_go_default.transportCirclePaused}` : `${on_the_go_default.transportCircle} ${on_the_go_default.transportCirclePlaying}`,
                                children: optionState === "loading" ? /* @__PURE__ */ (0, import_jsx_runtime20.jsx)("span", { className: on_the_go_default.transportSpinner, children: /* @__PURE__ */ (0, import_jsx_runtime20.jsx)(import_client8.IconLoadingOutlineRegular, { className: on_the_go_default.spinner }) }) : optionState === "playing" ? /* @__PURE__ */ (0, import_jsx_runtime20.jsx)("span", { className: on_the_go_default.transportIcon, children: /* @__PURE__ */ (0, import_jsx_runtime20.jsx)(PauseIcon, {}) }) : /* @__PURE__ */ (0, import_jsx_runtime20.jsx)("span", { className: `${on_the_go_default.transportIcon} ${on_the_go_default.transportIconPlay}`, children: /* @__PURE__ */ (0, import_jsx_runtime20.jsx)(PlayIcon, {}) })
                              },
                              optionState
                            )
                          }
                        )
                      ] }),
                      /* @__PURE__ */ (0, import_jsx_runtime20.jsx)("span", { className: on_the_go_default.tileHint, children: shortOptionHint(option.text) })
                    ]
                  },
                  option.letter
                );
              }),
              recordingKind === "custom" ? /* @__PURE__ */ (0, import_jsx_runtime20.jsx)(
                "button",
                {
                  type: "button",
                  className: `${on_the_go_default.letterTile} ${on_the_go_default.customTile} ${on_the_go_default.letterTileRecording}`,
                  disabled: activeDictation.phase !== "recording",
                  "data-otg-action": "custom",
                  "data-otg-recording": "true",
                  onClick: onStopDictation,
                  children: /* @__PURE__ */ (0, import_jsx_runtime20.jsx)(LiveWaveContent, { dictation: activeDictation, t })
                }
              ) : (() => {
                const isCustomChosen = isDismissing && dismissal.letter === void 0;
                const isCustomChosenExiting = isResolveExiting && isCustomChosen;
                const isCustomFaded = isResolveExiting && !isCustomChosen;
                const customClasses = [
                  on_the_go_default.letterTile,
                  on_the_go_default.customTile,
                  isCustomChosenExiting ? on_the_go_default.letterTileChosen : "",
                  isCustomFaded ? on_the_go_default.letterTileFadeOut : "",
                  isRecording ? on_the_go_default.dimmed : ""
                ].filter(Boolean).join(" ");
                return /* @__PURE__ */ (0, import_jsx_runtime20.jsxs)(
                  "button",
                  {
                    type: "button",
                    className: customClasses,
                    disabled: interactiveDisabled,
                    tabIndex: preview ? -1 : void 0,
                    "data-otg-action": preview ? void 0 : "custom",
                    "data-otg-option-chosen": isCustomChosenExiting ? "true" : void 0,
                    onClick: () => {
                      onStartDictation({ kind: "custom" });
                    },
                    children: [
                      /* @__PURE__ */ (0, import_jsx_runtime20.jsx)("span", { className: on_the_go_default.iconMd, children: /* @__PURE__ */ (0, import_jsx_runtime20.jsx)(MicIcon, {}) }),
                      /* @__PURE__ */ (0, import_jsx_runtime20.jsx)("span", { className: on_the_go_default.tileHint, children: t("otg.customOption") })
                    ]
                  }
                );
              })()
            ]
          }
        ),
        renderVoiceRow({
          tall: false,
          leftLabel: t("otg.followUp"),
          leftTarget: { kind: "followUp" },
          rightLabel: t("otg.dictateChat"),
          rightAction: "chat",
          rightIcon: /* @__PURE__ */ (0, import_jsx_runtime20.jsx)(ChatIcon, {}),
          rightTarget: { kind: "chat" }
        })
      ] }) : page.kind === "agent" ? /* @__PURE__ */ (0, import_jsx_runtime20.jsxs)("div", { className: on_the_go_default.orbBody, children: [
        /* @__PURE__ */ (0, import_jsx_runtime20.jsx)("h2", { className: `${on_the_go_default.heroSummary} ${on_the_go_default.heroCentered}`, "data-otg-summary": preview ? void 0 : "", children: page.summary }),
        /* @__PURE__ */ (0, import_jsx_runtime20.jsx)(
          PlayControl,
          {
            client: readAloudClient,
            sessionId: page.sessionId,
            partKey: agentReadAloudKey(page),
            variant: "orb",
            idleLabel: page.errorType ?? t("otg.playAgent"),
            disabled: page.answer === void 0,
            disabledLabel: t("otg.waitingAnswer"),
            dimmed: isRecording,
            preview,
            leftCornerAction: continuousControl,
            onPlayTap: onSlideInteract,
            t
          }
        ),
        /* @__PURE__ */ (0, import_jsx_runtime20.jsx)("div", { className: on_the_go_default.voiceRow, children: recordingKind === "chat" ? /* @__PURE__ */ (0, import_jsx_runtime20.jsxs)(import_jsx_runtime20.Fragment, { children: [
          /* @__PURE__ */ (0, import_jsx_runtime20.jsxs)(
            "button",
            {
              type: "button",
              className: `${on_the_go_default.voiceBtn} ${on_the_go_default.voiceBtnTall} ${on_the_go_default.voiceBtnCancel}`,
              disabled: recordingBusy,
              "data-otg-action": "cancel-dictation",
              onClick: onCancelDictation,
              children: [
                /* @__PURE__ */ (0, import_jsx_runtime20.jsx)("span", { className: on_the_go_default.iconMd, children: /* @__PURE__ */ (0, import_jsx_runtime20.jsx)(CloseIcon, {}) }),
                /* @__PURE__ */ (0, import_jsx_runtime20.jsx)("span", { className: on_the_go_default.btnText, children: t("otg.dictate.cancel") })
              ]
            }
          ),
          /* @__PURE__ */ (0, import_jsx_runtime20.jsx)(
            "button",
            {
              type: "button",
              className: `${on_the_go_default.voiceBtn} ${on_the_go_default.voiceBtnTall} ${on_the_go_default.voiceBtnRecording}`,
              disabled: activeDictation.phase !== "recording",
              "data-otg-action": "chat",
              "data-otg-recording": "true",
              onClick: onStopDictation,
              children: /* @__PURE__ */ (0, import_jsx_runtime20.jsx)(LiveWaveContent, { dictation: activeDictation, t })
            }
          )
        ] }) : /* @__PURE__ */ (0, import_jsx_runtime20.jsxs)(
          "button",
          {
            type: "button",
            className: `${on_the_go_default.voiceBtn} ${on_the_go_default.voiceBtnTall} ${on_the_go_default.voiceBtnPrimary} ${on_the_go_default.voiceBtnFull}`,
            disabled: disabledActions,
            tabIndex: preview ? -1 : void 0,
            "data-otg-action": preview ? void 0 : "chat",
            onClick: () => {
              onStartDictation({ kind: "chat" });
            },
            children: [
              /* @__PURE__ */ (0, import_jsx_runtime20.jsx)("span", { className: on_the_go_default.iconMd, children: /* @__PURE__ */ (0, import_jsx_runtime20.jsx)(ChatIcon, {}) }),
              /* @__PURE__ */ (0, import_jsx_runtime20.jsx)("span", { className: on_the_go_default.btnText, children: t("otg.dictateChat") })
            ]
          }
        ) })
      ] }) : /* @__PURE__ */ (0, import_jsx_runtime20.jsxs)("div", { className: on_the_go_default.orbBody, children: [
        /* @__PURE__ */ (0, import_jsx_runtime20.jsx)("h2", { className: `${on_the_go_default.heroSummary} ${on_the_go_default.heroCentered}`, "data-otg-summary": preview ? void 0 : "", children: page.summary }),
        /* @__PURE__ */ (0, import_jsx_runtime20.jsx)(
          PlayControl,
          {
            client: readAloudClient,
            sessionId: page.sessionId,
            partKey: decisionReadAloudKey(page.item.id, page.entry.index),
            variant: "orb",
            idleLabel: page.kind === "decision-followup" ? t("otg.playFollowUp") : t("otg.playQa"),
            disabled: page.entry.answer === void 0,
            disabledLabel: t("otg.waitingAnswer"),
            dimmed: isRecording,
            preview,
            leftCornerAction: continuousControl,
            cornerAction: dropControl,
            onPlayTap: onSlideInteract,
            t
          }
        ),
        renderVoiceRow({
          tall: true,
          leftLabel: page.kind === "decision-followup" ? t("otg.moreFollowUp") : t("otg.followUp"),
          leftTarget: { kind: "followUp" },
          rightLabel: page.kind === "decision-followup" ? t("otg.dictateAgent") : t("otg.separateQuestion"),
          rightAction: page.kind === "decision-followup" ? "chat" : "ask",
          rightIcon: page.kind === "decision-followup" ? /* @__PURE__ */ (0, import_jsx_runtime20.jsx)(ChatIcon, {}) : /* @__PURE__ */ (0, import_jsx_runtime20.jsx)(PlusQuestionIcon, {}),
          rightTarget: { kind: page.kind === "decision-followup" ? "chat" : "ask" }
        })
      ] }),
      fullMarkdown !== null && /* @__PURE__ */ (0, import_jsx_runtime20.jsx)("div", { className: on_the_go_default.peekOverlay, "data-otg-peek": "", children: /* @__PURE__ */ (0, import_jsx_runtime20.jsx)(ItemMarkdownScope, { openFile: openFileForSession, openExternalLink, children: /* @__PURE__ */ (0, import_jsx_runtime20.jsx)(ItemDocument, { children: /* @__PURE__ */ (0, import_jsx_runtime20.jsx)(ItemMarkdown, { text: fullMarkdown, labels }) }) }) })
    ] })
  ] });
}
function OnTheGoDeck(props) {
  const { pages, from: from2, requests, t, emptyMessage, archived = false, threadTitleOf, onOpenThread, openFile, openExternalLink } = props;
  const [anchor, setAnchor] = (0, import_react17.useState)(() => ({ key: pages[0]?.key ?? null, fallbackIndex: 0 }));
  const [peekKey, setPeekKey] = (0, import_react17.useState)(null);
  const [busy, setBusy] = (0, import_react17.useState)(false);
  const [error, setError] = (0, import_react17.useState)(null);
  const [dictation, setDictationState] = (0, import_react17.useState)(null);
  const [swipe, setSwipeState] = (0, import_react17.useState)({ phase: "idle" });
  const [dismissal, setDismissalState] = (0, import_react17.useState)(null);
  const [continuousPlay, setContinuousPlayState] = (0, import_react17.useState)(false);
  const viewportRef = (0, import_react17.useRef)(null);
  const pagesRef = (0, import_react17.useRef)(pages);
  pagesRef.current = pages;
  const gestureRef = (0, import_react17.useRef)(null);
  const swipeRef = (0, import_react17.useRef)(swipe);
  const dismissalRef = (0, import_react17.useRef)(dismissal);
  const suppressClickRef = (0, import_react17.useRef)(null);
  const peekKeyRef = (0, import_react17.useRef)(peekKey);
  peekKeyRef.current = peekKey;
  const continuousPlayRef = (0, import_react17.useRef)(continuousPlay);
  const continuousTimerRef = (0, import_react17.useRef)(null);
  const pendingAutoPlayKeyRef = (0, import_react17.useRef)(null);
  const snapTimerRef = (0, import_react17.useRef)(null);
  const resolveTimerRef = (0, import_react17.useRef)(null);
  const rafRef = (0, import_react17.useRef)(null);
  const dictationRef = (0, import_react17.useRef)(dictation);
  const recorderRef = (0, import_react17.useRef)(null);
  const cuesRef = (0, import_react17.useRef)(null);
  const dictateGenRef = (0, import_react17.useRef)(0);
  const dictateClockRef = (0, import_react17.useRef)(void 0);
  const dictateMeterRef = (0, import_react17.useRef)(void 0);
  const primeCues = () => {
    if (props.playCue !== void 0) return;
    cuesRef.current ??= createBrowserDictationCues();
    cuesRef.current.prime();
  };
  const emitCue = (kind) => {
    if (props.playCue !== void 0) {
      props.playCue(kind);
      return;
    }
    cuesRef.current ??= createBrowserDictationCues();
    cuesRef.current.play(kind);
  };
  const setSwipe = (next) => {
    swipeRef.current = next;
    setSwipeState(next);
  };
  const setDismissal = (next) => {
    dismissalRef.current = next;
    setDismissalState(next);
  };
  const setDictation = (next) => {
    const resolved = typeof next === "function" ? next(dictationRef.current) : next;
    dictationRef.current = resolved;
    setDictationState(resolved);
  };
  const clearTimers = () => {
    if (snapTimerRef.current !== null) {
      window.clearTimeout(snapTimerRef.current);
      snapTimerRef.current = null;
    }
    if (resolveTimerRef.current !== null) {
      window.clearTimeout(resolveTimerRef.current);
      resolveTimerRef.current = null;
    }
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  };
  const stopDictationTimers = () => {
    window.clearInterval(dictateClockRef.current);
    dictateClockRef.current = void 0;
    window.clearInterval(dictateMeterRef.current);
    dictateMeterRef.current = void 0;
  };
  const cancelDictation = () => {
    dictateGenRef.current += 1;
    stopDictationTimers();
    recorderRef.current?.cancel();
    recorderRef.current = null;
    setDictation(null);
  };
  const cancelContinuousAdvance = () => {
    if (continuousTimerRef.current !== null) {
      window.clearTimeout(continuousTimerRef.current);
      continuousTimerRef.current = null;
    }
    pendingAutoPlayKeyRef.current = null;
  };
  const toggleContinuousPlay = () => {
    const next = !continuousPlayRef.current;
    continuousPlayRef.current = next;
    setContinuousPlayState(next);
    if (!next) cancelContinuousAdvance();
  };
  (0, import_react17.useEffect)(() => () => {
    clearTimers();
    cancelContinuousAdvance();
    dictateGenRef.current += 1;
    stopDictationTimers();
    recorderRef.current?.cancel();
    recorderRef.current = null;
    cuesRef.current?.dispose();
    cuesRef.current = null;
  }, []);
  const readAloudSupport = useReadAloudSupport();
  const readAloudClient = (0, import_react17.useSyncExternalStore)(
    readAloudSupport ? readAloudSupport.client.subscribe : NOOP_SUBSCRIBE,
    readAloudSupport ? readAloudSupport.client.getSnapshot : GET_NO_CLIENT
  );
  const readAloudClientRef = (0, import_react17.useRef)(readAloudClient);
  readAloudClientRef.current = readAloudClient;
  const previousPagesRef = (0, import_react17.useRef)(/* @__PURE__ */ new Map());
  (0, import_react17.useEffect)(() => {
    const previous = previousPagesRef.current;
    const current = new Map(pages.map((page) => [page.key, page]));
    for (const [key, removed] of previous) {
      if (current.has(key)) continue;
      if (removed.kind === "decision") {
        readAloudSupport?.stopItem(removed.sessionId, removed.item.id, removed.item.followUps.map((entry) => entry.index));
      } else if (removed.kind === "agent") {
        readAloudSupport?.stopKey?.(removed.sessionId, agentReadAloudKey(removed));
      } else {
        readAloudSupport?.stopEntry(removed.sessionId, removed.item.id, removed.entry.index);
      }
    }
    previousPagesRef.current = current;
  }, [pages, readAloudSupport]);
  const clamped = resolveActiveIndex(pages, anchor);
  const anchoredPage = pages[clamped];
  const liveDictationPage = dictation === null ? void 0 : pages.find((item) => item.key === dictation.page.key);
  const activePage = dismissal !== null ? dismissal.phase === "entering" ? dismissal.nextPage : dismissal.page : dictation !== null && isThreadDictation(dictation.target.kind) ? liveDictationPage ?? dictation.page : anchoredPage;
  const clampedRef = (0, import_react17.useRef)(clamped);
  clampedRef.current = clamped;
  const activePageRef = (0, import_react17.useRef)(activePage);
  activePageRef.current = activePage;
  (0, import_react17.useEffect)(() => {
    const nextKey = anchoredPage?.key ?? null;
    if (anchor.key !== nextKey || anchor.fallbackIndex !== clamped) {
      setAnchor({ key: nextKey, fallbackIndex: clamped });
    }
  }, [anchor.key, anchor.fallbackIndex, clamped, anchoredPage?.key]);
  (0, import_react17.useEffect)(() => {
    if (pages.length < 2 && swipeRef.current.phase !== "idle") {
      clearTimers();
      setSwipe({ phase: "idle" });
    }
  }, [pages.length]);
  const prevPageKeyRef = (0, import_react17.useRef)(activePage?.key);
  (0, import_react17.useEffect)(() => {
    const current = dictationRef.current;
    const prevKey = prevPageKeyRef.current;
    prevPageKeyRef.current = activePage?.key;
    if (current !== null && current.phase !== "sending" && !isThreadDictation(current.target.kind)) {
      const live = pages.find((item) => item.key === current.page.key);
      if (live === void 0) {
        cancelDictation();
        setError(t("otg.dictate.itemClosed", { label: current.page.label }));
        return;
      }
      if (pageRevision(live) !== pageRevision(current.page)) {
        cancelDictation();
        setError(t("otg.dictate.itemRevised", { label: current.page.label }));
        return;
      }
    }
    if (prevKey !== activePage?.key) {
      setError(null);
      cancelContinuousAdvance();
    }
  }, [pages, activePage?.key, t]);
  const labels = (0, import_react17.useMemo)(() => itemMarkdownLabels({
    copy: t("decisions.markdown.copy"),
    copied: t("decisions.markdown.copied"),
    code: t("decisions.markdown.code"),
    wrap: t("decisions.markdown.wrap"),
    unwrap: t("decisions.markdown.unwrap"),
    footnotes: t("decisions.markdown.footnotes")
  }), [t]);
  const words = (0, import_react17.useMemo)(() => decisionWords(t), [t]);
  const pauseLeavingSlideAudio = () => {
    readAloudSupport?.pauseAll?.(activePageRef.current.sessionId);
  };
  const finishAnimation = (commitDelta, fromIndex, targetKey) => {
    clearTimers();
    let landedPage;
    if (commitDelta !== 0) {
      pauseLeavingSlideAudio();
      setPeekKey(null);
      const latest = pagesRef.current;
      const byKey = latest.findIndex((item) => item.key === targetKey);
      const nextIndex = byKey !== -1 ? byKey : Math.max(0, Math.min(fromIndex + commitDelta, latest.length - 1));
      landedPage = latest[nextIndex];
      setAnchor({ key: landedPage.key, fallbackIndex: nextIndex });
    }
    setSwipe({ phase: "idle" });
    const pendingKey = pendingAutoPlayKeyRef.current;
    pendingAutoPlayKeyRef.current = null;
    if (landedPage !== void 0 && pendingKey === landedPage.key) {
      const client = readAloudClientRef.current;
      const partKey = slidePlaybackKey(landedPage);
      if (client !== void 0 && partKey !== void 0) {
        client.toggleSource(landedPage.sessionId, READ_ALOUD_SOURCE, partKey);
      }
    }
  };
  const finishDismissal = (nextIndex) => {
    clearTimers();
    setPeekKey(null);
    setDismissal(null);
    setAnchor({ key: null, fallbackIndex: nextIndex });
  };
  const beginDismissalEnter = (current) => {
    clearTimers();
    const remaining = remainingAfterDismiss(pagesRef.current, current);
    const enterFrom = remaining.length === 0 ? "empty" : current.fromIndex < remaining.length ? "right" : "left";
    const nextIndex = remaining.length === 0 ? 0 : Math.min(current.fromIndex, remaining.length - 1);
    const nextPage = remaining[nextIndex];
    setDismissal({
      ...current,
      phase: "entering",
      nextPage,
      nextIndex,
      enterFrom
    });
    snapTimerRef.current = window.setTimeout(() => {
      finishDismissal(nextIndex);
    }, DISMISS_ENTER_MS + 60);
  };
  const startSnap = (targetDelta, fallbackNeighbor, width, explicitTargetKey) => {
    clearTimers();
    const currentIndex = clampedRef.current;
    const targetKey = explicitTargetKey ?? (targetDelta === 0 ? void 0 : pagesRef.current[currentIndex + targetDelta]?.key);
    if (width <= 0 || prefersReducedMotion()) {
      finishAnimation(targetDelta, currentIndex, targetKey);
      return;
    }
    if (targetDelta !== 0) pauseLeavingSlideAudio();
    const travel2 = width + SWIPE_GAP_PX;
    const offsetPx2 = targetDelta === 1 ? -travel2 : targetDelta === -1 ? travel2 : 0;
    const neighbor = targetDelta !== 0 ? targetDelta : fallbackNeighbor;
    setSwipe({ phase: "animating", offsetPx: offsetPx2, targetDelta, targetKey, neighbor });
    snapTimerRef.current = window.setTimeout(() => {
      finishAnimation(targetDelta, currentIndex, targetKey);
    }, SWIPE_SNAP_MS + 60);
  };
  const triggerContinuousAdvance = () => {
    continuousTimerRef.current = null;
    const currentPages = pagesRef.current;
    const currentIndex = clampedRef.current;
    const nextIndex = findNextPlayableIndex(currentPages, currentIndex);
    if (nextIndex === -1) return;
    const targetPage = currentPages[nextIndex];
    pendingAutoPlayKeyRef.current = targetPage.key;
    const width = viewportRef.current.getBoundingClientRect().width;
    if (width <= 0 || prefersReducedMotion()) {
      finishAnimation(1, currentIndex, targetPage.key);
      return;
    }
    clearTimers();
    setSwipe({ phase: "dragging", offsetPx: 0, neighbor: 1, neighborKey: targetPage.key });
    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = null;
      startSnap(1, 1, width, targetPage.key);
    });
  };
  (0, import_react17.useEffect)(() => {
    if (readAloudClient?.onEnded === void 0) return;
    return readAloudClient.onEnded((event) => {
      if (!continuousPlayRef.current) return;
      if (dictationRef.current !== null || dismissalRef.current !== null || peekKeyRef.current !== null || swipeRef.current.phase !== "idle") return;
      const current = activePageRef.current;
      if (current === void 0 || current.sessionId !== event.sessionId) return;
      const partKey = slidePlaybackKey(current);
      if (partKey === void 0 || readAloudClient.sourceKey(READ_ALOUD_SOURCE, partKey) !== event.key) return;
      if (findNextPlayableIndex(pagesRef.current, clampedRef.current) === -1) return;
      cancelContinuousAdvance();
      continuousTimerRef.current = window.setTimeout(() => {
        triggerContinuousAdvance();
      }, CONTINUOUS_PLAY_DELAY_MS);
    });
  }, [readAloudClient]);
  if (activePage === void 0 && dismissal?.phase !== "entering") {
    return /* @__PURE__ */ (0, import_jsx_runtime20.jsxs)("div", { className: on_the_go_default.otgDeck, "data-on-the-go-deck": "", children: [
      error !== null && /* @__PURE__ */ (0, import_jsx_runtime20.jsx)("div", { className: on_the_go_default.errorBanner, role: "alert", children: error }),
      /* @__PURE__ */ (0, import_jsx_runtime20.jsx)("div", { className: on_the_go_default.emptyState, role: "status", children: emptyMessage })
    ] });
  }
  const clientTimeZone2 = browserTimeZone();
  const showPeek = activePage !== void 0 && peekKey === activePage.key;
  const disabledActions = archived || busy || dismissal !== null;
  const runDismissal = async (base, request, failureMessage) => {
    cancelContinuousAdvance();
    setError(null);
    setBusy(true);
    const pending = {
      ...base,
      phase: "submitting"
    };
    setDismissal(pending);
    try {
      const ok = await request();
      if (!ok) {
        setDismissal(null);
        setError(failureMessage);
        return false;
      }
      const width = viewportRef.current.getBoundingClientRect().width;
      if (width <= 0 || prefersReducedMotion()) {
        const remaining = remainingAfterDismiss(pagesRef.current, pending);
        finishDismissal(Math.max(0, Math.min(pending.fromIndex, remaining.length - 1)));
        return true;
      }
      const exiting = {
        ...pending,
        phase: "exiting"
      };
      setDismissal(exiting);
      resolveTimerRef.current = window.setTimeout(() => {
        resolveTimerRef.current = null;
        beginDismissalEnter(exiting);
      }, DISMISS_EXIT_MS);
      return true;
    } finally {
      setBusy(false);
    }
  };
  const answerDecision = async (letter2, text, targetPage) => {
    const decision = targetPage ?? activePage;
    readAloudSupport?.stopItem(decision.sessionId, decision.item.id, decision.item.followUps.map((entry) => entry.index));
    return await runDismissal(
      { kind: "resolve", page: decision, letter: letter2, fromIndex: clamped },
      async () => {
        const result2 = await requests.answer({
          itemId: decision.item.id,
          revision: decision.item.revision,
          ...letter2 === void 0 ? {} : { option: letter2 },
          ...text === void 0 ? {} : { text },
          from: from2,
          clientTimeZone: clientTimeZone2
        });
        return result2.ok && result2.value.outcome === "recorded";
      },
      t("otg.sendFailed")
    );
  };
  const submitDictation = async (current, text) => {
    if (current.target.kind === "custom") {
      return await answerDecision(void 0, text, current.page);
    }
    if (current.target.kind === "followUp") {
      const itemPage = current.page;
      const result3 = await requests.followUp({ itemId: itemPage.item.id, text, from: from2, clientTimeZone: clientTimeZone2 });
      if (!result3.ok || result3.value.outcome !== "recorded") return false;
      return true;
    }
    if (current.target.kind === "ask") {
      const result3 = await requests.ask({ sessionId: current.page.sessionId, text, from: from2, clientTimeZone: clientTimeZone2 });
      if (!result3.ok || result3.value.outcome !== "sent") return false;
      return true;
    }
    if (requests.sendChat === void 0) return false;
    const result2 = await requests.sendChat({ sessionId: current.page.sessionId, text, from: from2, clientTimeZone: clientTimeZone2 });
    if (!result2.ok || result2.value.outcome !== "sent") return false;
    return true;
  };
  const startDictation = (target) => {
    cancelContinuousAdvance();
    const gen = ++dictateGenRef.current;
    stopDictationTimers();
    recorderRef.current?.cancel();
    recorderRef.current = null;
    readAloudSupport?.pauseAll?.(activePage.sessionId);
    primeCues();
    setError(null);
    setDictation({ target, page: activePage, phase: "starting", elapsed: 0, bars: IDLE_WAVE_BARS });
    const startFn = props.startRecorder ?? startBrowserRecorder;
    dictateClockRef.current = window.setInterval(() => {
      setDictation((prev) => ({ ...prev, elapsed: prev.elapsed + 1 }));
    }, 1e3);
    void startFn().then(
      (handle) => {
        if (dictateGenRef.current !== gen) {
          handle.cancel();
          return;
        }
        recorderRef.current = handle;
        setDictation((prev) => ({ ...prev, phase: "recording" }));
        if (handle.readLevels !== void 0) {
          const readLevels = handle.readLevels;
          dictateMeterRef.current = window.setInterval(() => {
            setDictation((prev) => ({ ...prev, bars: readLevels() }));
          }, METER_INTERVAL_MS);
        }
      },
      () => {
        if (dictateGenRef.current !== gen) return;
        stopDictationTimers();
        setDictation(null);
        setError(t("otg.dictate.noMic"));
        emitCue("error");
      }
    );
  };
  const stopAndSendDictation = async () => {
    const active = recorderRef.current;
    const current = dictationRef.current;
    const gen = dictateGenRef.current;
    recorderRef.current = null;
    stopDictationTimers();
    primeCues();
    setDictation({ ...current, phase: "transcribing" });
    try {
      const clip = await active.stop();
      if (dictateGenRef.current !== gen) return;
      if (requests.transcribe === void 0) {
        setDictation(null);
        setError(t("otg.dictate.failed"));
        emitCue("error");
        return;
      }
      const result2 = await requests.transcribe({ audioBase64: clip.audioBase64, mimeType: clip.mimeType });
      if (dictateGenRef.current !== gen) return;
      if (!result2.ok) {
        setDictation(null);
        setError(t("otg.dictate.failed"));
        emitCue("error");
        return;
      }
      const spoken = result2.value.text.trim();
      if (spoken === "") {
        setDictation(null);
        setError(t("otg.dictate.emptySpeech"));
        emitCue("error");
        return;
      }
      setDictation({ ...current, phase: "sending" });
      const sent = await submitDictation(current, spoken);
      setDictation(null);
      if (!sent) {
        setError(t("otg.sendFailed"));
        emitCue("error");
        return;
      }
      emitCue("committed");
    } catch (error2) {
      void error2;
      setDictation(null);
      setError(t("otg.dictate.failed"));
      emitCue("error");
    }
  };
  const dropCurrent = async () => {
    const target = activePage;
    readAloudSupport?.stopEntry(target.sessionId, target.item.id, target.entry.index);
    const isRootAnswer = target.kind === "qa-root";
    await runDismissal(
      { kind: "archive", page: target, fromIndex: clamped },
      async () => {
        const result2 = await requests.drop(
          isRootAnswer ? { itemId: target.item.id, entryIndex: 0, answerOnly: true } : { itemId: target.item.id, entryIndex: target.entry.index }
        );
        return result2.ok;
      },
      t("otg.dropFailed")
    );
  };
  const onPointerDown = (event) => {
    suppressClickRef.current = null;
    if (pages.length < 2 || showPeek || dictation !== null || dismissal !== null) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (swipeRef.current.phase === "animating") {
      cancelContinuousAdvance();
      finishAnimation(swipeRef.current.targetDelta, clamped, swipeRef.current.targetKey);
      return;
    }
    const startControl = event.target.closest("button, a");
    gestureRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startControl,
      lock: "pending",
      samples: [{ x: event.clientX, t: event.timeStamp }]
    };
  };
  const onPointerMove = (event) => {
    const gesture = gestureRef.current;
    if (gesture === null || gesture.pointerId !== event.pointerId || gesture.lock === "vertical") return;
    const dx = event.clientX - gesture.startX;
    const dy = event.clientY - gesture.startY;
    if (gesture.lock === "pending") {
      const axis = classifyMove(dx, dy);
      if (axis === "pending") return;
      gesture.lock = axis;
      if (axis === "vertical") return;
      cancelContinuousAdvance();
      suppressClickRef.current = { until: Number.POSITIVE_INFINITY, control: gesture.startControl };
      trySetPointerCapture(event.currentTarget, event.pointerId);
    }
    gesture.samples.push({ x: event.clientX, t: event.timeStamp });
    if (gesture.samples.length > MAX_VELOCITY_SAMPLES) gesture.samples.shift();
    const width = event.currentTarget.getBoundingClientRect().width;
    const offsetPx2 = rubberBandOffset(dx, width, clamped > 0, clamped < pages.length - 1);
    const neighbor = offsetPx2 < 0 && clamped < pages.length - 1 ? 1 : offsetPx2 > 0 && clamped > 0 ? -1 : 0;
    setSwipe({ phase: "dragging", offsetPx: offsetPx2, neighbor });
  };
  const finishPointer = (event, cancelled) => {
    const gesture = gestureRef.current;
    if (gesture === null || gesture.pointerId !== event.pointerId) return;
    gestureRef.current = null;
    if (gesture.lock !== "horizontal") return;
    tryReleasePointerCapture(event.currentTarget, event.pointerId);
    suppressClickRef.current = { until: performance.now() + SWIPE_CLICK_SUPPRESS_MS, control: gesture.startControl };
    if (pages.length < 2 || swipeRef.current.phase === "idle") {
      finishAnimation(0, clamped);
      return;
    }
    const dx = event.clientX - gesture.startX;
    const width = event.currentTarget.getBoundingClientRect().width;
    const velocity = computeVelocity(gesture.samples);
    const targetDelta = cancelled ? 0 : decideSwipeTarget(dx, velocity, width, clamped > 0, clamped < pages.length - 1);
    startSnap(targetDelta, swipeRef.current.neighbor, width);
  };
  const onClickCapture = (event) => {
    const suppressed = suppressClickRef.current;
    if (suppressed === null) return;
    suppressClickRef.current = null;
    if (performance.now() > suppressed.until) return;
    const sameControl = suppressed.control !== null && suppressed.control.contains(event.target);
    if (swipeRef.current.phase === "idle" && !sameControl) return;
    event.preventDefault();
    event.stopPropagation();
  };
  const onKeyDown = (event) => {
    if (showPeek || dictation !== null || dismissal !== null || pages.length < 2) return;
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    const delta = event.key === "ArrowRight" ? 1 : -1;
    if (delta === -1 && clamped === 0 || delta === 1 && clamped >= pages.length - 1) return;
    event.preventDefault();
    cancelContinuousAdvance();
    const width = viewportRef.current.getBoundingClientRect().width;
    if (width <= 0 || prefersReducedMotion()) {
      finishAnimation(delta, clamped, pages[clamped + delta]?.key);
      return;
    }
    clearTimers();
    setSwipe({ phase: "dragging", offsetPx: 0, neighbor: delta });
    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = null;
      startSnap(delta, delta, width);
    });
  };
  const onTrackTransitionEnd = (event) => {
    if (event.target !== event.currentTarget || event.propertyName !== "transform") return;
    if (swipeRef.current.phase === "animating") {
      finishAnimation(swipeRef.current.targetDelta, clamped, swipeRef.current.targetKey);
    }
  };
  const isDismissExiting = dismissal?.phase === "exiting";
  const isDismissEntering = dismissal?.phase === "entering";
  const offsetPx = swipe.phase === "idle" ? 0 : swipe.offsetPx;
  const neighborDelta = swipe.phase === "idle" ? 0 : swipe.neighbor;
  const swipeNeighborKey = swipe.phase === "animating" ? swipe.targetKey : swipe.phase === "dragging" ? swipe.neighborKey : void 0;
  const neighborPage = swipeNeighborKey !== void 0 ? pages.find((item) => item.key === swipeNeighborKey) : neighborDelta !== 0 ? pages[clamped + neighborDelta] : void 0;
  const trackClass = swipe.phase === "animating" ? `${on_the_go_default.swipeTrack} ${on_the_go_default.swipeTrackAnimating}` : on_the_go_default.swipeTrack;
  const activeSlideClass = isDismissExiting ? `${on_the_go_default.swipeSlide} ${dismissal.kind === "resolve" ? on_the_go_default.swipeSlideExitUp : on_the_go_default.swipeSlideExitDown}` : on_the_go_default.swipeSlide;
  const togglePeek = () => {
    cancelContinuousAdvance();
    setPeekKey(showPeek ? null : activePage.key);
  };
  const handleAnswer = (letter2) => {
    void answerDecision(letter2);
  };
  const handleStopDictation = () => {
    void stopAndSendDictation();
  };
  const handleDrop = requests.drop === void 0 ? void 0 : () => {
    void dropCurrent();
  };
  return /* @__PURE__ */ (0, import_jsx_runtime20.jsxs)(
    "div",
    {
      className: on_the_go_default.otgDeck,
      "data-on-the-go-deck": "",
      "data-otg-kind": activePage?.kind,
      "data-otg-swiping": swipe.phase !== "idle" ? "true" : void 0,
      "data-otg-resolving": dismissal?.phase,
      "data-otg-dismiss-kind": dismissal?.kind,
      "data-otg-enter-from": isDismissEntering ? dismissal.enterFrom : void 0,
      tabIndex: 0,
      onKeyDown,
      children: [
        archived && /* @__PURE__ */ (0, import_jsx_runtime20.jsx)("div", { className: on_the_go_default.archivedBanner, role: "status", children: t("otg.archived") }),
        error !== null && /* @__PURE__ */ (0, import_jsx_runtime20.jsx)("div", { className: on_the_go_default.errorBanner, role: "alert", children: error }),
        /* @__PURE__ */ (0, import_jsx_runtime20.jsx)(
          "div",
          {
            ref: viewportRef,
            className: on_the_go_default.swipeViewport,
            "data-otg-swipe-viewport": "",
            onPointerDown,
            onPointerMove,
            onPointerUp: (event) => {
              finishPointer(event, false);
            },
            onPointerCancel: (event) => {
              finishPointer(event, true);
            },
            onClickCapture,
            children: /* @__PURE__ */ (0, import_jsx_runtime20.jsxs)(
              "div",
              {
                className: trackClass,
                "data-otg-swipe-track": "",
                style: { transform: `translate3d(${offsetPx}px, 0, 0)` },
                onTransitionEnd: onTrackTransitionEnd,
                children: [
                  isDismissEntering ? /* @__PURE__ */ (0, import_jsx_runtime20.jsx)(
                    "div",
                    {
                      className: `${on_the_go_default.swipeSlide} ${dismissal.enterFrom === "right" ? on_the_go_default.swipeSlideEnterRight : dismissal.enterFrom === "left" ? on_the_go_default.swipeSlideEnterLeft : on_the_go_default.swipeSlideEnterEmpty}`,
                      "data-otg-slide": "entering",
                      "data-otg-enter-from": dismissal.enterFrom,
                      onAnimationEnd: (event) => {
                        if (event.target === event.currentTarget) finishDismissal(dismissal.nextIndex);
                      },
                      children: dismissal.nextPage !== void 0 ? /* @__PURE__ */ (0, import_jsx_runtime20.jsx)(
                        OnTheGoSlide,
                        {
                          page: dismissal.nextPage,
                          preview: true,
                          showPeek: false,
                          onTogglePeek: togglePeek,
                          disabledActions: archived,
                          readAloudClient,
                          continuousPlay,
                          onToggleContinuousPlay: toggleContinuousPlay,
                          onSlideInteract: cancelContinuousAdvance,
                          threadTitle: threadTitleOf?.(dismissal.nextPage.sessionId),
                          onOpenThread,
                          openFile,
                          openExternalLink,
                          labels,
                          words,
                          t,
                          onAnswer: handleAnswer,
                          dictation: null,
                          onStartDictation: startDictation,
                          onStopDictation: handleStopDictation,
                          onCancelDictation: cancelDictation,
                          onDrop: handleDrop
                        }
                      ) : /* @__PURE__ */ (0, import_jsx_runtime20.jsx)("div", { className: on_the_go_default.emptyState, role: "status", children: emptyMessage })
                    }
                  ) : /* @__PURE__ */ (0, import_jsx_runtime20.jsx)(
                    "div",
                    {
                      className: activeSlideClass,
                      "data-otg-slide": "active",
                      "data-otg-exit": isDismissExiting ? dismissal.kind === "resolve" ? "up" : "down" : void 0,
                      children: /* @__PURE__ */ (0, import_jsx_runtime20.jsx)(
                        OnTheGoSlide,
                        {
                          page: activePage,
                          preview: false,
                          showPeek,
                          onTogglePeek: togglePeek,
                          disabledActions,
                          readAloudClient,
                          continuousPlay,
                          onToggleContinuousPlay: toggleContinuousPlay,
                          onSlideInteract: cancelContinuousAdvance,
                          threadTitle: threadTitleOf?.(activePage.sessionId),
                          onOpenThread,
                          openFile,
                          openExternalLink,
                          labels,
                          words,
                          t,
                          onAnswer: handleAnswer,
                          dictation,
                          onStartDictation: startDictation,
                          onStopDictation: handleStopDictation,
                          onCancelDictation: cancelDictation,
                          onDrop: handleDrop,
                          dismissal: dismissal === null ? void 0 : { kind: dismissal.kind, phase: dismissal.phase, letter: dismissal.letter }
                        }
                      )
                    }
                  ),
                  !isDismissEntering && neighborPage !== void 0 && /* @__PURE__ */ (0, import_jsx_runtime20.jsx)(
                    "div",
                    {
                      className: neighborDelta < 0 ? `${on_the_go_default.swipeSlide} ${on_the_go_default.swipeSlidePreview} ${on_the_go_default.swipeSlidePrev}` : `${on_the_go_default.swipeSlide} ${on_the_go_default.swipeSlidePreview} ${on_the_go_default.swipeSlideNext}`,
                      "data-otg-slide": neighborDelta < 0 ? "prev" : "next",
                      "aria-hidden": "true",
                      children: /* @__PURE__ */ (0, import_jsx_runtime20.jsx)(
                        OnTheGoSlide,
                        {
                          page: neighborPage,
                          preview: true,
                          showPeek: false,
                          onTogglePeek: togglePeek,
                          disabledActions: archived,
                          readAloudClient,
                          continuousPlay,
                          onToggleContinuousPlay: toggleContinuousPlay,
                          onSlideInteract: cancelContinuousAdvance,
                          threadTitle: threadTitleOf?.(neighborPage.sessionId),
                          onOpenThread,
                          openFile,
                          openExternalLink,
                          labels,
                          words,
                          t,
                          onAnswer: handleAnswer,
                          dictation: null,
                          onStartDictation: startDictation,
                          onStopDictation: handleStopDictation,
                          onCancelDictation: cancelDictation,
                          onDrop: handleDrop
                        }
                      )
                    }
                  )
                ]
              }
            )
          }
        ),
        pages.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime20.jsxs)("div", { className: on_the_go_default.pagerIndicator, "aria-label": t("view.onTheGo"), children: [
          pages.length > 1 && pages.length <= 9 && /* @__PURE__ */ (0, import_jsx_runtime20.jsx)("span", { className: on_the_go_default.pagerDots, "aria-hidden": "true", children: pages.map((item, idx) => /* @__PURE__ */ (0, import_jsx_runtime20.jsx)("span", { className: idx === clamped ? `${on_the_go_default.pagerDot} ${on_the_go_default.pagerDotActive}` : on_the_go_default.pagerDot }, item.key)) }),
          /* @__PURE__ */ (0, import_jsx_runtime20.jsx)("span", { className: on_the_go_default.pagerCount, children: t("otg.pageOf", { current: clamped + 1, total: pages.length }) })
        ] })
      ]
    }
  );
}

// src/client/on-the-go/OnTheGoView.tsx
var import_jsx_runtime21 = require("react/jsx-runtime");
function OnTheGoView(props) {
  const { t, sessionId: sessionId2, requests } = props;
  const bodies = props.useBodies((state) => state);
  const archived = props.useWorkspaces((state) => state.archivedSessionIds.includes(sessionId2));
  const unseenQa = props.useCatalog((state) => (state.itemsBySession.get(sessionId2) ?? []).some((item) => item.unseenAnswer === true));
  const pages = (0, import_react18.useMemo)(
    () => bodies.view === void 0 ? [] : threadOnTheGoPages(bodies.view.items, bodies.view.thread?.letters),
    [bodies.view]
  );
  (0, import_react18.useEffect)(() => {
    if (unseenQa) void requests.markSeen(sessionId2);
  }, [requests, sessionId2, unseenQa]);
  return /* @__PURE__ */ (0, import_jsx_runtime21.jsx)(ReadAloudProvider, { support: requests.readAloud, t, children: /* @__PURE__ */ (0, import_jsx_runtime21.jsx)("section", { className: on_the_go_default.otgRoot, "aria-label": t("view.onTheGo"), "data-on-the-go-view": "", "data-conversation-composer-overlay": "", children: bodies.status === "loading" && bodies.view === void 0 ? /* @__PURE__ */ (0, import_jsx_runtime21.jsx)("div", { className: on_the_go_default.emptyState, role: "status", "aria-label": t("otg.loading"), children: /* @__PURE__ */ (0, import_jsx_runtime21.jsx)(import_client9.StateDot, { state: "ongoing" }) }) : /* @__PURE__ */ (0, import_jsx_runtime21.jsx)(
    OnTheGoDeck,
    {
      pages,
      from: "view",
      requests,
      t,
      emptyMessage: t("otg.empty"),
      archived,
      openFile: props.openFile === void 0 ? void 0 : (_id, p, o) => {
        props.openFile(p, o);
      },
      openExternalLink: props.openExternalLink,
      startRecorder: props.startRecorder,
      playCue: props.playCue
    },
    sessionId2
  ) }) });
}

// src/client/on-the-go/mount.ts
var mountOnTheGoArea = (ctx, deps) => {
  const t = ctx.locale.bind("decisions");
  const openFile = createOpenFile(ctx);
  ctx.slots.inject("conversation.view", () => ctx.slots.register({
    name: "conversation.view",
    id: "on-the-go",
    order: VIEW_ORDER["on-the-go"],
    locale: "decisions",
    label: () => t("view.onTheGo"),
    inject: (sessionId2) => ({
      hooks: {
        catalog: deps.catalog.state,
        bodies: deps.bodies.of(sessionId2)
      },
      openFile: openFile(sessionId2),
      openExternalLink: (url) => {
        window.open(url, "_blank", "noopener,noreferrer");
      },
      requests: deps.actions
    })
  }, OnTheGoView));
  const voiceInjected = {
    transcribe: deps.actions.transcribe,
    onStartDictation: () => {
      deps.actions.readAloud?.pauseAll?.();
    }
  };
  ctx.slots.inject("conversation.input.activity", () => ctx.slots.register({
    name: "conversation.input.activity",
    priority: 100,
    locale: "decisions",
    inject: () => voiceInjected
  }, ComposerVoiceInput));
};

// src/client/page/DecisionsPage.tsx
var import_react24 = require("react");
var import_client12 = require("@deepseek-ai/dsh-client-ui-primitives/client");

// src/client/page/DecisionRows.tsx
var import_react19 = require("react");
var import_client10 = require("@deepseek-ai/dsh-client-ui-primitives/client");

// src/client/page/page.module.css
var page_default = {
  page: "page_page",
  pageHeader: "page_pageHeader",
  pageHeaderInner: "page_pageHeaderInner",
  pageScroll: "page_pageScroll",
  pageContent: "page_pageContent",
  pageHeading: "page_pageHeading",
  summaryRow: "page_summaryRow",
  pageControls: "page_pageControls",
  qaSummary: "page_qaSummary",
  archivedItemControls: "page_archivedItemControls",
  filters: "page_filters",
  filter: "page_filter",
  filterActive: "page_filterActive",
  threadGroup: "page_threadGroup",
  threadTitle: "page_threadTitle",
  sectionTitle: "page_sectionTitle",
  summaryHeading: "page_summaryHeading",
  summaryToggle: "page_summaryToggle",
  summaryToggleBody: "page_summaryToggleBody",
  itemLabel: "page_itemLabel",
  itemTitle: "page_itemTitle",
  openThread: "page_openThread",
  button: "page_button",
  summaryMeta: "page_summaryMeta",
  expanded: "page_expanded",
  settled: "page_settled",
  archiveSection: "page_archiveSection",
  notice: "page_notice",
  archivedNotice: "page_archivedNotice",
  loadingNote: "page_loadingNote",
  qaLoading: "page_qaLoading",
  empty: "page_empty",
  loading: "page_loading",
  includeReports: "page_includeReports",
  reportPanel: "page_reportPanel",
  searchField: "page_searchField",
  qaFamily: "page_qaFamily",
  navCount: "page_navCount",
  visuallyHidden: "page_visuallyHidden"
};

// src/client/page/shared.ts
var EMPTY_THREAD_BODIES = { status: "loading", view: void 0 };
function pageMarkdownLabels(t) {
  return itemMarkdownLabels({
    copy: t("decisions.markdown.copy"),
    copied: t("decisions.markdown.copied"),
    code: t("decisions.markdown.code"),
    wrap: t("decisions.markdown.wrap"),
    unwrap: t("decisions.markdown.unwrap"),
    footnotes: t("decisions.markdown.footnotes")
  });
}

// src/client/page/collapse-motion.ts
var STIFFNESS = 380;
var DAMPING = 0.8;
var OMEGA = Math.sqrt(STIFFNESS);
var DAMPED = OMEGA * Math.sqrt(1 - DAMPING * DAMPING);
var EFFECTS_OMEGA = Math.sqrt(1600);
var EFFECTS_DURATION_MS = 220;
var STEPS = 30;
var MAX_LIST_LIFT_PX = 340;
var MIN_LIST_LIFT_PX = 120;
var MID_FLIGHT_SCALE = 0.1;
var COLLAPSE_DURATION_MS = 500;
function m3SpatialSpring(seconds) {
  const decay = Math.exp(-DAMPING * OMEGA * seconds);
  return 1 - decay * (Math.cos(DAMPED * seconds) + DAMPING * OMEGA / DAMPED * Math.sin(DAMPED * seconds));
}
function m3EffectsSpring(seconds) {
  const x = EFFECTS_OMEGA * seconds;
  return 1 - (1 + x) * Math.exp(-x);
}
var travel = Array.from({ length: STEPS + 1 }, (_, i) => i === STEPS ? 0 : 1 - m3SpatialSpring(i / STEPS * COLLAPSE_DURATION_MS / 1e3));
var effects = Array.from({ length: STEPS + 1 }, (_, i) => {
  const seconds = i / STEPS * EFFECTS_DURATION_MS / 1e3;
  return { progress: i === STEPS ? 1 : m3EffectsSpring(seconds), position: m3SpatialSpring(seconds) };
});
function snapshot(element) {
  if (element === null) return null;
  const style = getComputedStyle(element);
  return {
    rect: element.getBoundingClientRect(),
    fontFamily: style.fontFamily,
    fontSize: style.fontSize,
    fontWeight: style.fontWeight,
    fontStyle: style.fontStyle,
    letterSpacing: style.letterSpacing,
    color: style.color
  };
}
function captureCollapseOrigin(row, article, scroller, alignTop, trigger) {
  if (typeof row.animate !== "function" || matchMedia("(prefers-reduced-motion: reduce)").matches) return void 0;
  const label = alignTop ? "[data-options-label]" : "[data-page-label]";
  const answer2 = trigger.kind === "option" ? `[data-option="${trigger.letter}"] [data-option-char]` : '[data-box="answer"] textarea';
  const ghost = row.cloneNode(true);
  ghost.removeAttribute("data-page-item");
  for (const identified of ghost.querySelectorAll("[id]")) identified.removeAttribute("id");
  for (const item of ghost.querySelectorAll("[data-item-id], [data-decision]")) {
    item.removeAttribute("data-item-id");
    item.removeAttribute("data-decision");
  }
  for (const source of ghost.querySelectorAll(`${label}, ${answer2}`)) source.style.visibility = "hidden";
  return {
    scroller,
    rowRect: row.getBoundingClientRect(),
    ghost,
    label: snapshot(row.querySelector(label)),
    answer: snapshot(article.querySelector(answer2))
  };
}
function followingElements(row, bottomLimit) {
  const result2 = [];
  const collectSiblings = (start) => {
    for (let next = start; next !== null; next = next.nextElementSibling) {
      if (!(next instanceof HTMLElement)) continue;
      if (next.getBoundingClientRect().top > bottomLimit) break;
      result2.push(next);
    }
  };
  collectSiblings(row.nextElementSibling);
  collectSiblings(row.parentElement?.nextElementSibling ?? null);
  return result2;
}
function offset2(source, part) {
  if (source === null) return { x: 0, y: 0 };
  const target = part.getBoundingClientRect();
  return { x: source.rect.left - target.left, y: source.rect.top - target.top };
}
function move(element, { x, y }) {
  const ratio = window.devicePixelRatio;
  const frames = travel.map((remaining) => ({
    left: `${Math.round(x * remaining * ratio) / ratio}px`,
    top: `${Math.round(y * remaining * ratio) / ratio}px`
  }));
  return element.animate(frames, COLLAPSE_DURATION_MS);
}
function morph(part, source, delta, overlay, view) {
  if (source === null) return [];
  const { fontSize, color } = getComputedStyle(part);
  const end = Number.parseFloat(fontSize) || 14;
  const start = Number.parseFloat(source.fontSize) || end;
  const sizes = effects.map(({ progress }) => {
    const size = start + (end - start) * progress;
    return `${size * (1 + 4 * MID_FLIGHT_SCALE * progress * (1 - progress))}px`;
  });
  const outgoing = overlay.ownerDocument.createElement("span");
  outgoing.textContent = part.textContent;
  const { rect, ...style } = source;
  Object.assign(outgoing.style, style, { lineHeight: `${rect.height}px` });
  overlay.append(outgoing);
  const from2 = outgoing.animate(effects.map(({ progress, position }, i) => ({
    left: `${rect.left - view.left - delta.x * position}px`,
    top: `${rect.top - view.top - delta.y * position}px`,
    fontSize: sizes[i],
    opacity: 1 - progress
  })), { duration: EFFECTS_DURATION_MS, fill: "forwards" });
  const to = part.animate(effects.map(({ progress }, i) => ({
    fontSize: sizes[i],
    color: `color-mix(in srgb, ${color} ${progress * 100}%, transparent)`
  })), EFFECTS_DURATION_MS);
  return [from2, to];
}
function playCollapseMotion(row, origin3, alignTop, onAnimating) {
  const marker = row.querySelector('[data-marker="answered"]');
  const label = marker?.querySelector('[data-marker-part="label"]');
  const answer2 = marker?.querySelector('[data-marker-part="answer"]');
  const separator = marker?.querySelector('[data-marker-part="separator"]');
  const undo = marker?.querySelector("svg");
  if (!marker || !label || !answer2 || !separator || !undo) return void 0;
  const { scroller, ghost, rowRect } = origin3;
  const view = scroller.getBoundingClientRect();
  const startLabel = offset2(origin3.label, label);
  const startAnswer = offset2(origin3.answer, answer2);
  const mid = { x: (startLabel.x + startAnswer.x) / 2, y: (startLabel.y + startAnswer.y) / 2 };
  const ink = getComputedStyle(marker).color;
  const following = alignTop ? followingElements(row, view.bottom + MAX_LIST_LIFT_PX) : [];
  const overlay = scroller.ownerDocument.createElement("div");
  overlay.setAttribute("data-collapse-overlay", alignTop ? "scroll" : "local");
  overlay.setAttribute("aria-hidden", "true");
  overlay.inert = true;
  overlay.style.top = `${scroller.scrollTop}px`;
  ghost.style.left = `${rowRect.left - view.left}px`;
  ghost.style.top = `${rowRect.top - view.top}px`;
  ghost.style.width = `${rowRect.width}px`;
  overlay.append(ghost);
  scroller.append(overlay);
  const exit = overlay.animate([{ opacity: 1 }, { opacity: 0 }], {
    delay: 110,
    duration: 180,
    easing: "ease-in-out",
    fill: "forwards"
  });
  exit.onfinish = () => {
    overlay.remove();
  };
  const primary = move(label, startLabel);
  const animations = [
    primary,
    move(answer2, startAnswer),
    move(separator, mid),
    move(undo, { x: startLabel.x - 6, y: startLabel.y }),
    ...morph(label, origin3.label, startLabel, overlay, view),
    ...morph(answer2, origin3.answer, startAnswer, overlay, view),
    separator.animate({ color: ["transparent", ink] }, { delay: 136, duration: 204, easing: "ease-in-out", fill: "backwards" }),
    undo.animate({ color: ["transparent", ink] }, { delay: 109, duration: 231, easing: "ease-in-out", fill: "backwards" }),
    exit,
    ghost.animate(
      [{ opacity: 1, top: ghost.style.top }, { opacity: 0, top: `${rowRect.top - view.top - 28}px` }],
      { duration: 140, easing: "cubic-bezier(0.3, 0, 1, 1)", fill: "forwards" }
    )
  ];
  const lift = Math.min(MAX_LIST_LIFT_PX, Math.max(MIN_LIST_LIFT_PX, startAnswer.y));
  for (const element of following) animations.push(move(element, { x: 0, y: lift }));
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    for (const animation of animations) animation.cancel();
    overlay.remove();
    onAnimating(false);
  };
  primary.onfinish = finish;
  onAnimating(true);
  return finish;
}

// src/client/page/DecisionRows.tsx
var import_jsx_runtime22 = require("react/jsx-runtime");
function verticalScroller(row) {
  let scroller = row.parentElement;
  while (scroller !== null) {
    const overflow = getComputedStyle(scroller).overflowY;
    if (overflow === "auto" || overflow === "scroll") return scroller;
    scroller = scroller.parentElement;
  }
  return null;
}
function rowTopMargin(row) {
  return Number.parseFloat(getComputedStyle(row).scrollMarginTop) || 0;
}
function revealRow(row, alignTop = false) {
  const scroller = verticalScroller(row);
  if (scroller === null) return;
  const view = scroller.getBoundingClientRect();
  const box = row.getBoundingClientRect();
  const top = view.top + rowTopMargin(row);
  if (alignTop || box.top < top || box.bottom > view.bottom) scroller.scrollTop += box.top - top;
}
function threadBodies(state) {
  return state ?? EMPTY_THREAD_BODIES;
}
function decisionBody(state, summary) {
  return state.view?.items.find((item) => item.id === summary.id && item.kind === "decision");
}
function ExpandedDecision(props) {
  const { summary, archived = false } = props;
  const bodies = props.bodies(summary.sessionId, threadBodies);
  const threadRunning = props.statuses((state) => state.get(summary.sessionId)?.running === true);
  const [ui, setUi] = (0, import_react19.useState)(IDLE_ITEM);
  const [lastState, setLastState] = (0, import_react19.useState)(summary.state);
  if (lastState !== summary.state) {
    setLastState(summary.state);
    if (summary.state === "open") setUi(IDLE_ITEM);
  }
  const labels = (0, import_react19.useMemo)(() => pageMarkdownLabels(props.t), [props.t]);
  const words = (0, import_react19.useMemo)(() => decisionWords(props.t), [props.t]);
  const fetched = decisionBody(bodies, summary);
  const record = fetched === void 0 ? void 0 : latestRecord(fetched, ui.record);
  const retry = /* @__PURE__ */ (0, import_jsx_runtime22.jsx)("button", { type: "button", className: page_default.button, onClick: () => {
    props.refresh(summary.sessionId);
  }, children: props.t("page.retry") });
  let content;
  if (bodies.view === void 0) {
    content = bodies.status === "error" ? /* @__PURE__ */ (0, import_jsx_runtime22.jsxs)("div", { className: page_default.notice, role: "alert", children: [
      props.t("page.loadError"),
      " ",
      retry
    ] }) : /* @__PURE__ */ (0, import_jsx_runtime22.jsx)("div", { className: page_default.loading, role: "status", "aria-label": props.t("page.loading"), children: /* @__PURE__ */ (0, import_jsx_runtime22.jsx)(import_client10.StateDot, { state: "ongoing" }) });
  } else if (record === void 0) {
    content = /* @__PURE__ */ (0, import_jsx_runtime22.jsxs)("div", { className: page_default.notice, role: "alert", children: [
      props.t("page.itemUnavailable"),
      " ",
      retry
    ] });
  } else if (archived) {
    const written = decisionMarkdown(record, summary.label, words);
    const answered = answeredEntries(record.followUps);
    content = /* @__PURE__ */ (0, import_jsx_runtime22.jsxs)(import_jsx_runtime22.Fragment, { children: [
      /* @__PURE__ */ (0, import_jsx_runtime22.jsx)("div", { className: page_default.archivedNotice, children: props.t("page.archivedAnswer") }),
      /* @__PURE__ */ (0, import_jsx_runtime22.jsx)("div", { className: page_default.archivedItemControls, children: /* @__PURE__ */ (0, import_jsx_runtime22.jsx)(ReadAloudButton, { sessionId: record.sessionId, itemId: record.id, label: summary.label }) }),
      withImages(record.followUps) ? /* @__PURE__ */ (0, import_jsx_runtime22.jsxs)(import_jsx_runtime22.Fragment, { children: [
        /* @__PURE__ */ (0, import_jsx_runtime22.jsx)(ItemMarkdown, { labels, headed: true, text: joined([
          written.heading,
          written.comment,
          written.context,
          written.options,
          written.drafts,
          written.followUpsLabel
        ]) }),
        written.followUps.map((entry) => {
          const source = record.followUps.find((candidate) => candidate.index === entry.index);
          return /* @__PURE__ */ (0, import_jsx_runtime22.jsx)(
            EntryText,
            {
              question: entry.question,
              sessionId: record.sessionId,
              labels,
              images: source.images,
              answerImages: source.answerImages,
              answer: answered.has(entry.index) ? entry.answer : void 0
            },
            entry.index
          );
        }),
        /* @__PURE__ */ (0, import_jsx_runtime22.jsx)(ItemMarkdown, { labels, text: written.recommendation })
      ] }) : /* @__PURE__ */ (0, import_jsx_runtime22.jsx)(ItemMarkdown, { labels, headed: true, text: joined([
        written.heading,
        written.comment,
        written.context,
        written.options,
        written.drafts,
        written.followUps.length === 0 ? void 0 : written.followUpsLabel,
        ...written.followUps.flatMap((entry) => [entry.question, answered.has(entry.index) ? entry.answer : void 0]),
        written.recommendation
      ]) }),
      /* @__PURE__ */ (0, import_jsx_runtime22.jsx)(ArchivedFollowUps, { item: record, label: summary.label, t: props.t, labels })
    ] });
  } else {
    content = /* @__PURE__ */ (0, import_jsx_runtime22.jsx)(
      DecisionItem,
      {
        item: record,
        label: summary.label,
        t: props.t,
        labels,
        from: "page",
        ui,
        onUi: (patch) => {
          setUi((current) => ({ ...current, ...patch }));
        },
        requests: props.requests,
        onEmptyArchive: props.focusArchive,
        onRemoved: props.onRemoved,
        collapseReveal: props.collapseReveal,
        threadRunning
      }
    );
  }
  const openFile = props.openFile === void 0 ? void 0 : (path, options) => {
    props.openFile?.(summary.sessionId, path, options);
  };
  return /* @__PURE__ */ (0, import_jsx_runtime22.jsx)(ItemMarkdownScope, { openFile, openExternalLink: props.openExternalLink, children: /* @__PURE__ */ (0, import_jsx_runtime22.jsxs)("div", { className: page_default.expanded, children: [
    /* @__PURE__ */ (0, import_jsx_runtime22.jsx)(ItemDocument, { children: content }),
    bodies.status === "error" && bodies.view !== void 0 && retry
  ] }) });
}
function AnsweredDecisionRow(props) {
  const { summary } = props;
  const record = props.bodies(summary.sessionId, (state) => decisionBody(threadBodies(state), summary));
  if (record !== void 0 && markerOf(record).kind === "settled") return null;
  return /* @__PURE__ */ (0, import_jsx_runtime22.jsx)("article", { className: `${page_default.summaryRow} ${page_default.settled}`, "data-page-item": summary.id, children: /* @__PURE__ */ (0, import_jsx_runtime22.jsx)(ExpandedDecision, { ...props }) });
}
function DecisionSummaryRow(props) {
  const { summary } = props;
  const [expanded, setExpanded] = (0, import_react19.useState)(false);
  const [archivePending, setArchivePending] = (0, import_react19.useState)(false);
  const [archiveError, setArchiveError] = (0, import_react19.useState)(null);
  const [removed, setRemoved] = (0, import_react19.useState)(false);
  const [locallyAnswered, setLocallyAnswered] = (0, import_react19.useState)(false);
  const [carriedOut, setCarriedOut] = (0, import_react19.useState)(false);
  const [animating, setAnimating] = (0, import_react19.useState)(false);
  const age = openAge(summary.raisedAt, Date.now());
  const settled = props.archived !== true && summary.state !== "open";
  const pendingReveal = (0, import_react19.useRef)(null);
  const cancelMotion = (0, import_react19.useRef)(void 0);
  (0, import_react19.useEffect)(() => () => {
    pendingReveal.current?.stopScroll?.();
    cancelMotion.current?.();
  }, []);
  const runReveal = (row, pending) => {
    pending.stopScroll?.();
    pendingReveal.current = null;
    cancelMotion.current?.();
    revealRow(row, pending.alignTop);
    if (pending.motion === void 0 || pending.scrolled) return;
    cancelMotion.current = playCollapseMotion(row, pending.motion, pending.alignTop, (active) => {
      if (!active) cancelMotion.current = void 0;
      setAnimating(active);
    });
  };
  (0, import_react19.useLayoutEffect)(() => {
    const pending = pendingReveal.current;
    if (locallyAnswered && pending?.row !== void 0) runReveal(pending.row, pending);
  }, [locallyAnswered]);
  const collapseReveal = (0, import_react19.useMemo)(() => ({
    start: (element, trigger) => {
      pendingReveal.current?.stopScroll?.();
      const row = element.closest("[data-page-item]");
      const scroller = verticalScroller(row);
      const alignTop = scroller !== null && row.getBoundingClientRect().top < scroller.getBoundingClientRect().top + rowTopMargin(row);
      const motion = scroller === null ? void 0 : captureCollapseOrigin(row, element, scroller, alignTop, trigger);
      const pending = {
        alignTop,
        motion,
        scrolled: false,
        stopScroll: void 0
      };
      if (motion !== void 0) {
        const onScroll = () => {
          pending.scrolled = true;
        };
        motion.scroller.addEventListener("scroll", onScroll, { passive: true, once: true });
        pending.stopScroll = () => {
          motion.scroller.removeEventListener("scroll", onScroll);
        };
      }
      pendingReveal.current = pending;
    },
    cancel: () => {
      pendingReveal.current?.stopScroll?.();
      pendingReveal.current = null;
    },
    shown: (element) => {
      setCarriedOut(false);
      setLocallyAnswered(true);
      const pending = pendingReveal.current;
      if (pending === null) return;
      pending.row = element.closest("[data-page-item]");
    },
    reopened: () => {
      cancelMotion.current?.();
      setCarriedOut(false);
      setLocallyAnswered(false);
    },
    settled: () => {
      cancelMotion.current?.();
      setCarriedOut(true);
    }
  }), []);
  if (removed || carriedOut) return null;
  if (settled && !expanded) return /* @__PURE__ */ (0, import_jsx_runtime22.jsx)(AnsweredDecisionRow, { ...props });
  const archive = async () => {
    setArchiveError(null);
    setArchivePending(true);
    try {
      const result2 = await props.requests.archive({ itemId: summary.id });
      if (!result2.ok) {
        setArchiveError(result2.error.code);
        return false;
      }
    } catch (error) {
      setArchiveError(archiveFailureCode(error));
      return false;
    } finally {
      setArchivePending(false);
    }
    props.requests.readAloud?.stopItem(summary.sessionId, summary.id);
    setRemoved(true);
    return true;
  };
  return /* @__PURE__ */ (0, import_jsx_runtime22.jsxs)(
    "article",
    {
      className: locallyAnswered ? `${page_default.summaryRow} ${page_default.settled}` : page_default.summaryRow,
      "data-page-item": summary.id,
      "data-collapse-animating": animating ? "" : void 0,
      children: [
        !locallyAnswered && /* @__PURE__ */ (0, import_jsx_runtime22.jsxs)("div", { className: page_default.summaryHeading, children: [
          /* @__PURE__ */ (0, import_jsx_runtime22.jsx)("button", { type: "button", className: page_default.summaryToggle, "aria-label": `${summary.label}. ${summary.title}`, "aria-expanded": expanded, onClick: () => {
            setExpanded(!expanded);
          }, children: /* @__PURE__ */ (0, import_jsx_runtime22.jsxs)("span", { className: page_default.summaryToggleBody, children: [
            /* @__PURE__ */ (0, import_jsx_runtime22.jsx)("span", { className: page_default.itemLabel, "data-page-label": "", children: summary.label }),
            !expanded && /* @__PURE__ */ (0, import_jsx_runtime22.jsx)("span", { className: page_default.itemTitle, children: summary.title })
          ] }) }),
          /* @__PURE__ */ (0, import_jsx_runtime22.jsx)("button", { type: "button", className: page_default.openThread, onClick: () => {
            props.openItem(summary.sessionId);
          }, children: props.t("page.openThread") }),
          !expanded && props.archived !== true && props.requests.archiveSupported && /* @__PURE__ */ (0, import_jsx_runtime22.jsx)(
            ArchiveButton,
            {
              itemId: summary.id,
              label: summary.label,
              t: props.t,
              pending: archivePending,
              onArchive: archive,
              onEmpty: props.focusArchive
            }
          )
        ] }),
        !locallyAnswered && /* @__PURE__ */ (0, import_jsx_runtime22.jsxs)("div", { className: page_default.summaryMeta, children: [
          /* @__PURE__ */ (0, import_jsx_runtime22.jsx)("span", { children: summary.importedAt === void 0 ? props.t(`page.age.${age.unit}`, { count: age.count }) : props.t("page.imported", { date: formatTime(summary.importedAt) }) }),
          /* @__PURE__ */ (0, import_jsx_runtime22.jsx)("span", { children: props.t(`page.move.${summary.move}`) })
        ] }),
        archiveError !== null && /* @__PURE__ */ (0, import_jsx_runtime22.jsx)("div", { className: page_default.notice, role: "alert", children: archiveFailureMessage(props.t, archiveError, summary.label, "archive") }),
        expanded && /* @__PURE__ */ (0, import_jsx_runtime22.jsx)(ExpandedDecision, { ...props, collapseReveal, onRemoved: () => {
          setRemoved(true);
        } })
      ]
    }
  );
}
function depthStyle2(depth) {
  return { "--page-depth": depth };
}

// src/client/page/GlobalOnTheGo.tsx
var import_react20 = require("react");
var import_client11 = require("@deepseek-ai/dsh-client-ui-primitives/client");
var import_jsx_runtime23 = require("react/jsx-runtime");
function BodyCollector({ sessionId: sessionId2, face: face2, onBody }) {
  const bodies = face2.bodies(sessionId2, (state) => state ?? EMPTY_THREAD_BODIES);
  (0, import_react20.useEffect)(() => {
    onBody(sessionId2, bodies.view);
  }, [sessionId2, bodies.view, onBody]);
  return null;
}
var GLOBAL_OTG_MODE_STORAGE_KEY = "dsh.decisions.otg.mode.v1";
function readGlobalOtgMode() {
  try {
    const stored = sessionStorage.getItem(GLOBAL_OTG_MODE_STORAGE_KEY);
    return stored === "qa" || stored === "agents" ? stored : "decisions";
  } catch {
    return "decisions";
  }
}
function writeGlobalOtgMode(next) {
  try {
    sessionStorage.setItem(GLOBAL_OTG_MODE_STORAGE_KEY, next);
  } catch {
  }
}
function GlobalOnTheGo({
  decisionSessionIds,
  qaSessionIds: qaSessionIds2,
  agentSessions,
  decisionCount,
  qaCount,
  titleOf: titleOf2,
  face: face2
}) {
  const { t } = face2;
  const [mode, setMode] = (0, import_react20.useState)(readGlobalOtgMode);
  const [views, setViews] = (0, import_react20.useState)(() => /* @__PURE__ */ new Map());
  const [agentSnapshots, setAgentSnapshots] = (0, import_react20.useState)(() => /* @__PURE__ */ new Map());
  const [agentsLoaded, setAgentsLoaded] = (0, import_react20.useState)(false);
  const statuses = face2.statuses((state) => state);
  const selectMode = (next) => {
    setMode(next);
    writeGlobalOtgMode(next);
  };
  const activeSessionIds = mode === "decisions" ? decisionSessionIds : mode === "qa" ? qaSessionIds2 : [];
  const agentRefreshKey = (0, import_react20.useMemo)(
    () => agentSessions.map((row) => `${row.sessionId}:${statuses.get(row.sessionId)?.running === true ? "1" : "0"}:${row.updatedAt}`).join("|"),
    [agentSessions, statuses]
  );
  (0, import_react20.useEffect)(() => {
    if (mode !== "agents") return;
    const sessionIds = agentSessions.map((row) => row.sessionId);
    if (sessionIds.length === 0 || face2.requests.agents === void 0) {
      setAgentsLoaded(true);
      return;
    }
    let cancelled = false;
    void face2.requests.agents({ sessionIds }).then((result2) => {
      if (cancelled) return;
      if (result2.ok) {
        setAgentSnapshots(new Map(result2.value.threads.map((thread) => [thread.sessionId, thread])));
      }
      setAgentsLoaded(true);
    });
    return () => {
      cancelled = true;
    };
  }, [mode, agentRefreshKey, agentSessions, face2.requests]);
  const recordBody = (0, import_react20.useMemo)(() => (sessionId2, view) => {
    if (view === void 0) return;
    setViews((current) => {
      if (current.get(sessionId2) === view) return current;
      const next = new Map(current);
      next.set(sessionId2, view);
      return next;
    });
  }, []);
  const pages = (0, import_react20.useMemo)(() => {
    if (mode === "agents") {
      return agentOnTheGoPages(agentSessions, agentSnapshots, statuses, {
        running: t("otg.agentRunning"),
        stopped: t("otg.agentStopped"),
        noQuestion: t("otg.agentNoQuestion")
      });
    }
    const result2 = [];
    for (const sessionId2 of activeSessionIds) {
      const view = views.get(sessionId2);
      if (view === void 0) continue;
      result2.push(...threadOnTheGoPages(view.items, view.thread?.letters, mode));
    }
    return result2;
  }, [activeSessionIds, views, mode, agentSessions, agentSnapshots, statuses, t]);
  const waitingForFirst = mode === "agents" ? agentSessions.length > 0 && !agentsLoaded : activeSessionIds.length > 0 && pages.length === 0 && activeSessionIds.some((id) => !views.has(id));
  const emptyMessage = mode === "decisions" ? t("otg.emptyDecisions") : mode === "qa" ? t("otg.emptyQa") : t("otg.emptyAgents");
  return /* @__PURE__ */ (0, import_jsx_runtime23.jsxs)("div", { id: "decisions-page-on-the-go-panel", role: "tabpanel", "aria-labelledby": "decisions-page-on-the-go", className: on_the_go_default.globalWrap, "data-global-on-the-go": "", children: [
    activeSessionIds.map((id) => /* @__PURE__ */ (0, import_jsx_runtime23.jsx)(BodyCollector, { sessionId: id, face: face2, onBody: recordBody }, id)),
    /* @__PURE__ */ (0, import_jsx_runtime23.jsxs)("div", { className: on_the_go_default.modeBar, role: "group", "aria-label": t("otg.globalModeLabel"), children: [
      /* @__PURE__ */ (0, import_jsx_runtime23.jsxs)(
        "button",
        {
          type: "button",
          className: mode === "decisions" ? `${on_the_go_default.modeBtn} ${on_the_go_default.modeBtnActive}` : on_the_go_default.modeBtn,
          "aria-pressed": mode === "decisions",
          "data-otg-mode": "decisions",
          onClick: () => {
            selectMode("decisions");
          },
          children: [
            /* @__PURE__ */ (0, import_jsx_runtime23.jsx)("span", { children: t("otg.globalDecisions") }),
            /* @__PURE__ */ (0, import_jsx_runtime23.jsx)("span", { className: on_the_go_default.modeCount, children: decisionCount })
          ]
        }
      ),
      /* @__PURE__ */ (0, import_jsx_runtime23.jsxs)(
        "button",
        {
          type: "button",
          className: mode === "qa" ? `${on_the_go_default.modeBtn} ${on_the_go_default.modeBtnActive}` : on_the_go_default.modeBtn,
          "aria-pressed": mode === "qa",
          "data-otg-mode": "qa",
          onClick: () => {
            selectMode("qa");
          },
          children: [
            /* @__PURE__ */ (0, import_jsx_runtime23.jsx)("span", { children: t("otg.globalQa") }),
            /* @__PURE__ */ (0, import_jsx_runtime23.jsx)("span", { className: on_the_go_default.modeCount, children: qaCount })
          ]
        }
      ),
      /* @__PURE__ */ (0, import_jsx_runtime23.jsxs)(
        "button",
        {
          type: "button",
          className: mode === "agents" ? `${on_the_go_default.modeBtn} ${on_the_go_default.modeBtnActive}` : on_the_go_default.modeBtn,
          "aria-pressed": mode === "agents",
          "data-otg-mode": "agents",
          onClick: () => {
            selectMode("agents");
          },
          children: [
            /* @__PURE__ */ (0, import_jsx_runtime23.jsx)("span", { children: t("otg.globalAgents") }),
            /* @__PURE__ */ (0, import_jsx_runtime23.jsx)("span", { className: on_the_go_default.modeCount, children: agentSessions.length })
          ]
        }
      )
    ] }),
    waitingForFirst ? /* @__PURE__ */ (0, import_jsx_runtime23.jsx)("div", { className: on_the_go_default.emptyState, role: "status", "aria-label": t("otg.loading"), children: /* @__PURE__ */ (0, import_jsx_runtime23.jsx)(import_client11.StateDot, { state: "ongoing" }) }) : /* @__PURE__ */ (0, import_jsx_runtime23.jsx)(
      OnTheGoDeck,
      {
        pages,
        from: "page",
        requests: face2.requests,
        t,
        emptyMessage,
        threadTitleOf: titleOf2,
        onOpenThread: face2.openItem,
        openFile: face2.openFile,
        openExternalLink: face2.openExternalLink
      },
      mode
    )
  ] });
}

// src/client/page/QaResults.tsx
var import_react23 = require("react");

// src/client/shared/InlineInput.tsx
var import_react21 = require("react");
var import_jsx_runtime24 = require("react/jsx-runtime");
function isComposing(event) {
  return event.nativeEvent.isComposing || Reflect.get(event.nativeEvent, "keyCode") === 229;
}
function InlineInput(props) {
  const [text, setText] = usePersistedDraft(props.draftKey);
  const images3 = useImageInput(`${props.draftKey}.images`, props.sessionId);
  const [pending, setPending] = (0, import_react21.useState)(false);
  const area = (0, import_react21.useRef)(null);
  const dictation = useInlineDictation({ area, value: text, onChange: setText, disabled: pending });
  const blocked = pending || images3.blocking || dictation.blocking || text.trim() === "" && images3.images.length === 0;
  useAutoGrow(area, text);
  const send = () => {
    if (blocked) return;
    setPending(true);
    void props.onSend(text.trim(), images3.images).then(
      () => {
        setText("");
        images3.clear();
      },
      // The caller reports the failure; the text stays for another try.
      () => {
      }
    ).finally(() => {
      setPending(false);
    });
  };
  const onKeyDown = (event) => {
    if (event.key !== "Enter" || event.shiftKey || isComposing(event)) return;
    event.preventDefault();
    send();
  };
  return /* @__PURE__ */ (0, import_jsx_runtime24.jsxs)("div", { className: InlineInput_default.box, "data-box": props.box, "data-sending": pending ? "true" : void 0, ...images3.boxProps, children: [
    images3.strip,
    /* @__PURE__ */ (0, import_jsx_runtime24.jsx)(
      "textarea",
      {
        ref: area,
        className: InlineInput_default.area,
        rows: 1,
        value: text,
        placeholder: props.placeholder,
        "aria-label": props.placeholder,
        disabled: pending,
        ...images3.areaProps,
        onChange: (event) => {
          setText(event.target.value);
        },
        onKeyDown
      }
    ),
    images3.button,
    dictation.button,
    /* @__PURE__ */ (0, import_jsx_runtime24.jsx)("button", { type: "button", className: InlineInput_default.send, "aria-label": props.sendLabel, disabled: blocked, onClick: send, children: /* @__PURE__ */ (0, import_jsx_runtime24.jsx)("svg", { viewBox: "0 0 16 16", width: "16", height: "16", "aria-hidden": "true", children: /* @__PURE__ */ (0, import_jsx_runtime24.jsx)("path", { d: "M8 13V3M3.5 7.5 8 3l4.5 4.5", fill: "none", stroke: "currentColor", strokeWidth: "1.5", strokeLinecap: "round", strokeLinejoin: "round" }) }) }),
    dictation.notice
  ] });
}

// src/client/qa/entry-actions.ts
var import_react22 = require("react");
async function sendQaFollowUp(params) {
  const { itemId: itemId2, text, images: images3, from: from2, actions, t, onRecorded, onFailure, clearFailure } = params;
  clearFailure();
  try {
    const result2 = await actions.followUp({
      itemId: itemId2,
      text,
      ...images3.length === 0 ? {} : { images: images3 },
      from: from2,
      clientTimeZone: browserTimeZone()
    });
    if (result2.ok && result2.value.outcome === "recorded") {
      if (result2.value.item?.kind === "qa") onRecorded(result2.value.item);
      return;
    }
    const explained = result2.ok ? void 0 : sendFailureText(result2.error, t);
    onFailure(explained ?? (result2.ok && result2.value.outcome === "archived" ? t("qa.archived") : t("qa.sendFailed")));
  } catch {
    onFailure(t("qa.sendFailed"));
  }
  throw new Error("the follow-up was not recorded");
}
function useQaFollowUpArchive(item, actions, onArchiveError, clearError) {
  const [latest, setLatest] = (0, import_react22.useState)(null);
  const [pendingIndex, setPendingIndex] = (0, import_react22.useState)();
  const current = latest !== null && latest.updatedAt >= item.updatedAt ? latest : item;
  const archiveEntry = async (entryIndex, entryLabel) => {
    clearError();
    setPendingIndex(entryIndex);
    try {
      const answeredAt = entryIndex === 0 ? current.entries[0]?.answeredAt : void 0;
      const result2 = await actions.archiveEntry({ itemId: current.id, entryIndex, ...answeredAt === void 0 ? {} : { answeredAt } });
      if (!result2.ok) {
        onArchiveError(result2.error.code, entryLabel);
        return false;
      }
      setLatest(result2.value);
    } catch (error) {
      onArchiveError(archiveFailureCode(error), entryLabel);
      return false;
    } finally {
      setPendingIndex(void 0);
    }
    return true;
  };
  const restoreEntry = async (entryIndex) => {
    try {
      const result2 = await actions.restore({ itemId: current.id, entryIndex });
      if (!result2.ok) return { ok: false, code: result2.error.code };
      setLatest(result2.value);
      return { ok: true };
    } catch (error) {
      return { ok: false, code: archiveFailureCode(error) };
    }
  };
  return { current, pendingIndex, setLatest, archiveEntry, restoreEntry };
}

// src/client/page/QaResults.tsx
var import_jsx_runtime25 = require("react/jsx-runtime");
var BATCH_SIZE = 20;
function QaFamilyResult({ item, label, face: face2 }) {
  const [expanded, setExpanded] = (0, import_react23.useState)(false);
  const [pending, setPending] = (0, import_react23.useState)(false);
  const [removed, setRemoved] = (0, import_react23.useState)(false);
  const [failure, setFailure] = (0, import_react23.useState)(null);
  const labels = (0, import_react23.useMemo)(() => pageMarkdownLabels(face2.t), [face2.t]);
  const focus = useFollowUpFocus(item.id);
  const threadRunning = face2.statuses((state) => state.get(item.sessionId)?.running === true);
  const followUpArchive = useQaFollowUpArchive(
    item,
    face2.requests,
    (code, entryLabel) => {
      setFailure({ kind: "archive", code, label: entryLabel });
    },
    () => {
      setFailure(null);
    }
  );
  const current = followUpArchive.current;
  if (removed) return null;
  const title = current.entries[0]?.question ?? current.about ?? label;
  const heading = expanded ? label : `${label}. ${title}`;
  const archive = async () => {
    setFailure(null);
    setPending(true);
    try {
      const result2 = await face2.requests.archive({ itemId: current.id });
      if (!result2.ok) {
        setFailure({ kind: "archive", code: result2.error.code, label });
        return false;
      }
    } catch (error) {
      setFailure({ kind: "archive", code: archiveFailureCode(error), label });
      return false;
    } finally {
      setPending(false);
    }
    face2.requests.readAloud?.stopItem(current.sessionId, current.id, current.entries.map((entry) => entry.index));
    setRemoved(true);
    return true;
  };
  const followUp2 = (text, images3) => sendQaFollowUp({
    itemId: current.id,
    text,
    images: images3,
    from: "page",
    actions: face2.requests,
    t: face2.t,
    onRecorded: followUpArchive.setLatest,
    onFailure: (message) => {
      setFailure({ kind: "followUp", text: message });
    },
    clearFailure: () => {
      setFailure(null);
    }
  });
  return /* @__PURE__ */ (0, import_jsx_runtime25.jsxs)("article", { className: page_default.summaryRow, "data-page-item": current.id, children: [
    /* @__PURE__ */ (0, import_jsx_runtime25.jsxs)("div", { className: page_default.summaryHeading, children: [
      /* @__PURE__ */ (0, import_jsx_runtime25.jsx)("button", { type: "button", className: page_default.summaryToggle, "aria-label": heading, "aria-expanded": expanded, onClick: () => {
        setExpanded(!expanded);
      }, children: /* @__PURE__ */ (0, import_jsx_runtime25.jsx)("span", { className: page_default.summaryToggleBody, children: /* @__PURE__ */ (0, import_jsx_runtime25.jsx)("span", { className: page_default.itemLabel, children: heading }) }) }),
      /* @__PURE__ */ (0, import_jsx_runtime25.jsx)("button", { type: "button", className: page_default.openThread, onClick: () => {
        face2.openItem(current.sessionId);
      }, children: face2.t("page.openThread") }),
      !expanded && face2.requests.archiveSupported && /* @__PURE__ */ (0, import_jsx_runtime25.jsx)(ArchiveButton, { itemId: current.id, label, t: face2.t, pending, onArchive: archive, onEmpty: face2.focusArchive })
    ] }),
    failure?.kind === "archive" && /* @__PURE__ */ (0, import_jsx_runtime25.jsx)("div", { className: page_default.notice, role: "alert", children: archiveFailureMessage(face2.t, failure.code, failure.label, "archive") }),
    expanded && /* @__PURE__ */ (0, import_jsx_runtime25.jsx)("div", { className: page_default.expanded, children: /* @__PURE__ */ (0, import_jsx_runtime25.jsxs)(ItemDocument, { children: [
      /* @__PURE__ */ (0, import_jsx_runtime25.jsx)(
        QaEntries,
        {
          item: current,
          label,
          t: face2.t,
          labels,
          entryIds: "index",
          threadRunning,
          archive: face2.requests.archiveSupported ? { pending, run: archive, onEmpty: face2.focusArchive } : void 0,
          archiveEntry: face2.requests.archiveSupported ? { pendingIndex: followUpArchive.pendingIndex, run: followUpArchive.archiveEntry, onEmpty: focus.focusArchive } : void 0
        }
      ),
      /* @__PURE__ */ (0, import_jsx_runtime25.jsx)(
        InlineInput,
        {
          box: "follow-up",
          draftKey: `qa.followUp.${current.id}`,
          sessionId: current.sessionId,
          placeholder: face2.t("qa.followUp.placeholder", { label }),
          sendLabel: face2.t("qa.followUp.send", { label }),
          onSend: followUp2
        }
      ),
      failure?.kind === "followUp" && /* @__PURE__ */ (0, import_jsx_runtime25.jsx)("div", { className: page_default.notice, role: "alert", children: failure.text }),
      /* @__PURE__ */ (0, import_jsx_runtime25.jsx)(
        ArchivedFollowUps,
        {
          item: current,
          label,
          t: face2.t,
          labels,
          onRestore: face2.requests.archiveSupported ? followUpArchive.restoreEntry : void 0,
          onRestored: focus.focusRestored
        }
      )
    ] }) })
  ] });
}
function QaThread({ sessionId: sessionId2, title, query, face: face2 }) {
  const bodies = face2.bodies(sessionId2, (state) => state ?? EMPTY_THREAD_BODIES);
  if (bodies.view === void 0) {
    return bodies.status === "error" ? /* @__PURE__ */ (0, import_jsx_runtime25.jsxs)("div", { className: page_default.notice, role: "alert", children: [
      face2.t("page.loadError"),
      " ",
      /* @__PURE__ */ (0, import_jsx_runtime25.jsx)("button", { type: "button", className: page_default.button, onClick: () => {
        face2.refresh(sessionId2);
      }, children: face2.t("page.retry") })
    ] }) : /* @__PURE__ */ (0, import_jsx_runtime25.jsx)("div", { className: page_default.qaLoading, role: "status", children: face2.t("page.qaThreadLoading", { thread: title }) });
  }
  const letter2 = bodies.view.thread?.letters.qa ?? "Q";
  const families = bodies.view.items.filter((item) => item.kind === "qa" && item.state === "live" && qaMatches(item, query)).sort((a, b) => a.number - b.number);
  if (families.length === 0) return null;
  const openFile = face2.openFile === void 0 ? void 0 : (path, options) => {
    face2.openFile?.(sessionId2, path, options);
  };
  return /* @__PURE__ */ (0, import_jsx_runtime25.jsx)(ItemMarkdownScope, { openFile, openExternalLink: face2.openExternalLink, children: /* @__PURE__ */ (0, import_jsx_runtime25.jsxs)("section", { className: page_default.threadGroup, children: [
    /* @__PURE__ */ (0, import_jsx_runtime25.jsx)("h3", { className: page_default.threadTitle, children: title }),
    families.map((item) => /* @__PURE__ */ (0, import_jsx_runtime25.jsx)(QaFamilyResult, { item, label: `${letter2}${item.number}`, face: face2 }, item.id))
  ] }) });
}
function QaResults({ sessionIds, query, titleOf: titleOf2, face: face2 }) {
  const [limit, setLimit] = (0, import_react23.useState)(BATCH_SIZE);
  const shown = sessionIds.slice(0, limit);
  return /* @__PURE__ */ (0, import_jsx_runtime25.jsxs)("div", { children: [
    sessionIds.length === 0 && /* @__PURE__ */ (0, import_jsx_runtime25.jsx)("div", { className: page_default.empty, role: "status", children: face2.t("page.qaEmpty") }),
    shown.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime25.jsx)("div", { className: page_default.loadingNote, role: "status", children: face2.t("page.qaLoadingCount", { count: shown.length }) }),
    shown.map((sessionId2) => /* @__PURE__ */ (0, import_jsx_runtime25.jsx)(QaThread, { sessionId: sessionId2, title: titleOf2(sessionId2), query, face: face2 }, sessionId2)),
    shown.length < sessionIds.length && /* @__PURE__ */ (0, import_jsx_runtime25.jsx)("button", { type: "button", className: page_default.button, onClick: () => {
      setLimit((current) => current + BATCH_SIZE);
    }, children: face2.t("page.qaLoadMore", { count: Math.min(BATCH_SIZE, sessionIds.length - shown.length) }) })
  ] });
}

// src/client/page/QuietThreads.tsx
var import_jsx_runtime26 = require("react/jsx-runtime");
function QuietRow({ row, statuses, onOpen, t }) {
  const running = statuses((state) => state.get(row.sessionId)?.running === true);
  const roleLabel = row.detached ? t("page.quietDetached") : t("page.quietRoot");
  const stateLabel = running ? t("page.quietRunning") : t("page.quietIdle");
  return /* @__PURE__ */ (0, import_jsx_runtime26.jsx)("li", { children: /* @__PURE__ */ (0, import_jsx_runtime26.jsxs)("button", { type: "button", className: on_the_go_default.quietRow, "data-quiet-session": row.sessionId, onClick: () => {
    onOpen(row.sessionId);
  }, children: [
    /* @__PURE__ */ (0, import_jsx_runtime26.jsx)("span", { className: running ? `${on_the_go_default.quietDot} ${on_the_go_default.quietDotRun}` : on_the_go_default.quietDot, "aria-hidden": "true" }),
    /* @__PURE__ */ (0, import_jsx_runtime26.jsxs)("span", { className: on_the_go_default.quietMain, children: [
      /* @__PURE__ */ (0, import_jsx_runtime26.jsxs)("span", { className: on_the_go_default.quietTitle, children: [
        row.detached && /* @__PURE__ */ (0, import_jsx_runtime26.jsx)("span", { className: on_the_go_default.detachedIcon, "aria-label": t("page.quietDetached"), children: /* @__PURE__ */ (0, import_jsx_runtime26.jsx)(DetachedPersonIcon, {}) }),
        /* @__PURE__ */ (0, import_jsx_runtime26.jsx)("span", { className: on_the_go_default.quietTitleText, children: row.title })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime26.jsxs)("span", { className: on_the_go_default.quietMeta, children: [
        roleLabel,
        " \xB7 ",
        stateLabel
      ] })
    ] })
  ] }) });
}
function QuietThreads({ rows, statuses, onOpen, t }) {
  return /* @__PURE__ */ (0, import_jsx_runtime26.jsxs)("div", { id: "decisions-page-quiet-panel", role: "tabpanel", "aria-labelledby": "decisions-page-quiet", "data-quiet-panel": "", children: [
    /* @__PURE__ */ (0, import_jsx_runtime26.jsx)("p", { className: on_the_go_default.quietSummary, children: t("page.quietSummary", { count: rows.length }) }),
    rows.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime26.jsx)("div", { className: on_the_go_default.emptyState, role: "status", children: t("page.quietEmpty") }) : /* @__PURE__ */ (0, import_jsx_runtime26.jsx)("ul", { className: on_the_go_default.quietList, children: rows.map((row) => /* @__PURE__ */ (0, import_jsx_runtime26.jsx)(QuietRow, { row, statuses, onOpen, t }, row.sessionId)) })
  ] });
}

// src/client/page/DecisionsPage.tsx
var import_jsx_runtime27 = require("react/jsx-runtime");
var PAGE_VIEW_STORAGE_KEY = "dsh.decisions.page.view.v1";
var PAGE_VIEWS = /* @__PURE__ */ new Set(["decisions", "qa", "on-the-go", "quiet"]);
function readPageView() {
  try {
    const saved = sessionStorage.getItem(PAGE_VIEW_STORAGE_KEY);
    return saved !== null && PAGE_VIEWS.has(saved) ? saved : "decisions";
  } catch {
    return "decisions";
  }
}
function writePageView(next) {
  try {
    sessionStorage.setItem(PAGE_VIEW_STORAGE_KEY, next);
  } catch {
  }
}
function namedGroups(groups, sessions) {
  return groups.map((group) => ({
    ...group,
    title: pageThreadTitle(sessions, group.sessionId)
  }));
}
function DecisionsPage(props) {
  const { t } = props;
  const archiveFocus = useArchiveFocus();
  const catalog = props.useCatalog((state) => state);
  const sessions = props.useSessions((state) => state);
  const workspaces = props.useWorkspaces((state) => state);
  const [view, setView] = (0, import_react24.useState)(readPageView);
  const [filter, setFilter] = (0, import_react24.useState)("waiting");
  const [qaQuery, setQaQuery] = usePersistedDraft("page.qa.query");
  const scrollRef = (0, import_react24.useRef)(null);
  const selectView = (next) => {
    setView(next);
    writePageView(next);
    scrollRef.current.scrollTop = 0;
  };
  const archived = (0, import_react24.useMemo)(() => new Set(workspaces.archivedSessionIds), [workspaces.archivedSessionIds]);
  const totals = (0, import_react24.useMemo)(() => openTotals(catalog, archived), [catalog, archived]);
  const [seen, setSeen] = (0, import_react24.useState)(
    { waiting: /* @__PURE__ */ new Set(), all: /* @__PURE__ */ new Set(), archived: /* @__PURE__ */ new Set() }
  );
  const groups = (0, import_react24.useMemo)(
    () => decisionGroups(catalog, sessions, workspaces.sessionParents ?? {}, archived, filter, seen[filter]),
    [catalog, sessions, workspaces.sessionParents, archived, filter, seen]
  );
  const allOpenDecisionGroups = (0, import_react24.useMemo)(
    () => decisionGroups(catalog, sessions, workspaces.sessionParents ?? {}, archived, "all"),
    [catalog, sessions, workspaces.sessionParents, archived]
  );
  const allOpenDecisionSessionIds = (0, import_react24.useMemo)(
    () => allOpenDecisionGroups.map((group) => group.sessionId),
    [allOpenDecisionGroups]
  );
  const archiveGroups = (0, import_react24.useMemo)(
    () => namedGroups(archivedGroups(catalog, archived, seen.archived), sessions),
    [catalog, archived, sessions, seen]
  );
  const nowSeen = { ...seen, [filter]: seenWith(seen[filter], groups), archived: seenWith(seen.archived, archiveGroups) };
  if (nowSeen[filter] !== seen[filter] || nowSeen.archived !== seen.archived) setSeen(nowSeen);
  const qaIds = (0, import_react24.useMemo)(() => qaSessionIds(catalog, archived), [catalog, archived]);
  const liveQa = (0, import_react24.useMemo)(() => qaTotals(catalog, archived), [catalog, archived]);
  const agentSessions = (0, import_react24.useMemo)(
    () => eligibleAgentSessions(sessions, workspaces.sessionParents ?? {}, workspaces.detachedSessionIds ?? [], archived),
    [sessions, workspaces.sessionParents, workspaces.detachedSessionIds, archived]
  );
  const quiet = (0, import_react24.useMemo)(
    () => quietThreads(catalog, sessions, workspaces.sessionParents ?? {}, workspaces.detachedSessionIds ?? [], archived),
    [catalog, sessions, workspaces.sessionParents, workspaces.detachedSessionIds, archived]
  );
  const face2 = {
    bodies: props.useBodies,
    statuses: props.useSessionStatus,
    requests: props.requests,
    refresh: props.refresh,
    openItem: props.openItem,
    openFile: props.openFile,
    openExternalLink: props.openExternalLink,
    t,
    focusArchive: archiveFocus.focusArchive
  };
  const hasDecisionArchives = props.useArchive?.("decision", hasArchivedItems) ?? false;
  const hasQaArchives = props.useArchive?.("qa", hasArchivedItems) ?? false;
  const archiveFor = (kind) => {
    const hasArchives = kind === "decision" ? hasDecisionArchives : hasQaArchives;
    if (!hasArchives) return null;
    return /* @__PURE__ */ (0, import_jsx_runtime27.jsx)("div", { className: page_default.summaryRow, children: /* @__PURE__ */ (0, import_jsx_runtime27.jsx)(
      ArchivedItems,
      {
        scope: { kind },
        useArchive: (selector) => props.useArchive(kind, selector),
        open: () => {
          props.openArchive(kind);
        },
        close: () => {
          props.closeArchive(kind);
        },
        more: () => {
          props.moreArchive(kind);
        },
        restore: (itemId2) => props.restoreArchive(kind, itemId2),
        t,
        letterFor: (sessionId2) => catalog.threads.get(sessionId2)?.letters[kind] ?? (kind === "decision" ? "D" : "Q"),
        groups: (items) => archivedItemGroups(items, sessions, workspaces.sessionParents ?? {}),
        openItem: props.openItem,
        openFile: props.openFile,
        openExternalLink: props.openExternalLink,
        focusRestored: archiveFocus.focusRestored
      }
    ) });
  };
  const titleOf2 = (sessionId2) => pageThreadTitle(sessions, sessionId2);
  return /* @__PURE__ */ (0, import_jsx_runtime27.jsx)(ImagesProvider, { support: props.requests.images, t, children: /* @__PURE__ */ (0, import_jsx_runtime27.jsx)(ReadAloudProvider, { support: props.requests.readAloud, t, children: /* @__PURE__ */ (0, import_jsx_runtime27.jsx)(DictationProvider, { transcribe: props.requests.transcribe, t, children: /* @__PURE__ */ (0, import_jsx_runtime27.jsxs)("section", { ref: archiveFocus.root, className: page_default.page, "aria-label": t("page.panel"), "data-decisions-page": "", "data-page-view": view, children: [
    /* @__PURE__ */ (0, import_jsx_runtime27.jsx)("header", { className: page_default.pageHeader, "data-page-header": "", children: /* @__PURE__ */ (0, import_jsx_runtime27.jsxs)("div", { className: page_default.pageHeaderInner, children: [
      /* @__PURE__ */ (0, import_jsx_runtime27.jsxs)("div", { className: page_default.pageHeading, children: [
        /* @__PURE__ */ (0, import_jsx_runtime27.jsx)("h1", { children: t("page.panel") }),
        /* @__PURE__ */ (0, import_jsx_runtime27.jsx)("p", { children: t("page.summary", { count: totals.decisions, threads: totals.threads, reports: totals.reports }) })
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime27.jsxs)("div", { className: page_default.pageControls, children: [
        view === "qa" && /* @__PURE__ */ (0, import_jsx_runtime27.jsx)("div", { className: page_default.searchField, children: /* @__PURE__ */ (0, import_jsx_runtime27.jsx)(
          import_client12.Input,
          {
            type: "search",
            size: 1,
            icon: /* @__PURE__ */ (0, import_jsx_runtime27.jsx)(import_client12.IconSearchOutlineRegular, {}),
            "aria-label": t("page.qaSearchLabel"),
            placeholder: t("page.qaSearchPlaceholder"),
            value: qaQuery,
            onChange: (event) => {
              setQaQuery(event.target.value);
            }
          }
        ) }),
        /* @__PURE__ */ (0, import_jsx_runtime27.jsx)(
          import_client12.SegmentedControl,
          {
            id: "decisions-page",
            value: view,
            onChange: selectView,
            label: t("page.viewsLabel"),
            options: [
              { value: "decisions", label: t("view.decisions") },
              { value: "qa", label: t("view.qa") },
              { value: "on-the-go", label: t("view.onTheGo") },
              { value: "quiet", label: t("page.quiet") }
            ]
          }
        )
      ] })
    ] }) }),
    /* @__PURE__ */ (0, import_jsx_runtime27.jsx)("div", { ref: scrollRef, className: page_default.pageScroll, children: /* @__PURE__ */ (0, import_jsx_runtime27.jsxs)("div", { className: page_default.pageContent, children: [
      catalog.status === "loading" && /* @__PURE__ */ (0, import_jsx_runtime27.jsx)("div", { className: page_default.loading, role: "status", "aria-label": t("page.loading"), children: /* @__PURE__ */ (0, import_jsx_runtime27.jsx)(import_client12.StateDot, { state: "ongoing" }) }),
      catalog.status === "error" && /* @__PURE__ */ (0, import_jsx_runtime27.jsx)("div", { className: page_default.notice, role: "status", children: t("page.stale") }),
      view === "decisions" ? /* @__PURE__ */ (0, import_jsx_runtime27.jsxs)("div", { id: "decisions-page-decisions-panel", role: "tabpanel", "aria-labelledby": "decisions-page-decisions", children: [
        /* @__PURE__ */ (0, import_jsx_runtime27.jsx)("div", { className: page_default.filters, role: "group", "aria-label": t("page.filterLabel"), children: ["waiting", "all"].map((value) => /* @__PURE__ */ (0, import_jsx_runtime27.jsx)(
          "button",
          {
            type: "button",
            className: value === filter ? page_default.filterActive : page_default.filter,
            "aria-pressed": filter === value,
            onClick: () => {
              setFilter(value);
            },
            children: t(value === "waiting" ? "page.waiting" : "page.allOpen")
          },
          value
        )) }),
        groups.length === 0 && catalog.status !== "loading" && /* @__PURE__ */ (0, import_jsx_runtime27.jsx)("div", { className: page_default.empty, role: "status", children: t(filter === "waiting" ? "page.emptyWaiting" : "page.emptyOpen") }),
        groups.map((group) => /* @__PURE__ */ (0, import_jsx_runtime27.jsxs)("section", { className: page_default.threadGroup, style: depthStyle2(group.depth), children: [
          /* @__PURE__ */ (0, import_jsx_runtime27.jsx)("h2", { className: page_default.threadTitle, children: group.title }),
          group.items.map((item) => /* @__PURE__ */ (0, import_jsx_runtime27.jsx)(DecisionSummaryRow, { summary: item, ...face2 }, item.id))
        ] }, group.sessionId)),
        archiveFor("decision"),
        archiveGroups.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime27.jsxs)("details", { className: page_default.archiveSection, children: [
          /* @__PURE__ */ (0, import_jsx_runtime27.jsx)("summary", { children: t("page.archivedSection", { count: archiveGroups.length }) }),
          archiveGroups.map((group) => /* @__PURE__ */ (0, import_jsx_runtime27.jsxs)("section", { className: page_default.threadGroup, children: [
            /* @__PURE__ */ (0, import_jsx_runtime27.jsx)("h2", { className: page_default.threadTitle, children: group.title }),
            group.items.map((item) => item.kind === "qa" ? /* @__PURE__ */ (0, import_jsx_runtime27.jsxs)("article", { className: page_default.summaryRow, children: [
              /* @__PURE__ */ (0, import_jsx_runtime27.jsxs)("div", { className: page_default.summaryHeading, children: [
                /* @__PURE__ */ (0, import_jsx_runtime27.jsx)("span", { className: page_default.itemLabel, children: item.label }),
                /* @__PURE__ */ (0, import_jsx_runtime27.jsx)("span", { className: page_default.itemTitle, children: item.title })
              ] }),
              /* @__PURE__ */ (0, import_jsx_runtime27.jsx)("div", { className: page_default.archivedNotice, children: t("page.archivedAnswer") })
            ] }, item.id) : /* @__PURE__ */ (0, import_jsx_runtime27.jsx)(DecisionSummaryRow, { summary: item, archived: true, ...face2 }, item.id))
          ] }, group.sessionId))
        ] })
      ] }) : view === "qa" ? /* @__PURE__ */ (0, import_jsx_runtime27.jsxs)("div", { id: "decisions-page-qa-panel", role: "tabpanel", "aria-labelledby": "decisions-page-qa", children: [
        /* @__PURE__ */ (0, import_jsx_runtime27.jsx)("p", { className: page_default.qaSummary, children: t("page.qaSummary", { ...liveQa }) }),
        /* @__PURE__ */ (0, import_jsx_runtime27.jsx)(QaResults, { sessionIds: qaIds, query: qaQuery, titleOf: titleOf2, face: face2 }),
        archiveFor("qa")
      ] }) : view === "on-the-go" ? /* @__PURE__ */ (0, import_jsx_runtime27.jsx)(
        GlobalOnTheGo,
        {
          decisionSessionIds: allOpenDecisionSessionIds,
          qaSessionIds: qaIds,
          agentSessions,
          decisionCount: totals.decisions,
          qaCount: liveQa.questions,
          titleOf: titleOf2,
          face: face2
        }
      ) : /* @__PURE__ */ (0, import_jsx_runtime27.jsx)(QuietThreads, { rows: quiet, statuses: props.useSessionStatus, onOpen: props.openItem, t })
    ] }) })
  ] }) }) }) });
}

// src/client/page/DecisionsPanelCount.tsx
var import_react25 = require("react");
var import_jsx_runtime28 = require("react/jsx-runtime");
var MAX_SHOWN = 99;
function DecisionsPanelCount({ useCatalog, useWorkspaces, wide, t }) {
  const catalog = useCatalog((state) => state);
  const archivedIds = useWorkspaces((state) => state.archivedSessionIds);
  const count = (0, import_react25.useMemo)(() => waitingOnUserCount(catalog, new Set(archivedIds)), [catalog, archivedIds]);
  if (count === 0) return null;
  return /* @__PURE__ */ (0, import_jsx_runtime28.jsxs)("span", { className: page_default.navCount, "data-decisions-nav-count": "", "data-wide": wide ? "" : void 0, children: [
    /* @__PURE__ */ (0, import_jsx_runtime28.jsx)("span", { "aria-hidden": "true", children: count > MAX_SHOWN ? `${MAX_SHOWN}+` : count }),
    /* @__PURE__ */ (0, import_jsx_runtime28.jsx)("span", { className: page_default.visuallyHidden, children: t("page.navCountAria", { count }) })
  ] });
}

// src/client/page/DecisionsPanelIcon.tsx
var import_client13 = require("@deepseek-ai/dsh-client-ui-primitives/client");
var import_jsx_runtime29 = require("react/jsx-runtime");
function DecisionsPanelIcon({ size }) {
  return /* @__PURE__ */ (0, import_jsx_runtime29.jsx)(import_client13.IconChecklistOutlineRegular, { size });
}

// src/client/page/IncludeReports.tsx
var import_client14 = require("@deepseek-ai/dsh-client-ui-primitives/client");
var import_jsx_runtime30 = require("react/jsx-runtime");
function IncludeReports({ sessionId: sessionId2, view, runtime }) {
  if (view !== "decisions" || runtime === void 0) return null;
  const parents = runtime.workspaces((state) => state.sessionParents);
  const checked = runtime.includeReports((preferences) => preferences[sessionId2] === true);
  if (parents === void 0) return /* @__PURE__ */ (0, import_jsx_runtime30.jsx)("div", { className: page_default.notice, children: runtime.t("page.reportsUnavailable") });
  const nested = Object.values(parents).includes(sessionId2);
  if (!nested) return null;
  return /* @__PURE__ */ (0, import_jsx_runtime30.jsxs)("label", { className: page_default.includeReports, children: [
    /* @__PURE__ */ (0, import_jsx_runtime30.jsx)("span", { children: runtime.t("page.includeReports") }),
    /* @__PURE__ */ (0, import_jsx_runtime30.jsx)(import_client14.Switch, { checked, onChange: runtime.setIncludeReports, label: runtime.t("page.includeReports") })
  ] });
}

// src/client/page/ReportItems.tsx
var import_react26 = require("react");
var import_jsx_runtime31 = require("react/jsx-runtime");
function face(runtime) {
  return {
    bodies: runtime.bodies,
    statuses: runtime.statuses,
    requests: runtime.requests,
    refresh: runtime.refresh,
    focusArchive: runtime.focusArchive,
    openItem: runtime.openItem,
    openFile: runtime.openFile,
    openExternalLink: runtime.openExternalLink,
    t: runtime.t
  };
}
function ReportArchive({ runtime, sessionId: sessionId2, letter: letter2, localFocus }) {
  const hasArchives = runtime.archives(sessionId2, hasArchivedItems);
  if (!hasArchives) return null;
  return /* @__PURE__ */ (0, import_jsx_runtime31.jsx)("div", { className: page_default.expanded, children: /* @__PURE__ */ (0, import_jsx_runtime31.jsx)(ItemDocument, { children: /* @__PURE__ */ (0, import_jsx_runtime31.jsx)(
    ArchivedItems,
    {
      scope: { kind: "decision", sessionId: sessionId2 },
      useArchive: (selector) => runtime.archives(sessionId2, selector),
      open: () => {
        runtime.openArchive(sessionId2);
      },
      close: () => {
        runtime.closeArchive(sessionId2);
      },
      more: () => {
        runtime.moreArchive(sessionId2);
      },
      restore: (itemId2) => runtime.restoreArchive(sessionId2, itemId2),
      t: runtime.t,
      letterFor: () => letter2,
      openItem: runtime.openItem,
      openFile: runtime.openFile,
      openExternalLink: runtime.openExternalLink,
      focusRestored: runtime.focusRestored ?? localFocus
    }
  ) }) });
}
function ReportPanel({ sessionId: sessionId2, runtime }) {
  const enabled = runtime.includeReports((preferences) => preferences[sessionId2] === true);
  const workspaces = runtime.workspaces((state) => state);
  const catalog = runtime.catalog((state) => state);
  const sessions = runtime.sessions((state) => state);
  const localFocus = useArchiveFocus().focusRestored;
  const [listedSessions, setListedSessions] = (0, import_react26.useState)(/* @__PURE__ */ new Set());
  const [seen, setSeen] = (0, import_react26.useState)(/* @__PURE__ */ new Set());
  if (!enabled) return null;
  if (workspaces.sessionParents === void 0) return /* @__PURE__ */ (0, import_jsx_runtime31.jsx)("div", { className: page_default.notice, children: runtime.t("page.reportsUnavailable") });
  const groups = reportGroups(catalog, sessions, workspaces.sessionParents, new Set(workspaces.archivedSessionIds), sessionId2, seen);
  const nowSeen = seenWith(seen, groups);
  if (nowSeen !== seen) setSeen(nowSeen);
  const sessionIds = /* @__PURE__ */ new Set([...listedSessions, ...groups.map((group) => group.sessionId)]);
  if (sessionIds.size !== listedSessions.size) setListedSessions(sessionIds);
  if (sessionIds.size === 0) return /* @__PURE__ */ (0, import_jsx_runtime31.jsx)("div", { className: page_default.empty, role: "status", children: runtime.t("page.noReportItems") });
  return /* @__PURE__ */ (0, import_jsx_runtime31.jsxs)("section", { className: page_default.reportPanel, "aria-label": runtime.t("page.reportItems"), children: [
    /* @__PURE__ */ (0, import_jsx_runtime31.jsx)("h2", { className: page_default.sectionTitle, children: runtime.t("page.reportItems") }),
    [...sessionIds].map((sessionId3) => {
      const group = groups.find((candidate) => candidate.sessionId === sessionId3) ?? {
        sessionId: sessionId3,
        title: pageThreadTitle(sessions, sessionId3),
        depth: 0,
        items: []
      };
      return /* @__PURE__ */ (0, import_jsx_runtime31.jsxs)("section", { className: page_default.threadGroup, children: [
        /* @__PURE__ */ (0, import_jsx_runtime31.jsx)("h3", { className: page_default.threadTitle, children: group.title }),
        group.items.map((item) => /* @__PURE__ */ (0, import_jsx_runtime31.jsx)(
          ExpandedDecision,
          {
            summary: item,
            ...face(runtime),
            focusArchive: () => {
              runtime.focusArchive(group.sessionId);
            }
          },
          item.id
        )),
        /* @__PURE__ */ (0, import_jsx_runtime31.jsx)(
          ReportArchive,
          {
            runtime,
            sessionId: group.sessionId,
            letter: catalog.threads.get(group.sessionId)?.letters.decision ?? "D",
            localFocus
          }
        )
      ] }, group.sessionId);
    })
  ] });
}
function ReportItems({ sessionId: sessionId2, view, runtime }) {
  if (view !== "decisions" || runtime === void 0) return null;
  return /* @__PURE__ */ (0, import_jsx_runtime31.jsx)(ReportPanel, { sessionId: sessionId2, runtime });
}

// src/client/page/mount.ts
var PANEL_ID = "decisions";
var mountPageArea = (ctx, deps) => {
  const t = ctx.locale.bind("decisions");
  const openFile = createOpenFile(ctx);
  ctx.slots.inject("main", () => ctx.slots.register({
    name: "main",
    key: PANEL_ID,
    locale: "decisions",
    inject: () => ({
      hooks: {
        catalog: deps.catalog.state
      },
      keyedHooks: {
        bodies: (key) => deps.bodies.of(SessionId(key)),
        archive: (key) => deps.archives.of({ kind: key })
      },
      requests: deps.actions,
      refresh: (sessionId2) => {
        deps.bodies.refresh(sessionId2);
      },
      openArchive: (kind) => {
        deps.archives.open({ kind });
      },
      closeArchive: (kind) => {
        deps.archives.close({ kind });
      },
      moreArchive: (kind) => {
        deps.archives.more({ kind });
      },
      restoreArchive: (kind, itemId2) => deps.archives.restore({ kind }, itemId2),
      openItem: deps.openItem,
      openFile: (sessionId2, path, options) => {
        openFile(sessionId2)(path, options);
      },
      openExternalLink: (url) => {
        window.open(url, "_blank", "noopener,noreferrer");
      }
    })
  }, DecisionsPage));
  ctx.slots.inject("sidebar.panellist", () => ctx.slots.register({
    name: "sidebar.panellist",
    id: PANEL_ID,
    order: 25,
    locale: "decisions",
    label: () => t("page.panel")
  }, DecisionsPanelIcon));
  ctx.slots.inject("sidebar.panellist.trailing", () => ctx.slots.register({
    name: "sidebar.panellist.trailing",
    id: PANEL_ID,
    locale: "decisions",
    inject: () => ({
      hooks: { catalog: deps.catalog.state }
    })
  }, DecisionsPanelCount));
  ctx.effect(() => {
    const toolbar = deps.extensions.toolbar.register("page-include-reports", 10, IncludeReports);
    const panel = deps.extensions.panels.register("page-report-items", 10, ReportItems);
    return () => {
      toolbar();
      panel();
    };
  }, "decisions: page extensions");
};

// src/client/qa/ask.ts
async function askQuestion(actions, sessionId2, text, t) {
  try {
    const result2 = await actions.ask({ sessionId: sessionId2, text, from: "view", clientTimeZone: browserTimeZone() });
    if (result2.ok && result2.value.outcome === "sent") return { kind: "success" };
    return { kind: "error", text: t(result2.ok && result2.value.outcome === "archived" ? "qa.archived" : "qa.sendFailed") };
  } catch {
    return { kind: "error", text: t("qa.sendFailed") };
  }
}

// src/client/qa/pending-asks.ts
var import_dsh_client_store4 = require("@deepseek-ai/dsh-client-store");
var NO_PENDING_ASKS = [];
function maxLiveQaNumber(catalog, sessionId2) {
  let max = 0;
  for (const item of catalog.itemsBySession.get(sessionId2) ?? []) {
    if (item.kind === "qa" && item.state === "live" && item.number > max) max = item.number;
  }
  return max;
}
function createPendingAsksStore() {
  let sequence = 0;
  const bySession = /* @__PURE__ */ new Map();
  const sourceOf = (sessionId2) => {
    let source = bySession.get(sessionId2);
    if (source === void 0) {
      source = (0, import_dsh_client_store4.createSnapshotStore)(NO_PENDING_ASKS);
      bySession.set(sessionId2, source);
    }
    return source;
  };
  return {
    of: (sessionId2) => sourceOf(sessionId2),
    add(sessionId2, text, baselineMaxNumber, askedAt = (/* @__PURE__ */ new Date()).toISOString()) {
      const trimmed = text.trim();
      if (trimmed === "") return;
      sequence += 1;
      const source = sourceOf(sessionId2);
      source.set([...source.getSnapshot(), { id: `pending-ask:${sequence}`, text: trimmed, askedAt, baselineMaxNumber }]);
    },
    reconcile(catalog) {
      for (const [sessionId2, source] of bySession) {
        const current = source.getSnapshot();
        if (current.length === 0) continue;
        const latest = maxLiveQaNumber(catalog, sessionId2);
        const remaining = current.filter((ask2) => latest <= ask2.baselineMaxNumber);
        if (remaining.length !== current.length) source.set(remaining.length === 0 ? NO_PENDING_ASKS : remaining);
      }
    }
  };
}

// src/client/qa/QaView.tsx
var import_react28 = require("react");

// src/client/qa/markdown.ts
function qaMarkdownLabels(t) {
  const localized = (key) => t(`qa.markdown.${key}`);
  return itemMarkdownLabels({
    copy: localized("copy"),
    copied: localized("copied"),
    code: localized("code"),
    wrap: localized("wrap"),
    unwrap: localized("unwrap"),
    footnotes: localized("footnotes")
  });
}

// src/client/qa/QaFamily.tsx
var import_react27 = require("react");
var import_jsx_runtime32 = require("react/jsx-runtime");
function QaFamily(props) {
  const { item, label, t, labels, actions } = props;
  const [failure, setFailure] = (0, import_react27.useState)(null);
  const [archiving, setArchiving] = (0, import_react27.useState)(false);
  const [archived, setArchived] = (0, import_react27.useState)(false);
  const focus = useFollowUpFocus(item.id);
  const followUpArchive = useQaFollowUpArchive(
    item,
    actions,
    (code, entryLabel) => {
      setFailure({ kind: "archive", code, label: entryLabel });
    },
    () => {
      setFailure(null);
    }
  );
  const current = followUpArchive.current;
  const archivable = actions.archiveSupported && props.threadArchived !== true;
  const followUp2 = (text, images3) => sendQaFollowUp({
    itemId: current.id,
    text,
    images: images3,
    from: "view",
    actions,
    t,
    onRecorded: followUpArchive.setLatest,
    onFailure: (message) => {
      setFailure({ kind: "followUp", text: message });
    },
    clearFailure: () => {
      setFailure(null);
    }
  });
  if (archived) return null;
  const archive = async () => {
    setFailure(null);
    setArchiving(true);
    try {
      const result2 = await actions.archive({ itemId: current.id });
      if (!result2.ok) {
        setFailure({ kind: "archive", code: result2.error.code, label });
        return false;
      }
    } catch (error) {
      setFailure({ kind: "archive", code: archiveFailureCode(error), label });
      return false;
    } finally {
      setArchiving(false);
    }
    setArchived(true);
    return true;
  };
  return /* @__PURE__ */ (0, import_jsx_runtime32.jsxs)("article", { className: qa_default.item, "data-qa": label, "data-item-id": current.id, children: [
    /* @__PURE__ */ (0, import_jsx_runtime32.jsx)(
      QaEntries,
      {
        item: current,
        label,
        t,
        labels,
        threadRunning: props.threadRunning,
        threadArchived: props.threadArchived,
        archive: archivable ? { pending: archiving, run: archive, onEmpty: props.onEmptyArchive } : void 0,
        archiveEntry: archivable ? { pendingIndex: followUpArchive.pendingIndex, run: followUpArchive.archiveEntry, onEmpty: focus.focusArchive } : void 0
      }
    ),
    /* @__PURE__ */ (0, import_jsx_runtime32.jsx)(InlineInput, { box: "follow-up", draftKey: `qa.followUp.${current.id}`, sessionId: current.sessionId, placeholder: t("qa.followUp.placeholder", { label }), sendLabel: t("qa.followUp.send", { label }), onSend: followUp2 }),
    /* @__PURE__ */ (0, import_jsx_runtime32.jsx)(
      ArchivedFollowUps,
      {
        item: current,
        label,
        t,
        labels,
        onRestore: archivable ? followUpArchive.restoreEntry : void 0,
        onRestored: focus.focusRestored
      }
    ),
    failure !== null && /* @__PURE__ */ (0, import_jsx_runtime32.jsx)("div", { className: qa_default.notice, role: "alert", children: failure.kind === "followUp" ? failure.text : archiveFailureMessage(t, failure.code, failure.label, "archive") })
  ] });
}

// src/client/qa/QaView.tsx
var import_jsx_runtime33 = require("react/jsx-runtime");
var SKELETON_ROWS2 = [0, 1, 2];
var NO_PENDING_ASKS2 = [];
function identity(value) {
  return value;
}
function listed(items) {
  return items.filter((item) => item.kind === "qa" && item.state === "live" && item.entries.some(questionVisible)).sort((a, b) => a.number - b.number);
}
function answerReceipt(view) {
  if (view === void 0) return "";
  return view.items.flatMap((item) => item.kind === "qa" ? item.entries.flatMap((entry) => entry.answeredAt === void 0 ? [] : [`${item.id}:${entry.index}:${entry.answeredAt}`]) : []).join("|");
}
function QaView(props) {
  const { t, sessionId: sessionId2, requests } = props;
  const bodies = props.useBodies(identity);
  const archived = props.useWorkspaces((state) => state.archivedSessionIds.includes(sessionId2));
  const threadRunning = props.useSessionStatus?.((state) => state.get(sessionId2)?.running === true) ?? false;
  const rawPendingAsks = props.usePendingAsks?.(identity) ?? NO_PENDING_ASKS2;
  const hasArchives = props.useArchive?.(hasArchivedItems);
  const liveCount = props.useCatalog((state) => liveQuestions(state, sessionId2, archived).length);
  const stale = props.useCatalog((state) => state.status === "error");
  const title = props.useTitle(identity);
  const toolbar = props.useToolbar(identity);
  const panels = props.usePanels(identity);
  const labels = (0, import_react28.useMemo)(() => qaMarkdownLabels(t), [t]);
  const archiveFocus = useArchiveFocus(sessionId2);
  const view = bodies.view;
  const [titleHover, setTitleHover] = (0, import_react28.useState)(false);
  const receipt = answerReceipt(view);
  const previousReceipt = (0, import_react28.useRef)(receipt);
  (0, import_react28.useEffect)(() => {
    const previous = previousReceipt.current;
    previousReceipt.current = receipt;
    if (receipt === "" && previous !== "") return void 0;
    const timer = window.setTimeout(() => {
      void requests.markSeen(sessionId2);
    }, 1e3);
    return () => {
      window.clearTimeout(timer);
    };
  }, [requests, receipt, sessionId2]);
  const retry = /* @__PURE__ */ (0, import_jsx_runtime33.jsx)("button", { type: "button", className: qa_default.button, onClick: props.refresh, children: t("qa.retry") });
  const extensionToolbar = toolbar.length === 0 ? null : /* @__PURE__ */ (0, import_jsx_runtime33.jsx)("div", { className: `${qa_default.chrome} ${qa_default.toolbar}`, children: toolbar.map(({ id, value: Control }) => /* @__PURE__ */ (0, import_jsx_runtime33.jsx)(Control, { sessionId: sessionId2, view: "qa" }, id)) });
  const list = () => {
    if (view === void 0) {
      if (bodies.status === "error") return /* @__PURE__ */ (0, import_jsx_runtime33.jsx)("div", { className: qa_default.chrome, children: /* @__PURE__ */ (0, import_jsx_runtime33.jsxs)("div", { className: qa_default.notice, role: "alert", children: [
        t("qa.loadError"),
        " ",
        retry
      ] }) });
      return /* @__PURE__ */ (0, import_jsx_runtime33.jsx)("div", { className: qa_default.chrome, role: "status", "aria-label": t("qa.loading"), children: SKELETON_ROWS2.map((row) => /* @__PURE__ */ (0, import_jsx_runtime33.jsx)("div", { className: qa_default.skeleton }, row)) });
    }
    const items = listed(view.items);
    const letter2 = view.thread?.letters.qa ?? "Q";
    const maxNumber = items.reduce((highest, item) => Math.max(highest, item.number), 0);
    const pendingAsks = archived ? NO_PENDING_ASKS2 : rawPendingAsks.filter((ask2) => maxNumber <= ask2.baselineMaxNumber);
    return /* @__PURE__ */ (0, import_jsx_runtime33.jsxs)(import_jsx_runtime33.Fragment, { children: [
      bodies.status === "error" && /* @__PURE__ */ (0, import_jsx_runtime33.jsx)("div", { className: qa_default.chrome, children: /* @__PURE__ */ (0, import_jsx_runtime33.jsxs)("div", { className: qa_default.notice, role: "alert", children: [
        t("qa.loadError"),
        " ",
        retry
      ] }) }),
      /* @__PURE__ */ (0, import_jsx_runtime33.jsxs)(ItemDocument, { children: [
        title !== "" && /* @__PURE__ */ (0, import_jsx_runtime33.jsx)("div", { className: qa_default.title, onPointerEnter: () => {
          setTitleHover(true);
        }, onPointerLeave: () => {
          setTitleHover(false);
        }, children: /* @__PURE__ */ (0, import_jsx_runtime33.jsx)(ItemMarkdown, { text: `# ${t("qa.title", { title: verbatim(title) })}`, labels }) }),
        items.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime33.jsx)(ViewCount, { kind: "qa", children: t("qa.liveCount", { count: liveCount }) }),
        items.length === 0 && pendingAsks.length === 0 && /* @__PURE__ */ (0, import_jsx_runtime33.jsx)(ItemMarkdown, { text: t("qa.empty"), labels }),
        items.map((item) => /* @__PURE__ */ (0, import_jsx_runtime33.jsx)(
          QaFamily,
          {
            item,
            label: `${letter2}${item.number}`,
            t,
            labels,
            actions: requests,
            onEmptyArchive: archiveFocus.focusArchive,
            threadArchived: archived,
            threadRunning
          },
          item.id
        )),
        pendingAsks.map((ask2) => /* @__PURE__ */ (0, import_jsx_runtime33.jsxs)("article", { className: qa_default.pendingAsk, "data-pending-ask": ask2.id, children: [
          /* @__PURE__ */ (0, import_jsx_runtime33.jsx)(ItemMarkdown, { text: `**${t("decisions.followUp.question", { time: formatTime(ask2.askedAt) })}** ${verbatim(ask2.text)}`, labels }),
          /* @__PURE__ */ (0, import_jsx_runtime33.jsx)(WaitingStatus, { stage: "sent", running: threadRunning, t })
        ] }, ask2.id)),
        hasArchives && /* @__PURE__ */ (0, import_jsx_runtime33.jsx)(
          ArchivedItems,
          {
            scope: { kind: "qa", sessionId: sessionId2 },
            useArchive: props.useArchive,
            open: props.openArchive,
            close: props.closeArchive,
            more: props.moreArchive,
            restore: props.restoreArchive,
            t,
            letterFor: () => letter2,
            openFile: (_id, path, options) => {
              props.openFile?.(path, options);
            },
            openExternalLink: props.openExternalLink,
            focusRestored: archiveFocus.focusRestored
          }
        )
      ] })
    ] });
  };
  return /* @__PURE__ */ (0, import_jsx_runtime33.jsx)(ImagesProvider, { support: requests.images, t, children: /* @__PURE__ */ (0, import_jsx_runtime33.jsx)(ReadAloudProvider, { support: requests.readAloud, t, children: /* @__PURE__ */ (0, import_jsx_runtime33.jsx)(DictationProvider, { transcribe: requests.transcribe, t, children: /* @__PURE__ */ (0, import_jsx_runtime33.jsx)(ItemMarkdownScope, { openFile: props.openFile, openExternalLink: props.openExternalLink, children: /* @__PURE__ */ (0, import_jsx_runtime33.jsx)("div", { ref: archiveFocus.root, className: qa_default.root, "data-qa-view": "", children: /* @__PURE__ */ (0, import_jsx_runtime33.jsx)("div", { className: qa_default.scroll, children: /* @__PURE__ */ (0, import_jsx_runtime33.jsxs)("div", { className: qa_default.column, "data-titled": title === "" ? void 0 : "", "data-title-hover": titleHover ? "true" : void 0, children: [
    extensionToolbar,
    stale && /* @__PURE__ */ (0, import_jsx_runtime33.jsx)("div", { className: qa_default.chrome, children: /* @__PURE__ */ (0, import_jsx_runtime33.jsx)("div", { className: qa_default.notice, role: "status", children: t("qa.stale") }) }),
    list(),
    /* @__PURE__ */ (0, import_jsx_runtime33.jsx)("div", { className: qa_default.chrome, children: panels.map(({ id, value: Panel }) => /* @__PURE__ */ (0, import_jsx_runtime33.jsx)(Panel, { sessionId: sessionId2, view: "qa" }, id)) })
  ] }) }) }) }) }) }) });
}

// src/client/qa/mount.ts
var mountQaArea = (ctx, deps) => {
  const t = ctx.locale.bind("decisions");
  const openFile = createOpenFile(ctx);
  const pendingAsks = createPendingAsksStore();
  ctx.effect(() => deps.catalog.state.subscribe(() => {
    pendingAsks.reconcile(deps.catalog.state.getSnapshot());
  }), "decisions qa: reconcile pending asks");
  const extensionHooks = {
    toolbar: deps.extensions.toolbar.entries,
    panels: deps.extensions.panels.entries
  };
  const titleFor = (sessionId2) => ({
    getSnapshot: () => ctx.sessions.list.getSnapshot().byId[sessionId2]?.title ?? "",
    subscribe: (listener) => ctx.sessions.list.subscribe(listener)
  });
  ctx.slots.inject("conversation.view", () => ctx.slots.register({
    name: "conversation.view",
    id: "qa",
    order: VIEW_ORDER.qa,
    locale: "decisions",
    label: () => t("view.qa"),
    inject: (sessionId2) => ({
      hooks: {
        catalog: deps.catalog.state,
        bodies: deps.bodies.of(sessionId2),
        title: titleFor(sessionId2),
        ...extensionHooks,
        archive: deps.archives.of({ kind: "qa", sessionId: sessionId2 }),
        pendingAsks: pendingAsks.of(sessionId2)
      },
      openFile: openFile(sessionId2),
      openExternalLink: (url) => {
        window.open(url, "_blank", "noopener,noreferrer");
      },
      requests: deps.actions,
      refresh: () => {
        deps.bodies.refresh(sessionId2);
      },
      openArchive: () => {
        deps.archives.open({ kind: "qa", sessionId: sessionId2 });
      },
      closeArchive: () => {
        deps.archives.close({ kind: "qa", sessionId: sessionId2 });
      },
      moreArchive: () => {
        deps.archives.more({ kind: "qa", sessionId: sessionId2 });
      },
      restoreArchive: (itemId2) => deps.archives.restore({ kind: "qa", sessionId: sessionId2 }, itemId2)
    })
  }, QaView));
  const modes = Reflect.get(ctx.conversation, "composerModes");
  if (typeof modes?.register !== "function") return;
  const register = modes.register;
  try {
    ctx.effect(() => register({
      id: "decisions-qa",
      view: "qa",
      priority: 10,
      reuseInput: true,
      placeholder: () => t("qa.composer.placeholder"),
      send: async (sessionId2, text) => {
        const baseline = maxLiveQaNumber(deps.catalog.state.getSnapshot(), sessionId2);
        const outcome = await askQuestion(deps.actions, sessionId2, text, t);
        if (outcome.kind === "success") pendingAsks.add(sessionId2, text, baseline);
        return outcome;
      }
    }), "decisions qa: composer mode");
  } catch (_error) {
    ctx.logger.warn(`decisions: could not register the Q&A composer input; continuing without it: ${String(_error)}`);
  }
};

// src/client/mount.ts
var inject = ["slots", "locale", "remote", "sessions", "conversation", "uiWorkspace", "layout", "sidebarRight"];
var AREAS = [mountDecisionsArea, mountQaArea, mountOnTheGoArea, mountPageArea];
async function mountDecisions(ctx, contribution) {
  const unmount = await ctx.remote.$mount(contribution);
  const ui = ctx.inject(["remote.decisions"], (inner) => {
    registerUi(inner);
  });
  try {
    await ui;
  } catch (error) {
    await ui.dispose();
    await unmount();
    throw error;
  }
  return async () => {
    await ui.dispose();
    await unmount();
  };
}
function registerUi(ctx) {
  ctx.effect(() => ctx.locale.register("decisions", dictionaries), "decisions: locale");
  const catalog = createCatalogSource(ctx);
  const archives = createArchiveSource(ctx, catalog);
  const actions = createActions(ctx, archives);
  ctx.effect(() => watchCatalogReadAloud(catalog, actions.readAloud), "decisions: read-aloud catalog lifecycle");
  const deps = {
    catalog,
    archives,
    bodies: createThreadBodies(ctx, catalog, actions),
    actions,
    extensions: createViewExtensions(),
    openItem: (sessionId2) => {
      ctx.uiWorkspace.openSession(sessionId2);
    }
  };
  ctx.effect(() => archives.start(), "decisions: archive refresh");
  for (const mount of AREAS) mount(ctx, deps);
  const { bridge, dispose } = createBridge(ctx, deps);
  ctx.effect(() => dispose, "decisions: bridge outline");
  ctx.provide("decisionsBridge", bridge);
}

// src/client/index.ts
async function apply(ctx) {
  return await mountDecisions(ctx, remote_contribution_default);
}
const styleId = "@dsh-external/dsh-decisions";
if (typeof document !== 'undefined') {
  let tag = document.querySelector('style[data-plugin-decisions=' + JSON.stringify(styleId) + ']');
  if (tag === null) {
    tag = document.createElement("style");
    tag.dataset.pluginDecisions = styleId;
    document.head.appendChild(tag);
  }
  tag.textContent = "/* src/client/shared/ReadAloudButton.module.css */\n.ReadAloudButton_control {\n  display: inline-flex;\n  box-sizing: border-box;\n  flex: none;\n  align-items: center;\n  justify-content: center;\n  width: 24px;\n  height: 24px;\n  padding: 4px;\n  border: 0;\n  border-radius: var(--dsw-radius-sm);\n  background: transparent;\n  color: var(--dsw-alias-label-secondary);\n  cursor: pointer;\n}\n.ReadAloudButton_control svg {\n  display: block;\n  width: 16px;\n  height: 16px;\n}\n.ReadAloudButton_control:focus-visible {\n  outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color);\n  outline-offset: 1px;\n  color: var(--dsw-alias-label-primary);\n}\n.ReadAloudButton_active {\n  background: var(--dsw-alias-interactive-bg-hover);\n  color: var(--dsw-alias-label-primary);\n}\n.ReadAloudButton_paused {\n  color: var(--dsw-alias-label-primary);\n}\n.ReadAloudButton_loading {\n  animation: ReadAloudButton_read-aloud-pulse 1.2s ease-in-out infinite;\n}\n.ReadAloudButton_failed,\n.ReadAloudButton_failed:hover {\n  color: var(--dsw-alias-state-error-primary);\n}\n.ReadAloudButton_spinner {\n  animation: ReadAloudButton_spin 1s linear infinite;\n}\n@keyframes ReadAloudButton_spin {\n  to {\n    transform: rotate(360deg);\n  }\n}\n@keyframes ReadAloudButton_read-aloud-pulse {\n  0%, 100% {\n    opacity: 1;\n  }\n  50% {\n    opacity: 0.45;\n  }\n}\n@media (prefers-reduced-motion: reduce) {\n  .ReadAloudButton_spinner,\n  .ReadAloudButton_loading {\n    animation: none;\n  }\n  .ReadAloudButton_loading {\n    opacity: 0.6;\n  }\n}\n@media (hover: hover) {\n  .ReadAloudButton_control:hover {\n    background: var(--dsw-alias-interactive-bg-hover);\n    color: var(--dsw-alias-label-primary);\n  }\n}\n@media (pointer: coarse) {\n  .ReadAloudButton_control {\n    width: 44px;\n    height: 44px;\n    min-height: 44px;\n    padding: 14px;\n  }\n}\n\n/* src/client/shared/dictation.module.css */\n.dictation_micButton {\n  display: inline-flex;\n  flex: none;\n  align-items: center;\n  justify-content: center;\n  width: 24px;\n  height: 24px;\n  padding: 0;\n  border: 0;\n  border-radius: var(--dsw-radius-sm);\n  background: none;\n  color: var(--dsw-alias-label-secondary);\n  cursor: pointer;\n}\n.dictation_micButton:hover:not(:disabled) {\n  color: var(--dsw-alias-label-primary);\n}\n.dictation_micButton:disabled {\n  color: var(--dsw-alias-label-tertiary);\n  cursor: default;\n}\n.dictation_micButton:focus-visible,\n.dictation_dismiss:focus-visible {\n  outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color);\n  outline-offset: 2px;\n}\n.dictation_spinner {\n  display: block;\n  width: 15px;\n  height: 15px;\n  animation: dictation_dictate-spin 1s linear infinite;\n}\n@keyframes dictation_dictate-spin {\n  to {\n    transform: rotate(360deg);\n  }\n}\n@media (prefers-reduced-motion: reduce) {\n  .dictation_spinner {\n    animation: none;\n  }\n}\n.dictation_error {\n  display: flex;\n  flex-basis: 100%;\n  align-items: center;\n  justify-content: space-between;\n  gap: 8px;\n  padding: 4px 0 6px;\n  color: var(--dsw-alias-state-error-primary);\n  font: var(--dsw-font-xs-13);\n}\n.dictation_dismiss {\n  display: inline-flex;\n  flex: none;\n  align-items: center;\n  justify-content: center;\n  width: 20px;\n  height: 20px;\n  padding: 0;\n  border: 0;\n  border-radius: var(--dsw-radius-sm);\n  background: none;\n  color: inherit;\n  cursor: pointer;\n}\n@media (pointer: coarse) {\n  .dictation_micButton {\n    width: 44px;\n    height: 44px;\n  }\n  .dictation_dismiss {\n    width: 32px;\n    height: 32px;\n  }\n}\n\n/* src/client/shared/ItemMarkdown.module.css */\n.ItemMarkdown_document {\n  min-width: 0;\n  padding: 10px 12px;\n  font-family: var(--dsw-font, inherit);\n  white-space: normal;\n}\n.ItemMarkdown_piece {\n  min-width: 0;\n  margin: 16px 0;\n}\n.ItemMarkdown_count {\n  font: var(--dsw-font-markdown-base);\n  color: var(--dsw-alias-label-primary);\n}\n.ItemMarkdown_count[data-view-count=qa] {\n  margin-top: 0;\n}\n.ItemMarkdown_headed {\n  margin-top: 32px;\n}\n.ItemMarkdown_document > .ItemMarkdown_piece:first-child,\n.ItemMarkdown_document > :first-child > .ItemMarkdown_headed {\n  margin-top: 0;\n}\n.ItemMarkdown_piece button[class*=fileLink] {\n  border-top-width: 0;\n  border-bottom-width: 0;\n  line-height: inherit;\n}\n.ItemMarkdown_piece button[class*=fileLink] > svg {\n  height: 1em;\n  vertical-align: -0.15em;\n}\n[data-decisions-view] .ItemMarkdown_piece .md-table-wide,\n[data-qa-view] .ItemMarkdown_piece .md-table-wide,\n[data-decisions-page] .ItemMarkdown_piece .md-table-wide {\n  --dsh-table-pane: calc(100cqw - 2 * var(--decisions-table-edge, 0px));\n  --dsh-table-spare: max(0px, calc((var(--dsh-table-pane) - var(--decisions-table-column)) / 2));\n  --dsh-table-trail: max(0px, calc(var(--dsh-table-spare) + var(--decisions-table-right-inset, 0px)));\n  --dsh-table-lead: max( 0px, calc( var(--dsh-table-spare) + min(var(--decisions-table-column), var(--dsh-table-pane)) - var(--decisions-table-right-inset, 0px) - 100% ) );\n  --dsh-table-min-width: calc(100% - var(--dsh-table-trail));\n  --dsh-table-max-width: var(--dsh-table-pane);\n  clear: right;\n  box-sizing: border-box;\n  width: calc(100% + var(--dsh-table-lead) + var(--dsh-table-trail));\n  max-width: none;\n  margin-left: calc(-1 * var(--dsh-table-lead));\n  padding-left: var(--dsh-table-lead);\n}\n[data-decisions-view] .ItemMarkdown_piece .md-table-wide table,\n[data-qa-view] .ItemMarkdown_piece .md-table-wide table,\n[data-decisions-page] .ItemMarkdown_piece .md-table-wide table {\n  position: relative;\n  z-index: 1;\n}\n\n/* src/client/shared/images.module.css */\n.images_strip,\n.images_draft {\n  display: flex;\n  flex-wrap: wrap;\n  gap: 8px;\n}\n.images_strip {\n  margin: 8px 0 16px;\n}\n.images_draft {\n  flex-basis: 100%;\n  order: -1;\n  padding-top: 8px;\n}\n.images_tile {\n  position: relative;\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  box-sizing: border-box;\n  width: 64px;\n  height: 64px;\n  overflow: hidden;\n  border: 0.5px solid var(--dsw-alias-border-l2);\n  border-radius: var(--dsw-radius-sm);\n  background: var(--dsw-alias-bg-layer-2);\n  color: var(--dsw-alias-label-tertiary);\n  font: var(--dsw-font-xs-13);\n  text-align: center;\n  overflow-wrap: anywhere;\n}\n.images_tile:focus-visible {\n  outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color);\n  outline-offset: 2px;\n}\n.images_tile[data-image-state=uploading] .images_image {\n  opacity: 0.5;\n}\n.images_tile[data-image-state=error] {\n  border-color: var(--dsw-alias-state-error-primary);\n}\n.images_tile[data-image-state=error] .images_image {\n  opacity: 0.35;\n}\n.images_image {\n  width: 100%;\n  height: 100%;\n  object-fit: cover;\n}\n.images_remove {\n  position: absolute;\n  top: 2px;\n  right: 2px;\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  width: 18px;\n  height: 18px;\n  padding: 0;\n  border: 0;\n  border-radius: 50%;\n  background: var(--dsw-alias-bg-mask-1);\n  color: #fff;\n  cursor: pointer;\n}\n.images_remove:focus-visible {\n  outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color);\n  outline-offset: 1px;\n}\n.images_attach {\n  display: inline-flex;\n  flex: none;\n  align-items: center;\n  justify-content: center;\n  width: 24px;\n  height: 24px;\n  padding: 0;\n  border: 0;\n  border-radius: var(--dsw-radius-sm);\n  background: none;\n  color: var(--dsw-alias-label-secondary);\n  cursor: pointer;\n}\n.images_attach:hover {\n  color: var(--dsw-alias-label-primary);\n}\n.images_attach:focus-visible {\n  outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color);\n  outline-offset: 2px;\n}\n@media (pointer: coarse) {\n  .images_attach {\n    width: 44px;\n    height: 44px;\n  }\n  .images_remove {\n    width: 24px;\n    height: 24px;\n  }\n}\n.images_preview {\n  box-sizing: border-box;\n  width: 100vw;\n  height: 100dvh;\n  max-width: none;\n  max-height: none;\n  margin: 0;\n  padding: calc(var(--dsh-frame-chrome-top, 0px) + 20px) 24px 24px;\n  border: 0;\n  background: transparent;\n  color: var(--dsw-alias-label-primary);\n  overflow: hidden;\n  overscroll-behavior: contain;\n}\n.images_preview[open] {\n  display: flex;\n  flex-direction: column;\n  align-items: center;\n  justify-content: center;\n  gap: 12px;\n}\n.images_preview::backdrop {\n  background: var(--dsw-alias-bg-mask-1);\n  backdrop-filter: var(--dsw-mask-blur);\n}\n.images_controls {\n  display: flex;\n  flex: none;\n  align-items: center;\n  gap: 4px;\n  max-width: 100%;\n  padding: 4px 6px;\n  border: 0.5px solid var(--dsw-alias-border-l2);\n  border-radius: var(--dsw-radius-md);\n  background: var(--dsw-specific-input-major);\n  box-shadow: var(--dsw-elevation-prominent);\n}\n.images_controlButton,\n.images_zoomReadout {\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  min-width: 32px;\n  height: 32px;\n  padding: 0 8px;\n  border: 0;\n  border-radius: var(--dsw-radius-sm);\n  background: transparent;\n  color: var(--dsw-alias-label-primary);\n  font: var(--dsw-font-xs-13);\n  cursor: pointer;\n}\n.images_zoomReadout {\n  min-width: 48px;\n  font-variant-numeric: tabular-nums;\n}\n.images_controlButton:hover:not(:disabled),\n.images_zoomReadout:hover:not(:disabled),\n.images_openLink:hover {\n  background: var(--dsw-alias-bg-hover-1);\n  color: var(--dsw-alias-label-primary);\n}\n.images_controlButton:disabled,\n.images_zoomReadout:disabled {\n  color: var(--dsw-alias-label-tertiary);\n  cursor: default;\n}\n.images_controlButton:focus-visible,\n.images_zoomReadout:focus-visible,\n.images_openLink:focus-visible {\n  outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));\n  outline-offset: 1px;\n}\n.images_divider {\n  width: 1px;\n  height: 18px;\n  margin: 0 4px;\n  background: var(--dsw-alias-border-l2);\n}\n.images_openLink {\n  display: inline-flex;\n  align-items: center;\n  height: 32px;\n  max-width: 42vw;\n  padding: 0 10px;\n  border-radius: var(--dsw-radius-sm);\n  color: var(--dsw-alias-label-secondary);\n  font: var(--dsw-font-xs-13);\n  text-decoration: none;\n  overflow: hidden;\n  white-space: nowrap;\n  text-overflow: ellipsis;\n}\n.images_viewport {\n  display: flex;\n  flex: 0 1 auto;\n  max-width: 100%;\n  max-height: calc(100dvh - var(--dsh-frame-chrome-top, 0px) - 104px);\n  overflow: auto;\n  overscroll-behavior: contain;\n  border-radius: var(--dsw-radius-lg);\n  box-shadow: var(--dsw-elevation-prominent);\n}\n.images_previewImage {\n  display: block;\n  flex: none;\n  height: auto;\n  max-width: none;\n  max-height: none;\n  background: var(--dsw-specific-input-major);\n}\n\n/* src/client/decisions/decisions.module.css */\n.decisions_root {\n  display: flex;\n  flex-direction: column;\n  box-sizing: border-box;\n  height: 100%;\n  min-height: 0;\n  padding-bottom: calc(var(--dsh-composer-height, 152px) + 8px);\n  overflow: hidden;\n  color: var(--dsw-alias-label-primary);\n  font: var(--dsw-font-xs-13);\n}\n.decisions_scroll {\n  box-sizing: border-box;\n  flex: 1;\n  min-height: 0;\n  padding: 12px 0 16px;\n  overflow-x: clip;\n  overflow-y: auto;\n  container-type: inline-size;\n  scroll-padding-bottom: calc(var(--dsh-composer-height, 0px) + 12px);\n  --decisions-table-edge: 12px;\n  --decisions-table-column: var(--dsh-chat-content-width, 100cqw);\n  --decisions-table-right-inset: 0px;\n}\n.decisions_scroll [data-item-document] [data-item-document],\n.decisions_chrome [data-item-document] {\n  --decisions-table-right-inset: 12px;\n}\n.decisions_chrome [data-item-document] [data-item-document] {\n  --decisions-table-right-inset: 24px;\n}\n@media (max-width: 640px) {\n  .decisions_chrome [data-item-document] {\n    --decisions-table-right-inset: 0px;\n  }\n  .decisions_chrome [data-item-document] [data-item-document] {\n    --decisions-table-right-inset: 12px;\n  }\n}\n.decisions_column {\n  box-sizing: border-box;\n  width: 100%;\n  max-width: calc(var(--dsh-chat-content-width) + 24px);\n  min-width: 0;\n  margin: 0 auto;\n}\n.decisions_chrome {\n  padding: 0 12px;\n}\n.decisions_toolbar {\n  display: flex;\n  margin-bottom: 8px;\n  flex-wrap: wrap;\n  align-items: center;\n  gap: 8px;\n}\n.decisions_notice {\n  margin-bottom: 8px;\n  --dsh-scrollbar-thumb: var(--dsw-alias-scrollbar-bg-l2);\n  --dsh-scrollbar-thumb-hover: var(--dsw-alias-scrollbar-hover-l2);\n  padding: 8px 12px;\n  border: 0.5px solid var(--dsw-alias-border-l2);\n  border-radius: var(--dsw-radius-md);\n  background: var(--dsw-alias-bg-layer-2);\n  color: var(--dsw-alias-label-secondary);\n}\n.decisions_unused {\n  margin: 16px 0;\n  color: var(--dsw-alias-label-secondary);\n}\n.decisions_unused p {\n  margin: 0 0 12px;\n}\n.decisions_button {\n  min-height: 28px;\n  padding: 0 12px;\n  border: 0.5px solid var(--dsw-alias-border-l2);\n  border-radius: var(--dsw-radius-md);\n  background: none;\n  color: var(--dsw-alias-label-primary);\n  font: var(--dsw-font-xs-13);\n  cursor: pointer;\n}\n.decisions_button:focus-visible {\n  outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color);\n  outline-offset: 2px;\n}\n@media (hover: hover) {\n  .decisions_button:hover {\n    background: var(--dsw-alias-interactive-bg-hover);\n  }\n}\n@media (pointer: coarse) {\n  .decisions_button {\n    min-height: 44px;\n  }\n}\n.decisions_skeleton {\n  height: 72px;\n  margin-bottom: 12px;\n  border-radius: var(--dsw-radius-md);\n  background: var(--dsw-alias-bg-layer-2);\n}\n.decisions_item {\n  position: relative;\n  min-width: 0;\n}\n.decisions_itemControls {\n  position: relative;\n  z-index: 1;\n  float: right;\n  display: inline-flex;\n  align-items: center;\n  gap: 4px;\n  margin-top: 2px;\n  margin-left: 8px;\n}\n.decisions_itemControls:empty {\n  display: none;\n}\n.decisions_item[data-archivable] h2 {\n  box-sizing: border-box;\n}\n.decisions_optionsHeading {\n  margin: 16px 0;\n  font: var(--dsw-font-markdown-base);\n}\n.decisions_optionsLabel {\n  color: var(--dsw-alias-label-secondary);\n  font-weight: 500;\n}\n.decisions_followUp,\n.decisions_followUpWithControl {\n  position: relative;\n  min-width: 0;\n  clear: right;\n}\n.decisions_entryControls {\n  position: relative;\n  z-index: 1;\n  float: right;\n  display: inline-flex;\n  align-items: center;\n  gap: 4px;\n  margin-left: 8px;\n}\n.decisions_entryControls:empty {\n  display: none;\n}\n.decisions_options {\n  margin: 16px 0;\n  padding: 0;\n  border: 0.5px solid var(--dsw-alias-border-l2);\n  border-radius: var(--dsw-radius-md);\n  list-style: none;\n}\n.decisions_optionRow + .decisions_optionRow {\n  border-top: 0.5px solid var(--dsw-alias-border-l2);\n}\n.decisions_optionRow > form {\n  margin: 0;\n  padding: 10px 12px;\n  box-shadow: none;\n}\n.decisions_option {\n  display: flex;\n  align-items: flex-start;\n  gap: 8px;\n  box-sizing: border-box;\n  min-width: 0;\n  min-height: 44px;\n  padding: 10px 12px;\n  cursor: pointer;\n  -webkit-user-select: none;\n  user-select: none;\n}\n.decisions_option[aria-disabled=true] {\n  cursor: default;\n}\n.decisions_option[aria-busy=true] {\n  --dsh-scrollbar-thumb: var(--dsw-alias-scrollbar-bg-l2);\n  --dsh-scrollbar-thumb-hover: var(--dsw-alias-scrollbar-hover-l2);\n  background: var(--dsw-alias-interactive-bg-hover);\n}\n.decisions_option[data-dimmed=true] {\n  opacity: 0.45;\n}\n.decisions_letter {\n  display: inline-grid;\n  place-items: center;\n  flex: none;\n  font: var(--dsw-font-markdown-base);\n  font-weight: 600;\n}\n.decisions_letterText,\n.decisions_letterSpinner {\n  grid-area: 1 / 1;\n}\n.decisions_letter[data-loading=true] .decisions_letterText {\n  visibility: hidden;\n}\n.decisions_letterSpinner {\n  display: block;\n  width: 16px;\n  height: 16px;\n  color: var(--dsw-alias-label-secondary);\n  animation: decisions_spin 1s linear infinite;\n}\n@keyframes decisions_spin {\n  to {\n    transform: rotate(360deg);\n  }\n}\n@media (prefers-reduced-motion: reduce) {\n  .decisions_letterSpinner {\n    animation: none;\n  }\n}\n.decisions_optionText {\n  flex: 1;\n  min-width: 0;\n}\n.decisions_optionText > div {\n  margin: 0;\n}\n.decisions_options .decisions_optionRow .decisions_optionText .md-table-wide {\n  --dsh-table-min-width: 100%;\n  --dsh-table-max-width: 100%;\n  clear: none;\n  width: auto;\n  max-width: 100%;\n  margin-left: 0;\n  padding-left: 0;\n}\n.decisions_option:focus-visible,\n.decisions_markerButton:focus-visible {\n  outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color);\n  outline-offset: -2px;\n}\n.decisions_markerButton {\n  display: block;\n  box-sizing: border-box;\n  width: 100%;\n  margin: 16px 0;\n  padding: 0;\n  border: 0;\n  background: none;\n  color: var(--dsw-alias-label-secondary);\n  font: var(--dsw-font-markdown-base);\n  text-align: start;\n  overflow-wrap: anywhere;\n}\n.decisions_markerButton {\n  display: flex;\n  align-items: center;\n  gap: 6px;\n  cursor: pointer;\n}\n.decisions_undo {\n  flex: none;\n}\n.decisions_markerButton:disabled {\n  cursor: default;\n}\n.decisions_markerButton[data-retracting=true] {\n  opacity: 0.72;\n}\n.decisions_item > .decisions_notice {\n  margin: 16px 0;\n}\n@media (hover: hover) {\n  .decisions_option:not([aria-disabled=true]):hover {\n    background: var(--dsw-alias-interactive-bg-hover);\n  }\n  .decisions_markerButton:not(:disabled):hover {\n    color: var(--dsw-alias-label-primary);\n  }\n}\n@media (pointer: coarse) {\n  .decisions_itemControls {\n    margin-top: -8px;\n    margin-bottom: -8px;\n  }\n  .decisions_entryControls {\n    margin-top: -10px;\n    margin-bottom: -10px;\n  }\n  .decisions_markerButton {\n    min-height: 44px;\n  }\n}\n.decisions_root :focus {\n  scroll-margin-bottom: calc(var(--dsh-composer-height, 0px) + 12px);\n}\n.decisions_column {\n  position: relative;\n}\n.decisions_title > div {\n  margin-top: 0;\n}\n@media (hover: hover) {\n  .decisions_column[data-titled] > .decisions_toolbar {\n    position: absolute;\n    top: 10px;\n    right: 0;\n    z-index: 1;\n    margin: 0;\n    opacity: 0;\n  }\n  .decisions_column[data-titled][data-title-hover] > .decisions_toolbar,\n  .decisions_column[data-titled] > .decisions_toolbar:hover,\n  .decisions_column[data-titled] > .decisions_toolbar:focus-within {\n    opacity: 1;\n  }\n}\n\n/* src/client/shared/ArchiveButton.module.css */\n.ArchiveButton_control {\n  display: inline-flex;\n  box-sizing: border-box;\n  flex: none;\n  align-items: center;\n  justify-content: center;\n  width: 24px;\n  height: 24px;\n  padding: 4px;\n  border: 0;\n  border-radius: var(--dsw-radius-sm);\n  background: transparent;\n  color: var(--dsw-alias-label-secondary);\n  cursor: pointer;\n}\n.ArchiveButton_control svg {\n  display: block;\n  width: 16px;\n  height: 16px;\n}\n.ArchiveButton_control:focus-visible {\n  outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color);\n  outline-offset: 1px;\n  color: var(--dsw-alias-label-primary);\n}\n.ArchiveButton_control:disabled {\n  cursor: default;\n}\n.ArchiveButton_spinner {\n  animation: ArchiveButton_spin 1s linear infinite;\n}\n@keyframes ArchiveButton_spin {\n  to {\n    transform: rotate(360deg);\n  }\n}\n@media (prefers-reduced-motion: reduce) {\n  .ArchiveButton_spinner {\n    animation: none;\n  }\n}\n@media (hover: hover) {\n  .ArchiveButton_control:hover {\n    color: var(--dsw-alias-label-primary);\n  }\n}\n@media (pointer: coarse) {\n  .ArchiveButton_control {\n    width: 44px;\n    height: 44px;\n    min-height: 44px;\n    padding: 14px;\n  }\n}\n\n/* src/client/shared/WaitingStatus.module.css */\n.WaitingStatus_waitRow {\n  margin: 16px 0;\n  color: var(--dsw-alias-label-tertiary);\n  font: var(--dsw-font-markdown-base);\n}\n\n/* src/client/qa/qa.module.css */\n.qa_root {\n  display: flex;\n  flex-direction: column;\n  box-sizing: border-box;\n  height: 100%;\n  min-height: 0;\n  padding-bottom: calc(var(--dsh-composer-height, 152px) + 8px);\n  overflow: hidden;\n  color: var(--dsw-alias-label-primary);\n  font: var(--dsw-font-xs-13);\n}\n.qa_scroll {\n  box-sizing: border-box;\n  flex: 1;\n  min-height: 0;\n  padding: 12px 0 16px;\n  overflow-x: clip;\n  overflow-y: auto;\n  container-type: inline-size;\n  scroll-padding-bottom: calc(var(--dsh-composer-height, 0px) + 12px);\n  --decisions-table-edge: 12px;\n  --decisions-table-column: var(--dsh-chat-content-width, 100cqw);\n  --decisions-table-right-inset: 0px;\n}\n.qa_scroll [data-item-document] [data-item-document] {\n  --decisions-table-right-inset: 12px;\n}\n.qa_column {\n  box-sizing: border-box;\n  width: 100%;\n  max-width: calc(var(--dsh-chat-content-width) + 24px);\n  min-width: 0;\n  margin: 0 auto;\n}\n.qa_chrome {\n  padding: 0 12px;\n}\n.qa_toolbar {\n  display: flex;\n  margin-bottom: 8px;\n  flex-wrap: wrap;\n  align-items: center;\n  gap: 8px;\n}\n.qa_notice {\n  --dsh-scrollbar-thumb: var(--dsw-alias-scrollbar-bg-l2);\n  --dsh-scrollbar-thumb-hover: var(--dsw-alias-scrollbar-hover-l2);\n  margin: 0 0 8px;\n  padding: 8px 12px;\n  border: 0.5px solid var(--dsw-alias-border-l2);\n  border-radius: var(--dsw-radius-md);\n  background: var(--dsw-alias-bg-layer-2);\n  color: var(--dsw-alias-label-secondary);\n  overflow-wrap: anywhere;\n}\n.qa_button {\n  min-height: 28px;\n  padding: 0 12px;\n  border: 0.5px solid var(--dsw-alias-border-l2);\n  border-radius: var(--dsw-radius-md);\n  background: none;\n  color: var(--dsw-alias-label-primary);\n  font: var(--dsw-font-xs-13);\n  cursor: pointer;\n}\n.qa_button:focus-visible {\n  outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color);\n  outline-offset: 2px;\n}\n@media (hover: hover) {\n  .qa_button:hover {\n    background: var(--dsw-alias-interactive-bg-hover);\n  }\n}\n@media (pointer: coarse) {\n  .qa_button {\n    min-height: 44px;\n  }\n}\n.qa_skeleton {\n  height: 72px;\n  margin-bottom: 12px;\n  border-radius: var(--dsw-radius-md);\n  background: var(--dsw-alias-bg-layer-2);\n}\n.qa_item {\n  position: relative;\n  min-width: 0;\n}\n.qa_pendingAsk {\n  min-width: 0;\n  color: var(--dsw-alias-label-tertiary);\n}\n.qa_pendingAsk p {\n  color: var(--dsw-alias-label-tertiary);\n}\n.qa_pendingAsk strong {\n  color: var(--dsw-alias-label-secondary);\n}\n.qa_qaEntry,\n.qa_qaEntryWithControl {\n  position: relative;\n  min-width: 0;\n  clear: right;\n}\n.qa_qaEntryControls {\n  position: relative;\n  z-index: 1;\n  float: right;\n  display: inline-flex;\n  align-items: center;\n  gap: 4px;\n  margin-left: 8px;\n}\n.qa_qaEntryControls:empty {\n  display: none;\n}\n.qa_qaEntryWithControl > [data-archive-control],\n.qa_qaEntryWithControl > [data-archive-entry-control] {\n  position: relative;\n  z-index: 1;\n  float: right;\n  margin-left: 8px;\n}\n@media (pointer: coarse) {\n  .qa_qaEntryControls,\n  .qa_qaEntryWithControl > [data-archive-control],\n  .qa_qaEntryWithControl > [data-archive-entry-control] {\n    margin-top: -10px;\n    margin-bottom: -10px;\n  }\n}\n.qa_root :focus {\n  scroll-margin-bottom: calc(var(--dsh-composer-height, 0px) + 12px);\n}\n.qa_column {\n  position: relative;\n}\n.qa_title > div {\n  margin-top: 0;\n}\n@media (hover: hover) {\n  .qa_column[data-titled] > .qa_toolbar {\n    position: absolute;\n    top: 10px;\n    right: 0;\n    z-index: 1;\n    margin: 0;\n    opacity: 0;\n  }\n  .qa_column[data-titled][data-title-hover] > .qa_toolbar,\n  .qa_column[data-titled] > .qa_toolbar:hover,\n  .qa_column[data-titled] > .qa_toolbar:focus-within {\n    opacity: 1;\n  }\n}\n\n/* src/client/archive/archive.module.css */\n.archive_archive {\n  min-width: 0;\n  margin-top: 24px;\n  padding-top: 8px;\n  border-top: 0.5px solid var(--dsw-alias-border-l4);\n}\n.archive_followUpArchive {\n  min-width: 0;\n  margin: 12px 0;\n  padding-top: 4px;\n  border-top: 0.5px solid var(--dsw-alias-border-l4);\n}\n.archive_disclosure {\n  min-width: 0;\n  min-height: 28px;\n  padding: 4px 0;\n  border: 0;\n  background: transparent;\n  color: var(--dsw-alias-label-secondary);\n  font: inherit;\n  text-align: start;\n  overflow-wrap: anywhere;\n  cursor: pointer;\n}\n.archive_disclosure:focus-visible,\n.archive_recordToggle:focus-visible,\n.archive_action:focus-visible,\n.archive_more:focus-visible {\n  outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color);\n  outline-offset: 2px;\n}\n.archive_body {\n  min-width: 0;\n}\n.archive_itemControls {\n  position: relative;\n  z-index: 1;\n  float: right;\n  display: inline-flex;\n  align-items: center;\n  gap: 4px;\n  margin-left: 8px;\n}\n.archive_itemControls:empty {\n  display: none;\n}\n.archive_threadGroup {\n  min-width: 0;\n  margin-left: calc(var(--archive-depth, 0) * 20px);\n}\n.archive_threadTitle {\n  margin: 16px 0 8px;\n  font-size: 14px;\n  line-height: 22px;\n  font-weight: 500;\n  overflow-wrap: anywhere;\n}\n.archive_archiveRecord {\n  min-width: 0;\n  margin: 16px 0 32px;\n  border-bottom: 0.5px solid var(--dsw-alias-border-l4);\n}\n.archive_followUpRecord {\n  min-width: 0;\n  margin: 10px 0 16px;\n  border-bottom: 0.5px solid var(--dsw-alias-border-l4);\n}\n.archive_recordHeading {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: flex-start;\n  gap: 6px 10px;\n}\n.archive_recordToggle {\n  display: flex;\n  flex: 1;\n  flex-wrap: wrap;\n  gap: 7px;\n  box-sizing: border-box;\n  min-width: 160px;\n  min-height: 24px;\n  padding: 0;\n  border: 0;\n  color: inherit;\n  background: transparent;\n  font: inherit;\n  text-align: start;\n  overflow-wrap: anywhere;\n  cursor: pointer;\n}\n.archive_itemLabel {\n  flex: none;\n  font-weight: 500;\n}\n.archive_itemTitle {\n  min-width: 0;\n  overflow-wrap: anywhere;\n}\n.archive_action,\n.archive_more {\n  min-height: 28px;\n  padding: 3px 9px;\n  border: 0;\n  border-radius: var(--dsw-radius-md);\n  background: var(--dsw-alias-interactive-bg-hover);\n  color: var(--dsw-alias-label-secondary);\n  font: inherit;\n  font-size: 13px;\n  cursor: pointer;\n}\n.archive_action:disabled,\n.archive_more:disabled {\n  cursor: default;\n  opacity: 0.55;\n}\n.archive_reason,\n.archive_answerLine {\n  margin: 4px 0 8px;\n  color: var(--dsw-alias-label-secondary);\n  font-size: 13px;\n  overflow-wrap: anywhere;\n}\n.archive_notice {\n  margin: 8px 0;\n  color: var(--dsw-alias-label-secondary);\n  overflow-wrap: anywhere;\n}\n.archive_expanded {\n  min-width: 0;\n  margin-top: 10px;\n}\n.archive_skeleton {\n  height: 48px;\n  margin: 8px 0;\n  border-radius: var(--dsw-radius-md);\n  background: var(--dsw-alias-bg-layer-2);\n}\n@media (hover: hover) {\n  .archive_disclosure:hover,\n  .archive_action:hover,\n  .archive_more:hover {\n    color: var(--dsw-alias-label-primary);\n  }\n}\n@media (pointer: coarse) {\n  .archive_recordHeading > .archive_action:last-child {\n    flex-shrink: 0;\n    margin-inline-start: auto;\n  }\n  .archive_disclosure,\n  .archive_recordToggle,\n  .archive_action,\n  .archive_more {\n    min-height: 44px;\n  }\n  .archive_threadGroup {\n    margin-left: calc(var(--archive-depth, 0) * 10px);\n  }\n}\n@media (max-width: 480px) {\n  .archive_recordToggle {\n    min-width: 0;\n    flex-basis: 100%;\n  }\n}\n\n/* src/client/shared/InlineInput.module.css */\n.InlineInput_box {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: flex-end;\n  gap: 8px;\n  min-width: 0;\n  margin: 16px 0;\n  box-shadow: 0 0.5px 0 var(--dsw-alias-border-l2);\n  scroll-margin-bottom: calc(var(--dsh-composer-height, 0px) + 12px);\n}\nli > .InlineInput_box {\n  margin: 0;\n}\n.InlineInput_box:focus-within {\n  box-shadow: 0 0.5px 0 var(--dsw-alias-state-business-primary);\n}\n.InlineInput_box[data-dimmed=true] {\n  opacity: 0.45;\n}\n.InlineInput_box[data-sending=true] .InlineInput_area {\n  color: var(--dsw-alias-label-secondary);\n  opacity: 0.7;\n}\n.InlineInput_area {\n  box-sizing: border-box;\n  flex: 1;\n  min-width: 0;\n  max-height: 12em;\n  margin: 0;\n  padding: 0;\n  border: 0;\n  outline: none;\n  resize: none;\n  background: none;\n  color: var(--dsw-alias-label-primary);\n  font: var(--dsw-font-markdown-base);\n}\n.InlineInput_area::placeholder {\n  color: var(--dsw-alias-label-tertiary);\n}\n@media (pointer: coarse) {\n  .InlineInput_area {\n    padding-block: 10px;\n    font-size: 16px;\n  }\n}\n.InlineInput_send {\n  display: inline-flex;\n  flex: none;\n  align-items: center;\n  justify-content: center;\n  width: 24px;\n  height: 24px;\n  padding: 0;\n  border: 0;\n  border-radius: var(--dsw-radius-sm);\n  background: none;\n  color: var(--dsw-alias-state-business-primary);\n  cursor: pointer;\n}\n.InlineInput_send:disabled {\n  color: var(--dsw-alias-label-tertiary);\n  cursor: default;\n}\n.InlineInput_box[data-sending=true] .InlineInput_send {\n  color: var(--dsw-alias-label-secondary);\n}\n.InlineInput_spinner {\n  display: block;\n  width: 16px;\n  height: 16px;\n  animation: InlineInput_spin 1s linear infinite;\n}\n@keyframes InlineInput_spin {\n  to {\n    transform: rotate(360deg);\n  }\n}\n@media (prefers-reduced-motion: reduce) {\n  .InlineInput_spinner {\n    animation: none;\n  }\n}\n.InlineInput_send:focus-visible {\n  outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color);\n  outline-offset: 2px;\n}\n@media (pointer: coarse) {\n  .InlineInput_send {\n    width: 44px;\n    height: 44px;\n  }\n}\n\n/* src/client/shared/ComposerVoiceInput.module.css */\n.ComposerVoiceInput_micButton {\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  width: 32px;\n  height: 32px;\n  padding: 0;\n  border: 0;\n  border-radius: 50%;\n  corner-shape: round;\n  flex: none;\n  background: transparent;\n  color: var(--dsw-alias-label-secondary);\n  cursor: pointer;\n}\n.ComposerVoiceInput_micButton:disabled {\n  opacity: 0.4;\n  cursor: not-allowed;\n}\n.ComposerVoiceInput_micButton:focus-visible,\n.ComposerVoiceInput_roundButton:focus-visible {\n  outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color);\n  outline-offset: 2px;\n}\n@media (hover: hover) {\n  .ComposerVoiceInput_micButton:hover:not(:disabled) {\n    background: var(--dsw-alias-interactive-bg-hover);\n    color: var(--dsw-alias-label-primary);\n  }\n}\n.ComposerVoiceInput_micAnchor {\n  display: inline-flex;\n  flex: none;\n}\n.ComposerVoiceInput_spinner {\n  display: block;\n  width: 16px;\n  height: 16px;\n  animation: ComposerVoiceInput_composer-dictate-spin 1s linear infinite;\n}\n@keyframes ComposerVoiceInput_composer-dictate-spin {\n  to {\n    transform: rotate(360deg);\n  }\n}\n@media (prefers-reduced-motion: reduce) {\n  .ComposerVoiceInput_spinner {\n    animation: none;\n  }\n}\n.ComposerVoiceInput_captureRow {\n  display: flex;\n  align-items: center;\n  gap: 12px;\n  width: 100%;\n  min-width: 0;\n  min-height: 34px;\n}\n.ComposerVoiceInput_roundButton {\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  width: 32px;\n  height: 32px;\n  padding: 0;\n  border: 0;\n  border-radius: 50%;\n  corner-shape: round;\n  flex: none;\n  background: var(--dsw-specific-selector);\n  color: var(--dsw-alias-label-primary);\n  cursor: pointer;\n}\n.ComposerVoiceInput_roundButton:disabled {\n  opacity: 0.4;\n  cursor: not-allowed;\n}\n@media (hover: hover) {\n  .ComposerVoiceInput_roundButton:hover:not(:disabled) {\n    background: var(--dsw-alias-interactive-bg-hover-solid);\n  }\n}\n.ComposerVoiceInput_activityMessage {\n  display: flex;\n  align-items: center;\n  gap: 8px;\n  flex: 1;\n  min-width: 0;\n  font-size: 12px;\n  color: var(--dsw-alias-state-error-primary);\n  overflow: hidden;\n  white-space: nowrap;\n  text-overflow: ellipsis;\n}\n.ComposerVoiceInput_inlineAction {\n  flex: none;\n}\n\n/* src/client/on-the-go/on-the-go.module.css */\n.on_the_go_otgRoot {\n  position: relative;\n  display: flex;\n  flex-direction: column;\n  box-sizing: border-box;\n  width: 100%;\n  height: 100%;\n  min-width: 0;\n  min-height: 0;\n  overflow: hidden;\n  padding: clamp(4px, 1.2vh, 12px) clamp(6px, 2vw, 16px) calc(var(--dsh-composer-height, 0px) + clamp(4px, 1.2vh, 10px));\n  color: var(--dsw-alias-label-primary);\n  background: var(--dsw-alias-bg-base);\n  line-height: 1.25;\n}\n.on_the_go_modeBtn,\n.on_the_go_threadJump,\n.on_the_go_peekBtn,\n.on_the_go_playBar,\n.on_the_go_continuousBtn,\n.on_the_go_dropBtn,\n.on_the_go_playOrb,\n.on_the_go_letterTile,\n.on_the_go_voiceBtn,\n.on_the_go_quietRow {\n  -webkit-user-select: none;\n  user-select: none;\n  -webkit-touch-callout: none;\n}\n.on_the_go_globalWrap {\n  display: flex;\n  flex-direction: column;\n  flex: 1 1 0;\n  width: 100%;\n  height: 100%;\n  min-width: 0;\n  min-height: 0;\n  overflow: hidden;\n  gap: clamp(6px, 1.4vh, 12px);\n  line-height: 1.25;\n}\n.on_the_go_modeBar {\n  flex: none;\n  display: grid;\n  grid-template-columns: repeat(3, minmax(0, 1fr));\n  gap: 4px;\n  width: 100%;\n  max-width: 560px;\n  margin: 0 auto;\n  padding: 4px;\n  border-radius: 14px;\n  background: var(--dsw-alias-bg-module-platform, var(--dsw-alias-bg-layer-2));\n  border: 0.5px solid var(--dsw-alias-border-l2);\n  box-sizing: border-box;\n}\n.on_the_go_modeBtn {\n  display: flex;\n  align-items: center;\n  justify-content: center;\n  gap: 6px;\n  min-width: 0;\n  min-height: clamp(34px, 5.8vh, 46px);\n  padding: 0 8px;\n  border: 0;\n  border-radius: 10px;\n  background: transparent;\n  color: var(--dsw-alias-label-secondary);\n  font-size: clamp(13px, 2vw, 15px);\n  font-weight: 500;\n  white-space: nowrap;\n  cursor: pointer;\n}\n.on_the_go_modeBtnActive {\n  background: var(--dsw-alias-brand-primary);\n  color: var(--dsw-alias-label-primary-foreground, var(--dsw-alias-label-on-color));\n}\n.on_the_go_modeCount {\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  min-height: 20px;\n  padding: 2px 8px;\n  border-radius: 999px;\n  corner-shape: round;\n  font-size: 12px;\n  line-height: 1;\n  font-variant-numeric: tabular-nums;\n  background: color-mix(in srgb, currentColor 14%, transparent);\n}\n.on_the_go_otgDeck {\n  position: relative;\n  display: flex;\n  flex-direction: column;\n  flex: 1 1 0;\n  width: 100%;\n  height: 100%;\n  min-width: 0;\n  min-height: 0;\n  overflow: hidden;\n  outline: none;\n  gap: clamp(4px, 1.2vh, 10px);\n  container-name: on_the_go_otg;\n  container-type: size;\n}\n.on_the_go_archivedBanner {\n  flex: none;\n  width: 100%;\n  max-width: 680px;\n  margin: 0 auto;\n  padding: 6px 12px;\n  box-sizing: border-box;\n  border-radius: 12px;\n  background: var(--dsw-alias-bg-layer-2);\n  border: 0.5px solid var(--dsw-alias-border-l2);\n  font-size: 12px;\n  text-align: center;\n  color: var(--dsw-alias-label-secondary);\n}\n.on_the_go_errorBanner {\n  flex: none;\n  width: 100%;\n  max-width: 680px;\n  margin: 0 auto;\n  padding: 6px 12px;\n  box-sizing: border-box;\n  border-radius: 12px;\n  background: var(--dsw-alias-bg-layer-2);\n  border: 0.5px solid color-mix(in srgb, var(--dsw-alias-state-error-primary, #dc2626) 42%, transparent);\n  font-size: 12px;\n  text-align: center;\n  color: var(--dsw-alias-state-error-primary, #dc2626);\n}\n.on_the_go_swipeViewport {\n  position: relative;\n  flex: 1 1 0;\n  width: 100%;\n  min-width: 0;\n  min-height: 0;\n  overflow: hidden;\n  touch-action: pan-y;\n  overscroll-behavior-x: contain;\n}\n.on_the_go_swipeTrack {\n  position: relative;\n  width: 100%;\n  height: 100%;\n  will-change: transform;\n}\n.on_the_go_swipeTrackAnimating {\n  transition: transform 240ms cubic-bezier(0.22, 1, 0.36, 1);\n}\n.on_the_go_swipeSlide {\n  position: absolute;\n  inset: 0;\n  display: flex;\n  flex-direction: column;\n  min-width: 0;\n  min-height: 0;\n  overflow: hidden;\n}\n.on_the_go_swipeSlideExitUp {\n  pointer-events: none;\n  will-change: transform, opacity;\n  animation: on_the_go_otgExitUp 380ms cubic-bezier(0.4, 0, 0.8, 0.35) forwards;\n}\n.on_the_go_swipeSlideExitDown {\n  pointer-events: none;\n  will-change: transform, opacity;\n  animation: on_the_go_otgExitDown 380ms cubic-bezier(0.38, 0, 0.78, 0.45) forwards;\n}\n.on_the_go_swipeSlideEnterRight {\n  pointer-events: none;\n  will-change: transform;\n  animation: on_the_go_otgEnterFromRight 280ms cubic-bezier(0.22, 1, 0.36, 1) both;\n}\n.on_the_go_swipeSlideEnterLeft {\n  pointer-events: none;\n  will-change: transform;\n  animation: on_the_go_otgEnterFromLeft 280ms cubic-bezier(0.22, 1, 0.36, 1) both;\n}\n.on_the_go_swipeSlideEnterEmpty {\n  pointer-events: none;\n  will-change: transform, opacity;\n  animation: on_the_go_otgEnterEmpty 240ms cubic-bezier(0.22, 1, 0.36, 1) both;\n}\n@keyframes on_the_go_otgExitUp {\n  0% {\n    transform: translate3d(0, 0, 0);\n    opacity: 1;\n  }\n  28% {\n    transform: translate3d(0, -18px, 0);\n    opacity: 1;\n  }\n  72% {\n    transform: translate3d(0, -58%, 0);\n    opacity: 0.88;\n  }\n  100% {\n    transform: translate3d(0, -108%, 0);\n    opacity: 0;\n  }\n}\n@keyframes on_the_go_otgExitDown {\n  0% {\n    transform: translate3d(0, 0, 0) scale(1);\n    opacity: 1;\n  }\n  70% {\n    transform: translate3d(0, 60%, 0) scale(0.97);\n    opacity: 0.88;\n  }\n  100% {\n    transform: translate3d(0, 108%, 0) scale(0.95);\n    opacity: 0;\n  }\n}\n@keyframes on_the_go_otgEnterFromRight {\n  0% {\n    transform: translate3d(calc(100% + 16px), 0, 0);\n  }\n  100% {\n    transform: translate3d(0, 0, 0);\n  }\n}\n@keyframes on_the_go_otgEnterFromLeft {\n  0% {\n    transform: translate3d(calc(-100% - 16px), 0, 0);\n  }\n  100% {\n    transform: translate3d(0, 0, 0);\n  }\n}\n@keyframes on_the_go_otgEnterEmpty {\n  0% {\n    opacity: 0;\n    transform: scale(0.96);\n  }\n  100% {\n    opacity: 1;\n    transform: scale(1);\n  }\n}\n.on_the_go_swipeSlidePrev {\n  left: calc(-100% - 16px);\n  right: calc(100% + 16px);\n}\n.on_the_go_swipeSlideNext {\n  left: calc(100% + 16px);\n  right: calc(-100% - 16px);\n}\n.on_the_go_swipeSlidePreview {\n  pointer-events: none;\n}\n.on_the_go_otgDeck[data-otg-swiping=true] .on_the_go_slideInner {\n  pointer-events: none;\n}\n.on_the_go_slideInner {\n  display: flex;\n  flex-direction: column;\n  flex: 1 1 0;\n  width: 100%;\n  max-width: 680px;\n  height: 100%;\n  min-width: 0;\n  min-height: 0;\n  margin: 0 auto;\n  padding: 4px 5px;\n  box-sizing: border-box;\n  gap: clamp(6px, 1.6cqh, 14px);\n  overflow: hidden;\n}\n.on_the_go_slideFrame {\n  position: relative;\n  display: flex;\n  flex-direction: column;\n  flex: 1 1 0;\n  min-width: 0;\n  min-height: 0;\n  overflow: visible;\n}\n.on_the_go_metaBar {\n  flex: none;\n  display: flex;\n  flex-wrap: nowrap;\n  align-items: center;\n  justify-content: space-between;\n  gap: 8px;\n  min-width: 0;\n  min-height: 0;\n}\n.on_the_go_badgeGroup {\n  display: flex;\n  flex-wrap: nowrap;\n  align-items: center;\n  gap: 6px;\n  flex: 1 1 0;\n  min-width: 0;\n  overflow: hidden;\n}\n.on_the_go_kindBadge {\n  flex: none;\n  display: inline-flex;\n  align-items: center;\n  gap: 5px;\n  min-height: 24px;\n  padding: 3px 10px;\n  box-sizing: border-box;\n  border-radius: 999px;\n  corner-shape: round;\n  font-size: clamp(11px, min(3cqw, 2.2cqh), 12px);\n  font-weight: 500;\n  line-height: 1;\n  white-space: nowrap;\n  background: var(--dsw-alias-bg-module-platform, var(--dsw-alias-bg-layer-2));\n  color: var(--dsw-alias-label-secondary);\n}\n.on_the_go_urgentBadge {\n  background: color-mix(in srgb, #e56a17 16%, transparent);\n  color: #c2510a;\n}\n[data-ds-dark-theme] .on_the_go_urgentBadge {\n  background: color-mix(in srgb, #fb923c 18%, transparent);\n  color: #fb923c;\n}\n.on_the_go_agentRunningBadge {\n  background: color-mix(in srgb, var(--dsw-alias-brand-primary, #4176e6) 14%, transparent);\n  color: var(--dsw-alias-brand-primary, #4176e6);\n}\n.on_the_go_agentStatusDot {\n  flex: none;\n  width: 6px;\n  height: 6px;\n  border-radius: 999px;\n  corner-shape: round;\n  background: var(--dsw-alias-label-tertiary);\n}\n.on_the_go_agentStatusDotRun {\n  background: var(--dsw-alias-brand-primary, #4176e6);\n}\n.on_the_go_detachedPillIcon {\n  flex: none;\n  display: inline-flex;\n  align-items: center;\n  color: var(--dsw-alias-label-secondary);\n}\n.on_the_go_detachedPillIcon svg {\n  width: 12px;\n  height: 12px;\n}\n.on_the_go_followUpBadge {\n  flex: none;\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  min-width: 22px;\n  height: 22px;\n  padding: 0 6px;\n  box-sizing: border-box;\n  border-radius: 999px;\n  corner-shape: round;\n  background: #dc2626;\n  color: #ffffff;\n  font-size: 12px;\n  font-weight: 700;\n  font-variant-numeric: tabular-nums;\n  line-height: 1;\n}\n.on_the_go_metaActions {\n  flex: none;\n  display: inline-flex;\n  align-items: center;\n  gap: 4px;\n}\n.on_the_go_threadJump {\n  flex: 0 1 auto;\n  display: inline-flex;\n  align-items: center;\n  min-width: 0;\n  max-width: 100%;\n  min-height: clamp(26px, 4.5cqh, 32px);\n  padding: 0;\n  border: 0;\n  background: transparent;\n  color: var(--dsw-alias-label-secondary);\n  font-size: clamp(11px, min(3cqw, 2.2cqh), 12px);\n  cursor: pointer;\n}\n.on_the_go_threadJumpPill {\n  display: inline-flex;\n  align-items: center;\n  gap: 4px;\n  min-width: 0;\n  max-width: 100%;\n  min-height: 24px;\n  padding: 3px 10px;\n  box-sizing: border-box;\n  border: 0.5px solid var(--dsw-alias-border-l2);\n  border-radius: 999px;\n  corner-shape: round;\n  background: var(--dsw-alias-bg-layer-2);\n  line-height: 1;\n  overflow: hidden;\n}\n.on_the_go_threadJumpText {\n  min-width: 0;\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n}\n.on_the_go_threadJumpArrow {\n  flex: none;\n  line-height: 1;\n}\n.on_the_go_peekBtn {\n  flex: none;\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  min-height: clamp(28px, 4.8cqh, 36px);\n  padding: 0 10px;\n  border: 0;\n  border-radius: 10px;\n  background: transparent;\n  color: var(--dsw-alias-brand-primary-new-colorprimary-new-color, #4176e6);\n  font-size: clamp(12px, min(3.2cqw, 2.4cqh), 13px);\n  font-weight: 500;\n  line-height: 1;\n  white-space: nowrap;\n  cursor: pointer;\n}\n.on_the_go_decisionBody {\n  display: grid;\n  flex: 1 1 0;\n  min-width: 0;\n  min-height: 0;\n  grid-template-columns: minmax(0, 1fr);\n  grid-template-rows: auto auto minmax(0, 1fr) auto;\n  grid-template-areas: \"summary\" \"play\" \"tiles\" \"voice\";\n  gap: clamp(6px, 1.8cqh, 14px);\n}\n.on_the_go_orbBody {\n  display: grid;\n  flex: 1 1 0;\n  min-width: 0;\n  min-height: 0;\n  grid-template-columns: minmax(0, 1fr);\n  grid-template-rows: auto minmax(0, 1fr) auto;\n  grid-template-areas: \"summary\" \"orb\" \"voice\";\n  gap: clamp(6px, 2cqh, 14px);\n}\n.on_the_go_heroSummary {\n  grid-area: summary;\n  margin: 0;\n  font-size: clamp(16px, min(5.4cqw, 4.6cqh), 32px);\n  line-height: 1.18;\n  font-weight: 500;\n  letter-spacing: -0.02em;\n  color: var(--dsw-alias-label-primary);\n  overflow-wrap: anywhere;\n  display: -webkit-box;\n  -webkit-box-orient: vertical;\n  -webkit-line-clamp: 3;\n  overflow: hidden;\n}\n.on_the_go_heroCentered {\n  text-align: center;\n}\n.on_the_go_peekOverlay {\n  position: absolute;\n  inset: 0;\n  z-index: 15;\n  overflow-y: auto;\n  padding: 12px 14px;\n  border: 0.5px solid var(--dsw-alias-border-l2);\n  border-radius: 14px;\n  background: var(--dsw-alias-bg-layer-2);\n  box-sizing: border-box;\n  touch-action: pan-y;\n}\n.on_the_go_playSlot {\n  grid-area: play;\n  display: flex;\n  align-items: stretch;\n  gap: clamp(6px, 1.8cqw, 10px);\n  min-width: 0;\n  min-height: 0;\n}\n.on_the_go_playBar {\n  flex: 1 1 0;\n  display: flex;\n  align-items: center;\n  justify-content: center;\n  gap: 8px;\n  width: 100%;\n  height: clamp(40px, 8.2cqh, 56px);\n  min-width: 0;\n  min-height: 0;\n  padding: 0 16px;\n  border: 0;\n  border-radius: clamp(12px, 2.5cqmin, 16px);\n  background: var(--dsw-alias-brand-primary-new-colorprimary-new-color, #4176e6);\n  color: #ffffff;\n  font-size: clamp(13px, min(3.8cqw, 3cqh), 16px);\n  font-weight: 500;\n  cursor: pointer;\n}\n.on_the_go_continuousBtn {\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  padding: 0;\n  border: 1.5px solid var(--dsw-alias-border-l2);\n  background: var(--dsw-alias-button-ghost-active-fill, var(--dsw-alias-bg-module-platform));\n  color: var(--dsw-alias-label-secondary);\n  box-sizing: border-box;\n  cursor: pointer;\n  transition:\n    background-color 140ms ease,\n    border-color 140ms ease,\n    color 140ms ease,\n    box-shadow 140ms ease;\n}\n.on_the_go_continuousBtn:disabled {\n  opacity: 0.45;\n  cursor: default;\n}\n.on_the_go_continuousBtnActive {\n  border-color: var(--dsw-alias-brand-primary-new-colorprimary-new-color, #4176e6);\n  background: color-mix(in srgb, #4176e6 14%, var(--dsw-alias-bg-layer-2));\n  color: var(--dsw-alias-brand-primary-new-colorprimary-new-color, #4176e6);\n  box-shadow: 0 0 0 2px color-mix(in srgb, #4176e6 20%, transparent);\n}\n[data-ds-dark-theme] .on_the_go_continuousBtnActive {\n  background: color-mix(in srgb, #4176e6 24%, var(--dsw-alias-bg-layer-2));\n  border-color: #6b9df2;\n  color: #8ab4f8;\n  box-shadow: 0 0 0 2px color-mix(in srgb, #6b9df2 24%, transparent);\n}\n.on_the_go_continuousOrbBtn {\n  position: absolute;\n  top: 0;\n  left: 0;\n  width: clamp(44px, min(19cqw, 12cqh), 80px);\n  height: clamp(44px, min(19cqw, 12cqh), 80px);\n  border-radius: clamp(12px, 2.4cqmin, 16px);\n}\n.on_the_go_continuousBarBtn {\n  flex: none;\n  width: clamp(40px, 8.2cqh, 56px);\n  height: clamp(40px, 8.2cqh, 56px);\n  border-radius: clamp(12px, 2.5cqmin, 16px);\n}\n.on_the_go_playBarPlaying {\n  background: var(--dsw-alias-brand-primary);\n  color: var(--dsw-alias-label-primary-foreground, #ffffff);\n}\n.on_the_go_playBar:disabled {\n  opacity: 0.5;\n  cursor: default;\n}\n.on_the_go_orbStage {\n  position: relative;\n  grid-area: orb;\n  display: flex;\n  flex-direction: column;\n  align-items: center;\n  justify-content: center;\n  min-width: 0;\n  min-height: 0;\n  padding: clamp(6px, 2cqh, 16px) 0;\n  gap: clamp(12px, 3.4cqmin, 24px);\n}\n.on_the_go_dropBtn {\n  position: absolute;\n  top: 0;\n  right: 0;\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  width: clamp(44px, min(19cqw, 12cqh), 80px);\n  height: clamp(44px, min(19cqw, 12cqh), 80px);\n  padding: 0;\n  border: 1.5px solid var(--dsw-alias-border-l2);\n  border-radius: clamp(12px, 2.4cqmin, 16px);\n  background: var(--dsw-alias-button-ghost-active-fill, var(--dsw-alias-bg-module-platform));\n  color: var(--dsw-alias-label-primary);\n  box-sizing: border-box;\n  cursor: pointer;\n  transition:\n    background-color 140ms ease,\n    border-color 140ms ease,\n    color 140ms ease;\n}\n.on_the_go_dropBtn:disabled {\n  opacity: 0.45;\n  cursor: default;\n}\n.on_the_go_dropIcon {\n  width: clamp(20px, min(7cqw, 5cqh), 30px);\n  height: clamp(20px, min(7cqw, 5cqh), 30px);\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  flex: none;\n}\n.on_the_go_playOrb {\n  flex: none;\n  display: flex;\n  flex-direction: column;\n  align-items: center;\n  justify-content: center;\n  gap: 4px;\n  width: clamp(60px, min(28cqw, 30cqh), 136px);\n  height: clamp(60px, min(28cqw, 30cqh), 136px);\n  aspect-ratio: 1;\n  padding: 0;\n  box-sizing: border-box;\n  border: 0;\n  border-radius: 50%;\n  corner-shape: round;\n  background: var(--dsw-alias-brand-primary-new-colorprimary-new-color, #4176e6);\n  color: #ffffff;\n  box-shadow: 0 0 0 clamp(6px, 2.2cqmin, 14px) color-mix(in srgb, #4176e6 14%, transparent);\n  cursor: pointer;\n}\n.on_the_go_playOrbPlaying {\n  background: var(--dsw-alias-brand-primary);\n  color: var(--dsw-alias-label-primary-foreground, #ffffff);\n  box-shadow: 0 0 0 clamp(8px, 3cqmin, 18px) color-mix(in srgb, #4176e6 22%, transparent);\n}\n.on_the_go_playOrb:disabled {\n  opacity: 0.45;\n  box-shadow: none;\n  cursor: default;\n}\n.on_the_go_orbLabel {\n  font-size: clamp(11px, min(3cqw, 2.4cqh), 13px);\n  font-weight: 500;\n  color: var(--dsw-alias-label-secondary);\n}\n.on_the_go_tileGrid {\n  grid-area: tiles;\n  display: grid;\n  grid-template-columns: repeat(2, minmax(0, 1fr));\n  grid-auto-rows: minmax(0, 1fr);\n  gap: clamp(6px, 1.6cqmin, 12px);\n  min-width: 0;\n  min-height: 0;\n  height: 100%;\n}\n.on_the_go_tileGrid[data-otg-tiles=\"3\"] .on_the_go_customTile,\n.on_the_go_tileGrid[data-otg-tiles=\"5\"] .on_the_go_customTile,\n.on_the_go_tileGrid[data-otg-tiles=\"7\"] .on_the_go_customTile,\n.on_the_go_tileGrid[data-otg-tiles=\"10\"] .on_the_go_customTile {\n  grid-column: 1 / -1;\n}\n.on_the_go_tileGrid[data-otg-tiles=\"8\"] .on_the_go_customTile,\n.on_the_go_tileGrid[data-otg-tiles=\"11\"] .on_the_go_customTile {\n  grid-column: span 2;\n}\n.on_the_go_tileGrid:not([data-otg-tiles=\"1\"]):not([data-otg-tiles=\"2\"]):not([data-otg-tiles=\"3\"]):not([data-otg-tiles=\"4\"]):not([data-otg-tiles=\"5\"]) {\n  grid-template-columns: repeat(3, minmax(0, 1fr));\n}\n.on_the_go_letterTile {\n  position: relative;\n  display: flex;\n  flex-direction: column;\n  align-items: center;\n  justify-content: center;\n  min-width: 0;\n  min-height: 0;\n  height: 100%;\n  padding: clamp(4px, 1.4cqh, 12px) clamp(6px, 1.5cqw, 10px);\n  border: 1.5px solid var(--dsw-alias-border-l2);\n  border-radius: clamp(12px, 2.8cqmin, 18px);\n  background: var(--dsw-alias-bg-layer-2);\n  color: var(--dsw-alias-label-primary);\n  cursor: pointer;\n  gap: clamp(2px, 0.8cqh, 6px);\n  overflow: hidden;\n  box-sizing: border-box;\n}\n.on_the_go_letterTileRec {\n  border-color: var(--dsw-alias-brand-primary-new-colorprimary-new-color, #4176e6);\n  background: color-mix(in srgb, #4176e6 8%, var(--dsw-alias-bg-layer-2));\n}\n.on_the_go_letterTileSpeaking {\n  border-color: var(--dsw-alias-brand-primary-new-colorprimary-new-color, #4176e6);\n  background: color-mix(in srgb, #4176e6 16%, var(--dsw-alias-bg-layer-2));\n  box-shadow: inset 0 0 0 0.5px var(--dsw-alias-brand-primary-new-colorprimary-new-color, #4176e6), 0 0 0 2px color-mix(in srgb, #4176e6 26%, transparent);\n  animation: on_the_go_otgTilePulse 1.1s ease-in-out infinite;\n}\n.on_the_go_letterTilePaused {\n  border-color: var(--dsw-alias-brand-primary-new-colorprimary-new-color, #4176e6);\n  background: color-mix(in srgb, #4176e6 10%, var(--dsw-alias-bg-layer-2));\n  box-shadow: inset 0 0 0 0.5px color-mix(in srgb, var(--dsw-alias-brand-primary-new-colorprimary-new-color, #4176e6) 70%, transparent);\n  transition:\n    background-color 260ms cubic-bezier(0.22, 1, 0.36, 1),\n    border-color 260ms cubic-bezier(0.22, 1, 0.36, 1),\n    box-shadow 260ms cubic-bezier(0.22, 1, 0.36, 1);\n}\n[data-ds-dark-theme] .on_the_go_letterTileSpeaking {\n  background: color-mix(in srgb, #4176e6 22%, var(--dsw-alias-bg-layer-2));\n}\n[data-ds-dark-theme] .on_the_go_letterTilePaused {\n  background: color-mix(in srgb, #4176e6 15%, var(--dsw-alias-bg-layer-2));\n}\n.on_the_go_speakingBars {\n  position: absolute;\n  top: clamp(5px, 1.1cqh, 8px);\n  left: clamp(6px, 1.4cqw, 10px);\n  display: inline-flex;\n  align-items: flex-end;\n  gap: 2px;\n  height: 12px;\n}\n.on_the_go_speakingBars > span {\n  width: 2.5px;\n  height: 100%;\n  border-radius: 999px;\n  corner-shape: round;\n  background: var(--dsw-alias-brand-primary-new-colorprimary-new-color, #4176e6);\n  transform-origin: bottom;\n  animation: on_the_go_otgEqBar 0.7s ease-in-out infinite;\n}\n.on_the_go_speakingBars > span:nth-child(2) {\n  animation-delay: 0.16s;\n}\n.on_the_go_speakingBars > span:nth-child(3) {\n  animation-delay: 0.32s;\n}\n@keyframes on_the_go_otgTilePulse {\n  0%, 100% {\n    box-shadow: inset 0 0 0 0.5px var(--dsw-alias-brand-primary-new-colorprimary-new-color, #4176e6), 0 0 0 2px color-mix(in srgb, #4176e6 24%, transparent);\n    transform: scale(1);\n  }\n  50% {\n    box-shadow: inset 0 0 0 0.5px var(--dsw-alias-brand-primary-new-colorprimary-new-color, #4176e6), 0 0 0 4px color-mix(in srgb, #4176e6 36%, transparent);\n    transform: scale(1.01);\n  }\n}\n@keyframes on_the_go_otgEqBar {\n  0%, 100% {\n    transform: scaleY(0.35);\n  }\n  50% {\n    transform: scaleY(1);\n  }\n}\n.on_the_go_customTile {\n  border-style: dashed;\n  border-color: var(--dsw-alias-border-l4, var(--dsw-alias-border-l2));\n}\n.on_the_go_letterTile:disabled {\n  opacity: 0.55;\n  cursor: default;\n}\n.on_the_go_letterTileSubmitting {\n  border-color: var(--dsw-alias-brand-primary-new-colorprimary-new-color, #4176e6);\n  background: color-mix(in srgb, #4176e6 12%, var(--dsw-alias-bg-layer-2));\n}\n.on_the_go_letterTileSubmitting:disabled {\n  opacity: 0.92;\n}\n.on_the_go_letterTileChosen {\n  border-color: var(--dsw-alias-brand-primary-new-colorprimary-new-color, #4176e6);\n  border-style: solid;\n  background: color-mix(in srgb, #4176e6 14%, var(--dsw-alias-bg-layer-2));\n  box-shadow: inset 0 0 0 0.5px var(--dsw-alias-brand-primary-new-colorprimary-new-color, #4176e6);\n}\n[data-ds-dark-theme] .on_the_go_letterTileChosen {\n  background: color-mix(in srgb, #4176e6 22%, var(--dsw-alias-bg-layer-2));\n}\n.on_the_go_letterTileChosen:disabled {\n  opacity: 1;\n}\n.on_the_go_letterTileFadeOut {\n  animation: on_the_go_otgCommitTileFade 110ms ease-out forwards;\n}\n.on_the_go_letterTileFadeOut:disabled {\n  opacity: 0;\n}\n.on_the_go_slideInner[data-otg-slide-committing=true] .on_the_go_metaBar,\n.on_the_go_slideInner[data-otg-slide-committing=true] .on_the_go_playSlot,\n.on_the_go_slideInner[data-otg-slide-committing=true] .on_the_go_voiceRow {\n  animation: on_the_go_otgCommitFade 110ms ease-out forwards;\n}\n@keyframes on_the_go_otgCommitFade {\n  to {\n    opacity: 0;\n  }\n}\n@keyframes on_the_go_otgCommitTileFade {\n  to {\n    opacity: 0;\n    transform: scale(0.96);\n  }\n}\n.on_the_go_recTag {\n  position: absolute;\n  top: clamp(4px, 1cqh, 7px);\n  right: clamp(5px, 1.2cqw, 9px);\n  padding: 1px 6px;\n  border-radius: 999px;\n  corner-shape: round;\n  font-size: clamp(9px, min(2.2cqw, 2cqh), 10px);\n  font-weight: 500;\n  line-height: 1.25;\n  color: var(--dsw-alias-brand-primary-new-colorprimary-new-color, #4176e6);\n  background: var(--dsw-alias-bg-base);\n  border: 0.5px solid color-mix(in srgb, #4176e6 35%, transparent);\n}\n.on_the_go_letterBadge {\n  position: relative;\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  min-width: clamp(32px, min(10.5cqw, 8.6cqh), 46px);\n  height: clamp(32px, min(10.5cqw, 8.6cqh), 46px);\n  flex: none;\n}\n.on_the_go_bigLetter {\n  font-size: clamp(18px, min(7cqw, 6.2cqh), 36px);\n  line-height: 1;\n  font-weight: 500;\n  transition: opacity 260ms cubic-bezier(0.22, 1, 0.36, 1), transform 260ms cubic-bezier(0.22, 1, 0.36, 1);\n}\n.on_the_go_letterGlyphHidden {\n  opacity: 0;\n  transform: scale(0.55);\n}\n.on_the_go_transportGlyph {\n  position: absolute;\n  inset: 0;\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  opacity: 0;\n  transform: scale(0.55);\n  pointer-events: none;\n  transition: opacity 260ms cubic-bezier(0.22, 1, 0.36, 1), transform 260ms cubic-bezier(0.22, 1, 0.36, 1);\n}\n.on_the_go_transportGlyphVisible {\n  opacity: 1;\n  transform: scale(1);\n}\n.on_the_go_transportCircle {\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  width: clamp(30px, min(9.8cqw, 8cqh), 44px);\n  height: clamp(30px, min(9.8cqw, 8cqh), 44px);\n  border-radius: 50%;\n  corner-shape: round;\n  box-sizing: border-box;\n  animation: on_the_go_otgTransportPop 260ms cubic-bezier(0.22, 1, 0.36, 1) both;\n}\n.on_the_go_transportCirclePlaying {\n  background: var(--dsw-alias-brand-primary-new-colorprimary-new-color, #4176e6);\n  color: #ffffff;\n  box-shadow: 0 0 0 4px color-mix(in srgb, #4176e6 20%, transparent);\n  animation: on_the_go_otgTransportPop 260ms cubic-bezier(0.22, 1, 0.36, 1) both, on_the_go_otgTransportHalo 1.1s ease-in-out 260ms infinite;\n}\n.on_the_go_transportCirclePaused {\n  background: color-mix(in srgb, #4176e6 14%, var(--dsw-alias-bg-base));\n  border: 1.5px solid var(--dsw-alias-brand-primary-new-colorprimary-new-color, #4176e6);\n  color: var(--dsw-alias-brand-primary-new-colorprimary-new-color, #4176e6);\n}\n[data-ds-dark-theme] .on_the_go_transportCirclePaused {\n  background: color-mix(in srgb, #4176e6 24%, var(--dsw-alias-bg-base));\n  color: #8ab4f8;\n  border-color: #6b9df2;\n}\n.on_the_go_transportIcon,\n.on_the_go_transportSpinner {\n  width: clamp(14px, min(4.6cqw, 3.8cqh), 20px);\n  height: clamp(14px, min(4.6cqw, 3.8cqh), 20px);\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  flex: none;\n}\n.on_the_go_transportIconPlay {\n  transform: translateX(1px);\n}\n.on_the_go_transportIcon > svg,\n.on_the_go_transportSpinner > svg {\n  display: block;\n  width: 100%;\n  height: 100%;\n}\n@keyframes on_the_go_otgTransportPop {\n  0% {\n    opacity: 0;\n    transform: scale(0.6);\n  }\n  100% {\n    opacity: 1;\n    transform: scale(1);\n  }\n}\n@keyframes on_the_go_otgTransportHalo {\n  0%, 100% {\n    box-shadow: 0 0 0 3px color-mix(in srgb, #4176e6 20%, transparent);\n  }\n  50% {\n    box-shadow: 0 0 0 7px color-mix(in srgb, #4176e6 32%, transparent);\n  }\n}\n.on_the_go_tileHint {\n  font-size: clamp(10px, min(3cqw, 2.4cqh), 13px);\n  line-height: 1.2;\n  color: var(--dsw-alias-label-secondary);\n  text-align: center;\n  max-width: 100%;\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n}\n.on_the_go_voiceRow {\n  grid-area: voice;\n  display: grid;\n  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);\n  gap: clamp(6px, 1.8cqw, 12px);\n  min-width: 0;\n  min-height: 0;\n}\n.on_the_go_voiceBtn {\n  display: flex;\n  align-items: center;\n  justify-content: center;\n  gap: clamp(4px, 1.4cqw, 8px);\n  min-width: 0;\n  min-height: clamp(40px, 8.5cqh, 60px);\n  padding: clamp(6px, 1.4cqh, 10px) clamp(8px, 1.8cqw, 12px);\n  border: 1.5px solid var(--dsw-alias-border-l2);\n  border-radius: clamp(12px, 2.4cqmin, 16px);\n  background: var(--dsw-alias-bg-layer-2);\n  color: var(--dsw-alias-label-primary);\n  font-size: clamp(12px, min(3.4cqw, 2.8cqh), 15px);\n  font-weight: 500;\n  cursor: pointer;\n  overflow: hidden;\n  box-sizing: border-box;\n}\n.on_the_go_voiceBtnTall {\n  flex-direction: column;\n  min-height: clamp(50px, 12cqh, 88px);\n  gap: clamp(4px, 1cqh, 6px);\n}\n.on_the_go_voiceBtnPrimary {\n  background: var(--dsw-alias-brand-primary);\n  border-color: var(--dsw-alias-brand-primary);\n  color: var(--dsw-alias-label-primary-foreground, #ffffff);\n}\n.on_the_go_voiceBtn:disabled {\n  opacity: 0.5;\n  cursor: default;\n}\n.on_the_go_dimmed {\n  opacity: 0.42;\n}\n.on_the_go_letterTileRecording,\n.on_the_go_voiceBtnRecording {\n  flex-direction: column;\n  gap: 3px;\n  border: 1.5px solid #1d4ed8;\n  border-style: solid;\n  background: #1d4ed8;\n  color: #ffffff;\n  box-shadow: inset 0 0 0 2px rgba(255, 255, 255, 0.22);\n}\n.on_the_go_letterTileRecording:disabled,\n.on_the_go_voiceBtnRecording:disabled {\n  opacity: 0.82;\n}\n.on_the_go_voiceBtnCancel,\n.on_the_go_voiceBtnCancelFull {\n  border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary, #dc2626) 42%, transparent);\n  background: color-mix(in srgb, var(--dsw-alias-state-error-primary, #dc2626) 10%, var(--dsw-alias-bg-base));\n  color: var(--dsw-alias-state-error-primary, #dc2626);\n  font-weight: 600;\n}\n.on_the_go_voiceBtnCancelFull {\n  grid-column: 1 / -1;\n}\n.on_the_go_voiceBtnFull {\n  grid-column: 1 / -1;\n}\n.on_the_go_liveWave {\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  gap: 3px;\n  height: clamp(16px, 3.8cqh, 24px);\n}\n.on_the_go_recDot {\n  flex: none;\n  width: 8px;\n  height: 8px;\n  margin-right: 4px;\n  border-radius: 999px;\n  corner-shape: round;\n  background: #f87171;\n  box-shadow: 0 0 0 3px rgba(248, 113, 113, 0.35);\n  animation: on_the_go_otgRecPulse 1.1s ease-in-out infinite;\n}\n.on_the_go_liveWaveBar {\n  flex: none;\n  width: 3.5px;\n  height: 100%;\n  border-radius: 999px;\n  corner-shape: round;\n  background: #ffffff;\n  transform-origin: center;\n  transition: transform 65ms linear;\n}\n.on_the_go_recSub {\n  font-size: clamp(10px, min(2.8cqw, 2.2cqh), 12px);\n  font-weight: 500;\n  line-height: 1.2;\n  opacity: 0.92;\n  white-space: nowrap;\n  overflow: hidden;\n  text-overflow: ellipsis;\n  max-width: 100%;\n}\n@keyframes on_the_go_otgRecPulse {\n  0%, 100% {\n    opacity: 1;\n    transform: scale(1);\n  }\n  50% {\n    opacity: 0.55;\n    transform: scale(0.85);\n  }\n}\n.on_the_go_btnText {\n  min-width: 0;\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n}\n.on_the_go_iconSm {\n  width: clamp(15px, 2.8cqmin, 18px);\n  height: clamp(15px, 2.8cqmin, 18px);\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  flex: none;\n}\n.on_the_go_iconMd {\n  width: clamp(18px, 3.6cqmin, 22px);\n  height: clamp(18px, 3.6cqmin, 22px);\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  flex: none;\n}\n.on_the_go_iconXl {\n  width: clamp(22px, min(9cqw, 9cqh), 42px);\n  height: clamp(22px, min(9cqw, 9cqh), 42px);\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  flex: none;\n}\n.on_the_go_recSpinner {\n  width: clamp(16px, 3.8cqh, 22px);\n  height: clamp(16px, 3.8cqh, 22px);\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  flex: none;\n}\n.on_the_go_iconSm > svg,\n.on_the_go_iconMd > svg,\n.on_the_go_iconXl > svg,\n.on_the_go_dropIcon > svg,\n.on_the_go_detachedIcon > svg,\n.on_the_go_recSpinner > svg {\n  display: block;\n  width: 100%;\n  height: 100%;\n}\n.on_the_go_pagerIndicator {\n  flex: none;\n  display: flex;\n  align-items: center;\n  justify-content: center;\n  gap: 10px;\n  min-height: 20px;\n  padding: 2px 0;\n}\n.on_the_go_pagerDots {\n  display: inline-flex;\n  align-items: center;\n  gap: 6px;\n}\n.on_the_go_pagerDot {\n  flex: none;\n  width: 6px;\n  height: 6px;\n  border-radius: 999px;\n  corner-shape: round;\n  background: var(--dsw-alias-border-l4, var(--dsw-alias-border-l2));\n  transition: width 180ms ease, background-color 180ms ease;\n}\n.on_the_go_pagerDotActive {\n  width: 18px;\n  background: var(--dsw-alias-brand-primary-new-colorprimary-new-color, #4176e6);\n}\n.on_the_go_pagerCount {\n  font-size: 12px;\n  font-weight: 500;\n  line-height: 1;\n  font-variant-numeric: tabular-nums;\n  color: var(--dsw-alias-label-secondary);\n}\n.on_the_go_emptyState {\n  display: flex;\n  align-items: center;\n  justify-content: center;\n  flex: 1 1 0;\n  min-height: 0;\n  padding: 24px 16px;\n  text-align: center;\n  color: var(--dsw-alias-label-secondary);\n  font-size: 15px;\n}\n.on_the_go_spinner {\n  display: block;\n  flex: none;\n  width: 100%;\n  height: 100%;\n  transform-origin: center;\n  animation: on_the_go_otgSpin 1s linear infinite;\n}\n@keyframes on_the_go_otgSpin {\n  to {\n    transform: rotate(360deg);\n  }\n}\n@container on_the_go_otg (min-width: 520px), otg (max-height: 480px) {\n  .on_the_go_tileGrid[data-otg-tiles=\"5\"] {\n    grid-template-columns: repeat(3, minmax(0, 1fr));\n  }\n  .on_the_go_tileGrid[data-otg-tiles=\"5\"] .on_the_go_customTile {\n    grid-column: span 2;\n  }\n}\n@container on_the_go_otg (aspect-ratio >= 1.2) and (min-width: 480px), otg (max-height: 460px) and (min-width: 460px) {\n  .on_the_go_slideInner {\n    max-width: 1040px;\n  }\n  .on_the_go_decisionBody {\n    grid-template-columns: minmax(0, 0.95fr) minmax(0, 1.15fr);\n    grid-template-rows: minmax(0, 1fr) auto auto;\n    grid-template-areas: \"summary tiles\" \"play tiles\" \"voice tiles\";\n    gap: clamp(6px, 2cqh, 12px) clamp(10px, 2.4cqw, 22px);\n  }\n  .on_the_go_decisionBody .on_the_go_heroSummary {\n    align-self: center;\n    font-size: clamp(16px, min(3.4cqw, 6.2cqh), 32px);\n  }\n  .on_the_go_orbBody {\n    grid-template-columns: minmax(0, 1.05fr) minmax(0, 0.95fr);\n    grid-template-rows: minmax(0, 1fr) auto;\n    grid-template-areas: \"summary orb\" \"voice orb\";\n    gap: clamp(8px, 2cqh, 14px) clamp(12px, 2.5cqw, 24px);\n  }\n  .on_the_go_orbBody .on_the_go_heroSummary {\n    text-align: left;\n    align-self: center;\n    font-size: clamp(16px, min(3.6cqw, 6.5cqh), 32px);\n  }\n  .on_the_go_orbStage {\n    padding: 4px 0;\n  }\n  .on_the_go_playOrb {\n    width: clamp(64px, min(19cqw, 40cqh), 132px);\n    height: clamp(64px, min(19cqw, 40cqh), 132px);\n  }\n  .on_the_go_voiceBtnTall:not(.on_the_go_voiceBtnRecording) {\n    flex-direction: row;\n    min-height: clamp(40px, 11cqh, 64px);\n  }\n  .on_the_go_voiceBtnRecording {\n    min-height: clamp(40px, 11cqh, 64px);\n    padding-block: 4px;\n  }\n}\n@container on_the_go_otg (max-height: 290px) and (min-width: 460px) {\n  .on_the_go_decisionBody {\n    grid-template-columns: minmax(0, 0.95fr) minmax(0, 1.2fr);\n    grid-template-rows: minmax(0, 1fr) auto;\n    grid-template-areas: \"summary tiles\" \"play voice\";\n  }\n  .on_the_go_decisionBody .on_the_go_heroSummary,\n  .on_the_go_orbBody .on_the_go_heroSummary {\n    -webkit-line-clamp: 2;\n    font-size: clamp(14px, min(3cqw, 7.5cqh), 24px);\n  }\n  .on_the_go_dropBtn,\n  .on_the_go_continuousOrbBtn {\n    top: 0;\n    width: 38px;\n    height: 38px;\n  }\n  .on_the_go_dropIcon {\n    width: 18px;\n    height: 18px;\n  }\n  .on_the_go_playOrbPlaying {\n    box-shadow: 0 0 0 clamp(6px, 2.5cqmin, 10px) color-mix(in srgb, #4176e6 22%, transparent);\n  }\n  .on_the_go_orbStage {\n    gap: 12px;\n  }\n  .on_the_go_continuousBarBtn {\n    width: clamp(34px, 14cqh, 44px);\n    height: clamp(34px, 14cqh, 44px);\n    min-width: 34px;\n    min-height: 34px;\n  }\n  .on_the_go_playBar,\n  .on_the_go_voiceBtn,\n  .on_the_go_voiceBtnTall {\n    height: clamp(34px, 14cqh, 44px);\n    min-height: 34px;\n  }\n  .on_the_go_voiceBtnRecording {\n    flex-direction: row;\n    gap: 8px;\n    padding-block: 4px;\n  }\n  .on_the_go_voiceBtnRecording .on_the_go_liveWave {\n    height: 14px;\n  }\n  .on_the_go_voiceBtnRecording .on_the_go_recSpinner {\n    width: 16px;\n    height: 16px;\n  }\n  .on_the_go_tileGrid[data-otg-tiles=\"3\"] {\n    grid-template-columns: repeat(3, minmax(0, 1fr));\n  }\n  .on_the_go_tileGrid[data-otg-tiles=\"3\"] .on_the_go_customTile {\n    grid-column: auto;\n  }\n  .on_the_go_tileGrid[data-otg-tiles=\"4\"] {\n    grid-template-columns: repeat(4, minmax(0, 1fr));\n  }\n}\n@container on_the_go_otg (max-height: 440px) and (max-width: 459px) {\n  .on_the_go_heroSummary {\n    -webkit-line-clamp: 2;\n    font-size: clamp(15px, min(5cqw, 4.5cqh), 22px);\n  }\n  .on_the_go_dropBtn,\n  .on_the_go_continuousOrbBtn {\n    width: 38px;\n    height: 38px;\n  }\n  .on_the_go_dropIcon {\n    width: 18px;\n    height: 18px;\n  }\n  .on_the_go_continuousBarBtn {\n    width: 38px;\n    height: 38px;\n    min-width: 36px;\n    min-height: 36px;\n  }\n  .on_the_go_playBar,\n  .on_the_go_voiceBtn:not(.on_the_go_voiceBtnRecording),\n  .on_the_go_voiceBtnTall:not(.on_the_go_voiceBtnRecording) {\n    flex-direction: row;\n    height: 38px;\n    min-height: 36px;\n  }\n  .on_the_go_voiceBtnRecording {\n    flex-direction: column;\n    gap: 1px;\n    height: 38px;\n    min-height: 36px;\n    padding-block: 3px;\n  }\n  .on_the_go_voiceBtnRecording .on_the_go_liveWave {\n    height: 13px;\n  }\n  .on_the_go_voiceBtnRecording .on_the_go_recSpinner {\n    width: 15px;\n    height: 15px;\n  }\n  .on_the_go_voiceBtnRecording .on_the_go_recSub {\n    font-size: 10px;\n    line-height: 1.1;\n  }\n  .on_the_go_playOrb {\n    width: clamp(56px, min(26cqw, 26cqh), 92px);\n    height: clamp(56px, min(26cqw, 26cqh), 92px);\n  }\n}\n@container on_the_go_otg (max-width: 259px), otg (max-height: 219px) {\n  .on_the_go_slideInner {\n    overflow-y: auto;\n  }\n}\n@media (prefers-reduced-motion: reduce) {\n  .on_the_go_spinner,\n  .on_the_go_letterTileSpeaking,\n  .on_the_go_swipeSlideExitUp,\n  .on_the_go_swipeSlideExitDown,\n  .on_the_go_swipeSlideEnterRight,\n  .on_the_go_swipeSlideEnterLeft,\n  .on_the_go_swipeSlideEnterEmpty,\n  .on_the_go_letterTileFadeOut,\n  .on_the_go_slideInner[data-otg-slide-committing=true] .on_the_go_metaBar,\n  .on_the_go_slideInner[data-otg-slide-committing=true] .on_the_go_playSlot,\n  .on_the_go_slideInner[data-otg-slide-committing=true] .on_the_go_voiceRow,\n  .on_the_go_transportCircle,\n  .on_the_go_transportCirclePlaying,\n  .on_the_go_speakingBars > span,\n  .on_the_go_recDot {\n    animation: none;\n  }\n  .on_the_go_swipeTrackAnimating,\n  .on_the_go_letterTilePaused,\n  .on_the_go_bigLetter,\n  .on_the_go_transportGlyph,\n  .on_the_go_pagerDot,\n  .on_the_go_liveWaveBar,\n  .on_the_go_dropBtn,\n  .on_the_go_continuousBtn {\n    transition: none;\n  }\n}\n.on_the_go_quietSummary {\n  margin: 0 0 12px;\n  font-size: 13px;\n  color: var(--dsw-alias-label-secondary);\n}\n.on_the_go_quietList {\n  display: flex;\n  flex-direction: column;\n  gap: 8px;\n  list-style: none;\n  margin: 0;\n  padding: 0;\n}\n.on_the_go_quietRow {\n  display: flex;\n  align-items: center;\n  gap: 10px;\n  width: 100%;\n  min-height: 54px;\n  padding: 10px 14px;\n  border: 0.5px solid var(--dsw-alias-border-l2);\n  border-radius: 14px;\n  background: var(--dsw-alias-bg-layer-2);\n  color: var(--dsw-alias-label-primary);\n  text-align: left;\n  cursor: pointer;\n}\n.on_the_go_quietDot {\n  width: 8px;\n  height: 8px;\n  border-radius: 999px;\n  corner-shape: round;\n  flex: none;\n  background: var(--dsw-alias-label-tertiary);\n}\n.on_the_go_quietDotRun {\n  background: var(--dsw-alias-brand-primary-new-colorprimary-new-color, #4176e6);\n}\n.on_the_go_quietMain {\n  display: flex;\n  flex-direction: column;\n  flex: 1;\n  min-width: 0;\n  gap: 2px;\n}\n.on_the_go_quietTitle {\n  display: flex;\n  align-items: center;\n  gap: 6px;\n  min-width: 0;\n  font-size: 14px;\n  font-weight: 500;\n}\n.on_the_go_quietTitleText {\n  min-width: 0;\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n}\n.on_the_go_quietMeta {\n  font-size: 12px;\n  color: var(--dsw-alias-label-secondary);\n}\n.on_the_go_detachedIcon {\n  width: 15px;\n  height: 15px;\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  flex: none;\n  color: var(--dsw-alias-label-secondary);\n}\n@media (hover: hover) {\n  .on_the_go_dropBtn:not(:disabled):hover,\n  .on_the_go_continuousBtn:not(:disabled):not(.on_the_go_continuousBtnActive):hover {\n    background: var(--dsw-alias-button-ghost-active-hover, var(--dsw-alias-interactive-bg-hover-solid));\n    border-color: var(--dsw-alias-border-selected, var(--dsw-alias-border-l4));\n    color: var(--dsw-alias-label-primary);\n  }\n  .on_the_go_letterTile:not(:disabled):hover,\n  .on_the_go_voiceBtn:not(:disabled):hover,\n  .on_the_go_quietRow:hover {\n    border-color: var(--dsw-alias-border-selected, var(--dsw-alias-border-l4));\n  }\n}\n@media (pointer: coarse) and (min-height: 520px) {\n  .on_the_go_modeBtn,\n  .on_the_go_peekBtn,\n  .on_the_go_threadJump {\n    min-height: 44px;\n  }\n}\n\n/* src/client/page/page.module.css */\n.page_page {\n  display: flex;\n  flex-direction: column;\n  width: 100%;\n  height: 100%;\n  min-width: 0;\n  min-height: 0;\n  overflow: hidden;\n  color: var(--dsw-alias-label-primary);\n  background: var(--dsw-alias-bg-base);\n  font-size: 14px;\n  line-height: 1.6;\n  --dsh-scrollbar-width: 9px;\n  --dsh-scrollbar-thumb-border: 2px;\n  --decisions-table-edge: clamp(16px, 4vw, 48px);\n}\n.page_pageHeader {\n  flex: none;\n  background: var(--dsw-alias-bg-base);\n  border-bottom: 0.5px solid var(--dsw-alias-border-l4);\n}\n@supports selector(::-webkit-scrollbar) {\n  .page_pageHeader {\n    padding-right: var(--dsh-scrollbar-width);\n  }\n}\n.page_pageHeaderInner {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  justify-content: space-between;\n  gap: 10px 16px;\n  max-width: 960px;\n  margin: 0 auto;\n  padding: 28px var(--decisions-table-edge) 14px;\n}\n[data-platform=darwin] .page_pageHeaderInner {\n  padding-top: calc(28px + var(--dsh-frame-top-clearance, 0px));\n}\n.page_pageScroll {\n  position: relative;\n  flex: 1;\n  min-height: 0;\n  overflow-x: clip;\n  overflow-y: auto;\n  container-type: inline-size;\n  scrollbar-gutter: stable;\n  --decisions-table-column: 960px;\n  --decisions-table-right-inset: 0px;\n}\n.page_pageContent {\n  max-width: 960px;\n  margin: 0 auto;\n  padding: 16px var(--decisions-table-edge) 48px;\n}\n.page_page[data-page-view=on-the-go] .page_pageHeader {\n  padding-right: 0;\n}\n.page_page[data-page-view=on-the-go] .page_pageScroll {\n  display: flex;\n  flex-direction: column;\n  overflow: hidden;\n  scrollbar-gutter: auto;\n}\n.page_page[data-page-view=on-the-go] .page_pageContent {\n  display: flex;\n  flex-direction: column;\n  flex: 1 1 0;\n  min-height: 0;\n  width: 100%;\n  max-width: 100%;\n  box-sizing: border-box;\n  margin: 0;\n  padding: clamp(6px, 1.4vh, 14px) var(--decisions-table-edge) clamp(6px, 1.4vh, 12px);\n}\n@media (max-height: 600px) {\n  .page_page[data-page-view=on-the-go] .page_pageHeaderInner {\n    padding-top: 8px;\n    padding-bottom: 8px;\n    gap: 6px 12px;\n  }\n  [data-platform=darwin] .page_page[data-page-view=on-the-go] .page_pageHeaderInner {\n    padding-top: calc(8px + var(--dsh-frame-top-clearance, 0px));\n  }\n  .page_page[data-page-view=on-the-go] .page_pageHeading h1 {\n    font-size: 16px;\n    line-height: 22px;\n  }\n  .page_page[data-page-view=on-the-go] .page_pageHeading p {\n    display: none;\n  }\n}\n.page_pageScroll .page_summaryRow [data-item-document] {\n  --decisions-table-right-inset: 20px;\n}\n.page_pageHeading {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: baseline;\n  gap: 6px 16px;\n  min-width: 0;\n}\n.page_pageControls {\n  display: flex;\n  flex: 0 0 auto;\n  flex-wrap: wrap;\n  align-items: center;\n  gap: 10px 12px;\n  margin-left: auto;\n  min-width: 0;\n  max-width: 100%;\n}\n.page_pageHeading h1 {\n  margin: 0;\n  font-size: 20px;\n  line-height: 28px;\n  font-weight: 500;\n}\n.page_pageHeading p,\n.page_qaSummary {\n  margin: 0;\n  color: var(--dsw-alias-label-secondary);\n  font-size: 13px;\n}\n.page_qaSummary {\n  margin-bottom: 12px;\n}\n.page_archivedItemControls {\n  position: relative;\n  z-index: 1;\n  float: right;\n  display: inline-flex;\n  align-items: center;\n  gap: 4px;\n  margin-left: 8px;\n}\n.page_archivedItemControls:empty {\n  display: none;\n}\n.page_filters {\n  display: flex;\n  flex-wrap: wrap;\n  gap: 8px;\n  margin: 0 0 16px;\n}\n.page_filter,\n.page_filterActive {\n  min-height: 32px;\n  padding: 4px 10px;\n  border: 0;\n  border-radius: 14px;\n  color: var(--dsw-alias-label-secondary);\n  background: transparent;\n  font: inherit;\n  cursor: pointer;\n}\n.page_filterActive {\n  color: var(--dsw-alias-label-primary);\n  background: var(--dsw-alias-interactive-bg-hover);\n}\n@media (hover: hover) {\n  .page_filter:hover {\n    background: var(--dsw-alias-interactive-bg-hover);\n  }\n}\n.page_threadGroup {\n  min-width: 0;\n  margin: 18px 0 0 calc(var(--page-depth, 0) * 20px);\n}\n.page_threadTitle,\n.page_sectionTitle {\n  margin: 0 0 8px;\n  font-size: 14px;\n  line-height: 22px;\n  font-weight: 500;\n  overflow-wrap: anywhere;\n}\n.page_summaryRow {\n  min-width: 0;\n  padding: 8px;\n  margin: 16px 0 32px;\n  border-bottom: 0.5px solid var(--dsw-alias-border-l4);\n  scroll-margin-top: 16px;\n}\n[data-platform=darwin] .page_summaryRow {\n  scroll-margin-top: calc(16px + var(--dsh-frame-top-clearance, 0px));\n}\n.page_summaryHeading {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: flex-start;\n  gap: 6px 10px;\n}\n.page_summaryToggle {\n  display: block;\n  flex: 1;\n  width: 100%;\n  min-width: 200px;\n  padding: 0;\n  border: 0;\n  color: inherit;\n  background: transparent;\n  font: inherit;\n  text-align: left;\n  cursor: pointer;\n}\n.page_summaryToggleBody {\n  display: flex;\n  flex-wrap: wrap;\n  gap: 7px;\n  min-width: 0;\n}\n.page_itemLabel {\n  flex: none;\n  font-weight: 500;\n}\n.page_itemTitle {\n  min-width: 0;\n  overflow-wrap: anywhere;\n}\n.page_summaryToggleBody > .page_itemLabel:only-child {\n  flex: 1 1 0%;\n  min-width: 0;\n  overflow-wrap: anywhere;\n}\n.page_openThread,\n.page_button {\n  flex: none;\n  min-height: 30px;\n  padding: 3px 9px;\n  border: 0;\n  border-radius: 8px;\n  color: var(--dsw-alias-label-secondary);\n  background: var(--dsw-alias-interactive-bg-hover);\n  font: inherit;\n  font-size: 13px;\n  cursor: pointer;\n}\n.page_openThread:disabled,\n.page_button:disabled {\n  cursor: default;\n  opacity: 0.55;\n}\n.page_summaryMeta {\n  display: flex;\n  flex-wrap: wrap;\n  gap: 4px 14px;\n  margin: 2px 0 0;\n  color: var(--dsw-alias-label-secondary);\n  font-size: 13px;\n}\n.page_expanded {\n  min-width: 0;\n  margin-top: 10px;\n}\n.page_settled {\n  padding: 0;\n  border-bottom: 0;\n}\n.page_settled .page_expanded {\n  margin-top: 0;\n}\n.page_settled [data-item-document] {\n  padding: 0;\n}\n.page_pageScroll .page_threadGroup,\n.page_pageScroll .page_summaryRow,\n.page_pageScroll .page_archiveSection,\n.page_pageScroll [data-marker-part],\n.page_pageScroll [data-marker] > svg {\n  position: relative;\n}\n.page_summaryRow[data-collapse-animating] [data-marker] {\n  position: relative;\n  z-index: 2;\n}\n.page_pageScroll > [data-collapse-overlay] {\n  position: absolute;\n  inset-inline: 0;\n  height: 100%;\n  overflow: hidden;\n  pointer-events: none;\n  z-index: 1;\n}\n.page_pageScroll > [data-collapse-overlay=scroll],\n.page_pageScroll [data-collapse-overlay] > .page_summaryRow {\n  background: var(--dsw-alias-bg-base);\n}\n.page_pageScroll [data-collapse-overlay] > .page_summaryRow {\n  position: absolute;\n  box-sizing: border-box;\n  margin: 0;\n}\n.page_pageScroll [data-collapse-overlay] > span {\n  position: absolute;\n  white-space: nowrap;\n}\n@media (max-width: 640px) {\n  .page_expanded {\n    margin-inline: -20px;\n  }\n  .page_settled .page_expanded {\n    margin-inline: 0;\n  }\n  .page_pageScroll .page_summaryRow > .page_expanded > [data-item-document] {\n    --decisions-table-right-inset: 0px;\n  }\n}\n.page_notice,\n.page_archivedNotice,\n.page_loadingNote,\n.page_qaLoading {\n  margin: 8px 0;\n  color: var(--dsw-alias-label-secondary);\n  font-size: 13px;\n}\n.page_notice {\n  padding: 10px 12px;\n  border-radius: 10px;\n  background: var(--dsw-specific-sidebar-fill);\n}\n.page_empty,\n.page_loading {\n  display: flex;\n  align-items: center;\n  justify-content: center;\n  min-height: 96px;\n  padding: 24px;\n  color: var(--dsw-alias-label-secondary);\n  text-align: center;\n}\n.page_archiveSection {\n  margin-top: 24px;\n  border-top: 0.5px solid var(--dsw-alias-border-l4);\n  padding-top: 12px;\n}\n.page_archiveSection > summary {\n  cursor: pointer;\n  color: var(--dsw-alias-label-secondary);\n}\n.page_includeReports {\n  display: inline-flex;\n  align-items: center;\n  gap: 10px;\n}\n.page_reportPanel {\n  margin-top: 24px;\n  border-top: 0.5px solid var(--dsw-alias-border-l4);\n  padding-top: 12px;\n}\n.page_searchField {\n  flex: none;\n  width: 220px;\n  min-width: 0;\n  max-width: 100%;\n}\n.page_searchField > * {\n  box-sizing: border-box;\n  width: 100%;\n  min-width: 0;\n}\n.page_searchField input {\n  width: 100%;\n  min-width: 0;\n}\n.page_qaFamily {\n  margin: 8px 0;\n  padding: 8px 0;\n  border-bottom: 0.5px solid var(--dsw-alias-border-l4);\n}\n.page_qaFamily > summary {\n  cursor: pointer;\n  overflow-wrap: anywhere;\n}\n.page_navCount {\n  color: var(--dsw-alias-label-tertiary);\n  font-size: 12px;\n  font-variant-numeric: tabular-nums;\n}\n.page_navCount:not([data-wide]) {\n  display: inline-block;\n  min-width: 14px;\n  padding: 0 3px;\n  border-radius: 999px;\n  corner-shape: round;\n  background: var(--dsw-alias-state-business-primary);\n  color: var(--dsw-alias-label-primary-foreground);\n  font-size: 10px;\n  line-height: 14px;\n  text-align: center;\n}\n.page_visuallyHidden {\n  position: absolute;\n  width: 1px;\n  height: 1px;\n  overflow: hidden;\n  clip-path: inset(50%);\n  white-space: nowrap;\n}\n@media (hover: hover) {\n  .page_summaryToggle:hover,\n  .page_openThread:hover,\n  .page_button:hover {\n    color: var(--dsw-alias-label-primary);\n  }\n}\n@media (pointer: coarse) {\n  .page_searchField input {\n    font-size: 16px;\n  }\n}\n@media (max-width: 480px) {\n  .page_page {\n    --decisions-table-edge: 12px;\n  }\n  .page_pageHeaderInner,\n  .page_pageContent {\n    padding-inline: 12px;\n  }\n  .page_pageControls {\n    width: 100%;\n    margin-left: 0;\n  }\n  .page_searchField {\n    order: 1;\n    flex: 1 1 100%;\n    width: 100%;\n  }\n  .page_threadGroup {\n    margin-left: calc(var(--page-depth, 0) * 10px);\n  }\n  .page_summaryToggle {\n    min-width: 0;\n    flex-basis: auto;\n  }\n}\n@media (pointer: coarse) {\n  .page_summaryHeading {\n    display: grid;\n    grid-template-columns: minmax(0, 1fr) auto auto;\n  }\n  .page_summaryHeading > [data-archive-control] {\n    margin-top: -11px;\n  }\n  .page_summaryToggleBody {\n    display: grid;\n    grid-template-columns: auto minmax(0, 1fr);\n    column-gap: 7px;\n    align-items: start;\n    align-content: start;\n    min-height: 44px;\n  }\n  .page_summaryToggleBody:has(> .page_itemLabel:only-child) {\n    grid-template-columns: minmax(0, 1fr);\n  }\n  .page_filter,\n  .page_filterActive,\n  .page_summaryToggle,\n  .page_openThread,\n  .page_button {\n    min-height: 44px;\n  }\n  .page_archiveSection > summary,\n  .page_qaFamily > summary {\n    padding-block: 11px;\n  }\n}\n/*# sourceMappingURL=client.css.map */\n";
}
return module.exports; } });
//# sourceMappingURL=client.js.map
