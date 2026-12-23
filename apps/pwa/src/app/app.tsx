import { ClientProvider, isApiError, queryClientConfig } from '@sight-mapper/client';
import { onlineManager, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider, useRouterState, type RouterHistory } from '@tanstack/react-router';
import { createAppRouter, type AppRouter } from '../router.js';
import { sessionKey } from '../features/auth/session.js';
import { createApiClients, type ApiClients } from './api.js';
import { ClientsProvider } from './clients.js';
import { I18nProvider } from './i18n.js';
import { createPhoneOutbox, type PhoneOutbox } from './offline/outbox.js';
import {
  createOfflineCache,
  type KeyValueStore,
  type OfflineCache,
  type SessionChannel,
} from './offline/persist.js';
import { PhoneProvider } from './offline/provider.js';
import { Splash } from './route-error.js';
import { updateApp } from './update-app.js';

export type App = {
  queryClient: QueryClient;
  clients: ApiClients;
  router: AppRouter;
  offline: OfflineCache;
  outbox: PhoneOutbox;
  version: string;
  update: () => Promise<void>;
};

type AppOptions = {
  origin?: string;
  fetch?: typeof fetch;
  history?: RouterHistory;
  /** Where the copy of the data lives; without one the app keeps nothing on the phone. */
  store?: KeyValueStore | undefined;
  channel?: SessionChannel | undefined;
  /** Another tab signed out or in as someone else. */
  onOwnerChangedElsewhere?: () => void;
  version?: string;
  /** Takes the newest version of the app and loads it. */
  update?: () => Promise<void>;
};

/**
 * Builds the app's long-lived pieces once. Tests pass a fake `fetch` and a memory history, the
 * browser passes nothing: same code either way.
 */
export function createApp({
  origin,
  fetch,
  history,
  store,
  channel,
  onOwnerChangedElsewhere,
  version = __APP_VERSION__,
  update = updateApp,
}: AppOptions = {}): App {
  const queryClient = new QueryClient({
    ...queryClientConfig,
    queryCache: new QueryCache({
      // Data on screen outlives a failed refresh, except when the server says it is gone: a setup
      // deleted on another device must not stay here as if it were only old.
      onError: (error, query) => {
        if (isApiError(error) && error.status === 404) query.setState({ data: undefined });
      },
    }),
  });
  // TanStack starts out believing there is signal and only hears the changes: told the truth here,
  // or an app opened with no signal would never notice it came back.
  onlineManager.setOnline(navigator.onLine);
  const offline = createOfflineCache(queryClient, {
    store,
    channel,
    ...(onOwnerChangedElsewhere === undefined ? {} : { onOwnerChangedElsewhere }),
  });
  const clients = createApiClients({
    ...(origin === undefined ? {} : { origin }),
    ...(fetch === undefined ? {} : { fetch }),
    onUnauthenticated: () => {
      // Asked again, not forgotten: only the server saying "nobody" signs the archer out, and
      // `SessionWatch` is listening.
      void queryClient.invalidateQueries({ queryKey: sessionKey }, { cancelRefetch: false });
    },
  });
  const outbox = createPhoneOutbox(async () => {
    const { buildOutbox } = await import('./offline/outbox-runtime.js');
    return buildOutbox({ queryClient, clients, store, version, saveCopy: () => offline.flush() });
  });
  const router = createAppRouter(
    { queryClient, clients, offline, outbox, boot: { pending: true } },
    history,
  );
  return { queryClient, clients, router, offline, outbox, version, update };
}

/**
 * On the very first load the router renders nothing until the guard has heard from the server
 * (it has no match to draw yet), so the splash lives outside it.
 */
function InitialSplash({ router }: { router: AppRouter }) {
  const empty = useRouterState({ router, select: (state) => state.matches.length === 0 });
  return empty ? <Splash /> : null;
}

export function AppRoot({ app }: { app: App }) {
  return (
    <QueryClientProvider client={app.queryClient}>
      <ClientProvider http={app.clients.http}>
        <ClientsProvider clients={app.clients}>
          <PhoneProvider
            offline={app.offline}
            outbox={app.outbox}
            version={app.version}
            update={app.update}
          >
            <I18nProvider>
              <RouterProvider router={app.router} />
              <InitialSplash router={app.router} />
            </I18nProvider>
          </PhoneProvider>
        </ClientsProvider>
      </ClientProvider>
    </QueryClientProvider>
  );
}
