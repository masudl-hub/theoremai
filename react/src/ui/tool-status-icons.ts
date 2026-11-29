'use client';

import { createContext, type ReactNode, useContext } from 'react';

/** A tool call's own status icons (`ChatTranscriptProps.toolStatusIcons`). */
export type ToolStatusIcons = { finished?: ReactNode; failed?: ReactNode };

/** The icons of the tool calls an icon draws inside; unset anywhere else. */
export const ToolStatusIconsContext = createContext<ToolStatusIcons | undefined>(undefined);

/** The app's icon for `status` on a tool call, and `otherwise` everywhere else. */
export function ToolStatusIcon({
  status,
  otherwise,
}: {
  status: keyof ToolStatusIcons;
  otherwise: ReactNode;
}): ReactNode {
  return useContext(ToolStatusIconsContext)?.[status] ?? otherwise;
}
