import { expect, test } from '@playwright/test';

test('shows and updates the last successful JSON export date', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-30T12:00:00') });
  await page.addInitScript(() => {
    localStorage.setItem('mood-tracker-last-json-export', '2026-11-18T12:00:00');
  });
  await page.goto('/');

  const lastExport = page.getByRole('status');
  await expect(lastExport).toHaveText('Last JSON export: 42 days ago on Wednesday, November 18, 2026.');

  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'JSON Export' }).click();
  const download = await downloadPromise;

  expect(download.suggestedFilename()).toMatch(/\.json$/);
  await expect(lastExport).toHaveText('Last JSON export: 0 days ago on Wednesday, December 30, 2026.');
  const storedAt = await page.evaluate(() => localStorage.getItem('mood-tracker-last-json-export'));
  expect(storedAt).toMatch(/^2026-12-30T/);
  expect(Number.isNaN(Date.parse(storedAt ?? ''))).toBe(false);
});
