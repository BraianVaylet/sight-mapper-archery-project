import {
  applyToSetup,
  browserLock,
  createOutbox,
  type Outbox,
  type OutboxOp,
  isOlder,
  type Page,
  type ServerCopy,
} from '@sight-mapper/client';
import type { Mark, SetupView } from '@sight-mapper/schemas';
import { onlineManager, type QueryClient, type QueryKey } from '@tanstack/react-query';
import { profileQuery } from '../../features/account/profile.js';
import { sessionQuery } from '../../features/auth/session.js';
import { setupHooks } from '../../features/setups/setups.js';
import { marksKey } from '../../features/sight/marks-key.js';
import type { ApiClients } from '../api.js';
import { nowIso } from '../device-time.js';
import type { KeyValueStore } from './persist.js';

type Options = {
  queryClient: QueryClient;
  clients: ApiClients;
  store: KeyValueStore | undefined;
  version: string;
  /** Writes the copy to the phone now. */
  saveCopy: () => Promise<void>;
};

/** The queue joined to the rest of the app: who is signed in, and the copy the screens read. */
export function buildOutbox({ queryClient, clients, store, version, saveCopy }: Options): Outbox {
  /** Changes a cached answer without making it look newer than the rest of it is. */
  function patch<T>(key: QueryKey, change: (data: T) => T) {
    const state = queryClient.getQueryState<T>(key);
    if (state?.data === undefined) return;
    queryClient.setQueryData(key, change(state.data), { updatedAt: state.dataUpdatedAt });
  }

  const refresh = ({ setupId }: OutboxOp) => {
    void queryClient.invalidateQueries({ queryKey: ['marks', setupId] });
    void queryClient.invalidateQueries({ queryKey: setupHooks.keys.all });
  };

  async function onApplied(op: OutboxOp, copy: ServerCopy | undefined) {
    // A refresh that left before this op landed would bring the old list back.
    await queryClient.cancelQueries({ queryKey: setupHooks.keys.all });
    if (op.arrowSetId !== null) {
      const key = marksKey(op.setupId, op.arrowSetId);
      await queryClient.cancelQueries({ queryKey: key });
      patch<{ items: Mark[] }>(key, ({ items }) => {
        const rest = items.filter((item) => item.id !== op.entityId);
        if (copy === undefined || !('distanceM' in copy)) return { items: rest };
        const next = [...rest.filter((item) => item.distanceM !== copy.distanceM), copy];
        return { items: next.sort((a, b) => a.distanceM - b.distanceM) };
      });
    }

    const change = (setup: SetupView): SetupView =>
      setup.id !== op.setupId
        ? setup
        : {
            ...applyToSetup(setup, [op]),
            ...(op.kind === 'setup.windage' && copy !== undefined ? { version: copy.version } : {}),
          };
    patch(setupHooks.keys.detail(op.setupId), change);
    for (const [key] of queryClient.getQueriesData({ queryKey: setupHooks.keys.lists })) {
      patch<Page<SetupView>>(key, (page) => ({ ...page, items: page.items.map(change) }));
    }

    // The op leaves the queue after this. If the app closed in between, the mark would be in neither
    // place until the next refresh.
    await saveCopy();

    // Asked again once, when the last one is in: coming back with ten marks is not ten refreshes.
    const left = outbox.state().ops.some((o) => o.opId !== op.opId && o.status !== 'blocked');
    if (!left) refresh(op);
  }

  const outbox = createOutbox({
    http: clients.http,
    store,
    lock: browserLock(),
    nowIso,
    isOnline: () => onlineManager.isOnline(),
    currentUserId: async () => {
      const session = await queryClient.fetchQuery({
        ...sessionQuery(clients.authHttp),
        retry: false,
      });
      return session?.user.id ?? null;
    },
    // Asked to the server, not to the copy: after weeks with no signal the copy knows the old minimum.
    canSend: async () => {
      const { minClientVersion } = await queryClient.fetchQuery({
        ...profileQuery(clients.http),
        retry: false,
      });
      return minClientVersion === undefined || !isOlder(version, minClientVersion);
    },
    onApplied,
    // What the server has now goes under the refused change: "keep the server's" shows it at once.
    onRefused: refresh,
  });
  return outbox;
}
