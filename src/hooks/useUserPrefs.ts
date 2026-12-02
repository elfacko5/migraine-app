import { useState, useCallback } from 'react';
import { store } from '../lib/store';
import type { NotificationConfig } from '../types';
import { DEFAULT_NOTIFICATION_CONFIG } from '../utils/notifications';
import { pruneRetired } from '../utils/retired';

export const DEFAULT_TRIGGERS = [
  'Stress', 'Poor sleep', 'Alcohol', 'Caffeine', 'Bright light',
  'Loud noise', 'Skipped meal', 'Weather change', 'Hormones',
  'Menstruation', 'Screen time',
];

export const DEFAULT_SYMPTOMS = [
  'Nausea', 'Vomiting', 'Aura', 'Light sensitivity', 'Sound sensitivity',
  'Dizziness', 'Neck stiffness',
];

export const DEFAULT_RELIEFS = [
  'Dark room', 'Quiet room',
  'Peppermint oil', 'Sleep / rest', 'Cold shower', 'Hot shower',
  'Fresh air', 'Hydration', 'Caffeine', 'Eye mask',
  'Food', 'Exercise',
];

export const PAIN_AREAS = [
  // Front
  'Forehead left', 'Forehead right',
  'Temple left', 'Temple right',
  'Eye left', 'Eye right',
  'Nose',
  'Cheek left', 'Cheek right',
  'Jaw left', 'Jaw right',
  // Back
  'Top of head',
  'Crown left', 'Crown right',
  'Occiput left', 'Occiput right',
  'Nape left', 'Nape right',
  'Neck left', 'Neck right',
];

/**
 * Entries retired from the trigger/symptom/relief lists.
 *
 * The lists are add-only and have no removal UI, so a junk entry typed once
 * stays. Pruning here, on every path that produces a list, removes it.
 *
 * Matched case-insensitively on the trimmed string. Add to this list rather
 * than editing stored data by hand; it is the only mechanism there is.
 */
// The retired-entry list moved to utils/retired.ts, because the same names
// have to be kept out of the Insights tallies — which are built from attack
// history, not from these lists — and a util can be imported by stats.ts
// without a hook coming with it.
const prune = pruneRetired;

function loadList(key: string, defaults: string[]): string[] {
  try {
    const raw = store.getItem(key);
    if (!raw) return defaults;
    const stored = JSON.parse(raw);
    if (!Array.isArray(stored)) return defaults;
    // Append any newly-added built-in defaults not already present, so new
    // options propagate to existing users (the list is add-only — never pruned).
    const merged = [...stored];
    for (const d of defaults) if (!merged.includes(d)) merged.push(d);
    return prune(merged);
  } catch { return defaults; }
}

function loadNotifDefault(): NotificationConfig {
  try {
    const raw = store.getItem('hd_notification_default');
    return raw ? JSON.parse(raw) : DEFAULT_NOTIFICATION_CONFIG;
  } catch { return DEFAULT_NOTIFICATION_CONFIG; }
}

export function useUserPrefs() {
  const [triggers, setTriggersState] = useState<string[]>(() => loadList('hd_triggers', DEFAULT_TRIGGERS));
  const [symptoms, setSymptomsState] = useState<string[]>(() => loadList('hd_symptoms', DEFAULT_SYMPTOMS));
  const [reliefs, setReliefsState] = useState<string[]>(() => loadList('hd_reliefs', DEFAULT_RELIEFS));
  const [defaultNotifConfig, setDefaultNotifConfigState] = useState<NotificationConfig>(loadNotifDefault);

  const setTriggers = useCallback((next: string[]) => {
    store.setItem('hd_triggers', JSON.stringify(next));
    setTriggersState(next);
  }, []);

  const setSymptoms = useCallback((next: string[]) => {
    store.setItem('hd_symptoms', JSON.stringify(next));
    setSymptomsState(next);
  }, []);

  const setReliefs = useCallback((next: string[]) => {
    store.setItem('hd_reliefs', JSON.stringify(next));
    setReliefsState(next);
  }, []);

  const setDefaultNotifConfig = useCallback((cfg: NotificationConfig) => {
    store.setItem('hd_notification_default', JSON.stringify(cfg));
    setDefaultNotifConfigState(cfg);
  }, []);

  const addTrigger = useCallback((label: string) => {
    const next = [...triggers, label];
    setTriggers(next);
  }, [triggers, setTriggers]);

  const addSymptom = useCallback((label: string) => {
    const next = [...symptoms, label];
    setSymptoms(next);
  }, [symptoms, setSymptoms]);

  const addRelief = useCallback((label: string) => {
    const next = [...reliefs, label];
    setReliefs(next);
  }, [reliefs, setReliefs]);

  return {
    triggers, symptoms, reliefs, addTrigger, addSymptom, addRelief,
    defaultNotifConfig, setDefaultNotifConfig,
  };
}
