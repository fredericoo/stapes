import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { copyFile, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import traitsJson from "../data/traits.json";
import { emptyMap, getStack, replaceStack, serializeMap } from "../app/lib/mapData";
import type { MapFile, TilesetDef } from "../app/lib/types";
import { PLAYER_TILE_ID } from "../app/game/constants";
import { emptyEquipment } from "../app/game/equipment";
import { createApi } from "./api";
import type { Blame } from "../app/game/blame";
import type { DeathRecord } from "./deaths";
import { FEEDBACK_PER_WINDOW } from "./feedback";
import { xpForLevel } from "../app/lib/mastery";
import type { RealmState } from "./realm";
import { SEEDED_ADMIN_USERNAME } from "./auth";
import {
  PALETTE_COLOURS,
  colourAt,
  colourIndex,
  decodePng,
  encodePng,
  hexToColour,
} from "../app/lib/spriteSheet";
import { ClientBundle } from "./clientBundle";
import { GameSocket } from "./sockets";
import { readConfig } from "./config";
import { World, type PlayerEntry } from "./world";
import { rowTree } from "./testHarness";
import type { CharacterSheet } from "./GameServer";

const SEEDED_ADMIN_PASSWORD = "salem123";

let directory: string;
let world: World;
let api: ReturnType<typeof createApi>;
let cookie: string;

function startableMap(): MapFile {
  let map = emptyMap();
  map = replaceStack(map, 0, 0, 0, [{ tileId: "grass" }, { tileId: PLAYER_TILE_ID }]);
  return replaceStack(map, 1, 0, 0, [{ tileId: "grass" }]);
}

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "stapes-api-"));
  const seed = join(directory, "seed");
  await mkdir(seed, { recursive: true });
  await copyFile("data/tilesets.json", join(seed, "tilesets.json"));
  await copyFile("data/tiles.json", join(seed, "tiles.json"));
  await copyFile("data/statuses.json", join(seed, "statuses.json"));
  await copyFile("data/traits.json", join(seed, "traits.json"));
  await writeFile(join(seed, "map.json"), serializeMap(startableMap()));

  const config = readConfig({ DATA_DIR: join(directory, "data"), SEED_DIR: seed } as never);
  world = await World.open(config);
  api = createApi(world, new ClientBundle(config), config);

  const signedIn = await world.auth.api.signInUsername({
    body: { username: SEEDED_ADMIN_USERNAME, password: SEEDED_ADMIN_PASSWORD },
    asResponse: true,
  });
  cookie = signedIn.headers.get("set-cookie")!.split(";")[0]!;
});

afterEach(async () => {
  await world.drain();
  await rm(directory, { recursive: true, force: true });
});

function saveTree(tree: string): Promise<Response> {
  return api.handle(
    new Request("http://localhost/api/tree", {
      method: "POST",
      headers: { "content-type": "application/json", cookie },
      body: JSON.stringify({ tree }),
    }),
  );
}

async function storedMap(): Promise<string> {
  return serializeMap(await world.blobs.readMap());
}

