import { db as defaultDb, type GymLogDB } from './database';
import type { Category, LibraryExercise } from '../types';
import { isCategory } from '../domain/schedule';
import { newId } from '../utils/id';
import { cleanExerciseName } from '../utils/validation';
import { ValidationError } from './errors';

/**
 * "My Exercises". Session history never depends on this table for its data: sessions
 * keep a name snapshot and the stable id, so renaming or deleting here never changes
 * or removes recorded workouts.
 */
export function createLibraryRepository(db: GymLogDB) {
  async function assertUniqueName(name: string, exceptId?: string) {
    const clash = await db.libraryExercises.where('name').equalsIgnoreCase(name).first();
    if (clash && clash.id !== exceptId) throw new ValidationError(`«${clash.name}» موجود في تماريني بالفعل`);
  }

  function validate(rawName: string, category: unknown): { name: string; category: Category } {
    const name = cleanExerciseName(rawName);
    if (!name) throw new ValidationError('اسم التمرين مطلوب');
    if (!isCategory(category)) throw new ValidationError('اختر التصنيف');
    return { name, category };
  }

  return {
    list: () => db.libraryExercises.toArray().then(sortByName),

    get: (id: string) => db.libraryExercises.get(id),

    findByName: (name: string) => db.libraryExercises.where('name').equalsIgnoreCase(name.trim()).first(),

    async create(rawName: string, category: Category): Promise<LibraryExercise> {
      const v = validate(rawName, category);
      return db.transaction('rw', db.libraryExercises, async () => {
        await assertUniqueName(v.name);
        const now = Date.now();
        const ex: LibraryExercise = { id: newId(), ...v, createdAt: now, updatedAt: now };
        await db.libraryExercises.add(ex);
        return ex;
      });
    },

    /** Templates show the new name at once; recorded sessions keep the name they were logged with. */
    async update(id: string, rawName: string, category: Category): Promise<void> {
      const v = validate(rawName, category);
      await db.transaction('rw', db.libraryExercises, async () => {
        if (!(await db.libraryExercises.get(id))) throw new ValidationError('التمرين غير موجود');
        await assertUniqueName(v.name, id);
        await db.libraryExercises.update(id, { ...v, updatedAt: Date.now() });
      });
    },

    /** How many templates use the exercise, so the UI can warn before deleting. */
    async usage(id: string): Promise<{ templates: number; sessions: number }> {
      const [items, sessions] = await Promise.all([
        db.templateExercises.where('exerciseId').equals(id).toArray(),
        db.exercises.where('libraryExerciseId').equals(id).count(),
      ]);
      return { templates: new Set(items.map((i) => i.templateId)).size, sessions };
    },

    /**
     * Removes the exercise from the library and from templates. Workout history is not
     * touched: session entries keep their name snapshot, sets and libraryExerciseId.
     */
    async remove(id: string): Promise<void> {
      await db.transaction('rw', db.libraryExercises, db.templateExercises, db.templates, async () => {
        const items = await db.templateExercises.where('exerciseId').equals(id).toArray();
        await db.templateExercises.bulkDelete(items.map((i) => i.id));
        const now = Date.now();
        for (const templateId of new Set(items.map((i) => i.templateId))) {
          await db.templates.update(templateId, { updatedAt: now });
        }
        await db.libraryExercises.delete(id);
      });
    },
  };
}

const collator = new Intl.Collator(['ar', 'en'], { sensitivity: 'base', numeric: true });
export const sortByName = <T extends { name: string }>(list: T[]) => list.sort((a, b) => collator.compare(a.name, b.name));

export type LibraryRepository = ReturnType<typeof createLibraryRepository>;
export const libraryRepository = createLibraryRepository(defaultDb);
