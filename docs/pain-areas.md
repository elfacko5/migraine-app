# Pain areas and the head diagram

Moved out of `CLAUDE.md` on 2026-11-29 so a session reads it only when it touches this area. The reasoning behind these rules is in `docs/decisions.md`.

## Pain areas

20 zones in `PAIN_AREAS` (`useUserPrefs.ts`). **Zone-name strings must stay stable** (rename orphans stored data). Front mirrored (11 zones), back not mirrored (9). Shared viewBox 332×513, aligned on crown.

- Disabled = texture (hatch + recess fill), not just tone. Paint order: disabled ground → selectable body → dividers → selected fills → details.
- Dividers = `zones.map(z => z.path)`. Selected fill stroke 3 to cover dashes. `DIVIDER_COLOR` 3.15:1 (WCAG 1.4.11).
- Features quietest → inert → silhouette → dividers → fills (loudest).
- Focused zone outline: `sevStroke(severity)`, never accent.
- Front/Back labels via `SideLabel` (equal-width grid cell).
