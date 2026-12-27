# Contributing to Klippr

Thanks for your interest in contributing to **Klippr**!

## Development Setup

### Prerequisites
- **Node.js 20+** and **npm**
- **Rust stable** (`cargo`, `rustfmt`, `clippy`)
- **macOS:** Xcode Command Line Tools (`xcode-select --install`)
- **Windows:** Visual Studio Build Tools (C++ workload) & WebView2 Runtime

### Local Commands
```bash
npm install
npm run tauri dev          # Run live dev app (Vite + Rust backend)
npm run build              # TypeScript type-check + production Vite bundle
```

### Verification Checklist (Before Opening a PR)
All pull requests are automatically checked by GitHub Actions on macOS and Windows:

```bash
npm run build
cd src-tauri
cargo clippy --all-targets -- -D warnings
cargo test --lib
```

## Architecture Overview
- `src/overlay/` — Zero-lag 120 FPS capture overlay (viewfinder, window snap, pixel loupe).
- `src/editor/` — Multi-tier Konva annotation editor, Beautify backdrops, Crop, OCR preview, Onboarding & Settings.
- `src/scroll/` — Compact always-on-top Scrolling Capture HUD.
- `src/pin/` — Frameless floating pinned screenshot windows.
- `src-tauri/src/` — Native Rust backend: `capture.rs`, `macos_capture.rs` (ScreenCaptureKit), `stitch.rs` (scrolling stitcher), `ocr.rs` (Apple Vision / Windows WinRT), `shortcuts.rs`, `single_instance.rs`, `history.rs`, `tray.rs`, `settings.rs`, `commands.rs`.
- `website/` — Standalone zero-dependency static landing page (`klippr.scheuber.dev`).

## Guidelines
- Keep Klippr fast, offline-first, and tiny — avoid adding heavy dependencies unless strictly necessary.
- Use clear, semantic commit messages (`feat(...)`, `fix(...)`, `design(...)`, `chore(...)`).
- Respect user privacy: never introduce telemetry or external network calls outside explicit user-approved update checks.
