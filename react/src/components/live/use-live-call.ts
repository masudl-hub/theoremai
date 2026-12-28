import {
  checkLiveCallInput,
  createLiveCallController,
  type LiveCallController,
  type LiveCallInput,
  type LiveCallState,
} from '@theoremjs/web/client';
import { useState } from 'react';
import { useController } from '../../hooks/use-controller.ts';

/** One live call: its state, captions, and controls. `LiveRunner` draws it. */
export type LiveCall = LiveCallState &
  Pick<LiveCallController, 'traces' | 'prepareAudio' | 'grabFrame' | 'setTextDraft'> & {
    iface: LiveCallInput['iface'];
    handle: string;
    /** How loud each side is now; a change of it draws nothing. */
    levelsRef: { readonly current: LiveCallController['levels'] };
    startCall: LiveCallController['start'];
    handleEnd: LiveCallController['end'];
    handleRestart: LiveCallController['restart'];
    handleSendText: LiveCallController['sendText'];
    handleToggleMic: LiveCallController['toggleMic'];
    handleToggleVideo: LiveCallController['toggleVideo'];
    handleFlipCamera: LiveCallController['flipCamera'];
    handleSnapshot: LiveCallController['snapshot'];
    resolveGateDecision: LiveCallController['resolveGate'];
  };

const create = (input: LiveCallInput) => createLiveCallController(input);
const release = (call: Pick<LiveCallController, 'close'>) => call.close();

/**
 * Owns a live call: its session client, state, and controls. The call lasts as
 * long as the component that calls this hook, so a host that calls it above its
 * routes keeps the call while the person moves between pages.
 */
export function useLiveCall(input: LiveCallInput): LiveCall {
  checkLiveCallInput(input);
  const [call, state] = useController(create, input, release);
  const [levelsRef] = useState(() => ({ current: call.levels }));
  return {
    ...state,
    iface: input.iface,
    handle: input.iface.identity.handle,
    traces: call.traces,
    levelsRef,
    prepareAudio: call.prepareAudio,
    grabFrame: call.grabFrame,
    setTextDraft: call.setTextDraft,
    startCall: call.start,
    handleEnd: call.end,
    handleRestart: call.restart,
    handleSendText: call.sendText,
    handleToggleMic: call.toggleMic,
    handleToggleVideo: call.toggleVideo,
    handleFlipCamera: call.flipCamera,
    handleSnapshot: call.snapshot,
    resolveGateDecision: call.resolveGate,
  };
}
