import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { showKeyboardBar } from './utils/keyboardBar';
import { initStore } from './lib/store';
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
initStore().finally(() => {
  runPendingDelete(cancelNotification, clearDeliveredReminders);
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>
  );
});
