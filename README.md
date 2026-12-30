<h1 align="center">Theorem</h1>

<h3 align="center">
  A deterministic agent builder for TypeScript. The agent's profile is the source of truth.
</h3>

<p align="center">
  <a href="#what-it-gives-you"><strong>Why</strong></a> •
  <a href="#quickstart"><strong>Quickstart</strong></a> •
  <a href="#profile-types"><strong>Profile types</strong></a> •
  <a href="#architecture"><strong>Architecture</strong></a> •
  <a href="#tools"><strong>Tools</strong></a> •
  <a href="#guardrails"><strong>Guardrails</strong></a> •
  <a href="#providers"><strong>Providers</strong></a> •
  <a href="#public-entrypoints"><strong>Entrypoints</strong></a>
</p>

<p align="center">
  <a href="https://github.com/masudl-hub/theoremai/actions/workflows/ci.yml"><img src="https://github.com/masudl-hub/theoremai/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="https://jsr.io/@theoremjs/agents"><img src="https://jsr.io/badges/@theoremjs/agents" alt="JSR"></a>
  <a href="https://jsr.io/@theoremjs/agents/score"><img src="https://jsr.io/badges/@theoremjs/agents/score" alt="JSR score"></a>
  <a href="https://www.npmjs.com/package/@theoremjs/agents"><img src="https://img.shields.io/npm/v/@theoremjs/agents?logo=npm&label=npm&color=cb3837" alt="npm"></a>
  <a href="https://github.com/masudl-hub/theoremai/blob/main/LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT License"></a>
  <a href="https://deepwiki.com/masudl-hub/theoremai"><img src="https://deepwiki.com/badge.svg" alt="Ask DeepWiki"></a>
</p>

<p align="center">
  <a href="https://github.com/masudl-hub/theoremai/actions/workflows/ci.yml"><img src="https://img.shields.io/github/check-runs/masudl-hub/theoremai/main?nameFilter=lint&label=Biome%20%C2%B7%20ast-grep%20%C2%B7%20fallow&logo=biome" alt="Lint"></a>
  <a href="https://github.com/masudl-hub/theoremai/actions/workflows/security.yml"><img src="https://img.shields.io/github/check-runs/masudl-hub/theoremai/main?nameFilter=semgrep&label=Semgrep&logo=semgrep" alt="Semgrep"></a>
  <a href="https://snyk.io/test/github/masudl-hub/theoremai"><img src="https://snyk.io/test/github/masudl-hub/theoremai/badge.svg" alt="Snyk"></a>
  <a href="https://github.com/masudl-hub/theoremai/actions/workflows/mutation.yml"><img src="https://github.com/masudl-hub/theoremai/actions/workflows/mutation.yml/badge.svg" alt="Mutation testing"></a>
</p>

## What is Theorem?

Theorem runs AI agents from typed profiles. The profile declares the agent's models, tools, inputs, outputs, and guardrails.

Use Theorem when your application runs an AI agent and you need the agent to do what its profile says, on every turn. Theorem runs each turn from the profile and enforces the rules around it.

You describe an agent once, as a **profile**. A profile says:

- which models the agent may use;
- what the agent accepts: text, images, PDFs, audio, voice, or options;
- what the agent must return: free text, JSON that a schema checks, images, speech, or a live audio session;
- which tools the agent may call;
- how every input and output is guarded.

Theorem then runs each request as a **turn** that follows the profile. It cleans the input. It selects the tools that the model can see. It executes client tools through one gated pipeline. It checks what the model says before any of it reaches your user. It writes a trace to the place that you choose.

Theorem does not include application prompts, personas, or databases. It does not read `.env` files for provider credentials.
Your application supplies credentials, trace storage, and product policy. You can replace kernel wording through the labels.


Install `jsr:@theoremjs/agents` from JSR or `@theoremjs/agents` from npm.

## What it gives you

