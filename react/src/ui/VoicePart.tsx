import { createContext, useContext } from 'react';
import type { ChatVoiceNote, ChatVoiceSlot } from './reply-slot.ts';
import { VoiceNote } from './VoiceNote.tsx';

/** What the app draws for a voice note (`ChatTranscriptProps.slots.voice`); unset outside a transcript. */
export const VoiceSlot = createContext<ChatVoiceSlot | undefined>(undefined);

/** A voice note as the app's `voice` slot draws it: Theorem's own when left out, nothing for `null`. */
export function VoicePart(voice: ChatVoiceNote) {
  const slot = useContext(VoiceSlot);
  const standard = <VoiceNote src={voice.src} mimeType={voice.mimeType} />;
  if (slot === undefined) return standard;
  if (slot === null) return null;
  return <>{slot(voice, standard)}</>;
}
