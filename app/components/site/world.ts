import { useEffect, useState } from "react";
import type { RealmState } from "../../../server/realm";
import { PLAYER_TILE_ID } from "../../game/constants";
import { fetchBootstrap, fetchRealm } from "../../lib/api";
import { type CatalogueEntry, catalogueEntries } from "../../lib/itemCatalogue";
import { statusesById } from "../../lib/status";
import type { TileDef, TilesetDef } from "../../lib/types";
import { bestiaryOf, type Creature } from "./bestiary";

export type World = {
  tiles: TileDef[];
  tilesById: Map<string, TileDef>;
  tilesets: TilesetDef[];
  creatures: Creature[];
  items: CatalogueEntry[];
};

let loading: Promise<World> | null = null;

/**
 * The tiles the world is playing, read once per tab: the bestiary and the
 * catalogue both come from them, and moving between their pages should not
 * fetch the whole catalogue again.
 */
export function loadWorld(): Promise<World> {
  loading ??= fetchBootstrap().then(
    ({ tiles, tilesets, statuses }) => {
      const statusDefs = statusesById(statuses);
      return {
        tiles,
        tilesById: new Map(tiles.map((tile) => [tile.id, tile])),
        tilesets,
        creatures: bestiaryOf(tiles, statusDefs),
        items: catalogueEntries(tiles, statusDefs, PLAYER_TILE_ID),
      };
    },
    (error: unknown) => {
      loading = null;
      throw error;
    },
  );
  return loading;
}

const REALM_REFRESH_MS = 30_000;

/**
 * The public pages are prerendered, so the realm is fetched once the page is
 * in a tab, and again every half minute while the tab is visible.
 */
export function useRealm(): RealmState | null {
  const [realm, setRealm] = useState<RealmState | null>(null);
  useEffect(() => {
    let live = true;
    const load = () => {
      if (document.hidden) return;
      fetchRealm().then(
        (state) => live && setRealm(state),
        () => {},
      );
    };
    load();
    const timer = setInterval(load, REALM_REFRESH_MS);
    document.addEventListener("visibilitychange", load);
    return () => {
      live = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, []);
  return realm;
}
