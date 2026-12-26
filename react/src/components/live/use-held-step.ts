import { useEffect, useState } from 'react';
import type { LiveFinishedStep } from '../../client/live/live-captions.ts';

/**
 * The step that ended last, for `holdMs` after it ended; `null` after that, and always when the
 * host gives no hold. A step that ends later starts its own hold.
 */
export function useHeldStep(
  step: LiveFinishedStep | null,
  holdMs: number | undefined,
): LiveFinishedStep | null {
  const [expired, setExpired] = useState<LiveFinishedStep | null>(null);
  useEffect(() => {
    if (step === null || holdMs === undefined) return;
    const timer = setTimeout(() => setExpired(step), holdMs);
    return () => clearTimeout(timer);
  }, [step, holdMs]);
  if (holdMs === undefined || step === null || step === expired) return null;
  return step;
}