describe("saving the tree", () => {
  it("refuses something that is not a map tree, and leaves the world's map as it was", async () => {
    const before = await storedMap();

    const response = await saveTree(JSON.stringify({ version: 2, root: { type: "group" } }));

    expect(response.status).toBe(400);
    expect(await world.blobs.readTreeText()).toBeNull();
    expect(await storedMap()).toBe(before);
  });

  it("builds the tree's map and moves the world onto it", async () => {
    const response = await saveTree(rowTree(4, 3));

    expect(await response.json()).toMatchObject({ ok: true, replaced: true });
    expect(getStack(await world.blobs.readMap(), 3, 0, 0).map((p) => p.tileId)).toEqual([
      "grass",
      PLAYER_TILE_ID,
    ]);
  });

  it("refuses a tree whose map has no spawn, and keeps the tree and map it had", async () => {
    await saveTree(rowTree(4, 3));
    const before = await storedMap();
    const spawnless = JSON.parse(rowTree(4, 3)) as { root: { children: unknown[] } };
    spawnless.root.children.pop();

    const response = await saveTree(JSON.stringify(spawnless));

    expect(response.status).toBe(400);
    expect(await storedMap()).toBe(before);
    expect(JSON.parse((await world.blobs.readTreeText())!)).toEqual(JSON.parse(rowTree(4, 3)));
  });

  it("refuses every save on a deployed world, whose tree comes from its image", async () => {
    const config = readConfig({ DATA_DIR: join(directory, "data") } as never);
    api = createApi(world, new ClientBundle(config), { ...config, deployed: true });
    const before = await storedMap();

    const response = await saveTree(rowTree(4, 3));

    expect(response.status).toBe(403);
    expect(await storedMap()).toBe(before);
  });

  it("keeps the board when the saved tree builds the map the world already plays", async () => {
    await saveTree(rowTree(4, 3));

    const again = await saveTree(rowTree(4, 3));

    expect(await again.json()).toMatchObject({ ok: true, replaced: false });
  });
});

