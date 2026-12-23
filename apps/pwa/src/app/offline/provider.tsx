import { createContext, useContext, type ReactNode } from 'react';
import type { OfflineCache } from './persist.js';

const OfflineContext = createContext<OfflineCache | null>(null);

/** The copy on the phone, injectable like the HTTP clients. */
export function OfflineProvider({
  offline,
  children,
}: {
  offline: OfflineCache;
  children: ReactNode;
}) {
  return <OfflineContext.Provider value={offline}>{children}</OfflineContext.Provider>;
}

export function useOffline(): OfflineCache {
  const offline = useContext(OfflineContext);
  if (offline === null) throw new Error('useOffline needs an <OfflineProvider> above it');
  return offline;
}
