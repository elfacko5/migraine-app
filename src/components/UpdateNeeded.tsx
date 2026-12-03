import { StatusNotice, UpdateMark } from './StatusNotice';

/** Shown instead of the app when this build can't safely open the diary: it
 *  was saved by a newer Lidd, or bringing an older one up to date failed.
 *  Nothing behind this writes. */
export function UpdateNeeded({ failed }: { failed: boolean }) {
  return (
    <main className="mx-auto max-w-2xl px-gutter" style={{ paddingTop: 'calc(3rem + env(safe-area-inset-top))' }}>
      <StatusNotice icon={<UpdateMark />} title={failed ? 'Lidd couldn’t open your diary' : 'Your diary is from a newer Lidd'}>
        {failed
          ? 'Nothing was changed. An update to Lidd may fix this.'
          : 'Update Lidd to open it. Nothing was changed.'}
      </StatusNotice>
    </main>
  );
}
