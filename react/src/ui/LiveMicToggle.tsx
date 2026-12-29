import { Icon } from '@astryxdesign/core/Icon';
import { ToggleButton } from '@astryxdesign/core/ToggleButton';
import type { LiveCall } from '../components/live/use-live-call.ts';
import { Icons } from './icons.ts';
import { useLabels } from './labels-provider.tsx';
import { liveControlStates } from './live-rules.ts';

/** The microphone toggle every live view draws. A slash on the icon means a click mutes. */
export function LiveMicToggle({ call, size }: { call: LiveCall; size?: 'sm' }) {
  const { mic, isActive } = liveControlStates(useLabels(), call);
  return (
    <ToggleButton
      label={mic.label}
      tooltip={mic.tip}
      isIconOnly
      {...(size ? { size } : {})}
      isPressed={mic.isOn}
      isDisabled={!isActive}
      icon={<Icon icon={Icons.micOn} />}
      pressedIcon={<Icon icon={Icons.micOff} />}
      onPressedChange={call.handleToggleMic}
    />
  );
}
