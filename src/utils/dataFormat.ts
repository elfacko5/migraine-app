// The shape of the stored diary: its version, how an older one is brought up
// to date, and what a backup file has to look like before it is let in.
//
// Pure: nothing here reads or writes storage, so `scripts/data-checks` can run
// it. Every value is the string the store holds under an `hd_` key.

export type DiaryData = Record<string, string>;

export const DATA_VERSION_KEY = 'hd_data_version';

/** The data shape this build reads and writes. 1 is Lidd 1.0. Raise it only
 *  together with a step in `MIGRATIONS`. */
export const DATA_VERSION = 1;

/** `MIGRATIONS[n]` turns version n data into version n + 1. A step returns a
 *  new object, keeps every key and field it doesn't change, and throws rather
 *  than guess. */
export type Migrations = Record<number, (data: DiaryData) => DiaryData>;
export const MIGRATIONS: Migrations = {};

/** Data written before versioning is version 1. An unreadable stamp is
 *  treated as newer than anything: never migrate or overwrite on a guess. */
export function dataVersionOf(raw: string | null | undefined): number {
  if (raw === null || raw === undefined) return 1;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 ? n : Number.POSITIVE_INFINITY;
}

export type MigrateResult =
  | { kind: 'current' }
  | { kind: 'newer' }
  | { kind: 'migrated'; from: number; data: DiaryData };

export function migrateData(data: DiaryData, target = DATA_VERSION, steps: Migrations = MIGRATIONS): MigrateResult {
  const from = dataVersionOf(data[DATA_VERSION_KEY]);
  if (from > target) return { kind: 'newer' };
  if (from === target) return { kind: 'current' };
  let next = data;
  for (let v = from; v < target; v++) {
    const step = steps[v];
    if (!step) throw new Error(`No migration from data version ${v}`);
    next = step(next);
  }
  return { kind: 'migrated', from, data: { ...next, [DATA_VERSION_KEY]: String(target) } };
}

export interface KeyValues {
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** Writes migrated data over the old, all or nothing: a write that fails (a
 *  full browser storage) puts the old values back and throws. The version
 *  stamp goes last, so a cut-off run never reads as current. */
export function writeMigrated(kv: KeyValues, old: DiaryData, next: DiaryData): void {
  const changed = Object.keys(next).filter((k) => k !== DATA_VERSION_KEY && old[k] !== next[k]);
  const removed = Object.keys(old).filter((k) => !(k in next));
  try {
    for (const k of removed) kv.removeItem(k);
    for (const k of changed) kv.setItem(k, next[k]);
    kv.setItem(DATA_VERSION_KEY, next[DATA_VERSION_KEY]);
  } catch (err) {
    // Added keys go first, to make room for the old values.
    for (const k of changed) if (!(k in old)) kv.removeItem(k);
    for (const k of [...removed, ...changed, DATA_VERSION_KEY]) if (k in old) kv.setItem(k, old[k]);
    if (!(DATA_VERSION_KEY in old)) kv.removeItem(DATA_VERSION_KEY);
    throw err;
  }
}

/** The reminders an import has to cancel: attacks that were here and are gone,
 *  ended, or have reminders off in the backup. An ongoing one that comes back
 *  keeps its reminder, since nothing at launch would set it again. */
export function remindersToCancel(oldAttacks: string | undefined, newAttacks: string | undefined): number[] {
  type A = { id?: unknown; end?: unknown; notificationConfig?: { enabled?: unknown } };
  const list = (raw: string | undefined): A[] => {
    try { const v = JSON.parse(raw ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
  };
  const keep = new Set(list(newAttacks).filter((a) => a?.end === null && a.notificationConfig?.enabled === true).map((a) => a.id));
  return list(oldAttacks).map((a) => a?.id).filter((id): id is number => typeof id === 'number' && !keep.has(id));
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStrings = (v: unknown) => Array.isArray(v) && v.every((s) => typeof s === 'string');

// Only what every version of the app has written since its first commit, and
// what a screen would crash or lose data without. Fields added later stay
// unchecked, so an old backup is never refused for being old.
const isSnapshot = (s: unknown) =>
  isObj(s) && typeof s.time === 'string' && !Number.isNaN(Date.parse(s.time))
  && isObj(s.areas) && isStrings(s.symptoms) && isStrings(s.reliefs);
const isAttack = (a: unknown) =>
  isObj(a) && typeof a.id === 'number' && Array.isArray(a.snapshots) && a.snapshots.every(isSnapshot)
  && (a.end === null || typeof a.end === 'string') && isStrings(a.triggers);

const CHECKS: Record<string, (v: unknown) => boolean> = {
  hd_attacks: (v) => Array.isArray(v) && v.every(isAttack),
  hd_triggers: isStrings,
  hd_symptoms: isStrings,
  hd_reliefs: isStrings,
  hd_medications: (v) => isObj(v) && Array.isArray(v.items)
    && v.items.every((m) => isObj(m) && typeof m.id === 'string' && typeof m.name === 'string'),
  hd_notification_default: (v) => isObj(v) && typeof v.enabled === 'boolean',
};

/** The first key whose contents aren't what Lidd writes, or null. */
export function findBrokenKey(data: DiaryData): string | null {
  for (const [key, check] of Object.entries(CHECKS)) {
    if (!(key in data)) continue;
    try { if (!check(JSON.parse(data[key]))) return key; }
    catch { return key; }
  }
  return null;
}
