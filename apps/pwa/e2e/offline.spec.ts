import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { BUILD_URL } from '../playwright.config.js';
import { buildSetupWithMarks, signUpAndVerify } from './helpers.js';

// F4-06: the range has no signal. On the production build, the only one with a service worker.
test.use({ baseURL: BUILD_URL });

const MARKS = [
  ['20', '0,3'],
  ['30', '0,8'],
  ['40', '1,6'],
  ['50', '2,6'],
  ['60', '3,6'],
] as const;

const markOf = (page: Page, distance: string) =>
  page.getByRole('button', { name: `Elegir la marca de ${distance} m` });

async function addMark(page: Page, distance: string, reading: string) {
  await page.getByRole('button', { name: '+ Agregar marca' }).click();
  await page.getByLabel('Distancia', { exact: true }).fill(distance);
  await page.getByLabel('Lectura', { exact: true }).fill(reading);
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(markOf(page, distance)).toBeVisible();
}

/** An archer with five marks, the app installed and everything on the phone. */
async function archerWithMarks(page: Page): Promise<string> {
  await signUpAndVerify(page);
  await buildSetupWithMarks(page, MARKS);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  // The copy is written a moment after the last answer; the next screen reads from it.
  await page.reload();
  await expect(markOf(page, '60')).toBeVisible();
  await page.waitForLoadState('networkidle');
  await expect
    .poll(() => keysOnPhone(page))
    .toEqual(expect.arrayContaining([expect.stringMatching(/^sm-cache:/)]));
  return new URL(page.url()).pathname;
}

/** Closes the app and opens it again, as a phone does overnight. */
async function reopen(context: BrowserContext, page: Page, path: string): Promise<Page> {
  await page.close();
  const next = await context.newPage();
  await next.goto(path);
  return next;
}

/** Every key the app keeps in IndexedDB. */
const keysOnPhone = (page: Page) =>
  page.evaluate(async () => {
    const all: string[] = [];
    for (const { name } of await indexedDB.databases()) {
      if (name === undefined) continue;
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const open = indexedDB.open(name);
        open.onsuccess = () => resolve(open.result);
        open.onerror = () => reject(open.error ?? new Error('IndexedDB'));
      });
      for (const store of db.objectStoreNames) {
        const keys = await new Promise<IDBValidKey[]>((resolve, reject) => {
          const request = db.transaction(store).objectStore(store).getAllKeys();
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error ?? new Error('IndexedDB'));
        });
        all.push(...keys.map(String));
      }
      db.close();
    }
    return all;
  });

/** What the server has, asked without the app in between. */
async function distancesOnServer(page: Page, setupPath: string): Promise<number[]> {
  const base = `/api/v1${setupPath}`;
  const setup = (await (await page.request.get(base)).json()) as { arrowSetIds: string[] };
  const answer = await page.request.get(`${base}/marks?arrowSetId=${setup.arrowSetIds[0] ?? ''}`);
  const { items } = (await answer.json()) as { items: { distanceM: number }[] };
  return items.map((mark) => mark.distanceM).sort((a, b) => a - b);
}

test('with no signal: read everything, save, close; with signal the mark is sent once', async ({
  page: first,
  context,
}) => {
  test.setTimeout(120_000);
  const setupPath = await archerWithMarks(first);
  const created: string[] = [];
  context.on('response', (response) => {
    const request = response.request();
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/v1/marks') {
      created.push(`${response.status()}`);
    }
  });

  await context.setOffline(true);
  let page = await reopen(context, first, setupPath);
  await expect(page.getByText(/^Sin conexión/)).toBeVisible();
  await expect(page.getByRole('row')).toHaveCount(6); // header + five marks
  await expect(page.getByRole('slider').or(page.getByRole('img')).first()).toBeVisible();

  // The other tools compute on the phone.
  for (const [path, title] of [
    ['distances', 'Distancias'],
    ['doctor', 'Mark Doctor'],
    ['print', 'Listado imprimible'],
  ] as const) {
    await page.goto(`${setupPath}/${path}`);
    await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible();
    await expect(page.getByText('60 m').first()).toBeVisible();
  }

  await page.goto(setupPath);
  await addMark(page, '45', '2,1');
  await expect(page.getByText('Cambios sin enviar: 1.', { exact: false })).toBeVisible();
  page = await reopen(context, page, setupPath);
  await expect(markOf(page, '45')).toBeVisible();
  await expect(page.getByText('Sin enviar', { exact: true })).toBeVisible();
  expect(created).toEqual([]);

  await page.close();
  await context.setOffline(false);
  page = await context.newPage();
  await page.goto(setupPath);
  await expect(markOf(page, '45')).toBeVisible();
  await expect.poll(() => distancesOnServer(page, setupPath)).toEqual([20, 30, 40, 45, 50, 60]);
  await expect(page.getByText(/sin enviar/i)).toHaveCount(0);
  await page.reload();
  await expect(markOf(page, '45')).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(created).toEqual(['201']);

  // Signing out leaves nothing of the archer on the phone.
  const menu = page.getByRole('button', { name: 'Abrir el menú' });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page.getByRole('heading', { name: 'Iniciar sesión' })).toBeVisible();
  await expect.poll(() => keysOnPhone(page)).toEqual([]);
});

test('with signal but no data: the marks stay on screen and the app says how old they are', async ({
  page: first,
  context,
}) => {
  test.setTimeout(120_000);
  // eslint-disable-next-line no-restricted-syntax -- a test that moves the clock starts from the real one
  const now = Date.now();
  // Two hours ago: a copy of a few seconds is fresh, and there is nothing to warn about.
  await context.clock.setSystemTime(now - 2 * 60 * 60 * 1000);
  const setupPath = await archerWithMarks(first);
  await context.clock.setSystemTime(now);

  // The bars are there, `navigator.onLine` is true, and nothing answers.
  await context.route('**/api/**', (route) => route.abort('timedout'));
  const page = await reopen(context, first, setupPath);
  await expect(page.getByRole('row')).toHaveCount(6);
  await expect(page.getByText(/^Sin conexión · datos de hace 2 h/)).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByRole('alert')).toHaveCount(0);

  await addMark(page, '45', '2,1');
  await expect(page.getByText(/Cambios sin enviar: 1/)).toBeVisible({ timeout: 20_000 });

  await context.unroute('**/api/**');
  await page.getByRole('button', { name: 'Enviar ahora' }).click();
  await expect.poll(() => distancesOnServer(page, setupPath)).toEqual([20, 30, 40, 45, 50, 60]);
  await expect(page.getByText(/sin enviar/i)).toHaveCount(0);
});
