'use client';

import { createContext, createElement, type ReactNode, useContext } from 'react';

/** A tool call's own status icons (`ChatTranscriptProps.toolStatusIcons`). */
export type ToolStatusIcons = { finished?: ReactNode; failed?: ReactNode };

/** The icons of the tool calls an icon draws inside; unset anywhere else. */
export const ToolStatusIconsContext = createContext<ToolStatusIcons | undefined>(undefined);

function ToolStatusIcon({
  status,
  otherwise,
}: {
  status: keyof ToolStatusIcons;
  otherwise: ReactNode;
}): ReactNode {
  return useContext(ToolStatusIconsContext)?.[status] ?? otherwise;
}

/**
 * An icon registry entry that draws `toolStatusIcons[status]` on a tool call, and `otherwise`
 * everywhere else. Astryx draws a call's status as its theme's `success` or `error` icon, so a
 * theme registers this under those names for `toolStatusIcons` to apply:
 *
 * ```ts
 * defineTheme({ name: 'mine', icons: { success: toolStatusIcon('finished', mySuccessIcon) } })
 * ```
 *
 * `tablerIcons`, and so `theoremTheme`, already do.
 */
export function toolStatusIcon(status: keyof ToolStatusIcons, otherwise: ReactNode): ReactNode {
  return createElement(ToolStatusIcon, { status, otherwise });
}
