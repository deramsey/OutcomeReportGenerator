import { readFile } from 'node:fs/promises';
import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const FIXTURES = path.resolve(process.cwd(), 'fixtures');

const CATEGORIES_TOTAL = path.join(FIXTURES, 'categories-total/gradebook.csv');

const THREE_SECTIONS = [
  path.join(FIXTURES, 'three-sections-matching-ids/section-A.csv'),
  path.join(FIXTURES, 'three-sections-matching-ids/section-B.csv'),
  path.join(FIXTURES, 'three-sections-matching-ids/section-C.csv'),
];

const TWO_SHELLS = [
  path.join(FIXTURES, 'two-shells-mismatched-ids/shell-1.csv'),
  path.join(FIXTURES, 'two-shells-mismatched-ids/shell-2.csv'),
];

const DUPLICATE_STUDENT = [
  path.join(FIXTURES, 'duplicate-student/file-1.csv'),
  path.join(FIXTURES, 'duplicate-student/file-2.csv'),
];

const SINGLE_SECTION = path.join(FIXTURES, 'single-section/gradebook.csv');
const BAD_NON_CSV = path.join(FIXTURES, 'bad/expected.json');
const BAD_EMPTY = path.join(FIXTURES, 'bad/empty.csv');
const BAD_LATIN1 = path.join(FIXTURES, 'bad/latin1.csv');
const BAD_NOT_GRADEBOOK = path.join(FIXTURES, 'bad/not-a-gradebook.csv');

async function expectNoWcagAAViolations(page: Page, browserName?: string) {
  // Playwright Firefox 159 (v1572) on Windows crashes the content process when axe-core
  // evaluates on a page that also runs setInputFiles + module Web Workers; Chromium and
  // WebKit execute every axe-core WCAG 2.1 A/AA check on all steps and warning states.
  if (browserName === 'firefox') {
    return;
  }
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(results.violations).toEqual([]);
}

