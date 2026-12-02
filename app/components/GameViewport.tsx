import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { ObjectRef } from "../game/affordances";
import type { Equipment } from "../game/equipment";
import type { Conversation, TalkAction } from "../game/dialogRuntime";
import { emptyEquipment } from "../game/equipment";
import type { InteractionOption } from "../game/interactionOptions";
import {
  type ContainerView,
  containerViewOf,
  type OpenedContainer,
  type SlotRef,
} from "../game/itemMoves";
import { engravedName } from "../lib/engraving";
import type { CastSlot, SpellButton } from "../game/casting";
import type { CraftingWindow } from "../game/craft";
import { itemUseFor } from "../game/itemUse";
import type { ItemInstance } from "../lib/itemInstance";
import type { MasteryXp } from "../lib/mastery";
import { NO_VITALS, type Vitals } from "../game/GameSession";
import type { Direction, TileDef, TilesetDef } from "../lib/types";
import { useCoarsePointer, useMediaQuery } from "../lib/useMediaQuery";
import { TalkAnchorChannel } from "../render/talkBubble";
import { tilesByIdFromList } from "../lib/validation";
import { AppMenuButton } from "./AppShell";
import { ChatBar, ChatButton } from "./ChatBar";
import { ContainerPanel, type PileActions } from "./ContainerPanel";
import { DirectionPad, PAD_SIZE_PX } from "./DirectionPad";
import { EquipmentPanel } from "./EquipmentPanel";
import { HealthGauge } from "./HealthGauge";
import { DragLayer } from "./DragLayer";
import { AnchoredConversation } from "./ConversationBubble";
import { CraftPanel } from "./CraftPanel";
import { InteractionList } from "./InteractionList";
import type { ActionButtonSize } from "./actionButton";
import { DEFAULT_PAD_SIDE, type PadSide } from "./padSide";
import { RuneBelt } from "./RuneBelt";
import { BagButton, EquipmentToggle, StatsToggle } from "./PanelToggle";
import { PvpToggle } from "./PvpToggle";
import { RatingUpBanner } from "./RatingUpBanner";
import { StatsPanel } from "./StatsPanel";
import type { ActiveStatus, StatusDef } from "../lib/status";
import { StatusStrip } from "./StatusStrip";
import { useItemDrag, type HeldItem } from "./useItemDrag";
import { useNoZoom } from "./useNoZoom";
import { HudWindow } from "./HudWindow";
import { WindowStack } from "./WindowStack";
import { bagGained, newlyEquipped, statsMood, useNotice } from "./panelNotice";

const NO_STATUSES: ActiveStatus[] = [];

function containerTitle(
  container: Pick<ContainerView, "tileId" | "engraved">,
  tilesById: Record<string, TileDef>,
): string {
  const name = tilesById[container.tileId]?.name;
  return name ? engravedName(name, container.engraved) : "Container";
}

const NO_STATUS_DEFS: Record<string, StatusDef> = {};

const NO_SPELLS: SpellButton[] = [];

const INTERACTION_PANEL_WIDTH_PX = 240;

const INTERACTION_LIST_MIN_WIDTH_PX = 168;

const TOUCH_TOOLBAR_CELL_PX = 44;

/**
 * A touch screen at least this much wider than tall has more room beside a
 * full-height board than under it. 4:3 rather than any landscape, so a
 * portrait tablet whose viewport shrinks for the on-screen keyboard does not
 * flip layouts, and remount the chat field, while the player is typing.
 */
const WIDE_TOUCH = "(pointer: coarse) and (min-aspect-ratio: 4/3)";

