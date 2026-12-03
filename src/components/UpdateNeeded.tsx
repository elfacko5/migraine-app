import { StatusNotice, UpdateMark } from './StatusNotice';

const COPY = {
  newer: ['Your diary is from a newer Lidd', 'Update Lidd to open it. Nothing was changed.'],
  failed: ['Lidd couldn’t open your diary', 'Nothing was changed. An update to Lidd may fix this.'],
  locked: ['Lidd can’t read your diary yet', 'Nothing was changed. Unlock your phone, then open Lidd again.'],
} as const;

/** Shown instead of the app when this build can't safely open the diary: it
 *  was saved by a newer Lidd, or an older one couldn't be brought up to date
 *  (a step failed, or the file can't be read yet). Nothing behind this writes. */
export function UpdateNeeded({ reason }: { reason: keyof typeof COPY }) {
  const [title, body] = COPY[reason];
  return (
    <main className="mx-auto max-w-2xl px-gutter" style={{ paddingTop: 'calc(3rem + env(safe-area-inset-top))' }}>
      <StatusNotice icon={<UpdateMark />} title={title}>{body}</StatusNotice>
    </main>
  );
}
