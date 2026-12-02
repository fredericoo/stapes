import { readFile } from "node:fs/promises";
import { PNG } from "pngjs";
import { describe, expect, it } from "vitest";
import {
  PALETTE_COLOURS,
  TRANSPARENT,
  colourAt,
  colourIndex,
  decodePng,
  encodePng,
  extendSheet,
  hexToColour,
  refusalOfEdit,
  toRgbaBytes,
} from "./spriteSheet";

const INDEXED_SHEET = "data/tilesets/people.png";
const RGBA_SHEET = "data/tilesets/mushrooms.png";
const OFF_PALETTE = hexToColour("#123456");

async function sheetFrom(path: string) {
  return decodePng(new Uint8Array(await readFile(path)));
}

/** What another decoder sees, with the RGB under fully transparent pixels cleared. */
function pixelsSeenBy(bytes: Uint8Array): number[] {
  const png = PNG.sync.read(Buffer.from(bytes));
  const out: number[] = [];
  for (let i = 0; i < png.data.length; i += 4) {
    const transparent = png.data[i + 3] === 0;
    for (let c = 0; c < 4; c++) out.push(transparent ? 0 : png.data[i + c]!);
  }
  return out;
}

describe("decoding and encoding a sheet", () => {
  it("writes an indexed sheet back indexed, with every pixel on the index it had", async () => {
    const original = new Uint8Array(await readFile(INDEXED_SHEET));
    const sheet = await sheetFrom(INDEXED_SHEET);
    expect(sheet.mode).toBe("indexed");

    const again = await decodePng(await encodePng(sheet));

    expect(again.mode).toBe("indexed");
    expect(again.colours).toEqual(sheet.colours);
    expect(Array.from(again.pixels)).toEqual(Array.from(sheet.pixels));
    expect(pixelsSeenBy(await encodePng(sheet))).toEqual(pixelsSeenBy(original));
  });

  it("writes an RGBA sheet back with the same pixels", async () => {
    const original = new Uint8Array(await readFile(RGBA_SHEET));
    const sheet = await sheetFrom(RGBA_SHEET);
    expect(sheet.mode).toBe("rgba");

    expect(pixelsSeenBy(await encodePng(sheet))).toEqual(pixelsSeenBy(original));
  });

  it("paints into an indexed sheet by adding the colour to the end of its palette", async () => {
    const sheet = await sheetFrom(INDEXED_SHEET);
    const before = sheet.colours.length;
    const missing = PALETTE_COLOURS.find((colour) => !sheet.colours.includes(colour))!;

    sheet.pixels[0] = colourIndex(sheet, missing);
    const again = await decodePng(await encodePng(sheet));

    expect(again.colours.length).toBe(before + 1);
    expect(colourAt(again, 0, 0)).toBe(missing);
  });

  it("paints transparency with the sheet's own transparent entry", async () => {
    const sheet = await sheetFrom(INDEXED_SHEET);
    const before = sheet.colours.length;

    const index = colourIndex(sheet, TRANSPARENT);

    expect(sheet.colours.length).toBe(before);
    expect(sheet.colours[index]! & 0xff).toBe(0);
  });

  it("keeps the old pixels where they were when the sheet grows", async () => {
    const sheet = await sheetFrom(RGBA_SHEET);
    const grown = extendSheet(sheet, sheet.width + 8, sheet.height + 16);
    const rgba = toRgbaBytes(grown);

    expect(colourAt(grown, 5, 7)).toBe(colourAt(sheet, 5, 7));
    expect(rgba[((sheet.height + 3) * grown.width + 2) * 4 + 3]).toBe(0);
  });
});

describe("whether an edit may be saved", () => {
  it("lets a sheet keep the colours it already had outside the palette", async () => {
    const base = await sheetFrom(INDEXED_SHEET);
    expect(refusalOfEdit(base, base)).toBeNull();
  });

  it("refuses a colour that is in neither the palette nor the sheet", async () => {
    const base = await sheetFrom(RGBA_SHEET);
    const edited = await sheetFrom(RGBA_SHEET);
    edited.pixels[0] = colourIndex(edited, OFF_PALETTE);

    expect(refusalOfEdit(base, edited)).toMatch(/not in the project palette/);
  });

  it("refuses an indexed sheet whose existing entries were moved", async () => {
    const base = await sheetFrom(INDEXED_SHEET);
    const edited = await sheetFrom(INDEXED_SHEET);
    edited.colours.reverse();

    expect(refusalOfEdit(base, edited)).toMatch(/palette entries/);
  });

  it("refuses an indexed sheet re-saved as RGBA", async () => {
    const base = await sheetFrom(INDEXED_SHEET);
    const edited = { ...(await sheetFrom(INDEXED_SHEET)), mode: "rgba" as const };

    expect(refusalOfEdit(base, edited)).toMatch(/must stay indexed/);
  });

  it("holds a new sheet to the project palette alone", async () => {
    const edited = await sheetFrom(RGBA_SHEET);
    edited.pixels[0] = colourIndex(edited, OFF_PALETTE);

    expect(refusalOfEdit(null, edited)).toMatch(/not in the project palette/);
  });
});
