import { describe, expect, it } from "vitest";
import { directionAt } from "./DirectionPad";

const FAR = 100;
const DEAD_ZONE = 8;

describe("directionAt", () => {
  it("reads the four cardinals", () => {
    expect(directionAt(0, -FAR)).toBe("n");
    expect(directionAt(0, FAR)).toBe("s");
    expect(directionAt(FAR, 0)).toBe("e");
    expect(directionAt(-FAR, 0)).toBe("w");
  });

  it("reads the four diagonals", () => {
    expect(directionAt(FAR, -FAR)).toBe("ne");
    expect(directionAt(FAR, FAR)).toBe("se");
    expect(directionAt(-FAR, FAR)).toBe("sw");
    expect(directionAt(-FAR, -FAR)).toBe("nw");
  });

  it("gives each direction an eighth of the pad", () => {
    const at = (degrees: number) => {
      const radians = (degrees * Math.PI) / 180;
      return directionAt(Math.sin(radians) * FAR, -Math.cos(radians) * FAR);
    };
    expect([-22, 22].map(at)).toEqual(["n", "n"]);
    expect([23, 67].map(at)).toEqual(["ne", "ne"]);
    expect([-23, -67].map(at)).toEqual(["nw", "nw"]);
    expect([158, 202].map(at)).toEqual(["s", "s"]);
  });

  it("ignores a thumb resting in the middle", () => {
    expect(directionAt(0, 0)).toBeNull();
    expect(directionAt(DEAD_ZONE - 1, 0)).toBeNull();
    expect(directionAt(0, -(DEAD_ZONE - 1))).toBeNull();
  });

  it("steers as soon as the thumb clears the dead zone", () => {
    expect(directionAt(0, -DEAD_ZONE)).toBe("n");
    expect(directionAt(DEAD_ZONE, 0)).toBe("e");
  });
});
