# @theoremjs/react

[![npm](https://img.shields.io/npm/v/@theoremjs/react?logo=npm&label=npm&color=cb3837)](https://www.npmjs.com/package/@theoremjs/react)
[![CI](https://github.com/masudl-hub/theoremai/actions/workflows/ci.yml/badge.svg)](https://github.com/masudl-hub/theoremai/actions/workflows/ci.yml)
[![MIT License](https://img.shields.io/badge/license-MIT-blue)](https://github.com/masudl-hub/theoremai/blob/main/LICENSE)
[![Ask DeepWiki](https://deepwiki.com/badge.svg)](https://deepwiki.com/masudl-hub/theoremai)

Define an agent once. Get the server and the user interface from the same definition.

## The idea

In Theorem, you write an agent as a **profile** (see [`@theoremjs/agents`](https://www.npmjs.com/package/@theoremjs/agents)). The profile states:

- which models the agent can use
- what the agent accepts: text, images, files, or voice
- which tools the agent can call
- what the agent must return
- how the kernel guards each input and output

This package uses the same profile on both sides.

- **Server.** `createTheoremHandler` runs the profile. It enforces the guardrails and the tool gates, and it keeps the conversation.
- **Browser.** The UI asks the server to describe the profile. It then shows what the profile allows. It shows no attachment button if the profile does not accept files. It shows a model picker if the profile lets the user choose the model.

```text
                  ┌─────────────────────────────┐
                  │        agent profile        │
                  │   models · inputs · tools   │
                  │     output · guardrails     │
                  └──────────────┬──────────────┘
                                 │
                ┌────────────────┴────────────────┐
                ▼                                 ▼
┌───────────────────────────────┐ ┌───────────────────────────────┐
│ SERVER                        │ │ BROWSER                       │
│ createTheoremHandler          │ │ <TheoremChat />               │
│                               │ │ useTheoremInterface()         │
│ runs the profile              │ │ shows only what the           │
│ enforces guardrails and gates │ │ profile allows                │
└───────────────┬───────────────┘ └───────────────┬───────────────┘
                └─ HTTP: describe · turn · steer ─┘
```

Edit the profile, and both sides change. You do not write the UI code again.

When a profile records traces, the chat offers a floating trace toggle. Opening the trace uses the same toggle to close it, with a selected appearance. When the trace replaces the chat, its pane has equal padding on all sides.

The package has three parts:

- A ready-made chat, voice call, host console, and decision form. They are built on [Astryx](https://www.npmjs.com/package/@astryxdesign/core).
- Hooks and a transport, for your own UI.
- The server handler and the client of [`@theoremjs/web`](https://www.npmjs.com/package/@theoremjs/web), as `/server` and `/client`.

## Install

```bash
npm install @theoremjs/react @theoremjs/web @theoremjs/agents zod react react-dom
```

For the ready-made UI (`/ui` and `/live`), also install Astryx and StyleX:

```bash
npm install @astryxdesign/core @stylexjs/stylex
```

To build your own theme from the Theorem theme (`/ui/theme`), also install `@astryxdesign/theme-neutral`.

Use the versions that this package lists in `peerDependencies`. The Astryx peers are pinned to one exact version, because the ready-made theme is built with that version of Astryx. Install `@theoremjs/react`, `@theoremjs/web`, and `@theoremjs/agents` at the same version. The Astryx and StyleX peers are optional. The hooks work without them.

When a chat turn, a call, a host request, or a decision fails, the ready-made UI shows the error in a banner that screen readers announce at once. The end of a live call is announced when the reader is next idle.

Requirements:

- TypeScript 5.7 or later, for the type declarations.
- A bundler that handles CSS imports. Vite does. `/ui` and `/live` import their own stylesheets.
- For voice, a bundler that resolves `new URL('./worklets/mic-capture.js', import.meta.url)`. Vite does.

The package does not include the Figtree font. The theme uses Figtree, and falls back to the system font if Figtree is not loaded. To use Figtree, load the font in your app.

## Quick start

### 1. Register the provider and create the handler

Register the provider before you create the handler. The profile binds models through the registered provider's `.model()` helper.
The helper takes the protocol and the model ID. Pass credential values through the handler's vault.
Supply vault slots as own properties. The server ignores inherited credentials and resolvers.
Replacing the registration affects later runs. An active run keeps the registration that it started with.

```ts
import { defineProfile, geminiProvider, registerProvider } from '@theoremjs/agents';
import { createMemoryConversationStore, createTheoremHandler } from '@theoremjs/web/server';

const gemini = registerProvider(geminiProvider, { keySlot: 'main' });

const support = defineProfile({
  type: 'text',
  id: 'support.agent',
  identity: { handle: 'support', system: 'You help customers with their account.' },
  models: {
    fast: gemini.model('geminiInteractions', 'gemini-3.5-flash-lite'),
  },
  defaultModel: 'fast',
  tools: { allow: [] },
  inputs: { text: true },
});

export const theorem = createTheoremHandler({
  profile: support,
  provider: { vault: { main: process.env.GEMINI_API_KEY } },
  conversationStore: createMemoryConversationStore(),
  operationRetentionMs: 24 * 60 * 60 * 1000, // a day: how long a finished call's result is kept
});
```

The memory store keeps each conversation in process memory. For other stores, see [Keep the conversation](https://github.com/masudl-hub/theoremai/blob/main/web/README.md#keep-the-conversation).

### 2. Mount the handler

`createTheoremHandler` returns a function: `(request: Request) => Promise<Response>`. It works in Workers, Deno, Bun, Hono, and Next route handlers. In Node, use an adapter.

Send all requests under one path to the handler. The default path is `/api/theorem`.

```ts
export default {
  fetch(request: Request) {
    return new URL(request.url).pathname.startsWith('/api/theorem')
      ? theorem(request)
      : new Response('Not found', { status: 404 });
  },
};
```

### 3. Show the chat

```tsx
import { TheoremChat } from '@theoremjs/react/ui';

export function App() {
  return <TheoremChat endpoint="/api/theorem" />;
}
```

The profile, the keys, and the system prompt stay on the server. The browser receives only the interface of the profile: the models, the inputs, the tool names, and the wording. The handler removes the system prompt from this description.

## Entry points

| Import | Content |
| --- | --- |
| `@theoremjs/react` | Hooks, transports, and client logic |
| `@theoremjs/react/ui` | `TheoremChat`, `TheoremHost`, `TheoremDecision`, `TheoremEmbedding`, and their parts |
| `@theoremjs/react/live` | `useLiveCall`, `LiveRunner`, `LiveCallTile`, `LiveVideoPreview`, `LiveNotices` and `LiveToolGateDialog`, the voice and video call and its UI |
| `@theoremjs/react/server` | `@theoremjs/web/server`: the handlers and the stores they use |
| `@theoremjs/react/ui/theme` | `theoremTheme`, the base for your own Astryx theme |
| `@theoremjs/react/ui/icons` | `tablerIcons`, the theme's icon set, and the icon map Theorem draws from (see [Icons](#icons)) |
| `@theoremjs/react/client` | `@theoremjs/web/client`: the client logic, without the hooks |

To draw your own figures like the trace panel does, `@theoremjs/react/ui` also exports its chart parts. `ChartCard` holds a chart under its name and one figure. `ChartStat` is one figure in a card. `RankedBars` draws one bar per `RankedBar`, in the order given, with a `TraceFill` for each. `RadialBars` draws the same rows as rings. `Sunburst` draws `SunburstNode` parts as rings, each child outside its parent.

## Chat

`<TheoremChat />` accepts these props. All props are optional.

| Prop | Use |
| --- | --- |
| `endpoint` | The path where the handler is mounted. Default: `/api/theorem`. |
| `http` | Fetch options for the default transport, such as auth headers or a custom `fetch`. |
| `transport` | Your own transport, instead of `endpoint`. Use it for tests or for hosts that do not use HTTP. |
| `theme`, `mode` | An Astryx theme, and `'system'`, `'light'`, or `'dark'`. Without `theme`, the chat uses your theme or the Theorem theme. |
| `labels` | Replacement text for each locale. See [Wording](#wording). |
| `placeholder`, `emptyState` | The composer placeholder, and the content above the composer before the first message. |
| `density`, `maxWidth`, `className`, `style` | Layout. `maxWidth` is a CSS length. Default: half of the chat width, or the full width on a narrow screen. |
| `trace` | Shows the trace instead of the chat. Use it when your own control switches the view. The profile must record traces. |
| `conversation`, `conversationView`, `onConversationChange` | Resume a conversation that the server keeps, or open one you started. See below. |
| `initialText` | The text that the composer starts with. The user can send it or change it. The component reads it once, when it mounts. |
| `initialFiles` | The files that the composer starts with, staged to send. The component reads them once, when it mounts. |
| `initialVoice` | The voice notes that the composer starts with, staged to send. The component reads them once, when it mounts. |
| `initialPending` | The messages that the composer starts with set aside: queued, stashed, or steering, as `createComposerPendingMessage` from `@theoremjs/agents/interface` makes them, or as `keptPending` kept them before a reload. A queued one sends once the chat has read the conversation and is idle. The component reads them once, when it mounts. |
| `initialNotSent` | The messages that the transcript starts with Not sent, as `keptOutgoing` kept them before a reload. Each shows with Retry and Edit; answers to a card show with Retry only, since the card is open again. One still on its way when the page closed waits until the chat has read the conversation. The component reads them once, when it mounts. |
| `sentIdOf` | Returns the id a message was sent under, from the `host` of a block your app saved. A message on its way or Not sent leaves as soon as the host's copy shows. |
| `chatRef` | Sends a message, stops a reply, or focuses the composer from your code. See below. |
| `composer` | `false` leaves the composer out. The chat is the transcript alone, and your own control sends through `chatRef`. Default: `true`. |
| `composerLayout` | `'stacked'` or `'row'`. In `'row'`, the field, the mic and send share one line, and text that wraps moves the field onto its own line. Above them, a pill shows the reply in progress, with its stop button, and a pill shows each background call. While a reply runs or a step waits, Enter queues a draft and send opens the send menu. Default: `'stacked'`. |
| `composerEmptyAction` | Shows in place of the send button while the composer has nothing to send, for example a button that starts a call. It never replaces stop or the send menu. `TheoremChatComposer` and `ChatComposerBar` take it as `emptyAction`. Default: the send button. |
| `renderComposerStatus` | Draws the composer's status: a send that failed (`type: 'error'`), the chat's hold or your `composerNotice`, or files or a voice note it could not take (`type: 'warning'`), with its `message`. The second argument, `dismiss`, clears the files or the voice note the composer could not take; the same problem shows again when it happens again. It is `undefined` for every other status: a failure, a hold, your `composerNotice`, and what a send refused (`issues`, which you clear with `setIssues`). To let the person hide the hold's words, keep the `held` object they hid, and give it to `TheoremChatComposer` or `ChatComposerBar` as `hiddenHold`. Give what you draw its own `role`: `alert` for an error, `status` for a warning. `TheoremChatComposer` and `ChatComposerBar` take it as `renderStatus`. Default: in `'row'`, Theorem's card over the surface (see [The row composer's look](#the-row-composers-look)); in `'stacked'`, Astryx's status, in the status colour. |
| `renderComposerPillWords` | Draws the words of the working pill and of each background call's pill in the `'row'` composer, from `{ pill, words }`. `pill` is `'working'` or `'background'`. The working pill also gets `doing` (`'thinking'`, `'tool'` or `'other'`), `elapsedMs` and `duration` (how long the reply has run, once its start is known), and `tools`, each call that runs as `{ callId, tool, label }`, oldest first. So you can show the label of the tool that runs (see [What the working pill says](#what-the-working-pill-says)). A background pill also gets `tool`, the name of the tool its call runs, so you can draw each tool's pill its own way. The pill keeps its words for screen readers. `TheoremChatComposer` and `ChatComposerBar` take it as `renderPillWords`. Default: Theorem's words. |
| `renderComposerVoice` | Draws the composer's voice note, in both layouts. While the person records, it gets `{ state: 'recording', since, levelsRef, onStop }`: when the recording started, the microphone's level in `levelsRef.current.input` (read it each frame), and what ends the recording. What you draw takes the composer's place: the whole surface in `'row'`, the field and the record button in `'stacked'`. Theorem draws no other stop control, so yours must call `onStop`. The focus moves to your first button. The composer eases into what you draw and back, and stretches it to the surface while the height changes, so give it a ground that fills its box. What you drew stays on the page, inert, until it has eased away. A note that waits to send gets `{ state: 'waiting', src, mimeType, onRemove }`, in the tray. A card of questions that the model asks during a recording opens when the recording ends. `TheoremChatComposer` and `ChatComposerBar` take it as `renderVoice`. Default: the record button turns to stop, and a small waveform waits. |
| `composerFootnote` | A line under the composer that your app fills, such as the `@theorem.composer.ai_notice` label in small secondary text, a count, or both. The line is centred and always one line high (`--theorem-composer-footnote-height`, default `var(--spacing-5)`), so what it holds never moves the composer. Give text `maxLines={1}` so a narrow composer cuts it. `--theorem-composer-footnote-gap` sets the room above it. `TheoremChatComposer` and `ChatComposerBar` take it as `footnote`, for a live call's composer too. Default: no line. |
| `composerNotice` | Your own status for the composer, `{ type: 'warning' \| 'error', message }`, such as a limit the person is close to. It shows where a failure shows and holds nothing: the person still sends. A failed send and the chat's `held` show ahead of it. Files or a voice note the composer refused wait behind it, so clear it once it no longer applies. An `error` is drawn as an alert. `TheoremChatComposer` and `ChatComposerBar` take it as `notice`. A live call's composer has no status line, so it takes no notice. Default: none. |
| `media` | Which media from tools the chat shows. `'sent'` shows only what a tool sent to the person. `'all'` also shows what only the model read, for an evaluation view. Default: `'sent'`. See [Tool media](#tool-media). |
| `resolveMedia` | Turns a tool's reference into an address the page can load. See [Tool media](#tool-media). |
| `mediaViewer` | The viewer every picture and video opens in. Default: Astryx's Lightbox, with zoom. See [Your own media viewer](#your-own-media-viewer). |
| `transcript` | The options of `TheoremChatTranscript` that the chat does not set itself, given to its transcript as they are: `slots`, `turnKeyOf`, `turnTimeOf`, `dividers`, `bodyKindPlacement`, `stepLayout`, `showToolDurations`, `toolFailureReasonKinds`, `showWorkStatus`, `showResumedNotice`, `nameAppears`, `placeBlocks`, `loadEarlierWithin`, and `drawWithin`. Its type is `TheoremChatTranscriptOptions`. See [Draw under a reply](#draw-under-a-reply) and [Draw beside a message's time](#draw-beside-a-messages-time). |

### Icons

Every glyph Theorem's React draws itself has a name, and each name has a Tabler default. `TheoremIconsProvider` draws any of them differently for what is inside it. The names you leave out keep their defaults, and a nested provider changes only the names it gives.

```tsx
import { noIcon, TheoremIconsProvider } from '@theoremjs/react/ui';

<TheoremIconsProvider icons={{ copy: MyCopyIcon, composerWorking: noIcon }}>
  <TheoremChat endpoint="/api/chat" composerLayout="row" />
</TheoremIconsProvider>;
```

An icon is a component. It takes the SVG attributes Theorem gives it and a `size`. `noIcon` draws nothing. `TheoremIconName` lists the names; `react/src/ui/icons.ts` gives each default. The tool access marks are `accessReadOnly`, `accessReadWrite` and `accessDestructive`. The `'row'` composer's are `composerWorking` and `composerBackgroundJob`, before a pill's words (default: Astryx's Spinner), and `composerStop`, in the working pill's stop button.

A source under a reply has no icon of its own. `citationIcons` on `TheoremIconsProvider` is a hook you write: it gets the sites of a reply's sources and returns each site's icon URL, or undefined for none. Theorem asks no icon service itself. Keep the hook's identity stable, such as a function at module scope.

```tsx
import { type UseCitationIcons, TheoremIconsProvider } from '@theoremjs/react/ui';

const useSiteIcons: UseCitationIcons = () => (site) => `/icons/${encodeURIComponent(site)}`;

<TheoremIconsProvider citationIcons={useSiteIcons}>
  <TheoremChat endpoint="/api/chat" />
</TheoremIconsProvider>;
```

The glyphs Astryx's own components draw come from the theme, not from this map: `theoremTheme` sets them to `tablerIcons`, and a theme that extends it can change them.

### The row composer's look

The `'row'` composer has four parts: the pill row, the tray of what waits to send, the composer's problem, and the surface with the field. A problem, such as a refused microphone or a file that cannot be sent, sits on a card above the surface, the same as the tray. The field does not move. The glyph and the words tell a warning from an error; the card has no warning or error colour. `renderComposerStatus` draws your own in its place. The working pill reads "Working for 12s". It counts from the time the reply started and leaves out the time a step waited for approval, the same as the transcript's status line.

Each part of the look is a CSS custom property. Set it on any element above the composer, in your stylesheet or in `style`, or in your Astryx theme's `localTokens`. A property you do not set keeps Theorem's value.

| Property | What it sets | Default |
| --- | --- | --- |
| `--theorem-composer-radius` | The surface's corner radius. Send and the send menu follow its curve. | `var(--radius-chat)` |
| `--theorem-composer-fill` | The fill of the surface and the tray. | `var(--color-background-popover)` |
| `--theorem-composer-shadow` | The shadow of the surface and the tray. | `var(--shadow-low)` |
| `--theorem-composer-padding` | The space inside the surface. | `var(--spacing-3)` |
| `--theorem-composer-gap` | The space between the pill row, the tray, the problem and the surface. | `var(--spacing-2)` |
| `--theorem-composer-morph-duration`, `--theorem-composer-morph-easing` | How the composer eases into the card of questions and into your recorder (`renderVoice`), and back. In `'row'`, the tray comes and goes with it. | `var(--duration-medium)`, `var(--ease-standard)` |
| `--theorem-composer-inset` | How far the pill row, the tray and the problem sit in from the surface's sides. | `0px` |
| `--theorem-composer-tray-radius` | The tray's corner radius. | the surface's radius |
| `--theorem-composer-tray-padding` | The space inside the tray. | `var(--spacing-3)` |
| `--theorem-composer-status-fill` | The fill of the problem's card. Set it to give problems a colour of their own. | the surface's fill |
| `--theorem-composer-status-radius` | The problem card's corner radius. | the tray's radius |
| `--theorem-composer-status-padding` | The space inside the problem's card. | the tray's padding |
| `--theorem-composer-pill-height` | The height of each pill. | `var(--size-element-lg)` |
| `--theorem-composer-pill-radius` | The corner radius of each pill and of the stop button. | `var(--radius-full)` |
| `--theorem-composer-pill-fill` | The fill of each pill. | the surface's fill |
| `--theorem-composer-pill-shadow` | The shadow of each pill. | the surface's shadow |
| `--theorem-composer-pill-end-padding` | The space between the working pill's stop button and the pill's end. | half the pill's height less the stop button's, so the same ring of space goes round the button |
| `--theorem-composer-pill-working-width` | The width of the working pill's words. Set it to the width of your longest words, and the pill does not move when they change. Words that do not fit end in an ellipsis. | `auto`, the width of the words |
| `--theorem-composer-pill-stop-gap` | The space between the working pill's words and its stop button. | `var(--spacing-2)` |
| `--theorem-composer-pill-align` | Where the pills sit in the row, as `justify-content`. Pills that do not fit start at the row's start and scroll. | `center` |
| `--theorem-composer-pill-shadow-room` | How far the pill shadow reaches past a pill. The row keeps that much room, so the shadow is not cut. Raise it with a larger `pill-shadow`. | `var(--spacing-3)` |

```tsx
<TheoremChat
  endpoint="/api/theorem"
  composerLayout="row"
  labels={{ en: { '@theorem.composer.pill.working_for': 'Thinking · {duration}' } }}
  className="chat"
/>
```

```css
.chat {
  --theorem-composer-radius: 22px;
  --theorem-composer-pill-align: start;
}
```

The words are labels: those of [the working pill](#what-the-working-pill-says), `@theorem.composer.pill.stop` and `@theorem.composer.pill.background`. See [Wording](#wording). For a rule that no property covers, each part has a class: `theorem-composer-row`, `theorem-composer-pills`, `theorem-composer-pill` (with `data-pill="working"`, `"background"` or `"app"`; the working pill also has `data-doing`), `theorem-composer-pill-words` (the working pill's words), `theorem-composer-tray`, `theorem-composer-surface` and `theorem-composer-attach` (the attach button, inside the surface).

### What the working pill says

The working pill tells the person what the reply is doing now. When a tool runs, the pill says that first. It says each thing for at least one second, so a short step between two others does not flash past.

| `doing` | The reply | Labels, with and without the time | Default |
| --- | --- | --- | --- |
| `'thinking'` | The model thinks, also when the profile sets `streamThoughts: false`. | `@theorem.composer.pill.thinking_for`, `@theorem.composer.pill.thinking` | "Thinking for 5s" |
| `'tool'` | A tool runs, or the model writes its call. | `@theorem.composer.pill.tool_for`, `@theorem.composer.pill.tool` | "Working for 5s" |
| `'other'` | Neither: the reply starts, or the model writes its answer. | `@theorem.composer.pill.working_for`, `@theorem.composer.pill.working` | "Working for 5s" |

To change the words, override the labels. The two tool labels take `{tool}`, the label of the latest call that runs. To draw something else, use `renderComposerPillWords`:

```tsx
<TheoremChat
  endpoint="/api/theorem"
  composerLayout="row"
  renderComposerPillWords={(said) =>
    said.pill === 'working' ? (said.tools.at(-1)?.label ?? said.words) : said.words
  }
/>
```

In your own layout, `chat.thinking` and `chat.runningTools` from `useTheoremChat` say the same. Pass them to `ChatComposerBar` as `thinking` and `runningTools`. `TheoremChatComposer` does this for you.

### Refs and your own input

Use refs when the person picks one of your app's objects in the composer, and your server must receive which one. A ref is `{ kind, id }`, your own strings. It shows as a chip, and the message carries it typed. See [Name your app's objects in a message](https://github.com/theoremjs/theoremai/blob/main/web/README.md#name-your-apps-objects-in-a-message).

```tsx
import { refToken, TheoremChat } from '@theoremjs/react/ui';

<TheoremChat
  endpoint="/api/theorem"
  composerTriggers={[
    {
      character: '@',
      searchSource: documents,
      onSelect: (item) => refToken({ kind: 'document', id: item.id }),
    },
  ]}
  renderRef={(ref) => <DocumentName id={ref.id} />}
/>;
```

| Prop | What it does |
| --- | --- |
| `composerTriggers` | The field's triggers, as Astryx's `ChatComposerInput` takes `triggers`. Both layouts pass them on. |
| `composerInput` | Your own text field. It takes what `ChatComposerInput` takes, and every composer draws it, a call's included. Default: `ChatComposerInput`. |
| `renderRef` | Draws a ref, as a chip in the composer and in the person's message. Without it, the chip is a badge and the message shows as text. |
| `refText` | Writes a ref into the message's text. Default: the id. Give the server the same one. |

To put a ref in the field from your own button, hold an `inputRef` and call `inputRef.current.insertToken(refToken({ kind, id }))`. Only a chip that `refToken` made is a ref. Typed text is never read as one. A click on a chip can leave the caret inside it. Typing, pasting, and `insertToken` and `insertText` on your `inputRef` then land just after that chip, never inside it.

The draft keeps its refs, so a composer drawn again from a saved draft shows its chips again. This holds for a stashed or queued message that you restore.

Chips also stay in these two cases:

- The up arrow brings back a sent message with its chips. The down arrow brings back your draft with its chips.
- Text that you copy or cut in a composer, and paste in a composer on the same page, keeps its chips. A paste from anywhere else is plain text.

Your own input must keep the markup of Astryx's tokens (`data-astryx-token`) and its handle.

Limits:

- A call sends a typed line as text. Its refs reach the model as that text.
- The up arrow brings back the messages that the field itself keeps: those you send with Enter. It matches them by their words: if two have the same words, both come back with the later one's refs.
- A paste in another tab or another app is plain text.

### Tool media

A tool can return media for the model, for the person, or for both. The chat shows media from a tool only when the tool marked it `sent`, unless you pass `media="all"`. Media that a model generated and files that the user attached always show.

A tool can also return a **reference**: `{ type, mimeType, uri }`, such as a `gs://` object. The model never reads it, and the page cannot load its `uri` as it stands. Pass `resolveMedia` to turn it into an address the page can load, under the viewer's own sign-in:

```tsx
<TheoremChat
  endpoint="/api/theorem"
  resolveMedia={async (reference) => {
    const res = await fetch(`/api/files/sign?uri=${encodeURIComponent(reference.uri)}`);
    return res.ok ? (await res.json()).url : null;
  }}
/>
```

`resolveMedia` returns a string, `null`, or a promise of either. While it works, and when it returns `null` or throws, the chat shows the file name from the `uri`. `TheoremHost` takes the same `resolveMedia`, and always shows all the media of a call.

A screen reader needs a name for each picture and video. Give a reference a `description`, such as `'A spider mite on a leaf'`, and the chat uses it as the name of the file and of the button that opens it. The description is plain text, and the chat does not show it as a caption. When a video shows as a small square, the description is also its tooltip. Without a description, a file from a tool is "Image" or "Video", and a file that a model generated is "Generated image" or "Generated video". When you load a saved conversation, give the `media` block its `description` again, and keep `fromTool` or `sent` on a file from a tool.

In the transcript, a picture shows at half its width, at the picture's own shape, never cropped or stretched. A tall picture fills its column too, whole, as tall as its shape makes it. A picture never shows wider than its own pixel width, so a small picture is never blown up. Pictures shown together are a masonry of two columns, and each picture goes under the shorter column. Pictures and videos with nothing between them are one group, whether a tool returned bytes or a reference, and share one viewer. Sent pictures sit at the right, a tool's at the left. Each file name holds its picture's place until the page has read the shapes of all the pictures in the group, so no picture moves as it loads. A video shows as a small square.

A file the person sent works the same way after your app saves it. When you load a saved conversation, give the person's file as a `user-attachment` or `user-voice` block with `uri` and `type` in place of `data`, and your own values for the file in `metadata` if you need them. Give the file the same `messageId` as the words it was sent with. The chat shows it on the person's side through `resolveMedia`: a picture, a voice note to play, or the file name. A voice note that is not playing holds its wave still and asks the page for no frames, so a chat with many notes costs no time when they are paused. To play voice notes in your own player, use `slots.voice` (see [Draw the name, the calls, and the words yourself](#draw-the-name-the-calls-and-the-words-yourself)).

### Your own media viewer

A picture or a video opens in a viewer when the person clicks it: in the transcript, in a tool's result, in a decision's answer, and in a form field. Pass `mediaViewer` to open them all in your own:

```tsx
import type { MediaViewerProps } from '@theoremjs/react/ui';

function MyViewer({ isOpen, onOpenChange, media, index }: MediaViewerProps) {
  const item = media[index]; // { type, src, alt, caption?, reference? }
  if (!isOpen || !item) return null;
  return <MyDialog item={item} onClose={() => onOpenChange(false)} />;
}

<TheoremChat endpoint="/api/theorem" profile="assistant" mediaViewer={MyViewer} />;
```

Declare the viewer once, outside your components, as the example does. A function made again on each render is a new component each time, so the open viewer starts over and loses what it holds.

The viewer is mounted only while it is open. It is given the items, the one shown, and `isOpen`, which is `true`. Call `onOpenChange(false)` to close it and `onIndexChange` to show another. An item's `src` is the address the page loads. When the app saved the file, the item also has `reference`, the `{ type, mimeType, uri }` that `resolveMedia` was given, with its `description` and `metadata`, since `src` can be a link that expires. `TheoremHost`, `LiveRunner`, and `TheoremSurface` take the same `mediaViewer`. Without it, they open Astryx's Lightbox, with zoom, as `AstryxMediaViewer` does. To open the page's viewer from your own component inside the surface, call `useMediaViewer(items)` and render its `element`.

When a person opens a picture in the transcript, in a tool's result, or in a decision's answer, the picture's card takes the focus before the viewer opens. Theorem's viewer gives the focus back to that card as it closes, so the keyboard goes on from the picture. In your own viewer, give the focus back to the element that held it when the viewer opened (`document.activeElement` at that moment).

### Photos and videos from a phone

A profile that sets `inputs.attachments.anotherDevice` lets a person take photos and videos on another device, such as their phone. Attach then opens a menu: **Upload from this device**, or **Take photos or videos with your phone**. The second shows a code. The phone scans it and opens a page of yours. The composer asks the person to connect that phone, and nothing is sent before they do. Then each photo or video taken on the phone lands attached in the composer, as a picked file does. Nothing is sent for the person. The phone stays connected for more shots until either side disconnects or your server ends the session. While it is connected, the row composer shows a pill that names it. In the composer, a picked or taken photo shows as a tile of itself, and a video as a tile of its first frame; a video the browser cannot play shows a blank tile. `videoPoster` from `@theoremjs/react/ui` reads that frame, for your own previews.

Your page carries it. Give the composer an `AnotherDeviceCaptureHost`:

```tsx
<TheoremChat
  anotherDevice={{ host: captureHost, mark: YourMark, look: 'dots' }}
/>
```

`TheoremChatComposer` takes the same `anotherDevice`. The host has five calls: `start` makes a session and the address the code holds (or refuses with `too_many_codes` and when to try again), `read` tells where the session stands, `answer` connects the phone or turns it away, `take` hands over one shot, and `end` closes the session. The composer reads every 3 seconds while a session runs. Each read is also its check-in, so your server can close a session that no composer checks in on. Closing the dialog before a phone connects ends the session. Closing it after keeps the phone connected.

The phone's page is `AnotherDeviceCapturePage`. Give it an `AnotherDeviceSendHost`: `open` (a second device that opens the same code is refused), `read`, `send` with progress, and `end`. The page reads nothing of the person's. Its `mark` shows above its heading. To draw the page in your own frame, pass `renderFrame`: it gets the page's pieces (`AnotherDeviceCapturePageParts`: the title, where the session stands, the photo and video buttons, a notice, the end button and the sign-in note) and returns what to show.

A `mark` (`AppMark`) is an SVG component, not an element: each place that shows it sizes it. The code fills its centre with it, and the phone's page draws it at the theme's large icon size.

Your server owns the session: who may start one, the credential in the address, how long each part lasts, how many shots it takes, and where a shot waits. Check each file by its contents, not by its declared type. `QrCode` draws the code on its own, as `dots`, `rounded` or `squares`, with your mark at its centre. Set `--theorem-code-ink` and `--theorem-code-paper` to colour it. It stays dark on light in a dark theme, since some phone cameras cannot read a light code on dark.

### Resume a conversation

The server keeps the conversation in its `conversationStore`. The browser never sends the history. It holds only a ref that the store issued.

`onConversationChange` gives you each new ref. It runs:

- when the message reaches the server
- each time the server saves the reply, while the reply runs and when it ends
- with `undefined` when the server can no longer open the ref you resumed. The chat starts a new conversation with no error, so forget the ref.

Keep the latest ref. To resume the conversation, pass it as `conversation`. The component reads this value once, when it mounts. It then draws the conversation as the server keeps it, including a reply that waits for a gate.

```tsx
<TheoremChat
  endpoint="/api/theorem"
  conversation={savedRef}
  onConversationChange={(ref) => (ref ? saveRef(ref) : forgetRef())}
/>
```

If the server does not save the message, the message leaves the transcript. It goes back in the composer with the error, and the user can send it again.
If the browser loses the response to a gate answer, the chat reads the conversation again from the server. The same answer sent again fails with `session.gate_expired`.
If the server can no longer open the ref, the message fails with `session.conversation_unknown`. The error's `errorCopy` carries that key. The chat then sends the message once more, with the transcript the page shows as `transcript`. `createTheoremHandler` ignores it, because the server owns the conversation, so the message fails. The studio's server owns no conversation of its own: it continues from the transcript under a new ref.

A profile whose `providerContinuation.history` is `'stateless'` keeps no conversation. The server stores nothing and issues no ref. The transcript is kept only in the page, and a reload clears it.

### Send a message from your code

`chatRef` gives you `send(text, options?)`. It sends the text as the user. `options` can add `files` and `voice`, arrays of browser files, which use the same profile validation and encoding as composer attachments. It can also name a `model` and its `effort` for the turn. The model becomes the chat's pick, as if chosen in the composer. A model or file the profile does not take is refused, as the composer refuses it, and the refusal shows in the chat. When the reply is complete, it returns the blocks that the turn added. It returns `null` if the chat cannot accept a message now. This happens while a reply streams or waits for a gate.
`chatRef` also gives you `stop()`. It stops the reply that streams, as the composer's stop button does. It gives you `focus()`, which puts the keyboard in the composer, for example after your own control clears the chat. And it gives you `controller`, the chat's `ChatController`, for a host that drives the chat from outside, as a composer shared by several chats does.

```tsx
const chat = useRef<TheoremChatHandle>(null);

const turn = await chat.current?.send('Summarize my open tickets');

<TheoremChat chatRef={chat} />
```

### Gates

A **gate** is a point where a tool call stops and waits for a person. There are two kinds:

- An approval gate asks the person to allow the call.
- A sign-in gate asks the person for a credential.

The transcript shows an approval gate as a card above the reply's words. It shows a sign-in gate with no card, under the reply's words: why it asks (`@theorem.gate.auth.detail`), then **Continue** and **Not now**. Continue opens an OAuth sign-in in a popup, or sends the key typed above it. The popup opens only an `https` address, or an `http` address on this device (`localhost`, `127.0.0.1` or `[::1]`), and it cannot reach the chat page. With another address, the gate says that there is no sign-in page. Not now denies the call, which goes on without the sign-in. When the person answers, the server settles the call and the turn continues.

After the person signs in and the call runs again, the call keeps `signedIn` (`{ service, slot, at }`, on `ToolCall` from `@theoremjs/agents/interface`). The transcript then shows one line where the call is: "Signed in to {service}" (`@theorem.gate.auth.signed_in`, icon `signedIn`). The saved reply keeps it. To draw your own ask or line, use `slots.signIn` (see [Draw the name, the calls, and the words yourself](#draw-the-name-the-calls-and-the-words-yourself)).

The server saves a typed key. The browser does not keep it. For OAuth and typed keys, see [Tool credentials](https://github.com/masudl-hub/theoremai/blob/main/react/docs/credentials.md). For the data that each answer sends, see [The wire](https://github.com/masudl-hub/theoremai/blob/main/react/docs/wire.md).

If the person sends a new message while a gate is open, the server cancels the open calls. The message names only the calls it cancels. The server reads each call from the reply it saved, not from the browser. The reply to the new message follows in the same stream. See [Composer, queue, and steer](https://github.com/masudl-hub/theoremai/blob/main/react/docs/composer.md).

### Questions

When a reply asks with `ask_user_question`, the composer grows into the card of questions: the same surface, eased to the card's size, while the reply may still run beside it with its stop. It shows one question at a time: its words and the line under them, its field, and an empty "Something else…" field for the person's own words. The main button leaves the question to the agent ("You decide") while it has no answer, then reads Next, then sends from the last question. Back and the progress (`1/3`) show on a card of more than one question; the close button skips the card. Choices are filled rows, each with the digit key that picks it.

The card shows only what the tool's settings allow: no "You decide", "Something else" or skip where they are off. The answers go as the person's next message (`chat.answer`); the server checks them against its own copy of the card.

In the transcript, the call that asked stays in the open, not folded with the reply's other steps. Its row says what the card asks about, from the card's title: "Asking about your herb shelf" while the card waits and "Asked about your herb shelf" after (`@theorem.ask.row_asking`, `@theorem.ask.row_asked`). The answers hang under it, each question over its answer, a photo as a picture and a video by its name, or "Skipped". A picked date reads as people read dates, in the locale, and a range as its two days (`@theorem.ask.answer_date_range`); the `askDate` slot words each day your own way. They are not drawn again as a message of the person's own. While they are on their way the row shows Sending, and answers your app never took show Not sent with Retry. The `askAnswers` slot draws them your own way; see [Draw the name, the calls, and the words yourself](#draw-the-name-the-calls-and-the-words-yourself).

```tsx
import * as stylex from '@stylexjs/stylex';

const looks = stylex.create({ heading: { letterSpacing: '-0.02em' } });

<TheoremChat
  transport={transport}
  ask={{
    somethingElseLabel: true,
    fields: { select: MyPlantPicker },
    slots: { progress: () => null },
    xstyle: { heading: looks.heading },
  }}
/>;
```

- `fields` draws a kind of question your own way. Each field gets `AskFieldProps`: the question, its answer so far, `onAnswer`, and `invalid`. `ASK_FIELDS` holds Theorem's.
- `slots` draws `heading`, `progress`, `skip`, `somethingElse`, `back` or `primary` your own way. Each gets `AskSlotProps`. `AskHeading`, `AskProgress`, `AskSkip`, `AskSomethingElse`, `AskBack` and `AskPrimary` are Theorem's, to wrap or reuse.
- `xstyle` takes StyleX styles by part (`AskPart`): `header`, `heading`, `description`, `progress`, `field`, `option`, `somethingElse`, `skip`, `back`, `primary`.
- Every word is a label under `@theorem.ask.*`; see [Wording](#wording).
- `defaultDraft` opens the card on a draft you kept, and `onDraftChange` tells you of each change, so a half-answered card survives a reload.
- An upload question (`media_upload`) takes the photos and videos the profile's messages take (`inputs.attachments.accept`); with none, its place for files says so. They go with the answers as the message's own files (`chat.answer(response, files)`), so the model sees them.
- `onAnswer` sends the answers when you use the card outside `TheoremChat`. When your server refuses them, return the issues. The card then goes to the first question that they name, and marks each one.
- `ask={false}` keeps the composer, and the person answers in words. Outside `TheoremChat`, give `TheoremChatComposer` the same `ask`.

## Other profile types

Each profile type has a handler and a component. Mount the handler. Point the component at it.

### Host

A `host` profile does not run a model. The page calls the tools of the profile directly. Each call passes through the gates and the guardrails of the kernel.

```ts
import { createTheoremHostHandler } from '@theoremjs/web/server';

export const host = createTheoremHostHandler({
  profile: opsConsole,
  operationRetentionMs: 24 * 60 * 60 * 1000,
}); // mount at /api/host
```

```tsx
import { TheoremHost } from '@theoremjs/react/ui';

<TheoremHost endpoint="/api/host" />
```

The handler accepts these requests:

- `GET` describes each allowed tool with its input and output JSON Schema. It never shows the endpoint or the credentials of a tool.
- `POST /call` with `{ name, input }` streams the events of the call.
- `POST /invoke` answers a gate that paused a call.

The console builds a form from the input schema. It shows the result as figures, charts, tables, images, audio, or Markdown, with the raw JSON beside it. It shows every piece of media the call returned, and a reference through `resolveMedia` (see [Tool media](#tool-media)). If the data renderer fails, the view switches to JSON so the selected view matches what is shown. For your own UI, use `createHostTransport` and `useTheoremHost`.

#### Serve a host profile over MCP

`createTheoremMcpHandler` from `@theoremjs/web/server` serves the same profile to MCP clients, such as coding agents and chat apps. See [Serve a host profile over MCP](https://github.com/masudl-hub/theoremai/blob/main/web/README.md#serve-a-host-profile-over-mcp).

### Decision

A `decision` profile has no conversation. You give it a JSON state and questions. It answers the questions about the state.

```ts
import { createTheoremDecisionHandler } from '@theoremjs/web/server';

export const decide = createTheoremDecisionHandler({ profile, questions, vault }); // mount at /api/decision
```

```tsx
import { TheoremDecision } from '@theoremjs/react/ui';

<TheoremDecision endpoint="/api/decision" />
```

- `questions` maps each question id to its definition. When the questions depend on the decision, such as one question for each passage in the state, pass a builder instead (below).
- `images` is optional. It holds pictures a decision can send, by reference, such as `<ghs02>` in "Which item matches <ghs02>?". The kernel sends only the ones that the state or a question references. The page sees them and refuses its own image under one of their names.
- `vault` holds the keys of the profile, by slot.
- `metadata` is optional. It adds data, such as the signed-in user, to the trace record of each decision.

When the profile sets `maxStateBytes` in its `inputs`, `TheoremDecision` shows the size of the state against that limit under it. Each text box is as tall as the lines of its text, within a limit.

In one column, the state sits in the middle of the page until you ask for a decision. It then eases up to the top, and the answers appear under it. With `columns`, the state moves to the left instead and the answers fill the right.

The page shows a drop area under the state fields when a question is a box or the decision holds images. The model must take images: on TypeSafe, the binding sets `images: true` (see `docs/contracts/providers.md`). Each PNG or JPEG dropped there becomes a state field named after the file. The field holds the image's reference, its name in angle brackets: `pantry shelf.jpg` becomes `{ "pantry_shelf": "<pantry_shelf>" }`. The field shows the image, opens it full size in a lightbox when clicked, and can replace it. A question names the field in backticks, such as "Which jar in `pantry_shelf` is open?". The model reads a reference anywhere in a string, so the brackets keep a reference from matching an ordinary word. A decision sends only the images its state still holds as a field value, as `assets`, and the kernel refuses any that are not PNG or JPEG bytes before a request leaves. Pass `defaultImages`, with a `defaultState` that names them, to start with some.

A box answer is drawn as the part of the image it covers, with its edges beside it as shares of the image. The image is the one the question's `image` gives, a reference or a state field. Without one, it is the decision's only image. When the page cannot tell which image the box is on, it draws the box in a frame that stands for the whole image. Click the cut-out to open the whole image in a lightbox, with the box outlined in `--color-accent` and the rest shaded in `--color-overlay`.

Pass `onQuestion` to open a question where it is set up, such as in an editor. Each answer then has a button that calls it with the question's id.

Pass `questionText`, each question's text by its id, to show it under its answer's title, cut to two lines with the rest on hover. The page is never sent a question's instructions, so it shows only the text you give it.

When the questions change from one decision to the next, `questions` can be a builder, `{ input?, build }`. `build({ state, input })` returns the questions of one decision. `input` is optional: a zod schema for what the page fills in beside the state. The handler checks the posted input against it before `build` runs, and refuses a decision whose input does not fit. `TheoremDecision` shows the input as a form above the state. Each answer shows the questions that the builder made for its decision:

```ts
import { z } from '@theoremjs/agents';
import type { DecisionQuestionsBuilder } from '@theoremjs/web/server';

const perPassage: DecisionQuestionsBuilder<{ topic: string }> = {
  input: z.object({ topic: z.string() }),
  build: ({ state, input }) =>
    Object.fromEntries(
      Object.keys((state as { passages: Record<string, string> }).passages).map((id) => [
        id,
        {
          type: 'choice',
          instructions: `Does state.passages.${id} speak to ${input.topic}?`,
          criteria: { yes: 'It does.', no: 'It does not.' },
        },
      ]),
    ),
};
```

For your own UI, use `useTheoremDecision`. Its `decide(state, assets, input)` takes the images by reference, and the builder's input when the profile's interface has `build.input`. A result from a builder carries the `questions` it answers.

### Embedding

An `embedding` profile turns inputs into vectors. Each input is text, or an object with `parts`: text and files.

```ts
import { createTheoremEmbeddingHandler } from '@theoremjs/web/server';

export const embed = createTheoremEmbeddingHandler({ profile, vault }); // mount at /api/embedding
```

```tsx
import { TheoremEmbedding } from '@theoremjs/react/ui';

<TheoremEmbedding endpoint="/api/embedding" />
```

`TheoremEmbedding` is a search bench. Paste text and choose where it splits: not at all, at each line, at blank lines, at commas, or at a separator of your own. Or drop files: a text, Markdown, CSV, or JSON file splits the same way, and an image, audio, video, or PDF file is one document. **Index** embeds the documents with the `document` task, in as few requests as the profile's `inputs` and its model allow. The interface holds the profile's inputs to what its default model takes: the file types both accept, the files one input may hold, and the inputs one request may carry, read from the model's protocol. For a protocol of your own, pass it to `embeddingInterface(profile, [protocol])`. Type a query and press **Search**: it embeds the query with the `query` task and ranks the documents by cosine similarity. `defaultText` and `defaultQuery` fill the two cards.

Each request is held to the `inputs` of the profile before it is sent, and each shows as JSON and in the trace.

For your own UI, use `useTheoremEmbedding` for one request, and `embed(inputs, { task })` to set the task. Use `useEmbeddingIndex` to embed many documents in batches. `splitText`, `embeddingBatches`, and `rankMatches` from `@theoremjs/web/client` split, batch, and rank as the bench does.

**Index** also draws the documents as a space: each a dot in a ball, placed by the three directions their vectors differ most along, and joined to its nearest neighbour when that pair is far more alike than the typical pair. A query is a white dot joined to its matches. Drag to turn it; point at a dot to name its document. For your own UI, `EmbeddingSpaceView` from `@theoremjs/react/ui` draws a space from `layoutSpace(vectors)`, or from `layoutSpaceSoon(vectors, signal)`, which lays it out in slices so the page stays responsive, and places a query with `placeQuery(space, vector)`, all from `@theoremjs/web/client`. The colours deepen on a light theme, so that the dots stay visible. Where the browser cannot draw it, the view calls `onUnavailable`, and the bench lists the vectors instead.

### Live

A `live` profile runs a voice or video call. The call goes through a WebSocket relay that you host with `runSession` from `@theoremjs/agents`.

`useLiveCall` holds the call, and `LiveRunner` draws it. `useLiveCall` needs two values:

- `iface`: the interface of the profile. `interfaceFromProfile` (from `@theoremjs/agents/interface`) builds it.
- `connection`: a function that tells the call what to connect to.

```tsx
import { LiveRunner, useLiveCall } from '@theoremjs/react/live';

const call = useLiveCall({
  iface,
  connection: () => ({ profile: 'support.voice' }),
  video: { frameIntervalMs: 1000 },
});

<LiveRunner call={call} />
```

This code opens `wss://<your host>/api/live/relay?profile=<id>`. To send your own message to the relay, add `openMessage`. To use your own socket, add `createSocket`. The call asks `createSocket` for each open, the first and each reconnect, and waits when it returns a promise: see [Tune the call](https://github.com/masudl-hub/theoremai/blob/main/web/README.md#tune-the-call).

To get the messages your relay sends with `liveHostEnvelope`, give `useLiveCall` an `onHostMessage`. See [Send the page your own messages](https://github.com/masudl-hub/theoremai/blob/main/web/README.md#send-the-page-your-own-messages).

`startCall`, and the start buttons of `LiveRunner`, open the call's audio inside the press, before `connection` is called. When your own press waits before it calls `startCall`, call `call.prepareAudio()` first in that press: the call then uses that audio and does not open another. When the press comes before the call exists, for example while the page still loads, call `prepareLiveAudio()` from `@theoremjs/react/live` in the press, and give what it returns to `startCall({ video, audio })` when the call starts. The call plays through that output, opens no other, keeps it across reconnects, and closes it once when the call ends, also when it ends before it connects. See [Open the audio in the press](https://github.com/masudl-hub/theoremai/blob/main/web/README.md#open-the-audio-in-the-press).

To know when a call ends, and why, give `useLiveCall` an `onCallEnded`. It is called once for each call the person starts, with a `LiveCallEnd`: `cancelled` when the person ends the call before it connects, `user` after it connects, `agent` when the other side closes it, and `failed` with the error. A call whose component unmounts ends as `user`, or `cancelled` before it connects. See [Know when the call ended](https://github.com/masudl-hub/theoremai/blob/main/web/README.md#know-when-the-call-ended).

To tell your relay why a call was hung up, give `useLiveCall` a `hangUpReason`. It is read as the call hangs up and goes in the socket's close frame. See [Know when the call ended](https://github.com/masudl-hub/theoremai/blob/main/web/README.md#know-when-the-call-ended).

`LiveRunner` also accepts `theme`, `mode`, `labels`, `media`, `resolveMedia`, `mediaViewer`, and `trace`. Its captions show the media a tool returns as the chat does: see [Tool media](#tool-media). Tool gates in a call appear in a dialog over the call.

### A call across pages

The call lasts as long as the component that calls `useLiveCall`. Call it above your routes, and the call goes on while the person moves to another page. `LiveRunner` can unmount and mount again on the same call. The call ends when the component that holds it unmounts.

Give `LiveRunner` an `onMinimize` to show a minimize control in the call. Theorem calls it and does not navigate: your code decides where to go, and the call goes on.

`LiveCallTile` draws the same call small: the camera preview, or the ink waveform when the camera is off, then the call time, mute, end, and expand. While a tool runs, its name shows in place of the time, and a tool gate opens the same dialog `LiveRunner` shows, so the person can answer it on any page. It fills the box you give it, so your code places it and sizes it. A press on the tile or its expand control calls `onExpand`. Leave `onExpand` out where the call has no full size, such as a wide screen that shows the call only as the tile: the tile is then not pressable and shows no expand control.

A tool step shows on the tile and on `LiveRunner`'s status line while it runs. To keep a step there after it ends, give `useLiveCall` a `finishedStepHoldMs`. The ended step then shows as the chat words a done step, until a newer step replaces it or the time ends. Without it, a step goes as soon as it ends. Your own call view reads `call.heldStep`, which is `null` when no step is held. To draw a tile with no step line, for example beside a chat that already shows the steps, give it `steps={false}`: it shows the call time instead.

```tsx
import { LiveCallTile } from '@theoremjs/react/live';

<LiveCallTile call={call} onExpand={() => navigate('/call')} />
```

Show `LiveRunner` or `LiveCallTile` for a call, not both: the camera preview is one element, and it shows in the one that mounted last.

To draw the call your own way, read the call from `useLiveCall` and draw `LiveToolGateDialog` and `LiveNotices` with it, as `LiveRunner` and `LiveCallTile` do. `LiveToolGateDialog` asks the person to approve a tool or to sign in; without it, a gate waits unanswered. `LiveNotices` shows the call's failure and why the session ended. `liveDuration` from `@theoremjs/react/ui` words the call's time as the tile does, from `call.connectedAt`.

```tsx
import { LiveNotices, LiveToolGateDialog } from '@theoremjs/react/live';

<>
  <MyCallBar call={call} />
  <LiveNotices call={call} />
  <LiveToolGateDialog call={call} />
</>
```

### The page's part in a call

Three more values for `useLiveCall` come from the page. The profile declares each one; the page only supplies the value.

| Value | The profile declares | What the page gives |
| --- | --- | --- |
| `options` | `inputs.options` | The value chosen for each option. It is read when the call starts. A value that changes during a call takes the call up again with it when the profile has resumption on; otherwise the next call has it. |
| `context` | `inputs.context` with `from: ['client']` | Any JSON the agent should know, such as the page the person is on. |
| `pageTools` | A function tool with `answeredBy: 'page'` | A function for each page tool, by name. It returns `{ output }`, or `{ failed: { code, message?, details? } }` when it cannot do the call. Add `afterDelivered` to act once the relay has the answer, such as to hang up. |

`stated` is a fourth value, for a page you trust as yourself. It says the `path` and the `options` from `identity.options` that choose the call's prompt lines, and the server reads it only with `pageStatesTurn` set. A change during a call takes the call up again, as an option does. `TheoremChat` takes the same prop, on each turn.

`model` and `effort` pick the call's model and effort. The host refuses them unless the profile sets `allowModelSelect` (and the binding `allowEffortSelect`). They are read when the call starts.

```tsx
const call = useLiveCall({
  iface,
  connection: () => ({ profile: 'support.voice' }),
  video: { frameIntervalMs: 1000 },
  options: { language: 'fr' },
  context: { page: '/pricing', cart },
  pageTools: {
    highlight: (args) => ({ output: { success: highlight(String(args.target)) } }),
  },
});
```

- `context` goes with the start of the call. When its value changes, `useLiveCall` sends it again. The agent reads it as background and does not reply to it.
- A page tool's output schema checks what the page returned. Every other tool runs on the relay, with its gates.
- `TheoremChat` and `useTheoremChat` take the same `pageTools`. When a chat agent calls a page tool, the reply waits for the page's answer and then goes on. The person is shown no prompt.
- `useLiveCall` writes a console warning when the profile has a page tool with no function in `pageTools`, and when `pageTools` has a function for a tool that is not a page tool.

The live client checks a tool call with its relay before it invokes a page callback.
It waits for permission and sign-in decisions first. A claimed dispatch grant supplies the final checked arguments.
The callback runs only for that grant. It returns its result with the call ID, operation ID, and grant ID.
The server validates the result against the saved claim before the kernel checks the tool output.
A restored page gate does not run a callback. Cached terminal replay emits no dispatch grant.

To make the agent speak first, set `live.greeting` on the profile. The page sends nothing for it.

### A call that drops

Use `live.sessionResumption` to reconnect after a dropped connection or a provider time limit.
The client stores the native checkpoint beside portable history. It sends both when it opens the next session.

The runner shows `reconnecting`. By default it tries five times, after 0.5, 1, 2, 4, and 8 seconds.
If all attempts fail, it reports a `network` error.
To change the waits, give `useLiveCall` a `reconnectDelaysMs`. To end the call at the provider's time limit, set `resumeOnEnded: false`. `useLiveCall` takes every option in [Tune the call](https://github.com/masudl-hub/theoremai/blob/main/web/README.md#tune-the-call).
The relay receives the absence duration. If the profile sets `live.resumed`, the agent announces its return after the configured `afterMs`.

The kernel validates native state before resumption. A protocol, provider, model, connection, key slot, or history mismatch rebuilds from portable history.
It emits `provider_warning`. The client then discards the incompatible checkpoint and retains the history.
A rebuilt session with history does not repeat the initial greeting.
When your relay knows that the call is new, for example a new call for a person who has history, set `opens: 'new'` on the `runSession` request, and the agent greets. `opens: 'continuing'` gives the resumed prompt after `afterMs`, as a reconnect does.

A failed call does not reconnect. Without `live.sessionResumption`, a provider-ended call is complete.

### The camera

Set the `video` option of `useLiveCall` when the profile takes video ingress, which is on unless `live.ingress.video` is `false`. It is required then: Theorem sets no frame rate, and `useLiveCall` throws a `config` error without it. Each optional field you leave out keeps Theorem's value.

| Field | What it sets | Default |
| --- | --- | --- |
| `frameIntervalMs` | How often a frame goes to the model, in milliseconds. A new value during a call takes effect at once. Each frame is billed as input. For reference, Google's Live API docs say it takes at most 1 frame per second. | Required |
| `mimeType`, `quality` | The image type and the encoder quality (0 to 1). | `image/jpeg`, `0.62` |
| `camera` | The camera track constraints, except `facingMode`. | Ideal 640 by 480 |
| `initialFacingMode` | `'user'` or `'environment'`. | `'user'` |
| `onFrame` | Called with each frame after it was sent: `id`, `bytes`, `data`, `mimeType`, `width`, `height`, `capturedAt`, `facingMode`. A frame that could not be sent is not reported. | None |

A value that a timer or the encoder cannot use throws a `config` error.

#### Take the camera's picture

`call.grabFrame()` returns the camera's picture now, encoded as a sent frame is. It returns `null` while the camera is off or before its first picture. The frame is not sent. A page tool can call it, for example a tool that keeps the picture and answers with its id:

```tsx
const callRef = useRef<LiveCall | null>(null);
const call = useLiveCall({
  iface,
  connection,
  video: { frameIntervalMs: 1000 },
  pageTools: {
    capture_frame: async () => {
      const frame = callRef.current?.grabFrame() ?? null;
      if (!frame) return { failed: { code: 'camera_off', message: 'The camera is off.' } };
      return { output: { photoId: await savePhoto(frame.bytes, frame.mimeType) } };
    },
  },
});
callRef.current = call;
```

To have the person approve the tool before it runs, give the tool `permission: 'session_consent'` (ask once) or `'always_confirm'` (ask each time) where you register it. The call view shows the prompt before the page runs the tool.

To show a snapshot control in `LiveRunner`, give `useLiveCall` an `onSnapshot`. Without it, no snapshot control is shown. `LiveCallTile` never shows it. The control shows while the camera is on. When the person presses it, `onSnapshot` gets the camera's picture, or `null` before the first one. Theorem keeps nothing and sends nothing for it. Your function decides, for example `call.handleSendText('Keep this picture.')`. To hide the control, leave `onSnapshot` out, or drop the `'snapshot'` control in the `controls` slot. Your own call view reads `call.snapshotAvailable` (`true` when `onSnapshot` is set) and calls `call.handleSnapshot()` when the person presses its control.

### Change what the call view draws

Use `slots` when your call view needs other parts than Theorem's. Each slot except `pin` is a `LiveSlot`:

- Leave a slot out to keep Theorem's part.
- Set it to `null` to draw nothing there.
- Set it to a function `(call, standard) => ReactNode`. It gets the call and Theorem's part, so it can keep it, wrap it, or replace it.

| Component | Slots |
| --- | --- |
| `LiveRunner` | `landing`, `header`, `notices`, `waveform`, `pin`, `controls`, `captions`, `gate` |
| `LiveCallTile` | `media`, `time`, `controls`, `notices`, `gate` |

`controls` is a `LiveControlsSlot`. Its function gets the call and Theorem's controls as `{ id, node }`, in order, so you can reorder, remove, or add one. `captions: null` also removes the captions panel and its toggle. `LiveRunner` also takes `captionsDefaultOpen`. Default: `true`.

```tsx
<LiveRunner
  call={call}
  slots={{
    notices: null,
    controls: (_call, controls) => controls.filter((c) => c.id !== 'video').map((c) => c.node),
  }}
/>
```

`pin` is your own part on the call screen, between the waveform and the controls. It shows whether the captions panel is open or closed. It is a `LivePin`: any `ReactNode`, or a function that gets the call and returns one. Theorem draws nothing there by default. Your code decides what shows, what replaces it, and when it goes: to remove it, pass `null` or leave it out.

```tsx
const [pinned, setPinned] = useState<string | null>(null);

<LiveRunner
  call={call}
  slots={{
    pin: pinned ? (
      <ActionCard title={pinned} actions={<Button label="Close" onClick={() => setPinned(null)} />} />
    ) : null,
  }}
/>
```

`LiveRunner` and `LiveCallTile` take `video` for the camera preview:

- `aspectRatio`: the box's width over its height. Default: `4 / 3`.
- `fit`: `'cover'` or `'contain'`. Default: `'cover'`.
- `mirrorUserCamera`: `false` never mirrors the user-facing camera. Default: `true`.
- `overlay`: a function that draws over the picture, such as marks the model placed on a frame.

The overlay gets a `LiveVideoView`: the video element, the frame size (`frameWidth`, `frameHeight`), the facing mode, whether the preview is mirrored, the fit, and the aspect ratio. The overlay draws again when the frame size changes. Its box takes no clicks. Give a child `pointer-events: auto` to make it take clicks. To place a point of a sent frame, call `liveFramePointInPreview(point, view)` with the overlay's view. It takes the point as fractions of the frame (0 to 1) and returns fractions of the box. A point that `cover` crops is outside 0 to 1. Sent frames are never mirrored, so a mark made on a frame lands on the same spot in the mirrored preview.

To draw the camera preview in your own call view, give `LiveVideoPreview` the call's `videoPreview` element and `videoFacingMode`, with the same `aspectRatio`, `fit`, `mirrorUserCamera`, and `overlay`. Draw it only while `videoPreview` is not `null`.

The captions stay at the newest words until the person scrolls up. `LiveCaptionsPanel` takes `composer` and `empty`. Each one replaces the text composer or the empty state. `null` draws nothing.

### Your relay

The relay is server code. To authenticate the conversation and resume a call in your relay, see [Your relay](https://github.com/masudl-hub/theoremai/blob/main/web/README.md#your-relay).

To build your own call view, draw the call that `useLiveCall` returns. It holds the state of the call, its captions, and its controls. `LiveCaptionsPanel` from `@theoremjs/react/ui` draws the captions.

To draw the call's lines in a chat of your own, take `liveCaptionLines(call.captions)` from `@theoremjs/react/live`. It gives each line the session named (see [Lines of a live call](../docs/contracts/kernel.md#lines-of-a-live-call)) once, in the order the lines opened, as `{ id, role, blocks }`, with the words still being heard. When your store holds a line with the same `id`, draw yours and drop the live one. Lines that no `line` event named are left out.

### A custom browser transport

Use `withPageToolDispatch` when your screen reads turn events through a custom transport. See [A custom browser transport](https://github.com/masudl-hub/theoremai/blob/main/web/README.md#a-custom-browser-transport).

## Server

The handlers, the stores, and the client come from [`@theoremjs/web`](https://www.npmjs.com/package/@theoremjs/web). This package re-exports them as `@theoremjs/react/server` and `@theoremjs/react/client`. In the `@theoremjs/web` README:

- [Server options](https://github.com/masudl-hub/theoremai/blob/main/web/README.md#server-options): what `createTheoremHandler` takes.
- [Keep the conversation](https://github.com/masudl-hub/theoremai/blob/main/web/README.md#keep-the-conversation): the conversation stores, and your own database.
- [Share session authority](https://github.com/masudl-hub/theoremai/blob/main/web/README.md#share-session-authority): one session store for several server instances.
- [Build your own server](https://github.com/masudl-hub/theoremai/blob/main/web/README.md#build-your-own-server): the reply loop, for a server that is not a `fetch` handler.

## Build your own UI

The hooks give you the same state and actions that the ready-made components use. They draw nothing.

`useTheoremInterface` reads the interface of the profile from the server. `useTheoremChat` keeps the transcript, the streaming state, the drafts, the queue, and the gates.

`useTheoremChat` binds `createChatController` from `@theoremjs/web/client` to React. To draw the chat in another framework, or in none, use the controller directly. See [A chat with no framework](https://github.com/masudl-hub/theoremai/blob/main/web/README.md#a-chat-with-no-framework).

```tsx
import { createHttpTransport, useTheoremChat, useTheoremInterface } from '@theoremjs/react';

const transport = createHttpTransport({ endpoint: '/api/theorem' });

function MyChat() {
  const described = useTheoremInterface(transport);
  const chat = useTheoremChat({
    transport,
    iface: described.status === 'ready' && described.iface.type !== 'live' ? described.iface : null,
  });
  // chat.blocks, chat.streamBlocks, chat.phase, chat.handleSubmit
}
```

`chat.phase` is `'idle'`, `'streaming'`, or `'gated'`. `chat.waitingGate` is the gate that waits for the person, and `null` when none waits. A page gate is never one, because the page answers it. The actions are `handleSubmit`, `handleStop`, `handleSendNow`, and `handleToolDecision`.

The composer's draft is not part of `chat`, so typing does not draw your component again. Where you draw the draft, call `useChatDraft(chat.controller)`: it returns `{ draftText, draftParts }`, and draws that component on each change. To read the draft once, use `chat.controller.getState().draftText`. Set it with `chat.setDraftText`.

`chat.backgroundJobs` lists the tool calls that still run in the background, each as `{ callId, label, tool }`, where `tool` is the name of the tool the call runs. A call leaves the list when its late result lands. `backgroundJobs(blocks)` gives the same list from a transcript. `ChatComposerBar` takes `layout` and `backgroundJobs`, as `TheoremChat` takes `composerLayout`.

`handlePendingMove(id, direction)` moves a pending message among those of its kind. `ChatComposerBar` draws a move only when `composerPendingMoves` from `@theoremjs/agents/interface` says the message can go that way: a message alone in its kind has none.

A pending message with `saved` set is one the host saved itself (`intake` on `createTheoremHandler`). `ChatComposerBar` draws it with the label `@theorem.composer.pending.saved`, "Sent", and no actions, because the page cannot change it. It leaves the list when a reply reads it.

### Place the pieces yourself

`TheoremChat` is built from two pieces in `/ui` that you can place apart: `TheoremChatComposer` and `TheoremChatTranscript`. Each takes the `chat` from `useTheoremChat` (its type is `TheoremChatState`) and the `iface` from `useTheoremInterface`. You decide where each one sits and when each one shows. Theorem moves neither of them.

```tsx
import { TheoremChatComposer, TheoremChatTranscript, TheoremSurface } from '@theoremjs/react/ui';

function Dock({ chat, iface }) {
  const [open, setOpen] = useState(false);
  return (
    <TheoremSurface>
      <div onFocus={() => setOpen(true)}>
        {open && <TheoremChatTranscript chat={chat} iface={iface} />}
        <TheoremChatComposer chat={chat} iface={iface} layout="row" />
      </div>
    </TheoremSurface>
  );
}
```

`TheoremChatComposer` takes `ask`, `layout`, `icons`, `pills`, `anotherDevice`, `placeholder`, `inputRef`, `inputComponent`, `triggers`, `refText`, `renderRef`, `emptyAction`, `renderStatus`, `renderPillWords`, `renderVoice`, `footnote`, `notice`, and `hiddenHold`. Pass it the `refText` you gave `useTheoremChat`.

Use `hiddenHold` when the person can hide the words of the chat's hold. Give it the `chat.held` object that they hid. The hold stays on and sends nothing, but its words no longer show. The next problem shows in their place: your `notice`, or a file or a voice note the composer could not take, with its `dismiss`. Each send the hold keeps back makes `chat.held` a new object, so its words show again. `ChatComposerBar` takes `hiddenHold` too.

`TheoremChatTranscript` takes the props of `ChatTranscript` that the chat does not give: `handle`, `emptyState`, `dividers`, `usage`, `bodyKindPlacement`, `stepLayout`, `showToolDurations`, `toolFailureReasonKinds`, `showWorkStatus`, `showResumedNotice`, `nameAppears`, `renderRef`, `turnKeyOf`, `turnTimeOf`, `loadEarlierWithin`, `drawWithin`, and `slots`. Its `handle` is the handle of the profile when you leave it out. `placeBlocks` places blocks of your own among the chat's, such as a live call's lines that your store does not hold yet (see `liveCaptionLines`): it gets the chat's blocks and answers the blocks to draw. Keep it stable with `useCallback`. The chat never holds, sends, or saves your blocks. Put both pieces inside one `TheoremSurface`. It takes what `TheoremChat` takes for the look and the media: `theme`, `mode`, `labels`, `detectCodeLanguage`, `media`, `resolveMedia`, and `mediaViewer`.

Use `pills` to show your own notice in the pill row of the `row` layout, for example "New from your agent" while the chat is closed. Each pill is `{ id, label, icon?, onSelect? }`. It comes after the working pill and the background calls, and looks like them. The icon goes before the words. A click calls `onSelect`. A pill without `onSelect` only shows.

The two pieces read one clock: `chat.turnClock`. So the working pill of the composer and the status line of the transcript show the same time. `chat.workingSince` is when the reply in progress started, less its waits for approval. For a reply that runs elsewhere, it is `chat.runningElsewhere.since`. `chat.shownBlocks` is what the transcript shows: `chat.blocks`, then `chat.streamBlocks`.

To draw one piece in your own way, use `ChatTranscript` and `ChatComposerBar` from `/ui`, or draw from `chat.shownBlocks`. Pass `clock={chat.turnClock}` to `ChatTranscript` and `workingSince={chat.workingSince}` to `ChatComposerBar` so their times agree.

The composer bar has a selector for the model, its effort, and each option. When their values do not fit the bar, each selector shows only its icon, and a tooltip gives its name and value. When the icons do not fit either, the row scrolls inside the composer. A control you pass as `generationSelect` keeps its own look and scrolls with the row.

A tool call that runs on in the background after its reply ends shows as running, with "⋅ running in the background" after its name (`@theorem.transcript.tool_background`). When the call's end reaches the transcript, the row where the call was made reads "started …" with its running words (`@theorem.transcript.tool_started`), and the end is a row of its own where the call ended: its done label, or its failed label. A later reply follows that row; with none, the row stands alone.

A cancelled call never ends, so its row does not wait. It has the failed look: its tool's running label, then "cancelled" (`@theorem.transcript.tool_cancelled`). A call with no running label shows its tool's name in words.

Your server can also find from its own records how a saved call ended after its run. For a call that went on as a job, it sets the call's `operationId` to the job and its state to `{ phase: 'background', setBy: 'host' }`, then places the job's end with `withToolEnd`. The row reads "started …" once the end is in, as a background call's row does. For a call that ended where its run left it running, it sets `{ phase: 'complete', setBy: 'host', output }` or `{ phase: 'error', setBy: 'host', failure }`, and the row draws as that phase does. A call whose end none of its records holds, or a gate nobody answered before it lapsed, is a failed call: set `{ phase: 'error', setBy: 'host', failure }` with the failed label as `activityPast` (`failedActivity` from `@theoremjs/agents` gives it, from the tool's labels and the call's input). Set `readBack` on any of them only when the model read something of the call; history replays it then, and leaves the call out without it.

A gate after the first gate of a reply is a row, not a card. It keeps the waiting look, with "waiting" after its name (`@theorem.transcript.tool_gated`).

A failed tool call in `ChatTranscript` shows its failure in the person's wording: the row shows the failure's `error`, which the server words in the profile's labels. The message the model read shows only in the call's details, with its `code`, `kind`, and `details`.

`ChatTranscript` places `citation` blocks after the answer text by default (the Sources strip under the prose). Pass `bodyKindPlacement={{}}` when citations must stay in stream order between text segments (inline citations).

`ChatTranscript` folds a reply's thoughts and tool calls, with the words the reply wrote between them, under its work status ("Worked for 22s"). Pass `stepLayout="inline"` to keep each where it came. A channel that sends each piece of words as its own message, as a text message does, then reads the same as the page:

- All the words show in the open.
- Calls side by side are one row. One call shows its own label. Several show their count and open to each call.
- Each thought is one folded line, "Thought: …", that opens to the whole of it.
- The work status is a line with nothing under it.

Pass `showToolDurations={false}` to leave out how long each call ran.

### Case of a tool's label

A tool writes its label to read after a name ("wrote a note"). Where the label stands alone, as a call's row, a background pill, a host call's heading, or a live call's status, Theorem shows it as written. Pass `toolLabelCase="sentence"` to raise its first character ("Wrote a note"), or `toolLabelCase="lower"` to lowercase the whole label, titles filled into it included ("wrote a note called plan"). The stored label does not change. A tool with no label shows its name in words, and the case does not touch it.

`toolLabelCase` is a prop of `TheoremChat`, `TheoremChatTranscript`, `TheoremChatComposer` (its background pills), `ChatTranscript`, `ChatComposerBar`, `LiveCaptionsPanel`, `TheoremHost`, `LiveRunner`, `LiveCallTile`, `TheoremSurface` and `TheoremLabelsProvider`. A provider that sets it governs everything inside it.

A failed call's row shows the call's failed label and then a sentence on why it failed. Pass `toolFailureReasonKinds` to keep that sentence only for the failure kinds you name, such as `['cancelled', 'declined']`; `[]` leaves it out of every row. The model still reads the failure, and the call's detail still holds it.

Pass `showWorkStatus={false}` to leave out a reply's work status ("Working for 12s", "Worked for 3.5s"). A reply whose steps fold under the status keeps it as the fold's trigger, without the time ("Worked"). Any other reply shows none.

Pass `nameAppears="with-content"` to keep a reply's name back until the reply has something to show: its work status, a call, a gate, words, media, or an image's placeholder. By default the name shows as soon as the reply starts.

The hooks and the client write no English text. They return kinds, codes, and states. You write the words.

- A failure is a `ClientFailure`: `{ error, errorKind, errorInternal? }`. Show `error` to the user. It is the wording of the profile. `errorKind` and `errorInternal` are for your code.
- An attachment problem is an `AttachmentValidationIssue`. Use `attachmentIssueText(issue, iface.labels)` from `@theoremjs/agents` to get its text.
- A provider can end a live call after it gives a warning. This is not a failure. `LiveSessionClient` calls `onSessionEnded(session)`. `session.message` is the wording of the profile (`live.session_ended`). `session.ended` has the close code and the timing.
- The state of the UI is given as values, such as `liveState`, the work status, and the hint ids. You choose the words for them.

### Which messages draw again

The transcript draws a message again only when what the message is given changes. Typing draws no message. A streamed token draws the reply that is streaming. Every other message keeps what it drew, and its slots are not called again.

- Keep the identity of what you pass: each function in `slots`, `renderRef`, `turnKeyOf`, and `turnTimeOf`. Declare them outside your component, or use `useCallback`. A new function draws every message again.
- A slot that reads a value of your app must change identity when that value changes, for example with `useCallback(draw, [value])`. With the same function, a message keeps what the slot drew before.

### Draw under a reply

To draw your own part under a reply, such as a card that a tool's result asks for, pass `slots={{ reply }}` to `ChatTranscript` or `TheoremChatTranscript`, or `transcript={{ slots: { reply } }}` to `TheoremChat`. `reply` is called for each reply and draws inside its message, under what the reply wrote. Without it, or with `reply: null`, nothing is drawn.

`reply` receives a `ChatReply`:

| Field | Meaning |
| --- | --- |
| `blocks` | The reply's blocks, as the transcript draws them. Its tool calls are among them, each with its output when it settled. |
| `host` | The `host` value of each of the reply's blocks that has one, in order, its `turn-done` blocks too. Empty when there is none. |
| `streaming` | `true` while the reply is on its way. |

Your server sets the values. In `beforeSave`, set `host`, a JSON object, on a block of the reply (see [Shape the save that ends a reply](../web/README.md#shape-the-save-that-ends-a-reply)). Read the reply's tool outputs there when the value comes from a tool. Theorem saves the value with the block and never reads it. The page cannot set it.

```ts
// server
beforeSave: async (at, reply) => ({
  told: [],
  blocks: reply.blocks.map((block) =>
    block.kind === 'turn-done' ? { ...block, host: { card: 'join', room: roomOf(reply.blocks) } } : block,
  ),
}),
```

```tsx
// page
type JoinCard = { card: 'join'; room: string };

const drawJoinCard = ({ host }: ChatReply<JoinCard>) => {
  const join = host.find((value) => value.card === 'join');
  return join ? (
    <ActionCard title={`Join ${join.room}`} actions={<Button label="Join" onClick={() => open(join.room)} />} />
  ) : null;
};

<TheoremChat<JoinCard> endpoint="/api/theorem" transcript={{ slots: { reply: drawJoinCard } }} />
```

`TheoremChatTranscript` takes the slot as `slots={{ reply: drawJoinCard }}`, with the same type argument.

The type argument is the type of your values, a JSON object type. Theorem does not check their shape against it.

These rules apply:

- A reply has its values once it is saved. The chat reads the conversation again when each reply ends, so the slot gets the values then, and gets the same values after a reload. While the reply streams, `host` is empty.
- A reply that waits on a gate has no values until it ends: its blocks reach `beforeSave` in the save after the person answers.
- A profile that keeps no conversation (`'stateless'`) saves no reply, so `host` is always empty. Draw from `blocks` there.
- With `tools.showData: false`, each tool call in `blocks` has `null` output and `{}` arguments, as the transcript shows it. What a tool made for the person is a `client-renderable` block of its own, and stays whole. The `host` values are unchanged.

### Draw beside a message's time

Each message has a details row: its time and copy button. The row shows while the message is hovered or has focus, after a tap, and for a few seconds when the message lands. On a screen that cannot hover, a hidden copy button takes no tap: the tap shows the row, and the next tap copies. A keyboard or a screen reader can press the button at any time. A tap opens no tooltip on the button; a mouse and a keyboard do. The copy button's tooltip, the time's hover card, and the time's count are there only while the row shows, so a long transcript keeps none of them for the messages that nobody looks at. `slots.details` adds your own part right after the time, on the user's messages and on replies. It receives a `ChatMessageDetails`:

| Field | Meaning |
| --- | --- |
| `sender` | `'user'` or `'assistant'`. |
| `blocks` | The message's blocks, as the transcript draws them. |
| `host` | The `host` value of each of the message's blocks that has one, in order, its `turn-done` blocks too. |

Neighbouring blocks from one side share one message. To keep them apart by your own values, pass `turnKeyOf`: it takes a block's `host` value and returns a key.

```tsx
type Said = { desk: string };

<ChatTranscript<Said>
  blocks={blocks}
  handle="Harbor"
  turnKeyOf={(host) => host.desk}
  slots={{ details: ({ host }) => (host[0] ? <Token label={host[0].desk} /> : null) }}
/>;
```

These rules apply:

- Neighbouring blocks share a message only when their keys are equal. A block with no `host` has no key, and shares a message only with a block that has none.
- A message gets its `host` values once it is saved. Until then, `host` is empty.
- A reply on its way has no details row yet.
- Without `slots.details`, the row is unchanged. Without `turnKeyOf`, messages join as before.

### Draw after each part of a message

`slots.afterPart` draws your own part right after each part a message draws. Use it to mark one block of a message by its `host` value when neighbouring blocks share the message. It receives a `ChatDrawnPart`:

| Field | Meaning |
| --- | --- |
| `sender` | `'user'` or `'assistant'`. |
| `blocks` | The blocks the part draws: one block's words or file, or a run the transcript draws as one (tool calls, images and videos, or sources side by side). |
| `message` | The message's blocks, in order, its `turn-done` blocks too. |
| `streaming` | `true` while the reply is on its way. Always `false` on the person's messages. |

```tsx
type Said = { checked?: boolean };

<ChatTranscript<Said>
  blocks={blocks}
  handle="Harbor"
  slots={{
    afterPart: ({ blocks }) =>
      blocks.some((block) => (block.host as Said | undefined)?.checked) ? <Text>Checked</Text> : null,
  }}
/>;
```

These rules apply:

- On the person's words, the part draws inside the bubble, under the words. On the person's file, and on a reply, it draws under the part.
- A reply's gate cards, and the steps folded in its trace, are not parts.
- Without `slots.afterPart`, nothing is drawn.

### Draw the name, the calls, and the words yourself

Nine more `slots` stand in for parts the transcript draws. Use them to change how a part looks or moves. Each one you leave out keeps the transcript's own.

| Slot | Stands in for | Receives |
| --- | --- | --- |
| `name` | A reply's name, where the name shows (`nameAppears`). | `{ handle, streaming }` |
| `toolCalls` | Each list of tool calls: in a reply, in its trace, and in an agent call's detail. | `{ list, streaming }`. `list` is what the transcript gives Astryx's `ChatToolCalls`; each call also has `tool`, the whole call the row draws (`ToolCall` from `@theoremjs/agents/interface`): its tool's `name`, its `access`, its `arguments`, its `state` and the rest. Astryx's list draws none of it; to mark a call by its tool or its access, draw the rows in this slot. A call that went on in the background has `background`: `running` until it ends, then `started`, on the row that only says it started. A `started` row has `status: 'pending'` and no outcome, and nothing is still to come on it, so draw it as settled. |
| `markdown` | The Markdown of a reply's words and thoughts. | What the transcript gives Astryx's `Markdown`, its `children` and `isStreaming` among them. |
| `status` | The words of a reply's work status ("Working for 12s", then "Worked for 22s"). With a trace, they are the trigger that opens it. | `{ words, streaming }`. Its type is `ChatTurnStatus`. |
| `signIn` | A sign-in the reply asks for: the ask while the call waits, then the line once the person signed in. | The sign-in (`ChatSignIn`), then Theorem's part, to keep, wrap, or replace. `state: 'asking'` has `tool`, `gate`, `answering` (`'auth'`, `'deny'` or `null`), `authenticate(secret?)` and `decline()`. `state: 'signed-in'` has `tool` and `signedIn`. Return `null` from it, or pass `signIn: null`, to show nothing. |
| `askAnswers` | A card's answers, under the row of the call that asked: each question over its answer, or one line that the person skipped. They take the place of a message of the person's own. | The answers (`ChatAskAnswers`: `tool`, `card`, `response`, `files`, the photos and videos its uploads name by place (`SentFile`), and `delivery`: `'sent'`, `'sending'` or `'not_sent'`), then Theorem's part, to keep, wrap, or replace. Pass `askAnswers: null` to show nothing. Sending and Not sent with Retry show under it either way. |
| `askDate` | How a date the person picked reads in a card's answers. | The day as YYYY-MM-DD; return its words. A range reads its two days with `@theorem.ask.answer_date_range`. Default: the locale's weekday, day, month and year. |
| `sources` | Each row of sources in a reply: a chip for each source that fits, then one that opens the rest. A reply's sources are one row under its words; with `bodyKindPlacement={{}}`, a row for each run of them where they were cited. | The row (`ChatSourceRow`: `citations`, its sources as the chips draw them; `blocks`, the citation blocks it draws; `message`, the reply's blocks, the calls the sources came from among them; and `streaming`), then Theorem's part, to keep, wrap, or replace. Pass `sources: null` to show nothing. |
| `voice` | Each voice note: one the person sent, one in a reply, and a clip in a call's result. To draw a voice note in the composer, use `renderComposerVoice`. | The note (`ChatVoiceNote`: `src`, the address it plays from, `mimeType`, left out when a call's result does not say it, and `from`, `'user'` or `'assistant'`), then Theorem's part, to keep, wrap, or replace. Pass `voice: null` to show nothing. A saved file reaches the slot once `resolveMedia` returns its address; until then, the chat shows the file name. |

`streaming` is `true` while the reply is on its way. A call's `key` is its operation id, or its call id. It stays the same from the live reply to the saved one.

What `status` returns stays mounted from "Working" to "Worked", so you can animate the change. It mounts again in two cases: the reply gets its first thought or call while it runs, so its words move into the trace's trigger; or the reply has no status to show, as when it ends with no time and no trace.

```tsx
<ChatTranscript
  blocks={blocks}
  handle="Harbor"
  slots={{
    toolCalls: ({ list }) => <ChatToolCalls {...list} isDefaultExpanded />,
  }}
/>;
```

### Load older messages as the person scrolls back

A long conversation opens on its newest messages when your store pages its transcript (`pageBlocks`, see the [web README](../web/README.md#keep-the-conversation)). `TheoremChat` and `TheoremChatTranscript` then load the page before the first message as the person scrolls up to it. The message the person reads stays where it is while each page lands above it. At the start of the conversation, nothing more loads and nothing shows above it.

Set `loadEarlierWithin` to load a page before the person reaches the top: the distance from the top, in heights of the view that scrolls the transcript. Default `0`: the page loads once the first message comes into view.

```tsx
<TheoremChat endpoint="/api/theorem" transcript={{ loadEarlierWithin: 1 }} />
```

- While a page loads, the top shows "Loading earlier messages…" (`@theorem.transcript.loading_earlier`). Pass `slots.loadingEarlier` to draw your own line there, or return `null` from it to show nothing.
- When a page does not load, the top shows "Couldn't load earlier messages." (`@theorem.transcript.earlier_failed`) and a "Try again" link (`@theorem.transcript.load_earlier_again`). The messages already loaded stay where they are. The transcript does not ask for the page again until the person does. To draw your own line, pass `slots.earlierFailed`. It gets `retry`, which asks for the page again.
- `ChatTranscript` takes `earlier` and `onLoadEarlier`. Pass it `useTheoremChat().earlier` and `useTheoremChat().handleLoadEarlier`.

### Draw what a tool makes

Use `slots.clientRenderable` to draw what a tool makes for the person, such as a sketch the model writes. The tool names those fields in `clientRenderable`. Without the slot, the transcript draws nothing for them.

```tsx
const drawMade: ChatClientRenderableSlot = (block) => {
  if (block.name !== 'draw_sketch') return null;
  const source = block.draft ? block.draft.source : block.content?.source;
  return <Sketch source={String(source ?? '')} isWriting={block.draft !== undefined} />;
};

<TheoremChat transcript={{ slots: { clientRenderable: drawMade } }} />
```

| The block has | What it means |
| --- | --- |
| `draft` only | The model is writing the first one. Each field holds the text so far, which can stop in the middle of a tag or a word. |
| `content` only | A call that passed. Draw it. |
| `draft` and `content` | The model is drawing it again. Take `content` away and draw `draft` in its place. If the new call fails, `draft` goes and `content` stands again. |

- The block keeps its `id` while it is drawn again, so your component stays mounted.
- A reply can hold several. Each one stands after the call that first drew it.
- After a reload, the block has the same `content`.
- With the slot, an item has one row for its calls, however many times the model drew it: the call at work, or else the last one that passed. While the reply continues, a call that failed keeps its row, which reads as still at work, because the model can draw the item again. If the reply ends and no call passed, the last one shows that it failed. Without the slot, each call has its own row.
- `block.content` holds the fields as the tool declared them. Theorem does not check their type again on the page.
- The card of questions is not passed to this slot: the composer draws it.

### Draw only the messages near the view

Set `drawWithin` when a long conversation makes the page heavy. Every drawn message costs memory for its components and its page elements, even when the person cannot see it. With `drawWithin`, the transcript draws only the messages near the view. The chat keeps every message it has loaded, so a message that comes back is drawn again from memory. The transcript asks the server for nothing.

`drawWithin` is the distance above and below the view, in heights of the view that scrolls the transcript. Default: every message is drawn.

```tsx
<TheoremChat endpoint="/api/theorem" transcript={{ drawWithin: 3 }} />
```

```
   message 1   drawn: always the first
   (room)      not drawn: more than drawWithin views above
   message 8   drawn  ┐
   message 9   drawn  │ within drawWithin views
 ┌───────────────────┐│
 │ the view          ││
 └───────────────────┘│
   message 12  drawn  ┘
   (room)      not drawn: more than drawWithin views below
   message 20  drawn: always the last
```

- A message that is not drawn leaves empty room as tall as the message was when last drawn. The scroll position and the scrollbar do not move.
- A message comes back when it is again within `drawWithin` views.
- A message that gives way or comes back does not set the scroll position. A message can come back with a new height, for example after the view changes width. Then the browser's scroll anchoring keeps the message the person reads where it is. While the chat follows its newest message, the chat alone moves the view.
- Tested in Chromium. In Playwright's WebKit, scrolling up with the wheel snaps back while messages give way and come back. Real Safari is not checked.
- These messages are always drawn: the first, the last, the message that holds the focus, and a message that has not had a height yet. So a new page of older messages is drawn once, then gives way to room when it is far.
- Older pages load as before (`loadEarlierWithin`). A reply that streams at the foot stays drawn.

A message that is not drawn is not on the page. This has some effects:

- The browser's find-in-page does not find its words until the message comes back within reach.
- A selection or a copy of the whole page does not include its words.
- A message drawn again starts fresh. A fold that the person opened, such as a tool call's detail, is closed again.
- A message drawn again shows the address that `resolveMedia` gave its media before. The transcript does not ask the resolver again.
- A message that held the focus, or had no height because its view was hidden, when it left reach stays drawn. It can give way to room after it comes back within reach and leaves again.

### Date messages by your own record

A reply is dated from its end, and any other message from when the page first showed it. To date messages by your own record, pass `turnTimeOf`: it takes a block's `host` value and returns when the block was written, in milliseconds since the epoch, or `undefined`.

```tsx
type Said = { writtenAt?: number };

<ChatTranscript<Said>
  blocks={blocks}
  handle="Harbor"
  turnTimeOf={(host) => host.writtenAt}
/>;
```

- The user's message takes the first time its blocks give, and a reply takes the last.
- Your time replaces Theorem's. A message whose blocks give none keeps Theorem's.

`ActionCard` is the frame of the gate cards: their width, a title with an `icon` before it and a `tag` at its end, the body (`children`), and a row of buttons (`actions`) at the end. `ApprovalCard` and `AuthChallengeCard` are built on it. Build your own cards on it so that they look like the gate cards. Give `AuthChallengeCard` an `onDecline`, and it draws "Not now".

## Panes, motion and trace charts

Set `--theorem-pane-background` on a containing element to change the fill of raised panes within it. The default is `--color-background-card`.

Set `--theorem-pane-edge` on a containing element to change the gap its raised panes keep from the page's end and bottom edges, for example `0px` where the page around them is already inset. The default is 12px at the end and 12px or 16px at the bottom.

Set `--theorem-pane-divider` to change the line between a wide pane's overview and its detail. The default is `1px solid var(--color-border)`. Set `none` to draw no line.

### The transcript's motion

| Property | What it sets | Default |
| --- | --- | --- |
| `--theorem-chrome-transition` | How a message's time and copy button fade in. | `opacity 160ms ease` |
| `--theorem-generating-easing` | The easing of the pulse while an image is made. | `ease-in-out` |

### The trace charts' look

Set a property on any element above the trace. A property you do not set keeps Theorem's value.

| Property | What it sets | Default |
| --- | --- | --- |
| `--theorem-trace-clear` | The first series, and the figure beside a chart's headline. | `light-dark(#0d1e37, #b4c6e2)` |
| `--theorem-trace-shade-1` | A later series. | `light-dark(#3b5580, #6582ad)` |
| `--theorem-trace-shade-2` | A later series. | `light-dark(#7f95b7, #3b5078)` |
| `--theorem-trace-shade-3` | A later series. | `light-dark(#bcc8da, #22345a)` |
| `--theorem-trace-failed` | Whatever failed. | `light-dark(#8e2a28, #cd5f55)` |
| `--theorem-trace-hatch-base` | The ground of the hatched series. | `light-dark(#e4e7ec, #2b2f36)` |
| `--theorem-trace-hatch-stripe` | The stripes of the hatched series. | `light-dark(#9aa3b1, #6b727d)` |
| `--theorem-trace-tick-size` | The size of axis and row labels. A long row name in the timeline is cut to fit 11px text. | `11px` |
| `--theorem-trace-tip-padding` | The space inside a chart's hover card. | `6px 8px` |
| `--theorem-trace-tip-border` | The line around a chart's hover card. | `1px solid var(--color-border)` |
| `--theorem-trace-nest-indent` | How far a nested step sits in. | `20px` |
| `--theorem-trace-step-transition` | How a step in the story fades. | `opacity 120ms ease` |

## Wording

Each line of text in the ready-made UI is an Astryx i18n message. Theorem messages use `@theorem.*` keys. `THEOREM_UI_CATALOG` lists them, with a description and the values that each one takes. Astryx messages use `@astryx.*` keys.

Use `labels` to replace any message, for each locale:

```tsx
<TheoremChat
  labels={{
    en: {
      '@theorem.chat.greeting': 'What shall we plan?',
      '@theorem.composer.placeholder': 'Write to @{handle}',
      '@astryx.chatSendButton.send': 'Go',
    },
    de: { '@theorem.chat.greeting': 'Woran arbeiten wir?' },
  }}
/>
```

`LiveRunner`, `TheoremHost`, `TheoremDecision`, and `TheoremEmbedding` accept the same prop.

- The locale is the locale of your Astryx `InternationalizationProvider`. Without a provider, it is `en`.
- Your own Astryx `messages` and `overrides` also apply. They replace the defaults.
- The component checks the labels when it mounts. It throws an error that names the locale and the key if:
  - a `@theorem.*` key is unknown
  - a message is not valid ICU
  - a message does not use a value that its line is given
  - a key is not in `@theorem.*` or `@astryx.*`
- Labels are shown as text. They are never shown as HTML.

Two messages word names that come from your code or your data. Use ICU `select` to replace some of them:

```tsx
labels={{
  en: {
    '@theorem.tool.name': '{tool, select, search_web {web search} other {{words}}}',
    '@theorem.data.field': '{field, select, due_at {Deadline} other {{words}}}',
  },
}}
```

- `@theorem.tool.name` words a tool where it has no activity label. `{words}` is the name in words.
- `@theorem.data.field` words a key of a value that has no schema `title`: in tool results, data views, request forms, and the list of missing fields.
- In a `select` case, write `_` for each character of the name that is not a letter, a digit, or `_`. A tool named `search-web` is the case `search_web`.
- The sign-in card, and the sign-in ask under a reply, say why they ask with `@theorem.gate.auth.detail`. They do not show the challenge's `message`, which is for your logs.

## More documentation

- [The wire](https://github.com/masudl-hub/theoremai/blob/main/react/docs/wire.md): the requests and events between the browser and the server, and the checks on each side.
- [Tool credentials](https://github.com/masudl-hub/theoremai/blob/main/react/docs/credentials.md): typed keys, OAuth, and token refresh, with a full callback route.
- [Composer, queue, and steer](https://github.com/masudl-hub/theoremai/blob/main/react/docs/composer.md): the actions for stash, queue, steer, and send now.
- [`@theoremjs/agents`](https://www.npmjs.com/package/@theoremjs/agents): profiles, tools, guardrails, and providers.

License: MIT.
