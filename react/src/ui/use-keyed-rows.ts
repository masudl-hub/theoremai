import { useRef } from 'react';
import type { KeyedRow } from './row-keys.ts';

/**
 * Keys an editable list by identity: a row keeps its key while its text changes, and `drop`
 * retires the key of a removed row so the rows after it keep theirs.
 */
export function useKeyedRows<T>(items: readonly T[]): {
  rows: KeyedRow<T>[];
  drop: (index: number) => void;
} {
  const keys = useRef<string[]>([]);
  const minted = useRef(0);
  while (keys.current.length < items.length) {
    keys.current.push(String(minted.current));
    minted.current += 1;
  }
  keys.current.length = items.length;
  return {
    rows: items.map((item, index) => ({ item, index, key: keys.current[index] ?? '' })),
    drop: (index) => {
      keys.current.splice(index, 1);
    },
  };
}
