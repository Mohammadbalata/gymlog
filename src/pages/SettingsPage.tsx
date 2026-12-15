import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/database';
import { backupService, BackupValidationError, parseBackupText } from '../db/backupService';
import type { BackupFile } from '../types';
import { saveBackupFile } from '../utils/backupFile';
import { formatTimestamp } from '../utils/date';
import { checkForUpdate, reloadApp } from '../utils/appUpdate';
import { REST_OPTIONS, setRestSeconds, useRestSeconds } from '../utils/restTimer';
import { getLastBackupAt, isStoragePersisted, requestPersistentStorage, setLastBackupAt } from '../utils/storage';
import { Page } from '../components/layout/Page';
import { PageHeader } from '../components/layout/PageHeader';
import { Button } from '../components/common/Button';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { Icon } from '../components/common/Icon';

type Notice = { kind: 'ok' | 'error'; text: string } | null;

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-6 first:mt-0">
      <h2 className="mb-2 px-1 text-sm font-semibold text-muted">{title}</h2>
      <div className="rounded-3xl border border-line bg-card p-4">{children}</div>
    </section>
  );
}

type UpdateState = 'idle' | 'checking' | 'updating' | 'latest' | 'offline' | 'error';

/** Checks for a newer deployed version and reloads into it. */
function UpdateSection() {
  const [state, setState] = useState<UpdateState>('idle');

  const run = async () => {
    setState('checking');
    try {
      const result = await checkForUpdate();
      if (result === 'updated') {
        setState('updating');
        reloadApp();
      } else if (result === 'latest') setState('latest');
      else if (result === 'offline') setState('offline');
      else setState('error');
    } catch {
      setState('error');
    }
  };

  const busy = state === 'checking' || state === 'updating';
  const message: Partial<Record<UpdateState, { text: string; ok: boolean }>> = {
    latest: { text: 'أنت تستخدم آخر إصدار ✓', ok: true },
    offline: { text: 'لا يوجد اتصال بالإنترنت. اتصل وحاول مرة أخرى.', ok: false },
    error: { text: 'تعذّر التحديث. حاول مرة أخرى لاحقاً.', ok: false },
  };
  const note = message[state];

  return (
    <Section title="التحديثات">
      <Button variant="primary" className="w-full" onClick={() => void run()} disabled={busy}>
        <Icon name="refresh" size={20} className={busy ? 'animate-spin' : undefined} />
        {state === 'checking' ? 'جارٍ البحث عن تحديث…' : state === 'updating' ? 'جارٍ التحديث…' : 'تحديث التطبيق'}
      </Button>
      <p role="status" className={`mt-3 text-sm ${note ? (note.ok ? 'text-primary' : 'text-danger') : 'text-muted'}`}>
        {note?.text ?? 'يبحث عن إصدار أحدث ويثبّته فوراً. بياناتك لا تتأثر.'}
      </p>
    </Section>
  );
}

/** Rest timer length; 0 turns it off. */
function RestSection() {
  const current = useRestSeconds();
  return (
    <Section title="مؤقت الراحة">
      <div className="grid grid-cols-5 gap-1.5" role="radiogroup" aria-label="مدة الراحة">
        {REST_OPTIONS.map((s) => {
          const on = current === s;
          return (
            <button
              key={s}
              role="radio"
              aria-checked={on}
              onClick={() => setRestSeconds(s)}
              className={`num flex h-12 items-center justify-center rounded-xl border text-sm ${
                on ? 'border-primary bg-primary/10 font-semibold text-primary' : 'border-line bg-bg text-muted active:bg-card-2'
              }`}
            >
              {s === 0 ? 'إيقاف' : `${s} ث`}
            </button>
          );
        })}
      </div>
      <p className="mt-3 text-xs leading-relaxed text-muted">
        يبدأ تلقائياً بعد حفظ كل مجموعة في تمرين اليوم، ويهتز ويصدر صوتاً عند الانتهاء. يمكنك زيادة الوقت أو إنقاصه أو تخطيه من الشريط.
      </p>
    </Section>
  );
}

