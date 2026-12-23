import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { allUnits, ANA, errorEnvelope, fakeApi, json } from './fake-api.js';
import { renderApp } from './render-app.js';

const PROFILE = {
  locale: 'es',
  units: allUnits('metric'),
  theme: 'system',
  quickAccess: null,
  deletionRequestedAt: null,
  version: 1,
};

const BOW_ID = '01927e5a-0000-7000-8000-0000000000b1';
const SIGHT_ID = '01927e5a-0000-7000-8000-0000000000c1';
const ARROW_ID = '01927e5a-0000-7000-8000-0000000000d1';
const SETUP_ID = '01927e5a-0000-7000-8000-0000000000e1';
const SCALE = { unit: 'cm', min: 0, max: 10, resolution: 0.1, direction: 'down' };
const STAMPS = {
  version: 1,
  createdAt: '2026-11-02T12:00:00Z',
  updatedAt: '2026-11-02T12:00:00Z',
  deletedAt: null,
};

const setup = {
  id: SETUP_ID,
  ...STAMPS,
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
    scale: SCALE,
  },
  arrowSets: [{ id: ARROW_ID, status: 'active', name: 'Hunter 400' }],
  marksCount: 0,
};

/** A measured mark. `reading` is in the scale's own unit (cm); the API speaks millimetres. */
const mark = (id: string, distanceM: number, reading: number) => ({
  id,
  ...STAMPS,
  setupId: SETUP_ID,
  arrowSetId: ARROW_ID,
  distanceM,
  scaleValueMm: reading * 10,
  origin: 'measured',
  measuredAt: '2026-11-02T12:00:00Z',
});

const M20 = '01927e5a-0000-7000-8000-000000000a20';
const M30 = '01927e5a-0000-7000-8000-000000000a30';
const M40 = '01927e5a-0000-7000-8000-000000000a40';

type Handler = (request: Request) => Response | Promise<Response>;
type Sent = { method: string; path: string; body: unknown; headers: Headers };

/** A server that remembers the marks, as the real one does: a refetch must not undo a save. */
function sightServer(initial: ReturnType<typeof mark>[], extra: Record<string, Handler> = {}) {
  let marks = [...initial];
  const sent: Sent[] = [];
  const record = async (request: Request) => {
    const text = await request.clone().text();
    const entry: Sent = {
      method: request.method,
      path: new URL(request.url).pathname,
      body: text === '' ? undefined : JSON.parse(text),
      headers: request.headers,
    };
    sent.push(entry);
    return entry;
  };
  const api = fakeApi({
    'GET /api/auth/get-session': () => json(ANA),
    'GET /api/v1/me': () => json(PROFILE),
    'GET /api/v1/setups': () => json({ items: [setup], nextCursor: null }),
    [`GET /api/v1/setups/${SETUP_ID}`]: () => json(setup),
    [`GET /api/v1/setups/${SETUP_ID}/marks`]: () => json({ items: marks }),
    'POST /api/v1/marks': async (request) => {
      const { body } = await record(request);
      const input = body as {
        id: string;
        distanceM: number;
        scaleValueMm: number;
        replace: boolean;
      };
      const same = marks.find((m) => m.distanceM === input.distanceM);
      if (same !== undefined && !input.replace) {
        return json(
          {
            success: false,
            error: {
              code: 'SM-MARK-409-001',
              messageKey: 'errors.mark.duplicateDistance',
              params: { existingMarkId: same.id, distanceM: input.distanceM },
              requestId: 'r1',
              timestamp: '2026-11-02T12:00:00Z',
            },
          },
          409,
        );
      }
      const saved =
        same === undefined
          ? mark(input.id, input.distanceM, input.scaleValueMm / 10)
          : { ...same, version: same.version + 1, scaleValueMm: input.scaleValueMm };
      marks = [...marks.filter((m) => m.id !== saved.id), saved].sort(
        (a, b) => a.distanceM - b.distanceM,
      );
      return json(saved, same === undefined ? 201 : 200);
    },
    [`PATCH /api/v1/marks/${M30}`]: async (request) => {
      const { body } = await record(request);
      const patch = body as { scaleValueMm?: number };
      const current = marks.find((m) => m.id === M30);
      if (current === undefined)
        return errorEnvelope('SM-CORE-404-001', 'errors.core.notFound', 404);
      const saved = {
        ...current,
        version: current.version + 1,
        ...(patch.scaleValueMm === undefined ? {} : { scaleValueMm: patch.scaleValueMm }),
      };
      marks = marks.map((m) => (m.id === M30 ? saved : m));
      return json(saved);
    },
    [`DELETE /api/v1/marks/${M30}`]: async (request) => {
      await record(request);
      // As the real API: no version, no delete.
      if (request.headers.get('If-Match') === null) {
        return errorEnvelope('SM-CORE-428-001', 'errors.core.preconditionRequired', 428);
      }
      marks = marks.filter((m) => m.id !== M30);
      return new Response(null, { status: 204 });
    },
    [`POST /api/v1/marks/${M30}/restore`]: async (request) => {
      await record(request);
      const back = mark(M30, 30, 0.8);
      marks = [...marks, back].sort((a, b) => a.distanceM - b.distanceM);
      return json(back);
    },
    ...extra,
  });
  return { ...api, sent, marks: () => marks };
}

