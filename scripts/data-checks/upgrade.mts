// The data format's checks: an upgrade keeps everything, a newer or broken
// diary is refused, and the backup reminder's rule. Run: npm run data-checks.
//
// There is no version 2 yet, so the upgrade runs a stand-in step. When a real
// one is added to MIGRATIONS, run it here on `v1` too.
import assert from 'node:assert/strict';
import { DATA_VERSION, DATA_VERSION_KEY, MIGRATIONS, findBrokenKey, migrateData, remindersToCancel, writeMigrated, type DiaryData } from '../../src/utils/dataFormat.ts';
import { keepSafeCard } from '../../src/utils/keepSafe.ts';
import { library } from '../med-checks/seed.mts';

/** A diary as Lidd 1.0 writes it, including an attack in the first commit's
 *  shape and fields a later version might not know. */
const v1: DiaryData = {
  hd_attacks: JSON.stringify([
    { id: 1, snapshots: [{ time: '2026-07-01T08:00:00.000Z', areas: { 'Right eye': 6 }, symptoms: [], reliefs: [], medication: null, note: null, source: 'manual' }], end: null, triggers: [], notificationConfig: { enabled: false, mode: 'adaptive', fixedIntervalMinutes: 60 } },
    { id: 2, snapshots: [], end: '2026-07-02T08:00:00.000Z', triggers: ['Stress'], impact: 2, somethingElse: true },
  ]),
  hd_triggers: '["Stress"]',
  hd_medications: JSON.stringify({ items: library, guides: {}, deleted: [] }),
  hd_theme: 'light',
  hd_hit6: '{"items":[]}',
};

assert.equal(findBrokenKey(v1), null, 'a 1.0 diary passes the checks');
assert.deepEqual(migrateData(v1, 1), { kind: 'current' }, 'unstamped data is version 1');

const up = migrateData(v1, 2, { 1: (d) => ({ ...d, hd_new: '1' }) });
assert.equal(up.kind, 'migrated');
if (up.kind === 'migrated') {
  for (const [k, v] of Object.entries(v1)) assert.equal(up.data[k], v, `${k} survives the upgrade`);
  assert.equal(up.data[DATA_VERSION_KEY], '2');
  assert.deepEqual(migrateData(up.data, 2, {}), { kind: 'current' }, 'running twice changes nothing');
}
assert.throws(() => migrateData(v1, 2, {}), 'a missing step throws');
assert.deepEqual(migrateData({ [DATA_VERSION_KEY]: '99' }), { kind: 'newer' });
assert.deepEqual(migrateData({ [DATA_VERSION_KEY]: 'x' }), { kind: 'newer' });
for (let v = 1; v < DATA_VERSION; v++) assert.ok(MIGRATIONS[v], `step from ${v} exists`);

for (const [key, bad] of [
  ['hd_attacks', '{"a":1}'], ['hd_attacks', '[{"id":1}]'], ['hd_attacks', '[{'],
  ['hd_triggers', '[1]'], ['hd_medications', '[]'], ['hd_notification_default', 'null'],
]) assert.equal(findBrokenKey({ ...v1, [key]: bad }), key, `${key} = ${bad} is refused`);

// A write that fails part way leaves the old data exactly as it was.
{
  const old: DiaryData = { hd_a: '1', hd_b: '2', hd_gone: '3' };
  const held = new Map(Object.entries(old));
  let fail = true;
  const kv = {
    setItem(k: string, v: string) { if (fail && k === 'hd_b') { fail = false; throw new Error('full'); } held.set(k, v); },
    removeItem(k: string) { held.delete(k); },
  };
  assert.throws(() => writeMigrated(kv, old, { hd_a: 'x', hd_new: 'y', hd_b: 'z', [DATA_VERSION_KEY]: '2' }));
  assert.deepEqual(Object.fromEntries(held), old);
}

const att = (id: number, end: string | null, enabled = true) => ({ id, end, notificationConfig: { enabled } });
assert.deepEqual(
  remindersToCancel(JSON.stringify([att(1, null), att(2, null), att(3, null), att(4, null)]),
    JSON.stringify([att(1, null), att(2, '2026-01-01'), att(3, null, false)])),
  [2, 3, 4], 'an ongoing attack the backup brings back keeps its reminder');

const now = Date.parse('2026-12-03T00:00:00Z');
const day = 86_400_000;
const base = { now, lastExport: null, backupSnooze: null, installSnooze: null, inBrowserTab: false };
const ago = (d: number) => now - d * day;
const iso = (d: number) => new Date(ago(d)).toISOString();
assert.equal(keepSafeCard({ ...base, attackIds: [] }), null);
assert.equal(keepSafeCard({ ...base, attackIds: [ago(5)] }), null);
assert.equal(keepSafeCard({ ...base, attackIds: [ago(31)] }), 'export');
assert.equal(keepSafeCard({ ...base, attackIds: Array.from({ length: 10 }, (_, i) => ago(1) + i) }), 'export');
assert.equal(keepSafeCard({ ...base, attackIds: [ago(90)], lastExport: iso(60) }), null, 'nothing new to lose');
assert.equal(keepSafeCard({ ...base, attackIds: [ago(2)], lastExport: iso(31) }), 'export');
assert.equal(keepSafeCard({ ...base, attackIds: [ago(31)], backupSnooze: iso(3) }), null);
assert.equal(keepSafeCard({ ...base, attackIds: [ago(1)], inBrowserTab: true }), 'install');

console.log('data checks passed');
