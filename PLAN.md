# cyano-vert: plan

A static web app that turns photos into digital negatives for cyanotype printing.
You upload one or more photos and get back grayscale, inverted copies at the same resolution.

## Decisions

### Purpose and scope
- **Purpose:** digital negatives for cyanotype printing.
- **Processing:** grayscale, then invert. Nothing else: no mirroring, correction curve or preview.

### Stack and hosting
- **Stack:** Vite + vanilla TypeScript. Everything runs in the browser and no photo is uploaded anywhere.
- **Hosting:** GitHub Pages. It serves only static files, so it can't run Flask or any other server.
  Python options were considered and rejected: Pyodide is a 10 MB+ download and slow,
  and Flask hosted elsewhere would drop GitHub Pages and upload photos to a server.
- **Deploy:** a GitHub Action (`actions/deploy-pages`) builds and publishes on every push to `main`.
  No built files are committed.
- **Vite base:** `./`, so the site works whatever the repo is named.

### Processing engine
- A hidden `OffscreenCanvas` inside a Web Worker. Nothing is drawn on screen and the page doesn't freeze.
  This uses the browser's own image decoding and encoding, with no image libraries.

### Input
- JPEG and PNG only. Any other file is rejected with a clear message.

### Conversion
- **Grayscale:** Rec.709 luminance, `Y = 0.2126R + 0.7152G + 0.0722B`.
- **Invert:** `255 − Y`.
- **Rotation:** the EXIF orientation is applied to the pixels, so output is upright.
  Width and height swap for rotated photos, but the resolution is unchanged.

### Output
- **Format:** always PNG, so no compression is lost.
- **Dimensions:** exactly the same pixel width and height as the (upright) original.
  File size will differ, and is often larger than a JPEG original.
- **DPI:** copied from the original's JFIF, EXIF or PNG pHYs data into the PNG's pHYs chunk.
  If the original has no DPI, the output gets 300 dpi.
- **Other metadata:** dropped.
- **Naming:** `IMG_1234.jpg` → `IMG_1234-negative.png`. The batch ZIP is `negatives.zip`.

### Interface
- A drop zone (plus a file picker).
- A list with one row per file: its name, its status (processing, done or error) and a Download button.
- A "Download all (ZIP)" button at the top, using `fflate` installed through npm.
- No preview.

## Planned files
- `package.json`, `vite.config.ts`, `tsconfig.json`
- `index.html`
- `src/main.ts`: drop zone, file list, downloads, ZIP
- `src/worker.ts`: decode, grayscale + invert, PNG encode
- `src/dpi.ts`: read DPI from JPEG and PNG, write pHYs into the PNG
- `.github/workflows/deploy.yml`: Pages deployment
