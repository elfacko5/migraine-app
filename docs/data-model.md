# Data model, storage and sync

Moved out of `CLAUDE.md` on 2026-11-29 so a session reads it only when it touches this area. The reasoning behind these rules is in `docs/decisions.md`.

## The snapshot data model

```ts
interface Snapshot {
  time: string;                              // ISO timestamp
  areas: Record<string, number>;            // { 'Temple right': 7 }
  symptoms: string[];
  reliefs: string[];
  medication: { name: string; dose: string; amount?: number } | null;
  note: string | null;
  source: 'manual' | 'notification_yes' | 'notification_no_change';
}

interface Attack {
  id: number;           // Date.now() — notification timer key
  snapshots: Snapshot[];
  end: string | null;   // null = ongoing
  triggers: string[];
  notificationConfig: NotificationConfig;
  updatedAt?: string;   // last write (was the sync key; kept for exports)
}
```

- `medication.amount`: units at intake, read only through `doseUnits`. Optional, nothing back-filled.
- `notification_no_change`: first-class source for plateau analytics (`longestPlateauMinutes`, `hasMedicationNonResponse`).
- **Stored snapshots are never rewritten.** `AttackDetail`'s timeline is the record of what was logged.

### `hd_` keys

| Key | Type | Description |
|-----|------|-------------|
| `hd_attacks` | `Attack[]` | All attack records |
| `hd_triggers` / `hd_symptoms` / `hd_reliefs` | `string[]` | User's lists (seeded from defaults, add-only) |
| `hd_medications` | `{ items, guides, deleted, updatedAt }` | Medication library |
| `hd_hit6` | `{ items, updatedAt }` | HIT-6 questionnaires |
| `hd_notification_default` | `NotificationConfig` | Saved notification preference |
| `hd_text_scale` / `hd_theme` / `hd_attack_mode` / `hd_brightness` / `hd_font` | settings | UI preferences |
| `hd_attack_mode_auto` / `hd_system_text` | `boolean` | Auto attack mode / follow iPhone text size |
| `hd_onboarded` | `boolean` | First-run welcome passed (`useSettings`); see decisions.md, "First run" |

All reads/writes through hooks (`useAttacks`, `useUserPrefs`, `useMedications`, `useSettings`, `useHit6`), and the hooks through **`store`** (`src/lib/store.ts`) — never `localStorage` directly for an `hd_` key. **`RETIRED_ENTRIES`** (`src/utils/retired.ts`) is the only way to remove a junk entry — applied on every list path and in stats aggregates. Export/import via `src/utils/backup.ts`; `hd_last_export` is left out of both.

## Data version, import and keeping a copy (2026-12-03)

- **`hd_data_version`** is the shape of the stored data (`DATA_VERSION`, 1 for Lidd 1.0; absent means 1). A change of shape raises it and adds a step to `MIGRATIONS` (`src/utils/dataFormat.ts`). `upgradeData()` runs the steps before the first render, all in memory before any write; on the phone the old data is copied to `lidd/diary.before-v{n}.json` first. Writes are all or nothing (`writeMigrated`), and nothing migrates while the file is locked. A newer version (or a newer diary file `format`), a failed step, or a locked file that needs migrating shows `UpdateNeeded` and nothing writes.
- **Before shipping any version that changes the shape:** run `npm run data-checks` with the new step, then install the old build on a device, log, install the new one over it and compare.
- **Import replaces.** `hd_` keys not in the file are removed. The file is migrated and checked (`findBrokenKey`) before anything is written; a newer or damaged file changes nothing. Checks cover only what every version has written, so an old backup isn't refused for being old.
- **This phone only, never exported or imported:** `hd_last_export`, `hd_backup_snooze`, `hd_install_snooze`.
- **Browser:** `navigator.storage.persist()` is asked for at boot.

## Where the diary lives (2026-12-02)

Nothing leaves the device. No account, no server: Supabase sync was removed on 2026-12-02 (`docs/decisions.md`, "The diary stays on the phone").

- **Native (iOS):** every `hd_` key is in `Library/lidd/diary.json` (Capacitor `Directory.Library`), which iOS keeps and includes in the phone's iCloud or computer backup. The web view's `localStorage` can be cleared by iOS, so it is only a **mirror**, written on every change.
  - `initStore()` reads the file into memory before the first render (`main.tsx`); reads are synchronous from memory. Writes land in memory, then the mirror, then the file a moment later, one write at a time, through `diary.next.json` and a rename. Load falls back to `diary.next.json` if a crash left only that.
  - `lidd_store_rev` (not `hd_`) counts changes in the mirror; the file carries the count it was saved at. Load takes the mirror only if its count is higher (a file write failed, or Delete all data emptied it). An iOS-cleared mirror has no count, so it never wins. A mirror write that fails (localStorage full) drops the count, so an incomplete mirror can never win.
  - Both files readable: the higher count wins. Only `diary.next.json` readable: it is renamed into place before any write.
  - **Missing, unreadable and damaged are three different answers.** Missing (and never made, per the `lidd_diary_file_made` UserDefaults marker): first launch, the mirror is copied in and read back. Unreadable (the read itself fails, e.g. woken before the phone's first unlock): the session is **locked**: it never writes the file, shows the mirror, holds queued notification answers and Siri entries, doesn't update the widget, and re-reads the file on every return to the front (Capacitor `resume`, `visibilitychange`, `focus`), reloading once it reads. Damaged (reads but isn't a diary): moved to `diary.damaged-<ms>.json`, never deleted, and the diary carries on from the mirror.
  - Import and Delete all data both wait for the file write (`flushStore`) before reloading or rendering.
  - Leftover Supabase `sb-` keys are removed at boot.
- **Browser (PWA, dev server):** `store` is plain `localStorage`. No file and no backup; Export is the only copy.

Checked on the simulator (2026-12-02): an existing 47-attack diary copied across with all 10 keys identical; a change reached the file within milliseconds; with the web view's LocalStorage folder deleted, the app reopened with all 47 attacks and rebuilt the mirror; a locked start recovered by itself when the file became readable; a damaged file was moved aside and the diary carried on. Reviewed in four passes (aa53fc0 → 3c5ee3a). **Open, June's call:** a damaged file *and* an empty mirror opens an empty diary with no notice; the damaged copy is kept but nothing reads it.
