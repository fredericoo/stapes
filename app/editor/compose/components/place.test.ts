import { describe, expect, it } from "vitest";
import { buildTree, frame, land, node } from "../testTree";
import { placesOf } from "./place";

describe("place", () => {
  it("names the middle of its frame in map cells, wherever its parent puts it, and skips hidden ones", () => {
    const town = node(
      "group",
      {},
      {
        frame: frame(20, 10, 20, 12),
        children: [
          node("place", { name: "The camp", kind: "town" }, { frame: frame(2, 2, 10, 6) }),
          node("place", { name: "Secret" }, { frame: frame(0, 0, 4, 4), hidden: true }),
        ],
      },
    );
    const built = buildTree(land({ w: 60, h: 40 }, [town]));

    expect(placesOf(built.layout)).toEqual([{ name: "The camp", kind: "town", x: 27, y: 15 }]);
  });
});
