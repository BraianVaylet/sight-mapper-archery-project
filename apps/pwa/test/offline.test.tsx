import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { onlineManager } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { KeyValueStore } from '../src/app/offline/persist.js';
import { allUnits, ANA, errorEnvelope, fakeApi, json } from './fake-api.js';
import { renderApp } from './render-app.js';

// RF-X-09: the app opens and shows the archer's marks with no signal.

const BOW_ID = '01927e5a-0000-7000-8000-0000000000b1';
const SIGHT_ID = '01927e5a-0000-7000-8000-0000000000c1';
const ARROW_ID = '01927e5a-0000-7000-8000-0000000000d1';
const SETUP_ID = '01927e5a-0000-7000-8000-0000000000e1';
const STAMPS = {
  version: 1,
  createdAt: '2026-11-02T12:00:00Z',
  updatedAt: '2026-11-02T12:00:00Z',
  deletedAt: null,
};
const SETUP = {
  id: SETUP_ID,
  ...STAMPS,
  name: 'Hunting',
  bowId: BOW_ID,
  sightId: SIGHT_ID,
  arrowSetIds: [ARROW_ID],
  isFavorite: false,
  status: 'active',
  bow: { id: BOW_ID, status: 'active', manufacturer: 'Hoyt', model: 'Alpha' },
  sight: {
    id: SIGHT_ID,
    status: 'active',
    model: 'Ultraview',
    pinType: 'dualpin',
    scale: { unit: 'cm', min: 0, max: 10, resolution: 0.1, direction: 'down' },
  },
  arrowSets: [{ id: ARROW_ID, status: 'active', name: 'Hunter 400' }],
  marksCount: 2,
};
const mark = (n: number, distanceM: number, scaleValueMm: number) => ({
  id: `01927e5a-0000-7000-8000-0000000000f${n}`,
  ...STAMPS,
  setupId: SETUP_ID,
  arrowSetId: ARROW_ID,
  distanceM,
  scaleValueMm,
  origin: 'measured',
  measuredAt: '2026-11-02T12:00:00Z',
});
const PROFILE = {
  locale: 'es',
  units: allUnits('metric'),
  theme: 'system',
  quickAccess: { setupId: SETUP_ID, arrowSetId: ARROW_ID },
  deletionRequestedAt: null,
  version: 1,
};
const HOUR = 60 * 60 * 1000;

const empty = () => json({ items: [], nextCursor: null });
const online = {
  'GET /api/auth/get-session': () => json(ANA),
  'GET /api/v1/me': () => json(PROFILE),
  'GET /api/v1/setups': () => json({ items: [SETUP], nextCursor: null }),
  [`GET /api/v1/setups/${SETUP_ID}`]: () => json(SETUP),
  [`GET /api/v1/setups/${SETUP_ID}/marks`]: () =>
    json({ items: [mark(1, 18, 20), mark(2, 30, 34)] }),
  'GET /api/v1/bows': empty,
  'GET /api/v1/sights': empty,
  'GET /api/v1/arrow-sets': empty,
};

/** A phone in memory: what one run of the app leaves, the next one finds. */
function phone(): KeyValueStore & { data: Map<string, unknown> } {
  const data = new Map<string, unknown>();
  return {
    data,
    get: <T,>(key: string) => Promise.resolve(data.get(key) as T | undefined),
    set: async (key, value) => void data.set(key, structuredClone(value)),
    del: async (key) => void data.delete(key),
    keys: () => Promise.resolve([...data.keys()]),
  };
}

/** Opens the sight with signal once and closes the app; the copy is made `hoursAgo` old. */
async function openedBefore(hoursAgo = 0) {
  const store = phone();
  const first = renderApp('/', fakeApi(online).fetch, store);
  await screen.findByRole('heading', { name: 'Hunting', level: 1 });
  await waitFor(() => expect(first.app.queryClient.isFetching()).toBe(0));
  await first.app.offline.flush();
  first.unmount();
  const copy = store.data.get(`sm-cache:${ANA.user.id}`) as { queries: { updatedAt: number }[] };
  for (const query of copy.queries) query.updatedAt -= hoursAgo * HOUR;
  return store;
}

const noSignal: typeof fetch = () => Promise.reject(new TypeError('Failed to fetch'));

function setSignal(on: boolean) {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(on);
}

afterEach(() => {
  vi.restoreAllMocks();
  onlineManager.setOnline(true);
});