const THREE = [mark(M20, 20, 0.3), mark(M30, 30, 0.8), mark(M40, 40, 1.6)];

describe('The sight screen (HU-MRK-04, HU-CAL-01)', () => {
  it('invites the archer to measure the first mark when there are none', async () => {
    renderApp(`/setups/${SETUP_ID}`, sightServer([]).fetch);
    expect(await screen.findByText('Todavía no hay marcas')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '+ Agregar marca' })).toBeEnabled();
  });

  it('lists the marks nearest first with their readings, and reads the nearest one out', async () => {
    renderApp(`/setups/${SETUP_ID}`, sightServer(THREE).fetch);
    const table = await screen.findByRole('table');
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(3);
    expect(within(rows[0] as HTMLElement).getByText('20 m')).toBeInTheDocument();
    expect(within(rows[0] as HTMLElement).getByText('0,3')).toBeInTheDocument();
    expect(within(rows[2] as HTMLElement).getByText('1,6')).toBeInTheDocument();
    expect(screen.getByText('Lectura a 20 m')).toBeInTheDocument();
  });

  it('shows a distance nobody shot as an estimate, never as a measurement', async () => {
    renderApp(`/setups/${SETUP_ID}?d=35`, sightServer(THREE).fetch);
    await screen.findByRole('table');
    expect(await screen.findByText('Lectura a 35 m')).toBeInTheDocument();
    expect(await screen.findByText('≈ 1,2', { selector: 'p' })).toBeInTheDocument();
    expect(screen.getAllByText('Calculada').length).toBeGreaterThan(0);
  });

  it('selects a mark from the table and puts the distance in the URL', async () => {
    const user = userEvent.setup();
    const { app } = renderApp(`/setups/${SETUP_ID}`, sightServer(THREE).fetch);
    await user.click(await screen.findByRole('button', { name: 'Elegir la marca de 40 m' }));
    expect(await screen.findByText('Lectura a 40 m')).toBeInTheDocument();
    expect(app.router.state.location.search).toMatchObject({ d: 40 });
  });

  it('shows only tools that exist, and what the Doctor still needs (RF-X-07)', async () => {
    renderApp(`/setups/${SETUP_ID}`, sightServer(THREE).fetch);
    await screen.findByRole('table');
    const tools = screen.getByRole('group', { name: 'Herramientas' });
    expect(tools.children).toHaveLength(3);
    expect(within(tools).queryByText(/Viento|Clima|Pronto/)).toBeNull();
    expect(within(tools).getByText('3/5')).toBeInTheDocument();
    expect(within(tools).getByRole('link', { name: 'Imprimir' })).toBeInTheDocument();
  });
});

