import type { Profile } from '@sight-mapper/schemas';
import { onlineManager } from '@tanstack/react-query';
import { createFileRoute, redirect } from '@tanstack/react-router';
import { ProfileSync } from '../features/account/profile-sync.js';
import { profileKey, profileQuery } from '../features/account/profile.js';
import { SessionWatch } from '../features/auth/session-watch.js';
import { sessionQuery } from '../features/auth/session.js';
import { AppFrame } from '../features/menu/app-frame.js';

/** How long the first screen waits for the profile to know whether there is a quick access. */
const BOOT_WAIT_MS = 2500;
/** The same with a profile on the phone to fall back on: slow signal must not hold the range up. */
const BOOT_WAIT_WITH_COPY_MS = 1000;

/**
 * Everything behind the session. The guard takes the one on the phone or asks the server, and
 * `SessionWatch` checks it behind the screen; the API still decides every call.
 */
export const Route = createFileRoute('/_app')({
  beforeLoad: async ({ context, location, preload }) => {
    const session = await context.queryClient.ensureQueryData(
      sessionQuery(context.clients.authHttp),
    );
    if (session === null) {
      throw redirect({ to: '/sign-in', search: { redirect: location.href } });
    }
    void context.offline.signedIn(session.user.id);
    // The unsent marks are part of what the screen shows. If they cannot be read, the rest still can.
    await context.outbox.open(session.user.id).catch(() => undefined);
    // A preload (hovering a link) is not the archer arriving: it neither redirects nor spends the boot.
    if (preload || !context.boot.pending) return;
    context.boot.pending = false;
    if (location.pathname !== '/') return;
    // Opening the app on the Home: if there is a quick access, go straight to that sight (HU-STP-03).
    // Without the profile the Home is a perfectly good place to be: no retries and a short wait,
    // the archer must not sit on the splash because the network is slow (SPEC: < 3 s on 4G).
    // The one on the phone may be old (the quick access changed elsewhere, its setup deleted): it is
    // what opens with no signal, or when the server does not answer in a moment.
    const known = context.queryClient.getQueryData<Profile>(profileKey);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const gaveUp = new Promise<null>((resolve) => {
      timer = setTimeout(
        () => resolve(null),
        known === undefined ? BOOT_WAIT_MS : BOOT_WAIT_WITH_COPY_MS,
      );
    });
    const asked = onlineManager.isOnline()
      ? await Promise.race([
          context.queryClient
            .fetchQuery({ ...profileQuery(context.clients.http), retry: false })
            .catch(() => null),
          gaveUp,
        ])
      : null;
    clearTimeout(timer);
    const me = asked ?? known;
    if (me?.quickAccess != null) {
      throw redirect({
        to: '/setups/$setupId',
        params: { setupId: me.quickAccess.setupId },
        search: { arrowSet: me.quickAccess.arrowSetId },
        replace: true,
      });
    }
  },
  component: () => (
    <>
      <SessionWatch />
      <ProfileSync />
      <AppFrame />
    </>
  ),
});
