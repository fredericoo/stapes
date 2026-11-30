import { describe, expect, it } from "vitest";
import { DEFAULT_BASE_HP, fightingStats } from "../lib/battler";
import { MELEE_REACH, type ItemDef, type WeaponItem } from "../lib/item";
import type { ItemInstance } from "../lib/itemInstance";
import { MASTERY_LABELS, masteriesFromXp, xpForLevel, type MasteryXp } from "../lib/mastery";
import { constantFormula } from "../lib/formula";
import type { StatusDef } from "../lib/status";
import { bandLabel, termLabel, type TermKey } from "../lib/terms";
import { weaponDemandFor } from "../lib/weaponDemand";
import type { TileDef } from "../lib/types";
import { attackIntervalMs, damageBand, damageBandOf, swingIntervalMs } from "./combat";
import { catalogueCard, itemCard, type ItemCardStat } from "./itemCard";

const SWORD: WeaponItem = {
  type: "weapon",
  damage: 12,
  def: 0,
  accuracy: 86,
  variance: 40,
  spd: 52,
  reach: { ...MELEE_REACH },
  mastery: "sharp",
  requirements: { sharp: 20 },
};

function tileWith(item: ItemDef, over: Partial<TileDef> = {}): TileDef {
  return {
    id: "thing",
    name: "Thing",
    kind: "item",
    interactions: { item },
    ...over,
  } as TileDef;
}

function statAt(stats: ItemCardStat[], term: TermKey): ItemCardStat {
  const stat = stats.find((row) => row.term === term);
  if (!stat) {
    throw new Error(`no ${term} row: ${stats.map((s) => s.term).join(", ")}`);
  }
  return stat;
}

const NOTHING_LEARNT: MasteryXp = {};

const GATE = SWORD.requirements!.sharp!;

function bodyWith(masteryXp: MasteryXp) {
  return {
    baseHp: DEFAULT_BASE_HP,
    masteries: masteriesFromXp(masteryXp),
    naturalWeapon: SWORD,
    sight: { up: 0, down: 0 },
  };
}

