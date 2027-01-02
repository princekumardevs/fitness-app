import { test as isolated, expect, type Page } from './fixtures.js';

// Use the same wall-clock offset on each reload. This keeps later edits newer
// than the confirmed parent, without replacing the browser's native timers.
function setDateOffset(offset: number) {
  const real = Date;
  const now = () => real.now() + offset;
  globalThis.Date = new Proxy(real, {
    construct: (target, args) => Reflect.construct(target, args.length ? args : [now()]),
    get: (target, key) => (key === 'now' ? now : Reflect.get(target, key)),
  });
}

export const test = isolated.extend<{ calendar: (day: string) => Promise<void> }>({
  calendar: async ({ page, stack }, provide) => {
    const real = Date;
    let script: Awaited<ReturnType<Page['addInitScript']>> | undefined;
    try {
      await provide(async (day) => {
        if (!/^2027-0[1-3]-\d\d$/.test(day)) throw Error('Expected a Phase 11 fixture date');
        await script?.dispose();
        const offset = real.parse(day + 'T06:00:00Z') - real.now();
        globalThis.Date = real;
        setDateOffset(offset);
        script = await page.addInitScript(setDateOffset, offset);
        // Renew only the isolated login, as the block exceeds the JWT lifetime.
        const response = await page.request.post('/api/v1/auth/login', {
          data: { passcode: stack.passcode },
          maxRedirects: 0,
        });
        expect(response.status()).toBe(200);
      });
    } finally {
      globalThis.Date = real;
    }
  },
});

export const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

export async function selectGym(page: Page) {
  await button(page, 'More').click();
  await button(page, 'Select Gym program').click();
  await button(page, 'Confirm Gym program').click();
  await expect(page.getByText(/Training plan saved/)).toBeVisible();
  await button(page, 'Today').click();
}

export async function checkLayout(page: Page) {
  for (const width of [360, 390, 1280]) {
    await page.setViewportSize({ width, height: 840 });
    for (const colorScheme of ['dark', 'light'] as const) {
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      const errors = await page.evaluate(async () => {
        await document.fonts.ready;
        const nodes = [
          ...document.querySelectorAll(
            'main :is(button,summary,input,select,article),[aria-label="Rest timer"]',
          ),
        ];
        return [
          document.documentElement.scrollWidth - innerWidth,
          ...nodes
            .filter((el) => {
              const box = el.getBoundingClientRect();
              return (
                box.width &&
                (box.left < -1 ||
                  box.right > innerWidth + 1 ||
                  (el.tagName !== 'INPUT' && el.scrollWidth > el.clientWidth + 1))
              );
            })
            .map((el) => el.getAttribute('aria-label') ?? el.textContent?.trim().slice(0, 50)),
        ];
      });
      expect(errors, `${width}px ${colorScheme}`).toEqual([0]);
    }
  }
  await page.setViewportSize({ width: 360, height: 800 });
}
