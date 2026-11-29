/**
 * One question per page (June, 2026-11-29). The offer's three questions used
 * to share one "A few more" page — three chip groups, ~20 chips, read as a
 * wall. Someone who said yes to the offer has already chosen to answer, so
 * the extra pages cost nothing; each page's title is its question, so the
 * chips carry no section heading.
 *
 * Kept out of `MoreQuestions.tsx` so that file exports only components and
 * strings (react-refresh).
 */
export type ExtraStep = 'felt' | 'also' | 'tried';

export const EXTRA_TITLES: Record<ExtraStep, string> = {
  felt: 'What does it feel like?',
  also: 'Any other symptoms?',
  tried: 'What have you tried?',
};
