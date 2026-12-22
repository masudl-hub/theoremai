# Turnkey Astryx UI Components

While headless hooks provide complete DOM flexibility, building production conversational interfaces from scratch requires implementing virtualized transcripts, streaming token smoothers, multi-file composers, audio waveforms, mid-stream modal gates, and accessibility patterns.

Theorem provides a ready-made UI layer built on [Astryx](https://www.npmjs.com/package/@astryxdesign/core) in [`@theoremjs/react/ui`](../../../react/README.md) and [`@theoremjs/react/live`](../../../react/README.md). These components provide production-grade user experiences with built-in screen reader announcements, keyboard navigation, focus management, reduced-motion adaptations, and internationalization.

---

## Component Catalog

| Component | Profile Type | Package Entry | Description |
| :--- | :--- | :--- | :--- |
| [`<TheoremChat />`](#1-conversational-chat-theoremchat) | `text` | `@theoremjs/react/ui` | Full chat console with transcript, composer drawer, slot selectors, and tool gate modals |
| [`<LiveRunner />`](#2-realtime-voice--video-liverunner) | `live` | `@theoremjs/react/live` | Voice and video calling interface with real-time audio waveforms, camera flip, and captions |
| [`<TheoremDecision />`](#3-decision-evaluations-theoremdecision) | `decision` | `@theoremjs/react/ui` | Schema evaluation console with JSON state editor, image attachments, and answer metrics |
| [`<TheoremEmbedding />`](#4-vector-search--embeddings-theoremembedding) | `embedding` | `@theoremjs/react/ui` | Vector search bench with text chunking, document uploads, and interactive 3D spatial view |
| [`<TheoremHost />`](#5-host--mcp-tools-theoremhost) | `host` | `@theoremjs/react/ui` | Developer workbench for discovering, running, and inspecting MCP and server tools |

---

## 1. Conversational Chat (`<TheoremChat />`)

[`<TheoremChat />`](../../../react/src/ui/TheoremChat.tsx) connects to a server-hosted `text` profile over HTTP. It queries the handler for allowed models, file inputs, and tool gates, automatically rendering only the controls permitted by the profile.

### Lean Consumption

```tsx
import { TheoremChat } from '@theoremjs/react/ui';

export function VesselDispatchChat() {
  return <TheoremChat endpoint="/api/theorem" />;
}
```

### Context, Options & Page Tools

```tsx
import { TheoremChat } from '@theoremjs/react/ui';

export function VesselDispatchChat() {
  return (
    <TheoremChat
      endpoint="/api/theorem"
      options={{ sector: 'north-basin' }}
      context={{ activeVessel: 'VSL-409', quayPosition: 12 }}
      pageTools={{
        highlightQuay: async (args) => {
          const quay = document.getElementById(`quay-${args.quayId}`);
          if (!quay) return { failed: { code: 'quay_not_shown', message: 'This page does not show that quay.' } };
          quay.scrollIntoView();
          return { output: { success: true } };
        },
      }}
      trace={true}
      usage={true}
    />
  );
}
```

- **`options`**: Sets the first value of each option on `inputs.options`. The composer shows a picker for each one.
- **`stated`**: Says the path and the options on `identity.options` that choose the turn's prompt lines. The server reads it only with `pageStatesTurn` set, so use it on a page you trust as yourself.
- **`context`**: Transmits background client state with every turn. The agent reads this context without generating conversational replies to it.
- **`pageTools`**: Handles tools declared with `answeredBy: 'page'`. The client executes the function and returns output over HTTP without displaying prompt dialogs to the user. A function returns `{ output }`, or `{ failed: { code, message?, details? } }` when the page cannot do the call. A failed answer fails the call as a server tool that throws `ToolFailed` does: you choose the `code`, and the model reads the `message`, or the `code` when there is no message.
- **`trace`**: Renders an interactive trace inspector panel when the profile has observability enabled.
- **`usage`**: Displays token counts and estimated costs under completed assistant turns.
- **`transcript`**: Gives the transcript the options of `TheoremChatTranscript` that the chat does not set itself: `slots`, `turnKeyOf`, `dividers`, `bodyKindPlacement`, `stepLayout`, `showToolDurations`, `showWorkStatus`, and `showResumedNotice`. See [Draw Under a Reply](#draw-under-a-reply), [Draw Beside a Message's Time](#draw-beside-a-messages-time) and [Draw After Each Part of a Message](#draw-after-each-part-of-a-message).

---

## 2. Realtime Voice & Video (`<LiveRunner />`)

[`<LiveRunner />`](../../../react/src/ui/LiveRunner.tsx) provides a turnkey interface for `live` profiles, managing microphone streams, gapless 24kHz audio synthesis, real-time audio waveforms, and device camera streaming over a WebSocket relay.

```tsx
import { LiveRunner, useLiveCall } from '@theoremjs/react/live';
import type { LiveProfileInterface } from '@theoremjs/agents/interface';

export function HarborCallView({ iface }: { iface: LiveProfileInterface }) {
  const call = useLiveCall({
    iface,
    connection: () => ({
      relayUrl: 'wss://api.example.com/api/live/relay',
      profile: 'harbor.live_dispatch',
    }),
    video: { frameIntervalMs: 1000 },
  });
  return <LiveRunner call={call} />;
}
```

`<LiveRunner />` includes:
- **Waveform Animation**: Built-in [`InkWaveform`](../../../react/src/components/InkWaveform.tsx) driven by real-time normalized microphone and model audio levels.
- **Camera Flip & Preview**: Manages front and rear camera selection (`facingMode: 'user' | 'environment'`) and downsamples frames to 640x480 at 400ms intervals.
- **Approval Dialogs**: Renders [`ApprovalCard`](../../../react/src/ui/ToolGateCard.tsx) modals over the active call when sensitive tools trigger human confirmation gates.
- **Captions Drawer**: Provides real-time transcription history with user and agent distinction.
- **Your Pinned Part**: `slots.pin` draws your own `ReactNode`, or what a function of the call returns, between the waveform and the controls, whether the captions are open or closed. Theorem draws nothing there by default; your code decides what shows and when it goes.
- **Tool Media**: Captions show the media a tool sent, and a reference through `resolveMedia`, as `TheoremChat` does. Pass `media="all"` to show every piece.

---

## 3. Decision Evaluations (`<TheoremDecision />`)

[`<TheoremDecision />`](../../../react/src/ui/TheoremDecision.tsx) renders a workbench for `decision` profiles. It accepts structured JSON state, manages optional image attachments, and visualizes answers, confidences, scores, and bounding boxes.

```tsx
import { TheoremDecision } from '@theoremjs/react/ui';

export function CargoSafetyConsole() {
  return (
    <TheoremDecision
      endpoint="/api/decision"
      defaultState={JSON.stringify(
        { vesselId: 'VSL-409', grossTonnage: 32000, hazardousCargo: true },
        null,
        2,
      )}
    />
  );
}
```

---

## 4. Vector Search & Embeddings (`<TheoremEmbedding />`)

[`<TheoremEmbedding />`](../../../react/src/ui/TheoremEmbedding.tsx) provides an interactive search workbench for `embedding` profiles. It chunks text, ingests uploaded files, batches requests to match model limits, and ranks similarity matches against queries.

```tsx
import { TheoremEmbedding } from '@theoremjs/react/ui';

export function HarborSearchBench() {
  return (
    <TheoremEmbedding
      endpoint="/api/embedding"
      defaultText="Berth 4 clearance protocols require tugboat escort for vessels over 20,000 DWT."
      defaultQuery="When is tugboat escort required?"
    />
  );
}
```

When indexing documents, [`<TheoremEmbedding />`](../../../react/src/ui/TheoremEmbedding.tsx) projects vector clusters into an interactive 3D geometric visualization ([`EmbeddingSpaceView`](../../../react/src/ui/EmbeddingSpace.tsx)), linking nearest neighbors and placing active queries in relation to document vectors.

---

## 5. Host & MCP Tools (`<TheoremHost />`)

[`<TheoremHost />`](../../../react/src/ui/TheoremHost.tsx) serves as an interactive testing console for `host` profiles and MCP servers. It dynamically discovers registered tools, generates input forms from JSON schemas, executes calls with streaming progress updates, and resolves approval gates.

```tsx
import { TheoremHost } from '@theoremjs/react/ui';

export function HarborToolWorkbench() {
  return <TheoremHost endpoint="/api/host" />;
}
```

---

## 6. Composable UI Primitives

When building hybrid interfaces that combine custom layouts with pre-built Theorem elements, import sub-components directly from `@theoremjs/react/ui`:

```tsx
import {
  ChatTranscript,
  ChatComposerBar,
  ApprovalCard,
  ActionCard,
  InkWaveform,
  LiveCaptionsPanel,
} from '@theoremjs/react/ui';
```

- **[`<ChatTranscript />`](../../../react/src/ui/ChatTranscript.tsx)**: Renders turn blocks, streaming markdown, citations, thoughts, tool activities, and error notices.
- **[`<ChatComposerBar />`](../../../react/src/ui/ChatComposerBar.tsx)**: Composer input handling text input, multi-file drops, audio recording, and queue/steer actions.
- **[`<ApprovalCard />`](../../../react/src/ui/ToolGateCard.tsx)**: Dialog card for reviewing tool parameters, editing arguments, and resolving gates with `'allow'` or `'deny'`.
- **[`<ActionCard />`](../../../react/src/ui/ToolGateCard.tsx)**: The frame of the gate cards: their width, a `title` with an `icon` before it and a `tag` at its end, the body (`children`), and a row of buttons (`actions`). `ApprovalCard` and `AuthChallengeCard` are built on it. Build your own cards on it so that they look like the gate cards.
- **[`<InkWaveform />`](../../../react/src/components/InkWaveform.tsx)**: Canvas-based fluid waveform visualizer responding to mic and speaker audio levels.
- **[`<LiveCaptionsPanel />`](../../../react/src/ui/LiveCaptionsPanel.tsx)**: Transcription panel for live calls.

### Draw Under a Reply

Use the `reply` slot when a reply needs your own part under it, such as a card a tool's result asks for. Pass `transcript={{ slots: { reply } }}` to `TheoremChat`, or `slots={{ reply }}` to `ChatTranscript` or `TheoremChatTranscript`. The slot draws inside each reply's message, under what the reply wrote. Without it, nothing is drawn.

Your server decides what the slot gets. In `beforeSave`, set `host`, a JSON object, on a block of the reply. Read the reply's tool outputs there when the value comes from a tool. Theorem saves the value with the block and never reads it. The page cannot set it.

```ts
// server: Harbor's assign_berth tool returned { berth }
beforeSave: async (at, reply) => ({
  told: [],
  blocks: reply.blocks.map((block) =>
    block.kind === 'turn-done' ? { ...block, host: { card: 'berth', berth: berthOf(reply.blocks) } } : block,
  ),
}),
```

The slot receives a `ChatReply`: the reply's `blocks`, its `host` values in order, and `streaming`. The type argument is the type of your values. Theorem does not check their shape against it.

```tsx
type BerthCard = { card: 'berth'; berth: string };

const drawBerthCard = ({ host }: ChatReply<BerthCard>) => {
  const assigned = host.find((value) => value.card === 'berth');
  return assigned ? (
    <ActionCard
      title={`Berth ${assigned.berth} assigned`}
      actions={<Button label="Show on map" onClick={() => showBerth(assigned.berth)} />}
    />
  ) : null;
};

<TheoremChat<BerthCard> endpoint="/api/theorem" transcript={{ slots: { reply: drawBerthCard } }} />
```

- A reply has its values once it is saved. The chat reads the conversation again when each reply ends, so the slot gets the values then, and the same values after a reload. While the reply streams, `host` is empty.
- A reply that waits on a gate gets its values in the save after the person answers.
- A `'stateless'` profile saves no reply, so `host` is always empty. Draw from `blocks` there.
- With `tools.showData: false`, each tool call in `blocks` has `null` output and `{}` arguments. What a tool made for the person is a `client-renderable` block of its own, and stays whole. The `host` values are unchanged.

### Draw Beside a Message's Time

Use the `details` slot to add your own part to each message's details: the row with its time and copy button. It draws right after the time, on the user's messages and on replies. It receives a `ChatMessageDetails`: the `sender`, the message's `blocks`, and its `host` values.

Neighbouring messages from one side join into one message. Use `turnKeyOf` to keep them apart: it takes a block's `host` value and returns a key. Neighbouring blocks join only when their keys are equal.

```tsx
type Berth = { desk: string };

<ChatTranscript<Berth>
  blocks={blocks}
  handle="Harbor"
  turnKeyOf={(host) => host.desk}
  slots={{ details: ({ host }) => (host[0] ? <Token label={host[0].desk} /> : null) }}
/>
```

- A block with no `host` has no key. It joins only a block that also has none.
- A message gets its `host` values once it is saved. Until then, its `host` is empty.
- A reply on its way shows no details, so the slot draws when the reply ends.

### Draw After Each Part of a Message

Use the `afterPart` slot to draw your own part right after each part a message draws, such as a mark on one block when neighbouring blocks share a message. It receives a `ChatDrawnPart`: the `sender`, the part's `blocks` (one block's words or file, or a run the transcript draws as one), the `message`'s blocks, and `streaming`.

- On the person's words, the part draws inside the bubble, under the words. On the person's file, and on a reply, it draws under the part.
- A reply's gate cards, and the steps folded in its trace, are not parts.

---

## 7. Theming & Styling

Theorem UI is built on Astryx and StyleX. Ready-made components (`@theoremjs/react/ui` and `@theoremjs/react/live`) import their required stylesheets (`@astryxdesign/core/reset.css`, `@astryxdesign/core/astryx.css`, and internal component theme sheets) automatically. Applications need only a bundler that resolves CSS imports (such as Vite, Next.js, or Bun).

The reset lives inside `@layer reset`, ensuring that any unlayered host CSS takes precedence over library defaults.

### Theme Extensions

Extend [`theoremTheme`](../../../react/src/ui/theorem-theme.ts) using Astryx’s `defineTheme`:

```ts
import { defineTheme } from '@astryxdesign/core/theme';
import { theoremTheme } from '@theoremjs/react/ui/theme';

export const maritimeTheme = defineTheme({
  name: 'maritime',
  extends: theoremTheme,
  tokens: {
    '--color-accent': '#0066cc',
    '--radius-chat': '8px',
  },
});
```

Pass the customized theme and mode directly to components:

```tsx
<TheoremChat endpoint="/api/theorem" theme={maritimeTheme} mode="dark" />
```

### Layout Variables

Adjust pane geometry using scoped CSS custom properties:
- `--theorem-pane-background`: Overrides the background color of raised side panes (defaults to `--color-background-card`).
- `--theorem-pane-edge`: Adjusts the margin kept between raised panels and viewport edges (defaults to `12px` or `16px`).
- `--theorem-pane-divider`: Sets the line between a wide pane's overview and its detail.

The transcript's motion and the trace charts also read `--theorem-*` properties. The [React package README](../../../react/README.md#the-trace-charts-look) lists them.

---

## 8. Localized Labels & ICU Overrides

All user-visible text in Astryx components is defined in an internationalized message catalog. Theorem messages use `@theorem.*` keys, while Astryx core messages use `@astryx.*` keys.

Override messages per locale using the `labels` prop:

```tsx
<TheoremChat
  endpoint="/api/theorem"
  labels={{
    en: {
      '@theorem.chat.greeting': 'Harbor Dispatch Console',
      '@theorem.composer.placeholder': 'Send instruction to @{handle}...',
      '@astryx.chatSendButton.send': 'Dispatch',
    },
    fr: {
      '@theorem.chat.greeting': 'Console de régulation portuaire',
      '@theorem.composer.placeholder': 'Envoyer un message à @{handle}...',
      '@astryx.chatSendButton.send': 'Envoyer',
    },
  }}
/>
```

Components validate labels on mount. An error is thrown if:
1. A `@theorem.*` key is not present in [`THEOREM_UI_CATALOG`](../../../react/src/ui/labels.ts).
2. A message contains invalid ICU syntax.
3. A message fails to supply a required placeholder parameter (such as `{handle}`).

---

## Related Guides

* **[Text Profiles](2-1-1-text-profiles.md)**: Declaring inputs, models, and tools for conversational agents.
* **[Headless Web & Transport](7-1-headless-web-and-transport.md)**: Web-standard server route dispatchers and conversation stores.
* **[Headless React Hooks](7-2-react-hooks.md)**: Building unstyled interfaces using Theorem hooks.
* **[Realtime Voice & Video](7-3-realtime-voice-and-video.md)**: Audio worklets, Web Audio playback, and video streaming.
