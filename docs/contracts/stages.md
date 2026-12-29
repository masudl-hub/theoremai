# Turn stages (target contract)

**Status: target — slices 1–3 on branch.** Locked design replacing steer
barriers and overlapping tool pre-gates. **Foundation + text `runTurn` + tool
execute + live cycle/`executeTool` + studio `onStage` inbox + react
`gated*` (pause aliases removed) landed on branch.** **No dual API** on a
released line: stages are not “shipped” until `kernel.md` matches this file on
the release cut.

## Export (target)

| Foundation | Landed |
| --- | --- |
| `TURN_STAGES` / inject stages / gate kinds / awaiting unions | landed |
| `STAGE_AFFORDANCE_MATRIX` / `applyStageResult` / parsers | landed |
| `TurnRequest` / `SessionRequest` / `InvokeToolRequest.onStage` types | landed |
| Text `runTurn` `pre_turn` / `post_tool` / `post_step` / `before_end` / `post_turn` | landed |
| Text barriers, the steer handler and `barrier` events deleted from API | landed |
| `pre_tool` deny/confirm/mutate execute cutover | landed |
| Tool `preTool` replaced the old can-execute check, `preflight` and `interactive` | landed |
| `ask_user` awaiting completion; gate vs deny wire | landed |
| Interface gated/awaiting split (text) | landed |
| Live profile `allowSteering`; cycle `idle`\|`open`; `LiveSession.executeTool` | landed |
| Studio steer inbox via `onStage` (inject-capable stages only) | landed |
| React / interface `gated*` only (`paused*` removed; no aliases) | landed |
| Cancelled `done` + `post_turn` for AbortSignal (not only stage abort) | landed |

Slice 1 removed: the turn steer barrier constants and types, the steer handler, `barrier` events.
Slice 2 removed: the can-execute check, `preflight`, `interactive` tool config; pause fiction for
confirm/permission/auth (`phase: 'gate'` + `stop.kind: 'gate'`). `ask_user` completes with
`awaiting_user_input`. Slice 3: live stages + `executeTool` + studio `onStage`
+ full `paused*` → `gated*` cut (no aliases).

## Ownership

| Concern | Owner |
| --- | --- |
| Stage timeline + affordance application | Kernel (`runTurn`, `runSession`, tool execute) |
| UI for awaiting / confirm / auth | Host |
| Tool-result projection | Kernel — not a stage ([`TOOL_RESULT_FIDELITY.md`](../TOOL_RESULT_FIDELITY.md)) |
| `GUARDRAIL_STAGES` | Guardrails — different enum; never alias to turn stages |

## Abstraction

A **stage** is a named timeline moment where:

1. the runner emits `{ type: 'stage', stage, … }`,
2. the registered `onStage` handler runs (open host code),
3. the kernel applies returned **affordances** only.

Stages name **when**. Affordances are what theorem applies to the turn — not a
ceiling on host side effects.

---

## Stages

