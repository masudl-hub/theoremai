import { sameShape } from '@theoremjs/agents/kernel';
import { useState } from 'react';

/** `value`, as the object last given while it still reads the same `depth` levels down. */
export function useStable<T>(value: T, depth: number): T {
  const [held] = useState(() => ({ value }));
  if (!sameShape(held.value, value, depth)) held.value = value;
  return held.value;
}
