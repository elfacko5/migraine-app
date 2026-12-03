// Where every `hd_` key lives (2026-12-02). The diary used to live only in
// the web view's localStorage, which iOS may clear (Capacitor's own docs say
// so). On the phone it now lives in a file in the app's Library folder,
// which stays put and is part of the phone's iCloud or computer backup.
// localStorage is kept as a mirror, written on every save.
//
// The API is localStorage's, synchronous: reads come from memory, loaded
// once by `initStore()` before the first render (`main.tsx`). Writes land in
// memory at once and reach the file a moment later, one write at a time.
//
// In the browser (the PWA and the dev server) this is plain localStorage;
// there is no file to keep.
//
// Use it for `hd_` keys only — those are the diary and its settings, the set
// Export writes and Delete all data removes.

import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Preferences } from '@capacitor/preferences';
import { DATA_VERSION, DATA_VERSION_KEY, migrateData, writeMigrated } from '../utils/dataFormat';

const DIR = Directory.Library;
const FOLDER = 'lidd';
const MAIN = `${FOLDER}/diary.json`;
// Each save is written here first, then renamed over MAIN. A save cut off
// half-way leaves MAIN whole; one cut off between removing MAIN and the
// rename leaves only NEXT, which load falls back to.
const NEXT = `${FOLDER}/diary.next.json`;
const FORMAT = 1;

/** Not `hd_`: bookkeeping, never exported or deleted with the diary. Bumped
 *  on every change, in step with the mirror, and written into the file with
 *  each save — so if a file write ever fails, load can tell the mirror is
 *  newer and take that instead. */
const REV_KEY = 'lidd_store_rev';

interface DiaryFile { format: number; rev: number; savedAt: string; data: Record<string, string> }

const native = Capacitor.isNativePlatform();
let cache: Map<string, string> | null = null;
let rev = 0;
let writing: Promise<void> | null = null;
let dirty = false;

// Set once a mirror write fails (localStorage full, say): from then on the
// mirror is incomplete, so it gives up its revision and can never win a load.
let mirrorBroken = false;

function mirrorSet(k: string, v: string) {
  try { localStorage.setItem(k, v); }
  catch {
    mirrorBroken = true;
    try { localStorage.removeItem(REV_KEY); } catch { /* ignore */ }
  }
}
function mirrorRemove(k: string) { try { localStorage.removeItem(k); } catch { /* ignore */ } }
function mirrorRev(): number { try { return Number(localStorage.getItem(REV_KEY) ?? 0) || 0; } catch { return 0; } }
function mirrorHdKeys(): Map<string, string> {
  const m = new Map<string, string>();
  try {
    for (const k of Object.keys(localStorage)) {
      if (!k.startsWith('hd_')) continue;
      const v = localStorage.getItem(k);
      if (v !== null) m.set(k, v);
    }
  } catch { /* nothing to read */ }
  return m;
}

function bump() {
  rev += 1;
  if (!mirrorBroken) mirrorSet(REV_KEY, String(rev));
  scheduleWrite();
}

export const store = {
  getItem(key: string): string | null {
    if (!cache) return localStorage.getItem(key);
    return cache.get(key) ?? null;
  },
  setItem(key: string, value: string): void {
    if (!cache) { localStorage.setItem(key, value); return; }
    cache.set(key, value);
    mirrorSet(key, value);
    bump();
  },
  removeItem(key: string): void {
    if (!cache) { localStorage.removeItem(key); return; }
    cache.delete(key);
    mirrorRemove(key);
    bump();
  },
  /** Every key held, for Export and Delete all data. */
  keys(): string[] {
    if (!cache) return Object.keys(localStorage);
    return [...cache.keys()];
  },
};

type ReadResult = { kind: 'ok'; file: DiaryFile } | { kind: 'missing' } | { kind: 'unreadable' } | { kind: 'damaged' };

/** 'unknown' when the checks themselves fail: the caller then decides
 *  with the "file was made" marker, never by guessing "missing". */
async function exists(path: string): Promise<boolean | 'unknown'> {
  try { await Filesystem.stat({ path, directory: DIR }); return true; } catch { /* look in the folder */ }
  try {
    const { files } = await Filesystem.readdir({ path: FOLDER, directory: DIR });
    return files.some((f) => f.name === path.slice(FOLDER.length + 1));
  } catch {
    return 'unknown'; // no folder yet, or the folder can't be listed
  }
}

