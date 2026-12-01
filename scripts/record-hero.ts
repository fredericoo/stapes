/**
 * Records the landing page's `hero.webm`, `hero.mp4` and `hero.jpg` into
 * `app/components/home/media/` from `/admin/play`: a walk through town with the
 * labels hidden. Run under Node, not Bun: under Bun, Playwright's request
 * context fails to parse the sign-in cookie.
 */
import { chromium } from "@playwright/test";
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ADMIN_PASSWORD, ADMIN_USERNAME } from "../e2e/accounts.ts";
import { chromiumPath } from "./chromium-path";

/** Hour of day. Daylight is flat from 09:00 to 16:00 (`app/lib/clock.ts`). */
const TIME = "13:00";
/** Where the walk starts: the west end of the main road. */
const START = "/goto -34 0 0";
/**
 * Keys to hold and for how long, in milliseconds of video, at one tile per
 * 200 ms: east along the main road to x = 3, north to y = -19, east again.
 */
const ROUTE: [key: string | null, ms: number][] = [
  [null, 800],
  ["ArrowRight", 7400],
  ["ArrowUp", 3800],
  ["ArrowRight", 3000],
  [null, 600],
];
/**
 * Page time per real time while recording. Software WebGL draws 6 to 16 frames a
 * second here, so the page and its workers run slower and the frames are
 * retimed by the same factor when encoded.
 */
const SLOW = 0.1;
/**
 * CSS pixels per world pixel. The canvas must be a whole multiple of the view,
 * or the browser resamples the pixel art before it is recorded.
 */
const SCALE = 3;
/** Side of the play view in world pixels. @see app/render/viewport.ts */
const VIEW_PX = 184;
/** Height of the chat bar under the canvas on `/admin/play`. */
const CHAT_BAR_PX = 48;
const FPS = 30;

const OUT_DIR = join(import.meta.dirname, "..", "app", "components", "home", "media");

const base = process.argv[2];
if (!base) {
  console.error("usage: node scripts/record-hero.ts <client url, as printed by bun dev>");
  process.exit(1);
}

/**
 * Page and workers scale time from one shared epoch, so their `Date.now`
 * readings agree. The simulation runs in a worker and would otherwise move at
 * real speed while the page draws it slowed.
 */
const epoch = Date.now();
const timePatch = `(() => {
  const F = ${SLOW}, E = ${epoch};
  const realDate = Date.now.bind(Date), pn = performance.now.bind(performance);
  const v = () => pn() * F;
  performance.now = v;
  Date.now = () => Math.floor(E + (realDate() - E) * F);
  if (self.requestAnimationFrame) {
    const raf = self.requestAnimationFrame.bind(self);
    self.requestAnimationFrame = (cb) => raf(() => cb(v()));
  }
  const st = self.setTimeout.bind(self), si = self.setInterval.bind(self);
  self.setTimeout = (fn, ms = 0, ...a) => st(fn, (Number(ms) || 0) / F, ...a);
  self.setInterval = (fn, ms = 0, ...a) => si(fn, (Number(ms) || 0) / F, ...a);
})();`;
/**
 * The worker loads the patch as a static import ahead of its own module. A
 * dynamic `import()` would register the worker's message handler late, and the
 * messages the page sends first would be dropped.
 */
const pagePatch = `${timePatch}
(() => {
  const patch = ${JSON.stringify(timePatch)};
  const NativeWorker = window.Worker;
  window.Worker = function (url, opts) {
    const abs = new URL(String(url), location.href).href;
    const patchUrl = URL.createObjectURL(new Blob([patch], { type: "text/javascript" }));
    const src = opts && opts.type === "module"
      ? "import " + JSON.stringify(patchUrl) + ";\\nimport " + JSON.stringify(abs) + ";"
      : patch + "\\nimportScripts(" + JSON.stringify(abs) + ");";
    return new NativeWorker(URL.createObjectURL(new Blob([src], { type: "text/javascript" })), opts);
  };
})();`;

/** Real milliseconds for `ms` of page time. */
const real = (ms: number) => ms / SLOW;

