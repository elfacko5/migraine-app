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

async function readDiary(path: string): Promise<DiaryFile | null> {
  try {
    const { data } = await Filesystem.readFile({ path, directory: DIR, encoding: Encoding.UTF8 });
    const parsed = JSON.parse(typeof data === 'string' ? data : await data.text()) as DiaryFile;
    if (!parsed || typeof parsed !== 'object' || typeof parsed.data !== 'object' || parsed.data === null) return null;
    return parsed;
  } catch {
    return null; // missing or unreadable
  }
}

async function writeNow(): Promise<void> {
  if (!cache) return;
  const body: DiaryFile = { format: FORMAT, rev, savedAt: new Date().toISOString(), data: Object.fromEntries(cache) };
  const json = JSON.stringify(body);
  await Filesystem.writeFile({ path: NEXT, data: json, directory: DIR, encoding: Encoding.UTF8, recursive: true });
  try {
    await Filesystem.rename({ from: NEXT, to: MAIN, directory: DIR, toDirectory: DIR });
  } catch {
    // Some versions refuse to rename over an existing file.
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
 * Takes the file, unless the mirror is newer (a file write failed last time)
 * or there is no file yet — the first launch after this change, when the
 * diary is still only in localStorage. Either way the file is then written
 * from what was taken.
 */
export async function initStore(): Promise<void> {
  if (!native) return;
  const file = (await readDiary(MAIN)) ?? (await readDiary(NEXT));
  const mirror = mirrorHdKeys();
  const mirrorAt = mirrorRev();

  // An empty mirror never wins: that is exactly what iOS clearing
  // localStorage looks like.
  const useMirror = !file || (mirror.size > 0 && mirrorAt > (file.rev ?? 0));
  cache = useMirror ? mirror : new Map(Object.entries(file.data));
  rev = Math.max(file?.rev ?? 0, mirrorAt);

  if (useMirror) {
    // Copy across now and check it reads back the same.
    try {
      await writeNow();
      const back = await readDiary(MAIN);
      const same = back !== null && JSON.stringify(back.data) === JSON.stringify(Object.fromEntries(cache));
      if (!same) console.error('The diary file did not read back the same; localStorage still has it.');
    } catch (err) {
      console.error('Writing the diary file failed; localStorage still has it:', err);
    }
  } else {
    // Bring the mirror up to date with the file, so it is a real fallback.
    for (const [k, v] of cache) if (mirror.get(k) !== v) mirrorSet(k, v);
    for (const k of mirror.keys()) if (!cache.has(k)) mirrorRemove(k);
    if (!mirrorBroken) mirrorSet(REV_KEY, String(rev));
  }

  // iOS gives a backgrounded app a moment; make sure the last change is in.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void flushStore();
  });
}
