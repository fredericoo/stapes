import { describe, expect, it } from "vitest";
import type { ContainerRef, SlotRef } from "../game/itemMoves";
import { containerSlotGrid, gridDropTarget, slotDropTarget } from "./ContainerPanel";
import { ITEM_SLOT_SIZE_PX } from "./ItemSlot";
import type { DropTarget, HeldItem } from "./useItemDrag";

const PHONE_ROW_PX = 152;
const DESKTOP_ROW_PX = 192;

const DENSE_MIN_SLOT_PX = 40;
const DENSE_THRESHOLD_PX = 4 * DENSE_MIN_SLOT_PX + 3 * 4;

describe("containerSlotGrid", () => {
  it("keeps four across where four fit", () => {
    expect(containerSlotGrid(DESKTOP_ROW_PX).columns).toBe(4);
  });

  it("halves the row rather than wrapping ragged on a phone", () => {
    expect(containerSlotGrid(PHONE_ROW_PX).columns).toBe(2);
  });

  it("switches exactly where four naturals stop fitting", () => {
    expect(containerSlotGrid(DENSE_THRESHOLD_PX).columns).toBe(4);
    expect(containerSlotGrid(DENSE_THRESHOLD_PX - 1).columns).toBe(2);
  });

  it("grows the squares into the room two columns leave", () => {
    const { slotPx } = containerSlotGrid(PHONE_ROW_PX);
    expect(slotPx).toBeGreaterThan(ITEM_SLOT_SIZE_PX);
  });

  it("never lets a row overflow what it was measured at", () => {
    for (const width of [0, 60, 100, PHONE_ROW_PX, 180, DESKTOP_ROW_PX, 400]) {
      const { columns, slotPx } = containerSlotGrid(width);
      const used = columns * slotPx + (columns - 1) * 4;
      if (width >= 2 * ITEM_SLOT_SIZE_PX + 4) expect(used).toBeLessThanOrEqual(width);
    }
  });

  it("stops growing well short of the panel", () => {
    expect(containerSlotGrid(400).slotPx).toBeLessThanOrEqual(72);
  });

  it("draws a usable square before anything has measured", () => {
    expect(containerSlotGrid(0).slotPx).toBeGreaterThanOrEqual(DENSE_MIN_SLOT_PX);
  });
});

describe("where a drop on a container panel lands", () => {
  const CHEST: ContainerRef = { kind: "ground", ref: { x: 3, y: 4, z: 0, stackIndex: 1 } };
  const OTHER_CHEST: ContainerRef = { kind: "ground", ref: { x: 5, y: 4, z: 0, stackIndex: 1 } };
  const ARROWS = { id: "itm_a", tileId: "arrow", count: 5 };
  const heldFrom = (from: SlotRef): HeldItem => ({ instance: ARROWS, from });
  const resolve = (target: DropTarget, held: HeldItem) =>
    typeof target === "function" ? target(held, () => true) : target;

  it("takes an item from another container anywhere on the grid", () => {
    const fromBag = heldFrom({ kind: "contents", index: 2 });
    const fromChest = heldFrom({ kind: "ground", ref: OTHER_CHEST.ref, index: 0 });
    const fromHand = heldFrom({ kind: "weapon" });
    for (const held of [fromBag, fromChest, fromHand]) {
      expect(resolve(gridDropTarget(CHEST), held)).toEqual({
        kind: "ground",
        ref: CHEST.ref,
        index: 0,
      });
      expect(resolve(slotDropTarget(CHEST, 3), held)).toBeNull();
    }
  });

  it("leaves a drag within the container to the square it lands on", () => {
    const held = heldFrom({ kind: "ground", ref: CHEST.ref, index: 0 });
    expect(resolve(gridDropTarget(CHEST), held)).toBeNull();
    expect(resolve(slotDropTarget(CHEST, 3), held)).toEqual({
      kind: "ground",
      ref: CHEST.ref,
      index: 3,
    });
  });
});
