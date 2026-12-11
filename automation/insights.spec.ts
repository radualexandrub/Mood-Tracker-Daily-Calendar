import { expect, test } from '@playwright/test';

const year = 2026;
const entries = {
  '2026-01-05': { mood: 'happy', themes: ['Work', 'A theme with a longer label'], tasks: [] },
  '2026-02-11': { mood: 'sad', themes: ['Work'], tasks: [] },
  '2026-06-18': { mood: 'angry', themes: ['Outside'], tasks: [] },
  '2026-12-25': { mood: 'neutral', themes: ['Family'], tasks: [] },
};

test.beforeEach(async ({ page }) => {
  await page.addInitScript(({ selectedYear, savedEntries }) => {
    localStorage.setItem('mood-tracker-selected-year', String(selectedYear));
    localStorage.setItem('mood-tracker-entries', JSON.stringify(savedEntries));
  }, { selectedYear: year, savedEntries: entries });
  await page.goto('/');
});

test('shows the four mood trends across all twelve months', async ({ page }) => {
  await expect(page.getByRole('tab', { name: 'Year overview' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('app-mood-chart svg polyline')).toHaveCount(4);
  await expect(page.locator('app-mood-chart .x-label')).toHaveText([
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
  ]);
  await expect(page.locator('app-mood-chart svg title').filter({ hasText: 'Jan: 1 day' }))
    .toContainText('Happy: 1');
  await page.getByRole('button', { name: 'Show mood counts for Jan' }).click();
  await expect(page.getByRole('tooltip')).toContainText('Jan: 1 day');
  await expect(page.getByRole('tooltip')).toContainText('Happy: 1');
});

test('filters theme counts by month and shows yearly theme counts', async ({ page }) => {
  await page.getByRole('tab', { name: 'Themes by month' }).click();
  const monthPicker = page.locator('.month-pick select');
  await expect(monthPicker).toHaveValue('11');
  await monthPicker.selectOption('0');
  await expect(page.getByText('Moods by theme, January 2026')).toBeVisible();
  await page.getByRole('button', { name: 'Show mood counts for Work' }).click();
  await expect(page.getByRole('tooltip')).toContainText('Work: 1 day');
  await expect(page.getByRole('tooltip')).toContainText('Happy: 1');
  await page.getByRole('button', { name: 'Show mood counts for A theme with a longer label' }).click();
  await expect(page.getByRole('tooltip')).toContainText('A theme with a longer label: 1 day');

  await page.getByRole('tab', { name: 'Themes by year' }).click();
  await expect(page.locator('.month-pick')).toHaveCount(0);
  await page.getByRole('button', { name: 'Show mood counts for Work' }).click();
  await expect(page.getByRole('tooltip')).toContainText('Work: 2 days');
});

test('orders weekday counts from Monday to Sunday', async ({ page }) => {
  await page.getByRole('tab', { name: 'Weekdays' }).click();
  await expect(page.locator('app-mood-chart .x-label')).toHaveText([
    'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun',
  ]);
  await page.getByRole('button', { name: 'Show mood counts for Wed' }).click();
  await expect(page.getByRole('tooltip')).toContainText('Wed: 1 day');
  await expect(page.getByRole('tooltip')).toContainText('Sad: 1');
});

test('adding a mood from the calendar updates the insights', async ({ page }) => {
  const sixthDay = page.locator('.cal td.clickable')
    .filter({ has: page.locator('.day .n', { hasText: /^6$/ }) })
    .first();
  await sixthDay.click();
  await page.getByRole('button', { name: 'Happy' }).click();
  await page.getByRole('button', { name: 'Work' }).click();
  await page.getByRole('button', { name: 'Save' }).click();

  await page.getByRole('tab', { name: 'Year overview' }).click();
  await page.getByRole('button', { name: 'Show mood counts for Jan' }).click();
  await expect(page.getByRole('tooltip')).toContainText('Jan: 2 days');
  await expect(page.getByRole('tooltip')).toContainText('Happy: 2');

  await page.getByRole('tab', { name: 'Themes by month' }).click();
  await page.locator('.month-pick select').selectOption('0');
  await page.getByRole('button', { name: 'Show mood counts for Work' }).click();
  await expect(page.getByRole('tooltip')).toContainText('Work: 2 days');
  await expect(page.getByRole('tooltip')).toContainText('Happy: 2');
});

test('updates the chart when the calendar year changes', async ({ page }) => {
  await page.getByRole('button', { name: 'Next year' }).click();
  await expect(page.getByText('Moods by month, 2027')).toBeVisible();
  await expect(page.getByText('No moods logged for this period yet.')).toBeVisible();
});

test.describe('mobile chart tooltips', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  test('opens and closes chart details with a tap', async ({ page }) => {
    await page.getByRole('tab', { name: 'Weekdays' }).tap();
    const weekday = page.getByRole('button', { name: 'Show mood counts for Wed' });
    await weekday.tap();
    await expect(page.getByRole('tooltip')).toContainText('Wed: 1 day');
    await expect(page.getByRole('tooltip')).toContainText('Sad: 1');
    await weekday.tap();
    await expect(page.getByRole('tooltip')).toHaveCount(0);
  });
});
