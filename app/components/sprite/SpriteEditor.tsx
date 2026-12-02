import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router";
import { Undo } from "pixelarticons/react/Undo.js";
import { Redo } from "pixelarticons/react/Redo.js";
import { Pencil } from "pixelarticons/react/Pencil.js";
import { Eraser } from "pixelarticons/react/Eraser.js";
import { Pipette } from "pixelarticons/react/Pipette.js";
import { SquareDashedCursor } from "pixelarticons/react/SquareDashedCursor.js";
import { FlipHorizontal2 } from "pixelarticons/react/FlipHorizontal2.js";
import { FlipVertical2 } from "pixelarticons/react/FlipVertical2.js";
import { Images } from "pixelarticons/react/Images.js";
import { ChevronLeft } from "pixelarticons/react/ChevronLeft.js";
import { ChevronRight } from "pixelarticons/react/ChevronRight.js";
import { ZoomIn } from "pixelarticons/react/ZoomIn.js";
import { ZoomOut } from "pixelarticons/react/ZoomOut.js";
import { Frame as FrameIcon } from "pixelarticons/react/Frame.js";
import { Play } from "pixelarticons/react/Play.js";
import { Copy } from "pixelarticons/react/Copy.js";
import { ColorsSwatch } from "pixelarticons/react/ColorsSwatch.js";
import { AdminShell } from "../AppShell";
import { Button, Dialog, Segmented, Textarea, useToast } from "../../ui";
import { fetchSpriteEdits, saveSpriteEdit, spriteEditUrl, tilesetUrl } from "../../lib/api";
import {
  PALETTE_COLOURS,
  TRANSPARENT,
  colourAt,
  colourIndex,
  colourToCss,
  decodePng,
  encodePng,
  extendSheet,
  inProjectPalette,
  type Sheet,
} from "../../lib/spriteSheet";
import {
  contains,
  emptyPatch,
  flipBlock,
  floodFill,
  lift,
  linePoints,
  mirrored,
  moveBlock,
  paint,
  sheetRect,
  type Mirror,
  type Patch,
  type PixelRect,
  type Point,
  undoPatch,
} from "../../lib/spriteTools";
import { animationsOf, tilesOnSheet } from "../../lib/spriteFrames";
import { CELL_SIZE, type TileDef, type TilesetDef } from "../../lib/types";
import { resolveTileSprite } from "../../lib/tileResolve";
import { blobMaskToSlice } from "../../lib/autotile";
import { anchoredSprite } from "../../lib/types";
import type { SpriteEditSummary } from "../../../server/spriteEdits";
import { useMediaQuery } from "../../lib/useMediaQuery";
import { SpriteCanvas, fitView, zoomAbout, type StrokeHandlers, type View } from "./SpriteCanvas";
import { SpritePreview, type Ground, type PreviewMode } from "./SpritePreview";
import { useSpriteDocument } from "./useSpriteDocument";
import { clearDraft, readDraft, writeDraft, type Draft } from "./spriteDraft";

type Tool = "pencil" | "eraser" | "fill" | "pick" | "select";

type Source = { kind: "world" } | { kind: "edit"; edit: SpriteEditSummary };

type Props = { tiles: TileDef[]; tilesets: TilesetDef[] };

const GROUND_TILE_IDS = ["grass-2", "dirt", "sand", "cobblestone", "snow"];
const THIS_TILE = "this tile";
const NO_GROUND = "none";
/** A ground cell drawn as if all eight neighbours were the same ground, so it shows no edge. */
const ALL_NEIGHBOURS = 0xff;
const DEFAULT_WALK_MS_PER_CELL = 400;
const ZOOM_BUTTON_STEP = 2;
const DRAFT_DELAY_MS = 800;
const WIDE_VIEWPORT = "(min-width: 768px)";
const PREVIEW_SCALE_NARROW = 2;
const PREVIEW_SCALE_WIDE = 4;
const DEFAULT_COLOUR = PALETTE_COLOURS[0]!;

