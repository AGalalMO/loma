'use client';

import { useEffect, useState } from 'react';

/** `value`, once it has stopped changing for `delay` ms: for search boxes that query as you type. */
export function useDebounced<T>(value: T, delay = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}
