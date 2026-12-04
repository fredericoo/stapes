import { spawn } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { chromium } from "@playwright/test";
import { PNG } from "pngjs";
import { ADMIN_PASSWORD, ADMIN_USERNAME } from "../e2e/accounts.ts";
import type { SceneDriver } from "../app/components/sceneDriver";
import { PLAYER_TILE_ID } from "../app/game/constants";
import { isSpanPart } from "../app/lib/footprint";
import type { Scene, SceneCells } from "../app/lib/scene";
import { getFrames } from "../app/lib/tileResolve";
import { cycleMs, normalizeTiles, resolveActor, type PlacedTile } from "../app/lib/types";
import { FLOW_PERIOD } from "../app/lib/waterFlow";
import { buildWorldMap } from "../server/worldMap";
import { chromiumPath } from "./chromium-path";

const USAGE = `bun run record:spawn --url <client origin, as printed by bun dev>

Records the landing page's background into app/components/site/media/: the
island around the spawn point, drawn by /admin/scene, for exactly one loop of
every colour cycle and animation in view, so the video repeats without a seam.`;

/** Cells either side of the spawn point; enough to fill the view at ZOOM. */
const REACH_X = 34;
const REACH_Y = 26;
/** Screen pixels per art pixel while recording. The video is then doubled. */
const ZOOM = 3;
const VIEW = { width: 960, height: 540 };
const TIME = "13:00";
/**
 * Frames are drawn on a fixed grid rather than at each change, because every
 * placed animation starts at its own offset. 40 ms is 25 frames a second.
 */
const STEP_MS = 40;
const MAX_LOOP_MS = 90_000;
const OUT_DIR = join(import.meta.dirname, "..", "app", "components", "site", "media");
/** Software GL, so the picture is the same with or without a GPU. */
const HEADLESS_GL_ARGS = [
  "--use-gl=angle",
  "--use-angle=swiftshader",
  "--enable-unsafe-swiftshader",
];

const { values } = parseArgs({
  options: { url: { type: "string" }, help: { type: "boolean" } },
});
if (values.help || !values.url) {
  console.log(USAGE);
  process.exit(values.help ? 0 : 1);
}

const tilesText = await readFile("data/tiles.json", "utf8");
const tiles = normalizeTiles(JSON.parse(tilesText) as unknown[]);
const tilesById = Object.fromEntries(tiles.map((tile) => [tile.id, tile]));
const built = JSON.parse(
  buildWorldMap(await readFile("data/world.json", "utf8"), tilesText).text,
) as {
  levels: Record<string, Record<string, PlacedTile[]>>;
};

let spawnAt: [number, number, number] | null = null;
for (const [z, level] of Object.entries(built.levels)) {
  for (const [key, stack] of Object.entries(level)) {
    if (!stack.some((placed) => placed.tileId === PLAYER_TILE_ID)) continue;
    const [x, y] = key.split(",").map(Number) as [number, number];
    spawnAt = [x, y, Number(z)];
  }
}
if (!spawnAt) throw new Error(`data/world.json places no "${PLAYER_TILE_ID}" tile to spawn on`);
const [sx, sy, sz] = spawnAt;

/**
 * Bodies are left out: a creature in a scene stands still in one pose, and its
 * walk would not loop with the water anyway.
 */
const cells: SceneCells[] = [];
const loops = new Map<number, string>();
for (const [z, level] of Object.entries(built.levels)) {
  for (const [key, stack] of Object.entries(level)) {
    const [x, y] = key.split(",").map(Number) as [number, number];
    if (Math.abs(x - sx) > REACH_X || Math.abs(y - sy) > REACH_Y) continue;
    const kept = stack.filter((placed) => {
      const def = tilesById[placed.tileId];
      return def && !isSpanPart(placed) && def.kind !== "battler" && !resolveActor(def);
    });
    if (kept.length === 0) continue;
    for (const placed of kept) {
      const def = tilesById[placed.tileId]!;
      const frames = getFrames(def, {
        ...(placed.direction ? { direction: placed.direction } : {}),
        ...(placed.variant ? { variant: placed.variant } : {}),
      });
      if (frames && frames.length > 1) {
        loops.set(cycleMs(frames), placed.tileId);
      }
      const cycle = def.colorCycle;
      if (cycle) {
        loops.set(
          Math.round((cycle.msPerCycle * FLOW_PERIOD) / cycle.cellsPerCycle),
          placed.tileId,
        );
      }
    }
    cells.push({
      at: [x, y, Number(z)],
      tiles: kept.map((placed) => ({
        tile: placed.tileId,
        ...(placed.direction ? { facing: placed.direction } : {}),
        ...(placed.variant ? { variant: placed.variant } : {}),
        ...(placed.count && placed.count > 1 ? { count: placed.count } : {}),
        ...(placed.foot ? { foot: placed.foot } : {}),
      })),
    });
  }
}

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
const lcm = (a: number, b: number) => (a * b) / gcd(a, b);
/**
 * The video is as long as every loop in view takes to line up again. When that
 * runs past `MAX_LOOP_MS`, the shortest loops are dropped from the sum first:
 * a flame's two frames repeating out of step at the seam cannot be seen, and
 * the waves and the foam can.
 */
