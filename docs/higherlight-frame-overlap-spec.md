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

## P0: independent text formatting
- Offer bold, italic, underline and strikethrough toggles in the selection toolbar, context menu and popup. Color is optional; users may create a formatting-only annotation.
- Persist original text anchors and independent formatting flags on each annotation (bold, italic, underline, strikethrough). Resolve overlapping flags by union of active annotations, independently of color blending. Editing/removing one source does not clear effects supplied by another. Clear formatting and clear color are separate actions; undo/redo preserves source records.
- CSS Custom Highlight API supports text-decoration and color, but not font-weight/font-style. Use native highlights for compatible effects; for true bold/italic, use minimally invasive, reversible text-node wrappers and CSS font-weight/font-style. Partition into disjoint text segments, preserve links and original text, avoid destructive DOM edits, restore on navigation and handle framework rerenders. Do not substitute Unicode in source page text. If wrappers are unsafe, surface a fallback rather than silently changing content.
- Apply within the actual permitted frame; respect native page styling and editable-field exclusions for annotation. Test mixed Hebrew/English, RTL, combining characters, line wrapping and text selection.

## P1: portable styled text (Refont/FUTO concept)
- Add Copy original, Copy with rich formatting (HTML plus original-text clipboard fallback), Copy as Markdown, and explicitly opt-in Copy as styled Unicode. Keep original text and flags as canonical; never replace anchors or searchable text with styled Unicode.
- Provide serif and sans-serif bold, italic and bold italic using Mathematical Alphanumeric Symbols, including Letterlike Symbols exceptions (e.g. italic h = U+210E). Recreate the mappings as a reusable platform-neutral module with explicit tables; the exact previous FUTO YAML has not been recovered in this session.
- Underline/strike plain-text approximations use U+0332 and U+0336 combining marks; apply by grapheme cluster where appropriate, preserve existing accents and avoid altering emoji sequences or creating duplicate marks. Offer plain-text fallback and preview because support varies.
- Preserve whitespace, punctuation, unsupported scripts and existing mathematical notation. No invented italic digits: leave digits unchanged for italic or use a supported bold digit set for bold italic with a clear preview. Preserve Hebrew and other unmapped letters unchanged by math-alphabet conversion. Include serif/sans choice and an original-vs-output preview.
- Mathematical symbols are intended for mathematical semantics, not ordinary styling. Warn about screen readers, search, indexing, font support and compatibility normalization. Rich text/ordinary text remain the preferred outputs. Never convert URLs, identifiers or actual math automatically.
- Future optional explicit paste into focused editable fields (not automatic publication) can be considered separately; clipboard export is sufficient for initial release.
- Test all A-Z/a-z mappings and exceptions, supported digit sets, supplementary-plane code points, combining accents, RTL, emoji, links and unchanged unsupported characters. Test combined flags and independent removal across intersecting annotations, restoration in subframes, formatting-only annotations and original-text copy.

## Product direction: standalone first; deferred ecosystem
The immediate release must surpass Super Simple Highlighter as an everyday Chrome extension: reliable persistence, frame support, expanded colors, overlapping color mixing and ordinary visual formatting. AI, keyboard integration and styled Unicode must not block this release. Preserve annotation data independently of rendering and keep optional semantic metadata extensible.

After core release, consider a searchable annotation library, structured exports with source provenance, and a user-authorized API/MCP integration for GPT, Claude and Gemini. Explore shared formatting utilities with the dormant FUTO keyboard project (Refont); each application must remain independently useful. Integration with the multi-AI bridge is optional, not a dependency.

### Deferred adaptive AI
Learn the user's intuitive highlighting conventions from their own voluntary annotation history and corrections. Do not impose a universal color code, mandatory labels, or fixed meanings per color. Meanings can differ by subject, site, document type, project or purpose; overlapping colors retain independent source annotations and any inferred meanings. Learn formatting preferences and selection granularity as well as color.
- Start with manual use; no required AI, API key or subscription.
- Opt-in observation and tentative, contextual inference; handle insufficient evidence without forcing a classification.
- Recommend colors or passages consistent with the user's prior behavior, optionally explain uncertainty, and treat acceptance/rejection/corrections as feedback. Never silently recolor existing annotations.
- Keep learned preferences separate from original text, visual style and explicit user categories; support review, reset and deletion. Do not automatically export private highlights or send them to a model. Require explicit authorization and scope for external AI access.
- Test two users with opposite color conventions, one user with context-dependent conventions, sparse history, changing preferences and overlapping categories. Verify that disabling AI preserves full manual behavior.

## Acceptance
- Create/reload/recolor/remove highlights in ordinary pages, LinkedIn articles, same-origin, permitted cross-origin, nested and dynamic iframes.
- Duplicate frame URLs, repeated text, missing frames and revoked permissions fail safely.
- Partial overlap, containment, identical intervals, three-way intersection, multi-node text, repeated color, reverse order, deletion and undo preserve independent records.
- Light/dark contrast, Hebrew/English RTL, native text selection, links and existing DOM remain usable.
- Context-menu/keyboard/popup selection routing, anchor ambiguity and legacy import round-trip tested.
- Unit tests for interval partition, color calculations and anchor resolution; browser tests for frame routing. Manual LinkedIn verification required before calling screenshot bug fixed.

## References
- https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Selectors/::highlight
- https://www.unicode.org/faq/ligature_digraph.html
- https://developer.chrome.com/docs/extensions/reference/manifest/content-scripts
- https://developer.chrome.com/docs/modern-web-guidance/guides/ui-behaviors/highlight-text-ranges

Status: initial MV3 implementation is in ../higherlight/ (0.1.0 development prototype). Core assertions and syntax checks passed in the authoring environment. Chromium smoke test is included but has not yet been executed; actual LinkedIn verification and remaining acceptance criteria are pending. See ../higherlight/README.md for scope and installation. Preserve GPL license and existing branch history.
