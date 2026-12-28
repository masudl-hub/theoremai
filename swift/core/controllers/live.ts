/** @module A live call, as Swift makes and drives it. */

import {
  clientFailure,
  createLiveCallController,
  IPHONE_BARGE_IN_RMS,
  type LiveAudioOptions,
  type LiveCallEnd,
  type LiveCallInput,
  type LiveVideoFrame,
  type LiveVideoOptions,
} from '../../../web/src/client/index.ts';
import type { LiveCallEnding, LiveOpening, LivePicture } from '../app-types.ts';
import { cameraOver } from '../camera.ts';
import type { TheoremHost } from '../host.ts';
import { LISTS, type LiveCallFields } from '../states.ts';
import { Transcript } from '../transcript.ts';
import { onWords } from '../words.ts';
import { App, type AppFunctions, type Bridged, type Has } from './app.ts';
import { Emitter } from './emitter.ts';

export type LiveAsked =
  | 'connection'
  | 'hangUpReason'
  | 'onSnapshot'
  | 'onFrame'
  | 'onTurnEvent'
  | 'onSessionClosing'
  | 'onSessionReady'
  | 'onHostMessage'
  | 'onCallEnded';

/** What a call asks of the microphone. Each is on unless it is turned off. */
export type MicrophoneSettings = {
  echoCancellation?: boolean;
  noiseSuppression?: boolean;
  autoGainControl?: boolean;
};

/** The app's settings for a call. */
export type LiveCallSettings = Omit<
  LiveCallInput,
  'audio' | 'connection' | 'video' | 'pageTools' | 'hangUpReason' | `on${string}`
> & {
  /** What the call opens, when it is always the same. */
  connection?: LiveOpening;
  audio?: Omit<LiveAudioOptions, 'microphone'> & { microphone?: MicrophoneSettings };
  video?: Omit<LiveVideoOptions, 'onFrame' | 'camera'> & {
    /** The picture's size to ask for, in pixels. Default: 640 by 480. */
    camera?: { width?: number; height?: number };
  };
};

/** How often the app hears how loud each side is, while a call is on. */
const LEVELS_EVERY_MS = 50;

/** A picture without its bytes: `data` holds them already. */
function plain(frame: LiveVideoFrame | null): LivePicture | null {
  if (!frame) return null;
  const { id, data, mimeType, width, height, capturedAt, facingMode } = frame;
  return { id, data, mimeType, width, height, capturedAt, facingMode };
}

/** JSON has no words for an `Error`, so a failed call says its failure. */
function ending(end: LiveCallEnd): LiveCallEnding {
  return end.cause === 'failed' ? { cause: 'failed', failure: clientFailure(end.error) } : end;
}

export function live(
  settings: LiveCallSettings & Has<LiveAsked>,
  functions: AppFunctions,
): Bridged {
  const app = new App(functions);
  const { theoremHost } = globalThis as unknown as { theoremHost: TheoremHost };
  let draftVersion = 0;
  let handle = '';
  const transcript = new Transcript({});

  const input = (given: LiveCallSettings & Has<LiveAsked>): LiveCallInput => {
    const { audio, connection, video, pageTools, answers, ...rest } = given;
    handle = given.iface.identity.handle;
    const heard = <Value>(name: LiveAsked) => app.listener<Value>(answers, name);
    const onSnapshot = heard<unknown>('onSnapshot');
    const onFrame = heard<unknown>('onFrame');
    const onCallEnded = heard<LiveCallEnding>('onCallEnded');
    const tools = app.pageTools(pageTools);
    return {
      ...rest,
      audio: { bargeInRms: IPHONE_BARGE_IN_RMS, ...audio },
      connection: () =>
        answers.includes('connection') ? app.ask<LiveOpening>('connection') : (connection ?? {}),
      ...(video
        ? { video: { ...video, ...(onFrame ? { onFrame: (one) => onFrame(plain(one)) } : {}) } }
        : {}),
      ...(tools ? { pageTools: tools } : {}),
      ...(onSnapshot ? { onSnapshot: (frame) => onSnapshot(plain(frame)) } : {}),
      onTurnEvent: app.turnEvents(answers),
      onSessionClosing: heard('onSessionClosing'),
      onSessionReady: heard('onSessionReady'),
      onHostMessage: heard('onHostMessage'),
      onCallEnded: (end) => onCallEnded?.(ending(end)),
      ...(answers.includes('hangUpReason') ? { hangUpReason: () => app.now('hangUpReason') } : {}),
    };
  };

  const controller = createLiveCallController(input(settings), {
    startVideo: (send, options) =>
      cameraOver(theoremHost, () => {
        if (controller.getState().isVideoOn) void controller.toggleVideo();
      })(send, options),
  });

  let captions: LiveCallFields['caption'] | undefined;
  let captionsOf: unknown;
  const read = (): LiveCallFields => {
    const { videoPreview: _preview, captions: said, ...shown } = controller.getState();
    const { turns, ...caption } = said;
    if (captionsOf !== said || !captions) {
      captionsOf = said;
      captions = caption;
    }
    return {
      ...shown,
      rows: transcript.captionRows({ captions: said, pastCalls: shown.pastCalls }, handle),
      captionTurns: turns,
      caption: captions,
      draftVersion,
      traces: controller.traces.records() as LiveCallFields['traces'],
    };
  };
  const emitter = new Emitter(read, LISTS.live, (change) => app.change(change));

  let timer: ReturnType<typeof setInterval> | undefined;
  let told = { input: 0, output: 0 };
  const tellLevels = () => {
    const now = { input: controller.levels.input, output: controller.levels.output };
    if (now.input === told.input && now.output === told.output) return;
    told = now;
    app.tell('levels', now);
  };
  const changed = () => {
    emitter.changed();
    const isOn = controller.getState().sessionActive;
    if (isOn && timer === undefined) timer = setInterval(tellLevels, LEVELS_EVERY_MS);
    if (!isOn && timer !== undefined) {
      clearInterval(timer);
      timer = undefined;
      told = { input: 0, output: 0 };
      app.tell('levels', told);
    }
  };
  const stops = [
    onWords(emitter.changed),
    controller.subscribe(changed),
    controller.traces.subscribe(emitter.changed),
  ];
  emitter.flush();

  const { getState: _s, subscribe: _f, traces: _t, levels: _l, ...own } = controller;
  return {
    methods: {
      ...own,
      update(next: LiveCallSettings & Has<LiveAsked>) {
        controller.update(input(next));
        emitter.changed();
      },
      setTextDraft(text: string, version: number) {
        draftVersion = version;
        controller.setTextDraft(text);
      },
      sendText: (text?: string | null) => controller.sendText(text ?? undefined),
      grabFrame: () => plain(controller.grabFrame()),
    },
    flush: emitter.flush,
    close() {
      controller.close();
      emitter.flush();
      for (const stop of stops) stop();
      clearInterval(timer);
      emitter.close();
    },
  };
}