| You need to | Theorem gives you | Read |
| :--- | :--- | :--- |
| Describe the whole agent in one place | A profile type for each kind of model call, several models per profile, typed file inputs, and outputs that a schema checks | [Profile types](#profile-types) |
| Stop a prompt injection or a data leak | Input scanning by trust level, canary tokens, and egress checks that can send the model back to try again | [Guardrails](#guardrails) |
| Let the model act, safely | One tool registry for function, HTTP, MCP, and provider tools, gated in layers, with OAuth 2.1 and PKCE built in | [Tools](#tools) |
| Connect model servers | Protocols for Claude, Gemini, OpenRouter, TypeSafe, and OpenAI-compatible servers, and providers that you define | [Providers](#providers) |
| See what happened | Traces to JSONL, memory, or your own sink, with sampling, scrubbing, and retention | [Observability](#observability) |
| Trust the kernel | A kernel that imports with every Deno permission denied. A test proves it. | [Package Boundary](#package-boundary) |

---

## Quickstart

Use these steps to create a support agent and run one turn.
Install the package, register the provider and tool, define the profile, then run the turn.

### Install

```bash
deno add jsr:@theoremjs/agents
# or
npm install @theoremjs/agents zod
```

The npm package runs on Node 22 and later and in browsers. Its type declarations need TypeScript 5.7 or later.

### Register a tool

Register each tool once, when your application starts. A profile refers to it by name.

```ts
import { z } from "zod";
import { registerTool } from "@theoremjs/agents";

registerTool({
  type: "function",
  name: "search_tickets",
  description: "Search support tickets by keyword.",
  category: "support",
  access: "read-only",
  paths: ["*"],
  loadTier: "T0",
  permission: "auto",
  input: z.object({ query: z.string().min(2) }),
  output: z.object({ tickets: z.array(z.object({ id: z.string(), title: z.string() })) }),
  handler: async ({ query }) => ({ tickets: await db.tickets.search(query) }),
});
```

### Register a provider

A **provider** is data about a model service: its address, the protocols that it serves, and how to sign in.
A **protocol** is the code for one API shape. It writes each request and reads each reply.
Register the provider before the profile. The registration sets its connection and its credential slots.

```ts
import { openRouterProvider, registerProvider } from "@theoremjs/agents";

const router = registerProvider(openRouterProvider, { keySlot: "openrouter" });
```

Each run captures the registered provider. A later registration affects later runs only.

### Define a profile

The profile selects models and tools. It also declares inputs, outputs, and guardrails.
The registered provider's `.model()` helper takes a protocol and a model ID. It checks the settings and returns plain binding data.

```ts
import { defineProfile, registerProfile } from "@theoremjs/agents";

const support = defineProfile({
  type: "text",
  id: "support.agent",
  identity: {
    handle: "support",
    system: "You help customers with their account. Cite the docs you used.",
  },
  models: {
    main: router.model("openRouterOpenAi", "openrouter/free"),
  },
  defaultModel: "main",
  tools: { allow: ["search_tickets"] },
  inputs: { text: true },
});

registerProfile(support);
```

The profile sets no `guardrails`, so input cleaning, sensitive-data redaction, and the canary stay on. [Guardrails](#guardrails) says what each one does.

### Run a turn

`runTurn` resolves the registered provider from the profile. Pass credentials through the vault.

```ts
import { runTurn } from "@theoremjs/agents";

for await (const event of runTurn(
  { profile: "support.agent", input: { text: "Find support tickets about failed large CSV exports." } },
  { vault: { openrouter: apiKey } },
)) {
  send(event); // text · thought · structured · media · tool · guardrail · stage · tokens · done
}
```

Every event is typed. A `structured` event arrives only after validation and the egress checks pass. The `done` event carries a normalized `stop`: `completed`, `length`, `gate`, `cancelled`, or another kind. Read `stop` to decide whether to continue, resume, or stop.

When your app adds to each turn (a system prompt, credentials, a stage handler), write it once as a `TurnWiring` and use it at every call site. A web handler takes the same `prepare`, and Theorem Studio runs your turns with it:

```ts
import { runTurn, type TurnWiring } from "@theoremjs/agents";

export const theorem = {
  provider: { vault: { openrouter: apiKey } },
  prepare: (turn) => ({ ...turn, system: "Answer in the customer's language." }),
} satisfies TurnWiring;

const turn = { profile: "support.agent", input: { text: "Why did the export fail?" } };
for await (const event of runTurn(await theorem.prepare(turn), theorem.provider)) send(event);
```

---

## Profile types

Use the `type` field to choose what the agent does. The type sets the shape of the profile and picks the runner.

| Type | Runner | Takes | Returns | First-party protocols |
| :--- | :--- | :--- | :--- | :--- |
| `text` | `runTurn` | text, attachments, voice notes, options, history | text, thoughts, validated JSON, tool calls | `anthropicMessages`, `geminiInteractions`, `openRouterOpenAi`, `openAi` |
| `image` | `runTurn` | prompt + reference images | images, optionally with interleaved text | `geminiInteractions`, `openRouterImages` |
| `speech` | `runTurn` | text | audio (WAV, or MP3 on OpenRouter) | `geminiInteractions`, `openRouterOpenAi`, `openAi` |
| `transcription` | `runTurn` | one voice clip | the words in the clip, as text | `openRouterTranscriptions` |
| `live` | `runSession` | realtime mic audio, camera frames, typed text | streamed audio, transcripts, tool calls | `geminiLive` |
| `host` | `invokeTool`, `invokeToolStep`, `runTool`, `runToolStep` | tool calls from your own code, one at a time or as a step; the `run` pair gives how each call ended | guarded tool results | none; it never calls a model |
| `decision` | `runDecision` | non-null JSON state plus declared questions | typed choices, probabilities, scores, boxes, or `noul` | `systemOne`, `openRouterDecisions` |
| `embedding` | `runEmbedding` | text, or text and media parts | one vector for each input | `geminiEmbeddings`, `openRouterEmbeddings`, `ollamaEmbeddings` |

A protocol that you define can serve the same profile types. Its `endpoints` name the profile types that it serves.

`defineProfile` rejects a field that does not belong to the type, so the mistake fails at startup, not halfway through a turn.
For example, `live` takes no attachments and `image` takes no steering.
A `host` profile sets only `guardrails.detect` and `guardrails.network`.


---

## Architecture

The runner is one deterministic path for one agent turn. A profile is a declaration that the host owns. Registered providers and their protocols supply model operations; `runSession` opens live sessions. Traces go to destinations that the host registers. There are no environment variables and no bundled database.

```text
 request
    |
    v
 INGRESS    sanitize by trust level, attachment limits, quota
 RESOLVE    pick model and effort, tool snapshot, canary
    |   stage: pre_turn
    v
 STEP LOOP (up to maxSteps)
    provider stream --text--> progressive yield --> your client
         |
         '--validated calls--> tool pipeline --guarded results--> next model step
    |   stream ends
    v
 END OF ATTEMPT
    reply blocked: blockedReply retry       --> back to the step loop
    output validation: fails --> repair round, back to the step loop
    |   stage: before_end
    v
 done + stop kind --> your client
    |   stage: post_turn
    v
 trace sink (scrubbed)
```

Use `onStage` to act at a fixed point in the turn:

- Apply a host limit at `pre_turn`.
- Request confirmation at `pre_tool`.
- Change a tool result at `post_tool`.

A turn that stops early can resume. After a `gate` stop, call `invokeTool` with `resume`. After a cut-off reply, start a new `runTurn` with `continueFrom`.

For a React interface, use the separate package [`@theoremjs/react`](https://github.com/masudl-hub/theoremai/blob/main/react/README.md). It builds on the headless projection `@theoremjs/agents/interface`. The agents package does not include React.

---

## Tools

Use tools to let the model act: look something up, call an API, change a record. You register each tool once in a catalog that the whole host shares. A profile picks tools from the catalog, and each turn narrows the choice again.

| Type | What runs |
| :--- | :--- |
| `function` | Your handler, in process. |
| `http` | A declarative REST call. Auth is `bearer`, `api_key`, or `oauth2`. |
| `mcp` | One tool on a remote MCP server over Streamable HTTP. |
| `builtin` | A provider-native tool (Google Search, Maps, URL context, code execution) from a preset. |

Every client-tool call uses the same gated pipeline. Provider-native tools execute upstream through the protocol. Six layers decide whether the model can call a tool, and each layer has one owner.

| Layer | Owner | What it decides |
| :--- | :--- | :--- |
| **Catalog** | Host, at startup | `registerTool`: schema, handler, `access`, `loadTier`, `permission` |
| **Allow** | Profile | `tools.allow` for custom tools; `models.*.builtInTools` for provider tools |
| **Paths** | Tool | `paths` globs matched against `TurnRequest.path` |
| **Visibility** | Registry and profile | `T0` always visible; `T2` on demand: picked at turn start by `tools.t1Policy(ctx)` or loaded mid-turn by `tools.t2Loader` |
| **Permission** | Tool and host | `auto` runs; `session_consent` asks once per session; `always_confirm` asks every call |
| **Hooks** | Tool and host | The tool's `preTool` and the turn's `onStage` can deny, confirm, or rewrite the call |

A tool that must act as the signed-in user takes OAuth 2.1 with PKCE. The call becomes an auth gate, and the helpers in `@theoremjs/agents/kernel` finish the sign-in.

### Run a tool once across workers

Each tool call gets an operation ID from the kernel, `ToolContext.operationId`. A `ToolExecutionCoordinator` that the host owns keeps a claim and an outcome for each ID, so a retried or resumed turn does not run the same action twice.
Pass it as `execution` on the `TurnRequest`. A tool that the page answers also needs `pageExecution`, a `PageToolExecution`.
Profile JSON and provider events cannot supply either one.

- **One process.** `createMemoryToolExecution` keeps claims and outcomes in memory. It refuses new operations after `maxOperations`, when you set it. Nothing survives a restart.
- **Several workers.** Write a coordinator over durable shared storage. The `@theoremjs/web` server handler builds one from its session store.
- **Replay.** Before you deliver a saved outcome on your own path, call `authorizeToolReplay`. It checks that the call is still allowed and may still be shown, and it runs no handler.

A claim that has no confirmed outcome (`ToolOperationUncertainty`) never becomes an approval again. Check the destination before you create a replacement action.

### Show the person what a tool makes

Use `clientRenderable` when a tool makes something the person should see in the reply, for example a sketch the model writes or a card a tool returns. Name the fields that hold it:

```ts
registerTool({
  type: "function",
  name: "draw_sketch",
  description: "Draws a small sketch in the reply.",
  category: "chat",
  access: "read-only",
  paths: ["*"],
  loadTier: "T0",
  permission: "auto",
  input: z.object({ label: z.string(), source: z.string() }),
  output: z.object({ ok: z.boolean() }),
  clientRenderable: { input: ["label", "source"] },
  handler: ({ source }) => ({ ok: source.length > 0 }),
});
```

- **`{ input: [...] }`** names fields the model writes. Their text arrives as `client_renderable_draft` events while the model writes it, when the reply streams.
- **`{ output: [...] }`** names fields the tool returns. They arrive once the call completes.

Each completed call sends one `client_renderable` event with the fields in `content`. `foldTurnEvents` turns the events into a `client-renderable` block, which your page draws; see [Draw what a tool makes](react/README.md#draw-what-a-tool-makes). The person gets the block with `tools.showData` on or off, and the `reply` guardrails read it as they read the reply's words.

**Draw it again.** A tool that names `input` fields also gets a `replaces` number from the model: `0` for a new item, or the number of one from the same reply. The new item takes the old one's place. If the new call fails, the last one that passed stays. An item belongs to its reply, so a later reply never changes it. Your handler gets the item as `ctx.renders`: its `number`, and `replaces`, the `callId` that first drew it, when this call draws it again. If you save what your tool draws, use it to change what you saved. The number itself is not in your handler's input, and your input schema cannot have a field named `replaces`.

Only a function tool can declare it, and not one that sets `background`.

### Ask the user

Use `ask_user_question` when the model needs a few answers from the user before it goes on, for example which plants a repotting plan covers and how much time the user has. The user answers them on one card instead of in a chat back and forth.

The model writes a card of up to 12 questions. Each question has a kind (`ASK_QUESTION_KINDS`): `textarea`, `select`, `scale`, `number`, `date`, `ranking`, `allocation`, `constraint_list`, or `media_upload`. The model reads what each kind is for and its rules in the tool's schema (`ask.kind_*` labels): a `select` takes one option, or any number with `multiple: true`, a `date` takes one day, or a start and an end with `range: true`, an option may carry a `description`, one line the user reads under it, and a `number`'s `placeholder` is a likely answer it takes. A `number` field shows that number, else 0, or `min` when 0 is out of range (`askNumberStart`). The call completes as awaiting the user (`awaiting_user_input`, kind `questions`), and the page shows the card at once. The model may go on with work that does not need the answers, and ends its reply when it is done. The user's answers arrive as their next turn.

Register the tool with `askUserQuestionTool`, and allow it on the profile like any tool:

```ts
import { askUserQuestionTool } from "@theoremjs/agents";

registerTool(
  askUserQuestionTool({
    kinds: { allocation: false, constraint_list: false },
    questions: { max: 6 },
  }),
);
```

Every setting is optional:

| Setting | What it does | Default |
| --- | --- | --- |
| `kinds` | Takes a kind away with `false`. The model's schema lists only the kinds that stay. | every kind |
| `questions` | `{ min, max }`: how many questions one call may ask. | 1 to 12 |
| `resolve` | One resolver per kind of id, so the model can name an option by an id (see below). | none |
| `agentDecides`, `somethingElse`, `skip` | Whether the user may leave a question to the model, answer in their own words, or skip the card. The card says which in `allows`. | `true` |
| `name`, `description` | The tool's name and what the model reads about it. The default description names "Something else" and "You decide" only when the card offers them. | `ask_user_question` |

An option can name one of your objects by id, such as a plant, instead of words. Give a resolver for that kind of id. The resolver gets the ids and the call's `ToolContext`, and returns what the user sees for each id that this user may see. An id it leaves out refuses the call, and the model reads why (`ask.unknown_ref`). The model cannot write the words of a resolved option. `returns` picks what the model reads back: its id only, by default.

```ts
declare const plantsOf: (keeper: unknown, ids: readonly string[]) => { id: string; label: string }[];

const askWithPlants = askUserQuestionTool({
  resolve: {
    plant: { resolve: (ids, call) => plantsOf(call.host, ids), returns: ["label"] },
  },
});
```

The model reads the card it wrote, and the fields each resolver `returns`. It never reads a resolved option's picture. `askResponseIssues` checks the user's answers against the card and what it allows. A `media_upload` answer names photos and videos of its own message by place (`{ attachment, slotId? }`, with `slotId` exactly when the question has slots): they go with the answers as the message's files, and the model sees them as it sees any message's files. `askResponseIssues` takes those files' types, and checks that each upload names a photo or video (`askUploadTakes`) once and that each file is named. `askResponseText` words them for the model with the `ask.*` labels; `askAnswerText` words one answer the same way. `askedIn(transcript)`, from `@theoremjs/agents/interface`, finds the card a conversation waits on, and `answersDraft` turns the answers into the user's next message. A page sends them with `chat.answer`; see [Answer a card of questions](web/README.md#answer-a-card-of-questions). `TheoremChat` draws the card in the composer's place, and every part of it can be replaced or restyled; see [Questions](react/README.md#questions).

---

## Guardrails

Theorem scans each piece of text according to where it came from.

| Trust | Source | Treatment |
| :--- | :--- | :--- |
| `trusted` | `identity.system`, written by you at startup | Passed through |
| `assembled` | `TurnRequest.system`, built by your code per turn | Full scan |
| `untrusted` | User text, history, options, attachments, steering, stage injections | Full injection and sensitive-data scan |

- **Coming in.** `guardrails.detect` finds prompt-injection phrasing, secrets, and personal data before the model sees them. By default it flags each one and the text goes in as written. Set a detector to `redact` to replace it with a placeholder, or to `block` to stop the turn.
- **Going out.** A **canary** is a secret token that Theorem hides in the system prompt. If the token appears in a reply, the prompt leaked, and the `canary_leak` detector reports it. The `prompt_leak` detector also reports a reply that repeats 12 or more words of the prompt. By default, both flag the leak and the reply goes out as written. Set them to `redact` or `block` in `guardrails.detect` to keep the leak from the user. When a check blocks a reply, `guardrails.blockedReply` decides what happens: the model rewrites it (`retry`) or the user gets a refusal (`refuse`).
- **Tool results.** Remote content is data. Theorem fences it, scans it, and asks the user before, or refuses, a call that changes something after a remote read when `guardrails.taint.afterRemoteRead` is set. `guardrails.taint.remoteDestination` gates a call that sends to an address only remote content named.
- **Network.** HTTP and MCP tools cannot reach private and metadata addresses by default. `guardrails.network.allowedHosts` names the hosts that may resolve to a private address, and `guardrails.network.allowPrivateNetworks` lifts the rule for local development.

The checks fail closed: a payload that cannot be scanned counts as a block. The guardrails have an adversarial corpus, fuzzing, and mutation tests. The corpus ships as `@theoremjs/agents/guardrails/testing`.

### Observability

`observability` writes OpenTelemetry-shaped trace records for turns, host tool calls, and live sessions to a destination that you register: JSONL, memory, or your own sink. Use `sampleRate`, `include`, and `scrub` to shape what it writes. `toOtlpJson` reshapes records for any OpenTelemetry backend.

---

## Providers

A profile's model can set `limits`: the points at which Theorem stops its calls, such as a deadline or a byte cap.
The `limits` that you pass to `runTurn` override them, one field at a time.
Theorem sets none of its own, so a limit that nobody sets is the provider's own. Retries share the deadline and byte budget.

A model call uses a **protocol**, a **provider** and a **binding**.
The protocol is the code for one API shape. The provider is data: an address, the protocols that it serves, and a sign-in.
The binding under `models` names the protocol, the registered provider ID, and the model.

| Provider | ID | Protocols |
| :--- | :--- | :--- |
| `anthropicProvider` | `anthropic` | `anthropicMessages` (text) |
| `geminiProvider` | `gemini` | `geminiInteractions` (text, image, speech), `geminiLive` (live), `geminiEmbeddings` (embedding) |
| `openRouterProvider` | `openrouter` | `openRouterOpenAi` (text, speech), `openRouterImages` (image), `openRouterTranscriptions` (transcription), `openRouterDecisions` (decision), `openRouterEmbeddings` (embedding) |
| `typesafeProvider` | `typesafe` | `systemOne` (decision) |
| `localProvider` | `local` | `openAi` (text, speech), `ollamaEmbeddings` (embedding), for a server such as Ollama |

Register providers before profiles. `registerProvider(provider, { id, connection, keySlot, fallbackKeySlot })` returns the registered provider.
`registerProfile` refuses a binding whose provider does not serve its protocol, or whose protocol has no endpoint for the profile type.
Put shared generation settings on the binding. Put protocol-specific settings in `options`. The protocol's schema validates them.

```ts
import { bearer, defineProvider, localProvider, openAi, registerProvider } from "@theoremjs/agents";
import { z } from "zod";

registerProvider(localProvider, { connection: { baseUrl: "http://127.0.0.1:11434/v1" } });

const gateway = defineProvider({
  id: "gateway",
  name: "Company gateway",
  description: "The chat gateway of the company.",
  connection: z.strictObject({ baseUrl: z.string() }),
  key: z.string().trim().min(1),
  authorize: bearer(),
  check: { protocol: openAi, path: "/models" },
  serves: (at) => [{ protocol: openAi, baseUrl: at.baseUrl }],
});
registerProvider(gateway, { connection: { baseUrl: "https://gateway.example/v1" }, keySlot: "gateway" });
```

Use `defineProvider` for a server that speaks a protocol that Theorem has. `bearer`, `header`, and `query` put the key on each request.
`check` names a GET that answers 2xx for a key that works and 400, 401 or 403 for one that does not. `checkKey(provider, { vault })` sends it once and returns a `KeyCheck`: `accepted`, `refused`, `unreachable`, `empty`, or `unchecked` for a provider with no `check`. The Anthropic, Gemini, OpenRouter, and TypeSafe providers have one.
Use `extendProtocol` for an API that nearly matches a protocol. Use `defineProtocol` for a new API shape.
A protocol never holds a key or an address. The kernel signs and sends each request.

### Supply credentials

Pass the vault in host options to `runTurn`, `runSession`, or `runDecision`.
Provider registrations name default credential slots. Bindings can override them with `keySlot` and `fallbackKeySlot`.
After a quota refusal (HTTP 429), the kernel retries once with the key in `fallbackKeySlot`, if the vault holds it.
The vault accepts strings, JSON credential objects, or asynchronous resolvers. The host owns credential caching and refresh.
Supply each slot as an own property of the vault. The runtime ignores inherited entries.

```ts
import { runTurn } from "@theoremjs/agents";

const events = runTurn(
  { profile: "support.agent", input: { text: "Why did the export fail?" } },
  { vault: hostKeyVault },
);
```

### Save continuation state

Keep portable conversation history when a protocol supplies native state.
A **checkpoint** contains versioned native state and identifies its covered history prefix.
Save the returned `providerState` checkpoint beside that history. Send both on the next request.
The kernel validates the checkpoint's protocol, provider, model, connection, key slot, version, and covered history.

On a mismatch, the kernel rebuilds from portable history and emits a `provider_state_rebuilt` warning.
Set `providerContinuation.history` to `provider` to resume from the checkpoint alone when the provider stores the conversation.
A failed or incomplete model step cannot authorize pending client tools.

See [the provider contract](https://github.com/masudl-hub/theoremai/blob/main/docs/contracts/providers.md) for the protocol and provider schemas and the operation boundaries.

---

## Documentation

Use the [Theorem docs](https://theorem.masudlewis.com/docs) for task procedures.

| Task | Chapter |
| --- | --- |
| Create an agent | [Getting started](https://theorem.masudlewis.com/docs/start) |
| Select a profile type | [Choosing a modality](https://theorem.masudlewis.com/docs/modalities) |
| Set instructions | [Setting the identity](https://theorem.masudlewis.com/docs/identity) |
| Connect models | [Binding models](https://theorem.masudlewis.com/docs/models) |
| Register tools | [Registering tools](https://theorem.masudlewis.com/docs/tools) |
| Declare input | [Declaring inputs](https://theorem.masudlewis.com/docs/inputs) |
| Declare output | [Declaring outputs](https://theorem.masudlewis.com/docs/outputs) |
| Set continuation and steering | [Setting turn behaviour](https://theorem.masudlewis.com/docs/turn-behaviour) |
| Set guardrails | [Setting guardrails](https://theorem.masudlewis.com/docs/guardrails) |
| Record traces | [Recording traces](https://theorem.masudlewis.com/docs/traces) |
| Replace wording | [Describing statuses](https://theorem.masudlewis.com/docs/statuses) |
| Run an operation | [Running a turn](https://theorem.masudlewis.com/docs/runner) |
| Add an interface | [Building the interface](https://theorem.masudlewis.com/docs/interface) |

---

## Public Entrypoints

Import from the narrowest entrypoint that has what you need. Each row gives the JSR name and the npm name.

| Entrypoint | Purpose |
| :--- | :--- |
| `jsr:@theoremjs/agents` / `@theoremjs/agents` | Main kernel API: profiles, schemas, runner, core types, provider constructors, declarative HTTP/MCP tool execution, `createMemoryToolExecution`. |
| `jsr:@theoremjs/agents/kernel` / `@theoremjs/agents/kernel` | Profile/turn types, tool catalog, `requireModelBinding`, thinking clamps over host model maps, OAuth 2.1 PKCE helpers (`createOAuthPkceFlow`, `exchangeOAuthPkce`, `refreshOAuthToken`), and `TURN_EVENT_PART_SCHEMAS`, the schemas of the event parts that a transcript block holds. |
| `jsr:@theoremjs/agents/providers` / `@theoremjs/agents/providers` | Protocols, first-party providers, provider definitions, sign-in helpers, and vault contracts. |
| `jsr:@theoremjs/agents/guardrails` / `@theoremjs/agents/guardrails` | Sanitization, canary/egress gates, public error mapping, inbound injection/sensitive-data primitives. |
| `jsr:@theoremjs/agents/guardrails/testing` / `@theoremjs/agents/guardrails/testing` | Adversarial corpus + fuzz helpers (test/harness only). |
| `jsr:@theoremjs/agents/guardrails/compile` / `@theoremjs/agents/guardrails/compile` | Compiles a host's own detector patterns (`compileDetect`) and says why a pattern is slow on hostile text (`slowPatternProblem`). It imports `refa`, so use it at build time or server startup, not in a Worker. |
| `jsr:@theoremjs/agents/observability` / `@theoremjs/agents/observability` | Trace sinks, trace record helpers and OTLP/JSON export. |
| `jsr:@theoremjs/agents/observability/jsonl` / `@theoremjs/agents/observability/jsonl` | Optional file sink (`jsonlSink`): daily rotating JSONL through `node:fs`, kept out of browser and Worker bundles. |
| `jsr:@theoremjs/agents/observability/openinference` / `@theoremjs/agents/observability/openinference` | Optional OpenInference usage names (reasoning tokens, cost) for Phoenix. |
| `jsr:@theoremjs/agents/observability/phoenix` / `@theoremjs/agents/observability/phoenix` | Optional: eval results as Phoenix span annotations. |
| `jsr:@theoremjs/agents/host` / `@theoremjs/agents/host` | Optional Deno HTTP helpers (`json`, status mapping, cutout mint flush). |
| `jsr:@theoremjs/agents/interface` / `@theoremjs/agents/interface` | Headless interface projection of a profile (transcript, composer, gates) that UI packages such as `@theoremjs/react` render. |
| `jsr:@theoremjs/agents/surface` / `@theoremjs/agents/surface` | Surfaces: the agent sees and works in a client's screen through two tools, `look` and `act`. Secrets reach the agent only as cards. |
| `jsr:@theoremjs/agents/cli` / `@theoremjs/agents/cli` | Profile inspection and stress-test CLI (`agents` binary on npm). `agents studio …` runs the studio the project installed. |
| `jsr:@theoremjs/agents/schema` / `@theoremjs/agents/schema` | Profile vocabulary and field catalog (closed unions, field metadata) for host UIs and docs; no Deno APIs. |
| `jsr:@theoremjs/agents/evals` / `@theoremjs/agents/evals` | Graders that read trace records and write their results as trace records through the same sink. |
| `jsr:@theoremjs/agents/conversation` / `@theoremjs/agents/conversation` | One reply at a time per conversation: the inbox contract your storage implements, the policy for what the model may be told now, and `runConversation`, which runs each reply under a hold. |
| `jsr:@theoremjs/agents/conversation/testing` / `@theoremjs/agents/conversation/testing` | The scenarios every conversation inbox must pass (`conversationScenarios`). Test only. |

The studio is a separate package, `@theoremjs/studio`. It is never part of the kernel package. Install it beside the kernel to open your project's agents in a local studio: `npm install -D @theoremjs/studio`, then `npx theorem-studio`. It needs Deno. The same package shows the studio as a screen in your own app, with one server handler. Its README has both.

`@theoremjs/agents`, `@theoremjs/web`, `@theoremjs/react`, `@theoremjs/studio`, and the [Swift package](https://github.com/masudl-hub/theoremai/blob/main/swift/README.md) ship together at one version. Install the ones you use at the same version. `@theoremjs/web` holds the server handlers and the browser client, with no UI framework. `@theoremjs/react` adds the React hooks and UI on top of it. Each version's changes, including what breaks and how to upgrade, are in [docs/releases](https://github.com/masudl-hub/theoremai/tree/main/docs/releases).

Internal files stay in the source for maintainability. Package consumers should use the public entrypoints above.


### Exported API

Open the block below to see every named export of the root barrel (`mod.ts`).

<details>
<summary>Every named export from the root barrel (<code>mod.ts</code>)</summary>

Named exports from the root barrel (same symbols hosts get from `@theoremjs/agents` /
`jsr:@theoremjs/agents`):

| Group | Symbols |
| --- | --- |
| Guardrails errors | `ERROR_KINDS`, `ErrorKind`, `ErrorCopy`, `ErrorCopies`, `errorKindSchema`, `errorCopiesSchema`, `TheoremError`, `TheoremErrorOptions`, `errorKind`, `publicError`, `toErrorEvent`, `describeError`, `isAbortError`, `throwIfAborted` |
| Network guardrails | `assertSafeUrl`, `fetchGuarded`, `dnsOverHttpsResolver`, `isLocalhostName`, `isPrivateOrLocalAddress`, `GuardedFetchOptions`, `ResolveHost`, `DnsOverHttpsOptions` |
| Guardrail vocabulary | `AdvisoryLevel`, `TrustLevel`, `GuardrailStage`, `Severity`, `GuardrailHit`, `Verdict`, `GuardrailAction`, `GuardrailContext`, `GuardrailEvent`, `guardrailEventSchema`, `OutboundPayload`, `Provenance`, `ToolOrigin`, `ScanText`, `BlockedReplySpec`, `BlockedReplyOnBlock`, `ResolvedBlockedReply`, `UrlAllow`, `NameAllow`, `UrlDetector`, `ResolvedAllow`, `ProfileGuardrailsSpec`, `HostGuardrailsSpec`, `NetworkGuardrailSpec`, `QuotaGuardrailSpec`, `ResolvedGuardrailPolicy`, `DecisionGuardrailsSpec`, `DecisionDisclosureEnforcer`, `DecisionDisclosureVerdict`, `SensitiveGroup`, `SensitiveSelection`, `SensitiveSwitches`, `GuardedToolText`, `TurnTaint`, `TaintGate`, `TaintAccessGates`, `TaintVerdict`, `TaintGuardrailSpec`, `TurnDestinations`, `TRUST_LEVELS`, `GUARDRAIL_STAGES`, `SEVERITIES`, `TOOL_ORIGINS` |
| Guardrail policy | `resolveGuardrailPolicy`, `BLOCKED_REPLY_ON_BLOCK`, `hitRules`, `EGRESS_RULES` |
| Tool boundary | `guardToolResult`, `guardToolFailureText`, `inspectToolArguments`, `toolCallEvent`, `wrapToolData`, `isRemoteOrigin`, `composeToolText`, `checkTaintGate`, `recordTaint`, `isTainted`, `isSuspicious`, `checkDestinationGate`, `turnDestinations`, `addGivenDestinations`, `addHistoryDestinations`, `addRequestDestinations`, `addResultDestinations`, `directives`, `advisoryLevel`, `DIRECTIVE_SIGNALS`, `Directive`, `DirectiveSignal`, `ADVISORY_LEVELS`, `TOOL_CLOSE`, `TOOL_ORIGINS`, `TAINT_GATES`, `InspectedToolArguments`, `textForScan`, `scanTextOf` |
| Quota | `QuotaSlotStatus`, `clientIp`, `quotaBusy`, `quotaExhausted`, `releaseSlot`, `resetSlots`, `skipQuota`, `takeSlot` |
| Labels | `LABEL_KEYS`, `LabelKey`, `ErrorLabelKey`, `CLIENT_LABEL_KEYS`, `ClientLabelKey`, `LabelOverrides`, `LabelParams`, `labelDefault`, `labelText`, `overrideLabels`, `resetLabels` |
| Sanitize | `sanitizeProjectId`, `sanitizeTurnRequest`, `sanitizeTurnRequestWithEvents`, `SanitizedTurnRequest`, `guardrailFromHits`, `guardrailFromVerdict`, `guardrailTurnEvent`, `projectGuardrailTurnEvent`, `hitFromSpan`, `projectGuardrailEvent` |
| Canary / egress | `mintCanary`, `bindCanary`, `wrapUserData`, `scanTextForCanaryLeak`, `scanTextForPromptEcho`, `PROMPT_ECHO_WORDS`, `redactCanary`, `OMIT_CANARY`, `createCanaryStreamGate`, `eventHasCanary`, `createCanaryGateSession`, `filterCanaryGatedEvents`, `CanaryGateResult`, `CanaryGateSession`, `CanaryStreamGate`, `GivenUrls`, `createOutboundProgressiveGate`, `createProgressiveYieldGate`, `createLiveOutboundGateSession`, `processLiveOutboundBatch`, `finalizeLiveOutboundTurn`, `abortLiveOutboundTurn`, `LiveHeldOutput`, `LiveOutboundBatchResult`, `LiveOutboundGateSession`, `ProgressiveYieldGate`, `ProgressiveYieldGateOptions`, `ProgressiveYieldResult` |
| Compaction | `compactedTurn`, `compactHistory`, `CompactionSplit`, `CompactionTokens`, `compactionMeter`, `compactionNeeded`, `resolveCompactionTokens`, `resolveHistoryTokens`, `shouldCompact`, `splitForCompaction` |
| Token estimate | `loadTokenEstimator`, `TOKEN_TEXT_ENCODING`, `TokenCount`, `TokenEstimator`, `sumTokens` |
| Runner | `runTurn`, `runSession`, `runDecision`, `runEmbedding`, `validateDecisionRequest`, `RunSessionOptions`, `SignInGatePolicy`, `LiveLines`, `LiveLine`, `LiveLineEnd`, `LiveLineEvent`, `LiveLineWork`, `LiveLineRole`, `RunDecisionOptions`, `DecisionError`, `prepareLiveInboundText`, `liveIngressEnabled`, `liveIngressEnabledFromSpec`, `liveIngressChannelDefault`, `hasAnyLiveIngress`, `assertLiveIngress`, `assertLiveIngressConfigured`, `LiveIngressChannel` |
| Attachments | `attachmentIssues`, `attachmentIssueCopy`, `attachmentIssueText`, `attachmentsRefused`, `assertTurnAttachments`, `base64Bytes`, `maxBytesForMime`, `requireMediaLimits`, `resolveMediaLimits`, `sanitizeCsvText`, `sanitizeTurnBlobs`, `embeddingMediaIssues`, `embeddingRules`, `AttachmentFacts`, `AttachmentRules`, `EmbeddingRules` |
| Catalog | `clampThinkingLevel`, `clampThinkingLevelForApiId`, `mediaChannelForMime`, `MediaInputChannel`, `mediaKindForMime`, `mimeAllowed`, `mimeEssence`, `modelEntryByApiId`, `requireModelBinding` |
| Schema | `PROFILE_FIELDS`, `PROFILE_GRAPH`, `PROFILE_TYPES`, `PROFILE_ID_MAX_CHARS`, `PROFILE_HANDLE_MAX_CHARS`, `EXTRA_FIELDS`, `REQUEST_FIELDS`, `API_EXPORTS`, `fieldMeta`, `catalogPathFor`, `DYNAMIC_FIELD_PARENTS`, `spineFacetsForProfileType`, `profileGraphFacet`, `ProfileGraphFacet`, `ProfileGraphFacetId`, `ProfileGraphEditor`, `ProfileGraphRole`, `THINKING_LEVELS`, `KEY_SLOT_NAME`, `isKeySlotName`, `MEDIA_INPUT_KINDS`, `MEDIA_INPUT_KIND_VALUES`, `MEDIA_WILDCARDS`, `ATTACHMENT_ACCEPT_MIMES`, `IMAGE_ATTACHMENT_ACCEPT_MIMES`, `VOICE_ACCEPT_MIMES`, `SUMMARY_MODES`, `STREAM_MODES`, `SPEECH_AUDIO_FORMATS`, `COMPACTION_METERS`, `COMPACTION_OUTCOMES`, `COMPACTION_TIMINGS`, `COMPACTION_WRITERS`, `TURN_STAGES`, `TURN_INJECT_STAGES`, `TURN_STOP_KINDS`, `CONTINUE_STOP_KINDS`, `PARTIAL_REPLY_MODES`, `PartialReplyMode`, `TOOL_GATE_KINDS`, `AWAITING_USER_INPUT_KINDS`, `AWAITING_USER_INPUT_STATUS`, `TOOL_LOAD_TIERS`, `TOOL_ACCESS`, `TOOL_PERMISSION`, `TOOL_TYPES`, `AUTH_UNAUTHENTICATED_POLICIES`, `HTTP_METHODS`, `STUDIO_AUTH_TYPES`, `TOOL_AUTH_TYPES`, `AuthUnauthenticatedPolicy`, `CustomToolType`, `HttpMethod`, `StudioAuthType`, `ToolAccess`, `ToolAuthType`, `ToolPermission`, `ToolType`, `LIVE_ACTIVITY_HANDLINGS`, `LIVE_START_SENSITIVITIES`, `LIVE_END_SENSITIVITIES` |
| Scope | `KernelScope`, `createKernelScope`, `defaultKernelScope`, `KernelRegistry`, `createKernelRegistry` |
| Profiles | `ProfileDefinition`, `ProfileDefinitionBase`, `TextProfileDefinition`, `ImageProfileDefinition`, `SpeechProfileDefinition`, `TranscriptionProfileDefinition`, `LiveProfileDefinition`, `HostProfileDefinition`, `DecisionProfileDefinition`, `EmbeddingProfileDefinition`, `ProfileRegistry`, `createProfileRegistry`, `clearProfiles`, `defineProfile`, `getProfile`, `hasProfile`, `listProfiles`, `registerProfile`, `registerProfiles`, `projectProfile`, `resolveTurn`, `pickModel`, `resolveTurnSystemPrompt`, `systemLinesProblem` |
| Tools | `ClientRenderable`, `ClientRenderableContent`, `ToolContext`, `ToolAccessByInput` (an access picked per call), `ToolCallCost`, `ToolCallUsage`, `LabelName` (a run's name for a value a label shows), `failedActivity` (a call's failed label, from its tool's labels and its input), `GateReference`, `gateReferenceSchema`, `ToolRegistry`, `assertToolSettings`, `createToolRegistry`, `registerTool`, `registerTools`, `invokeTool`, `invokeToolStep`, `runTool`, `runToolStep`, `RunToolStepRequest`, `SettledToolCall`, `ToolCallResult`, `ToolStepCallResult`, `GATE_DECISIONS`, `GateDecision`, `registerHarnessTools`, `getTool`, `hasTool`, `requireTool`, `listTools`, `resetTools`, `formatToolResult`, `formatToolFailureForModel`, `TOOL_FAILURE_CODES`, `ToolFailureCode`, `prepareTurnToolSnapshot`, `buildHttpToolTarget`, `executeHttpTool`, `executeMcpTool`, `parseMcpRpcResponse`, `isUnsupportedMcpProtocolError`, `MCP_PROTOCOL_VERSIONS`, `mcpRequestMeta`, `McpProtocolVersion`, `resolveToolAuth`, `credentialPlacement`, `withCredentialQuery`, `CredentialQuery`, `sealedCredentialHost`, `SealedSlot`, `SealedCredentialHostOptions`, `probeTool`, `ProbeToolOptions`, `ToolProbe`, `ToolProbeAnswer`, `ToolProbeTarget`, `uncheckedOutput`, `UncheckedOutput`, `ToolFailed`, `StatedToolFailure`, `McpRpcResponse`, `ModelToolResult`, `ToolStreamEvent`, `ToolStepEvent` (a step a function tool reports as it runs), `ToolStepDef` (a step's schemas and labels), `PageAnswer`, `PageFailure`, `pageFailureSchema`, `ToolMediaEntry` (one entry of an HTTP or MCP tool's media hook) |
| Ask the user | `askUserQuestionTool`, `askCardSchema`, `askResponseSchema`, `askResponseIssues`, `askUploadTakes`, `askResponseText`, `askAnswerText`, `askAnswered`, `askTakesSomethingElse`, `askNumberStart`, `ASK_QUESTION_KINDS`, `ASK_SOMETHING_ELSE_KINDS`, `ASK_ISSUE_CODES`, `ASK_MAX_QUESTIONS`, `ASK_SCALE_STOPS`, `AskUserQuestionConfig`, `AskUserQuestionToolDef`, `AskUserQuestionOutput`, `AskOptionResolver`, `AskResolvedOption`, `AskResolvedField`, `AskResolvedReadBack`, `AskCardInput`, `AskCard`, `AskAllows`, `AskAsked`, `AskQuestion`, `AskQuestionInput`, `AskQuestionOf`, `AskQuestionBase`, `AskQuestionKind`, `AskSomethingElseKind`, `AskOption`, `AskOptionInput`, `AskWrittenOption`, `AskRefOption`, `AskOptionImage`, `AskResponse`, `AskAnswer`, `AskAnswerOf`, `AskAnswered`, `AskAnsweredQuestion`, `AskAgentDecides`, `AskSomethingElse`, `AskAnswerValues`, `AskConstraints`, `AskDates`, `AskSentFile`, `AskUpload`, `AskIssue`, `AskIssueCode` — see [Ask the user](#ask-the-user) |
| Tool execution | `ToolBackground`, `ToolLive`, `LiveToolBehavior`, `LiveToolScheduling`, `LIVE_TOOL_BEHAVIORS`, `LIVE_TOOL_SCHEDULINGS`, `ToolBackgroundCall`, `ToolBackgroundHandle`, `ToolBackgroundService`, `ToolBackgroundSettled`, `ToolSteerReceipt`, `ToolSteerRefusal`, `ToolOperationReply`, `toolOperationReplySchema`, `BackgroundToolEvent`, `ToolExecutionCoordinator`, `createMemoryToolExecution`, `MemoryToolExecutionOptions`, `authorizeToolReplay`, `BeginToolOperationResult`, `ToolOperationClaim`, `ToolOperationIdentity`, `ToolOperationOutcome`, `ToolOperationUncertainty`, `toolOperationOutcomeSchema`, `SavedToolInvocation`, `savedToolInvocationSchema`, `toolInvocationHash`, `TerminalToolEvent`, `PageToolDispatch`, `PageToolExecution` |
| Structured | `SchemaRegistry`, `createSchemaRegistry`, `getStructured`, `registerStructured` |
| Stop / resume | `ProfileTurnBehaviourSpec`, `MediaTurnBehaviourSpec`, `ProfileTurnResumptionSpec`, `TurnContinueFrom`, `TurnStop`, `TurnStopKind`, `ContinueStopKind`, `StepLimitMode`, `CONTINUE_STOP_KINDS`, `AUTO_CONTINUE_DELAY_MS`, `DEFAULT_ALLOW_CONTINUE`, `DEFAULT_AUTO_CONTINUE`, `GenerationStopError`, `isContinueStopKind`, `isGenerationStopError`, `isResumeableStop`, `isUserCancelledStop`, `profileAllowsSteering`, `profileAllowsInject`, `profileTurnResumption`, `resendsFailedCalls`, `shouldAutoContinue`, `turnStopFromClientStreamEnd` |
| Stages (target foundation) | `TURN_STAGES`, `TURN_INJECT_STAGES`, `STAGE_AFFORDANCES`, `STAGE_AFFORDANCE_MATRIX`, `TOOL_GATE_KINDS`, `AWAITING_USER_INPUT_KINDS`, `AWAITING_USER_INPUT_STATUS`, `applyStageResult`, `awaitingUserInputSchema`, `toolGateSchema`, `isTurnStage`, `isTurnInjectStage`, `isToolGateKind`, `isAwaitingUserInput`, `stageAllowsAffordance`, `stageEventFields`, `profileAllowsInject`, `StageAffordance`, `StageContext`, `StageResult`, `StageFailureRewrite`, `StageMutate`, `StageMutateSubject`, `StageHandler`, `StageApplyInput`, `StageApplyOutput`, `StageApplyWarning`, `StageApplyWarningCode`, `StageEventExtra`, `AwaitingUserInput`, `ToolGate` — contract [`docs/contracts/stages.md`](https://github.com/masudl-hub/theoremai/blob/main/docs/contracts/stages.md) |
| Turn events | `TURN_EVENT_SCHEMAS` (each kind's schema, for a wire parser), `turnEventSchema`, `ToolOutputPart` and `toolOutputPartSchema` (a tool's output parts: what the model reads, what is sent, and references), `turnHistoryMessageSchema`, `turnToolSnapshotSchema`, `reasoningPartSchema`, `historyHash`, `turnDoneOf`, `keptReply` (a turn's events without the replies a retry threw away), `z` (the zod these schemas are built with; compose them with it, since two copies of zod do not mix) — the event types themselves come through `export type *` from `src/kernel/types.ts` |
| Observability | `memorySink`, `noopSink`, `readTraceparent`, `writeTrace`, `buildRecord`, `traceRecordSchema`, `contentOf`, `inlineContent`, `toOtlpJson`, `startTrace`, `traceContent`, `traceBytes`, `traceJson`, `registerTraceDestination`, `requireTraceDestination`, `getTraceDestination`, `listTraceDestinationIds`, `clearTraceDestinations`, `isTraceSink`, `resolveTraceWriter`, `resolveObservabilityPolicy`, `traceSpanMeta`, `traceAttributeMeta`, `traceEventMeta`, `traceEventAttributeMeta`, `TRACE_ATTRIBUTE_GROUPS`, `TRACE_STATUS`, `TRACE_FIELDS`, `TRACE_SPAN_TYPES`, `TraceSpanMeta`, `TraceSpanType`, `TraceAttributeMeta`, `TraceEventMeta`, `TraceOptionMeta`, `TraceAttributeGroup`, `TraceValueFormat`, `TraceRecord`, `TraceSink`, `TraceWriteContext`, `TraceSpan`, `TraceSpanEvent`, `TraceSpanKind`, `TraceSpanLink`, `TraceSpanStatus`, `TraceAttributes`, `TraceAttributeValue`, `TraceContent`, `TraceBytes`, `TraceJson`, `TraceTree`, `SpanHandle`, `SpanOptions`, `SpanLinkInput`, `TraceClock`, `ProfileObservabilitySpec`, `ResolvedObservabilityPolicy`, `ResolvedTraceInclude`, `ResolvedTraceScrub`, `TraceIncludeSpec`, `TraceScrubSpec`, `ScrubSwitch`, `ResolvedScrubSwitch`, `OtlpTraceRequest`, `OtlpSpan`, `OtlpKeyValue`, `OtlpAnyValue` (file sink: `@theoremjs/agents/observability/jsonl` → `jsonlSink`, `JsonlSinkOptions`) |
| Providers | `registerProvider`, `getProvider`, `listProviders`, `listProtocols`, `createProviderRegistry`, `defineProvider`, `Provider`, `ProviderDefinition`, `Registration`, `RegisteredProvider`, `ProviderRegistry`, `anthropicProvider`, `geminiProvider`, `openRouterProvider`, `typesafeProvider`, `localProvider` |
| Provider sign-in | `bearer`, `header`, `query`, `Authorize`, `Signer`, `Outgoing`, `Serve`, `endpointUrlSchema` |
| Protocols | `defineProtocol`, `extendProtocol`, `carriesTo`, `modelOptions`, `anthropicMessages`, `geminiInteractions`, `geminiLive`, `geminiEmbeddings`, `openAi`, `openRouterOpenAi`, `openRouterImages`, `openRouterTranscriptions`, `openRouterDecisions`, `openRouterEmbeddings`, `ollamaEmbeddings`, `systemOne`, `Protocol`, `ProtocolDefinition`, `ProtocolExtension`, `ExtensionBodyAt`, `ExtensionReader`, `ModelProfileType` |
| Protocol operations | `ProtocolContext`, `ProtocolOperations`, `ProtocolRequest`, `ProtocolSession`, `ProtocolSocket`, `ProtocolEvent`, `ProtocolContentEvent`, `SendInit`, `UpstreamFailure`, `Continuation`, `DecisionCall`, `EmbeddingCall`, `LiveToolResult`, `callProtocol`, `ProtocolCall`, `CallSetup` |
| Model bindings | `ModelBinding`, `DecisionModelBinding`, `modelBindingSchema`, `decisionModelBindingSchema`, `commonModelSettingsSchema`, `keySlotSchema`, `checkBinding`, `keySlotsOf`, `RuntimeAbilities` |
| Provider data | `JsonValue`, `JsonObject`, `jsonValueSchema`, `jsonObjectSchema`, `PriceTable`, `ModelPrice`, `Rates` |
| Provider vault | `ProviderHostOptions`, `KeyVault`, `KeyCredential`, `CredentialContext`, `CredentialResolver`, `OpenWebSocket`, `plainWebSocket`, `checkKey`, `KeyCheck` |
| Provider output | `ProviderCheckpoint`, `ProviderWarning`, `ProviderStateRebuilt`, `ProviderContinuationPolicy`, `providerCheckpointSchema`, `providerWarningSchema`, `providerContinuationSchema` |
| Provider limits | `ProviderLimits`, `providerLimitsSchema`, `TIMER_MAX_MS` |
| Re-exported whole | Everything that `@theoremjs/agents/providers` exports. Its contract lists each name. |
| Message parts | `UserPart`, `UserRef`, `RefText`, `refIdText`, `textOfParts`, `messageParts`, `userPartSchema` |

</details>

Kernel types that the root barrel re-exports follow `export type *` from `src/kernel/types.ts`. For the detail behind them, read the [kernel contract](https://github.com/masudl-hub/theoremai/blob/main/docs/contracts/kernel.md).


## Package Boundary

Use this section to see what Theorem will not do, so that you know what your application must own. The rule is: **the host decides, Theorem runs.** Theorem is ready for host applications while these statements stay true:

```toml
[boundary]
# Rule: "Host decides, Theorem runs."
profiles_in_package = false
demos_in_package = false
env_files_in_package = false
ambient_secret_reads = false
business_logic_in_kernel = false
unownable_user_or_model_copy = false
provider_keys_host_owned = true
protocols_hold_keys = false
trace_sinks_host_injected = true
live_sessions = "registered provider via runSession; host owns mic, camera, and playback"
session_memory_in_kernel = false
```

**Facts and policy.** Provider wire shapes, protocol metadata, and price tables may ship in `@theoremjs/agents/providers`, and only there, as `anthropicMessages` and `anthropicProvider` do: the kernel makes no claim about a provider or a model. Product policy may not ship: prompts, personas, end-user copy, demo apps, and channel behaviour. Every string that a user or a model reads is either supplied by the host or is an overridable default in the kernel labels (`overrideLabels`). Behavioural defaults are typed profile-schema fields. Optional packages, such as `studio/`, are inert extras. If you delete one, no kernel behaviour changes.

**Peer.** The package has one peer dependency: `zod` 4.6.6 or later. Your application installs it, and the package builds its schemas with that copy.

Four properties are invariant. Where a test or a lint checks one, the table names it.

| Id | Property | Check |
| --- | --- | --- |
| P1 | No ambient authority — construct with every Deno permission denied | `tests/kernel/zero-permission-import.test.ts` |
| P2 | No unownable words — user/model-visible strings are host-suppliable or labels defaults | labels + full-tree `scripts/docs-truth/copy-lint.mjs` + two-hosts test |
| P3 | No buried policy — behavioral defaults are declared profile-schema fields | `PROFILE_FIELDS` / schema |
| P4 | Inert extras — optional entrypoints removable without behavior change | publish-bundle gate excludes `studio/` |

Provider definition and registration validate without opening transport (`src/kernel/protocols/provider.ts`). A protocol never holds a key, a key slot, or a base URL. The kernel signs each request with the registered provider's sign-in. A protocol that extends another, as `openRouterOpenAi` extends `openAi`, has its own id, and a binding names the one its provider serves.

Domain rules, delivery policy, product copy, database access, and session memory belong in your application, not in Theorem.


## Contributing

To change Theorem, please read [CONTRIBUTING.md](https://github.com/masudl-hub/theoremai/blob/main/CONTRIBUTING.md).

## License

MIT License. Copyright (c) ORCHID AI LLC.

```theorem-evidence
{
  "sections": {
    "Architecture": {
      "supports": [
        { "kind": "source", "path": "src/kernel/engine/runner/mod.ts" },
        { "kind": "contract_test", "path": "tests/kernel/theorem.test.ts" }
      ]
    },
    "Profile types": {
      "supports": [
        { "kind": "source", "path": "src/kernel/schema.ts" },
        { "kind": "contract_test", "path": "tests/docs/readme.test.ts" }
      ]
    },
    "Guardrails": {
      "supports": [
        { "kind": "source", "path": "src/guardrails/types.ts" },
        { "kind": "contract_test", "path": "tests/docs/readme.test.ts" }
      ]
    },
    "Providers": {
      "supports": [
        { "kind": "source", "path": "src/providers/mod.ts" },
        { "kind": "contract_test", "path": "tests/docs/readme.test.ts" }
      ]
    },
    "Public Entrypoints": {
      "supports": [
        { "kind": "config", "path": "deno.json" },
        { "kind": "source", "path": "scripts/docs-truth/export-drift.mjs" },
        { "kind": "contract_test", "path": "scripts/docs-truth/export-drift.test.mjs" }
      ]
    },
    "Package Boundary": {
      "supports": [
        { "kind": "source", "path": "src/providers/mod.ts" },
        { "kind": "source", "path": "src/guardrails/labels.ts" },
        { "kind": "contract_test", "path": "tests/kernel/two-hosts-boundary.test.ts" },
        { "kind": "contract_test", "path": "tests/kernel/zero-permission-import.test.ts" }
      ]
    }
  }
}
```
