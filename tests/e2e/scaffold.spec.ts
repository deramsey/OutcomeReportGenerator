import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test('loads the report app without accessibility violations', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Assignment Target Success Report' })).toBeVisible();

  const accessibility = await new AxeBuilder({ page }).analyze();
  expect(accessibility.violations).toEqual([]);
});