function call(path: string, body: unknown, from?: string): Promise<Response> {
  return api.handle(
    new Request(`http://localhost/api${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", ...(from ? { cookie: from } : {}) },
      body: JSON.stringify(body),
    }),
  );
}

function sessionOf(response: Response): string {
  return response.headers.get("set-cookie")!.split(";")[0]!;
}

async function me(from: string) {
  const response = await api.handle(
    new Request("http://localhost/api/me", { headers: { cookie: from } }),
  );
  return (await response.json()) as {
    user: { id: string; username: string; guest: boolean } | null;
    characters: { id: string; name: string }[];
  };
}

async function startGuest(name: string): Promise<string> {
  const response = await call("/guest", { name });
  expect(response.status).toBe(200);
  return sessionOf(response);
}

describe("playing as a guest", () => {
  it("signs the browser in to a guest holding one character of the name it typed", async () => {
    const guest = await startGuest("maren  ormstead");

    const seen = await me(guest);
    expect(seen.user?.guest).toBe(true);
    expect(seen.characters.map((one) => one.name)).toEqual(["Maren Ormstead"]);
  });

  it("refuses a name somebody has, in any casing, and signs nobody in", async () => {
    await startGuest("Maren Ormstead");

    const response = await call("/guest", { name: "MAREN ormstead" });

    expect(response.status).toBe(400);
    expect(response.headers.get("set-cookie")).toBeNull();
  });

  it("keeps the look the guest chose for their character", async () => {
    const look = { skin: "brown", hair: "green", head: "bald" } as const;

    const response = await call("/guest", { name: "Maren Ormstead", appearance: look });

    const [character] = (await me(sessionOf(response))).characters;
    expect(await world.characters.appearanceOf(character!.id)).toEqual(look);
  });

  it("refuses a look the game cannot draw, and signs nobody in", async () => {
    const response = await call("/guest", {
      name: "Maren Ormstead",
      appearance: { skin: "brown", hair: "green", head: "antlers" },
    });

    expect(response.status).toBe(400);
    expect(response.headers.get("set-cookie")).toBeNull();
    expect(await world.characters.nameTaken("Maren Ormstead")).toBe(false);
  });

  it("cannot be started without a character", async () => {
    const response = await call("/auth/sign-in/anonymous", {});
    expect(response.status).toBe(404);
  });

  it("cannot make a second character", async () => {
    const guest = await startGuest("Maren Ormstead");

    const response = await call("/characters", { name: "Other" }, guest);

    expect(response.status).toBe(403);
    expect((await me(guest)).characters).toHaveLength(1);
  });

  it("keeps its character when the same browser signs in to another account", async () => {
    const guest = await startGuest("Maren Ormstead");

    const response = await call(
      "/auth/sign-in/username",
      { username: SEEDED_ADMIN_USERNAME, password: SEEDED_ADMIN_PASSWORD },
      guest,
    );

    expect(response.status).toBe(200);
    expect(await world.characters.nameTaken("Maren Ormstead")).toBe(true);
  });
});

describe("saving a guest to an account", () => {
  const claim = { username: "maren", email: "maren@example.test", password: "long-enough-pw" };

  it("keeps the same account and character, and signs in with what was chosen", async () => {
    const guest = await startGuest("Maren Ormstead");
    const before = await me(guest);

    expect((await call("/account/claim", claim, guest)).status).toBe(200);

    const after = await me(guest);
    expect(after.user).toMatchObject({ id: before.user!.id, username: "maren", guest: false });
    expect(after.characters).toEqual(before.characters);

    const signedIn = await call("/auth/sign-in/username", {
      username: claim.username,
      password: claim.password,
    });
    expect(signedIn.status).toBe(200);
    expect((await me(sessionOf(signedIn))).characters).toEqual(before.characters);
  });

  it("refuses a username somebody has, and stays a guest", async () => {
    const guest = await startGuest("Maren Ormstead");

    const response = await call(
      "/account/claim",
      { ...claim, username: SEEDED_ADMIN_USERNAME },
      guest,
    );

    expect(response.status).toBe(400);
    expect((await me(guest)).user?.guest).toBe(true);
  });

  it("refuses an account that is already saved", async () => {
    const response = await call("/account/claim", claim, cookie);
    expect(response.status).toBe(400);
  });
});

async function feedbackList(from: string): Promise<Response> {
  return api.handle(new Request("http://localhost/api/feedback", { headers: { cookie: from } }));
}

describe("feedback", () => {
  it("reaches an administrator with who sent it, from which character, and what their browser said", async () => {
    const guest = await startGuest("Maren Ormstead");
    const [character] = (await me(guest)).characters;

    const sent = await call(
      "/feedback",
      {
        message: "  I got stuck behind the well  ",
        characterId: character!.id,
        context: { position: { x: 3, y: 4, z: 0 }, viewport: "390x844" },
      },
      guest,
    );
    expect(sent.status).toBe(200);

    const { entries } = (await (await feedbackList(cookie)).json()) as {
      entries: Record<string, unknown>[];
    };
    expect(entries).toEqual([
      expect.objectContaining({
        message: "I got stuck behind the well",
        guest: true,
        username: null,
        characterName: "Maren Ormstead",
        context: expect.objectContaining({
          position: { x: 3, y: 4, z: 0 },
          viewport: "390x844",
        }),
      }),
    ]);
  });

  it("names no character that is not the sender's own", async () => {
    const theirs = await startGuest("Maren Ormstead");
    const [character] = (await me(theirs)).characters;
    const mine = await startGuest("Garan Normore");

    await call("/feedback", { message: "hello", characterId: character!.id }, mine);

    const { entries } = (await (await feedbackList(cookie)).json()) as {
      entries: { characterName: string | null }[];
    };
    expect(entries[0]!.characterName).toBeNull();
  });

  it("is listed for administrators only", async () => {
    const guest = await startGuest("Maren Ormstead");
    expect((await feedbackList(guest)).status).toBe(404);
  });

  it("refuses a browser that is not signed in, and a message with nothing in it", async () => {
    expect((await call("/feedback", { message: "hello" })).status).toBe(401);
    expect((await call("/feedback", { message: "   " }, cookie)).status).toBe(400);
  });

  it("stops one account sending more than a few in a minute", async () => {
    const statuses: number[] = [];
    for (let sent = 0; sent <= FEEDBACK_PER_WINDOW; sent++) {
      statuses.push((await call("/feedback", { message: `note ${sent}` }, cookie)).status);
    }
    expect(statuses).toEqual([...Array<number>(FEEDBACK_PER_WINDOW).fill(200), 429]);
  });
});

async function players(from: string): Promise<PlayerEntry[]> {
  const response = await api.handle(
    new Request("http://localhost/api/players", { headers: { cookie: from } }),
  );
  expect(response.status).toBe(200);
  return ((await response.json()) as { players: PlayerEntry[] }).players;
}

function openSocket(): GameSocket {
  let closed = false;
  return new GameSocket({
    send: () => {},
    close: () => {
      closed = true;
    },
    get closed() {
      return closed;
    },
  });
}

describe("players", () => {
  it("lists each character with its account, whether it is online, and when it was last seen", async () => {
    const guest = await startGuest("Maren Ormstead");
    const [character] = (await me(guest)).characters;
    const maren = async () =>
      (await players(cookie)).find((entry) => entry.character?.id === character!.id)!;

    expect(await maren()).toMatchObject({
      guest: true,
      online: false,
      character: { name: "Maren Ormstead", lastSeenAt: null },
    });

    const socket = openSocket();
    const joinedAfter = Date.now();
    await world.join(socket, character!.id, { admin: false });
    const playing = await maren();
    expect(playing.online).toBe(true);
    expect(playing.rating).toBeGreaterThanOrEqual(1);
    expect(playing.character!.lastSeenAt).toBeGreaterThanOrEqual(joinedAfter);

    const leftAfter = Date.now();
    await world.leave(socket);
    const left = await maren();
    expect(left.online).toBe(false);
    expect(left.character!.lastSeenAt).toBeGreaterThanOrEqual(leftAfter);
  });

  it("shows one character's saved state, and its live state while it is in the world", async () => {
    const guest = await startGuest("Maren Ormstead");
    const [character] = (await me(guest)).characters;
    const sheet = async () => {
      const response = await api.handle(
        new Request(`http://localhost/api/players/${character!.id}`, { headers: { cookie } }),
      );
      expect(response.status).toBe(200);
      return (await response.json()) as { player: PlayerEntry; sheet: CharacterSheet };
    };

    const unplayed = await sheet();
    expect(unplayed.player.character!.name).toBe("Maren Ormstead");
    expect(unplayed.sheet).toMatchObject({ live: false, position: null, masteryXp: {} });

    const socket = openSocket();
    await world.join(socket, character!.id, { admin: false });
    const playing = await sheet();
    expect(playing.player.online).toBe(true);
    expect(playing.sheet.live).toBe(true);
    expect(playing.sheet.position).toMatchObject({ x: 0, y: 0, z: 0 });
    expect(playing.sheet.equipment).not.toBeNull();

    await world.leave(socket);
    await world.store.flush();
    const left = await sheet();
    expect(left.sheet.live).toBe(false);
    expect(left.sheet.position).toEqual(playing.sheet.position);
  });

  it("shows what is inside a saved bag", async () => {
    const guest = await startGuest("Maren Ormstead");
    const [character] = (await me(guest)).characters;
    const bag = {
      id: "itm_bag",
      tileId: "basic-bag",
      contents: [
        { id: "itm_sword", tileId: "rusty-sword" },
        { id: "itm_apples", tileId: "apple", count: 5 },
      ],
    };
    await world.store.put(`equip:${character!.id}`, {
      equipment: { ...emptyEquipment(), bag },
      savedAt: Date.now(),
    });

    const response = await api.handle(
      new Request(`http://localhost/api/players/${character!.id}`, { headers: { cookie } }),
    );
    const { sheet } = (await response.json()) as { sheet: CharacterSheet };
    expect(sheet.equipment?.bag?.contents).toEqual(bag.contents);
  });

  it("answers 404 for a character that does not exist, and to anyone but an administrator", async () => {
    const guest = await startGuest("Maren Ormstead");
    const [character] = (await me(guest)).characters;
    const status = async (id: string, from: string) =>
      (
        await api.handle(
          new Request(`http://localhost/api/players/${id}`, { headers: { cookie: from } }),
        )
      ).status;
    expect(await status("no-such-character", cookie)).toBe(404);
    expect(await status(character!.id, guest)).toBe(404);
  });

  it("lists an account that has no character yet", async () => {
    expect(await players(cookie)).toContainEqual(
      expect.objectContaining({ username: SEEDED_ADMIN_USERNAME, admin: true, character: null }),
    );
  });

  it("is listed for administrators only", async () => {
    const guest = await startGuest("Maren Ormstead");
    const response = await api.handle(
      new Request("http://localhost/api/players", { headers: { cookie: guest } }),
    );
    expect(response.status).toBe(404);
  });
});

