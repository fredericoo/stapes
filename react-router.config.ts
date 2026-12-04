import type { Config } from "@react-router/dev/config";

export default {
  ssr: false,
  /**
   * The public pages are written out as HTML so they are not blank before the
   * bundle runs. A single creature or item is not: its page needs the tiles the
   * world is playing, which only a tab can ask for. Every other route hydrates from `__spa-fallback.html`,
   * which `server/clientBundle.ts` falls back to.
   */
  prerender: ["/", "/map", "/bestiary", "/ledger", "/items", "/changelog"],
} satisfies Config;