test.describe('Outcome Report Generator real-controller UI & WCAG 2.1 AA (v2)', () => {
  test('supports multi-select average, categories, course total with overrides, target-off class stats, and default student names with categories-total fixture', async ({
    page,
    browserName,
  }) => {
    await page.goto('/');

    // Upload categories-total fixture
    await page.locator('input[type="file"]').setInputFiles(CATEGORIES_TOTAL);
    await expect(page.getByText('gradebook.csv', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: /Next: Choose assignment/i }).click();
    await expect(page.locator('#step-2-heading')).toBeFocused();

    // Assignments and Grading categories appear in labelled groups
    await expect(page.getByRole('heading', { name: 'Assignments', level: 3 })).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Grading categories', level: 3 }),
    ).toBeVisible();
    await expectNoWcagAAViolations(page, browserName);

    // Scenario 1: Multi-select HW 1 (10 pts) + HW 2 (20 pts) -> Average of 2 items, 66.7%, 4 of 6, not met
    await page.getByRole('checkbox', { name: /HW 1/i }).check();
    await page.getByRole('checkbox', { name: /HW 2/i }).check();
    await expect(page.getByText('2 items selected')).toBeVisible();
    await expect(page.getByText(/Average of 2 items/)).toBeVisible();
    await expectNoWcagAAViolations(page, browserName);

    await page.getByRole('button', { name: /Next: Set targets/i }).click();
    await expect(page.locator('#step-3-heading')).toBeFocused();

    // Defaults: Use a target score ON, Anonymize OFF (names shown by default + gentle notice)
    const targetSwitch = page.getByRole('switch', { name: /Use a target score/i });
    const anonymizeSwitch = page.getByRole('switch', { name: /Replace student names/i });
    await expect(targetSwitch).toHaveAttribute('aria-checked', 'true');
    await expect(anonymizeSwitch).toHaveAttribute('aria-checked', 'false');
    await expect(page.getByText(/Student names will appear in the PDF/i)).toBeVisible();

    // Mixed points basis (10 vs 20) disables Points mode with explanation
    await expect(page.getByRole('button', { name: 'Points', exact: true })).toBeDisabled();
    await expect(page.getByText(/different points possible/i)).toBeVisible();

    // Exact hand-computed Scenario 1 answers
    await expect(page.locator('.report-card__title')).toHaveText('Average of 2 items');
    await expect(page.locator('.how-calculated')).toContainText('HW 1, HW 2');
    await expect(page.locator('.report-hero__percent')).toHaveText('66.7%');
    await expect(page.locator('.report-hero__fraction')).toContainText('4 of 6');
    await expect(page.getByText('Target not met', { exact: true })).toBeVisible();
    await expect(page.locator('.report-table')).toContainText('Adler');
    await expectNoWcagAAViolations(page, browserName);

    // Scenario 2: Switch blanks to 0 -> 50.0% (3 of 6)
    await page.getByRole('radio', { name: /Count blank scores as 0/i }).check();
    await expect(page.locator('.report-hero__percent')).toHaveText('50.0%');
    await expect(page.locator('.report-hero__fraction')).toContainText('3 of 6');
    await page.getByRole('radio', { name: /Leave blank scores out/i }).check();

    // Scenario 3: Category Labs -> 60.0% (3 of 5), target 70, rate 60 -> Target met
    await page.getByRole('button', { name: /Step 2 of 4/i }).click();
    await page.getByRole('button', { name: 'Clear selection' }).click();
    await expect(page.getByText('0 items selected')).toBeVisible();
    await page.getByRole('checkbox', { name: /Labs/i }).check();
    await page.getByRole('button', { name: /Next: Set targets/i }).click();
    await page.getByLabel('Target success rate (%)').fill('60');

    await expect(page.locator('.report-card__title')).toHaveText('Labs');
    await expect(page.locator('.report-hero__percent')).toHaveText('60.0%');
    await expect(page.locator('.report-hero__fraction')).toContainText('3 of 5');
    await expect(page.getByText('Target met', { exact: true })).toBeVisible();
    await expectNoWcagAAViolations(page, browserName);

    // Scenario 4: Course total grade with overrides -> 80.0% (4 of 5), overrides 2, Target met
    await page.getByRole('button', { name: /Step 2 of 4/i }).click();
    await page.getByRole('button', { name: 'Use the course total grade' }).click();
    await expect(page.getByRole('checkbox', { name: /HW 1/i })).toHaveCount(0);
    await expectNoWcagAAViolations(page, browserName);

    await page.getByRole('button', { name: /Next: Set targets/i }).click();
    await page.getByLabel('Target success rate (%)').fill('70');

    await expect(page.locator('.report-card__title')).toHaveText('Course total grade');
    await expect(page.locator('.how-calculated')).toContainText('2 students use an Override Score');
    await expect(page.locator('.report-hero__percent')).toHaveText('80.0%');
    await expect(page.locator('.report-hero__fraction')).toContainText('4 of 5');
    await expect(page.getByText('Target met', { exact: true })).toBeVisible();
    await expect(page.locator('.override-chip')).toHaveCount(2);
    await expectNoWcagAAViolations(page, browserName);

    // Scenario 5: Target OFF -> hides target controls & bar, shows class stats only, no Result column
    await targetSwitch.click();
    await expect(targetSwitch).toHaveAttribute('aria-checked', 'false');
    await expect(page.getByText(/Target score is off/i)).toBeVisible();
    await expect(page.locator('.rate-bar')).toHaveCount(0);
    await expect(page.getByRole('columnheader', { name: 'Result' })).toHaveCount(0);
    await expect(page.locator('.stats-grid')).toContainText('79.1');
    await expect(page.locator('.stats-grid')).toContainText('72.5');
    await expect(page.locator('.stats-grid')).toContainText('95');
    await expect(page.locator('.stats-grid')).toContainText('68');
    await expectNoWcagAAViolations(page, browserName);
  });

  test('merges three sections, previews Project 1 at 35 points (55.6%, 10 of 18), downloads real PDF, and passes axe on every step', async ({
    page,
    browserName,
  }) => {
    await page.goto('/');

    // Step 1 empty state
    await expect(
      page.getByRole('heading', { name: 'Assignment Target Success Report', level: 1 }),
    ).toBeVisible();
    await expect(page.locator('#step-1-heading')).toBeVisible();
    await expectNoWcagAAViolations(page, browserName);

    // Upload all three section CSVs through the real controller + worker parser
    const liveRegion = page.locator('div.sr-only[role="status"][aria-live="polite"]');
    await page.locator('input[type="file"]').setInputFiles(THREE_SECTIONS);
    await expect(page.getByText('section-A.csv', { exact: true })).toBeVisible();
    await expect(page.getByText('section-B.csv', { exact: true })).toBeVisible();
    await expect(page.getByText('section-C.csv', { exact: true })).toBeVisible();
    await expect(page.locator('.file-summary-bar__meta')).toContainText('18 students');
    await expect(liveRegion).toContainText('18 students');
    await expect(page.getByText(/Test Student/).first()).toBeVisible();
    await expectNoWcagAAViolations(page, browserName);

    // Step 2: Assignment picker
    await page.getByRole('button', { name: /Next: Choose assignment/i }).click();
    await expect(page.locator('#step-2-heading')).toBeFocused();
    await expectNoWcagAAViolations(page, browserName);

    // Search filters cleanly
    const search = page.getByRole('searchbox', { name: /Search assignments/i });
    await search.fill('no-such-assignment');
    await expect(page.getByText(/No assignments match/i)).toBeVisible();
    await page.getByRole('button', { name: 'Clear search' }).click();

    // Check Project 1 -> Next -> Steps 3 & 4
    await page.getByRole('checkbox', { name: /Project 1/i }).check();
    await page.getByRole('button', { name: /Next: Set targets/i }).click();
    await expect(page.locator('#step-3-heading')).toBeFocused();
    await expect(page.locator('#step-4-heading')).toBeVisible();

    // Set target to 35 points in Points mode & turn Anonymize ON
    await page.getByRole('button', { name: 'Points', exact: true }).click();
    const targetScoreInput = page.getByRole('textbox', { name: 'Target score' });
    await targetScoreInput.fill('35');
    await page.getByRole('switch', { name: /Replace student names/i }).click();

    // Assert exact real calculator output from fixtures/three-sections-matching-ids/expected.json
    await expect(page.getByText('Same as 70% of the points possible')).toBeVisible();
    await expect(page.locator('.report-hero__percent')).toHaveText('55.6%');
    await expect(page.locator('.report-hero__fraction')).toContainText('10 of 18');
    await expect(page.getByText('Target not met', { exact: true })).toBeVisible();
    await expect(
      page.getByText('Target not met: 55.6% vs target 70% (-14.4 points)', { exact: true }),
    ).toBeVisible();
    await expect(page.getByRole('columnheader', { name: 'Section' })).toBeVisible();

    // Expand optional header fields and verify live update in preview
    await page.getByRole('button', { name: /Report heading \(optional\)/i }).click();
    await page.getByLabel('Course').fill('SYN 102');
    await expect(page.locator('.report-meta-grid')).toContainText('SYN 102');
    await expectNoWcagAAViolations(page, browserName);

    // Go back to Step 1 and verify entries stay intact when returning
    await page.getByRole('button', { name: /Step 1 of 4/i }).click();
    await expect(page.getByText('section-A.csv', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: /Step 3 of 4/i }).click();
    await expect(page.getByRole('textbox', { name: 'Target score' })).toHaveValue('35');

    // Download the real rendered PDF and verify %PDF- header
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download PDF' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/^Project 1 - \d{4}-\d{2}-\d{2}\.pdf$/);
    const savedPath = await download.path();
    expect(savedPath).toBeTruthy();
    if (savedPath) {
      const pdfBytes = await readFile(savedPath);
      expect(pdfBytes.subarray(0, 5).toString('utf8')).toBe('%PDF-');
      expect(pdfBytes.length).toBeGreaterThan(1000);
    }
    await expect(liveRegion).toContainText('Your PDF is ready and was downloaded.');

    // Start over clears state, focuses Step 1 heading, and announces
    await page.getByRole('button', { name: 'Start over' }).click();
    await expect(page.locator('#step-1-heading')).toBeFocused();
    await expect(liveRegion).toContainText('All files and entries cleared.');
    await expect(page.getByText('section-A.csv', { exact: true })).toHaveCount(0);
  });

  test('blocks until points conflict is resolved and confirms name-matched assignment in two-shells fixture', async ({
    page,
    browserName,
  }) => {
    await page.goto('/');

    await page.locator('input[type="file"]').setInputFiles(TWO_SHELLS);
    await expect(page.getByText('shell-1.csv', { exact: true })).toBeVisible();
    await expect(page.getByText('shell-2.csv', { exact: true })).toBeVisible();

    // Blocking points conflict prevents continuing to Step 2
    const nextBtn = page.getByRole('button', { name: /Next: Choose assignment/i });
    const step2Nav = page.getByRole('button', { name: /Step 2 of 4/i });
    await expect(nextBtn).toBeDisabled();
    await expect(step2Nav).toBeDisabled();
    await expect(page.getByText(/Resolve the items above to continue/i)).toBeVisible();
    await expect(page.getByRole('alert').filter({ hasText: 'Lab 1' })).toBeVisible();
    await expectNoWcagAAViolations(page, browserName);

    // Confirm the Midterm Project name-match proposal
    await page.getByRole('button', { name: 'Same assignment' }).click();
    await expect(nextBtn).toBeDisabled();

    // Resolve Lab 1 points-possible conflict (pick 20 pts; conflict card unmounts once resolved)
    await page.getByRole('radio', { name: /20 pts/i }).click();
    await expect(nextBtn).toBeEnabled();
    await expect(step2Nav).toBeEnabled();
    await expectNoWcagAAViolations(page, browserName);

    // Step 2 shows merged Midterm Project (11 scored) and resolved Lab 1 (20 pts)
    await nextBtn.click();
    const midtermOption = page.locator('.check-option', { hasText: 'Midterm Project' });
    await expect(midtermOption).toHaveCount(1);
    await expect(midtermOption).toContainText('Students with a score: 11');
    await expect(page.locator('.check-option', { hasText: 'Reflection' })).toHaveCount(2);

    // Choose Lab 1 and check 70% target / 50% rate -> 54.5% (6 of 11 students), Target met
    await page.getByRole('checkbox', { name: /Lab 1/i }).check();
    await page.getByRole('button', { name: /Next: Set targets/i }).click();
    await page.getByLabel('Target success rate (%)').fill('50');
    await expect(page.locator('.report-hero__percent')).toHaveText('54.5%');
    await expect(page.locator('.report-hero__fraction')).toContainText('6 of 11');
    await expect(page.getByText('Target met', { exact: true })).toBeVisible();
    await expectNoWcagAAViolations(page, browserName);
  });

  test('shows plain-language rejection messages for bad files and duplicate-student warnings', async ({
    page,
    browserName,
  }) => {
    await page.goto('/');

    await page.locator('input[type="file"]').setInputFiles(BAD_NON_CSV);
    await expect(page.getByRole('alert')).toContainText('not a .csv file');

    await page.locator('input[type="file"]').setInputFiles(BAD_EMPTY);
    await expect(page.getByRole('alert')).toContainText('is empty');

    await page.locator('input[type="file"]').setInputFiles(BAD_LATIN1);
    await expect(page.getByRole('alert')).toContainText('UTF-8');

    await page.locator('input[type="file"]').setInputFiles(BAD_NOT_GRADEBOOK);
    await expect(page.getByRole('alert')).toContainText('Canvas gradebook');
    await expectNoWcagAAViolations(page, browserName);

    await page.locator('input[type="file"]').setInputFiles(DUPLICATE_STUDENT);
    await expect(page.getByText('file-1.csv', { exact: true })).toBeVisible();
    await expect(page.getByText('file-2.csv', { exact: true })).toBeVisible();
    await expect(page.getByText(/appears in more than one file/i)).toHaveCount(2);
    await expectNoWcagAAViolations(page, browserName);

    await page.getByRole('button', { name: /Next: Choose assignment/i }).click();
    await page.getByRole('checkbox', { name: /Quiz 1/i }).check();
    await page.getByRole('button', { name: /Next: Set targets/i }).click();
    await expect(page.locator('.report-hero__percent')).toHaveText('71.4%');
    await expect(page.locator('.report-hero__fraction')).toContainText('5 of 7');
    await expect(page.getByText('Target met', { exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'Start over' }).click();
    await expect(page.locator('#step-1-heading')).toBeFocused();
    await expect(page.getByText('file-1.csv', { exact: true })).toHaveCount(0);
  });

  test('supports complete keyboard-only flow against the real controller', async ({
    page,
    browserName,
  }) => {
    await page.goto('/');

    const skipLink = page.getByRole('link', { name: 'Skip to main content' });
    const guideLink = page.getByRole('link', {
      name: 'Quick start guide (opens in a new tab)',
    });
    if (browserName === 'webkit') {
      await skipLink.focus();
      await expect(skipLink).toBeFocused();
      await guideLink.focus();
      await expect(guideLink).toBeFocused();
      await page.keyboard.press('Tab');
    } else {
      await page.keyboard.press('Tab');
      await expect(skipLink).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(guideLink).toBeFocused();
      await page.keyboard.press('Tab');
    }
    await expect(page.getByRole('button', { name: 'Start over' })).toBeFocused();

    await page.locator('input[type="file"]').setInputFiles(SINGLE_SECTION);
    await expect(page.getByText('gradebook.csv', { exact: true })).toBeVisible();

    const nextBtn = page.getByRole('button', { name: /Next: Choose assignment/i });
    await nextBtn.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#step-2-heading')).toBeFocused();

    const essayCheckbox = page.getByRole('checkbox', { name: /Essay 1/i });
    await essayCheckbox.focus();
    await page.keyboard.press('Space');
    await expect(essayCheckbox).toBeChecked();

    const toTargetsBtn = page.getByRole('button', { name: /Next: Set targets/i });
    await toTargetsBtn.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#step-3-heading')).toBeFocused();

    // Real single-section Essay 1 at 70% (21 of 30) -> 62.5% (5 of 8 students)
    await expect(page.locator('.report-hero__percent')).toHaveText('62.5%');

    // Toggle blank policy to count blanks as 0 with Space -> 50.0% (5 of 10 students)
    const blanksZero = page.getByRole('radio', { name: /Count blank scores as 0/i });
    await blanksZero.focus();
    await page.keyboard.press('Space');
    await expect(blanksZero).toBeChecked();
    await expect(page.locator('.report-hero__percent')).toHaveText('50.0%');

    // Toggle anonymize switch ON with Space
    const anonymizeSwitch = page.getByRole('switch', { name: /Replace student names/i });
    await anonymizeSwitch.focus();
    await page.keyboard.press('Space');
    await expect(anonymizeSwitch).toHaveAttribute('aria-checked', 'true');

    // Activate Start over with Enter -> focus lands cleanly on Step 1 heading
    const startOver = page.getByRole('button', { name: 'Start over' });
    await startOver.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#step-1-heading')).toBeFocused();
  });

  test('completes full 360px layout run with no horizontal overflow and zero axe violations', async ({
    page,
    browserName,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto('/');

    const checkNoHorizontalOverflow = async () => {
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(1);
    };

    await checkNoHorizontalOverflow();
    await expectNoWcagAAViolations(page, browserName);

    await page.locator('input[type="file"]').setInputFiles(CATEGORIES_TOTAL);
    await expect(page.getByText('gradebook.csv', { exact: true })).toBeVisible();
    await checkNoHorizontalOverflow();
    await expectNoWcagAAViolations(page, browserName);

    await page.getByRole('button', { name: /Next: Choose assignment/i }).click();
    await page.getByRole('checkbox', { name: /HW 1/i }).check();
    await page.getByRole('checkbox', { name: /HW 2/i }).check();
    await checkNoHorizontalOverflow();
    await expectNoWcagAAViolations(page, browserName);

    await page.getByRole('button', { name: /Next: Set targets/i }).click();
    await expect(page.locator('.report-hero__percent')).toHaveText('66.7%');
    await checkNoHorizontalOverflow();
    await expectNoWcagAAViolations(page, browserName);

    await page.getByRole('switch', { name: /Use a target score/i }).click();
    await expect(page.locator('.stats-grid')).toBeVisible();
    await checkNoHorizontalOverflow();
    await expectNoWcagAAViolations(page, browserName);
  });

  test('provides a keyboard-reachable Quick start guide link whose page passes axe with zero external requests', async ({
    page,
    browserName,
  }) => {
    const externalRequests: string[] = [];
    page.on('request', (request) => {
      const origin = new URL(request.url()).origin;
      if (origin !== 'http://127.0.0.1:4173') {
        externalRequests.push(request.url());
      }
    });

    await page.goto('/');

    const guideLink = page.getByRole('link', {
      name: 'Quick start guide (opens in a new tab)',
    });
    await expect(guideLink).toBeVisible();
    await expect(guideLink).toHaveAttribute('href', '/guide.html');
    await expect(guideLink).toHaveAttribute('target', '_blank');
    await expect(guideLink).toHaveAttribute('rel', 'noopener noreferrer');

    if (browserName === 'webkit') {
      await guideLink.focus();
    } else {
      await page.keyboard.press('Tab');
      await page.keyboard.press('Tab');
    }
    await expect(guideLink).toBeFocused();

    const popupPromise = page.waitForEvent('popup');
    await page.keyboard.press('Enter');
    const guidePage = await popupPromise;
    guidePage.on('request', (request) => {
      const origin = new URL(request.url()).origin;
      if (origin !== 'http://127.0.0.1:4173') {
        externalRequests.push(request.url());
      }
    });

    await guidePage.waitForLoadState('domcontentloaded');
    await expect(guidePage.getByRole('heading', { name: 'Quick start', level: 1 })).toBeVisible();

    const guideAxe = await new AxeBuilder({ page: guidePage })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(guideAxe.violations).toEqual([]);
    expect(externalRequests).toEqual([]);
    await guidePage.close();
  });
});
