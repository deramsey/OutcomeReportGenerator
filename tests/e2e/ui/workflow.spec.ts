import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const SAMPLE_CSV = path.resolve(
  process.cwd(),
  'fixtures/single-section/gradebook.csv',
);
const BAD_FILE = path.resolve(
  process.cwd(),
  'fixtures/bad/expected.json',
);

async function expectNoWcagAAViolations(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(results.violations).toEqual([]);
}

test.describe('Outcome Report Generator UI & WCAG 2.1 AA', () => {
  test('completes the full four-step flow with zero axe violations on every step', async ({
    page,
  }) => {
    await page.goto('/');

    // Step 1: initial empty state
    await expect(
      page.getByRole('heading', { name: 'Assignment Target Success Report', level: 1 }),
    ).toBeVisible();
    await expect(page.getByRole('heading', { level: 2 })).toContainText('Upload');
    await expectNoWcagAAViolations(page);

    // Reject non-CSV with plain-language message (AC-1 / FR-1)
    await page.locator('input[type="file"]').setInputFiles(BAD_FILE);
    await expect(page.getByRole('alert')).toContainText('not a .csv file');

    // Upload valid synthetic CSV fixture
    await page.locator('input[type="file"]').setInputFiles(SAMPLE_CSV);
    await expect(page.getByText('gradebook.csv', { exact: true })).toBeVisible();
    await expectNoWcagAAViolations(page);

    // Advance to Step 2: Assignment picker
    await page.getByRole('button', { name: /Next: Choose assignment/i }).click();
    await expect(page.getByRole('heading', { level: 2 })).toContainText('Choose an assignment');
    await expectNoWcagAAViolations(page);

    // Filter search works and shows empty message on non-match
    const search = page.getByRole('searchbox', { name: /Search assignments/i });
    await search.fill('nonexistent-assignment-xyz');
    await expect(page.getByText(/No assignments match/i)).toBeVisible();
    await page.getByRole('button', { name: 'Clear search' }).click();

    // Select assignment -> opens Steps 3 & 4
    await page.locator('.assignment-option').first().click();
    await expect(page.getByRole('heading', { name: /3\. Set your targets/i })).toBeVisible();
    await expect(page.getByRole('heading', { name: /4\. Preview your report/i })).toBeVisible();

    // Verify defaults: anonymize ON, target success rate 70, live equivalent visible
    const anonymizeSwitch = page.getByRole('switch');
    await expect(anonymizeSwitch).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByLabel('Target success rate (%)')).toHaveValue('70');
    await expect(page.getByText(/Same as/i)).toBeVisible();

    // Toggle unit points <-> percent and check extra-credit non-blocking warning (FR-5)
    await page.getByRole('button', { name: 'Points', exact: true }).click();
    const targetInput = page.getByRole('textbox', { name: 'Target score' });
    await targetInput.fill('999');
    await expect(page.getByText(/above the points possible/i)).toBeVisible();
    // Download PDF remains enabled for extra-credit values
    await expect(page.getByRole('button', { name: 'Download PDF' })).toBeEnabled();

    // Expand optional header fields and fill Course
    await page.getByRole('button', { name: /Report heading \(optional\)/i }).click();
    await page.getByLabel('Course').fill('ENG 101');
    await expectNoWcagAAViolations(page);

    // Go back to Step 1 and confirm entries remain intact when returning
    await page.getByRole('button', { name: /Step 1 of 4/i }).click();
    await expect(page.getByText('gradebook.csv', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: /Step 3 of 4/i }).click();
    await expect(page.getByRole('textbox', { name: 'Target score' })).toHaveValue('999');

    // Trigger PDF download
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download PDF' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.pdf$/i);

    // Start over clears data and returns to Step 1
    await page.getByRole('button', { name: 'Start over' }).click();
    await expect(page.getByRole('heading', { level: 2 })).toContainText('Upload');
    await expect(page.getByText('gradebook.csv', { exact: true })).toHaveCount(0);
  });

  test('supports full keyboard-only operation', async ({ page }) => {
    await page.goto('/');

    // Upload CSV via file input then operate Steps 1 -> 4 purely with keyboard
    await page.locator('input[type="file"]').setInputFiles(SAMPLE_CSV);
    await expect(page.getByText('gradebook.csv', { exact: true })).toBeVisible();

    const nextBtn = page.getByRole('button', { name: /Next: Choose assignment/i });
    await nextBtn.focus();
    await page.keyboard.press('Enter');

    await expect(page.getByRole('heading', { level: 2 })).toContainText('Choose an assignment');

    const firstAssignment = page.locator('.assignment-option').first();
    await firstAssignment.focus();
    await page.keyboard.press('Space');

    await expect(page.getByRole('heading', { name: /3\. Set your targets/i })).toBeVisible();

    // Toggle anonymize switch with Space
    const anonymizeSwitch = page.getByRole('switch');
    await anonymizeSwitch.focus();
    await page.keyboard.press('Space');
    await expect(anonymizeSwitch).toHaveAttribute('aria-checked', 'false');

    // Switch blank policy radio with keyboard
    const blanksZero = page.getByRole('radio', { name: /Count blank scores as 0/i });
    await blanksZero.focus();
    await page.keyboard.press('Space');
    await expect(blanksZero).toBeChecked();

    // Activate Start over with Enter
    const startOver = page.getByRole('button', { name: 'Start over' });
    await startOver.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { level: 2 })).toContainText('Upload');
  });

  test('renders cleanly at 360px width with no horizontal overflow and zero axe violations', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto('/?fixture=not-met');

    const checkNoHorizontalOverflow = async () => {
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(1);
    };

    await checkNoHorizontalOverflow();
    await expectNoWcagAAViolations(page);

    await page.locator('input[type="file"]').setInputFiles(SAMPLE_CSV);
    await page.getByRole('button', { name: /Next: Choose assignment/i }).click();
    await checkNoHorizontalOverflow();
    await expectNoWcagAAViolations(page);

    await page.locator('.assignment-option').first().click();
    await expect(page.getByText('Target not met', { exact: true })).toBeVisible();
    await checkNoHorizontalOverflow();
    await expectNoWcagAAViolations(page);
  });

  test('renders named-sections fixture with Section column and zero axe violations', async ({
    page,
  }) => {
    await page.goto('/?fixture=named-sections');
    await page.locator('input[type="file"]').setInputFiles(SAMPLE_CSV);
    await page.getByRole('button', { name: /Next: Choose assignment/i }).click();
    await page.locator('.assignment-option').first().click();

    await expect(page.getByRole('columnheader', { name: 'Section' })).toBeVisible();
    await expectNoWcagAAViolations(page);
  });
});
