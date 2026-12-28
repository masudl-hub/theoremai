# Lifecycle Hooks & Interception

Large language models predict next tokens and generate tool calls, but they operate without awareness of host process boundaries, enterprise security policies, or out-of-band audit requirements. Placing security and telemetry checks inside model system prompts is fragile and consumes valuable token budget.

Theorem provides two deterministic interception hooks that execute in the host environment outside the model's token context:
* **`onStage`**: Observes turn milestones and applies host directives (denying tools, mutating inputs, requiring confirmation, or injecting messages).
* **`onAgentCall`**: Intercepts, shapes, or refuses delegations when an agent invokes a nested sub-agent tool.

---

## Stage Interception (`onStage`)

Pass an `onStage` callback to `runTurn()` or `runSession()` to intercept execution at defined lifecycle milestones:

```ts
import { runTurn, type StageContext, type StageResult } from '@theoremjs/agents';

const events = runTurn({
  profile: 'harbor.desk',
  input: { text: 'Audit container CONT-9941' },
  onStage: async (ctx: StageContext): Promise<StageResult | undefined> => {
    if (ctx.stage === 'pre_tool' && ctx.tool === 'delete_record') {
      return { deny: { code: 'FORBIDDEN', message: 'Destructive actions are prohibited.' } };
    }
  },
});
```

### Lifecycle Stages & Affordances

A turn moves through up to six lifecycle stages in sequence. The handler receives a `StageContext` and can return a `StageResult` containing permitted affordances for that milestone:

| Stage | Trigger & Context | Permitted Affordances (`StageResult`) |
| :--- | :--- | :--- |
| **`'pre_turn'`** | Fires before dispatching input to the provider. `ctx.history` contains existing messages. | `inject`, `abort`, `promote`, `demote` |
| **`'pre_tool'`** | Fires after the model requests tools, before handlers execute. `ctx.stepCalls` lists all calls in the step. | `abort`, `deny`, `confirm`, `mutate`, `waitFor`, `promote`, `demote` |
| **`'post_tool'`** | Fires after a tool settles or fails. `ctx.outputRaw`, `ctx.outputForModel`, `ctx.outputModel`, and `ctx.failure` are populated. | `inject`, `abort`, `deny`, `mutate`, `labelFailed`, `end` (text turns), `promote`, `demote` |
| **`'post_step'`** | Text turns only. Fires once a step, after every tool call of the step settles, when the model takes another step. `ctx.settledCalls` lists the calls and whether each completed or failed. | `context`, `promote`, `demote` |
| **`'before_end'`** | Fires after final reply generation, before guardrail verdict and history commit. `ctx.reply` contains the draft answer. | `inject`, `abort`, `promote`, `demote` |
| **`'post_turn'`** | Fires after all generation, tool loops, and cleanup finish, right before `done`. | *(None — read-only telemetry)* |

### Tool Gate Escalation (`confirm`)

At `pre_tool`, a stage handler can dynamically escalate an un-gated tool call to require human approval:

```ts
// ... inside onStage
if (ctx.stage === 'pre_tool' && ctx.tool === 'transfer_funds') {
  const amount = Number((ctx.input as { amount?: number })?.amount ?? 0);
  if (amount > 10000) {
    return {
      confirm: { summary: `Authorize wire transfer of $${amount}?` },
    };
  }
}
```

When returned, Theorem halts execution immediately with `stop: { kind: 'gate' }` and preserves the pending action in `done.tools` for later resumption via `invokeTool()`.

### Parallel Tool Coordination (`waitFor`)

When a model requests multiple tools in a single step, they execute concurrently by default. To enforce dependency order without failing the turn, return `waitFor` with the IDs of prerequisite calls:

```ts
// ... inside onStage
if (ctx.stage === 'pre_tool' && ctx.tool === 'generate_report') {
  const queryCalls = ctx.stepCalls?.filter((c) => c.tool === 'run_query').map((c) => c.callId);
  if (queryCalls && queryCalls.length > 0) {
    return { waitFor: queryCalls };
  }
}
```

The kernel holds the report call until every query call it names has settled.

### Telling the Model About a Failed Call (`mutate`)

A host can keep a record of every call that settles, the failed ones too, and give the model the record's id. At `post_tool`, `mutate` rewrites what the call settled with:

- On a completed call, `{ output }` replaces the raw output. The output schema checks it again.
- On a failed call, `{ message, details }`, one or both, replaces `failure.message` and `failure.details`. What you leave out stays. The code and the kind stay too.

```ts
// ... inside onStage
if (ctx.stage === 'post_tool' && ctx.failure && ctx.callId) {
  const recordId = await records.save(ctx.callId, ctx.failure);
  const old = ctx.failure.details;
  const kept = typeof old === 'object' && old !== null && !Array.isArray(old) ? old : {};
  return { mutate: { details: { ...kept, recordId } } };
}
```

`message` must be a string that is not blank, and `details` must be a JSON object. The guardrails read the new text before the model does. The model reads the failure's code, then the message, then the details. The `error` event, the stored outcome of the call, and the trace carry them too. To write every failure in your app's own words, return `message` from this one place. `{ message }` or `{ details }` on a completed call, `{ output }` on a failed call, and a `message` or `details` of the wrong type each give a `mutate_invalid` warning, and the call stays as it settled.

