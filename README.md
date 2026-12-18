# cyano-vert

Turn photos into digital negatives for cyanotype printing, right in your browser.

**Use it:** https://awlobo.com/cyano-vert/

Drop in one or more photos and get back grayscale, inverted PNG copies at the same
resolution, ready to print on transparency film. Everything runs locally in your browser:
no photo is ever uploaded.

## What it does

For each JPEG or PNG you add, cyano-vert:

1. Applies the EXIF orientation, so the output is upright.
2. Converts it to grayscale using Rec.709 luminance: `Y = 0.2126R + 0.7152G + 0.0722B`.
3. Inverts it: `255 − Y`.
4. Saves it as a lossless PNG with exactly the same pixel dimensions as the (upright) original.

The original's DPI (from JFIF, EXIF or PNG `pHYs` data) is copied into the output.
If the original has none, the output is set to 300 dpi. All other metadata is dropped.

`IMG_1234.jpg` becomes `IMG_1234-negative.png`. Download files one by one, or all at once
as `negatives.zip`.

Nothing else is changed: there is no mirroring, contrast curve or preview. Do those in an
image editor if your process needs them.

## Limitations

- Only JPEG and PNG files are accepted. Others (HEIC, WebP, TIFF…) are rejected.
- Output PNGs are often larger than the JPEG originals.
- Very large photos (roughly over 16 megapixels) may fail on iOS Safari because of its
  canvas size limit.
- Transparent areas in PNGs stay transparent.

## Development

Requires Node.js 22 or later.

```sh
npm install
npm run dev       # dev server at http://localhost:5173
npm run build     # type-check and build into dist/
npm run preview   # serve the built site
```

The app is Vite + vanilla TypeScript with one dependency, [fflate](https://github.com/101arrowz/fflate),
for the ZIP download. Image processing happens in a Web Worker on an `OffscreenCanvas`, using the
browser's own decoder and PNG encoder.

| File | Purpose |
| --- | --- |
| `src/main.ts` | Drop zone, file list, downloads, ZIP |
| `src/worker.ts` | Decode, grayscale + invert, PNG encode |
| `src/dpi.ts` | Read DPI from JPEG/PNG, write the PNG `pHYs` chunk |

## Deployment

Every push to `main` builds the site and publishes it to GitHub Pages through
`.github/workflows/deploy.yml`. Built files are not committed.

## License

[MIT](LICENSE)
