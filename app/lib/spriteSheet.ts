import { STAPES_PALETTE } from "./palette";

/**
 * A tileset PNG held as indices into its own colour table, so an indexed sheet
 * is written back with every untouched pixel on the palette index it had. An
 * RGBA sheet gets a table of the colours it uses, which is only a working form:
 * it is written back as RGBA.
 */
export type SheetMode = "rgba" | "indexed";

export type Sheet = {
  width: number;
  height: number;
  mode: SheetMode;
  /** Packed `0xRRGGBBAA`, unsigned. */
  colours: number[];
  pixels: Uint16Array;
  /** Chunks such as `sRGB` that sit before the image data, written back unchanged. */
  ancillary: PngChunk[];
};

type PngChunk = { type: string; data: Uint8Array };

const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
const SIGNATURE_BYTES = PNG_SIGNATURE.length;
const CHUNK_OVERHEAD_BYTES = 12;
const COLOUR_TYPE_INDEXED = 3;
const COLOUR_TYPE_RGBA = 6;
const SUPPORTED_BIT_DEPTH = 8;
const RGBA_BYTES = 4;
const RGB_BYTES = 3;
const MAX_PALETTE_ENTRIES = 256;
const OPAQUE = 0xff;
/** Ancillary chunks that describe colour, kept so a re-saved sheet renders the same. */
const KEPT_CHUNKS = new Set(["sRGB", "gAMA", "cHRM", "iCCP"]);

export const TRANSPARENT = 0;

export const MAX_SPRITE_PNG_BYTES = 4 * 1024 * 1024;

export function packRgba(r: number, g: number, b: number, a: number): number {
  return ((r << 24) | (g << 16) | (b << 8) | a) >>> 0;
}

export function alphaOf(colour: number): number {
  return colour & 0xff;
}

export function hexToColour(hex: string): number {
  return ((Number.parseInt(hex.slice(1), 16) << 8) | OPAQUE) >>> 0;
}

export function colourToCss(colour: number): string {
  if (alphaOf(colour) === 0) return "transparent";
  return `#${(colour >>> 8).toString(16).padStart(6, "0")}`;
}

export const PALETTE_COLOURS: readonly number[] = STAPES_PALETTE.map(hexToColour);

const PALETTE_SET = new Set(PALETTE_COLOURS);

export function inProjectPalette(colour: number): boolean {
  return alphaOf(colour) === 0 || PALETTE_SET.has(colour);
}

/**
 * The index a pixel of `colour` is stored as, adding it to the table when the
 * sheet has none. Every fully transparent entry counts as transparent, since
 * an indexed sheet's `tRNS` entry seldom has black under it.
 */
export function colourIndex(sheet: Sheet, colour: number): number {
  const transparent = alphaOf(colour) === 0;
  const found = sheet.colours.findIndex((entry) =>
    transparent ? alphaOf(entry) === 0 : entry === colour,
  );
  if (found >= 0) return found;
  if (sheet.mode === "indexed" && sheet.colours.length >= MAX_PALETTE_ENTRIES) {
    throw new Error("This sheet's palette is full");
  }
  sheet.colours.push(transparent ? TRANSPARENT : colour);
  return sheet.colours.length - 1;
}

export function colourAt(sheet: Sheet, x: number, y: number): number {
  return sheet.colours[sheet.pixels[y * sheet.width + x]!]!;
}

export function cloneSheet(sheet: Sheet): Sheet {
  return {
    ...sheet,
    colours: [...sheet.colours],
    pixels: new Uint16Array(sheet.pixels),
    ancillary: sheet.ancillary.map((chunk) => ({ ...chunk })),
  };
}

export function blankSheet(width: number, height: number): Sheet {
  return {
    width,
    height,
    mode: "rgba",
    colours: [TRANSPARENT],
    pixels: new Uint16Array(width * height),
    ancillary: [],
  };
}

/** Grows the sheet to the right and down; new pixels are transparent. */
export function extendSheet(sheet: Sheet, width: number, height: number): Sheet {
  const grown: Sheet = { ...cloneSheet(sheet), width, height };
  grown.pixels = new Uint16Array(width * height);
  const clear = colourIndex(grown, TRANSPARENT);
  grown.pixels.fill(clear);
  for (let y = 0; y < sheet.height; y++) {
    grown.pixels.set(sheet.pixels.subarray(y * sheet.width, (y + 1) * sheet.width), y * width);
  }
  return grown;
}

export function toRgbaBytes(sheet: Sheet): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(sheet.width * sheet.height * RGBA_BYTES);
  for (let i = 0; i < sheet.pixels.length; i++) {
    const colour = sheet.colours[sheet.pixels[i]!]!;
    out[i * 4] = colour >>> 24;
    out[i * 4 + 1] = (colour >>> 16) & 0xff;
    out[i * 4 + 2] = (colour >>> 8) & 0xff;
    out[i * 4 + 3] = colour & 0xff;
  }
  return out;
}

