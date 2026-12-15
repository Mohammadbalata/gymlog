import { expect, test, type Page } from '@playwright/test';

const weight = (page: Page, n: number) => page.getByLabel(`وزن المجموعة ${n}`);
const reps = (page: Page, n: number) => page.getByLabel(`تكرارات المجموعة ${n}`);
const nav = (page: Page) => page.getByRole('navigation', { name: 'التنقل' });
const card = (page: Page, i: number) => page.locator('main section').nth(i);

/**
 * Drags an item by its handle until the pointer is over the top part of `target`. When the
 * target is above the screen, the pointer waits at the top edge so the list auto-scrolls.
 */
async function dragOnto(page: Page, handle: string, target: ReturnType<Page['locator']>) {
  const grip = page.getByRole('button', { name: handle });
  await grip.scrollIntoViewIfNeeded();
  const from = (await grip.boundingBox())!;
  const x = from.x + from.width / 2;
  await page.mouse.move(x, from.y + from.height / 2);
  await page.mouse.down();
  let to = (await target.boundingBox())!;
  for (let i = 0; i < 100 && to.y < 2; i++) {
    await page.mouse.move(x, 5, { steps: 2 });
    await page.waitForTimeout(30);
    to = (await target.boundingBox())!;
  }
  await page.mouse.move(x, to.y + 4, { steps: 12 });
  await page.mouse.up();
}

/** Exercise names of the open workout, read from IndexedDB in saved order. */
const savedOrder = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<string[]>((resolve, reject) => {
        const workoutId = location.hash.split('/').pop();
        const open = indexedDB.open('gymlog');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const req = open.result.transaction('exercises').objectStore('exercises').getAll();
          req.onsuccess = () => {
            open.result.close();
            const rows = req.result as { workoutId: string; name: string; order: number }[];
            resolve(rows.filter((r) => r.workoutId === workoutId).sort((a, b) => a.order - b.order).map((r) => r.name));
          };
        };
      }),
  );

const values = (l: ReturnType<Page['locator']>) => l.evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value));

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
  // Drag and drop: Triceps Pushdown onto the first slot, then back with the keyboard
  await dragOnto(page, 'اسحب لإعادة ترتيب Triceps Pushdown', items.nth(0));
  await expect(items).toHaveText([/Triceps Pushdown/, /Bench Press/, /رفرفة جانبي/]);
  await page.getByRole('button', { name: 'اسحب لإعادة ترتيب Triceps Pushdown' }).press('ArrowDown');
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
  // Reorder the day's exercises by dragging; the order is saved
  await dragOnto(page, 'اسحب لإعادة ترتيب رفرفة جانبي', card(page, 0));
  await expect.poll(() => values(names)).toEqual(['رفرفة جانبي', 'Bench Press', 'Triceps Pushdown']);
  await expect.poll(() => savedOrder(page)).toEqual(['رفرفة جانبي', 'Bench Press', 'Triceps Pushdown']);
  await page.reload();
  await expect.poll(() => values(names)).toEqual(['رفرفة جانبي', 'Bench Press', 'Triceps Pushdown']);
  const lateral = page.getByRole('button', { name: 'اسحب لإعادة ترتيب رفرفة جانبي' });
  await lateral.press('ArrowDown');
  await expect.poll(() => values(names)).toEqual(['Bench Press', 'رفرفة جانبي', 'Triceps Pushdown']);
  await lateral.press('ArrowDown');
  await expect.poll(() => values(names)).toEqual(['Bench Press', 'Triceps Pushdown', 'رفرفة جانبي']);
  // Unfinished workouts are not "previous performance"
  await page.getByRole('button', { name: 'إنهاء التمرين' }).click();
  await expect(page.getByRole('button', { name: /عرض تمرين اليوم/ })).toBeVisible();

  // Rename the library exercise: history stays linked
  await nav(page).getByRole('link', { name: 'تماريني' }).click();
  await page.getByRole('button', { name: 'Bench Press' }).click();
  await page.getByRole('dialog').getByLabel('اسم التمرين').fill('Barbell Bench');
  await page.getByRole('dialog').getByRole('button', { name: 'حفظ' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0); // saved before going offline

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