async function killInWorld(characterId: string, blame: Blame) {
  const internals = world.server as unknown as {
    session: {
      actors: Map<string, unknown>;
      applyDamage(actor: unknown, amount: number, blame?: Blame): void;
    };
    tick(): void;
  };
  internals.session.applyDamage(internals.session.actors.get(characterId), 10_000, blame);
  internals.tick();
  await world.store.flush();
}

async function playing(name: string): Promise<string> {
  const guest = await startGuest(name);
  const [character] = (await me(guest)).characters;
  await world.join(openSocket(), character!.id, { admin: false });
  return character!.id;
}

type PlayerPage = {
  player: PlayerEntry;
  deaths: DeathRecord[];
  kills: DeathRecord[];
};

async function page(characterId: string): Promise<PlayerPage> {
  const response = await api.handle(
    new Request(`http://localhost/api/players/${characterId}`, { headers: { cookie } }),
  );
  expect(response.status).toBe(200);
  return (await response.json()) as PlayerPage;
}

describe("a player's deaths and kills", () => {
  it("lists a death on the victim's page and the kill on the killer's, and counts both", async () => {
    const maren = await playing("Maren Ormstead");
    const tobin = await playing("Tobin Reed");

    await killInWorld(tobin, { source: "Rusty sword", by: "Maren Ormstead", byId: maren });

    const listed = await players(cookie);
    expect(listed.find((entry) => entry.character?.id === tobin)).toMatchObject({
      deaths: 1,
      kills: 0,
    });
    expect(listed.find((entry) => entry.character?.id === maren)).toMatchObject({
      deaths: 0,
      kills: 1,
    });

    const tobinPage = await page(tobin);
    expect(tobinPage.player).toMatchObject({
      character: { name: "Tobin Reed" },
      deaths: 1,
      kills: 0,
    });
    expect(tobinPage.deaths).toEqual([
      expect.objectContaining({
        cause: { source: "Rusty sword", by: "Maren Ormstead" },
        killer: { id: maren, character: true },
      }),
    ]);
    expect((await page(maren)).kills).toEqual([
      expect.objectContaining({
        victim: { id: tobin, name: "Tobin Reed", character: true },
      }),
    ]);
  });
});

