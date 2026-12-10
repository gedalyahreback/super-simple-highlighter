# HigherLight revival: frame-aware highlighting and color mixing

Date: 2026-12-10. Extends [V2 implementation spec](v2-implementation-spec.md).

## User report
Selecting text in a LinkedIn article produced “Creating a highlight within a subframe of a page is currently unsupported.” The next build must support eligible embedded documents, a richer palette and mixing overlapping colors.

## Current baseline
Master contains the April 22 merge adding palette UI, per-style opacity and blend modes, migration, docs and minimal tests. Its manifest is still MV2 4.0.3. The context menu handler explicitly rejects frameUrl != tab.url; the navigation handler skips frameId != 0; ChromeTabs messages do not target a frame. Rendering uses mark wrappers. The existing V2 architecture is a plan, not evidence of a completed MV3 runtime.

## P0: frame support
- Migrate to MV3 service worker and content scripts. Use all_frames and match_origin_as_fallback as appropriate with granted host permissions.
- Route context menu events by info.frameId; selection messages by sender.frameId/documentId; target the correct document. For popup/keyboard actions track focused selection and guard against stale selections.
- Save top-level URL, frame URL, stable frame ancestry/locator, exact quote, surrounding context and structural/position anchors. Frame IDs are transient, not durable keys. Never silently match the wrong one of duplicate frame URLs.
- Restore in every eligible document, including dynamically mounted/nested frames; observe SPA navigation and DOM changes. Aggregate highlights across frames in popup.
- For unpermitted frames or browser-restricted documents show actionable non-modal feedback. Native PDF viewer and editable fields are outside initial scope.
- Keep data local by default.

## P0: palette
Retain Canva-like picker, hex/RGB, opacity, recent colors and saved presets from existing plan. Propose 24 initial swatches, unlimited reusable colors, favorites, and theme-aware contrast. Keep quick access through context menu and keyboard shortcuts.

## P0: overlap rendering
- Store each highlight independently. Partition resolved text intervals at every start/end boundary; each output segment holds all intersecting source IDs.
- Prefer CSS Custom Highlight API for solid colors, without modifying host DOM. Compute one composite color per segment; do not rely on browser stacking to implement intended mixing.
- Default pigment-inspired mixing: deterministic order-independent subtractive approximation, with opacity, duplicate-style deduplication and contrast handling. Example intended combinations: yellow + cyan-blue = green; pink + cyan-blue = purple; yellow + pink = orange. These are illustrative palette targets, not precise physical pigment behavior.
- Offer normal alpha layering, multiply/screen/overlay as compatible with existing style records, and newest-wins replacement. Stripes are optional later and require an alternate renderer because ::highlight does not support arbitrary gradients.
- Remove/edit any source highlight independently and recompute overlap segments; preserve notes, tags and undo. Retain wrapper renderer as compatibility option during migration.
- Preserve legacy exports and reversible import with migration report.

## Acceptance
- Create/reload/recolor/remove highlights in ordinary pages, LinkedIn articles, same-origin, permitted cross-origin, nested and dynamic iframes.
- Duplicate frame URLs, repeated text, missing frames and revoked permissions fail safely.
- Partial overlap, containment, identical intervals, three-way intersection, multi-node text, repeated color, reverse order, deletion and undo preserve independent records.
- Light/dark contrast, Hebrew/English RTL, native text selection, links and existing DOM remain usable.
- Context-menu/keyboard/popup selection routing, anchor ambiguity and legacy import round-trip tested.
- Unit tests for interval partition, color calculations and anchor resolution; browser tests for frame routing. Manual LinkedIn verification required before calling screenshot bug fixed.

## References
- https://developer.chrome.com/docs/extensions/reference/manifest/content-scripts
- https://developer.chrome.com/docs/modern-web-guidance/guides/ui-behaviors/highlight-text-ranges

Status: requirements only; runtime changes and tests pending. Preserve GPL license and existing branch history.
