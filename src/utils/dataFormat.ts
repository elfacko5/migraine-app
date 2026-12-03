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
