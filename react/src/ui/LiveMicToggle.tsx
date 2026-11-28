import { Icon } from '@astryxdesign/core/Icon';
import { ToggleButton } from '@astryxdesign/core/ToggleButton';
import { IconMicrophone, IconMicrophoneOff } from '@tabler/icons-react';
import type { LiveCall } from '../components/live/use-live-call.ts';
import { useLabels } from './labels-provider.tsx';

/** The microphone toggle every live view draws. A slash on the icon means a click mutes. */
export function LiveMicToggle({ call, size }: { call: LiveCall; size?: 'sm' }) {
  const t = useLabels();
  return (
    <ToggleButton
      label={t('@theorem.live.microphone')}
      tooltip={t(call.isMuted ? '@theorem.live.unmute' : '@theorem.live.mute')}
      isIconOnly
      {...(size ? { size } : {})}
      isPressed={!call.isMuted}
      isDisabled={!call.sessionActive}
      icon={<Icon icon={IconMicrophone} />}
      pressedIcon={<Icon icon={IconMicrophoneOff} />}
      onPressedChange={call.handleToggleMic}
    />
  );
}
