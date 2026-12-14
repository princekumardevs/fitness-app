import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, cleanup } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { shiftDateIST } from '@fitness-app/shared';
import { db } from '../db/index.ts';
import { apiClient } from '../api/client.ts';
import { NutritionPreview } from '../components/NutritionPreview.tsx';

vi.mock('../api/client.ts', () => ({ apiClient: { getDailyLogs: vi.fn() } }));
const read = vi.mocked(apiClient.getDailyLogs);

function history(weights = [60, 60, 60]) {
  return weights.flatMap((weightKg, i) =>
    Array.from({ length: 7 }, (_, j) => ({
      date: shiftDateIST('2026-12-21', i * 7 + j),
      weightKg,
      calories: 2500,
    })),
  );
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2027-01-11T05:00:00Z'));
  read.mockResolvedValue(history());
});
afterEach(async () => {
  cleanup();
  vi.useRealTimers();
  read.mockReset();
  await db.syncQueue.clear();
});

function edit(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}
function open(client = new QueryClient()) {
  render(
    <QueryClientProvider client={client}>
      <NutritionPreview />
    </QueryClientProvider>,
  );
  expect(read).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Lean bulk preview'));
  edit('Current kcal/day', '2500');
  edit('Minimum kcal', '1900');
  edit('Maximum kcal', '3000');
}
function calculate() {
  fireEvent.click(screen.getByRole('button', { name: 'Calculate preview' }));
}
async function confirm() {
  await screen.findByText('Weekly coverage · IST');
  for (const box of screen.getAllByRole('checkbox', { hidden: true })) fireEvent.click(box);
}

describe('temporary Daily preview', () => {
  it('uses only explicit confirmations and resets on close', async () => {
    const days = history().filter((_, i) => i % 7 < 5);
    const partial = { date: '2027-01-02', calories: 200, caloriesComplete: false };
    read.mockResolvedValue([
      ...days,
      { date: '2026-12-26' },
      { date: '2026-12-27', calories: 0 },
      partial,
    ]);
    open();
    edit('Protein g/kg', '1.8');
    calculate();
    expect(await screen.findByText(/Insufficient data. Confirm/)).toBeTruthy();
    expect(read).toHaveBeenCalledWith('2026-12-21', '2027-01-10');
    expect(screen.getAllByText(/0\/7 confirmed days/)).toHaveLength(3);
    expect(screen.getByText(/Confirmations are not saved/)).toBeTruthy();
    expect(screen.getAllByRole('checkbox', { hidden: true })).toHaveLength(15);
    await confirm();
    expect(screen.getByText('+100 kcal/day')).toBeTruthy();
    expect(screen.getByText('60.00 kg')).toBeTruthy();
    expect(screen.getByText('≈ 2500 kcal')).toBeTruthy();
    expect(screen.getByText('2600 kcal')).toBeTruthy();
    expect(screen.getByText(/Protein 108 g · Fat 48 g/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Accept|Dismiss/ })).toBeNull();
    fireEvent.click(screen.getByText('Lean bulk preview'));
    fireEvent.click(screen.getByText('Lean bulk preview'));
    expect((screen.getByLabelText('Current kcal/day') as HTMLInputElement).value).toBe('');
    edit('Current kcal/day', '2500');
    edit('Minimum kcal', '2000');
    edit('Maximum kcal', '3000');
    calculate();
    expect(await screen.findByText(/Insufficient data. Confirm/)).toBeTruthy();
    expect(await db.syncQueue.count()).toBe(0);
  });
  it('requires new confirmation when a daily record changes after sync', async () => {
    const client = new QueryClient();
    open(client);
    calculate();
    await confirm();
    expect(screen.getByText('+100 kcal/day')).toBeTruthy();
    const changed = history();
    changed[0]!.calories = 2400;
    read.mockResolvedValue(changed);
    await client.invalidateQueries({ queryKey: ['insights'] });
    expect(await screen.findByText(/Insufficient data. Confirm/)).toBeTruthy();
    expect(screen.getAllByText(/0\/7 confirmed days/)).toHaveLength(3);
  });
  it('checks limits and cooldown before reading history', () => {
    open();
    edit('Minimum kcal', '2700');
    calculate();
    expect(screen.getByRole('alert')).toBeTruthy();
    edit('Minimum kcal', '1900');
    edit('Last adjustment in IST (optional)', '2026-12-28');
    calculate();
    expect(screen.getByText(/Cooldown/)).toBeTruthy();
    expect(read).not.toHaveBeenCalled();
  });
  it('uses the configured gain band', async () => {
    open();
    edit('Minimum %', '0');
    calculate();
    await confirm();
    expect(screen.getByText('Maintain target')).toBeTruthy();
  });
  it('distinguishes conflicting trends from insufficient data', async () => {
    read.mockResolvedValue(history([60, 59.8, 60.2]));
    open();
    calculate();
    await confirm();
    expect(screen.getByText(/Conflicting trends/)).toBeTruthy();
    expect(screen.getByText('No recommendation')).toBeTruthy();
  });
  it('shows flagged measurements and their reference', async () => {
    read.mockResolvedValue(history([60, 60, 63]));
    open();
    calculate();
    expect(await screen.findByText(/Review flagged weights/)).toBeTruthy();
    expect(screen.getByText(/2027-01-10 · 63 kg vs 60.00 kg/)).toBeTruthy();
  });
  it.each(['pending', 'failed'] as const)(
    'holds while a historical daily edit is %s',
    async (status) => {
      await db.syncQueue.add({
        opId: 'fake',
        entity: 'daily',
        clientId: 'daily-2027-01-01',
        action: 'upsert',
        status,
        updatedAt: '2027-01-01T00:00Z',
        createdAt: 1,
        payload: {},
      });
      open();
      calculate();
      expect(await screen.findByText(/Resolve pending/)).toBeTruthy();
      expect(read).not.toHaveBeenCalled();
      expect(await db.syncQueue.count()).toBe(1);
    },
  );
});