const TOOLS: { tool: Tool; label: string; icon: ReactNode; key: string }[] = [
  { tool: "pencil", label: "Pencil", icon: <Pencil width={20} height={20} />, key: "b" },
  { tool: "eraser", label: "Eraser", icon: <Eraser width={20} height={20} />, key: "e" },
  { tool: "fill", label: "Fill", icon: <ColorsSwatch width={20} height={20} />, key: "g" },
  { tool: "pick", label: "Eyedropper", icon: <Pipette width={20} height={20} />, key: "i" },
  {
    tool: "select",
    label: "Select and move",
    icon: <SquareDashedCursor width={20} height={20} />,
    key: "m",
  },
];

function intersect(a: PixelRect, b: PixelRect): PixelRect {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const w = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - x);
  const h = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - y);
  return { x, y, w, h };
}

function rectBetween(a: Point, b: Point): PixelRect {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, w: Math.abs(a.x - b.x) + 1, h: Math.abs(a.y - b.y) + 1 };
}

async function fetchSheet(url: string): Promise<Sheet> {
  const response = await fetch(url, { credentials: "same-origin" });
  if (!response.ok) throw new Error(`Could not load the sheet (${response.status})`);
  return decodePng(new Uint8Array(await response.arrayBuffer()));
}

function timeAgo(at: number): string {
  return new Date(at).toLocaleString(undefined, { dateStyle: "short", timeStyle: "short" });
}

