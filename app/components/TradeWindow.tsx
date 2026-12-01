import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { REFUSAL_NOTES, type TalkAction } from "../game/dialogRuntime";
import { carriedInstances, type Equipment } from "../game/equipment";
import { bindNumberKeys, numberKeyLabel } from "../game/heldDirections";
import { itemCard } from "../game/itemCard";
import { carriedCash, settleDeal } from "../game/trade";
import {
  askFor,
  askedPrice,
  EMPTY_DEAL,
  fitDeal,
  levelling,
  offerItem,
  offeredPrice,
  setAsked,
  setOffered,
} from "../game/tradeDraft";
import { mintItemId, type ItemInstance } from "../lib/itemInstance";
import { stockCount, type Deal, type MerchantDef, type MerchantState } from "../lib/merchant";
import { countOf } from "../lib/piles";
import { itemCategory } from "../lib/price";
import type { TileDef, TilesetDef } from "../lib/types";
import { useDwell } from "../lib/useDwell";
import { useCoarsePointer } from "../lib/useMediaQuery";
import { NumberInput, Tooltip } from "../ui";
import { ItemCard } from "./ItemCard";
import { IconMinus, IconPlus, IconTrash } from "./pixelIcons";
import { ItemCatalogueContext, ItemMention } from "./ItemMention";
import { TilePreview } from "./TilePreview";
import { useKeyboardLikely } from "./useKeyboardLikely";
import { useTap } from "./useTap";

const GOODS_ICON_PX = 28;

const STEP_ICON_PX = 12;

/**
 * The trade window inside the conversation bubble: one box for the merchant,
 * then one for the player, each holding the goods its side is picked from, so
 * nothing outside the bubble changes while trading. The merchant comes first
 * because most visits are to buy.
 */
