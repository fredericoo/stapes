# Trade

The design for buying and selling with an NPC in one trade window, after the
trade screen in Gothic 1 and 2. Nothing here is built yet. It replaces the
shop menus of `request_trade` commands described in `docs/notes.md` under
*A shop with a catalogue is a menu of menus*.

## What a trade is

A trade has two sides: what you give and what you take. Each side holds items
and an amount of cash. Your side is always the first one drawn, the other
side the second.

This first version is between a player and an NPC. The server state is
written so that a trade between two players needs no new shape later:

```ts
type Offer = { items: ItemInstance[]; cash: number };
type TradeState = { mine: Offer; theirs: Offer };
```

With an NPC, the other side agrees by the rule below. Between players, each
player confirms, and any change to either offer withdraws both confirmations.
Players never see each other's carried items as a merchant's stock.

## Prices

Every item has a price, computed from its stats the way `battlerRating` computes
a creature's rating, with an authored override that wins:

```ts
price(def) = def.interactions.item.price ?? computedPrice(def);
```

- **Weapons** from damage at their required mastery, accuracy and speed.
- **Armour and shields** from defence and resistances.
- **Consumables** from hit points and the statuses they grant.
- **Stones** from the effect and its cooldown.
- **Charms** from what they give and how often.
- **Spoils** (`artifact` items: bones, skins) have no stats, so each one a
  merchant buys needs `price`. `bun run verify` reports one that has none.

`price` is not `worth`. `worth` makes an item money (`gold` 1, `gold-bar`
100); `price` is what a merchant values an item at.

The formula is calibrated against the prices the shops charge today, which
`shopWorth` in `app/lib/shopArbitrage.ts` already extracts. An item the
formula cannot match closely gets an override rather than a new term in the
formula.

## Categories

What a merchant buys is named by category, and each category is read from what
the item already is, not from a tag:

| Category    | Read from                                    |
| ----------- | -------------------------------------------- |
| `weapon`    | `type: "weapon"`                             |
| `shield`    | `type: "shield"`                             |
| `armour`    | `type: "armor"`, any slot but `charm`        |
| `charm`     | `type: "charm"`, or armour in the charm slot |
| `stone`     | `type: "stone"`                              |
| `container` | `type: "container"`                          |
| `food`      | a consumable that grants `fed`               |
| `potion`    | any other consumable                         |
| `spoils`    | `type: "artifact"`                           |

A tag field is added only when an item turns out to be in the wrong
category by this reading.

## A merchant

A merchant is an NPC with a `merchant` block beside its dialog:

```ts
interactions.merchant = {
  /** A category, or one tile when a category is too wide. */
  buys: Array<{ category: Category } | { tileId: string }>;
  /** What an item it buys is worth to it, as a share of `price`. At most 1. */
  buyRate: number; // 0.5 to start with
  cash: number;
  stock: Array<{ tileId: string; count: number }>;
};
```

The dialog opens the trade window with one new command, `open_trade`, which is
the Trade button. `request_trade` stays for fixed scripted deals, such as a
quest that hands over a reward, and stops being how a shop is built.

### When a merchant agrees

The merchant values what it receives at `price × buyRate` and what it gives
at `price`, with cash at face value on both sides. It agrees when what it
receives is worth at least what it gives.

- **A merchant always sells at `price`.** There is no sell rate. Two
  merchants charging different amounts for one item would only send players
  walking between them.
- **`buyRate` is at most 1.** A merchant also sells back what it has bought.
  At a rate above 1, selling it ten skins and taking skins back from its stock
  would mint skins. At 1 or below, no loop of trades with one merchant or
  several makes money, which replaces the resale profit check in
  `shopArbitrage.test.ts`.
- **An item it does not buy cannot go on your side.** It is greyed out in
  your backpack.

Selling a leather cap priced 30 to a merchant that buys armour at 0.5:

1. Drag the cap to your side. Your side is worth 15 to the merchant.
2. Set the merchant's cash to 15.
3. Trade is enabled. The cap goes, 15 in cash comes.

### Paying in skins

The head and foot pieces are paid in skins today so that a player hunts for
them. That survives as a merchant whose `buys` names `skin` and nothing else,
with `buyRate: 1` and `cash: 0`. It cannot pay cash for anything, so the only
trade it agrees to is skins of equal price for an item from its stock. The
skins it takes go into its stock and are for sale like anything else.

### Stock and cash

- **Kept in memory and never checkpointed.** Each server start builds every
  merchant's stock and cash from its `merchant` block. A daily restart at
  06:00 refills them. Until then a merchant can run out of an item or of cash.
- **Keyed by the NPC's spawn point** (`SpawnPoint.key`), not its body. A
  merchant who is killed and respawns at the same placement keeps the stock and
  cash it had, so killing one does not refill the shop.
- **Bought items go to the end of the stock list**, after the authored stock.
- **Shared by every player.** Two players can both have the last sword on the
  merchant's side. The server plans the trade again when Trade is pressed and
  refuses the second, as it does today when a `request_trade` the client
  previewed no longer fits.
- **Containers are bought only empty.** `takeUnits` refuses to take a
  container, since its contents would go with it.

## Room in the backpack

The trade is planned with `planDeal`: your side's items and cash are taken
first, then the merchant's side is given. Selling one item and buying one with
a full backpack fits, because the square the sold item leaves is free when
the bought item arrives. The Trade button is enabled only when the merchant
agrees and `planDeal` finds room for everything. The client runs the same plan
against its own kit, so a greyed button is a refusal the server would make.

Items are taken by instance, the one you dragged, rather than by tile id
from wherever `takeUnits` finds one first.

## The window

The trade window is inside the conversation bubble, not a separate panel, so
the backpack and containers stay open and draggable beside it. The two sides
stack vertically and the bubble body scrolls:

1. **Your side**: the items you give, each removable or changed in count, and
   a cash field capped at the cash you carry.
2. **Totals and Trade**: what each side is worth to the merchant, and the Trade
   button.
3. **The merchant's side**: the items you take and a cash field capped at the
   merchant's cash.
4. **The merchant's stock**: a container grid with each item's price under it
   in yellow. Tapping an item moves one to the merchant's side; holding it opens
   its `ItemCard`.

While the window is open, your backpack and containers grey out what the
merchant does not buy and show what it pays for the rest, `price × buyRate`,
in yellow at the bottom right of the square. You drag an item from them onto
your side with `useItemDrag`.

The bubble's 75% cap and `MARGIN_BRICKS` are unchanged; the trade window is a
taller stage, and it scrolls like any long stage.

## Order of work

1. `price`, `computedPrice`, the categories and the override, calibrated
   against today's shop prices. Players see no change.
2. The `merchant` block, stock and cash in memory, `open_trade`, and the server
   side of a trade with the merchant's rule.
3. The trade window in the bubble.
4. Each shop moved to a `merchant` block, and its menus of `request_trade`
   deleted.
5. Later: trade between players.
