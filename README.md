# Klippr

A fast, lightweight, open-source cross-platform screenshot and annotation tool for **macOS** and **Windows**, built with **Tauri 2.0**, **Rust**, **React**, and **Konva.js**.

Inspired by Shottr, Klippr lives silently in your menu bar / system tray, triggers instantaneously via a global shortcut, preserves native Retina / 4K High-DPI sharpness, and compiles down to a tiny native binary.

---

## Features

- **Silent Tray & Menu Bar App:** Launches straight into the macOS menu bar (hidden from the Dock when idle) or Windows system tray, with optional **Launch at Login**, **Light / Dark / System** themes, and built-in GitHub Releases update checking.
- **Instant Area, Fullscreen & Scrolling Capture:** Freezes the active display natively (Apple ScreenCaptureKit on macOS 14+ and `xcap` on Windows/legacy macOS). **Scrolling Capture (`Cmd+Option+2` / `Ctrl+Alt+2`)** stitches tall webpages, threads, and documents in real time while automatically handling sticky headers, sticky footers, and scrollbars.
- **Zero-Lag High-DPI Selection Overlay:** GPU-composited 120 FPS crosshair guides, dimmed outer backdrop, Shift-to-square lock, Option/Alt override to open editor, and a live physical `W × H` pixel badge mapped accurately across Retina and fractional Windows DPI displays.
- **Responsive Light & Dark Annotation Editor:**
  - **Select & Move (`V`):** Move, resize, recolor, or delete existing annotations; drag arrow endpoints directly.
  - **Arrow (`A`):** Crisp directional arrows with color and stroke width presets.
  - **Rectangle / Highlight (`R`):** Sharp outline boxes with an optional translucent highlight fill toggle.
  - **Direct Transparent Text (`T`):** Click anywhere to type directly on the screenshot with a transparent background, pick `S / M / L / XL` size presets, click existing text to edit, or drag the 4 corner handles to resize freely.
  - **Blur / Pixelate (`B`):** Deterministic mosaic redaction for obscuring emails, API keys, tokens, and sensitive UI regions.
  - **Scrollable Tall Canvas & History:** Tall scrolling screenshots scroll smoothly inside the editor, with full Undo/Redo (`Cmd/Ctrl+Z`, `Cmd/Ctrl+Shift+Z`) and remembered tool defaults.
- **Auto-Save Folder & History Sidebar:** Automatically saves captures into `~/Pictures/Klippr` (customizable) and displays recent thumbnails on the left side of the editor for one-click re-opening, copying, or deletion.
- **Configurable Clipboard Workflow (`Cmd/Ctrl + ,`):**
  - **Close Editor After Copying (`Cmd/Ctrl+C`):** Flattens PNG to clipboard via `arboard` and automatically closes the editor out of your way.
  - **Copy at 1× Logical Resolution (Retina):** Optional Lanczos3 downscale on copy so Retina screenshots paste at standard proportions in Slack, Notion, and Teams.
  - **Instant Copy Mode (Skip Editor):** Copies captures straight to the clipboard without opening the editor (hold `Option/Alt` while releasing to open the editor for a specific capture).
  - **Save as PNG (`Cmd/Ctrl+S`):** Opens a native OS save dialog for exporting anywhere on disk.

---

## Keyboard Shortcuts

### Global & Overlay
| Action | macOS | Windows |
| --- | --- | --- |
| Capture Area | `Cmd + Shift + 2` | `Ctrl + Shift + 2` |
| Capture Scrolling Snip | `Cmd + Option + 2` | `Ctrl + Alt + 2` |
| Lock Square Selection | Hold `Shift` while dragging | Hold `Shift` while dragging |
| Override Instant-Copy to Open Editor | Hold `Option` on release | Hold `Alt` on release |
| Cancel Capture | `Esc` or Right-Click | `Esc` or Right-Click |

### Annotation Editor
| Action | macOS | Windows |
| --- | --- | --- |
| Select / Move Tool | `V` or `1` | `V` or `1` |
| Arrow Tool | `A` or `2` | `A` or `2` |
| Rectangle / Highlight Tool | `R` or `3` | `R` or `3` |
| Text Tool | `T` or `4` | `T` or `4` |
| Blur / Pixelate Tool | `B` or `5` | `B` or `5` |
| Undo | `Cmd + Z` | `Ctrl + Z` |
| Redo | `Cmd + Shift + Z` | `Ctrl + Shift + Z` / `Ctrl + Y` |
| Delete Selected Annotation | `Delete` / `Backspace` | `Delete` / `Backspace` |
| Copy Flattened PNG to Clipboard | `Cmd + C` | `Ctrl + C` |
| Save Flattened PNG to Disk | `Cmd + S` | `Ctrl + S` |
| Close Editor (return to tray) | `Esc` | `Esc` |

---

## Platform Notes (macOS)

### 1. Screen Recording Permission
macOS requires explicit permission for apps to capture the screen:
1. Open **System Settings → Privacy & Security → Screen & System Audio Recording**.
2. Enable **Klippr** (or your terminal app when running `npm run tauri dev`).
3. Quit and reopen Klippr if prompted by macOS.

### 2. Bypassing Gatekeeper for Unsigned Open-Source Builds
Open-source GitHub Release builds of Klippr are currently unsigned (no paid Apple Developer notarization certificate). When opening a downloaded `.dmg` for the first time, macOS Gatekeeper may report that the app is damaged or from an unidentified developer.

After dragging `Klippr.app` into `/Applications`, strip the quarantine attribute once from Terminal:

```bash
xattr -cr /Applications/Klippr.app
```

You can then launch Klippr normally.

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

Tagging and pushing a version tag (`v*`, e.g. `v0.1.0`) triggers [`.github/workflows/release.yml`](.github/workflows/release.yml), which automatically builds and publishes:
- macOS Apple Silicon (`.dmg`, `aarch64-apple-darwin`)
- macOS Intel (`.dmg`, `x86_64-apple-darwin`)
- Windows (`.exe` NSIS & `.msi` WiX installers)

```bash
git tag v0.1.0
git push origin v0.1.0
```

---

## License

MIT © 2026 LS. See [LICENSE](LICENSE) for details.
