import { useLiveQuery } from 'dexie-react-hooks';
import { workoutRepository as repo } from '../db/workoutRepository';
import { todayKey } from '../utils/date';

/** Live queries: they re-run automatically after any write to the tables they read. */

export const useTodayWorkout = () => useLiveQuery(() => repo.getWorkoutByDate(todayKey()), [], null);

export const useLatestSummary = () =>
  useLiveQuery(async () => (await repo.listWorkoutSummaries())[0] ?? null, [], undefined);

export const useWorkoutSummaries = () => useLiveQuery(() => repo.listWorkoutSummaries(), [], undefined);

export const useWorkoutDetail = (id: string) => useLiveQuery(() => repo.getWorkoutDetail(id), [id], undefined);

export const useExerciseNameSuggestions = () =>
  useLiveQuery(() => repo.getExerciseNameSuggestions(), [], [] as string[]);

export const usePreviousPerformance = (name: string, beforeDate: string) =>
  useLiveQuery(() => repo.getPreviousPerformance(name, beforeDate), [name, beforeDate], null);
