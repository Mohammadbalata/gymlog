import { useState } from 'react';
import { workoutRepository as repo, ValidationError } from '../db/workoutRepository';
import { useWorkoutDetail } from '../hooks/useWorkoutData';
import { goBack, navigate } from '../hooks/useHashRoute';
import { formatDateLong, todayKey } from '../utils/date';
import { Page } from '../components/layout/Page';
import { PageHeader } from '../components/layout/PageHeader';
import { Button } from '../components/common/Button';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { Icon } from '../components/common/Icon';
import { SortableList } from '../components/common/SortableList';
import { ExerciseCard } from '../components/exercise/ExerciseCard';
import { AddExerciseForm } from '../components/workout/AddExerciseForm';
import { CategoryBadge } from '../components/ppl/CategoryBadge';

export function WorkoutPage({ id }: { id: string }) {
  const detail = useWorkoutDetail(id);
  const [justAdded, setJustAdded] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [dateError, setDateError] = useState<string | null>(null);

  if (detail === undefined) return null; // first IndexedDB read: a few ms
  if (detail === null) {
    return (
      <>
        <PageHeader title="التمرين غير موجود" onBack={() => navigate('/')} />
        <Page>
          <p className="text-muted">ربما تم حذف هذا التمرين.</p>
        </Page>
      </>
    );
  }

  const { workout, exercises } = detail;
  const setCount = exercises.reduce((n, e) => n + e.sets.length, 0);

  const changeDate = async (date: string) => {
    setDateError(null);
    if (!date || date === workout.date) return;
    try {
      await repo.changeWorkoutDate(workout.id, date);
    } catch (e) {
      setDateError(e instanceof ValidationError ? e.message : 'تعذّر تغيير التاريخ');
    }
  };

  return (
    <>
      <PageHeader
        title={workout.date === todayKey() ? 'تمرين اليوم' : 'تمرين'}
        subtitle={formatDateLong(workout.date)}
        onBack={() => goBack('/')}
        actions={
          <label className="relative flex size-11 items-center justify-center rounded-full text-muted active:bg-card-2">
            <Icon name="calendar" />
            <span className="sr-only">تغيير التاريخ</span>
            <input
              type="date"
              value={workout.date}
              max={todayKey()}
              onChange={(e) => void changeDate(e.target.value)}
              className="absolute inset-0 opacity-0"
            />
          </label>
        }
      />
      <Page>
        {dateError && (
          <p role="alert" className="mb-3 rounded-2xl bg-danger/10 p-3 text-sm text-danger">
            {dateError}
          </p>
        )}

        <div className="mb-3 flex min-h-11 items-center gap-2">
          {workout.categorySnapshot && <CategoryBadge plan={workout.categorySnapshot} />}
          <bdi className="min-w-0 flex-1 truncate font-semibold">{workout.templateNameSnapshot ?? 'تمرين حر'}</bdi>
          {workout.status === 'completed' ? (
            <>
              <span className="flex items-center gap-1 text-sm text-primary">
                <Icon name="check" size={16} /> مكتمل
              </span>
              <button
                onClick={() => void repo.reopenWorkout(workout.id)}
                className="h-11 rounded-full px-3 text-sm text-muted active:bg-card-2"
              >
                إعادة فتح
              </button>
            </>
          ) : (
            <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs text-amber-300">قيد التنفيذ</span>
          )}
        </div>

        <SortableList
          className="space-y-3"
          items={exercises}
          getId={(ex) => ex.id}
          onReorder={(ids) => repo.reorderExercises(workout.id, ids)}
          renderItem={(ex, _i, handle, dragging) => (
            <ExerciseCard
              exercise={ex}
              workoutDate={workout.date}
              startAdding={ex.id === justAdded}
              dragHandle={exercises.length > 1 ? handle : undefined}
              dragging={dragging}
            />
          )}
        />

        {exercises.length === 0 && (
          <p className="mb-4 rounded-3xl border border-dashed border-line p-6 text-center text-muted">
            أضف أول تمرين للبدء. يتم الحفظ تلقائياً.
          </p>
        )}

        <div className="mt-4">
          <AddExerciseForm
            onAdd={async (name) => {
              const ex = await repo.addExercise(workout.id, name);
              setJustAdded(ex.id);
            }}
          />
        </div>

        <div className="mt-8 flex items-center justify-between text-sm text-muted">
          <span className="num">
            التمارين: {exercises.length} · المجموعات: {setCount}
          </span>
          <span className="flex items-center gap-1 text-primary">
            <Icon name="check" size={16} /> محفوظ تلقائياً
          </span>
        </div>

        {workout.status === 'in_progress' && (
          <Button
            variant="primary"
            className="mt-6 w-full text-lg"
            onClick={async () => {
              await repo.completeWorkout(workout.id);
              navigate('/');
            }}
          >
            <Icon name="check" />
            إنهاء التمرين
          </Button>
        )}

        <Button variant="danger" className="mt-6 w-full" onClick={() => setConfirmDelete(true)}>
          <Icon name="trash" size={20} />
          حذف هذا التمرين
        </Button>
      </Page>

      <ConfirmDialog
        open={confirmDelete}
        title="حذف التمرين بالكامل؟"
        message={`سيتم حذف تمرين ${formatDateLong(workout.date)} مع ${exercises.length} تمارين و${setCount} مجموعة. لا يمكن التراجع.`}
        confirmLabel="حذف"
        danger
        onCancel={() => setConfirmDelete(false)}
        onConfirm={async () => {
          setConfirmDelete(false);
          await repo.deleteWorkout(workout.id);
          navigate('/history');
        }}
      />
    </>
  );
}