/** **Missing and unreadable are different answers** (review of aa53fc0).
 *  A file that is there but can't be read — damaged, or the app woken in
 *  the background before the phone's first unlock, when Library files are
 *  still locked — must never be taken for "no diary yet". */
async function readDiary(path: string, made: boolean): Promise<ReadResult> {
  const there = await exists(path);
  if (there === false || (there === 'unknown' && !made)) return { kind: 'missing' };
  if (there === 'unknown') return { kind: 'unreadable' };
  let text: string;
  try {
    const { data } = await Filesystem.readFile({ path, directory: DIR, encoding: Encoding.UTF8 });
    text = typeof data === 'string' ? data : await data.text();
  } catch {
    return { kind: 'unreadable' }; // locked, or an I/O error: try again later
  }
  // Read fine but isn't a diary: damaged, and retrying won't change that
  // (review of ae2c13e). `initStore` moves it aside rather than locking.
  try {
    const parsed = JSON.parse(text) as DiaryFile;
    if (!parsed || typeof parsed !== 'object' || typeof parsed.data !== 'object' || parsed.data === null) return { kind: 'damaged' };
    return { kind: 'ok', file: parsed };
  } catch {
    return { kind: 'damaged' };
  }
}

/** Keeps a damaged file, under a new name, instead of deleting or writing
 *  over it: whatever is in it can still be recovered by hand. */
/** Set when a damaged file was moved aside and the mirror was empty, so the
 *  diary started over: Data shows an amber notice until it's dismissed
 *  (2026-12-02). In UserDefaults so it outlives the session. */
const DAMAGED_KEY = 'lidd_damaged_notice';
let damagedNotice = false;
export function hasDamagedNotice(): boolean { return damagedNotice; }
export function clearDamagedNotice(): void {
  damagedNotice = false;
  void Preferences.remove({ key: DAMAGED_KEY }).catch(() => {});
}

async function moveAside(path: string): Promise<boolean> {
  const to = `${FOLDER}/diary.damaged-${Date.now()}.json`;
  try {
    await Filesystem.rename({ from: path, to, directory: DIR, toDirectory: DIR });
    console.error(`A damaged diary file was moved to ${to}.`);
    return true;
  } catch {
    return false;
  }
}

/** Set (in UserDefaults, which iOS doesn't clear like web storage) once the
 *  file has been written. With it set, a missing file is a missing file,
 *  never a first launch. */
const FILE_MADE_KEY = 'lidd_diary_file_made';
async function fileWasMade(): Promise<boolean> {
  try { return (await Preferences.get({ key: FILE_MADE_KEY })).value === '1'; } catch { return false; }
}

/** Set when a diary file exists but can't be read: this session then never
 *  writes the file (the mirror still gets every change), so it can't be
 *  replaced by whatever this session holds. The next launch tries again. */
let fileLocked = false;

/** True while the diary file couldn't be read this session. Callers that
 *  would apply something they can't redo (the queued notification answers)
 *  wait for the next load instead. */
export function isStoreLocked(): boolean {
  return fileLocked;
}

/** Set when the diary on this phone was saved by a newer Lidd. Nothing may
 *  render or write then (`main.tsx`). */
let newerFile = false;

/**
 * Brings the diary up to this build's data version, after `initStore` and
 * before anything renders. `'newer'` means a newer Lidd wrote it: leave it
 * alone. On the phone the old file is copied aside before a migration runs.
 * A step that throws changes nothing, since every step runs before any write.
 */
