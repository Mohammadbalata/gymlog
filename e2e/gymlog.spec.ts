import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

const weight = (page: Page, n: number) => page.getByLabel(`وزن المجموعة ${n}`);
const reps = (page: Page, n: number) => page.getByLabel(`تكرارات المجموعة ${n}`);

// Weekday-dependent UI: pin the device clock to a Saturday (PUSH day in the default plan).
const SATURDAY = new Date('2026-12-05T10:00:00');
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(SATURDAY);
});

test('full workout flow, persistence, offline use, backup and restore', async ({ page, context }, info) => {
  await page.goto('/');

  // RTL Arabic UI
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  expect(await page.evaluate(() => getComputedStyle(document.body).direction)).toBe('rtl');
  await expect(page.getByRole('button', { name: /ابدأ التمرين/ })).toBeVisible();
  await page.screenshot({ path: info.outputPath('01-home-empty.png') });

  // 1. Create a workout
  await page.getByRole('button', { name: /ابدأ التمرين/ }).click();
  await expect(page.getByRole('heading', { name: 'تمرين اليوم' })).toBeVisible();

  // 2-3. Add an exercise and multiple sets
  await page.getByRole('button', { name: 'إضافة تمرين' }).click();
  await page.getByLabel('اسم التمرين').first().fill('Bench Press');
  await page.getByRole('button', { name: 'إضافة', exact: true }).click();
  await page.getByLabel('الوزن', { exact: true }).fill('40');
  await page.getByLabel('التكرارات', { exact: true }).fill('12');
  await page.getByRole('button', { name: 'حفظ المجموعة' }).click();
  await expect(weight(page, 1)).toHaveValue('40');

  // 4. New sets copy the previous one; edit weight (decimal) and reps
  await page.getByRole('button', { name: 'إضافة مجموعة' }).click();
  await expect(weight(page, 2)).toHaveValue('40');
  await weight(page, 2).fill('42.5');
  await reps(page, 2).fill('10');
  await page.getByRole('button', { name: 'إضافة مجموعة' }).click();
  await weight(page, 3).fill('45');
  await reps(page, 3).fill('8');

  // Invalid values are flagged and not saved
  await reps(page, 3).fill('0');
  await expect(reps(page, 3)).toHaveAttribute('aria-invalid', 'true');
  await weight(page, 3).click(); // blur reverts to the stored value
  await expect(reps(page, 3)).toHaveValue('8');

  // 5. Delete a set (renumbering)
  await page.getByRole('button', { name: 'إضافة مجموعة' }).click();
  await expect(weight(page, 4)).toBeVisible();
  await page.getByRole('button', { name: 'حذف المجموعة 4' }).click();
  await expect(weight(page, 4)).toHaveCount(0);

  // 2. Second exercise with an Arabic name, then 6. delete it
  await page.getByRole('button', { name: 'إضافة تمرين' }).click();
  await page.locator('form input').fill('سكوات');
  await page.getByRole('button', { name: 'إضافة', exact: true }).click();
  await page.getByLabel('الوزن', { exact: true }).fill('60');
  await page.getByLabel('التكرارات', { exact: true }).fill('5');
  await page.getByLabel('التكرارات', { exact: true }).press('Enter');
  await expect(page.getByLabel('اسم التمرين').nth(1)).toHaveValue('سكوات');
  await page.screenshot({ path: info.outputPath('02-workout.png'), fullPage: true });
  await page.getByRole('button', { name: 'حذف التمرين' }).nth(1).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'حذف' }).click();
  await expect(page.getByLabel('اسم التمرين')).toHaveCount(1);

  // 7-8. Reload: data persists
  await page.reload();
  await expect(weight(page, 2)).toHaveValue('42.5');
  await expect(reps(page, 3)).toHaveValue('8');

  // 9-10. Offline: wait for the service worker to control the page, then cut the network
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller)
      await new Promise((r) => navigator.serviceWorker.addEventListener('controllerchange', r, { once: true }));
  });
  await context.setOffline(true);
  await page.reload();
  await expect(weight(page, 1)).toHaveValue('40');
  await page.getByRole('button', { name: 'إضافة مجموعة' }).click(); // write while offline
  await expect(weight(page, 4)).toHaveValue('45');
  await page.goto('/#/history');
  await expect(page.getByText('التمارين: 1 · المجموعات: 4')).toBeVisible();
  await page.screenshot({ path: info.outputPath('03-history-offline.png') });

  // 11. Export a backup (still offline)
  await page.goto('/#/settings');
  await expect(page.getByText('جاهز ✓')).toBeVisible();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'تصدير نسخة احتياطية' }).click(),
  ]);
  const file = info.outputPath('backup.json');
  await download.saveAs(file);
  const backup = JSON.parse(readFileSync(file, 'utf8'));
  expect(backup).toMatchObject({ app: 'gymlog', schemaVersion: 2 });
  expect(backup.schedule).toHaveLength(7);
  expect(backup.sets).toHaveLength(4);
  await page.screenshot({ path: info.outputPath('04-settings.png'), fullPage: true });

  // 13. Clear everything (explicit typed confirmation)
  await page.getByRole('button', { name: 'حذف جميع البيانات' }).click();
  const dialog = page.getByRole('alertdialog');
  await expect(dialog.getByRole('button', { name: 'حذف الكل' })).toBeDisabled();
  await dialog.getByRole('textbox').fill('حذف');
  await dialog.getByRole('button', { name: 'حذف الكل' }).click();
  await expect(page.getByText('تم حذف جميع البيانات.')).toBeVisible();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);

  // 12. Import the backup
  await page.locator('input[type=file]').setInputFiles(file);
  await page.getByRole('alertdialog').getByRole('button', { name: 'استعادة' }).click();
  await expect(page.getByText(/تمت الاستعادة/)).toBeVisible();

  // Re-importing creates no duplicates
  await page.locator('input[type=file]').setInputFiles(file);
  await page.getByRole('alertdialog').getByRole('button', { name: 'استعادة' }).click();
  await expect(page.getByText(/جلسات جديدة: 0/)).toBeVisible();

  await page.goto('/');
  await expect(page.getByRole('button', { name: /متابعة تمرين اليوم/ })).toBeVisible();
  await page.screenshot({ path: info.outputPath('05-home.png') });
  await page.getByRole('button', { name: /متابعة تمرين اليوم/ }).click();
  await expect(weight(page, 2)).toHaveValue('42.5');
  await expect(page.getByLabel('اسم التمرين')).toHaveValue('Bench Press');
});

