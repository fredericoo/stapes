import { Elysia, t } from "elysia";
import { serializeMap } from "../app/lib/mapData";
import { BOARD_CHUNK_SEPARATOR } from "../app/lib/boardView";
import { MAX_LEVEL, MIN_LEVEL } from "../app/lib/types";
import { parseMapDoc } from "../app/editor/compose/doc";
import { readPngSize } from "../app/lib/png";
import { TILESET_VERSION_PARAM, isTilesetFileName } from "../app/lib/dataStore";
import { MAX_SPRITE_PNG_BYTES, decodePng, refusalOfEdit, type Sheet } from "../app/lib/spriteSheet";
import { readAppearance, type HumanAppearance } from "../app/lib/humanSprite";
import { untar } from "./untar";
import { PROTOCOL_VERSION } from "../app/net/protocol";
import { viewerOf, type Viewer } from "./auth";
import { claimGuest, startGuest } from "./guests";
import type { World } from "./world";
import type { ClientBundle } from "./clientBundle";
import type { Config } from "./config";
import { MAINTENANCE_MESSAGE_MAX_LENGTH } from "./maintenance";
import { memoryReading } from "./memory";
import {
  FEEDBACK_PER_WINDOW,
  FEEDBACK_WINDOW_MS,
  MAX_FEEDBACK_CONTEXT_BYTES,
  MAX_FEEDBACK_LENGTH,
} from "./feedback";
import { MAX_SPRITE_NOTE_LENGTH, SPRITE_EDIT_LIST_LIMIT } from "./spriteEdits";

const FEEDBACK_LIST_LIMIT = 500;

const UNVERSIONED_TILESET_MAX_AGE_S = 60;
const VERSIONED_TILESET_MAX_AGE_S = 365 * 24 * 60 * 60;

/**
 * A sheet asked for by the version it has now is cached for good. One asked for
 * by an old version is still served, to a tab opened before the sheet changed,
 * but never cached: under that URL the bytes are not the ones it names.
 */
function tilesetCacheControl(requested: string | undefined, current: string | null): string {
  if (requested === undefined) return `public, max-age=${UNVERSIONED_TILESET_MAX_AGE_S}`;
  if (requested !== current) return "no-store";
  return `public, max-age=${VERSIONED_TILESET_MAX_AGE_S}, immutable`;
}

const MAX_BOARD_CHUNKS_PER_READ = 128;

const GUEST_SIGN_IN_PATH = "/api/auth/sign-in/anonymous";

const REFUSED_LOOK = Symbol("refused look");
const REFUSED_LOOK_MESSAGE = "That look isn't one the game can draw.";

/** No look sent is null, the player tile's own; a look sent that does not read is refused. */
function chosenAppearance(sent: unknown): HumanAppearance | null | typeof REFUSED_LOOK {
  if (sent === undefined) return null;
  return readAppearance(sent) ?? REFUSED_LOOK;
}

