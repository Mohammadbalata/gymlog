import { useState, type FormEvent } from 'react';
import { libraryRepository as lib } from '../db/libraryRepository';
import { ValidationError } from '../db/errors';
import { useLibrary } from '../hooks/useWorkoutData';
import { CATEGORIES, type Category, type LibraryExercise } from '../types';
import { cleanExerciseName } from '../utils/validation';
import { Page } from '../components/layout/Page';
import { PageHeader } from '../components/layout/PageHeader';
import { Button } from '../components/common/Button';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { Icon } from '../components/common/Icon';
import { Sheet } from '../components/common/Sheet';
import { CategoryBadge } from '../components/ppl/CategoryBadge';
import { CategoryPicker } from '../components/ppl/CategoryPicker';

const errorText = (e: unknown, fallback: string) => (e instanceof ValidationError ? e.message : fallback);

/** Name + category form, used to add a new exercise and to edit one. */
function ExerciseForm({
  initial,
  submitLabel,
  onSubmit,
  onCancel,
  autoFocus,
}: {
  initial?: { name: string; category: Category };
  submitLabel: string;
  onSubmit: (name: string, category: Category) => Promise<void>;
  onCancel?: () => void;
  autoFocus?: boolean;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [category, setCategory] = useState<Category | null>(initial?.category ?? null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!cleanExerciseName(name)) return setError('اسم التمرين مطلوب');
    if (!category) return setError('اختر التصنيف');
    setBusy(true);
    try {
      await onSubmit(name, category);
      setName('');
      setError(null);
    } catch (err) {
      setError(errorText(err, 'تعذّر الحفظ'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-3">
      <input
        autoFocus={autoFocus}
        dir="auto"
        value={name}
        aria-label="اسم التمرين"
        enterKeyHint="done"
        autoComplete="off"
        placeholder="مثال: بنش برس / Bench Press"
        onChange={(e) => {
          setName(e.target.value);
          setError(null);
        }}
        className={`h-12 w-full rounded-xl border bg-bg px-3 text-lg outline-none ${
          error && !cleanExerciseName(name) ? 'border-danger' : 'border-line focus:border-primary'
        }`}
      />
      <CategoryPicker
        value={category}
        onChange={(c) => {
          setCategory(c);
          setError(null);
        }}
      />
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <div className={onCancel ? 'grid grid-cols-2 gap-3' : ''}>
        {onCancel && <Button onClick={onCancel}>إلغاء</Button>}
        <Button type="submit" variant="primary" className="w-full" disabled={busy}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}

export function ExercisesPage() {
  const library = useLibrary();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<LibraryExercise | null>(null);
  const [deleting, setDeleting] = useState<{ ex: LibraryExercise; templates: number; sessions: number } | null>(null);

  const askDelete = async (ex: LibraryExercise) => {
    const usage = await lib.usage(ex.id);
    setEditing(null);
    setDeleting({ ex, ...usage });
  };

  return (
    <>
      <PageHeader title="تماريني" subtitle={library ? `${library.length} تمرين` : undefined} />
      <Page>
        {adding ? (
          <section className="rounded-3xl border border-primary/40 bg-card p-4">
            <h2 className="mb-3 text-sm text-muted">تمرين جديد</h2>
            <ExerciseForm
              autoFocus
              submitLabel="إضافة"
              onCancel={() => setAdding(false)}
              onSubmit={async (name, category) => {
                await lib.create(name, category);
              }}
            />
          </section>
        ) : (
          <Button variant="primary" className="w-full text-lg" onClick={() => setAdding(true)}>
            <Icon name="plus" />
            إضافة تمرين
          </Button>
        )}

        {library?.length === 0 && !adding && (
          <p className="mt-6 rounded-3xl border border-dashed border-line p-6 text-center leading-relaxed text-muted">
            مكتبتك فارغة. أضف تمارينك (بالعربية أو الإنجليزية) وصنّفها PUSH أو PULL أو LEGS، ثم استخدمها في القوالب.
          </p>
        )}

        {CATEGORIES.map((cat) => {
          const items = library?.filter((e) => e.category === cat) ?? [];
          if (!items.length) return null;
          return (
            <section key={cat} className="mt-6">
              <h2 className="mb-2 flex items-center gap-2 px-1 text-sm font-semibold text-muted">
                <CategoryBadge plan={cat} />
                <span className="num">{items.length}</span>
              </h2>
              <ul className="divide-y divide-line overflow-hidden rounded-3xl border border-line bg-card">
                {items.map((ex) => (
                  <li key={ex.id}>
                    <button
                      onClick={() => setEditing(ex)}
                      className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-start active:bg-card-2"
                    >
                      <bdi className="min-w-0 flex-1 truncate">{ex.name}</bdi>
                      <Icon name="edit" size={18} className="shrink-0 text-muted" />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </Page>

      <Sheet open={!!editing} title="تعديل التمرين" onClose={() => setEditing(null)}>
        {editing && (
          <>
            <ExerciseForm
              key={editing.id}
              initial={editing}
              submitLabel="حفظ"
              onSubmit={async (name, category) => {
                await lib.update(editing.id, name, category);
                setEditing(null);
              }}
            />
            <p className="mt-3 text-xs leading-relaxed text-muted">
              تغيير الاسم يظهر في القوالب فوراً. التمارين المسجّلة سابقاً تحتفظ بالاسم الذي سُجّلت به، ويبقى أداؤك السابق مرتبطاً بالتمرين.
            </p>
            <Button variant="danger" className="mt-4 w-full" onClick={() => void askDelete(editing)}>
              <Icon name="trash" size={20} />
              حذف من تماريني
            </Button>
          </>
        )}
      </Sheet>

      <ConfirmDialog
        open={!!deleting}
        title="حذف التمرين من تماريني؟"
        message={
          deleting && (
            <>
              <bdi className="font-semibold text-fg">{deleting.ex.name}</bdi>
              {deleting.templates > 0 && ` سيُزال من ${deleting.templates} قالب.`}
              <br />
              سجلّ تمارينك السابقة لن يُحذف{deleting.sessions > 0 && ` (${deleting.sessions} جلسة مسجّلة)`}.
            </>
          )
        }
        confirmLabel="حذف"
        danger
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          const id = deleting?.ex.id;
          setDeleting(null);
          if (id) void lib.remove(id);
        }}
      />
    </>
  );
}
