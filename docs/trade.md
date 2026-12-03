# Trade

The design for buying and selling with an NPC in one trade window, after the
trade screen in Gothic 1 and 2. Prices, categories, the `merchant` block, the server side of a deal and the trade window are built, and every shop that both buys and sells, or trades a long list, trades through it; the few that stay menus of `request_trade` are listed in `docs/notes.md` under *The shops are merchants*. It replaces the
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

Built: `app/lib/price.ts`. Every item has a price, computed from its stats the
way `battlerRating` computes a creature's rating, with an authored override
that wins:

```ts
itemPrice(def) = resolvePriceOverride(def) ?? computedPrice(item);
```

- **Weapons and stones** from `rating(requirements)`: the rating of a body
  that just meets them, times `PRICE_PER_RATING`, plus a base. Damage per
  second does not work here, because each family is balanced at its rung by
  other means: a bow does less damage per second than a sword at its rung and
  is worth as much, since it is fired from out of reach.
- **Armour** from defence, resistances, wearer's elements, mastery bonus
  (negative for a malus) and knockback immunity. **Shields** from defence.
- **Charms** from hit points a minute and the statuses they grant.
- **Consumables** from hit points and the mean minutes of `fed` they grant.
  Any other status counts nothing, so a potion that grants one, such as
  `luminous-potion`, needs an authored price.
- **Containers** from their squares.
- **Spoils** (`artifact` items: bones, skins) have no stats and are 0 until
  `price` is authored. A merchant does not trade an item whose price is 0.

`price` is not `worth`. `worth` makes an item money (`gold` 1, `gold-bar`
100), and money has no price and no category: cash is its own field on each
side of a trade. The Price field in the item editor shows the computed price
beside any override.

The authored spoils prices are twice what the shops paid for them, so that a
merchant buying at the starting `buyRate` of 0.5 pays what the shops paid.
`bun run verify prices` lists every price beside what the dialog shops charge
today, and the items with no price.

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

`itemCategory` reads it, and returns null for money.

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
  /** False: what it buys is gone, and never joins its stock. Absent is true. */
  buyback?: boolean;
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
receives is worth at least what it gives, and it gives something: a deal
with nothing on the merchant's side is refused, so a player cannot sell an
item or hand over cash for nothing by forgetting to ask.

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
with `buyRate: 1`, `cash: 0` and `buyback: false`. It cannot pay cash for
anything, so the only trade it agrees to is skins of equal price for an item
from its stock, and the skins it takes are gone rather than offered for sale.

### Stock and cash

- **Kept in memory and never checkpointed.** Each server start builds every
  merchant's stock and cash from its `merchant` block. A daily restart at
  06:00 refills them. Until then a merchant can run out of an item or of cash.
- **Sized for one day.** The world restarts at least daily, on a deploy if not
  at 06:00, so a `merchant` block holds one day's trade for about fifty new
  players and the regulars: 60 of a first-tier item, 30 of a middle one, 15 of
  the top rung, 100 to 150 of each food. A buyer that sells nothing, such as
  Abel Strand or Magda Fenwick, carries the cash for a day of buying, because
  nothing it sells ever refills it.
- **Keyed by the NPC's spawn point** (`SpawnPoint.key`), not its body. A
  merchant who is killed and respawns at the same placement keeps the stock and
  cash it had, so killing one does not refill the shop.
- **Bought items go to the end of the stock list**, after the authored stock,
  unless `buyback` is false: then they are gone. `buyRate` stays capped at 1
  either way, because another merchant may sell what this one buys.
- **Shared by every player.** Two players can both have the last sword on the
  merchant's side. The server plans the trade again when Trade is pressed and
  refuses the second, as it does today when a `request_trade` the client
  previewed no longer fits.
- **Containers are bought only empty.** `takeUnits` refuses to take a
  container, since its contents would go with it.

### How it is built

- **`app/lib/merchant.ts`** holds the block, its schema (which refuses a
  `buyRate` above 1), `buyPrice`, the stock helpers and `merchantIssues`,
  which `bun run verify content` reports.
- **`settleDeal` in `app/game/trade.ts`** is the whole rule: it checks each
  side, appraises it, asks `agrees`, plans the kit and returns the merchant's
  next cash and stock, or the `DealRefusal` that stopped it. The client will
  run the same call to grey the Trade button.
- **`GameSession.merchants`** is keyed by the NPC's actor id. A resident keeps
  its id through death and respawn, which is what keeps its stock.
- **The conversation carries the merchant's cash and stock** (`merchant`) only
  while the script waits on an `open_trade`, and a deal by one player updates
  every other open window on that merchant.
- **`talk` takes a `deal`**: `mine.items` by item id and count, `theirs.items`
  by tile id and count, and cash on each side. A refusal adds a note from
  `REFUSAL_NOTES` and keeps the window open; a deal that goes through runs
  `traded`, and closing the window runs `cancel`.
- **Stock is counted by tile**, so an inscribed or engraved item sold to a
  merchant is resold plain.
- **The bots step out of a trade window** (`bots/shops.ts`) until they learn
  to deal, so they keep buying from `request_trade` shops.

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

The trade window is inside the conversation bubble, and nothing outside it
changes while it is open: the bag, the equipment and their squares look and
behave as they always do. The bubble body scrolls through one box per party,
the merchant's first because most visits are to buy:

1. **The merchant**, by name: a tinted line per item asked for with − / + / ×
   and its price, its cash, the total, then its available goods with each
   price. A tap on a square moves one onto the line items.
2. **You**: your available goods (only what the merchant buys, with what it
   pays under each), then the line items, your cash and the total the
   merchant values your side at.
3. **Trade and Close**, side by side at the end, under the reason the merchant
   refuses when it does. Trade is filled in the accent colour and faded while
   the merchant would refuse.

A side with no line items is not trading any; nothing says so. The goods wrap
onto as many rows as they need. A cash field takes no more than the party
holds: a larger amount is cut to it. Holding a square on a phone, or hovering
it with a mouse, opens its `ItemCard`. Pay and Ask put the cash that levels
the deal into a cash field.

### How the window is built

- **`TradeWindow`** (`app/components/TradeWindow.tsx`) is drawn by
  `ConversationBubble` while the script waits on `open_trade` and the
  conversation carries the merchant's cash and stock. It holds the draft
  deal itself, keyed by the stage of the script, and empties it on Trade.
- **`fitDeal`** (`app/game/tradeDraft.ts`) trims the draft on every render to
  what is still carried and still in stock, so another player's purchase or
  the player's own moves never leave a line that cannot be traded.
- **Your goods** are every carried item with a category, not money and not a
  container with something in it.
- **Pay and Ask** use `levelling`.
- **The dialog editor's try-out** trades with the tile's merchant block, with
  stock and cash of its own.

## Order of work

1. `price`, `computedPrice`, the categories and the override, calibrated
   against today's shop prices. Players see no change.
2. The `merchant` block, stock and cash in memory, `open_trade`, and the server
   side of a trade with the merchant's rule.
3. The trade window in the bubble.
4. Each shop moved to a `merchant` block, and its menus of `request_trade`
   deleted.
5. Later: trade between players.
