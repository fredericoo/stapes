import { useCallback, useRef, useState } from "react";
import { cloneSheet, toRgbaBytes, type Sheet } from "../../lib/spriteSheet";
import { redoPatch, trimUnusedColours, undoPatch, type Patch } from "../../lib/spriteTools";

const MAX_UNDO_STEPS = 200;

export type SpriteDocument = ReturnType<typeof useSpriteDocument>;

/**
 * The sheet being edited, its pixels mirrored into an offscreen canvas the
 * views draw from, and the undo history. The sheet is mutated in place, and
 * `revision` changes whenever its pixels do so the views redraw.
 */
export function useSpriteDocument() {
  const sheetRef = useRef<Sheet | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imageRef = useRef<ImageData | null>(null);
  const baseColours = useRef(0);
  const past = useRef<Patch[]>([]);
  const future = useRef<Patch[]>([]);
  const [revision, setRevision] = useState(0);
  const [changes, setChanges] = useState({ made: 0, saved: 0 });

  const load = useCallback((sheet: Sheet, dirty = false) => {
    const canvas = canvasRef.current ?? document.createElement("canvas");
    canvas.width = sheet.width;
    canvas.height = sheet.height;
    const image = new ImageData(toRgbaBytes(sheet), sheet.width, sheet.height);
    canvas.getContext("2d")!.putImageData(image, 0, 0);
    canvasRef.current = canvas;
    imageRef.current = image;
    sheetRef.current = sheet;
    baseColours.current = dirty ? baseColours.current : sheet.colours.length;
    past.current = [];
    future.current = [];
    setChanges(dirty ? (c) => ({ made: c.made + 1, saved: c.saved }) : { made: 0, saved: 0 });
    setRevision((r) => r + 1);
  }, []);

  /** Copies the given pixels from the sheet into the offscreen canvas. */
  const refresh = useCallback((at: readonly number[]) => {
    const sheet = sheetRef.current;
    const image = imageRef.current;
    if (!sheet || !image) return;
    for (const i of at) {
      const colour = sheet.colours[sheet.pixels[i]!]!;
      image.data[i * 4] = colour >>> 24;
      image.data[i * 4 + 1] = (colour >>> 16) & 0xff;
      image.data[i * 4 + 2] = (colour >>> 8) & 0xff;
      image.data[i * 4 + 3] = colour & 0xff;
    }
    canvasRef.current?.getContext("2d")?.putImageData(image, 0, 0);
    setRevision((r) => r + 1);
  }, []);

  /** Records a change already made to the sheet, so it can be undone. */
  const commit = useCallback((patch: Patch) => {
    if (patch.at.length === 0) return;
    past.current.push(patch);
    if (past.current.length > MAX_UNDO_STEPS) past.current.shift();
    future.current = [];
    setChanges((c) => ({ ...c, made: c.made + 1 }));
  }, []);

  const undo = useCallback(() => {
    const sheet = sheetRef.current;
    const patch = past.current.pop();
    if (!sheet || !patch) return;
    undoPatch(sheet, patch);
    future.current.push(patch);
    refresh(patch.at);
    setChanges((c) => ({ ...c, made: c.made + 1 }));
  }, [refresh]);

  const redo = useCallback(() => {
    const sheet = sheetRef.current;
    const patch = future.current.pop();
    if (!sheet || !patch) return;
    redoPatch(sheet, patch);
    past.current.push(patch);
    refresh(patch.at);
    setChanges((c) => ({ ...c, made: c.made + 1 }));
  }, [refresh]);

  const markSaved = useCallback(() => setChanges((c) => ({ ...c, saved: c.made })), []);

  /** The sheet as it would be saved, without palette entries an undo left unused. */
  const snapshot = useCallback((): Sheet | null => {
    if (!sheetRef.current) return null;
    const copy = cloneSheet(sheetRef.current);
    trimUnusedColours(copy, baseColours.current);
    return copy;
  }, []);

  return {
    sheet: sheetRef.current,
    sheetRef,
    canvas: canvasRef.current,
    revision,
    dirty: changes.made !== changes.saved,
    canUndo: past.current.length > 0,
    canRedo: future.current.length > 0,
    load,
    refresh,
    commit,
    undo,
    redo,
    markSaved,
    snapshot,
  };
}
