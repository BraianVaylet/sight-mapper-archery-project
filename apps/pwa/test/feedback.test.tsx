import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { usePreferences } from '../src/app/preferences.js';
import { allUnits, ANA, errorEnvelope, fakeApi, json } from './fake-api.js';
import { renderApp } from './render-app.js';

// HU-ACC-07: a comment from the menu, kept on screen until it has arrived (F1-48).

type Sent = { key: string | null; body: { id: string; message: string; appVersion: string } };

function server(answer: (sent: Sent, attempt: number) => Response) {
  const sent: Sent[] = [];
  const page = () => json({ items: [], nextCursor: null });
  const api = fakeApi({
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
    'GET /api/v1/bows': page,
    'GET /api/v1/sights': page,
    'GET /api/v1/arrow-sets': page,
    'GET /api/v1/setups': page,
    'POST /api/v1/feedback': async (request) => {
      const one: Sent = {
        key: request.headers.get('Idempotency-Key'),
        body: (await request.json()) as Sent['body'],
      };
      sent.push(one);
      return answer(one, sent.length);
    },
  });
  return { ...api, sent };
}

const rateLimited = (retryAfterS: number) =>
  json(
    {
      success: false,
      error: {
        code: 'SM-CORE-429-001',
        messageKey: 'errors.core.rateLimited',
        params: { retryAfterS },
        requestId: 'req-1',
        timestamp: '2026-12-23T12:00:00Z',
      },
    },
    429,
  );
const field = () => screen.findByRole<HTMLTextAreaElement>('textbox', { name: 'Tu comentario' });
const press = () => userEvent.click(screen.getByRole('button', { name: 'Enviar' }));

beforeEach(() => usePreferences.setState({ locale: 'es' }));

describe('sending a comment (HU-ACC-07)', () => {
  it('is one tap away in the menu', async () => {
    const api = server((s) => json({ id: s.body.id }, 201));
    renderApp('/', api.fetch);
    await userEvent.click(await screen.findByRole('button', { name: 'Abrir el menú' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Enviar un comentario' }));
    expect(await field()).toBeInTheDocument();
  });

  it('sends what was written with the version, says it arrived and empties the field', async () => {
    const api = server((s) => json({ id: s.body.id }, 201));
    renderApp('/feedback', api.fetch);
    await userEvent.type(await field(), '  Falta el modo zurdo ');
    await press();
    expect(await screen.findByText('Llegó tu comentario. ¡Gracias!')).toBeInTheDocument();
    expect(await field()).toHaveValue('');
    expect(api.sent).toHaveLength(1);
    expect(api.sent[0]?.body.message).toBe('Falta el modo zurdo');
    expect(api.sent[0]?.body.appVersion).toBe(__APP_VERSION__);
  });

  it('keeps the text when it fails, and the same text again is the same comment', async () => {
    const api = server((s, attempt) =>
      attempt === 1
        ? errorEnvelope('SM-CORE-500-001', 'errors.core.unexpected', 500)
        : json({ id: s.body.id }, 201),
    );
    renderApp('/feedback', api.fetch);
    await userEvent.type(await field(), 'No abre');
    await press();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(await field()).toHaveValue('No abre');
    await press();
    expect(await screen.findByText('Llegó tu comentario. ¡Gracias!')).toBeInTheDocument();
    expect(api.sent).toHaveLength(2);
    expect(api.sent[1]).toEqual(api.sent[0]);
  });

  it('a comment the server already has counts as sent', async () => {
    const api = server(() => errorEnvelope('SM-CORE-409-002', 'errors.core.duplicateId', 409));
    renderApp('/feedback', api.fetch);
    await userEvent.type(await field(), 'No abre');
    await press();
    expect(await screen.findByText('Llegó tu comentario. ¡Gracias!')).toBeInTheDocument();
  });

  it('past the limit it says when, in hours, and keeps the text', async () => {
    const api = server(() => rateLimited(68_000));
    renderApp('/feedback', api.fetch);
    await userEvent.type(await field(), 'Uno más');
    await press();
    expect(await screen.findByRole('alert')).toHaveTextContent('Podés mandar otro en 19 h');
    expect(await field()).toHaveValue('Uno más');
    expect(api.sent).toHaveLength(1);
  });

  it('asks for something before sending', async () => {
    const api = server((s) => json({ id: s.body.id }, 201));
    renderApp('/feedback', api.fetch);
    await userEvent.type(await field(), '   ');
    await press();
    expect(await screen.findByText('Escribí algo antes de enviar.')).toBeInTheDocument();
    await waitFor(() => expect(api.sent).toHaveLength(0));
  });
});
