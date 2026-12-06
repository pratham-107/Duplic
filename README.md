# Duplic

A local-first Windows desktop app for finding and safely removing duplicate and near-duplicate photos.

## What it does

- Scans a folder directly — no uploads, no account, no cloud.
- Finds **exact duplicates** using SHA-256.
- Finds **near duplicates** (resized, recompressed, lightly edited) using perceptual hashing.
- Groups similar photos and recommends the highest-quality shot to keep.
- Lets you review groups side by side before deleting anything.
- Moves selected files to the Windows Recycle Bin so they can be restored.
- Prevents deleting every photo in a group.
- Caches thumbnails and hashes so repeat scans are faster.

## Requirements

- Windows 10/11
- Node.js 22.12+ (developed with Node 26)
- npm

## Run in development

```powershell
npm install
npm run dev
```

## Build the renderer

```powershell
npm run build
```

## Run the built app

```powershell
npm start
```

## Create a portable Windows build

```powershell
npm run dist
```

This creates a portable ZIP in `release/`. The unpacked app is also available in `release/win-unpacked/`.

If you have a code-signing certificate configured, you can build an NSIS installer instead:

```powershell
npm run dist:installer
```

Windows Smart App Control may block an unsigned packaged executable. Run it from development (`npm run dev`) or sign the build before distributing it.

## Test the image-processing core

This creates temporary test photos, scans them, and verifies exact and near-duplicate grouping.

```powershell
npm run test:core
```

## Test performance with 5,000 photos

This generates 5,000 temporary images, scans them, and reports first-scan and cached-rescan timings.

```powershell
npm run test:perf
```

On the development machine, the first 5,000-photo scan took about 94 seconds (roughly 53 photos/sec), and the cached rescan took about 1.4 seconds.

## UI

The renderer uses **Tailwind CSS v4** and **shadcn/ui** with the `luma` preset (neutral palette, Inter, Lucide icons). Primitives live in `src/components/ui` and were generated with the shadcn CLI. The app renders in dark mode and keeps the original lime brand accent for selection and "Keep" indicators.

## Project layout

```text
electron/
  main.cjs        Electron main process, IPC, Recycle Bin integration
  preload.cjs     Safe renderer API bridge
  photo-core.cjs  Folder walker, hashing, thumbnails, grouping
src/
  App.tsx         Main UI and scan flow
  index.css       Tailwind CSS v4 entry and shadcn theme tokens
  components/     Group cards, photo tiles, dialogs
  components/ui/  shadcn/Radix primitives
  lib/format.ts   Formatting helpers
  lib/utils.ts    Class-name helper
scripts/
  test-core.cjs    Core duplicate-detection test
  perf-test.cjs    5,000-photo performance test
  make-samples.cjs Generates sample photos for manual testing
  make-icon.cjs    Generates the app icon
```

## How duplicate detection works

1. **Exact matches** — files with the same byte size are hashed with SHA-256. Matching hashes are exact duplicates.
2. **Near matches** — every photo gets a 64-bit dHash. Photos with a small Hamming distance and a similar aspect ratio are grouped together.
3. **Quality recommendation** — the app compares resolution and sharpness (Laplacian variance) to suggest which copy to keep.

The sensitivity slider controls the dHash threshold. Lower is stricter; higher catches more near-duplicates.

## Safety notes

- Files are never permanently deleted by the app.
- Deletion uses the operating system's trash/recycle bin.
- The app blocks deletion when every photo in a group is selected.
- Scanning and image processing stay on the local machine.

## Known limitations

- HEIC/HEIF support depends on the Sharp/libvips build on the machine.
- Similar-shot grouping is visual and timestamp-agnostic; it does not use face recognition.
- Very large libraries (100,000+ photos) will need a similarity index and UI virtualization beyond this MVP.
- The app currently scans one folder at a time.
