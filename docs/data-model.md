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
  updatedAt?: string;   // last-write-wins key for sync
}
```

- `medication.amount`: units at intake, read only through `doseUnits`. Optional, nothing back-filled.
- `notification_no_change`: first-class source for plateau analytics (`longestPlateauMinutes`, `hasMedicationNonResponse`).
- **Stored snapshots are never rewritten.** `AttackDetail`'s timeline is the record of what was logged.

### localStorage keys

| Key | Type | Description |
|-----|------|-------------|
| `hd_attacks` | `Attack[]` | All attack records |
| `hd_triggers` / `hd_symptoms` / `hd_reliefs` | `string[]` | User's lists (seeded from defaults, add-only) |
| `hd_medications` | `{ items, guides, deleted, updatedAt }` | Medication library |
| `hd_hit6` | `{ items, updatedAt }` | HIT-6 questionnaires |
| `hd_notification_default` | `NotificationConfig` | Saved notification preference |
| `hd_text_scale` / `hd_theme` / `hd_attack_mode` / `hd_brightness` / `hd_font` | settings | UI preferences |
| `hd_attack_mode_auto` / `hd_system_text` | `boolean` | Auto attack mode / follow iPhone text size |

All reads/writes through hooks (`useAttacks`, `useUserPrefs`, `useMedications`, `useSettings`). **`RETIRED_ENTRIES`** (`src/utils/retired.ts`) is the only way to remove a junk entry — applied on every list path including post-union sync, and in stats aggregates. Export/import via `src/utils/backup.ts`.

## Cross-device sync (Supabase, optional)

`localStorage` authoritative for all reads. When signed in, every local write best-effort pushed to Supabase. Failure never blocks or rolls back. `SyncIndicator` surfaces errors.

- `supabase.ts` exports `null` if env unset (the flag every sync-aware hook checks).
- Email-only auth with OTP code fallback (iOS Safari opens magic links in Safari, not the PWA).
- Sync on mount **and** on `visibilitychange`/`focus` (iOS keeps backgrounded PWA alive in memory).
- Attacks: per-id `updatedAt` last-write-wins. Lists: plain union. Medications/HIT-6: whole-list last-write-wins.
- **New `Attack`/`Snapshot` fields pushed to Supabase need `alter table`** on existing tables.
- Pull-on-foreground, not realtime.
