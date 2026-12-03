import { useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { store } from '../lib/store';
import type { Attack } from '../types';
import { useNowTick } from '../hooks/useNowTick';
import { BACKUP_SNOOZE_KEY, INSTALL_SNOOZE_KEY, lastExportAt } from '../utils/backup';
import { keepSafeCard } from '../utils/keepSafe';
import { formatDatetime } from '../utils/format';

const inBrowserTab = () =>
  !Capacitor.isNativePlatform()
  && !window.matchMedia('(display-mode: standalone)').matches
  && (navigator as Navigator & { standalone?: boolean }).standalone !== true;

/**
 * Today's one quiet card about not losing the diary (2026-12-03): in a browser
 * tab, adding Lidd to the Home Screen; otherwise, saving a copy once there is
 * something new to lose (10 attacks or 30 days since the last export). "Not
 * now" puts it off for 30 days. It states what is true and never that
 * something should have been done.
 */
export function KeepSafeCard({ attacks, onExport }: { attacks: Attack[]; onExport: () => void }) {
  useNowTick(60_000);
  const [, setPutOff] = useState(0);
  const lastExport = lastExportAt();
  const card = keepSafeCard({
    attackIds: attacks.map((a) => a.id),
    lastExport,
    backupSnooze: store.getItem(BACKUP_SNOOZE_KEY),
    installSnooze: store.getItem(INSTALL_SNOOZE_KEY),
    inBrowserTab: inBrowserTab(),
  });
  if (!card) return null;

  const install = card === 'install';
  function notNow() {
    store.setItem(install ? INSTALL_SNOOZE_KEY : BACKUP_SNOOZE_KEY, new Date().toISOString());
    setPutOff((n) => n + 1);
  }

  return (
    <section className="rounded-card bg-bg-surface p-card">
      <h2 className="font-medium text-text-primary">{install ? 'Add Lidd to your Home Screen' : 'Keep a copy of your diary'}</h2>
      <p className="mt-1 text-sm leading-relaxed text-text-secondary">
        {install
          // On iOS the Home Screen app has its own storage, so the diary has
          // to be carried across.
          ? 'A browser can clear a website’s data. The Home Screen app is safer, but may start empty: export here first, then import there.'
          : `Export saves it to a file.${lastExport ? ` Last copy: ${formatDatetime(lastExport)}.` : ''}`}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={onExport} className="btn-secondary btn-compact">Export</button>
        <button type="button" onClick={notNow} className="btn-tertiary btn-compact">Not now</button>
      </div>
    </section>
  );
}
