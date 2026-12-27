# Klippr

A fast, lightweight, open-source cross-platform screenshot and annotation studio for **macOS** and **Windows**, built with **Tauri 2.0**, **Rust**, **React**, and **Konva.js**.

Klippr lives silently in your menu bar / system tray, triggers instantaneously via customizable global shortcuts, preserves native Retina / 4K High-DPI sharpness, and compiles down to a tiny ~2 MB native binary.

---

## Features

- **Signature Klippr Identity & Unified Icons:** Cohesive obsidian + cyan optical viewfinder identity across the app icon, menu bar template icon, favicon, custom duotone toolbar icon set, branded empty state, and themed Light / Dark / System surfaces.
- **Instant Area, Fullscreen, Window Snap & Scrolling Capture:** Freezes the active display natively (Apple ScreenCaptureKit on macOS 14+ and `xcap` on Windows/legacy macOS). **Scrolling Capture (`Cmd+Option+2` / `Ctrl+Alt+2`)** stitches tall webpages, threads, and documents in real time while automatically handling sticky headers, footers, and scrollbars.
- **Zero-Lag 120 FPS Viewfinder Overlay:**
  - GPU-composited crosshair guides and rounded Klippr viewfinder corner brackets.
  - **Smart Window Snap:** Tap `Space` before dragging to snap cleanly to any visible application window with one click.
  - **Reposition Mid-Drag:** Hold `Space` while dragging a selection to glide it into exact position without restarting.
  - **Pixel Magnifier Loupe & HEX Eyedropper:** Live 11×11 zoomed pixel grid showing exact coordinates and `#RRGGBB` color; press `C` to copy the HEX color directly to your clipboard (press `L` to toggle the loupe).
- **Two-Tier Breathing Annotation Editor:**
  - **Select & Move (`V`):** Move, resize, recolor, or delete annotations; drag arrow endpoints directly.
  - **Arrow (`A`):** Crisp directional arrows with `Shift` 45° angle snapping.
  - **Rectangle / Highlight (`R`) & Circle / Ellipse (`E`):** Viewfinder-inspired outline frames and ellipses with optional translucent highlight fill.
  - **Freehand Pen (`P`) & Highlighter (`H`):** Smooth rounded freehand sketching plus translucent text/code highlighting.
  - **Numbered Step Counters (`N`):** Click to stamp crisp auto-incrementing `1`, `2`, `3`… badges for tutorials, docs, and bug reports.
  - **Direct Transparent Text (`T`):** Type directly on the canvas with `S / M / L / XL` presets, optional high-contrast **Pill** badge background, click-to-edit, and 4-corner resizing.
  - **Blur & Solid Redact (`B`):** Toggle between deterministic **Mosaic** pixelation (`Fine` / `Med` / `Coarse` / `Heavy`) and crisp **Solid** black redaction bars.
  - **Undoable Post-Capture Crop (`C`):** Trim captures right inside the editor with `Free`, `16:9`, `4:3`, and `1:1` aspect presets — fully reversible via `Cmd/Ctrl+Z`.
  - **Beautify Backdrops (`G`):** Wrap screenshots in curated gradients, rounded corners, and soft drop shadows with one click.
  - **Multi-Format Export (`Cmd/Ctrl+S`):** Save flattened captures as **PNG**, **JPEG**, or **WebP**.
  - **Interactive Zoom & Status Bar:** Smooth `Fit` / `100%` / `⌘+` / `⌘-` / `⌘0` / `⌘+Wheel` zoom and live DPI dimensions.
- **Offline On-Device OCR (`O`) + Quick-Preview:** Extract text straight from any screenshot using native Apple Vision (`VNRecognizeTextRequest`) on macOS or built-in WinRT OCR on Windows — copies automatically and opens a selectable preview modal.
- **Floating Pin Windows (`Cmd/Ctrl+P`):** Pin any annotated screenshot floating always-on-top over your workspace with smooth dragging, opacity cycling (`100% / 72% / 42%`), and quick copy.
- **First-Launch Onboarding, Single-Instance Guard & Smart History (`Cmd/Ctrl+,`):**
  - Guided Welcome & Permission Wizard on fresh installs, plus single-instance protection so relaunching focuses the running editor instead of duplicating tray icons.
  - Auto-saves captures to `~/Pictures/Klippr` grouped under **Today / Yesterday / Earlier** with configurable **auto-cleanup retention** (`50` / `100` / `250` / `Unlimited`), one-click Copy, Reveal in Finder/Explorer, and Delete.
  - **Custom Global Shortcuts** recorder (updates tray labels live), **Launch at Login**, **1× Retina Copy**, **Close on Copy**, **Instant Copy (Skip Editor)**, privacy-safe **Diagnostics Copy**, and automatic GitHub Releases update alerts.

---

## Keyboard Shortcuts

