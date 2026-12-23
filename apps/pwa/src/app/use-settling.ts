import type { UseQueryResult } from '@tanstack/react-query';
import { useState } from 'react';

type Answer = Pick<UseQueryResult, 'isPending' | 'isFetching' | 'isFetchedAfterMount'>;

/**
 * Whether a form still has to wait for its data. A screen that only shows can open on the copy of
 * the phone and correct itself; a form cannot, because it is rebuilt when a newer version arrives
 * and what the archer had typed goes with it. So it waits for the first answer, or for the server to
 * turn out to be unreachable. After that it never goes back to waiting.
 */
export function useSettling(query: Answer): boolean {
  const ready = !query.isPending && (!query.isFetching || query.isFetchedAfterMount);
  const [settled, setSettled] = useState(ready);
  if (ready && !settled) setSettled(true);
  return query.isPending || !(ready || settled);
}
