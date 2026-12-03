import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Capacitor } from '@capacitor/core';
import './index.css';
import App from './App';
import { showKeyboardBar } from './utils/keyboardBar';
import { flushStore, initStore, upgradeData } from './lib/store';
import { UpdateNeeded } from './components/UpdateNeeded';
import { runPendingDelete } from './utils/backup';
import { cancelNotification, clearDeliveredReminders } from './utils/notifications';

showKeyboardBar();

// TEMPORARY phone readout; absent unless built with VITE_VIEWPORT_PROBE=1.
if (import.meta.env.VITE_VIEWPORT_PROBE === '1') {
  import('./utils/viewportProbe').then((m) => m.startViewportProbe());
}

// The diary is read into memory before anything renders (`lib/store.ts`).
// A delete asked for by Data → Delete all data runs next, still before the
// first render, so nothing alive can write the old data back
// (`requestDeleteAndReload` in `utils/backup.ts`).
// Sign-in is gone (2026-12-02); a stored Supabase session from before has
// nothing left to do, so it goes.
try { for (const k of Object.keys(localStorage)) if (k.startsWith('sb-')) localStorage.removeItem(k); } catch { /* ignore */ }

// In a browser, ask for this site's storage not to be cleared. The phone app
// keeps its own file, so it doesn't need to.
if (!Capacitor.isNativePlatform()) void navigator.storage?.persist?.().catch(() => {});

initStore().finally(async () => {
  runPendingDelete(cancelNotification, clearDeliveredReminders);
  // An older diary is brought up to date first. A newer one, or a migration
  // that failed, stops here: showing the app would let it write over data this
  // build doesn't understand.
  const state = await upgradeData().catch((err) => {
    console.error('Updating the diary failed:', err);
    return 'failed' as const;
  });
  // The delete and any migration must reach the file before anything renders,
  // or a crash now brings the old diary back.
  await flushStore().catch(() => {});
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      {state === 'ready' ? <App /> : <UpdateNeeded failed={state === 'failed'} />}
    </StrictMode>
  );
});
