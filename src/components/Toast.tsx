import { useEffect, useRef } from 'react';
import { onSheetOpen } from './modalStack';

// A plain message that appears and goes: no button, no Undo (June, 2026-11-17).
// Lidd had no toast; this is it, message only.
//
// - Stays 5 s, and **goes when the app is backgrounded** (June, 2026-11-29).
//   It used to pause and restart in full on return, which greeted someone
//   who saved and left at once with a message they had already read
//   ("Attack logged. Next check-in at …" — the time is in the notification
//   too). An unread message lost this way is the accepted cost.
// - Goes as soon as a sheet opens over it (`onSheetOpen`).
// - `role="status"` + `aria-live="polite"`: announced without taking focus.
// - `absolute`, never `fixed`, against the app root (viewport-architecture),
//   offset from the bottom the way the nav is measured — 4.5rem of nav plus a
//   gap, growing with the home-indicator inset — and above every `Sheet` (z-50): the message appears after a flow closes, over the page it returns to.
// - Quiet: the raised surface and a hairline (an edge round something you read,
//   not a control), no accent, no shadow.
export const TOAST_MS = 5000;

export function Toast({ message, onDone, lift = false }: {
  message: string | null;
  onDone: () => void;
  /** Attack mode's strip sits on top of the nav (56px + a 1px rule), the same
   *  57px the scroll reserve grows by — the toast clears it too. */
  lift?: boolean;
}) {
  // The clock follows `message` only. `App` passes a fresh `onDone` arrow on
  // every render, and with `onDone` in the deps each render (opening a sheet,
  // a sync pull) restarted the 5 s — a toast shown just before opening the
  // action sheet stayed on top of it (June, 2026-11-29).
  const onDoneRef = useRef(onDone);
  useEffect(() => { onDoneRef.current = onDone; }, [onDone]);

  useEffect(() => {
    if (!message) return;
    let timer: number | undefined;
    const start = () => { timer = window.setTimeout(() => onDoneRef.current(), TOAST_MS); };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') onDoneRef.current();
    };
    // Shown while hidden (a write landing as the app goes away) has nothing to
    // say on return either.
    if (document.visibilityState === 'hidden') { onDoneRef.current(); return; }
    start();
    document.addEventListener('visibilitychange', onVisibility);
    // A sheet opening over the message ends it (June, 2026-11-29): the toast
    // sits above every sheet, so it would otherwise cover the sheet's rows
    // ("End attack" in the action sheet) for the rest of its 5 s.
    const stopListening = onSheetOpen(() => onDoneRef.current());
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibility);
      stopListening();
    };
  }, [message]);

  return (
    <div
      role="status"
      aria-live="polite"
      // Never made inert by an open sheet (`Sheet`'s `syncModal` skips it): the
      // message appears while a sheet is still open, and an inert live region is
      // never announced.
      data-modal-exempt=""
      className="pointer-events-none absolute inset-x-0 z-[60] flex justify-center px-gutter"
      style={{ bottom: `calc(4.5rem + 1rem + ${lift ? '57px' : '0px'} + env(safe-area-inset-bottom))` }}
    >
      {message && (
        <p className="pointer-events-auto max-w-sm rounded-control bg-bg-raised px-control-x py-control-y text-sm text-text-primary ring-1 ring-inset ring-bg-border">
          {message}
        </p>
      )}
    </div>
  );
}
