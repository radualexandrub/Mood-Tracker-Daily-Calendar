import { expect, test } from '@playwright/test';

const year = 2026;
const entries = {
  '2025-03-05': { mood: 'angry', themes: ['Work'], tasks: [] },
  '2025-03-12': { mood: 'angry', themes: ['Work'], tasks: [] },
  '2026-03-05': { mood: 'happy', themes: ['Work'], tasks: [] },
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
  await page.getByRole('heading', { name: /Mood Tracker & Daily Calendar/ }).click();
  await expect(page.getByRole('tooltip')).toHaveCount(0);
});

test('filters theme counts by month and shows yearly theme counts', async ({ page }) => {
  await page.getByRole('tab', { name: 'Themes by month' }).click();
  const monthPicker = page.locator('.chart').nth(0).locator('.chart-controls .picker select');
  await expect(monthPicker).toHaveValue('11');
  await monthPicker.selectOption('0');
  await expect(page.getByText('Moods by theme, January 2026')).toBeVisible();
  await page.getByRole('button', { name: 'Show mood counts for Work' }).click();
  await expect(page.getByRole('tooltip')).toContainText('Work: 1 day');
  await expect(page.getByRole('tooltip')).toContainText('Happy: 1');
  await page.getByRole('button', { name: 'Show mood counts for A theme with a longer label' }).click();
  await expect(page.getByRole('tooltip')).toContainText('A theme with a longer label: 1 day');

  await page.getByRole('tab', { name: 'Themes by year' }).click();
  await expect(page.locator('.chart').nth(0).locator('.chart-controls .picker')).toHaveCount(0);
  await page.getByRole('button', { name: 'Show mood counts for Work' }).click();
  await expect(page.getByRole('tooltip')).toContainText('Work: 3 days');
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

test('shows weather condition counts across the year', async ({ page }) => {
  const weatherEntries = {
    '2026-01-05': { mood: 'happy', themes: [], tasks: [], weather: { condition: 'sunny', temperatureC: 8, location: 'Test' } },
    '2026-01-06': { mood: null, themes: [], tasks: [], weather: { condition: 'cloudy', temperatureC: 7, location: 'Test' } },
    '2026-01-07': { mood: 'sad', themes: [], tasks: [], weather: { condition: 'rainy', temperatureC: 6, location: 'Test' } },
    '2026-01-08': { mood: 'angry', themes: [], tasks: [], weather: { condition: 'snowy', temperatureC: 0, location: 'Test' } },
    '2026-01-09': { mood: 'neutral', themes: [], tasks: [], weather: { condition: 'heat', temperatureC: 38, location: 'Test' } },
    '2026-02-01': { mood: null, themes: [], tasks: [], weather: { condition: 'sunny', temperatureC: 10, location: 'Test' } },
  };
  await page.addInitScript(saved => {
    localStorage.setItem('mood-tracker-entries', JSON.stringify(saved));
  }, weatherEntries);
  await page.reload();

  await page.getByRole('tab', { name: 'Weather overview' }).click();
  await expect(page.locator('.chart')).toContainText('Weather overview, 2026');
  await expect(page.locator('app-mood-chart svg polyline')).toHaveCount(5);
  await expect(page.locator('app-mood-chart .x-label')).toHaveText([
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
  ]);
  await page.getByRole('button', { name: 'Show weather counts for Jan' }).click();
  const tooltip = page.getByRole('tooltip');
  await expect(tooltip).toContainText('Jan: 5 days');
  await expect(tooltip).toContainText('Sunny: 1');
  await expect(tooltip).toContainText('Cloudy: 1');
  await expect(tooltip).toContainText('Rainy: 1');
  await expect(tooltip).toContainText('Snowy: 1');
  await expect(tooltip).toContainText('Heat: 1');

  await page.getByRole('button', { name: 'Show weather counts for Feb' }).click();
  await expect(page.getByRole('tooltip')).toContainText('Feb: 1 day');
  await expect(page.getByRole('tooltip')).toContainText('Sunny: 1');
});

test('shows mood counts for each weather condition across the selected year', async ({ page }) => {
  const weatherEntries = {
    '2026-01-05': { mood: 'happy', themes: [], tasks: [], weather: { condition: 'sunny', temperatureC: 8, location: 'Test' } },
    '2026-01-06': { mood: 'happy', themes: [], tasks: [], weather: { condition: 'sunny', temperatureC: 9, location: 'Test' } },
    '2026-01-07': { mood: 'sad', themes: [], tasks: [], weather: { condition: 'cloudy', temperatureC: 7, location: 'Test' } },
    '2026-01-08': { mood: 'angry', themes: [], tasks: [], weather: { condition: 'rainy', temperatureC: 6, location: 'Test' } },
    '2026-01-09': { mood: 'neutral', themes: [], tasks: [], weather: { condition: 'snowy', temperatureC: 0, location: 'Test' } },
    '2026-01-10': { mood: 'happy', themes: [], tasks: [], weather: { condition: 'heat', temperatureC: 38, location: 'Test' } },
    '2026-02-01': { mood: 'sad', themes: [], tasks: [], weather: { condition: 'rainy', temperatureC: 6, location: 'Test' } },
  };
  await page.addInitScript(saved => {
    localStorage.setItem('mood-tracker-entries', JSON.stringify(saved));
  }, weatherEntries);
  await page.reload();

  await page.getByRole('tab', { name: 'Moods by weather' }).click();
  const chart = page.locator('.chart').first();
  await expect(chart).toContainText('Moods by weather, 2026');
  await expect(chart.locator('.chart-controls .picker')).toHaveCount(0);
  await expect(chart.locator('.x-label')).toHaveText(['Sunny', 'Cloudy', 'Rainy', 'Snowy', 'Heat']);

  await page.getByRole('button', { name: 'Show mood counts for Sunny' }).click();
  await expect(page.getByRole('tooltip')).toContainText('Sunny: 2 days');
  await expect(page.getByRole('tooltip')).toContainText('Happy: 2');
  await expect(page.getByRole('tooltip')).toContainText('Sad: 0');

  await page.getByRole('button', { name: 'Show mood counts for Rainy' }).click();
  await expect(page.getByRole('tooltip')).toContainText('Angry: 1');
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
  await page.locator('.chart').nth(0).locator('.chart-controls .picker select').selectOption('0');
  await page.getByRole('button', { name: 'Show mood counts for Work' }).click();
  await expect(page.getByRole('tooltip')).toContainText('Work: 2 days');
  await expect(page.getByRole('tooltip')).toContainText('Happy: 2');
});

test('updates the chart when the calendar year changes', async ({ page }) => {
  await page.getByRole('button', { name: 'Next year' }).click();
  await expect(page.getByText('Moods by month, 2027')).toBeVisible();
  await expect(page.getByText('No moods logged for this period yet.')).toBeVisible();
});

test('compares a separately selected chart, month, and year', async ({ page }) => {
  const compare = page.getByRole('button', { name: 'Compare' });
  await compare.click();
  await expect(page.getByRole('button', { name: 'Close' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.chart')).toHaveCount(2);
  await expect(page.locator('.chart').nth(1)).toContainText('Moods by month, 2025');

  const secondChart = page.locator('.chart').nth(1);
  const controlsFollowLegend = await secondChart.evaluate(figure => {
    const legend = figure.querySelector('app-mood-chart .legend');
    const controls = figure.querySelector('.chart-controls');
    return !!legend && !!controls
      && Boolean(legend.compareDocumentPosition(controls) & Node.DOCUMENT_POSITION_FOLLOWING);
  });
  expect(controlsFollowLegend).toBe(true);

  const comparison = page.locator('.chart').nth(1).locator('.chart-controls');
  await comparison.getByLabel('Chart').selectOption('themes-month');
  await comparison.locator('.picker select').nth(2).selectOption('2');
  await expect(page.locator('.chart').nth(1)).toContainText('Moods by theme, March 2025');
  await page.locator('.chart').nth(1).getByRole('button', { name: 'Show mood counts for Work' }).click();
  await expect(page.getByRole('tooltip')).toContainText('Angry: 2');

  await comparison.locator('.picker select').nth(1).selectOption('2026');
  await expect(page.locator('.chart').nth(1)).toContainText('Moods by theme, March 2026');
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.locator('.chart')).toHaveCount(1);
  await expect(page.locator('.chart')).toContainText('Moods by month, 2026');
});

test('updates the primary chart with the calendar year and shares scales for matching charts', async ({ page }) => {
  await page.getByRole('tab', { name: 'Themes by month' }).click();
  await page.locator('.chart').nth(0).locator('.chart-controls .picker select').selectOption('2');
  await page.getByRole('button', { name: 'Compare' }).click();

  const firstMaximum = page.locator('.chart').nth(0).locator('.tick').last();
  const secondMaximum = page.locator('.chart').nth(1).locator('.tick').last();
  await expect(firstMaximum).toHaveText('2');
  await expect(secondMaximum).toHaveText('2');

  const comparison = page.locator('.chart').nth(1).locator('.chart-controls');
  await comparison.getByLabel('Chart').selectOption('weekdays');
  await expect(page.locator('.chart').nth(0).locator('.tick').last()).toHaveText('1');
  await expect(page.locator('.chart').nth(1).locator('.tick').last()).toHaveText('2');

  await page.getByRole('button', { name: 'Next year' }).click();
  await expect(page.locator('.chart').nth(0)).toContainText('Moods by theme, March 2027');
  await expect(page.locator('.chart').nth(1)).toContainText('Moods by weekday, 2025');
});

test('stacks compared charts below the wide-screen breakpoint', async ({ page }) => {
  await page.getByRole('button', { name: 'Compare' }).click();
  await page.setViewportSize({ width: 1200, height: 900 });
  const first = page.locator('.chart').nth(0);
  const second = page.locator('.chart').nth(1);
  const wideFirst = await first.boundingBox();
  const wideSecond = await second.boundingBox();
  expect(wideFirst).not.toBeNull();
  expect(wideSecond).not.toBeNull();
  expect(wideSecond!.x).toBeGreaterThan(wideFirst!.x);

  await page.setViewportSize({ width: 1000, height: 900 });
  const narrowFirst = await first.boundingBox();
  const narrowSecond = await second.boundingBox();
  expect(narrowFirst).not.toBeNull();
  expect(narrowSecond).not.toBeNull();
  expect(narrowSecond!.y).toBeGreaterThan(narrowFirst!.y);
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
