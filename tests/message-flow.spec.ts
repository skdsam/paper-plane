import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

test('sender writes live note in folding intro, shares link, and recipient flies to Lake House, replies & flies back to Start House', async ({
  page,
  context,
}, testInfo) => {
  test.setTimeout(70_000);
  const mobile = testInfo.project.name.includes('mobile');
  const outDir = path.resolve('artifacts/lake-house-qa');
  fs.mkdirSync(outDir, { recursive: true });

  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await page.goto('/');

  // Wait until the bedroom desk camera settles and Fold 1 appears
  const foldLine = page.locator('.fold-line');
  await expect(foldLine).toBeVisible({ timeout: 12_000 });
  await expect(foldLine).toHaveAccessibleName(/^1 \/ 8/);

  const panel = page.locator('.intro-note-panel');
  const toggle = page.locator('.intro-note-toggle');

  if (mobile) {
    await expect(toggle).toBeVisible();
    await expect(panel).toBeHidden();
    await toggle.tap();
    await expect(panel).toBeVisible();
  } else {
    await expect(panel).toBeVisible();
    const panelBox = await panel.boundingBox();
    const lineBox = await foldLine.boundingBox();
    expect(panelBox).not.toBeNull();
    expect(lineBox).not.toBeNull();
    if (panelBox && lineBox) {
      expect(panelBox.x + panelBox.width).toBeLessThan(lineBox.x - 16);
    }
  }

  // Type message containing WASD + Space characters to confirm intro hotkeys never hijack typing
  const toInput = panel.locator('[data-intro-note="to"]');
  const fromInput = panel.locator('[data-intro-note="from"]');
  const bodyInput = panel.locator('[data-intro-note="body"]');

  await toInput.fill('Maya');
  await fromInput.fill('Sam');
  await bodyInput.click();
  await bodyInput.type('Meet me at the Lake House dock at sunset! Fly a reply back to my window.');

  await expect(foldLine).toHaveAccessibleName(/^1 \/ 8/);

  // Generate shareable outbound #note=... URL
  await panel.locator('[data-intro-note="copy"]').click();
  await expect.poll(() => page.url()).toContain('#note=');
  const outboundShareUrl = page.url();

  if (mobile) {
    await panel.locator('[data-intro-note="done"]').tap();
    await expect(panel).toBeHidden();
  }

  // Fold Step 1 -> panel tucks cleanly away
  if (mobile) await foldLine.tap();
  else await foldLine.click();
  await expect(panel).toBeHidden();

  // Capture close-up architectural QA shots of Lake House & Start House open windows on desktop
  if (!mobile) {
    await page.evaluate(() => {
      window.__THREE_GAME_TEST_HOOKS__?.setState('lake-house-overview');
      window.__THREE_GAME_TEST_HOOKS__?.setPausedForScreenshot(true);
    });
    await page.waitForTimeout(160);
    await page.screenshot({ path: path.join(outDir, '01-lake-house-overview.png') });

    await page.evaluate(() => {
      window.__THREE_GAME_TEST_HOOKS__?.setState('return-start-overview');
      window.__THREE_GAME_TEST_HOOKS__?.setPausedForScreenshot(true);
    });
    await page.waitForTimeout(160);
    await page.screenshot({ path: path.join(outDir, '02-return-start-overview.png') });
  }

  // Open outbound shareable URL as the RECIPIENT in a fresh tab
  const recipientPage = await context.newPage();
  recipientPage.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(`recipient: ${msg.text()}`);
  });
  recipientPage.on('pageerror', (err) => pageErrors.push(`recipient: ${err.message}`));

  await recipientPage.goto(outboundShareUrl);
  await recipientPage.waitForFunction(() => (window.__THREE_GAME_DIAGNOSTICS__?.frame ?? 0) > 6);

  await expect(recipientPage.locator('#intro-receive-view')).toBeVisible();
  await expect(recipientPage.locator('#receive-title')).toHaveText('A paper plane arrived for Maya');
  await expect(recipientPage.locator('#receive-copy')).toContainText('Lake House open window');
  await expect(recipientPage.locator('#letter-modal')).toBeHidden();

  // Launch outbound flight toward the Lake House open window
  if (mobile) await recipientPage.locator('#btn-receive-fly').tap();
  else await recipientPage.locator('#btn-receive-fly').click();

  await expect(recipientPage.locator('#delivery-banner')).toBeVisible();
  await expect(recipientPage.locator('#delivery-banner')).toContainText('Lake House window');

  // Unfold the plane to read Maya's message
  if (mobile) await recipientPage.locator('#btn-open-note').tap();
  else await recipientPage.locator('#btn-open-note').click();

  await expect(recipientPage.locator('#letter-modal')).toBeVisible();
  await expect(recipientPage.locator('#letter-greeting')).toHaveText('Dear Maya,');
  await expect(recipientPage.locator('#letter-body')).toHaveText(
    'Meet me at the Lake House dock at sunset! Fly a reply back to my window.',
  );
  await expect(recipientPage.locator('#letter-signature')).toHaveText('— Sam');

  // Click Write Reply & Fly Back -> stages plane outside Lake House facing +Z across the lake!
  if (mobile) await recipientPage.locator('#btn-letter-reply').tap();
  else await recipientPage.locator('#btn-letter-reply').click();

  await expect(recipientPage.locator('#letter-modal')).toBeHidden();
  await expect(recipientPage.locator('#intro-compose-view')).toBeVisible();
  await expect(recipientPage.locator('#intro-compose-title')).toHaveText('Write a reply to fly back');
  await expect(recipientPage.locator('#note-to')).toHaveValue('Sam');
  await expect(recipientPage.locator('#note-from')).toHaveValue('Maya');

  // Confirm plane is now staged right outside the Lake House window (z < -120)
  const lakeLaunchZ = await recipientPage.evaluate(
    () => window.__THREE_GAME_DIAGNOSTICS__?.player.position.z ?? 0,
  );
  expect(lakeLaunchZ).toBeLessThan(-120);

  // Type a reply and generate the return share link
  await recipientPage
    .locator('#note-body')
    .fill('Got your plane at the Lake House! Flying this reply straight back to your window.');

  if (!mobile) {
    await recipientPage.waitForTimeout(160);
    await recipientPage.screenshot({ path: path.join(outDir, '03-reply-at-lake-house.png') });
  }

  await recipientPage.locator('#btn-copy-link').click();
  await expect.poll(() => recipientPage.url()).toContain('#note=');
  const returnShareUrl = recipientPage.url();
  expect(returnShareUrl).not.toBe(outboundShareUrl);

  // Launch the return flight right out of the Lake House window heading back to the Start House!
  if (mobile) await recipientPage.locator('#btn-fold-glide').tap();
  else await recipientPage.locator('#btn-fold-glide').click();

  await expect(recipientPage.locator('#delivery-banner')).toBeVisible();
  await expect(recipientPage.locator('#delivery-banner')).toContainText('Start House window');

  // Confirm plane glides back across the lake in the +Z direction toward the Start House!
  await expect
    .poll(async () =>
      recipientPage.evaluate(() => window.__THREE_GAME_DIAGNOSTICS__?.player.position.z ?? -200),
    )
    .toBeGreaterThan(lakeLaunchZ + 4);

  if (!mobile) {
    await recipientPage.waitForTimeout(700);
    await recipientPage.screenshot({ path: path.join(outDir, '04-flying-back-to-start.png') });
  }
  await recipientPage.close();

  // Verify opening the copied return link in a fresh tab greets Sam with the Lake House return leg!
  const returnPage = await context.newPage();
  returnPage.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(`return: ${msg.text()}`);
  });
  returnPage.on('pageerror', (err) => pageErrors.push(`return: ${err.message}`));

  await returnPage.goto(returnShareUrl);
  await returnPage.waitForFunction(() => (window.__THREE_GAME_DIAGNOSTICS__?.frame ?? 0) > 6);
  await expect(returnPage.locator('#receive-title')).toHaveText('A reply is flying back to Sam');
  await expect(returnPage.locator('#receive-copy')).toContainText('Start House open window');

  const returnStagedZ = await returnPage.evaluate(
    () => window.__THREE_GAME_DIAGNOSTICS__?.player.position.z ?? 0,
  );
  expect(returnStagedZ).toBeLessThan(-120);

  if (!mobile) {
    await returnPage.waitForTimeout(160);
    await returnPage.screenshot({ path: path.join(outDir, '05-return-link-arrival.png') });
  }

  await returnPage.close();
  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});
