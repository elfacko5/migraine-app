import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { showKeyboardBar } from './utils/keyboardBar';
import { flushStore, initStore } from './lib/store';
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

initStore().finally(async () => {
  runPendingDelete(cancelNotification, clearDeliveredReminders);
  // The delete must reach the file before anything renders, or a crash now
  // brings the diary back.
  await flushStore().catch(() => {});
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>
  );
});
