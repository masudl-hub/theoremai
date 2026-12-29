# Host (`@theoremjs/agents/host`)

Optional helpers for host applications. **Not** part of the turn kernel —
import when you want shared reply/status glue, cutout-trace flushing, or live
structured-output preview without reimplementing it per route.

Host-driven tool execution (MCP servers, web UIs, schedulers) does not live
here: register a `type: 'host'` profile (`HostProfileDefinition` — `tools.allow`
ceiling, optional `observability`, optional `guardrails` narrowed to
`HostGuardrailsSpec` — `detect`, `network`;
quota / canary / egress / taint are refused because they guard a model turn — no models)
and call
`invokeTool({ profile, name, input, host })` from `@theoremjs/agents/kernel`. The `host`
slot carries opaque application context to `handler` / `preTool`
(and turn stages — see `docs/contracts/stages.md`) and is never traced or sent
to a provider. Application context that belongs in the trace goes in
`metadata`, which the invoke's trace record stores untouched. See `docs/contracts/kernel.md` (“Host profile” and “Host context
slot”).

## Export

| Field | Value |
| --- | --- |
| Import | `@theoremjs/agents/host` / `jsr:@theoremjs/agents/host` |
| Module | `src/host/mod.ts` |

## Ownership

| Path | Role |
| --- | --- |
| `src/host/reply.ts` | JSON responses + HTTP status constants |
| `src/host/client-turn.ts` | What a client may read of an event or a caught failure, by who reads it: strips `errorInternal` (any event, and guardrail decisions) / `evidence.raw` for a visitor |
| `src/host/mint-trace.ts` | Cutout mint trace flush helpers |
| `src/host/readStreamingJsonStringField.ts` | Incomplete JSON string preview |
| `src/host/mod.ts` | Public barrel |

## HTTP replies

| Export | Role |
| --- | --- |
| `json(status, body, cors)` | JSON `Response` with merged CORS headers |
| `caughtStatus(err)` | The status of the error's kind (below); an unrecognised throw is `internal` → `500` |
| `HTTP_OK` | `200` |
| `HTTP_BUSY` | `429` |
| `HTTP_NOT_FOUND` | `404` |
| `HTTP_METHOD` | `405`. The web handlers do not send it: a route or method they do not serve gets `404` with kind `not_found`, as the Gemini API answers an unknown path or method. |

`caughtStatus` by kind:

| Kind | Status | Kind | Status |
| --- | --- | --- | --- |
| `config` | 500 | `unavailable` | 503 |
| `request` | 400 | `bad_response` | 502 |
| `conflict` | 409 | `network` | 502 |
| `not_found` | 404 | `timeout` | 504 |
| `input` | 422 | `safety` | 422 |
| `action` | 403 | `blocked` | 403 |
| `auth` | 401 | `declined` | 409 |
| `rate_limit` | 429 | `failed` | 502 |
| `unsupported` | 422 | `cancelled` | 499 (client closed request) |
| `busy` | 503 | `internal` | 500 |

`auth` is 401 whichever key was refused. A key the host's vault lacks (a model's
slot left empty: `the vault has no key in slot '<slot>'`) is `auth` too; keys
come only from the `vault` the host passes, through the slot the profile names.
When the refused key is the host's own provider key rather than one the caller
supplied, the host may prefer to reply 500 itself.

Example:

```ts
import { caughtStatus, HTTP_BUSY, json } from "@theoremjs/agents/host";

try {
  return json(200, { ok: true }, cors);
} catch (err) {
  // Pass the profile's labels so its wording wins over the defaults.
  return json(caughtStatus(err), { error: publicError(err, profile.labels) }, cors);
}
```

