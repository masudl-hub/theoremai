/** @module A chat, as Swift makes and drives it. */

import {
  type ComposerPendingMessage,
  type ProfileInterface,
  removeComposerPendingMessage,
} from '@theoremjs/agents/interface';
import {
  type ChatController,
  type ChatHold,
  type ChatOptions,
  type ChatState,
  createChatController,
  createChatView,
  createHttpTransport,
  createInterfaceController,
} from '../../../web/src/client/index.ts';
import { pickersKeeper } from '../pickers.ts';
import { type ChatFields, type ChatHeld, LISTS } from '../states.ts';
import { Transcript, type TranscriptOptions } from '../transcript.ts';
import { onWords } from '../words.ts';
import { App, type AppFunctions, type Bridged, type Has, httpOptions } from './app.ts';
import { Emitter } from './emitter.ts';

export type ChatAsked =
  | 'refText'
  | 'sentIdOf'
  | 'turnKeyOf'
  | 'turnTimeOf'
  | 'placeBlocks'
  | 'onConversationChange'
  | 'onOptionsChange'
  | 'onTurnEvent';

/** The app's settings for a chat. */
export type ChatSettings = Omit<
  ChatOptions,
  'transport' | 'iface' | 'pageTools' | 'refText' | 'sentIdOf' | `on${string}`
> & {
  endpoint?: string;
  /** Left out, the chat asks the host for it. */
  iface?: ProfileInterface;
  /** How the transcript reads. */
  transcript?: TranscriptOptions;
};

const PLAIN: TranscriptOptions = {};

export function chat(settings: ChatSettings & Has<ChatAsked>, functions: AppFunctions): Bridged {
  const app = new App(functions);
  const transport = createHttpTransport(httpOptions(settings.endpoint));
  const described = createInterfaceController({ transport });
  let latest = settings;
  let pageTools = app.pageTools(settings.pageTools);
  let draftVersion = 0;

  const iface = () => latest.iface ?? described.getState().iface;
  const options = (): ChatOptions => {
    const {
      endpoint: _endpoint,
      iface: _iface,
      pageTools: _tools,
      transcript: _transcript,
      answers,
      ...plain
    } = latest;
    const profile = iface();
    return {
      ...plain,
      transport,
      iface: profile?.type === 'live' ? null : profile,
      ...(pageTools ? { pageTools } : {}),
      ...(answers.includes('refText')
        ? { refText: (ref) => app.now<string>('refText', ref) ?? ref.id }
        : {}),
      ...(answers.includes('sentIdOf') ? { sentIdOf: (host) => app.now('sentIdOf', host) } : {}),
      onConversationChange: app.listener(answers, 'onConversationChange'),
      onOptionsChange: app.listener(answers, 'onOptionsChange'),
      onTurnEvent: app.turnEvents(answers),
    };
  };

  const controller = createChatController(options());
  const view = createChatView(controller);
  const transcriptOf = (answers: readonly ChatAsked[]) =>
    new Transcript({
      ...(answers.includes('turnKeyOf')
        ? { turnKeyOf: (host) => app.now<string>('turnKeyOf', host) ?? '' }
        : {}),
      ...(answers.includes('turnTimeOf')
        ? { turnTimeOf: (host) => app.now<number>('turnTimeOf', host) }
        : {}),
      ...(answers.includes('placeBlocks')
        ? { placeBlocks: (blocks) => app.now<typeof blocks>('placeBlocks', blocks) ?? blocks }
        : {}),
    });
  let transcript: Transcript = transcriptOf(settings.answers);
  const pickers = pickersKeeper();
  // why: A hold that keeps a message back is a new object, which Swift, comparing by value, cannot see.
  let heldRead: ChatHold | null = null;
  let heldShown: ChatHeld | null = null;
  let heldCount = 0;
  const heldNow = (held: ChatHold | null): ChatHeld | null => {
    if (held !== heldRead) {
      heldRead = held;
      heldCount += 1;
      heldShown = held && { ...held, count: heldCount };
    }
    return heldShown;
  };
  const read = (): ChatFields => {
    const state = view.getState();
    const { shownBlocks: _shown, turnClock: _clock, session, ...shown } = state;
    const { draftText, draftParts } = controller.getState();
    const found = described.getState();
    const isLive = iface()?.type === 'live';
    return {
      ...shown,
      held: heldNow(state.held),
      rows: transcript.rows(state, iface() ?? null, latest.transcript ?? PLAIN),
      pickers: pickers(iface() ?? null, session, state.options),
      draftText,
      draftParts,
      draftVersion,
      described: isLive ? 'live' : latest.iface ? 'ready' : found.status,
      describeFailure: latest.iface ? null : found.failure,
    };
  };
  const emitter = new Emitter(read, LISTS.chat, (change) => app.change(change));
  const stops: (() => void)[] = [];
  const stopWords = onWords(emitter.changed);
  const { traces } = transport;
  const stopTraces = traces?.subscribe(() => app.tell('trace', traces.records().at(-1)));

  const { getState: _state, subscribe: _subscribe, update: _update, ...own } = controller;
  return {
    methods: {
      ...own,
      /** Takes a waiting message away. One that the host saved is the host's, and stays. */
      removePending(id: string) {
        controller.setPendingMessages((all) => removeComposerPendingMessage(all, id));
      },
      /** Its answer comes after all that was called before it, and after what that changed. */
      settled() {},
      /** Someone looks at the chat: from here on it asks the host for what it shows. */
      follow() {
        if (stops.length > 0) return;
        if (!latest.iface) {
          stops.push(
            described.subscribe(() => {
              controller.update(options());
              emitter.changed();
            }),
          );
        }
        stops.push(controller.subscribe(emitter.changed));
        emitter.flush();
      },
      /** Nobody looks at the chat now. A reply that runs goes on, and `follow` says what came of it. */
      unfollow() {
        for (const stop of stops.splice(0)) stop();
      },
      update(next: ChatSettings & Has<ChatAsked>) {
        if (String(next.pageTools) !== String(latest.pageTools)) {
          pageTools = app.pageTools(next.pageTools);
        }
        // why: The app may answer otherwise now, and the rows keep what it answered.
        if (String(next.answers) !== String(latest.answers)) {
          transcript = transcriptOf(next.answers);
        }
        latest = next;
        controller.update(options());
      },
      /** What the next turn starts from. It grows with the chat, so it is told only when asked for. */
      session: () => controller.getState().session,
      setDraftText(text: string, version: number) {
        draftVersion = version;
        controller.setDraftText(text);
      },
      setDraftParts(parts: ChatState['draftParts'] | null, version: number) {
        draftVersion = version;
        controller.setDraftParts(parts ?? undefined);
      },
      sendNow: (source?: ComposerPendingMessage) => controller.sendNow(source ?? undefined),
    } satisfies Partial<Record<keyof ChatController, unknown>> & Bridged['methods'],
    flush: emitter.flush,
    close() {
      stopTraces?.();
      stopWords();
      for (const stop of stops.splice(0)) stop();
      emitter.close();
    },
  };
}