### Ending the Turn After a Tool (`end`)

On a text turn, a `post_tool` handler can end the turn once the step's calls settle. The model takes no further step unless the reply's checks send it back:

```ts
// ... inside onStage
if (ctx.stage === 'post_tool' && ctx.tool === 'submit_order' && !ctx.failure) {
  return { end: true };
}
```

The reply is what the model wrote before its calls, and it is empty when the model wrote nothing first. `before_end` does not run. The reply still passes the egress judge, the answer tool, and `outputs.validation`. When it passes, `done` stops as `{ kind: 'completed' }`. When a check refuses it, the model gets a new attempt like any refused reply, and that attempt ends only if a `post_tool` returns `end` again. A structured turn ended before it called the answer tool has no answer, so it is repaired or stops as `answer_missing`. A live session or `invokeTool()` has no turn to end, so `end` warns `end_not_allowed` there.

### Giving the Next Step New Context (`context`)

On a text turn, a `post_step` handler can replace the context your server sent with the turn. Use it when the step's calls change what that context says, for example a call that saves a new item while the context counts the items:

```ts
// ... inside onStage
if (ctx.stage === 'post_step' && ctx.settledCalls?.some((call) => call.outcome === 'completed')) {
  return { context: { server: await buildContext() } };
}
```

`post_step` runs once every call of the step has settled, so with `tools.parallel: true` the context you build there sees what every call wrote. A call that replies before its body ends is settled at its reply, so its body may still be running. The new context takes the place of the old one in the turn's opening message, and the model's next step reads it. The page's context and the user's words stay as they were. The new context passes the same checks as `input.context.server`, and the guardrails at the context boundary. When it lands, the turn emits a `post_step` `stage` event with `contextReplaced: true`. `post_step` does not run after a step that stopped, gated or ended the turn, or after the last step `maxSteps` allows, since no model step follows it.

### Changing the Model's Tools (`promote`, `demote`)

Use `promote` to give the model a tool when something in the turn shows that it needs one. Use `demote` to take a tool away. Every stage except `post_turn` can return either list. For example, when a picture search fails, give the model the tool that makes a picture:

```ts
// ... inside onStage
if (ctx.stage === 'post_tool' && ctx.tool === 'search_media' && ctx.failure) {
  return { promote: ['generate_media'] };
}
```

The model gets the tool on its next step, and keeps it for the rest of the turn or live call. Both lists take only `T2` tools that the profile allows on this path. Theorem leaves out any other id. When a tool is in both lists, it comes off. On a text turn, calls the model already made in the step still run.

`demote` is not a ban: the loader or a later `promote` can bring the tool back. To refuse a call, return `deny`.

On a live call, a new tool opens a new connection after the model's reply ends. A removed tool is refused at once. Each change yields a `stage` event with `tools: { loaded, unloaded }`.

---

## Sub-Agent Interception (`onAgentCall`)

An agent tool (`type: 'agent'`) delegates a subtask to another registered profile. When an agent's model requests an agent tool, Theorem invokes `onAgentCall` before dispatching the child turn.

The host hook receives an `AgentCall` descriptor:
* **`tool`**: Name of the agent tool being invoked.
* **`profile`**: Target profile ID configured to run the sub-agent.
* **`caller`**: Profile ID of the agent making the request.
* **`depth`**: Nesting depth (starts at `1` for direct child agents).
* **`input`**: Model-generated arguments destined for the sub-agent.
* **`hostInput`**: Model-generated values for tool `hostFields`. These fields are consumed only by `onAgentCall` and are stripped before child agent dispatch.

### Refusing or Reshaping Child Turns

The hook returns one of three outcomes:
1. **`undefined`**: Executes the child agent turn with the caller's arguments as-is.
2. **`{ refuse: string }`**: Rejects the delegation. Theorem returns the refusal message to the calling model as a tool error.
3. **`AgentCallRequest`**: Reshapes the child invocation—overriding inputs, swapping models, naming the `path` the child turn runs on, filling its `options` for its `when` lines, attaching isolated stage handlers, or passing credentials via `host`.

```ts
import { runTurn, type AgentCall, type AgentCallRequest } from '@theoremjs/agents';

const events = runTurn({
  profile: 'research.orchestrator',
  input: { text: 'Investigate vessel manifests.' },
  onAgentCall: async (call: AgentCall): Promise<AgentCallRequest | { refuse: string } | undefined> => {
    // Prevent unbounded sub-agent recursion
    if (call.depth > 2) {
      return { refuse: 'Sub-agent recursion depth exceeded.' };
    }

    // Isolate tenant credentials into the child turn's host context
    return {
      host: { tenantId: 'tenant-cargo-01' },
      metadata: { parentCallId: call.callId },
    };
  },
});
```

---

## Related Guides

* **[Turn Resumption & Steering](2-4-turn-resumption.md)**: Handling tool gates, `continueFrom` executions, and `allowSteering` settings.
* **[Defining Tools](3-1-tools.md)**: Declaring function, MCP, HTTP, and agent tools.
* **[Host Profiles](2-1-7-host-profiles.md)**: Executing model-less tools directly using `invokeTool()`.
* **[Guardrails & Sanitize](4-1-the-four-boundaries.md)**: Declarative boundary filters applied before and after generation.
