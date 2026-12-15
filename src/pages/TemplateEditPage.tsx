import { useEffect, useMemo, useState } from 'react';
import { templateRepository as tpl } from '../db/templateRepository';
import { libraryRepository as lib } from '../db/libraryRepository';
import { ValidationError } from '../db/errors';
import { useLibrary, useSchedule, useTemplateDetail } from '../hooks/useWorkoutData';
import { goBack, navigate } from '../hooks/useHashRoute';
import type { LibraryExercise, WorkoutTemplate } from '../types';
import { WEEK_ORDER, WEEKDAY_NAMES } from '../domain/schedule';
import { cleanExerciseName } from '../utils/validation';
import { Page } from '../components/layout/Page';
import { PageHeader } from '../components/layout/PageHeader';
import { Button } from '../components/common/Button';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { Icon } from '../components/common/Icon';
import { Sheet } from '../components/common/Sheet';
import { SortableList } from '../components/common/SortableList';
import { CategoryBadge } from '../components/ppl/CategoryBadge';
import { CategoryPicker } from '../components/ppl/CategoryPicker';

/** Library picker: tap to add; can also create a new library exercise inline. */
function ExercisePicker({
  template,
  included,
  onClose,
}: {
  template: WorkoutTemplate;
  included: Set<string>;
  onClose: () => void;
}) {
  const library = useLibrary();
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const q = query.trim().toLocaleLowerCase();

  const { same, other } = useMemo(() => {
    const match = (e: LibraryExercise) => !q || e.name.toLocaleLowerCase().includes(q);
    const all = (library ?? []).filter(match);
    return { same: all.filter((e) => e.category === template.category), other: all.filter((e) => e.category !== template.category) };
  }, [library, q, template.category]);

  const exact = library?.some((e) => e.name.toLocaleLowerCase() === q);
  const add = (id: string) => void tpl.addExercise(template.id, id);

  const createAndAdd = async () => {
    const name = cleanExerciseName(query);
    if (!name) return;
    try {
      const ex = await lib.create(name, template.category);
      await tpl.addExercise(template.id, ex.id);
      setQuery('');
    } catch (e) {
      setError(e instanceof ValidationError ? e.message : 'تعذّر الحفظ');
    }
  };

  const row = (e: LibraryExercise) => {
    const on = included.has(e.id);
    return (
      <li key={e.id}>
        <button
          onClick={() => add(e.id)}
          className="flex min-h-12 w-full items-center gap-3 rounded-xl px-2 text-start active:bg-card-2"
        >
          <span className={`flex size-8 shrink-0 items-center justify-center rounded-full ${on ? 'bg-primary/15 text-primary' : 'bg-card-2 text-muted'}`}>
            <Icon name={on ? 'check' : 'plus'} size={16} />
          </span>
          <bdi className="min-w-0 flex-1 truncate">{e.name}</bdi>
          {e.category !== template.category && <CategoryBadge plan={e.category} />}
        </button>
      </li>
    );
  };

  return (
    <Sheet open title="إضافة تمارين" onClose={onClose}>
      <input
        dir="auto"
        value={query}
        aria-label="بحث أو اسم تمرين جديد"
        placeholder="ابحث أو اكتب اسم تمرين جديد"
        autoComplete="off"
        enterKeyHint="done"
        onChange={(e) => {
          setQuery(e.target.value);
          setError(null);
        }}
        onKeyDown={(e) => e.key === 'Enter' && !exact && void createAndAdd()}
        className="h-12 w-full rounded-xl border border-line bg-bg px-3 text-lg outline-none focus:border-primary"
      />
      {error && <p className="mt-2 text-sm text-danger">{error}</p>}
      {q && !exact && (
        <button
          onClick={() => void createAndAdd()}
          className="mt-3 flex min-h-12 w-full items-center gap-3 rounded-xl border border-dashed border-primary/50 px-3 text-start text-primary active:bg-card-2"
        >
          <Icon name="plus" size={18} />
          <span className="min-w-0 flex-1 truncate">
            إنشاء «<bdi>{query.trim()}</bdi>» وإضافته
          </span>
          <CategoryBadge plan={template.category} />
        </button>
      )}
      <ul className="mt-3 space-y-1">{same.map(row)}</ul>
      {other.length > 0 && (
        <>
          <h3 className="mb-1 mt-4 px-2 text-xs font-semibold text-muted">تصنيفات أخرى</h3>
          <ul className="space-y-1">{other.map(row)}</ul>
        </>
      )}
      {library?.length === 0 && !q && (
        <p className="mt-4 text-center text-sm text-muted">لا توجد تمارين في «تماريني» بعد. اكتب اسماً لإنشاء أول تمرين.</p>
      )}
      <Button variant="primary" className="mt-4 w-full" onClick={onClose}>
        تم
      </Button>
    </Sheet>
  );
}

