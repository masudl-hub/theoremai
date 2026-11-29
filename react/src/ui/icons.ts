import type { IconName } from '@astryxdesign/core/Icon';
import {
  IconAlertTriangle,
  IconArrowDown,
  IconArrowsSort,
  IconArrowUp,
  IconCalendar,
  IconCheck,
  IconChecks,
  IconChevronDown,
  IconChevronLeft,
  IconChevronRight,
  IconChevronsLeft,
  IconChevronsRight,
  IconCircleCheck,
  IconCircleX,
  IconClock,
  IconColumns,
  IconCopy,
  IconDots,
  IconExternalLink,
  IconEyeOff,
  IconFilter,
  IconInfoCircle,
  IconMenu2,
  IconMicrophone,
  IconPlayerStopFilled,
  IconSearch,
  IconTool,
  IconUpload,
  IconX,
  type Icon as TablerIcon,
} from '@tabler/icons-react';
import { createElement, type ReactNode } from 'react';
import { ToolStatusIcon, type ToolStatusIcons } from './tool-status-icons.ts';

export type { ToolStatusIcons } from './tool-status-icons.ts';

const TABLER_BY_NAME: Record<IconName, TablerIcon> = {
  close: IconX,
  chevronDown: IconChevronDown,
  chevronLeft: IconChevronLeft,
  chevronRight: IconChevronRight,
  chevronsLeft: IconChevronsLeft,
  chevronsRight: IconChevronsRight,
  check: IconCheck,
  success: IconCircleCheck,
  error: IconCircleX,
  warning: IconAlertTriangle,
  info: IconInfoCircle,
  calendar: IconCalendar,
  clock: IconClock,
  externalLink: IconExternalLink,
  menu: IconMenu2,
  moreHorizontal: IconDots,
  search: IconSearch,
  arrowUp: IconArrowUp,
  arrowDown: IconArrowDown,
  arrowsUpDown: IconArrowsSort,
  funnel: IconFilter,
  eyeSlash: IconEyeOff,
  viewColumns: IconColumns,
  copy: IconCopy,
  checkDouble: IconChecks,
  wrench: IconTool,
  stop: IconPlayerStopFilled,
  microphone: IconMicrophone,
  upload: IconUpload,
};

/**
 * An icon registry entry that draws `toolStatusIcons[status]` on a tool call, and `otherwise`
 * everywhere else. Astryx draws a call's status as its theme's `success` or `error` icon, so a
 * theme registers this under those names for `toolStatusIcons` to apply:
 *
 * ```ts
 * defineTheme({ name: 'mine', icons: { success: toolStatusIcon('finished', mySuccessIcon) } })
 * ```
 *
 * `tablerIcons`, and so `theoremTheme`, already do. Usable in server code: only the icon it
 * returns runs in the client.
 */
export function toolStatusIcon(status: keyof ToolStatusIcons, otherwise: ReactNode): ReactNode {
  return createElement(ToolStatusIcon, { status, otherwise });
}

const drawn = Object.fromEntries(
  Object.entries(TABLER_BY_NAME).map(([name, Glyph]) => [
    name,
    createElement(Glyph, { size: '1em', stroke: 1.75, 'aria-hidden': true }),
  ]),
) as Record<IconName, ReactNode>;

/** Astryx semantic icon registry drawn from Tabler (replaces neutral's lucide set). */
export const tablerIcons: Record<IconName, ReactNode> = {
  ...drawn,
  success: toolStatusIcon('finished', drawn.success),
  error: toolStatusIcon('failed', drawn.error),
};