export function TradeWindow({
  merchant,
  state,
  speaker,
  equipment,
  tilesById,
  tilesets,
  onTalk,
  hotkeys,
}: {
  merchant: MerchantDef;
  state: MerchantState;
  speaker: string;
  equipment: Equipment;
  tilesById: Record<string, TileDef>;
  tilesets: TilesetDef[];
  onTalk: (action: TalkAction) => void;
  hotkeys: boolean;
}) {
  const [draft, setDeal] = useState<Deal>(EMPTY_DEAL);
  const purse = carriedCash(tilesById, equipment);
  const deal = fitDeal(draft, equipment, state, purse);

  const outcome = useMemo(
    () => settleDeal(tilesById, merchant, state, equipment, deal, mintItemId),
    [tilesById, merchant, state, equipment, deal],
  );
  const level = levelling(tilesById, merchant, state, equipment, deal);
  const refusal =
    !outcome.ok && outcome.refusal !== "empty" ? REFUSAL_NOTES[outcome.refusal] : null;

  const trade = () => {
    onTalk({ kind: "deal", deal });
    setDeal(EMPTY_DEAL);
  };
  const pressRef = useRef({ outcome, trade, onTalk });
  pressRef.current = { outcome, trade, onTalk };
  useEffect(() => {
    if (!hotkeys) return;
    return bindNumberKeys((index) => {
      const now = pressRef.current;
      if (index === 0 && now.outcome.ok) now.trade();
      if (index === 1) now.onTalk({ kind: "cancel" });
    });
  }, [hotkeys]);

  const carried = carriedInstances(equipment).filter((instance) => tradable(instance, tilesById));
  const byId = new Map(carried.map((instance) => [instance.id, instance]));
  const offeredOf = (itemId: string) =>
    deal.mine.items.find((line) => line.itemId === itemId)?.count ?? 0;
  const askedOf = (tileId: string) =>
    deal.theirs.items.find((line) => line.tileId === tileId)?.count ?? 0;
  const stockTiles = [...new Set(state.stock.map((entry) => entry.tileId))];

  const yourGoods = carried.filter(
    (instance) => offeredPrice(merchant, tilesById[instance.tileId]) !== null,
  );

  return (
    <div className="talk-trade talk-deal">
      <section aria-label={speaker} className="talk-deal__party">
        <h3 className="talk-deal__party-name">{speaker}</h3>
        {deal.theirs.items.map((line) => (
          <DealLine
            key={line.tileId}
            tileId={line.tileId}
            count={line.count}
            most={stockCount(state.stock, line.tileId)}
            each={askedPrice(tilesById[line.tileId])}
            onCount={(count) => setDeal(setAsked(deal, line.tileId, count, state.stock))}
          />
        ))}
        <CashLine
          label="Cash"
          value={deal.theirs.cash}
          most={state.cash}
          fill={level.theirs > deal.theirs.cash ? level.theirs : null}
          fillLabel="Ask"
          onChange={(cash) => setDeal({ ...deal, theirs: { ...deal.theirs, cash } })}
        />
        <TotalLine value={outcome.appraisal.theirs} />
        <span className="talk-deal__label">Available goods</span>
        {stockTiles.length === 0 ? (
          <p className="talk-bubble__note">Sold out.</p>
        ) : (
          <div className="talk-goods">
            {stockTiles.map((tileId) => (
              <GoodsItem
                key={tileId}
                def={tilesById[tileId]}
                tileId={tileId}
                left={stockCount(state.stock, tileId) - askedOf(tileId)}
                price={askedPrice(tilesById[tileId])}
                tilesets={tilesets}
                onPick={() => setDeal(askFor(deal, tileId, 1, state.stock))}
              />
            ))}
          </div>
        )}
      </section>

      <section aria-label="You" className="talk-deal__party">
        <h3 className="talk-deal__party-name">You</h3>
        <span className="talk-deal__label">Available goods</span>
        {yourGoods.length === 0 ? (
          <p className="talk-bubble__note">You carry nothing {speaker} buys.</p>
        ) : (
          <div className="talk-goods">
            {yourGoods.map((instance) => (
              <GoodsItem
                key={instance.id}
                def={tilesById[instance.tileId]}
                tileId={instance.tileId}
                left={countOf(instance) - offeredOf(instance.id)}
                price={offeredPrice(merchant, tilesById[instance.tileId])}
                tilesets={tilesets}
                onPick={() => setDeal(offerItem(deal, instance, 1))}
              />
            ))}
          </div>
        )}
        {deal.mine.items.map((line) => {
          const held = byId.get(line.itemId);
          if (!held) return null;
          return (
            <DealLine
              key={line.itemId}
              tileId={held.tileId}
              count={line.count}
              most={countOf(held)}
              each={offeredPrice(merchant, tilesById[held.tileId]) ?? 0}
              onCount={(count) => setDeal(setOffered(deal, line.itemId, count))}
            />
          );
        })}
        <CashLine
          label="Cash"
          value={deal.mine.cash}
          most={purse}
          fill={level.mine > deal.mine.cash ? level.mine : null}
          fillLabel="Pay"
          onChange={(cash) => setDeal({ ...deal, mine: { ...deal.mine, cash } })}
        />
        <TotalLine value={outcome.appraisal.mine} />
      </section>

      {refusal ? (
        <p className="talk-bubble__note" aria-live="polite">
          {refusal}
        </p>
      ) : null}
      <div className="talk-deal__buttons">
        <DealButton
          hint={hotkeys ? numberKeyLabel(0) : null}
          disabled={!outcome.ok}
          primary
          onPress={trade}
        >
          Trade
        </DealButton>
        <DealButton
          hint={hotkeys ? numberKeyLabel(1) : null}
          onPress={() => onTalk({ kind: "cancel" })}
        >
          Close
        </DealButton>
      </div>
    </div>
  );
}

/** What the merchant makes of everything on one side. */
function TotalLine({ value }: { value: number }) {
  return (
    <p className="talk-deal__line talk-deal__total">
      <span className="talk-deal__item">
        Total
        <span className="talk-price">{value}</span>
      </span>
    </p>
  );
}

/** Money goes on a side as cash, and a container with something in it cannot be sold. */
function tradable(instance: ItemInstance, tilesById: Record<string, TileDef>): boolean {
  const def = tilesById[instance.tileId];
  if (!def || itemCategory(def) === null) return false;
  return (instance.contents?.length ?? 0) === 0;
}

function DealButton({
  hint,
  primary = false,
  disabled = false,
  onPress,
  children,
}: {
  hint: string | null;
  primary?: boolean;
  disabled?: boolean;
  onPress: () => void;
  children: React.ReactNode;
}) {
  const press = useTap(() => {
    if (!disabled) onPress();
  });
  const keyboard = useKeyboardLikely();
  return (
    <button
      type="button"
      {...press}
      aria-disabled={disabled}
      data-primary={primary || undefined}
      className="talk-deal__button"
    >
      {hint && keyboard ? (
        <span aria-hidden="true" className="talk-option__key">
          {hint}
        </span>
      ) : null}
      {children}
    </button>
  );
}

