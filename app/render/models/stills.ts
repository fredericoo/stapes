import type { StillModels } from "./format";

/** The models of things that stay put, each file written by `bun run bake:stills`. */
export async function loadStillModels(): Promise<StillModels> {
  const files = await Promise.all([
    import("./props.json"),
    import("./items.json"),
    import("./buildings.json"),
    import("./plants.json"),
    import("./rocks.json"),
  ]);
  return Object.assign({}, ...files.map((file) => file.default)) as StillModels;
}
