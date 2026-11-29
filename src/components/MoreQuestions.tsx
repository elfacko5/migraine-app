import { PAIN_QUALITY_OPTIONS } from '../types';
import { ChipSelector } from './ChipSelector';
import { SymptomIcon, ReliefIcon } from './drawnIcons';
import type { ExtraStep } from './moreQuestionsSteps';

/**
 * The opt-in tail of the two in-attack flows, Live and Update (2026-11-27,
 * Sunny's call). Each flow asks only what makes a complete reading — time,
 * pain and severity, medication — and then offers the rest as a choice:
 * someone deep in an attack saves, someone who can manage it answers more.
 *
 * Nothing is lost by saving at the offer: End asks the same three questions,
 * and Detail keeps them open for 48 h after (`editWindow.ts`).
 *
 * Past and End keep asking these inline — neither is filled in mid-attack.
 */
export const OFFER_TITLE = 'Up for a few more questions?';
export const OFFER_SUBHEAD = 'What it felt like, other symptoms, what you tried. Fine to leave for later.';
/** The offer's two buttons answer its question (June, 2026-11-29): a bare
 *  "Save" / "A few more" didn't say which one ends the flow. The footer wraps
 *  them onto two rows when both won't fit on one (large text). */
export const OFFER_MORE_LABEL = 'Yes, a few more';
export const OFFER_SAVE_LABEL = 'No, save now';

/** One of the offer's questions, alone on its page — see `moreQuestionsSteps.ts`. */
export function MoreQuestionsStep({ part, painQuality, onPainQuality, symptomOptions, symptoms, onSymptoms, onAddSymptom, reliefOptions, reliefs, onReliefs, onAddRelief }: {
  part: ExtraStep;
  painQuality: string[];
  onPainQuality: (v: string[]) => void;
  symptomOptions: string[];
  symptoms: string[];
  onSymptoms: (v: string[]) => void;
  onAddSymptom: (s: string) => void;
  reliefOptions: string[];
  reliefs: string[];
  onReliefs: (v: string[]) => void;
  onAddRelief: (r: string) => void;
}) {
  if (part === 'felt') {
    return <ChipSelector options={PAIN_QUALITY_OPTIONS} selected={painQuality} onChange={onPainQuality} />;
  }
  if (part === 'also') {
    return (
      <ChipSelector options={symptomOptions} selected={symptoms}
        onChange={onSymptoms} onAddCustom={onAddSymptom}
        renderIcon={(s) => <SymptomIcon name={s} className="h-4 w-4" />} />
    );
  }
  return (
    <ChipSelector options={reliefOptions} selected={reliefs}
      onChange={onReliefs} onAddCustom={onAddRelief}
      renderIcon={(r) => <ReliefIcon name={r} className="h-4 w-4" />} />
  );
}
