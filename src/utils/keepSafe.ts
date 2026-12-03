// Which "keep your diary safe" card Today shows, if any. Pure.

const DAY = 86_400_000;
export const EXPORT_EVERY_ATTACKS = 10;
export const EXPORT_EVERY_DAYS = 30;
export const SNOOZE_DAYS = 30;

export interface KeepSafeInput {
  /** Defaults to the clock. */
  now?: number;
  /** Attack ids, which are the time each was logged. */
  attackIds: number[];
  lastExport: string | null;
  backupSnooze: string | null;
  installSnooze: string | null;
  /** A browser tab, not the phone app and not opened from the Home Screen. */
  inBrowserTab: boolean;
}

const snoozed = (at: string | null, now: number) => at !== null && now - Date.parse(at) < SNOOZE_DAYS * DAY;

export function keepSafeCard(i: KeepSafeInput): 'install' | 'export' | null {
  const now = i.now ?? Date.now();
  if (i.attackIds.length === 0) return null;
  if (i.inBrowserTab && !snoozed(i.installSnooze, now)) return 'install';
  if (snoozed(i.backupSnooze, now)) return null;
  const since = i.lastExport ? Date.parse(i.lastExport) : null;
  const fresh = i.attackIds.filter((id) => since === null || id > since);
  if (fresh.length === 0) return null;
  const from = since ?? Math.min(...fresh);
  return fresh.length >= EXPORT_EVERY_ATTACKS || now - from >= EXPORT_EVERY_DAYS * DAY ? 'export' : null;
}
