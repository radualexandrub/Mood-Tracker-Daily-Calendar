import { expect, test } from '@playwright/test';

test('searches tasks and themes, filters results, and jumps to a matching day', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => {
    localStorage.setItem('mood-tracker-entries', JSON.stringify({
      '2024-02-29': {
        mood: 'happy',
        themes: ['Social'],
        tasks: [{ text: 'Sărbătoare în familie', color: 'green' }],
      },
      '2025-03-10': {
        mood: 'neutral',
        themes: ['Sărbătoare'],
        tasks: [{ text: 'Trip', color: 'default' }],
      },
      '2024-06-01': {
        mood: 'sad',
        themes: ['Bake'],
        tasks: [{ text: 'Bread', color: 'default' }],
      },
    }));
  });
  await page.reload();

  await page.keyboard.press('Control+k');
  const dialog = page.getByRole('dialog');
  const search = dialog.getByRole('searchbox', { name: 'Search tasks and themes' });
  await expect(search).toBeFocused();
  await search.fill('sarbatoare');
  await expect(dialog.locator('.result')).toHaveCount(2);
  await expect(dialog.locator('mark').first()).toContainText('Sărbătoare');

  await search.fill('');
  await dialog.locator('summary').click();
  await dialog.getByRole('button', { name: 'Bake' }).click();
  await expect(dialog.locator('.result')).toHaveCount(1);
  await dialog.getByRole('button', { name: 'Sad' }).click();
  await expect(dialog.locator('.result')).toHaveCount(1);

  await dialog.getByRole('button', { name: 'Reset' }).click();
  await search.fill('sarbatoare');
  await dialog.locator('.result').filter({ hasText: '29 Feb 2024' }).click();
  await expect(page.getByRole('heading', { name: 'Calendar 2024', exact: true })).toBeVisible();
  await expect(page.locator('#day-2024-02-29')).toHaveClass(/found/);

  await page.getByRole('button', { name: 'Search' }).click();
  const reopened = page.getByRole('dialog');
  await expect(reopened.getByRole('searchbox', { name: 'Search tasks and themes' })).toHaveValue('sarbatoare');
});

test('pages search results in groups of 50', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => {
    const entries = Object.fromEntries(Array.from({ length: 55 }, (_, index) => {
      const iso = new Date(Date.UTC(2024, 0, index + 1)).toISOString().slice(0, 10);
      return [iso, {
        mood: null,
        themes: [],
        tasks: [{ text: 'Read a book', color: 'default' }],
      }];
    }));
    localStorage.setItem('mood-tracker-entries', JSON.stringify(entries));
  });
  await page.reload();

  await page.getByRole('button', { name: 'Search' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('searchbox', { name: 'Search tasks and themes' }).fill('read');
  await expect(dialog.locator('.result')).toHaveCount(50);
  await dialog.getByRole('button', { name: 'Show more' }).click();
  await expect(dialog.locator('.result')).toHaveCount(55);
});