describe("the realm", () => {
  async function character(name: string, sharpLevel: number): Promise<string> {
    const guest = await startGuest(name);
    const [made] = (await me(guest)).characters;
    await world.store.put(`mast:${made!.id}`, {
      masteries: { sharp: xpForLevel(sharpLevel) },
      savedAt: Date.now(),
    });
    return made!.id;
  }

  async function realm(): Promise<RealmState> {
    await world.refreshRealm();
    const response = await api.handle(new Request("http://localhost/api/realm"));
    expect(response.status).toBe(200);
    return (await response.json()) as RealmState;
  }

  it("lists the three highest-rated characters to anybody", async () => {
    await character("Maren Ormstead", 30);
    await character("Tobin Reed", 20);
    await character("Wren Hollis", 40);
    await character("Ada Finch", 10);

    const { leaders } = await realm();

    expect(leaders.map((leader) => leader.name)).toEqual([
      "Wren Hollis",
      "Maren Ormstead",
      "Tobin Reed",
    ]);
    expect(leaders[0]!.rating).toBeGreaterThan(leaders[1]!.rating);
  });

  it("ranks a character lower once a death has cost it enough rating", async () => {
    const maren = await character("Maren Ormstead", 41);
    const tobin = await character("Tobin Reed", 40);
    await world.join(openSocket(), maren, { admin: false });
    expect((await realm()).leaders[0]!.name).toBe("Maren Ormstead");

    await killInWorld(maren, { source: "Rusty sword", by: "Tobin Reed", byId: tobin });

    expect((await realm()).leaders.map((leader) => leader.name)).toEqual([
      "Tobin Reed",
      "Maren Ormstead",
    ]);
  });
});

