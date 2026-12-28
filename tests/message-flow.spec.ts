import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

test('full two-way loop: write & deliver to Lake House -> share link 3D unfold cutscene -> fresh paper reply -> deliver back to Start House -> unfold reply', async ({
  page,
  context,
}, testInfo) => {
  test.setTimeout(90_000);
  const mobile = testInfo.project.name.includes('mobile');
  const outDir = path.resolve('artifacts/full-loop-qa');
  fs.mkdirSync(outDir, { recursive: true });

  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(`sender: ${msg.text()}`);
  });
  page.on('pageerror', (err) => pageErrors.push(`sender: ${err.message}`));

  // === ACT 1: Sender writes message on 3D Start House desk sheet & delivers into Lake House window ===
  await page.goto('/');

  const foldLine = page.locator('.fold-line');
  await expect(foldLine).toBeVisible({ timeout: 12_000 });
  await expect(foldLine).toHaveAccessibleName(/^1 \/ 8/);

  const panel = page.locator('.intro-note-panel');
  const toggle = page.locator('.intro-note-toggle');

  if (mobile) {
    await expect(toggle).toBeVisible();
    await toggle.tap();
  }
  await expect(panel).toBeVisible();

  await panel.locator('[data-intro-note="to"]').fill('Maya');
  await panel.locator('[data-intro-note="from"]').fill('Sam');
  await panel
    .locator('[data-intro-note="body"]')
    .fill('Meet me at the Lake House dock at sunset! Write a reply and fly it back to my window.');

  // Fly straight into the Lake House open window -> triggers real window delivery automatically!
  await page.evaluate(() => {
    window.__THREE_GAME_TEST_HOOKS__?.setState('deliver-lake-window');
  });

  await expect(page.locator('#letter-modal')).toBeVisible({ timeout: 8_000 });
  await expect(page.locator('#letter-stamp')).toHaveText('Message Delivered to the Lake House Window');
  await expect(page.locator('#letter-greeting')).toHaveText('Dear Maya,');
  await expect(page.locator('#letter-body')).toContainText('Lake House dock at sunset');

  if (!mobile) {
    await page.waitForTimeout(160);
    await page.screenshot({ path: path.join(outDir, '01-delivered-at-lake-window.png') });
  }

  // Copy the Share Link right from the "Message Delivered!" modal
  if (mobile) await page.locator('#btn-letter-copy').tap();
  else await page.locator('#btn-letter-copy').click();

  await expect.poll(() => page.url()).toContain('#note=');
  const outboundShareUrl = page.url();

  // === ACT 2: Recipient opens Share Link -> 3D Reverse-Unfold Cutscene -> Read -> Fresh Paper Reply ===
  const recipientPage = await context.newPage();
  recipientPage.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(`recipient: ${msg.text()}`);
  });
  recipientPage.on('pageerror', (err) => pageErrors.push(`recipient: ${err.message}`));

  await recipientPage.goto(outboundShareUrl);

  // Immediately enters the 3D reverse-unfold cutscene on the Lake House desk (HUD stays hidden!)
  await expect(recipientPage.locator('#hud-overlay')).toBeHidden();
  await expect(recipientPage.getByRole('button', { name: 'Skip unfold' })).toBeVisible({ timeout: 8_000 });

  if (!mobile) {
    // Capture mid-unfold 3D crease animation before it finishes flattening!
    await recipientPage.waitForTimeout(1300);
    await recipientPage.screenshot({ path: path.join(outDir, '02-3d-unfold-mid-cutscene.png') });
  }

  // Wait for the 3D unfold cutscene to finish flattening the paper and reveal the readable letter card
  const readPanel = recipientPage.locator('.intro-read-panel');
  await expect(readPanel).toBeVisible({ timeout: 10_000 });
  await expect(readPanel.locator('[data-unfold="stamp"]')).toHaveText('Delivered to the Lake House');
  await expect(readPanel.locator('[data-unfold="greeting"]')).toHaveText('Dear Maya,');
  await expect(readPanel.locator('[data-unfold="body"]')).toContainText('Lake House dock at sunset');
  await expect(readPanel.locator('[data-unfold="signature"]')).toHaveText('— Sam');

  if (!mobile) {
    await recipientPage.waitForTimeout(160);
    await recipientPage.screenshot({ path: path.join(outDir, '03-unfolded-on-desk-read.png') });
  }

  // Click "Write a Reply" -> fresh blank sheet slides onto the desk pre-addressed back to Sam!
  const replyBtn = readPanel.locator('[data-unfold="reply"]');
  if (mobile) await replyBtn.tap();
  else await replyBtn.click();

  await expect(readPanel).toBeHidden();
  const replyFoldLine = recipientPage.locator('.fold-line');
  await expect(replyFoldLine).toBeVisible({ timeout: 8_000 });
  await expect(replyFoldLine).toHaveAccessibleName(/^1 \/ 8/);

  const replyPanel = recipientPage.locator('.intro-note-panel');
  if (mobile) {
    await expect(recipientPage.locator('.intro-note-toggle')).toBeVisible();
    await recipientPage.locator('.intro-note-toggle').tap();
  }
  await expect(replyPanel).toBeVisible();
  await expect(replyPanel.locator('[data-intro-note="title"]')).toHaveText('Write your reply to fold');
  await expect(replyPanel.locator('[data-intro-note="to"]')).toHaveValue('Sam');
  await expect(replyPanel.locator('[data-intro-note="from"]')).toHaveValue('Maya');
  await expect(replyPanel.locator('[data-intro-note="body"]')).toHaveValue('');

  // Type Maya's reply live onto the fresh 3D desk sheet
  await replyPanel
    .locator('[data-intro-note="body"]')
    .fill('Got your plane at the Lake House! Folding a fresh reply and flying it right back to your window.');

  if (!mobile) {
    await recipientPage.waitForTimeout(180);
    await recipientPage.screenshot({ path: path.join(outDir, '04-fresh-paper-reply-desk.png') });
  }

  if (mobile) {
    await replyPanel.locator('[data-intro-note="done"]').tap();
  }

  // Start folding the fresh reply plane
  if (mobile) await replyFoldLine.tap();
  else await replyFoldLine.click();
  await expect(replyPanel).toBeHidden();

  // === ACT 3: Fly Reply Back into Start House Open Window -> Reply Delivered -> Unfold at Start House! ===
  await recipientPage.evaluate(() => {
    window.__THREE_GAME_TEST_HOOKS__?.setState('deliver-start-window');
  });

  await expect(recipientPage.locator('#letter-modal')).toBeVisible({ timeout: 8_000 });
  await expect(recipientPage.locator('#letter-stamp')).toHaveText('Reply Delivered to the Start House Window');
  await expect(recipientPage.locator('#letter-greeting')).toHaveText('Dear Sam,');
  await expect(recipientPage.locator('#letter-body')).toContainText('Folding a fresh reply');
  await expect(recipientPage.locator('#letter-signature')).toHaveText('— Maya');

  if (!mobile) {
    await recipientPage.waitForTimeout(160);
    await recipientPage.screenshot({ path: path.join(outDir, '05-reply-delivered-at-start-window.png') });
  }

  // Copy the Return Reply Link right from the Start House delivery modal
  if (mobile) await recipientPage.locator('#btn-letter-copy').tap();
  else await recipientPage.locator('#btn-letter-copy').click();

  await expect.poll(() => recipientPage.url()).toContain('#note=');
  const returnShareUrl = recipientPage.url();
  expect(returnShareUrl).not.toBe(outboundShareUrl);

  await recipientPage.close();

  // Open the Return Reply Link back as Sam -> plays the 3D unfold cutscene at the Start House desk!
  const senderReturnPage = await context.newPage();
  senderReturnPage.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(`return: ${msg.text()}`);
  });
  senderReturnPage.on('pageerror', (err) => pageErrors.push(`return: ${err.message}`));

  await senderReturnPage.goto(returnShareUrl);
  await expect(senderReturnPage.getByRole('button', { name: 'Skip unfold' })).toBeVisible({ timeout: 8_000 });

  const returnReadPanel = senderReturnPage.locator('.intro-read-panel');
  await expect(returnReadPanel).toBeVisible({ timeout: 10_000 });
  await expect(returnReadPanel.locator('[data-unfold="stamp"]')).toHaveText('Reply Returned to the Start House');
  await expect(returnReadPanel.locator('[data-unfold="greeting"]')).toHaveText('Dear Sam,');
  await expect(returnReadPanel.locator('[data-unfold="body"]')).toContainText('Folding a fresh reply');
  await expect(returnReadPanel.locator('[data-unfold="signature"]')).toHaveText('— Maya');

  if (!mobile) {
    await senderReturnPage.waitForTimeout(160);
    await senderReturnPage.screenshot({ path: path.join(outDir, '06-sender-unfolds-reply-on-desk.png') });
  }

  await senderReturnPage.close();
  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);
});
