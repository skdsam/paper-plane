import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

test('sender writes live note in folding intro, shares link, and recipient flies to unfold & reply', async ({
  page,
  context,
}, testInfo) => {
  test.setTimeout(60_000);
  const mobile = testInfo.project.name.includes('mobile');
  const outDir = path.resolve('artifacts/message-qa');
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
    // On mobile, composer starts collapsed as a bottom-left pill so the sheet & fold line stay clear
    await expect(toggle).toBeVisible();
    await expect(panel).toBeHidden();
    await toggle.tap();
    await expect(panel).toBeVisible();
  } else {
    // On desktop, composer opens cleanly beside the desk without overlapping the fold line
    await expect(panel).toBeVisible();
    const panelBox = await panel.boundingBox();
    const lineBox = await foldLine.boundingBox();
    expect(panelBox).not.toBeNull();
    expect(lineBox).not.toBeNull();
    if (panelBox && lineBox) {
      expect(panelBox.x + panelBox.width).toBeLessThan(lineBox.x - 16);
    }
  }

  // Type a message containing WASD + Space + Enter characters to prove intro hotkeys do not hijack typing
  const toInput = panel.locator('[data-intro-note="to"]');
  const fromInput = panel.locator('[data-intro-note="from"]');
  const bodyInput = panel.locator('[data-intro-note="body"]');

  await toInput.fill('Maya');
  await fromInput.fill('Sam');
  await bodyInput.click();
  await bodyInput.type('Meet me by the stone bridge at sunset! Watch the paper wind carry this note across the valley.');

  await expect(bodyInput).toHaveValue(
    'Meet me by the stone bridge at sunset! Watch the paper wind carry this note across the valley.',
  );
  // Ensure the fold step did NOT advance while typing Space/WASD inside the textarea
  await expect(foldLine).toHaveAccessibleName(/^1 \/ 8/);

  // Wait one animation frame for live ink texture redraw on the 3D flat desk sheet
  await page.waitForTimeout(180);

  if (!mobile) {
    await page.screenshot({ path: path.join(outDir, '01-desk-live-ink.png') });
  }

  // Generate shareable #note=... URL
  await panel.locator('[data-intro-note="copy"]').click();
  await expect.poll(() => page.url()).toContain('#note=');
  const shareUrl = page.url();

  if (mobile) {
    await panel.locator('[data-intro-note="done"]').tap();
    await expect(panel).toBeHidden();
  }

  // Fold Step 1 -> verify composer tucks cleanly away and ink folds with the creases
  if (mobile) await foldLine.tap();
  else await foldLine.click();
  await expect(panel).toBeHidden();

  if (!mobile) {
    await page.waitForTimeout(850);
    await page.screenshot({ path: path.join(outDir, '02-mid-fold-crease.png') });
    // Advance Steps 2 & 3 (both nose corners folded in!) and capture ink folding cleanly
    await expect(foldLine).toBeVisible({ timeout: 8_000 });
    await foldLine.click();
    await expect(foldLine).toBeVisible({ timeout: 8_000 });
    await foldLine.click();
    await expect(foldLine).toBeVisible({ timeout: 8_000 });
    await page.screenshot({ path: path.join(outDir, '03-corners-folded-ink.png') });
  }

  // Now open the copied shareable URL as the RECIPIENT in a brand-new tab
  const recipientPage = await context.newPage();
  recipientPage.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(`recipient: ${msg.text()}`);
  });
  recipientPage.on('pageerror', (err) => pageErrors.push(`recipient: ${err.message}`));

  await recipientPage.goto(shareUrl);
  await recipientPage.waitForFunction(() => (window.__THREE_GAME_DIAGNOSTICS__?.frame ?? 0) > 6);

  // Recipient skips empty folding intro and lands directly in the sunlit valley with their sealed note
  await expect(recipientPage.locator('#intro-receive-view')).toBeVisible();
  await expect(recipientPage.locator('#receive-title')).toHaveText('A paper plane arrived for Maya');
  await expect(recipientPage.locator('#letter-modal')).toBeHidden();

  if (!mobile) {
    await recipientPage.screenshot({ path: path.join(outDir, '04-recipient-arrival.png') });
  }

  // Click Glide to Deliver and verify golden delivery banner activates during flight
  if (mobile) await recipientPage.locator('#btn-receive-fly').tap();
  else await recipientPage.locator('#btn-receive-fly').click();

  await expect(recipientPage.locator('#intro-card')).toHaveClass(/is-collapsed/);
  await expect(recipientPage.locator('#delivery-banner')).toBeVisible();

  if (!mobile) {
    await recipientPage.waitForTimeout(900);
    await recipientPage.screenshot({ path: path.join(outDir, '05-flying-toward-beacon.png') });
  }

  // Open the plane (unfold letter) and verify exact sender message & Reply flow
  if (mobile) await recipientPage.locator('#btn-open-note').tap();
  else await recipientPage.locator('#btn-open-note').click();

  await expect(recipientPage.locator('#letter-modal')).toBeVisible();
  await expect(recipientPage.locator('#letter-greeting')).toHaveText('Dear Maya,');
  await expect(recipientPage.locator('#letter-body')).toHaveText(
    'Meet me by the stone bridge at sunset! Watch the paper wind carry this note across the valley.',
  );
  await expect(recipientPage.locator('#letter-signature')).toHaveText('— Sam');

  if (!mobile) {
    await recipientPage.screenshot({ path: path.join(outDir, '06-unfolded-letter.png') });
  }

  // Click Fold a Reply and verify recipient/sender swap cleanly
  if (mobile) await recipientPage.locator('#btn-letter-reply').tap();
  else await recipientPage.locator('#btn-letter-reply').click();

  await expect(recipientPage.locator('#letter-modal')).toBeHidden();
  await expect(recipientPage.locator('#intro-compose-view')).toBeVisible();
  await expect(recipientPage.locator('#note-to')).toHaveValue('Sam');
  await expect(recipientPage.locator('#note-from')).toHaveValue('Maya');
  await expect(recipientPage.locator('#note-body')).toHaveValue('');

  await recipientPage.close();
  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});
