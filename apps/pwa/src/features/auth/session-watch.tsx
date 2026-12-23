import { useQuery } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { useEffect, useRef } from 'react';
import { useClients } from '../../app/clients.js';
import { sessionQuery } from './session.js';

/**
 * The guard lets the archer in with the session kept on the phone; this asks the server behind the
 * screen. Only an answer that names nobody, or somebody else, runs the guard again: with no signal,
 * or behind the sign-in page of a public wifi, the archer stays where they are. Renders nothing.
 */
export function SessionWatch() {
  const { authHttp } = useClients();
  const router = useRouter();
  const { data } = useQuery(sessionQuery(authHttp));
  const userId = data === undefined ? undefined : (data?.user.id ?? null);
  const guarded = useRef(userId);

  useEffect(() => {
    if (userId === undefined || userId === guarded.current) return;
    guarded.current = userId;
    void router.invalidate();
  }, [userId, router]);

  return null;
}
