import { describe, expect, it } from "vitest";
import { PALETTE_COLOURS, blankSheet, colourAt, colourIndex, type Sheet } from "./spriteSheet";
import {
  emptyPatch,
  floodFill,
  flipBlock,
  linePoints,
  mirrored,
  moveBlock,
  paint,
  redoPatch,
  sheetRect,
  trimUnusedColours,
  undoPatch,
} from "./spriteTools";

const INK = PALETTE_COLOURS[0]!;
const LEAF = PALETTE_COLOURS[15]!;
const FRAME = { x: 8, y: 0, w: 8, h: 8 };

function rows(sheet: Sheet, rect = sheetRect(sheet)): string[] {
  const out: string[] = [];
  for (let y = rect.y; y < rect.y + rect.h; y++) {
    let row = "";
    for (let x = rect.x; x < rect.x + rect.w; x++) {
      const colour = colourAt(sheet, x, y);
      row += colour === INK ? "#" : colour === LEAF ? "o" : ".";
    }
    out.push(row);
  }
  return out;
}

describe("drawing on a sheet", () => {
  it("leaves no gap in a steep stroke", () => {
    const points = linePoints({ x: 0, y: 0 }, { x: 2, y: 5 });
    expect(points).toHaveLength(6);
    expect(points.at(-1)).toEqual({ x: 2, y: 5 });
  });

  it("mirrors across the middle of the frame, not of the sheet", () => {
    expect(mirrored([{ x: 9, y: 2 }], FRAME, { x: true, y: false })).toEqual([
      { x: 9, y: 2 },
      { x: 14, y: 2 },
    ]);
  });

  it("does not paint outside the frame being drawn", () => {
    const sheet = blankSheet(16, 8);
    const ink = colourIndex(sheet, INK);
    paint(sheet, linePoints({ x: 4, y: 3 }, { x: 11, y: 3 }), ink, FRAME, emptyPatch());

    expect(rows(sheet)[3]).toBe("........####....");
  });

  it("fills up to the lines around it and stops at the frame's edge", () => {
    const sheet = blankSheet(16, 8);
    const ink = colourIndex(sheet, INK);
    paint(sheet, linePoints({ x: 8, y: 4 }, { x: 15, y: 4 }), ink, FRAME, emptyPatch());

    floodFill(sheet, { x: 10, y: 1 }, colourIndex(sheet, LEAF), FRAME);

    expect(rows(sheet).slice(3, 6)).toEqual([
      "........oooooooo",
      "........########",
      "................",
    ]);
  });

  it("moves a block and puts it all back on undo", () => {
    const sheet = blankSheet(16, 8);
    const ink = colourIndex(sheet, INK);
    paint(
      sheet,
      [
        { x: 9, y: 1 },
        { x: 10, y: 1 },
      ],
      ink,
      FRAME,
      emptyPatch(),
    );
    const before = rows(sheet);

    const patch = moveBlock(sheet, { x: 9, y: 1, w: 2, h: 1 }, { x: 1, y: 2 }, FRAME);
    expect(rows(sheet, FRAME).slice(1, 4)).toEqual(["........", "........", "..##...."]);

    undoPatch(sheet, patch);
    expect(rows(sheet)).toEqual(before);
    redoPatch(sheet, patch);
    expect(rows(sheet, FRAME)[3]).toBe("..##....");
  });

  it("flips a frame left to right", () => {
    const sheet = blankSheet(16, 8);
    paint(sheet, [{ x: 8, y: 0 }], colourIndex(sheet, INK), FRAME, emptyPatch());

    flipBlock(sheet, FRAME, "x");

    expect(rows(sheet, FRAME)[0]).toBe(".......#");
  });

  it("drops a palette entry an undone stroke added", () => {
    const sheet = blankSheet(4, 4);
    const kept = sheet.colours.length;
    const patch = emptyPatch();
    paint(sheet, [{ x: 0, y: 0 }], colourIndex(sheet, INK), sheetRect(sheet), patch);
    undoPatch(sheet, patch);

    trimUnusedColours(sheet, kept);

    expect(sheet.colours).toHaveLength(kept);
  });
});