test('previous workout can be opened, edited and deleted with confirmation', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /ابدأ التمرين/ }).click();
  await page.getByRole('button', { name: 'إضافة تمرين' }).click();
  await page.locator('form input').fill('Deadlift');
  await page.getByRole('button', { name: 'إضافة', exact: true }).click();
  await page.getByLabel('الوزن', { exact: true }).fill('100');
  await page.getByLabel('التكرارات', { exact: true }).fill('5');
  await page.getByRole('button', { name: 'حفظ المجموعة' }).click();

  // Move it to an earlier date and finish it, so it becomes completed history
  await page.locator('input[type=date]').fill('2026-11-01');
  await expect(page.getByRole('heading', { name: 'تمرين', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'إنهاء التمرين' }).click();

  // Today: the same exercise shows last time's numbers as a hint only
  await page.getByRole('button', { name: /ابدأ التمرين/ }).click();
  await page.getByRole('button', { name: 'إضافة تمرين' }).click();
  await page.locator('form input').fill('deadlift');
  await page.getByRole('button', { name: 'إضافة', exact: true }).click();
  await expect(page.getByLabel('الأداء السابق')).toContainText('100×5');
  await expect(page.getByLabel('الوزن', { exact: true })).toHaveValue('');
  await expect(page.getByLabel('الوزن', { exact: true })).toHaveAttribute('placeholder', '100');
  await expect(page.getByLabel('التكرارات', { exact: true })).toHaveAttribute('placeholder', '5');

  await page.goto('/#/history');
  await expect(page.locator('main li')).toHaveCount(2);
  await page.locator('main li').nth(1).click();
  await weight(page, 1).fill('105');
  await page.getByRole('button', { name: 'حذف هذا التمرين' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'إلغاء' }).click();
  await expect(weight(page, 1)).toHaveValue('105');
  await page.getByRole('button', { name: 'حذف هذا التمرين' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'حذف' }).click();
  await expect(page.locator('main li')).toHaveCount(1);
});