describe('The new mark sheet (HU-MRK-01)', () => {
  it('saves a mark at once: it is on the table before the toast asks to undo', async () => {
    const user = userEvent.setup();
    const server = sightServer(THREE);
    renderApp(`/setups/${SETUP_ID}`, server.fetch);
    await screen.findByRole('table');

    await user.click(screen.getByRole('button', { name: '+ Agregar marca' }));
    await user.type(screen.getByLabelText('Distancia'), '50');
    await user.type(screen.getByLabelText('Lectura'), '2,6');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));

    expect(await screen.findByText('Marca guardada')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Elegir la marca de 50 m' })).toBeVisible();
    const post = server.sent.find((s) => s.method === 'POST' && s.path === '/api/v1/marks');
    expect(post?.body).toMatchObject({
      distanceM: 50,
      scaleValueMm: 26,
      setupId: SETUP_ID,
      arrowSetId: ARROW_ID,
    });
    expect(post?.headers.get('Idempotency-Key')).toBeTruthy();
  });

  it('leaves the archer where they went when the save is answered late (F1-44)', async () => {
    const user = userEvent.setup();
    let answer = () => {};
    const slow = new Promise<void>((resolve) => {
      answer = resolve;
    });
    const server = sightServer(THREE);
    const { app } = renderApp(`/setups/${SETUP_ID}`, async (input, init) => {
      const request = new Request(input, init);
      if (request.method === 'POST') await slow;
      return server.fetch(request);
    });
    await user.click(await screen.findByRole('button', { name: '+ Agregar marca' }));
    await user.type(screen.getByLabelText('Distancia'), '50');
    await user.type(screen.getByLabelText('Lectura'), '2,6');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    await screen.findByRole('button', { name: 'Elegir la marca de 50 m' });

    await user.click(screen.getByRole('link', { name: 'Intermedias' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Distancias' })).toBeVisible();
    answer();
    await waitFor(() => expect(server.marks()).toHaveLength(4));
    // The answer is in: give what it triggers (the refetches, then the selection) its turn.
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(app.router.state.location.pathname).toBe(`/setups/${SETUP_ID}/distances`);
  });

  it('does not pick a distance on the arrow set the archer moved to meanwhile', async () => {
    const user = userEvent.setup();
    const OTHER_ID = '01927e5a-0000-7000-8000-0000000000d2';
    let answer = () => {};
    const slow = new Promise<void>((resolve) => {
      answer = resolve;
    });
    const server = sightServer(THREE, {
      [`GET /api/v1/setups/${SETUP_ID}`]: () =>
        json({
          ...setup,
          arrowSetIds: [ARROW_ID, OTHER_ID],
          arrowSets: [...setup.arrowSets, { id: OTHER_ID, status: 'active', name: 'Pierce 400' }],
        }),
    });
    const { app } = renderApp(`/setups/${SETUP_ID}`, async (input, init) => {
      const request = new Request(input, init);
      if (request.method === 'POST') await slow;
      return server.fetch(request);
    });
    await user.click(await screen.findByRole('button', { name: '+ Agregar marca' }));
    await user.type(screen.getByLabelText('Distancia'), '50');
    await user.type(screen.getByLabelText('Lectura'), '2,6');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    await screen.findByRole('button', { name: 'Elegir la marca de 50 m' });

    await user.selectOptions(screen.getByLabelText('Set de flechas'), OTHER_ID);
    await waitFor(() =>
      expect(app.router.state.location.search).toMatchObject({ arrowSet: OTHER_ID }),
    );
    answer();
    await waitFor(() => expect(server.marks()).toHaveLength(4));
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(app.router.state.location.search).toEqual({ arrowSet: OTHER_ID });
  });

  it('tells the archer what is wrong before asking the server', async () => {
    const user = userEvent.setup();
    const server = sightServer(THREE);
    renderApp(`/setups/${SETUP_ID}`, server.fetch);
    await screen.findByRole('table');

    await user.click(screen.getByRole('button', { name: '+ Agregar marca' }));
    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(screen.getAllByText('Completá este campo.')).toHaveLength(2);

    await user.type(screen.getByLabelText('Distancia'), '400');
    await user.type(screen.getByLabelText('Lectura'), '15');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(screen.getByText(/La distancia debe ser mayor que 0/)).toBeInTheDocument();
    expect(server.sent.filter((s) => s.method === 'POST')).toHaveLength(0);
  });

  it('steps the reading by one resolution with the buttons', async () => {
    const user = userEvent.setup();
    renderApp(`/setups/${SETUP_ID}`, sightServer(THREE).fetch);
    await screen.findByRole('table');
    await user.click(screen.getByRole('button', { name: '+ Agregar marca' }));
    await user.click(screen.getByRole('button', { name: 'Lectura más' }));
    await user.click(screen.getByRole('button', { name: 'Lectura más' }));
    expect(screen.getByLabelText('Lectura')).toHaveValue('0,2');
    await user.click(screen.getByRole('button', { name: 'Lectura menos' }));
    expect(screen.getByLabelText('Lectura')).toHaveValue('0,1');
  });

  it('asks before replacing the mark at a distance that already has one', async () => {
    const user = userEvent.setup();
    const server = sightServer(THREE);
    renderApp(`/setups/${SETUP_ID}`, server.fetch);
    await screen.findByRole('table');

    await user.click(screen.getByRole('button', { name: '+ Agregar marca' }));
    await user.type(screen.getByLabelText('Distancia'), '30');
    await user.type(screen.getByLabelText('Lectura'), '0,9');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));

    expect(await screen.findByText('¿Reemplazar la marca?')).toBeInTheDocument();
    expect(screen.getByText(/Ya tenés 30 m → 0,8\. ¿Reemplazar por 0,9\?/)).toBeInTheDocument();
    // The refused guess never reached the list: still three marks, the old one untouched.
    expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(4);
    expect(screen.getAllByRole('button', { name: 'Elegir la marca de 30 m' })).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: 'Reemplazar' }));
    expect(await screen.findByText('Marca guardada')).toBeInTheDocument();
    // The mark that is there takes the reading: asked on the phone, so the server hears it once.
    await waitFor(() => expect(server.marks().find((m) => m.id === M30)?.scaleValueMm).toBe(9));
    expect(server.sent.map((s) => s.method)).toEqual(['PATCH']);

    await user.click(screen.getByRole('button', { name: 'Deshacer' }));
    await waitFor(() => expect(server.marks().find((m) => m.id === M30)?.scaleValueMm).toBe(8));
    expect(server.marks()).toHaveLength(3);
  });

  it('keeps the current mark when the archer does not want to replace it', async () => {
    const user = userEvent.setup();
    const server = sightServer(THREE);
    renderApp(`/setups/${SETUP_ID}`, server.fetch);
    await screen.findByRole('table');

    await user.click(screen.getByRole('button', { name: '+ Agregar marca' }));
    await user.type(screen.getByLabelText('Distancia'), '30');
    await user.type(screen.getByLabelText('Lectura'), '0,9');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    await user.click(await screen.findByRole('button', { name: 'Conservar la actual' }));

    expect(screen.queryByText('¿Reemplazar la marca?')).not.toBeInTheDocument();
    expect(server.marks().find((m) => m.id === M30)?.scaleValueMm).toBe(8);
  });

  it('keeps the mark on the phone and asks what to do when the server refuses', async () => {
    const user = userEvent.setup();
    const server = sightServer(THREE, {
      'POST /api/v1/marks': () => errorEnvelope('SM-MARK-422-001', 'errors.mark.outOfScale', 422),
    });
    renderApp(`/setups/${SETUP_ID}`, server.fetch);
    await screen.findByRole('table');

    await user.click(screen.getByRole('button', { name: '+ Agregar marca' }));
    await user.type(screen.getByLabelText('Distancia'), '50');
    await user.type(screen.getByLabelText('Lectura'), '2,6');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));

    expect(await screen.findByText(/Cambios para resolver: 1/)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Elegir la marca de 50 m' })).toBeVisible();
    expect(screen.getByText('Para resolver')).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Resolver' }));
    const sheet = within(await screen.findByRole('dialog', { name: 'Cambios para resolver' }));
    expect(sheet.getByRole('heading', { name: 'Marca de 50 m' })).toBeVisible();
    expect(sheet.getByText(/fuera de la escala/)).toBeVisible();
    await user.click(sheet.getByRole('button', { name: 'Descartar lo mío' }));
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Elegir la marca de 50 m' })).toBeNull(),
    );
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('The edit mark sheet (HU-MRK-03)', () => {
  it('opens with the saved values and sends only a new reading with the version', async () => {
    const user = userEvent.setup();
    const server = sightServer(THREE);
    renderApp(`/setups/${SETUP_ID}`, server.fetch);
    await screen.findByRole('table');

    await user.click(screen.getByRole('button', { name: 'Editar la marca de 30 m' }));
    expect(screen.getByLabelText('Distancia')).toHaveValue('30');
    expect(screen.getByLabelText('Lectura')).toHaveValue('0,8');

    await user.clear(screen.getByLabelText('Lectura'));
    await user.type(screen.getByLabelText('Lectura'), '0,9');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));

    expect(await screen.findByText('Marca actualizada')).toBeInTheDocument();
    const patch = server.sent.find((s) => s.method === 'PATCH');
    expect(patch?.body).toMatchObject({ scaleValueMm: 9 });
    expect(patch?.headers.get('If-Match')).toBe('"1"');
  });

  it('deletes a mark at once and brings it back with Undo', async () => {
    const user = userEvent.setup();
    const server = sightServer(THREE);
    renderApp(`/setups/${SETUP_ID}`, server.fetch);
    await screen.findByRole('table');

    await user.click(screen.getByRole('button', { name: 'Editar la marca de 30 m' }));
    await user.click(screen.getByRole('button', { name: 'Borrar la marca' }));

    expect(await screen.findByText('Marca borrada')).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Elegir la marca de 30 m' })).toBeNull(),
    );

    await user.click(screen.getByRole('button', { name: 'Deshacer' }));
    expect(await screen.findByRole('button', { name: 'Elegir la marca de 30 m' })).toBeVisible();
    expect(server.sent.some((s) => s.path === `/api/v1/marks/${M30}/restore`)).toBe(true);
    const deletion = server.sent.find((s) => s.method === 'DELETE');
    expect(deletion?.headers.get('If-Match')).toBe('"1"');
  });
});

