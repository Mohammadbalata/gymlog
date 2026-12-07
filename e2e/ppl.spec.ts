import { expect, test, type Page } from '@playwright/test';

const weight = (page: Page, n: number) => page.getByLabel(`وزن المجموعة ${n}`);
const reps = (page: Page, n: number) => page.getByLabel(`تكرارات المجموعة ${n}`);
const nav = (page: Page) => page.getByRole('navigation', { name: 'التنقل' });
const card = (page: Page, i: number) => page.locator('main section').nth(i);

async function addLibraryExercise(page: Page, name: string, category: 'PUSH' | 'PULL' | 'LEGS') {
  await page.getByRole('button', { name: 'إضافة تمرين' }).click();
  await page.getByLabel('اسم التمرين').fill(name);
  await page.getByRole('radio', { name: new RegExp(category) }).click();
  await page.getByRole('button', { name: 'إضافة', exact: true }).click();
  await expect(page.getByText(name, { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'إلغاء' }).click();
}

/** The nav stays pinned to the viewport bottom and nothing important sits under it. */
async function expectNavFixedAndClear(page: Page) {
  const box = await nav(page).boundingBox();
  const vh = page.viewportSize()!.height;
  expect(await nav(page).evaluate((el) => getComputedStyle(el).position)).toBe('fixed');
  expect(Math.round(box!.y + box!.height)).toBe(vh);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const after = await nav(page).boundingBox();
  expect(after!.y).toBe(box!.y); // did not scroll with the content
  const lastControl = page.locator('main button').last();
  const lb = await lastControl.boundingBox();
  expect(lb!.y + lb!.height).toBeLessThanOrEqual(after!.y);
}

test('PPL: library → template → weekday suggestion → logging → previous performance', async ({ page, context }, info) => {
  await page.clock.setFixedTime(new Date('2026-12-05T10:00:00')); // Saturday
  await page.goto('/');

  // Default weekly plan with no templates yet
  await expect(page.getByLabel('خطة اليوم')).toContainText('السبت');
  await expect(page.getByLabel('خطة اليوم')).toContainText('لا يوجد قالب بعد');
  await expect(nav(page).getByRole('link')).toHaveCount(5);

  // My Exercises: PUSH, PULL, LEGS (English and Arabic names)
  await nav(page).getByRole('link', { name: 'تماريني' }).click();
  await addLibraryExercise(page, 'Bench Press', 'PUSH');
  await addLibraryExercise(page, 'رفرفة جانبي', 'PUSH');
  await addLibraryExercise(page, 'Lat Pulldown', 'PULL');
  await addLibraryExercise(page, 'Squat', 'LEGS');
  await page.screenshot({ path: info.outputPath('01-exercises.png'), fullPage: true });

  // Edit an exercise's name
  await page.getByRole('button', { name: 'Squat' }).click();
  await page.getByRole('dialog').getByLabel('اسم التمرين').fill('Back Squat');
  await page.getByRole('dialog').getByRole('button', { name: 'حفظ' }).click();
  await expect(page.getByRole('button', { name: 'Back Squat' })).toBeVisible();

  // Templates: create PUSH A, add exercises, create one inline, reorder
  await nav(page).getByRole('link', { name: 'القوالب' }).click();
  await page.getByRole('button', { name: 'قالب جديد' }).click();
  await page.getByLabel('اسم القالب').fill('PUSH A');
  await page.getByRole('radio', { name: /PUSH/ }).click();
  await page.getByRole('button', { name: 'إنشاء' }).click();
  await expect(page.getByRole('heading', { name: 'PUSH A' })).toBeVisible();
  // First PUSH template is assigned to both PUSH days
  await expect(page.getByRole('button', { name: 'سبت', pressed: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'أربعاء', pressed: true })).toBeVisible();

  await page.getByRole('button', { name: 'إضافة تمرين للقالب' }).click();
  const picker = page.getByRole('dialog');
  await picker.getByRole('button', { name: 'Bench Press' }).click();
  await picker.getByRole('button', { name: 'رفرفة جانبي' }).click();
  await picker.getByLabel('بحث أو اسم تمرين جديد').fill('Triceps Pushdown');
  await picker.getByRole('button', { name: /إنشاء «Triceps Pushdown»/ }).click();
  await picker.getByRole('button', { name: 'تم' }).click();
  const items = page.locator('main ol li');
  await expect(items).toHaveText([/Bench Press/, /رفرفة جانبي/, /Triceps Pushdown/]);
  await page.getByRole('button', { name: 'تحريك Triceps Pushdown لأعلى' }).click();
  await expect(items).toHaveText([/Bench Press/, /Triceps Pushdown/, /رفرفة جانبي/]);
  await page.screenshot({ path: info.outputPath('02-template.png'), fullPage: true });

  // Duplicate, then delete the copy
  await page.getByRole('button', { name: 'نسخ القالب' }).click();
  await expect(page.getByRole('heading', { name: 'PUSH A (نسخة)' })).toBeVisible();
  await expect(items).toHaveCount(3);
  await page.getByRole('button', { name: 'حذف القالب' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'حذف' }).click();
  await expect(page.locator('main').getByRole('link')).toHaveCount(1);

  // Weekly schedule shows the assignment, Tuesday is REST
  await expect(page.getByLabel('خطة يوم السبت')).toHaveValue(/^t:/);
  await expect(page.getByLabel('خطة يوم الثلاثاء')).toHaveValue('p:REST');
  await page.screenshot({ path: info.outputPath('03-templates.png'), fullPage: true });

  // Home suggests today's template; start loads its exercises in order
  await nav(page).getByRole('link', { name: 'الرئيسية' }).click();
  await expect(page.getByLabel('خطة اليوم')).toContainText('PUSH A');
  await page.screenshot({ path: info.outputPath('04-home.png') });
  await page.getByRole('button', { name: /ابدأ التمرين/ }).click();
  const names = page.getByLabel('اسم التمرين');
  await expect(names).toHaveCount(3);
  await expect(names.nth(0)).toHaveValue('Bench Press');
  await expect(names.nth(1)).toHaveValue('Triceps Pushdown');
  await expect(page.getByText('لا يوجد أداء سابق')).toHaveCount(3);

  // Flexible sets with a decimal weight; add then remove a set
  await card(page, 0).getByRole('button', { name: 'إضافة مجموعة' }).click();
  await page.getByLabel('الوزن', { exact: true }).fill('40');
  await page.getByLabel('التكرارات', { exact: true }).fill('12');
  await page.getByRole('button', { name: 'حفظ المجموعة' }).click();
  await card(page, 0).getByRole('button', { name: 'إضافة مجموعة' }).click();
  await weight(page, 2).fill('42.5');
  await reps(page, 2).fill('10');
  await card(page, 0).getByRole('button', { name: 'إضافة مجموعة' }).click();
  await page.getByRole('button', { name: 'حذف المجموعة 3' }).click();
  await expect(weight(page, 3)).toHaveCount(0);
  await page.screenshot({ path: info.outputPath('05-workout.png'), fullPage: true });
  await expectNavFixedAndClear(page);

  // Resume instead of duplicate
  await page.goto('/');
  await page.getByRole('button', { name: /متابعة تمرين اليوم/ }).click();
  await expect(weight(page, 2)).toHaveValue('42.5');
  // Unfinished workouts are not "previous performance"
  await page.getByRole('button', { name: 'إنهاء التمرين' }).click();
  await expect(page.getByRole('button', { name: /عرض تمرين اليوم/ })).toBeVisible();

  // Rename the library exercise: history stays linked
  await nav(page).getByRole('link', { name: 'تماريني' }).click();
  await page.getByRole('button', { name: 'Bench Press' }).click();
  await page.getByRole('dialog').getByLabel('اسم التمرين').fill('Barbell Bench');
  await page.getByRole('dialog').getByRole('button', { name: 'حفظ' }).click();

  // Make sure the app is cached, then go offline for the next session
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller)
      await new Promise((r) => navigator.serviceWorker.addEventListener('controllerchange', r, { once: true }));
  });
  await context.setOffline(true);

  // Wednesday (PUSH again): previous performance appears, values are not prefilled
  await page.clock.setFixedTime(new Date('2026-12-09T18:00:00'));
  await page.goto('/');
  await expect(page.getByLabel('خطة اليوم')).toContainText('الأربعاء');
  await expect(page.getByLabel('خطة اليوم')).toContainText('PUSH A');
  await page.getByRole('button', { name: /ابدأ التمرين/ }).click();
  await expect(names.nth(0)).toHaveValue('Barbell Bench');
  const hint = card(page, 0).getByLabel('الأداء السابق');
  await expect(hint).toContainText('40×12');
  await expect(hint).toContainText('42.5×10');
  await expect(card(page, 1).getByText('لا يوجد أداء سابق')).toBeVisible();
  await card(page, 0).getByRole('button', { name: 'إضافة مجموعة' }).click();
  await expect(page.getByLabel('الوزن', { exact: true })).toHaveValue('');
  await expect(page.getByLabel('الوزن', { exact: true })).toHaveAttribute('placeholder', '40');
  await page.screenshot({ path: info.outputPath('06-previous.png'), fullPage: true });
  // While the on-screen keyboard is up the nav steps aside, and comes back on dismiss
  await expect(nav(page)).toBeHidden();
  await page.getByLabel('الوزن', { exact: true }).blur();
  await expect(nav(page)).toBeVisible();

  // Delete the library exercise: history is untouched
  await nav(page).getByRole('link', { name: 'تماريني' }).click();
  await page.getByRole('button', { name: 'Barbell Bench' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'حذف من تماريني' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'حذف' }).click();
  await expect(page.getByRole('button', { name: 'Barbell Bench' })).toHaveCount(0);

  await nav(page).getByRole('link', { name: 'السجل' }).click();
  await expect(page.locator('main li')).toHaveCount(2);
  await expect(page.locator('main li').nth(1)).toContainText('PUSH A');
  await page.screenshot({ path: info.outputPath('07-history.png') });
  await page.locator('main li').nth(1).click();
  await expect(names.nth(0)).toHaveValue('Bench Press'); // name as recorded
  await expect(weight(page, 2)).toHaveValue('42.5');
  await expect(page.getByText('مكتمل')).toBeVisible();
  await expectNavFixedAndClear(page);
});

test('REST day and manual template choice', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-08T09:00:00')); // Tuesday
  await page.goto('/');
  await expect(page.getByLabel('خطة اليوم')).toContainText('يوم راحة');
  await expect(page.getByRole('button', { name: /ابدأ التمرين/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'اختيار قالب آخر' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'تمرين حر بدون قالب' }).click();
  await expect(page.getByRole('heading', { name: 'تمرين اليوم' })).toBeVisible();
  await expect(page.getByText('تمرين حر')).toBeVisible();
});
