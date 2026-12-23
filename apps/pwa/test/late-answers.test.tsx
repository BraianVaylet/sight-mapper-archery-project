import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { sightHooks } from '../src/features/equipment/sights.js';
import { allUnits, ANA, fakeApi, json } from './fake-api.js';
import { renderApp } from './render-app.js';

// The phone shows its copy at once and the server answers later (ADR-014). A form cannot do the
// same: what the archer typed over the copy would be lost when the answer rebuilt it.

const SIGHT_ID = '01927e5a-0000-7000-8000-0000000000c1';
const BOW_ID = '01927e5a-0000-7000-8000-0000000000b1';
const ARROW_ID = '01927e5a-0000-7000-8000-0000000000d1';
const STAMPS = {
  createdAt: '2026-11-02T12:00:00Z',
  updatedAt: '2026-11-02T12:00:00Z',
  deletedAt: null,
};

const sight = (version: number, max: number) => ({
  id: SIGHT_ID,
  ...STAMPS,
  version,
  model: 'Ultraview',
  pinType: 'monopin',
  scale: { unit: 'cm', min: 0, max, resolution: 0.1, direction: 'down' },
  windageScale: null,
  status: 'active',
});

/** An answer the test lets through when it wants. */
function gate() {
  let open = () => {};
  const opened = new Promise<void>((resolve) => (open = resolve));
  return { opened, open: () => open() };
}

const page = (items: unknown[]) => json({ items, nextCursor: null });
const session = {
  'GET /api/auth/get-session': () => json(ANA),
  'GET /api/v1/me': () =>
    json({
      locale: 'es',
      units: allUnits('metric'),
      theme: 'system',
      quickAccess: null,
      deletionRequestedAt: null,
      version: 1,
    }),
};

/** The app on the list of sights, with a copy of the sight from before its last change. */
async function withOldCopy(answer: () => Promise<Response>) {
  const { fetch } = fakeApi({
    ...session,
    'GET /api/v1/sights': () => page([sight(2, 8)]),
    [`GET /api/v1/sights/${SIGHT_ID}`]: answer,
  });
  const { app } = renderApp('/sights', fetch);
  const edit = await screen.findByRole('link', { name: 'Editar mira' });
  const queryKey = sightHooks.keys.detail(SIGHT_ID);
  act(() => {
    app.queryClient.setQueryData(queryKey, sight(1, 10));
    app.queryClient.getQueryCache().find({ queryKey, exact: true })?.invalidate();
  });
  await userEvent.click(edit);
}

describe('forms and answers that arrive late', () => {
  it('waits for the server before letting the archer edit an old copy', async () => {
    const server = gate();
    await withOldCopy(async () => {
      await server.opened;
      return json({ ...sight(2, 8), usage: { setups: 1, marks: 2 } });
    });
    await waitFor(() => expect(document.querySelector('[aria-busy="true"]')).not.toBeNull());
    expect(screen.queryByRole('button', { name: 'Guardar' })).toBeNull();
    server.open();
    await screen.findByRole('button', { name: 'Guardar' });
    expect(screen.getAllByLabelText('Máximo')[0]).toHaveValue('8');
  });

  it('shows the copy when the server cannot be reached', async () => {
    await withOldCopy(() => Promise.reject(new TypeError('Failed to fetch')));
    await screen.findByRole('button', { name: 'Guardar' }, { timeout: 4000 });
    expect(screen.getAllByLabelText('Máximo')[0]).toHaveValue('10');
  });

  it('does not ask for what is still loading: a new setup is saved once the equipment is there', async () => {
    const server = gate();
    const late = (item: unknown) => async () => {
      await server.opened;
      return page([item]);
    };
    const { fetch } = fakeApi({
      ...session,
      'GET /api/v1/bows': late({
        id: BOW_ID,
        ...STAMPS,
        version: 1,
        bowType: 'compound',
        manufacturer: 'Hoyt',
        model: 'Alpha',
        status: 'active',
      }),
      'GET /api/v1/sights': late(sight(1, 10)),
      'GET /api/v1/arrow-sets': late({
        id: ARROW_ID,
        ...STAMPS,
        version: 1,
        name: 'Hunter 400',
        status: 'active',
      }),
    });
    renderApp('/setups/new', fetch);
    await screen.findByRole('heading', { name: 'Nuevo setup', level: 1 });
    expect(screen.getByRole('button', { name: 'Cargando…' })).toBeDisabled();
    server.open();
    expect(await screen.findByRole('button', { name: 'Guardar' })).toBeEnabled();
    expect(screen.getByRole('checkbox', { name: 'Hunter 400' })).toBeChecked();
  });
});
