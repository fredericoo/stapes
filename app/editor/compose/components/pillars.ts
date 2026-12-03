import * as v from "valibot";
import type { StackEdit } from "../../../lib/mapData";
import { HEIGHT_PER_LEVEL, physicalHeight, type PlacedTile } from "../../../lib/types";
import { HALF_LEVEL, randomAt } from "../../generator";
import type { Component } from "../build";
import { field } from "../field";

const LevelPlan = v.optional(v.array(v.pipe(v.string(), v.regex(/^[0-9.]*$/))), []);

const PillarsSchema = v.object({
  whole: LevelPlan,
  broken: LevelPlan,
  cracked: v.optional(field.percent(), 20),
});

export type PillarsProps = v.InferOutput<typeof PillarsSchema>;

const BOTTOM = "marble-pillar-bottom";
const MIDDLE = "marble-pillar-middle";
const TOP = "marble-pillar-top";
const BROKEN = "marble-pillar-broken";

const CRACKED: Record<string, readonly string[]> = {
  [BOTTOM]: ["marble-pillar-bottom-cracked"],
  [MIDDLE]: ["marble-pillar-middle-cracked", "marble-pillar-middle-cracked-2"],
  [TOP]: ["marble-pillar-top-cracked"],
};

const CRACK_SALT = 1313;

function levelAt(plan: readonly string[], x: number, y: number): number {
  const drawn = Number(plan[y]?.[x]);
  return Number.isInteger(drawn) ? drawn : 0;
}

/**
 * Marble pillars drawn cell by cell over whatever the layers before laid. Each
 * character of a row of `whole` is the level a pillar's top reaches, and that top
 * can be stood on. Each character of `broken` is the level a broken pillar
 * reaches, and its jagged end cannot be stood on, so a body that jumps at it
 * falls past it. A `.` or a `0` leaves the cell as it is.
 */
export const pillars: Component<PillarsProps> = {
  type: "pillars",
  label: "Pillars",
  starter: { frame: { x: 2, y: 2, w: 5, h: 5 }, props: { whole: ["1.1", "", "1.1"] } },
  schema: PillarsSchema,
  build(ctx, props) {
    const edits: StackEdit[] = [];
    const cracked = props.cracked / 100;
    for (let y = ctx.bounds.minY; y <= ctx.bounds.maxY; y++) {
      for (let x = ctx.bounds.minX; x <= ctx.bounds.maxX; x++) {
        const lx = x - ctx.bounds.minX;
        const ly = y - ctx.bounds.minY;
        const whole = levelAt(props.whole, lx, ly);
        const broken = levelAt(props.broken, lx, ly);
        if (whole > 0 && broken > 0) {
          return {
            ok: false,
            reason: `The cell ${lx},${ly} has both a whole and a broken pillar. Leave one of them out.`,
          };
        }
        const level = whole || broken;
        if (level === 0 || !ctx.covered(x, y)) continue;
        const count = (level * HEIGHT_PER_LEVEL) / HALF_LEVEL;
        const segment = (id: string, nth: number): PlacedTile => {
          const r = randomAt(x, y, ctx.seed + CRACK_SALT + nth);
          const pool = CRACKED[id];
          if (!pool || r >= cracked) return { tileId: id };
          return { tileId: pool[Math.floor((r / cracked) * pool.length)]! };
        };
        const column: PlacedTile[] = [];
        for (let i = 0; i < count; i++) {
          const last = i === count - 1;
          const id = i === 0 ? BOTTOM : last ? (whole ? TOP : BROKEN) : MIDDLE;
          column.push(segment(id, i));
        }
        let z = ctx.z;
        let stack = [...ctx.stackAt(x, y, z)];
        let used = stack.reduce((sum, p) => sum + physicalHeight(ctx.tilesById[p.tileId]!), 0);
        if (used > 0) {
          return {
            ok: false,
            reason: `A pillar at ${lx},${ly} needs flat ground, and something already stands there.`,
          };
        }
        for (const tile of column) {
          const size = physicalHeight(ctx.tilesById[tile.tileId]!);
          if (used + size > HEIGHT_PER_LEVEL) {
            edits.push({ x, y, z, stack });
            z++;
            stack = [...ctx.stackAt(x, y, z)];
            used = 0;
          }
          stack.push(tile);
          used += size;
        }
        edits.push({ x, y, z, stack });
      }
    }
    return { ok: true, edits };
  },
};
