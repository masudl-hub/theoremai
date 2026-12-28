# Providers (`@theoremjs/agents/providers`)

Use this contract when you add a protocol or a provider, or change the boundary between a protocol and the kernel.
A protocol is the code for one API shape. A provider is data: an address, the protocols that it serves, and a sign-in.
A model binding names a protocol, a registered provider, and a model. The kernel applies the profile, validates model events, and executes client tools.

## Export

Use the providers entrypoint for protocols, first-party providers, provider definitions, and vault contracts.

| Field | Value |
| --- | --- |
| Import | `@theoremjs/agents/providers` / `jsr:@theoremjs/agents/providers` |
| Module | `src/providers/mod.ts` |
| Root | `mod.ts` also exports these names, the default-scope registry functions, and the binding schemas |

## Ownership

Keep the wire in the protocol. Keep the address and the sign-in in the provider. Keep execution authority in the kernel.

| Source | Responsibility |
| --- | --- |
| `src/kernel/protocols/protocol.ts` | `defineProtocol`, `extendProtocol`, protocol events, and operations |
| `src/kernel/protocols/provider.ts` | `defineProvider`, sign-in helpers, and the provider registry |
| `src/kernel/protocols/binding.ts` | Model binding schemas and `checkBinding` |
| `src/kernel/protocols/runtime.ts` | Sending, signing, transient retries, and key fallback for each call |
| `src/kernel/provider-runtime.ts` | Event validation, terminal checks, and checkpoints |
| `src/kernel/provider-live.ts` | Normalized live operations for the session runner |
| `src/providers/open-ai/protocol.ts` | The `openAi` protocol |
| `src/providers/anthropic/` | The `anthropicMessages` protocol, its price table, and `anthropicProvider` |
| `src/providers/openrouter/` | The `openRouterOpenAi`, `openRouterImages`, `openRouterTranscriptions`, and `openRouterDecisions` protocols, and `openRouterProvider` |
| `src/providers/openrouter/openai/reasoning-state.ts` | Native reasoning details for replay |
| `src/providers/gemini/` | The `geminiInteractions` and `geminiLive` protocols, and `geminiProvider` |
| `src/providers/google/interactions/` | Gemini Interactions request and event translation |
| `src/providers/google/live/` | Gemini Live frame and event translation |
| `src/providers/system-one/protocol.ts` | The `systemOne` decision protocol |
| `src/providers/typesafe/provider.ts` | `typesafeProvider` |
| `src/providers/local/provider.ts` | `localProvider` |
| `src/providers/shared/` | Server-sent events (SSE), retries, tool arguments, tool drafts, and tracing utilities |

## Package boundary

Register providers and protocols on the host. Store only model-binding data in profiles.
Loading profile JSON does not import a protocol or resolve credentials.

| Action | Owner |
| --- | --- |
| Write requests and read replies | Protocol |
| Address, headers, and sign-in | Provider |
| Describe each option of a binding, for the studio and docs | Protocol |
| Describe each connection field, for the studio and docs | Provider |
| Send, sign, retry, and move to the fallback key | Kernel |
| Validate bindings and model events | Kernel |
| Apply guardrails, approvals, and execution limits | Kernel |
| Execute client tools | Kernel |
| Execute hosted provider tools | Upstream provider |
| Supply credentials and trace storage | Host |

Defining or registering a provider does not open HTTP or WebSocket transport.
First-party providers do not read environment variables for credentials or endpoints.
The host supplies a vault. It can also supply fetch, waits, and a WebSocket opener.
A protocol never holds a key, a key slot, or a base URL.
A protocol that extends another has its own id, as `openRouterOpenAi` extends `openAi`. A binding names the protocol its provider serves.
A protocol's wire helpers ship beside it, so a protocol of your own can reuse them: `turnStopFromOpenAiFinishReason`, `turnStopFromInteractionStatus`, `wireInteractionPart`, and `CACHE_MODES`, `CACHE_TTLS` and `CacheSpec`, which `anthropicMessages` and OpenRouter's chat share.
`anthropicProvider` and `anthropicMessages` follow the same split: the provider holds the address, the `x-api-key` header and the price table, and the protocol holds the requests and replies.

## Registered providers

Register providers before profiles. Use the registered provider's model helper to check options and produce ordinary binding data.

| Provider | Serves |
| --- | --- |
| `anthropicProvider` (`anthropic`) | `anthropicMessages` (text) |
| `openRouterProvider` (`openrouter`) | `openRouterOpenAi` (text, speech), `openRouterImages` (image), `openRouterTranscriptions` (transcription), `openRouterDecisions` (decision) |
| `geminiProvider` (`gemini`) | `geminiInteractions` (text, image, speech), `geminiLive` (live) |
| Planned local embedding adapter | Embeddings through a host-supplied local runtime |
| `localProvider` (`local`) | `openAi` (text, speech), `ollamaEmbeddings` (embedding) |
| `typesafeProvider` (`typesafe`) | `systemOne` (decision) |
| A provider from `defineProvider` | The protocols that its `serves` function returns |

Every provider types a failed answer by its HTTP status (`kindOfHttpStatus`), unless its protocol's `error` reads a stated kind.

```ts
import { createKernelScope, defineProfile, openRouterProvider } from '@theoremjs/agents';

const scope = createKernelScope();
const router = scope.providers.register(openRouterProvider, {
  id: 'company-router',
  connection: { baseUrl: 'https://openrouter.ai/api/v1' },
  keySlot: 'company',
});
scope.profiles.register(defineProfile({
  id: 'analyst',
  type: 'text',
  identity: { handle: 'Analyst' },
  tools: { allow: [] },
  inputs: { text: true },
  models: { default: router.model('openRouterOpenAi', 'model-id', {
    maxOutputTokens: 4096,
    options: { cache: { mode: 'automatic' } },
  }) },
}));
```

`defineProvider` checks the ID, name, description, and `serves`, and freezes the definition.
A provider ID uses lowercase letters, digits, and `-`, and starts with a letter. A binding names its provider by this ID.
Its `connection` and `key` are zod schemas. As in a protocol's `options`, a connection field's `.meta()` has a `description` and an `unset`, such as the default address. The studio shows both.
`authorize` signs each request: `bearer()`, `header(name)`, or `query(name)`.
Each `Serve` names a protocol and a base URL. It can add headers, a different sign-in, or a `url` function.
`prices` fill in cost when a reply carries none.

Registration takes an optional `id`, `connection`, `keySlot`, and `fallbackKeySlot`. It parses the connection and calls `serves` once.
It refuses an ID that is already registered, a connection that does not parse, and a fallback slot equal to the primary slot.
It also refuses a slot on a provider without a key, and a protocol ID that a different protocol already holds.
The registered provider's `.model()` and `.decisionModel()` helpers check options against the protocol's schema.
Profile registration checks each binding again with `checkBinding`.

`ProviderRegistry` supplies `register`, `replace`, `get`, `require`, `list`, and `protocols`.
`register` refuses an existing ID. `replace` registers in place of the provider with the same ID.
Each kernel scope has its own registry. Called agents and compactors resolve their own bindings.
Replacing a registration affects later runs.