export function SpriteEditor({ tiles, tilesets }: Props) {
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const wide = useMediaQuery(WIDE_VIEWPORT);
  const doc = useSpriteDocument();

  const tileset = tilesets.find((t) => t.file === params.get("file")) ?? null;
  const [source, setSource] = useState<Source | null>(null);
  const [edits, setEdits] = useState<SpriteEditSummary[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [loading, setLoading] = useState(false);

  const sheetTiles = useMemo(
    () => (tileset ? tilesOnSheet(tiles, tileset.id) : []),
    [tiles, tileset],
  );
  const tile = sheetTiles.find((t) => t.id === params.get("tile")) ?? null;
  const animations = useMemo(() => (tile ? animationsOf(tile) : []), [tile]);
  const animation = animations.find((a) => a.key === params.get("anim")) ?? animations[0] ?? null;
  const [frameIndex, setFrameIndex] = useState(0);
  const frame = animation?.frames[Math.min(frameIndex, animation.frames.length - 1)] ?? null;
  const focus = frame?.rect ?? null;

  const [tool, setTool] = useState<Tool>("pencil");
  const [colour, setColour] = useState(DEFAULT_COLOUR);
  const [mirror, setMirror] = useState<Mirror>({ x: false, y: false });
  const [onion, setOnion] = useState(false);
  const [selection, setSelection] = useState<PixelRect | null>(null);
  const [ghost, setGhost] = useState<{ rect: PixelRect; offset: Point } | null>(null);
  const [view, setView] = useState<View>({ zoom: 4, x: 16, y: 16 });
  const stageRef = useRef<HTMLDivElement>(null);

  const [previewOpen, setPreviewOpen] = useState(true);
  const [previewMode, setPreviewMode] = useState<PreviewMode>("stand");
  const [groundId, setGroundId] = useState(GROUND_TILE_IDS[0]!);
  const [ground, setGround] = useState<Ground>(null);

  const [openPicker, setOpenPicker] = useState(false);
  const [saving, setSaving] = useState<"closed" | "editing" | "sending">("closed");
  const [note, setNote] = useState("");
  const [lastSaved, setLastSaved] = useState<SpriteEditSummary | null>(null);

  const setParam = useCallback(
    (changes: Record<string, string | null>) => {
      setParams(
        (current) => {
          const next = new URLSearchParams(current);
          for (const [key, value] of Object.entries(changes)) {
            if (value === null) next.delete(key);
            else next.set(key, value);
          }
          return next;
        },
        { replace: true },
      );
    },
    [setParams],
  );

  const fit = useCallback(
    (rect: PixelRect | null) => {
      const stage = stageRef.current;
      const sheet = doc.sheetRef.current;
      if (!stage || !sheet) return;
      setView(fitView(rect ?? sheetRect(sheet), stage.clientWidth, stage.clientHeight));
    },
    [doc.sheetRef],
  );

  const open = useCallback(
    async (file: TilesetDef, from: Source) => {
      setLoading(true);
      try {
        const url = from.kind === "world" ? tilesetUrl(file) : spriteEditUrl(from.edit.id);
        doc.load(await fetchSheet(url));
        setSource(from);
        setSelection(null);
        setDraft(readDraft(file.file));
      } catch (error) {
        toast.show("Could not open the sheet", error instanceof Error ? error.message : undefined);
      } finally {
        setLoading(false);
      }
    },
    [doc, toast],
  );

  useEffect(() => {
    if (!tileset) return;
    let cancelled = false;
    void fetchSpriteEdits(tileset.file).then((found) => {
      if (cancelled) return;
      setEdits(found);
      const newest = found[0];
      void open(tileset, newest ? { kind: "edit", edit: newest } : { kind: "world" });
    });
    return () => {
      cancelled = true;
    };
    /** Opening again on every render of `open` would throw away the edit in progress. */
  }, [tileset?.file]);

  useEffect(() => {
    fit(focus);
    /** Only a new frame or sheet re-centres the view; zooming by hand must stick. */
  }, [focus?.x, focus?.y, focus?.w, focus?.h, source, fit]);

  useEffect(() => {
    if (!tileset || !doc.dirty) return;
    const timer = setTimeout(async () => {
      const sheet = doc.snapshot();
      if (sheet) writeDraft(tileset.file, await encodePng(sheet));
    }, DRAFT_DELAY_MS);
    return () => clearTimeout(timer);
  }, [doc, doc.revision, doc.dirty, tileset]);

  useEffect(() => {
    if (!doc.dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [doc.dirty]);

  useEffect(() => {
    let cancelled = false;
    const chosen = groundId === THIS_TILE ? tile : tiles.find((t) => t.id === groundId);
    if (!chosen || groundId === NO_GROUND) {
      setGround(null);
      return;
    }
    const surrounded =
      chosen.autotileMask === "full" ? ALL_NEIGHBOURS : blobMaskToSlice(ALL_NEIGHBOURS);
    const sprite = resolveTileSprite(chosen, { autotileSlice: surrounded, scatterIndex: 0 })
      ?.frames[0]?.sprite;
    const sheet = tilesets.find((t) => t.id === chosen.anchor.tilesetId);
    if (!sprite || !sheet) return;
    const rect = anchoredSprite(chosen.anchor, sprite).rect;
    const at = { x: rect.x * CELL_SIZE, y: rect.y * CELL_SIZE };
    if (sheet.file === tileset?.file && doc.canvas) {
      setGround({ image: doc.canvas, rect: at });
      return;
    }
    const image = new Image();
    image.onload = () => {
      if (!cancelled) setGround({ image, rect: at });
    };
    image.src = tilesetUrl(sheet);
    return () => {
      cancelled = true;
    };
  }, [groundId, tile, tiles, tilesets, tileset?.file, doc.canvas]);

  const clip = useCallback((): PixelRect | null => {
    const sheet = doc.sheetRef.current;
    if (!sheet) return null;
    const area = focus ?? sheetRect(sheet);
    return selection ? intersect(area, selection) : area;
  }, [doc.sheetRef, focus, selection]);

  const indexFor = useCallback(
    (wanted: number): number | null => {
      const sheet = doc.sheetRef.current;
      if (!sheet) return null;
      try {
        return colourIndex(sheet, wanted);
      } catch (error) {
        toast.show(error instanceof Error ? error.message : "That colour cannot be used here");
        return null;
      }
    },
    [doc.sheetRef, toast],
  );

  const stroke = useRef<{ patch: Patch; last: Point; index: number } | null>(null);
  const selecting = useRef<{ anchor: Point; moving: boolean } | null>(null);

  const handlers: StrokeHandlers = {
    begin(point) {
      const sheet = doc.sheetRef.current;
      const area = clip();
      if (!sheet || !area) return false;
      if (tool === "pick") {
        pickColour(sheet, point);
        return false;
      }
      if (tool === "fill") {
        fillAt(sheet, point, area);
        return false;
      }
      if (tool === "select") return beginSelect(point);
      const index = indexFor(tool === "eraser" ? TRANSPARENT : colour);
      if (index === null) return false;
      const patch = emptyPatch();
      paint(sheet, mirrored([point], focus ?? sheetRect(sheet), mirror), index, area, patch);
      stroke.current = { patch, last: point, index };
      doc.refresh(patch.at);
      return true;
    },
    move(point) {
      const sheet = doc.sheetRef.current;
      const area = clip();
      if (!sheet || !area) return;
      if (tool === "select") {
        moveSelect(point);
        return;
      }
      const current = stroke.current;
      if (!current) return;
      const points = mirrored(linePoints(current.last, point), focus ?? sheetRect(sheet), mirror);
      paint(sheet, points, current.index, area, current.patch);
      current.last = point;
      doc.refresh(current.patch.at);
    },
    end(point) {
      if (tool === "select") {
        endSelect(point);
        return;
      }
      if (stroke.current) doc.commit(stroke.current.patch);
      stroke.current = null;
    },
    cancel() {
      const sheet = doc.sheetRef.current;
      const current = stroke.current;
      stroke.current = null;
      selecting.current = null;
      setGhost(null);
      if (!sheet || !current) return;
      undoPatch(sheet, current.patch);
      doc.refresh(current.patch.at);
    },
  };

  function pickColour(sheet: Sheet, point: Point) {
    if (!contains(sheetRect(sheet), point)) return;
    const picked = colourAt(sheet, point.x, point.y);
    if (!inProjectPalette(picked)) {
      toast.show("That colour is not in the project palette");
      return;
    }
    setColour(picked);
    setTool((picked & 0xff) === 0 ? "eraser" : "pencil");
  }

  function fillAt(sheet: Sheet, point: Point, area: PixelRect) {
    const index = indexFor(colour);
    if (index === null) return;
    const combined = emptyPatch();
    for (const at of mirrored([point], focus ?? sheetRect(sheet), mirror)) {
      const patch = floodFill(sheet, at, index, area);
      combined.at.push(...patch.at);
      combined.before.push(...patch.before);
      combined.after.push(...patch.after);
    }
    doc.refresh(combined.at);
    doc.commit(combined);
  }

  function beginSelect(point: Point): boolean {
    const moving = selection !== null && contains(selection, point);
    selecting.current = { anchor: point, moving };
    if (moving) setGhost({ rect: selection, offset: { x: 0, y: 0 } });
    else setSelection(null);
    return true;
  }

  function moveSelect(point: Point) {
    const current = selecting.current;
    const sheet = doc.sheetRef.current;
    if (!current || !sheet) return;
    if (current.moving && selection) {
      setGhost({
        rect: selection,
        offset: { x: point.x - current.anchor.x, y: point.y - current.anchor.y },
      });
      return;
    }
    setSelection(intersect(rectBetween(current.anchor, point), focus ?? sheetRect(sheet)));
  }

  function endSelect(point: Point) {
    const current = selecting.current;
    const sheet = doc.sheetRef.current;
    selecting.current = null;
    setGhost(null);
    if (!current || !sheet) return;
    if (!current.moving) {
      const tapped = current.anchor.x === point.x && current.anchor.y === point.y;
      if (tapped) setSelection(null);
      return;
    }
    if (!selection) return;
    const offset = { x: point.x - current.anchor.x, y: point.y - current.anchor.y };
    if (offset.x === 0 && offset.y === 0) return;
    const patch = moveBlock(sheet, selection, offset, focus ?? sheetRect(sheet));
    doc.refresh(patch.at);
    doc.commit(patch);
    setSelection({ ...selection, x: selection.x + offset.x, y: selection.y + offset.y });
  }

  function flip(axis: "x" | "y") {
    const sheet = doc.sheetRef.current;
    const area = clip();
    if (!sheet || !area) return;
    const patch = flipBlock(sheet, area, axis);
    doc.refresh(patch.at);
    doc.commit(patch);
  }

  function copyPreviousFrame() {
    const sheet = doc.sheetRef.current;
    if (!sheet || !animation || !focus || frameIndex === 0) return;
    const previous = animation.frames[frameIndex - 1]!.rect;
    const block = lift(sheet, previous);
    const patch = emptyPatch();
    for (let y = 0; y < block.h; y++) {
      for (let x = 0; x < block.w; x++) {
        const point = { x: focus.x + x, y: focus.y + y };
        paint(sheet, [point], block.pixels[y * block.w + x]!, focus, patch);
      }
    }
    doc.refresh(patch.at);
    doc.commit(patch);
  }

  function growSheet(columns: number, rows: number) {
    const sheet = doc.sheetRef.current;
    if (!sheet) return;
    doc.load(
      extendSheet(sheet, sheet.width + columns * CELL_SIZE, sheet.height + rows * CELL_SIZE),
      true,
    );
  }

  async function restoreDraft() {
    if (!draft) return;
    doc.load(await decodePng(draft.png), true);
    setDraft(null);
  }

  function discardDraft() {
    if (tileset) clearDraft(tileset.file);
    setDraft(null);
  }

  async function save() {
    const sheet = doc.snapshot();
    if (!sheet || !tileset) return;
    setSaving("sending");
    try {
      const edit = await saveSpriteEdit(tileset.file, await encodePng(sheet), note.trim());
      doc.markSaved();
      clearDraft(tileset.file);
      setEdits((current) => [edit, ...current]);
      setSource({ kind: "edit", edit });
      setLastSaved(edit);
      setNote("");
      setSaving("editing");
    } catch (error) {
      toast.show("Not saved", error instanceof Error ? error.message : undefined);
      setSaving("editing");
    }
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select")) return;
      const command = event.metaKey || event.ctrlKey;
      if (command && event.key.toLowerCase() === "z") {
        event.preventDefault();
        if (event.shiftKey) doc.redo();
        else doc.undo();
        return;
      }
      if (command) return;
      const chosen = TOOLS.find((t) => t.key === event.key.toLowerCase());
      if (chosen) setTool(chosen.tool);
      if (event.key === "[") setFrameIndex((i) => Math.max(0, i - 1));
      if (event.key === "]") setFrameIndex((i) => i + 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [doc]);

  const onionRect =
    onion && animation && frameIndex > 0 ? (animation.frames[frameIndex - 1]?.rect ?? null) : null;
  const facings = animation
    ? animations.filter((a) => a.state === animation.state && a.facing !== null)
    : [];
  const frameCount = animation?.frames.length ?? 0;
  const sheet = doc.sheet;
  const origin = typeof window === "undefined" ? "" : window.location.origin;

  return (
    <AdminShell
      trailing={
        <>
          <Button size="sm" onClick={() => setOpenPicker(true)}>
            <Images width={16} height={16} aria-hidden="true" />
            {tileset ? tileset.file : "Open a sheet"}
          </Button>
          <Button
            size="sm"
            variant="primary"
            disabled={!sheet || !doc.dirty}
            onClick={() => {
              setLastSaved(null);
              setSaving("editing");
            }}
          >
            Save
          </Button>
        </>
      }
    >
      <div className="flex h-full flex-col bg-ink text-paper">
        {draft ? (
          <div className="flex flex-wrap items-center gap-2 border-b-2 border-border bg-paper px-3 py-2 text-sm text-ink">
            <span className="min-w-0 flex-1">
              Unsaved changes to this sheet from {timeAgo(draft.at)}.
            </span>
            <Button size="sm" variant="primary" onClick={() => void restoreDraft()}>
              Restore
            </Button>
            <Button size="sm" onClick={discardDraft}>
              Discard
            </Button>
          </div>
        ) : null}

        <div className="flex items-center gap-1 border-b-2 border-border px-2 py-1">
          <select
            aria-label="Tile"
            className="min-w-0 flex-1 border-2 border-border bg-paper px-1 py-1.5 text-sm text-ink"
            value={tile?.id ?? ""}
            onChange={(event) => {
              setFrameIndex(0);
              setParam({ tile: event.target.value || null, anim: null });
            }}
          >
            <option value="">Whole sheet</option>
            {sheetTiles.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name || t.id}
              </option>
            ))}
          </select>
          {animations.length > 1 ? (
            <select
              aria-label="Animation"
              className="min-w-0 flex-1 border-2 border-border bg-paper px-1 py-1.5 text-sm text-ink"
              value={animation?.key ?? ""}
              onChange={(event) => {
                setFrameIndex(0);
                setParam({ anim: event.target.value });
              }}
            >
              {animations.map((a) => (
                <option key={a.key} value={a.key}>
                  {a.label}
                </option>
              ))}
            </select>
          ) : null}
          <IconButton
            label="Previous frame"
            disabled={frameIndex === 0}
            onClick={() => setFrameIndex((i) => Math.max(0, i - 1))}
          >
            <ChevronLeft width={20} height={20} />
          </IconButton>
          <span className="w-9 text-center text-xs tabular-nums" aria-live="polite">
            {frameCount ? `${Math.min(frameIndex, frameCount - 1) + 1}/${frameCount}` : "–"}
          </span>
          <IconButton
            label="Next frame"
            disabled={frameIndex >= frameCount - 1}
            onClick={() => setFrameIndex((i) => Math.min(frameCount - 1, i + 1))}
          >
            <ChevronRight width={20} height={20} />
          </IconButton>
        </div>

        <div ref={stageRef} className="relative min-h-0 flex-1">
          {sheet ? (
            <SpriteCanvas
              source={doc.canvas}
              sheetSize={sheet}
              revision={doc.revision}
              view={view}
              onView={setView}
              focus={focus}
              onion={onionRect}
              selection={selection}
              ghost={ghost}
              mirror={mirror}
              handlers={handlers}
            />
          ) : (
            <div className="flex h-full items-center justify-center p-6 text-center text-sm text-paper/70">
              {loading ? "Opening…" : "Open a sheet from data/tilesets to start drawing."}
            </div>
          )}
          {sheet && animation ? (
            <div className="absolute top-2 right-2 flex flex-col items-end gap-1">
              {previewOpen ? (
                <>
                  <SpritePreview
                    source={doc.canvas}
                    animation={animation}
                    facings={facings}
                    mode={previewMode}
                    ground={ground}
                    walkMsPerCell={tile?.walkDurationMs ?? DEFAULT_WALK_MS_PER_CELL}
                    scale={wide ? PREVIEW_SCALE_WIDE : PREVIEW_SCALE_NARROW}
                  />
                  <div className="flex gap-1">
                    <Segmented
                      size="sm"
                      ariaLabel="Preview"
                      value={previewMode}
                      onChange={setPreviewMode}
                      options={[
                        { value: "stand", label: "Stand" },
                        { value: "walk", label: "Walk" },
                        ...(facings.length > 1
                          ? [{ value: "facings" as const, label: "Facings" }]
                          : []),
                      ]}
                    />
                    <select
                      aria-label="Ground"
                      className="border-2 border-border bg-paper px-1 text-xs text-ink"
                      value={groundId}
                      onChange={(event) => setGroundId(event.target.value)}
                    >
                      {[...GROUND_TILE_IDS, THIS_TILE, NO_GROUND].map((id) => (
                        <option key={id} value={id}>
                          {id}
                        </option>
                      ))}
                    </select>
                  </div>
                </>
              ) : null}
              <Button size="sm" onClick={() => setPreviewOpen((o) => !o)}>
                <Play width={16} height={16} aria-hidden="true" />
                {previewOpen ? "Hide preview" : "Preview"}
              </Button>
            </div>
          ) : null}
          {sheet ? (
            <div className="absolute bottom-2 left-2 flex gap-1">
              <IconButton
                label="Zoom out"
                onClick={() =>
                  setView((v) => zoomAbout(v, v.zoom / ZOOM_BUTTON_STEP, centre(stageRef.current)))
                }
              >
                <ZoomOut width={20} height={20} />
              </IconButton>
              <IconButton
                label="Zoom in"
                onClick={() =>
                  setView((v) => zoomAbout(v, v.zoom * ZOOM_BUTTON_STEP, centre(stageRef.current)))
                }
              >
                <ZoomIn width={20} height={20} />
              </IconButton>
              <IconButton label="Fit" onClick={() => fit(focus)}>
                <FrameIcon width={20} height={20} />
              </IconButton>
            </div>
          ) : null}
        </div>

        <div
          className="flex gap-1 overflow-x-auto border-t-2 border-border px-2 py-1.5"
          role="radiogroup"
          aria-label="Colour"
        >
          {[TRANSPARENT, ...PALETTE_COLOURS].map((swatch) => (
            <button
              key={swatch}
              type="button"
              role="radio"
              aria-checked={swatch === colour}
              aria-label={swatch === TRANSPARENT ? "Transparent" : colourToCss(swatch)}
              onClick={() => {
                setColour(swatch);
                if (tool === "eraser" || tool === "pick" || tool === "select") {
                  setTool(swatch === TRANSPARENT ? "eraser" : "pencil");
                }
              }}
              className={[
                "h-9 w-9 shrink-0 border-2",
                swatch === colour ? "border-paper outline outline-2 outline-accent" : "border-ink",
              ].join(" ")}
              style={{
                background:
                  swatch === TRANSPARENT
                    ? "repeating-conic-gradient(#cfc9bd 0 25%, #b3ad9f 0 50%) 0 0 / 12px 12px"
                    : colourToCss(swatch),
              }}
            />
          ))}
        </div>

        <div
          className="flex items-center gap-1 overflow-x-auto border-t-2 border-border px-2 py-1.5"
          style={{ paddingBottom: "max(0.375rem, env(safe-area-inset-bottom))" }}
        >
          {TOOLS.map((t) => (
            <IconButton
              key={t.tool}
              label={`${t.label} (${t.key.toUpperCase()})`}
              active={tool === t.tool}
              onClick={() => setTool(t.tool)}
            >
              {t.icon}
            </IconButton>
          ))}
          <Divider />
          <IconButton
            label="Mirror left and right"
            active={mirror.x}
            onClick={() => setMirror((m) => ({ ...m, x: !m.x }))}
          >
            <span className="text-xs font-bold">⇆</span>
          </IconButton>
          <IconButton
            label="Mirror top and bottom"
            active={mirror.y}
            onClick={() => setMirror((m) => ({ ...m, y: !m.y }))}
          >
            <span className="text-xs font-bold">⇅</span>
          </IconButton>
          <IconButton
            label="Onion skin"
            active={onion}
            disabled={!animation}
            onClick={() => setOnion((o) => !o)}
          >
            <span className="text-xs font-bold">◐</span>
          </IconButton>
          <Divider />
          <IconButton label="Undo" disabled={!doc.canUndo} onClick={doc.undo}>
            <Undo width={20} height={20} />
          </IconButton>
          <IconButton label="Redo" disabled={!doc.canRedo} onClick={doc.redo}>
            <Redo width={20} height={20} />
          </IconButton>
          <Divider />
          <IconButton
            label="Flip the frame or selection left to right"
            disabled={!sheet}
            onClick={() => flip("x")}
          >
            <FlipHorizontal2 width={20} height={20} />
          </IconButton>
          <IconButton
            label="Flip the frame or selection top to bottom"
            disabled={!sheet}
            onClick={() => flip("y")}
          >
            <FlipVertical2 width={20} height={20} />
          </IconButton>
          <IconButton
            label="Copy the previous frame into this one"
            disabled={!animation || frameIndex === 0}
            onClick={copyPreviousFrame}
          >
            <Copy width={20} height={20} />
          </IconButton>
        </div>
      </div>

      <Dialog open={openPicker} onOpenChange={setOpenPicker} title="Open a sheet">
        <SheetPicker
          tilesets={tilesets}
          current={tileset}
          edits={edits}
          source={source}
          onPickFile={(file) => {
            setOpenPicker(false);
            setFrameIndex(0);
            setParam({ file: file.file, tile: null, anim: null });
          }}
          onPickSource={(from) => {
            setOpenPicker(false);
            if (tileset) void open(tileset, from);
          }}
          onGrow={(columns, rows) => {
            setOpenPicker(false);
            growSheet(columns, rows);
          }}
          dirty={doc.dirty}
        />
      </Dialog>

      <Dialog
        open={saving !== "closed"}
        onOpenChange={(isOpen) => setSaving(isOpen ? "editing" : "closed")}
        title={lastSaved ? `Saved as #${lastSaved.id}` : `Save ${tileset?.file ?? ""}`}
        footer={
          lastSaved ? (
            <Button onClick={() => setSaving("closed")}>Done</Button>
          ) : (
            <Button variant="primary" disabled={saving === "sending"} onClick={() => void save()}>
              {saving === "sending" ? "Saving…" : "Save a new version"}
            </Button>
          )
        }
      >
        {lastSaved ? (
          <div className="flex flex-col gap-2 text-sm">
            <p>A session working on a branch can put it in data/tilesets with:</p>
            <code className="block select-all break-all border-2 border-border bg-panel p-2 text-xs">
              {`bun run sprite:pull --url ${origin} --id ${lastSaved.id}`}
            </code>
          </div>
        ) : (
          <label className="flex flex-col gap-1 text-sm">
            What changed (optional)
            <Textarea value={note} rows={3} onChange={(event) => setNote(event.target.value)} />
          </label>
        )}
      </Dialog>
    </AdminShell>
  );
}

function centre(element: HTMLElement | null): Point {
  return { x: (element?.clientWidth ?? 0) / 2, y: (element?.clientHeight ?? 0) / 2 };
}

function Divider() {
  return <span className="mx-0.5 h-6 w-0.5 shrink-0 bg-paper/20" aria-hidden="true" />;
}

function IconButton({
  label,
  active = false,
  disabled = false,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Button
      size="icon"
      variant={active ? "primary" : "secondary"}
      aria-label={label}
      title={label}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className="h-10 w-10 shrink-0"
    >
      {children}
    </Button>
  );
}

function SheetPicker({
  tilesets,
  current,
  edits,
  source,
  dirty,
  onPickFile,
  onPickSource,
  onGrow,
}: {
  tilesets: TilesetDef[];
  current: TilesetDef | null;
  edits: SpriteEditSummary[];
  source: Source | null;
  dirty: boolean;
  onPickFile: (file: TilesetDef) => void;
  onPickSource: (from: Source) => void;
  onGrow: (columns: number, rows: number) => void;
}) {
  const sorted = [...tilesets].sort((a, b) => a.file.localeCompare(b.file));
  return (
    <div className="flex flex-col gap-3 text-sm">
      {dirty ? (
        <p className="text-danger">Opening something else drops the changes you have not saved.</p>
      ) : null}
      <label className="flex flex-col gap-1">
        Sheet
        <select
          className="border-2 border-border bg-paper px-2 py-2 text-ink"
          value={current?.file ?? ""}
          onChange={(event) => {
            const chosen = tilesets.find((t) => t.file === event.target.value);
            if (chosen) onPickFile(chosen);
          }}
        >
          <option value="" disabled>
            Choose a sheet
          </option>
          {sorted.map((t) => (
            <option key={t.file} value={t.file}>
              {t.file}
            </option>
          ))}
        </select>
      </label>
      {current ? (
        <div className="flex flex-col gap-1">
          <span>Start from</span>
          <ul className="flex flex-col gap-1">
            <li>
              <Button
                className="w-full justify-start"
                active={source?.kind === "world"}
                onClick={() => onPickSource({ kind: "world" })}
              >
                The world&rsquo;s {current.file}
              </Button>
            </li>
            {edits.map((edit) => (
              <li key={edit.id}>
                <Button
                  className="w-full justify-start text-left"
                  active={source?.kind === "edit" && source.edit.id === edit.id}
                  onClick={() => onPickSource({ kind: "edit", edit })}
                >
                  #{edit.id} · {timeAgo(edit.at)}
                  {edit.note ? ` · ${edit.note}` : ""}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {current ? (
        <div className="flex flex-wrap items-center gap-2">
          <span>Make room for new frames:</span>
          <Button size="sm" onClick={() => onGrow(1, 0)}>
            Add a column of cells
          </Button>
          <Button size="sm" onClick={() => onGrow(0, 1)}>
            Add a row of cells
          </Button>
        </div>
      ) : null}
    </div>
  );
}
