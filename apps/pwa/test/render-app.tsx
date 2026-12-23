import { render } from '@testing-library/react';
import { AppRoot, createApp } from '../src/app/app.js';
import type { KeyValueStore } from '../src/app/offline/persist.js';
import { memoryHistory } from '../src/router.js';

type Installed = { version?: string; update?: () => Promise<void> };

/**
 * Renders the whole app at `path`, with a fake `fetch` and no real network or browser history.
 * `store` is the phone, `installed` the version of the app on it.
 */
export function renderApp(
  path: string,
  fetch: typeof globalThis.fetch,
  store?: KeyValueStore,
  installed: Installed = {},
) {
  const app = createApp({
    origin: 'http://api.test',
    fetch,
    history: memoryHistory(path),
    store,
    ...installed,
  });
  const view = render(<AppRoot app={app} />);
  return { app, ...view };
}
