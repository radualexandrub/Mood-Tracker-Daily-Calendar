import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';

async function importFile(page: Page, name: string, mimeType: string, content: string): Promise<void> {
  await page.getByRole('button', { name: 'JSON/CSV Import' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('#import-file').setInputFiles({
    name,
    mimeType,
    buffer: Buffer.from(content),
  });
  await expect(dialog.getByRole('status')).toContainText('Found 1 valid day');
  await dialog.getByRole('button', { name: 'Import', exact: true }).click();
}

test('stores four tasks and exports all of them in JSON and CSV', async ({ page }) => {
  await page.goto('/');
  const firstDay = page.locator('.cal td.clickable').first();
  await firstDay.click();

  for (let i = 1; i < 4; i++) {
    await page.getByRole('button', { name: 'Add task' }).click();
  }
  for (let i = 1; i <= 4; i++) {
    await page.getByRole('textbox', { name: `Task ${i}` }).fill(`Task ${i}`);
  }
  await page.getByRole('button', { name: 'Save' }).click();

  await expect(firstDay.locator('.task')).toHaveCount(4);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('mood-tracker-entries') ?? '{}'));
  const savedTaskEntry = Object.values(saved)
    .find((entry: { tasks: { text: string }[] }) => entry.tasks.some(task => task.text === 'Task 4'));
  expect(savedTaskEntry?.tasks).toHaveLength(4);

  await page.reload();
  await expect(page.locator('.cal td.clickable').first().locator('.task')).toHaveCount(4);

  const jsonDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'JSON Export' }).click();
  const jsonPath = await (await jsonDownload).path();
  expect(jsonPath).not.toBeNull();
  const json = JSON.parse(await readFile(jsonPath!, 'utf8'));
  const exportedTaskEntry = Object.values(json.entries)
    .find((entry: { tasks: { text: string }[] }) => entry.tasks.some(task => task.text === 'Task 4'));
  expect(exportedTaskEntry?.tasks).toHaveLength(4);

  const csvDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'CSV Export' }).click();
  const csvPath = await (await csvDownload).path();
  expect(csvPath).not.toBeNull();
  const csv = await readFile(csvPath!, 'utf8');
  expect(csv.split('\r\n')[0]).toContain('task_4');
  expect(csv).toContain('"Task 4"');
});

test('imports four-task JSON and CSV while retaining support for three-column CSV', async ({ page }) => {
  await page.goto('/');

  const json = JSON.stringify({
    appId: 'mood-tracker-calendar',
    version: 1,
    entries: {
      '2026-01-01': {
        mood: null,
        themes: [],
        tasks: [1, 2, 3, 4].map(i => ({ text: `JSON task ${i}`, color: 'default' })),
      },
    },
  });
  await importFile(page, 'four-tasks.json', 'application/json', json);

  const csvHeader = 'date,mood,theme_1,theme_2,theme_3,theme_4,task_1,task_2,task_3,task_4';
  await importFile(
    page,
    'four-tasks.csv',
    'text/csv',
    `${csvHeader}\n2026-01-02,,,,,,CSV task 1,CSV task 2,CSV task 3,CSV task 4`,
  );

  const legacyCsvHeader = 'date,mood,theme_1,theme_2,theme_3,theme_4,task_1,task_2,task_3';
  await importFile(
    page,
    'three-tasks.csv',
    'text/csv',
    `${legacyCsvHeader}\n2026-01-03,,,,,,Legacy task 1,Legacy task 2,Legacy task 3`,
  );

  const entries = await page.evaluate(() => JSON.parse(localStorage.getItem('mood-tracker-entries') ?? '{}'));
  expect(entries['2026-01-01'].tasks).toHaveLength(4);
  expect(entries['2026-01-02'].tasks.map((task: { text: string }) => task.text))
    .toEqual(['CSV task 1', 'CSV task 2', 'CSV task 3', 'CSV task 4']);
  expect(entries['2026-01-03'].tasks).toHaveLength(3);
});

test('shares four tasks and continues to accept older three-task links', async ({ page }) => {
  const params = new URLSearchParams({ y: '2026', m: '1' });
  params.append('d', [
    '2026-01-04', '', '', '', '', '',
    'Shared task 1~default', 'Shared task 2~default', 'Shared task 3~default', 'Shared task 4~default',
  ].join('_'));
  params.append('d', [
    '2026-01-05', '', '', '', '', '',
    'Legacy shared task 1~default', 'Legacy shared task 2~default', 'Legacy shared task 3~default',
  ].join('_'));
  await page.goto(`/?${params}`);

  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Shared task 4');
  await expect(dialog).toContainText('Legacy shared task 3');
  await dialog.getByRole('button', { name: 'Import', exact: true }).click();

  const entries = await page.evaluate(() => JSON.parse(localStorage.getItem('mood-tracker-entries') ?? '{}'));
  expect(entries['2026-01-04'].tasks).toHaveLength(4);
  expect(entries['2026-01-05'].tasks).toHaveLength(3);
});

test('preserves 128-character tasks through editing, export, import, and URL sharing', async ({ page }) => {
  const taskText = 'A'.repeat(128);
  await page.goto('/');
  await page.locator('.cal td.today').click();
  const taskInput = page.getByRole('textbox', { name: 'Task 1' });
  await expect(taskInput).toHaveAttribute('maxlength', '128');
  await taskInput.fill(taskText);
  await page.getByRole('button', { name: 'Save' }).click();

  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('mood-tracker-entries') ?? '{}'));
  const savedDate = Object.keys(saved).find(date => saved[date].tasks[0]?.text);
  expect(saved[savedDate].tasks[0].text).toBe(taskText);

  const jsonDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'JSON Export' }).click();
  const jsonPath = await (await jsonDownload).path();
  expect(jsonPath).not.toBeNull();
  const json = JSON.parse(await readFile(jsonPath!, 'utf8'));
  expect(json.entries[savedDate].tasks[0].text).toBe(taskText);

  const csvDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'CSV Export' }).click();
  const csvPath = await (await csvDownload).path();
  expect(csvPath).not.toBeNull();
  expect(await readFile(csvPath!, 'utf8')).toContain(taskText);

  await importFile(page, 'long-task.json', 'application/json', JSON.stringify({
    appId: 'mood-tracker-calendar',
    version: 1,
    entries: {
      '2026-01-01': { mood: null, themes: [], tasks: [{ text: taskText, color: 'default' }] },
    },
  }));
  await importFile(
    page,
    'long-task.csv',
    'text/csv',
    `date,mood,theme_1,theme_2,theme_3,theme_4,task_1,task_2,task_3,task_4\n2026-01-02,,,,,,${taskText},,,`,
  );
  const imported = await page.evaluate(() => JSON.parse(localStorage.getItem('mood-tracker-entries') ?? '{}'));
  expect(imported['2026-01-01'].tasks[0].text).toBe(taskText);
  expect(imported['2026-01-02'].tasks[0].text).toBe(taskText);

  await page.getByRole('button', { name: 'Generate link' }).click();
  const shareUrl = await page.locator('.share-url').textContent();
  expect(shareUrl).toContain(encodeURIComponent(taskText));

  await page.evaluate(() => localStorage.removeItem('mood-tracker-entries'));
  await page.goto(shareUrl!);
  const sharedDialog = page.getByRole('dialog');
  await expect(sharedDialog).toContainText(taskText);
  await sharedDialog.getByRole('button', { name: 'Import', exact: true }).click();
  const shared = await page.evaluate(() => JSON.parse(localStorage.getItem('mood-tracker-entries') ?? '{}'));
  expect(shared[savedDate].tasks[0].text).toBe(taskText);
});
