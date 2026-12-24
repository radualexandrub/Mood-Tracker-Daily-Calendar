import { expect, test } from '@playwright/test';

test('opens the author apps dialog from the footer link', async ({ page }) => {
  await page.goto('/');

  await expect(page.getByRole('link', { name: 'Open-Meteo.com' }))
    .toHaveAttribute('href', 'https://open-meteo.com/');

  const authorLink = page.getByRole('link', { name: 'Radu-Alexandru B.' });
  await expect(authorLink).toHaveAttribute('href', '#');
  await authorLink.click();

  const dialog = page.getByRole('dialog', { name: 'More apps by Radu-Alexandru' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('link', { name: 'radubulai.com' }))
    .toHaveAttribute('href', 'https://radubulai.com');
  await expect(dialog.getByRole('link', { name: 'Daily Mood Tracker' }))
    .toHaveAttribute('target', '_blank');
  await expect(page).not.toHaveURL(/#$/);

  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(dialog).toBeHidden();
});
