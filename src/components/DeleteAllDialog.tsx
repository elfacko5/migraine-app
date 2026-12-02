import { useEffect, useRef } from 'react';

/**
 * Settings → Data → Delete all data (`DataDeleteDark`, 2026-11-25).
 *
 * The board's bottom sheet: title, what goes, "Export a copy first" as a
 * link, then **Keep my data** (the filled, focused default) above **Delete
 * everything** (terracotta fill — the one place the palette allows it:
 * destructive, confirm-only).
 *
 * The diary exists only on this phone (and in its backup), so this is all of
 * it. There is no account (removed 2026-12-02).
 *
 * **Locked while `busy`**: between the tap and the reload nothing else may
 * run.
 *
 * Same `fixed inset-0` overlay as `DiscardDraftDialog` / `ConfirmDialog`, and
 * the same Escape caveat: the Sheet underneath also hears Escape. Here that
 * only closes Data, which loses nothing.
 */
export function DeleteAllDialog({ open, busy, onExportFirst, onKeep, onDelete }: {
  open: boolean;
  /** Deleting — every control is disabled and Escape/scrim do nothing. */
  busy: boolean;
  onExportFirst: () => void;
  onKeep: () => void;
  onDelete: () => void;
}) {
  const keepRef = useRef<HTMLButtonElement>(null);

  // Focus moves in once, on open — not in the Escape effect, which re-runs
  // on every parent render (`onKeep` is inline) and pulled focus back to
  // Keep each time, e.g. while VoiceOver rested on Delete.
  useEffect(() => {
    if (open) keepRef.current?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) onKeep(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, busy, onKeep]);

  return (
    <div
      className={`fixed inset-0 z-[60] flex items-end justify-center ${open ? '' : 'pointer-events-none'}`}
      aria-hidden={!open}
      inert={!open}
      style={{ visibility: open ? 'visible' : 'hidden', transition: `visibility 0s linear ${open ? '0s' : '200ms'}` }}
    >
      <div className="absolute inset-0 bg-scrim" onClick={busy ? undefined : onKeep} />
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="delete-all-title"
        aria-describedby="delete-all-body"
        aria-busy={busy}
        className="relative flex w-full max-w-2xl flex-col gap-3 rounded-t-sheet bg-bg-surface px-5 pt-2.5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]"
      >
        <span aria-hidden="true" className="h-[5px] w-9 self-center rounded-full bg-border-control" />
        <h2 id="delete-all-title" className="mt-1 text-xl font-semibold text-text-primary">Delete all your data?</h2>
        <p id="delete-all-body" className="text-text-secondary">
          Every attack, check-in, medicine and setting is removed from this phone. This can’t be undone.
        </p>
        <button type="button" onClick={onExportFirst} disabled={busy} className="btn-tertiary self-start px-0">
          Export a copy first
        </button>
        <button ref={keepRef} type="button" onClick={onKeep} disabled={busy} className="btn-primary btn-inline w-full">
          Keep my data
        </button>
        <button
          type="button"
          onClick={onDelete}
          disabled={busy}
          className="min-h-[3.25rem] w-full rounded-control px-control-x text-sm font-medium bg-severity-high text-bg-base transition-opacity hover:opacity-90 disabled:cursor-wait"
        >
          {busy ? 'Deleting…' : 'Delete everything'}
        </button>
      </div>
    </div>
  );
}
