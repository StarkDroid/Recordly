# Performance baseline

Measured on the Phase 0 shell, not the finished editor. These numbers prove the
foundation is sound and give the port a budget to defend.

## Environment

| Item | Value |
| --- | --- |
| OS | Windows 10.0.26300 x64 |
| WebView2 | 158.0.4370.45 |
| Rust | 1.100.1, `stable-x86_64-pc-windows-msvc` |
| Build | Tauri release, NSIS x64 |
| Date | 2026-12-03 |

## Release artifacts

| Artifact | Size |
| --- | --- |
| `recordly-desktop.exe` | 4.46 MB |
| `Recordly_2.0.0_x64-setup.exe` | 1.59 MB |
| Renderer `dist/` | 0.58 MB |
| Renderer JS (gzip) | 21.6 KB |
| Renderer CSS (gzip) | 3.7 KB |
| Bundled fonts | 248 KB gzip |

The reference app is 227.8 MB for the executable, 54.6 MB for `app.asar` and
653.7 MB unpacked. The shell is three orders of magnitude smaller because it has
no Electron runtime, no bundled Chromium and no Node.js main process.

## Startup and idle memory

Method: `apps/desktop/scripts/measure-startup.ps1`, three samples, eight seconds
idle, process tree including WebView2 children.

| Sample | Startup | Idle working set | Idle private |
| --- | --- | --- | --- |
| 1 | 99 ms | 384.7 MB | 185.8 MB |
| 2 | 92 ms | 368.3 MB | 180.1 MB |
| 3 | 78 ms | 368.9 MB | 180.9 MB |
| Average | 90 ms | 374 MB | 182.3 MB |

A cold first launch in the same session measured 331 ms. Private memory is the
primary budget because working-set sums double-count shared WebView2 pages.

Breakdown of the idle tree:

| Process | Working set | Private |
| --- | --- | --- |
| `recordly-desktop.exe` | 27.2 MB | 6.4 MB |
| WebView2 browser | 120.5 MB | 37.3 MB |
| WebView2 GPU | 85.2 MB | 89.7 MB |
| WebView2 renderer | 62.1 MB | 25.0 MB |
| WebView2 utilities | 75.2 MB | 24.0 MB |

## Phase 0 budgets

| Metric | Budget | Current |
| --- | --- | --- |
| Warm startup to visible window | ≤ 500 ms | 90 ms |
| Idle private memory | ≤ 250 MB | 182 MB |
| Idle working set | ≤ 450 MB | 374 MB |
| Installer | ≤ 10 MB | 1.59 MB |
| Renderer JS gzip | ≤ 250 KB | 21.6 KB |
| Renderer CSS gzip | ≤ 80 KB | 3.7 KB |

These are shell budgets. Recalibrate after the editor, capture pipeline and
export pipeline land; do not silently raise them. A budget change needs a note
in this file and a comparison against the reference scenario.

## Reference comparison points

Reproduce these on the rewrite before claiming a performance win:

1. Cold start to an interactive editor.
2. Idle memory after 60 seconds with the editor open.
3. Recording memory with display, microphone and system audio.
4. First preview frame for a 30-second 1080p recording.
5. Export wall time for a 30-second 1080p/30 MP4 with captions.
6. Installer and installed size.

## Commands

```powershell
cd apps/desktop
npm run build
npm run budget
powershell -ExecutionPolicy Bypass -File scripts/measure-startup.ps1 -Samples 3
```
