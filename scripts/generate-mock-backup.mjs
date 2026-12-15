// Generates a GymLog backup file full of realistic mock data, for restoring in the app
// (Settings → استعادة). Usage: node scripts/generate-mock-backup.mjs [weeks] [outFile]
import { randomUUID } from 'node:crypto';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const WEEKS = Number(process.argv[2] ?? 8);
const OUT = process.argv[3] ?? 'mock/gymlog-mock-backup.json';

// Same plan as src/domain/schedule.ts (0 = Sunday).
const PLAN = { 6: 'PUSH', 0: 'PULL', 1: 'LEGS', 2: 'REST', 3: 'PUSH', 4: 'PULL', 5: 'REST' };

// [name, start weight kg, weekly increase kg, rep range]
const LIBRARY = {
  PUSH: [
    ['Bench Press', 60, 2.5, [6, 8]],
    ['Incline Dumbbell Press', 22, 1, [8, 10]],
    ['Overhead Press', 35, 1.25, [6, 8]],
    ['Lateral Raise', 8, 0.5, [12, 15]],
    ['Triceps Pushdown', 25, 1.25, [10, 12]],
  ],
  PULL: [
    ['Deadlift', 100, 5, [4, 6]],
    ['Pull Up', 0, 0, [6, 10]],
    ['Barbell Row', 55, 2.5, [8, 10]],
    ['Face Pull', 20, 1, [12, 15]],
    ['Barbell Curl', 25, 1.25, [8, 12]],
  ],
  LEGS: [
    ['Squat', 80, 2.5, [5, 8]],
    ['Romanian Deadlift', 70, 2.5, [8, 10]],
    ['Leg Press', 140, 5, [10, 12]],
    ['Leg Curl', 35, 1.25, [10, 12]],
    ['Calf Raise', 60, 2.5, [12, 15]],
  ],
};
const TEMPLATE_NAMES = { PUSH: 'Push Day', PULL: 'Pull Day', LEGS: 'Legs Day' };

const pad = (n) => String(n).padStart(2, '0');
const dateKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const rand = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const round = (w) => Math.round(w / 1.25) * 1.25; // plate-friendly

const today = new Date();
today.setHours(0, 0, 0, 0);
const start = new Date(today);
start.setDate(start.getDate() - WEEKS * 7);
const t0 = start.getTime() - 86400000; // library/templates created the day before

const libraryExercises = [];
const templates = [];
const templateExercises = [];
const libByCat = {};
for (const cat of ['PUSH', 'PULL', 'LEGS']) {
  const tpl = { id: randomUUID(), name: TEMPLATE_NAMES[cat], category: cat, createdAt: t0, updatedAt: t0 };
  templates.push(tpl);
  libByCat[cat] = LIBRARY[cat].map(([name, base, inc, reps], i) => {
    const lib = { id: randomUUID(), name, category: cat, createdAt: t0, updatedAt: t0 };
    libraryExercises.push(lib);
    templateExercises.push({ id: randomUUID(), templateId: tpl.id, exerciseId: lib.id, order: i + 1 });
    return { lib, base, inc, reps };
  });
}
const tplByCat = Object.fromEntries(templates.map((t) => [t.category, t]));
const schedule = Object.entries(PLAN).map(([wd, plan]) => ({
  weekday: Number(wd),
  plan,
  templateId: plan === 'REST' ? null : tplByCat[plan].id,
}));

const workouts = [];
const exercises = [];
const sets = [];
// Up to yesterday: today is left free so the app can start today's workout.
for (let d = new Date(start); d < today; d.setDate(d.getDate() + 1)) {
  const plan = PLAN[d.getDay()];
  if (plan === 'REST' || Math.random() < 0.08) continue; // occasional missed day
  const week = Math.floor((d - start) / (7 * 86400000));
  const startedAt = new Date(d).setHours(rand(17, 19), rand(0, 59));
  let clock = startedAt;
  const w = {
    id: randomUUID(),
    date: dateKey(d),
    status: 'completed',
    startedAt,
    completedAt: 0,
    templateId: tplByCat[plan].id,
    templateNameSnapshot: tplByCat[plan].name,
    categorySnapshot: plan,
    createdAt: startedAt,
    updatedAt: 0,
  };
  libByCat[plan].forEach(({ lib, base, inc, reps }, i) => {
    clock += 60000;
    const ex = { id: randomUUID(), workoutId: w.id, name: lib.name, libraryExerciseId: lib.id, order: i + 1, createdAt: clock };
    exercises.push(ex);
    const top = round(base + inc * week);
    const nSets = i === 0 ? 4 : 3;
    for (let s = 1; s <= nSets; s++) {
      clock += rand(120, 210) * 1000;
      const r = Math.max(1, rand(reps[0], reps[1]) - (s === nSets ? rand(0, 2) : 0));
      sets.push({ id: randomUUID(), exerciseId: ex.id, weight: top, reps: r, setNumber: s, createdAt: clock, updatedAt: clock });
    }
  });
  w.completedAt = w.updatedAt = clock + 60000;
  workouts.push(w);
}

const backup = {
  app: 'gymlog',
  schemaVersion: 2,
  exportedAt: new Date().toISOString(),
  workouts,
  exercises,
  sets,
  libraryExercises,
  templates,
  templateExercises,
  schedule,
};
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify(backup, null, 2));
console.log(`${OUT}: ${workouts.length} workouts, ${exercises.length} exercises, ${sets.length} sets`);
