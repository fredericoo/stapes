import { existsSync } from "node:fs";
import { chromium } from "@playwright/test";

const PREINSTALLED = "/opt/pw-browsers/chromium";

/**
 * The browser to launch: `CHROMIUM_PATH` when it is set, else the one the
 * repo's Playwright expects, else the cloud container's preinstalled build,
 * which is a different Playwright revision from the one in `bun.lock`.
 * Undefined lets Playwright report its own missing-browser error.
 */
export function chromiumPath(): string | undefined {
  if (process.env.CHROMIUM_PATH) return process.env.CHROMIUM_PATH;
  if (existsSync(chromium.executablePath())) return undefined;
  return existsSync(PREINSTALLED) ? PREINSTALLED : undefined;
}
