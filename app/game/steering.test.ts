import { describe, expect, it } from "vitest";
import { OCTANTS } from "../lib/types";
import { steer } from "./steering";

const NORTH_UP = 0;
const ISOMETRIC = -1;

describe("steer", () => {
  const best = (held: Parameters<typeof steer>[0], turn: number) => steer(held, turn).at(-1);

  it("asks for nothing when nothing is held", () => {
    expect(steer([], NORTH_UP)).toEqual([]);
  });

  it("walks the way the newer of two opposite keys points", () => {
    expect(best(["n", "s"], NORTH_UP)).toBe("s");
  });

  it("still finds the diagonal past an opposite key", () => {
    expect(best(["e", "n", "s"], NORTH_UP)).toBe("se");
  });

  it("slides along a wall from a diagonal on the pad", () => {
    expect(steer(["sw"], NORTH_UP)).toEqual(["s", "w", "sw"]);
  });

  it("turns every direction on the screen an eighth back for the isometric camera", () => {
    expect(OCTANTS.map((way) => best([way], ISOMETRIC))).toEqual([
      "nw",
      "n",
      "ne",
      "e",
      "se",
      "s",
      "sw",
      "w",
    ]);
  });

  it("walks two keys straight along the grid under the isometric camera", () => {
    expect(best(["n", "e"], ISOMETRIC)).toBe("n");
    expect(best(["s", "e"], ISOMETRIC)).toBe("e");
  });
});
