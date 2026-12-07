import { useLiveQuery } from 'dexie-react-hooks';
import { workoutRepository as repo } from '../db/workoutRepository';
import { libraryRepository } from '../db/libraryRepository';
import { templateRepository } from '../db/templateRepository';
import { todayKey } from '../utils/date';

/** Live queries: they re-run automatically after any write to the tables they read. */

export const useTodayWorkout = () => useLiveQuery(() => repo.getWorkoutByDate(todayKey()), [], null);

export const useLatestSummary = () =>
  useLiveQuery(async () => (await repo.listWorkoutSummaries())[0] ?? null, [], undefined);

export const useWorkoutSummaries = () => useLiveQuery(() => repo.listWorkoutSummaries(), [], undefined);

export const useWorkoutDetail = (id: string) => useLiveQuery(() => repo.getWorkoutDetail(id), [id], undefined);

export const useInProgressWorkouts = () => useLiveQuery(() => repo.listInProgress(), [], []);

export const useExerciseNameSuggestions = () =>
  useLiveQuery(() => repo.getExerciseNameSuggestions(), [], [] as string[]);

export const usePreviousPerformance = (libraryExerciseId: string | null, name: string, beforeDate: string) =>
  useLiveQuery(
    () => repo.getPreviousPerformance({ libraryExerciseId, name }, beforeDate),
    [libraryExerciseId, name, beforeDate],
    undefined,
  );

export const useLibrary = () => useLiveQuery(() => libraryRepository.list(), [], undefined);

export const useTemplates = () => useLiveQuery(() => templateRepository.list(), [], undefined);

export const useTemplateCounts = () => useLiveQuery(() => templateRepository.countsByTemplate(), [], new Map());

export const useTemplateDetail = (id: string) => useLiveQuery(() => templateRepository.getDetail(id), [id], undefined);

export const useSchedule = () => useLiveQuery(() => templateRepository.getSchedule(), [], undefined);
