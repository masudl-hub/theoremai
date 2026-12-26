import {
  attachmentIssueText,
  describeError,
  type LabelOverrides,
  labelText,
} from '@theoremjs/agents';
import type { ProfileInputsInterface } from '@theoremjs/agents/interface';
import { useCallback, useRef, useState } from 'react';
import { canStageVoice } from '../client/composer-attachments.ts';
import {
  ComposerVoiceRecorder,
  isVoiceRecorderFailure,
  type VoiceRecorderFailureCode,
} from '../client/voice-recorder.ts';
import type { InkWaveLevels } from './InkWaveform.tsx';

/** A voice note that could not be recorded or staged. */
export type VoiceFailure = {
  /** A recorder failure, or `too_many_files` when the message is already full. */
  code: VoiceRecorderFailureCode | 'too_many_files';
  /** What the user reads: the profile labels' `voice.<code>` (or the file-limit line). */
  error: string;
  /** Raw detail for the builder; never shown to the user. */
  errorInternal?: string;
};

function voiceFailure(
  err: unknown,
  fallback: VoiceRecorderFailureCode,
  labels: LabelOverrides,
): VoiceFailure {
  const code = isVoiceRecorderFailure(err) ? err.code : fallback;
  const internal = describeError(err);
  return {
    code,
    error: labelText(`voice.${code}`, {}, labels),
    ...(internal && internal !== code ? { errorInternal: internal } : {}),
  };
}

export function useComposerVoice(args: {
  inputs: ProfileInputsInterface;
  /** The interface's `labels`: the profile's wording for voice failures. */
  labels: LabelOverrides;
  pendingFiles: readonly File[];
  onVoiceStaged?: (file: File) => void;
  onVoiceClear?: () => void;
}) {
  /** When the recording in progress started; null while none is. */
  const [recordingSince, setRecordingSince] = useState<number | null>(null);
  const recording = recordingSince !== null;
  // why: The level changes each frame; a ref moves what reads it without drawing the composer again.
  const levelsRef = useRef<InkWaveLevels>({ input: 0, output: 0 });
  const [failure, setFailure] = useState<VoiceFailure | null>(null);
  const recorderRef = useRef<ComposerVoiceRecorder | null>(null);
  const onVoiceStagedRef = useRef(args.onVoiceStaged);
  const onVoiceClearRef = useRef(args.onVoiceClear);
  onVoiceStagedRef.current = args.onVoiceStaged;
  onVoiceClearRef.current = args.onVoiceClear;

  const ensureRecorder = useCallback((): ComposerVoiceRecorder => {
    recorderRef.current ??= new ComposerVoiceRecorder(args.inputs.voice?.accept ?? [], (level) => {
      levelsRef.current = { input: level, output: 0 };
    });
    return recorderRef.current;
  }, [args.inputs.voice?.accept]);

  const startRecording = useCallback(async () => {
    setFailure(null);
    const maxFiles = args.inputs.maxFiles;
    if (!canStageVoice({ fileCount: args.pendingFiles.length, maxFiles })) {
      setFailure({
        code: 'too_many_files',
        error: attachmentIssueText({ code: 'too_many_files', params: { maxFiles } }, args.labels),
      });
      return;
    }
    onVoiceClearRef.current?.();
    try {
      await ensureRecorder().start();
      setRecordingSince(Date.now());
    } catch (err) {
      setRecordingSince(null);
      setFailure(voiceFailure(err, 'unavailable', args.labels));
    }
  }, [args.inputs.maxFiles, args.labels, args.pendingFiles.length, ensureRecorder]);

  const stopRecording = useCallback(async () => {
    setFailure(null);
    try {
      const file = await ensureRecorder().stop();
      setRecordingSince(null);
      onVoiceStagedRef.current?.(file);
    } catch (err) {
      setRecordingSince(null);
      setFailure(voiceFailure(err, 'failed', args.labels));
    }
  }, [args.labels, ensureRecorder]);

  const toggleRecording = useCallback(async () => {
    if (recording) {
      await stopRecording();
      return;
    }
    await startRecording();
  }, [recording, startRecording, stopRecording]);

  const discardRecordingOrVoice = useCallback(() => {
    if (recording) {
      ensureRecorder().cancel();
      setRecordingSince(null);
    }
    onVoiceClearRef.current?.();
  }, [ensureRecorder, recording]);

  const disposeRecorder = useCallback(() => {
    recorderRef.current?.dispose();
  }, []);

  return {
    recording,
    recordingSince,
    levelsRef,
    failure,
    setFailure,
    toggleRecording,
    discardRecordingOrVoice,
    disposeRecorder,
  };
}
