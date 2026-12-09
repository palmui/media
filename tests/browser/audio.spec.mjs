import { test, expect } from './coverage-fixture.mjs';

test.beforeEach(async ({ page }) => {
  await page.goto('/tests/browser/audio.html');
  await expect(page.locator('body')).toHaveAttribute('data-ready', 'true');
});
test.afterEach(async ({ page }) => {
  await page.evaluate(() => window.api?.destroy());
});

test('Palm Audio view teardown preserves shared playback and caller-owned theme state', async ({ page }) => {
  const first = page.locator('#first'), second = page.locator('#second');
  const a = first.locator('.audio-player'), b = second.locator('.audio-player');
  const read = () => page.evaluate(() => {
    const { status, currentTime, duration, currentTrack } = window.api.player.state;
    return { status, currentTime, duration, id: currentTrack?.id };
  });
  await expect(a).toContainText('Fixture recording');
  await expect(b).toContainText('Fixture recording');
  await expect(a).toHaveClass(/audio-player--playlist/);
  await expect(b).toHaveClass(/audio-player--compact/);
  await expect(first).toHaveClass(/palm-ui-audio-player/);
  await expect(second).toHaveClass(/palm-ui-audio-player/);
  await expect.poll(async () => (await read()).duration).toBe(12);
  await a.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(b.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await expect.poll(async () => (await read()).currentTime).toBeGreaterThan(0.1);
  const position = (await read()).currentTime;
  const retained = await b.elementHandle();
  const oldPause = await a.getByRole('button', { name: 'Pause', exact: true }).elementHandle();
  try {
  await page.evaluate(() => { window.api.destroyFirst(); window.api.destroyFirst(); });
  await expect(a).toHaveCount(0);
  expect(await oldPause.evaluate(node => node.isConnected)).toBe(false);
  expect(await b.evaluate((node, initial) => node === initial, retained)).toBe(true);
  await oldPause.evaluate(button => button.click());
  expect(await read()).toMatchObject({ status: 'playing', id: 'one' });
  await expect(first).not.toHaveClass(/palm-ui-audio-player/);
  await expect(first.locator('#keep')).toHaveText('Caller content');
  await expect(b.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await expect.poll(async () => (await read()).currentTime).toBeGreaterThan(position + 0.1);
  expect(await read()).toMatchObject({ status: 'playing', id: 'one' });
  await b.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect.poll(async () => (await read()).status).toBe('paused');
  const paused = (await read()).currentTime;
  await page.evaluate(() => window.api.destroySecond());
  await expect(b).toHaveCount(0);
  await expect(second).toHaveClass(/palm-ui-audio-player/);
  await page.evaluate(() => window.api.remountFirst());
  await expect(a).toHaveClass(/audio-player--standard/);
  await expect(a.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  expect(await read()).toMatchObject({ status: 'paused', currentTime: paused, id: 'one' });
  await expect.poll(() => a.getByRole('slider', { name: 'Seek', exact: true }).evaluate((input, expected) => Math.abs(input.valueAsNumber - expected), paused)).toBeLessThan(0.1);
  const duplicate = await page.evaluate(() => {
    try { window.api.duplicate(); } catch (error) { return error.message; }
    return null;
  });
  expect(duplicate).toBe('Audio view is already mounted');
  await expect(a).toHaveCount(1);
  // A remounted view must not have inherited a stale listener or destroyed
  // the caller-owned transport. Its user controls must still work.
  await a.getByRole('button', { name: 'Play', exact: true }).click();
  await expect.poll(async () => (await read()).status).toBe('playing');
  await expect.poll(async () => (await read()).currentTime).toBeGreaterThan(paused + 0.1);
  await a.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect.poll(async () => (await read()).status).toBe('paused');
  } finally { await retained.dispose(); await oldPause.dispose(); }
});
