import { useState, useCallback } from 'react';
import { store } from '../lib/store';
import type { Hit6Entry } from '../types';
import { hit6Score } from '../utils/hit6';

const KEY = 'hd_hit6';
// Its own key: clearing the Today card is about the screen, not the record.
const DISMISS_KEY = 'hd_hit6_dismissed';

interface Stored {
  items: Hit6Entry[];
  updatedAt: string;
}

function load(): Stored {
  try {
    const raw = store.getItem(KEY);
    if (!raw) return { items: [], updatedAt: new Date(0).toISOString() };
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.items)) return { items: [], updatedAt: new Date(0).toISOString() };
    return { items: parsed.items, updatedAt: parsed.updatedAt ?? new Date(0).toISOString() };
  } catch {
    return { items: [], updatedAt: new Date(0).toISOString() };
  }
}

function save(items: Hit6Entry[]): void {
  store.setItem(KEY, JSON.stringify({ items, updatedAt: new Date().toISOString() }));
}

/** Completed HIT-6 questionnaires, oldest first. */
export function useHit6() {
  const [entries, setEntries] = useState<Hit6Entry[]>(() => load().items);
  const [dismissedAt, setDismissedAt] = useState<string | null>(() => store.getItem(DISMISS_KEY));

  const commit = useCallback((items: Hit6Entry[]) => {
    save(items);
    setEntries(items);
  }, []);

  const addHit6 = useCallback((answers: number[]) => {
    const entry: Hit6Entry = {
      id: crypto.randomUUID(),
      takenAt: new Date().toISOString(),
      answers,
      score: hit6Score(answers),
    };
    commit([...entries, entry]);
    return entry;
  }, [entries, commit]);

  const removeHit6 = useCallback((id: string) => {
    commit(entries.filter((e) => e.id !== id));
  }, [entries, commit]);

  /** Clear the Today card for this cycle. See hit6Due for why it persists. */
  const dismissHit6 = useCallback(() => {
    const at = new Date().toISOString();
    store.setItem(DISMISS_KEY, at);
    setDismissedAt(at);
  }, []);

  return { hit6Entries: entries, hit6DismissedAt: dismissedAt, addHit6, removeHit6, dismissHit6 };
}
