# DAASTAAN Asset Provenance & Owner-Only Bundle Budget

All visual environment assets for **DAASTAAN** are original procedural 3D models created and ray-traced locally with **Blender 5.3.1 (Cycles CUDA + OpenImageDenoise + AgX)** plus a mathematically exact 4× supersampled analytical 8-fold SDF rosette lattice (`jaali-mask.webp`) generated inside [`scripts/blender/build_daastaan_assets.py`](../scripts/blender/build_daastaan_assets.py).

No external stock photography, third-party textures, paid rendering APIs, or copyrighted architectural scans were used.

## Reproducing the Assets

```powershell
& "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" --background `
  --python scripts\blender\build_daastaan_assets.py -- `
  --out "$env:TEMP\daastaan-renders" `
  --preview "$env:TEMP\daastaan-renders\daastaan-preview-thumb.png" `
  --blend assets\blender\daastaan_courtyard.blend `
  --samples 64 --mehfil-samples 64
```

Compress rendered PNGs into `src/owner/daastaan/plates/*.webp` and `src/owner/daastaan/thumbnail.webp` using `ffmpeg -c:v libwebp` (`-quality 82` color plates / `-quality 78` depth maps / `-quality 88` jaali mask).

Editable Blender source file (stored outside `public/`, **0 bytes** downloaded by users):
- `assets/blender/daastaan_courtyard.blend` — `849,558 bytes` (~829.6 KiB)

## Owner-Only Delivery & Asset Budget

**DAASTAAN is strictly owner-only.** None of its plates, preview thumbnail, shaders, or scoped CSS are placed in `public/` or public Next.js client chunks. `scripts/build-owner-themes.mjs` bundles them as base64 `data:` URLs inside gitignored `src/owner/generated/`:

- `src/owner/generated/themes.mjs` — `88,866 B` (86.8 KiB) private catalog containing `INCURSION`, `EGYPT`, and `DAASTAAN` thumbnails
- `src/owner/generated/daastaan.mjs` — `394,503 B` (385.3 KiB) private renderer (`ogl`, shader, model, scoped CSS, owner-only chrome CSS, and all 6 WebP plates)
- Both are served exclusively by `POST /api/owner/creative?asset=themes|daastaan` after server-side primary-owner verification (`requireOwner(request, true)`, returning `Cache-Control: private, no-store`, or `401`/`403` for non-owners, secondary accounts, unconfirmed, or anonymous sessions).

| Asset | Resolution | Raw WebP Size | Uncompressed RGBA GPU VRAM | Uploaded to GPU When |
| --- | --- | ---: | ---: | --- |
| `src/owner/daastaan/thumbnail.webp` | 640 × 360 | 19,910 B (19.4 KiB) | 0.88 MiB (921,600 B) | Primary owner loads catalog (`themes.mjs`) |
| `src/owner/daastaan/plates/courtyard-hero.webp` | 1440 × 810 | 60,182 B (58.8 KiB) | 4.45 MiB (4,665,600 B) | Primary owner selects DAASTAAN (desktop) |
| `src/owner/daastaan/plates/courtyard-depth.webp` | 720 × 405 | 9,116 B (8.9 KiB) | 1.11 MiB (1,166,400 B) | Primary owner selects DAASTAAN (desktop) |
| `src/owner/daastaan/plates/jaali-mask.webp` | 512 × 512 | 47,436 B (46.3 KiB) | 1.00 MiB (1,048,576 B) | Primary owner selects DAASTAAN |
| `src/owner/daastaan/plates/courtyard-portrait.webp` | 768 × 1344 | 38,328 B (37.4 KiB) | 3.94 MiB (4,128,768 B) | Primary owner selects DAASTAAN (portrait) |
| `src/owner/daastaan/plates/courtyard-portrait-depth.webp` | 384 × 672 | 5,574 B (5.4 KiB) | 0.98 MiB (1,032,192 B) | Primary owner selects DAASTAAN (portrait) |
| `src/owner/daastaan/plates/mehfil-lake.webp` | 1440 × 810 | 37,978 B (37.1 KiB) | 4.45 MiB (4,665,600 B) | Only after 2+ uninterrupted songs in DAASTAAN |

### Public Bundle Exposure Check (`next build` `.next/static/`)
- `.next/static/chunks/app/page-*.js` contains **0** DAASTAAN shader symbols (`mughalCuspedArch`), **0** plate names (`courtyard-hero`, `courtyard-portrait`, `jaali-mask`, `mehfil-lake`), **0** font links (`daastaan-editorial-fonts`), **0** CSS (`brassFrame`), and **0** `data:image/webp` payloads — only the tiny `OwnerDaastaanTheme` host loader stub (`__gkOwnerDaastaan`, `"daastaan"`, `mountDaastaan`, `asset==="daastaan"`), matching `OwnerWorldsTheme`.
- `public/themes/daastaan/` and `public/themes/previews/daastaan.webp` do not exist.
- `VISUALIZER_THEMES`, `THEME_MODES`, and `ALL_THEME_MODES` remain at the 12 public themes; `setVisualizerMode('daastaan')`, `startAuditionTheme('daastaan')`, localStorage restore, and Dexie preference persistence reject `'daastaan'`.

## Prior Headless Chrome Frame-Time Measurements (1440 × 900)

Measured prior to the owner-only relocation via `requestAnimationFrame` raw wall-clock deltas inside the verification harness mounting `DaastaanTheme` + `FlowTimelineLayer`:

| Backend | Samples | Avg Frame Time | p95 Frame Time | Notes |
| --- | ---: | ---: | ---: | --- |
| **Hardware GPU** (`ANGLE / Intel(R) UHD Graphics (0x00009BC4) Direct3D11 vs_5_0 ps_5_0`) | 89 | `16.67 ms` | `16.90 ms` | Steady-state 60 FPS prior to owner-only relocation |
| **Software CPU** (`SwiftShader Device (Subzero) Vulkan 1.3.0`, prior Round 2 run) | 19 | `380.67 ms` | `750.00 ms` | Not re-run after Round 3 SDF normalization edit; pure CPU baseline only |

Note: Physical browser end-to-end verification of the relocated owner-only `POST /api/owner/creative?asset=daastaan` -> `URL.createObjectURL(blob)` mount path, physical Android/iOS frame pacing/thermal behavior, OLED contrast, and `npm run test:playback` (blocked by pre-existing deletion of `public/demo/apatheia.mp3` on this branch) remain unverified.