function DealLine({
  tileId,
  count,
  most,
  each,
  onCount,
}: {
  tileId: string;
  count: number;
  most: number;
  each: number;
  onCount: (count: number) => void;
}) {
  const less = useTap(() => onCount(count - 1));
  const more = useTap(() => {
    if (count < most) onCount(count + 1);
  });
  const remove = useTap(() => onCount(0));
  return (
    <div className="talk-deal__line">
      <span className="talk-deal__item">
        <ItemMention tileId={tileId} count={count} />
        <span className="talk-price">{each * count}</span>
      </span>
      {most > 1 ? (
        <>
          <button
            type="button"
            {...less}
            aria-label="Fewer"
            className="talk-step talk-step--square"
          >
            <IconMinus size={STEP_ICON_PX} aria-hidden="true" />
          </button>
          <button
            type="button"
            {...more}
            aria-label="More"
            aria-disabled={count >= most}
            className="talk-step talk-step--square"
          >
            <IconPlus size={STEP_ICON_PX} aria-hidden="true" />
          </button>
        </>
      ) : null}
      <button
        type="button"
        {...remove}
        aria-label="Take off"
        className="talk-step talk-step--square"
      >
        <IconTrash size={STEP_ICON_PX} aria-hidden="true" />
      </button>
    </div>
  );
}

function CashLine({
  label,
  value,
  most,
  fill,
  fillLabel,
  onChange,
}: {
  label: string;
  value: number;
  most: number;
  fill: number | null;
  fillLabel: string;
  onChange: (cash: number) => void;
}) {
  const level = useTap(() => {
    if (fill !== null) onChange(fill);
  });
  /**
   * A field keeps showing what was typed while it has focus, so an amount
   * over what is available is cut to it by mounting the field afresh.
   */
  const [cuts, setCuts] = useState(0);
  return (
    <label className="talk-deal__line">
      <span className="talk-deal__item">{label}</span>
      <NumberInput
        key={cuts}
        min={0}
        step={1}
        value={value}
        onChange={(cash) => {
          if (cash > most) setCuts((n) => n + 1);
          onChange(Math.min(cash, most));
        }}
        className="talk-deal__cash"
        aria-label={`${label}, up to ${most}`}
      />
      {fill !== null ? (
        <button type="button" {...level} className="talk-step">
          {fillLabel} {fill}
        </button>
      ) : null}
    </label>
  );
}

function GoodsItem({
  def,
  tileId,
  left,
  price,
  tilesets,
  onPick,
}: {
  def: TileDef | undefined;
  tileId: string;
  left: number;
  /** Null for something the merchant does not buy. */
  price: number | null;
  tilesets: TilesetDef[];
  onPick: () => void;
}) {
  const { masteryXp, statusDefs } = useContext(ItemCatalogueContext);
  const coarse = useCoarsePointer();
  const { dwelling, handlers } = useDwell(coarse);
  const [pointedAt, setPointedAt] = useState(false);
  const card = useMemo(
    () => (def ? itemCard(def, null, masteryXp, statusDefs) : null),
    [def, masteryXp, statusDefs],
  );
  const pick = useTap(() => {
    if (!dwelling && left > 0 && price !== null) onPick();
  });
  const name = def?.name ?? tileId;
  return (
    <Tooltip
      content={card && def ? <ItemCard card={card} tile={def} tilesets={tilesets} /> : null}
      side="top"
      open={card != null && (dwelling || pointedAt)}
      className="pointer-events-none"
    >
      <button
        type="button"
        {...pick}
        onPointerDown={(event) => {
          pick.onPointerDown(event);
          handlers.onPointerDown();
        }}
        onPointerUp={(event) => {
          pick.onPointerUp(event);
          handlers.onPointerUp();
        }}
        onPointerCancel={(event) => {
          pick.onPointerCancel(event);
          handlers.onPointerCancel();
        }}
        onPointerEnter={(event) => setPointedAt(event.pointerType === "mouse")}
        onPointerLeave={() => {
          setPointedAt(false);
          handlers.onPointerLeave();
        }}
        onFocus={(event) => setPointedAt(event.currentTarget.matches(":focus-visible"))}
        onBlur={() => setPointedAt(false)}
        aria-disabled={left <= 0 || price === null}
        aria-label={
          price === null ? `${name}, not bought here` : `${name}, ${left} left, ${price} each`
        }
        className="talk-goods__item"
      >
        <span className="talk-goods__square">
          {def ? (
            <TilePreview
              tile={def}
              tilesets={tilesets}
              size={GOODS_ICON_PX}
              direction="s"
              still
              chrome={false}
              background={null}
            />
          ) : null}
          <span aria-hidden="true" className="talk-goods__count">
            {left}
          </span>
        </span>
        <span aria-hidden="true" className="talk-price">
          {price ?? "-"}
        </span>
      </button>
    </Tooltip>
  );
}