### Global & Capture Overlay
| Action | macOS | Windows |
| --- | --- | --- |
| Capture Area *(customizable)* | `Cmd + Shift + 2` | `Ctrl + Shift + 2` |
| Capture Scrolling Snip *(customizable)* | `Cmd + Option + 2` | `Ctrl + Alt + 2` |
| Smart Window Snap | Tap `Space` before dragging | Tap `Space` before dragging |
| Reposition Selection Mid-Drag | Hold `Space` while dragging | Hold `Space` while dragging |
| Lock Square Selection | Hold `Shift` while dragging | Hold `Shift` while dragging |
| Copy Pixel HEX Color | `C` | `C` |
| Toggle Pixel Magnifier Loupe | `L` | `L` |
| Override Instant-Copy to Open Editor | Hold `Option` on release | Hold `Alt` on release |
| Cancel Capture | `Esc` or Right-Click | `Esc` or Right-Click |

### Annotation Editor
| Action | macOS | Windows |
| --- | --- | --- |
| Select / Move | `V` or `1` | `V` or `1` |
| Arrow *(hold `Shift` for 45° snap)* | `A` or `2` | `A` or `2` |
| Rectangle / Highlight | `R` or `3` | `R` or `3` |
| Circle / Ellipse | `E` or `4` | `E` or `4` |
| Freehand Pen | `P` or `5` | `P` or `5` |
| Highlighter Marker | `H` or `6` | `H` or `6` |
| Step Counter (`1, 2, 3…`) | `N` or `7` | `N` or `7` |
| Inline Text | `T` or `8` | `T` or `8` |
| Blur / Solid Redact | `B` or `9` | `B` or `9` |
| Undoable Crop | `C` or `0` | `C` or `0` |
| Toggle Beautify Backdrop | `G` | `G` |
| Extract Text (On-Device OCR) | `O` | `O` |
| Pin Floating on Screen | `Cmd + P` | `Ctrl + P` |
| Zoom In / Out / Fit-100% | `Cmd +` / `Cmd -` / `Cmd 0` | `Ctrl +` / `Ctrl -` / `Ctrl 0` |
| Undo / Redo | `Cmd + Z` / `Cmd + Shift + Z` | `Ctrl + Z` / `Ctrl + Shift + Z` |
| Delete Selected Annotation | `Delete` / `Backspace` | `Delete` / `Backspace` |
| Copy Flattened PNG to Clipboard | `Cmd + C` | `Ctrl + C` |
| Save Flattened PNG to Disk | `Cmd + S` | `Ctrl + S` |
| Open Settings | `Cmd + ,` | `Ctrl + ,` |
| Close Editor (return to tray) | `Esc` | `Esc` |

---

## Platform Notes (macOS)

### 1. Screen Recording Permission
macOS requires explicit permission for apps to capture the screen:
1. Open **System Settings → Privacy & Security → Screen & System Audio Recording**.
2. Enable **Klippr** (or your terminal app when running `npm run tauri dev`).
3. Quit and reopen Klippr completely.

### 2. Updating Unsigned Open-Source Builds on macOS
Because GitHub Release builds of Klippr are currently unsigned (ad-hoc signed without a paid Apple Developer ID certificate), macOS TCC ties Screen Recording permission to the exact binary hash of each version.

When replacing `Klippr.app` with a newer release, **toggling the switch off/on is not enough**:
1. In **System Settings → Privacy & Security → Screen & System Audio Recording**, select **Klippr** and click **`−` (minus)** to remove the old entry *(or run `tccutil reset ScreenCapture io.github.laurinscheuber.klippr` in Terminal)*.
2. Click **`+` (plus)** and re-add `/Applications/Klippr.app`.
3. Quit and reopen Klippr.

### 3. Bypassing Gatekeeper on First Launch
After dragging `Klippr.app` into `/Applications`, strip the quarantine attribute once from Terminal:

```bash
xattr -cr /Applications/Klippr.app
```

---

## Local Development Setup

### Prerequisites
- **Node.js** 20+ and **npm**
- **Rust** stable toolchain (`rustup` / `cargo`)
- **macOS:** Xcode Command Line Tools (`xcode-select --install`)
- **Windows:** Visual Studio Build Tools (C++ workload) and WebView2 Runtime (pre-installed on Windows 10/11)

### Commands

```bash
# Install frontend dependencies
npm install

# Run Klippr in development mode (starts Vite + Tauri native window/tray)
npm run tauri dev

# Build production frontend bundle & type-check
npm run build

# Build optimized native installer (.dmg on macOS, .exe/.msi on Windows)
npm run tauri build
```

---

## Releasing

Tagging and pushing a version tag (`v*`, e.g. `v0.3.0`) triggers [`.github/workflows/release.yml`](.github/workflows/release.yml), which automatically builds and publishes:
- macOS Apple Silicon (`.dmg`, `aarch64-apple-darwin`)
- macOS Intel (`.dmg`, `x86_64-apple-darwin`)
- Windows (`.exe` NSIS & `.msi` WiX installers)

```bash
git tag v0.3.0
git push origin v0.3.0
```

---

## License

MIT © 2026 LS. See [LICENSE](LICENSE) for details.
