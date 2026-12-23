import { expect, type Page } from '@playwright/test';
import { buildSetupWithMarks, signUpAndVerify } from './helpers.js';

/**
 * Every screen of the product, in a state worth looking at: the public ones, the guide, the sight
 * screen with five marks (one suspect), the mark sheet with its errors, equipment, the tools, the
 * account and the menu. `visit` is called on each once it has settled. Shared by the audits of
 * contrast (F1-18), accessibility and layout (F1-19), so they all look at the same screens.
 */
export async function tourEveryScreen(
  page: Page,
  visit: (name: string) => Promise<void>,
): Promise<void> {
  const settled = async (name: string) => {
    await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
    // Let transitions and late paints settle.
    await page.waitForTimeout(150);
    await visit(name);
  };

  await page.goto('/sign-in');
  await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();
  await settled('sign in');
  await page.goto('/sign-up');
  await expect(page.getByRole('heading', { name: 'Crear cuenta' })).toBeVisible();
  await settled('sign up');

  await signUpAndVerify(page);
  await expect(page.getByRole('heading', { name: 'Tu primer setup en 4 pasos' })).toBeVisible();
  await settled('home: the guide');

  await buildSetupWithMarks(page, [
    ['20', '0,3'],
    ['30', '0,8'],
    ['40', '2,4'],
    ['50', '2,6'],
    ['60', '3,6'],
  ]);
  const setupPath = new URL(page.url()).pathname;
  await expect(page.getByRole('table')).toBeVisible();
  await settled('sight screen');

  await page.getByRole('button', { name: '+ Agregar marca' }).click();
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('Completá este campo.').first()).toBeVisible();
  await settled('mark sheet with errors');
  await page.keyboard.press('Escape');

  for (const [name, path, ready] of [
    ['home', '/', 'Tus setups'],
    ['bows', '/bows', 'Arcos'],
    ['new bow', '/bows/new', 'Nuevo arco'],
    ['sights', '/sights', 'Miras'],
    ['new sight', '/sights/new', 'Nueva mira'],
    ['arrows', '/arrows', 'Flechas'],
    ['new setup', '/setups/new', 'Nuevo setup'],
    ['distances', `${setupPath}/distances`, 'Distancias'],
    ['doctor', `${setupPath}/doctor`, 'Mark Doctor'],
    ['print', `${setupPath}/print`, 'Listado imprimible'],
    ['trash', '/trash', 'Papelera'],
    ['profile', '/profile', 'Cuenta'],
    ['settings', '/settings', 'Ajustes'],
    ['feedback', '/feedback', 'Enviar un comentario'],
    ['doctor tolerance', '/doctor', 'Doctor'],
  ] as const) {
    await page.goto(path);
    await expect(page.getByRole('heading', { name: ready, level: 1 })).toBeVisible();
    await settled(name);
  }

  // The menu: a drawer behind a button on a phone, a side rail always in view from 1440 px.
  await page.goto('/');
  const button = page.getByRole('button', { name: 'Abrir el menú' });
  const rail = page.getByRole('navigation', { name: 'Menú' });
  await expect(button.or(rail)).toBeVisible();
  if (await button.isVisible()) {
    await button.click();
    await expect(page.getByRole('dialog')).toBeVisible();
  }
  await settled('menu');

  await unsentStates(page, setupPath, settled);
}

/** What the archer sees between saving a mark and the server having it (F4-04, F4-05). */
async function unsentStates(
  page: Page,
  setupPath: string,
  settled: (name: string) => Promise<void>,
): Promise<void> {
  await page.goto(setupPath);
  await expect(page.getByRole('table')).toBeVisible();
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);

  // Another device changes a mark this one is about to change too.
  const status = await page.evaluate(async (path) => {
    const read = async <T>(url: string) => (await (await fetch(url)).json()) as T;
    const setup = await read<{ arrowSetIds: string[] }>(`/api/v1${path}`);
    const { items } = await read<{ items: { id: string; version: number; distanceM: number }[] }>(
      `/api/v1${path}/marks?arrowSetId=${setup.arrowSetIds[0] ?? ''}`,
    );
    const mark = items.find((item) => item.distanceM === 60);
    const answer = await fetch(`/api/v1/marks/${mark?.id ?? ''}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'If-Match': `"${mark?.version ?? 0}"` },
      body: JSON.stringify({ scaleValueMm: 37, note: 'Con viento en contra toda la tarde' }),
    });
    return answer.status;
  }, setupPath);
  expect(status).toBe(200);
  await page.getByRole('button', { name: 'Editar la marca de 60 m' }).click();
  await page.getByLabel('Lectura', { exact: true }).fill('3,5');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('Cambios para resolver: 1.')).toBeVisible();
  await settled('a change to resolve');
  await page.getByRole('button', { name: 'Resolver', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await settled('choosing between two values');
  await page.keyboard.press('Escape');

  // Nothing gets through any more.
  await page.route('**/api/v1/marks**', (route) => route.abort());
  await page.getByRole('button', { name: '+ Agregar marca' }).click();
  await page.getByLabel('Distancia', { exact: true }).fill('45');
  await page.getByLabel('Lectura', { exact: true }).fill('2,1');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText(/Cambios sin enviar: 1/)).toBeVisible();
  await settled('unsent marks');
  const button = page.getByRole('button', { name: 'Abrir el menú' });
  if (await button.isVisible()) await button.click();
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page.getByRole('dialog', { name: '¿Cerrar sesión sin enviar?' })).toBeVisible();
  await settled('signing out with unsent marks');

  await page.route('**/api/v1/me', async (route) => {
    const answer = await route.fetch();
    const profile = (await answer.json()) as object;
    await route.fulfill({ response: answer, json: { ...profile, minClientVersion: '99.0.0' } });
  });
  // The profile on the phone is fresh for five minutes: ten later the app asks for it again.
  // eslint-disable-next-line no-restricted-syntax -- a test that moves the clock starts from the real one
  await page.clock.setSystemTime(Date.now() + 10 * 60_000);
  await page.goto(setupPath);
  await expect(page.getByText(/Actualizá la app/)).toBeVisible();
  await settled('an app too old to send');
}
