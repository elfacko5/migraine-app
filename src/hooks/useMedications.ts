import { useState, useCallback } from 'react';
import { store } from '../lib/store';
import type { DeletedMedName, MedGuides, Medication } from '../types';
import { cleanDeleted, cleanGuides, editMakesDuplicate, findDuplicate, formOf, sameMedName, withDeleted, withGuide, withoutDeleted } from '../utils/medResolve';
import { runM3 } from '../utils/medMigrations';

const KEY = 'hd_medications';

/** `hd_medications`. `updatedAt` is kept for older backups and exports. */
interface Stored {
  items: Medication[];
  guides: MedGuides;
  deleted?: DeletedMedName[];
  updatedAt: string;
}

const EMPTY = (): Stored => ({ items: [], guides: {}, deleted: [], updatedAt: new Date(0).toISOString() });

// A stored object with no `guides` (everything written before 0a) reads as
// `guides: {}` — migration M2, read-time, nothing written back.
function load(): Stored {
  try {
    const raw = store.getItem(KEY);
    if (!raw) return EMPTY();
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.items)) return EMPTY();
    return {
      items: parsed.items,
      guides: cleanGuides(parsed.guides),
      deleted: cleanDeleted(parsed.deleted),
      updatedAt: parsed.updatedAt ?? new Date(0).toISOString(),
    };
  } catch {
    return EMPTY();
  }
}

// M3 (0b): the one-time move of per-medicine limits into guides, applied to
// what was just loaded. Written back with the **same `updatedAt`** — it is a
// migration, not an edit. See `utils/medMigrations.ts` for the rule and the marker.
function migrate(stored: Stored): Stored {
  const r = runM3(stored.items, stored.guides, store);
  if (!r.changed) return stored;
  const next = { ...stored, guides: r.guides };
  try { store.setItem(KEY, JSON.stringify(next)); } catch { /* the in-memory guides still apply */ }
  return next;
}

function save(items: Medication[], guides: MedGuides, deleted: DeletedMedName[]): void {
  store.setItem(KEY, JSON.stringify({ items, guides, deleted, updatedAt: new Date().toISOString() }));
}

export function useMedications() {
  const [initial] = useState(() => migrate(load()));
  const [medications, setMedicationsState] = useState<Medication[]>(initial.items);
  // Held and kept in step with the list. Read through
  // `guideFor` by Today and Insights (0b).
  const [guides, setGuidesState] = useState<MedGuides>(initial.guides);
  // Names deleted from the library, saved under the same stamp. Read by the
  // chips, the voice list and the overuse warnings; never removes a dose.
  const [deleted, setDeletedState] = useState<DeletedMedName[]>(initial.deleted ?? []);
  const commit = useCallback((items: Medication[], nextDeleted: DeletedMedName[] = deleted) => {
    save(items, guides, nextDeleted);
    setMedicationsState(items);
    setDeletedState(nextDeleted);
  }, [guides, deleted]);

  /** Adds a medicine. **Refuses an exact duplicate** (same name, form and strength,
   *  `sameMedicine`) and returns false, as a last check behind the wizard's own
   *  on step 2 (plan, Q4 item 2). */
  const addMedication = useCallback((med: Omit<Medication, 'id' | 'createdAt'>): boolean => {
    if (findDuplicate(med, medications)) return false;
    // A name that was deleted comes back: its past doses resolve to the new
    // entry by name again, and the name leaves the deleted list (item 216).
    commit([...medications, { ...med, id: crypto.randomUUID(), createdAt: new Date().toISOString() }], withoutDeleted(deleted, med.name));
    return true;
  }, [medications, deleted, commit]);

  type Patch = Partial<Omit<Medication, 'id' | 'createdAt'>>;
  /** Several edits as one write and one stamp: two edits in
   *  a row would each map the list from the same render and the second
   *  would drop the first. */
  /** **Refuses an edit that would make an exact twin** (Q4 item 2, write time,
   *  behind the form's own check while open) and
   *  returns the entry it would duplicate. An entry that already matched before
   *  the edit does not count, so an existing pair is never trapped. Returns
   *  null when written. */
  const updateMedications = useCallback((updates: { id: string; patch: Patch }[]): Medication | null => {
    const byId = new Map(updates.map((u) => [u.id, u.patch]));
    for (const m of medications) {
      const patch = byId.get(m.id);
      if (!patch) continue;
      const after = { ...m, ...patch };
      const twin = editMakesDuplicate(m, { name: after.name, form: formOf(after), strength: after.strength, dose: after.dose }, medications);
      if (twin) return twin;
    }
    // A rename to a name on the deleted list is a re-add in effect: the name
    // leaves the list, or it would count as deleted again if the entry were
    // ever renamed away.
    let nextDeleted = deleted;
    for (const u of updates) if (u.patch.name) nextDeleted = withoutDeleted(nextDeleted, u.patch.name);
    commit(medications.map((m) => (byId.has(m.id) ? { ...m, ...byId.get(m.id) } : m)), nextDeleted);
    return null;
  }, [medications, deleted, commit]);

  /** Removes the medicine from the library, and nothing else: no snapshot is
   *  touched (item 222). Its name goes on the deleted list — unless another
   *  entry of that name is still in the library — so the chips, the voice list
   *  and the overuse warnings stop offering and counting it. */
  const removeMedication = useCallback((id: string) => {
    const gone = medications.find((m) => m.id === id);
    if (!gone) return;
    const rest = medications.filter((m) => m.id !== id);
    const nameStays = rest.some((m) => sameMedName(m.name, gone.name));
    commit(rest, nameStays ? deleted : withDeleted(deleted, gone.name, new Date().toISOString()));
  }, [medications, deleted, commit]);

  /** Sets one type's monthly guide (days), or clears it back to the guideline
   *  when `days` is undefined. Saved with the list under one stamp. */
  const setGuide = useCallback((key: keyof MedGuides, days: number | undefined) => {
    const next = withGuide(guides, key, days);
    // Nothing changed (Done on the number already shown, Clear with nothing
    // set): write nothing. Storing the guideline number would turn "the
    // guideline" into "set by you".
    if (JSON.stringify(next) === JSON.stringify(guides)) return;
    save(medications, next, deleted);
    setGuidesState(next);
  }, [guides, medications, deleted]);

  return { medications, guides, deleted, setGuide, addMedication, updateMedications, removeMedication };
}
