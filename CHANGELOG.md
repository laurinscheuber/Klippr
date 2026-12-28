# Changelog

All notable changes to **Klippr** are documented in this file.

## [0.4.1] - 2026-12-28

### Added
- **1-Click In-App Auto-Updater:** Integrated `tauri-plugin-updater` + `tauri-plugin-process` with cryptographic signature verification, live download progress modal (`Install & Restart`), automatic relaunch, and seamless GitHub Releases fallback.
- **Conditional Signed CI Artifacts:** Release workflow automatically enables signed `.app.tar.gz` / `.nsis.zip` updater bundles + `latest.json` when `TAURI_SIGNING_PRIVATE_KEY` is configured in GitHub Secrets.

### Fixed
- **macOS Release CI Build:** Only export `APPLE_*` code-signing env vars when secrets are non-empty, fixing macOS `.dmg` bundling failures when Apple Developer secrets aren't configured yet.

---

## [0.4.0] - 2026-12-27

### Added
- **First-Launch Welcome & Permission Wizard:** Guides new users on first launch with live macOS Screen Recording status detection, one-click System Settings shortcut, Launch at Login toggle, and quick capture launcher.
- **Single-Instance Guard & macOS Reopen:** Prevents duplicate background processes / tray icons; relaunching Klippr cleanly focuses the existing editor.
- **Undoable Post-Capture Crop:** Crop operations now participate in the `Cmd/Ctrl+Z` / `Cmd/Ctrl+Shift+Z` undo/redo stack alongside annotations.
- **Circle / Ellipse Tool (`E`) & Solid Redact Mode:** Draw crisp circle/ellipse callouts with optional highlight fill, and toggle between **Mosaic** pixelation and **Solid** ink redaction bars inside the Blur/Redact tool (`B`).
- **OCR Quick-Preview Dialog:** Running on-device OCR (`O`) copies all extracted text immediately and displays a selectable preview modal for grabbing individual lines or URLs.
- **Multi-Format Export (PNG, JPEG, WebP):** Save button now includes a format dropdown (`PNG`, `JPEG`, `WebP`) alongside the `Cmd/Ctrl+S` quick-save shortcut.
- **Auto-Cleanup History Retention:** Automatically prunes the oldest auto-saved `Klippr-*.png` captures beyond your chosen limit (`50` / `100` / `250` / `Unlimited`) in Settings.
- **Live Tray Shortcut Sync:** Rebinding global shortcuts in Settings immediately updates the menu bar / tray item labels without restarting.
- **Privacy-Safe Diagnostics Copy:** One-click **Diagnostics** button in Settings copies non-personal OS/display/config details for GitHub bug reports.
- **CI & Production Readiness:** Added `.github/workflows/ci.yml` (macOS + Windows clippy/tests/build), optional Apple code-signing & notarization hooks in `release.yml`, `CONTRIBUTING.md`, and GitHub Issue Templates.

### Fixed
- Hardened Scrolling HUD placement on mixed-DPI and negative-coordinate multi-monitor setups using exact logical monitor origins.

---

## [0.3.0] - 2026-12-27

### Added
- **Unified Brand Identity & Custom Duotone Icons:** Redesigned master Klippr viewfinder logo, `.icns`/`.ico`/PNG app icons, Retina menu bar template icon, favicon, and bespoke `KlipprIcons` duotone toolbar set.
- **Upgraded Capture Overlay:** Klippr viewfinder corner brackets, **Smart Window Snap** (tap `Space`), **Reposition Mid-Drag** (hold `Space`), and **11×11 Pixel Magnifier Loupe + HEX Color Picker** (`C` to copy HEX, `L` to toggle).
- **Two-Tier Editor Layout:** Calm single-row top toolbar (`+ New` capture menu), contextual floating bottom `StyleBar`, thin `StatusBar` with interactive zoom (`Cmd/Ctrl + / - / 0` + wheel), date-grouped History Sidebar (`Today / Yesterday / Earlier` + Reveal in Finder), and branded Empty State.
- **New Tools & Power Features:** Numbered Step Counters (`N`), Freehand Pen (`P`), Highlighter (`H`), Arrow 45° `Shift`-snap, Text Pill Badge, Post-Capture Crop (`C`), Beautify Gradient Backdrops (`G`), Offline On-Device OCR (`O`), Floating Pin Windows (`Cmd/Ctrl+P`), and Custom Global Shortcuts in Settings.
- **macOS Update Permission Guidance:** Clear instructions for refreshing unsigned macOS Screen Recording permissions (`−` remove / `+` re-add) across dialog, README, and landing page.

---

## [0.2.0] - 2026-12-14

### Added
- **Real-Time Scrolling Capture (`Cmd+Option+2` / `Ctrl+Alt+2`):** Live Rust vertical stitcher with automatic sticky header/footer and scrollbar handling plus floating non-focus-stealing HUD.
- **Light / Dark / System Theme** with native titlebar sync.
- **Launch at Login** via `tauri-plugin-autostart`, **1× Retina Copy** downscaling, and GitHub Releases update checker.

---

## [0.1.0] - 2026-12-08

### Added
- Initial release of Klippr for macOS (Apple Silicon & Intel) and Windows.
- Silent system tray / menu bar operation, native macOS ScreenCaptureKit capture, zero-lag 120 FPS crosshair overlay, Konva annotation editor (Select, Arrow, Rectangle/Highlight, Inline Text, Mosaic Blur), auto-saved local history sidebar, and instant clipboard copy.