describe("the trait catalogue", () => {
  function saveTraits(traits: unknown[], headers: Record<string, string>): Promise<Response> {
    return api.handle(
      new Request("http://localhost/api/traits", {
        method: "POST",
        headers: { "content-type": "application/json", ...headers },
        body: JSON.stringify({ traits }),
      }),
    );
  }

  it("keeps what an administrator saves", async () => {
    const saved = [{ id: "howls", name: "Howls" }];

    const response = await saveTraits(saved, { cookie });

    expect(response.ok).toBe(true);
    expect(await world.blobs.readTraits()).toEqual(saved);
  });

  it("refuses anybody else and leaves the catalogue as it was", async () => {
    const response = await saveTraits([{ id: "howls", name: "Howls" }], {});

    expect(response.status).toBe(404);
    expect(await world.blobs.readTraits()).toEqual(traitsJson);
  });
});

describe("making a character", () => {
  async function admin(): Promise<string> {
    return sessionOf(
      await call("/auth/sign-in/username", {
        username: SEEDED_ADMIN_USERNAME,
        password: SEEDED_ADMIN_PASSWORD,
      }),
    );
  }

  it("keeps the look it was made with", async () => {
    const look = { skin: "pale", hair: "blonde", head: "long-hair" } as const;

    const response = await call(
      "/characters",
      { name: "Ada Lark", appearance: look },
      await admin(),
    );

    expect(response.status).toBe(200);
    const { character } = (await response.json()) as { character: { id: string } };
    expect(await world.characters.appearanceOf(character.id)).toEqual(look);
  });

  it("refuses a look the game cannot draw, and makes no character", async () => {
    const from = await admin();
    const before = (await me(from)).characters;

    const response = await call(
      "/characters",
      { name: "Ada Lark", appearance: { skin: "green", hair: "blonde", head: "long-hair" } },
      from,
    );

    expect(response.status).toBe(400);
    expect((await me(from)).characters).toEqual(before);
  });
});

describe("deleting a character", () => {
  function remove(characterId: string, from: string): Promise<Response> {
    return api.handle(
      new Request(`http://localhost/api/characters/${characterId}`, {
        method: "DELETE",
        headers: { cookie: from },
      }),
    );
  }

  async function make(name: string): Promise<string> {
    const response = await call("/characters", { name }, cookie);
    expect(response.status).toBe(200);
    return ((await response.json()) as { character: { id: string } }).character.id;
  }

  async function playOnce(characterId: string): Promise<void> {
    const socket = openSocket();
    await world.join(socket, characterId, { admin: false });
    await world.leave(socket);
    await world.store.flush();
  }

  it("takes it off the account with what it saved, and frees its name", async () => {
    const characterId = await make("Ada Lark");
    await playOnce(characterId);
    expect(await world.store.get(`pos:${characterId}`)).toBeDefined();

    expect((await remove(characterId, cookie)).status).toBe(200);

    expect((await me(cookie)).characters.map((one) => one.id)).not.toContain(characterId);
    await world.store.flush();
    expect(await world.store.get(`pos:${characterId}`)).toBeUndefined();
    expect((await call("/characters", { name: "Ada Lark" }, cookie)).status).toBe(200);
  });

  it("refuses a character that is in the world", async () => {
    const characterId = await make("Ada Lark");
    const socket = openSocket();
    await world.join(socket, characterId, { admin: false });

    expect((await remove(characterId, cookie)).status).toBe(409);

    await world.leave(socket);
    expect((await me(cookie)).characters.map((one) => one.id)).toContain(characterId);
  });

  it("refuses a character on another account", async () => {
    const guest = await startGuest("Maren Ormstead");
    const [character] = (await me(guest)).characters;

    expect((await remove(character!.id, cookie)).status).toBe(409);

    expect((await me(guest)).characters).toEqual([character]);
  });

  it("refuses a guest, whose one character is all it has", async () => {
    const guest = await startGuest("Maren Ormstead");
    const [character] = (await me(guest)).characters;

    expect((await remove(character!.id, guest)).status).toBe(403);

    expect((await me(guest)).characters).toEqual([character]);
  });
});

