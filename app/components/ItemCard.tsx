import type { ReactNode } from "react";
import type {
  ItemCard as ItemCardData,
  ItemCardArea,
  ItemCardBonus,
  ItemCardEffect,
  ItemCardRequirement,
  ItemCardResist,
  ItemCardStat,
} from "../game/itemCard";
import { inAreaShape } from "../lib/area";
import { MASTERY_LABELS } from "../lib/mastery";
import { HEADINGS, termLabel } from "../lib/terms";
import type { TileDef, TilesetDef } from "../lib/types";
import { SpritePreview, TilePreview } from "./TilePreview";

const CARD_SPRITE_SIZE_PX = 32;

const EFFECT_ICON_SIZE_PX = 14;

const AREA_CELL_SIZE_PX = 4;

const AREA_CELL_GAP_PX = 1;

export function ItemCard({
  card,
  tile,
  tilesets,
  className = "w-64",
}: {
  card: ItemCardData;
  tile: TileDef;
  tilesets: TilesetDef[];
  className?: string;
}) {
  return (
    <div aria-hidden className={`flex max-w-full flex-col gap-1.5 py-0.5 ${className}`}>
      <header className="flex items-start gap-2">
        <span
          className="grid shrink-0 place-items-center border-2 border-ink/20 bg-ink/5"
          style={{ width: CARD_SPRITE_SIZE_PX + 4, height: CARD_SPRITE_SIZE_PX + 4 }}
        >
          <TilePreview
            tile={tile}
            tilesets={tilesets}
            size={CARD_SPRITE_SIZE_PX}
            direction="s"
            still
            chrome={false}
            background={null}
          />
        </span>
        <span className="flex min-w-0 flex-col">
          <span className="text-sm font-bold leading-tight break-words">
            {card.name}
            {card.count === null ? null : (
              <span className="ml-1 tabular-nums text-ink/60">
                {"\u00d7"}
                {card.count}
              </span>
            )}
          </span>
          {card.kind ? (
            <span className="text-detail font-bold text-ink/70">{card.kind}</span>
          ) : null}
          {card.binding ? (
            <span className="text-detail font-bold text-ink/70">{card.binding}</span>
          ) : null}
          {card.elements.length > 0 ? (
            <span className="mt-0.5 flex flex-wrap gap-1">
              {card.elements.map((element) => (
                <span
                  key={element}
                  className="border border-ink/30 px-1 text-2xs font-bold uppercase tracking-wide text-ink/70"
                >
                  {element}
                </span>
              ))}
            </span>
          ) : null}
        </span>
      </header>

      {card.dormant ? (
        <p className="border-l-2 border-danger pl-1.5 text-detail font-bold leading-snug text-danger">
          {card.dormant}
        </p>
      ) : null}

      {card.inscription || card.description ? (
        <div className="flex flex-col gap-0.5 border-l-2 border-ink/20 pl-1.5 text-detail leading-snug text-ink/70 italic">
          {card.inscription ? <p>{card.inscription}</p> : null}
          {card.description ? <p>{card.description}</p> : null}
        </div>
      ) : null}

      {card.stats.length > 0 ? (
        <dl className="flex flex-col gap-0.5">
          {card.stats.map((stat, index) => (
            <StatRow key={`${stat.term}:${index}`} stat={stat} />
          ))}
        </dl>
      ) : null}

      {card.bonuses.length > 0 ? (
        <Section title={HEADINGS.bonuses}>
          <ul className="flex flex-col gap-0.5">
            {card.bonuses.map((row) => (
              <BonusRow key={row.mastery} row={row} />
            ))}
          </ul>
        </Section>
      ) : null}

      {card.requirements.length > 0 ? (
        <Section title={HEADINGS.toMaster}>
          <ul className="flex flex-col gap-0.5">
            {card.requirements.map((row) => (
              <RequirementRow key={row.mastery} row={row} />
            ))}
          </ul>
        </Section>
      ) : null}

      {card.effects.length > 0 ? (
        <Section title={HEADINGS.grants}>
          <ul className="flex flex-col gap-1">
            {card.effects.map((effect, index) => (
              <EffectRow key={`${effect.id}:${index}`} effect={effect} tilesets={tilesets} />
            ))}
          </ul>
        </Section>
      ) : null}
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-0.5 border-t-2 border-ink/15 pt-1">
      <h4 className="text-2xs font-bold uppercase tracking-widest text-ink/60">{title}</h4>
      {children}
    </section>
  );
}

function StatRow({ stat }: { stat: ItemCardStat }) {
  const row = (
    <div className="flex items-baseline gap-2 text-detail leading-tight">
      <dt className="shrink-0 text-ink/70">{termLabel(stat.term)}</dt>
      <dd className="flex min-w-0 flex-1 items-baseline gap-1 tabular-nums">
        <span className="min-w-0 flex-1 self-center border-b border-dotted border-ink/20" />
        {stat.base ? <span className="shrink-0 text-ink/50 line-through">{stat.base}</span> : null}
        {stat.area ? (
          <AreaGrid area={stat.area} />
        ) : (
          <span className={`shrink-0 font-bold ${TONE_TEXT[stat.tone]}`}>{stat.value}</span>
        )}
      </dd>
    </div>
  );
  if (!stat.against?.length) return row;
  return (
    <>
      {row}
      {stat.against.map((resist) => (
        <ResistRow key={resist.mastery} row={resist} />
      ))}
    </>
  );
}

