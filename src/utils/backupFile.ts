import type { BackupFile } from '../types';
import { todayKey } from './date';

export type SaveOutcome = 'shared' | 'downloaded' | 'cancelled';

/**
 * Saves a backup. On iPhone the share sheet ("Save to Files", AirDrop, …) is the
 * reliable path, especially inside an installed PWA; elsewhere a normal download is used.
 */
export async function saveBackupFile(data: BackupFile): Promise<SaveOutcome> {
  const name = `gymlog-backup-${todayKey()}.json`;
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const file = new File([blob], name, { type: 'application/json' });

  const isTouch = window.matchMedia('(pointer: coarse)').matches;
  if (isTouch && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'GymLog backup' });
      return 'shared';
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return 'cancelled';
      // Fall through to a download if sharing failed for another reason.
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return 'downloaded';
}
