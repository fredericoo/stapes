import { describe, expect, it } from "vitest";
import { type LayerId, LAYERS, idsOn } from "../../lib/humanParts";
import {
  DEFAULT_LOOK,
  HAIR_COLOUR_NAMES,
  type HumanLook,
  SKIN_TONE_NAMES,
} from "../../lib/humanSprite";
import { NUMBERS_PER_PART } from "./format";
import { humanModel } from "./human";

const wearing = (layer: LayerId, id: string): HumanLook => ({
  ...DEFAULT_LOOK,
  parts: { ...DEFAULT_LOOK.parts, [layer]: id },
});

const LOOKS: [string, HumanLook][] = [
  ...LAYERS.flatMap(({ id }) =>
    idsOn(id).map((part): [string, HumanLook] => [`${id} ${part}`, wearing(id, part)]),
  ),
  ...SKIN_TONE_NAMES.map((skin): [string, HumanLook] => [
    `${skin} skin`,
    { ...DEFAULT_LOOK, skin },
  ]),
  ...HAIR_COLOUR_NAMES.map((hair): [string, HumanLook] => [
    `${hair} hair`,
    { ...DEFAULT_LOOK, hair },
  ]),
];

const DOOR_HEIGHT_PX = 8;

describe("humanModel", () => {
  it.each(LOOKS)("draws %s in palette colours, with the same parts in every pose", (_, look) => {
    const { paints, parts, poses } = humanModel(look);

    expect(paints.flat().every((index) => index >= 0)).toBe(true);
    for (const pose of poses) expect(pose).toHaveLength(parts.length * NUMBERS_PER_PART);
  });

  it("draws a bareheaded person no taller than a door", () => {
    const { parts, poses, standing } = humanModel(DEFAULT_LOOK);
    const pose = poses[standing[0]!]!;
    const tops = parts.map(({ shape }, i) => {
      const [, , up, radius, , , endUp, endRadius] = pose.slice(i * NUMBERS_PER_PART);
      return shape === 1 ? Math.max(up! + radius!, endUp! + endRadius!) : up! + endUp!;
    });

    expect(Math.max(...tops)).toBeLessThanOrEqual(DOOR_HEIGHT_PX);
  });
});