function AreaGrid({ area }: { area: ItemCardArea }) {
  const span = area.radius * 2 + 1;
  const cells: ReactNode[] = [];
  for (let dy = -area.radius; dy <= area.radius; dy++) {
    for (let dx = -area.radius; dx <= area.radius; dx++) {
      cells.push(<span key={`${dx},${dy}`} className={areaCellClass(area, dx, dy)} />);
    }
  }
  return (
    <span
      className="grid shrink-0 self-center"
      style={{
        gridTemplateColumns: `repeat(${span}, ${AREA_CELL_SIZE_PX}px)`,
        gridAutoRows: `${AREA_CELL_SIZE_PX}px`,
        gap: AREA_CELL_GAP_PX,
      }}
    >
      {cells}
    </span>
  );
}

/**
 * The centre is where the spell is cast, so it keeps an outline even when the
 * area leaves it out, and is filled only when the area reaches it too.
 */
function areaCellClass(area: ItemCardArea, dx: number, dy: number): string {
  if (dx === 0 && dy === 0) {
    return area.hitsCentre
      ? "bg-ink outline outline-1 outline-ink"
      : "outline outline-1 outline-ink";
  }
  return inAreaShape(area.shape, area.radius, dx, dy) ? "bg-ink/70" : "bg-ink/10";
}

const TONE_TEXT = {
  plain: "text-ink",
  good: "text-accent",
  bad: "text-danger",
} as const;

function RequirementRow({ row }: { row: ItemCardRequirement }) {
  if (row.have === null) {
    return (
      <li className="flex items-baseline gap-2 text-detail leading-tight">
        <span className="shrink-0 text-ink/80">{MASTERY_LABELS[row.mastery]}</span>
        <span className="min-w-0 flex-1 self-center border-b border-dotted border-ink/20" />
        <span className="shrink-0 font-bold tabular-nums">{row.required}</span>
      </li>
    );
  }
  return (
    <li className="flex items-baseline gap-2 text-detail leading-tight">
      <span className={`shrink-0 font-bold ${row.met ? "text-accent" : "text-danger"}`}>
        {row.met ? "✓" : "✕"}
      </span>
      <span className="shrink-0 text-ink/80">{MASTERY_LABELS[row.mastery]}</span>
      <span className="min-w-0 flex-1 self-center border-b border-dotted border-ink/20" />
      <span className="shrink-0 tabular-nums text-ink/70">
        <span className={`font-bold ${row.met ? "text-accent" : "text-danger"}`}>{row.have}</span>
        {" / "}
        {row.required}
      </span>
    </li>
  );
}

function signed(amount: number): string {
  return amount < 0 ? `−${-amount}` : `+${amount}`;
}

function BonusRow({ row }: { row: ItemCardBonus }) {
  return (
    <li className="flex items-baseline gap-2 text-detail leading-tight">
      <span className="shrink-0 text-ink/80">{MASTERY_LABELS[row.mastery]}</span>
      <span className="min-w-0 flex-1 self-center border-b border-dotted border-ink/20" />
      <span
        className={`shrink-0 font-bold tabular-nums ${row.extra < 0 ? "text-danger" : "text-accent"}`}
      >
        {signed(row.extra)}
      </span>
    </li>
  );
}

function ResistRow({ row }: { row: ItemCardResist }) {
  return (
    <div className="flex items-baseline gap-2 pl-3 text-detail leading-tight">
      <dt className="shrink-0 text-ink/60">{MASTERY_LABELS[row.mastery]}</dt>
      <dd className="flex min-w-0 flex-1 items-baseline gap-1 tabular-nums">
        <span className="min-w-0 flex-1 self-center border-b border-dotted border-ink/20" />
        <span className="shrink-0 font-bold text-accent">+{row.extra}</span>
      </dd>
    </div>
  );
}

function EffectRow({ effect, tilesets }: { effect: ItemCardEffect; tilesets: TilesetDef[] }) {
  return (
    <li className="flex gap-1.5">
      <span
        className="mt-0.5 grid shrink-0 place-items-center"
        style={{ width: EFFECT_ICON_SIZE_PX, height: EFFECT_ICON_SIZE_PX }}
      >
        {effect.icon ? (
          <SpritePreview sprite={effect.icon} tilesets={tilesets} size={EFFECT_ICON_SIZE_PX} />
        ) : null}
      </span>
      <span className="flex min-w-0 flex-col leading-tight">
        <span className="flex flex-wrap items-baseline gap-x-1.5 text-detail">
          <span className={`font-bold ${effect.tone === "bad" ? "text-danger" : "text-accent"}`}>
            {effect.name}
          </span>
          <span className="tabular-nums text-ink/70">
            {effect.chance === null ? effect.duration : `${effect.chance}% · ${effect.duration}`}
          </span>
        </span>
        <span className="text-2xs leading-snug text-ink/70">{effect.description}</span>
      </span>
    </li>
  );
}
