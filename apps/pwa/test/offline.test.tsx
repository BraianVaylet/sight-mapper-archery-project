import { act, screen, waitFor, within } from '@testing-library/react';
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

describe('opening the app with signal', () => {
  it('shows the copy at once and still asks the server, however recent the copy is', async () => {
    const store = await openedBefore(0);
    const api = fakeApi({
      ...online,
      'GET /api/v1/me': () => json({ ...PROFILE, units: allUnits('imperial') }),
      [`GET /api/v1/setups/${SETUP_ID}/marks`]: () => json({ items: [mark(1, 18.288, 20)] }),
    });
    const { app } = renderApp('/', api.fetch, store);
    expect(await screen.findByRole('button', { name: 'Elegir la marca de 20 yd' })).toBeVisible();
    await waitFor(() => expect(app.queryClient.isFetching()).toBe(0));
    expect(screen.queryByRole('button', { name: /^Elegir la marca de 3/ })).toBeNull();
  });
});

describe('the quick access when the copy is old', () => {
  it('opens where the server says, not where the phone remembers', async () => {
    const store = await openedBefore(0);
    const api = fakeApi({
      ...online,
      'GET /api/v1/me': () => json({ ...PROFILE, quickAccess: null }),
    });
    const { app } = renderApp('/', api.fetch, store);
    expect(await screen.findByRole('heading', { name: 'Tus setups', level: 1 })).toBeVisible();
    expect(app.router.state.location.pathname).toBe('/');
  });

  it('does not wait for a server that takes long', async () => {
    const store = await openedBefore(0);
    const api = fakeApi({ ...online, 'GET /api/v1/me': () => new Promise<Response>(() => {}) });
    const { app } = renderApp('/', api.fetch, store);
    await screen.findByRole('heading', { name: 'Hunting', level: 1 }, { timeout: 2000 });
    expect(app.router.state.location.pathname).toBe(`/setups/${SETUP_ID}`);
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

// ------------------------------------------------------------------ writing with no signal (RF-X-10)

type Mark = ReturnType<typeof mark>;

/** A server that keeps the marks, with a switch for the signal. */
function rangeServer(start: Mark[] = [mark(1, 18, 20), mark(2, 30, 34)]) {
  let marks = [...start];
  let signal = true;
  let session: unknown = ANA;
  let minClientVersion = '0.1.0';
  const sent: { method: string; body: Partial<Mark> }[] = [];
  const write = async (request: Request) => {
    const text = await request.clone().text();
    const body = (text === '' ? {} : JSON.parse(text)) as Partial<Mark>;
    sent.push({ method: request.method, body });
    return body;
  };
  const idOf = (request: Request) => new URL(request.url).pathname.split('/')[4] ?? '';
  const api = fakeApi({
    ...online,
    'GET /api/v1/me': () => json({ ...PROFILE, minClientVersion }),
    'GET /api/auth/get-session': () => json(session),
    'POST /api/auth/sign-out': () => {
      session = null;
      return json({ success: true });
    },
    [`GET /api/v1/setups/${SETUP_ID}`]: () => json({ ...SETUP, marksCount: marks.length }),
    'GET /api/v1/setups': () =>
      json({ items: [{ ...SETUP, marksCount: marks.length }], nextCursor: null }),
    [`GET /api/v1/setups/${SETUP_ID}/marks`]: () => json({ items: marks }),
    'POST /api/v1/marks': async (request) => {
      const { id, distanceM, scaleValueMm, measuredAt } = await write(request);
      const saved = { ...mark(1, distanceM ?? 0, scaleValueMm ?? 0), id: id ?? '' };
      marks.push({ ...saved, measuredAt: measuredAt ?? saved.measuredAt });
      return json(saved, 201);
    },
    'PATCH /api/v1/marks/*': async (request) => {
      const patch = await write(request);
      const current = marks.find((m) => m.id === idOf(request));
      if (current === undefined) {
        return errorEnvelope('SM-CORE-404-002', 'errors.core.notFound', 404);
      }
      if (request.headers.get('If-Match') !== `"${current.version}"`) {
        return errorEnvelope('SM-CORE-412-001', 'errors.core.staleWrite', 412);
      }
      const saved = { ...current, ...patch, version: current.version + 1 };
      marks = marks.map((m) => (m.id === saved.id ? saved : m));
      return json(saved);
    },
  });
  const fetch: typeof globalThis.fetch = (...args) =>
    signal ? api.fetch(...args) : Promise.reject(new TypeError('Failed to fetch'));
  return {
    fetch,
    sent,
    marks: () => marks,
    requireVersion: (version: string) => (minClientVersion = version),
    /** Another device wrote this. */
    elsewhere: (change: (before: Mark[]) => Mark[]) => (marks = change(marks)),
    /** The phone keeps saying it has signal, and nothing gets through. */
    setData(on: boolean) {
      signal = on;
    },
    setSignal(on: boolean) {
      signal = on;
      setSignal(on);
      act(() => onlineManager.setOnline(on));
    },
  };
}

async function openSight(
  server: ReturnType<typeof rangeServer>,
  store: ReturnType<typeof phone>,
  installed?: Parameters<typeof renderApp>[3],
) {
  const view = renderApp(`/setups/${SETUP_ID}`, server.fetch, store, installed);
  await screen.findByRole('table');
  return view;
}

async function addMark(
  user: ReturnType<typeof userEvent.setup>,
  distance: string,
  reading: string,
) {
  await user.click(screen.getByRole('button', { name: '+ Agregar marca' }));
  await user.type(screen.getByLabelText('Distancia'), distance);
  await user.type(screen.getByLabelText('Lectura'), reading);
  await user.click(screen.getByRole('button', { name: 'Guardar' }));
  await screen.findByRole('button', { name: `Elegir la marca de ${distance} m` });
}

async function editReading(
  user: ReturnType<typeof userEvent.setup>,
  distance: string,
  reading: string,
) {
  await user.click(screen.getByRole('button', { name: `Editar la marca de ${distance} m` }));
  await user.clear(screen.getByLabelText('Lectura'));
  await user.type(screen.getByLabelText('Lectura'), reading);
  await user.click(screen.getByRole('button', { name: 'Guardar' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
}

describe('marks written with no signal (RF-X-10)', () => {
  it('are still there after closing the app, and reach the server once with the last value', async () => {
    const user = userEvent.setup();
    const server = rangeServer();
    const store = phone();
    const first = await openSight(server, store);
    await waitFor(() => expect(first.app.queryClient.isFetching()).toBe(0));
    await first.app.offline.flush();

    server.setSignal(false);
    await addMark(user, '25', '2,6');
    await editReading(user, '25', '2,8');
    expect(await screen.findByText(/Cambios sin enviar: 1/)).toBeVisible();
    expect(screen.getByText('Sin enviar')).toBeVisible();
    first.unmount();

    const second = await openSight(server, store);
    expect(screen.getByRole('button', { name: 'Elegir la marca de 25 m' })).toBeVisible();
    expect(server.sent).toEqual([]);

    server.setSignal(true);
    await act(() => second.app.outbox.flush());
    expect(server.sent).toHaveLength(1);
    expect(server.sent[0]).toMatchObject({
      method: 'POST',
      body: { distanceM: 25, scaleValueMm: 28 },
    });
    await waitFor(() => expect(screen.queryByText(/sin enviar/i)).toBeNull());
    expect(screen.getByRole('button', { name: 'Elegir la marca de 25 m' })).toBeVisible();
  });

  it('says they wait when there is signal but nothing answers', async () => {
    const user = userEvent.setup();
    const server = rangeServer();
    await openSight(server, phone());
    server.setData(false);
    await addMark(user, '25', '2,6');
    expect(await screen.findByText(/Cambios sin enviar: 1/)).toBeVisible();
    server.setData(true);
    await user.click(screen.getByRole('button', { name: 'Enviar ahora' }));
    await waitFor(() => expect(screen.queryByText(/sin enviar/i)).toBeNull());
    expect(server.marks()).toHaveLength(3);
  });

  it('are in the copy before they leave the queue: closing right after sending loses nothing', async () => {
    const user = userEvent.setup();
    const server = rangeServer();
    const store = phone();
    const { app } = await openSight(server, store);
    await waitFor(() => expect(app.queryClient.isFetching()).toBe(0));
    await app.offline.flush();
    const missing: string[] = [];
    const del = store.del;
    store.del = (key) => {
      if (key.startsWith('sm-outbox:')) {
        const copy = JSON.stringify(store.data.get(`sm-cache:${ANA.user.id}`));
        if (!copy.includes('"distanceM":25')) missing.push(key);
      }
      return del(key);
    };
    await addMark(user, '25', '2,6');
    await waitFor(() => expect(app.outbox.state().ops).toEqual([]));
    expect(server.sent).toHaveLength(1);
    expect(missing).toEqual([]);
  });

  it('are not taken away by a refresh that arrives while they wait', async () => {
    const user = userEvent.setup();
    const server = rangeServer();
    const { app } = await openSight(server, phone());
    server.setSignal(false);
    await addMark(user, '25', '2,6');
    app.queryClient.setQueryData(['marks', SETUP_ID, ARROW_ID], { items: server.marks() });
    expect(screen.getByRole('button', { name: 'Elegir la marca de 25 m' })).toBeVisible();
  });

  it('count on the Home', async () => {
    const user = userEvent.setup();
    const server = rangeServer();
    const { app } = await openSight(server, phone());
    await act(() => app.router.navigate({ to: '/' }));
    await screen.findByText(/Marcas: 2/);
    await act(() => app.router.navigate({ to: '/setups/$setupId', params: { setupId: SETUP_ID } }));
    await screen.findByRole('table');
    server.setSignal(false);
    await addMark(user, '25', '2,6');
    await act(() => app.router.navigate({ to: '/' }));
    expect(await screen.findByText(/Marcas: 3/)).toBeVisible();
  });

  it('can be undone before they leave, and then nothing is sent', async () => {
    const user = userEvent.setup();
    const server = rangeServer();
    const { app } = await openSight(server, phone());
    server.setSignal(false);
    await addMark(user, '25', '2,6');
    await user.click(screen.getByRole('button', { name: 'Deshacer' }));
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Elegir la marca de 25 m' })).toBeNull(),
    );
    server.setSignal(true);
    await act(() => app.outbox.flush());
    expect(server.sent).toEqual([]);
  });
});

describe('the same mark changed on two devices', () => {
  async function conflict() {
    const user = userEvent.setup();
    const server = rangeServer();
    const { app } = await openSight(server, phone());
    server.setSignal(false);
    await editReading(user, '30', '4,2');
    server.elsewhere((marks) =>
      marks.map((m) => (m.distanceM === 30 ? { ...m, version: 2, scaleValueMm: 43 } : m)),
    );
    server.setSignal(true);
    await act(() => app.outbox.flush());
    await user.click(await screen.findByRole('button', { name: 'Resolver' }));
    const sheet = within(await screen.findByRole('dialog', { name: 'Cambios para resolver' }));
    expect(sheet.getByText('4,2')).toBeVisible();
    expect(sheet.getByText('4,3')).toBeVisible();
    return { user, server, sheet };
  }
  const at30 = (server: ReturnType<typeof rangeServer>) =>
    server.marks().find((m) => m.distanceM === 30)?.scaleValueMm;

  it('shows both and keeps the one of the phone when the archer says so', async () => {
    const { user, server, sheet } = await conflict();
    expect(at30(server)).toBe(43);
    await user.click(sheet.getByRole('button', { name: 'Dejar lo del teléfono' }));
    await waitFor(() => expect(at30(server)).toBe(42));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('or the one of the server', async () => {
    const { user, server, sheet } = await conflict();
    await user.click(sheet.getByRole('button', { name: 'Dejar lo del servidor' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(at30(server)).toBe(43);
    expect(within(await screen.findByRole('table')).getByText('4,3')).toBeVisible();
  });
});

describe('signing out with marks not sent', () => {
  async function leaveWithOne() {
    const user = userEvent.setup();
    const server = rangeServer();
    const store = phone();
    await openSight(server, store);
    server.setSignal(false);
    await addMark(user, '25', '2,6');
    server.setSignal(true);
    await user.click(screen.getByRole('button', { name: 'Abrir el menú' }));
    await user.click(await screen.findByRole('button', { name: 'Cerrar sesión' }));
    const sheet = within(await screen.findByRole('dialog', { name: '¿Cerrar sesión sin enviar?' }));
    expect(sheet.getByText(/no llegaron al servidor: 1/)).toBeVisible();
    return { user, server, store, sheet };
  }

  it('sends them first when the archer says so', async () => {
    const { user, server, store, sheet } = await leaveWithOne();
    await user.click(sheet.getByRole('button', { name: 'Enviar y cerrar sesión' }));
    await screen.findByRole('heading', { name: 'Iniciar sesión' });
    expect(server.marks()).toHaveLength(3);
    expect([...store.data.keys()]).toEqual([]);
  });

  it('drops them only when the archer says so', async () => {
    const { user, server, store, sheet } = await leaveWithOne();
    await user.click(sheet.getByRole('button', { name: 'Cerrar sesión y perderlos' }));
    await screen.findByRole('heading', { name: 'Iniciar sesión' });
    expect(server.marks()).toHaveLength(2);
    expect([...store.data.keys()]).toEqual([]);
  });
});

describe('an app too old to send (F4-05)', () => {
  it('reads and saves everything, sends nothing, and the marks leave after updating', async () => {
    const user = userEvent.setup();
    const server = rangeServer();
    const store = phone();
    // The copy on the phone still has the minimum of the last time there was signal.
    const before = await openSight(server, store, { version: '0.1.0' });
    await waitFor(() => expect(before.app.queryClient.isFetching()).toBe(0));
    server.setSignal(false);
    await addMark(user, '25', '2,6');
    await before.app.offline.flush();
    before.unmount();
    const copy = store.data.get(`sm-cache:${ANA.user.id}`) as { queries: { updatedAt: number }[] };
    for (const query of copy.queries) query.updatedAt -= HOUR;

    server.requireVersion('0.2.0');
    server.setSignal(true);
    const update = vi.fn(() => Promise.resolve());
    const old = await openSight(server, store, { version: '0.1.0', update });
    expect(await screen.findByText(/Actualizá la app .* Cambios sin enviar: 1/)).toBeVisible();
    await act(() => old.app.outbox.flush());
    expect(server.sent).toEqual([]);
    expect(screen.queryByRole('button', { name: 'Enviar ahora' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Elegir la marca de 25 m' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Actualizar' }));
    expect(update).toHaveBeenCalledOnce();
    old.unmount();

    await openSight(server, store, { version: '0.2.0' });
    await waitFor(() => expect(server.sent).toHaveLength(1));
    expect(server.sent[0]).toMatchObject({ method: 'POST', body: { distanceM: 25 } });
    expect(screen.queryByText(/Actualizá la app/)).toBeNull();
  });

  it('does not offer to send before signing out what cannot be sent', async () => {
    const user = userEvent.setup();
    const server = rangeServer();
    server.requireVersion('0.2.0');
    await openSight(server, phone(), { version: '0.1.0' });
    await screen.findByText('Actualizá la app para enviar tus marcas.');
    await addMark(user, '25', '2,6');
    await user.click(screen.getByRole('button', { name: 'Abrir el menú' }));
    await user.click(screen.getByRole('button', { name: 'Cerrar sesión' }));
    expect(await screen.findByRole('button', { name: 'Enviar y cerrar sesión' })).toBeDisabled();
  });
});