The default scope supplies `registerProvider`, `getProvider`, `listProviders`, and `listProtocols`.
`runTurn`, `runSession`, `runDecision`, and `compactHistory` receive host options, including the vault.
They resolve the provider from each model binding. An unknown provider fails at profile registration, before model transport opens.

## Model bindings

Use a binding to select a protocol, a registered provider, and an upstream model or deployment.

| Field | Contract |
| --- | --- |
| `protocol` | Nonempty ID of a protocol that the provider serves |
| `provider` | Nonempty ID of the registered provider: the service that runs the model or routes requests to one |
| `apiId` | Nonempty model or deployment ID as the provider lists it, sent on every call |
| Shared settings | Output tokens, temperature, effort aliases, and selection, summaries, builtins, and compaction |
| `keySlot`, `fallbackKeySlot` | Optional overrides of the registration's credential slots |
| `options` | JSON object, parsed by the protocol's options schema; defaults to an empty object. The schema says what each option does, and what leaving it out does |
| `limits` | Optional points at which Theorem stops the model's calls (see [Operating budgets](#operating-budgets)). Each one left out is no limit |
| Decision timeout | Decision bindings add `timeoutMs` |

A call's cost comes from the reply, or from the registration's `prices` when the reply reports none.
`Rates` bills tokens written to a cache at `cacheWrite`, and those kept for an hour at `cacheWrite1h`. Without these rates, a written token is billed at `input`.
A call has no cost when a token's rate depends on its modality and the provider did not say which modality it is.

`compaction.writer: 'provider'` needs a protocol whose `summarizes(apiId)` accepts the model.

`modelBindingSchema` is strict. It checks shared data. The protocol's options schema checks `options`.
Cache, storage, and interaction persistence belong in protocol options. Server addresses belong in the registration's connection.
Registrations supply credential defaults. Profiles do not contain credential values or resolver functions.

`checkBinding` refuses a protocol that the provider does not serve, and a protocol with no endpoint for the profile type.
It also refuses options that do not parse, equal primary and fallback slots, and a slot on a provider without a key.
A live binding fails when its sign-in needs WebSocket headers and the runtime cannot send them.
A busy upstream model (503 or 529) fails a binding's call as `busy`. The kernel moves it to the fallback slot, and the profile's `autoContinue` decides whether it is sent again.

## Protocol contract

Use `extendProtocol` when an API nearly matches a protocol. Use `defineProtocol` when the API shape is new.
Reuse a protocol when the endpoint speaks it. An endpoint address alone does not establish compatibility.

| Member | Contract |
| --- | --- |
| `id` | Stable ID that bindings write; letters and digits, starting with a letter |
| `name`, `description` | Text for the studio and docs |
| `endpoints` | The path for each profile type. A type with no entry is not served |
| `operationNames` | The `gen_ai.operation.name` for each served profile type, e.g. `chat`. It must name each type in `endpoints` and no other. Use a GenAI semantic-conventions value where one applies |
| `options` | Zod schema for binding options. Each field's `.meta()` has a `description`, an `unset` (what leaving it out does), and, for an enum, `optionDescriptions` by value. The studio shows them on hover |
| `continuation` | Optional version, state schema, the options that change what saved state means, `afterAnswer`: the protocol goes on from a reply that ended in the answer tool's call, and `upTo`: the part of the state that still holds for the first messages of a history whose later messages changed |
| `summarizes` | Optional: whether a named model's API can write the summary for a compaction itself. A profile then can set the compaction's `writer` to `'provider'`, and the kernel sends that compaction to this protocol with `summarize` set. Absent: registration refuses that `writer` |
| `reasoning`, `custom` | Optional schemas for the reasoning data and custom content that it emits |
| `framing` | Optional reader of the reply framing. Absent: SSE for a stream, one JSON row otherwise |
| `error` | Optional typing of a failed answer. Absent: the kind follows the HTTP status (`kindOfHttpStatus`) |
| `embeddingLimits` | Optional: what a named embedding model takes, per input and per request |
| `refusedOptions` | Optional: the options a named model refuses, though the protocol takes them for others. Absent: none |
| `create` | Returns the operations for one call |

`extendProtocol(base, extension)` gives the extension its own ID. Its options are the base's plus its own. It refuses a repeated field.
Its `body` adds to each request. Its `read` sees each reply row before the base. Endpoints, operation names, framing, and error typing default to the base's.
`carriesTo` reports whether reasoning that one protocol wrote may go back to another protocol in its lineage.
`modelOptions(protocol, apiId, options)` parses a model's options by the protocol's schema, less any option that model refuses, and throws a `config` error naming what does not fit. A binding is checked with it when it is registered, and a protocol may call it in its own operations.

`ProtocolContext` supplies the profile type, model ID, parsed options, the provider's own tools the model may use (`builtInTools`), merged limits, and abort signal.
`send` posts to the endpoint of the profile type and yields reply rows. `connect` opens the WebSocket and sends the first frame.
`tapUpstream` records a row for tracing. The context never holds a key, a key slot, or a base URL.

Implement only the operations that the protocol provides.

| Operation | Input | Output |
| --- | --- | --- |
| `complete` | `ProtocolRequest` | Async stream of `ProtocolEvent` |
| `openSession` | `ProtocolRequest` | `ProtocolSession` |
| `decide` | `DecisionCall` | Validated native decision result |
| `embed` (planned) | `EmbeddingCall` | Ordered, validated embedding vectors |

