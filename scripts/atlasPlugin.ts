import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Plugin } from "vite";

const ID = "virtual:atlas";
const RESOLVED = `\0${ID}`;
const CACHE = "node_modules/.cache/atlas";

/** The atlas changes with the tree, the tiles, their art and the script that draws it. */
function inputsHash(): string {
  const hash = createHash("sha256");
  for (const file of ["data/world.json", "data/tiles.json", "scripts/build-atlas.ts"]) {
    hash.update(readFileSync(file));
  }
  for (const file of readdirSync("data/tilesets").sort()) {
    hash.update(file).update(readFileSync(join("data/tilesets", file)));
  }
  return hash.digest("hex").slice(0, 16);
}

/**
 * Serves `virtual:atlas`. Building the map takes about a minute, so a build is
 * kept in `node_modules/.cache` under a hash of its inputs and made again only
 * when one of them changes. The build runs under Bun, as every map build does.
 */
export function atlasPlugin(): Plugin {
  let command: "build" | "serve" = "serve";
  return {
    name: "rune-isle-atlas",
    configResolved(config) {
      command = config.command;
    },
    resolveId(id) {
      return id === ID ? RESOLVED : undefined;
    },
    load(id) {
      if (id !== RESOLVED) return undefined;
      const dir = join(CACHE, inputsHash());
      if (!existsSync(join(dir, "atlas.json"))) {
        execFileSync("bun", ["--smol", "scripts/build-atlas.ts", "--out", dir], {
          stdio: "inherit",
        });
      }
      const atlas = readFileSync(join(dir, "atlas.json"), "utf8");
      const png = readFileSync(join(dir, "surface.png"));
      const url =
        command === "build"
          ? `import.meta.ROLLUP_FILE_URL_${this.emitFile({ type: "asset", name: "surface.png", source: png })}`
          : JSON.stringify(`data:image/png;base64,${png.toString("base64")}`);
      return `export const atlas = ${atlas};\nexport const surfaceUrl = ${url};\n`;
    },
  };
}