describe("tileset sheets", () => {
  const FILE = "basic.png";

  async function versionOf(file: string): Promise<string | undefined> {
    const response = await api.handle(new Request("http://localhost/api/bootstrap"));
    const { tilesets } = (await response.json()) as { tilesets: TilesetDef[] };
    return tilesets.find((tileset) => tileset.file === file)?.version;
  }

  function sheet(version: string | undefined): Promise<Response> {
    const query = version === undefined ? "" : `?v=${version}`;
    return api.handle(new Request(`http://localhost/api/tilesets/${FILE}${query}`));
  }

  it("names a sheet by a new version once its bytes change, so a cached copy is never reused", async () => {
    await world.blobs.writeTilesetPng(FILE, new Uint8Array([1, 2, 3]));
    const before = await versionOf(FILE);
    await world.blobs.writeTilesetPng(FILE, new Uint8Array([4, 5, 6]));
    const after = await versionOf(FILE);

    expect(before).toBeString();
    expect(after).toBeString();
    expect(after).not.toBe(before);
  });

  it("caches a sheet for good only under the version it has now", async () => {
    await world.blobs.writeTilesetPng(FILE, new Uint8Array([1, 2, 3]));
    const stale = await versionOf(FILE);
    await world.blobs.writeTilesetPng(FILE, new Uint8Array([4, 5, 6]));
    const current = await versionOf(FILE);

    expect((await sheet(current)).headers.get("Cache-Control")).toContain("immutable");
    const old = await sheet(stale);
    expect(old.headers.get("Cache-Control")).toBe("no-store");
    expect(new Uint8Array(await old.arrayBuffer())).toEqual(new Uint8Array([4, 5, 6]));
  });

  it("does not store a version an editor sends back with the catalogue", async () => {
    await world.blobs.writeTilesetPng(FILE, new Uint8Array([1, 2, 3]));
    const tilesets = await world.blobs.readVersionedTilesets();
    const saved = await api.handle(
      new Request("http://localhost/api/tilesets", {
        method: "POST",
        headers: { "content-type": "application/json", cookie },
        body: JSON.stringify({ tilesets }),
      }),
    );

    expect(saved.status).toBe(200);
    expect((await world.blobs.readTilesets()).some((tileset) => "version" in tileset)).toBe(false);
  });
});

describe("health", () => {
  async function health(headers: Record<string, string>): Promise<Record<string, unknown>> {
    const response = await api.handle(new Request("http://localhost/api/health", { headers }));
    return (await response.json()) as Record<string, unknown>;
  }

  it("tells an admin how much memory the server holds, and nobody else", async () => {
    const asAdmin = await health({ cookie });
    const asAnybody = await health({});

    expect(asAdmin.memory).toMatchObject({ rssMb: expect.any(Number) });
    expect(asAnybody.memory).toBeUndefined();
  });
});

