import { describe, expect, it } from "vitest";
import { buildTree, frame, land, node, reach, sketch } from "../testTree";

const SIZE = { w: 20, h: 12 };
const TERRACE = { x: 8, y: 5 };

describe("pillars", () => {
  const built = buildTree(
    land(SIZE, [
      node("hill", { terrace: 0, plan: ["", "11", "11", "11"] }, { frame: frame(8, 4, 2, 4) }),
      node(
        "pillars",
        { whole: ["", "..1"], broken: ["", "", "", "..1"], cracked: 0 },
        { frame: frame(8, 4, 3, 4) },
      ),
    ]),
  );
  const reached = [...reach(built, TERRACE).values()];

  it("is stood on at the top of a whole pillar", () => {
    expect(
      reached.some((c) => c.x === 10 && c.y === 5 && c.z === 1),
      sketch(built),
    ).toBe(true);
  });

  it("is not stood on at the end of a broken one", () => {
    expect(
      reached.some((c) => c.x === 10 && c.y === 7),
      sketch(built),
    ).toBe(false);
  });
});