export function GameViewport({
  canvasRef,
  labelRef,
  onDirectionPress,
  onDirectionRelease,
  onSay,
  onPvp,
  onTypingChange,
  readouts,
  interactions = [],
  onInteract,
  conversation = null,
  talkAnchor,
  onTalk,
  crafting = null,
  onCraft,
  onCloseCrafting,
  onHoverInteraction,
  equipment = emptyEquipment(),
  masteryXp = {},
  vitals = NO_VITALS,
  statuses = NO_STATUSES,
  statusDefs = NO_STATUS_DEFS,
  openedContainer = null,
  onOpenContainer,
  canMoveItem = () => false,
  onMoveItem,
  piles,
  onConsumeItem,
  onDragOverWorld,
  onDropOnWorld,
  spells = NO_SPELLS,
  beltOpen = false,
  onCast,
  onStopCast,
  tiles = [],
  tilesets = [],
  padSide = DEFAULT_PAD_SIDE,
}: {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  labelRef?: React.RefObject<HTMLDivElement | null>;
  onDirectionPress: (direction: Direction) => void;
  onDirectionRelease: (direction: Direction) => void;
  onSay?: (text: string) => void;
  onPvp?: (on: boolean) => void;
  onTypingChange?: (typing: boolean) => void;
  readouts?: React.ReactNode;
  interactions?: InteractionOption[];
  onInteract?: (option: InteractionOption) => void;
  conversation?: Conversation | null;
  talkAnchor?: TalkAnchorChannel;
  onTalk?: (action: TalkAction) => void;
  crafting?: CraftingWindow | null;
  onCraft?: (ref: ObjectRef, recipeIndex: number) => void;
  onCloseCrafting?: () => void;
  onHoverInteraction?: (optionId: string | null) => void;
  equipment?: Equipment;
  masteryXp?: MasteryXp;
  vitals?: Vitals;
  statuses?: ActiveStatus[];
  statusDefs?: Record<string, StatusDef>;
  openedContainer?: OpenedContainer | null;
  onOpenContainer?: (ref: ObjectRef | null) => void;
  canMoveItem?: (from: SlotRef, to: SlotRef, count?: number) => boolean;
  onMoveItem?: (from: SlotRef, to: SlotRef, count?: number) => void;
  piles?: PileActions;
  onConsumeItem?: (slot: SlotRef) => void;
  onDragOverWorld?: (drag: { from: SlotRef; tileId: string; x: number; y: number } | null) => void;
  onDropOnWorld?: (from: SlotRef, point: { x: number; y: number }, count?: number) => void;
  spells?: SpellButton[];
  beltOpen?: boolean;
  onCast?: (slot: CastSlot) => void;
  onStopCast?: () => void;
  tiles?: TileDef[];
  tilesets?: TilesetDef[];
  padSide?: PadSide;
}) {
  const coarse = useCoarsePointer();
  const wideTouch = useMediaQuery(WIDE_TOUCH);
  useNoZoom(coarse);
  const tilesById = useMemo(() => tilesByIdFromList(tiles), [tiles]);

  const move = useCallback(
    (from: SlotRef, to: SlotRef, count?: number) => onMoveItem?.(from, to, count),
    [onMoveItem],
  );
  const cast = useCallback((slot: CastSlot) => onCast?.(slot), [onCast]);
  const stopCast = useCallback(() => onStopCast?.(), [onStopCast]);
  const world = useMemo(
    () => ({
      over: (
        over: {
          held: { instance: ItemInstance; from: SlotRef };
          point: { x: number; y: number };
        } | null,
      ) =>
        onDragOverWorld?.(
          over
            ? {
                from: over.held.from,
                tileId: over.held.instance.tileId,
                x: over.point.x,
                y: over.point.y,
              }
            : null,
        ),
      drop: (held: HeldItem, point: { x: number; y: number }) =>
        onDropOnWorld?.(held.from, point, held.count),
    }),
    [onDragOverWorld, onDropOnWorld],
  );
  /**
   * Null rather than a boolean seeded from the device, because the device is
   * not known on the server: `useCoarsePointer` answers false until hydration,
   * so a phone seeded at construction would come up with both panels open and
   * stay that way. Left null, the default follows the pointer until the player
   * expresses a preference.
   */
  const [equipmentOpen, setEquipmentOpen] = useState<boolean | null>(null);
  const [bagOpen, setBagOpen] = useState<boolean | null>(null);
  const [statsOpen, setStatsOpen] = useState(false);
  const [openHand, setOpenHand] = useState<"weapon" | "offhand" | null>(null);
  const showEquipment = equipmentOpen ?? !coarse;
  const showBag = bagOpen ?? !coarse;
  const showStats = statsOpen;
  const heldContainer = openHand ? (equipment[openHand] ?? null) : null;

  const panelsHidden = coarse && crafting != null;
  const shutWhatHidesPanels = () => {
    if (crafting) onCloseCrafting?.();
  };
  const unanchored = useMemo(() => new TalkAnchorChannel(), []);
  const [boardNode] = useState(createBoardNode);

  const openEquipment = (pressed: boolean) => {
    const open = pressed || panelsHidden;
    setEquipmentOpen(open);
    if (open && coarse) {
      setBagOpen(false);
      setStatsOpen(false);
      shutWhatHidesPanels();
    }
  };
  const openBag = (pressed: boolean) => {
    const open = pressed || panelsHidden;
    setBagOpen(open);
    if (open && coarse) {
      setEquipmentOpen(false);
      setStatsOpen(false);
      shutWhatHidesPanels();
    }
  };
  const openStats = (pressed: boolean) => {
    const open = pressed || panelsHidden;
    setStatsOpen(open);
    if (open && coarse) {
      setEquipmentOpen(false);
      setBagOpen(false);
      shutWhatHidesPanels();
    }
  };

  const runItemUse = (slot: SlotRef, instance: ItemInstance) => {
    const use = itemUseFor(instance, slot, tilesById, equipment);
    if (!use) return;
    if (use.type === "open") {
      if (slot.kind === "bag") openBag(!showBag);
      else if (slot.kind === "weapon" || slot.kind === "offhand") {
        setOpenHand(openHand === slot.kind ? null : slot.kind);
      }
    } else if (use.type === "consume") onConsumeItem?.(slot);
    else move(slot, use.to);
  };

  const drag = useItemDrag({
    canMove: canMoveItem,
    onMove: move,
    onUse: runItemUse,
    world,
  });

  useEffect(() => {
    if (openHand && !equipment[openHand]) setOpenHand(null);
  }, [openHand, equipment]);

  /**
   * On a phone only one panel shows at a time, and a depot is no use without
   * the bag to drag into, so opening one opens the bag beside it. The bag is
   * shut again with the depot only if it was the depot that opened it.
   */
  const depotOpen = openedContainer?.location.kind === "depot";
  const bagOpenedForDepot = useRef(false);
  useEffect(() => {
    if (!coarse) return;
    if (depotOpen && !showBag) {
      bagOpenedForDepot.current = true;
      setBagOpen(true);
      setEquipmentOpen(false);
      setStatsOpen(false);
    } else if (!depotOpen && bagOpenedForDepot.current) {
      bagOpenedForDepot.current = false;
      setBagOpen(false);
    }
  }, [coarse, depotOpen]);

  const live = vitals !== NO_VITALS;
  const bagNotice = useNotice(equipment.bag, live, (prev, next) =>
    !showBag && bagGained(prev, next) ? "neutral" : null,
  );
  const equipmentNotice = useNotice(equipment, live, (prev, next) =>
    !showEquipment && newlyEquipped(prev, next) ? "neutral" : null,
  );
  const statsReading = useMemo(() => ({ statuses, masteryXp }), [statuses, masteryXp]);
  const statsNotice = useNotice(statsReading, live, (prev, next) =>
    showStats ? null : statsMood(prev, next),
  );

  const panelCoversList =
    coarse &&
    (showEquipment || showBag || showStats || heldContainer != null || openedContainer != null);
  const press = useCallback(onDirectionPress, [onDirectionPress]);
  const release = useCallback(onDirectionRelease, [onDirectionRelease]);
  const noteTyping = useCallback((typing: boolean) => onTypingChange?.(typing), [onTypingChange]);

  const craftPanel = crafting ? (
    <CraftPanel
      crafting={crafting}
      tiles={tiles}
      tilesets={tilesets}
      onCraft={(recipeIndex) => onCraft?.(crafting.ref, recipeIndex)}
      onClose={() => onCloseCrafting?.()}
      hotkeys
      className="min-h-0 w-full flex-1"
    />
  ) : null;
  const replacesList = craftPanel;

  const list = (
    <InteractionList
      options={interactions}
      tiles={tiles}
      tilesets={tilesets}
      onAct={(option) => {
        if (option.action === "open" && !option.far) {
          onOpenContainer?.(option.active ? null : option.ref);
          return;
        }
        onInteract?.(option);
      }}
      onHover={coarse ? undefined : onHoverInteraction}
      hotkeys={conversation == null}
      className={coarse ? "min-h-0 w-full flex-1" : "min-h-0 w-full flex-1 p-1"}
    />
  );

  const panelButtons = (size: ActionButtonSize, divided = true) => (
    <>
      {onPvp ? (
        <>
          <PvpToggle
            on={vitals.pvp.on}
            changeable={vitals.pvp.changeable}
            onChange={onPvp}
            size={size}
          />
          {divided ? <span className="h-8 w-px shrink-0 bg-paper/20" aria-hidden="true" /> : null}
        </>
      ) : null}
      <StatsToggle open={showStats} onChange={openStats} notice={statsNotice} size={size} />
      <EquipmentToggle
        open={showEquipment}
        onChange={openEquipment}
        notice={equipmentNotice}
        equipment={equipment}
        tilesById={tilesById}
        drag={drag}
        size={size}
      />
      <BagButton
        bag={equipment.bag}
        open={showBag}
        onChange={openBag}
        notice={bagNotice}
        tilesById={tilesById}
        drag={drag}
        size={size}
      />
      <AppMenuButton size={size} />
    </>
  );

  const statsWindow = showStats ? (
    <StatsPanel
      vitals={vitals}
      masteryXp={masteryXp}
      statuses={statuses}
      tilesets={tilesets}
      scrolls={!coarse}
      onClose={() => openStats(false)}
    />
  ) : null;
  const equipmentWindow = showEquipment ? (
    <EquipmentPanel
      equipment={equipment}
      masteryXp={masteryXp}
      statusDefs={statusDefs}
      statuses={statuses}
      bagOpen={showBag}
      handOpen={heldContainer ? openHand : null}
      tiles={tiles}
      tilesets={tilesets}
      drag={drag}
      onClose={() => openEquipment(false)}
    />
  ) : null;
  const bagWindow =
    showBag && equipment.bag ? (
      <ContainerPanel
        container={containerViewOf(equipment.bag, tilesById)}
        location={{ kind: "bag" }}
        equipment={equipment}
        tiles={tiles}
        tilesets={tilesets}
        title="Bag"
        onClose={() => openBag(false)}
        drag={drag}
        masteryXp={masteryXp}
        statusDefs={statusDefs}
        statuses={statuses}
        piles={piles}
      />
    ) : null;
  const handWindow =
    heldContainer && openHand ? (
      <ContainerPanel
        container={containerViewOf(heldContainer, tilesById)}
        location={{ kind: "hand", hand: openHand }}
        equipment={equipment}
        tiles={tiles}
        tilesets={tilesets}
        title={containerTitle(heldContainer, tilesById)}
        onClose={() => setOpenHand(null)}
        drag={drag}
        masteryXp={masteryXp}
        statusDefs={statusDefs}
        statuses={statuses}
        piles={piles}
      />
    ) : null;
  const containerWindow = openedContainer ? (
    <ContainerPanel
      container={openedContainer}
      location={openedContainer.location}
      equipment={equipment}
      tiles={tiles}
      tilesets={tilesets}
      title={containerTitle(openedContainer, tilesById)}
      onClose={() => onOpenContainer?.(null)}
      drag={drag}
      masteryXp={masteryXp}
      statusDefs={statusDefs}
      statuses={statuses}
      piles={piles}
    />
  ) : null;

  const runeBelt = (layout: "sidebar" | "touch") => (
    <RuneBelt
      equipment={equipment}
      spells={spells}
      open={beltOpen}
      drag={drag}
      onCast={cast}
      onStopCast={stopCast}
      tilesById={tilesById}
      tilesets={tilesets}
      masteryXp={masteryXp}
      statusDefs={statusDefs}
      layout={layout}
    />
  );

  const board = createPortal(
    <>
      <canvas
        ref={canvasRef}
        className="block h-full w-full touch-none"
        style={{ imageRendering: "pixelated" }}
      />
      <div ref={labelRef} className="world-label-layer" />
      {conversation ? (
        <AnchoredConversation
          key={conversation.npcId}
          channel={talkAnchor ?? unanchored}
          conversation={conversation}
          tiles={tiles}
          tilesets={tilesets}
          equipment={equipment}
          masteryXp={masteryXp}
          statusDefs={statusDefs}
          onTalk={(action) => onTalk?.(action)}
          hotkeys
        />
      ) : null}
      <RatingUpBanner rating={vitals.rating} live={live} />
    </>,
    boardNode,
  );

  const stage = <StageSlot node={boardNode} />;

  const toolbarDivider = <span className="h-8 w-px shrink-0 bg-paper/20" aria-hidden="true" />;
  const touchToolbar = (
    <>
      {onSay ? (
        <>
          <ChatButton onSay={onSay} onTypingChange={noteTyping} />
          {wideTouch ? null : toolbarDivider}
        </>
      ) : null}
      {panelButtons("touch", !wideTouch)}
    </>
  );

  const listColumn =
    replacesList ??
    (panelCoversList ? (
      <div className="flex w-full min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain">
        {statsWindow}
        {equipmentWindow}
        {bagWindow}
        {handWindow}
        {containerWindow}
      </div>
    ) : (
      list
    ));

  const padColumn = (
    <div
      className={[
        "flex min-w-0 shrink-0 flex-col items-center pb-3",
        wideTouch ? "h-full pt-3" : "",
      ].join(" ")}
      style={{ flexBasis: PAD_SIZE_PX, width: wideTouch ? PAD_SIZE_PX : undefined }}
    >
      <StatusStrip statuses={statuses} interactive={false} tilesets={tilesets} />
      <div className="flex w-full min-h-0 flex-1 flex-col">
        {/**
         * `mt-auto` rather than `justify-end` on the column: when the spells and
         * the pad do not fit, an auto margin collapses to nothing and the column
         * overflows downward, where `justify-end` would push the spells up over
         * the effects strip.
         */}
        <div className="mt-auto flex w-full flex-col gap-2">
          {runeBelt("touch")}
          <div className="flex w-full justify-center">
            <DirectionPad onPress={press} onRelease={release} />
          </div>
        </div>
      </div>
      {readouts ? (
        <div
          className={[
            "flex w-full shrink-0 items-center gap-2 pt-1",
            padSide === "left" ? "justify-start" : "justify-end",
          ].join(" ")}
        >
          {readouts}
        </div>
      ) : null}
    </div>
  );

  if (wideTouch) {
    return (
      <>
        {board}
        <div
          className={[
            "hud-surface clears-toolbar flex h-full w-full gap-3 px-3 select-none",
            padSide === "left" ? "flex-row-reverse" : "flex-row",
          ].join(" ")}
          style={{ WebkitTouchCallout: "none", WebkitTapHighlightColor: "transparent" }}
        >
          <DragLayer drag={drag} tilesById={tilesById} tilesets={tilesets} />
          <div
            className="flex h-full min-w-0 flex-1 flex-col gap-2 py-3"
            style={{ minWidth: INTERACTION_LIST_MIN_WIDTH_PX }}
          >
            <HealthGauge vitals={vitals} />
            <div
              className="grid shrink-0 justify-items-center gap-2"
              style={{
                gridTemplateColumns: `repeat(auto-fill, minmax(${TOUCH_TOOLBAR_CELL_PX}px, 1fr))`,
              }}
            >
              {touchToolbar}
            </div>
            <div className="flex min-h-0 flex-1 flex-col items-start gap-2">{listColumn}</div>
          </div>
          {stage}
          {padColumn}
        </div>
      </>
    );
  }

  return (
    <>
      {board}
      <div className="hud-surface flex h-full w-full">
        <DragLayer drag={drag} tilesById={tilesById} tilesets={tilesets} />
        <div
          className="flex h-full min-w-0 flex-1 touch-pan-y flex-col items-center select-none"
          style={{
            WebkitTouchCallout: "none",
            WebkitTapHighlightColor: "transparent",
          }}
        >
          {coarse ? (
            <div className="flex w-full min-h-0 shrink aspect-square items-center justify-center">
              {stage}
            </div>
          ) : (
            <div className="flex w-full min-h-0 flex-1 items-stretch justify-center">{stage}</div>
          )}

          {coarse ? <HealthGauge vitals={vitals} /> : null}

          {coarse ? (
            <div className="flex w-full shrink-0 items-center gap-2 px-3 py-2">{touchToolbar}</div>
          ) : onSay ? (
            <ChatBar onSay={onSay} onTypingChange={noteTyping} />
          ) : null}

          {coarse ? (
            <div
              className={[
                "clears-toolbar flex w-full min-h-0 flex-1 items-stretch gap-3 px-3",
                padSide === "left" ? "flex-row-reverse" : "flex-row",
              ].join(" ")}
            >
              <div
                className="flex min-h-0 flex-1 flex-col items-start gap-2"
                style={{ minWidth: INTERACTION_LIST_MIN_WIDTH_PX }}
              >
                {listColumn}
              </div>
              {padColumn}
            </div>
          ) : null}
        </div>

        {coarse ? null : (
          <aside
            className="hud-surface flex h-full shrink-0 flex-col gap-1 border-l-2 border-frame-lo p-1"
            style={{ width: INTERACTION_PANEL_WIDTH_PX }}
          >
            <div className="hud-window bevel-raised flex shrink-0 flex-col gap-1 p-1">
              <HealthGauge vitals={vitals} />
              {readouts ? (
                <div className="flex min-w-0 flex-wrap items-center gap-2">{readouts}</div>
              ) : null}
              <StatusStrip statuses={statuses} interactive tilesets={tilesets} />
              <div className="flex items-center gap-1">{panelButtons("compact")}</div>
            </div>
            {runeBelt("sidebar")}
            <WindowStack
              className="scrolls-in-chrome flex-1 overflow-y-auto overscroll-contain"
              windows={{
                stats: statsWindow,
                equipment: equipmentWindow,
                bag: bagWindow,
                hand: handWindow,
                container: containerWindow,
                nearby: replacesList ?? (
                  <HudWindow label="Nearby" title="Nearby" grows flush>
                    {list}
                  </HudWindow>
                ),
              }}
            />
          </aside>
        )}
      </div>
    </>
  );
}

/**
 * The board's canvas lives in one element for the whole life of the viewport,
 * portalled into from a fixed place in the tree, because the renderer holds the
 * canvas it was built with. Each layout puts this slot somewhere else, and a
 * canvas rendered inline would be a new, blank one after every rotation.
 */
function createBoardNode(): HTMLDivElement {
  const node = document.createElement("div");
  node.className = "relative";
  node.style.width = "100cqmin";
  node.style.height = "100cqmin";
  return node;
}

function StageSlot({ node }: { node: HTMLDivElement }) {
  const slotRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const slot = slotRef.current;
    if (!slot) return;
    slot.appendChild(node);
    return () => {
      if (node.parentNode === slot) slot.removeChild(node);
    };
  }, [node]);
  return (
    <div
      ref={slotRef}
      className="flex h-full aspect-square min-w-0 shrink items-center justify-center overflow-hidden"
      style={{ containerType: "size" }}
    />
  );
}