describe('A setup back from the trash after its sight lost range (F1-49, RN-STP-06)', () => {
  const TITLE = 'Fuera de la escala de tu mira';
  const WINDAGE = { unit: 'mm', min: -10, max: 10, resolution: 0.5, direction: 'right' };

  /** The scale ends at 1.0 cm: the marks at 30 and 40 m may not fit any more. */
  const shrunk = (max: number, windageMm: number | null = null) =>
    sightServer([mark(M20, 20, 0.3), mark(M30, 30, 1.8), mark(M40, 40, 2.6)], {
      [`GET /api/v1/setups/${SETUP_ID}`]: () =>
        json({
          ...setup,
          windageMm,
          sight: { ...setup.sight, scale: { ...SCALE, max }, windageScale: WINDAGE },
        }),
    });

  it('names the distances the scale no longer reaches and leads to the sight', async () => {
    renderApp(`/setups/${SETUP_ID}`, shrunk(1).fetch);
    const notice = (await screen.findByText(TITLE)).closest('[role="status"]') as HTMLElement;
    expect(notice).toHaveTextContent('va de 0,0 a 1,0 y no llega a: 30 m, 40 m.');
    expect(notice).not.toHaveTextContent('deriva');
    expect(within(notice).getByRole('link', { name: 'Editar la mira' })).toHaveAttribute(
      'href',
      `/sights/${SIGHT_ID}`,
    );
  });

  it('says it for the windage alone too', async () => {
    renderApp(`/setups/${SETUP_ID}`, shrunk(10, 12).fetch);
    const notice = (await screen.findByText(TITLE)).closest('[role="status"]') as HTMLElement;
    expect(notice).toHaveTextContent('La deriva no entra en la escala horizontal');
    expect(notice).not.toHaveTextContent('no llega a');
  });

  it('says nothing when everything fits, the end of the scale included', async () => {
    renderApp(`/setups/${SETUP_ID}`, shrunk(2.6, 10).fetch);
    await screen.findByRole('button', { name: 'Elegir la marca de 40 m' });
    expect(screen.queryByText(TITLE)).toBeNull();
  });
});