| Stage | Fires | Inject? | Other affordances |
| --- | --- | --- | --- |
| `pre_turn` | Once per user turn / live utterance cycle, before model work for that cycle | if inject allowed | `abort`, `promote`, `demote` |
| `pre_tool` | Per `callId`, after chosen, before body | no | `deny`, `confirm` (gate), `mutate`, `waitFor`, `abort`, `promote`, `demote` |
| `post_tool` | Per `callId` that became a step (except the calls the [pipeline](#tool-execute-pipeline-frozen-order) says do not settle in the turn), after the body (success / fail / awaiting) or after the kernel refused the call before its tool had it, before the terminal `tool` event. For a call past its reply this is the real end, and `inject`, `abort`, `end`, `promote`, and `demote` are removed ([background tool calls](./kernel.md#background-tool-calls)) | if inject allowed | `deny`, `mutate`, `labelFailed`, `abort`, `end` (text turns), `promote`, `demote` |
| `post_step` | Text turns only. Once a step, after every call of the step settled, when the model takes another step: not after a step stopped, gated or ended, nor after the last step `maxSteps` allows. Before the step's steers and late results land | no | `context`, `promote`, `demote` |
| `before_end` | About to end the turn / utterance cycle; host may extend | if inject allowed | `abort`, `promote`, `demote` |
| `post_turn` | After cycle-ending `done` | **never** (ignored) | observe only |

### Frozen types

These shapes are **frozen** for slice 1. Do not “add fields as we go.”

```ts
type TurnStage =
  | 'pre_turn'
  | 'pre_tool'
  | 'post_tool'
  | 'post_step'
  | 'before_end'
  | 'post_turn';

/** Confirm-to-run / permission / sign-in / page gate; not awaiting. */
type ToolGate =
  | (ToolGateBase & { kind: 'confirmation' | 'permission' | 'page' })
  | (ToolGateBase & { kind: 'auth'; authChallenge: ToolAuthChallenge });

interface StageContext {
  stage: TurnStage;
  /** 1-based provider/model step index within the current attempt (text). Live: utterance cycle index starting at 1. */
  step: number;
  history: readonly TurnHistoryMessage[];
  /** Opaque host slot from TurnRequest / SessionRequest / InvokeToolRequest — never traced. */
  host?: unknown;
  callId?: string;
  tool?: string;
  /** The call's input. post_tool has it for a call refused before it ran too, input that failed its schema included. */
  input?: unknown;
  /** pre_tool in a turn's step: every call the model made in the step, in its order, as the host was shown it. */
  stepCalls?: readonly { callId: string; tool: string; input: unknown }[];
  /** post_step: every call the model made in the step, in its order, each settled. `failed` when it threw, was denied, or the kernel refused it before its tool had it. */
  settledCalls?: readonly { callId: string; tool: string; input: unknown; outcome: 'completed' | 'failed' }[];
  /** pre_tool: the user approved this call where it stopped, at its permission or a confirmation. A sign-in is not an approval. */
  approved?: true;
  /** pre_tool: what the turn had read from outside the host when the step began, the record guardrails.taint checks. A copy: changing it changes no check. Unset when it has read nothing. */
  taint?: { readonly sources: readonly Readonly<Provenance>[]; readonly suspicious: readonly Readonly<GuardrailHit>[] };
  /** True when the call settled without running the body: refused before its tool had it, failed its schema, denied, or gated. */
  callNotStarted?: boolean;
  /**
   * post_tool: how far the call got. `tool`: its tool's own checks had it (its schema, its
   * permission, pre_tool), and it may have run. `early_failure`: the kernel refused it before any
   * of them (or the call store failed as the kernel looked it up), so no tool ran; `failure` names why, `callNotStarted` is true, and `outputRaw`,
   * `outputForModel` and `activityPast` are absent.
   */
  reached?: 'tool' | 'early_failure';
  outputRaw?: unknown;
  /** post_tool: outputRaw as the model reads it, without the fields marked exposeToModel: false. Absent when the call failed or the tool is hidden from the model. */
  outputForModel?: unknown;
  outputModel?: ModelToolResult;
  /** post_tool: the tool's past activity label, filled from the input and outputRaw. */
  activityPast?: string;
  /** post_tool: the tool's failed activity label, filled from the input. */
  activityFailed?: string;
  /** post_tool: what the approval card says the call wants to do (the tool's `labels.request`, filled from the input). Absent when the tool has no `request` label or a placeholder has no value. */
  request?: string;
  failure?: ToolFailure;
  /** True when outputRaw/status is awaiting_user_input completion. */
  awaiting?: boolean;
  stop?: TurnStop;
  gate?: ToolGate;
  /**
   * before_end on text: the answer the model just wrote, before any guardrail verdict on it and
   * not yet in `history`. Its last step wrote no text when no message here carries any.
   */
  reply?: readonly TurnHistoryMessage[];
  /**
   * before_end on text: the tools the loop guard has closed (`tools.loopGuard.toolFailures`), so the
   * model cannot call them if the turn goes on. Unset when none is.
   */
  closedTools?: readonly ToolId[];
}

interface StageResult {
  inject?: TurnHistoryMessage[];
  /** Names this inject; the stage event recording it landing carries it, with its messages, in `injected`. */
  injectId?: string;
  /**
   * Several injects, each under its own id, in place of `inject` and `injectId`. They land
   * together, in order. `released` applies to them all.
   */
  /** `host` is the app's own values for the inject, a JSON object. The kernel carries it and never reads it. */
  injects?: { id: string; messages: TurnHistoryMessage[]; host?: JsonObject; userParts?: UserPart[] }[];
  /**
   * With `inject`, at `post_tool` or `before_end` on text: how many characters of the attempt's
   * reply text the user already has. The rest is a draft: it leaves the turn history and the
   * reply when the inject lands. Left out, the user has all of it.
   */
  released?: number;
  /**
   * Every stage but post_turn: tools the model may call from its next step. Only a T2 tool among
   * the turn's gated tools goes on the list; any other id is left out. It needs no inject.
   */
  promote?: ToolId[];
  /**
   * Every stage but post_turn: tools to take off the model's list. Only a T2 tool comes off. A
   * tool named in both lists comes off.
   */
  demote?: ToolId[];
  abort?: boolean | { reason?: string };
  /**
   * pre_tool: refuse the call. post_tool: replace the result with this failure. `details`, a JSON
   * object, become `failure.details`; details that are not one are a `deny_invalid` warning, and
   * the call is still refused, without them.
   */
  deny?: { code?: string; message?: string; details?: Record<string, unknown> };
  /** pre_tool only — request confirm/permission gate (not ask_user_question). Once the user grants it, the call's resume asks nothing more. */
  confirm?: true | { summary?: string };
  /**
   * pre_tool: `{ input }` replaces the input. post_tool on a completed call: `{ output }` replaces
   * the raw output. Both validate again. post_tool on a failed call: `{ message, details }`, one or
   * both, replaces `failure.message` (not blank) and `failure.details` (a JSON object). What is left
   * out stays, and so do the code and kind.
   */
  mutate?: { input: unknown } | { output: unknown } | { message?: string; details?: Record<string, unknown> };
  /** post_tool only: the call completed, but the terminal event shows its failed label. */
  labelFailed?: true;
  /** pre_tool only: call ids from `stepCalls` that must settle before this call's body starts. */
  waitFor?: string[];
  /** post_tool on a text turn only: the turn ends once the step's calls settle. */
  end?: true;
  /** post_step only: the host's new context, read by the model's next step. */
  context?: { server: unknown };
}

type StageHandler = (
  ctx: StageContext,
) => StageResult | undefined | Promise<StageResult | undefined>;
```

**Affordance matrix (invalid combinations are no-ops with a host-visible
`stageWarnings` follow-up on a `stage` event — not silent drop):**

| Affordance | `pre_turn` | `pre_tool` | `post_tool` | `post_step` | `before_end` | `post_turn` |
| --- | --- | --- | --- | --- | --- | --- |
| `inject` | yes* | no | yes* | no | yes* | no |
| `abort` | yes | yes | yes | no | yes | no |
| `deny` | no | yes | yes | no | no | no |
| `confirm` | no | yes | no | no | no | no |
| `mutate` | no | yes | yes | no | no | no |
| `labelFailed` | no | no | yes | no | no | no |
| `waitFor` | no | yes | no | no | no | no |
| `end` | no | no | yes† | no | no | no |
| `context` | no | no | no | yes | no | no |
| `promote` / `demote` | yes‡ | yes‡ | yes‡ | yes | yes‡ | no |

\*Only when `profileAllowsInject` / session inject gate is true; otherwise no-op.
†Only in a text turn's tool step. A live session or `invokeTool` has no turn for it to end: `end` warns `end_not_allowed` there.
‡An image or speech turn takes one model step, so both warn `tool_list_not_applied` there. For what a live call cannot do, see [`promote` and `demote`](#promote-and-demote).

### Attach points (locked)

| Surface | Handler | Stages |
| --- | --- | --- |
| `TurnRequest.onStage` | Required for inject; optional otherwise | All six on text; image/speech emit stages but inject never allowed, and have no `post_step` |
| `SessionRequest.onStage` | Set once at `runSession`; immutable for session life | Every stage but `post_step` on live cycles + tool executes |
| `InvokeToolRequest.onStage` | Optional | `pre_tool` / `post_tool` only |
| `LiveSession` | **No** way to set a handler later — avoids mid-session races | — |

If both `InvokeToolRequest.onStage` and an ambient turn/session handler exist,
**both** run at tool stages: tool-local ambient first is N/A; order is
**tool `preTool` → request `onStage` → turn/session `onStage`**.

To give a turn two handlers, join them: `stageHandlersInOrder(first, second)` from
`@theoremjs/agents/kernel`. Each result is applied on its own, so what both inject lands, in order.
When the first returns `abort` or `end`, the second is not asked at that stage.

A handler that throws applies nothing, and the turn or session yields one `hook_failed`
event. At `pre_tool` it also fails the call (`failure.code: 'hook_failed'`), and no
later handler runs: the call cannot go on unapproved. At any other stage the turn
goes on. See [kernel.md](./kernel.md#host-hook-crashes).

Every stage run records one `theorem.stage` span event —
`{ stage, affordance, hook_ms?, warnings? }` — on the span it belongs to:
turn stages on the `invoke_agent` root, Live cycle stages on the session root,
`pre_tool` / `post_tool` on that call's `execute_tool` span. `affordance` lists
what the handlers applied (`inject`, `abort`, `deny`, `confirm`, `mutate`, `labelFailed`, `waitFor`, `end`, `context`, `promote`, `demote`;
`[]` when nothing, or no handler ran); `hook_ms` is present only when handlers
ran; `warnings` lists warning codes. See
[observability.md](./observability.md#trace-records).

### Inject application (every inject site)

1. Reject inject when inject gate is false (no-op).
2. Drop any inject message with `role: 'tool'` (same as today).
3. Run the same sanitize path as today’s steer injects (`sanitizeHistory` +
   untrusted-input policy from the profile).
4. Text / Interactions: append to turn history, after the opening input; when
   `persistViaInteractionId` continues a stored interaction, the next model call
   sends them in its `continuation`: the history past `stateHistoryLength`.
5. Live: apply as live ingress only — **text** via `sendText` (or equivalent
   realtime text). **No** `TurnMediaRef` / history `parts` inject on live
   (live already refuses media refs). Other modalities out of scope for inject.
   An inject with any message live cannot send as plain text (`parts`, or no
   text) is refused whole with an `inject_invalid_messages` stage warning;
   none of it is written. A `system` message may carry `from: 'server'` to
   come to the model as the host's context, not its instructions, on text and
   live alike; a profile whose `inputs.context` does not list `server` drops
   that inject with the same warning. See
   [kernel.md](./kernel.md#host-client-boundary).
6. `before_end` on text: `StageContext.reply` is the answer the model just wrote, so a host can
   tell a turn about to end with no answer (no text in it) and inject to ask for one. A draft a
   detector goes on to stop is in it: the egress gate, not the host, answers that draft.
   `before_end` inject on text: the answer the model just wrote goes into turn
   history first, then the inject, and the step loop re-enters subject to
   **maxSteps** (see Budgets), so the model goes on from its answer. On live:
   schedule ingress; does not invent a fake model pull.
7. `released` on text (`post_tool` / `before_end`): the host says how much of
   the attempt's reply text the user already has. When that is less than all
   of it, the rest is a draft the user never got, and it leaves before the
   inject lands: from the text messages the model wrote this attempt (a message
   past the count goes; one across it is cut), from the reply the attempt gate
   reads, and from the reply. The stage event that reports the landing carries
   `released`, and `keptReply` cuts the reply there, so a host's final text is
   what the user has plus what the model writes next. Calls and tool results
   never drop. A value that is not a non-negative whole number warns
   `inject_released_invalid` and nothing drops. Live speaks as it goes, so it
   has nothing to drop and does not read `released`.
8. An inject can ask the model to act with a tool the turn did not open with.
   Return `promote` with it: the tool goes on the list before the model reads
   the message. The two apply apart from each other. See
   [`promote` and `demote`](#promote-and-demote).

**Reply text across model calls.** Each model call writes as if it starts the
message. When a call's first text follows reply text that ends without
whitespace, and the call itself starts without whitespace, the host gets a
blank line (`\n\n`) before it. Turn history keeps what the model wrote, so a
provider checkpoint still covers it. Structured replies get no blank line.

**Reporting a landed inject.** A handler names its inject with `injectId` (a
non-empty string; anything else refuses the inject whole with an
`inject_id_invalid` warning, as does an `injectId` without an `inject`). A
handler with several things to tell returns `injects`, a list of
`{ id, messages }`. They land together, in the order given, and the stage event
names each one. An entry with a blank id, an id another entry has, or messages
that are not usable refuses all of them, with a warning. So does `injects`
together with `inject` or `injectId`. An empty list injects nothing. An entry
can carry `host`, a JSON object of the host's own values, such as the id of
the record the message came from. The stage event's `injected` entry carries
it, and so does each transcript block made from that inject. A `host` that is
not a JSON object refuses all the injects with an `inject_host_invalid`
warning. An entry that is a person's message with refs can carry
`userParts`, that message's [typed parts](./kernel.md#typed-message-parts).
The `injected` entry and the person's transcript block carry them, with their
text redacted as the message is. Parts that are not text and refs refuse all
the injects with an `inject_user_parts_invalid` warning. An entry that is the
person's answers to a card of questions can carry `answers`, the typed
response; its messages hold them in words. The `injected` entry and the
person's `user-text` block carry them. A value that is not a response refuses
all the injects with an `inject_answers_invalid` warning. Where
the messages land in the conversation — not when the handler returns — the
kernel emits `{ type: 'stage', stage, callId?, toolName?, injected: [{ id, messages, host?, userParts?, answers? }] }`
naming the injects that landed at that stage, each with the messages it added as the model reads
them (after the `injected` guardrails), and `released` when a draft
dropped (see 7). An inject that never lands (a
live cycle that aborts first, a refused live inject) is never reported, so a
host that sent it knows to send it again. Unnamed injects land unreported.

### `end`

- At `post_tool` on a text turn, `end: true` ends the turn once every call of
  the step has settled. Each call keeps its own result and its own `post_tool`;
  an inject still lands in the history, but no model step reads it. The model
  takes no further step, `before_end` does not run, and steers stay waiting.
- The reply is what the model wrote before its calls. It is empty when the
  model wrote nothing before them.
- The reply still passes the checks every finished reply passes: the egress
  judge, the answer tool, a cut-off reply, and `outputs.validation`. A reply
  they refuse is retried like any other, and the retry is a new model step that
  `end` no longer holds; a `post_tool` must return `end` again to end it. With
  no retry left, the turn stops as that check says. A structured turn ended
  before it called the answer tool has no answer, so it is repaired or stops as
  `answer_missing`.
- `done` stops as `{ kind: 'completed' }` when the reply passes, then
  `post_turn` runs. A gate or an `abort` in the same step wins.
- Any other value warns `end_invalid`. Outside a text turn's tool step it warns
  `end_not_allowed`.

### `context`

Use `context` when a tool call changes what the host's context says, for
example a call that saves a new item while the context counts the items. The
model's next step then reads the new count, not the count from the start of
the turn.

- At `post_step`, `context: { server }` replaces the host's context in the
  turn's opening message, before the model's next step. When the opening
  message had no host context, the new one goes first in it.
- `post_step` runs once every call of the step has settled, so with
  `tools.parallel: true` a context built there sees what every call wrote.
  `settledCalls` names each call and whether it completed or failed. A call
  that replies before its body ends ([background tool
  calls](./kernel.md#background-tool-calls)) is settled at its reply: its
  outcome is that reply's, and its body may still be running.
- Only the `<turn_context from="server">` block changes. The page's context, the
  user's words and the opening message's files stay as they were.
- `server` is read as `input.context.server` is: the profile must list `server`
  in `inputs.context.from`, and the text must fit `maxChars`. A value that is
  not a string is sent as JSON. The guardrails then read it at the `context`
  boundary. A guardrail that blocks it refuses the turn.
- The swap does not land when the provider holds the conversation
  (`providerContinuation.history: 'provider'`), or when the run opened without
  a message of its own. A reply that goes on after an earlier run, sent with no
  `input.context`, opens without one. It warns `context_not_allowed` there.
- It warns `context_invalid` when the value is not `{ server }`, or when the
  profile does not take it from the host or it is over `maxChars`.
- When it lands, the turn emits `{ type: 'stage', stage: 'post_step',
  contextReplaced: true }`.
- The request is unchanged. What the host saves of the turn keeps the context it
  sent.

### `promote` and `demote`

Use `promote` to give the model a tool when something in the turn shows that it
needs one. Use `demote` to take a tool away when the model no longer needs it. For
example, when a picture search fails, promote the tool that makes a picture.

```ts
if (ctx.stage === 'post_tool' && ctx.tool === 'search_media' && ctx.failure) {
  return { promote: ['generate_media'] };
}
```

**Which tools.** Both lists take tool ids. Only a T2 tool among the turn's gated
tools goes on or comes off. The kernel leaves out any other id without a warning.
So a stage cannot give the model a tool that `tools.allow` or the turn's path
refuses, and it cannot remove a T0 tool. A live profile with neither
`tools.t1Policy` nor `tools.t2Loader` opens with every tool, and `demote` can take
off its T2 tools.

**When it applies.**

- The change applies from the model's next step. On a text turn, the calls the
  model already made in the step still run.
- The change lasts for the rest of the turn, or of the live call. The next turn
  starts from its own list.
- `demote` is not a ban. The loader or a later `promote` brings the tool back. To
  refuse a call, return `deny`.
- Neither list needs an `inject`. `turnBehaviour.allowSteering: false` stops
  injects only. When an `inject` beside the list does not land, the list still
  changes.
- The change applies when the call it ran for is denied, fails, or stops at a gate.
- A stage that returns `abort` changes no list.
- A background call changes the list at `pre_tool`. Its `post_tool` runs past its
  reply, when no turn reads the list, so both lists are removed there.

**When two results disagree.**

- In one result, and between the handlers of one stage, `demote` wins.
- Between two calls of one step, the change that applies last wins.

**A resumed call.** A call that stopped at a gate can run after its tool left the
list. The kernel does not check the load again on a resumed call, because the
model made the call while it had the tool. `tools.allow` still applies.

**A saved call.** A coordinator's saved outcome keeps the lists the call's stages
asked for, in `replay.toolLists`. A replay applies them again and runs no stage.

**On a live call.** A socket fixes its tools when it opens, so a new tool needs a
new socket. [Loading tools on a live call](./kernel.md#loading-tools-on-a-live-call)
says when it opens.

| Change | What the live call does |
| --- | --- |
| `promote` at `pre_tool` or `post_tool` | It reopens the socket after the reply ends. The call's answer goes to the new socket. |
| `promote` at `before_end` | It reopens the socket after the reply ends. |
| `promote` at `pre_turn` | It answers that turn first, then reopens the socket. The model has the tool from its next reply. |
| `promote` of a tool the socket still declares | It does not reopen. The model can call the tool at once. |
| `demote` | It refuses the tool at once with `not_loaded`, and does not reopen. The socket declares the tool until the next reopen. |

A live call cannot do two things. Each gives the warning `tool_list_not_applied`:

- Change a provider builtin.
- Promote a tool at `pre_turn` or `before_end` when the process that holds the
  socket does not have the tool in its registry. It can demote one.

**Reporting.** When the list changes, the kernel yields a second `stage` event for
that stage, before the call's terminal `tool` event:

```ts
{ type: 'stage', stage, callId?, toolName?, tools: { loaded, unloaded } }
```

`loaded` holds the declarations of the tools it put on the list. `unloaded` holds
the ids it took off. A promoted builtin has no declaration, so `loaded` does not
name it. When nothing changed, there is no event. `forClient` removes `tools` from
a visitor's copy.

A `promote` or `demote` that is not a list of non-empty ids warns
`tool_list_invalid` and changes nothing.

### `abort`

- Ends the turn (text) or the open cycle (live) with a cancelled `done`, then
  `post_turn`. `stop` is `{ kind: 'cancelled' }`, with `native` set to the
  stage's `reason` when it gave one. A host `AbortSignal` ends the same way.
- On every path, an abort at `pre_tool` or `post_tool` still settles the call:
  a call stopped before its body ran reads `session.tool_aborted` (a
  `cancelled` failure, also streamed as the call's `error` event) and fires
  `post_tool` with `callNotStarted: true`; a call whose body ran reads its own
  result. On live the model reads that answer, and running the call again is
  refused.

---

## Inject gate (`allowSteering` → `profileAllowsInject`)

| Profile type | Stage events | Inject allowed when |
| --- | --- | --- |
| `text` | always | `turnBehaviour.allowSteering !== false` (default true) |
| `live` | always | `turnBehaviour.allowSteering !== false` on **live** profiles (field added; default true) |
| `image` / `speech` | always | **never** (`allowSteering` remains omit-only / rejected) |
| `host` | `pre_tool` / `post_tool` only | **never** |

Rename in code is allowed (`profileAllowsInject`) if docs and exports update in
the same change. Semantics: **inject only** — never hides stage emission or
tool stages.

`SessionRequest` does not grow a second flag; live uses the profile field.

---

## Tool execute pipeline (frozen order)

Applies to function, HTTP, and MCP tools on every execute path
(`runTurn` tools, `invokeTool`, `LiveSession.executeTool`):

1. Allow / path / visibility / load-tier checks. A resumed call skips the
   load-tier check ([a resumed call](#promote-and-demote)).
2. `inspectToolArguments` / taint gate (**before** host stages).

A call refused at 1 or 2, or one the kernel cannot run (no tool takes its
name, the model filled host-only fields, a builtin, a tool type it has no
runner for, a failed T2 promotion in `invokeTool`), skips 3–11 and goes to 12
with `reached: 'early_failure'`, `callNotStarted: true`, its `failure` and its
`input`. Every other call reaches 12 with `reached: 'tool'`. No tool wrote an
early failure's text, so the failure guard does not read it, nor a `deny` or
`mutate` the host gives it: that text is the kernel's and the
host's own.

Every call that becomes a step and settles in the turn settles through 12
once, on every path. A call stopped before its body ran (a `pre_tool` abort, a gate that lapsed, a
store that failed as the call began) reads `reached: 'tool'` and
`callNotStarted: true`. A background call stopped or failed past its reply
reads `reached: 'tool'` and its failure. A store that fails as the kernel looks
the call up reads `reached: 'early_failure'`.

Some calls settle in 12, and then the kernel replaces their outcome. The host
read one outcome and the model reads another:
- A result larger than `maxOutcomeBytes`: 12 reads the result, the model reads
  `result_too_large`.
- A background call whose tool asks to wait past its reply: 12 reads
  `awaiting`, the model reads `awaiting_after_reply`.
- A background call stopped, or whose store failed, while 12 ran: 12 reads the
  result, the model reads the stop or the failure.
- A live call that another process ran with `invokeTool` and answered with a
  loader's answer the session refuses (its loaded and declared tools differ,
  or a declared tool does not load): 12 in that process reads the answer, the
  model reads the failure.

Some calls do not settle in this turn:
- A replayed call: its first run settled it.
- A call held or uncertain when the session or turn ends, and a call a shutdown
  stops with no reason: it stays uncertain until it is answered.
- A call whose run throws in the foreground (not a store failure): the turn
  ends with the error.
- A call the turn's `AbortSignal` stops (a host stop): the turn ends
  cancelled. A call already running is marked uncertain; a call not yet
  running ends with the turn.

3. Schema parse of input.
4. Declarative catalog `permission` (may → gate).
5. Auth readiness for HTTP/MCP (may → gate `kind: 'auth'`).
6. Tool `preTool?(input, ctx)` if registered (returns `StageResult`-compatible
   deny / confirm / mutate / void).
7. Host `onStage({ stage: 'pre_tool', … })` (request then turn/session).
8. Apply `mutate` → **re-parse** schema; fail → error settle. Then `waitFor` → hold
   the body until the named calls settle (see **Same-round batch rules**).
9. Body (function handler / HTTP / MCP).
10. T2 loader promotion when applicable (**before** projection).
11. `projectForModel` → guard (fence, redaction, provenance) → model result.
12. `onStage({ stage: 'post_tool', reached, outputRaw, outputForModel?, outputModel, activityPast?, activityFailed, failure?, awaiting? })`
    — `outputForModel` is `outputRaw` without the fields its schema marks
    `exposeToModel: false` ([kernel](kernel.md#output-fields-the-model-does-not-read)).
    `outputModel` is the guarded result. `activityPast` is the tool's past
    activity label filled from the input and `outputRaw`; it is absent when the
    call failed, the tool has no label, or a placeholder has no value.
    `activityFailed` is the tool's failed label, filled from the input as the
    model sent it; when the tool has none or a placeholder has no value, it is
    the labels' `tool.activity_failed` line naming the tool in words. `request`
    is the tool's `labels.request` filled the same way, on every call whether it
    ran, was declined or was refused; it is absent when the tool has no such
    label or a placeholder has no value. Apply
    `labelFailed` → the call stays `complete` with its result, and the terminal
    event's `activityPast` carries `activityFailed`: the host's way to say a
    call that ran did not do what was asked. Apply `deny` → the model gets that
    failure instead, with the deny's `details` when it gives them; apply `mutate { output }` → **re-validate** output schema,
    re-project, **re-guard**; fail → error settle. On a failed or unstarted call,
    apply `mutate { message, details }`, one or both → the failure keeps its code and kind,
    takes the new `message` and `details`, keeps the one left out, and goes through
    the failure guard again; the model's read-back, the `error` event, the stored
    outcome and the trace carry what is new. A host that gives each settled call a record puts the
    record's id here, for example
    `mutate: { details: { recordId } }`, spreading the old details in to keep them. The subject is
    fixed by the fire: `{ message }` or `{ details }` on a completed call, `{ output }` on a failed
    one, a `message` that is blank or not a string, `details` that is not a JSON object, and any `mutate` on the T2 loader
    (whose output drives the snapshot) are `mutate_invalid` warnings.
13. **One** terminal host event per `callId`, after the host had its say:
    `tool.phase: 'complete'` with the final raw output, or `tool.phase: 'error'`
    with the final failure and the failed label in `activityPast`. Hosts that rebuild history from events therefore
    never see a result the model did not get.
14. Record provider-facing tool result when this path is responsible for it.

**Builtins:** no local body and no `pre_tool`; provider-native builtin traffic
is not kernel-executed. A builtin call the kernel is asked to run is refused
(`not_loaded` or `provider_native`), and `post_tool` reads that refusal with
`reached: 'early_failure'`.

### Three different human waits (do not collapse)

| Kind | Wire | Provider tool result | Turn / cycle |
| --- | --- | --- | --- |
| **Gate** (permission / confirm-to-run / auth) | `tool.phase: 'gate'` + `gate: ToolGate`; stage `pre_tool` with `callNotStarted: true`; then **`done.stop.kind: 'gate'`** + `done.tools` snapshot | **None yet** | Honest **suspension** — generator ends; host must resume |
| **Deny** | `post_tool` (with `failure` + `callNotStarted: true` for a `pre_tool` deny or an early failure, or with the completed `outputRaw` for a `post_tool` deny) then `tool.phase: 'error'` + failure | **One** synthetic failure result for that `call_id` (required so Interactions/Live rounds do not deadlock) | Continues |
| **Awaiting user input** | Body **completes**; `tool.phase: 'complete'`; `awaiting: true` on stage; `post_tool` | **One** final result = awaiting payload | Turn may **truly** `done` (`completed` etc.); host UI orthogonal |

**Resume gate:** `invokeTool` with `resume: { granted: true }` (and credentials
for auth), same `callId` / snapshot rules as today’s permission resume — but
stop kind was `'gate'`, not `'tool'`. On live, `executeTool({ callId, decision:
'approve' })` (see below). After settle, host continues the model turn the same
way they do after today’s tool resume (a new `runTurn`; on live the session
is already open).

**Deny resume:** `resume: { granted: false }` (live: `decision: 'deny'` or
`'abandon'`) settles **without** running the body: failure event, `post_tool`
with `callNotStarted: true`, and (on live) one upstream tool response — same
honesty as `pre.kind === 'deny'`.

A gate stops with `stop.kind: 'gate'`, never `stop.kind: 'tool'`. The pause type
and the pause tool phase were removed with the fiction.

### `awaiting_user_input` payload (frozen)

A tool that needs the user's answers before the turn goes on returns this **as output**.
`ask_user_question` (`askUserQuestionTool`, kernel [Ask the user](kernel.md#ask-the-user-ask_user_question))
is the one Theorem ships; its schema is `awaitingUserInputSchema`. Other fields of the output
are allowed and ignored.

```ts
{
  status: 'awaiting_user_input';
  kind: 'questions';
  prompt: string; // non-empty
  card: AskCard; // the questions, every option resolved
  allows: AskAllows; // agentDecides, somethingElse, skip
}
```

- `projectForModel`: normal projection (`finding` from `tool.awaiting_user` with `kind` and
  `prompt`). `card` is marked `exposeToModel: false`, so the model reads its own call, not the
  resolved card.
- `exposeToModel: false` still stubs to `Completed.` (host keeps raw).
- Answers: **new user turn only** (queue if busy). Never a second provider
  result on the same `call_id`.

### Provider hard rule

First completed tool message for a given provider `call_id` / `tool_call_id`
is final. No second bind. Validated for Google Interactions, OpenAI-compat /
OpenRouter, AI SDK, Gemini Live tool responses.

---

## Completion

| Outcome | `before_end` | Cycle-ending `done` | `post_turn` |
| --- | --- | --- | --- |
| Normal complete / length / etc. | yes | yes | yes |
| Tools done incl. awaiting; host UI may still be open | yes | yes (`completed` / …) | yes |
| `stop.kind: 'gate'` | no | yes (`gate`) | yes — observe suspension |
| Live interrupt ending cycle | yes | yes (`interrupted`) | yes |
| Live reply withheld or refused | yes | yes (`filtered`) | yes |
| Deny mid-batch | no (not ending) | no | no — batch continues |
| Cancelled (abort affordance) | if ending | yes (`cancelled`) | yes |
| Ended (`post_tool` `end`) | no | yes (`completed`) | yes |

### Same-round batch rules

1. With `tools.parallel: true` the pending calls run **side by side**: each starts at
   once. Left out or false, they run **one at a time**, in the order the model made
   them. The batch ends when every call has settled (complete, error, gate or
   awaiting). Results and each call's `post_tool` inject are recorded in the order the
   model made the calls. Every call sees the visible tools as they stood when the
   step began, so a tool the `tools.t2Loader` loads can be called from the next step.

   `pre_tool` sees the step's calls in `stepCalls` and may answer `waitFor` with
   their call ids. The `waitFor` lists of all handlers are joined. The call's body
   starts once each named call has settled; how it settled is not looked at, and a
   gate is a settlement. A `confirm` holds the call at once, without waiting. An id
   that is not in the step fails the call (`wait_unknown`); outside a turn's step
   every id is unknown. A wait that can never end — on the call itself, on a call that
   waits for this one, or on one that runs after it one at a time — fails the call
   (`wait_cycle`), and so does every call whose own wait is part of that loop.

   A tool registered with `after: true` lets the model ask for this wait. Its input
   gains `after`, a list of tool names. At `pre_tool` the kernel turns each name into
   the ids of that tool's other calls in the step, joins them with `waitFor`, and takes
   `after` out of the input before the body runs. A name with no call in the step fails
   as `wait_unknown`. Outside a step, as in a live session, `after` waits on nothing.
   `registerTool` refuses `after` on a tool with its own `after` input, or an input that
   is not an object or a union of objects.
2. On **gate**: emit gate wire for that call; **do not** start its body;
   **continue** siblings — a gate holds only its own call, and a sibling that
   gates waits too. After the batch, end with `done.stop.kind: 'gate'` +
   snapshot. Every call of the batch carries the batch's `stepId` and
   `stepCallCount`, so the host records the batch as one assistant message when
   it resumes.
3. On **deny**: write synthetic failure result; `post_tool`; **continue**
   siblings.
4. On **awaiting / success / error**: `post_tool`; **continue** siblings.
5. After batch without gate, stop, or `end` → `post_step` once, then the step's
   steers and late results, then model follow-up or `before_end` as today.

### Repair

`pre_turn` once per user turn. `before_end` before every true end attempt
(including after egress/validation repair). Inject re-entry and repair each
consume the normal step / attempt accounting. A repair is the next user message
in turn history, so a `before_end` inject on the retry lands after it.

### Budgets

- **`maxSteps`:** `before_end` still fires when the step loop exits because the
  ceiling is hit. If the host `inject`s and another provider step would exceed
  `maxSteps`, **reject the inject** (no-op + warning); proceed to finalize.
- **Live:** no `maxSteps`; inject ingress is best-effort subject to session
  liveness.
- **Compaction `before`:** runs before `pre_turn`.
- **Compaction `after`:** attaches to terminal `done`, then `post_turn` sees
  that `done`. Compaction **child** turns do not fire the parent’s stages.
- **Live:** kernel compaction stages do not apply; provider context compression
  is out of band.

---

## Text `runTurn` map

| Stage | Trigger |
| --- | --- |
| `pre_turn` | After resolve / sanitize / compaction-before / canary bind; before first provider step of the turn |
| `pre_tool` / `post_tool` | Shared execute path. After a step's calls and their steers, the turn asks `TurnRequest.lateResults` ([kernel.md](./kernel.md#late-results)) |
| `post_step` | Once a step's calls settled, when the model takes another step (not after the last step `maxSteps` allows); before the step's steers and late results |
| `before_end` | No further autonomous work (no pending tools, or batch finished without gate); **before** egress/validation finalize. Inject or late results → the answer, then the inject, then the late results, join turn history and the step loop re-enters if under `maxSteps` |
| `post_turn` | Immediately after terminal `done` |

On a text turn the opening user input is already the last message of
`history` when `pre_turn` runs, with or without a handler
([kernel.md](./kernel.md)); image and speech turns keep it as the call input.

---

## Live `runSession` map

Same names. Cycle state `idle` | `open` on the session.

| Stage | Trigger | Site |
| --- | --- | --- |
| `pre_turn` | First ingress opening a cycle: first `sendText` / `sendVideo` / `sendAudio` / initial `input` after `idle`. Continuous audio: first chunk after idle only. Input sent during a cycle an interrupt ends: when it ends. A `wake()` that starts a turn, also in a cycle input opened that the model has not answered. What landed at `before_end`: as that cycle ends | Before socket write |
| `pre_tool` / `post_tool` | Inside `executeTool`. After each call settles and its answer is sent, the session asks `SessionRequest.lateResults` at `post_tool` | Session execute API |
| `before_end` | Cycle boundary (`interactionStatus: IDLE`, else `turnComplete`) or interrupt that will emit cycle-ending `done`; after batch known; after the reply's final verdict; before yield `done`. Then `SessionRequest.lateResults`. An inject or late results that land open the next cycle after `post_turn` | `events()` outbound path |
| `post_turn` | After that `done`; cycle → `idle` | Same |

`generation_complete` is not a cycle boundary: the `done` goes to the host and the cycle stays open until the verdict on the reply. A reply the verdict withholds or refuses ends the cycle with `stop: { kind: 'filtered', native: 'egress' }`. A bare `interactionStatus: IDLE` after the reply's `turnComplete` ends nothing new: it sends no `done`.

`sendContext` is not an ingress for this table: it opens no cycle, runs no `pre_turn`, and adds nothing to `StageContext.history`.

A live call reads injects at the `injected` boundary, as a turn does. A block sends none of the stage's injects, `injected` names none, and the call goes on. A `user` inject reaches the model inside `<user_data>`; a `system` inject reaches it as host words, outside the fence. Each `stage` event of a cycle a `wake()` started carries its `wake` id. See [Waking a live call](./kernel.md#waking-a-live-call).

**Barge-in / empty audio:** interrupt ends the cycle with `before_end` /
`interrupted` / `post_turn`, also after `generation_complete`. The `turnComplete`
that follows sends no `done`, only its `provider_checkpoint`, and ends no cycle: the
reply already ended. Input sent during the interrupted cycle opens the next cycle
as soon as the interrupt ends this one, so the reply to it runs in a cycle of its own.
Empty or zero-length audio chunks do **not** open
a cycle. After `post_turn`, the next non-empty ingress opens a new cycle.

**StageContext.history (live):** seeded from `SessionRequest.history`, then
appended for user `sendText` / inject texts, tool settles from `executeTool`,
and outbound assistant `text` events. Raw PCM / video frames are **not** stubbed
into history — text + tools + seed are the observe surface until a multimodal
history model exists.

### `LiveSession.executeTool` (required)

```ts
executeTool(args: {
  callId: string;
  decision?: GateDecision; // 'approve' | 'deny' | 'abandon'
  input?: unknown; // the user's edit; only with 'approve' on a gated call
  secret?: string; // the key typed at a sign-in gate; only with 'approve' on that gate
  credentials?: CredentialSource; // a typed `secret` is set here, or in the session's source
  host?: unknown; // overrides/fills session host for this call if provided
}): Promise<{
  outputRaw?: unknown;
  outputModel?: ModelToolResult;
  failure?: ToolFailure;
  awaiting?: boolean;
  gated?: ToolGate; // the call waits on a gate; nothing sent upstream yet
}>
```

**The session holds the model's calls.** Each raw `tool` event the model emits
is held by `callId` with its name and arguments. The caller names a call; it
never supplies the tool name or the model's input.

**Rules:**

- An unknown, settled, or running `callId` is a `request` error and runs nothing.
- A held call that is not gated runs once, with the model's stored arguments.
  `decision`, `input`, or `secret` on it is a `request` error.
- A gated call needs a `decision`. `input` and `secret` go only with
  `approve`. `input` re-runs the call's `preTool` on the edit and the
  `running` event carries `edited: { from, to }`, `from` being the model's
  input. `secret` becomes the credential for the gate's slot
  (typed by the gate's auth type) and stays for the rest of the session. Under a
  sealed `credentials` source, `secret` is a `request` error: the key has
  nowhere in the run to go. An
  approved `session_consent` gate stays approved for the session.
- A gate waits `gateTtlMs` (a `runSession` option; same default, validator and
  refusal as `createTheoremHandler`). Answering an expired gate settles the call
  as abandoned (the model reads a `cancelled` failure) and is then refused with
  `session.gate_expired`.
- Runs the frozen tool pipeline (stages included).
- **Pumps** `stage` + `tool` events into the same `events()` queue (single
  stream for hosts) as they happen, not on Gemini's next frame: a model waiting
  on a result sends nothing meanwhile. Does **not** return a second
  AsyncIterable of turn events.
- On complete / awaiting / error settle: sends Gemini the call's `readBack`
  (deny → failure text). A provider cancel lets go of a call that is not
  running. A reply that failed (malformed arguments among them) hands over no
  call: none of its calls is held.
- On a stage **abort**: answers the model as the `abort` rules above say, then
  ends the open cycle cancelled.
- On **gate**: sends nothing upstream; returns `gated`; the host shows UI and
  calls `executeTool` again with a `decision`.
- `SessionRequest` gains optional `credentials` and `host` for the session
  default; per-call args override.

A relay (the process between the browser and the session) forwards the
browser's `executeTool` message and holds no authority: the session decides
what runs. Studio HTTP `/api/studio/live/tool` is **removed** — live
tools run only via relay `executeTool`.

**Process split:** when the registry lives in another process, that process
runs `invokeTool` with the held `callId` and the model's input, and the session
process passes its events to `answerToolCall({ callId, events })`. The events
join `events()`, the model reads the settled call's `readBack`, and a run that
ends on a gate leaves the call open. Stages fire where the body runs. When the
other process cannot answer at all, the session process settles the call with an
`error` event of its own. Write its `readBack` with
`formatToolResult(formatToolFailureForModel(failure))`, so the model reads the
failure as it reads every other one.

### Not stages

`generation_complete`, `waiting_for_input`, `turn_complete` / `working` while
the server is still `IN_PROGRESS`, setupComplete, socket close, bare
tool-request events.

---

## Host profiles / `invokeTool`

- Stages: `pre_tool` / `post_tool` only.
- `InvokeToolRequest.onStage` optional.
- `HostGuardrailsSpec` unchanged.
- Gate → return events to caller; **no** model `done` (no model). Caller sees
  tool events with `phase: 'gate'` and must resume — same API.

---

## Interface / composer / studio

| Concern | Target |
| --- | --- |
| Steer | Offered when inject allowed **and** runner is at an inject-capable stage (`pre_turn` / `post_tool` / `before_end`). Not tied to “not gated.” |
| Confirm / auth gate | Composer phase `gated` only; primary actions: resolve gate / abandon — **not** “queue as if turn ended” |
| Awaiting completion | Turn may be `idle` / completed; host UI from the call's `client-renderable` block; **not** composer `gated` |
| Gate helpers | `gatedToolFromEvents` (stop `gate`) + `awaitingFromEvents` (complete+awaiting) |
| Abandon | The message walks away in its own turn request (`abandon`): the host settles each waiting call cancelled before the reply, and the model reads it. A call an earlier answer already settled (its client never heard) replays that settle instead |
| Failed answer | A request that ends before the call it answers or walks away from settles puts the call back to wait (`createTheoremHandler`); the client leaves the gate to answer again. After the settle, the client keeps the result |
| Person-message inbox | FIFO **one take per inject-capable stage fire** (`pre_turn`, `post_tool`, `before_end`); do not take on `pre_tool` / `post_turn`. Each steer carries the client's id (`TheoremSteerRequest.id`) and is returned as `injectId`, so the turn names it in `stage.injected` once it lands. One owner in `@theoremjs/web/server`: `personMessageOf` (id + user messages only) and the conversation inbox (`ownReads` gives the stage handler). A stored chat is named by its conversation id, a stateless chat by its run's `turnId`, both scoped by session and kept in memory. |
| Snapshot | Still on `done` when `stop.kind === 'gate'` (and available on normal `done` when tools ran — not only gates) |

---

## Credentials, host slot, taint, client boundary

- `StageContext.host` is the opaque slot; never on traces / client events.
- `forClient` / `forClientEvents`: pass `stage` events through; strip nothing
  stage-specific beyond existing rules; **never** put `outputRaw` secrets on a
  separate client field — clients already should not see raw tool secrets if the
  host filters tool events (unchanged host duty).
- Taint / arg inspect stay **before** `pre_tool` stages (frozen pipeline).

---

## T2 / snapshots

- Promote loader output **before** `post_tool`.
- Killing pause-`done` does not kill snapshots: emit `done.tools` on
  `stop.kind: 'gate'` and on normal completion when useful for hosts; turn
  state retains the snapshot for `invokeTool` / `executeTool` resume without
  requiring a fake pause.

---

## Migration slices (release rule)

| Slice | Must fully cut over |
| --- | --- |
| **1 — Spine** | `TURN_STAGES`, `stage` events, `onStage` attach points, inject gate semantics, text maps, delete the steer handler and barriers, cancelled `done`+`post_turn`, maxSteps inject reject, frozen types |
| **2 — Tools** | Pipeline order, `preTool`, remove three old hooks, gate vs deny vs awaiting wire, `ask_user` awaiting payload, synthetic deny results, T2-before-post_tool, interface gated/awaiting split (text) |
| **3 — Live + studio** | Live profile `allowSteering`, cycle machine, `executeTool`, live inject, studio/session inbox, react rename |

**Release rule:** do not publish a theorem version that exports stages while any
slice above is missing. Branch work may land incrementally; **mainline release
requires all three.** That is how “no dual API” is enforced without pretending
slice 1 alone is the product.

---

## Forbidden

| Pattern | Why |
| --- | --- |
| `done.stop.kind: 'tool'` meaning pause | Fake |
| `tool.phase: 'pause'` or a pause type for ask or confirm | Wrong layer / removed |
| Second provider result on same `call_id` | Invalid |
| Silent ignore of invalid affordances | Use matrix + warning |
| `executeTool` as a second event AsyncIterable | Mux spaghetti |
| “Fields TBD at implement time” | Shim license |
| Gaps / “does not fire” for a named live stage | Incomplete |
| Folding projection into stages | Skippable fencing |
| Shipping stages without live + awaiting + gate honesty | Incomplete product |

## Relation to `kernel.md`

Text mid-turn inject is stages (`onStage`); steer barriers are deleted.
Tool execute uses `preTool` + gate/deny/awaiting ([`stages.md`](stages.md) slice 2).
Live `executeTool` / studio inbox / cycle stages / react+interface `gated*`
(no `paused*` aliases) are on branch (slice 3).
