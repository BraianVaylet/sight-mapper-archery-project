import { expect, test } from '@playwright/test';
import { axeFindings, overflow } from './audits.js';
import { buildSetupWithMarks, signUpAndVerify } from './helpers.js';

// The critical path of the product so far, on the real stack: equipment, a setup, the Home, the trash.
test('load a bow, a sight and arrows, build a setup, star it, trash it and bring it back', async ({
  page,
}) => {
  test.setTimeout(90_000); // four full page loads plus a sign-up: ~24 s alone, more under load
  await signUpAndVerify(page);

  // A bow, with a value the form must convert and check.
  await page.goto('/bows/new');
  await page.getByLabel('Fabricante').fill('Hoyt');
  await page.getByLabel('Modelo').fill('Alpha');
  await page.getByLabel('Brace height').fill('6 1/4'); // the bow section starts imperial: inches
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('heading', { name: 'Hoyt Alpha' })).toBeVisible();

  // The author's sight: cm, 0 to 10, steps of 0.1. The ruler preview appears while typing.
  await page.goto('/sights/new');
  await page.getByLabel('Modelo').fill('Ultraview');
  await page.getByLabel('Unidad de la escala', { exact: true }).selectOption('cm');
  await page.getByLabel('Mínimo', { exact: true }).fill('0');
  await page.getByLabel('Máximo', { exact: true }).fill('10');
  await page.getByLabel('Paso más chico', { exact: true }).fill('0,1');
  await expect(page.getByRole('img', { name: /Vista previa de la escala/ })).toBeVisible();
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('heading', { name: 'Ultraview' })).toBeVisible();

  // Arrows: only the name is needed.
  await page.goto('/arrows/new');
  await page.getByLabel('Nombre corto').fill('Hunter 400');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('heading', { name: 'Hunter 400' })).toBeVisible();

  // The setup joins them.
  await page.goto('/setups/new');
  await page.getByLabel('Nombre (opcional)').fill('Caza');
  await page.getByLabel('Arco').selectOption({ label: 'Hoyt Alpha' });
  await page.getByLabel('Mira').selectOption({ label: 'Ultraview' });
  await page.getByRole('checkbox', { name: 'Hunter 400' }).check();
  await page.getByRole('button', { name: 'Guardar' }).click();
  // Saving lands on the sight screen of the new setup.
  await expect(page.getByRole('heading', { name: 'Caza' })).toBeVisible();
  await expect(page.getByText('Todavía no hay marcas')).toBeVisible();

  // The logo of the header goes back to the Home (RF-X-08), which shows it; the star is immediate.
  await page.getByRole('link', { name: 'Sight Mapper: ir al inicio' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { name: 'Caza' })).toBeVisible();
  await page.getByRole('button', { name: 'Marcar como favorito' }).click();
  await expect(page.getByRole('button', { name: 'Quitar de favoritos' })).toBeVisible();

  // The same pair again is refused, naming the setup that has it.
  await page.goto('/setups/new');
  await page.getByLabel('Arco').selectOption({ label: 'Hoyt Alpha' });
  await page.getByLabel('Mira').selectOption({ label: 'Ultraview' });
  await page.getByRole('checkbox', { name: 'Hunter 400' }).check();
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText('Ya tenés un setup con ese arco y esa mira.')).toBeVisible();

  // A bow that a setup uses cannot be deleted: it is archived instead.
  await page.goto('/bows');
  await page.getByRole('link', { name: 'Editar arco' }).click();
  await page.getByRole('button', { name: 'Borrar este arco' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Borrar' }).click();
  await expect(page.getByText(/Está en uso en 1 setups/).first()).toBeVisible();

  // To the trash and back.
  await page.goto('/');
  await page.getByRole('link', { name: 'Editar' }).click();
  await page.getByRole('button', { name: 'Mandar a la papelera' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Borrar' }).click();
  await expect(page.getByText('Todavía no tenés setups')).toBeVisible();

  await page.getByRole('link', { name: 'Papelera' }).click();
  await expect(page.getByRole('heading', { name: 'Caza' })).toBeVisible();
  await expect(page.getByText(/Se elimina el/)).toBeVisible();
  await page.getByRole('button', { name: 'Restaurar' }).click();
  await expect(page.getByText('La papelera está vacía.')).toBeVisible();

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Caza' })).toBeVisible();
});

// RN-STP-06 (F1-49): the sight loses range while the setup is in the trash. It comes back whole, and
// the sight screen names what no longer fits.
test('a setup restored after its sight shrank says which marks are off the scale', async ({
  page,
}, info) => {
  test.setTimeout(90_000);
  await signUpAndVerify(page);
  await buildSetupWithMarks(page, [
    ['20', '0,3'],
    ['60', '9'],
  ]);
  await page.reload(); // what the server kept, not the optimistic row
  await expect(page.getByRole('button', { name: 'Elegir la marca de 60 m' })).toBeVisible();

  await page.goto('/');
  await page.getByRole('link', { name: 'Editar' }).click();
  await page.getByRole('button', { name: 'Mandar a la papelera' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Borrar' }).click();
  await expect(page.getByText('Todavía no tenés setups')).toBeVisible();

  await page.goto('/sights');
  await page.getByRole('link', { name: 'Editar mira' }).click();
  await page.getByLabel('Máximo', { exact: true }).fill('8');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('heading', { name: 'Ultraview' })).toBeVisible();

  await page.goto('/trash');
  await page.getByRole('button', { name: 'Restaurar' }).click();
  await expect(page.getByText('La papelera está vacía.')).toBeVisible();
  await page.goto('/');
  await page.getByRole('link', { name: 'Abrir' }).click({ timeout: 10_000 });

  const notice = page.getByRole('status').filter({ hasText: 'Fuera de la escala de tu mira' });
  await expect(notice).toContainText('va de 0,0 a 8,0 y no llega a: 60 m.');
  await expect(page.getByRole('button', { name: 'Elegir la marca de 20 m' })).toBeVisible();
  expect(await axeFindings(page)).toEqual([]);
  expect(await overflow(page)).toBeNull();
  await page.screenshot({ path: info.outputPath('off-scale.png') });

  // Widening the scale again is enough for the notice to go.
  await notice.getByRole('link', { name: 'Editar la mira' }).click();
  await page.getByLabel('Máximo', { exact: true }).fill('10');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('heading', { name: 'Ultraview' })).toBeVisible();
  await page.goto('/');
  await page.getByRole('link', { name: 'Abrir' }).click({ timeout: 10_000 });
  await expect(page.getByRole('button', { name: 'Elegir la marca de 60 m' })).toBeVisible();
  await expect(notice).toHaveCount(0);
});