const browser = await chromium.launch({
  executablePath: chromiumPath(),
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
await mkdir(OUT_DIR, { recursive: true });
const frameDir = await mkdtemp(join(tmpdir(), "stapes-hero-"));
try {
  const context = await browser.newContext({
    viewport: { width: 1000 + VIEW_PX * SCALE, height: VIEW_PX * SCALE + CHAT_BAR_PX },
  });
  await context.addInitScript({ content: pagePatch });
  const page = await context.newPage();

  const signIn = await page.request.post(new URL("/api/auth/sign-in/username", base).href, {
    data: { username: ADMIN_USERNAME, password: ADMIN_PASSWORD },
  });
  if (!signIn.ok()) throw new Error(`signing in failed: ${signIn.status()}`);
  await page.goto(new URL("/admin/play", base).href, { waitUntil: "load", timeout: real(60_000) });
  await page
    .locator('[data-world-status="live"]')
    .waitFor({ state: "attached", timeout: real(60_000) });
  await page.waitForTimeout(real(2000));

  const chat = page.getByPlaceholder("Say something");
  for (const command of [`/time ${TIME}`, START]) {
    await chat.fill(command);
    await chat.press("Enter");
    await page.waitForTimeout(real(500));
  }
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.addStyleTag({ content: ".world-label-layer { visibility: hidden !important; }" });
  await page.mouse.move(1, 1);
  await page.waitForTimeout(real(5000));

  const box = await page.locator("canvas").first().boundingBox();
  if (!box || box.width !== VIEW_PX * SCALE || box.height !== VIEW_PX * SCALE) {
    throw new Error(`the canvas is ${box?.width}x${box?.height}, not ${VIEW_PX * SCALE} square`);
  }

  const cdp = await context.newCDPSession(page);
  const frames: { file: string; at: number }[] = [];
  cdp.on("Page.screencastFrame", (frame) => {
    const file = join(frameDir, `${String(frames.length).padStart(5, "0")}.jpg`);
    frames.push({ file, at: frame.metadata.timestamp ?? Date.now() / 1000 });
    void writeFile(file, Buffer.from(frame.data, "base64"));
    void cdp.send("Page.screencastFrameAck", { sessionId: frame.sessionId }).catch(() => {});
  });
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 100 });
  for (const [key, ms] of ROUTE) {
    if (key) await page.keyboard.down(key);
    await page.waitForTimeout(real(ms));
    if (key) await page.keyboard.up(key);
  }
  await cdp.send("Page.stopScreencast");
  await page.waitForTimeout(500);

  const seconds = (frames.at(-1)!.at - frames[0]!.at) * SLOW;
  console.log(`${frames.length} frames over ${seconds.toFixed(1)}s of page time`);
  if (frames.length / seconds < FPS * 0.8) {
    console.warn(
      `only ${(frames.length / seconds).toFixed(1)} fps: lower SLOW for a smoother video`,
    );
  }

  const list = frames
    .map((frame, i) => {
      const next = frames[i + 1]?.at ?? frame.at + 1 / FPS / SLOW;
      return `file '${frame.file}'\nduration ${((next - frame.at) * SLOW).toFixed(4)}`;
    })
    .join("\n");
  const listFile = join(frameDir, "frames.txt");
  await writeFile(listFile, `ffconcat version 1.0\n${list}\n`);

  const crop = `crop=${box.width}:${box.height}:${box.x}:${box.y}`;
  const upscale = `scale=iw*2:ih*2:flags=neighbor`;
  const ffmpeg = (args: string[]) =>
    new Promise<void>((resolve, reject) => {
      const run = spawn("ffmpeg", ["-y", "-loglevel", "error", ...args], { stdio: "inherit" });
      run.on("error", reject);
      run.on("exit", (code) =>
        code === 0 ? resolve() : reject(new Error(`ffmpeg ${args.join(" ")} failed`)),
      );
    });
  const frameInput = ["-f", "concat", "-safe", "0", "-i", listFile];
  /**
   * The frames are JPEGs, which are full range, and ffmpeg carries that range
   * into the video unless told otherwise. A full-range VP9 stream failed to
   * decode in Chromium on macOS, so both videos are converted to limited range.
   */
  const video = ["-vf", `${crop},${upscale},scale=out_range=tv,fps=${FPS}`, "-an"];
  /** VP9 as well as H.264, because Playwright's open-source Chromium cannot decode H.264. */
  await ffmpeg([
    ...frameInput,
    ...video,
    ..."-c:v libx264 -preset slow -crf 24 -pix_fmt yuv420p -movflags +faststart".split(" "),
    join(OUT_DIR, "hero.mp4"),
  ]);
  await ffmpeg([
    ...frameInput,
    ...video,
    ..."-c:v libvpx-vp9 -crf 34 -b:v 0 -row-mt 1 -pix_fmt yuv420p".split(" "),
    join(OUT_DIR, "hero.webm"),
  ]);
  await ffmpeg([
    "-i",
    frames[0]!.file,
    "-vf",
    `${crop},${upscale}`,
    "-q:v",
    "3",
    join(OUT_DIR, "hero.jpg"),
  ]);
  console.log(`wrote hero.webm, hero.mp4 and hero.jpg to ${OUT_DIR}`);
} finally {
  await browser.close();
  await rm(frameDir, { recursive: true, force: true });
}