The kernel rejects a missing required operation. Requests contain normalized history, content, tools, and generation settings.
The protocol converts these values to its upstream format.
An `openSession` request can also carry `context`: the fenced texts of `SessionRequest.context`. Send them after `history` and before any input, in the same upstream message where the API allows it, so that the model reads them before the first thing the user says. The session's later `sendContext` calls arrive through `ProtocolSession.sendContext`.
A live call that loads tools calls `openSession` again during the call, after it closes the first session with reason `tools-loaded`. That request declares the loaded tools, and its `history` can end on a tool call whose answer arrives next through `sendToolResult`. See [Loading tools on a live call](kernel.md#loading-tools-on-a-live-call).

### Embedding protocols

An embedding protocol is a provider wire contract for runEmbedding. It is
separate from a chat protocol even when both protocols use the same provider,
base URL, and credentials.

The protocol operation shape is:

```ts
{
  complete?(request: ProtocolRequest): AsyncIterable<ProtocolEvent>;
  openSession?(request: ProtocolRequest): Promise<ProtocolSession>;
  decide?(request: DecisionCall): Promise<DecisionResult>;
  embed?(request: EmbeddingCall): Promise<EmbeddingResult>;
}
```

`EmbeddingCall` contains the normalized ordered inputs, the request's `task`,
the selected upstream model id, provider options, and the abort signal. The protocol context supplies
the provider transport, signing, limits, and upstream tap. The embedding
operation does not use turn events or session checkpoints.

The kernel owns the public embedding profile and result contract. The protocol
owns:

- Provider request encoding.
- Media conversion and MIME rules beyond the profile declaration.
- Provider option validation.
- Provider batch selection.
- Response decoding.
- Provider error conversion.
- Provider usage and cost extraction.

The protocol does not require HTTP or text input. A local protocol can call a
host-supplied model runtime instead of using `send`.

Local execution remains a provider operation. The kernel does not load model
files, select an inference library, allocate device memory, or inspect a local
model's tensor contract. The host registers the runtime with the provider. The
model binding names the runtime model through `apiId` and provider options.

The local runtime boundary accepts normalized embedding inputs and returns the
same ordered vector result as a remote protocol. It can decode images, audio,
video, documents, or other MIME-typed media into native model input. The kernel
validates only the declared input parts, limits, and result vectors.

The provider registry must expose an embedding protocol separately from the
provider's chat protocol. A provider can serve both protocols through the same
registered connection:

```ts
return [
  { protocol: openRouterOpenAi, baseUrl, headers },
  { protocol: openRouterEmbeddings, baseUrl, headers },
]
```

The embedding protocol uses the `embedding` profile type as its endpoint
claim. A chat protocol must not claim that endpoint by adding embedding-only
options to its chat schema. Chat options describe messages, tools, generation,
and chat response decoding. Embedding options describe vector input and output.

The first provider protocols are implemented:

| Protocol | Upstream operation | Protocol-owned options |
| --- | --- | --- |
| Google embedding | `models/*:embedContent` and the synchronous batch operation | Task type, output dimensions, truncation, OCR, and audio extraction |
| OpenRouter embedding | `/api/v1/embeddings` | Encoding format and model-specific multimodal input |
| Ollama embedding | `/api/embed` | Truncation and output dimensions |

An option that is left out is not sent, so the provider's default applies:

| Option | Left out |
| --- | --- |
| `taskType` (Google) | Only the task that a request names |
| `outputDimensionality` (Google) | 3072 numbers |
| `encodingFormat` (OpenRouter) | `float` |
| `truncate` (Ollama) | On: a long input is cut to fit. Set to `false`, the call fails |
| `dimensions` (Ollama) | The length that the model returns |

The Google embedding protocol declares model-specific support for text, image, audio, video,
and document input. It also declares supported task types and dimensions.
The direct API currently lists `gemini-embedding-2`, its preview model, and
`gemini-embedding-001`. The first implementation targets
`gemini-embedding-2`; it must not invent a Gemma embedding model ID.
The kernel treats these declarations as provider facts, not product policy.

The Google protocol sends a request's `task` the way each model takes it.
`gemini-embedding-001` gets `RETRIEVAL_QUERY` or `RETRIEVAL_DOCUMENT` as its
`taskType`, in place of the binding's default. Gemini Embedding 2 takes
`taskType` and ignores it, so the protocol writes the task into an input that is all text,
with Google's formats `task: search result | query: …` and
`title: none | text: …`. An input with media is sent as it is, as Google
advises. A binding that sets `taskType` on Gemini Embedding 2 fails with a
`config` error, because Google would return vectors without the task. The OpenRouter and Ollama protocols send no task.

The OpenRouter embedding protocol declares text and image content support for the selected
embedding model. On 2026-10-16, the embedding model catalog listed
`liquid/lfm-2.5-embedding-350m:free`,
`nvidia/nemotron-3-embed-1b:free`, and
`nvidia/llama-nemotron-embed-vl-1b-v2:free`. The protocol sends a string as it
is and each input with parts as one `{ content }` item of text and
`image_url` blocks, as OpenRouter documents.

Each protocol declares its models' limits, from the provider's documentation
and checked live on 2026-10-19:

| Protocol | Media one input may hold | Inputs per request |
| --- | --- | --- |
| Google, Gemini Embedding 2 | PNG and JPEG, at most 6; one PDF; MP3 and WAV; MP4 and MOV | 100 |
| Google, `gemini-embedding-001` | None | 100 |
| OpenRouter | Images, no count | No cap |
| Ollama | None | No cap |

Google caps audio and video by length (180 and 120 seconds) and a PDF at 6
pages, not by count; the kernel does not measure these, so Google truncates or
refuses. OpenRouter sends images only. A text-only OpenRouter model refuses an
image itself, since the protocol cannot tell its models apart. The OpenRouter
VL model took 13 images in one input, and timed out at 30.

#### Embedding trace, guardrail, and evaluation contract

runEmbedding writes one root trace for one public call. Each provider
request is a child model-call span. The trace records the profile, selected
model, provider, input count, input modalities, vector dimensions, usage, cost,
and terminal error. It does not record vector values by default.

The trace must apply the profile's scrub policy to input text and media
metadata. An observability option may include outbound wire data only under
the same explicit policy used by other provider calls. Credentials never enter
the trace.

Embedding guardrails apply before provider transport:

- Input and MIME limits reject oversized or disallowed content.
- Sensitive-data and injection detectors inspect text when the profile enables them.
- Network policy controls media-reference resolution.
- Quota policy counts the embedding operation and its provider attempts.

The provider must not manufacture guardrail verdicts. The kernel records
guardrail decisions beside the embedding trace and returns the profile's
sanitized error wording.

Embedding evaluation needs separate fixtures from turn evaluation. A fixture
must compare vector shape and provider behavior, not generated text. The
initial checks are:

| Check | Required assertion |
| --- | --- |
| Shape | Each vector has finite values and the declared dimension |
| Order | Sentinel inputs return vectors in input order |
| Similarity | Related and unrelated fixture pairs preserve the expected ranking |
| Modality | Accepted media reaches the provider in the declared encoding |
| Options | Task type and output dimensions reach the provider exactly |
| Failure | Auth, rate limit, unsupported media, malformed output, and abort errors normalize correctly |
| Privacy | Trace output excludes vector values, credentials, and scrubbed input |

Real provider smoke tests are required for capability claims. Offline fixtures
prove serialization, normalization, and failure handling only.

## Event authority and termination

Report model output and tool requests through `ProtocolEvent`. Do not report kernel decisions as model output.

`ProtocolContentEvent` permits text, thoughts, tool drafts, structured output, media, citations, grounding, evidence, usage, session notifications, and errors.
Other protocol events carry tool calls, cancellations, response identity, reasoning, custom content, raw rows, or terminal `done` status.
The kernel rejects any other event type, and a `done` event with a `gate` stop.
Stages, guardrail verdicts, approvals, and client-tool results come only from the kernel.

Tool calls need nonempty IDs and names, with JSON-object arguments. A repeated settled call cannot authorize another execution.
The kernel gives each call a Theorem ID and keeps the upstream ID beside it. A tool result goes back to the wire under the upstream ID.

Send a `tool_draft` for each piece of a tool call's arguments as the model streams them, so the host can show the call while the model writes it.
A draft is a preview and never runs. The `tool` event with the same `callId` is the call.
Use `toolDraftEvents` from `src/providers/shared/tool-draft.ts` to send nothing until the call has an ID and a name, then each new piece once.
A buffered reply sends no drafts. The `anthropicMessages`, `geminiInteractions`, `geminiLive`, and `openAi` protocols send drafts. `openRouterOpenAi` extends `openAi`.
Always send them: the kernel decides whether the host sees them.
The kernel holds pending client calls until it validates model-step termination.

| Boundary | Condition for release |
| --- | --- |
| Turn | Successful terminal event, then stream exhaustion with no subsequent event |
| Live session | Successful model-step terminal; a generation notification alone is insufficient |

A missing terminal, malformed event, error, or interruption prevents pending calls from executing.
EOF alone is not successful completion. Cancellation does not silently replay a request.

`ProtocolSession` sends text, audio, video, context, and approved tool results. It also closes the session.
Its optional `closeInfo` reports the close code, diagnostic reason, and preceding close warning.
The live kernel applies its labels and tracing policy to these values.

## TypeSafe

Use `typesafeProvider` for TypeSafe's Jev models. It signs each request with a bearer key and serves `systemOne`.
Jev 1.14 is `jev-1.14.0`, and `jev-preview` is its alias. `jev-latest` is the alias for the stable release, and TypeSafe moves it.
Pin the versioned id when a decision must not change under you.

`systemOne` takes two binding options. Both send one of TypeSafe's "danger zone" headers, which TypeSafe calls experimental. Leave an option out to keep the default.

| Option | Header it sends | Effect |
| --- | --- | --- |
| `images` | `TypeSafe-Danger-Zone-Images: true` | The decision may hold images (`DecisionRequest.assets`) and `box` questions |
| `longContext` | `TypeSafe-Danger-Zone-Long-Context: true` | The context window grows from 64k to 262k tokens, with less speed and accuracy |

`systemOne` sends each image in the `assets` map as `data_base64` with its format. It does not send multipart bodies.
TypeSafe reads a reference anywhere in a string, as the whole string or inside it, and puts the image there once for each use.
Without `images`, a request that holds images or a `box` question fails before it leaves the process.

## Anthropic

Use `anthropicProvider` to call Claude with an API key from the Claude Console. It sends the key in the `x-api-key` header.
Its connection takes an optional `baseUrl`. The default is `https://api.anthropic.com/v1`.

```ts
const anthropic = registerProvider(anthropicProvider, { keySlot: 'anthropic' });
const binding = anthropic.model('anthropicMessages', 'claude-haiku-5-5', {
  efforts: { normal: 'low' },
  options: { cache: { mode: 'automatic' } },
});
```

`anthropicMessages` serves `text` profiles at `/messages`. It carries text, thinking, client tools, and structured output.

| Setting | What the protocol sends |
| --- | --- |
| `efforts` | The thinking level the call runs at. `none` turns thinking off. `low` and higher turn on adaptive thinking at that effort. `minimal` fails with a `config` error, because the API's lowest effort is `low` |
| `summaries` | `true` asks for summarized thinking |
| `maxOutputTokens` | `max_tokens`. The API requires a value, so an unset limit goes out as 64,000, which is within the limit of every current Claude model. Set it to give a reply more room, or less |
| `temperature` | Nothing. A set value fails with a `config` error, because the API refused the field (probed 2026-12-26) |
| `options.cache` | The same `mode` and `ttl` as [OpenRouter](#openrouter) chat caching |

Opus 4.5 and Haiku 4.5 take no adaptive thinking. With a thinking level or `summaries: true` on them, the API's own error reaches the host.
Sonnet 5.6 and Opus 5.6 refuse to turn thinking off (probed 2026-12-27). The API's own error then reaches the host. Use `low` on them.

Claude signs its thinking, and a signature holds only behind the same system text, tools, and earlier messages.
The protocol saves each reply's blocks in the provider checkpoint and sends them back word for word.
It also saves how each user message went out: the text with its tags, and its place among the files. The host's history has no tags and puts the files first. The files are not saved, so the history must still hold them.
The thinking also stays after a tool that returned files, after a structured answer, and after a file that the API cannot read.
If a message in the history changed, the protocol sends the thinking from before the change, and the replies after the change with no thinking. The API refuses a signature that is out of place. What Claude thinks on later turns goes back as before.
If the system text or the tools changed, the replies go back with no thinking, because the API refuses it there (probed 2026-12-27).
The turn then emits `provider_warning` with the reason `prompt_changed`. A summary that the API wrote still goes back, because the API accepts it behind another prompt.
To keep the thinking, put text that changes on each turn in `inputs.context`, not in `system`.
A tool with `keepsMedia: false` changes the history in this way, because the history does not hold its files. Only the thinking that followed the files in that turn is left out.

With `writer: 'provider'` on a compaction, the API writes the summary and signs it, so the thinking of the kept turns goes back behind it (probed 2026-12-27). The summary request must have the system text and tools of the turn, which [`compactedTurn`](kernel.md#after-turn-signal) passes. If they differ, `providerWarning` on the result has the reason `prompt_changed`. Claude 4.6 and later models take it. The API refuses it on Opus 4.5 and Haiku 4.5, and the compactor then writes the summary.
The summary covers the messages before the last finished reply of the part to compact. That reply stays in the history, word for word, in front of the kept turns. The history then holds one reply more than `previousExchanges` asks for.
The summary request has the profile's own output limit. If the limit cuts the summary off, the API gives none. Thinking counts against the limit, and Anthropic advises at least 16,000 tokens, or 64,000 at the thinking levels `xhigh` and `max`. The request ends with the label `compaction.provider_request`. It and each later request that holds the summary carry the `compact-2026-09-04` beta header.
The API is not asked in these cases, and `providerFailure` has `notAsked: true`:

- The compaction request has no saved state.
- The compaction keeps no turns, such as a `before` compaction with `previousExchanges: 0`.
- The history starts with a `system` message.
- The part to compact does not end with a finished reply to a message or a tool result.

The API can also refuse a summary request, or answer it with no summary, for example when Claude calls a tool in its place. Haiku 5.5 at `low` did so in 3 of 9 runs where the part to summarize was one question and the profile had an answer tool. Sonnet 5.6 and Opus 5.6 did not (probed 2026-12-27).
In all these cases the compactor writes the summary, the kept turns go back with no thinking, and `providerFailure` on the result says why. The empty answer's tokens count in the compaction's `tokens`.

The API stores no conversation. A request that has a checkpoint and lacks the history it covers fails with a `request` error.
On the last step of `atStepLimit: 'answer'`, the tools stay in the request, because the signatures are bound to them.
The request then ends with the label `turn.last_step`, which tells Claude to answer now. Without it, Sonnet 5.6 and Opus 5.6 ended the turn with no words (probed 2026-12-27). The checkpoint keeps the note, so later requests send it again.
A text turn also sends `tool_choice: none` on that step. A structured turn does not, because Claude answers through a tool and these models refuse a forced one. The tools also stay in the request when the loop guard closes one ([Loop guard](./kernel.md#loop-guard)). Claude can then still call the closed tool, and the kernel refuses that call with the failure `tool_failing`.
If Claude calls a tool that the last step withdrew, the kernel refuses the call with the failure `not_offered`, and the turn stops with `step_limit`.
Haiku 5.5 at `low` can answer in text, without the answer tool, on the turn after such a step (4 of 9 test runs, probed 2026-12-27). Set `outputs.validation.maxRetries` to at least `1`: with one retry, all 12 runs gave the structured answer.

An object that names its fields and says nothing of others goes out closed. A constraint that the API refuses, such as `maximum`, moves into the field's description. Theorem still checks the reply against the full schema.
The API refuses an object that allows extra fields, a record, a tuple, and a value with no type, and its error names the part it refused (probed 2026-12-26). It also refuses a `oneOf` beside an `anyOf` (probed 2026-12-27).
A call id with a character that the API refuses goes out as `hex_` and the id's bytes, so two ids never become one.
The API takes tool names of up to 128 letters, digits, `_`, and `-`, and refuses any other character, such as a dot.
The protocol sends JPEG, PNG, GIF, and WebP images, PDF files, and text files: `text/*`, JSON, JavaScript, and Python. An image goes out under the type that its own bytes name.
Any other file, such as audio or video, ends the call before it is sent, with an `unsupported` error whose `refusedMedia` names the type. If the profile's `resumption.autoContinue` lists `provider_error`, the turn goes on without that file and `done.mediaRefused` names it. If not, the turn ends.
A `system` message at the start of the history joins the system instruction. It holds text only, and a file in it fails with a `request` error.
A `system` message after the start of the history goes out on the user's side.
Built-in web search and the API's other server tools are not available through this protocol.

`automatic` caching marks two places: the end of the request, which moves with the chat, and the system instruction. Another chat with the same tools and instruction reads the second one, and so does the first request after a compaction. `system` marks the instruction only.
The API caches a prompt only from a minimum length: 512 tokens on Sonnet 5.6, Opus 5.6, and Haiku 5.5. It gives no error for a shorter one.
A compaction's summary request reads the cache too. The exception is a structured profile with no tools: the API refuses an output format on that request, and a request without the format reads none of the cache (probed 2026-12-27).
Each tool sets `eager_input_streaming`, so a long argument arrives as `tool_draft` events while Claude writes it. A request that does not stream sets it too, because the thinking signatures are bound to it (probed 2026-12-27). The call runs only after the reply ends with `tool_use`.

`TurnTokens.input` includes the tokens that the API read from its cache and wrote to it. `cacheWrite1h` is the part of `cacheWrite` that the API keeps for an hour.
The API reports no cost, so the provider's price table estimates one.
A stream reports its prompt tokens when it opens. If it then breaks off or is stopped, the call still reports them. Its output is estimated, and `cost.partial` is `true` because the cost covers the prompt alone.

## OpenRouter

Use `openRouterProvider` for OpenRouter. It signs each request with a bearer key.
Its connection takes `baseUrl`, `decisionUrl`, `siteUrl`, and `siteName`, and each is optional.
`siteUrl` goes out as `HTTP-Referer` and `siteName` as `X-Title`.
A turn's `sessionId` goes out as `session_id`, so OpenRouter routes and caches that session's calls together.

The planned `openRouterEmbeddings` protocol uses the same bearer credential and
connection headers as chat. It sends text or provider-supported multimodal
content to `/api/v1/embeddings` and normalizes each returned `embedding` array
to the kernel vector result.

| Protocol | Endpoint |
| --- | --- |
| `openRouterOpenAi` | Text at `/chat/completions`, speech at `/audio/speech` |
| `openRouterImages` | Image at `/images` |
| `openRouterTranscriptions` | Transcription at `/audio/transcriptions` |
| `openRouterDecisions` | Decision at `decisionUrl`, by default `https://openrouter.ai/api/alpha/decisions` |

`openRouterOpenAi` extends `openAi`. On text, it sets `provider.require_parameters` so that the router uses only upstreams that support every supplied parameter.
Set `options.provider` to choose the upstreams. It takes OpenRouter's own `provider` fields under their own names, and each field goes out as written, so a host can turn `require_parameters` off.
Left out, `allow_fallbacks` is on and `data_collection` is `allow`. `zdr: false` does not turn off zero data retention that your OpenRouter account sets.
This example pins one endpoint:

```ts
options: { provider: { only: ['gmicloud/fp8'], allow_fallbacks: false } }
```

`openRouterTranscriptions` sends one inline clip as `input_audio`, in JSON, and reads the words from `text`. Its `options.provider` takes `zdr` and `data_collection` only. OpenRouter's transcription endpoint ignores `only`, `order`, and `ignore`, so the binding refuses them, and a clip it has no format name for fails with a `request` error.

If the pinned endpoint cannot serve a request, the request fails. It does not fall back. Copy the slug from the model's page on OpenRouter.
It decodes text, reasoning, fragmented tool arguments, structured output, citations, and usage.
It writes reasoning details as `reasoning` parts and sends them back with the history on the next request.
It writes the `webSearch` built-in as `web_search_options`.

`openRouterDecisions` sends the same questions and reads the same answers as `systemOne`, but it takes no options. `systemOne` refuses images and `box` questions unless `options.images` is on, and it reads 64k tokens unless `options.longContext` raises that to 262k.
OpenRouter needs no opt-in for images or `box` questions, and runs every request with an image in long-context mode.
It ignores an `assets` map, so the protocol puts each image where its reference is, as an `image_url` part with a `data:` URL.
It reads references as TypeSafe does, in `state`, instructions, and criteria: a string that is one reference becomes the image part, and a longer string becomes an array of its text and images in order.
Model ids carry the vendor, such as `typesafe/jev-1.14`.
A model that cannot read an image somewhere, or cannot answer a `box`, refuses with OpenRouter's own error.
A model that has no endpoint for images, audio or video answers 404, and the routing step it failed names the kind. The error's `refusedMedia` is then `image/*`, `audio/*` or `video/*` (probed 2026-11-14). An upstream that cannot decode a clip says "Unsupported audio format" in the stream's first error row, and the error's `refusedMedia` is `audio/*`, so every audio file of the call goes. A file that is not an image, audio or video is not filtered by routing, and an upstream refusal of it names no type.
An audio file goes as `input_audio` with `format` `wav` for a WAV type and `mp3` for any other. Chat Completions takes only those two names; the upstream reads the clip's real format from its bytes, so FLAC and Ogg are heard (probed 2026-11-14).

Set chat caching in `options.cache`:

```ts
options: { cache: { mode: 'automatic' | 'system', ttl?: '5m' | '1h' } }
```

- `automatic` — top-level `cache_control` on the request.
- `system` — `cache_control` on the system instruction only.
- Omit — no opt-in (some upstream models may still cache on their own).

Leave `ttl` out to keep the upstream's default, typically 5 minutes on Anthropic.
Cache reads come from `prompt_tokens_details.cached_tokens` and writes from `cache_write_tokens`.
`upstreamUsd` comes from `cost_details.upstream_inference_cost`, which OpenRouter reports only for calls on your own upstream key.
`image.resolution` goes out as `resolution`.
`openAi` and `openRouterOpenAi` refuse a reference part with a `TheoremError`. `openRouterImages` sends an http(s) reference as an image URL and refuses any other.
Native image and speech operations reject client tools, structured output, and chat-only settings.
The kernel controls transient retries and quota fallback for every protocol.

## Google Interactions

Use `geminiProvider` with the `geminiInteractions` protocol for Gemini text, image, and speech.
Every JSON Schema sent to Gemini, a tool's parameters and a structured reply's schema, writes each `const` as a one-value `enum` (`geminiSchema`). Gemini ignores `const` and guesses the value (probed 2026-12-16). `geminiLive` does the same for its tools.
Its options contain `store` and `persistViaInteractionId`. Its `googleMaps` builtin takes a `location` from the request's `builtInArgs`.
The provider signs each request with the key in the `x-goog-api-key` header. Its connection takes an optional `host`.

The `geminiEmbeddings` protocol uses the same Google API key and host.
It sends text or provider-supported media to the embedding methods and
normalizes the returned values to the kernel vector result.

```ts
const binding = gemini.model('geminiInteractions', 'model-id', {
  options: { store: true, persistViaInteractionId: true },
});
```

`persistViaInteractionId` needs storage: leave `store` unset or set it to `true`. Unset, `store` is Google's default, which keeps the interaction.
Without `persistViaInteractionId`, each turn sends the whole conversation.
With persistence enabled, checkpoint data contains the interaction ID.
After checkpoint validation, the protocol sends only history beyond the covered prefix.
After a mismatch, it sends portable history without the native ID.
Gemini speech returns `pcm` audio.
Implicit cache hits come from `total_cached_tokens`.

A reference part goes out as the documented Files input,
`{ "type": "video", "uri": "files/<id>", "mime_type": "video/mp4" }`.
`image.resolution` goes out as `imageSize`. With `image.includeText`, `response_format` asks for text and the image.
Signed reasoning goes out as thought signatures. Google refuses a call from the current turn replayed without its thought signature, so a reply resumed after a gate keeps it.
Google refuses a call replayed after an earlier call's result (probed 2026-09-25), so a step's words and calls go back as one assistant message, then their results.
Code execution and URL context results count toward `toolUse`.
A failed answer keeps Gemini's own error only when it says the key was refused. Otherwise the HTTP status decides its kind, so a 503 or 529 is `busy`.
A refused document or image names its type, for example `Unsupported mime_type 'text/plain' in document content`, and that type becomes the error's `refusedMedia`. Gemini names only the first type it refused. A refused audio or video part names none (probed 2026-11-14).

## Local non-text models

Use a local embedding protocol when a model runs in the host process or through
a local inference service that does not implement the OpenAI embeddings contract.
This includes Gemma embedding deployments and models that accept images, audio,
video, or documents without text.

The local protocol declares capabilities per model. A declaration identifies
accepted modalities, MIME types, batching, output dimensions, normalization,
and required preprocessing. It must not claim text support for a media-only model.

The current Ollama protocol uses HTTP. Native execution does not require a
fake `baseUrl`. A local provider may use an
in-process executor, a worker, a native binding, or a host-managed service.
These implementations share the `embed` operation and normalized result contract.

## Google Live

Use `geminiProvider` with the `geminiLive` protocol for native WebSocket sessions.
The protocol encodes Gemini frames. The kernel sends normalized input and approved tool results through the public session.
Live sends the key in the URL query, so a browser runtime can open the socket.
The session's setup waits for `connectTimeoutMs` when it is set. With no limit, it waits until the socket closes or the call is aborted.

| Data | Treatment |
| --- | --- |
| Native resumption handle | Checkpoint data |
| Portable history | Stored separately from displayed transcript content |
| Compatible checkpoint | Send only history beyond its covered prefix |
| Rebuilt session | Send the complete portable history |

Without `contextCompression`, Gemini ends audio sessions at 15 minutes and audio-video sessions at 2.
Left out, `triggerTokens` is Gemini's default, 80% of the model's context window, and `targetTokens` is half of `triggerTokens`.
Sliding window is Gemini's only compression mechanism. `geminiLive` refuses a reference part with a `TheoremError`.

Its options contain `proactivity`, Google's setup field, sent as given: `proactiveAudio` lets the model stay silent when the input asks nothing of it, and `proactiveVideo` lets it speak unprompted when the camera or screen shows something worth saying. Google says that `proactiveVideo` needs `proactiveAudio` on, and that it can raise the cost a lot. Left out, setup has no `proactivity` and the model keeps its defaults. A model that does not take a value closes setup with Google's refusal, a `TheoremError` from the upstream.

```ts
const binding = gemini.model('geminiLive', 'model-id', {
  options: { proactivity: { proactiveAudio: true, proactiveVideo: true } },
});
```

The protocol requests input and output transcriptions for portable audio history.
The kernel records final transcriptions only after the outbound gate releases them.
Portable user text excludes the fences added to upstream input.
The normalized boundary preserves provider close warnings and errors.
A close with 1013 (try again later) is `busy`; 1011 is `unavailable` unless its reason names a quota.

## Local provider

Use `localProvider` for a server that speaks OpenAI Chat Completions, such as Ollama, llama.cpp, vLLM, or LM Studio.
Its connection requires `baseUrl`, up to and including `/v1`. The `openAi` protocol appends `/chat/completions`.
The key is optional. Name a slot only when the server takes a key.
It also serves `ollamaEmbeddings`, which posts text to Ollama's `/api/embed` at the same server, without the `/v1`.

```ts
const local = registerProvider(localProvider, {
  connection: { baseUrl: 'http://localhost:11434/v1' },
});
const binding = local.model('openAi', 'llama3.2');
```

Register `localProvider` again with a different `id` to reach a second server.
For a server that needs a different address scheme or sign-in, define a provider that serves `openAi`.
The protocol assembles fragmented tool IDs, names, and arguments before it releases a call.
A failed answer's kind follows its HTTP status. A 503 or 529 is `busy`.
`openAi` reads the stop from `finish_reason`, or from `native_finish_reason` when a router sends it: `stop` is `completed` unless the native reason names an error or failure, `length` is `length`, `tool_calls` is `tool`, `content_filter` is `filtered`, no reason is `stream_incomplete`, and any other reason is `provider_error`.

## Speech roles

Use a speech profile to resolve voice, format, and media settings before the protocol call.

| Protocol | Audio operation |
| --- | --- |
| `openAi`, and `openRouterOpenAi` through it | `/audio/speech` |
| `geminiInteractions` | Interactions output audio |

Protocols preserve native media details and convert supported raw PCM to WAV.
A speech call's estimated cost follows the rule of every other call: if the provider did not report a side's tokens, `cost.partial` is `true`, because `usd` leaves that side out.

When `/audio/speech` answers with a binary body, default framing copies
`X-Generation-Id` onto the row as `id`. `openAi` speech (and `openRouterOpenAi`
through it) emits `response` from that id, so the call span records
`gen_ai.response.id` the same way chat Completions does from a JSON `id`. The
host never sees the `response` event. A reply with no such header leaves the
attribute unset.

The kernel validates the profile's speech role and input kinds.

## Key vault (provider-neutral)

Supply credentials through host options. Keep credential values and resolver functions outside profiles.

| Vault entry | Resolution |
| --- | --- |
| String | Validate with the provider's `key` schema |
| JSON object | Validate with the provider's `key` schema |
| Resolver function | Call when needed, await its value, then validate it |
| Unfilled slot | Report an authentication failure when a required credential is requested |

`CredentialResolver` receives provider ID, model ID, selected slot, and abort signal.
The host resolver owns caching and refresh. Binding slot overrides take precedence over registration defaults.
Fallback requires an explicitly configured slot. The kernel moves to it once, after a `rate_limit` or `busy` failure before the first event.
It moves only when the vault holds the fallback slot. After an `auth` failure, it drops the cached signer and tries once more.
The kernel does not follow a redirect, because the key would go to the new host. A 3xx answer fails the call with `unsupported`.
Vault lookup reads only own properties. An inherited primary entry is missing; an inherited fallback entry is never tried.

Resolver failures and invalid values produce authentication failures without credential values in the diagnostic.
An exception while reading the selected vault property produces the same sanitized resolution failure.
Exceptions during credential parsing or inspection produce a sanitized shape failure, including transformed key values.
The runtime redacts resolved credential strings from upstream rows, protocol errors, and wording parameters.
Upstream row redaction includes JSON property names and nested values.
Tool credentials retain their separate contract.

## Saved provider state

Store native checkpoints beside portable history to resume a conversation or rebuild it after a provider change.
The kernel creates the checkpoint envelope and history hash. The protocol supplies validated native JSON data.

| Checkpoint field | Purpose |
| --- | --- |
| `protocol`, `provider` | Protocol ID and registered provider ID |
| `version`, `apiId` | State format version, and the model ID as the provider lists it |
| `keySlot` | The slot of the key that wrote the state |
| `compatibilityKey` | Hash of the connection and the options the protocol keys its state on. It reads their values only, so a new description in a schema's `.meta()` keeps the saved state |
| `coveredHistoryLength`, `coveredHistoryHash` | Portable history prefix represented by the native state, up to and including the step's own reply (its text, then its tool calls), as the turn's history holds it |
| `coveredMessageHashes` | A hash of each covered message, for a protocol whose continuation has `upTo` |
| `data` | Protocol state validated by its continuation schema |
| `wireCallIds` | Optional map from Theorem tool-call IDs to upstream IDs |
| `refusedMedia` | The file types that the provider named as unreadable (`types`), and its reasons (`said`). The next turn on the same provider and model leaves such files out of the history before its first call |

Pass `providerState` with history on the next turn or session request.
Successful turn completion returns `providerState`. Live `provider_checkpoint` events contain the checkpoint and covered portable `history`.
Interface helpers retain checkpoints separately from displayed history. A branch discards native state.

Protocol, provider, model, version, connection, key slot, or covered-history changes cause a mismatch.
A change to the binding's `limits` keeps the checkpoint, because limits do not change what the state means.
The kernel rebuilds from portable history and emits `provider_warning` with `provider_state_rebuilt` and the reason.
A protocol reports saved thinking that it could not send behind a new system text or new tools with `promptChanged: true` on its `done` event. The kernel then emits the same warning with the reason `prompt_changed`, and saves the new state.
When only the history changed and the protocol has `upTo`, the kernel keeps the state for the messages before the first change. It emits the warning only if a reply follows the change.
A key fallback starts without saved state. A request with a checkpoint and no history then fails, because the turn needs the conversation.
Set `providerContinuation.history` to `provider` when the provider's stored conversation is the only history: pass `providerState` alone, and a request that also carries history is a mismatch.
With `'stateless'`, a request that carries history or a checkpoint is refused, and completion returns no checkpoint.
Compatible checkpoints with malformed native data fail validation.
At browser ingress, chat and live must also validate conversation ownership before the kernel receives native state.
The React session boundary provides this check for live relays.
The relay must save checkpoint ownership before it exposes the checkpoint to the browser.
Failed or discarded output does not commit a usable history prefix or authorize pending tools.
A failed call, a busy model's included, leaves the saved state as it was.

## Exported API

The providers barrel exports the protocols, the first-party providers, the definition, and sign-in helpers, and the vault contracts.
The root also exports the default-scope registry functions, the binding schemas, and `checkBinding`, the limits, and `callProtocol`.

| Group | Symbols |
| --- | --- |
| Providers | `defineProvider`, `createProviderRegistry`, `Provider`, `ProviderDefinition`, `Registration`, `RegisteredProvider`, `ProviderRegistry`, `anthropicProvider`, `geminiProvider`, `openRouterProvider`, `typesafeProvider`, `localProvider` |
| Sign-in | `bearer`, `header`, `query`, `Authorize`, `Signer`, `Outgoing`, `Serve`, `endpointUrlSchema` |
| Protocols | `defineProtocol`, `extendProtocol`, `carriesTo`, `modelOptions`, `anthropicMessages`, `geminiInteractions`, `geminiLive`, `geminiEmbeddings`, `openAi`, `openRouterOpenAi`, `openRouterImages`, `openRouterTranscriptions`, `OpenRouterTranscriptionsOptions`, `openRouterDecisions`, `openRouterEmbeddings`, `ollamaEmbeddings`, `embeddingModelLimits`, `systemOne`, `turnStopFromOpenAiFinishReason`, `turnStopFromInteractionStatus`, `wireInteractionPart`, `CACHE_MODES`, `CACHE_TTLS`, `CacheSpec`, `CacheMode`, `CacheTtl`, `Protocol`, `ProtocolDefinition`, `ProtocolExtension`, `ExtensionBodyAt`, `ExtensionReader`, `ModelProfileType` |
| Protocol operations | `ProtocolContext`, `ProtocolOperations`, `ProtocolRequest`, `ProtocolSession`, `ProtocolSocket`, `ProtocolEvent`, `ProtocolContentEvent`, `SendInit`, `UpstreamFailure`, `Continuation`, `DecisionCall`, `EmbeddingCall`, `EmbeddingMediaKind`, `EmbeddingModelLimits`, `LiveToolResult` |
| Model bindings | `ModelBinding`, `DecisionModelBinding` |
| Provider data | `JsonValue`, `JsonObject`, `jsonValueSchema`, `jsonObjectSchema`, `PriceTable`, `ModelPrice`, `Rates` |
| Provider vault | `ProviderHostOptions`, `KeyVault`, `KeyCredential`, `CredentialContext`, `CredentialResolver`, `OpenWebSocket` |
| Provider output | `ProviderCheckpoint`, `ProviderWarning`, `ProviderContinuationPolicy` |
| Provider limits | `ProviderLimits` |
| Root only | `registerProvider`, `getProvider`, `listProviders`, `listProtocols`, `modelBindingSchema`, `decisionModelBindingSchema`, `commonModelSettingsSchema`, `keySlotSchema`, `checkBinding`, `keySlotsOf`, `RuntimeAbilities`, `providerLimitsSchema`, `providerCheckpointSchema`, `providerWarningSchema`, `providerContinuationSchema`, `ProviderStateRebuilt`, `callProtocol`, `ProtocolCall`, `CallSetup`, `plainWebSocket` |

```theorem-evidence
{
  "sections": {
    "Export": {
      "supports": [
        {
          "kind": "source",
          "path": "src/providers/mod.ts"
        },
        {
          "kind": "config",
          "path": "package.json"
        }
      ]
    },
    "Ownership": {
      "supports": [
        {
          "kind": "source",
          "path": "src/providers/mod.ts"
        },
        {
          "kind": "graph",
          "path": "docs/_map.mjs"
        }
      ]
    },
    "Package boundary": {
      "supports": [
        {
          "kind": "source",
          "path": "src/kernel/protocols/provider.ts"
        },
        {
          "kind": "contract_test",
          "path": "tests/providers/providers.test.ts"
        }
      ]
    },
    "Registered providers": {
      "supports": [
        {
          "kind": "source",
          "path": "src/kernel/protocols/provider.ts"
        },
        {
          "kind": "contract_test",
          "path": "tests/providers/create-provider.test.ts"
        }
      ]
    },
    "Model bindings": {
      "supports": [
        {
          "kind": "source",
          "path": "src/kernel/protocols/binding.ts"
        },
        {
          "kind": "contract_test",
          "path": "tests/kernel/protocols/protocols.test.ts"
        }
      ]
    },
    "Protocol contract": {
      "supports": [
        {
          "kind": "source",
          "path": "src/kernel/protocols/protocol.ts"
        },
        {
          "kind": "contract_test",
          "path": "tests/kernel/protocols/protocols.test.ts"
        }
      ]
    },
    "Event authority and termination": {
      "supports": [
        {
          "kind": "source",
          "path": "src/kernel/provider-runtime.ts"
        },
        {
          "kind": "contract_test",
          "path": "tests/kernel/protocols/protocols.test.ts"
        }
      ]
    },
    "Anthropic": {
      "supports": [
        {
          "kind": "source",
          "path": "src/providers/anthropic/protocol.ts"
        },
        {
          "kind": "contract_test",
          "path": "tests/providers/anthropic/protocol.test.ts"
        }
      ]
    },
    "OpenRouter": {
      "supports": [
        {
          "kind": "source",
          "path": "src/providers/openrouter/protocol.ts"
        },
        {
          "kind": "contract_test",
          "path": "tests/providers/openrouter/protocol.test.ts"
        }
      ]
    },
    "Google Interactions": {
      "supports": [
        {
          "kind": "source",
          "path": "src/providers/gemini/interactions-protocol.ts"
        },
        {
          "kind": "contract_test",
          "path": "tests/providers/gemini/interactions-protocol.test.ts"
        }
      ]
    },
    "Google Live": {
      "supports": [
        {
          "kind": "source",
          "path": "src/providers/gemini/live-protocol.ts"
        },
        {
          "kind": "contract_test",
          "path": "tests/providers/gemini/live-protocol.test.ts"
        }
      ]
    },
    "Local provider": {
      "supports": [
        {
          "kind": "source",
          "path": "src/providers/local/provider.ts"
        },
        {
          "kind": "contract_test",
          "path": "tests/providers/open-ai/protocol.test.ts"
        }
      ]
    },
    "Speech roles": {
      "supports": [
        {
          "kind": "source",
          "path": "src/providers/open-ai/protocol.ts"
        },
        {
          "kind": "source",
          "path": "src/kernel/protocols/runtime.ts"
        },
        {
          "kind": "contract_test",
          "path": "tests/providers/open-ai/protocol.test.ts"
        },
        {
          "kind": "contract_test",
          "path": "tests/providers/openrouter/protocol.test.ts"
        }
      ]
    },
    "Key vault (provider-neutral)": {
      "supports": [
        {
          "kind": "source",
          "path": "src/kernel/protocols/runtime.ts"
        },
        {
          "kind": "contract_test",
          "path": "tests/providers/registered-openrouter.test.ts"
        }
      ]
    },
    "Saved provider state": {
      "supports": [
        {
          "kind": "source",
          "path": "src/kernel/provider-runtime.ts"
        },
        {
          "kind": "contract_test",
          "path": "tests/kernel/protocols/checkpoints.test.ts"
        }
      ]
    },
    "Exported API": {
      "supports": [
        {
          "kind": "source",
          "path": "src/providers/mod.ts"
        },
        {
          "kind": "source",
          "path": "mod.ts"
        }
      ]
    }
  }
}
```

## Operating budgets

Set limits when a model call must stop at a point that you choose, not at the provider's own limit.
Theorem sets no limit of its own. Each limit that is left out is no limit, so the provider's own limits apply.

A model in a profile sets its limits in `models.*.limits`. The host options of `runTurn`, `runSession`, `runDecision` and `runEmbedding` take `limits` too (`ProviderHostOptions.limits`). Each field that the host sets overrides the model's.
Each limit is a positive safe integer. A timer must also fit the runtime timer range. `providerLimitsSchema` checks the merged result.
The protocol receives the merged limits through `ProtocolContext.limits`.

| Field | What it stops |
| --- | --- |
| `operationTimeoutMs` | One call, with its retries and its credential resolution |
| `connectTimeoutMs` | The opening of a live session |
| `liveStepTimeoutMs` | A live session that waits for the model to answer |
| `maxWireRecordBytes` | One SSE record or one WebSocket message |
| `maxWireResponseBytes` | The decompressed bytes of one HTTP response, and of all the attempts of one step |
| `maxEventBytes` | One normalized event |
| `maxStepBytes` | All the normalized events of one step |
| `maxStepEvents` | The number of normalized events in one step |
| `maxPendingToolCalls` | The tool calls of one step that have no result yet |

Retries keep the original deadline and byte counts.
Theorem sends a request again when it fails with a network error or a 408, 429, 500, 502, 503, 504 or 529 status, while the waits between tries stay within five seconds in all, and at most four times.
A network error is any send that got no response and was not aborted or timed out. Its message is never read.
Each wait is the response's `Retry-After` when it gives one. Otherwise it is 1, 2, 4, then 8 seconds. A wait that would pass the five seconds, or reach the end of the call's own timeout, is not taken, and the last answer or error goes back as it came.
A timeout or an abort is not retried. A 429 moves to the fallback key slot only after the last try.
Injected fetch counts decompressed bytes before forwarding each chunk. SSE records include incomplete records and comments.
Injected WebSocket transport checks message bytes before protocol JSON parsing.
Normalized accounting includes media, structured output, tool arguments, and native state. It measures UTF-8 JSON bytes.
Decision outputs use the same normalized byte limit. Compaction uses the bounded complete operation.
Live response budgets reset at validated terminal events. User-input idle time has no active response timer.
Exhaustion cancels transport, discards unreleased tool requests, and prevents checkpoint commitment.
Protocols must use `send` and `connect` from their context, and its signal. Theorem cannot interrupt protocol code that bypasses them.
