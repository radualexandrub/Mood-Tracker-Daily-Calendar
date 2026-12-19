import { expect, test } from '@playwright/test';

test('adds and displays a yellow task from the day dialog', async ({ page }) => {
  await page.goto('/');
  const firstDay = page.locator('.cal td.clickable').first();
  await firstDay.click();

  await page.getByRole('textbox', { name: 'Task 1' }).fill('Take a walk');
  await page.getByRole('button', { name: 'Yellow' }).click();
  await page.getByRole('button', { name: 'Save' }).click();

  const task = firstDay.locator('.task[data-color="yellow"]');
  await expect(task).toHaveText('Take a walk');
  await expect(task).toHaveCSS('color', 'rgb(228, 185, 12)');
});