export async function upgradeData(): Promise<'ready' | 'newer' | 'locked'> {
  if (newerFile) return 'newer';
  const data: Record<string, string> = {};
  for (const k of store.keys()) {
    const v = k.startsWith('hd_') ? store.getItem(k) : null;
    if (v !== null) data[k] = v;
  }
  // An empty diary has nothing to migrate and is simply current.
  if (Object.keys(data).length === 0) return 'ready';
  const result = migrateData(data);
  if (result.kind === 'newer') { fileLocked = true; return 'newer'; }
  if (result.kind === 'current') {
    if (!(DATA_VERSION_KEY in data) && !fileLocked) store.setItem(DATA_VERSION_KEY, String(DATA_VERSION));
    return 'ready';
  }
  // The file can't be read yet: migrating the mirror now would later replace
  // the file with no copy taken. Wait; `initStore`'s retry reloads once it reads.
  if (fileLocked) return 'locked';
  if (native) {
    await Filesystem.writeFile({
      path: `${FOLDER}/diary.before-v${DATA_VERSION}.json`, directory: DIR, encoding: Encoding.UTF8, recursive: true,
      data: JSON.stringify({ format: FORMAT, rev, savedAt: new Date().toISOString(), data }),
    });
  }
  writeMigrated(store, data, result.data);
  return 'ready';
}

async function writeNow(): Promise<void> {
  if (!cache || fileLocked) return;
  const body: DiaryFile = { format: FORMAT, rev, savedAt: new Date().toISOString(), data: Object.fromEntries(cache) };
  const json = JSON.stringify(body);
  await Filesystem.writeFile({ path: NEXT, data: json, directory: DIR, encoding: Encoding.UTF8, recursive: true });
  await promoteNext();
  void Preferences.set({ key: FILE_MADE_KEY, value: '1' }).catch(() => {});
}

/** Moves NEXT over MAIN. */
async function promoteNext(): Promise<void> {
  try {
    await Filesystem.rename({ from: NEXT, to: MAIN, directory: DIR, toDirectory: DIR });
  } catch {
    // Some versions refuse to rename over an existing file. A crash between
    // these two leaves only NEXT, which load takes and promotes first.
    await Filesystem.deleteFile({ path: MAIN, directory: DIR }).catch(() => {});
    await Filesystem.rename({ from: NEXT, to: MAIN, directory: DIR, toDirectory: DIR });
  }
}

function scheduleWrite() {
  dirty = true;
  if (writing) return; // the running write picks this change up when it ends
  writing = (async () => {
    // Let the rest of this tick's changes land, so one save is one write.
    await Promise.resolve();
    while (dirty) {
      dirty = false;
      try {
        await writeNow();
      } catch (err) {
        // The change is in memory and in the mirror; the next change or
        // backgrounding tries the file again.
        console.error('Saving the diary file failed:', err);
        dirty = true;
        break;
      }
    }
    writing = null;
  })();
}

/** Resolves once everything changed so far is in the file. */
export async function flushStore(): Promise<void> {
  if (!native) return;
  if (writing) await writing;
  if (dirty) { scheduleWrite(); if (writing) await writing; }
}

/**
 * Loads the diary into memory. Call once, before the first render.
 *
 * - **Both files readable:** the newer by `rev` (a crash after writing NEXT
 *   but before the rename leaves NEXT newer).
 * - **Only NEXT readable:** taken, and renamed to MAIN *before* any write, so
 *   the next save never writes over the only copy.
 * - **A file exists but can't be read:** the mirror is used for this session
 *   if it has anything, the file is left alone (`fileLocked`).
 * - **No file:** the first launch after this change. The mirror is copied
 *   into the file and read back — unless the file was made before and the
 *   mirror is empty, which is treated like an unreadable file.
 *
 * The mirror wins over a readable file only when its revision is higher,
 * meaning a file write failed last time. An iOS-cleared mirror has no
 * revision, so it never wins; one emptied by Delete all data has a higher
 * one, so it does.
 */
