import type { SyncQueueItem } from '../apps/web/src/db/index.js';
import type { SessionDetailResponse } from '../apps/web/src/api/client.js';
import { expect, openToday, startWorkout, type Page } from './fixtures.js';

// Inspect the application's committed rows without importing Dexie into the page.
export function queue(page: Page): Promise<SyncQueueItem[]> {
  return page.evaluate(
    () =>
      new Promise<SyncQueueItem[]>((resolve, reject) => {
        const open = indexedDB.open('FitnessAppDB');
        open.onupgradeneeded = () => open.transaction?.abort();
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const read = db.transaction('syncQueue').objectStore('syncQueue').getAll();
          read.onsuccess = () => resolve(read.result);
          read.onerror = () => reject(read.error);
          db.close();
        };
      }),
  );
}

export async function offline(page: Page) {
  await page.context().setOffline(true);
  await expect(page.getByText('Offline', { exact: true })).toBeVisible();
}

export async function drained(page: Page) {
  await expect.poll(() => queue(page), { timeout: 10000 }).toEqual([]);
  await expect(page.getByText('Synced', { exact: true })).toBeVisible();
}

export async function logOffline(page: Page) {
  await openToday(page);
  return logFromToday(page);
}

export async function logFromToday(page: Page) {
  await startWorkout(page);
  await offline(page);
  await page
    .getByTestId('exercise-card-incline-db-press')
    .getByRole('button', { name: /Add Set/ })
    .click();
  const row = page.getByTestId(/^set-row-/);
  const load = row.locator('input[inputmode="decimal"]');
  const reps = row.locator('input[inputmode="numeric"]');
  await load.fill('17.5');
  await load.blur();
  await reps.fill('9');
  await reps.blur();
  await expect
    .poll(() => queue(page))
    .toMatchObject([
      { entity: 'set', status: 'pending', isNew: true, payload: { load: 17.5, reps: 9 } },
    ]);
  const [item] = await queue(page);
  return { load, reps, item: item!, sessionId: String(item!.payload.sessionId) };
}

export async function session(page: Page, id: string): Promise<SessionDetailResponse> {
  const response = await page.request.get('/api/v1/sessions/' + encodeURIComponent(id));
  expect(response.status()).toBe(200);
  return response.json();
}