describe("itemCard", () => {
  it("says nothing about a tile that is not an item", () => {
    expect(itemCard(tileWith(SWORD, { kind: "prop" }), null, NOTHING_LEARNT)).toBeNull();
  });

  it("names the tile and the hand, never the instance", () => {
    const instance: ItemInstance = {
      id: "1",
      tileId: "thing",
      description: "Left here by someone",
    };
    const card = itemCard(tileWith(SWORD), instance, NOTHING_LEARNT);

    expect(card?.name).toBe("Thing");
    expect(card?.description).toBe("Left here by someone");
    expect(card?.kind).toBe("One hand — Sharp");
  });

  it("falls back to the tile's description when the instance has none of its own", () => {
    const def = tileWith(SWORD, { description: "Carved in bone" });

    expect(itemCard(def, null, NOTHING_LEARNT)?.description).toBe("Carved in bone");
    expect(
      itemCard(def, { id: "1", tileId: "thing", description: "Fangs by Wolf" }, NOTHING_LEARNT)
        ?.description,
    ).toBe("Fangs by Wolf");
  });

  it("lists what it adds to the wearer's masteries, and says so aloud", () => {
    const pelt: ItemDef = { type: "armor", def: 1, masteryBonus: { nature: 2, toughness: 0 } };
    const card = itemCard(tileWith(pelt), null, NOTHING_LEARNT)!;
    expect(card.bonuses).toEqual([{ mastery: "nature", extra: 2 }]);
    expect(card.speech).toContain("Bonuses: Nature +2");
  });

  it("says how many hands it costs", () => {
    const card = itemCard(tileWith({ ...SWORD, twoHanded: true }), null, NOTHING_LEARNT);
    expect(card?.kind).toBe("Both hands — Sharp");
  });

  it("gives the figures the reader would get, against a wielder who has just earned it", () => {
    const novice = { sharp: xpForLevel(5) };
    const card = itemCard(tileWith(SWORD), null, novice)!;
    const yours = fightingStats(bodyWith(novice), SWORD);
    const fresh = fightingStats(bodyWith({ sharp: xpForLevel(GATE) }), SWORD);

    expect(statAt(card.stats, "hit").value).toBe(`${Math.round(yours.hitChance * 100)}%`);
    expect(statAt(card.stats, "hit").base).toBe(`${Math.round(fresh.hitChance * 100)}%`);
    expect(statAt(card.stats, "hit").tone).toBe("bad");

    const band = damageBand(yours);
    const theirs = damageBand(fresh);
    expect(statAt(card.stats, "damage").value).toBe(bandLabel(band.min, band.max));
    expect(statAt(card.stats, "damage").base).toBe(bandLabel(theirs.min, theirs.max));
  });

  it("strikes nothing through for a wielder who exactly meets the gate", () => {
    const card = itemCard(tileWith(SWORD), null, { sharp: xpForLevel(GATE) })!;

    for (const row of card.stats) expect(row.base).toBeUndefined();
    expect(card.stats.every((row) => row.tone !== "bad")).toBe(true);
    expect(card.speech).not.toContain("just earned");
  });

  it("still reports Agility as a gap at a gate that does not ask for it", () => {
    const quick = { sharp: xpForLevel(GATE), agility: xpForLevel(60) };
    const card = itemCard(tileWith(SWORD), null, quick)!;

    expect(statAt(card.stats, "swing")).toMatchObject({ tone: "good" });
    expect(statAt(card.stats, "swing").base).toBeDefined();
    expect(statAt(card.stats, "damage").base).toBeUndefined();
    expect(statAt(card.stats, "hit").base).toBeUndefined();
  });

  it("reads a shorter wait between blows as the better one", () => {
    const novice = itemCard(tileWith(SWORD), null, { sharp: xpForLevel(5) })!;
    expect(statAt(novice.stats, "swing").tone).toBe("bad");

    const quick = { sharp: xpForLevel(20), agility: xpForLevel(60) };
    const card = itemCard(tileWith(SWORD), null, quick)!;
    const hastened = swingIntervalMs(fightingStats(bodyWith(quick), SWORD));

    expect(statAt(card.stats, "swing").tone).toBe("good");
    expect(statAt(card.stats, "swing").value).toBe(`${Number((hastened / 1000).toFixed(1))}s`);
    expect(hastened).toBeLessThan(attackIntervalMs(SWORD.spd));
  });

  it("leaves the other figure off a row that matches it", () => {
    const plain: WeaponItem = { ...SWORD, requirements: undefined };
    const card = itemCard(tileWith(plain), null, NOTHING_LEARNT)!;

    const own = damageBandOf(plain.damage, plain.variance);
    expect(statAt(card.stats, "damage").value).toBe(bandLabel(own.min, own.max));
    expect(statAt(card.stats, "damage").base).toBeUndefined();
    expect(statAt(card.stats, "damage").tone).toBe("plain");
  });

  it("reports damage as the band a blow can land in, and never as a spread", () => {
    const card = itemCard(tileWith(SWORD), null, NOTHING_LEARNT)!;
    const band = damageBand(fightingStats(bodyWith(NOTHING_LEARNT), SWORD));

    expect(band.min).toBeLessThan(band.max);
    expect(statAt(card.stats, "damage").value).toBe(`${band.min}\u2013${band.max}`);
    expect(card.stats.map((row) => row.term)).not.toContain("spread");
    expect(card.speech).not.toContain("\u00b1");
  });

  it("gives a weapon with no variance one figure rather than a range", () => {
    const flat: WeaponItem = { ...SWORD, variance: 0, requirements: undefined };
    const card = itemCard(tileWith(flat), null, NOTHING_LEARNT)!;

    expect(statAt(card.stats, "damage").value).toBe(`${flat.damage}`);
  });

  it("runs past a fresh owner's numbers in a master's hands", () => {
    const master = { sharp: xpForLevel(90) };
    const card = itemCard(tileWith(SWORD), null, master)!;
    const yours = fightingStats(bodyWith(master), SWORD);
    const fresh = fightingStats(bodyWith({ sharp: xpForLevel(GATE) }), SWORD);

    expect(yours.damage).toBeGreaterThan(fresh.damage);
    const band = damageBand(yours);
    const theirs = damageBand(fresh);
    expect(statAt(card.stats, "damage")).toMatchObject({
      value: bandLabel(band.min, band.max),
      base: bandLabel(theirs.min, theirs.max),
      tone: "good",
    });
    expect(card.stats.every((row) => row.tone !== "bad")).toBe(true);
  });

  it("names an arm's length rather than measuring it, and says when something is fired", () => {
    expect(statAt(itemCard(tileWith(SWORD), null, NOTHING_LEARNT)!.stats, "range").value).toBe(
      "Melee",
    );

    const bow: WeaponItem = {
      ...SWORD,
      mastery: "ranged",
      reach: { cells: 6, height: 2 },
      projectile: "arrow",
    };
    expect(statAt(itemCard(tileWith(bow), null, NOTHING_LEARNT)!.stats, "range").value).toBe(
      "6 cells, fired",
    );
  });

  it("states a minimum as a span", () => {
    const bow: WeaponItem = {
      ...SWORD,
      mastery: "ranged",
      reach: { cells: 8, min: 2, height: 2 },
      projectile: "arrow",
    };
    expect(statAt(itemCard(tileWith(bow), null, NOTHING_LEARNT)!.stats, "range").value).toBe(
      "2–8 cells, fired",
    );
  });

  it("refuses to call a weapon with a minimum a melee one", () => {
    const pike: WeaponItem = { ...SWORD, reach: { cells: 1.5, min: 1, height: 2 } };
    expect(statAt(itemCard(tileWith(pike), null, NOTHING_LEARNT)!.stats, "range").value).toBe(
      "1–1.5 cells",
    );
  });

  it("keeps quiet about defence until there is some", () => {
    const plain = itemCard(tileWith(SWORD), null, NOTHING_LEARNT)!;
    expect(plain.stats.some((row) => row.term === "defence")).toBe(false);

    const shield = itemCard(tileWith({ ...SWORD, def: 3 }), null, NOTHING_LEARNT)!;
    expect(statAt(shield.stats, "defence")).toMatchObject({ value: "3" });
  });

  it("puts the requirement costing the most first, and marks what is met", () => {
    const axe: WeaponItem = { ...SWORD, requirements: { blunt: 35, toughness: 20 } };
    const card = itemCard(tileWith(axe), null, {
      blunt: xpForLevel(34),
      toughness: xpForLevel(8),
    })!;

    expect(card.requirements.map((row) => row.mastery)).toEqual(["toughness", "blunt"]);
    expect(card.requirements[0]).toMatchObject({ required: 20, have: 8, met: false });
    expect(card.requirements[1]).toMatchObject({ required: 35, have: 34, met: false });

    const met = itemCard(tileWith(axe), null, {
      blunt: xpForLevel(40),
      toughness: xpForLevel(40),
    })!;
    expect(met.requirements.every((row) => row.met)).toBe(true);
  });

  it("reads a requirement of zero as no requirement at all", () => {
    const card = itemCard(
      tileWith({ ...SWORD, requirements: { sharp: 0 } }),
      null,
      NOTHING_LEARNT,
    )!;
    expect(card.requirements).toEqual([]);
  });

  it("shows what falling short costs in the rows rather than as a share", () => {
    const short = { sharp: xpForLevel(10) };
    const card = itemCard(tileWith(SWORD), null, short)!;

    for (const term of ["swing", "hit", "damage"] as const) {
      expect(statAt(card.stats, term).base).toBeDefined();
      expect(statAt(card.stats, term).tone).toBe("bad");
    }

    expect(card.requirements).toEqual([{ mastery: "sharp", required: GATE, have: 10, met: false }]);
    expect(card.speech).not.toMatch(/\d+% accuracy/);
  });

  it("has no such question about anything that is not a weapon", () => {
    const card = itemCard(
      tileWith({ type: "consumable", label: "Eat", hp: 5 }),
      null,
      NOTHING_LEARNT,
    )!;
    expect(card.kind).toBe("Eat");
    expect(statAt(card.stats, "health")).toMatchObject({
      value: "+5",
      tone: "good",
    });
  });

  describe("something worn", () => {
    it("says what it is and what it stops", () => {
      const card = itemCard(tileWith({ type: "armor", def: 4 }), null, NOTHING_LEARNT)!;
      expect(card.kind).toBe("Armour");
      expect(statAt(card.stats, "defence")).toMatchObject({ value: "4" });
    });

    it("names which square it goes in", () => {
      const helm = itemCard(
        tileWith({ type: "armor", slot: "head", def: 2 }),
        null,
        NOTHING_LEARNT,
      )!;
      expect(helm.kind).toBe("Head");
    });

    it("has nothing to say about the hands wearing it", () => {
      const card = itemCard(tileWith({ type: "armor", def: 4 }), null, {
        sharp: xpForLevel(60),
      })!;
      expect(card.requirements).toEqual([]);
    });

    it("lists what it asks of the wearer", () => {
      const card = itemCard(
        tileWith({ type: "armor", def: 4, requirements: { toughness: 12 } }),
        null,
        { toughness: xpForLevel(5) },
      )!;
      expect(card.requirements).toEqual([
        { mastery: "toughness", required: 12, have: 5, met: false },
      ]);
    });

    it("prices wearing it short as attack speed and evasion lost", () => {
      const card = itemCard(
        tileWith({ type: "armor", def: 4, requirements: { toughness: 12 } }),
        null,
        { toughness: xpForLevel(2) },
      )!;
      expect(statAt(card.stats, "attackSpeed")).toMatchObject({ value: "\u221220%", tone: "bad" });
      expect(statAt(card.stats, "evasion")).toMatchObject({ value: "\u221220%", tone: "bad" });
    });

    it("prices nothing once the wearer is up to it", () => {
      const card = itemCard(
        tileWith({ type: "armor", def: 4, requirements: { toughness: 12 } }),
        null,
        { toughness: xpForLevel(12) },
      )!;
      expect(card.stats.map((row) => row.term)).toEqual(["defence"]);
    });

    it("says a magical piece does nothing for a wearer short of it", () => {
      const amulet = tileWith({
        type: "armor",
        slot: "charm",
        def: 0,
        resist: { arcane: 5 },
        requirements: { arcane: 10 },
      });
      const short = itemCard(amulet, null, { arcane: xpForLevel(9) })!;
      expect(short.dormant).toBe("Does nothing until you reach Arcane 10.");
      expect(short.speech).toContain("Does nothing until you reach Arcane 10");
      expect(itemCard(amulet, null, { arcane: xpForLevel(10) })!.dormant).toBeNull();
    });

    it("names every magic requirement still missing", () => {
      const tunic = tileWith({ type: "armor", def: 2, requirements: { arcane: 8, fire: 5 } });
      expect(itemCard(tunic, null, NOTHING_LEARNT)!.dormant).toBe(
        "Does nothing until you reach Arcane 8 and Fire 5.",
      );
    });

    it("says a magic weapon leaves you bare-handed while you are short of it", () => {
      const staff = tileWith({ ...SWORD, mastery: "arcane", requirements: { arcane: 5 } });
      expect(itemCard(staff, null, NOTHING_LEARNT)!.dormant).toBe(
        "You fight with your bare hands until you reach Arcane 5.",
      );
      expect(itemCard(tileWith(SWORD), null, NOTHING_LEARNT)!.dormant).toBeNull();
    });

    it("says a stone cast short of what it asks is slower and weaker", () => {
      const stone = tileWith({
        type: "stone",
        cooldownMs: 1_000,
        requirements: { arcane: 10, fire: 5 },
        effect: { kind: "bolt", on: "target", damage: 1 },
      });
      expect(itemCard(stone, null, { arcane: xpForLevel(10) })!.dormant).toBe(
        "Casts slower and weaker until you reach Fire 5.",
      );
      expect(
        itemCard(stone, null, { arcane: xpForLevel(10), fire: xpForLevel(5) })!.dormant,
      ).toBeNull();
    });

    it("never calls a piece dormant for want of toughness", () => {
      const plate = tileWith({ type: "armor", def: 5, requirements: { toughness: 20 } });
      expect(itemCard(plate, null, NOTHING_LEARNT)!.dormant).toBeNull();
    });

    it("prices a shield worn short the way it prices armour", () => {
      const card = itemCard(
        tileWith({ type: "shield", def: 3, requirements: { toughness: 12 } }),
        null,
        { toughness: xpForLevel(2) },
      )!;
      expect(statAt(card.stats, "attackSpeed")).toMatchObject({ value: "\u221220%" });
      expect(card.requirements).toHaveLength(1);
    });

    it("lists each resistance under defence as the bonus on top of it, best first", () => {
      const card = itemCard(
        tileWith({ type: "armor", def: 4, resist: { blunt: 2, sharp: 5 } }),
        null,
        NOTHING_LEARNT,
      )!;
      expect(statAt(card.stats, "defence")).toMatchObject({
        value: "4",
        against: [
          { mastery: "sharp", extra: 5 },
          { mastery: "blunt", extra: 2 },
        ],
      });
      expect(card.speech).toContain("Defence: 4. 5 more against sharp blows");
    });

    it("gives arcane resistance its own resist row rather than a child of defence", () => {
      const card = itemCard(
        tileWith({ type: "armor", def: 1, resist: { arcane: 6, sharp: 2 } }),
        null,
        NOTHING_LEARNT,
      )!;
      expect(statAt(card.stats, "defence").against).toEqual([{ mastery: "sharp", extra: 2 }]);
      expect(statAt(card.stats, "resist")).toMatchObject({ value: "+6" });
    });

    it("reads a resistance of zero as no resistance at all", () => {
      const card = itemCard(
        tileWith({ type: "armor", def: 4, resist: { sharp: 0 } }),
        null,
        NOTHING_LEARNT,
      )!;
      expect(statAt(card.stats, "defence").against).toBeUndefined();
    });
  });

  it("says a poison costs you rather than restores you", () => {
    const card = itemCard(tileWith({ type: "consumable", hp: -6 }), null, NOTHING_LEARNT)!;
    expect(statAt(card.stats, "health")).toMatchObject({
      value: "\u22126",
      tone: "bad",
    });
  });

  describe("an engraved thing", () => {
    const skull = tileWith({ type: "artifact" }, { name: "%s's skull" });

    it("is named after whoever it was", () => {
      const card = itemCard(
        skull,
        { id: "itm_1", tileId: "thing", engraved: "Green Fox" },
        NOTHING_LEARNT,
      )!;
      expect(card.name).toBe("Green Fox's skull");
    });

    it("keeps what killed them out of the name", () => {
      const card = itemCard(
        skull,
        {
          id: "itm_1",
          tileId: "thing",
          engraved: "Green Fox",
          description: "Fangs by Wolf",
        },
        NOTHING_LEARNT,
      )!;
      expect(card.name).toBe("Green Fox's skull");
      expect(card.description).toBe("Fangs by Wolf");
      expect(card.inscription).toBeNull();
    });

    it("shows what is written on it beside what examining it says", () => {
      const card = itemCard(
        skull,
        {
          id: "itm_1",
          tileId: "thing",
          engraved: "Green Fox",
          inscription: "Rest well",
          description: "Fangs by Wolf",
        },
        NOTHING_LEARNT,
      )!;
      expect(card.inscription).toBe("Rest well");
      expect(card.description).toBe("Fangs by Wolf");
      expect(card.speech).toContain("Rest well");
      expect(card.speech).toContain("Fangs by Wolf");
    });

    it("is somebody's even when nobody wrote on it", () => {
      const card = itemCard(skull, null, NOTHING_LEARNT)!;
      expect(card.name).toBe("Someone's skull");
    });
  });

  describe("the kinds that are not weapons or armour", () => {
    it("gives a shield the same defence row a weapon's def gets", () => {
      const card = itemCard(tileWith({ type: "shield", def: 4 }), null, NOTHING_LEARNT)!;
      expect(card.kind).toBe("Either hand");
      expect(statAt(card.stats, "defence")).toMatchObject({ value: "4" });
      expect(card.requirements).toEqual([]);
    });

    it("says what a charm does and how often it does it", () => {
      const card = itemCard(
        tileWith({ type: "charm", everyMs: 10_000, hp: 1 }),
        null,
        NOTHING_LEARNT,
      )!;

      expect(card.kind).toBe("Charm");
      expect(statAt(card.stats, "health")).toMatchObject({ value: "+1" });
      expect(statAt(card.stats, "cadence").value).toBe("10s");
      expect(card.requirements).toEqual([]);
    });

    it("leaves the health row off a charm that only grants statuses", () => {
      const luck: StatusDef = {
        id: "luck",
        name: "Luck",
        description: "Fortune favours you",
        tone: "good",
        fromMs: 70_000,
        toMs: 70_000,
        stacks: false,
        maxMs: 70_000,
        overLimit: "",
        everyMs: constantFormula(1_000),
        effects: {},
        modifiers: {},
        walkSpeedPercent: 0,
        incapacitates: false,
        endsOnDamage: false,
        endsIn: [],
        vfx: { tint: null, particles: null, light: null, taperMs: 0 },
      };
      const card = itemCard(
        tileWith({ type: "charm", everyMs: 60_000, statuses: [{ id: "luck" }] }),
        null,
        NOTHING_LEARNT,
        { luck },
      )!;

      expect(card.stats.some((row) => row.term === "health")).toBe(false);
      expect(statAt(card.stats, "cadence").value).toBe("1m");
      expect(card.effects).toMatchObject([{ name: "Luck", chance: null }]);
    });

    it("gives an artifact a name and nothing else", () => {
      const card = itemCard(tileWith({ type: "artifact" }), null, NOTHING_LEARNT)!;
      expect(card.kind).toBe("Object");
      expect(card.stats).toEqual([]);
    });

    it("says what a stone does, to whom, and when it is ready again", () => {
      const card = itemCard(
        tileWith({
          type: "stone",
          cooldownMs: 8_000,
          requirements: { arcane: 12 },
          effect: { kind: "bolt", on: "target", damage: 9, variance: 20 },
        }),
        null,
        { arcane: xpForLevel(4) },
      )!;

      expect(card.kind).toBe("Arcane stone");
      const bolt = damageBandOf(9, 20);
      expect(statAt(card.stats, "damage").value).toBe(bandLabel(bolt.min, bolt.max));
      expect(card.stats.some((stat) => stat.term === "target")).toBe(false);
      expect(card.stats[0]).toMatchObject({ term: "range", value: "Melee" });
      expect(statAt(card.stats, "cooldown").value).toBe("8s");
      expect(card.requirements).toEqual([{ mastery: "arcane", required: 12, have: 4, met: false }]);
    });

    it("says a harmful stone is blocked by resist, or by defence when it is a physical blow", () => {
      const bolt = (extra: object) =>
        itemCard(
          tileWith({
            type: "stone",
            cooldownMs: 8_000,
            effect: { kind: "bolt", on: "target", damage: 9 },
            ...extra,
          }),
          null,
          NOTHING_LEARNT,
        )!;
      expect(statAt(bolt({}).stats, "blow").value).toBe("Resist");
      expect(statAt(bolt({ physical: "blunt" }).stats, "blow").value).toBe("Defence (Blunt)");
    });

    it("reads a mending stone as mending rather than as negative damage", () => {
      const card = itemCard(
        tileWith({
          type: "stone",
          cooldownMs: 30_000,
          effect: { kind: "bolt", on: "caster", damage: -12 },
        }),
        null,
        NOTHING_LEARNT,
      )!;
      expect(statAt(card.stats, "heal")).toMatchObject({
        value: "12",
        tone: "good",
      });
      expect(card.stats[0]).toMatchObject({ term: "target", value: "Self" });
      expect(card.stats.some((stat) => stat.term === "range")).toBe(false);
      expect(card.stats.some((stat) => stat.term === "blow")).toBe(false);
    });

    it("says where an area lands, who it is for and what it does there", () => {
      const card = itemCard(
        tileWith({
          type: "stone",
          cooldownMs: 12_000,
          effect: {
            kind: "bolt",
            on: "caster",
            area: {
              shape: "circle",
              radius: 5,
              height: 2,
              affects: "others",
              throughWalls: true,
              damage: 30,
              variance: 20,
            },
          },
        }),
        null,
        NOTHING_LEARNT,
      )!;
      const stomp = damageBandOf(30, 20);
      expect(statAt(card.stats, "area")).toMatchObject({
        value: "Circle of 5 around you, on everyone else",
        area: { shape: "circle", radius: 5, hitsCentre: false },
      });
      expect(statAt(card.stats, "areaDamage").value).toBe(bandLabel(stomp.min, stomp.max));
      expect(card.stats.some((stat) => stat.term === "damage")).toBe(false);
    });

    it("keeps the range of a spell cast on yourself only when it reaches past melee", () => {
      const card = itemCard(
        tileWith({
          type: "stone",
          cooldownMs: 1_000,
          reach: { cells: 4, height: 1 },
          effect: { kind: "bolt", on: "caster", damage: -1 },
        }),
        null,
        NOTHING_LEARNT,
      )!;
      expect(card.stats.slice(0, 2).map((stat) => stat.term)).toEqual(["target", "range"]);
    });

    it("asks a stone's requirements to master it, like everything else's", () => {
      const asks = { arcane: 5 };
      const stone = itemCard(
        tileWith({
          type: "stone",
          cooldownMs: 1_000,
          requirements: asks,
          effect: { kind: "bolt", on: "target", damage: 1 },
        }),
        null,
        NOTHING_LEARNT,
      )!;
      const tunic = itemCard(
        tileWith({ type: "armor", def: 1, requirements: asks }),
        null,
        NOTHING_LEARNT,
      )!;
      expect(stone.speech).toContain("To Master Arcane 5");
      expect(tunic.speech).toContain("To Master Arcane 5");
    });

    it("lists what a stone leaves behind under the damage that carries it", () => {
      const venom: StatusDef = {
        id: "venom",
        name: "Venom",
        description: "Saps a little health",
        tone: "bad",
        fromMs: 10_000,
        toMs: 10_000,
        stacks: false,
        maxMs: 60_000,
        overLimit: "",
        everyMs: constantFormula(1_000),
        effects: {},
        modifiers: {},
        walkSpeedPercent: 0,
        incapacitates: false,
        endsOnDamage: false,
        endsIn: [],
        vfx: { tint: null, particles: null, light: null, taperMs: 0 },
      };
      const card = itemCard(
        tileWith({
          type: "stone",
          cooldownMs: 5_000,
          effect: {
            kind: "bolt",
            on: "target",
            damage: 1,
            statuses: [{ id: "venom", chance: 40 }],
            area: {
              shape: "circle",
              radius: 1,
              height: 1,
              affects: "others",
              throughWalls: false,
              damage: 1,
              statuses: [{ id: "venom", chance: 100 }],
            },
          },
        }),
        null,
        NOTHING_LEARNT,
        { venom },
      )!;
      const terms = card.stats.map((stat) => stat.term);
      expect(terms.slice(terms.indexOf("damage"), terms.indexOf("damage") + 2)).toEqual([
        "damage",
        "status",
      ]);
      expect(terms.slice(terms.indexOf("areaDamage"), terms.indexOf("areaDamage") + 2)).toEqual([
        "areaDamage",
        "status",
      ]);
      expect(card.stats.filter((stat) => stat.term === "status")).toEqual([
        { term: "status", value: "40% Venom (10s)", tone: "bad" },
        { term: "status", value: "Venom (10s)", tone: "bad" },
      ]);
      expect(card.effects).toEqual([]);
    });
  });

  it("names what holding it attunes you to", () => {
    const card = itemCard(tileWith({ ...SWORD, elements: ["fire"] }), null, NOTHING_LEARNT)!;
    expect(card.elements).toEqual(["fire"]);
    expect(card.speech).toContain("Attuned to fire");
    expect(itemCard(tileWith({ type: "artifact" }), null, NOTHING_LEARNT)!.elements).toEqual([]);
  });

  it("puts the count beside the name rather than in a row", () => {
    const pile: ItemInstance = { id: "1", tileId: "thing", count: 6 };
    const card = itemCard(tileWith({ type: "artifact", pile: 20 }), pile, NOTHING_LEARNT)!;
    expect(card.count).toBe(6);
    expect(card.speech).toContain("Thing, 6 of them");

    const one: ItemInstance = { id: "2", tileId: "thing" };
    expect(itemCard(tileWith({ type: "artifact" }), one, NOTHING_LEARNT)!.count).toBeNull();
  });

  it("counts a container against its capacity, not its contents", () => {
    const instance: ItemInstance = {
      id: "1",
      tileId: "thing",
      contents: [{ id: "2", tileId: "apple" }],
    };
    const card = itemCard(
      tileWith({ type: "container", size: 4, equippable: true }),
      instance,
      NOTHING_LEARNT,
    )!;
    expect(statAt(card.stats, "slots").value).toBe("1 / 4");
    expect(statAt(card.stats, "worn").value).toBe("Back");
  });

  describe("what an item leaves behind", () => {
    const VENOM: StatusDef = {
      id: "venom",
      name: "Venom",
      description: "Saps a little health",
      tone: "bad",
      fromMs: 10_000,
      toMs: 30_000,
      stacks: false,
      maxMs: 60_000,
      overLimit: "",
      everyMs: constantFormula(1_000),
      effects: {},
      modifiers: {},
      walkSpeedPercent: 0,
      incapacitates: false,
      endsOnDamage: false,
      endsIn: [],
      vfx: { tint: null, particles: null, light: null, taperMs: 0 },
    };

    it("names it, and how often and how long", () => {
      const fang: WeaponItem = { ...SWORD, statuses: [{ id: "venom", chance: 10 }] };
      const card = itemCard(tileWith(fang), null, NOTHING_LEARNT, { venom: VENOM })!;

      expect(card.stats[1]).toEqual({ term: "status", value: "10% Venom (10s–30s)", tone: "bad" });
      expect(card.effects).toEqual([]);
    });

    it("prefers the item's own duration over the status's", () => {
      const loaf: ItemDef = {
        type: "consumable",
        hp: 2,
        statuses: [{ id: "venom", fromMs: 60_000, toMs: 60_000 }],
      };
      const card = itemCard(tileWith(loaf), null, NOTHING_LEARNT, { venom: VENOM })!;
      expect(card.effects[0]).toMatchObject({ duration: "1m", chance: null });
    });

    it("shows a decimal only where one says something", () => {
      const snack: ItemDef = {
        type: "consumable",
        hp: 1,
        statuses: [{ id: "venom", fromMs: 5_000, toMs: 20_000 }],
      };
      expect(
        itemCard(tileWith(snack), null, NOTHING_LEARNT, { venom: VENOM })!.effects[0]!.duration,
      ).toBe("5s–20s");

      const brief: ItemDef = {
        type: "consumable",
        hp: 1,
        statuses: [{ id: "venom", fromMs: 1_500, toMs: 1_500 }],
      };
      expect(
        itemCard(tileWith(brief), null, NOTHING_LEARNT, { venom: VENOM })!.effects[0]!.duration,
      ).toBe("1.5s");

      const blessing: ItemDef = {
        type: "consumable",
        hp: 1,
        statuses: [{ id: "venom", fromMs: 3_600_000, toMs: 3_600_000 }],
      };
      expect(
        itemCard(tileWith(blessing), null, NOTHING_LEARNT, { venom: VENOM })!.effects[0]!.duration,
      ).toBe("1h");
    });

    it("says nothing about a status the world no longer has", () => {
      const fang: WeaponItem = { ...SWORD, statuses: [{ id: "gone", chance: 10 }] };
      const card = itemCard(tileWith(fang), null, NOTHING_LEARNT, { venom: VENOM })!;
      expect(card.stats.some((stat) => stat.term === "status")).toBe(false);
    });
  });

  it("agrees with what the world's look label says", () => {
    const learnt = { sharp: xpForLevel(12) };
    const card = itemCard(tileWith(SWORD), null, learnt)!;
    const lines = weaponDemandFor(tileWith(SWORD), learnt);

    expect(lines.some((line) => /accuracy and swing rate/.test(line))).toBe(true);
    expect(card.speech).not.toMatch(/accuracy and swing rate/);
    expect(statAt(card.stats, "swing").base).toBeDefined();
    expect(statAt(card.stats, "hit").base).toBeDefined();

    for (const row of card.requirements) {
      expect(lines).toContain(
        row.met
          ? `${MASTERY_LABELS[row.mastery]} ${row.required} — met`
          : `${MASTERY_LABELS[row.mastery]} ${row.required} — you have ${row.have}`,
      );
    }
  });

  it("says the same thing aloud", () => {
    const card = itemCard(tileWith(SWORD), null, { sharp: xpForLevel(5) })!;
    expect(card.speech).toContain("Thing");
    expect(card.speech).toContain("One hand — Sharp");
    expect(card.speech).toContain("To Master Sharp 20, you have 5");
    expect(card.speech).toContain(`${termLabel("damage")}: `);
    expect(card.speech).toContain("A blow every: ");
    expect(card.speech).not.toContain(termLabel("swing"));
    const fresh = damageBand(fightingStats(bodyWith({ sharp: xpForLevel(GATE) }), SWORD));
    expect(card.speech).toContain(
      `where somebody who has just earned it gets ${bandLabel(fresh.min, fresh.max)}`,
    );
  });
});

describe("catalogueCard", () => {
  it("reads every figure as the item's own, with nothing struck through", () => {
    const card = catalogueCard(tileWith(SWORD))!;
    expect(card.stats.every((stat) => stat.base === undefined)).toBe(true);
    const fresh = damageBand(fightingStats(bodyWith({ sharp: xpForLevel(GATE) }), SWORD));
    expect(statAt(card.stats, "damage").value).toBe(bandLabel(fresh.min, fresh.max));
  });

  it("lists a requirement without a level of the reader's beside it", () => {
    const card = catalogueCard(tileWith(SWORD))!;
    expect(card.requirements).toEqual([
      { mastery: "sharp", required: GATE, have: null, met: true },
    ]);
    expect(card.speech).toContain(`To Master Sharp ${GATE}`);
    expect(card.speech).not.toContain("you have");
  });

  it("never calls a magic item dormant", () => {
    const tunic = tileWith({ type: "armor", def: 2, requirements: { arcane: 8, fire: 5 } });
    expect(catalogueCard(tunic)!.dormant).toBeNull();
  });
});
