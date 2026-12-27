import { test, expect } from '@playwright/test';

test('intro hands off to the idle game', async ({page}, info) => {
  test.setTimeout(50000);
  const mobile = info.project.name.includes('mobile');
  await page.goto('/');
  const skip = page.getByRole('button', { name: 'Skip intro' });
  await expect(skip).toBeVisible();
  await expect(page.locator('#hud-overlay')).toBeHidden();
  await page.keyboard.press('w');
  await page.waitForTimeout(3700);
  await page.screenshot({path: info.outputPath('crease.jpg'), scale:'css'});
  const line = page.locator('.fold-line');
  for (let step = 1; step <= 8; step++) {
    await expect(line).toBeVisible();
    await expect(line).toHaveAccessibleName(new RegExp('^'+step+' / 8'));
    if (mobile) await line.tap();
    else await line.click();
    await expect(line).toBeHidden();
  }
  await expect(skip).toHaveCount(0, { timeout: 38000 });
  await expect(page.locator('#hud-overlay')).toBeVisible();
  await page.waitForFunction(() => (window.__THREE_GAME_DIAGNOSTICS__?.frame ?? 0) > 1);
  const position = () => page.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__?.player.position.z);
  const initial = await position();
  await page.waitForFunction(() => (window.__THREE_GAME_DIAGNOSTICS__?.frame ?? 0) > 6);
  expect(await position()).toBe(initial);
});