function InfoRow({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-center justify-between py-2 text-[15px]">
      <span className="text-muted">{label}</span>
      <span className="num">{value}</span>
    </div>
  );
}

export function SettingsPage() {
  const counts = useLiveQuery(
    async () => ({
      workouts: await db.workouts.count(),
      exercises: await db.exercises.count(),
      sets: await db.sets.count(),
      library: await db.libraryExercises.count(),
      templates: await db.templates.count(),
    }),
    [],
  );
  const [lastBackup, setLastBackup] = useState(getLastBackupAt);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [offlineReady, setOfflineReady] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [pending, setPending] = useState<BackupFile | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void isStoragePersisted().then(setPersisted);
    void navigator.serviceWorker?.getRegistration().then((r) => setOfflineReady(!!r?.active));
  }, []);

  const exportBackup = async () => {
    setNotice(null);
    setBusy(true);
    try {
      const data = await backupService.exportBackup();
      const outcome = await saveBackupFile(data);
      if (outcome !== 'cancelled') {
        setLastBackupAt();
        setLastBackup(Date.now());
        setNotice({ kind: 'ok', text: `تم تصدير ${data.workouts.length} جلسة و${data.templates.length} قالب و${data.libraryExercises.length} تمرين من «تماريني». احفظ الملف في مكان آمن (مثل تطبيق الملفات أو iCloud).` });
      }
    } catch {
      setNotice({ kind: 'error', text: 'تعذّر تصدير النسخة الاحتياطية.' });
    } finally {
      setBusy(false);
    }
  };

  const pickFile = async (file: File | undefined) => {
    if (fileRef.current) fileRef.current.value = '';
    if (!file) return;
    setNotice(null);
    try {
      setPending(parseBackupText(await file.text())); // validated before anything is written
    } catch (e) {
      setNotice({ kind: 'error', text: e instanceof BackupValidationError ? e.message : 'تعذّرت قراءة الملف.' });
    }
  };

  const runImport = async () => {
    if (!pending) return;
    setBusy(true);
    try {
      const r = await backupService.importBackup(pending);
      const parts = [`جلسات جديدة: ${r.workoutsAdded}`];
      if (r.workoutsMerged) parts.push(`دُمجت مع جلسات بنفس التاريخ: ${r.workoutsMerged}`);
      parts.push(`تمارين: ${r.exercisesAdded}`, `مجموعات: ${r.setsAdded}`);
      if (r.libraryAdded) parts.push(`تماريني: ${r.libraryAdded}`);
      if (r.templatesAdded) parts.push(`قوالب: ${r.templatesAdded}`);
      if (r.scheduleDaysApplied) parts.push(`أيام الجدول: ${r.scheduleDaysApplied}`);
      if (r.skippedExisting) parts.push(`سجلات موجودة مسبقاً تم تخطيها: ${r.skippedExisting}`);
      setNotice({ kind: 'ok', text: `تمت الاستعادة. ${parts.join(' · ')}` });
    } catch {
      setNotice({ kind: 'error', text: 'فشلت الاستعادة ولم يتم تغيير أي بيانات.' });
    } finally {
      setPending(null);
      setBusy(false);
    }
  };

  const clearAll = async () => {
    setBusy(true);
    try {
      await backupService.clearAllData();
      setNotice({ kind: 'ok', text: 'تم حذف جميع البيانات.' });
    } finally {
      setConfirmClear(false);
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader title="الإعدادات" />
      <Page>
        {notice && (
          <p
            role="status"
            className={`mb-4 rounded-2xl p-3 text-sm leading-relaxed ${
              notice.kind === 'ok' ? 'bg-primary/10 text-primary' : 'bg-danger/10 text-danger'
            }`}
          >
            {notice.text}
          </p>
        )}

        <Section title="النسخ الاحتياطي">
          <p className="text-sm leading-relaxed text-muted">
            بياناتك محفوظة على هذا الجهاز فقط. قد يحذف iOS بيانات المتصفح في حالات نادرة، لذا صدّر نسخة احتياطية بانتظام.
          </p>
          <p className="mt-2 text-sm text-muted">
            آخر نسخة: <span className="text-fg">{lastBackup ? formatTimestamp(lastBackup) : 'لم يتم بعد'}</span>
          </p>
          <div className="mt-4 grid gap-3">
            <Button variant="primary" onClick={exportBackup} disabled={busy || !(counts?.workouts || counts?.library || counts?.templates)}>
              <Icon name="download" size={20} />
              تصدير نسخة احتياطية
            </Button>
            <Button onClick={() => fileRef.current?.click()} disabled={busy}>
              <Icon name="upload" size={20} />
              استعادة من نسخة احتياطية
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => void pickFile(e.target.files?.[0])}
            />
          </div>
        </Section>

        <RestSection />

        <UpdateSection />

        <Section title="معلومات التطبيق">
          <InfoRow label="الإصدار" value={__APP_VERSION__} />
          <InfoRow label="تاريخ البناء" value={formatTimestamp(Date.parse(__BUILD_TIME__))} />
          <InfoRow label="الجلسات" value={counts?.workouts ?? '…'} />
          <InfoRow label="التمارين المسجّلة" value={counts?.exercises ?? '…'} />
          <InfoRow label="المجموعات" value={counts?.sets ?? '…'} />
          <InfoRow label="تماريني" value={counts?.library ?? '…'} />
          <InfoRow label="القوالب" value={counts?.templates ?? '…'} />
          <InfoRow label="العمل بدون إنترنت" value={offlineReady ? 'جاهز ✓' : 'غير مفعّل بعد'} />
          <div className="flex items-center justify-between py-2 text-[15px]">
            <span className="text-muted">تخزين دائم</span>
            {persisted ? (
              <span className="text-primary">مفعّل ✓</span>
            ) : (
              <button
                className="text-primary underline-offset-4 active:underline"
                onClick={async () => setPersisted(await requestPersistentStorage())}
              >
                {persisted === null ? 'غير مدعوم' : 'طلب التفعيل'}
              </button>
            )}
          </div>
          <p className="mt-2 text-xs leading-relaxed text-muted">
            GymLog يعمل بالكامل على جهازك بدون حسابات أو خوادم. لا تُرسل أي بيانات عبر الإنترنت.
          </p>
        </Section>

        <Section title="منطقة الخطر">
          <Button variant="danger" className="w-full" onClick={() => setConfirmClear(true)} disabled={busy}>
            <Icon name="trash" size={20} />
            حذف جميع البيانات
          </Button>
        </Section>
      </Page>

      <ConfirmDialog
        open={!!pending}
        title="استعادة النسخة الاحتياطية؟"
        message={
          pending && (
            <>
              الملف يحتوي على {pending.workouts.length} جلسة و{pending.sets.length} مجموعة و{pending.templates.length} قالب
              {pending.exportedAt && ` (تاريخ التصدير: ${formatTimestamp(Date.parse(pending.exportedAt))})`}.
              <br />
              سيتم دمجها مع بياناتك الحالية دون حذف أو استبدال أي شيء، وسيتم تخطي السجلات الموجودة مسبقاً.
            </>
          )
        }
        confirmLabel="استعادة"
        busy={busy}
        onCancel={() => setPending(null)}
        onConfirm={() => void runImport()}
      />

      <ConfirmDialog
        open={confirmClear}
        title="حذف جميع البيانات؟"
        message="سيتم حذف كل الجلسات والتمارين والمجموعات والقوالب و«تماريني» من هذا الجهاز نهائياً، ويعود الجدول الأسبوعي لوضعه الأول. صدّر نسخة احتياطية أولاً إن لم تفعل."
        confirmLabel="حذف الكل"
        danger
        requireText="حذف"
        busy={busy}
        onCancel={() => setConfirmClear(false)}
        onConfirm={() => void clearAll()}
      />
    </>
  );
}
