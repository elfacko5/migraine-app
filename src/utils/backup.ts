// Export / import all app data (everything lives under the `hd_` prefix in
// the store: attacks, triggers, symptoms, reliefs, notification + UI settings).

import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { store } from '../lib/store';
import { DATA_VERSION, DATA_VERSION_KEY, findBrokenKey, migrateData } from './dataFormat';

const PREFIX = 'hd_';

/** When Export last saved a file (2026-12-02), shown under Export as a plain
 *  date. `hd_` so it lives in the store and goes with Delete all data; left
 *  out of the file and of Import, since it describes this phone, not the
 *  diary. */
const LAST_EXPORT_KEY = 'hd_last_export';

/** When a reminder card on Today was last put off. About this phone, like the
 *  export date: never exported or imported. */
export const BACKUP_SNOOZE_KEY = 'hd_backup_snooze';
export const INSTALL_SNOOZE_KEY = 'hd_install_snooze';
const THIS_PHONE_ONLY = [LAST_EXPORT_KEY, BACKUP_SNOOZE_KEY, INSTALL_SNOOZE_KEY];

export function lastExportAt(): string | null {
  return store.getItem(LAST_EXPORT_KEY);
}

/** The backup format this build writes and reads. A file stamped higher came
 *  from a newer Lidd and is refused rather than half-read: its keys may hold
 *  shapes this build would misread and then save over. */
const BACKUP_VERSION = 1;

/** Did the share sheet get dismissed rather than fail? The iOS plugin rejects
 *  with exactly "Share canceled" when the sheet is closed or the Save to Files
 *  picker is backed out of (`SharePlugin.swift`, 8.0.3), and its other two
 *  rejections ("Error sharing item", "Can't share while sharing is in progress")
 *  contain no "cancel". Matched on "cancel", case-insensitively. */
const isShareCancel = (e: unknown) => /cancel/i.test(e instanceof Error ? e.message : String(e));

/**
 * Saves every `hd_` key as one JSON file.
 *
 * **Native (iOS):** the file is written to the cache directory and handed to the
 * share sheet, where "Save to Files" keeps it. The web build's trick — a blob
 * URL clicked on an `<a download>` — does nothing in a WKWebView, silently,
 * which is why Export used to do nothing in the app. **Web:** unchanged.
 *
 * Resolves `true` when the file is saved or handed over, `false` when the
 * share sheet was dismissed, which is not an error. The file write is deliberately outside the `try`: only an error
 * from `Share.share` itself is examined for "cancelled", so a failed write
 * rejects straight to the caller and can never be swallowed as one. The caller
 * shows a line — a failure must never be silent again.
 */
export async function exportData(): Promise<boolean> {
  const data: Record<string, string> = {};
  for (const key of store.keys()) {
    if (key.startsWith(PREFIX) && !THIS_PHONE_ONLY.includes(key)) {
      const v = store.getItem(key);
      if (v !== null) data[key] = v;
    }
  }

  data[DATA_VERSION_KEY] = String(DATA_VERSION);

  const payload = {
    app: 'migraine-tracker',
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    data,
  };
  const json = JSON.stringify(payload, null, 2);
  const filename = `lidd-backup-${new Date().toISOString().slice(0, 10)}.json`;

  if (Capacitor.isNativePlatform()) {
    const { uri } = await Filesystem.writeFile({ path: filename, data: json, directory: Directory.Cache, encoding: Encoding.UTF8 });
    try {
      await Share.share({ title: 'Lidd backup', url: uri });
    } catch (e) {
      if (isShareCancel(e)) return false;
      throw e;
    }
    store.setItem(LAST_EXPORT_KEY, new Date().toISOString());
    return true;
  }

  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  store.setItem(LAST_EXPORT_KEY, new Date().toISOString());
  return true;
}

export interface ParsedBackup {
  data: Record<string, string>;
  attacks: number; // attack count, for the confirm message
}

/** Why a file was refused. The Data page words each one (2026-11-26); the
 *  reasons stay codes here so the copy lives with the screen.
 *  - `not-backup`: not JSON, not an object, or no `hd_` keys in it.
 *  - `newer`: a Lidd backup stamped with a format this build doesn't know.
 *  - `damaged`: a backup whose contents aren't what Lidd writes. */
export type BackupProblem = 'not-backup' | 'newer' | 'damaged';

type ReadResult = { ok: true; backup: ParsedBackup } | { ok: false; problem: BackupProblem };