describe('The base windage of the setup (F1-42, RN-STP-08)', () => {
  /** mm, -10 to 10 in half millimetres: the horizontal scale of the sight. */
  const WINDAGE = { unit: 'mm', min: -10, max: 10, resolution: 0.5, direction: 'right' };

  /** The setup of a sight with a horizontal scale; the server keeps what a PATCH sends. */
  function windy(windageMm: number | null, patchReply?: Handler) {
    let current = {
      ...setup,
      windageMm,
      sight: { ...setup.sight, windageScale: WINDAGE },
    };
    const patches: unknown[] = [];
    const server = sightServer(THREE, {
      [`GET /api/v1/setups/${SETUP_ID}`]: () => json(current),
      [`PATCH /api/v1/setups/${SETUP_ID}`]: async (request) => {
        const body = (await request.json()) as { windageMm?: number | null };
        patches.push(body);
        if (patchReply !== undefined) return patchReply(request);
        current = { ...current, ...body, version: current.version + 1 };
        return json(current);
      },
    });
    return { ...server, patches };
  }

  it('reads the windage out for any distance, an estimated one too, and keeps it off the table', async () => {
    renderApp(`/setups/${SETUP_ID}?d=25`, windy(5).fetch);
    expect(await screen.findByText('Deriva 5,0')).toBeInTheDocument();
    expect(within(await screen.findByRole('table')).queryByText(/Deriva/)).toBeNull();
  });

  it('draws the windage as the one mark of the horizontal ruler', async () => {
    renderApp(`/setups/${SETUP_ID}`, windy(5).fetch);
    const ruler = await screen.findByRole('img', { name: 'Regla de la deriva de la mira' });
    expect(ruler.querySelectorAll('[data-mark="measured"]')).toHaveLength(1);
  });

  it('invites to write it down when the setup has none', async () => {
    renderApp(`/setups/${SETUP_ID}`, windy(null).fetch);
    expect(
      await screen.findByText('Todavía no anotaste la deriva de este setup.'),
    ).toBeInTheDocument();
  });

  it('saves a new windage for the whole setup, and Undo puts the old one back', async () => {
    const user = userEvent.setup();
    const server = windy(5);
    renderApp(`/setups/${SETUP_ID}`, server.fetch);
    await user.click(await screen.findByRole('button', { name: 'Editar deriva' }));
    expect(screen.getByLabelText('Deriva')).toHaveValue('5,0');
    await user.clear(screen.getByLabelText('Deriva'));
    await user.type(screen.getByLabelText('Deriva'), '-1,5');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Deriva guardada')).toBeInTheDocument();
    expect(server.patches[0]).toEqual({ windageMm: -1.5 });
    await user.click(screen.getByRole('button', { name: 'Deshacer' }));
    await waitFor(() => expect(server.patches[1]).toEqual({ windageMm: 5 }));
  });

  it('clears the windage when the field is left empty', async () => {
    const user = userEvent.setup();
    const server = windy(5);
    renderApp(`/setups/${SETUP_ID}`, server.fetch);
    await user.click(await screen.findByRole('button', { name: 'Editar deriva' }));
    await user.clear(screen.getByLabelText('Deriva'));
    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(server.patches[0]).toEqual({ windageMm: null }));
  });

  it('says what is wrong before asking the server', async () => {
    const user = userEvent.setup();
    const server = windy(null);
    renderApp(`/setups/${SETUP_ID}`, server.fetch);
    await user.click(await screen.findByRole('button', { name: 'Editar deriva' }));
    await user.type(screen.getByLabelText('Deriva'), '11');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('La deriva debe estar entre -10,0 y 10,0.')).toBeInTheDocument();
    expect(server.patches).toEqual([]);
  });

  it('names the ends of the horizontal scale when the server refuses (SM-STP-422-004)', async () => {
    const user = userEvent.setup();
    const refusal = () =>
      json(
        {
          success: false,
          error: {
            code: 'SM-STP-422-004',
            messageKey: 'errors.setup.windageOutOfScale',
            params: { minMm: -10, maxMm: 10 },
            requestId: 'r1',
            timestamp: '2026-11-02T12:00:00Z',
          },
        },
        422,
      );
    renderApp(`/setups/${SETUP_ID}`, windy(null, refusal).fetch);
    await user.click(await screen.findByRole('button', { name: 'Editar deriva' }));
    await user.type(screen.getByLabelText('Deriva'), '3');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    await user.click(await screen.findByRole('button', { name: 'Resolver' }));
    expect(await screen.findByText(/\(-10,0–10,0\)/)).toBeInTheDocument();
  });

  it('points to the sight when it has no horizontal scale, and keeps windage out of the mark sheet', async () => {
    const user = userEvent.setup();
    renderApp(`/setups/${SETUP_ID}`, sightServer(THREE).fetch);
    await screen.findByRole('table');
    expect(
      screen.getByText('Esta mira no tiene escala horizontal: cargala para anotar la deriva.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Editar la mira' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Editar deriva' })).toBeNull();
    await user.click(screen.getByRole('button', { name: '+ Agregar marca' }));
    expect(screen.queryByLabelText('Deriva')).toBeNull();
  });
});
