import { DEFAULT_DPI, readDpi, writePngDpi } from "./dpi";

export interface Job { id: number; bytes: ArrayBuffer; type: string }
export type Result =
  | { id: number; ok: true; png: ArrayBuffer }
  | { id: number; ok: false; error: string };

self.onmessage = async (e: MessageEvent<Job>) => {
  const { id, bytes, type } = e.data;
  try {
    const png = await convert(new Uint8Array(bytes), type);
    const msg: Result = { id, ok: true, png: png.buffer as ArrayBuffer };
    self.postMessage(msg, { transfer: [msg.png] });
  } catch (err) {
    const msg: Result = { id, ok: false, error: err instanceof Error ? err.message : String(err) };
    self.postMessage(msg);
  }
};

async function convert(src: Uint8Array<ArrayBuffer>, type: string): Promise<Uint8Array> {
  const dpi = readDpi(src) ?? DEFAULT_DPI;

  const bitmap = await createImageBitmap(new Blob([src], { type }), {
    imageOrientation: "from-image",   // apply EXIF rotation to the pixels
    premultiplyAlpha: "none",
  });
  const { width, height } = bitmap;
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Could not create a canvas for this image");
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();

  const img = ctx.getImageData(0, 0, width, height);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const y = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
    const v = 255 - Math.round(y);
    d[i] = d[i + 1] = d[i + 2] = v;    // alpha left as is
  }
  ctx.putImageData(img, 0, 0);

  const blob = await canvas.convertToBlob({ type: "image/png" });
  return writePngDpi(new Uint8Array(await blob.arrayBuffer()), dpi);
}
