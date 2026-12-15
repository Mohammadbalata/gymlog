import { expect, test } from '@playwright/test';

test('rest timer starts after a set, can be adjusted, ends, and follows the setting', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-05T10:00:00') });
  await page.goto('/');
  await page.getByRole('button', { name: /ابدأ التمرين/ }).click();
  await page.getByRole('button', { name: 'إضافة تمرين' }).click();
  await page.getByLabel('اسم التمرين').first().fill('Bench Press');
  await page.getByRole('button', { name: 'إضافة', exact: true }).click();
  const timer = page.getByRole('timer', { name: 'مؤقت الراحة' });
  await expect(timer).toHaveCount(0);

  // Saving a set starts the default 90 s rest
  await page.getByLabel('الوزن', { exact: true }).fill('40');
  await page.getByLabel('التكرارات', { exact: true }).fill('12');
  await page.getByRole('button', { name: 'حفظ المجموعة' }).click();
  await expect(timer).toContainText(/1:30|1:29/);

  await page.clock.runFor(10_000);
  await expect(timer).toContainText(/1:20|1:19/);
  await timer.getByRole('button', { name: 'إضافة 15 ثانية' }).click();
  await expect(timer).toContainText(/1:35|1:34/);
  await timer.getByRole('button', { name: 'إنقاص 15 ثانية' }).click();
  await expect(timer).toContainText(/1:20|1:19/);

  // Survives a page change and a reload
  await page.getByRole('navigation', { name: 'التنقل' }).getByRole('link', { name: 'السجل' }).click();
  await expect(timer).toContainText(/1:20|1:19/);
  await page.reload();
  await expect(timer).toContainText(/1:20|1:19/);
  await page.goBack();

  // Ends with a message, then hides itself
  await page.clock.runFor(81_000);
  await expect(timer).toContainText('انتهت الراحة');
  await page.clock.runFor(9_000);
  await expect(timer).toHaveCount(0);

  // A copied set restarts it; skipping hides it
  await page.goto('/');
  await page.getByRole('button', { name: /متابعة تمرين اليوم/ }).click();
  await page.getByRole('button', { name: 'إضافة مجموعة' }).click();
  await expect(timer).toContainText(/1:30|1:29/);
  await timer.getByRole('button', { name: 'تخطي الراحة' }).click();
  await expect(timer).toHaveCount(0);

  // Setting: 60 s, then off
  await page.getByRole('navigation', { name: 'التنقل' }).getByRole('link', { name: 'الإعدادات' }).click();
  await page.getByRole('radio', { name: '60 ث' }).click();
  await page.goBack();
  await page.getByRole('button', { name: 'إضافة مجموعة' }).click();
  await expect(timer).toContainText(/1:00|0:59/);
  await page.getByRole('navigation', { name: 'التنقل' }).getByRole('link', { name: 'الإعدادات' }).click();
  await page.getByRole('radio', { name: 'إيقاف' }).click();
  await expect(timer).toHaveCount(0);
  await page.goBack();
  await page.getByRole('button', { name: 'إضافة مجموعة' }).click();
  await expect(page.getByLabel('وزن المجموعة 4')).toBeVisible();
  await expect(timer).toHaveCount(0);
});