const periods = [...loops.keys()].sort((a, b) => b - a);
while (periods.length > 1 && periods.reduce(lcm, STEP_MS) > MAX_LOOP_MS) {
  const dropped = periods.pop()!;
  console.warn(`${loops.get(dropped)} (${dropped} ms) will not loop exactly`);
}
const loopMs = periods.reduce(lcm, STEP_MS);
const frameCount = loopMs / STEP_MS;
console.log(
  `spawn ${sx},${sy},${sz}: ${cells.length} cells, ${frameCount} frames over ${loopMs} ms`,
);

const scene: Scene = { cells, look: [sx, sy, sz], zoom: ZOOM, time: TIME, clockMs: 0 };
type SceneWindow = { __scene?: SceneDriver };

await mkdir(OUT_DIR, { recursive: true });
const frameDir = await mkdtemp(join(tmpdir(), "stapes-spawn-"));
const browser = await chromium.launch({ executablePath: chromiumPath(), args: HEADLESS_GL_ARGS });
try {
  const page = await browser.newPage({ baseURL: values.url, viewport: VIEW });
  await page.goto("/");
  /** Signed in from inside the page, as `scripts/scene.ts` does and for the same reason. */
  const status = await page.evaluate(
    (credentials) =>
      fetch("/api/auth/sign-in/username", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(credentials),
      }).then((response) => response.status),
    { username: ADMIN_USERNAME, password: ADMIN_PASSWORD },
  );
  if (status !== 200) throw new Error(`signing in as ${ADMIN_USERNAME}: ${status}`);
  await page.goto("/admin/scene", { waitUntil: "networkidle" });
  await page.waitForFunction(() => (window as SceneWindow).__scene != null);
  await page.evaluate(
    (s) => (window as SceneWindow).__scene!.render(s, { timeoutMs: 600_000 }),
    scene,
  );

  const canvas = page.locator("canvas");
  for (let i = 0; i <= frameCount; i++) {
    await page.evaluate((ms) => (window as SceneWindow).__scene!.clock(ms), i * STEP_MS);
    await canvas.screenshot({ path: join(frameDir, `${String(i).padStart(4, "0")}.png`) });
  }

  /** The frame one loop on is drawn only to check that it is the first frame again. */
  const [first, again] = await Promise.all(
    ["0000.png", `${String(frameCount).padStart(4, "0")}.png`].map((file) =>
      readFile(join(frameDir, file)),
    ),
  );
  const seam = differingBox(PNG.sync.read(first!), PNG.sync.read(again!));
  if (seam) console.warn(`one loop on, the picture differs in ${seam}`);
  await rm(join(frameDir, `${String(frameCount).padStart(4, "0")}.png`));

  const input = ["-framerate", String(1000 / STEP_MS), "-i", join(frameDir, "%04d.png")];
  const video = ["-vf", "scale=iw*2:ih*2:flags=neighbor,scale=out_range=tv", "-an"];
  await ffmpeg([
    ...input,
    ...video,
    ..."-c:v libx264 -preset slow -crf 22 -pix_fmt yuv420p -movflags +faststart".split(" "),
    join(OUT_DIR, "spawn.mp4"),
  ]);
  /** VP9 as well as H.264, because Playwright's open-source Chromium cannot decode H.264. */
  await ffmpeg([
    ...input,
    ...video,
    ..."-c:v libvpx-vp9 -crf 32 -b:v 0 -row-mt 1 -pix_fmt yuv420p".split(" "),
    join(OUT_DIR, "spawn.webm"),
  ]);
  await ffmpeg([
    "-i",
    join(frameDir, "0000.png"),
    "-vf",
    "scale=iw*2:ih*2:flags=neighbor",
    "-q:v",
    "3",
    join(OUT_DIR, "spawn.jpg"),
  ]);
  console.log(`wrote spawn.mp4, spawn.webm and spawn.jpg to ${OUT_DIR}`);
} finally {
  await browser.close();
  await rm(frameDir, { recursive: true, force: true });
}

function differingBox(a: PNG, b: PNG): string | null {
  let count = 0;
  let [minX, minY, maxX, maxY] = [Infinity, Infinity, -1, -1];
  for (let y = 0; y < a.height; y++) {
    for (let x = 0; x < a.width; x++) {
      const i = (y * a.width + x) * 4;
      if (a.data.readUInt32BE(i) === b.data.readUInt32BE(i)) continue;
      count++;
      [minX, minY, maxX, maxY] = [
        Math.min(minX, x),
        Math.min(minY, y),
        Math.max(maxX, x),
        Math.max(maxY, y),
      ];
    }
  }
  return count === 0 ? null : `${count} pixels between (${minX}, ${minY}) and (${maxX}, ${maxY})`;
}

function ffmpeg(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const run = spawn("ffmpeg", ["-y", "-loglevel", "error", ...args], { stdio: "inherit" });
    run.on("error", reject);
    run.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg failed`))));
  });
}
