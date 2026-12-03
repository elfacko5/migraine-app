import { useEffect, useRef, useState } from 'react';
import type { Medication } from '../types';
import { medLabel } from '../utils/medResolve';
import { useModalStack } from './modalStack';

interface Props {
  medications: Medication[];
  /** Leave onboarding, then open the live log. */
  onLogNow: () => void;
  /** Leave onboarding, then open Settings → Data, where the existing import lives. */
  onRestore: () => void;
  /** Opens the existing add-a-medicine wizard; its sheet sits above this layer. */
  onAddMedicine: () => void;
  /** Leave onboarding for Today. */
  onDone: () => void;
}

// First run (2026-12-03): two screens, then Today. Replaces the six-screen
// draft (three intro slides, monthly guides, "You're set"). Guides are asked
// for from Insights, notifications at the first logged attack, and Today's
// own empty state explains logging — so nothing here repeats them.
//
// A layer inside the app root (`absolute`, never `fixed`), z-40 so every
// Sheet (z-50) opens above it: logging now, the medicine wizard and the
// Data page all reuse the real flows.
const CIRCLE_BUTTON = 'flex size-target shrink-0 items-center justify-center rounded-full bg-bg-raised text-text-primary transition-colors hover:bg-bg-elevated';

export function Onboarding({ medications, onLogNow, onRestore, onAddMedicine, onDone }: Props) {
  const [step, setStep] = useState<'welcome' | 'meds'>('welcome');
  const headingRef = useRef<HTMLHeadingElement>(null);
  // Joins the shared overlay stack so the app behind is inert: `aria-modal`
  // alone isn't honoured by VoiceOver in the WKWebView (see modalStack.ts).
  // Mounted only while shown, so it is always open while it exists.
  const rootRef = useRef<HTMLDivElement>(null);
  useModalStack(true, rootRef);
  useEffect(() => { headingRef.current?.focus({ preventScroll: true }); }, [step]);

  return (
    <div ref={rootRef} data-sheet="" inert={false} className="absolute inset-0 z-40 flex flex-col bg-bg-base" role="dialog" aria-modal="true" aria-labelledby="onboarding-title">
      <div
        className="flex min-h-[4.25rem] items-center px-3 py-3"
        style={{ paddingTop: 'calc(0.75rem + env(safe-area-inset-top))' }}
      >
        {step === 'meds' && (
          <button type="button" onClick={() => setStep('welcome')} aria-label="Back" className={CIRCLE_BUTTON}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5" aria-hidden="true">
              <path d="m15 18-6-6 6-6" />
            </svg>
          </button>
        )}
      </div>

      <div className="mx-auto w-full max-w-2xl min-h-0 flex-1 overflow-y-auto px-gutter sm:px-gutter-wide">
        {step === 'welcome' ? (
          <div className="flex min-h-full flex-col justify-center pb-6">
            <h1 id="onboarding-title" ref={headingRef} tabIndex={-1} className="mb-3 text-[1.75rem] font-semibold leading-tight text-text-strong outline-none">
              Lidd
            </h1>
            <p className="mb-4 text-lg leading-snug text-text-primary">
              A diary for your attacks. Log one in three steps, as it happens or afterwards.
            </p>
            <p className="flex items-center gap-2 text-[0.9375rem] text-text-secondary">
              {/* Lucide `lock`. */}
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4 shrink-0" aria-hidden="true">
                <rect width="18" height="11" x="3" y="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" />
              </svg>
              Stays on this phone. No account.
            </p>
          </div>
        ) : (
          <div className="pb-6">
            <h1 id="onboarding-title" ref={headingRef} tabIndex={-1} className="mb-3 text-[1.75rem] font-semibold leading-tight text-text-strong outline-none">
              What do you take for an attack?
            </h1>
            <p className="mb-5 text-[0.9375rem] leading-normal text-text-secondary">
              You'll pick from these when you log a dose. You can change them later in Settings.
            </p>
            {medications.length > 0 && (
              <ul className="mb-3 space-y-2">
                {medications.map((m) => (
                  <li key={medLabel(m)} className="rounded-card bg-bg-surface p-card text-text-primary">{medLabel(m)}</li>
                ))}
              </ul>
            )}
            <button type="button" onClick={onAddMedicine} className="btn-secondary btn-compact">
              {medications.length > 0 ? 'Add another' : 'Add a medicine'}
            </button>
          </div>
        )}
      </div>

      <div
        className="mx-auto flex w-full max-w-2xl flex-col gap-2 px-gutter pt-3 sm:px-gutter-wide"
        style={{ paddingBottom: 'calc(1rem + env(safe-area-inset-bottom))' }}
      >
        {step === 'welcome' ? (
          <>
            <button type="button" onClick={() => setStep('meds')} className="btn-primary w-full">Get started</button>
            <button type="button" onClick={onLogNow} className="btn-secondary w-full">Having an attack? Log it now</button>
            <button type="button" onClick={onRestore} className="btn-tertiary w-full">Restore from a backup</button>
          </>
        ) : medications.length > 0 ? (
          <button type="button" onClick={onDone} className="btn-primary w-full">Next</button>
        ) : (
          <button type="button" onClick={onDone} className="btn-tertiary w-full">Skip for now</button>
        )}
      </div>
    </div>
  );
}
