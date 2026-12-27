import type { StillModel, StillModels } from "./format";

/** The models of things that stay put, each file written by `bun run bake:stills`. */
export async function loadStillModels(): Promise<StillModels> {
  const [items, ...files] = await Promise.all([
    import("./items.json"),
    import("./props.json"),
    import("./buildings.json"),
    import("./plants.json"),
    import("./rocks.json"),
  ]);
  const loose = Object.entries(items.default as unknown as StillModels).map(
    ([id, model]): [string, StillModel] => [id, { ...model, loose: true }],
  );
  return Object.assign(Object.fromEntries(loose), ...files.map((file) => file.default));
}
