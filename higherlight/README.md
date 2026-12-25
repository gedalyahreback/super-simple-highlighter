# HigherLight 0.1.6 — development prototype

Standalone MV3 extension in this directory. No build tools or network services required. The legacy extension in the parent directory is unchanged. GPL-3.0-or-later, see ../LICENSE.

## Install
1. Clone the repository and check out higherlight/frame-aware-overlap.
2. Open chrome://extensions, enable Developer mode, choose Load unpacked, and select this higherlight directory (not the repository root).
3. Refresh existing tabs. Grant site access where needed. The extension requests HTTP/HTTPS host access to support eligible cross-origin frames; restrict site access in Chrome if desired.
4. Select text, right-click > HigherLight > hover Highlight color for direct named colors, click Color palette… for the visual swatches, or choose a formatting command, or use the popup / Alt+Shift+H. Use the popup to set custom color, opacity, overlap mode, edit or remove existing page annotations, or undo a removal.

The palette lives inside the selected frame, not inside Chrome's native menu (which only supports text labels for these items). Swatches have accessible color names; no visible HEX labels. Press Escape or click outside to dismiss.

## 0.1.2 rendering reliability fix
Version 0.1.1 reproduced a renderer starvation bug on continuously mutating pages. 0.1.2 paints immediately on apply, throttles subsequent work instead of endlessly debouncing, avoids unnecessary redraws, captures the context-menu selection before focus changes, and supports random IDs on HTTP. The actual core/content JS was tested in Chromium 144 DOM with mocked extension APIs: visible yellow pixels during 40 ms DOM mutations, overlapping green and computed formatting across nodes, independent removal, Hebrew, palette click, and embedded-document rendering passed. Full installed-extension, real Chrome menu routing, cross-origin routing and live LinkedIn/ChatGPT verification remain untested because the available Chromium environment blocks extension installation and network page navigation. Reload the extension AND refresh tabs after updates.

## 0.1.3
Restore the native hover submenu (approximate colored markers and names; exact colors in the separate palette). Reconnect a missing content script using scripting.executeScript in the selected frame; recover an unambiguous exact selection if the script was injected after the context-menu event. Handle extension reloads by stopping stale observers, timers and listeners. The new scripting permission may require approval. Refresh existing tabs after reloading. Duplicate sibling frame URLs remain deliberately unsupported; actual LinkedIn and full installed-extension verification pending.

## 0.1.4
Add approved HigherLight HL logo to extension and toolbar icons at 16/32/48/128 px. Includes all 0.1.3 frame routing and lifecycle fixes. Seven background routing checks passed with mocked Chrome APIs; actual LinkedIn verification pending.

## 0.1.6
Automatic updates from GitHub releases every 6 hours, at Chrome startup and through **Check for updates** in the popup. Needs the TechnoScribe extension updater on the Mac. Only the version number is passed to it. The popup shows the real version. Refresh open tabs after an update.

## Test
Run node tests/core.test.cjs from this directory. For manual browser fixtures, run python3 -m http.server 8765 here, and optionally a second server on 8766 from the same directory. Open http://localhost:8765/tests/fixture.html. Test overlapping ranges, bold/italic/underline/strike, formatting only, Hebrew/English, reload, nested/dynamic frames, cross-origin (port 8766), and intentionally duplicated frame URLs (must reject ambiguous frames). Compare on LinkedIn manually. Keep the original highlighter disabled on test pages when diagnosing conflicts.

## Automated browser smoke test
From this directory: npm install; npx playwright install chromium; npm run test:browser. The script launches a temporary Chromium profile, loads the extension, serves local fixtures on two ports, and checks persistence, overlap rendering and frame routing. It has been added but not executed in the authoring environment; run it locally or in CI. It does not cover LinkedIn or all popup interactions.

## Current scope and limits
This is a first vertical slice, not a production release. Pure core logic tests have been exercised in the authoring environment; actual Chrome integration has not been verified. Existing records are not imported; no legacy migration, annotation export, persistent named presets, floating selection toolbar, full undo/redo, or AI/Unicode features yet. Popup, context menu and one shortcut are implemented. The native CSS Highlight API handles compatible paint effects, with reversible spans for bold/italic. Framework-heavy sites, CSP, shadow DOM, repeated text, frame navigation, iframe permission limitations and popup selection retention require browser testing. Identical sibling frame URLs are deliberately unsupported to avoid attaching to the wrong document. Full exact page URL and ancestry are used as provisional identity. Data is local in chrome.storage.local; no network transfer. Browser-internal pages, PDFs, contenteditable and form inputs are excluded. Annotation records are soft-deleted and can be restored; there is no permanent-delete UI in this prototype.
