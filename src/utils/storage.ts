/**
 * Asks the browser to keep IndexedDB data instead of evicting it under storage
 * pressure. iOS gives no hard guarantee, which is why backups still matter.
 */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (!navigator.storage?.persist) return false;
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

export async function isStoragePersisted(): Promise<boolean | null> {
  try {
    return navigator.storage?.persisted ? await navigator.storage.persisted() : null;
  } catch {
    return null;
  }
}

// Only a UI preference lives in localStorage; workout data stays in IndexedDB.
const LAST_BACKUP_KEY = 'gymlog:lastBackupAt';

export function getLastBackupAt(): number | null {
  const v = Number(localStorage.getItem(LAST_BACKUP_KEY));
  return Number.isFinite(v) && v > 0 ? v : null;
}

export function setLastBackupAt(ms = Date.now()): void {
  localStorage.setItem(LAST_BACKUP_KEY, String(ms));
}

export const BACKUP_REMINDER_DAYS = 14;

export function isBackupOverdue(): boolean {
  const last = getLastBackupAt();
  return !last || Date.now() - last > BACKUP_REMINDER_DAYS * 86_400_000;
}
