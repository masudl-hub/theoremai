# Kernel (`@theoremjs/agents/kernel`)

Type-first contracts for profiles, turns, tools, compaction, stop/resume, and
`runTurn`. Import here when a host needs the kernel surface without pulling
first-party protocols or providers.

## Export

| Field | Value |
| --- | --- |
| Import | `@theoremjs/agents/kernel` / `jsr:@theoremjs/agents/kernel` |
| Module | `src/kernel/mod.ts` |
| Schema subpath | `@theoremjs/agents/schema` → `src/kernel/schema.ts` |
| Interface subpath | `@theoremjs/agents/interface` → `src/interface/mod.ts` ([Headless interface](#headless-interface)) |
| Also on | Root `@theoremjs/agents` / `mod.ts` re-exports the same interface helpers and many kernel exports |

## Ownership

| Scope | Path |
| --- | --- |
| Tree | `src/kernel/` (engine, registry, `stop.ts`, `types.ts`) |

## Facts and policy

**Rule: "Host decides, Theorem runs."** Two hosts shipping contradictory
products can run the same unforked kernel version; no end user and no model
may observe a decision the host did not make.

**Facts vs policy.** Provider wire shapes and protocol metadata may ship in `@theoremjs/agents/providers`. Product policy may not (prompts, personas,
end-user copy, demo apps, channel behavior). The kernel may ship overridable
defaults for mechanism text via the guardrails labels; it may not ship
unreplaceable copy or bundled product. Demo fixtures and cookbooks live in the repo-private
`studio/` package (`@theoremjs/studio`), never in the published artifact.
Package verification checks both agents and React output for Studio modules.
The React build type-checks the local Studio prototype, then removes it from the emitted package.

| Id | Property |
| --- | --- |
| P1 | No ambient authority — `defineProfile` / `defineProvider` succeed with every Deno permission denied (no env, net, read, write, run, ffi, sys). Deno loads the static module graph without consulting the permission system; construction must not exercise ambient I/O beyond that (`tests/kernel/zero-permission-import.test.ts`) |
| P2 | No unownable words — every user- or model-visible string is host-supplied or an overridable registered labels default |
| P3 | No buried policy — behavioral defaults are declared typed profile-schema fields, never only implementation constants |
| P4 | Inert extras — deleting optional packages (studio) changes no kernel behavior |

Continue-instruction text is the labels' `continue.instruction`, overridable
per profile (`labels`) or process-wide (`overrideLabels`). Only text profiles
send it (`CONTINUE_INSTRUCTION_TYPES` in `src/kernel/stop.ts`, which the
studio also reads); image and speech continue by re-sending the host's
request unchanged. Composer labels in `src/interface/` are semantic
keys only; English lives in `@theoremjs/react`.

Wire shapes are facts, declared once: every turn event is a zod schema in
`src/kernel/turn-events.ts`, and its TypeScript type is that schema's inferred
type. Policy modules such as `stop.ts` import those types; they never restate them.

The kernel names no vendor and states no rule about a model. A provider's own rule, default
or wire mapping (such as how its end reason becomes a `TurnStop`) lives with its protocol under
`src/providers/`, and `docs/contracts/providers.md` states it. The `no-vendor-outside-providers`
ast-grep rule fails any other file in `src/` that names one; secret detectors, attack corpora and
the CLI's switches are exempt, since they state no rule about a model.

A `filtered` stop comes from the provider's filter or from a Theorem guardrail.
`isGuardrailStop` in `src/kernel/stop.ts` tells them apart by `native`, so the
interface never words Theorem's own stop as the provider's.

## Profiles

A `Profile` is the contract defining an agent’s capabilities and the rules for its interactions. Its type determines which settings it accepts.

Hosts declare agents with `defineProfile` / `registerProfile` (or
`registerProfiles`). `getProfile` / `hasProfile` / `listProfiles` / `clearProfiles`
manage the default scope's profile registry; `scope.profiles` is another scope's.
Registration validates a profile's tool allow list against the same scope's
`tools`, and resolution reads tools and schemas from that scope only.
A structured schema may mark reply fields `exposeToModel: false` for the agent tools that call
the profile (see [Output fields the model does not read](#output-fields-the-model-does-not-read)).
Resolution takes the mark off before the schema reaches the provider.

A `Profile` binds:

| Block | Role |
| --- | --- |
| `type` | Wire archetype discriminator: `'text'`, `'image'`, `'speech'`, `'live'`, `'host'`, `'decision'`, or `'embedding'` (`PROFILE_TYPES`) |
| `identity` | `handle`, optional `options` and `system` — absent on `host`; `handle` only on `speech` and `decision`. `system` is a string or a list of lines. See [Prompt lines](#prompt-lines). |
| `models` | Host-named `ModelBinding`s (each carries a `protocol`, a registered `provider` ID, and `apiId`), `defaultModel` (registration always sets it: the declared one, else the only key), optional `allowModelSelect`, and `maxSteps` except on `live` — absent on `host`; `decision` binds exactly one model and never selects |
| `tools` | Allowlist ceiling (`allow: ToolId[]`) — present on `text`, `image`, `live`, `host`; absent on `speech` and `decision`. Tier loading (`t1Policy`, `t2Loader`) is declared on `text`, `image`, and `live`; `showData` only on `text` and `image`; `parallel` on every type that takes `tools`; `loopGuard` on `text`, `image`, and `live` |
| `inputs` | Text / `maxTextChars` / attachments / voice / options / context / per-mime limits — present on `text`, `image`; `live` takes `options` and `context` only, and may leave `inputs` out (its channels are `live.ingress`); absent on `speech`; `decision` carries its own `DecisionInputsSpec`, not turn inputs. Each `inputs.options` entry is `{ label?, choices: { value, description? }[] }`; optional `label` / `description` are UI-only. See [Prompt lines](#prompt-lines) |
| `image` / `speech` / `live` | Modality-specific pins (top-level, not nested under `outputs`) |
| `outputs` | Structured, streaming, validation — present on `text`, `image`, `speech`; absent on `live` |
| `turnBehaviour` | `resumption` (`allowContinue`, `autoContinue`, `maxContinues`, `partialReply`) on `text` / `image` / `speech`; `atStepLimit` on **text**; `allowSteering` on **text and live** (inject gate via `profileAllowsInject`; an inject's `released` drops the draft the user never got, and a bad one warns `inject_released_invalid`; see [`stages.md`](stages.md)). Live must omit `turnBehaviour.resumption` (use `live.sessionResumption`) |
| `guardrails` | Quota, detect, blockedReply, network, taint — on `host` narrowed to `HostGuardrailsSpec` (`detect`, `network`); on `decision`, only pre-dispatch `disclosure` is active. A guarded `live` profile (a detector above `ignore` at `live_reply`) always requests its output transcript: `resolveTurn` sets `live.transcription.output` |
| `observability` | Trace destination, scrub, include, sampling (`writeTo`, `sampleRate`, …) |

`inputs.maxTextChars` caps the text of one message. It counts `.length`, like an HTML `maxlength`. It counts the text as the agent receives it, after the page's redaction. The page redacts first (`prepareUserTurn`) and then checks, so the page, the web server and the kernel count one string. `@theoremjs/web/client` loads that step, with Theorem's patterns, when the page sends, not when it opens; a page that cannot load it sends nothing. A longer message is refused with `text.too_long` before the model runs. A message of exactly that length passes. The kernel runs the check when a turn starts, with files or without, and in `resolveTurn`. The web conversation core runs it on a steer inside `steer`, because a steer does not start a turn. Unset, there is no limit. The limit does not bound `transcript` or `stated`.

Closed unions (`thinking`, stop kinds, turn stages,
MIME maps, …) live as `as const` arrays in `src/kernel/vocabulary.ts`. Types are
derived from those arrays. `src/kernel/schema.ts` holds the field catalog and
exports the same arrays, so the `./schema` subpath still has them. A page imports
the arrays without the catalog and its docs. `TURN_STAGES` / `TOOL_GATE_KINDS` /
`AWAITING_USER_INPUT_*` are foundation for the stages cutover
([`stages.md`](stages.md)); text `runTurn` mid-turn inject uses `TURN_STAGES` /
`onStage`. `TOOL_RESUME_CAUSES` names why a refused gate settles: `declined`,
`abandoned`, or `expired` (the host let a sign-in link run out). `EXTRA_FIELDS`
documents tool fields such as `auth.service`, the service a person signs in to, and the studio's own rows, such as `studio.modelId`. A protocol's `options` have no rows here: each protocol's schema describes its own (see [Protocol contract](providers.md#protocol-contract)). `REQUEST_FIELDS` documents every field of a `runTurn` request, and `API_EXPORTS` documents the exports a builder calls by name. `PROFILE_FIELDS` / `fieldMeta` document every authoring
path so host UIs and docs hover the live kernel types instead of copying them.
A field's text is the JSDoc description on the type that declares it, and an export's text is
the JSDoc on its function or class (the first signature of an overloaded function).
`deno task field-docs` walks every catalog row through its type and writes those texts to
`FIELD_DOCS` and `EXPORT_DOCS`; the catalogs read them from there. A `@catalog <path> <text>`
tag on a declaration claims a path: for a map's entries (`models.*`), on the map's property, or
for a studio field whose name differs from its path. With no text, the description is used.
Only the detector and boundary rows of `guardrails.detect` take their text from elsewhere:
`DETECTOR_META` and `BOUNDARY_META`. The tests fail when the generated file is stale, when a row
has no text from one of those sources, or when a `@catalog` tag names a path no catalog has.
`PROFILE_FIELDS` and `EXTRA_FIELDS` fail to load when a field has its text in both places.
A `registerTool` row walks both `ToolDefinitionInput` and `RegisteredTool`, and a path that both
declare must have one text. An option's text is the JSDoc on its value in the `as const` list
that names it, for example a value of `TURN_STOP_KINDS`. The generator writes these texts to
`OPTION_DOCS`, keyed by list and then by value. A list that documents only some of its values
is an error. A row's `optionDescriptions` must be an `OPTION_DOCS` entry or the texts of
`DETECT_ACTION_META`, or the field fails to load. The trace catalog's stop, error, permission
and compaction options, the trace's provider names (from each provider's `description`) and the
`error.*` label notes read the same texts. The generator walks every file in `src/` and
`studio/`, and it fails on any table that gives a documented list's values a `doc` of its own.
Which profile types may set each path is owned by `PROFILE_FIELD_SCOPE`
(`src/kernel/profile-scope.ts`): every field's `FieldMeta` carries its
`profileTypes` and `profileTypesReason`, and `defineProfile` rejects a field set
on any other type with that reason. `PROFILE_GRAPH` projects those sections into
the studio authoring graph (spine / branch / optional), taking each facet's
types from the same scope; the frontend must import it rather than inventing
facet kinds. Drift is gated by `tests/kernel/profile-graph.test.ts` and
`tests/kernel/profile-scope.test.ts`.

### Decision profile

A `decision` profile is a separate, bounded execution path for typed decisions.
Its `models` map binds exactly one model: a decision protocol (`systemOne`, or `openRouterDecisions` on OpenRouter), a registered provider ID, and upstream `apiId`.
Credentials inherit the provider registration's slots unless the model overrides them.
The profile's `decision.contract` is the host's stable id for the decision it
makes. The id names the decision on its trace (`theorem.decision.contract`);
it is not sent to the provider and does not limit which questions a call asks. At call time,
`runDecision` accepts non-null JSON `state` and named `choice`, `noul`, `score`, or
`box` questions, then returns validated typed answers and usage.
`validateDecisionRequest` exposes the same generic request checks for hosts to
call before spending quota. `systemOne` posts to TypeSafe's `/v1/systemone`; `openRouterDecisions`
posts to OpenRouter's `/api/alpha/decisions`. Bindings may set
`timeoutMs`; omission uses the operation limit (`ProviderLimits`).
A binding has no retry field. The kernel retries a transient failure within its five-second wait budget.
After a `rate_limit` or `busy`, it tries the fallback slot once. The kernel does not check that the
model can answer a question type: the protocol or the provider refuses one it cannot.
Provider-reported cost is used when available. OpenRouter reports one.
Otherwise the provider's prices give an estimated cost.
`typesafeProvider` prices `jev-*` models at $0.042 per million input tokens with output free.
It has no prompt, conversation history, attachments, tools, streaming, or
turn loop; its key comes only from the host's `vault` (`RunDecisionOptions.vault`)
through that slot, and an empty slot throws
`DecisionError('authentication', "The vault has no credential in slot '<slot>'")`.

A `box` question has `instructions` and no criteria. Its answer is `box` with the edges `top`,
`bottom`, `left`, and `right`, plus `confidence`. Each edge is a share of the image from its
top-left corner, from 0 to 1. The kernel rejects an answer whose `left` is not below `right`, or
whose `top` is not below `bottom`.
A `box` question may set `image`: a reference in `assets`, or the state field that holds one,
such as `photo.front`. A reference in `assets` wins over a field of the same name. The kernel
refuses an `image` on any other question type, or one that names no held image. The field never
reaches the provider: the kernel adds the `decision.box_image` label, "Give the box in <ghs02>.",
to the instructions, with a field written in backticks.

A request may carry `assets`: PNG or JPEG images as base64, by reference (`DecisionAsset`).
Write the reference in a string where the image belongs: a value in `state`, a question's
instructions, or one of its criteria. It can be the whole string, such as `{ "photo": "<ghs02>" }`,
or part of one, such as "Which item matches <ghs02>?". The model reads the image in its place.
Keys are never read. The kernel sends only the images that some string references, so choose
references that cannot occur in your text by accident. The kernel checks only the image type and
that the base64 is padded and bare. The provider keeps its own limits on size and count.
`systemOne` refuses a request that sends images or has a `box` question unless the binding sets
`options.images`. `openRouterDecisions` takes no options.

`decision.guardrails.disclosure` is a host hook immediately before the request
leaves the process. It may return `allow` or `block`; a block prevents dispatch.
The hook receives the request's `assets` in its context, because the images leave the process too.
The registry refuses every other guardrail field (`quota`, `detect`, `blockedReply`,
`network`, `taint`) on a decision profile: the decision path runs no turn guardrails, and the
kernel does not scan the state. Decision profiles are served by `createTheoremDecisionHandler`,
`DecisionTransport`, `useTheoremDecision`, and `TheoremDecision` in `@theoremjs/react`.

Every decision writes one trace record through the profile's observability
policy, or through `RunDecisionOptions.sink` when the host passes one: a
`<operation> <apiId>` CLIENT root span (under `DecisionRequest.traceparent` when
given, stamped with `DecisionRequest.metadata`) carrying the
protocol's `gen_ai.operation.name` (`decide` for the first-party decision protocols), `gen_ai.provider.name` from the model binding,
`gen_ai.agent.name` (the profile), the requested and answering model, token
usage and its cost (`theorem.usage.cost_usd`, with `theorem.usage.cost_kind` `reported` or `estimated`), `theorem.decision.contract`, and the state, questions, and answers as
stored JSON content under the profile's scrub policy. The trace holds the type and size of each
image (`theorem.decision.assets`) and never the image. Invalid local requests are rejected before creating a trace. A failed dispatched decision ends
the span `ERROR` with `error.type` its error kind. As with turns, a failed
trace write never fails the decision.

### Transcription profile

A `transcription` profile turns one voice clip into text. It runs through `runTurn`: speech with its input and output swapped.

| Field | Contract |
| --- | --- |
| `type` | `'transcription'` |
| `identity.handle` | The host-owned profile name |
| `models` | One or more model bindings; registration fills `defaultModel` |
| `allowModelSelect` | Lets the interface select a named model; the host's request may name any declared model |
| `inputs` | `voice`, with `maxFiles`, `maxBytes`, `maxTurnBytes`, and `limitsByMime`. `inputs.text` can only be `false`, and registration sets it |
| `guardrails` | `quota` and `detect` |
| `observability` | Trace destination, sampling, scrubbing, and usage inclusion |

The profile has no system prompt, tools, outputs, `maxSteps`, or `providerContinuation`. It plants no canary, because the model follows no instruction and holds nothing of the profile's.

A turn must carry one clip in `input.voice`. A turn with no clip fails with a `request` error, and a `system` on the request fails with a `config` error. The turn yields `text`, `tokens`, and `done`. A clip with no speech yields no `text`.

An agent tool takes text, so a transcription profile is not an agent tool.

### Embedding profile

An `embedding` profile is a first-class model profile with a separate
runEmbedding execution door. It does not enter `runTurn`, `runSession`, or
`runDecision`. The profile selects one or more embedding model bindings in the
same way as other selectable model profiles.

The profile has these fields:

| Field | Contract |
| --- | --- |
| `type` | `'embedding'` |
| `identity.handle` | The host-owned profile name |
| `models` | One or more model bindings; registration fills `defaultModel` |
| `allowModelSelect` | Lets the interface select a named embedding model; the host's request may name any declared model |
| `inputs` | Text and media kinds, accepted MIME patterns, and byte/file limits |
| `guardrails` | Takes no field today: each `guardrails.*` field is scoped to other profile types, and `defineProfile` refuses it with a `config` error. The trace record is scrubbed with the default detectors |
| `observability` | Trace destination, sampling, scrubbing, and usage inclusion |
| `labels` | Host-owned wording for errors and other exposed text |

An embedding profile has no `tools`, `outputs`, `turnBehaviour`, `speech`,
`live`, `decision`, `system`, or `providerContinuation` block. It does not have
generation settings such as temperature, output tokens, reasoning effort, or
compaction.

The input declaration is provider-neutral:

```ts
{
  type: 'embedding',
  id: 'documents',
  identity: { handle: 'Document embeddings' },
  inputs: {
    text: true,
    attachments: { accept: ['image/*', 'application/pdf'] },
    maxFiles: 6,
    maxBytes: 20_000_000,
    maxTurnBytes: 20_000_000,
  },
  models: {
    default: {
      protocol: 'geminiEmbeddings',
      provider: 'gemini',
      apiId: 'gemini-embedding-2',
      options: { outputDimensionality: 768 },
    },
  },
}
```

The public request accepts one input or an ordered list of inputs. An input is
text, media, or a list of text and media parts. Media is MIME-typed data or a
provider-readable reference. It can represent an image, audio, video, document,
or another provider-supported non-text input. The kernel does not require text
when the selected model accepts only media.

The kernel validates structure, MIME patterns, byte limits, and input order.
The selected protocol encodes the parts for its provider or local runtime.

Each embedding protocol declares, through `embeddingLimits(apiId)`, what a
model takes: the MIME types of its media, how many of each kind one input may
hold, and how many inputs one request may carry. The kernel holds a request to
the profile and the model together. A file must be in both accept lists.
`maxFiles` counts the files in one input, and each kind is also held to the
model's own count. `maxBytes` is per file and `maxTurnBytes` is across the
request. A model with no media takes text only. A protocol that declares no
limits leaves the profile's alone. `embeddingRules` and `embeddingMediaIssues`
are the one check, which the kernel throws on and a client runs before it
sends.

runEmbedding resolves the profile, selects the model binding, validates the
input, and calls the protocol's embedding operation. The operation returns
ordered vectors with their dimensions. The kernel rejects non-finite values,
missing vectors, and a result whose order does not match the request.

The operation uses a separate request shape, as `runDecision` does. The shared
provider runtime still supplies credentials, key fallback, abort handling,
budgets, retries, upstream taps, and transport. The embedding request does not
carry turn history, tools, system prompts, or continuation state.

The initial multimodal input vocabulary is:

| Part | Meaning |
| --- | --- |
| `text` | Text supplied to the embedding model |
| `media` | Inline base64 data with a MIME type |
| `media-ref` | Provider-readable URI with a MIME type |

A request can say what its inputs are for with `task`: `'query'` for what
someone asks, `'document'` for what is searched. The kernel refuses any other
value and records it on the trace as `theorem.embedding.task`. The protocol
tells the model in the model's own way, and a model that embeds both the same
way ignores it. The kernel does not choose an output dimension. The protocol's options schema validates `outputDimensionality` and `embeddingLimits` declares model media capabilities.

Embedding model bindings must not assume a network endpoint. A binding can name
an in-process model, a worker, a native inference library, or a local service.
The host supplies the local runtime. The kernel does not load model files or
choose a device.

#### Embedding verification still required

The profile, request, protocol operation, and vector validation are implemented.
Trace-specific embedding attributes and native local execution remain planned.
The following facts need provider evidence before they become runtime claims:

| Area | Unverified assumption | Evidence required |
| --- | --- | --- |
| Google | Gemini Embedding 2 accepts text and a text-plus-image request | Direct requests on 2026-10-16 returned vectors |
| Google | Gemini Embedding 2 accepts `outputDimensionality: 768` | Direct request on 2026-10-16 returned a 768-value vector |
| Google | Gemini Embedding 2 supports synchronous batch requests | A two-input request on 2026-10-16 returned two 3072-value vectors |
| Google | Gemini Embedding 2 supports the planned audio, video, and PDF inputs | Real media requests are still required |
| Google | A `gemma-embedding-2` model is available through this API | The 2026-10-16 model list showed no such model; confirm another service or model ID |
| OpenRouter | Free text embeddings are available | `nvidia/nemotron-3-embed-1b:free` returned a 2048-value vector on 2026-10-16 |
| OpenRouter | Free multimodal embeddings are available | `nvidia/llama-nemotron-embed-vl-1b-v2:free` returned a 2048-value vector for text plus image on 2026-10-16 |
| OpenRouter | Free embedding model discovery is available | `/api/v1/embeddings/models` listed three free models on 2026-10-16 |
| OpenRouter | The tested text embedding model accepts the planned batch input | `liquid/lfm-2.5-embedding-350m:free` returned two vectors on 2026-10-16 |
| Local | A Gemma embedding deployment can use the normalized `embed` result | A local runtime fixture must return vectors for its native input shape |
| Local | A local model can accept non-text input without a text placeholder | A model-specific fixture must exercise its image, audio, video, or document input |
| Local | Model loading and device selection belong outside the kernel | A host integration must register an executor without adding filesystem or device logic to the kernel |
| Batching | Both providers preserve input order and expose usable batch limits | Sentinel similarity checks and limit probes are still required |
| Errors | Provider errors map cleanly to existing Theorem error kinds | Malformed, auth, rate-limit, quota, and unsupported-input probes |
| Usage | Embedding token and cost fields are available and stable | Both providers returned usage for the tested text calls; more models need inspection |

The implementation must keep unsupported facts as `unknown` or `unverified`.
It must not infer a model capability from its name alone.

Multimodal ingress uses provider-neutral `InteractionPart` values;
`InteractionMediaPart.type` is `MediaInputKind` (`image` | `audio` | `video` |
`document`). MIME → kind mapping lives in `MEDIA_INPUT_KINDS` (`schema.ts`)
and is applied by `mediaKindForMime` (`catalog.ts`).

`MEDIA_INPUT_KINDS` names the common MIME types and their kinds: the documented
provider input lists (Google Interactions / Live, verified 2026-09-12) and their
alias essences (`image/jpg`, `audio/x-wav`, `video/x-ms-wmv`, …). It is not a
limit. A type it does not name takes the kind of its top-level type: `image/*`
is `image`, `audio/*` is `audio`, `video/*` is `video`, and any other type is
`document`. So `image/svg+xml` is an image and a Word file is a document. Only a
string that is not a MIME type has no kind; no `accept` list takes it, and a turn
that sends one is refused as `mime_not_allowed`. The profile's `accept` lists decide which types a turn
takes; a provider that cannot read one refuses the call, and the turn goes on
without that file ([Resume policy](#resume-policy)).
The `openAi`, `openRouterOpenAi`, and `openRouterImages` protocols forward a part's MIME verbatim on every `MediaInputKind`,
so their accepted set is open-ended and contributes no additional rows; what
they cannot carry — a `uri` reference part — is refused at request time with
`TheoremError` rather than by a second MIME table (see
`docs/contracts/providers.md`).

A host declares what it accepts only in `inputs.attachments.accept` /
`inputs.voice.accept`. `inputs.attachments.anotherDevice` changes nothing the
kernel accepts: it only lets the composer take its files from another device,
and those files are checked as any other attachment. `mediaChannelForMime(profile, mime)` (`catalog.ts`) is the
public answer to "does this profile take this file, and on which `TurnInput`
channel" — hosts filter and route channel ingress with it and keep no MIME table
of their own.

One check decides whether a turn's files are accepted: `attachmentIssues(rules,
files, clips)` (`attachments.ts`). It returns every reason at once — channel not
accepted, MIME not accepted, too many files, a file over its byte cap, the turn
over its total — each file's issue carrying the file's `name` when the host sent
one. The turn is all-or-nothing: `assertTurnAttachments` (run by input
sanitization and by `resolveInputParts`) throws one `input` `TheoremError` whose
`copy` is a list, one label line per issue (`attachmentIssueCopy`), so the
user reads every reason and the builder reads the codes in `errorInternal`
(`attachmentsRefused` builds that error). `attachmentIssueText(issue, labels)`
words one issue for a client that reports issues itself (the composer). An image
profile has no voice channel, and `defineProfile` refuses an attachment `accept`
entry outside images, video, and PDF (`IMAGE_ATTACHMENT_ACCEPT_MIMES`); every
attachment is a reference the model reads, and `maxFiles` caps them. The
headless interface's `validateProfileInputs` runs the same check before a send.
The name is never sent to the model.

Turn media arrives on `TurnInput.attachments` as either inline bytes or a
provider file reference:

| Input | Shape | Ingress |
| --- | --- | --- |
| `TurnBlob` | `{ mimeType, data, name? }` (base64) | MIME acceptance, kind resolution, base64 check, per-file / per-turn byte limits, text-MIME sanitization |
| `TurnMediaRef` | `{ mimeType, uri, name? }` (a file the provider already holds) | MIME acceptance, file count, and kind resolution only — no base64 or byte limits; the host owns upload and cleanup |
| `InteractionMediaRefPart` | `{ type: MediaInputKind, mimeType, uri }` | Provider part emitted for a `TurnMediaRef`; `isMediaRefPart` narrows it |

A **text file** is a CSV, plain-text, or Markdown file (`isTextFile`). The kernel decodes its
bytes in this order (`decodeTextFile`):

1. A UTF-8, UTF-16LE, or UTF-16BE byte order mark.
2. The `charset` the MIME type names. A single-byte charset is read through its table. A charset
   with no table, such as Shift_JIS, is read one byte to one character, so the guard reads only
   its ASCII.
3. UTF-8, when the bytes are valid UTF-8.
4. windows-1252.

The model reads a text file as UTF-8, with no byte order mark and with `charset=utf-8` when the
type names a charset (`modelTextFile`). A CSV's formula cells are escaped in the model's copy.
A redact writes the new text back in the file's own encoding, with its byte order mark
(`rewriteTextFile`). A text file whose bytes are not base64 is refused.

Each protocol says how it sends a reference part, or that it refuses one: see
`docs/contracts/providers.md`.

`ModelBinding` contains `protocol`, registered `provider`, and upstream `apiId` strings,
shared generation settings, optional credential-slot overrides and JSON `options`.
`modelBindingSchema` validates shared data and refuses unknown fields.
Profile registration checks that the provider serves the protocol and parses `options` with the protocol's schema.
The protocol must have an endpoint for the profile type (`unsupported` otherwise).
Cache, storage, and persistence settings belong to protocol options.
The registration owns credential defaults (`keySlot`, `fallbackKeySlot`), and a binding may override them.
Provider vault lookup requires an own property for the selected slot. Inherited credentials and resolvers do not grant access.
A provider may declare `check: { protocol, path }`, a GET on where it serves `protocol`, signed as a call is. `checkKey(provider, { vault, slot? })` reads the slot (the provider's, unless `slot` names a model's own) the way a call does and sends that GET once, with an 8-second limit. A 2xx is `accepted`; 400, 401 or 403 is `refused`; no answer or any other status is `unreachable`. It does not follow a redirect. An empty slot is `empty`, and a provider with no `check` is `unchecked`. `said` is the refusal body, with the key removed and cut to 300 characters.

`registerProvider` returns a `RegisteredProvider` with typed `.model()` and `.decisionModel()` helpers.
The helpers check `options` against the protocol when the binding is made.
Scope `providers` supports registration, replacement, lookup, and listing.
The host registers providers before profiles reference them.
Registration validates the connection and freezes the result.
Each run resolves its provider when it starts. Called agents and compactors resolve independently.
A replacement registration affects later runs, not a run already started.

A protocol owns request encoding and reply decoding. The provider owns the base URL and sign-in.
The kernel owns the transport, keys, retries, and limits.
It validates operations and event authority before client tools run.
The provider contract at
`docs/contracts/providers.md` contains the schemas and credential-resolution rules.

`TurnRequest.sessionId` is an optional key a provider may route and cache one session's calls
by (distinct from `projectId` and native provider checkpoint data). The provider contract says
which protocols send it.

`TurnTokens` shares (`thinking`, `toolUse`, `cached`, `cacheWrite`, `cacheWrite1h`) and `cost`
appear only when the provider reports them — see [Token usage](#token-usage).

THEOREM does not invent provider-API defaults for optional wire fields.
Hosts must set required fields explicitly (`type`, `models`, per-binding
`provider` / `apiId`).
First-party THEOREM opinions that *are* applied when the host omits a knob:
guardrails default on, and Interactions streaming defaults to SSE
(`outputs.streaming.mode` omitted → `stream: true`).

`projectProfile` / `resolveTurn` project a registered profile + `TurnRequest`
into a `ProjectedProfile` / `ResolvedGeneration` the runner and providers consume.
`resolveTurn` reads the request at its boundaries first, as `runTurn` does, so text the
profile blocks is refused before a bad option or context is.


## Prompt lines

Use prompt lines when one agent speaks differently by channel, plan, or any other value a turn can state. Each entry of `identity.system` is a **line**. A line that opens with `when` goes only on turns where it fits.

An **option** is a named value with a list of choices. There is one shape, on two objects. The object says who sets the value.

| Object | Who sets the value | How a turn states it | Shown in a chat UI |
| --- | --- | --- | --- |
| `identity.options` | Your code | `TurnRequest.options` | No |
| `inputs.options` | The person | `TurnRequest.input.options` | Yes, as a picker |

```ts
identity: {
  handle: 'desk',
  options: { plan: { choices: [{ value: 'free' }, { value: 'paid' }] } },
  system: [
    'You are the Harbor desk.',
    'when plan is free: Keep replies to one paragraph.',
    'when reader is student: Explain each term. Write for a {reader}.',
  ],
},
inputs: {
  text: true,
  options: {
    reader: { label: 'Reader', choices: [{ value: 'anyone' }, { value: 'student' }] },
  },
},

runTurn({
  profile: 'desk',
  path: 'web',
  options: { plan: 'free' },
  input: { text: 'Hello', options: { reader: 'student' } },
});
```

| Rule | Owner |
| --- | --- |
| Every line that fits is sent, in order, a blank line apart. `req.system` follows the lines. | `pickSystemLines`, `resolveTurnSystemPrompt` |
| No option is required. If an option is unset, `when tone is warm` does not fit and `when tone is not warm` fits. | `pickSystemLines` |
| If no line fits, the prompt is empty. | `pickSystemLines` |
| Any option fills `{name}` with its value. A line that prints an unset option is not sent, and this includes its private parts. | `fillOptions` |
| A `{name}` that is no option stays as written. | `fillOptions` |
| A value the option does not list is refused. An option name on the wrong object is refused. | `assertTurnOptions` |
| `path` is a code option. Its value is the turn's own `path`, so `options.path` is refused. | `turnFacts`, `assertTurnOptions` |
| A `when` reads options on either object. It uses the activity-label grammar. `+`, `is null`, `has`, and dotted names are refused. | `systemLinesProblem` |
| One name on both objects is refused at start. A `when` that names no option is refused at start. | `systemLinesProblem` |
| A line is a string or a list of parts. A bare `{ private }` in the list of lines is refused. | `assertSystemLines` |
| Marks are settled on the prompt as written, so a dropped line never changes the marks of a kept line. | `pickSystemLines` |
| Two prompts with the same reading send the same text with the same marks, however their parts are cut. | `systemReading` |
| A tool in `tools.allow` may list only paths that `identity.options.path` lists. A turn checks this, because a tool can register after its profile. | `toolPathProblem` |

## Turn lifecycle

`runTurn(request, hostOptions?, sink?)` is the single deterministic execution path
for one **turn-based** agent turn (text / image / speech). It runs on the scope it
is called from (`scope.runTurn`, or the default scope's global `runTurn`); every
step reads that scope's registries and no other. Live profiles use
`runSession` instead (long-lived session; the conversational boundary is
`interactionStatus: IDLE` when the provider sends it, else `turnComplete` — a
gate boundary, not socket teardown). When `sink` is omitted, the runner resolves
`profile.observability` via `resolveTraceWriter` (named destination, inline
sink, or noop). An explicit third-argument sink always wins for that call.

Text turns emit **stage** events and invoke optional `TurnRequest.onStage`
(`docs/contracts/stages.md`): `pre_turn` before the first provider step;
`post_tool` after each tool body (may `deny` or `mutate` the result);
`post_step` once a step's calls settle, before the next model step (may replace
the host's `context`);
`before_end` before egress/validation
finalize (inject may re-enter the step loop under `maxSteps`); terminal `done`;
then `post_turn`. Every stage but `post_turn` can change the model's tool list with
`promote` and `demote`. Inject requires `profileAllowsInject` (`allowSteering` on
text). Invalid affordances yield a follow-up `stage` event with `stageWarnings`.
AbortSignal / stage `abort` end with cancelled `done` then `post_turn`.
`TurnRequest.onEvent` reads each event as it leaves `runTurn`, before the caller
gets it, so an app can act on a turn someone else runs. A throw goes to the caller as
`hook_failed`, which `onEvent` does not read, and the turn goes on (see
[Host hook crashes](#host-hook-crashes)).
Live sessions emit the same stage names around utterance cycles and
`LiveSession.executeTool` (`docs/contracts/stages.md`).

1. **Resolve** — `resolveTurn` picks model, wire `apiId`, `transport`
   (`'interactions'` for Google Interactions, `'openAiCompat'` for OpenRouter/local),
   thinking, tools, structured schema, streaming mode (`outputs.streaming.mode`
   → SSE vs buffered), canary token (minted; the runner replaces it at step 4).
2. **Sanitize** — `sanitizeTurnRequest` reads injection/sensitive spans and acts on
   each per profile guardrails (unless disabled). The runner does this before step 1, once:
   `resolveTurn` reads a host's request the same way, and throws the same refusal.
3. **Compaction (before)** — when `timing: 'before'` and threshold fires, kernel
   runs the compaction profile turn synchronously, then continues with the
   history it leaves (see [Compaction](#compaction)). With `writer: 'provider'` the
   profile's own provider writes the summary, and the turn goes on from the state that
   summary left. The history meter counts text only;
   it reports each media part as `unknownMedia`.
4. **Canary bind** — while the `canary_leak` detector is above `ignore` somewhere, the turn's canary is the
   profile's (`profileCanary`: a hash of the profile id and the resolved system
   prompt, the same on every turn that sends that prompt, so a provider's prompt
   cache holds), and its note goes at the end of the system text.
5. **`pre_turn`** — stage emit + optional `onStage` (may inject). On a text
   turn the opening input is already the last message of turn history.
6. **Provider stream** — `provider.complete` yields partial events; runner may
   drop thoughts per `outputs.streaming.streamThoughts`. Reply text passes the
   progressive-yield gate; thoughts never stop the turn, but their leaks are
   omitted ([guardrails](./guardrails.md)). A tool call the model is still
   writing goes out as `tool_draft` pieces, read at its call's
   `tool_arguments_<kind>` boundary; the runner sends none while it withholds
   the reply. On a profile with `outputs.structured` and no function tools, the
   request carries the schema as its response format, and the reply's text is
   its JSON: it goes out as `structured_draft` pieces under `sse`, and not at all
   under `buffered`. A profile with `outputs.structured` and function tools
   answers through the **answer tool** (`ANSWER_TOOL`) instead: see
   [Structured output](#structured-output). Each provider call has its own gate;
   the turn carries a possible canary opening from one call into the next
   (`canaryCarry` and `thoughtCarry` on the step state), so a token split across
   tool steps is one match.
7. **Tool loop** — while under `maxSteps` (20 model calls when the profile sets none), tool calls execute via `executeRegisteredTool`
   (shared with `invokeTool`), threading the host's `credentials` source (a `CredentialSource`: a `ToolCredentialSource` read one slot at a time as a signed-in tool runs, or a sealed source the run only sends through) for authenticated HTTP/MCP tools and the opaque `host` context slot; `pre_tool` / `post_tool` stages + `preTool` run on that path.
   Every call of a step is announced first. With `tools.parallel: true` they then run side
   by side; left out or false, one at a time in the order the model made them. A call whose
   `pre_tool` answers `waitFor`, or that names tools in `after`, starts its body once those
   calls settle ([stages.md](./stages.md#same-round-batch-rules)). The step ends when each has settled, or has its reply and goes on in the background ([Background tool calls](#background-tool-calls)).
   Each reads the turn's taint, destinations, and visible tools as they stood when the step
   began, so a tool the `tools.t2Loader` loads, or a stage promotes, can be called from the next step. After the step, each call's result is recorded in the order the
   model made the calls, and its `post_tool` may inject. Gate (`stop.kind: 'gate'`) suspends the batch.
   When the model takes another step, `post_step` runs once the step's calls settle, and its
   `context` replaces the host's context the next step reads.
   The runner records each step's reply in portable history: the text it wrote
   (its structured reply, when it gave one), then its tool calls, then their results,
   so the next call reads what the model wrote before its calls.
   The kernel validates native state, and the model's protocol encodes the next request.
   Native continuation does not replace authoritative tool outcomes.
   Server-side `codeExecution` does not consume a runner step.
   A tool the profile's `loopGuard` has closed is left out of the tools of each later
   step; the request names the turn's whole list in `declaredTools`.
   With `atStepLimit: 'answer'`, the last step's request ends with the label
   `turn.last_step`, and a tool the model still calls fails with `not_offered`.
   Files of a type that an earlier turn's checkpoint names in `refusedMedia` leave the
   history before the first call.
8. **`before_end`** — stage before egress/validation. `StageContext.reply` holds
   the answer the model wrote; no text in it means the turn would end with no
   answer. An inject goes into turn history after that answer, and re-enters the
   step loop when under `maxSteps`.
9. **Validation / repair** — structured output validators (`outputs.validation`)
   may trigger repair turns with `input.repair`. The repair prompt is the next
   user message in turn history (image and speech: it replaces the prompt
   input). From the first retry on, the model reads this turn only: the turn's
   input, its tool calls and results, the replies sent back, and the repairs.
   The conversation the host passed is left out, and the turn's `done` carries
   no `providerState`. A retry is not resolved again: it keeps the turn's canary, tool set
   and system prompt. Under `outputs.streaming.mode: 'sse'` text and media
   stream as they arrive; under `'buffered'` they are held until the reply
   passes. Each retry is marked with an `attempt` event. Out of retries, the last
   attempt goes out as it is, with its buffered events, and its `structured`
   event lists the fields still invalid as `failed: [{ path, error }]`.
10. **Egress** — progressive yield on the provider stream (canary, prompt
   echo, the other `guardrails.detect` detectors, a host's own) releases
   cleared prefixes: the detectors and a host's patterns hold exactly what could
   still become a match, a host's `find` a fixed tail; end-of-attempt may still refuse, repair, or withhold. SSE streaming and egress can both stay enabled.
11. **Trace** — the turn records one `invoke_agent` span tree (model calls,
   HTTP tries, tools, stage events) and writes it as one `TraceRecord` to the
   request's sink, else `profile.observability`; failures are swallowed.
   Providers tap each request body and data row (`tapUpstream`), recorded as
   `theorem.wire.request` / `theorem.upstream.row` under the include flags
   ([observability.md](observability.md#trace-records)).
12. **Terminal `done` then `post_turn`** — one `done` event with optional
    `stop`, optional `compaction` signal (`timing: 'after'`), then observe-only
    `post_turn`. Each model call emits a `tokens` event. A call that threw or was
    stopped emits one when its provider had reported tokens by then.
    The final `done.tokens` contains their aggregate usage (see [Token usage](#token-usage)).

`continueFrom` on `TurnRequest` resumes a resumeable stop. On a text profile the
turn's user message is the labels' `continue.instruction` (a continue turn takes no
`input.text`); the host passes the partial reply as the last assistant message in
`input.history`. On image and speech nothing is added: the host re-sends the
original request and the turn runs it again in full. `continueFrom` carries only
the `stop` being resumed. A model call that failed `busy` is one the turn may send
again itself (see the re-send rules below).

Trace context on the request, all optional:

| Field | Recorded as |
| --- | --- |
| `traceparent` | W3C parent of the root span; the turn joins that trace. Without it the turn starts a new trace. A malformed value throws. |
| `projectId` | `theorem.project.id` |
| `conversationId` | `gen_ai.conversation.id` |
| `links` (`TurnTraceLink[]`) | Span links on the root: `{ traceparent, kind: 'resume' \| 'continue' \| 'retry', stop? }` |
| `metadata` | Stored on the record untouched |

The terminal `done` carries `traceparent` (the turn's root), which a later
request passes in `links`. `ToolContext.traceparent` is the call's
`execute_tool` span, so a tool that runs a specialist or makes its own
outbound calls parents them there. `RunControls` holds these fields and `signal`.
`TurnRequest`, `SessionRequest`, `InvokeToolRequest`, `DecisionRequest`,
`EmbeddingRequest`, and `CompactHistoryRequest` all take it, and each records
the fields the same way.

`TurnRequest` and `SessionRequest` share `AgentRunRequest`, so a live call takes
`model`, `effort`, `execution`, `background`, and `pageExecution` as a turn does.
A live call resolves `model` and `effort` by the same rules: the profile must
declare them. The trace records `model_select` and the effort.

`runTurn`, `runSession`, `resolveTurn`, and `projectProfile` refuse a `'host'`
profile with `TheoremError` (`requireModelProfile`); host profiles only execute
tools through `invokeTool`.

A compaction profile resolves its own registered provider. `compactHistory` and turn-time
compaction use the same host options and credential vault as other registered operations.

## Stream events

`runTurn` yields `TurnEvent`. Protocols yield the narrower `ProtocolEvent` union.
The kernel validates protocol events before it releases them or executes client tools.

| `type` | Payload highlights |
| --- | --- |
| `thought` | Model reasoning stream (read for images, links, canary, prompt echo and boundary markers, and never stopped: a leak is flagged by default and omitted where the profile sets `redact` or `block`; dropped when `streamThoughts: false`) |
| `thinking` | None. The model is thinking and `streamThoughts` is `false`, on this profile or on an agent that called it. Sent once in place of each run of thoughts, so a page can say so; the thoughts' words stay in the trace |
| `text` | User-visible assistant text |
| `tool_draft` | A piece of a tool call the model is still writing: `callId`, `name`, `text` (the next piece of its arguments' JSON). A preview only: the `tool` event with the same `callId` is the call. A draft stops when its call's check would redact or block what it holds, or when its `name` changes. Sent only when the provider streams the reply |
| `client_renderable_draft` | The next piece, `text`, of one `field` a call is writing for the person (`callId`, `name`, `replaces?`), read at `reply`. A preview only: `client_renderable` is the content. Sent only when the provider streams the reply. See [Content for the person](#content-for-the-person) |
| `client_renderable` | What a completed call made for the person: `callId`, `name`, `content` (the declared fields), and `replaces?`, the callId of the call that first drew the item. Read at `reply` (`live_reply` in a live session). See [Content for the person](#content-for-the-person) |
| `tool` | Tool call (`phase`: `running` / `progress` / `draft` / `complete` / `gate` / `error` / `cancel`, …; `pause` deprecated). A function tool's stream handler yields `{ kind: 'draft', text }` to preview its output as it writes it; each piece goes out as a `draft` phase, read first at the call's `tool_output_<kind>` boundary. An HTTP tool's successful text or JSON body goes out the same way as it arrives, with its credential replaced before any piece shows; an MCP tool's result arrives whole. A match there stops the drafts, and the `complete` output is still read whole. A function or agent tool's `progress` is read whole at that boundary too: one a check stops is not sent, and its `guardrail` event is. A step a function tool reports goes out as `progress` too (see [Tool steps](#tool-steps)). Drafts are sent only under `sse`, and the model never reads them |
| `structured_draft` | The next piece of a structured reply's JSON, `text`, read at `reply` as the reply's text and then at `reply_structured`, where the whole is read: a match there stops the drafts. A preview only: the `structured` event that follows is the reply. Sent only under `sse`, and not when the reply was held for its verdict |
| `structured` | Parsed JSON object when the profile names a structured schema; `removed` lists what item rules took out, `failed` the fields still invalid when validation ran out of retries |
| `attempt` | The turn threw the reply so far away and asks again: `attempt` counts the retries (1 for the first), `reason` is `validation`, or `egress`. The text, media, structured, and citation events before it in the turn are not the reply. `keptReply(events)` drops them; `foldTurnEvents`, `appendAssistantEventsToHistory` (one assistant message per reply) and an agent tool's output read only the kept reply |
| `resend` | The turn sends a failed model call again ([Resume policy](#resume-policy)). `reply` (`ResendReply`) is what became of the failed call's reply events (text, media, structured, structured draft, citation), every one since the last `tool`, `resend`, or `attempt` event, or the turn's start. `'retracted'`: they are taken back, and `keptReply(events)` drops them, as does every reader built on it. `'continued'`: `partialReply: 'continue'` kept its words, and the host adds `notice`, the profile's `resume.reply_continued` words (`withPublicLabels`), which `foldTurnEvents` keeps as a `resumed` block (before those words, so they stay one block) and `ChatTranscript` draws in the reply's status row. `'unshown'`: the call showed nothing |
| `late_results` | The message `lateResults` put in the conversation, `text`, the calls whose results it holds, `operationIds`, where it landed, `stage` and `step`, and `inReply`, which is true when it landed inside a reply. A history built from events takes it as a role `user` message where the turn put it. See [Late results](#late-results) |
| `media` | Generated image/audio bytes + mime |
| `grounding` | Google search metadata: Live `groundingMetadata`, and Interactions tool results (`google_search_result` `search_suggestions` → `searchHtml`). Maps sources add normalized `chunks[].maps` (`title` / `uri` / `placeId`); the raw payload rides on `metadata`. The sources themselves travel as `citation` |
| `citation` | `sources` (`title` / `uri` / `type` / `placeId?`) a provider or a tool cited. From a provider: Google `url_citation` / `place_citation` annotations and `google_maps_result` places, OpenRouter citations and `url_citation` annotations. From a tool: its `sources(output)` on a completed call, with the call's `callId` (see [Tool sources](#tool-sources)) |
| `evidence` | Provider-native attachments. Google code execution sets `kind` (`code_execution_call` / `code_execution_result`) plus parsed `code` / `result` / `isError` / `id` / `callId`, and always keeps `raw`. Live ASR uses `input_transcription` / `output_transcription` (optional `interim`); Live `voiceActivity` uses `voice_activity` (`raw`); session resumption uses `session_resumption` + `resumable`. `partial: true` marks a step the provider started and never finished (the stream ended first); a partial tool call never runs. |
| `session` | Live control: `closing_soon` (optional `timeLeftMs`); `ended`, the provider's close after it warned of one — not an error: `ended { cause: 'go_away', code, closedAfterMs, errorKind? }` (`errorKind` when the code is not 1000), `timeLeftMs` (the last warning's window), `message` (the user's wording, labels `live.session_ended`) and the raw close as `errorInternal`; `waiting_for_input`, `turn_complete` (one spoken response ended), `working` (server still reasoning / awaiting async tools), `idle` (cycle boundary) |
| `stage` | Turn timeline (`stage`: `pre_turn` \| `pre_tool` \| `post_tool` \| `post_step` \| `before_end` \| `post_turn`) — see [`stages.md`](stages.md). With `released`, an inject dropped the reply past that many characters: `keptReply` cuts it there. In a live call, `wake` is the id of the `wake()` that started the turn |
| `tokens` | One per model call, after that call's output: `TurnTokens` (see [Token usage](#token-usage)); may gate `meter: 'input'` |
| `response` | Protocol → runner only, never yielded by `runTurn`: the response identity (`id`, `model`, and `upstreamProvider`, the upstream host a gateway says served the call; OpenRouter chat names it) as soon as the wire names it, and again when it grows or changes. The runner records it on the call's trace span (`gen_ai.response.id` / `gen_ai.response.model`, and `upstreamProvider` as `theorem.response.upstream_provider`), so a call that fails or is cut by a guardrail still names the model that served it |
| `compaction` | `timing: 'before'` ran the compactor: `outcome`, the `history` the turn used, `summary` when compacted, `failure` when not, `droppedMedia`, the meter's count and message counts (see [Compaction](#compaction)) |
| `done` | Terminal or live boundary: `stop` (`completed` / `interrupted` / `generation_complete` / …), `compaction`, `tokens` (the turn's usage), optional `providerState`; when `stop.kind` is `tool` or `gate`, required `tools` (`TurnToolSnapshot`) for host `invokeTool` resume, absent otherwise |
| `provider_checkpoint` | Live native checkpoint in `providerState`, with the covered portable `history` |
| `provider_warning` | Saved provider state did not go back whole: `warning.code` is `provider_state_rebuilt`; `warning.reason` says why (see [Native state and portable history](#native-state-and-portable-history)) |
| `error` | `errorKind` (builder), `errorInternal` (host logs only), and `error`, the user's wording for the kind (profile `labels` → `overrideLabels` → default) — see [Public errors](guardrails.md#public-errors) |
| `hook_failed` | A host hook threw and the turn went on without its answer: `hook`, `stage` (for `onStage` and `lateResults`), `callId` (when the hook ran for a call), `errorKind`, and `errorInternal` (host logs only). See [Host hook crashes](#host-hook-crashes) |

### Host hook crashes

A host hook that throws never ends the turn. Only a failure of the model call
itself does. Each crash is reported once:

| Hook | A throw | Reported as |
| --- | --- | --- |
| `onStage` at `pre_tool`, `preTool`, `onAgentCall` | Fails the call as not started: the call cannot run unapproved | `hook_failed` with the call's `callId`. The call's `tool` `error` event has `failure.code: 'hook_failed'` and the `tool.hook_failed` wording, which the model reads |
| `onStage` at any other stage | The stage applies nothing from that handler | `hook_failed`, `hook: 'onStage'` |
| `lateResults` | Nothing lands at that moment. The source is asked again at the next one | `hook_failed`, `hook: 'lateResults'`, with the moment's `stage` |
| `onEvent` | The caller still gets the event | `hook_failed`, `hook: 'onEvent'`, which `onEvent` does not read |
| `execution` `lookup` or `begin` | Fails the call as not started | `hook_failed`, `hook: 'execution'`, with the call's `callId`, and the failed call as above |
| `execution` `settle`, `detach` or `markUncertain`, after the call ran | The model reads the real result; the call is marked uncertain | `hook_failed`, `hook: 'execution'` |
| `tools.t1Policy` | No T2 tool loads up front | `hook_failed`, `hook: 'tools.t1Policy'` |
| `credentials` (`get`, `set`, `clientSecret`, or a sealed source's `prepare`) as a tool signs in | Fails the call as not started, with `failure.code: 'hook_failed'` | `hook_failed`, `hook: 'credentials'`, with the call's `callId` |
| `outputs.validation` field or item check | The value fails, or the item is refused | `hook_failed`, `hook: 'outputs.validation'` |
| `outputs.validation` item `key` | The item has no key: a refused item is removed as unreadable, and an item of the rewrite is ignored | `hook_failed`, `hook: 'outputs.validation'`, for each item |
| `compaction.trigger` | `compactAt` and `maxTokens` decide | `hook_failed`, `hook: 'compaction.trigger'` |
| A store crash after the reply of a call that went on | The call goes on and settles | A `hook_failed` event with the call's `callId`, through `background` `event`, and a `theorem.hook_failed` event on the call's own trace |
| `background` `event` itself | The call goes on and settles | A `theorem.hook_failed` event on the call's own trace only: no other channel is left |

The hook's own error is only ever the `hook_failed` event's `errorInternal`. The model
and a visitor read the profile's wording: `tool.hook_failed` for a call that did not
start, `tool.execution_uncertain` for one the store lost after it started.

A `TheoremError` that `execution` `lookup` or `begin` throws is the store's
answer, not a crash: a held operation or a full session ends the turn as before.
A crash of `onStage`, `lateResults`, `tools.t1Policy`, `outputs.validation` or `compaction.trigger` in a turn
is also a `theorem.hook_failed` event on the turn's trace.

### Token usage

`runTurn` emits exactly one `tokens` event per model call — each tool-loop step
and each repair attempt is a call — after that call's output and before the
next step. A provider that reports usage more than once per call contributes
its last report. Live sessions (`runSession`) pass through the one usage row
Gemini Live sends per model response; a Live response without one is not yet
estimated.

Meanings follow the OpenTelemetry GenAI conventions on every provider:

| Field | Meaning |
| --- | --- |
| `input` | Everything the model read: prompt, cached prompt, provider tool-use results (Google code execution / URL context) |
| `output` | Everything the model wrote, reasoning included |
| `total` | `input + output` |
| `thinking` | Reasoning share of `output`, counted even when thought text is not streamed |
| `toolUse` | Provider tool-use share of `input` |
| `cached` / `cacheWrite` | Cache-read / cache-write shares of `input`. A price table bills a write at `Rates.cacheWrite`, or at the input rate when it has none |
| `cacheWrite1h` | Share of `cacheWrite` that the provider keeps for an hour, billed at `Rates.cacheWrite1h` |
| `byModality` | Provider-reported shares by modality (`text`, `audio`, `image`, …): `input`, `output`, and `cached`, the share of `cached` by modality. A price table bills each share at its own rate, a cached share at its cached rate (`Rates.byModality.cachedInput`). Where the input or cached rate depends on the modality, a call whose shares do not account for every input or cached token leaves `cost` unset |
| `cost` | Cost in US dollars (`usd`; OpenRouter also `upstreamUsd`; `partial` when `usd` leaves something out: a side that the provider did not report, or on a `sumTokens` total a call with no cost). `estimated` is set when the provider stated no cost and its price table gave one |
| `estimated` | Sides (`'input'` / `'output'`) the provider did not report; absent = both reported |
| `unknownMedia` | Per side, media parts an estimated side leaves out (no verified rule) |

**Estimated sides.** When a provider leaves a side out — or reports no usage at
all — the runner fills it with the shared token estimator
(`loadTokenEstimator`) and lists it in `estimated`. The prompt side counts the
system prompt, wire tool declarations, structured output schema, turn history,
and opening input; an Interactions continuation step (`previous_interaction_id`)
counts the stored interaction it extends — the previous call's prompt, that
call's text / tool calls / media, then the continuation's tool results and
stage injects. The output side counts streamed text, thought text, and tool-call
names and arguments; reasoning the provider does not stream cannot be counted.
Media is counted by the model family's verified rule (see
[History estimate](#history-estimate-meter-history)); output media is always
unknown. A call that failed with no usage emits no `tokens` event — what was
billed is unknown. A call that broke off or was stopped after the provider reported
usage does emit one, and a cancelled turn's `done` carries the total.

**Agent tool calls.** An agent tool's call carries the called agent's usage
as `tokens` on its `complete` or `error`, and `done.tokens` adds it in
([Agent tools](#agent-tools)); the call emits no `tokens` event of its own.

**Totals.** `sumTokens(calls)` is the one way to total calls — a turn, a
session, any range. Counts and shares add up; a side is `estimated` when any
call estimated it (its shares then cover only what providers reported);
`unknownMedia` adds up per side. `cost.usd` adds up over the calls that
have a cost and carries `partial: true` when some do not, or when one is itself partial; no call with a cost
means no `cost`. The total carries `estimated: true` when any summed cost is
estimated. `upstreamUsd` adds up where reported (OpenRouter sends it only
for BYOK). The trace record's `usage` and the CLI `test` total use it.

### Host client boundary

`runTurn` yields one stream for the host process. **Do not forward the stream
verbatim to browsers or end-user SSE** unless you intend to expose diagnostics.

| Field | Host logs / traces | End-user transport |
| --- | --- | --- |
| `error` | yes | yes |
| `errorKind` | yes | yes |
| `errorInternal` (error events, an ended session, `guardrail.errorInternal`) | yes | **never** to a visitor |
| `evidence` parsed fields (`kind`, `code`, `result`, citations) | yes | when useful in UI |
| `evidence.raw` | yes | only when you explicitly want provider internals |
| `text`, `media`, `structured`, `grounding` | yes | yes (after egress/canary gates) |
| `thought` | yes (also in trace when filtered from stream) | only when profile allows |
| `thinking` | yes | yes; it has no words |
| `tool_draft` | yes | only under `sse`; a preview, never the call |
| `client_renderable` | yes | yes, whatever `tools.showData` says |
| `client_renderable_draft` | yes | only under `sse`; a preview, never the content |
| `structured_draft`, a `tool` event's `draft` phase | yes | only under `sse`; a preview, never the reply or the output |
| `late_results` | yes | for the client's history; the transcript shows nothing for it |

Use `forClient` / `forClientEvents` from `@theoremjs/agents/host` before WebSocket or SSE
flush. A development tool on the builder's own machine passes `reader: 'builder'` and reads
the raw reason instead ([host](host.md)). Pass a trace sink (`memorySink`, `jsonlSink`) as the third argument to
`runTurn` for wire-level audit (`theorem.upstream.row` and
`theorem.wire.request` events; see [observability.md](./observability.md)).

`TurnHistoryMessage` preserves `role`, `content`, `parts`, `tool_calls`,
`tool_call_id`, `from`, and opaque `metadata` across turns.

**The host's context in history.** A `system` message with `from: 'server'` is
the host's context, not its instructions: a summary, an event line, or a note
that holds words a person wrote. The model reads its `content` in the
`<turn_context from="server">` fence, with any fence tag in it removed
(`wrapContext`). `historyMessageParts` fences it, and `historyMessageRole` sends
it on the user's side, so no provider lifts it into the system instruction. It
keeps its place in history, and a stage inject that carries one stays the
host's: it makes no `user-text` block. A live call sends an inject's `from`
message in the same fence (`liveInjectText`). The guardrails read it where they
read any other history or inject (`history`, `injected`); `from` on a `user`,
`assistant` or `tool` message, or on a message with `parts`, refuses the request.
The profile's `inputs.context` must list `server` (`profileTakesHostContext`): a
history message with `from` is refused without it, and a stage inject that holds
one is dropped with an `inject_invalid_messages` warning. `maxChars` caps the
context a turn opens with, not these messages. The compactor and a repair read
them in the same fence.

`content` and `parts` are sent together, never one instead of the other:
`historyMessageParts` (`src/kernel/interaction-parts.ts`) puts `content` first as a
text part, then `parts`. Every first-party protocol (`geminiInteractions`, `geminiLive`,
`openAi`, `openRouterOpenAi`, `openRouterImages`) builds history content from it, so a host that stores a text projection
alongside media does not lose either one. Chat Completions (`openAi`,
`openRouterOpenAi`) takes only text in assistant content, so an assistant
message's files leave a marker such as `[image: sent in the next message]` and
follow it in a user message led by "Files the assistant sent:", after the results
of any calls it made. A tool result there holds only text too: its files leave the
same marker and follow the run of tool results in one user message, led by "Files
from the `<tool>` result:". A file's caption (a text part with `caption: true`
directly before it) stays in the result and is sent again beside the file
(`withCarriedToolFiles`).

Google Interactions code execution (`codeExecution` builtin) is a server-side
tool: THEOREM does not run Python. Hosts receive the sandbox timeline as
`evidence` events (streamed SSE deltas, or a batched replay of `steps[]` when
`outputs.streaming.mode === 'buffered'`). Generated plots/annotated images arrive as
`media`. `maxSteps` does not bound Google's internal code loop; it only bounds
host function-calling round trips. The sandbox runtime cap (~30s per execution)
is Google's, not a THEOREM setting.

Streaming is controlled solely by `outputs.streaming.mode` on the profile
(`'sse'` or `'buffered'`). When omitted, THEOREM defaults to SSE. `'buffered'`
makes one non-streaming provider call on every chat transport (Interactions,
OpenRouter, local) and yields the same `TurnEvent` types when it answers.
There is no per-turn stream override.

## Registered tools

Tools, profiles, and structured schemas live in a kernel scope (see
[Kernel scope](#kernel-scope)). A host with one tenant registers at startup into the
default scope via `registerTool` or `registerTools`. Profiles declare **custom** tools on `tools.allow` and **provider builtins** on
`models.*.builtInTools`. On `text` / `image` turns visibility is `loadTier` (T0 at
turn start; T2 on demand, picked at turn start by `tools.t1Policy`, loaded
mid-turn by `tools.t2Loader`, or put on and taken off by a stage's
[`promote` and `demote`](./stages.md#promote-and-demote)). A `live` profile with a `t1Policy` or a `t2Loader`
tiers the same way: `t1Policy` runs once as the call opens, and a load reopens the
socket (see [Live profile](#live-profile-type-live)). A `live` profile with
neither wires every allowed tool (and every model builtin) at session setup
regardless of `loadTier`; on `host` every allowed tool is executable with no tiers and no path
gating. Each of these facts has one owner, and every kernel, CLI, and interface
reader goes through it: `profileToolAllow` (`src/kernel/tools/resolve.ts`) returns a
profile's allow list, empty for `speech` and `decision`; `profileToolsSpec`
returns the tiered spec (`t1Policy`, `t2Loader`) for `text`, `image`, and `live`;
`profileInputs` (`src/kernel/registry/catalog.ts`) returns turn inputs for `text` and
`image` only. So projection, resolution, execute eligibility, T2 promotion, and
T2 loading see no tools on `speech` and `decision`, and `invokeTool` rejects
`decision` explicitly.

What the model sees of a tool's input schema, and the parameter names `tool_leak` looks for, are
worked out once for each schema object. To change a registered tool's input, register the tool
again with a new schema; do not change the schema it holds.

The model's protocol writes each builtin the request asks for and owns how each is sent.
A request asks for fewer than the binding lists when a tool is toggled off or a step must answer.
The protocol reports what it wrote (`SendInit.wroteTools`). The kernel refuses an asked builtin the protocol did not write (`unsupported`).
A builtin's registered tool is its entry in the tool list: name, description, category, labels.
A builtin may take args. A request addresses them to a tool the model lists, by id, and the protocol parses them:
`runTurn({ profile, model, builtInArgs: { googleMaps: { location } } })`.
Resolution refuses args for a builtin the chosen model does not list, args for a builtin that
declares none, and args its schema rejects. It copies each builtin's id and parsed args onto the
normalized request. First-party codecs reject a builtin their provider does not run before sending.

A `complete` or `error` tool event carries `readBack`: the text the model read
for that call, after guardrails. History replays it (`appendToolExchangeToHistory`),
so a continued turn sends the provider exactly what `runTurn` / `invokeTool` sent,
and a live session sends Gemini the same text. Replaying a settled call without
one throws. A host that formats a result without `modelText` through
`formatToolResult` has no profile in hand. The matches of every detector are
replaced, except those of `email`, `phone`, and `bank_account`.
A `complete` event also carries `modelRead`: the places in `parts` of the media the model
read. History replays those parts with the text, so the next turn's model reads the same
files again, and they count as input again. It leaves out a reference, a part of a hidden
tool, a part the guards changed for the person alone, and the bytes of a tool with
`keepsMedia: false`.
Its `output` (and an `error`'s message) is what the person is shown, read at
`tool_shown_<kind>` apart from `readBack`; neither read changes the other.
The text parts and text files the model reads are read at `tool_output_<kind>` with the result; a
block there withholds the result as `output_blocked`. A text file part is decoded as an attachment
is (see the text file rules under turn media). The person keeps its bytes unless a guard redacts
them. A tool with `exposeToModel: false` is not read at `tool_output_<kind>`. A text file part
whose `data` is not base64 fails the call as `invalid_output`. Each of the
event's `parts` is read at `tool_shown_<kind>` on its own: its `text`, `uri`, `mimeType`, and
`metadata`, and a text file's decoded bytes. A text file in the event's `output` is read decoded
the same way. Other bytes are not read. A part a guard blocks there is left out of the event, and the other parts stay.

### Kernel scope

A `KernelScope` is one set of registries (`tools`, `profiles`, `schemas`) and the
runs bound to them: `runTurn`, `runSession`, `invokeTool`, `resolveTurn`,
`projectProfile`, `runDecision`. `createKernelScope()` returns empty registries,
isolated from every other scope; a run reads only the scope it was started on.
Two scopes can register the same tool, profile, and schema names without either
seeing the other's.

The global functions (`registerTool`, `registerProfile`, `registerStructured`,
`runTurn`, …) are `defaultKernelScope`'s methods. There is no ambient or
request-local lookup: a host serving many tenants, such as the studio, builds
a scope per request and runs on it. `registerHarnessTools()` fills the default
scope with `ask_user_question`; another scope registers `askUserQuestionTool()` itself.

Register a scope's tools and schemas before its profiles: a profile is checked
against them when it registers. An `outputs.structured` id that names no
registered schema, or an `outputs.validation.fields` path no such schema reaches
through object properties, is refused then.

### Tool steps

Use steps when a function tool does its work in parts and the person should see each part as it runs, for example each shop a search checks. An agent tool's steps are its agent's own calls. A function tool's steps are the ones its stream handler reports.

1. Declare each step on the tool, by name, in `steps`. A `ToolStepDef` has an `input` schema, an `output` schema, and `labels` (`activity`, `activityPast`, `activityFailed`). Registration checks the labels against the schemas, as it checks the tool's own labels.
2. In the stream handler, yield `{ kind: 'step', id, step, status: 'running', input }` when a step starts. Then yield `{ kind: 'step', id, status: 'complete', output }`, or `{ kind: 'step', id, status: 'error', failure }` with a `StatedToolFailure`. `id` joins the end to the start. It is unique in the call.

The kernel parses the step's input and output with its schemas and fills its labels. It sends each of the step's own call events (the request, `running`, then `complete` or `error`) as the call's `progress` with `data: { tool, event }`. The step's `callId` is the call's `callId`, `/`, and the step's `id`. An agent tool's steps go out the same way, with `data: { agent, event }`, so `toolCallsOf` folds both kinds into the call's `steps`. A host that holds one call and reads its later progress alone, as a background service does, folds each with `withCallStep(call, data)`.

Each step event is read at `tool_shown_<kind>`. A step whose start a check blocks is not sent, and nothing more of it is sent. A step whose end a check blocks is sent as `cancel`. A step that is still open when the handler returns or throws is sent as `cancel`, so a step never stays open after its call settles.

A step the tool does not declare, a second start of one `id`, an end of an `id` that never started, or an input or output its schema refuses is a `config` error: the handler fails, and so does the call.

A step is a call of its own, so `tools.showData: false` treats it as it treats a call: the person gets the step's labels and where it stands, not its input or output. A call or a step that failed keeps its `failure.code`, `kind` and `error`; `failure.message`, which the model reads, is `''`, and `details` is not sent. `blockWithoutToolData` keeps a call's `steps` that way, and `eventWithoutToolData` keeps a step's progress, with its `event` reduced the same way. Any other progress is still not sent. In `@theoremjs/react`, each row the `toolCalls` slot gets carries its steps as rows in `steps`, whatever `showToolData` says.

### Content for the person

A function tool that makes something the person should see names its fields in `clientRenderable`: `{ input: [...] }` for fields the model writes, or `{ output: [...] }` for fields the tool returns. `src/kernel/tools/client-renderable.ts` owns the declaration and the numbers; `src/interface/client-renderable.ts` owns the block.

1. **Declare.** Registration refuses `clientRenderable` on another tool type, on a tool that sets `background`, for a field its schema does not have, and for an `input` tool whose own schema has a `replaces` field.
2. **Draft.** Under `sse`, each piece of a named `input` field goes out as `client_renderable_draft`, read at `reply`.
3. **Settle.** When the call completes, one `client_renderable` carries every named field it has, read at `reply` before it is sent. The detectors read its names, strings and numbers, one to a line, not its JSON, so the field names of a card do not match `tool_leak`. A field that holds a language of the host's, such as markup, is read as it is written: a detector of the host's own says with `contentOf` which tools' content it reads, so syntax is not taken for a leak ([Content in a language of its own](./guardrails.md#content-in-a-language-of-its-own)). A failed or cancelled call sends none. A settled call's saved outcome keeps the `content`, so a replayed call shows it again.
4. **Show.** `foldTurnEvents` builds one `client-renderable` block for each item, after the call that first drew it.

**Drawing again.** An `input` tool gets a `replaces` field, first in its schema: `0` for a new item, or an item's number. Numbers start at 1 in each reply, in the order the calls came, and a call that failed keeps its number. The kernel takes `replaces` out before the handler runs, and records the item on the call as `renders` (`number`, and `replaces`, the callId of the call that first drew it). The handler reads the same as `ToolContext.renders`, so a tool that keeps what it draws changes what it kept instead of keeping a second. A number this tool did not draw in this reply fails the call as `unknown_item`. After each such call the model reads the item's number.

**Last good state.** While an item is drawn again, its block holds the last `content` that passed and the new `draft`. If the new call fails, the `draft` goes and the `content` stands. When the reply stops, an item that never passed goes.

**Never saved.** A store keeps the calls, not the blocks. `withClientRenderables(blocks, tools)` builds the blocks again from the saved calls and the tools' declarations, so a renamed field or a tool no longer registered shows nothing in older conversations. Each block gets the `host` value of the call it stands after. `withoutClientRenderables` takes the blocks out before a save.

`tools.showData` does not apply to this content. `ask_user_question` declares its card this way (`{ output: ['status', 'kind', 'prompt', 'card', 'allows'] }`).

### Tool sources

A function, HTTP, or MCP tool may declare `sources: (output) => Source[]`. Once a
call completes (after `post_tool`, on the output it settles with), the kernel
runs it and emits one `citation { sources, callId }` before the terminal
`complete` event; the transcript shows them on that call. It never runs for a
call that failed, gated, or was refused. Every source is checked against
`sourceSchema`: one that fails is not cited, and the call gets one tool
`warning` (`code: 'sources_invalid'`) naming each failure; a throw is the same
warning and cites nothing. The call still completes and the model's result is
unchanged. The call's `execute_tool` span records the cited sources as a
`theorem.grounding` event, and every tool warning (the tool's own and
`sources_invalid`) as a `theorem.tool.warning` event. A tool that cites nothing
omits `sources`.

### Tool cost

A function, HTTP, or MCP tool may declare `cost: (output) => ToolCallCost`: what
one call cost. An agent tool takes no slot, since its cost is on the spans of
the turn it runs. Theorem holds no price and no unit list.

| `cost` returns | Meaning |
| --- | --- |
| `{ kind: 'reported', usd }` | The service's answer stated the price |
| `{ kind: 'estimated', usd }` | The price you declare. A free call is `usd: 0` |
| `{ kind: 'unknown' }` | The call was billed, and the amount is not known |

Any of the three may also carry `usage: { amount, unit }`: what the service
counted in its own unit, such as credits. `amount` is 0 or more, and `unit` is
text you choose that is not empty.

The kernel runs it only for a call it traces, on the output the tool's schema
accepted, before the output guard and `post_tool`. A result that is later blocked or edited keeps its cost.
A throw, or any other value (`usd` below 0 included), is a tool `warning`
(`code: 'cost_invalid'`) and records `unknown`. The call still completes.
A bad `usage` is the same warning and is not recorded. The price and the usage
are read apart: a bad one does not drop the other.

The call's `execute_tool` span records `theorem.usage.cost_kind`, and
`theorem.usage.cost_usd` only where there is an amount. It records
`theorem.tool.usage.amount` and `theorem.tool.usage.unit` only where `cost`
gave a `usage`:

| `theorem.usage.cost_kind` | When |
| --- | --- |
| `reported`, `estimated`, `unknown` | What `cost` returned |
| `unknown` | Also a call that was sent and then failed or was stopped, or that the service answered as not signed in |
| `undeclared` | A call with an output, from a tool with no `cost` |
| `not_sent` | The call never left: refused, gated, or failed before the send |

A function tool counts as sent once its handler is about to run. A tool with no
`cost` also records `unknown` for a sent call with no output. The turn's usage
stays the model's alone: a reader adds tool costs from the spans.

### Output fields the model does not read

Use this when one tool serves two readers: a page that needs every field, and a model that must
not read some of them. For example, the page draws a picture from a link the model should not see.
Mark the field in the tool's output schema with `exposeToModel: false`:

```ts
output: z.object({
  name: z.string(),
  photoUrl: z.string().meta({ exposeToModel: false }),
}),
```

The kernel leaves a marked field out of what the model reads, at any depth, in objects and in
the items of lists. The tool's `output` keeps every field: `invokeTool`, the host door, the
transcript, the `post_tool` stage (`outputRaw`) and `activityPast` read it whole. The trace
records the model's text (`gen_ai.tool.call.result`), so it leaves the field out. The output is
still checked against the whole schema.

- **One view for every model.** The cut happens once, where the output becomes the model's
  result. So a turn, a Live session, the guardrails that read the result, the `readBack` that
  history replays, and the MCP door's text all leave the field out. A `post_tool` `mutate` is cut
  the same way.
- **Every tool kind.** A function, HTTP, or MCP tool marks fields in its `output`. An agent tool
  reads the marks in the called agent's structured schemas (`registerStructured`), so the calling
  model does not read a marked field of the reply. The called agent still writes the field, and
  the provider is never sent the mark.
- **Unions.** A field that any branch of an `anyOf`, `oneOf`, or `allOf` marks is left out in
  every branch.
- **The host can read the cut.** The `post_tool` stage gets `outputForModel` beside
  `outputRaw`: the output as the model reads it, before it becomes text. A host that keeps its
  own record of what the model saw stores it, so the host does not apply the marks itself. A
  tool with no marks gives its output unchanged. It is absent when the call failed or the tool
  sets `exposeToModel: false`.
- **Outside a tool result.** A host that gives a model a tool's output another way, such as
  words handed to a called agent, cuts it with `outputForModel` from `@theoremjs/agents/host`:
  the same cut, so the host does not apply the marks itself.
- **Visible.** The output schema keeps the field and the mark, so the host door's `describe`
  shows both.
- **Refused at registration.** A mark with any value but `false`, and a mark on the whole output.
  To hide the whole output, set `exposeToModel: false` on the tool.

Nothing is inferred from a field's name. A transcript recorded before the field was marked
replays the text the model read then.

### Input fields the host fills

Use this when a tool needs a value the model must not see or choose, such as the id of the
store the person shops at. Mark the field in the tool's input with `exposeToModel: false`, and
make it optional:

```ts
input: z.object({
  item: z.string(),
  storeId: z.string().meta({ exposeToModel: false }).optional(),
}),
```

The model's schema leaves the field out, so the model never sees it. The host fills it:

- **On a model's call**, in the `pre_tool` stage, with `mutate: { input }`. The input is checked
  against the whole schema again. If nobody fills the field, the handler gets `undefined`.
- **On the host's own call**, in the input it sends: `invokeTool` and the host door take the
  field. The host door's `describe` shows the field and its mark.

The model cannot set the field. A model's call that sends it fails `invalid_input`
(`bad_response`) before the tool runs. The model reads the `tool.input_host_fields` label, which
names the tool and the fields it sent, and `failure.details.notInputs` lists the fields. The MCP
door lists the model's schema and refuses a call that sends a marked field with the same label,
because its client is a model.

What the model reads back as its call leaves the field out: history replay, a confirmation gate's
`preparedArguments`, and a person's edit (`edited.to`). The host's `pre_tool` stage runs again
when a held call resumes, so it fills the field again.

- **Refused at registration.** A mark with any value but `false`, a mark on a required field (the
  model could never fill it), and a mark that is not on a field of an object: on the whole input,
  on a list item, or on a branch of a union.
- **Agent tools** mark a field in `hostFields`, such as
  `{ storeId: z.string().meta({ exposeToModel: false }).optional() }`. The host fills it the same
  way, and `onAgentCall` reads it as `call.hostInput`. The called agent never receives it.

### Tool media

Use tool media when a tool returns pictures, audio, video or files beside its value. Each piece
has two readers: the model, and the person in the chat. The tool says which piece goes to whom.

A tool returns media as `ToolOutputPart`s (`toolOutputPartSchema`):

| Part | Shape | The model reads it | The chat shows it |
| --- | --- | --- | --- |
| Text | `{ type: 'text', text, caption? }` | Yes | No |
| Bytes | `{ type, mimeType, data }` | Yes | Only with `media="all"` |
| Sent bytes | `{ type, mimeType, data, sent: true }` | Yes | Yes |
| Reference | `{ type, mimeType, uri }` | No | Yes, through the app's resolver |

A text part with `caption: true` names the file in the next part. Use it when the model must
tell files apart, for example by number: `{ type: 'text', text: '7.', caption: true }`, then the
picture. A caption goes wherever its file goes. Where a protocol sends the file in a later
message, the caption is beside it there as well. Without the mark, the text stays in the tool
result alone, and the model can give a file another file's name.

A reference can carry `description`: what the picture or video shows, in plain text. The chat uses
it as the file's name for a screen reader, and does not show it as a caption.
Without one, the name is "Image" or "Video". The model never sees the description. The guards
read the description at `tool_shown_<kind>` with the rest of the part.

Every part but text can also carry `metadata`: your own values for the file, such as a caption
or a length. Theorem does not read them, and the model never sees them. The `complete` event,
the chat's media block, and the `reference` that `resolveMedia` gets carry them as you gave them.

The kernel checks the parts with `toolOutputPartSchema` after the tool's own output schema. A
part with a field it does not name, empty bytes, a blank `mimeType`, or an empty `uri` fails the
call as `invalid_output`, with the bad field under `parts`. The check never drops a part. A
`post_tool` `mutate` that replaces the output is checked the same way.

A **reference** names a file the app can load, such as a `gs://` object or a signed address. The
kernel never sends its `uri` to a provider: not in the model's parts, not in `readBack`, not in
the history. The chat cannot load a `uri` as it stands. It shows what the app's `resolveMedia`
returns for it, or the file name.

`ModelToolResult.media` holds every part the tool returned. `ModelToolResult.parts` is what the
model reads: the text and bytes, without `sent`, and no reference. One function makes `parts`
from `media`, so the two never disagree. The `complete` event carries `media`, after the guards, as its `parts`, and
the stored operation outcome keeps it, so a detached call settles with the same parts.

- **Function tools** return the parts as `parts` in their output.
- **Page tools** (`answeredBy: 'page'`) return the parts as `parts` in the output the page sends.
- **HTTP and MCP tools** declare `media: (output) => ToolMediaEntry[]`. An entry is
  `{ url, sent?: true }`, a picture the kernel fetches, or a reference, kept as it is. A
  reference that breaks the part shape is an `images_unfetched` warning, as an address that is
  not https is.
- **MCP tools** also read the server's content blocks. An `image` or `audio` block is `sent` when
  its `annotations.audience` includes `"user"`. A `resource_link` with a `mimeType` is a
  reference, and its `uri` is not read as text.
- **Agent tools** return the called agent's pictures and audio as sent parts. The kind comes from
  the MIME type.
- **Hidden tools** (`exposeToModel: false`, on a tool of any type) give the model no parts, and
  the kernel fetches no picture a hidden tool names for the model. The chat still shows the
  sent bytes and the references. The `complete` event says `hidden: true`, so a reader that
  must get only what the model read, such as the MCP handler, takes `readBack` alone.
- **A call the guard blocks, or a call that fails,** shows no media.

On a Gemini Live call the model reads the answer first and the bytes next. `geminiLive` sends the
`functionResponse` with the guarded text, then a `clientContent` user turn that holds only the
bytes and completes the turn. The history replays a tool message the same way: its answer, then
a user turn with its bytes. A call another process ran sends its pictures, audio and video the same
way when its answer comes back through `answerToolCall`; its text parts stay with the person.
Asked to box a thing on a picture a tool returned, while the camera kept streaming and the tool
was declared blocking, `gemini-4-live` boxed it right 12 times of 32 when the picture rode in the
`functionResponse`, and 14 times of 16 as a user turn. With the tool declared `NON_BLOCKING`, it
boxed it right 15 times of 16 as a user turn (probed 14/12/2026, on the live send only, each
answer landing while the model waited for it).

A user turn that completes the turn cuts off a reply the model is still speaking. So when an
answer comes while the model is mid-reply, `geminiLive` sends the `functionResponse` at once and
holds the user turn until that reply's `turnComplete` or cut. Probed 15/12/2026 on
`gemini-4-live`, with a `NON_BLOCKING` tool that answered with a picture of a grid and the model
asked to name the cell that held a red square:

| How the picture went | Model cut off | Cell named right |
| --- | --- | --- |
| A completed user turn right after the response | 6 of 6, all mid-sentence | 6 of 6 |
| Held until the reply ended, then a completed user turn | 0 of 15, 5 mid-sentence | 15 of 15 |
| An unfinished user turn, before or after the response | 0 of 12 | 0 of 12 |

The kernel fetches a `{ url }` entry once a call succeeds and its result has passed the
`tool_output` guard and the after-call stages. It fetches each distinct https address once, and
adds each picture as an `image` part after the tool's own parts. Only png, jpeg, gif and webp are
taken.

The tool may also declare `imageLimits`. Each limit left out is no limit:

| Field | Limits |
| --- | --- |
| `count` | The pictures fetched; the first ones named are kept |
| `bytes` | The size of each picture |
| `totalBytes` | The size of all of a call's pictures, as the base64 the model reads |
| `timeoutMs` | How long each picture may take |

Registration refuses a count or size that is not a whole number above 0, and a
timeout that is not a finite number of ms above 0. With no limits, every picture
named goes to the model, so a large set can make a request that the provider refuses.
An address that is not absolute https, blocked, slow, too big, not an image, or
not answered, and a hook that throws, leave their pictures out and give the call
one tool `warning` (`code: 'images_unfetched'`) naming each reason; the call still
completes.

Pictures are fetched without the tool's credentials. Every hop, redirects
included, runs through the profile's network policy: with no policy, any public
https host is allowed and private addresses are refused; a profile that allowlists
hosts must list the picture CDN hosts as well as the tool's endpoint, or the
pictures arrive as `images_unfetched`. The policy resolves a host before the
connection is made, so a host that changes its answer in between (DNS rebinding)
is not caught; the runtimes give no way to pin the address. The pictures carry the
tool-result provenance of the text beside them and are not scanned (there are no
image detectors, as for MCP image blocks). The fetched addresses are added to the
result's text, so `ungiven_images` with `fromTools` counts them as given. A
reference's `uri` is never added.

### Ask the user: `ask_user_question`

`src/kernel/tools/harness.ts` makes the tool; `src/kernel/tools/ask/` holds the card, the answers and their words.
It replaced `ask_user` (confirm, choice, text) on Dec 14, 2026 (BONS-120). Those three are `select` (a confirm is two options) and `textarea` now.

| Piece | Owner | Rule |
| --- | --- | --- |
| Card input | `askCardInputSchema(config)`, which is `askUserQuestionTool(config).input` | One strict object schema per kind, only the kinds `config.kinds` keeps, told apart by a `kind` field. Keyed by kind instead (`{ date: { … } }`), models left questions out or repeated them (the probe is noted in `askCardInputSchema`). An option is written (`id`, `label`, and an optional `description`, one line under it) or a `ref` whose `kind` is a key of `config.resolve`; with no resolvers there is no `ref`. Every field carries its own text (`ask.field_*`), and each kind says what it asks for and its answer (`ask.kind_*`). That text names no one, so it reads right in any host. |
| Resolution | `showAskCard(card, config, ctx)` | Each `ref` kind's resolver runs once per card with `ctx`, and an id it does not return comes back as `unknown_ref`. The tool's handler is `showAskCard` with the call's `ToolContext`, and fails the call `not_found` with `ask.unknown_ref`. A host that runs the call through its own runner (its own audit and answer) calls `showAskCard` with its own context (`AskUserQuestionConfig<C>`) and words `unknown_ref` itself. A resolved option's id is `kind:id`. |
| Output | `AskUserQuestionOutput`, `askUserQuestionOutputSchema` | `awaiting_user_input`, kind `questions`, `card` (`exposeToModel: false`), `allows`, and `resolved`: per `ref`, the fields its resolver `returns`. The tool declares every field but `resolved` as [content for the person](#content-for-the-person), and the page reads the card from that block. Other fields are ignored, so a host may add its own. |
| Answers | `askResponseSchema`, `askResponseIssues` | One answer per question, keyed by `questionId` and `kind`; `mode` is `answered`, `agent_decides`, or `something_else` (only `ASK_SOMETHING_ELSE_KINDS`). One list of issues (`ASK_ISSUE_CODES`): a response names the waiting call (`wrong_call`), skips only where `allows.skip` (`skip_not_allowed`), leaves a question to the model or answers in its own words only where `allows` says (`not_allowed`), names each file of its message, a photo or a video (`askUploadTakes`), in one upload (`unknown_attachment`) and in one of the question's slots when it has slots (`upload_slot`), and leaves none unnamed (`unnamed_attachment`). |
| Next turn | `askedIn`, `awaitingOf`, `answersDraft` (interface) | `awaitingOf(made, call?)` is the card in what one call made for the person, or `null`. `askedCalls(blocks)` gives every card a transcript asked, by its call. The card waiting is the last completed call since the last person block that awaits the user. The reply may go on after it with other calls; the card waits until a person block follows it. The answers are the user's next message: its `text` is `askResponseText`, and its `user-text` block keeps `answers`. A server writes that text from its own stored card; with no stored card it refuses (`session.answers_closed`). |
| Words | `askResponseText`, `askAnswerText`, `askAnswered` | Each question and its answer, in card order, through the `ask.*` labels; `askAnswerText` is one answer's words; an `allocation` lists its options in the question's order, whatever order the answer has them in. `askAnswered(card, answers)` pairs each answer with its question, in card order, and leaves out a question with no answer. |

- **No ambient reads.** Nothing reads the user's prompt or a global: the count limits are `config.questions`, and a card's identity is its call's `callId`.
- **No fallback card.** Input that does not parse is the tool's input error, which the model reads.
- **Files ride the message.** A `media_upload` answer names files of the answers' own message by place (`{ attachment, slotId? }`). The message carries them as any message carries its files, under the profile's `inputs.attachments`, so the model sees them. An answer holds no file and no address of its own.

### Agent tools

An agent tool (`type: 'agent'`) runs one turn of another registered profile and
returns its reply. The called agent is a standalone profile, not a part of the
caller: any agent may call it, and it answers the caller, never the user. The
kernel chooses nothing beyond running the one turn; any routing, chaining or
state is the host's, through `onAgentCall` and stages.

| Field | Meaning |
| --- | --- |
| `profile` | The agent to run: a `text`, `image`, or `speech` profile that takes text, registered before the tool |
| `maxCallsPerTurn` | Calls allowed in one turn of the caller; a call past it fails `call_limit` (`declined`) |
| `fieldText` | What the calling model reads on a field of the input, by field (`{ text: '…' }`); a field the profile does not take is refused at registration |
| `hostFields` | Fields that only the host reads, filled by the model or, when marked `exposeToModel: false`, by the host, as a zod type by name (`{ media: z.string() }`); a name the input already has is refused at registration |
| `hostOnly` | Channels the profile takes that the model can't fill (`['attachments']`, or `['speech']` on a speech profile, so the host alone sets the voice and its direction); a channel the profile does not take is refused at registration |
| `preTool` | As on a function tool, with the call's input |

**Input.** The tool's input is what the called profile takes, so the calling
model can send it anything the profile's `inputs` declares:

| Field | Present when | Value |
| --- | --- | --- |
| `text` | always | The message to the agent |
| `attachments` | `inputs.attachments` is set | Files, as `{ mimeType, data }` or `{ mimeType, uri }` |
| `voice` | `inputs.voice` is set | Recorded speech, as `{ mimeType, data }` |
| `options` | `inputs.options` is set | One of the declared choices for each option sent |
| `speech` | the profile is a `speech` profile | `{ voice?, style?, speed? }` for this call |

A field the profile does not take, or an option choice it does not declare, fails
the call `invalid_input` (`bad_response`); nothing is dropped. The called
turn checks MIME types, counts, and sizes as it does for any turn, and a file it
refuses fails the call `agent_failed` (`input`). The model then reads why, in
the labels' own lines for refused files, and `details.reasons` holds each
line's key and facts. `inputs.context` is not a
field: its senders are the page and the host, and the host sends it through
`onAgentCall`.

**Host fields.** A tool's `hostFields` add fields to its input that the called
agent never receives: the host's own handle for something, such as the id of a
stored file. The hook reads them as `call.hostInput` and returns the `input` the
agent is sent. The model fills a host field, unless the field is marked
`exposeToModel: false`; then the host fills it ([Input fields the host fills](#input-fields-the-host-fills)). `hostOnly` takes a channel out of the model's input, so the file
an id names reaches the agent only as the hook attached it. A call to a tool
with host fields on a request with no `onAgentCall` throws `config`.

Output is `{ text?, structured?, removed?, parts?, sources? }`: the reply's text, or its last
structured reply when the called profile declares `outputs.structured` (the text
of such a reply is the same JSON, so it is not returned twice), its images or
audio as sent `parts` ([Tool media](#tool-media)), and what it cited as `sources`, which the caller's turn cites
as it does any tool's. A `post_tool` stage can
replace it (`mutate: { output }`) before the caller's model reads it.

**Registration.** `register` throws `config` when the profile is missing, is
another type, takes no text, allows a tool that is not registered, or allows a
tool that can stop on a gate (permission other than `auto`, or a sign-in
whose `onUnauthenticated` is `'gate'`). A gate inside the called
agent would have no one to answer it. Agents call agents only in registration
order, so calls can't loop.

**The host's hook.** `TurnRequest.onAgentCall(call)` (and the same field on
`InvokeToolRequest` and `SessionRequest`) runs before each call with `{ tool, callId, profile,
input, hostInput?, caller, depth, metadata?, signal? }`. It returns nothing to run the call
as is, `{ refuse }` to fail it (`refused_by_host`, `declined`, the model reads
`refuse`), or fields for the called agent's request: `input`, `speech`,
`model`, `effort`, `builtInArgs`, `metadata`, `onStage`, `conversationId`, `host`, `provider`. The
hook's `input` replaces what the model sent; its `speech` replaces the
model's. The hook's `host` is what the called agent's tools read as `ctx.host`.
The caller's `host` is not passed down: without the hook's, those tools read none. The hook passes
down to the called agent's own calls, with `depth` counting up from 1.
A hook that throws fails the call as not started (`hook_failed`): the model reads the
`tool.hook_failed` wording, the host gets the error as a `hook_failed` event, and the
caller's turn goes on. To give the model other words, catch the error and return them
as `refuse`.

**Provider.** The called agent resolves its registered binding. The hook's `provider` and
`InvokeToolRequest.provider` supply host options, such as a vault or fetch, for that call.
They do not carry an executable model provider. In a live session a call runs on
the options `runSession` was opened with, unless the hook returns others.

**Outcomes.** The call completes with the reply when the agent's turn completes.
Any other stop, or an error the agent's turn reports or is refused with, fails
the call (`agent_failed`, with the agent's error kind or `failed`). `config`,
`request`, `auth`, and `internal` errors are the host's to fix and are thrown, as
a compactor's are. Host abort cancels both turns.

**Events and trace.** The called agent's reply (its `text` and
`structured_draft`) streams as the call's `draft` phases, until the agent
retries its reply (`attempt`) or a `resend` takes back what it showed (`reply: 'retracted'`). The call's output is the agent's kept reply. Its other events stream as the call's
`progress` (`data: { agent, event }`). When the caller has `streamThoughts: false`, the called agent's
thoughts are kept too, whatever its own profile says: its progress has a `thinking` event in place of
each run of them. This holds for every agent below the caller, and for a detached call. The words stay
in the trace. Its `invoke_agent` span is a child of the
call's `execute_tool` span in the caller's record, sharing its canaries.

**Trust.** A called agent with no tools and no model builtins read only what it
was sent, so its result is `origin: 'local'`. One with tools is `delegated`
(depth 2) and taints the turn like any remote result.

**Usage.** The call's `complete` or `error` carries the called agent's own
`tokens`. The caller's `done.tokens` includes them; the caller's span keeps
only its own calls. A live session totals nothing: the call's `tokens` are the
agent's whole usage.

### Host context slot

Application context reaches tool hooks through one opaque slot. The kernel never
reads, logs, traces, or serializes it — it is not on `TurnEvent`,
pause `input`, `TraceRecord`, or `ProtocolRequest`.

| Field | Reaches |
| --- | --- |
| `TurnRequest.host?: unknown` | `ToolContext.host` for every tool the turn executes; `ToolLoadContext.host` for `tools.t1Policy` |
| `InvokeToolRequest.host?: unknown` | Same, for a host-initiated `invokeTool` |
| `InvokeToolRequest.onStage?: StageHandler` | Optional `pre_tool` / `post_tool` only ([`stages.md`](stages.md)) |
| `ToolContext.host?: unknown` | Read by `handler`, `preTool` |
| `ToolLoadContext.host?: unknown` | Read by `tools.t1Policy` |

`SessionRequest` has no host slot today. Target stages attach `SessionRequest.onStage`
for the session lifetime (immutable: nothing replaces it mid-session) and require
`LiveSession.executeTool` for live tool execute — see [`stages.md`](stages.md).
Until that cutover, hosts still execute live tool calls through `invokeTool`.

### Session snapshot across a process boundary

`SessionRequest.snapshot?: TurnToolSnapshot` lets a relay process that does not
own the tool registry open a session. The registry-owning process resolves the
snapshot with `prepareTurnToolSnapshot(profile, request, modelId)` and hands it
across as data; `runSession` declares `snapshot.wire` at setup instead of
resolving locally. The profile's `tools.allow` remains the ceiling: any custom
id in the snapshot outside it is refused with `TheoremError`. Without a snapshot
and without the registry, a session declares no tools. For tools a loader loads
on such a call, and for a resumed call, see **Loading tools on a live call**.

```ts
// Startup
registerTool({
  type: 'function',
  name: 'lookup_order',
  description: 'Fetch order state',
  category: 'operations',
  access: 'read-only',
  paths: ['*'],
  loadTier: 'T0',
  permission: 'session_consent',
  input: z.object({ orderId: z.string() }),
  output: z.object({ finding: z.string() }),
  handler: async (input) => ({ finding: `Order ${input.orderId} is in transit.` }),
});

// Profile — custom allow + optional turn-start policy + optional mid-turn loader, both over T2 tools
tools: {
  allow: ['lookup_order', 'load_tools', 'deferred_order_tool'],
  t1Policy: (ctx) => (ctx.input?.text?.includes('order') ? ['deferred_order_tool'] : []),
  t2Loader: 'load_tools',
}
// models.fast.builtInTools: ['googleMaps', 'urlContext']

// Turn
runTurn({
  profile,
  input: { text: '...' },
}, hostOptions);

// Host resume: preserve the issued callId and operationId, and snapshot from gate done.tools
invokeTool({ profile, name: 'risky_tool', callId, operationId, input: {...}, resume: { granted: true }, snapshot, turnInput });
// ask_user_question completes with awaiting_user_input; answers are a new user turn (not resume on same call_id)
// A resumed call's own T2 tool needs no `promoted`: the model made the call while it had the tool. Pass `promoted` for the other tools the turn holds.
invokeTool({ profile, name: 'record_lookup', callId, operationId, input: {...}, resume: { granted: true }, snapshot, turnInput });

// Tool `preTool` returning `confirm` gates once; `resume.granted: true` skips preTool on the next invoke (same as `always_confirm` permission).
// A host `pre_tool` `confirm` gates once too: the granted resume runs the stage again, and its `confirm` asks nothing more.

// Host direct invoke (command palette)
invokeTool({ profile, name: 'lookup_order', input: {...} });

// Host step: several calls run as one, as a turn runs the model's (`tools.parallel`, `waitFor`)
invokeToolStep({ profile, calls: [{ name: 'lookup_order', input: {...} }, { name: 'read_weather', input: {...} }] });

// Host wants only how a call ended: runTool resolves to it; runToolStep yields each call's as it settles
const { phase, events } = await runTool({ profile, name: 'lookup_order', input: {...} });
```

| Layer | Owner | Role |
| --- | --- | --- |
| Registry | Host startup | Schema, handler, `access`, `loadTier`, `permission`, `after`, wire metadata |
| Profile | Host | `tools.allow` / `tools.t1Policy` / `tools.t2Loader`; `models.*.builtInTools` |
| Turn | Host | `sessionPermissions` for consent; `credentials` source for authenticated HTTP/MCP tools (read per slot, only when a tool signs in); path / input / transport |
| Execution | Kernel | Shared `executeRegisteredTool` for model and `invokeTool` paths |

The kernel assigns each client tool action an operation ID. Provider call IDs remain upstream correlation values.
Tool events carry the operation ID. The handler receives it as `ToolContext.operationId`.
Trusted invocations can restore the ID through `InvokeToolRequest.operationId`.
Model calls cannot assign this authority. New actions receive new IDs.
`GateReference` requires both IDs. Its public validator is `gateReferenceSchema`.
Transcript blocks and portable-history folds separate actions by operation ID.
Portable tool-result messages retain provider call IDs for upstream correlation. Legacy events use call IDs for display only.
External live execution must restore the held operation ID when it invokes a tool.
`LiveSession.answerToolCall` verifies that result phases carry the held operation ID and tool name.

The kernel retains no session database. React's server handler owns persisted approvals and checkpoint ownership.
Its session store uses atomic revision checks before a pending call reaches `invokeTool`.
Conflicting state transitions retry at most eight times, with a short random wait before each retry. In one process, changes to one session that share a session store object take turns, so they do not conflict. A tool operation lookup only reads, and a change that leaves the state as stored writes nothing. No tool executes inside that retry loop.
The separate credential store retains its existing contract.
The live client now checks held calls before page callbacks. It answers permission and auth gates before requesting page execution.
A page gate cannot authorize a browser callback. A kernel-owned `dispatch` phase carries a host-issued grant.
`PageToolExecution.dispatch` requires the acquired `ToolOperationClaim`, including final invocation evidence.
It returns `PageToolDispatch`: a grant ID and pending `PageAnswer`.
The kernel emits final prepared arguments only after grant persistence succeeds.
It checks cancellation before emission, then validates the returned answer through the tool output pipeline.
The service is trusted host code. Profiles, browser request bodies, and protocols cannot inject it.
Permission and sign-in resumes retain `gateKind`, so preparation that did not run before approval still runs before dispatch.
The shared executor accepts an optional host-owned `ToolExecutionCoordinator` through trusted `execution` options.
`createMemoryToolExecution` is the kernel's in-process coordinator. It checks the claim token on `settle` and `markUncertain`.
It refuses `settleNotStarted` for an operation that already has a record, and refuses new operations at the `maxOperations` of its `MemoryToolExecutionOptions`, when the host sets it.
A full coordinator reads as `config`: it frees no record, so it stays full until the process restarts or the host raises `maxOperations`. A claim token it did not issue, or a second record for one operation, reads as `internal`.
A page tool that runs with no coordinator reads as `config`. A coordinator or page dispatch that breaks this contract reads as `internal`, and `errorInternal` says what broke.
It holds no storage outside the process, so a host that resumes across workers supplies its own coordinator.
The host must reserve storage before returning an acquired claim. React handlers enforce finite capacity and reserve terminal evidence.
Capacity exhaustion must refuse dispatch. It must not remove unresolved claims to authorize another attempt.
A coordinator may declare `maxOutcomeBytes`, the most bytes of UTF-8 JSON it keeps for one outcome. One that declares none keeps any size. `createMemoryToolExecution` takes it as an option and has no default.
A larger result settles as the call's `result_too_large` failure, of kind `bad_response`, with the same `effects`. The model reads that failure, not the result.
A tool with `keepsMedia: false` gives the coordinator its outcome without media bytes. Each part that carries `data`, in the event, the model's result, and the raw output, is saved as the `tool.media_not_kept` line, which names the picture, sound, video, or file and the tool. A `uri` reference is kept. The turn that ran the call still gets the bytes; only a call read again from the saved outcome reads the line, so the model calls the tool again. `maxOutcomeBytes` applies to the saved copy. Such a tool cannot set `background`, whose reply is read from the saved outcome; registering both reads as `config`.
`TurnRequest`, `SessionRequest`, and `InvokeToolRequest` carry this service. Profiles and provider options do not.
Nested agent turns inherit it. Each child tool action receives its own operation ID.
`ToolOperationIdentity` binds both IDs, the profile, the tool, and an accepted invocation hash.
Its optional `invocation` contains `SavedToolInvocation`. New body claims retain the accepted `input` and the final prepared input. They do not retain the chat, its media, or the tool list.
`toolInvocationHash` rejects non-JSON values and returns a canonical SHA-256 digest.
The session boundary uses the same digest for checkpoint ownership and browser result receipts.
The hash covers all the accepted data: the input, the resume, the tool list, and the turn's context with its media. Preparation does not change that identity.
`preparedInput` records the validated input after preparation hooks. Unsupported object classes refuse dispatch before the body.
`savedToolInvocationSchema` validates JSON evidence. Older records without evidence remain readable.
A host can withhold their results when current access requires unavailable evidence.
`lookup` checks the exact operation identity before preparation hooks run. It does not acquire a body claim.
A settled lookup returns saved read-back only after current tool eligibility and disclosure checks.
Those checks count the request's `promoted` tools as visible, as the run does.
`authorizeToolReplay` checks current profile eligibility and saved disclosure without calling handlers or preparation hooks.
If current output rules require redaction or refusal, replay fails closed. The saved action remains settled.
Host replay callbacks also check current resource access. Running or uncertain lookups refuse execution.
The host coordinator must apply current resource access before returning a saved outcome.
`begin` returns `BeginToolOperationResult`. Only an acquired claim permits the tool body.
The executor calls `begin` at the hand-off: right before the handler runs, the page dispatch, or the first send of an HTTP or MCP call.
Checks before the hand-off run with no claim: sign-in, a limit place, and the first hop's address check. A failure there saves as `not_started`, and a stop leaves no record.
An error after the claim keeps the kind of its cause and reads with the `tool.execution_uncertain` copy. A call to run an operation that is still running or uncertain reads as `conflict` (HTTP 409), with the same copy. The host settles that operation before it runs again. `errorInternal` names the state in each case.
`ToolOperationClaim` adds the worker's claim token. `settle` and `markUncertain` require that token.
`settleNotStarted` records a terminal refusal before any claim. It cannot settle a running operation.
`ToolOperationOutcome` contains a `TerminalToolEvent`, effect status, and validated replay data. When the call cited sources ([Tool sources](#tool-sources)), it also keeps them as `sources`, so a background call read later still cites them. When it made [content for the person](#content-for-the-person), it keeps that as `content`.
`ModelToolResult` retains the guarded read-back, media, provenance, and suspicious content signals.
`toolOperationOutcomeSchema` validates terminal events and replay data, including guarded model read-back and provenance.
`ToolOperationUncertainty` distinguishes interrupted execution, failed settlement writes, and a lost worker.
The executor saves settlement before it emits completion. An incomplete body or settlement failure retains a protected claim. A `stop` with a reason is the one exception ([Background tool calls](#background-tool-calls)).
Live sessions also retain uncertain held calls after dispatch. They cannot execute again on the same connection.
Recovery across connections requires a host-owned durable coordinator.

### Loop guard

Use `tools.loopGuard` when the model must not call a failing tool again and again. It has two settings, and each one is off when you leave it out:

```ts
tools: { allow: ['save_plan'], loopGuard: { sameCall: true, toolFailures: 3 } }
```

| Setting | Refuses | Code | Label |
| --- | --- | --- | --- |
| `sameCall: true` | A call to the same tool with the same input as a call that failed, until another tool succeeds. Key order does not make an input different | `same_call` | `@theorem.tool.same_call` |
| `toolFailures: n` | A call to a tool that failed in `n` steps in a row: the tool is closed. A step fails when no call to the tool in it succeeds. A step that does not call the tool does not count | `tool_failing` | `@theorem.tool.failing` |

- A refused call does not run. It fails with kind `blocked`, and the model reads the label.
- A closed tool is not in the tools a text turn's next model step gets. It stays closed until the turn ends. The turn's own list does not change, and the provider request names it whole in `declaredTools`.
- On the last step of `atStepLimit: 'answer'` every tool is withdrawn, so a call to a closed tool fails there with `not_offered`, not `tool_failing`. No call on that step counts for the guard. At `before_end`, `ctx.closedTools` names the closed tools ([stages.md](./stages.md)).
- A refused call counts as a failure of its tool.
- Every kind of failure counts, `network` and `timeout` too.
- The guard reads only the model's calls. A host profile does not take it, and a call through `invokeTool` is not refused.
- The calls of one step are read against the calls before that step. So calls that fail side by side are one failed step, and none of them refuses another. In a live call, the calls in one provider message are one step.
- A text turn starts with no count, and so does each cycle of a live call. A turn that pauses and resumes starts again with no count.
- `toolFailures` must be a whole number, 1 or more. Any other value is a `config` error when the profile is registered.

### Background tool calls

Use `registerTool.background` when a tool takes longer than a person should wait. The model gets a reply, the turn goes on, and the kernel keeps running the body. The host stores the result and decides what to do with it.

| Setting | The model gets its reply |
| --- | --- |
| `'always'` | At the hand-off, when the body starts |
| `{ afterMs }` | When the body has run past this time |
| `'ask'` | At the hand-off if the model sets the `background` argument. Otherwise when the body ends |
| `'never'` or unset | When the body ends |

If the body ends before that moment, the model reads the real result. Bad input, a permission gate and a sign-in gate happen before the hand-off, so they also answer in the turn. A gated `'always'` tool detaches when the host resumes it.

Only an `'ask'` tool gets the `background` argument, and only in a turn with the service. The argument stays in the call and its invocation hash. The kernel removes it before the input check.

The host passes a trusted `ToolBackgroundService` as `background` on `TurnRequest`, `SessionRequest`, and `InvokeToolRequest`. Without it every tool runs inline, whatever its setting. The service needs a coordinator with `detach`. Without one the request reads as `config`.

- `detached(handle)` receives a `ToolBackgroundHandle` for each detached call, with `stop`, `steer` and `done`. `done` resolves with a `ToolBackgroundSettled` when the call has settled or been marked.
- `event(event, call)` receives each later event of that call, after the same projection a turn's events get.

The coordinator saves the reply through `detach(claim, reply)` before the turn reads it. `lookup` and `begin` then return `kind: 'background'`, so a second run reads the settled result if one exists, and the reply if not. A failed `detach` save stops the body, and the call ends as `settlement_write_failed`.

The call counts as settled for its step at the reply. `waitFor` and one-at-a-time order release there. A sibling's failure or the turn's `signal` reaches the call only until the reply. After that, only `stop` does.

| Call | Result |
| --- | --- |
| `stop(reason)` | The call settles as a `cancelled` failure with `reason` as its `code` and `effects: 'unknown'`, whatever the body does |
| `stop()` | A shutdown. The call ends as `execution_interrupted` |
| `stop(reason, { graceMs })` | The same, and a body that ignores its signal past this time is cut. The kernel drops its later events |
| Any stop after settlement | Nothing |

`steer(text, { id })` tells a detached agent tool's agent something new while it runs. The message waits, then joins the agent's own turn as a user message with `id` as its inject id. It lands at the next stage that takes an inject: `pre_turn` and `before_end` after the host's own injects, and `post_tool` once a step, after every call's own. It passes the agent profile's guardrails and lands only where a host inject could. The agent's turn emits its `stage` event with `injected`, and the host gets it as a `progress` event of the call. A steer that never landed before the call settled is in `unreadSteers` when `done` resolves. A tool inside the agent's turn never reads it.

| `steer` answers | When |
| --- | --- |
| `{ queued: true }` | The message waits for the agent's turn |
| `{ queued: false, reason: 'settled' }` | The call has settled or been marked |
| `{ queued: false, reason: 'stopped' }` | The host called `stop`, and the call has not settled yet |
| `{ queued: false, reason: 'not_agent' }` | The call is not an agent tool, so no turn reads it |
| `{ queued: false, reason: 'steering_off' }` | The agent's profile does not allow injects (`turnBehaviour.allowSteering: false`) |

`not_agent` and `steering_off` are the `ToolSteerRefusal` type: a call refused for one of them refuses every steer. A host can check before it offers a steer with `profileAllowsInject` on the agent tool's profile.

After the reply:

- `post_tool` runs at the real end, once, also for a call stopped, cut or failed there: it reads that failure with `reached: 'tool'`. Its `inject`, `abort`, and `end` are removed, because no turn is open.
- A body that returns `awaiting` settles as a failure with the code `awaiting_after_reply`. `post_tool` reads `awaiting`, before the kernel replaces it.
- An agent tool's tokens go on the late terminal event, not on `done`. A stopped agent tool reports the tokens spent so far.
- The call writes its own trace record at its real end, joined to the turn through `traceparent`. A store crash after the reply reaches `event` as a `hook_failed` event with the call's `callId`, and is also a `theorem.hook_failed` event on that record. A throw from `event` itself is only on that record.
- `maxOutcomeBytes` applies to the final outcome.

The late result reaches the model only through the host, in `TurnRequest.lateResults` (see [Late results](#late-results)). With `createTheoremHandler`, the host is your `TurnWiring.lateResultsDecider`: its `policy` picks which outcomes each reply reads at each moment, and with none set no reply reads them. Text in `input.context` or `input.history` reads as the host's or the user's.

### Late results

Use `TurnRequest.lateResults` when a call can end after the turn that started it, and the model must read its result: in the next turn, or in the turn that is running when it ends. It is your function. It takes a `LateResultsMoment` and gives the stored outcomes (`ToolOperationOutcome`) the model has not read yet.

A text turn asks it at three moments:

| Moment `stage` | `step` | When | Then |
| --- | --- | --- | --- |
| `pre_turn` | `0` | The turn opens, before the `pre_turn` stage runs | The model reads them after the person's message |
| `post_tool` | The step that ended | A step's calls all settled, after the steers of that step. Not on a step that a gate held, that `end` ended, or that was stopped | The model reads them on its next step |
| `before_end` | The step that answered | The model answered, after the host's injects and the steers. Not when the stage aborts | The answer joins turn history first, and the model takes another step |

Mid-turn, the turn does not ask when the profile sets `allowSteering: false`, or when another step would pass `maxSteps`. The outcomes wait in your store for the next moment, or the next turn. An image or speech turn never asks. A live call asks `SessionRequest.lateResults` at the same three moments: see [Waking a live call](#waking-a-live-call).

What lands at one moment is one role `user` message, after everything else that moment adds. The model reads each result as a tool result, and the reply counts it as a read ([How long the marks last](./guardrails.md#how-long-the-marks-last)). Each landing is a `late_results` event with its `stage` and `step`, so a history built from events holds the message where the turn put it. Its `inReply` is `false` only when the message opens a reply: at the opening, with no message from the person and no reply to go on with. After the person's message, mid-turn, or as a paused reply goes on, it is `true`. A retry keeps it, as it keeps the turn's tool calls. A transcript keeps it in a `late-results` block with its `operationIds` and `inReply`, and shows nothing for it.

Each outcome needs its call's `operationId`: the message's `metadata.lateResults` names the calls it holds, and `metadata.lateResultsInReply` is `true` when it landed inside a reply. An outcome whose call the history already holds adds no second message, and neither does a second outcome with the same id at one moment. Its marks still count. An outcome with no `operationId` is a `request` error. A source that throws is a `hook_failed` event, and the turn goes on (see [Host hook crashes](#host-hook-crashes)).

`createTheoremHandler` runs each reply under a hold of the chat ([conversation](./conversation.md)), and gives the session's outcomes that the decider's `policy` tells, at each of the three moments. A `TurnWiring.prepare` that returns its own `lateResults` runs with the session's: at each moment the application's come first, then the session's.

Only a top-level call detaches. A tool inside an agent tool runs inline. A `background` setting reads as `config` on a tool with `answeredBy: 'page'` and on a `tools.t2Loader` tool, and on a tool with its own `background` input.

The work is bound to the process. It stops with the process and does not restart, and the claim stays open for the host's sweep. The host keeps the turn's `host` value, `credentials` and `onStage` valid until the call settles. `createTheoremHandler` takes the service through its `background` option, and its session coordinator has `detach`. A `TurnWiring.prepare` can return its own `execution` and `background` there: the application's coordinator decides each call, and the session's records the same call after it, so the page still shows it.
React's `createTheoremSessionBoundary` applies the same authenticated namespace and atomic store to live setup.
It rejects unowned native state before transport. Ownership includes an operation-state fingerprint.
A ledger change invalidates old live ownership, including a settlement after checkpoint creation. A detached call is the exception: its reply is what the checkpoint covers, so its late settlement changes nothing.
Chat can retain native state across approval when portable history contains every authoritative settled result.
Unknown effects, missing read-back, or edited results cannot satisfy that check. It records checkpoint ownership before browser delivery.
Running or uncertain operations refuse native resumption. They remain available for trusted host reconciliation.
A sign-in gate after dispatch cannot create a new executable approval under the same operation ID.
A replay returns the saved terminal event and guarded model result. It does not invoke the tool body.
The kernel owns no durable database. React's handler creates this coordinator from its atomic session store.
Its version 3 state retains ready, running, settled, and uncertain operations.
Each gate belongs to its issuing profile. A different profile cannot consume it through a shared session store.
The operation record owns the retained outcome; no separate cache can contradict it.
The memory store protects unresolved authority from idle and capacity eviction.
Pre-body validation hooks must be read-only or independently idempotent. Types do not prove that restriction.
These claims prevent automatic duplicate dispatch. Destination idempotency and reconciliation remain host responsibilities.

**Activity labels.** A tool's `labels.activity` and `labels.activityPast` say what
a call is doing and what it did, in the tool's words: `'Saving {title} to your
collection'`. Each `{path}` is a dot path into the call: the kernel fills it from
the input, then the output (`{results.0.name}` steps into a list by position).
Only text and numbers fill a placeholder. Text collapses its whitespace and is
shown whole; numbers keep at most two decimals. A **count** is a placeholder
with two words after its path: `{results.length hit|hits}` shows "1 hit" or
"3 hits". English plural rules pick the word, so 0 takes the second word. A
count fills only from a number. A third part is its fallback:
`{results.length hit|hits|some hits}`. The kernel does not shorten a
label. A host that needs a shorter label shortens it on its own page. A call's first event
carries `activity` filled from the arguments it shows. The `running` phase carries it again, filled
from the input the tool got, and the transcript keeps the running one. `complete` carries
`activityPast` filled from the input and output. When a placeholder has no such value, the phase carries no
label and the transcript names the tool in words instead.

A call's first event and its `running` phase also carry `access`, the call's access, and the
transcript keeps it. It is absent when no tool has the call's name, or when the tool cannot pick an
access for the call's input.

#### Access per call

Use this when one tool does actions that change different things: for example, a tool that reads a
setting with one action and saves it with another. Give `access` a value set and a function instead
of one value:

```ts
registerTool({
  type: 'function',
  name: 'manage_settings',
  // ...
  access: {
    values: ['read-only', 'read-write'],
    of: (input) => (input.action === 'read' ? 'read-only' : 'read-write'),
  },
  input: z.object({ action: z.enum(['read', 'save']), value: z.string().optional() }),
  // ...
});
```

`of` gets the call's input after the input schema checked it. `values` lists every access `of` can
pick. Only function, HTTP and MCP tools can pick per call. Registration refuses an empty `values`,
a value that is not an access, a value listed twice, an `of` that is not a function, and a
per-call `access` on a builtin or agent tool.

Each reader takes the access it needs:

| Reader | Access it reads |
| --- | --- |
| A call's first event | Picked from the input the model sent. Absent when it cannot be picked. |
| The `running` phase | Picked from the input the tool got. Absent when it cannot be picked. |
| `taint.afterRemoteRead`, the gate's `access`, the HTTP retry | The decided access: the call's own, or the strongest of `values` when it cannot be picked. |
| `hostInterface`, MCP tool hints, Studio | The strongest of `values`, because no call is in view. |

An access cannot be picked when the schema refuses the input, when `of` throws, or when `of`
returns a value that `values` does not list. A decision never takes a weaker access than the call
can have.

A host `pre_tool` stage or a tool's `preTool` can change the input. When the changed input has a
stronger access than the input the taint check judged, the taint check runs again at the new
access. It refuses the call or asks the person, as the first check would. A call the person
already approved is not asked again.

A host reads one call's access with `toolAccessForCall(tool, input)` and a tool's strongest with
`toolAccessCeiling(tool)`. `decidedAccessForCall(tool, input)` gives the access a decision on the
call goes by: the call's access, or the tool's strongest when the call has none. All three come
from `@theoremjs/agents/kernel`.

A label is one line, or a **list label**: a list of lines that the kernel reads
from the top. The kernel shows the first line that fits. A line fits when each
`{path}` has a value or a fallback, and its condition holds.

```ts
labels: {
  activity: [
    'when status is archived: archiving {title}',
    '+ renaming {title} to {new_title}',
    '+ moving {title} to {shelf}',
    'saving an item',
  ],
}
```

- A condition opens the line: `when <path> is <value>:`. It compares the
  input the model sent. The words are `is`, `is not`, `is null`, and `and`.
- `is null` holds only when the model sent `null`. `is not` is the opposite of
  `is`, so it holds for a field the model did not send.
- `when <path> has <field>:` holds when the group at the path holds that field.
  It tells apart shapes that differ by their leading field, such as
  `{ save: … }` and `{ erase: … }`: `when action has erase: erasing an item`.
  `when input has <field>:` asks the whole input, so a flat tool can say whether
  a top-level field was sent: `when input has location and location is not null`.
- Neighbouring lines that open with `+ ` show together. The kernel joins each
  line that fits: "renaming A to B and moving A to C".
- The last line must always fit: no condition, and a fallback on each `{path}`.

`registerTool` throws a `config` error for a list label that cannot work. It
names the line. The causes are: a last line that does not always fit, a line
below one that always fits, a condition that names no input field, a condition
that compares a value the schema never allows, a `has` on a field that is not a
group or names a field the group never holds, and a line that opens with
`when` and has no readable condition. Any label is refused for a count with one
word, or a count of a field the schema says is not a number. A one-line label can also open with a
condition. When the condition does not hold, the transcript names the tool.

`labels.activityFailed` says a call did not happen: `'Couldn't save {title}'`,
filled from the input as the model sent it. Every `error` phase carries it in
`activityPast`, and so does a `complete` phase a `post_tool` handler labelled
failed (`labelFailed`, see [`stages.md`](stages.md)). A tool with no failed
label, or one whose placeholder has no value, shows the labels'
`tool.activity_failed` line: "Couldn't complete", then the tool's name in words.

`labels.request` says what a gated call would do, as the rest of "@agent wants
to …": `'check the weather in {city}'`. The kernel fills it from the input onto
the gate (`ToolGate.request`) of a permission or confirmation gate, beside the
call's decided `access`; the approval card names the tool in words when the request is
unset or a placeholder has no value.

#### Names for ids

Use this when a model names a record by its id and the label should show its name: `{plant}` holds
`p.awj`, and the person should read "watering Monty". Pass `labelName` to `runTurn`, `runSession` or
`invokeTool`: a function that takes a text value and gives your name for it, `undefined` to show the
value as sent, or `null` to hold it back.

```ts
const names = new Map([['p.awj', 'Monty']]);
runTurn({ profile: 'gardener', input, labelName: (value) => names.get(value) });
```

Every placeholder that fills with text asks it, in every label: running, done, failed, and the
request on a gate. The name loses its control characters and extra whitespace, and is not read as a
date. A `when`, a count, and a fallback read the call as the model sent it, and the call's arguments
do not change. The kernel asks each time it fills a label, so a name your map learns during the turn
shows from then on. When the function throws, the value shows as sent.

Answer `null` for a value the person should not read, such as an id you have no name for. A line
with a placeholder that holds it back does not fit, so the next line of the label shows, as for a
placeholder with no value (a fallback still fills).

Builtins (`type: 'builtin'`) are provider-native — kernel pins them in
`generation.builtins` but does not execute handlers.
Function tools (`type: 'function'`) run host TypeScript handlers.
A handler returns the type of the tool's `output` schema; any other return type fails to compile.
A handler that cannot type its result returns `uncheckedOutput(value)`.
A handler whose call ran but did not do what it was asked throws `ToolFailed({ code, kind, message, details? })`. The call settles as that failure: the model reads `message` and `details`, and the host's wording follows from `kind`. Any other throw settles as `handler_error`. An agent tool's call that ends without a reply settles the same way.
A function tool with `answeredBy: 'page'` receives its result from the page.
A trusted host can supply `ToolContext.page` as a read-back value. It cannot claim an effect that happened before coordination.
With `PageToolExecution`, the kernel claims execution, issues a dispatch grant, and waits for its correlated result.
Confirmation gates retain `preparedArguments` when a check changes input before approval.
An unchanged approval uses these arguments. An edited approval runs the tool check again.
Permission and sign-in approval run checks that did not run before the gate.
The page receives final prepared input. Its result remains untrusted and passes the same output checks as a function result.
Without that service, a turn can emit a page gate. The built-in clients refuse to execute callbacks from that gate.
A live session without that service returns `tool.page_no_answer` for an unanswered call.
A timed-out browser result produces `tool.page_timed_out`. It does not restore an approval.
A `failed` result (`PageFailure`: `code`, `message?`, `details?`) settles as a handler's `ToolFailed` with kind `failed`. The page picks the `code`; with no `message`, the model reads the `code`.
A function tool with neither a handler nor `answeredBy` does not register.
The kernel checks every result against `output`, and a mismatch fails the call as `invalid_output`.
A refused input or output names where each issue sits in `failure.details` (`schemaIssueDetails`): `formErrors` for the value itself, and `fieldErrors` by top-level field, each line starting with the place below that field, as in `save.from: Invalid input: expected array, received string`.
Declarative HTTP tools (`type: 'http'`) call REST APIs directly with templated URLs, query parameters, headers, and body mapping.
A `read-only` HTTP tool is sent again after a network error or a 408, 429, 500, 502, 503, 504 or 529 status, on the same waits and limits as a model call (`docs/contracts/providers.md`). A `read-write` or `destructive` one is sent once.
Remote MCP tools (`type: 'mcp'`) call external Model Context Protocol servers over Streamable HTTP.
The preferred revision is `2026-07-28`; the kernel negotiates downward through
`MCP_PROTOCOL_VERSIONS` (`2026-07-28` → `2025-11-25` → `2025-06-18` → `2025-03-26`)
when a server rejects an unsupported protocol version (JSON-RPC or HTTP error body).
Calls are stateless. A server that answers `400` naming `Mcp-Session-Id` gets a
session: `initialize` at `2025-11-25` (no redirects followed, no client
capabilities, only the session ID and version read back), then
`notifications/initialized`, then the call. Sessions live in memory on the
scope's tool registry (`tools.mcpSessions`), keyed by server URL and a SHA-256 of
the credential headers, and kept with no limit unless the tool sets `session`:
`idleMs` drops a session left unused longer than that, and `max` drops the
tool's least recently used sessions past that count. They are never persisted. The ID travels as an origin-bound header, must be 1–256
visible ASCII characters, and stays out of events. A `404` in a session reopens
it once; a second fails the call with `mcp_session_expired`.
An MCP result is read as its `structuredContent` when that passes the tool's
`output` schema, else as its text blocks joined (a `resource` block's `text`, a
`resource_link`'s `uri` when the link has no `mimeType`) and parsed against `output`. `image`
and `audio` blocks with base64 `data` and a `mimeType`, and `resource_link` blocks with a
`mimeType`, become the call's media ([Tool media](#tool-media)). A `post_tool` edit that
replaces the output keeps them.

HTTP and MCP tools, and function tools that declare `auth`, integrate with:
- **Network Guardrails** (`guardrails.network`): SSRF protection blocking loopback and private subnets unless `allowPrivateNetworks: true` is configured. Owned by the guardrails contract — see `docs/contracts/guardrails.md#network`.
- **Stateless OAuth 2.1 & PKCE** (`src/kernel/auth`): RFC 7636 PKCE S256, RFC 9728 discovery, RFC 8414 AS metadata, RFC 9207 `iss` mix-up defense, RFC 8707 resource indicators (a token is only sent to URLs inside its resource — `tokenAudienceCovers`), and stateless state envelopes (`v1.salt.iv.ciphertext`) encrypted with AES-256-GCM under a per-state key derived by HKDF-SHA256 from a ≥32-byte, 256-bit-entropy secret and a fresh salt, with the version authenticated. Every flow's token is bound to its `resourceServerUrl`; `redirectUri` (https, loopback http, or reverse-domain app scheme, no fragment), `clientId` (a URL must be https), scope tokens, and `stateTtlMs` are validated. The envelope carries the SHA-256 of a required host `sessionBinding`, and the exchange refuses a callback whose session doesn't match it (login CSRF, RFC 6749 §10.12). The PKCE verifier never leaves the envelope. Discovery and token requests are network-guarded and never follow redirects. Every OAuth call takes `timeoutMs`: how long each request to the authorization server may take, its body read included; without it there is no limit.
- **Unauthenticated Handling**: Gates the turn via `ToolGate { kind: 'auth' }` (`tool.phase: 'gate'`, `stop.kind: 'gate'`) or reports synthetic error findings to the model per `onUnauthenticated: 'gate' | 'report_to_model'` (default `gate`). `'fail'` fails the call `not_authorized` (kind `auth`), for a key the host holds that no person can sign in to replace; a refused key fails the same way, as a call that started. The failure's `details` name the sign-in: `{ slot, service }`. A turn that no person waits on sets `TurnRequest.signInGate: 'fail'`: a tool whose policy is `gate` then fails `not_authorized` in the same way, for a missing, expired or refused credential, and the turn goes on. The default is `'hold'`. The setting does not change a tool that reports to the model.
- **Sign-in**: a tool that signs in names its `auth.service` (the service as the person knows it); registration refuses one without it. The auth gate carries it, and its `readBack` is the `sign_in.pending` note. A live session holds a sign-in gate for its decision as any gate, or with `signInGate: 'answer'` answers the model with that note at once and releases the call, for a host whose sign-in finishes outside the session; the outcome, or `sign_in.expired` after `gateTtlMs`, reaches the model as the call's next result. A call the person signed in for (`resume.signIn` on a grant) has its result read after the `sign_in.done` note; a refused one reads `sign_in.declined`, or `sign_in.expired` for the `expired` cause.
- **Sign-in picked per call**: a function tool's `auth` may be a `ToolAuthFor` function of the call's checked input that returns the `ToolAuthConfig` for that call, or `undefined` for no sign-in. It runs once per call, after the call's eligibility checks and before the permission check, and is checked as a registered `auth` is (`service` named, `queryParam` rules). `toolAuthForCall(tool, input)` makes the same pick, for a host that rebuilds a held call's sign-in gate from the registered tool; the rest of the call, its gate, its resume, and its `sign_in.*` notes read that one pick. A pick that throws or fails the checks fails the call `handler_error` before the handler runs; the turn goes on. Input the schema refuses picks nothing, and the call fails on its input. An agent tool counts a tool with a function `auth` as one that can stop on a gate.
- **Refused credentials**: a 401 to a request that carried a credential settles per `onUnauthenticated`: by default it gates for a new sign-in. A 403 `insufficient_scope` (RFC 6750) gates when every scope it asks for is one the tool declares in `auth.scopes`; otherwise the call fails `out_of_scope` with the `sign_in.out_of_scope` note, and a `progress` event `{ kind: 'auth_scope_refused', slot, requested, declared }` (`theorem.auth.scope_refused` on the tool span) records what was asked. Only well-formed scope tokens are read from the challenge.
- **Token Rotation**: Proactively refreshes expiring OAuth tokens during turns. The refreshed credential goes to the host's source with `set(slot, credential)`, and the call goes on only once that resolves, so a rotated refresh token is persisted before it is used; a `progress` event `{ kind: 'auth_token_refreshed', slot }` records it, and no token rides the event stream. Concurrent calls holding the same grant share one refresh; `readyCredential` reports it as `renewal` (`none`, `renewed` or `failed`), whose `calls` are the refresh's requests and whose `madeBy` is `this_call` for the caller that sent them and `another_call` for each caller that joined, so a host that logs `calls` logs them once, from `this_call`. A confidential client's secret comes from the source's optional `clientSecret(clientId)` at refresh time and is sent in the token request body; it is never on the stored credential. A refused refresh emits `{ kind: 'auth_token_refresh_failed', slot }` with the server's text in `errorInternal` only; the model and the gate read fixed text. An OAuth credential without a `resource` is not sent anywhere; the call is unauthenticated.
- **Token failures and revocation**: a token, refresh, or revocation endpoint that answers with an error throws `OAuthTokenError`, a `TheoremError` with the HTTP `status` and, when the body is RFC 6749 §5.2 shaped, its `error` and `errorDescription`. Its `kind` is `auth` for `invalid_grant` or `invalid_client` (the user signs in again), else `kindOfHttpStatus(status)`, which is also `auth` for 401, 402 and 403. A request that gets no answer throws the network's own `TheoremError`; one past `timeoutMs` throws the `TimeoutError` of `AbortSignal.timeout`, which `errorKind` names `timeout`. **Reported calls**: `exchangeOAuthPkce`, `refreshOAuthToken` and `revokeOAuthToken` report every HTTP request they sent, in order, as `calls`, each an `OAuthCall`: `method`, `endpoint` (origin and path, never the query) and `outcome`. `outcome: 'answered'` has the HTTP `status`, on success too; `outcome: 'no_answer'` has `reason` `network` or `timeout` and no status. A request the network policy refuses was never sent and is not a call. Authorization-server metadata discovery that `revokeOAuthToken` runs is in `calls`. A refusal puts the calls up to the refused one in `OAuthTokenError.calls`; any other failure after a request was sent, such as a timeout or a response that is not a token response, is thrown as it was, and `callsOfOAuthError(err)` reads its calls (empty when none was sent). `revokeOAuthToken` (RFC 7009) posts the credential's refresh token with `token_type_hint=refresh_token`, else its access token, to `revocationEndpoint` or the issuer's `revocation_endpoint` metadata; an `unsupported_token_type` answer to the refresh token moves on to the access token. It returns `{ revocation, calls }`; `revocation` is `revoked` (HTTP 200, which §2.2 also sends for a token the server already dropped), `already_invalid` (`invalid_token` or `invalid_grant`), or `unsupported` (no endpoint named, or neither token type revoked); any other refusal throws `OAuthTokenError`. Revoking forgets nothing on the host's side: the source's `delete(slot)` does, and after it resolves `get(slot)` answers `undefined`, so the next call that needs the slot gates. The kernel never calls `delete`; the host does, when the person disconnects.
- **Credential echo**: the credential's sender replaces it with `[omitted - credential]` wherever the service repeats it, as sent, escaped in a JSON string (`/` as it is or as `\/`), or URL-encoded (upper- or lowercase hex, or form-encoded), before the run reads the answer: in every header (a redirect's `Location` too), in the body as it arrives (a credential split across pieces included, `Content-Length` dropped), and in a failed send's error, which keeps no `cause`. The output, the model finding, the drafts, and failure text never hold it. When the run holds the credential (a source that is not sealed), the tool's output and failure text are cleared of it again after the call, as a function tool's handler could repeat it.
- **API key in the URL**: for a service that takes its key as `?key=…`, `auth.queryParam` names the query parameter the key goes in, and the key goes in no header. Only an `api_key` tool sets it, with no `headerName` or `headerPrefix`, and not as one of `mapping.queryParams`; registration refuses anything else. The key joins the URL after the network checks, on every request of an HTTP or MCP call and on each `signedInFetch` of a function tool, and its echoes are omitted as for any credential. MCP sessions are keyed by a hash of the URL, the headers, and the credential's id (a SHA-256 digest of its secret), so a new key never reuses an old session and the key is never held.
- **Function tools that sign in**: a function tool may declare the same `auth`. The kernel resolves it at the same point (after permission, before `preTool`) with the same gate, refresh, and `onUnauthenticated` rules, then hands the handler `ctx.signedInFetch(url, { method, headers, body })`: a guarded fetch that sends the credential to the URL's own origin only, never across a redirect, and an OAuth token only inside its `resource`. The handler never holds the credential. A 401, or a 403 `insufficient_scope`, throws `CredentialRefusedError` (exported so a handler that wraps its own errors can rethrow it untouched) out of `signedInFetch` and settles as under **Refused credentials**; any other response reaches the handler. Echoes of the credential in the output or failure text are omitted as for remote tools.
- **Sealed credentials**: a host that must keep keys out of the run's process passes a `SealedCredentialSource` as `credentials`. The run never reads a credential from it: it calls `prepare(slot)` as a tool signs in, which readies the slot (an expiring OAuth token refreshed and stored on the sealed side) and answers `absent`, `ready` (with the credential's id, its `renewal`, and where it may go) or `unusable` (`no_resource`, `expired`, `refresh_failed`, whose `detail` is the token server's text with the access token, refresh token and client secret omitted), never the secret. `renewal` is `{ state: 'none' }`, `{ state: 'renewed', madeBy, calls }` for a refresh that was stored, or, on `refresh_failed`, `{ state: 'failed', madeBy, kind, calls }` (`kind` is the refresh error's kind: `auth` when the token server refused the grant), so the host sees the refresh's requests and their status codes; then each request on the call's own origin goes through `send(slot, url, { method, headers, body, signal })` as plain data with a text body. Gates, `onUnauthenticated`, refused credentials, scopes and echoes settle as for a source the run reads. Build the sealed side with `sealedCredentialHost({ source, slots, network?, resolveHost?, fetchFn?, timeoutMs? })`, whose `timeoutMs` limits each refresh request and not the sends where the run's code cannot reach, and give the run a source that forwards `prepare` and `send` to it. Every slot names a `resource` (an https URL, as RFC 8707) and where on the request the credential goes (`headerName`, `headerPrefix`, `queryParam`, as a tool's `auth`); a request outside the resource, or outside an OAuth token's own resource, is refused before the credential is read, and each request passes the network checks without following a redirect. A `prepare` that throws, or a slot the sealed side does not name, fails the call as a crashed `credentials` hook; a `send` that rejects fails it as the request's own error. A key typed at a sign-in gate has nowhere to go under a sealed source: answering the gate with one throws `TheoremError` kind `request`, and the person enters it where the keys are kept. Calls holding the same grant share one refresh only within one process; a host that runs the sealed side in several processes keeps each grant to one refresh across them itself.
- **Endpoint templates**: the scheme and host are fixed text; a placeholder there is refused at registration and at call time, so tool input never chooses where a credential goes.
- **A service's limit**: an HTTP tool may declare `limit: { requests, windowMs }`, the most requests its service takes from one key in a window; registration refuses anything but a whole number of requests above 0 in a finite window above 0. Each call takes one place in the tool's window (its retries and redirects included) and holds it from send until a window after its answer, so requests the network delivers unevenly still land within the limit. A `429` with `Retry-After` holds every call of the tool until then. A call waits for a place at most the same five seconds a retry may; past that it sends nothing and fails `rate_limit_window` (kind `rate_limit`). A host's own call (`InvokeToolRequest.limitWait: 'until_room'`) waits instead until a place opens, or until its `signal` stops it: work that runs in the background passes it. The window belongs to the registered tool, so each scope's tool has its own.
- **A service's timeout**: an HTTP tool may declare `timeoutMs`, how long its service may take to answer, its body read included; registration refuses anything but a finite number of ms above 0. It starts at send, so a wait for a place in the limit is not counted. Past it the call fails `timeout` (kind `timeout`) and its place frees as if answered. A read-only call's retry is not made when its wait (backoff or `Retry-After`) would reach that point: the call fails at once on the last answer or error, not as a timeout. Left out, a call waits as long as the caller's signal lets it. A run, a session or an `invokeTool` may give `now`, a clock in milliseconds (default `performance.now`), for a host that replays recorded answers: what is left of `timeoutMs`, and so whether a retry fits, is read on it, and a request that fails after its time on that clock is spent fails `timeout`. Only differences are read. The clock must never go backwards and must run through the retry waits, which are real timers; so is the timer that stops a request in flight.
- **A response's size**: an HTTP or MCP tool may declare `maxResponseBytes`, the most of a response body the kernel reads; registration refuses anything but a whole number above 0. Past it the kernel stops reading and the call fails `response_too_large` (kind `bad_response`). Left out, the kernel reads the whole body, however large, and holds it in memory.
- **Probing a tool's service**: `probeTool({ target, auth?, credential?, network?, resolveHost?, timeoutMs?, maxResponseBytes?, fetch?, signal? })` sends one request the way a tool's own call sends it, so a host can check a pasted credential before it keeps it. An `http` target is the endpoint, method, input and mapping a call builds its request from; an `mcp` target is asked `tools/list`, in a session when the server asks for one. The credential goes where `auth` puts it (an `api_key` as a key, any other type as a bearer token), through `network` as a run's guardrail, redirects followed with the credential kept to the first origin. `timeoutMs` and `maxResponseBytes` are left out by default, as a call's are. It returns a `ToolProbe`: `accepted` (a 2xx; for MCP, a tool list, with the protocol version and tool names), `refused` (a 401 or 403 to a request that carried the credential), `inconclusive` with a `reason` (`status` for any other answer, such as 402, 404 or 500; `too_large`; `not_json`; `not_mcp`; `mcp_error`; `mcp_session`), or `unanswered` with a `reason` (`blocked`, `invalid_url`, `invalid_mapping`, `timeout`, `network`). An answer carries its status and body with the credential omitted; nothing is stored. Studio's connection test is this call.

Catalog `conflictsWith` is an optional mutual exclusion on registered builtins: the kernel drops a builtin when a turn also carries one it conflicts with. For example, `googleMaps` sets `conflictsWith: ['googleSearch', 'urlContext']`.
MIME classification (`MEDIA_INPUT_KINDS`, `ATTACHMENT_ACCEPT_MIMES`, …) lives in
`schema.ts`. Tool catalog constants: `TOOL_LOAD_TIERS`, `TOOL_ACCESS`,
`TOOL_PERMISSION`, `TOOL_TYPES`, `HTTP_METHODS`, `TOOL_AUTH_TYPES`,
`AUTH_UNAUTHENTICATED_POLICIES`. `src/kernel/tools/types.ts` imports those unions
for `HttpToolDef` / `ToolAuthConfig` and re-exports them — do not redefine
closed unions in the tools module.

## Outputs and guardrails

Profile `outputs` pins behavior the kernel enforces before the protocol runs:

| Pin | Effect |
| --- | --- |
| `structured` | Schema id or option-mapped ids. Sent as the response format, or as the answer tool's input when the turn has function tools ([Structured output](#structured-output)) |
| `streaming` | `mode`, `streamThoughts`. Under `sse`, the reply, tool calls, and tool output stream as they are written, each piece checked first; thinking streams unless `streamThoughts` is `false`, and then a `thinking` event without words takes its place, for the agents this one calls too. Under `buffered`, each arrives whole |
| `validation` | Field validators, `maxRetries` (repair guidance is the labels' `repair.default_guidance`) |

### Structured output

A structured turn gets its output in one of two ways. The turn's function tools pick the way (`answersByTool`).

| The turn has | The request carries | The structured output is |
| --- | --- | --- |
| No function tools | The schema as its response format | The reply's JSON |
| Function tools | The answer tool, whose input schema is the profile's schema, and no response format | The input of the answer tool's call |

Use function tools and a schema together when the agent must do work before it gives its structured answer. Many endpoints refuse a response format beside tools, and many models given both write JSON at once and call no tool. The answer tool avoids both.

On a turn that answers by tool:

- Text the model writes is progress. It streams as `text`, and the reply gate reads it.
- The answer tool's call is not a tool call to the host. Its drafts go out as `structured_draft`, read at `reply_structured`. Its input is the `structured` event.
- The call ends the turn. Other calls in the same step do not run.
- The step that `turnBehaviour.atStepLimit: 'answer'` leaves without tools still has the answer tool.
- No provider holds the answer tool's input to the schema, so `outputs.validation` checks every value against it: a value of the wrong type, such as a list written as text, a value outside an enum, or a key the schema does not take, fails at its path (`field 'claims': …`) and is repaired like a failed field check.
- A turn that ends without the call is repaired while `outputs.validation.maxRetries` has a retry left. The repair's rejection is the label `structured.answer_missing`. With no retry left, the turn fails with a `bad_response` error and the stop `answer_missing`. The provider answered, so the stop does not blame it.
- A call the output limit cuts off is repaired as below. The repair carries the call's input as the model wrote it.
- The tool's description is the label `structured.answer_tool`. It tells the model to end every reply with the call, also when the reply needed no other tool.
- A profile with `outputs.structured` cannot offer a tool of its own named as `ANSWER_TOOL`. The turn throws a `config` error.

A text or structured turn repairs a call cut at `length` only when the profile's `turnBehaviour.resumption.autoContinue` names `length`. It repairs up to `maxContinues` times (once when unset), and those repairs count against the same `maxContinues` as resent failed calls. Without `length` in `autoContinue`, nothing is sent again: a cut text reply stops at `length`, and a cut call or structured reply fails with `bad_response`. The repair sends back what the model wrote before the cut, with a rejection and guidance that depend on what was cut:

| What the cut stopped | Rejection | Guidance |
| --- | --- | --- |
| A structured reply, or the answer tool's call | `structured.cut_off` | `repair.cut_off_guidance` |
| A text reply | `repair.reply_cut_off` | `repair.cut_off_guidance` |
| Another tool's call: its input as the model wrote it | `repair.call_cut_off` | `repair.call_cut_off_guidance` |
| Nothing: the model reached the limit before it wrote a reply or a call | `repair.nothing_written` | `repair.nothing_written_guidance` |

The repair is an `attempt` event, so the host drops the cut text it already has. Tools that ran earlier in the turn do not run again; their results stay in what the retry reads. Cut off again with no repair left, a text reply keeps its text and the turn stops at `length`, so the host can offer Continue. Every other cut fails the turn with a `bad_response` error and the stop `provider_error`. A response-format reply over `geminiInteractions` is not repaired yet: the protocol reads the cut text as JSON, so the turn fails at once with a `bad_response` error and the stop `provider_error`.

On a turn that answers by response format, a reply that ended but is not valid JSON is repaired like any other reply that fails validation, while `outputs.validation.maxRetries` has a retry left. The repair carries the reply's text and the rejection `structured.not_json`. With no retry left, the turn ends with the `bad_response` error and the stop `provider_error`.

Top-level modality pins (after `model`, not under `outputs`):

| Block | Effect |
| --- | --- |
| `image` | Optional aspect ratio, resolution, mime, max input images (type `'image'` only) |
| `speech` | TTS voice + `format` (unset sends none, so the provider picks; `pcm` → WAV; the kernel holds the `SPEECH_AUDIO_FORMATS` vocabulary; Gemini speech takes only `pcm` and its provider refuses `mp3`) (type `'speech'` only) |
| `live` | Voice, VAD, transcription, sessionResumption, contextCompression (type `'live'` only; omit → provider defaults) |

### Live profile (`type: 'live'`)

Live is a **session** contract (`runSession`), not a turn contract (`runTurn`). The profile shape is intentionally smaller than text/image:

| Block | On live? | Notes |
| --- | --- | --- |
| `identity` | yes | `handle`, `options`, `system` |
| `model` | yes | A binding whose protocol has a `live` endpoint, such as `geminiLive` |
| `live` | yes | Voice, VAD, transcription, resumption, compression, **`ingress`** (realtime mic / camera / text toggles; text off unless `ingress.text: true`) |
| `tools` | yes | `{ allow: ToolId[]; t1Policy?; t2Loader?; parallel? }` — `parallel` orders a step a host runs through `invokeToolStep`. With no `t1Policy` and no `t2Loader`, every allowlisted id and every model `builtInTools` id is declared at setup regardless of `loadTier`. With either, setup declares the T0 tools and the T2 tools `t1Policy` picks |
| `guardrails` | optional | Canary, sanitize, egress (live outbound gate) |
| `inputs` | **no** | Turn file attachments — use `live.ingress` for realtime channels instead |
| `outputs` | **no** | No structured JSON or SSE/buffered turn streaming on Gemini Live |
| `turnBehaviour` | `allowSteering` only | `allowSteering: false` stops mid-turn injects and late results. For resumption, use `live.sessionResumption` + `SessionRequest.providerState` |
| `tools.t1Policy` / `tools.t2Loader` | yes | See **Loading tools on a live call** below |

#### How a tool runs on a live call

Use `registerTool`'s `live` field when a tool must change how the model talks around its call. For example, a tool that marks up the screen while the model explains it should not make the model stop, or talk about each result. The field takes Gemini Live's own names and values.

```ts
registerTool({
  // ...the tool's other fields
  live: { behavior: 'NON_BLOCKING', scheduling: 'SILENT' },
});
```

| Field | Values | Unset |
| --- | --- | --- |
| `live.behavior` | `NON_BLOCKING`: the model goes on talking while the call runs. `BLOCKING`: the model stops and waits for the result. | `NON_BLOCKING` |
| `live.scheduling` | `SILENT`: the model reads the result and says nothing about it. `WHEN_IDLE`: the model talks about it once it has stopped talking. `INTERRUPT`: the model stops and talks about it at once. | None is sent. The session sends the result once the model's reply has ended, and the model takes it as it does by default |

- The declaration carries `behavior`. Each answer to the tool's call carries `scheduling` at the top of its function response, beside `id` and `name`: results, failures, cancels, and a sign-in's pending note.
- The session reads `scheduling` from the tool's declaration. So an answer from another process through `answerToolCall` keeps it, and so does an answer held while the socket reopens.
- An answer waits for the end of the reply that the model is giving. When the reply ends, the session sends the waiting answers in the order they came. The model does not wait for them, so its reply ends without them. This rule covers every tool, except in these cases:
  - An `INTERRUPT` answer goes at once, because it must stop the reply. A `SILENT` answer goes at once too, because it asks for no words.
  - When the reply called a `BLOCKING` tool, every answer in that reply goes at once. The model waits for that tool, so its reply cannot end first.
  - When the person cuts the reply off, or a stage stops it, the waiting answers go then.
  - When a tool load opens a new socket, the waiting answers go to the new socket.
- An answer that comes after the model has spoken tells it what it said. A result prompts the model to speak, so without this it gives the same answer again more often. The session adds the label `session.said_before_result` to the end of the answer, with the model's words since the person last spoke. The rule covers every tool, also a failure or an answer through `answerToolCall`.
  - A `SILENT` answer has no such text, because it asks for no words.
  - A reply that the person cut off, or that a stage stopped, does not count: the person did not hear all of it.
  - Only the model reads the text. The history, the `complete` event and a new socket's seed keep the plain `readBack`.
- `registerTool` throws a `config` error for `scheduling` on a `BLOCKING` tool, and for a value outside the lists above.
- Other profile types ignore `live`.

Gemini sets limits of its own. The kernel does not check them:

- probed 2026-12-14 on `gemini-4-live`: thinking level LOW or MEDIUM with a `BLOCKING` tool closes the socket at setup with `1007` "BLOCKING function calls are not supported for this model". MINIMAL, or no thinking level, takes `BLOCKING`.
- probed 2026-12-14 on `gemini-4-live`: with thinking level LOW, MEDIUM or HIGH, the model made no tool call in 8 of 8 runs, whatever `behavior`. So no `scheduling` was sent. With no thinking level it called in 2 of 2.
- probed 2026-12-14: `scheduling` inside `response` is read as part of the result. A bad value there gives no error, and `SILENT` there did not stop the model talking (3 of 3).
- probed 2026-12-14: after a `SILENT` result, the socket sends no `generationComplete` and no `turnComplete`. The reply that made the call has already ended, so nothing waits for one.
- probed 2026-12-29 on `gemini-live-1`, `gemini-4-live` and `gemini-3.1-flash-live-preview`: a reply that calls a `NON_BLOCKING` tool ends with `turnComplete`, although no answer was sent (35 of 35).
- probed 2026-12-29, with a lookup that failed after the model had answered: with the wait and the text, `gemini-4-live` gave the same answer again in 1 of 14 calls. Without them it did so in 10 of 14. `gemini-live-1` spoke again in 19 of 32 calls, and in 29 of 32 without them. It gave the same answer again in 3 of 32 and in 2 of 32, so no change shows there.
- probed 2026-12-29: `gemini-live-1` can end its turn in the middle of a sentence when it calls a tool, and finish the sentence in its next turn. It does this also when the answer goes at once.
- Google's docs say `SILENT` may still let the model talk about a result now and then. They also say a `scheduling` value closes a `gemini-3.8` extended-thinking socket with `1007`. That claim is not probed.

#### Loading tools on a live call

Use `t1Policy` and `t2Loader` on a live profile when it has many tools and each reply should carry only the ones it needs. A live socket fixes its tools at setup, so a load opens a new socket. A stage's [`promote`](./stages.md#promote-and-demote) adds a tool the same way: read "the loader's answer" below as the answer of the call whose stage promoted the tool.

1. Setup declares the T0 tools and the T2 tools that `t1Policy` picks. `t1Policy` runs once, as the call opens. A throw loads none and reports `hook_failed`.
2. The model calls the `t2Loader` tool. The host runs it like any call.
3. When the loader loads a tool that the socket does not declare, the session holds the loader's answer until the model's reply ends.
4. The session closes the socket and opens one that declares the loaded tools. The new socket gets no resume handle. Its seed is the call so far: the history, the calls still running, and the open user line.
5. The session sends the loader's answer, then every answer it held meanwhile, as ordinary tool responses.

A promotion at `pre_turn` or `before_end` has no answer to send. At `before_end`, the session reopens after the reply ends. At `pre_turn`, it answers the open turn first, and holds no call's answer back for the reopen. When a stage takes the tool off again before the reopen starts, the session does not reopen.

Everything the host sends after step 4 starts waits for the new socket and reaches it in order: audio, video, text, context, and tool answers. The reconnect bounds the wait; no other limit applies. Audio the old socket took but had not transcribed before it closed is lost.

The model and the user are told nothing. The trace records a `reconnect` span under the session root, with `theorem.tools.loaded`. A reopen that fails sets `error.type` on the span and ends the call with code `1011` and reason `reopen-failed`.

The trace also shows where the person's input stopped. Each `reconnect` span counts the input of the socket it closed. The session root counts the input of the socket that was open at close. The `reconnect` span records these attributes as the reopen starts. The root records them at close.

| Attribute | What it holds |
| --- | --- |
| `theorem.ingress.accepted` | The audio, video and text calls the host made on that socket. |
| `theorem.ingress.written` | Of those calls, how many the session handed to the connection. |
| `theorem.ingress.depth` | The ingress tasks queued or running, the one at the head included. |
| `theorem.ingress.awaiting` | The host reads and writes the session had open: `onStage:{stage}` (a stage run, which calls `onStage`), `lateResults:{stage}` (the `lateResults` source), `lines.reserve` (a line id from `lines.reserve`), or `flush` (the connection's sends). |

A call where `accepted` is larger than `written` holds input that the model never got. A host read named in `awaiting` holds no input: input waits only on `flush`, the provider's own sends.

A **relay** is a process that opens the call from a `snapshot` and has another process run each call. Its registry may hold none of the tools. A load works there as follows:

1. The owning process runs the loader with `invokeTool`. The loader's `complete` event carries `loadedTools`: the declarations of the tools it loaded, as the model is sent them.
2. The relay hands those events, unchanged, to `answerToolCall`. The session declares `loadedTools` with no registry lookup. The in-process path and the relay share this step (`applyLoadedTools`). It also applies each `stage` event's `tools`: it declares `loaded` and takes off `unloaded`.
3. Every later `invokeTool` for this call passes `promoted`: the ids `promotedToolIdsFromEvents(events, current)` returns, where `current` is the list before those events. It adds what the events loaded and takes off what they unloaded. Without `promoted`, a loaded tool fails `not_loaded`. A host that sends a `snapshot` to each run instead uses `toolSnapshotAfterEvents(snapshot, events)`, which returns the snapshot with the same changes.

The session fails the call, and does not reopen, when its answer is not consistent:

- An id the answer loaded and the snapshot grants has no declaration in `loadedTools`.
- A loader's declaration names a tool the answer did not load.
- A declaration, the loader's or a stage's, names a tool that `tools.allow` does not list or that the snapshot does not grant.

`forClient` removes `loadedTools` and a stage's `tools` from a visitor's copy. The builder's copy keeps it.

To resume a call, pass the ids loaded before as `promoted` to `prepareTurnToolSnapshot`. The snapshot then declares them. `runSession` refuses a non-empty `SessionRequest.promoted` together with a `snapshot`, with a `config` error.

A relay can register a profile whose `t2Loader` it does not have. The process that resolves the turn's tools refuses a loader that is not a registered function tool.

### Host profile (`type: 'host'`)

A `host` profile is the explicit tool ceiling for host-driven execution — MCP
servers, web UIs, schedulers — and never runs a model. `invokeTool` under a
`host` profile executes any tool in `tools.allow` with no visibility or loading
tiers and no path gating; `preTool`, permission/auth **gates**, and the
tool-result guardrails (`resolveGuardrailPolicy(profile.guardrails)`) apply
unchanged.

`guardrails` on a host profile is `HostGuardrailsSpec` — a `Pick` of the one
guardrail vocabulary, not a second hierarchy. It carries only the switches that
fire on the `invokeTool` path: `detect` (the
detectors run over model-supplied arguments, tool result text, and tool failure
text) and `network` (SSRF clearance for declarative HTTP and MCP targets)
(`HOST_GUARDRAIL_FIELDS`). `defineProfile` throws a `TheoremError` naming the field for
`guardrails.quota` and `guardrails.egress`: a host profile
runs no model, so quota counts nothing, and egress gates user-visible model text in the turn runner, which a
host profile never enters.

| Block | On host? | Notes |
| --- | --- | --- |
| `tools` | yes | `{ allow: ToolId[]; parallel? }` — registered custom tools (`function`, `http`, `mcp`; `HostProfileToolsSpec`); builtins are rejected. `parallel` orders an `invokeToolStep` |
| `guardrails` | optional | `HostGuardrailsSpec` only — `detect`, `network` |
| `observability` | optional | Same shape as every other profile |
| `models` / `identity` / `inputs` / `outputs` / `turnBehaviour` / `key` / `maxSteps` | **no** | `registerProfile` rejects them when supplied |

`invokeToolStep` runs several of the host's calls as one step, the way a turn
runs the model's calls: every call the step names itself (no `callId`) is
announced first with one `stepId` (a model's call was announced by its turn), then
they run side by side with `tools.parallel: true` or one at a time in the order
given, and a call whose `pre_tool` answers `waitFor` starts once those calls in
the step settle (a name outside the step fails as `wait_unknown`, a wait that
cannot end as `wait_cycle`). Each call's events arrive as it gives them; its
terminal `tool` event says it settled. The calls share one snapshot. A call that
gates waits for its approval while the others finish, and the step's `done`
then stops `gate`; that call resumes on its own through `invokeTool`. A live
host runs the calls of one model message, which carry one `stepId`, this way.
Every call of a step also carries `stepCallCount`, how many calls the step has,
so a host knows the step is whole once it has seen that many announced.
`invokeTool` runs one call with no step: its `pre_tool` sees no step calls and a
`waitFor` fails as `wait_unknown`.

`runTool` and `runToolStep` run the same invokes for a host that wants only how
each call ended. `runTool` resolves to the call's terminal `tool` event
(`complete`, `gate`, or `error`) with every event the invoke emitted and the last
`running` activity label (`ToolCallResult`). `runToolStep` yields each call's
result as it settles, with its place in `calls` and only its own events
(`ToolStepCallResult`). Each call's id is chosen before the invoke starts, so a
call the step names itself is matched by id, not by the order it was announced.
A call that never settled ends as `invoke_failed`, of the kind the invoke's own
`error` event gave, else `internal`. A throw from the invoke rejects as it does
for `invokeTool`.
`runToolStep` takes `onEvent` (`RunToolStepRequest`) for a host that wants both:
it is given each of the step's events as it arrives, in order, before the call
that event settles is yielded. Use it to pass a call's `progress` on to a page
while the step runs. A throw from `onEvent` fails the step.

Each `invokeTool` writes its own trace record, rooted at `execute_tool {name}`
under the request's `traceparent`, with `conversationId` as
`gen_ai.conversation.id`, `links` as span links (for example to the paused turn
it resumes), and `metadata` stored on the record untouched. An `invokeToolStep`
writes one record rooted at `tool_step {profile}`, with an `execute_tool {name}`
span per call under it. The `host` slot is
never recorded. A `resume` sets `theorem.tool.approved` to the answer it
carried. See [observability.md](./observability.md#trace-records).

A browser reaches a host through `createTheoremHostHandler`
(`@theoremjs/web/server`) and `<TheoremHost />`. For a host the tools are the
interface, so its `describe` is the one exception to tool ids only: each
allowed tool's name, description, kind, strongest access, permission, and input and
output JSON Schema (`hostInterface`), never its endpoint, headers or
credentials. `interfaceFromProfile` still refuses a host.

`resolveTurnTools` for a host profile yields `gated = visible = executable =
tools.allow`, `builtins = []`, and `wire` from `buildWire`. `expandT1Policy`,
`promoteLoadedTools`, and the T2 loader promotion are no-ops. `ModelProfile`
(`Exclude<Profile, HostProfile | DecisionProfile>`) names every type that runs
a model turn (a decision profile binds one model but runs through `runDecision`); `requireModelProfile` narrows to it and throws for `host` and
`decision`.

Profile `turnBehaviour` (top-level on chat/image/speech):

| Field | Effect |
| --- | --- |
| `resumption.allowContinue` | Stops after which the host offers the user a Continue (`isResumeableStop`); host UI policy, not enforced on `continueFrom`; omitted → all three; `[]` → none |
| `resumption.autoContinue` | Stops continued without asking; omitted → length and stream_incomplete, `[]` → none. When set, a text turn sends a listed failed model call again itself ([Resume policy](#resume-policy)); the host continues the rest once on its own |
| `resumption.partialReply` | **Text only.** What becomes of the words a failed call wrote when the turn sends it again: `'retract'` takes them back, with the sources they cited, and sends the call as it was; `'continue'` keeps them and their sources, and the model reads them with the `resume.partial_reply` note and goes on. A call that showed a structured reply or its draft, or a file, is taken back whole in either mode. Required when `autoContinue` names `provider_error` or `stream_incomplete` |
| `resumption.maxContinues` | How many times one reply may be continued (enforced); omitted → no cap. Also how many failed model calls one text turn sends again itself; omitted → one |
| `allowSteering` | **Text and live.** Gates **inject** via `profileAllowsInject` / stages. Stage events always emit. Image/speech must omit |
| `atStepLimit` | **Text only.** What the last model call under `maxSteps` may do. Omitted or `'stop'`: it may call tools; if it does they run and the turn ends with stop `step_limit` and no answer (no `before_end`, no `done.tools`). Its `done` carries `providerState`, so the next turn goes on from the tool results. `'answer'`: that call is sent with no function tools and no builtins, so it writes the answer from the turn's history. The provider request still names the function tools in `declaredTools`, for a protocol whose saved reasoning is bound to them. Its input ends with the label `turn.last_step`, which tells the model to answer now; `lastStepNote` holds the same text. The history leaves it out. If the model still calls a tool, the call fails with `not_offered`, no tool runs, and the turn stops with `step_limit`. Rejected with `maxSteps: 1` |

Stop / cancel is not a profile field: composer `ProfileInterface` always projects `canStop: true`
(`TurnRequest.signal`). Text interfaces also project resolved `allowSteering`.

### Mid-turn steering

**Branch:** stage events + `onStage` — [`docs/contracts/stages.md`](stages.md).
Text and live mid-turn / mid-cycle inject use stages (`onStage`). Tool `pre_tool`
gates and `LiveSession.executeTool` are on the same contract.

On text turns the runner always yields `{ type: 'stage', stage }`:

1. `pre_turn` — once before the first provider step.
2. `post_tool` — per tool call, before its terminal `tool` event (inject window before the next model step; may `deny` / `mutate` the result).
3. `post_step` — once a step's calls settle, when the model takes another step; may replace the host's `context` for that step.
4. `before_end` — before egress/validation; an inject lands after the answer the model wrote and may re-enter the step loop under `maxSteps`.
5. `post_turn` — after terminal `done` (sees compaction-after when attached).

Inject applies only when `profileAllowsInject(profile)` (text + live when
`allowSteering !== false`). Where a named inject lands, the runner yields
`{ type: 'stage', stage, injected: [{ id, messages, host? }] }` (see [stages.md](stages.md)).
`promote` and `demote` do not need `allowSteering`. A change to the tool list yields
`{ type: 'stage', stage, tools: { loaded, unloaded } }`.

A text turn's opening input (`input.text`, attachments, voice) has one owner:
turn history. It becomes the last user message of history when the turn opens,
with or without `onStage`, so stage handlers see it in `history` and every tool
result, inject, and repair lands after it on every provider. Providers get
`input: []` on text turns. Image and speech turns are a single call that reads
only the input, so they keep it there.

```ts
for await (const event of runTurn({
  profile: 'my.agent',
  input: { text: 'first message' },
  onStage: ({ stage }) => {
    if (stage === 'post_tool' && pendingFollowUp) {
      return { inject: [{ role: 'user', content: pendingFollowUp }] };
    }
  },
}, hostOptions)) {
  if (event.type === 'stage') {
    // UI: safe point to flush a client-held follow-up via host onStage
  }
}
```

A durable absorb (claim, accept, consume) belongs in the host's `onStage` implementation, not in the kernel.

Profile `guardrails`:

| Flag | Effect |
| --- | --- |
| `quota` | Host HTTP helper only (`@theoremjs/agents/guardrails`); not enforced inside `runTurn` |
| `canary` | Canary token at the end of the system prompt, the same for the same prompt; egress checks leakage unless the model was given it this turn |
| `detect` | What each detector does with a match at each boundary: `ignore`, `flag`, `redact`, or `block` |
| `blockedReply` | What happens to a reply a detector blocks: `onBlock` (`retry`, the default, or `refuse`) and `maxRetries` (default 1) |

## Compaction

Optional per-model policy on `ModelBinding.compaction`. Kernel owns trigger, split,
and timing; host owns persistence/reassembly unless `timing: 'before'` runs the
compactor inline. History tokens come from the host (`input.historyTokens`) or
the shared token estimator (below).

```ts
compaction: {
  maxTokens: 2000,
  compactAt: 0.75,
  previousExchanges: 8,
  profile: "my.compactor", // leave out to compact itself
  timing: "after",
  meter: "history",
  trigger: (ctx) =>
    ctx.tokens > ctx.compactAt * ctx.maxTokens || hostRamPressure(),
}
```

### Meter

| Value | Counts |
| --- | --- |
| `history` (default) | `input.historyTokens` or local estimate of `history` only |
| `input` | Full prompt: the turn's last model-call `tokens.input` (after), else `input.inputTokens` (before, or after with no call count) |

With neither count positive, compaction does not fire and `trigger` is not
called. `tokens` events always stream; they gate compaction only when
`meter: 'input'`. The `input` meter's estimate, when the provider reports no
count, covers the whole prompt: current-turn media, system, tools, and schema.
`done.compaction.promptTokens` carries the last call's input tokens under either
meter; when that side is `estimated`, it is the estimate and
`promptTokensEstimated` is `true`. Under `meter: 'input'`, `unknownMedia`
carries the prompt media the estimate left out.

### History estimate (`meter: 'history'`)

1. Host `historyTokens` wins when set.
2. Else estimate from `input.history`:
   - **Text** — UTF-16 code units divided by four, rounded up per string,
     over content, text parts, tool-call names, and arguments. This is a rough
     estimate for every model family. `TOKEN_TEXT_ENCODING` identifies the
     method as `chars/4`; the name remains for API compatibility.
     `loadTokenEstimator` keeps its async API and loads no tokenizer data.
   - **Media** — not counted. Each media part is left out of `tokens` and counted in
     `unknownMedia` on `CompactionTokens`, `CompactionSignal`,
     `CompactionTriggerContext`, and the `compaction` event. Code:
     `src/kernel/engine/token-estimate.ts`.
   - Current-turn attachments/voice are **not** history.

### `previousExchanges`

| Value | Retain |
| --- | --- |
| `≥ 1` integer | That many recent user-started exchanges |
| `(0, 1)` fraction | Tail fitting in `fraction * maxTokens` (must be `< compactAt`), by the estimator; unknown media counts as 0 |
| `0` | Compact everything |

### Compaction profile

A compaction profile is a registered text profile that takes text. Minimal
summarizer:

```ts
registerProfile(defineProfile({
  type: "text",
  id: "my.compactor",
  identity: {
    handle: "Compactor",
    system: "Summarize this conversation concisely. Preserve unresolved issues, "
      + "decisions, and key facts.",
  },
  models: { summarizer: summarizerBinding },
  key: "main",
  maxSteps: 1,
  tools: { allow: [] },
  inputs: { text: true },
  outputs: { structured: "my.summary.schema" },
  guardrails: { detect: 'ignore' },
}));
```

Leave `profile` out and the agent compacts its own history. The summary turn
runs on the model being compacted for, with the agent's own instructions and no
tools, so the agent writes the summary as itself. Only a text profile that
takes text can compact itself, and that summary turn never compacts.

### Who writes the summary

| `writer` | Who writes it |
| --- | --- |
| `'compactor'` (default) | A turn of `profile`, or of the agent itself |
| `'provider'` | The model's provider, so the kept turns keep the model's thinking |

The provider's request keeps the agent's instructions and tools, because the
model's saved thinking is bound to them. It leaves out the turn's fields that
change neither, such as `credentials` and `signInGate`. It ends with the label
`compaction.provider_request`. The summary covers the messages before the last
finished reply in `toCompact`. That reply moves to the front of `toRetain`. The
result carries `providerState` for its `history`.

The provider needs saved state, a turn to keep, and a history that starts with
no `system` message. When it is not asked or gives no summary, the compactor
writes it, and the result's `providerFailure` says why. Registration refuses
`'provider'` for a model whose protocol cannot write a summary. See
[Anthropic](providers.md#anthropic).

Compaction applies to `runTurn` profiles (`text`, `image`, `speech`);
`live` compacts with `live.contextCompression`.

### What the compactor reads

The compactor gets `toCompact` as its history, with the labels'
`compaction.request` as its input:

- Media its `inputs` do not accept is left out and counted in `droppedMedia`;
  a message left with nothing is skipped. Its byte limits are not applied to
  history, so `maxTokens` must fit the compactor's context.
- Tool calls and results become assistant text (`compaction.tool_call`,
  `compaction.tool_result`) naming the tool, so no provider needs the tools
  declared. A result's files follow it in a user message led by
  `compaction.tool_files`, because Chat Completions takes only text in
  assistant content.
- An earlier summary in `toCompact` is summarized with the rest.

A completed, non-empty reply is the summary: the structured output as JSON,
else the text. It replaces `toCompact` as an assistant message with
`metadata.compactionSummary: true`.

### Outcomes

Anything else is a failure: a stop other than `completed`, an `error` event, a
thrown error, or an empty reply. When everything in `toCompact` is media the
compactor does not take, it does not run and that is a failure too. A failure
never leaves a partial summary.

| `outcome` | History after |
| --- | --- |
| `compacted` | The summary, then `toRetain` |
| `deferred` | Unchanged: the compactor failed and the metered count is within `maxTokens`, so the next turn tries again |
| `dropped` | Earlier summaries in `toCompact`, then `toRetain`: the compactor failed over `maxTokens` |

`failure` carries the compactor's `stop`, `error` kind, `empty: true`, or
`unreadable: true`. When the compactor threw or reported an error,
`failure.errorInternal` holds why, for the builder only: `forClient` strips it
for a visitor.

`providerFailure` has the same fields for a summary that the provider's API did
not give under `writer: 'provider'`, and `notAsked: true` when the kernel did
not ask for it. It can stand beside any `outcome`, because the compactor then
ran in its place. On `compacted`, it means that the kept turns lost their
thinking.

`providerWarning` is on the result when the provider wrote the summary, but the
messages after it lost some or all of their thinking. Its `reason` is
`prompt_changed`: the request had other system text or other tools than the turn.

Errors only the host can fix are thrown, not failures: a compactor that throws
or reports a `config`, `request`, `auth`, or `internal` error throws it from
`runTurn` before the turn's model call, or from `compactHistory`. The host's
abort is not a failure either: the turn ends `cancelled`, with no `compaction`
event. The `theorem.compaction` trace event records `outcome`, the message
counts, `dropped_media`, `failure_stop` / `failure_error` / `failure_reason` / `failure_empty` /
`failure_unreadable`, the same for the provider's own summary as
`provider_failure_stop` / `provider_failure_error` / `provider_failure_reason` /
`provider_failure_empty` / `provider_failure_not_asked`, the reason of a `providerWarning` as
`provider_state_rebuilt`, and the `summary`; `gen_ai.conversation.compacted` is set only on
`compacted`.

### After-turn signal

```ts
for await (const event of runTurn(req, hostOptions)) {
  if (event.type === "done" && event.compaction?.needed) {
    const { history, tokens, unknownMedia, meter, promptTokens, promptTokensEstimated } =
      event.compaction;
    const result = await compactHistory(
      {
        ...compactedTurn(req), // the system text, tools and options of the turn
        profile: req.profile,
        history,
        following, // this turn's user message and its reply
        tokens,
        providerState: event.providerState,
      },
      hostOptions,
    );
    if (result) persist(result.history, result.providerState ?? event.providerState);
  }
}
```

`compactHistory` runs the compactor on the history `done.compaction` carried,
with the same split, reading, outcomes, and trace event as `before`, in a trace
of its own (`RunControls` join it to the turn's). `history` is the history the turn was
given. `following` holds the messages after it: they are never summarized, and they end
`result.history` as they are.

Spread `compactedTurn(req)` into the request. It returns a `CompactedTurn`: the fields of the
turn's request that made its prompt and its tools, and those that its trace is filed under. A
provider that writes the summary itself then reads the same system text and tools as the turn, and
the thinking of the kept turns stays valid. If a hook such as `onStage` changed what a turn sent,
the compaction does not repeat that change.

Pass the turn's `providerState`, and save `result.providerState` with `result.history`. `model` defaults to the profile's default model, which must have
`compaction`. It returns `CompactionResult` (`outcome`, `toCompact`,
`history`, `summary` / `failure`, `droppedMedia`, the compactor's `tokens`),
or `undefined` when the split leaves nothing to compact. The compactor resolves its registered binding.

No signal is attached when the turn has no history. `timing: 'before'` emits no
`compaction` event when the split leaves nothing to compact.

### Compaction exports

| Export | Role |
| --- | --- |
| `CompactionSpec` / `CompactionMeter` / `CompactionWriter` / `CompactionTriggerContext` | Config types |
| `CompactionSignal` | `done.compaction` payload |
| `compactedTurn` / `CompactedTurn` | What a compaction takes from its turn's request |
| `compactHistory` / `CompactHistoryRequest` / `CompactionResult` / `CompactionOutcome` / `CompactionFailure` | Run the compactor after the turn |
| `CompactionSplit` / `CompactionTokens` | Split + resolved counts |
| `compactionMeter` / `resolveHistoryTokens` / `resolveCompactionTokens` | Meter resolution |
| `loadTokenEstimator` / `TOKEN_TEXT_ENCODING` / `TokenEstimator` / `TokenCount` | Shared token estimator (text heuristic; media is not counted) |
| `sumTokens` | Total of several calls' `TurnTokens` (see Token usage) |
| `compactionNeeded` / `shouldCompact` | Threshold / custom trigger |
| `splitForCompaction` | `{ toCompact, toRetain }` |

Register-time validation: `maxTokens`, `compactAt`, `previousExchanges`, `profile`, and `timing`
are set, `maxTokens > 0`, `compactAt ∈ (0,1)`,
`previousExchanges ≥ 0`, an integer when `≥ 1` and `< compactAt` when fractional, meter ∈ `{history,input}`,
compaction profile registered first and a text profile that takes text.

## Prompt cache

A protocol that caches prompts takes its cache settings in its own `options`; the provider
contract at `docs/contracts/providers.md` lists them. `TurnTokens.cached` / `cacheWrite`
report the provider's cache reads and writes when it reports them.

## Stop and resume

`TurnStopKind` values are the `TURN_STOP_KINDS` array in `src/kernel/vocabulary.ts`.
Providers map native finish reasons into `TurnStop` on terminal `done` events.
Its shape is `turnStop` in `src/kernel/turn-events.ts`; `src/kernel/stop.ts`
re-exports the type and owns only the resume policy below.

| `kind` | Meaning |
| --- | --- |
| `completed` | Normal completion |
| `length` | Output / budget cut off |
| `tool` | The model called tools and the turn hands them to the host; `done.tools` is the turn's tool snapshot |
| `gate` | A `pre_tool` gate (confirm / permission / auth) stopped a call before it ran; `done.tools` is the snapshot. Host resumes via `invokeTool` (live: `executeTool` with a `decision`) |
| `filtered` | Output blocked: the provider's content filter, or a Theorem guardrail (`native: 'egress'` for a reply a detector or the egress policy stopped, withheld, or replaced by policy copy; `'canary'`, `'prompt_echo'`, or `'provider_tool_leak'` for a leak in an event that is not reply text). Only the provider's filter is worded as a stop: Theorem's own stop already shows its error or refusal |
| `provider_error` | Upstream failure: a finish reason that says so, or any `error` the provider sent during the call (it outranks the call's own `done`) |
| `cancelled` | User / host abort |
| `stream_incomplete` | Stream ended without terminal reason |
| `step_limit` | The last model call `maxSteps` allows asked for tools: they ran, and the turn has no answer. `turnBehaviour.atStepLimit: 'answer'` (`StepLimitMode`) sends that call without tools instead |
| `answer_missing` | The model finished without calling the answer tool, and no repair was left. The turn's `bad_response` error comes first. The turn's trace marks it as failed, but it is not a failed model call, so the turn does not send the call again |
| `interrupted` | Live barge-in |
| `generation_complete` | Live utterance boundary |

Each protocol maps its own end reason to a `TurnStop`. `turnStopFromClientStreamEnd` maps a
host SSE drop.

### Resume policy

`allowContinue` / `autoContinue` accept only `ContinueStopKind`
(`CONTINUE_STOP_KINDS`: `length` | `stream_incomplete` | `provider_error` | `answer_missing`).
`tool` uses host `invokeTool` + `resume`. `cancelled` / `completed` / `filtered` /
live boundaries are not continueFrom-eligible — `defineProfile` rejects them.

```ts
turnBehaviour: {
  resumption: {
    allowContinue: ['length', 'stream_incomplete', 'provider_error', 'answer_missing'],
    autoContinue: ['length', 'stream_incomplete'],
    partialReply: 'retract',
  },
  // text only — omit on image/speech
  allowSteering: true,
}
```

A text turn sends a failed model call again itself. The call must have stopped as
`provider_error` or `stream_incomplete`, and the profile must set `autoContinue` and list
that stop in it. The turn first emits a `resend` event. What the call wrote is then
taken back or kept, as `partialReply` says: under `'retract'` the call is sent as it
was and the event's `reply` is `'retracted'`, taking back what it showed; under `'continue'` its words, and the
sources they cite, stay, and the call is sent with them as an assistant message and
the `resume.partial_reply` label as a user message after it, and the event's `reply` is `'continued'`. A call that showed a
structured reply or its draft, or a file, is taken back whole in either mode. A failure the
same call would meet again is not sent again: only the kinds `busy`, `unavailable`,
`bad_response`, `network`, `timeout`, and `rate_limit` are. A profile
that omits `autoContinue` sends nothing again: the default list advises the host only. The turn waits
`AUTO_CONTINUE_DELAY_MS`, then sends the same step again. Its step count and the
record of what it has read are unchanged, and its history gains only the kept words
and note under `'continue'`, so tool results gathered in earlier steps are kept. One turn sends at most `maxContinues` calls again, or one
when the profile sets none. The failed call's `error` event is not emitted; the
turn's trace records `theorem.step.resume` with the step, the count, the stop and
the provider's reason. When no re-send is left, the turn ends with that `error`
and stop as before.

A call the provider refuses (`unsupported`) while it carries files is the one refusal
sent again, on a profile whose `autoContinue` lists `provider_error`. A single file the
provider cannot read refuses every call that replays it. When the protocol names the
type it refused (the `error` event's `refusedMedia`), the call goes without every file
of that type, in this turn and in the conversation, and keeps every other file. A
named `image/*`, `audio/*` or `video/*` is every file of that kind. The
call is sent again once for each type named, so a provider that names one type per
refusal costs one more call per type. A type named again, because a later tool returned
another such file, is dropped again. The turn's checkpoint keeps the named types
(`refusedMedia`), so the next turn on the same provider and model leaves the files of
those types in the history out before its first call. A new file of such a type is sent,
so the provider reads or refuses it. When the protocol names no type, the call goes
without this turn's files, or without the conversation's when this turn has none, once
a turn. A note stands for each file, in the file's place in a tool's result and after the
rest of a user's message: the labels `turn.media_refused_image`,
`turn.media_refused_video`, and `turn.media_refused_file`, or `turn.media_refused_tool`
for a file a tool returned. If the call is accepted, the turn goes on, and
`done.mediaRefused` names the files
(`dropped: [{ mimeType, from: 'input' | 'history' | 'tool' }]`) with each of the
provider's reasons in `said`, one per line, for the builder only: `forClient` strips
it. If it fails again, a file of a named type stays out, since the provider said it
could not read it, and `done` still names it. A file dropped with no type named goes
back, and `done` names nothing. The turn then ends with the failure as before. The
turn's trace records `theorem.step.media_refused`. These re-sends do not count against
`maxContinues`.

A reply cut at `length` is not sent again by the turn unless `autoContinue` names
`length` ([Structured output](#structured-output) describes that repair); otherwise the host continues it with `continueFrom`. A structured reply that does
not parse is the exception: validation repairs it ([Structured output](#structured-output)). A `continueFrom` turn is a
new turn, so it starts with no record of what the stopped turn read.

An agent tool's called profile follows the same rule under its own
`turnBehaviour.resumption`. When its turn still fails, the tool's failure message
carries the turn's public error text after the `tool.agent_failed` line.

| Constant / helper | Value / role |
| --- | --- |
| `CONTINUE_STOP_KINDS` | length, stream_incomplete, provider_error, answer_missing |
| `DEFAULT_ALLOW_CONTINUE` | = `CONTINUE_STOP_KINDS` |
| `DEFAULT_AUTO_CONTINUE` | length, stream_incomplete |
| `AUTO_CONTINUE_DELAY_MS` | `1500` — the pause before a text turn sends a failed model call again, and the suggested pause before a host's auto-continue |
| `isContinueStopKind` | Narrow to continue-eligible kinds |
| `isResumeableStop` | Profile `allowContinue` (`[]` allows none) or, when omitted, the default; always false outside ContinueStopKind |
| `resendsFailedCalls` | Whether a profile of this type and resumption sends a failed model call again itself: a text profile whose `autoContinue` names `provider_error` or `stream_incomplete`. Such a profile must set `partialReply` |
| `shouldAutoContinue` | One silent resume when the profile's `autoContinue` lists the stop, whatever `allowContinue` offers; never outside ContinueStopKind |
| `isUserCancelledStop` | `kind === 'cancelled'` |
| `profileTurnResumption` | Read `turnBehaviour.resumption` |
| `profileAllowsSteering` | Text + `allowSteering !== false` (interface inject projection) |
| `profileAllowsInject` | Stage inject gate: text + live when `allowSteering !== false`; never image / speech / host ([`stages.md`](stages.md)) |

### Native state and portable history

Save the provider checkpoint beside portable history. Pass both on the next turn or session request.
`providerCheckpointSchema` identifies the protocol, provider, model, key slot, connection, and the protocol's continuation options (`compatibilityKey`), and state version.
The kernel records the covered history prefix with its length and hash.
The hash reads the history that the kernel sent and the history that a host keeps as the same. It ignores the `<user_data>` tags and `<turn_context>` blocks around a user's text, the order of text and files in a user message, and the space around a reply.

On a mismatch, the kernel emits `provider_warning` (`provider_state_rebuilt`, with a reason) and rebuilds from portable history.
The reasons are `provider_changed`, `model_changed`, `version_changed`, `connection_changed`, `key_changed`, `history_changed`, and `prompt_changed`.
On `prompt_changed` the checkpoint still fits, so keep it. The system text or the tools changed, and the model's earlier thinking is valid only behind the old ones. The conversation went back without that thinking. This warning comes at the end of the turn, before `done`.
`providerContinuation.history: 'provider'` resumes from the checkpoint alone; the covered-history check becomes "the request carries no history".
`providerContinuation.history: 'stateless'` keeps no conversation: a turn or session request that carries history or a checkpoint is refused with a `request` error, and completion carries no `providerState` (live sessions emit no `provider_checkpoint`). Compatible checkpoints with malformed native data fail validation.
Successful completion carries `providerState`. Live `provider_checkpoint` events also carry the covered portable history.

The live kernel preserves text spacing and final transcriptions that pass the outbound gate.
`SessionRequest.opens` (`SessionOpens`) says how the session opens. `new` sends `live.greeting`, also with history or a checkpoint. `continuing` sends `live.resumed.prompt` when `awayMs` is at least its `afterMs`, as a resume does. A session with initial `input` sends neither. `runSession` refuses any other value with a `request` error, an empty string too.
When `opens` is not set, a session with no history and no checkpoint is new. So a rebuilt session with portable history does not repeat the initial greeting.
Native checkpoints do not authorize tool execution or replace tool outcomes.

### Lines of a live call

Use `lines` on `RunSessionOptions` when the model must cite what was said on a call by id, as a text turn cites a stored message. The host gives each line its id and stores it. The session decides where each line ends.

A **line** (`LiveLine`) is one of two things:

- A user line: everything the user said or typed before the model acted on it. The model acts when it speaks, writes, or calls a tool. A turn that ends with no reply also closes the user line.
- A model line: everything the model said in one turn, across its tool calls. The turn ends with `completed` or `interrupted`.

A model line also carries `events` (`LiveLineEvent[]`): what the model said and did in that turn, in the order it was spoken.
Its words are `text` events, one for each run of words between work; joined, they are the line's `text` before trimming.
Its work is each `thought`, `tool` and `citation` event (`LiveLineWork`) the host received from `events()`: a tool call, then each later phase of it.

The words come from the output transcript, which can arrive a second or more after the audio. So `events()` can give the host a tool call before the words the model said before it. The kept line puts each piece of work where it was spoken:

1. The session counts the audio the provider sent for the line before each piece of work. It counts before the outbound gate, which can hold audio past the work after it.
2. With no audio after the work in the line, the work goes after every word of the line. With no audio before it, it stays where the host received it: nothing was said yet.
3. Else it goes after the larger of two points. The first is the words received before the work, or before the provider's audio went on after it. The second is the line's words, in the share of its audio that came before the work.
4. The work then moves to the end of the sentence that point falls in, so it never splits a sentence. A sentence ends at `.`, `!`, `?` or `…`, and any closing quote or bracket, before a space, the end, or a capital letter (a transcript can join two sentences with no space).

Work keeps its own order. A line with no audio, such as a typed reply, keeps the order the host received. `events()` itself is not reordered.
A phase that comes after the line is closed (the user spoke over the model, or the call ended before the tool settled) joins the line that holds the call, through `amend`. It never goes on a later line, and it is not dropped.
Fold them with `foldTurnEvents` to get the line's blocks, words and steps in place.
A turn in which the model worked and said nothing is a model line with empty `text`. A turn with neither words nor work keeps no line.

Every line carries `end` (`LiveLineEnd`), how it ended:

- `cut_off`: the session ended while the line's words were still coming. For a model line: words arrived, and since them the model had neither called a tool nor finished generating (`generation_complete`). Words that arrive after a call but were spoken before it (no sound of the line came after the call) do not count: their line ends in the call. For a user line: the provider was still hearing its last words (interim). The line holds the words as far as they got: for a user line, its final words, then its last interim words. A `done` drops the interim words, as the captions do.
- `interrupted`: a model line with words whose turn ended `interrupted`: the user spoke over it, and the page stopped playing it. It holds the words as far as the transcript got, with its work placed as above. A session that ends mid-line keeps `cut_off`. A model line with no words, and a user line, are never `interrupted`.
- `finished`: any other line. A model line whose words ended in a tool call or a finished generation is finished, even when the session ends before its turn does, as when the model hangs up.

A cut-off or interrupted line is still a line the user saw. Store it under its id as you store any other, and keep its `end`, so a reader can tell half a sentence from a whole one.

`LiveLines` has four functions:

| Function | What the session does with it |
| --- | --- |
| `reserve()` | Gets the id for a line still to come, ahead of the line. The first user id is reserved before setup, and a failure there fails the open. The first model id is reserved at the open, and each next one as a model line closes. Resolve at once from ids held ahead: a `line` event waits for its id. |
| `note({ id, role })` | Gets the text that tells the model a line's id. The host owns the words. |
| `keep(line)` | Hands over a finished line. A failure ends the session with that error. |
| `amend(line)` | Hands over a kept model line again, with a later phase of a call it holds: the same `id`, all of its events so far, the later ones last. A failure ends the session with that error, and fails the call that carried the phase. |

The session sends a user line's note once `reserve` gives its id. Input never waits for the id, so a `reserve` that is slow puts the note after the first input of its line. A `reserve` that resolves at once puts the note before the line. The model's events still wait: a line is kept under its id, and the next event waits for `keep`. So a `reserve` that never resolves holds the model's next event, not the person's input, and the trace names it `lines.reserve`:

```
open:            reserve -> note in the opening seed
user line ends:  keep -> then the model's event (a tool call) reaches the host
                 reserve -> note for the next user line, once reserve resolves
turn ends:       keep the user line, if it got no reply
                 keep the model line (its id was reserved ahead) -> note the model line
                 reserve the next model line's id
a call it holds settles later:
                 amend the model line, each phase as it comes
session ends:    keep each open line, with its end; no note follows
                 a call still running amends its line when it settles
                 answerToolCall still takes a call's answer: it amends the line, the model reads nothing
provider cancel: a run may still answer the call: its phases join the line, the model reads nothing
```

- The session waits for `keep` before it delivers the model's next event. So a tool call reaches the host only after the line before it is kept. Resolve `keep` once the line is the host's (queued durably), not once it is stored far away.
- The host gets a line's amends in order, each after the line's `keep`. The session waits for them before the model's next line or tool call reaches the host, and before the call that carried the phase answers its runner. Store each amend as the line's whole state; it is not a delta.
- After the session closes, `answerToolCall` still takes the answer for a call a kept line holds. Its phases amend that line and the model reads nothing. A gate keeps the call open for the run that answers it, with no `gateTtlMs`. Wait on the result's `amended`: it settles once the host has the amend, and rejects when the amend fails. Nothing else reports that failure, since `close()` has already settled. Without `lines`, a closed session takes no answer.
- A call the provider cancels, which another process may still run, stays the line's. `answerToolCall` takes its answer as it takes one after the close: the phases join the line that holds the call and the model reads nothing, so the line shows what the run did. A call no run answers stays `cancel` on its line. Without `lines`, a cancelled call takes no answer.
- An id that gets no words stays with the next user line. A model id whose turn keeps no line stays with the next model line.
- Each line's id reaches the host in `events()` too, as a `line` event (`{ type: 'line', line: { id, role } }`) right before the line's first event: a user line's first transcription, or a model line's first words or work. Until the next `line` of that role, the user's transcriptions, and the model's words and work that no closed line holds, are that line's. A page draws a line as it is said under the id the host keeps it by. A later phase of a call joins the line that holds the call, which already had its `line`. Without `lines`, no `line` event is sent.
- Each note goes to the model as background context: it opens no turn and draws no reply.
- History holds one entry per line. A user line's note is a `system` entry before it. A model line's note is a `system` entry after it.
- `close()` rejects when a line open at the end cannot be kept. The failure is reported once, to `close()` or to `events()`.
- Text a stage injects is not a user line. It keeps its own history entry and gets no id.

Without `lines`, lines get no ids and no notes. History still holds one entry per user line.

### Waking a live call

Use `wake()` and `SessionRequest.lateResults` when something must reach the model during a call while no one speaks, for example a reminder that the call has two minutes left. Your app stores what waits. The session reads it at a turn's moments and makes the model answer it.

**What the model reads.** It reads two things, at the moments a text turn reads them:

- What your `onStage` handler injects at `pre_turn`, `post_tool` and `before_end`. A named inject (`injectId`) that lands is in that stage's `injected` list. The session reads injects at the `injected` guardrail boundary, as a turn does. When that check blocks one, none of the stage's injects is sent, none is in `injected`, and the call goes on. An inject message has the role `user` or `system` and plain text. A `user` message goes to the model inside the `<user_data>` fence, as the person's words. A `system` message goes as your own words, outside the fence, and history keeps it as a system message. An inject with any other role, or with parts, is refused whole (`inject_invalid_messages`).
- What `SessionRequest.lateResults` gives: the background calls that settled after their turn. The source is the same `LateResultsSource` a text turn takes. The session asks it as a turn opens (`pre_turn`, after the stage), after each call settles and the model is sent its answer (`post_tool`; an answer that waits for the reply to end is sent then), and once the model has answered (`before_end`, after the stage). The moment's `step` is the call's turn count, the step its stages get. Each landing is a `late_results` event, and a result lands once in the call: one its history holds is not sent again. With `allowSteering: false`, the session asks only at `pre_turn`. A source that throws is a `hook_failed` event, and the call goes on.

**Nothing the session asks the host holds the person's input.** Audio, video and text go to the model at once. The session runs `onStage` at `pre_turn`, `before_end` and `post_turn`, and reads `lateResults`, beside that input. There is no time limit: what a handler or the source gives lands when it settles, at the next moment the call allows:

| When it settles | Where it lands | The `stage` it reports |
| --- | --- | --- |
| The turn is open and the model has not started to answer | That turn, at once | `pre_turn` |
| It was asked at `post_tool`, and that turn is still open | That turn, at once, as part of the reply | `post_tool` |
| The model is answering | The next call that settles in the turn, or else the next turn | `post_tool`, or `pre_turn` |
| No turn is open | It opens the next turn | `pre_turn` |

An answer that waited is sent as its reply ends the turn. So what the session asks the source after that answer lands in the next turn.

Nothing is dropped. An inject that lands is in the `injected` list of a `stage` event for the stage where it landed, which can differ from the stage that asked. A named inject (`injectId`) lands once per turn that is heard whole: when two stages answer with the same id, the second is not sent. When the turn it landed in ends interrupted or cancelled, a stage may land it again. The reply's `done` does not wait for `before_end`, so what `before_end` gives always lands in the next turn. A `wake()` reads `lateResults` before it takes its place among the inputs, so before its `pre_turn` stage.

A `pre_turn` abort can settle after the model has started to speak. While its turn is open, the abort ends the turn: a cancelled `done`, then `post_turn`. A `post_tool` abort ends its turn in the same way. The provider has no way to stop a reply, so the session stops passing the reply on until the provider ends it:

- A reply already under way is cut off. Its later words, audio and thoughts do not reach the host, and its end ends no turn.
- When the model has not started to answer, its next reply is the one cut off. That reply answers the input the abort stopped, which already went to the model.
- A call the model makes in a cut-off reply does not reach the host. The model reads that the call was stopped (`session.tool_aborted`).
- The model's own context keeps what it said in a cut-off reply, though the person did not hear it. History does not keep it.

A `pre_turn` abort that settles after its turn ended, and any `before_end` abort, can stop nothing. The session reports a `stage` event with the stage warning `abort_too_late`, and the call goes on.

Both go to the model as realtime text, so the model answers them. At the call's opening, the profile's `greeting` follows what lands at the first `pre_turn`, so the greeting answers it. The greeting waits for no read. It goes once that opening has landed, once the reads that were ready at the open have landed, or just before the person's first input, whichever comes first. A result that settles after the greeting lands as the table says.

**Waking.** `wake()` returns a `LiveWakeOutcome`:

| `outcome` | When | What happens |
| --- | --- | --- |
| `folded` | The model is answering (it spoke, wrote or called since the last turn ended), or one of its calls is open | Nothing new starts. What waits is asked at `stage`: `post_tool` while a call is open, else `before_end`. It lands as the table above says |
| `started` | Neither, and something landed at the turn's opening | A turn opens: `pre_turn` and the late results run, and the model answers what landed |
| `nothing_landed` | Neither, and nothing landed at the turn's opening | The model is sent nothing and says nothing |

`started` and `nothing_landed` carry `wake`, an id. Each `stage` event of the turn a wake started carries the same `wake`, up to its `post_turn`. A wake into a turn the person opened (their audio keeps it open through silence) runs that turn's `pre_turn` again, under the wake.

`wake()` gives the model no words of its own. A wake on a closed session is a `request` error.

**Marking an item told.** Mark it told once the model has spoken it: after the `post_turn` of the turn it landed in, when that turn's `done` is not `interrupted`. An item a blocked inject held is not in `injected`, so it stays waiting.

### Continue turn

```ts
for await (const event of runTurn({
  profile: "my.agent",
  input: {
    history: [...priorHistory, { role: "assistant", content: bufferedAssistantText }],
  },
  continueFrom: { stop: previousDone.stop },
}, hostOptions)) { /* … */ }
```

`GenerationStopError` / `isGenerationStopError` optional throw path for hosts
that prefer exceptions over stream `done.stop`.

## Validation

Beyond compaction rules (above), `registerProfile` / `defineProfile` assert:

- Each `tools.allow` id is a registered **custom** tool (builtins rejected here).
- Each `models.*.builtInTools` id is a registered **builtin**.
- Each key in `models` is a host-named model id with a full `ModelBinding`.
- Profiles with attachments or voice set `maxFiles`, `maxBytes`, `maxTurnBytes`;
  those and every `limitsByMime` value are positive integers.
- `inputs.maxTextChars`, when set, is a positive integer, and `inputs.text` is not `false`.
- Credential slots resolve from model overrides, then the provider registration's defaults.
  The kernel reads the credential from the vault when an operation runs.
- Each `efforts` level is one of `THINKING_LEVELS`. Which of those a model
  takes is not Theorem's to say: the Gemini protocols send the level as given,
  and the API's refusal comes back as a typed upstream error.
- An option-mapped `outputs.structured` names an option on `identity.options` or `inputs.options`, and its
  `map` keys are that option's choice **values**. At turn time `resolveTurn` rejects an option
  the profile does not declare, or a value outside its choices (`request`).
- Model bindings require a protocol, a registered provider ID, and an upstream model ID.
  The provider must serve the protocol, and the protocol parses the binding's `options`.
- The protocol must have an endpoint for the profile type, or registration fails (`unsupported`).
- Credential-slot overrides are names; the provider registration supplies defaults.
- Protocols cannot manufacture guardrail, approval, stage, or client-tool execution events.
  The kernel refuses any event type outside `ProtocolEvent` (`provider.event_type`).
- Pending tool calls require a valid successful terminal. Turn streams must also reach EOF
  without another event after that terminal.


Runtime structured validation checks the reply against its JSON Schema: each
required field is present, then every present value fits the schema (its type,
enum and keys, read with zod's `fromJSONSchema`; an absent value is reported only
as missing). It then runs `outputs.validation.fields`, keyed by dotted paths.
Failures can trigger repair turns via `input.repair`; with no retry left, the
`structured` event carries them in `failed`.

**Item rules.** `outputs.validation.items` holds a check for the items of one
list, keyed by the list's dotted path (`claims`). `registerProfile` refuses a
path no structured schema reaches as a list with an `items` schema. A refused
item never fails the reply. Theorem decides when the checks run and what a
refusal does; the host's check decides which items are refused, and why.

A check reads the item and the turn (`ItemCheckTurn`):

| Field | What it holds |
| --- | --- |
| `toolResults` | Every tool call the turn completed (`{ tool, output }`, in order, across attempts), so a host can hold an item to what its tools returned, such as a quote to the page that was read |
| `reply` | The whole structured reply the item is in, as it is being checked |
| `refused` | The items of `reply` refused so far, by any rule, as `{ path, index }` (`ItemPlace`) |
| `options` | The value of each option the turn set |

The checks run again, each with the items refused so far, until a run refuses
no new item (`collectItemFailures`). A refused item is not checked again. So
one item can be refused because of another, such as a sentence that cites a
refused claim, whatever order the rules are listed in. A check can run more
than once on one item.

| `onFail` | What happens to a refused item |
| --- | --- |
| `drop` | It is removed |
| `fix` | The model rewrites the refused items alone, once and while `maxRetries` has an attempt left; an item refused again is removed |

The rewrite is one attempt: it reads only the refused items and each check's
error. Each is one line that starts with the item's list and its place among
the refused items of that list (`claims[0]: …`). The check's error is the host's
own wording of what to fix, one line for each item; the labels word the rest. It keeps the turn's tools,
this turn's history, and the reply's schema: the answer tool and the response
format do not change, so the provider's prompt cache of them still applies. The
labels' `repair.items_guidance` asks for only the refused items of each list that
held one, and `repair.items_instructions` ends the request in place of
`repair.prompt_instructions`.

**The fix request.** The request for refused items is the runtime's message,
not the person's. Unlike other repair requests, it is not fenced in
`<user_data>`: in that fence a model read it as data and answered in text. A
`<user_data>` or `<turn_context>` tag inside it is removed (`stripUserFences`).
On a turn that answers by tool (`answersByTool`), the request ends with the label
`repair.answer_tool`, which names `final_answer`. A host's own
`repair.items_guidance` cannot remove that line. The refused items are lines
under `repair.section_previous_output`, not a quoted block of JSON: a model
copied such a block back as text in place of calling the tool. Only a text
profile has `outputs.structured`, so the request never quotes the conversation.

**How the rewrite is read.** The kernel reads one rewrite, and every item it
takes is checked again. It never asks a second time.

1. **Where the answer is.** The rewrite is the answer tool's input, or the
   response format's JSON. If a turn that answers by tool ends without calling the
   tool, its text is read instead (`rewriteOf`). The kernel tries the whole text,
   then the last fenced block that parses, then the text from the first `{` to the
   last `}`. The first that parses as a JSON object is the rewrite. The reply with
   the rewrite in it then meets the schema and field checks, as with the tool's
   answer.
2. **Which lists.** Only the lists that held a refused item are read. Other
   fields are ignored.
3. **Which items.** A list whose rule has a `key` is read by key (see
   **Reading by key** below). For any other list, the returned list's length
   tells the two shapes apart:

| The returned list | How it is read |
| --- | --- |
| As long as the original | The whole list: the item at each refused index is its rewrite. Kept items stay as they were, whatever the model wrote in their places |
| At least as many items as were refused, none of them equal to a kept item, and shorter than the original when it had kept items | The rewrites by position; any more follow the last refused place |
| Anything else, no list, or no answer that parses | No rewrite, so the refused items are removed as unreadable |

A whole list whose item at a refused index equals a kept item is a reorder, not a
fix, so it is not read. The refused items split into as many pieces as the list
is long also read as a whole list: only the piece at each refused index is taken,
and the other pieces are lost without a `removed` entry. With kept items, the
length alone cannot tell this split from a whole list.

Why this rule: the fix is the last attempt when `maxRetries` is 1, so a second
request could not be sent. Before, a model that wrote a correct fix as text, or
rewrote the whole list and reworded kept items, lost the fix, and the refused
items were removed.

Key order does not count when items are compared. Among the refused items the
model's order is trusted. A model may split one refused item in two, so more
rewrites than refused items are read. Fewer are not: a dropped item and two
merged ones look alike. A list longer than the original, with kept items, is read
as a whole list that added to them, so a split that long is not read.
Field validators run first; a reply they send back is rewritten whole.

**Reading by key.** A list rule can name each item with `key`, a host function
that returns a string or a number, such as `(item) => item.id`. A rewrite of
that list is then read item by item, by key, and its length and order do not
count (`keyedList`):

| An item of the rewrite | What happens |
| --- | --- |
| Has the key of a refused item | It takes the place of that item, wherever it sits in the rewrite |
| Has the key of a kept item | It is ignored, and the kept item stays as it was |
| Has a key the list does not hold | It is added at the end of the list |
| Has no key, or the key of an item before it in the rewrite | It is ignored |

A refused item that no item of the rewrite names is removed as unreadable, with
the cause `rewrite_unreadable`. There is no fallback to the item at its place.
A key that two items of the list share names neither of them, so a refused item
with a shared key is removed as unreadable too. A fixed item must keep its key:
with another key, it is a new item, and the refused item is removed.
Every item that is taken or added is checked again, as for a list read by its
shape. A `key` that throws is reported as `hook_failed`, and the item it was
given has no key. A key that returns another type also gives no key.

Why: a model asked for the refused items may write the whole list again in its
own order. At the same length, a list read by its shape then takes the item at
each refused place, which can be a kept item, and the fix is lost.

**Settling.** When items are removed, the checks run again on what is left,
and the items they refuse are removed too, until they refuse none
(`settleItems`). No rewrite is asked for. This holds whether the items were
dropped, refused again after their rewrite, or left without a readable
rewrite. Each run removes at least one item, so it ends. The kept reply is one
that the checks pass whole: a sentence whose cited claim was removed does not
stay. Each removed item carries the error of the check that removed it.

An item removed for want of a readable rewrite keeps the check's first error as
its `reason`, and carries `cause: { kind: 'rewrite_unreadable', message }`. The
`message` is the label `repair.rewrite_unreadable`.

Removed items leave on the `structured` event as `removed: [{ path, reason, item, cause? }]`,
and an agent tool returns them as `removed` beside `structured`, so the calling
model reads what was taken out and why. When item rules change a reply, the
held text of that attempt becomes the kept reply's JSON; text already streamed
is not sent again.

## Headless interface

Framework-neutral helpers for profile-driven runtime UIs, published at
`@theoremjs/agents/interface`. `@theoremjs/react` renders them.

`ProfileInterface` is `Profile` as JSON, what a host sends the browser:
resolved `inputs` (with `acceptAttr`), tool ids (`ProfileToolsView`: `allow`, and `page` for the
tools the page answers; a tool's definition, including its endpoint, and headers, stays on the host), and
`models`, `outputs`, `guardrails`, and `observability` without host functions
(`ModelBindingView` drops a compaction `trigger`; `ProfileOutputsView` drops
`validation`). Projection flows through kernel `projectProfileObject` /
`projectProfile`, then through `profileInterfaceSchema`, its one schema: a
field the schema does not name never leaves the host, and the browser's
transport checks `describe` against the same schema (`bad_response` when it
fails). `z.toJSONSchema` can write this schema as JSON Schema, which
`scripts/gen-swift-wire.ts` reads to make the Swift type. A field that one
profile type never has is `z.never().optional()`, because `z.undefined()` has
no JSON Schema.

| Concern | Entrypoints |
| --- | --- |
| Spec | `interfaceFromProfile(profile, tools)` (projects against that tool registry), `clientProfileInterface(profile, tools)` (the same without `identity.system`, for a browser), `interfaceFromProjected` (an already projected profile) |
| Inputs | `inputsFromSpec`, `attachmentAcceptAttr`, `validateProfileInputs`, `pickMediaRecorderMime` |
| Draft | `sanitizeUserDraft`, `prepareUserTurn` (see [Typed message parts](#typed-message-parts)) |
| Transcript | `buildUserTurnBlocks`, `foldTurnEvents`, `foldConversationTurn`, `streamThoughtsEnabled`, `applyToolEvent(call, event)` (the call with one of its events applied, as the transcript folds it: a call that ends after its turn settles its saved block through it), `argumentsSoFar(call)` (a call's arguments as far as the model has written them: the whole fields and the string still being written, to preview it live), `stopText(stop, blocks, labels)` (why a turn ended short, in its `stop.<kind>` label; nothing when it ended whole, when a Theorem guardrail stopped it, or when an error block says why), `WORDED_STOP_KINDS` |
| History | `appendUserDraftToHistory`, `appendToolExchangeToHistory` (replays `readBack`; a step's words and settled calls go back as one assistant message, then each result), `toolReadBack`, `userDraftToSteerInject`, `userMessageRefused(guardrail)` (whether a guardrail stopped the turn for the person's own message: its text, a file or its voice), … |
| Composer intents | `createComposerPendingMessage`, `orderComposerPendingMessages`, `consumeNextComposerSteer` / `Queue`, `convertSteersToFrontQueued`, `resolveComposerPrimary`, `resolveComposerMenuActions` |

`foldTurnEvents` maps kernel `media` events (base64) to `media` blocks. It adds a `media` block
for each media part of a completed tool call, where the call stands in the reply, with
`fromTool: true`. Bytes keep `data` and `sent`. A reference keeps `uri` and `type` and is always
`sent`; its block also keeps the part's `description`. An address inside a tool's output never becomes a block. `historyFromTranscriptBlocks`
ignores media blocks: the tool's own block holds what the model read of its media (`modelRead`).
It leaves out a user message when a `guardrail` block after it, before any block of the reply,
passes `userMessageRefused`.

A block of a message the person sent carries `messageId`: the same on its words and on each of its
files. `buildUserTurnBlocks` and `foldTurnEvents` set it. With it, a refused message of files alone
does not take the message before it out of the history. A file block without `messageId` belongs to
the message before it.

Every block can carry `host`, a JSON object of the host's own values, such as the id of the
record that holds the block. No fold reads it, and `historyFromTranscriptBlocks` ignores it. A
block that `foldTurnEvents` makes from a named inject carries that inject's `host`.

The `observability` view is the resolved policy without functions: `record`,
`sampleRate`, `include`, `scrub`, `resource`, `retainForDays`, `rotateAfterMiB`,
`writeTo` as absent, `false`, a registered id, or `'custom'` for an inline sink, and
`hasOnWriteError`.

A gated call's `auth` (`ToolGateAuth`: `slot`, `authType`, `service`) is the
one shape the kernel's gate answer and the interface's gated-tool context share.

### Typed message parts

A person's message can name the host's own objects. `UserTurnDraft.parts`,
`TurnInput.parts` and the `user-text` block's `parts` hold the message in the
order it was written: `{ type: 'text', text }` and `{ type: 'ref', kind, id }`.
Source: `src/kernel/user-parts.ts`.

- `kind` and `id` are the host's strings. Theorem lists and checks neither, and
  no guardrail reads them except as the text `refText` writes. They come from the
  client, so the host checks that the person may use what they name.
- A ref exists only because a composer or a host made one. Nothing reads text to
  find refs.
- `parts` is kept only when it names a ref (`messageParts`).
- `text` is then a copy written from the parts by one function, `textOfParts`,
  with the host's `refText` (default: the ref's id). `sanitizeUserDraft` redacts
  each text part, writes `text`, and redacts that. Text sent beside the parts is
  not read.
- The model reads `text`. It is never sent `parts`, and history keeps the text
  only. The saved transcript block keeps `parts`.
- A steer carries them to the turn as `StageInject.userParts`, which the stage
  event's `injected` entry and the transcript block keep. `injected` guardrails
  redact their text.

### Composer pending intents

Headless contract for stash / queue / steer (Seance-aligned). Kernel owns stages +
`onStage` inject + `AbortSignal`; the interface owns pending list ops and the action matrix;
`@theoremjs/react` owns UI.

| Intent | Lifetime |
| --- | --- |
| `stash` | Never auto-sent; user promotes |
| `queue` | New user turn after the **agent run fully ends** (not on tool pause resolve) |
| `steer` | Inject at next inject-capable stage via host `onStage` (same run — `docs/contracts/stages.md`) |
| `send_now` | Immediate abort + send (not a pending kind) |

Primary matrix: idle+payload → Send; streaming+empty → Stop; streaming/gated+payload → Queue.
Enter matches primary. Menu offers Queue / Steer / Send now / Stash as applicable.
The run names each steer it took in on a `stage` event's `injected`, by the steer's id and with the messages it added (after the `injected` guardrails). The client drops those from pending; the transcript shows the steer's user messages where the reply took them in, and the history keeps them there, after what the reply said and did before. The steers still undelivered convert to the front of the queue when the run ends.
Tool **gate** does not drain the queue and does not offer Steer (not an inject stage).
Send now while gated walks away from every waiting gate in the message's own
request (`abandon` on the turn request, `walkAway` in `@theoremjs/react`): the
host settles each call cancelled, and the model reads those answers before the
message. Awaiting completions (`ask_user_question`) are not composer
`gated` — the turn may already be idle; use `awaitingFromEvents`.

```ts
import { interfaceFromProfile, foldTurnEvents, streamThoughtsEnabled } from '../src/interface/mod.ts';

const iface = interfaceFromProfile(profile);
const blocks = foldTurnEvents(events, { showThoughts: streamThoughtsEnabled(iface.outputs) });
```

React or other UI layers map `ProfileInterface` and `TranscriptBlock` to
components; this module does not ship UI.

## Exported API

Live barrel: `src/kernel/mod.ts`. Type surface: `export type *` from
`types.ts` (all public kernel types).

| Group | Symbols |
| --- | --- |
| Compaction | `compactedTurn`, `compactHistory`, `CompactionSplit`, `CompactionTokens`, `compactionMeter`, `compactionNeeded`, `resolveCompactionTokens`, `resolveHistoryTokens`, `shouldCompact`, `splitForCompaction` |
| Token estimate | `loadTokenEstimator`, `TOKEN_TEXT_ENCODING`, `TokenCount`, `TokenEstimator`, `sumTokens` |
| Runner | `registerProvider`, `getProvider`, `listProviders`, `ProviderHostOptions`, `providerCheckpointSchema`, `runTurn`, `runSession`, `runDecision`, `runEmbedding`, `validateDecisionRequest`, `RunSessionOptions`, `SignInGatePolicy`, `LiveLines`, `LiveLine`, `LiveLineEnd`, `LiveLineEvent`, `LiveLineWork`, `LiveLineRole`, `RunDecisionOptions`, `RunEmbeddingOptions`, `DecisionError`, `prepareLiveInboundText`, `liveIngressEnabled`, `liveIngressEnabledFromSpec`, `liveIngressChannelDefault`, `hasAnyLiveIngress`, `assertLiveIngress`, `assertLiveIngressConfigured`, `LiveIngressChannel` |
| Providers | `defineProvider`, `registerProvider`, `createProviderRegistry`, `getProvider`, `listProviders`, `listProtocols`, `Provider`, `ProviderDefinition`, `RegisteredProvider`, `Registration`, `ProviderRegistry`, `ProviderTransport`, `Serve`, `PriceTable`, `ModelPrice`, `Rates`, `costFromPrices` |
| Provider sign-in | `Authorize`, `Signer`, `bearer`, `header`, `query`, `KeyCredential`, `ApiKeyCredential`, `BearerCredential`, `RuntimeAbilities`, `endpointUrlSchema` |
| Protocols | `defineProtocol`, `extendProtocol`, `callProtocol`, `checkKey`, `KeyCheck`, `carriesTo`, `modelOptions`, `plainWebSocket`, `Protocol`, `ProtocolDefinition`, `ProtocolExtension`, `ExtensionBodyAt`, `ExtensionReader`, `Continuation` |
| Model bindings | `ModelBinding`, `DecisionModelBinding`, `ModelProfileType`, `ProviderGenerationConfig`, `ProviderBuiltin`, `checkBinding`, `keySlotsOf`, `modelBindingSchema`, `decisionModelBindingSchema`, `commonModelSettingsSchema`, `DecisionModelSettings`, `ModelSettings` |
| Provider data | `JsonValue`, `JsonObject`, `jsonValueSchema`, `jsonObjectSchema`, `EstimatedCost` |
| Provider vault | `KeySlot`, `keySlotSchema`, `KeyVault`, `CredentialContext`, `CredentialResolver`, `OpenWebSocket` |
| Protocol operations | `ProtocolOperations`, `ProtocolContext`, `ProtocolRequest`, `ProtocolCall`, `ProtocolSession`, `ProtocolSocket`, `SendInit`, `Outgoing`, `DecisionCall`, `EmbeddingCall`, `EmbeddingMediaKind`, `EmbeddingModelLimits`, `LiveToolResult`, `UpstreamFailure`, `CallSetup` |
| Provider output | `ProtocolEvent`, `ProtocolContentEvent`, `ProviderCheckpoint`, `ProviderStateRebuilt`, `ProviderWarning`, `ProviderEvidence`, `ProviderContinuationPolicy`, `providerCheckpointSchema`, `providerWarningSchema`, `providerContinuationSchema` |
| Provider limits | `ProviderHostOptions`, `ProviderLimits`, `providerLimitsSchema` |
| Catalog | `clampThinkingLevel`, `clampThinkingLevelForApiId`, `mediaChannelForMime`, `MediaInputChannel`, `mediaKindForMime`, `getTool`, `mimeAllowed`, `mimeEssence`, `modelEntryByApiId`, `registerTools`, `requireModelBinding`, `resetTools` |
| Schema | `PROFILE_FIELDS`, `PROFILE_GRAPH`, `PROFILE_TYPES`, `PROFILE_ID_MAX_CHARS`, `PROFILE_HANDLE_MAX_CHARS`, `EXTRA_FIELDS`, `REQUEST_FIELDS`, `API_EXPORTS`, `ApiExportMeta`, `fieldMeta`, `catalogPathFor`, `DYNAMIC_FIELD_PARENTS`, `spineFacetsForProfileType`, `profileGraphFacet`, `ProfileGraphFacet`, `ProfileGraphFacetId`, `ProfileGraphEditor`, `ProfileGraphRole`, `THINKING_LEVELS`, `KEY_SLOT_NAME`, `isKeySlotName`, `MEDIA_INPUT_KINDS`, `MEDIA_INPUT_KIND_VALUES`, `MEDIA_WILDCARDS`, `ATTACHMENT_ACCEPT_MIMES`, `IMAGE_ATTACHMENT_ACCEPT_MIMES`, `VOICE_ACCEPT_MIMES`, `SUMMARY_MODES`, `STREAM_MODES`, `SPEECH_AUDIO_FORMATS`, `COMPACTION_METERS`, `COMPACTION_OUTCOMES`, `COMPACTION_TIMINGS`, `COMPACTION_WRITERS`, `TURN_STOP_KINDS`, `CONTINUE_STOP_KINDS`, `PARTIAL_REPLY_MODES`, `PartialReplyMode`, `TURN_STAGES`, `TURN_INJECT_STAGES`, `TOOL_GATE_KINDS`, `AWAITING_USER_INPUT_KINDS`, `AWAITING_USER_INPUT_STATUS`, `TOOL_LOAD_TIERS`, `TOOL_ACCESS`, `TOOL_PERMISSION`, `TOOL_TYPES`, `AUTH_UNAUTHENTICATED_POLICIES`, `HTTP_METHODS`, `STUDIO_AUTH_TYPES`, `TOOL_AUTH_TYPES`, `AuthUnauthenticatedPolicy`, `CustomToolType`, `HttpMethod`, `StudioAuthType`, `ToolAccess`, `ToolAuthType`, `ToolPermission`, `ToolType`, `ToolGateKind`, `TurnStage`, `TurnInjectStage`, `AwaitingUserInputKind`, `BLOCKED_REPLY_ON_BLOCK`, `BlockedReplyOnBlock`, `ProfileType`, `ThinkingLevel`, `MediaInputKind`, `SummaryMode`, `StreamMode`, `SpeechAudioFormat`, `DEFAULT_RESUMED_AFTER_MS`, `CONTEXT_SENDERS`, `ContextSender`, `LIVE_ACTIVITY_HANDLINGS`, `LiveActivityHandling`, `LIVE_START_SENSITIVITIES`, `LiveStartSensitivity`, `LIVE_END_SENSITIVITIES`, `LiveEndSensitivity`, `CompactionMeter`, `CompactionTiming`, `CompactionWriter`, `CompactionOutcome`, `STEP_LIMIT_MODES`, `StepLimitMode`, `ITEM_FAIL_ACTIONS`, `TOOL_RESUME_CAUSES`, `ToolResumeCause`, `STAGE_APPLY_WARNING_CODES`, `ToolLoadTier`, `FieldMeta`, `FieldProblem`, `profileFieldProblems`, `toolFieldProblems` |
| Utilities | `base64ToBytes`, `bytesToBase64`, `isRecord`, `sameShape` (whether two values read the same, down to a depth), `Equals` (compile-time type equality, for exact-shape checks) |
| Scope | `KernelScope`, `createKernelScope`, `defaultKernelScope`, `KernelRegistry`, `createKernelRegistry` |
| Profile editing | `unsetValue` (what leaving a field out stands for), `outOfScopeFields`, `profileTypesForField`, `systemPromptProblem`, `activityLabelProblem`, `CONTINUE_INSTRUCTION_TYPES`, `jsonSchemaFromZod`, `declaredInputSchema` (a tool's input as the tool declared it), `agentToolInputFor`, `agentToolOutput`, `ToolAuthConfig`, `ToolAuthFor`, `toolAuthForCall`, `ToolAccessByInput`, `toolAccessForCall` (one call's access), `toolAccessCeiling` (a tool's strongest access), `decidedAccessForCall` (the access a decision on a call goes by), `ToolLabels`, `failedActivity` (a call's failed label, from its tool's labels and its input) |
| Profiles | `ProfileDefinition`, `ProfileDefinitionBase`, `TextProfileDefinition`, `ImageProfileDefinition`, `SpeechProfileDefinition`, `TranscriptionProfileDefinition`, `LiveProfileDefinition`, `HostProfileDefinition`, `DecisionProfileDefinition`, `EmbeddingProfileDefinition`, `ProfileRegistry`, `createProfileRegistry`, `clearProfiles`, `defineProfile`, `getProfile`, `hasProfile`, `listProfiles`, `registerProfile`, `registerProfiles`, `projectProfile`, `projectProfileObject`, `requireModelProfile`, `resolveTurn`, `resolveTurnSystemPrompt`, `systemLinesProblem`, `systemReading` and `SystemReadingLine` (what each line says and which text is private, however its parts are cut), `optionsProblem`, `optionValues` |
| Tools | `ClientRenderable`, `ClientRenderableContent`, `ANSWER_TOOL`, `ToolRegistry`, `assertToolSettings`, `createToolRegistry`, `registerTool`, `registerTools`, `invokeTool`, `invokeToolStep`, `runTool`, `runToolStep`, `RunToolStepRequest`, `SettledToolCall`, `ToolCallResult`, `ToolStepCallResult`, `GATE_DECISIONS`, `GateDecision`, `answerGatedCall`, `GateAnswerRequest`, `HeldGatedCall`, `AnsweredGate`, `ToolGateAuth`, `gateExpired`, `resolveGateTtlMs`, `sessionPermissionsAfterApproval`, `registerHarnessTools`, `getTool`, `hasTool`, `requireTool`, `listTools`, `resetTools`, `formatToolResult`, `formatToolFailureForModel`, `TOOL_FAILURE_CODES`, `ToolFailureCode`, `projectForModel`, `toolOutputPartSchema`, `leanToolResultData`, `isMediaRefPart`, `prepareTurnToolSnapshot`, `buildHttpToolTarget`, `executeHttpTool`, `executeMcpTool`, `parseMcpRpcResponse`, `isUnsupportedMcpProtocolError`, `MCP_PROTOCOL_VERSIONS`, `mcpRequestMeta`, `McpProtocolVersion`, `resolveToolAuth`, `credentialPlacement`, `withCredentialQuery`, `CredentialQuery`, `sealedCredentialHost`, `SealedSlot`, `SealedCredentialHostOptions`, `probeTool`, `ProbeToolOptions`, `ToolProbe`, `ToolProbeAnswer`, `ToolProbeTarget`, `ToolContext`, `ToolCallCost`, `ToolCallUsage`, `GateReference`, `gateReferenceSchema`, `executeRegisteredTool`, `McpRpcResponse`, `ModelToolResult`, `ToolMediaEntry`, `ToolStreamEvent`, `ToolStepEvent`, `ToolStepDef`, `PageAnswer`, `PageFailure`, `pageFailureSchema`, `CredentialRefusedError`, `ToolFailed`, `StatedToolFailure` |
| Ask the user | `askUserQuestionTool`, `askCardInputSchema`, `showAskCard`, `askUserQuestionOutputSchema`, `askCardSchema`, `askResponseSchema`, `askResponseIssues`, `askUploadTakes`, `askResponseText`, `askAnswerText`, `askAnswered`, `askTakesSomethingElse`, `askNumberStart`, `ASK_QUESTION_KINDS`, `ASK_SOMETHING_ELSE_KINDS`, `ASK_ISSUE_CODES`, `ASK_MAX_QUESTIONS`, `ASK_SCALE_STOPS`, `AskUserQuestionConfig`, `AskUserQuestionToolDef`, `AskUserQuestionOutput`, `AskUserQuestionOutputSchema`, `AskCardInputSchema`, `AskCardShown`, `AskUnknownRef`, `AskOptionResolver`, `AskResolvedOption`, `AskResolvedField`, `AskResolvedReadBack`, `AskCardInput`, `AskCard`, `AskAllows`, `AskAsked`, `AskQuestion`, `AskQuestionInput`, `AskQuestionOf`, `AskQuestionBase`, `AskQuestionKind`, `AskSomethingElseKind`, `AskOption`, `AskOptionInput`, `AskWrittenOption`, `AskRefOption`, `AskOptionImage`, `AskResponse`, `AskAnswer`, `AskAnswerOf`, `AskAnswered`, `AskAnsweredQuestion`, `AskAgentDecides`, `AskSomethingElse`, `AskAnswerValues`, `AskConstraints`, `AskDates`, `AskSentFile`, `AskUpload`, `AskIssue`, `AskIssueCode` — see [Ask the user](#ask-the-user-ask_user_question) |
| Tool execution | `ToolBackground`, `ToolLive`, `LiveToolBehavior`, `LiveToolScheduling`, `LIVE_TOOL_BEHAVIORS`, `LIVE_TOOL_SCHEDULINGS`, `ToolBackgroundCall`, `ToolBackgroundHandle`, `ToolBackgroundService`, `ToolBackgroundSettled`, `ToolSteerReceipt`, `ToolSteerRefusal`, `ToolOperationReply`, `toolOperationReplySchema`, `BackgroundToolEvent`, `ToolExecutionCoordinator`, `createMemoryToolExecution`, `MemoryToolExecutionOptions`, `authorizeToolReplay`, `BeginToolOperationResult`, `ToolOperationClaim`, `ToolOperationIdentity`, `ToolOperationOutcome`, `ToolOperationUncertainty`, `toolOperationOutcomeSchema`, `SavedToolInvocation`, `savedToolInvocationSchema`, `toolInvocationHash`, `TerminalToolEvent`, `PageToolDispatch`, `PageToolExecution` |
| Auth (stateless OAuth/PKCE) | `createOAuthPkceFlow`, `exchangeOAuthPkce`, `refreshOAuthToken`, `revokeOAuthToken`, `OAuthTokenError`, `callsOfOAuthError`, `RevokeOAuthTokenOptions`, `OAuthRevocation`, `OAuthRevokeResult`, `OAuthCall`, `NoRenewal`, `RenewedCredential`, `FailedRenewal`, `RenewalMaker`, `discoverResourceMetadata`, `discoverAuthServerMetadata`, `validateIssuer`, `tokenAudienceCovers`, `generateCodeVerifier`, `computeCodeChallenge`, `sealStatePayload`, `unsealStatePayload`, `sealSecret`, `openSecret`, `SealSecretInput`, `OpenSecretInput`, `ToolCredentialSource`, `memoryCredentialSource`, `CredentialSource`, `SealedCredentialSource`, `SealedCredential`, `SealedRequest`, `isSealedSource`, `ProtectedResourceMetadata`, `AuthorizationServerMetadata`, `OAuthTokens`, `OAuth2Credential`, `ToolCredential`, `OAuthTransportOptions`, `OAuthEndpoints`, `CreatePkceFlowOptions`, `PkceFlowResult`, `ExchangePkceCodeOptions`, `ExchangePkceCodeResult`, `RefreshOAuthTokenOptions`, `SealedStatePayload`, `toBase64Url`, `fromBase64Url`, `credentialFromTypedSecret`, `credentialForSignInGate` |
| Structured | `SchemaRegistry`, `createSchemaRegistry`, `getStructured`, `registerStructured` |
| Stop / resume | `ProfileTurnBehaviourSpec`, `MediaTurnBehaviourSpec`, `ProfileTurnResumptionSpec`, `TurnContinueFrom`, `TurnStop`, `TurnStopKind`, `ContinueStopKind`, `CONTINUE_STOP_KINDS`, `AUTO_CONTINUE_DELAY_MS`, `DEFAULT_ALLOW_CONTINUE`, `DEFAULT_AUTO_CONTINUE`, `GenerationStopError`, `isContinueStopKind`, `isGenerationStopError`, `isResumeableStop`, `isUserCancelledStop`, `profileAllowsSteering`, `profileAllowsInject`, `profileTurnResumption`, `resendsFailedCalls`, `shouldAutoContinue`, `turnStopFromClientStreamEnd` |
| Stages (target foundation) | `TURN_STAGES`, `TURN_INJECT_STAGES`, `STAGE_AFFORDANCES`, `STAGE_AFFORDANCE_MATRIX`, `TOOL_GATE_KINDS`, `AWAITING_USER_INPUT_KINDS`, `AWAITING_USER_INPUT_STATUS`, `applyStageResult`, `awaitingUserInputSchema`, `toolGateSchema`, `isTurnStage`, `isTurnInjectStage`, `isToolGateKind`, `isAwaitingUserInput`, `stageAllowsAffordance`, `stageEventFields`, `stageHandlersInOrder`, `profileAllowsInject`, `StageAffordance`, `StageContext`, `StageResult`, `StageInject`, `StageFailureRewrite`, `StageMutate`, `StageMutateSubject`, `StageHandler`, `StageApplyInput`, `StageApplyOutput`, `StageApplyWarning`, `StageApplyWarningCode`, `StageEventExtra`, `PostToolReached`, `AwaitingUserInput`, `ToolGate` — see [`stages.md`](stages.md). Slices 1–3 landed on branch; publish when release cut matches docs. |
| Message parts | `UserPart`, `UserRef`, `RefText`, `refIdText`, `textOfParts`, `messageParts`, `userPartSchema` |
| Turn events | `TurnEvent`, `TurnEventOf`, `TurnEventType`, `CallDone`, `DoneFields`, `SessionEvent`, `SessionEventOf`, `TURN_EVENT_SCHEMAS` (each kind's schema, for a wire parser), `TURN_EVENT_PART_SCHEMAS` (the schemas of the event parts a transcript block holds), `turnEventSchema`, `ToolOutputPart`, `ToolOutputMediaPart`, `ToolOutputRefPart`, `turnHistoryMessageSchema`, `ToolListChange`, `turnToolSnapshotSchema`, `reasoningPartSchema`, `historyHash`, `turnDoneOf`, `keptReply`, `AttemptReason`, `ResendReply`, `InvalidField`, `z` (the zod these schemas are built with; compose them with it, since two copies of zod do not mix) |
| Interface (headless) | `interfaceFromProfile`, `clientProfileInterface`, `interfaceFromProjected`, `inputLimitsShape`, `profileInterfaceSchema`, `inputsFromSpec`, `attachmentAcceptAttr`, `validateProfileInputs`, `pickMediaRecorderMime`, `sanitizeUserDraft`, `prepareUserTurn`, `buildUserTurnBlocks`, `foldTurnEvents`, `foldConversationTurn`, `resetBlockIds`, `stopText`, `WORDED_STOP_KINDS`, `WordedStopKind`, `streamThoughtsEnabled`, `defaultInterfaceEffort`, `effortSelectEnabled`, `generationSelectEnabled`, `interfaceEffortOptions`, `interfaceModelOptions`, `MODEL_SELECT_MIN_MODELS`, `modelSelectEnabled`, `refuseInterfacePick`, `appendAssistantEventsToHistory`, `appendToolDenialToHistory`, `appendToolExchangeToHistory`, `appendUserDraftToHistory`, `historyFromTranscriptBlocks` (tells a person's messages apart by their message id, see [Headless interface](#headless-interface)), `toolReadBack`, `applyTurnEventsToSession`, `branchInterfaceTurnSession`, `emptyInterfaceTurnSession`, `gatedToolFromEvents`, `awaitingFromEvents`, `awaitingOf`, `askedIn`, `askedCalls`, `withClientRenderables`, `withoutClientRenderables`, `RenderableTools`, `ClientRenderableBlock`, `answersDraft`, `AnswersDraftResult`, `promotedToolIdsFromEvents`, `toolSnapshotAfterEvents`, `replyCarriedFromEvents`, `ReplyCarried`, `toolSnapshotFromEvents`, `gatedToolsFromEvents`, `toolCallsOf`, `applyToolEvent`, `argumentsSoFar`, `settlesToolCall`, `toolCallRanWith`, `withCallStep`, `profileShowsToolData`, `interfaceShowsToolData`, `eventWithoutToolData`, `blockWithoutToolData`, `appendPausedTurnToHistory`, `answerOpenToolCalls`, `assertOpenToolCalls`, `removeLandedSteers`, `saveComposerPendingMessage`, `takeSavedComposerPending`, `SettledToolCallEvent`, `ToolGateAuth`, `COMPOSER_PENDING_KINDS`, `cloneUserTurnDraft`, `composerPendingMoves`, `composerPendingPreview`, `consumeNextComposerQueue`, `consumeNextComposerSteer`, `convertSteersToFrontQueued`, `createComposerPendingMessage`, `moveComposerPendingWithinKind`, `orderComposerPendingMessages`, `promoteComposerPendingKind`, `removeComposerPendingMessage`, `resolveComposerMenuActions`, `resolveComposerPrimary`, `updateComposerPendingDraft`, `userDraftHasPayload`, `userDraftToSteerInject`, `userMessageRefused`, `hasRef`, `messageParts`, `refIdText`, `textOfParts`, `userPartSchema`, `UserPart`, `UserRef`, `RefText`, `AttachmentValidationCode`, `AttachmentValidationIssue`, `AttachmentValidationParams`, `AttachmentValidationResult`, `AwaitingToolContext`, `ComposerActionContext`, `ComposerInterfaceFields`, `ComposerMenuAction`, `ComposerPendingKind`, `ComposerPendingMessage`, `ComposerPrimaryAction`, `ComposerProfileInterface`, `ComposerRunPhase`, `CreateComposerPendingMessageArgs`, `FoldTurnEventsOptions`, `GatedToolContext`, `ImageProfileInterface`, `InterfaceEffortOption`, `InterfaceModelOption`, `LiveProfileInterface`, `ModelBindingView`, `PendingAttachment`, `PrepareUserTurnResult`, `ProfileGuardrailsView`, `ProfileObservabilityView`, `ProfileInputsInterface`, `ProfileInterface`, `ProfileOutputsView`, `ProfileToolsView`, `SpeechProfileInterface`, `TranscriptionProfileInterface`, `TextProfileInterface`, `TranscriptBlock`, `TranscriptBlockKind`, `ToolBlock`, `ToolCall`, `ToolEndBlock`, `UserTurnDraft`, `UserTurnHistoryMedia`, `InterfaceTurnSession` |
| Attachments (kernel) | `attachmentIssues`, `attachmentIssueCopy`, `attachmentIssueText`, `attachmentsRefused`, `assertTurnAttachments`, `maxBytesForMime`, `requireMediaLimits`, `resolveMediaLimits`, `sanitizeCsvText`, `sanitizeTurnBlobs`, `AttachmentFacts`, `AttachmentRules` |

```theorem-evidence
{
  "sections": {
    "Export": {
      "supports": [
        { "kind": "source", "path": "src/kernel/mod.ts" },
        { "kind": "config", "path": "package.json" }
      ]
    },
    "Ownership": {
      "supports": [
        { "kind": "source", "path": "src/kernel/mod.ts" },
        { "kind": "graph", "path": "docs/_map.mjs" }
      ]
    },
    "Facts and policy": {
      "supports": [
        { "kind": "source", "path": "src/guardrails/labels.ts" },
        { "kind": "source", "path": "src/kernel/stop.ts" },
        { "kind": "contract_test", "path": "tests/kernel/two-hosts-boundary.test.ts" },
        { "kind": "contract_test", "path": "tests/kernel/zero-permission-import.test.ts" }
      ]
    },
    "Profiles": {
      "supports": [
        { "kind": "source", "path": "src/kernel/registry/profiles.ts" },
        { "kind": "source", "path": "src/kernel/types.ts" },
        { "kind": "source", "path": "src/kernel/schema.ts" },
        { "kind": "source", "path": "src/kernel/vocabulary.ts" },
        { "kind": "contract_test", "path": "tests/kernel/profiles.test.ts" },
        { "kind": "contract_test", "path": "tests/kernel/schema.test.ts" }
      ]
    },
    "Decision profile": {
      "supports": [
        { "kind": "source", "path": "src/kernel/engine/decision.ts" },
        { "kind": "source", "path": "src/kernel/types.ts" },
        { "kind": "contract_test", "path": "tests/kernel/decision.test.ts" },
        { "kind": "contract_test", "path": "tests/kernel/profiles.test.ts" }
      ]
    },
    "Turn lifecycle": {
      "supports": [
        { "kind": "source", "path": "src/kernel/engine/runner/mod.ts" },
        { "kind": "source", "path": "src/kernel/engine/runner/steps.ts" },
        { "kind": "source", "path": "src/kernel/engine/runner/stages.ts" },
        { "kind": "source", "path": "src/kernel/engine/runner/state.ts" },
        { "kind": "source", "path": "src/kernel/engine/runner/stream.ts" },
        { "kind": "source", "path": "src/kernel/engine/runner/gates.ts" },
        { "kind": "source", "path": "src/kernel/registry/resolve.ts" },
        { "kind": "contract_test", "path": "tests/kernel/theorem.test.ts" },
        { "kind": "contract_test", "path": "tests/kernel/turn-stages.test.ts" },
        { "kind": "contract_test", "path": "tests/kernel/abort.test.ts" }
      ]
    },
    "Stream events": {
      "supports": [
        { "kind": "source", "path": "src/kernel/types.ts" },
        { "kind": "contract_test", "path": "tests/kernel/theorem.test.ts" }
      ]
    },
    "Kernel scope": {
      "supports": [
        { "kind": "source", "path": "src/kernel/scope.ts" },
        { "kind": "source", "path": "src/kernel/default-scope.ts" },
        { "kind": "source", "path": "src/kernel/registry/kernel-registry.ts" },
        { "kind": "contract_test", "path": "tests/kernel/scope.test.ts" }
      ]
    },
    "Registered tools": {
      "supports": [
        { "kind": "source", "path": "src/kernel/tools/mod.ts" },
        { "kind": "source", "path": "src/kernel/tools/execute.ts" },
        { "kind": "source", "path": "src/kernel/tools/resolve.ts" },
        { "kind": "source", "path": "src/kernel/engine/runner/steps.ts" },
        { "kind": "source", "path": "src/kernel/schema.ts" },
        { "kind": "source", "path": "src/kernel/vocabulary.ts" },
        { "kind": "source", "path": "src/guardrails/network.ts" },
        { "kind": "contract_test", "path": "tests/kernel/tools.test.ts" },
        { "kind": "contract_test", "path": "tests/kernel/theorem.test.ts" },
        { "kind": "contract_test", "path": "tests/guardrails/network.test.ts" }
      ]
    },
    "Outputs and guardrails": {
      "supports": [
        { "kind": "source", "path": "src/kernel/engine/runner/gates.ts" },
        { "kind": "contract_test", "path": "tests/kernel/theorem.test.ts" }
      ]
    },
    "Compaction": {
      "supports": [
        { "kind": "source", "path": "src/kernel/engine/compaction.ts" },
        { "kind": "source", "path": "src/kernel/engine/token-estimate.ts" },
        { "kind": "contract_test", "path": "tests/kernel/token-estimate.test.ts" },
        { "kind": "contract_test", "path": "tests/kernel/compaction.test.ts" }
      ]
    },
    "Stop and resume": {
      "supports": [
        { "kind": "source", "path": "src/kernel/stop.ts" },
        { "kind": "contract_test", "path": "tests/kernel/turnStop.test.ts" }
      ]
    },
    "Validation": {
      "supports": [
        { "kind": "source", "path": "src/kernel/registry/profiles.ts" },
        { "kind": "source", "path": "src/kernel/engine/runner/schema-validation.ts" },
        { "kind": "contract_test", "path": "tests/kernel/profiles.test.ts" }
      ]
    },
    "Headless interface": {
      "supports": [
        { "kind": "source", "path": "src/interface/mod.ts" },
        { "kind": "source", "path": "src/interface/from-profile.ts" },
        { "kind": "source", "path": "src/interface/inputs.ts" },
        { "kind": "source", "path": "src/interface/blocks.ts" },
        { "kind": "source", "path": "src/interface/pending.ts" },
        { "kind": "source", "path": "src/interface/composer-actions.ts" },
        { "kind": "contract_test", "path": "tests/interface/headless.test.ts" },
        { "kind": "contract_test", "path": "tests/interface/composer-pending.test.ts" },
        { "kind": "contract_test", "path": "tests/web/gate-resume.test.ts" }
      ]
    },
    "Exported API": {
      "supports": [
        { "kind": "source", "path": "src/kernel/mod.ts" },
        { "kind": "source", "path": "src/interface/mod.ts" },
        { "kind": "source", "path": "src/kernel/auth/mod.ts" },
        { "kind": "source", "path": "src/guardrails/network.ts" },
        { "kind": "contract_test", "path": "tests/kernel/theorem.test.ts" },
        { "kind": "contract_test", "path": "tests/kernel/auth.test.ts" },
        { "kind": "contract_test", "path": "tests/guardrails/network.test.ts" },
        { "kind": "contract_test", "path": "tests/interface/headless.test.ts" }
      ]
    }
  }
}
```
