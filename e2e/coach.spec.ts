import { expect, openToday, startWorkout, test } from './fixtures.js';
import { queue } from './workout.js';

test('Coach keeps reviews editable, retries an interrupted reply and fits mobile screens', async ({
  page,
}) => {
  const questions: string[] = [];
  await page.route('**/api/v1/coach/chat', (route) => {
    questions.push(route.request().postDataJSON().message);
    return route.fulfill({
      contentType: 'text/event-stream',
      body:
        questions.length === 1
          ? 'event: delta\ndata: {"text":"Interrupted"}\n\n'
          : 'event: delta\ndata: {"text":"Weekly volume: 8 hard sets."}\n\n' +
            'event: done\ndata: {"messageId":"answer","conversationId":"chat","toolCalls":[{"name":"get_volume"}]}\n\n',
    });
  });
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await openToday(page);
  await button('More').click();
  await button('AI Coach').click();
  await button('Weekly training review').click();
  const draft = page.getByLabel('Ask Coach');
  await expect(draft).toHaveValue('Weekly training review');
  expect(questions).toEqual([]);
  await button('Send').click();
  await expect(page.getByText(/Coach connection interrupted/)).toBeVisible();
  await button('Reply failed · Retry').click();
  await expect(page.getByText('Weekly volume: 8 hard sets.')).toBeVisible();
  expect(questions).toEqual(['Weekly training review', 'Weekly training review']);
  await page.getByText('Data used (1 source)').click();
  await expect(page.getByText('get_volume')).toBeVisible();
  await button('Remember:').click();
  await draft.fill('Remember: short sessions');
  for (const width of [320, 360, 390, 430]) {
    await page.setViewportSize({ width, height: 560 });
    await expect(draft).toBeInViewport({ ratio: 0.99 });
    await expect(button('Send')).toBeInViewport({ ratio: 0.99 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  }
  expect(questions).toHaveLength(2);
  expect(await queue(page)).toEqual([]);
});

test('Quick Log requires review and discards parsed rows after an edit', async ({ page }) => {
  await page.route('**/api/v1/log/parse', (route) =>
    route.fulfill({
      json: {
        sets: [
          { exerciseSlug: 'incline-db-press', load: 12.5, loadUnit: 'perHand', reps: 10, rir: 0 },
        ],
      },
    }),
  );
  await page.setViewportSize({ width: 320, height: 640 });
  await openToday(page);
  await startWorkout(page);
  await page.getByRole('button', { name: /Quick Log with AI/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Quick Log with AI' });
  const input = dialog.getByRole('textbox');
  await input.fill('Incline 12.5 kg 10 reps RIR 0');
  await dialog.getByRole('button', { name: 'Parse' }).click();
  await expect(dialog.getByText('12.5 kg per hand')).toBeVisible();
  await expect(dialog.getByText(/@0 RIR/)).toBeVisible();
  const confirm = dialog.getByRole('button', { name: /Confirm & Log/ });
  await expect(confirm).toBeVisible();
  expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
  await input.fill('Incline 10 kg 8 reps');
  await expect(confirm).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByTestId(/^set-row-/)).toHaveCount(0);
  expect(await queue(page)).toEqual([]);
});