describe("the board, read a chunk at a time", () => {
  async function read(path: string, headers: Record<string, string>): Promise<Response> {
    return api.handle(new Request(`http://localhost/api${path}`, { headers }));
  }

  it("lists the chunks and levels the world holds, and where players start", async () => {
    const response = await read("/board", { cookie });

    expect(await response.json()).toEqual({
      chunks: ["0,0"],
      levels: [0],
      spawn: { x: 0, y: 0, z: 0 },
    });
  });

  it("hands back every level of the chunks asked for, and nothing of the others", async () => {
    const response = await read(`/board/chunks?chunks=${encodeURIComponent("0,0;9,9")}`, {
      cookie,
    });
    const { chunks } = (await response.json()) as {
      chunks: { levelKey: string; chunkKey: string; cells: Record<string, unknown[]> }[];
    };

    expect(chunks.map((c) => [c.levelKey, c.chunkKey])).toEqual([["0", "0,0"]]);
    expect(chunks[0]!.cells["1,0"]).toEqual([{ tileId: "grass" }]);
  });

  it("leaves out the levels outside the range asked for", async () => {
    const response = await read("/board/chunks?chunks=0,0&from=1&to=8", { cookie });

    expect(await response.json()).toEqual({ chunks: [] });
  });

  it("is read by administrators only", async () => {
    expect((await read("/board", {})).status).toBe(404);
    expect((await read("/board/chunks?chunks=0,0", {})).status).toBe(404);
  });
});

describe("sprite edits", () => {
  const SHEET = "mushrooms.png";

  beforeEach(async () => {
    await mkdir(join(directory, "seed", "tilesets"), { recursive: true });
    await copyFile(`data/tilesets/${SHEET}`, join(directory, "seed", "tilesets", SHEET));
  });

  async function edited(colour: number): Promise<Uint8Array<ArrayBuffer>> {
    const sheet = await decodePng(new Uint8Array(await Bun.file(`data/tilesets/${SHEET}`).bytes()));
    sheet.pixels[0] = colourIndex(sheet, colour);
    return encodePng(sheet);
  }

  function save(png: Uint8Array<ArrayBuffer>, headers: Record<string, string>): Promise<Response> {
    const form = new FormData();
    form.set("file", SHEET);
    form.set("note", "darker cap");
    form.set("png", new File([png], SHEET, { type: "image/png" }));
    return api.handle(
      new Request("http://localhost/api/sprite-edits", { method: "POST", headers, body: form }),
    );
  }

  function read(path: string): Promise<Response> {
    return api.handle(new Request(`http://localhost/api${path}`));
  }

  it("keeps each save as a version anybody can list and fetch back byte for byte", async () => {
    const first = await edited(PALETTE_COLOURS[0]!);
    const second = await edited(PALETTE_COLOURS[1]!);
    expect((await save(first, { cookie })).status).toBe(200);
    expect((await save(second, { cookie })).status).toBe(200);

    const { edits } = (await (await read(`/sprite-edits?file=${SHEET}`)).json()) as {
      edits: { id: number; file: string; note: string; author: string }[];
    };
    expect(edits.map((e) => [e.file, e.note, e.author])).toEqual([
      [SHEET, "darker cap", SEEDED_ADMIN_USERNAME],
      [SHEET, "darker cap", SEEDED_ADMIN_USERNAME],
    ]);

    const older = await read(`/sprite-edits/${edits[1]!.id}`);
    expect(older.headers.get("content-type")).toBe("image/png");
    const sheet = await decodePng(new Uint8Array(await older.arrayBuffer()));
    expect(colourAt(sheet, 0, 0)).toBe(PALETTE_COLOURS[0]!);
  });

  it("refuses a colour outside the project palette", async () => {
    const response = await save(await edited(hexToColour("#123456")), { cookie });

    expect(response.status).toBe(400);
    expect(await response.text()).toMatch(/not in the project palette/);
  });

  it("takes saves from administrators only", async () => {
    expect((await save(await edited(PALETTE_COLOURS[0]!), {})).status).toBe(404);
    const { edits } = (await (await read("/sprite-edits")).json()) as { edits: unknown[] };
    expect(edits).toEqual([]);
  });
});