describe('opening the app with no signal (RF-X-09)', () => {
  it('lands on the sight of the quick access with its marks, and says how old they are', async () => {
    const store = await openedBefore(2);
    setSignal(false);
    const { app } = renderApp('/', noSignal, store);

    expect(await screen.findByRole('heading', { name: 'Hunting', level: 1 })).toBeVisible();
    expect(app.router.state.location.pathname).toBe(`/setups/${SETUP_ID}`);
    expect(await screen.findByText(/Sin conexión · datos de hace 2 h/)).toBeVisible();
    expect(app.queryClient.getQueryData(['marks', SETUP_ID, ARROW_ID])).toMatchObject({
      items: [{ distanceM: 18 }, { distanceM: 30 }],
    });
    expect(screen.queryByText('Reintentar', { selector: '[role=alert] *' })).toBeNull();
  });

  it('says the same when the phone believes it has signal but nothing answers', async () => {
    const store = await openedBefore(2);
    renderApp('/', noSignal, store);
    await screen.findByRole('heading', { name: 'Hunting', level: 1 });
    expect(
      await screen.findByText(/Sin conexión · datos de hace 2 h/, {}, { timeout: 4000 }),
    ).toBeVisible();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('sends nobody out for an answer that is not from the server (the page of a public wifi)', async () => {
    const store = await openedBefore(2);
    const portal: typeof fetch = async () => new Response('<html>Sign in</html>', { status: 401 });
    const { app } = renderApp('/', portal, store);
    await screen.findByText(/Sin conexión · datos de hace 2 h/, {}, { timeout: 4000 });
    expect(app.router.state.location.pathname).toBe(`/setups/${SETUP_ID}`);
  });

  it('takes the notice away when the signal comes back', async () => {
    const store = await openedBefore(2);
    setSignal(false);
    let signal = false;
    const api = fakeApi(online);
    renderApp('/', (...args) => (signal ? api.fetch(...args) : noSignal(...args)), store);
    await screen.findByText(/Sin conexión · datos/);
    signal = true;
    setSignal(true);
    act(() => onlineManager.setOnline(true));
    await waitFor(() => expect(screen.queryByText(/Sin conexión/)).toBeNull(), { timeout: 4000 });
  });

  it('warns on a form before the first field', async () => {
    const store = await openedBefore();
    setSignal(false);
    renderApp('/bows/new', noSignal, store);
    await screen.findByRole('heading', { name: 'Nuevo arco' });
    expect(screen.getByText(/se guarda solo con señal/)).toBeVisible();
  });
});

describe('the session kept on the phone', () => {
  it('goes to sign-in when the server says nobody is signed in, and comes back after', async () => {
    const store = await openedBefore(2);
    let session: unknown = null;
    const api = fakeApi({
      ...online,
      'GET /api/auth/get-session': () => json(session),
      'POST /api/auth/sign-in/username': () => {
        session = ANA;
        return json({ token: 't', user: ANA.user });
      },
    });
    const { app } = renderApp(`/setups/${SETUP_ID}`, api.fetch, store);
    await screen.findByRole('heading', { name: 'Iniciar sesión' });

    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Email o usuario'), 'ana');
    await user.type(screen.getByLabelText('Contraseña'), 'whatever it is');
    await user.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByRole('heading', { name: 'Hunting', level: 1 })).toBeVisible();
    expect(app.router.state.location.pathname).toBe(`/setups/${SETUP_ID}`);
  });

  it('is erased with everything else on signing out', async () => {
    const store = await openedBefore();
    const user = userEvent.setup();
    let session: unknown = ANA;
    const api = fakeApi({
      ...online,
      'GET /api/auth/get-session': () => json(session),
      'POST /api/auth/sign-out': () => {
        session = null;
        return json({ success: true });
      },
    });
    renderApp('/', api.fetch, store);
    await user.click(await screen.findByRole('button', { name: 'Abrir el menú' }));
    await user.click(await screen.findByRole('button', { name: 'Cerrar sesión' }));
    await screen.findByRole('heading', { name: 'Iniciar sesión' });
    expect([...store.data.keys()]).toEqual([]);
  });
});

describe('data against errors', () => {
  it('keeps the marks when a refresh fails', async () => {
    let broken = false;
    const api = fakeApi({
      ...online,
      [`GET /api/v1/setups/${SETUP_ID}/marks`]: () =>
        broken
          ? errorEnvelope('SM-CORE-400-001', 'errors.core.unexpected', 400)
          : json({ items: [mark(1, 18, 20), mark(2, 30, 34)] }),
    });
    const { app } = renderApp(`/setups/${SETUP_ID}`, api.fetch);
    await screen.findByRole('heading', { name: 'Hunting', level: 1 });
    await waitFor(() => expect(app.queryClient.isFetching()).toBe(0));
    broken = true;
    await act(() => app.queryClient.invalidateQueries({ queryKey: ['marks'] }));
    expect(await screen.findByText(/No pudimos actualizar · datos de hace 1 min/)).toBeVisible();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('does not keep a setup the server says is gone', async () => {
    let gone = false;
    const api = fakeApi({
      ...online,
      [`GET /api/v1/setups/${SETUP_ID}`]: () =>
        gone ? errorEnvelope('SM-CORE-404-001', 'errors.core.notFound', 404) : json(SETUP),
    });
    const { app } = renderApp(`/setups/${SETUP_ID}`, api.fetch);
    await screen.findByRole('heading', { name: 'Hunting', level: 1 });
    gone = true;
    await act(() => app.queryClient.invalidateQueries({ queryKey: ['setups'] }));
    expect(await screen.findByRole('alert')).toBeVisible();
    expect(screen.queryByRole('heading', { name: 'Hunting', level: 1 })).toBeNull();
  });
});