export async function readBackupFile(file: File): Promise<ReadResult> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(await file.text());
  } catch {
    return { ok: false, problem: 'not-backup' };
  }

  // Accept our wrapper ({ data: {...} }) or a bare { hd_*: value } object.
  const obj = parsed as Record<string, unknown> | null;
  // Only Lidd's own wrapper can be "newer": any other JSON with a version
  // field (a package.json, say) is simply not a backup.
  if (obj && typeof obj === 'object' && obj.app === 'migraine-tracker'
      && typeof obj.version === 'number' && obj.version > BACKUP_VERSION) {
    return { ok: false, problem: 'newer' };
  }
  const rawCandidate =
    obj && typeof obj === 'object' && obj.data && typeof obj.data === 'object'
      ? (obj.data as Record<string, unknown>)
      : obj;

  if (!rawCandidate || typeof rawCandidate !== 'object') {
    return { ok: false, problem: 'not-backup' };
  }

  const entries = Object.entries(rawCandidate).filter(([k]) => k.startsWith(PREFIX));
  // Import replaces everything, so a file has to be a whole backup: Lidd's own
  // wrapper, or at least a list of attacks.
  const ours = obj?.app === 'migraine-tracker';
  if (entries.length === 0 || (!ours && !entries.some(([k]) => k === 'hd_attacks'))) {
    return { ok: false, problem: 'not-backup' };
  }

  let data: Record<string, string> = {};
  for (const [k, v] of entries) data[k] = typeof v === 'string' ? v : JSON.stringify(v);

  // Brought up to date before it is checked, all before anything is written.
  try {
    const result = migrateData(data);
    if (result.kind === 'newer') return { ok: false, problem: 'newer' };
    if (result.kind === 'migrated') data = result.data;
  } catch {
    return { ok: false, problem: 'damaged' };
  }
  if (findBrokenKey(data) !== null) return { ok: false, problem: 'damaged' };

  const attacks = (JSON.parse(data['hd_attacks'] ?? '[]') as unknown[]).length;

  return { ok: true, backup: { data, attacks } };
}

/**
 * **Import replaces.** Every `hd_` key not in the file goes, so what is left is
 * the backup and nothing from before it (only this phone's own export date and
 * put-off reminders stay). Reminders for the attacks being replaced are
 * cancelled. If a write fails part way, the old values are put back.
 */
export function applyBackup(data: Record<string, string>, cancelReminder: (attackId: number) => void): void {
  const old = new Map<string, string>();
  for (const k of store.keys()) {
    const v = k.startsWith(PREFIX) && !THIS_PHONE_ONLY.includes(k) ? store.getItem(k) : null;
    if (v !== null) old.set(k, v);
  }
  const incoming = Object.entries(data).filter(([k]) => k.startsWith(PREFIX) && !THIS_PHONE_ONLY.includes(k));
  try {
    for (const k of old.keys()) if (!(k in data)) store.removeItem(k);
    for (const [k, v] of incoming) store.setItem(k, v);
    store.setItem(DATA_VERSION_KEY, String(DATA_VERSION));
  } catch (err) {
    for (const [k] of incoming) if (!old.has(k)) store.removeItem(k);
    for (const [k, v] of old) store.setItem(k, v);
    throw err;
  }
  try {
    const before = JSON.parse(old.get('hd_attacks') ?? '[]') as { id?: unknown }[];
    for (const a of before) if (typeof a?.id === 'number') cancelReminder(a.id);
  } catch { /* unreadable list: nothing to cancel */ }
}

/** Set before the reload that follows an import, so the fresh page can say it
 *  worked. Holds the attack count. */
export const IMPORTED_FLAG = 'lidd_imported';

/** Set by `runPendingDelete` for `App` to show the "deleted" message on the
 *  fresh page. sessionStorage, not `hd_`: it must survive the reload but
 *  never the delete itself or an export. */
export const DELETED_FLAG = 'lidd_deleted_all';

/** Set by Data → Delete all data just before it reloads; acted on at boot. */
const PENDING_DELETE_FLAG = 'lidd_delete_pending';

/**
 * **Delete all data.** The diary is only on this phone (no account since
 * 2026-12-02), so this is all of it.
 *
 * Asks for the delete; it happens on the next page load.
 *
 * **Why on the next load, not now** (review of d5f4b07): every hook holds its
 * list in React state, and any write still to come from the old page would
 * put data back after an in-page delete. Reloading first ends the old page;
 * the delete runs at boot (`main.tsx`), after the store has loaded and before
 * React renders, with nothing else alive to race it.
 */
export function requestDeleteAndReload(
  cancelReminder: (attackId: number) => void,
  clearDelivered: () => Promise<void>,
): void {
  try {
    sessionStorage.setItem(PENDING_DELETE_FLAG, '1');
  } catch {
    // No sessionStorage: delete in place instead, with the same cleanup —
    // the race above is rare, and doing nothing would be worse.
    deleteNow(cancelReminder, clearDelivered);
  }
  window.location.reload();
}

/**
 * Runs at boot (`main.tsx`) before the app renders. If a delete was asked
 * for: cancels each attack’s
 * reminder, removes every `hd_` key (the set Export writes), clears delivered
 * reminders, and leaves the flag for the message.
 */
export function runPendingDelete(
  cancelReminder: (attackId: number) => void,
  clearDelivered: () => Promise<void>,
): void {
  try {
    if (!sessionStorage.getItem(PENDING_DELETE_FLAG)) return;
    sessionStorage.removeItem(PENDING_DELETE_FLAG);
  } catch {
    return;
  }
  deleteNow(cancelReminder, clearDelivered);
}

/** The delete itself: each attack's reminder, every `hd_` key, delivered
 *  reminders — then the flag for the message. */
function deleteNow(
  cancelReminder: (attackId: number) => void,
  clearDelivered: () => Promise<void>,
): void {
  try {
    const attacks = JSON.parse(store.getItem('hd_attacks') ?? '[]') as { id?: unknown }[];
    for (const a of attacks) if (typeof a?.id === 'number') cancelReminder(a.id);
  } catch {
    /* unreadable list: nothing to cancel */
  }
  deleteHdKeys();
  void clearDelivered();
  try { sessionStorage.setItem(DELETED_FLAG, '1'); } catch { /* no message */ }
}

function deleteHdKeys(): void {
  for (const k of store.keys()) if (k.startsWith(PREFIX)) store.removeItem(k);
}
