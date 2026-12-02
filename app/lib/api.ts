import { treaty } from "@elysiajs/eden";
import type { Api } from "../../server/api";
import type { DeathRecord } from "../../server/deaths";
import type { FeedbackEntry } from "../../server/feedback";
import type { SpriteEditSummary } from "../../server/spriteEdits";
import type { MaintenanceState } from "../../server/maintenance";
import type { PlayerEntry } from "../../server/world";
import type { RealmState } from "../../server/realm";
import type { CharacterSheet } from "../../server/GameServer";
import type { TileDef, TilesetDef } from "./types";
import { TILESET_VERSION_PARAM } from "./dataStore";
import { BOARD_CHUNK_SEPARATOR, type BoardOutline } from "./boardView";
import type { LevelRange } from "./view";
import type { ChangedChunk } from "./mapData";

/**
 * Uses `window.location.origin`, not the bare host: Eden prefixes a bare
 * host with `https://` unless it is loopback, which would call an HTTP dev
 * server over HTTPS.
 */
const client = treaty<Api>(typeof window === "undefined" ? "localhost" : window.location.origin);

function unwrap<T>(response: { data: T | null; error: unknown }): T {
  if (response.error) {
    throw new Error(
      `Request failed: ${JSON.stringify((response.error as { value?: unknown })?.value ?? response.error)}`,
    );
  }
  return response.data as T;
}

export async function fetchBootstrap(): Promise<{
  tiles: TileDef[];
  tilesets: TilesetDef[];
  statuses: unknown[];
}> {
  const result = unwrap(await client.api.bootstrap.get());
  return {
    tiles: result.tiles as TileDef[],
    tilesets: result.tilesets as TilesetDef[],
    statuses: result.statuses as unknown[],
  };
}

export async function fetchTiles(): Promise<TileDef[]> {
  return unwrap(await client.api.tiles.get()).tiles as TileDef[];
}

export async function fetchStatuses(): Promise<unknown[]> {
  return unwrap(await client.api.statuses.get()).statuses;
}

export async function fetchTraits(): Promise<unknown[]> {
  return unwrap(await client.api.traits.get()).traits;
}

export async function fetchTilesets(): Promise<TilesetDef[]> {
  return unwrap(await client.api.tilesets.get()).tilesets as TilesetDef[];
}

export async function fetchMapText(): Promise<string> {
  return unwrap(await client.api.map.get()).map;
}

export async function saveTiles(tiles: TileDef[]): Promise<void> {
  unwrap(await client.api.tiles.post({ tiles }));
}

export async function saveStatuses(statuses: unknown[]): Promise<void> {
  unwrap(await client.api.statuses.post({ statuses }));
}

export async function saveTraits(traits: unknown[]): Promise<void> {
  unwrap(await client.api.traits.post({ traits }));
}

/** `editable` is false on a deployed world, whose tree comes only from its image. */
export async function fetchBoardOutline(): Promise<BoardOutline> {
  return unwrap(await client.api.board.get());
}

export async function fetchBoardChunks(
  chunkKeys: readonly string[],
  levels: LevelRange,
): Promise<ChangedChunk[]> {
  const query = { chunks: chunkKeys.join(BOARD_CHUNK_SEPARATOR), from: levels.z0, to: levels.z1 };
  return unwrap(await client.api.board.chunks.get({ query })).chunks;
}

export async function fetchTree(): Promise<{ tree: string | null; editable: boolean }> {
  return unwrap(await client.api.tree.get());
}

/** Resolves once the world plays the map the tree builds, which on a whole island takes a while. */
export async function saveTree(tree: string): Promise<{ replaced: boolean; tree: string }> {
  return unwrap(await client.api.tree.post({ tree }));
}

export async function saveTilesets(tilesets: TilesetDef[]): Promise<void> {
  unwrap(await client.api.tilesets.post({ tilesets }));
}

export async function uploadTileset(file: File, name: string): Promise<void> {
  unwrap(await client.api.tilesets({ file: name }).post({ file }));
}

export async function uploadTilesetBytes(name: string, bytes: Uint8Array): Promise<void> {
  await uploadTileset(new File([bytes as BlobPart], name, { type: "image/png" }), name);
}

export async function fetchSpriteEdits(file?: string): Promise<SpriteEditSummary[]> {
  return unwrap(await client.api["sprite-edits"].get({ query: { file } })).edits;
}

export function spriteEditUrl(id: number): string {
  return `/api/sprite-edits/${id}`;
}

export async function saveSpriteEdit(
  file: string,
  png: Uint8Array,
  note: string,
): Promise<SpriteEditSummary> {
  const sent = new File([png as BlobPart], file, { type: "image/png" });
  return unwrap(await client.api["sprite-edits"].post({ file, note, png: sent })).edit;
}

export async function fetchMaintenance(): Promise<MaintenanceState | null> {
  return unwrap(await client.api.maintenance.get()).maintenance;
}

export async function fetchRealm(): Promise<RealmState> {
  return unwrap(await client.api.realm.get());
}

export async function saveMaintenance(
  on: boolean,
  message: string | null,
): Promise<MaintenanceState | null> {
  return unwrap(await client.api.maintenance.post({ on, message })).maintenance;
}

export async function fetchFeedback(): Promise<FeedbackEntry[]> {
  return unwrap(await client.api.feedback.get()).entries;
}

export async function fetchPlayers(): Promise<PlayerEntry[]> {
  return unwrap(await client.api.players.get()).players;
}

export async function fetchPlayer(characterId: string): Promise<{
  player: PlayerEntry;
  sheet: CharacterSheet;
  deaths: DeathRecord[];
  kills: DeathRecord[];
}> {
  return unwrap(await client.api.players({ characterId }).get());
}

/**
 * A versioned URL is cached for good, so a sheet that changes is fetched under a
 * new URL. Without a version the response may be cached for hours by the CDN in
 * front of the server, so an unversioned caller should fetch with `cache: "no-cache"`.
 */
export function tilesetUrl({ file, version }: Pick<TilesetDef, "file" | "version">): string {
  const path = `/api/tilesets/${encodeURIComponent(file)}`;
  return version === undefined ? path : `${path}?${TILESET_VERSION_PARAM}=${version}`;
}