export async function decodePng(bytes: Uint8Array): Promise<Sheet> {
  for (let i = 0; i < SIGNATURE_BYTES; i++) {
    if (bytes[i] !== PNG_SIGNATURE[i]) throw new Error("Not a PNG");
  }
  const chunks = readChunks(bytes);
  const header = chunks.find((chunk) => chunk.type === "IHDR");
  if (!header) throw new Error("Not a PNG");
  const view = new DataView(header.data.buffer, header.data.byteOffset, header.data.byteLength);
  const width = view.getUint32(0);
  const height = view.getUint32(4);
  const bitDepth = header.data[8]!;
  const colourType = header.data[9]!;
  const interlace = header.data[12]!;
  if (bitDepth !== SUPPORTED_BIT_DEPTH || interlace !== 0) {
    throw new Error("Only 8-bit, non-interlaced PNGs can be edited");
  }
  if (colourType !== COLOUR_TYPE_INDEXED && colourType !== COLOUR_TYPE_RGBA) {
    throw new Error("Only indexed and RGBA PNGs can be edited");
  }
  const indexed = colourType === COLOUR_TYPE_INDEXED;
  const bytesPerPixel = indexed ? 1 : RGBA_BYTES;
  const compressed = concat(chunks.filter((c) => c.type === "IDAT").map((c) => c.data));
  const raw = unfilter(await inflate(compressed), width, height, bytesPerPixel);
  const ancillary = chunks
    .filter((chunk) => KEPT_CHUNKS.has(chunk.type))
    .map((chunk) => ({ type: chunk.type, data: chunk.data.slice() }));

  if (indexed) {
    const colours = readPalette(chunks);
    const pixels = new Uint16Array(width * height);
    for (let i = 0; i < pixels.length; i++) {
      const index = raw[i]!;
      if (index >= colours.length)
        throw new Error("A pixel names a palette entry that is not there");
      pixels[i] = index;
    }
    return { width, height, mode: "indexed", colours, pixels, ancillary };
  }

  const colours: number[] = [];
  const lookup = new Map<number, number>();
  const pixels = new Uint16Array(width * height);
  for (let i = 0; i < pixels.length; i++) {
    const at = i * RGBA_BYTES;
    const alpha = raw[at + 3]!;
    const colour =
      alpha === 0 ? TRANSPARENT : packRgba(raw[at]!, raw[at + 1]!, raw[at + 2]!, alpha);
    let index = lookup.get(colour);
    if (index === undefined) {
      index = colours.length;
      colours.push(colour);
      lookup.set(colour, index);
    }
    pixels[i] = index;
  }
  return { width, height, mode: "rgba", colours, pixels, ancillary };
}

export async function encodePng(sheet: Sheet): Promise<Uint8Array<ArrayBuffer>> {
  const indexed = sheet.mode === "indexed";
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, sheet.width);
  view.setUint32(4, sheet.height);
  header[8] = SUPPORTED_BIT_DEPTH;
  header[9] = indexed ? COLOUR_TYPE_INDEXED : COLOUR_TYPE_RGBA;

  const bytesPerPixel = indexed ? 1 : RGBA_BYTES;
  const stride = sheet.width * bytesPerPixel + 1;
  const raw = new Uint8Array(stride * sheet.height);
  const rgba = indexed ? null : toRgbaBytes(sheet);
  for (let y = 0; y < sheet.height; y++) {
    const row = y * stride + 1;
    for (let x = 0; x < sheet.width; x++) {
      const i = y * sheet.width + x;
      if (indexed) raw[row + x] = sheet.pixels[i]!;
      else raw.set(rgba!.subarray(i * RGBA_BYTES, (i + 1) * RGBA_BYTES), row + x * RGBA_BYTES);
    }
  }

  const chunks: PngChunk[] = [{ type: "IHDR", data: header }, ...sheet.ancillary];
  if (indexed) chunks.push(...paletteChunks(sheet.colours));
  chunks.push({ type: "IDAT", data: await deflate(raw) });
  chunks.push({ type: "IEND", data: new Uint8Array(0) });
  return writeChunks(chunks);
}

/**
 * Why a saved sheet may not replace `base`, or null when it may. The sheet
 * keeps its mode, may only grow, and holds no colour outside the project
 * palette except ones `base` already had. An indexed sheet's existing palette
 * entries must stay where they were, so every pixel keeps its index.
 */
export function refusalOfEdit(base: Sheet | null, edited: Sheet): string | null {
  if (base) {
    if (edited.mode !== base.mode) return `The sheet must stay ${base.mode}`;
    if (edited.width < base.width || edited.height < base.height) {
      return "The sheet may grow but not shrink";
    }
    if (base.mode === "indexed") {
      const moved = base.colours.some((colour, i) => edited.colours[i] !== colour);
      if (moved) return "The sheet's existing palette entries must stay as they were";
    }
  }
  const allowed = new Set(base?.colours ?? []);
  const used = new Set(edited.pixels);
  for (const index of used) {
    const colour = edited.colours[index]!;
    if (!inProjectPalette(colour) && !allowed.has(colour)) {
      return `${colourToCss(colour)} is not in the project palette`;
    }
  }
  return null;
}

