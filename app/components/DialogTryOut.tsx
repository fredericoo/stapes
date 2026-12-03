import { useMemo, useRef, useState } from "react";
import {
  openConversation,
  respond,
  waitingOn,
  type Conversation,
  type DialogEffectDef,
  type PartnerView,
  type TalkAction,
} from "../game/dialogRuntime";
import { emptyEquipment, type Equipment } from "../game/equipment";
import { carriedCount, planDeal, planTrade, settleDeal } from "../game/trade";
import { openingState, type MerchantDef, type MerchantState } from "../lib/merchant";
import type { DialogDef } from "../lib/dialog";
import { resolveContainer, resolveItem } from "../lib/item";
import type { ItemInstance } from "../lib/itemInstance";
import type { StatusDef } from "../lib/status";
import type { TileDef, TilesetDef } from "../lib/types";
import { MIN_RATING } from "../lib/mastery";
import { tilesByIdFromList } from "../lib/validation";
import { Button, Input, NumberInput, Select } from "../ui";
import { ConversationBubble } from "./ConversationBubble";

const PRETEND_NAME = "you";

type Props = {
  dialog: DialogDef;
  merchant?: MerchantDef | null;
  tiles: TileDef[];
  tilesets: TilesetDef[];
  statusDefs: Record<string, StatusDef>;
  className?: string;
};

type Pretend = {
  equipment: Equipment;
  tags: Set<string>;
  statuses: Set<string>;
  channels: Set<string>;
  rating: number;
};

function biggestBag(tiles: TileDef[]): TileDef | null {
  let best: TileDef | null = null;
  for (const tile of tiles) {
    const container = resolveContainer(tile);
    if (!container?.equippable) continue;
    if (!best || container.size > (resolveContainer(best)?.size ?? 0)) best = tile;
  }
  return best;
}

let minted = 0;
const mint = () => `pretend_${++minted}`;

function pretendPartner(
  pretend: Pretend,
  tilesById: Record<string, TileDef>,
  statusDefs: Record<string, StatusDef>,
  apply: (next: Pretend) => void,
): PartnerView {
  return {
    name: () => PRETEND_NAME,
    hasTag: (tag) => pretend.tags.has(tag),
    channelOn: (channel) => pretend.channels.has(channel),
    rating: () => pretend.rating,
    carrying: (tileId) => carriedCount(tilesById, pretend.equipment, tileId),
    attempt: (effects) => {
      const next = {
        equipment: pretend.equipment,
        tags: new Set(pretend.tags),
        statuses: new Set(pretend.statuses),
        channels: new Set(pretend.channels),
        rating: pretend.rating,
      };
      for (const effect of effects) {
        if (!applyEffect(next, effect, tilesById, statusDefs)) return false;
      }
      apply(next);
      return true;
    },
    deal: () => "not-bought",
  };
}

function applyEffect(
  partner: Pretend,
  effect: DialogEffectDef,
  tilesById: Record<string, TileDef>,
  statusDefs: Record<string, StatusDef>,
): boolean {
  if (effect.effect === "tag") {
    partner.tags.add(effect.tag);
    return true;
  }
  if (effect.effect === "switch") {
    const on = effect.to === "toggle" ? !partner.channels.has(effect.channel) : effect.to === "on";
    if (on) partner.channels.add(effect.channel);
    else partner.channels.delete(effect.channel);
    return true;
  }
  if (effect.effect === "teleport") return true;
  if (effect.effect === "add_status" || effect.effect === "remove_status") {
    if (!statusDefs[effect.statusId]) return false;
    if (effect.effect === "add_status") partner.statuses.add(effect.statusId);
    else partner.statuses.delete(effect.statusId);
    return true;
  }
  const next = planDeal(tilesById, partner.equipment, effect, mint);
  if (!next) return false;
  partner.equipment = next;
  return true;
}

