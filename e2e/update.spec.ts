import { expect, test, type Page } from '@playwright/test';
import { appendFileSync, cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';

/*
 * Serves a copy of the build that the test can change, to simulate a new deployment.
 * (Playwright cannot intercept the service worker's own update check, and the preview
 * server caches its file list.) Files are read on every request.
 */
const TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
};
let root = '';
let server: Server;
let base = '';

test.beforeAll(async () => {
  root = mkdtempSync(join(tmpdir(), 'gymlog-update-'));
  cpSync('dist', root, { recursive: true });
  server = createServer((req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url!, 'http://x').pathname)).replace(/^\/+/, '') || 'index.html';
    try {
      const body = readFileSync(join(root, path));
      res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream', 'cache-control': 'no-cache' });
      res.end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const addr = server.address();
  base = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}`;
});

test.afterAll(() => {
  server?.close();
  if (root) rmSync(root, { recursive: true, force: true });
});

const swReady = (page: Page) =>
  page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller)
      await new Promise((r) => navigator.serviceWorker.addEventListener('controllerchange', r, { once: true }));
  });

type Marked = { marker?: number };

test('update button: says latest, installs a new deployment and reloads into it', async ({ page, context }) => {
  await page.goto(`${base}/#/settings`);
  await swReady(page);
  const button = page.getByRole('button', { name: 'تحديث التطبيق' });
  const status = page.getByRole('status');

  // Nothing new on the server
  await button.click();
  await expect(status).toHaveText('أنت تستخدم آخر إصدار ✓');

  // New deployment: the service worker file changes
  appendFileSync(join(root, 'sw.js'), '\n// new deployment\n');
  await page.evaluate(() => ((window as Marked).marker = 1));
  await button.click();
  // The page reloads into the new version: the marker set on the old page is gone
  await page.waitForFunction(() => !(window as Marked).marker);
  await expect(page.getByRole('heading', { name: 'الإعدادات' })).toBeVisible();
  await expect(status).toHaveText(/بياناتك لا تتأثر/);

  // After the update there is nothing newer
  await button.click();
  await expect(status).toHaveText('أنت تستخدم آخر إصدار ✓');

  // Offline: a clear message, no reload
  await context.setOffline(true);
  await button.click();
  await expect(status).toHaveText(/لا يوجد اتصال بالإنترنت/);
});