Quota busy responses typically use `HTTP_BUSY` after `takeSlot` returns `busy`;
when it returns `quota`, reply with `quotaExhausted(profile)` as above (`429`,
the labels' `quota.exhausted`).

## Client-safe turn events

Before forwarding `TurnEvent`s to browsers, SSE, or mobile clients, strip
host-only diagnostics:

```ts
import { forClientEvents } from "@theoremjs/agents/host";
import { runSession } from "@theoremjs/agents";

const live = await runSession({ profile: "site.live" }, { vault });
for await (const event of live.events()) {
  ws.send(JSON.stringify({ type: "events", events: forClientEvents([event]) }));
}
```

Save a turn's `providerState` and history on the server, from the event itself. The visitor's
copy has neither, because they hold private context, hidden tool data, and the model's signed
thinking. A live call's page resumes the call, so `provider_checkpoint` keeps both.
A call's first event loses its `reasoning` for the same reason: the signed thinking goes back to
the model from your server's copy.

`createTheoremHandler` and `createTheoremConversationCore` put a saved conversation through the same
options when a page reads it, and `startConversation` puts the view it returns through them. Each block
goes through as the event it was made from: text as `text`, a call as its first event and then as each
event of its run, a reply's end as `done`. When `redact` returns an event of another type, the page gets
nothing of that block. A call whose first or last event is held back is not sent at all. A rebuilt event has only
what its block keeps: an `error` has its words and the kind `internal`, and a `late_results` has the
stage `pre_turn`. A step inside a call goes through as its call's `progress` event, as it did live. Its `data.agent`
is the call's name, because a saved step does not keep which agent ran it. A file that your app saved with a `uri`
goes through as a part of a `complete` event that has an empty `name`. A saved file whose reference is lost, with
no `uri` and no `data`, goes through as a part with `uri: ''`. So write `redact` to judge what an event says. The store keeps each block whole. A block's `host` holds your app's own
values, which Theorem cannot judge, so the page gets all of them unless `redactHost` picks.

Outbound canary/egress for live is applied inside `runSession`. Hosts that
build a custom relay still may call `processLiveOutboundBatch` /
`finalizeLiveOutboundTurn` directly — prefer `runSession` when possible.

A relay reads each text frame from the live client with `parseLiveClientMessage`
(`@theoremjs/web/server`): JSON that passes the live client's schema, else a
`request` error the relay sends back as an `error` envelope,
`{ type: 'error', error, errorKind }`. The live client reads every envelope
against its own schema: a kind it does not know reaches `onTurnEvent` as
`unsupported`, and one that fails its check (an envelope, or one event in an
`events` envelope) as `malformed`, left out as `bad_response`: the session
goes on, and an `events` envelope's other events stand.

The live client starts with an open message validated by `parseLiveOpenMessage`.
It contains options, client context, portable history, optional `providerState`, and absence duration.
The relay uses `createTheoremSessionBoundary` to authenticate the conversation before upstream transport.
Its `prepareLiveOpen(open, profile, serverContext?)` rejects unowned checkpoints and removes system-role history. It refuses a model or effort the page picked unless `profile` sets `allowModelSelect` (or the binding sets `allowEffortSelect`).
Put its `toolExecution` and `pageExecution` on the `SessionRequest` as `execution` and `pageExecution`. To run [background tool calls](./kernel.md#background-tool-calls), also set your `background` service there.
Persist checkpoints with `recordCheckpoint` before browser delivery. Forward page results to `answerPageResult`.
The opening frame is not a `LiveClientMessage`. Sending it later produces a request error.

The live client's `context` message carries the page's whole package, replacing the last. It goes to `session.sendContext` as the `client` sender's package: background the model reads without replying, such as the page the visitor is on. The profile's `inputs.context` decides whether the browser may send it and how long it may be.

The live client takes a dropped call up again when the provider gave a resumption handle (`live.sessionResumption`): status `reconnecting`, a try after each wait in `reconnectDelaysMs` (default 0.5, 1, 2, 4 and 8 seconds; `[]` never tries), then a `network` failure. The tries start again from the first only when the call stayed open longer than the longest wait and at least one second, so a relay that opens each call and drops it runs out of tries. The session's `ended` event (the provider's time limit) is taken up the same way when there is a handle, unless the host set `resumeOnEnded: false`; without a handle it is the end of the call. A close after an `error` envelope is the end of the call, not a drop. So is a close after an `error` event with `errorKind: 'safety'`, which a guardrail sends when it ends the session: the client never takes that session up again, so its withheld reply goes no further. A close after another `error` event is a drop.

A relay only forwards the live client's tool messages. The session holds the
model's calls and gates (see [`stages.md`](stages.md), "`LiveSession.executeTool`"),
so the relay passes the browser's `executeTool` message, less its `type`, to
`session.executeTool` and answers with one `executeToolResult` per message:

| `status` | When | Carries |
| --- | --- | --- |
| `settled` | The call ran and the model has its answer | `callId` |
| `dispatched` | The call is the page's to answer | `callId`, `grantId`, `arguments` |
| `gated` | The call waits on a gate | `callId`, `gate` |
| `refused` | `executeTool` threw | `callId`, `body`: `{ error: publicError(err, profile.labels), errorKind }` |

A tool the browser answers (a `function` tool whose result lives in the page) is
dispatched to the page with a grant. `LiveSessionClient` answers the grant with the
`pageTools` function of that name: `{ callId, operationId, grantId, output }`,
`failed: { code, message?, details? }` when the function returns `{ failed }`, or
`unanswered: true` when the page has no function for the tool or its function throws.
The relay passes the answer to `answerPageResult`. The tool is registered with `answeredBy: 'page'` and no handler: the kernel
returns what the page sent, so the tool's `output` schema checks it
and a mismatch reaches the model as an ordinary tool failure. A `failed` answer settles the
call as a handler that throws `ToolFailed` does: kind `failed`, the page's `code`, and its
`message`, or the `code` when there is none, for the model. The page picks the code. With no
`page` the call fails to the model, naming the tool.

In a chat, the turn's stream carries the same dispatch as a `dispatch` tool event. The page
answers its grant on `/page-result` with `page: { output }`, `page: { failed }`, or
`page: { unanswered: true }` when it has no function for the tool. `withPageToolDispatch` does this from its `pageTools`, and
`useTheoremChat` applies it, with no prompt.

A relay whose tools run on another server can start each call itself. Its `ready`
envelope then carries `startsToolCalls: 'relay'`, and the page sends no `executeTool`
until the relay pushes it an unasked `executeToolResult`: `dispatched` runs the page
tool and `gated` calls `onGate`. The tool server runs the call with `invokeTool` and the
same session store, with `sessionPageDispatch` on a page broker the two servers share. The relay
settles the call with `session.answerToolCall({ callId, events })` and waits on its `amended`. Left out, the page
starts each call, as above. See the [web README](../../web/README.md#run-calls-on-another-server).

A relay sends the page its own messages with `liveHostEnvelope(message)`: a `host`
envelope Theorem does not read. `LiveSessionClient` gives each one to `onHostMessage`
as it arrives. Without that option, it reaches `onTurnEvent` as `unsupported`.

The kernel never times out an ungated held call, so the relay does:
`attachStudioLiveSession` starts a timer when the model makes a call
(`clientCallTimeoutMs` in its options, default 20 s) and clears it when the
browser's `executeTool` for that call arrives or the call settles or is
cancelled. When it fires the relay calls `session.executeTool` with
`page: { timedOut: true }`, and the kernel fails the call with
`tool.page_timed_out` ("The page didn't answer"). The browser's
late answer is then refused like any `executeTool` for a settled call.

| Export | Role |
| --- | --- |
| `forClient(event, options?)` | Copy one event for its reader. For a visitor (the default), without `errorInternal` (it rides error events, an ended Live session, a tool call's failure such as a refused OAuth refresh, a host hook's crash (`hook_failed`), guardrail decisions, and a compaction's `failure` and `providerFailure`; `errorKind` and the user's `error` stay), an error event's `refusedMedia`, and a guardrail decision's `errorSummary`; strips the `reasoning` on a call's first event; strips `evidence.raw` unless `includeEvidenceRaw: true`; strips a tool loader's `loadedTools` and a `stage` event's `tools`; strips `providerState` and a compaction's `summary`, and empties `history`, on `done` (its `compaction`) and `compaction` events; always strips `GuardrailHit.match`. With `reader: 'builder'`, the raw reason stands where the visitor's wording did: an error event's `error` and an ended session's `message` are their `errorInternal`, a tool call's `failure.error` is its `failure.message`, and a guardrail decision keeps its `errorInternal` and `errorSummary`. A called agent's event, which rides in its call's `progress` `data.event`, is copied by the same rule. With `redact`, the app's own rule runs on each copy last, the called agent's event included |
| `forClientEvents(events, options?)` | Batch helper for Live relays and HTTP stream flush |
| `clientError(err, labels?, options?)` | A caught failure as `{ error, errorKind }`, by the same rule as `forClient`: the profile's wording for a visitor, the raw reason for a builder. The body of an error reply |
| `ClientTurnOptions` | `{ includeEvidenceRaw?: boolean; reader?: 'visitor' \| 'builder'; redact?: (event: TurnEvent) => TurnEvent; redactHost?: (host: JsonObject) => JsonObject \| undefined }` |

`reader` says who reads the copy, and `'visitor'` is the default. `'builder'` is for a
development tool that runs on the builder's own machine with the builder's own keys, as the
studio does. Never set it on a page that visitors reach: the raw reason can name options, hosts
and tools.

`publicError(err, profile.labels)` is the visitor's wording alone. `clientError` gives the
same wording with its `errorKind`, and follows `reader`.

## Cutout mint trace

| Export | Role |
| --- | --- |
| `flushMintTrace` | Write a held turn record, then one `cutout` record in the same trace |
| `CutoutTape` | What the host observed: `ok`, `ms`, `url`, input/output hashes, the upstream exchange, error text |
| `TraceSink` (imported) | From `src/observability/trace-sink.ts`, the type-only sink contract |

For a side effect the host makes after a turn (for example an image cutout)
that belongs in that turn's trace. Run the turn into a `memorySink`, make the
call, then pass the profile the turn ran on, the held record, the tape, the
host's `app` metadata and the real sink to `flushMintTrace`. It throws when the
held turn ran on a different profile:

- The turn record is written unchanged.
- The second record holds one `cutout` span (CLIENT) whose parent is the turn's
  root, timed to end now and to have lasted `ms`. It carries `server.address` /
  `url.path`, `theorem.cutout.input.sha256` / `theorem.cutout.output.sha256`,
  the exchange as a `theorem.upstream.row` event, and any error text as an
  `exception` event stored by hash. Status is `OK` or `ERROR` from `ok`.
- It is built under the observability policy of the profile the turn ran on and
  carries the turn's metadata plus `app`.

## Structured JSON preview

`readStreamingJsonStringField(jsonText, key)` reads one string field from
**incomplete** JSON while structured output streams as text deltas. Hosts use
it for live UI previews; it is not a JSON validator and never throws on truncated
input.

```ts
import { readStreamingJsonStringField } from "@theoremjs/agents/host";

const preview = readStreamingJsonStringField(buffer, "mermaid");
// returns decoded prefix even before closing quote
```

| Behavior | Detail |
| --- | --- |
| Locator | `"key"`, then `:` and an opening quote (whitespace allowed); an earlier `"key"` not followed by a string value is skipped |
| Escapes | Every JSON escape (`\n`, `\t`, `\uXXXX`, …); an escape cut off at the end of the buffer is left out; an unknown one reads as its letter. Shares its reader with `argumentsSoFar` |
| Incomplete buffer | Returns prefix for live UI preview |
| Missing key, or a value that is not a string | `null` |

Does not validate full JSON documents.

## Exported API

| Export | Role |
| --- | --- |
| `json`, `caughtStatus` | A JSON reply, and the HTTP status for a caught error |
| `HTTP_OK`, `HTTP_BUSY`, `HTTP_NOT_FOUND`, `HTTP_METHOD` | Status constants |
| `forClient`, `forClientEvents`, `clientError`, `ClientError`, `ClientTurnOptions` | Client-safe turn events |
| `flushMintTrace`, `CutoutTape` | Cutout mint trace |
| `readStreamingJsonStringField` | Structured JSON preview |
| `inputSchemaForModel`, `markedFieldsIn` | A tool's input schema as a model reads it, and the fields marked `exposeToModel: false` that an input sets ([kernel](kernel.md#input-fields-the-host-fills)); for a door whose client is a model |
| `outputForModel` | A value as a model reads it under a schema: every field marked `exposeToModel: false` left out, at any depth ([kernel](kernel.md#output-fields-the-model-does-not-read)); for a host that gives a model a tool's output outside a tool result |

```theorem-evidence
{
  "sections": {
    "Export": {
      "supports": [
        { "kind": "source", "path": "src/host/mod.ts" },
        { "kind": "config", "path": "package.json" }
      ]
    },
    "Ownership": {
      "supports": [
        { "kind": "source", "path": "src/host/mod.ts" },
        { "kind": "graph", "path": "docs/_map.mjs" }
      ]
    },
    "HTTP replies": {
      "supports": [
        { "kind": "source", "path": "src/host/reply.ts" },
        { "kind": "contract_test", "path": "tests/host/host.test.ts" }
      ]
    },
    "Client-safe turn events": {
      "supports": [
        { "kind": "source", "path": "src/host/client-turn.ts" },
        { "kind": "contract_test", "path": "tests/host/client-turn.test.ts" }
      ]
    },
    "Cutout mint trace": {
      "supports": [
        { "kind": "source", "path": "src/host/mint-trace.ts" },
        { "kind": "contract_test", "path": "tests/host/host.test.ts" }
      ]
    },
    "Structured JSON preview": {
      "supports": [
        { "kind": "source", "path": "src/host/readStreamingJsonStringField.ts" },
        { "kind": "contract_test", "path": "tests/host/readStreamingJsonStringField.test.ts" }
      ]
    },
    "Exported API": {
      "supports": [
        { "kind": "source", "path": "src/host/mod.ts" },
        { "kind": "contract_test", "path": "tests/host/host.test.ts" }
      ]
    }
  }
}
```
