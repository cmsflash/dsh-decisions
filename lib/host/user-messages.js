var __addDisposableResource = (this && this.__addDisposableResource) || function (env, value, async) {
    if (value !== null && value !== void 0) {
        if (typeof value !== "object" && typeof value !== "function") throw new TypeError("Object expected.");
        var dispose, inner;
        if (async) {
            if (!Symbol.asyncDispose) throw new TypeError("Symbol.asyncDispose is not defined.");
            dispose = value[Symbol.asyncDispose];
        }
        if (dispose === void 0) {
            if (!Symbol.dispose) throw new TypeError("Symbol.dispose is not defined.");
            dispose = value[Symbol.dispose];
            if (async) inner = dispose;
        }
        if (typeof dispose !== "function") throw new TypeError("Object not disposable.");
        if (inner) dispose = function() { try { inner.call(this); } catch (e) { return Promise.reject(e); } };
        env.stack.push({ value: value, dispose: dispose, async: async });
    }
    else if (async) {
        env.stack.push({ async: true });
    }
    return value;
};
var __disposeResources = (this && this.__disposeResources) || (function (SuppressedError) {
    return function (env) {
        function fail(e) {
            env.error = env.hasError ? new SuppressedError(e, env.error, "An error was suppressed during disposal.") : e;
            env.hasError = true;
        }
        var r, s = 0;
        function next() {
            while (r = env.stack.pop()) {
                try {
                    if (!r.async && s === 1) return s = 0, env.stack.push(r), Promise.resolve().then(next);
                    if (r.dispose) {
                        var result = r.dispose.call(r.value);
                        if (r.async) return s |= 2, Promise.resolve(result).then(next, function(e) { fail(e); return next(); });
                    }
                    else s |= 1;
                }
                catch (e) {
                    fail(e);
                }
            }
            if (s === 1) return env.hasError ? Promise.reject(env.error) : Promise.resolve();
            if (env.hasError) throw env.error;
        }
        return next();
    };
})(typeof SuppressedError === "function" ? SuppressedError : function (error, suppressed, message) {
    var e = new Error(message);
    return e.name = "SuppressedError", e.error = error, e.suppressed = suppressed, e;
});
/** Request ids of the messages this plugin delivers start with this; a stop order's ends in `:cancel`. */
const OWN_REQUEST = 'dui-';
function typedAfter(event, after) {
    if (event.type !== 'user/message' || event.time <= after)
        return false;
    const source = event.data.source;
    return source.kind === 'user' && !('rpcId' in source && source.rpcId.startsWith(OWN_REQUEST));
}
/**
 * Tell whether a message of the user's own reached a thread after a time.
 * @param ctx - the plugin context, with the session query service.
 * @param agent - the thread's live agent.
 * @param since - the time; a message logged at or before it does not count.
 * @returns whether the thread's events hold a user message after `since` that this plugin did not deliver: an answer, a
 * follow-up or a stop order sent from a view does not count. The thread's stored log is read, so the answer is the same
 * after a Host restart.
 */
export async function userSpokeSince(ctx, agent, since) {
    const env_1 = { stack: [], error: void 0, hasError: false };
    try {
        const after = Date.parse(since);
        const observed = __addDisposableResource(env_1, await ctx.sessionQuery.observeSession(agent.id), false);
        return observed.events.some(event => event.seq >= observed.inheritedEventCount && typedAfter(event, after));
    }
    catch (e_1) {
        env_1.error = e_1;
        env_1.hasError = true;
    }
    finally {
        __disposeResources(env_1);
    }
}
//# sourceMappingURL=user-messages.js.map