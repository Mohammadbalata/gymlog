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
import { ExerciseCard } from '../components/exercise/ExerciseCard';
import { AddExerciseForm } from '../components/workout/AddExerciseForm';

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

        <div className="space-y-3">
          {exercises.map((ex) => (
            <ExerciseCard key={ex.id} exercise={ex} workoutDate={workout.date} startAdding={ex.id === justAdded} />
          ))}
        </div>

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
