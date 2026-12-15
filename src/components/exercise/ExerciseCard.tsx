import { memo, useEffect, useState } from 'react';
import type { ExerciseWithSets } from '../../types';
import { workoutRepository as repo } from '../../db/workoutRepository';
import { usePreviousPerformance } from '../../hooks/useWorkoutData';
import { prepareRestSound, startRest } from '../../utils/restTimer';
import { todayKey } from '../../utils/date';
import { cleanExerciseName, formatWeight } from '../../utils/validation';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { Icon } from '../common/Icon';
import type { DragHandleProps } from '../common/SortableList';
import { SetRow } from './SetRow';
import { DraftSetRow } from './DraftSetRow';
import { PreviousPerformanceHint } from './PreviousPerformanceHint';

interface Props {
  exercise: ExerciseWithSets;
  workoutDate: string;
  /** Open the first-set entry row immediately (right after the exercise is created). */
  startAdding?: boolean;
  /** Drag handle for reordering the session's exercises; no handle when absent. */
  dragHandle?: DragHandleProps;
  dragging?: boolean;
}

export const ExerciseCard = memo(function ExerciseCard({ exercise, workoutDate, startAdding, dragHandle, dragging }: Props) {
  const [name, setName] = useState(exercise.name);
  const [drafting, setDrafting] = useState(!!startAdding && exercise.sets.length === 0);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const previous = usePreviousPerformance(exercise.libraryExerciseId, exercise.name, workoutDate);
  const { sets } = exercise;

  useEffect(() => setName(exercise.name), [exercise.name]);

  const nameInvalid = cleanExerciseName(name) === null;

  const commitName = () => {
    const clean = cleanExerciseName(name);
    if (!clean) setName(exercise.name); // empty names are never saved
    else if (clean !== exercise.name) void repo.renameExercise(exercise.id, clean);
  };

  // Only today's session starts the rest timer; editing an old workout does not.
  const restAfterSet = () => {
    if (workoutDate === todayKey()) startRest();
  };

  // Fast path: a new set copies today's previous set, so usually only one number
  // changes. The first set starts empty, with last time's numbers as placeholders
  // only: previous performance is never written into today's workout.
  const addSet = () => {
    const last = sets[sets.length - 1];
    prepareRestSound(); // must run inside the tap for sound to be allowed later
    if (last) void repo.addSet(exercise.id, last.weight, last.reps).then(restAfterSet);
    else setDrafting(true);
  };

  const prevSet = previous?.sets[sets.length];
  const hint = prevSet ? { weight: formatWeight(prevSet.weight), reps: String(prevSet.reps) } : undefined;

  const remove = () => (sets.length ? setConfirmDelete(true) : void repo.deleteExercise(exercise.id));

  return (
    <section className={`rounded-3xl border bg-card p-4 ${dragging ? 'border-primary' : 'border-line'}`}>
      <div className="flex items-center gap-2">
        {dragHandle && (
          <button
            {...dragHandle}
            data-drag-handle
            aria-label={`اسحب لإعادة ترتيب ${exercise.name}`}
            className="-ms-2 flex h-11 w-9 shrink-0 items-center justify-center rounded-xl text-muted active:bg-card-2"
          >
            <Icon name="grip" size={20} strokeWidth={3} />
          </button>
        )}
        <input
          value={name}
          dir="auto"
          aria-label="اسم التمرين"
          aria-invalid={nameInvalid || undefined}
          enterKeyHint="done"
          onChange={(e) => setName(e.target.value)}
          onBlur={commitName}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          className={`h-11 min-w-0 flex-1 rounded-xl border bg-transparent px-2 text-lg font-bold outline-none focus:bg-bg ${
            nameInvalid ? 'border-danger' : 'border-transparent focus:border-line'
          }`}
        />
        <button
          onClick={remove}
          aria-label="حذف التمرين"
          className="flex size-11 shrink-0 items-center justify-center rounded-full text-muted active:bg-danger/15 active:text-danger"
        >
          <Icon name="trash" size={20} />
        </button>
      </div>

      <PreviousPerformanceHint previous={previous} />

      {(sets.length > 0 || drafting) && (
        <div className="mt-3 space-y-2">
          <div className="grid grid-cols-[2.5rem_1fr_1fr_2.75rem] gap-2 text-center text-xs text-muted">
            <span>المجموعة</span>
            <span>الوزن (كغ)</span>
            <span>التكرارات</span>
            <span />
          </div>
          {sets.map((s) => (
            <SetRow key={s.id} set={s} />
          ))}
          {drafting && (
            <DraftSetRow
              setNumber={sets.length + 1}
              hint={hint}
              onCancel={() => setDrafting(false)}
              onSave={async (w, r) => {
                prepareRestSound();
                await repo.addSet(exercise.id, w, r);
                setDrafting(false);
                restAfterSet();
              }}
            />
          )}
        </div>
      )}

      {!drafting && (
        <button
          onClick={addSet}
          className="mt-3 flex h-12 w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-line text-primary active:bg-card-2"
        >
          <Icon name="plus" size={20} />
          إضافة مجموعة
        </button>
      )}

      <ConfirmDialog
        open={confirmDelete}
        title="حذف التمرين؟"
        message={
          <>
            سيتم حذف <bdi className="font-semibold text-fg">{exercise.name}</bdi> مع {sets.length} مجموعة.
          </>
        }
        confirmLabel="حذف"
        danger
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => {
          setConfirmDelete(false);
          void repo.deleteExercise(exercise.id);
        }}
      />
    </section>
  );
});
