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

type ReadResult = { kind: 'ok'; file: DiaryFile } | { kind: 'missing' } | { kind: 'unreadable' };

async function exists(path: string): Promise<boolean> {
  try { await Filesystem.stat({ path, directory: DIR }); return true; } catch { return false; }
}

/** **Missing and unreadable are different answers** (review of aa53fc0).
 *  A file that is there but can't be read — damaged, or the app woken in
 *  the background before the phone's first unlock, when Library files are
 *  still locked — must never be taken for "no diary yet". */
async function readDiary(path: string): Promise<ReadResult> {
  if (!(await exists(path))) return { kind: 'missing' };
  try {
    const { data } = await Filesystem.readFile({ path, directory: DIR, encoding: Encoding.UTF8 });
    const parsed = JSON.parse(typeof data === 'string' ? data : await data.text()) as DiaryFile;
    if (!parsed || typeof parsed !== 'object' || typeof parsed.data !== 'object' || parsed.data === null) return { kind: 'unreadable' };
    return { kind: 'ok', file: parsed };
  } catch {
    return { kind: 'unreadable' };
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
  const main = await readDiary(MAIN);
  const next = await readDiary(NEXT);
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
  const lostWithEmptyMirror = !file && !unreadable && mirror.size === 0 && (await fileWasMade());

  if (unreadable || lostWithEmptyMirror) {
    // There is (or was) a diary file we can't read now. Don't touch it.
    fileLocked = true;
    cache = mirror;
    rev = mirrorAt;
    console.error('The diary file could not be read; using the localStorage copy this time.');
  } else if (!file) {
    // First launch after the change (or the file gone and the mirror still
    // here): copy the mirror into the file.
    cache = mirror;
    rev = mirrorAt;
    try {
      await writeNow();
      const back = await readDiary(MAIN);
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