function readChunks(bytes: Uint8Array): PngChunk[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const chunks: PngChunk[] = [];
  for (let at = SIGNATURE_BYTES; at + CHUNK_OVERHEAD_BYTES <= bytes.length;) {
    const length = view.getUint32(at);
    const type = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
    chunks.push({ type, data: bytes.subarray(at + 8, at + 8 + length) });
    at += length + CHUNK_OVERHEAD_BYTES;
    if (type === "IEND") break;
  }
  return chunks;
}

function readPalette(chunks: PngChunk[]): number[] {
  const plte = chunks.find((chunk) => chunk.type === "PLTE");
  if (!plte) throw new Error("An indexed PNG without a palette");
  const alphas = chunks.find((chunk) => chunk.type === "tRNS")?.data;
  const colours: number[] = [];
  for (let i = 0; i * RGB_BYTES < plte.data.length; i++) {
    const at = i * RGB_BYTES;
    const alpha = alphas && i < alphas.length ? alphas[i]! : OPAQUE;
    colours.push(packRgba(plte.data[at]!, plte.data[at + 1]!, plte.data[at + 2]!, alpha));
  }
  return colours;
}

/** `tRNS` stops at the last entry that is not opaque, as encoders usually write it. */
function paletteChunks(colours: number[]): PngChunk[] {
  const plte = new Uint8Array(colours.length * RGB_BYTES);
  let lastTranslucent = -1;
  colours.forEach((colour, i) => {
    plte[i * 3] = colour >>> 24;
    plte[i * 3 + 1] = (colour >>> 16) & 0xff;
    plte[i * 3 + 2] = (colour >>> 8) & 0xff;
    if (alphaOf(colour) !== OPAQUE) lastTranslucent = i;
  });
  const chunks: PngChunk[] = [{ type: "PLTE", data: plte }];
  if (lastTranslucent >= 0) {
    const alphas = Uint8Array.from(colours.slice(0, lastTranslucent + 1), alphaOf);
    chunks.push({ type: "tRNS", data: alphas });
  }
  return chunks;
}

function writeChunks(chunks: PngChunk[]): Uint8Array<ArrayBuffer> {
  const total =
    SIGNATURE_BYTES + chunks.reduce((sum, c) => sum + c.data.length + CHUNK_OVERHEAD_BYTES, 0);
  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  out.set(PNG_SIGNATURE, 0);
  let at = SIGNATURE_BYTES;
  for (const chunk of chunks) {
    view.setUint32(at, chunk.data.length);
    for (let i = 0; i < 4; i++) out[at + 4 + i] = chunk.type.charCodeAt(i);
    out.set(chunk.data, at + 8);
    view.setUint32(
      at + 8 + chunk.data.length,
      crc32(out.subarray(at + 4, at + 8 + chunk.data.length)),
    );
    at += chunk.data.length + CHUNK_OVERHEAD_BYTES;
  }
  return out;
}

function unfilter(data: Uint8Array, width: number, height: number, bpp: number): Uint8Array {
  const stride = width * bpp;
  const out = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = data[y * (stride + 1)]!;
    const source = y * (stride + 1) + 1;
    const row = y * stride;
    const previous = row - stride;
    for (let x = 0; x < stride; x++) {
      const left = x >= bpp ? out[row + x - bpp]! : 0;
      const up = y > 0 ? out[previous + x]! : 0;
      const upLeft = y > 0 && x >= bpp ? out[previous + x - bpp]! : 0;
      out[row + x] = (data[source + x]! + predict(filter, left, up, upLeft)) & 0xff;
    }
  }
  return out;
}

function predict(filter: number, left: number, up: number, upLeft: number): number {
  if (filter === 0) return 0;
  if (filter === 1) return left;
  if (filter === 2) return up;
  if (filter === 3) return (left + up) >> 1;
  if (filter === 4) return paeth(left, up, upLeft);
  throw new Error(`Unknown PNG filter ${filter}`);
}

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  return pb <= pc ? b : c;
}

function concat(parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

/** `"deflate"` in the Compression Streams API is the zlib format PNG wants. */
async function inflate(bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  return pipe(bytes, new DecompressionStream("deflate"));
}

async function deflate(bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  return pipe(bytes, new CompressionStream("deflate"));
}

async function pipe(
  bytes: Uint8Array<ArrayBuffer>,
  transform: CompressionStream | DecompressionStream,
): Promise<Uint8Array<ArrayBuffer>> {
  const stream = new Blob([bytes]).stream().pipeThrough(transform);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xff]! ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
