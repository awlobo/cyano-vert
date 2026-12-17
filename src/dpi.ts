export interface Dpi { x: number; y: number }

export const DEFAULT_DPI: Dpi = { x: 300, y: 300 };

const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const INCH_PER_METER = 39.3700787;

export function isJpeg(b: Uint8Array): boolean {
  return b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
}

export function isPng(b: Uint8Array): boolean {
  return b.length > 8 && PNG_SIG.every((v, i) => b[i] === v);
}

/** DPI stored in a JPEG (JFIF first, then EXIF) or PNG (pHYs); null if none. */
export function readDpi(b: Uint8Array): Dpi | null {
  if (isJpeg(b)) return readJpegDpi(b);
  if (isPng(b)) return readPngDpi(b);
  return null;
}

function valid(d: Dpi): Dpi | null {
  const ok = (n: number) => Number.isFinite(n) && n >= 1 && n <= 100000;
  return ok(d.x) && ok(d.y) ? d : null;
}

function readJpegDpi(b: Uint8Array): Dpi | null {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let jfif: Dpi | null = null;
  let exif: Dpi | null = null;
  let p = 2;
  while (p + 4 <= b.length) {
    if (b[p] !== 0xff) break;
    const marker = b[p + 1];
    if (marker === 0xff) { p++; continue; }            // fill byte
    if (marker === 0xda || marker === 0xd9) break;     // start of scan / end of image
    const len = v.getUint16(p + 2);
    const start = p + 4;
    const end = p + 2 + len;
    if (len < 2 || end > b.length) break;
    if (marker === 0xe0 && ascii(b, start, 5) === "JFIF\0" && len >= 16) {
      const units = b[start + 7];
      const x = v.getUint16(start + 8);
      const y = v.getUint16(start + 10);
      if (units === 1) jfif = valid({ x, y });
      else if (units === 2) jfif = valid({ x: x * 2.54, y: y * 2.54 });
    } else if (marker === 0xe1 && ascii(b, start, 6) === "Exif\0\0") {
      exif = readExifDpi(v, start + 6, end);
    }
    p = end;
  }
  return jfif ?? exif;
}

function readExifDpi(v: DataView, tiff: number, end: number): Dpi | null {
  if (tiff + 8 > end) return null;
  const order = v.getUint16(tiff);
  if (order !== 0x4949 && order !== 0x4d4d) return null;
  const le = order === 0x4949;
  const u16 = (o: number) => v.getUint16(o, le);
  const u32 = (o: number) => v.getUint32(o, le);
  const ifd = tiff + u32(tiff + 4);
  if (ifd + 2 > end) return null;
  const count = u16(ifd);
  let x = 0, y = 0, unit = 2;                          // EXIF default unit: inch
  for (let i = 0; i < count; i++) {
    const e = ifd + 2 + i * 12;
    if (e + 12 > end) break;
    const tag = u16(e);
    if (tag === 0x011a || tag === 0x011b) {           // X/YResolution, RATIONAL
      const off = tiff + u32(e + 8);
      if (off + 8 > end) continue;
      const den = u32(off + 4);
      const val = den ? u32(off) / den : 0;
      if (tag === 0x011a) x = val; else y = val;
    } else if (tag === 0x0128) {                      // ResolutionUnit, SHORT
      unit = u16(e + 8);
    }
  }
  if (unit === 3) { x *= 2.54; y *= 2.54; }
  else if (unit !== 2) return null;
  return valid({ x, y: y || x });
}

function readPngDpi(b: Uint8Array): Dpi | null {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let p = 8;
  while (p + 12 <= b.length) {
    const len = v.getUint32(p);
    const type = ascii(b, p + 4, 4);
    if (type === "pHYs" && len === 9 && p + 17 <= b.length) {
      if (b[p + 16] !== 1) return null;               // unit 0 = aspect ratio only
      return valid({
        x: v.getUint32(p + 8) / INCH_PER_METER,
        y: v.getUint32(p + 12) / INCH_PER_METER,
      });
    }
    if (type === "IDAT" || type === "IEND") break;
    p += 12 + len;
  }
  return null;
}

/** Returns a copy of `png` with any pHYs chunk replaced by one carrying `dpi`. */
export function writePngDpi(png: Uint8Array, dpi: Dpi): Uint8Array {
  const v = new DataView(png.buffer, png.byteOffset, png.byteLength);
  const parts: Uint8Array[] = [png.subarray(0, 8)];
  let p = 8;
  while (p + 12 <= png.length) {
    const len = v.getUint32(p);
    const type = ascii(png, p + 4, 4);
    const chunk = png.subarray(p, p + 12 + len);
    if (type !== "pHYs") parts.push(chunk);
    if (type === "IHDR") parts.push(physChunk(dpi));
    p += 12 + len;
  }
  const out = new Uint8Array(parts.reduce((n, c) => n + c.length, 0));
  let o = 0;
  for (const c of parts) { out.set(c, o); o += c.length; }
  return out;
}

function physChunk(dpi: Dpi): Uint8Array {
  const c = new Uint8Array(21);
  const v = new DataView(c.buffer);
  v.setUint32(0, 9);
  c.set([0x70, 0x48, 0x59, 0x73], 4);                 // "pHYs"
  v.setUint32(8, Math.round(dpi.x * INCH_PER_METER));
  v.setUint32(12, Math.round(dpi.y * INCH_PER_METER));
  c[16] = 1;                                           // unit: metre
  v.setUint32(17, crc32(c.subarray(4, 17)));
  return c;
}

let CRC_TABLE: Uint32Array | undefined;

function crc32(data: Uint8Array): number {
  if (!CRC_TABLE) {
    CRC_TABLE = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      CRC_TABLE[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (const byte of data) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function ascii(b: Uint8Array, start: number, len: number): string {
  return String.fromCharCode(...b.subarray(start, start + len));
}