export function createApi(world: World, bundle: ClientBundle, config: Config) {
  const store = world.blobs;

  const signedIn = (request: Request): Promise<Viewer | null> =>
    viewerOf(world.auth, request.headers);

  const admin = async (request: Request): Promise<boolean> =>
    (await signedIn(request))?.role === "ADMIN";

  return new Elysia({ prefix: "/api" })
    .all(
      "/auth/*",
      ({ request, status }) => {
        /** A guest is only ever made with its character, by `/api/guest`. */
        if (new URL(request.url).pathname === GUEST_SIGN_IN_PATH) return status(404, "Not found");
        return world.auth.handler(request);
      },
      {
        /** Better Auth reads the body off the `Request` itself, so Elysia must not consume it first. */
        parse: "none",
      },
    )
    .post(
      "/guest",
      async ({ body, request, status }) => {
        if (await signedIn(request)) return status(409, "This browser is already signed in.");
        const appearance = chosenAppearance(body.appearance);
        if (appearance === REFUSED_LOOK) return status(400, REFUSED_LOOK_MESSAGE);
        const started = await startGuest(world.auth, world.characters, body.name, appearance);
        if ("error" in started) return status(400, started.error);
        return Response.json({ character: started.character }, { headers: started.headers });
      },
      { body: t.Object({ name: t.String(), appearance: t.Optional(t.Unknown()) }) },
    )
    .post(
      "/account/claim",
      async ({ body, request, status }) => {
        const viewer = await signedIn(request);
        if (!viewer) return status(401, "Sign in first");
        try {
          const claimed = await claimGuest(world.auth, viewer, body);
          if ("error" in claimed) return status(400, claimed.error);
          return claimed;
        } catch (error) {
          return status(400, refusalFrom(error));
        }
      },
      {
        body: t.Object({
          username: t.String(),
          email: t.String(),
          password: t.String(),
        }),
      },
    )
    .post(
      "/account",
      async ({ body, request, status }) => {
        try {
          return await world.auth.api.signUpEmail({
            body: {
              email: body.email,
              password: body.password,
              name: body.username,
              username: body.username,
            },
            headers: request.headers,
            asResponse: true,
          });
        } catch (error) {
          return status(400, refusalFrom(error));
        }
      },
      {
        body: t.Object({
          username: t.String(),
          email: t.String(),
          password: t.String(),
        }),
      },
    )
    .get("/me", async ({ request }) => {
      const viewer = await signedIn(request);
      const maintenance = world.maintenance.state;
      if (!viewer) return { user: null, characters: [], maintenance };
      return {
        user: viewer,
        characters: await world.characters.listFor(viewer.id),
        maintenance,
      };
    })
    .post(
      "/characters",
      async ({ body, request, status }) => {
        const viewer = await signedIn(request);
        if (!viewer) return status(401, "Sign in first");
        if (viewer.guest) {
          return status(403, "A guest plays one character. Save it to an account to make more.");
        }
        const appearance = chosenAppearance(body.appearance);
        if (appearance === REFUSED_LOOK) return status(400, REFUSED_LOOK_MESSAGE);
        const made = await world.characters.create(viewer.id, body.name, appearance);
        if ("error" in made) return status(400, made.error);
        return { character: made.character };
      },
      { body: t.Object({ name: t.String(), appearance: t.Optional(t.Unknown()) }) },
    )
    .delete("/characters/:characterId", async ({ params, request, status }) => {
      const viewer = await signedIn(request);
      if (!viewer) return status(401, "Sign in first");
      if (viewer.guest) {
        return status(403, "A guest plays one character. Save it to an account to delete it.");
      }
      const deleted = await world.deleteCharacter(params.characterId, viewer.id);
      if ("error" in deleted) return status(409, deleted.error);
      return deleted;
    })

    .post(
      "/feedback",
      async ({ body, request, status }) => {
        const viewer = await signedIn(request);
        if (!viewer) return status(401, "Sign in first");

        const message = body.message.trim();
        if (!message) return status(400, "Write something first.");
        if (message.length > MAX_FEEDBACK_LENGTH) {
          return status(400, `Keep it under ${MAX_FEEDBACK_LENGTH} characters.`);
        }
        const context = body.context ?? {};
        if (JSON.stringify(context).length > MAX_FEEDBACK_CONTEXT_BYTES) {
          return status(400, "That report carried too much detail to store.");
        }

        const now = Date.now();
        const recent = await world.feedback.sentSince(viewer.id, now - FEEDBACK_WINDOW_MS);
        if (recent >= FEEDBACK_PER_WINDOW) {
          return status(429, "You have sent a lot just now. Try again in a minute.");
        }

        const character = body.characterId
          ? await world.characters.ownedBy(body.characterId, viewer.id)
          : null;
        await world.feedback.add({
          at: now,
          userId: viewer.id,
          username: viewer.guest ? null : viewer.username,
          guest: viewer.guest,
          characterName: character?.name ?? null,
          message,
          context: { ...context, userAgentHeader: request.headers.get("user-agent") },
        });
        return { ok: true as const };
      },
      {
        body: t.Object({
          message: t.String(),
          characterId: t.Optional(t.Nullable(t.String())),
          context: t.Optional(t.Record(t.String(), t.Unknown())),
        }),
      },
    )
    .get("/feedback", async ({ request, status }) => {
      if (!(await admin(request))) return status(404, "Not found");
      return { entries: await world.feedback.recent(FEEDBACK_LIST_LIMIT) };
    })

    .get("/players", async ({ request, status }) => {
      if (!(await admin(request))) return status(404, "Not found");
      return { players: await world.players() };
    })
    .get("/players/:characterId", async ({ params, request, status }) => {
      if (!(await admin(request))) return status(404, "Not found");
      const found = await world.player(params.characterId);
      if (!found) return status(404, "No such character");
      return found;
    })

    .get("/tiles", async () => ({ tiles: await store.readTiles() }))
    .get("/statuses", async () => ({ statuses: await store.readStatuses() }))
    .get("/traits", async () => ({ traits: await store.readTraits() }))
    .get("/tilesets", async () => ({ tilesets: await store.readVersionedTilesets() }))
    .get("/weather-areas", async () => ({ areas: await store.readWeatherAreas() }))
    .get("/tree", async ({ request, status }) => {
      if (!(await admin(request))) return status(404, "Not found");
      return { tree: await store.readTreeText(), editable: !config.deployed };
    })
    .get("/map", async ({ request, status }) => {
      if (!(await admin(request))) return status(404, "Not found");
      return { map: serializeMap(await store.readMap()) };
    })
    .get("/board", async ({ request, status }) => {
      if (!(await admin(request))) return status(404, "Not found");
      return await world.server.boardOutline();
    })
    .get(
      "/board/chunks",
      async ({ query, request, status }) => {
        if (!(await admin(request))) return status(404, "Not found");
        const keys = query.chunks.split(BOARD_CHUNK_SEPARATOR).filter(Boolean);
        if (keys.length > MAX_BOARD_CHUNKS_PER_READ) {
          return status(400, `Ask for at most ${MAX_BOARD_CHUNKS_PER_READ} chunks at a time`);
        }
        const levels = { from: query.from ?? MIN_LEVEL, to: query.to ?? MAX_LEVEL };
        return { chunks: await world.server.readBoardChunks(keys, levels) };
      },
      {
        query: t.Object({
          chunks: t.String(),
          from: t.Optional(t.Numeric()),
          to: t.Optional(t.Numeric()),
        }),
      },
    )
    .get("/bootstrap", async () => ({
      tiles: await store.readTiles(),
      tilesets: await store.readVersionedTilesets(),
      statuses: await store.readStatuses(),
    }))
    .get(
      "/tilesets/:file",
      async ({ params, query, status }) => {
        const bytes = await store.readTilesetPng(params.file);
        if (!bytes) return status(404, "Not found");
        const requested = query[TILESET_VERSION_PARAM];
        const current =
          requested === undefined ? null : await store.readTilesetVersion(params.file);
        return new Response(bytes as unknown as BodyInit, {
          headers: {
            "Content-Type": "image/png",
            "Cache-Control": tilesetCacheControl(requested, current),
          },
        });
      },
      {
        params: t.Object({ file: t.String() }),
        query: t.Object({ [TILESET_VERSION_PARAM]: t.Optional(t.String()) }),
      },
    )

    .post(
      "/tiles",
      async ({ body, request, status }) => {
        if (!(await admin(request))) return status(404, "Not found");
        await store.writeTiles(body.tiles as never);
        await world.server.reloadContent();
        return { ok: true as const };
      },
      { body: t.Object({ tiles: t.Array(t.Unknown()) }) },
    )
    .post(
      "/tilesets",
      async ({ body, request, status }) => {
        if (!(await admin(request))) return status(404, "Not found");
        await store.writeTilesets(body.tilesets as never);
        return { ok: true as const };
      },
      { body: t.Object({ tilesets: t.Array(t.Unknown()) }) },
    )
    .post(
      "/statuses",
      async ({ body, request, status }) => {
        if (!(await admin(request))) return status(404, "Not found");
        await store.writeStatuses(body.statuses);
        await world.server.reloadContent();
        return { ok: true as const };
      },
      { body: t.Object({ statuses: t.Array(t.Unknown()) }) },
    )
    .post(
      "/traits",
      async ({ body, request, status }) => {
        if (!(await admin(request))) return status(404, "Not found");
        await store.writeTraits(body.traits);
        await world.server.reloadContent();
        return { ok: true as const };
      },
      { body: t.Object({ traits: t.Array(t.Unknown()) }) },
    )
    .post(
      "/tree",
      async ({ body, request, status }) => {
        if (!(await admin(request))) return status(404, "Not found");
        if (config.deployed) {
          return status(
            403,
            "A deployed world plays the tree its image was built with. Edit data/world.json in a checkout and deploy it.",
          );
        }
        let raw: unknown;
        try {
          raw = JSON.parse(body.tree);
        } catch {
          return status(400, "The tree is not JSON");
        }
        const parsed = parseMapDoc(raw);
        if (!parsed.ok) return status(400, parsed.reason);
        const tree = `${JSON.stringify(parsed.doc, null, 2)}\n`;
        try {
          const replaced = await world.buildAuthoredMap(tree);
          return { ok: true as const, replaced, tree };
        } catch (error) {
          return status(400, error instanceof Error ? error.message : String(error));
        }
      },
      { body: t.Object({ tree: t.String() }) },
    )
    .post(
      "/tilesets/:file",
      async ({ params, body, request, status }) => {
        if (!(await admin(request))) return status(404, "Not found");
        const bytes = new Uint8Array(
          await (body.file as File).arrayBuffer(),
        ) as Uint8Array<ArrayBuffer>;
        try {
          readPngSize(bytes);
        } catch {
          return status(400, "Not a PNG");
        }
        await store.writeTilesetPng(params.file, bytes);
        return { ok: true as const };
      },
      {
        params: t.Object({ file: t.String() }),
        body: t.Object({ file: t.File() }),
      },
    )

    .get(
      "/sprite-edits",
      async ({ query }) => {
        /**
         * Saved sprite edits are listed and fetched without signing in, like the
         * tilesets they replace, so a session working on a branch can pull one
         * with `bun run sprite:pull` and nothing but the world's address.
         */
        return { edits: await world.spriteEdits.list(query.file, SPRITE_EDIT_LIST_LIMIT) };
      },
      { query: t.Object({ file: t.Optional(t.String()) }) },
    )
    .get(
      "/sprite-edits/:id",
      async ({ params, status }) => {
        const found = await world.spriteEdits.bytes(params.id);
        if (!found) return status(404, "No such sprite edit");
        return new Response(found.bytes as unknown as BodyInit, {
          headers: {
            "Content-Type": "image/png",
            "Content-Disposition": `inline; filename="${found.file}"`,
            "Cache-Control": `public, max-age=${VERSIONED_TILESET_MAX_AGE_S}, immutable`,
          },
        });
      },
      { params: t.Object({ id: t.Numeric() }) },
    )
    .post(
      "/sprite-edits",
      async ({ body, request, status }) => {
        const viewer = await signedIn(request);
        if (viewer?.role !== "ADMIN") return status(404, "Not found");
        if (!isTilesetFileName(body.file)) return status(400, "That is not a tileset file name");
        const png = body.png as File;
        if (png.size > MAX_SPRITE_PNG_BYTES) return status(400, "That sheet is too big to store");
        const bytes = new Uint8Array(await png.arrayBuffer()) as Uint8Array<ArrayBuffer>;
        let edited: Sheet;
        try {
          edited = await decodePng(bytes);
        } catch (error) {
          return status(400, error instanceof Error ? error.message : "Not a PNG");
        }
        const baseBytes = await store.readTilesetPng(body.file);
        const base = baseBytes ? await decodePng(baseBytes) : null;
        const refusal = refusalOfEdit(base, edited);
        if (refusal) return status(400, refusal);
        const edit = await world.spriteEdits.add({
          file: body.file,
          at: Date.now(),
          author: viewer.username,
          note: (body.note ?? "").trim(),
          width: edited.width,
          height: edited.height,
          bytes,
        });
        return { edit };
      },
      {
        body: t.Object({
          file: t.String(),
          png: t.File(),
          note: t.Optional(t.String({ maxLength: MAX_SPRITE_NOTE_LENGTH })),
        }),
      },
    )

    .get("/health", async ({ request }) => ({
      status: world.accepting ? ("ok" as const) : ("draining" as const),
      ...((await admin(request)) ||
      (await authorized(request.headers.get("authorization") ?? undefined, config))
        ? { players: world.playerCount, memory: memoryReading() }
        : {}),
      build: bundle.active,
      protocolVersion: PROTOCOL_VERSION,
      maintenance: world.maintenance.state !== null,
    }))
    .get("/maintenance", () => ({ maintenance: world.maintenance.state }))
    .get("/realm", () => world.realmState)
    .guard({ headers: t.Object({ authorization: t.Optional(t.String()) }) })
    .post(
      "/reset",
      async ({ headers, status }) => {
        if (!(await authorized(headers.authorization, config))) {
          return status(404, "Not found");
        }
        await world.resetWorld();
        return { ok: true as const };
      },
      { detail: { summary: "Destroy every position, kit, reward and mastery" } },
    )
    .post(
      "/seed",
      async ({ headers, status }) => {
        if (!(await authorized(headers.authorization, config))) {
          return status(404, "Not found");
        }
        await world.reseed();
        return { ok: true as const };
      },
      { detail: { summary: "Replace the authored content with the image's" } },
    )
    .post(
      "/maintenance",
      async ({ headers, body, request, status }) => {
        const allowed = (await authorized(headers.authorization, config)) || (await admin(request));
        if (!allowed) return status(404, "Not found");
        if (!body.on) {
          await world.endMaintenance();
          return { maintenance: null };
        }
        return { maintenance: await world.beginMaintenance(body.message ?? null) };
      },
      {
        body: t.Object({
          on: t.Boolean(),
          message: t.Optional(t.Nullable(t.String({ maxLength: MAINTENANCE_MESSAGE_MAX_LENGTH }))),
        }),
        detail: { summary: "Close the world to everybody but administrators, or reopen it" },
      },
    )
    .post("/backup", async ({ headers, status }) => {
      if (!(await authorized(headers.authorization, config))) {
        return status(404, "Not found");
      }
      const path = await world.snapshot(config.BACKUP_DIR);
      return { ok: true as const, path };
    })
    .post(
      "/client/upload",
      async ({ headers, body, status }) => {
        if (!(await authorized(headers.authorization, config))) {
          return status(404, "Not found");
        }
        const archive = new Uint8Array(await (body.archive as File).arrayBuffer());
        const files = untar(archive);
        if (files.size === 0) return status(400, "Empty archive");
        await bundle.store(body.buildId, files);
        return { ok: true as const, files: files.size };
      },
      {
        body: t.Object({ buildId: t.String(), archive: t.File() }),
      },
    )
    .post(
      "/client/activate",
      async ({ headers, body, status }) => {
        if (!(await authorized(headers.authorization, config))) {
          return status(404, "Not found");
        }
        await bundle.activate(body.buildId);
        return { ok: true as const, active: bundle.active };
      },
      { body: t.Object({ buildId: t.String() }) },
    );
}

export type Api = ReturnType<typeof createApi>;

function refusalFrom(error: unknown): string {
  const body = (error as { body?: { message?: unknown } } | null)?.body;
  if (typeof body?.message === "string" && body.message) return body.message;
  return "That did not work. Try again.";
}

async function authorized(header: string | undefined, config: Config): Promise<boolean> {
  const expected = config.ADMIN_SECRET;
  if (!expected) return false;
  if (!header?.startsWith("Bearer ")) return false;

  const encoder = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(header.slice("Bearer ".length))),
    crypto.subtle.digest("SHA-256", encoder.encode(expected)),
  ]);
  const left = new Uint8Array(a);
  const right = new Uint8Array(b);
  let difference = 0;
  for (let i = 0; i < left.length; i++) difference |= left[i]! ^ right[i]!;
  return difference === 0;
}