export function TemplateEditPage({ id }: { id: string }) {
  const detail = useTemplateDetail(id);
  const schedule = useSchedule();
  const [name, setName] = useState('');
  const [picking, setPicking] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (detail) setName(detail.template.name);
  }, [detail?.template.name]);

  if (detail === undefined) return null;
  if (detail === null) {
    return (
      <>
        <PageHeader title="القالب غير موجود" onBack={() => navigate('/templates')} />
        <Page>
          <p className="text-muted">ربما تم حذف هذا القالب.</p>
        </Page>
      </>
    );
  }

  const { template, items } = detail;
  const nameInvalid = cleanExerciseName(name) === null;
  const days = new Set((schedule ?? []).filter((d) => d.templateId === id).map((d) => d.weekday));
  const included = new Set(items.map((i) => i.item.exerciseId));

  const commitName = () => {
    const clean = cleanExerciseName(name);
    if (!clean) setName(template.name);
    else if (clean !== template.name) void tpl.rename(id, clean);
  };

  const toggleDay = (weekday: number) => {
    const next = new Set(days);
    if (next.has(weekday)) next.delete(weekday);
    else next.add(weekday);
    void tpl.setTemplateDays(id, [...next]);
  };

  return (
    <>
      <PageHeader
        title={template.name}
        subtitle="تعديل القالب"
        onBack={() => goBack('/templates')}
        actions={
          <button
            onClick={async () => {
              const copy = await tpl.duplicate(id);
              navigate(`/templates/${copy.id}`);
            }}
            aria-label="نسخ القالب"
            className="flex size-11 items-center justify-center rounded-full text-muted active:bg-card-2"
          >
            <Icon name="copy" />
          </button>
        }
      />
      <Page>
        <section className="space-y-3 rounded-3xl border border-line bg-card p-4">
          <label className="block text-sm text-muted">
            اسم القالب
            <input
              value={name}
              dir="auto"
              aria-invalid={nameInvalid || undefined}
              enterKeyHint="done"
              onChange={(e) => setName(e.target.value)}
              onBlur={commitName}
              onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
              className={`mt-2 h-12 w-full rounded-xl border bg-bg px-3 text-lg font-bold text-fg outline-none ${
                nameInvalid ? 'border-danger' : 'border-line focus:border-primary'
              }`}
            />
          </label>
          <CategoryPicker value={template.category} onChange={(c) => void tpl.setCategory(id, c)} />
        </section>

        <section className="mt-6">
          <h2 className="mb-2 px-1 text-sm font-semibold text-muted">أيام هذا القالب</h2>
          <div className="grid grid-cols-7 gap-1.5" role="group" aria-label="أيام هذا القالب">
            {WEEK_ORDER.map((wd) => {
              const on = days.has(wd);
              return (
                <button
                  key={wd}
                  aria-pressed={on}
                  onClick={() => toggleDay(wd)}
                  className={`flex h-12 items-center justify-center rounded-xl border text-[13px] ${
                    on ? 'border-primary bg-primary/10 font-semibold text-primary' : 'border-line bg-card text-muted active:bg-card-2'
                  }`}
                >
                  {WEEKDAY_NAMES[wd].replace('ال', '')}
                </button>
              );
            })}
          </div>
          <p className="mt-2 px-1 text-xs text-muted">اختيار يوم هنا يستبدل أي قالب آخر في ذلك اليوم. إلغاء اليوم يجعله يوم راحة.</p>
        </section>

        <section className="mt-6">
          <h2 className="mb-2 px-1 text-sm font-semibold text-muted">
            التمارين <span className="num">({items.length})</span>
          </h2>
          {items.length === 0 && (
            <p className="mb-3 rounded-3xl border border-dashed border-line p-6 text-center text-muted">
              أضف تمارين من «تماريني» بالترتيب الذي تؤديها به.
            </p>
          )}
          <SortableList
            as="ol"
            className="space-y-2"
            items={items}
            getId={({ item }) => item.id}
            onReorder={(ids) => tpl.reorderItems(id, ids)}
            renderItem={({ item, exercise }, i, handle, dragging) => (
              <div
                className={`flex min-h-14 items-center gap-1 rounded-2xl border bg-card pe-1 ${
                  dragging ? 'border-primary' : 'border-line'
                }`}
              >
                <button
                  {...handle}
                  data-drag-handle
                  aria-label={`اسحب لإعادة ترتيب ${exercise?.name ?? 'التمرين'}`}
                  className="flex h-14 w-11 shrink-0 items-center justify-center rounded-s-2xl text-muted active:bg-card-2"
                >
                  <Icon name="grip" size={20} strokeWidth={3} />
                </button>
                <span className="num w-5 shrink-0 text-center font-semibold text-muted">{i + 1}</span>
                <bdi className={`min-w-0 flex-1 truncate ps-1 ${exercise ? '' : 'text-muted italic'}`}>
                  {exercise?.name ?? 'تمرين محذوف'}
                </bdi>
                <button
                  onClick={() => void tpl.removeItem(item.id)}
                  aria-label={`إزالة ${exercise?.name ?? ''} من القالب`}
                  className="flex size-11 items-center justify-center rounded-full text-muted active:bg-danger/15 active:text-danger"
                >
                  <Icon name="close" size={20} />
                </button>
              </div>
            )}
          />
          {items.length > 1 && (
            <p className="mt-2 px-1 text-xs text-muted">اسحب من المقبض لتغيير ترتيب التمارين.</p>
          )}
          <Button variant="primary" className="mt-3 w-full text-lg" onClick={() => setPicking(true)}>
            <Icon name="plus" />
            إضافة تمرين للقالب
          </Button>
        </section>

        <p className="mt-6 px-1 text-xs leading-relaxed text-muted">
          التعديلات تُحفظ تلقائياً. تعديل القالب لا يغيّر التمارين المسجّلة سابقاً.
        </p>

        <Button variant="danger" className="mt-4 w-full" onClick={() => setConfirmDelete(true)}>
          <Icon name="trash" size={20} />
          حذف القالب
        </Button>
      </Page>

      {picking && <ExercisePicker template={template} included={included} onClose={() => setPicking(false)} />}

      <ConfirmDialog
        open={confirmDelete}
        title="حذف القالب؟"
        message={
          <>
            سيتم حذف <bdi className="font-semibold text-fg">{template.name}</bdi>
            {days.size > 0 && ' وإزالته من أيام الجدول'}. التمارين المسجّلة سابقاً لن تتأثر.
          </>
        }
        confirmLabel="حذف"
        danger
        onCancel={() => setConfirmDelete(false)}
        onConfirm={async () => {
          setConfirmDelete(false);
          await tpl.remove(id);
          navigate('/templates');
        }}
      />
    </>
  );
}