export async function initStore(): Promise<void> {
  if (!native) return;
  const made = await fileWasMade();
  let main = await readDiary(MAIN, made);
  let next = await readDiary(NEXT, made);
  // A damaged file goes aside, and then counts as missing. If it can't be
  // moved, it counts as unreadable, so nothing is written over it.
  let movedAside = false;
  if (main.kind === 'damaged') { const ok = await moveAside(MAIN); movedAside ||= ok; main = ok ? { kind: 'missing' } : { kind: 'unreadable' }; }
  if (next.kind === 'damaged') { const ok = await moveAside(NEXT); movedAside ||= ok; next = ok ? { kind: 'missing' } : { kind: 'unreadable' }; }
  const mirror = mirrorHdKeys();
  const mirrorAt = mirrorRev();

  let file: DiaryFile | null = null;
  let fromNext = false;
  if (main.kind === 'ok' && next.kind === 'ok') {
    fromNext = (next.file.rev ?? 0) > (main.file.rev ?? 0);
    file = fromNext ? next.file : main.file;
  } else if (main.kind === 'ok') {
    file = main.file;
  } else if (next.kind === 'ok') {
    file = next.file; fromNext = true;
  }

  const unreadable = !file && (main.kind === 'unreadable' || next.kind === 'unreadable');
  // Both missing although the file was made once: copy the mirror back only
  // if it holds something. An empty one stays in memory and writes nothing.
  // (Not after moving a damaged file aside: that file is kept, so a fresh
  // one can't overwrite anything.)
  const lostWithEmptyMirror = !file && !unreadable && !movedAside && mirror.size === 0 && made;
  // Only when the branch that starts a new file is the one taken: with
  // another file unreadable the session locks instead and recovers later.
  if (movedAside && !file && !unreadable && mirror.size === 0) {
    await Preferences.set({ key: DAMAGED_KEY, value: '1' }).catch(() => {});
    damagedNotice = true;
  } else {
    try { damagedNotice = (await Preferences.get({ key: DAMAGED_KEY })).value === '1'; } catch { /* none */ }
  }

  if (file && file.format > FORMAT) {
    // A newer Lidd's file: read nothing from it, write nothing over it.
    newerFile = true;
    fileLocked = true;
    cache = new Map();
    return;
  }

  if (unreadable || lostWithEmptyMirror) {
    // There is (or was) a diary file we can't read now. Don't touch it.
    fileLocked = true;
    cache = mirror;
    rev = mirrorAt;
    console.error('The diary file could not be read; using the localStorage copy for now.');
    // Most likely the phone hasn't been unlocked since it restarted and the
    // app was woken in the background. Each time the app comes to the front,
    // try the file again; once it reads, reload so this session's state is
    // replaced by a proper load before anyone logs into it (review of
    // 9008664). Changes made meanwhile are in the mirror at a higher
    // revision, so they win that load whenever the mirror was the real diary.
    let trying = false;
    const retry = async () => {
      if (trying || document.visibilityState !== 'visible') return;
      trying = true;
      try {
        const again = await readDiary(MAIN, true);
        const againNext = again.kind === 'ok' ? again : await readDiary(NEXT, true);
        if (again.kind === 'ok' || againNext.kind === 'ok') window.location.reload();
      } finally {
        trying = false;
      }
    };
    // Capacitor's own `resume` (fired on the document when the app returns
    // to the front) as well as the web events, which a backgrounded web view
    // doesn't always get.
    document.addEventListener('resume', () => { void retry(); });
    document.addEventListener('visibilitychange', () => { void retry(); });
    window.addEventListener('focus', () => { void retry(); });
  } else if (!file) {
    // First launch after the change (or the file gone and the mirror still
    // here): copy the mirror into the file.
    cache = mirror;
    rev = mirrorAt;
    try {
      await writeNow();
      const back = await readDiary(MAIN, true);
      const same = back.kind === 'ok' && JSON.stringify(back.file.data) === JSON.stringify(Object.fromEntries(cache));
      if (!same) console.error('The diary file did not read back the same; localStorage still has it.');
    } catch (err) {
      console.error('Writing the diary file failed; localStorage still has it:', err);
    }
  } else {
    const fileRev = file.rev ?? 0;
    const useMirror = mirrorAt > fileRev;
    cache = useMirror ? mirror : new Map(Object.entries(file.data));
    rev = Math.max(fileRev, mirrorAt);
    if (fromNext) await promoteNext().catch((err) => console.error('Moving the diary file into place failed:', err));
    if (useMirror) {
      scheduleWrite();
    } else {
      // Bring the mirror up to date with the file, so it is a real fallback.
      for (const [k, v] of cache) if (mirror.get(k) !== v) mirrorSet(k, v);
      for (const k of mirror.keys()) if (!cache.has(k)) mirrorRemove(k);
      if (!mirrorBroken) mirrorSet(REV_KEY, String(rev));
    }
  }

  // iOS gives a backgrounded app a moment; make sure the last change is in.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void flushStore();
  });
}
