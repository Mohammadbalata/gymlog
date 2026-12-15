/**
 * Manual app update for the PWA. The service worker uses skipWaiting + clientsClaim, so a
 * new version takes over as soon as it is installed, but the open page keeps running the
 * old code until it reloads. `checkForUpdate` asks the server for a new version, waits
 * until it is installed and active, and tells the caller to reload.
 */
export type UpdateResult = 'updated' | 'latest' | 'offline' | 'unsupported';

const sw = typeof navigator !== 'undefined' && 'serviceWorker' in navigator ? navigator.serviceWorker : null;

// A new worker may take over in the background (automatic check) while this page still
// runs the old code. Remember it, so the button reloads instead of saying "latest".
const hadController = !!sw?.controller;
let replacedSinceLoad = false;
sw?.addEventListener('controllerchange', () => {
  if (hadController) replacedSinceLoad = true;
});

const ACTIVATE_TIMEOUT = 60_000;

function waitUntilActive(worker: ServiceWorker): Promise<void> {
  return new Promise((resolve, reject) => {
    if (worker.state === 'activated') return resolve();
    const timer = setTimeout(() => reject(new Error('timeout')), ACTIVATE_TIMEOUT);
    worker.addEventListener('statechange', () => {
      if (worker.state === 'activated') {
        clearTimeout(timer);
        resolve();
      } else if (worker.state === 'redundant') {
        clearTimeout(timer);
        reject(new Error('install failed'));
      }
    });
  });
}

export async function checkForUpdate(): Promise<UpdateResult> {
  if (!sw) return 'unsupported';
  if (replacedSinceLoad) return 'updated';
  if (!navigator.onLine) return 'offline';
  const reg = await sw.getRegistration();
  if (!reg) return 'unsupported';
  try {
    await reg.update();
  } catch {
    return 'offline';
  }
  const incoming = reg.installing ?? reg.waiting;
  if (!incoming) return replacedSinceLoad ? 'updated' : 'latest';
  await waitUntilActive(incoming);
  return 'updated';
}

export const reloadApp = () => window.location.reload();
