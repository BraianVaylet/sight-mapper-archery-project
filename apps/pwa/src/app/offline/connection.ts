import { isApiError } from '@sight-mapper/client';
import {
  notifyManager,
  onlineManager,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import { useCallback, useSyncExternalStore } from 'react';

/** Whether the phone says it has signal. Having signal does not mean the server can be reached. */
export function useOnline(): boolean {
  return useSyncExternalStore(
    (onChange) => onlineManager.subscribe(onChange),
    () => onlineManager.isOnline(),
  );
}

/**
 * Why the screen shows data the server has not confirmed lately, and since when (epoch ms; `null`
 * when nothing on screen has data). `offline`: it could not be reached. `failed`: it answered badly.
 */
export type Staleness = { reason: 'offline' | 'failed'; since: number | null };

const unreachable = (error: unknown) => !isApiError(error) || error.code.startsWith('SM-NET-');

function read(client: QueryClient): string {
  let since = Infinity;
  let reason: Staleness['reason'] | undefined = onlineManager.isOnline() ? undefined : 'offline';
  for (const query of client.getQueryCache().getAll()) {
    const { data, dataUpdatedAt, error, status } = query.state;
    if (query.queryKey[0] === 'session' || data === undefined || !query.isActive()) continue;
    // The oldest on screen: promising more than that would be the dangerous mistake.
    since = Math.min(since, dataUpdatedAt);
    if (status === 'error') reason = unreachable(error) ? 'offline' : (reason ?? 'failed');
  }
  return reason === undefined ? '' : `${reason} ${since}`;
}

/** What to tell the archer about the age of what is on screen; `null` when it is up to date. */
export function useStaleness(): Staleness | null {
  const client = useQueryClient();
  const subscribe = useCallback(
    (onChange: () => void) => {
      const notify = notifyManager.batchCalls(onChange);
      const stopCache = client.getQueryCache().subscribe(notify);
      const stopOnline = onlineManager.subscribe(notify);
      return () => {
        stopCache();
        stopOnline();
      };
    },
    [client],
  );
  // A string, so that an event that changes nothing here does not draw the frame again.
  const [reason, since] = useSyncExternalStore(subscribe, () => read(client)).split(' ');
  if (reason !== 'offline' && reason !== 'failed') return null;
  return { reason, since: Number.isFinite(Number(since)) ? Number(since) : null };
}