export function DialogTryOut({
  dialog,
  merchant = null,
  tiles,
  tilesets,
  statusDefs,
  className = "",
}: Props) {
  const tilesById = useMemo(() => tilesByIdFromList(tiles), [tiles]);
  const bag = useMemo(() => biggestBag(tiles), [tiles]);
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [pretend, setPretend] = useState<Pretend>(() => ({
    equipment: bag
      ? { ...emptyEquipment(), bag: { id: "pretend_bag", tileId: bag.id, contents: [] } }
      : emptyEquipment(),
    tags: new Set(),
    statuses: new Set(),
    channels: new Set(),
    rating: MIN_RATING,
  }));
  const [adding, setAdding] = useState<string | null>(null);
  const [parting, setParting] = useState<string[]>([]);

  const itemOptions = tiles
    .filter((tile) => resolveItem(tile) != null && resolveContainer(tile) == null)
    .map((tile) => ({ value: tile.id, label: tile.name }))
    .sort((a, b) => a.label.localeCompare(b.label));
  const npc = { id: "pretend", tileId: "pretend" };
  const shop = useRef<MerchantState | null>(null);
  if (merchant && !shop.current) shop.current = openingState(merchant);
  const view: PartnerView = {
    ...pretendPartner(pretend, tilesById, statusDefs, setPretend),
    deal: (deal) => {
      if (!merchant || !shop.current) return "not-bought";
      const outcome = settleDeal(tilesById, merchant, shop.current, pretend.equipment, deal, mint);
      if (!outcome.ok) return outcome.refusal;
      shop.current = outcome.state;
      setPretend({ ...pretend, equipment: outcome.equipment });
      return null;
    },
  };
  const withShop = (next: Conversation): Conversation =>
    shop.current && waitingOn(dialog, next)?.kind === "open_trade"
      ? { ...next, merchant: shop.current }
      : next;

  const settle = (next: Conversation) => {
    setParting(next.exited ? next.transcript.map((entry) => entry.text) : []);
    setConversation(next.exited ? null : withShop(next));
  };
  const talk = (action: TalkAction) => {
    if (action.kind === "open") return settle(openConversation(dialog, npc, view));
    if (action.kind === "close") return setConversation(null);
    if (!conversation) return;
    const next = respond(dialog, conversation, action, view);
    if (next) settle(next);
  };

  const addOne = (tileId: string) => {
    const next = planTrade(tilesById, pretend.equipment, [], [{ tileId, count: 1 }], mint);
    if (next) setPretend({ ...pretend, equipment: next });
  };
  const contents: ItemInstance[] = pretend.equipment.bag?.contents ?? [];

  return (
    <div className={`flex flex-col gap-2 ${className}`}>
      <h3 className="text-xs font-bold uppercase text-muted">Try it</h3>

      <div className="flex flex-col gap-1 border-2 border-border p-1.5 text-xs">
        <span className="text-[10px] font-bold uppercase text-muted">
          Pretend bag
          {bag
            ? ` — ${bag.name}, ${contents.length}/${resolveContainer(bag)?.size ?? 0}`
            : " — no wearable bag in the catalogue"}
        </span>
        {contents.map((instance) => (
          <div key={instance.id} className="flex items-center gap-2">
            <span className="w-10 tabular-nums">×{instance.count ?? 1}</span>
            <span className="truncate">{tilesById[instance.tileId]?.name ?? instance.tileId}</span>
          </div>
        ))}
        <div className="flex items-center gap-2">
          <Select
            value={adding}
            onValueChange={setAdding}
            options={itemOptions}
            placeholder="Add a thing…"
            className="min-w-[9rem]"
            ariaLabel="Thing to add to the pretend bag"
          />
          <Button
            size="sm"
            variant="secondary"
            disabled={!adding}
            onClick={() => adding && addOne(adding)}
          >
            +1
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() =>
              setPretend({
                ...pretend,
                equipment: {
                  ...pretend.equipment,
                  bag: pretend.equipment.bag && { ...pretend.equipment.bag, contents: [] },
                },
              })
            }
          >
            Empty
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[10px] uppercase text-muted">tags</span>
          <Input
            value={[...pretend.tags].join(", ")}
            onChange={(e) => setPretend({ ...pretend, tags: listed(e.target.value) })}
            className="w-40"
            placeholder="none"
            aria-label="Pretend tags, comma separated"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[10px] uppercase text-muted">channels on</span>
          <Input
            value={[...pretend.channels].join(", ")}
            onChange={(e) => setPretend({ ...pretend, channels: listed(e.target.value) })}
            className="w-40"
            placeholder="none"
            aria-label="Pretend channels switched on, comma separated"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[10px] uppercase text-muted">rating</span>
          <NumberInput
            min={MIN_RATING}
            step={1}
            value={pretend.rating}
            onChange={(rating) => setPretend({ ...pretend, rating })}
            className="w-16"
            aria-label="Pretend rating"
          />
        </div>
        {Object.keys(statusDefs).length > 0 ? (
          <div className="flex flex-wrap items-center gap-1">
            <span className="text-[10px] uppercase text-muted">statuses</span>
            {Object.values(statusDefs).map((def) => (
              <Button
                key={def.id}
                size="sm"
                variant="secondary"
                active={pretend.statuses.has(def.id)}
                onClick={() =>
                  setPretend({ ...pretend, statuses: toggled(pretend.statuses, def.id) })
                }
              >
                {def.name}
              </Button>
            ))}
          </div>
        ) : null}
      </div>

      <div className="flex min-h-40 flex-col gap-2 bg-ink p-2 text-paper">
        {conversation ? (
          <div className="talk-layer talk-layer--inline">
            <ConversationBubble
              conversation={conversation}
              dialog={dialog}
              merchant={merchant}
              speaker="This body"
              tiles={tiles}
              tilesets={tilesets}
              equipment={pretend.equipment}
              statusDefs={statusDefs}
              onTalk={talk}
            />
          </div>
        ) : (
          <>
            {parting.length > 0 ? (
              <p className="text-[11px] text-paper/70">
                Exited. Said over its head: {parting.join(" ")}
              </p>
            ) : null}
            <button
              type="button"
              onClick={() => talk({ kind: "open", ref: { x: 0, y: 0, z: 0, stackIndex: 0 } })}
              className="flex min-h-9 items-center justify-center border border-paper/30 px-2 text-[11px] font-medium text-paper hover:border-paper hover:bg-paper/10"
            >
              Talk
            </button>
          </>
        )}
      </div>
    </div>
  );
}

function listed(text: string): Set<string> {
  return new Set(
    text
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean),
  );
}

function toggled(set: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(set);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}
