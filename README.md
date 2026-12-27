# Rune Isle

A multiplayer tile game, and the editors that make its world. Each tile is 8×8
pixels, drawn in an oblique cabinet projection with Three.js. One Bun process
holds the world (`server/`); the client is a static bundle that runs in the tab
(`app/`).

## Setup

```bash
bun install
bun dev
```

`bun dev` prints two URLs; open the client one. `/` is the landing page. The
game is at `/online`, behind two doors: an account (`/sign-in`), then which of
its characters to play (`/characters`). The socket opens on the second one.
`/guest` skips both: it takes a character name and signs the browser in to a
guest account holding that character, which can be saved to a real account from
the in-game menu.

The world, its accounts and its characters live in `.dev/stapes.db`, inside the
checkout, so every worktree has its own. `rm -rf .dev` deletes all three, and
the next `bun dev` starts again from `data/` with only the seeded administrator.

## Signing in

**Every `/admin` page but `/admin/sign-in` needs an `ADMIN` account**,
`/admin/play` included.
A fresh database seeds one: its username and password are
`SEEDED_ADMIN_USERNAME` and `SEEDED_ADMIN_PASSWORD` in `server/auth.ts`. Sign in
with them at `/admin/sign-in`, or at `/sign-in` to play as that account.

**Agents sign in with the seeded account too.** An agent driving a local world
in a browser can type those two values into `/admin/sign-in`, or post them to
`/api/auth/sign-in/username` the way `signInAsAdmin` in `e2e/accounts.ts` does.
Both values are in this repository and so known to everybody, which is why
SETUP.md has you change the password on a deployment before anything else.

Nothing else grants the role. To promote somebody, stop the server — it holds
the database file exclusively — and say so in the database:

```sql
UPDATE user SET role = 'ADMIN' WHERE username = 'someone';
```

Session cookies are signed with `AUTH_SECRET` when it is set, and otherwise with
a secret the server generates on its first boot and keeps in its own database,
so accounts need no configuration. See [SETUP.md](SETUP.md).

## Pages

- `/` — the landing page, prerendered at build time
- `/online` — the shared world, reached through `/sign-in` or `/sign-up`, then
  `/characters` or `/characters/new`. `/account/password` is reached from the
  character chooser
- `/admin/compose` — the map editor, which `/admin` opens on: a tree of
  components (island, hill, forest, house, road and so on) that the server
  builds the map from. Its Save writes the world's tree, `data/world.json`
  under `bun dev`
- `/admin/tiles` and `/admin/statuses` — the tile and status catalogues
- `/admin/voxel` — builds a sprite out of voxels and exports it as a tileset
- `/admin/npcs` — composes a walking character sheet from the `human_*.png`
  parts in `data/tilesets/`, with a skin tone and hair colour, and saves it as
  a tileset
- `/admin/arena` — two fighters without a world in the way, for balancing
- `/admin/play` — the game with the world running in the tab
- `/admin/actions` — acting on the running world: **Close world**, for
  maintenance
- `/admin/sign-in` — the one `/admin` page that does not ask for the role

**`/admin/play` is the game with the world running in the tab** — the real
`GameServer` in a worker, the real protocol, and no socket. It is the path to
open when the question is whether the game still works. One world per tab, kept
in IndexedDB between visits, with a Reset world button where the shared world
has `POST /api/reset`.

It needs no character, but it does need the `ADMIN` sign-in, and `bun dev`
running: the worker reads the map and the catalogues over `/api`, and
`GET /api/map` answers only an administrator's session. See `docs/notes.md`,
"`/admin/play` runs the server in the tab".

Both play pages put `window.__stapes` on the page, for a script or an agent to
drive the game over the DevTools protocol: run a chat command and get its answer,
act as the player, read the world and what just happened, and wait until the
picture is ready to screenshot. `docs/notes.md`, "`window.__stapes` is the page
an agent drives", lists every call.

## Scripts

- `bun dev` — both halves at once: Vite for the client, `bun --watch` for the
  server, on ports it asks the OS for so several worktrees can run together.
  `STAPES_CLIENT_PORT` and `STAPES_SERVER_PORT` pin them. Prints both URLs; open
  the client one
- `bun run start` — the server alone, which is what the Docker image runs
- `bun run build` — the client bundle, into `build/client`. Deploying uploads it
  to the running server, which switches to it once the new server is healthy
- `bun run test` — the three suites below, one after another
- `bun run test:unit` — `app/` logic, in vitest
- `bun run test:server` — the world and its accounts, on Bun, against a real
  database file
- `bun run test:perf` — the app in a real browser, in Playwright: the landing
  page, the way in, the world in a tab, the phone controls and
  `window.__stapes`. It starts its own `bun dev` on ports 5174 and 5175 against
  the same `.dev/stapes.db` as yours, playing `data/world-staging.json`, so stop
  your `bun dev` in that worktree first: only one process can hold the
  database, and your next `bun dev` builds the whole island back. `CHROMIUM_PATH` overrides the
  browser it launches; without it, a machine that lacks the build this version
  of Playwright downloads falls back to `/opt/pw-browsers/chromium`
  (`scripts/chromium-path.ts`)
- `bun run typecheck` — route typegen, then all three tsconfigs
- `bun run lint` — oxlint, run under Bun so it can load the TypeScript plugin
  in `lint/plugin.ts`, whose `stapes/no-comments` rule rejects every comment
  but `/** */` blocks and directives. The built-in rules it turns off each have
  their reason in `docs/tooling.md`
- `bun run format` — oxfmt, configured in `.oxfmtrc.json`.
  `bun run format:check` is the same question without writing, which is what
  CI asks. Markdown is not formatted, and neither are `data/world.json`,
  `data/world-staging.json`, `data/map.json` or `data/tiles.json`, whose writers
  own their shape — `docs/tooling.md` has a
  paragraph on each
- `bunx changeset add` — write the line this pull request adds to the
  changelog, for players; `--empty` for one they cannot notice. CI fails a pull
  request without one. `.changeset/README.md` has how to word it
- `bun run generate` — overwrite `data/tilesets.json`, `data/tiles.json`,
  `data/map.json` and `data/tilesets/basic.png` with an eight-by-eight test
  world. It replaces the authored world rather than adding to it, so it is not a
  setup step
- `bun run generate:complement` — paint the inverse of an autotile block into
  another block of the same sheet: each cell gets the source block's full cell
  wherever the source cell is transparent. Which blocks, on which sheet, is the `JOBS`
  list at the top of the script
- `bun run generate:water` — redraw `data/tilesets/water.png` and the `water`
  tile's 256 slices: water painted in one key colour, which the world shader
  replaces with the tile's `colorCycle` ramp, inside a wet line of black at
  30%, with the bank left out so the ground under the water shows. Writes the
  `colorCycle` with the sheet, since the key is baked into it
- `bun run generate:camp` — copy the two canvas tents out of the tiny-ranch
  sheet onto the cell grid of `data/tilesets/camp.png` and cast the bedroll in
  its four facings below them; writes the `tent`, `tent-2` and `bedroll` tiles.
  `PREVIEW=<dir>` also writes each bedroll facing cast four times larger.
- `bun run generate:low-roofs` — draw the low-pitch roof into the free right-hand
  side of `data/tilesets/roofs.png` and write its six tiles: `low-roof-<colour>`,
  an eave rising two units across its cell, and `low-roof-<colour>-ridge`, a
  one-unit ridge on the same pitch, in red, yellow and blue. Geometry drawn
  through the game's own projection, shaded with `roof-1`'s shingle pattern
- `bun run generate:thatched-roofs` — draw the thatched roof into rows 8 to 11
  of `data/tilesets/roofs.png`, growing the sheet, and write its four tiles:
  `thatch-roof` and `thatch-roof-ridge` for a steep roof, `low-roof-thatch` and
  `low-roof-thatch-ridge` for a low one. Cast with the low roofs' caster
  (`scripts/roof-caster.ts`) in courses of straw with moss; the steep pair
  takes its outline from `roof-1` and `roof-3`
- `bun run bake:bodies` — turn the creature models in `scripts/*-model.ts` into
  `app/render/models/bodies.json`, which the game draws them from in 3D. Run it
  after changing one of those models
- `bun run bake:stills` — turn the models of furniture, items, buildings and
  plants in `scripts/still-models/` into the JSON files the game draws them
  from. Run it after changing one
- `bun run generate:ramps` — redraw `data/tilesets/ramps.png`, the `ramp` and
  `stone-stairs` sprites in all four facings, cast through the game's own
  projection in the colours of the single sprite each had before. Rewrites only
  the two tiles' sprite fields; their `climbFrom` stays authored
- `bun run generate:hats` — redraw `data/tilesets/human_hats.png`, every hat
  in `HUMAN_PARTS`, each modelled as solids around the head and cast through
  the game's own projection in every frame. A new hat is an entry in
  `HUMAN_PARTS` plus a model in the script's `HATS`, which the typecheck
  requires. A hat whose model names an `icon` also redraws that cell of
  `data/tilesets/equipment.png` from the same model, seen from the front.
  `PREVIEW=<dir>` also writes `hats.png` there, every hat on a head at 12×,
  and `hat-icons.png`
- `bun run generate:held` — redraw `data/tilesets/human_held.png`, every
  weapon and shield a human holds, one frame per facing, from
  the models in the script. Where each hand holds them is `HELD_PLACEMENT` in
  `app/lib/heldPlacement.ts`. `PREVIEW=<dir>` also writes each part in each
  hand at 12×.
- `bun run generate:clothes` — redraw the clothes listed in the script's
  `CLOTHES` in `data/tilesets/human_clothes.png`, and their icons in
  `equipment.png`. Each is coloured into a hand-drawn template part, so it
  keeps that part's silhouette and arms: a trunk fitted to the template's
  pixels in every frame, and anything worn on it, is cast through the game's
  projection, and each pixel takes the colour of the solid it lands on.
  Clothes not listed are drawn by hand and left alone. `PREVIEW=<dir>`
  writes `clothes.png` and `clothes-icons.png` there
- `bun run generate:respawn` — redraw `data/tilesets/respawn.png`, the two-frame
  marker the `respawn-point` tile wears. Geometry rather than pixel art, so the
  shape and its palette entries live in the script where a diff can read them
- `bun run generate:spell-projectiles` — redraw `data/tilesets/spell-projectiles.png`,
  the neutral, water, nature and fire bolts at each of three tiers, cut from
  `tiny-ranch-tiles.png` and repainted in palette colours, with the thorn, the
  leaf, the trident and the diagonal flame drawn in the script. Which source pixel takes which palette entry is a
  table per element in the script; the tiles that fly them are authored in
  `data/tiles.json`
- `bun run generate:cave-wall` — redraw `data/tilesets/cave-wall.png` and the
  slices of the cave walls on it: `cave-wall`, rock whose face stands on the half
  line of its cell wherever it meets open ground, so a passage one cell wide
  shows a cell of floor, and `cave-wall-sloped`, the same outline at the ceiling
  widening to the cell's edge at the floor, each in red rock and in grey. Also
  `hill-wall`, the sloped wall with a wider top that hills are built of, the
  same wall in three regional rocks (`hill-wall-frost`, `hill-wall-sandstone`,
  `hill-wall-basalt`), and
  `hill-cave-mouth`, the cell a cave leaves a hill through, with one for each
  rock (`hill-cave-mouth-frost`, `-sandstone`, `-basalt`)
  (`cave-wall-grey`, `cave-wall-sloped-grey`). Every corner is rounded. Geometry
  too, drawn through the game's own projection; the variants, the shape rules
  and the palette entries are constants in the script
- `bun run generate:masonry` — redraw `data/tilesets/masonry.png` and the tiles
  on it: `marble-pillar-bottom`, `-middle` and `-top`, half a level each, cast
  through the game's projection so any number of middles stack without a seam,
  with `-cracked` versions of each (and a second middle, `-cracked-2`) and
  `marble-pillar-broken`, a snapped end that takes the place of a top;
  `marble-block`, a half block a temple's podium, step and roof are built of;
  and `flagstone-floor` and `slate-floor`, each with an `-inner` variant cut by
  the wooden floor's masks for use under a half wall. New tiles are appended to
  `data/tiles.json`; a tile already there has only its sprite fields rewritten
- `bun run generate:shore-foam` — redraw `data/tilesets/shore-foam.png` and
  `shore-foam`, the surf laid over the `water` along a beach: a strip of wet
  sand and a line of foam on every side that faces dry land, washing in and out
  over eight frames, one frame apart per cell so the wave runs along the shore
- `bun run generate:swamp` — redraw `data/tilesets/deep-water.png`,
  `swamp.png` and `swamp-plants.png`. `deep-water` and `swamp` are
  each painted in its `colorCycle` key colour, faded out in opacity towards
  every side they do not connect on, on sheets marked `translucent`. `reeds`,
  `cattails`, `duckweed` and `swamp-lily` are cast through the game's
  projection with the hats' caster, each with a `-trodden` twin it swaps
  for as a pressure plate while something stands in its cell. New tiles are appended to
  `data/tiles.json`; a tile already there keeps its rules and has only its
  sprite fields rewritten
- `bun run generate:swamp-trees` — redraw `data/tilesets/swamp-trees.png`:
  `dead-tree`, `dead-tree-twisted`, `mossy-dead-tree` and `dead-snag`, leafless
  trees grown from a seed per species and cast through the game's projection.
  The growth settings and seeds are constants in the script
- `bun run generate:deep-woods` — redraw `data/tilesets/deep-woods.png`:
  the old tree as stacked pieces: `old-tree` (a level of trunk on buttress
  roots), `old-tree-trunk` (half a level) and `old-tree-crown` (four
  crowns, picked per cell), with growth rings on the cut top of the base
  and the trunk,
  `fallen-log` (2×1, an uprooted trunk with its root plate on edge),
  `tree-stump`, and the ground cover `fern` with its `fern-trodden`
  twin, `undergrowth` and `tree-roots`, all cast through the game's projection
  with `limb-caster` and `model-caster`. `bun run scene scripts/scenes/deep-woods.json`
  draws them beside the forest and swamp tiles, and `scripts/scenes/old-trees.json`
  draws old trees of every height
- `bun run generate:apple-trees` — redraw `data/tilesets/apple-trees.png`:
  `apple-tree`, a low trunk forking under a wide crown, ray-traced in the
  game's projection. The crown is a dark core under a shell of evenly spaced
  leaf bundles, each shaded as its own ball, in the hand-drawn `tree`'s greens
  and outline, with no pixel left matching none of its neighbours. A crown
  that touches the sprite's top or left edge, or runs straight for too long,
  is rebuilt with its bundles moved. `PREVIEW=<dir>` also writes a 12× copy
  there; `DRY=1` writes nothing into `data/`
- `bun run generate:waterfall` — redraw `data/tilesets/waterfall.png`:
  `waterfall-top`, `-middle` and `-base`, half a level each and eight frames,
  a sheet of water on the north edge of its cell that stacks without a seam
  against the cliff north of it, with a heap of foam at the base
- `bun run generate:wisps` — redraw `data/tilesets/wisps.png`: `ember-wisp`,
  `tide-wisp` and `moss-wisp`, eight frames each of a glow that pulses and
  bobs, a near-white core fading through the element's palette colours and
  out in opacity. The sheet is marked `translucent`. It writes the sprite and
  its light, and leaves the battler, brain, respawn and particles authored on
  the tile alone
- `bun run generate:desert` — redraw `data/tilesets/desert.png`,
  `data/tilesets/desert-dunes.png` and their tiles. `sand` is a scatter
  tile that is plain sand in all but about one cell in nine, where it wears one
  of five curved dents, each with a plain border so any face sits beside any
  other without a seam; the script refuses a face that marks its border.
  `sand-dune` and `sand-dune-crescent` are 4×4 dunes placed over several
  cells: a height field cast through the game's projection, with the crest on
  the 45-degree diagonal and the slip face drawn as shadow at an opacity, on a
  sheet marked `translucent`. `bleached-bones` scatters a skull, a rib cage and
  loose bones. `saguaro`, `barrel-cactus` and `prickly-pear` are cast with
  `scripts/limb-caster.ts`, the caster the swamp trees use. `PREVIEW=<dir>`
  also writes `sand.png` there, a field of the sand faces picked the way
  the renderer picks them
- `bun run generate:lava` — redraw `data/tilesets/lava.png` and its tiles. All
  three are autotiles with `dirt`'s rounded outline, read from `floors.png`,
  and are meant to be stacked: sand, `basalt`,
  `lava-crust`, `lava`, each with its own edge over the layer beneath.
  `lava` is 16 frames of a sum of waves, each with a spatial frequency chosen
  so that the per-cell frame offset (`phase`) carries it across the cell border
  unbroken; its edge is a black rim. It emits light, slows a body to half speed
  and sets it `burned` on step, as a campfire does. `lava-crust` is black with
  24 seeded crack layouts held as still frames, one per cell by its `phase`,
  each meeting its neighbours' cracks at the cell edges (see `docs/notes.md`);
  its edge frays into whatever lies under it. `basalt` is a dark floor whose
  column joints vary from cell to cell the same way
- `bun run generate:ice` — redraw `data/tilesets/ice.png` and its tiles. `snow` is a scatter tile
  that is plain in most cells and wears a white drift mark in the rest, each
  face with a plain border as the sand has; it walks 15% slow. `ice` is an
  autotile sheet with a white rim and clear corners, which lies over `snow` as
  a frozen lake or over `deep-water` as a crossing, and walks 30% fast.
  `snowy-pine` and `snowy-rock` are models cast with `scripts/model-caster.ts`;
  `PREVIEW=<dir>` also writes each face cast four times larger
- `bun run generate:cats` — cast every cat from `scripts/cat-model.ts` into
  `data/tilesets/cats.png` and write the art of the shared `cat`, the seven
  coats (`cat-black`, `cat-grey`, `cat-white`, `cat-brown`, `cat-cream`,
  `cat-tuxedo`, `cat-blue`) and the named cats that wear them. Facing south
  and east it is cast with a short tail, facing north with a tall one, and
  facing west is the north frames transposed. A coat tile that does not exist
  yet starts as a copy of the `cat` tile, so its behaviour and stats are the
  cat's until edited. `scripts/scenes/cats.json` shows every coat on grass
- `bun run generate:snow-beasts` — redraw `data/tilesets/snow-beasts.png` and
  the sprites of `snow-wolf` and `yeti`. The snow wolf is cast from the same
  model as the wolf (`scripts/wolf-model.ts`) in snow colours, so it follows
  any change to the wolf's shape. The yeti is a 3D figure of bones (chest,
  shoulders, head, horns, arms, fists, legs, feet) rendered through the game's
  projection in four facings and three poses of a stride: fur roughened by
  noise, bare skin on the hands, feet and face, and a toon render's lines:
  one where a part passes in front of another with air between them, none
  where two parts join. `PREVIEW=<dir>` also writes the standing
  pose of each facing six times larger, which takes about a minute. It leaves
  the battler, brain and respawn authored on each tile alone
- `bun run generate:spinner` — render `public/crystal-spinner.gif`, the loading
  spinner: a crystal modelled in Three.js, rendered in headless Chromium and
  snapped to the logo's sixteen colours. Shape, light and timing are constants
  at the top of the script. `CHROMIUM_PATH` overrides the browser Playwright
  launches; `PREVIEW=<dir>` also writes a 4× copy there. One frame of the same
  crystal becomes `public/favicon.ico` (32 and 64 px) and
  `public/apple-touch-icon.png` (180 px, on the ink background)
- `bun run build:map <tree.json> [--out map.json] [--scene scene.json]` — build
  a map from a map tree (`app/editor/compose/`): a JSON tree of components such
  as an island, a forest, a house, a road and a river, each in a frame relative
  to its parent. `--scene` writes the same cells for `bun run scene` to draw.
  Exits 1 after listing every node that could not be built.
  `app/editor/compose/demo.json` is a small example, and `/admin/compose` edits one.
  `data/world.json` is the world's tree, a whole island built from every
  component, and `data/world-staging.json` the small one staging and the
  previews play (`SEED_TREE`). The server builds the same map at start, in
  `server/worldMap.ts`, and writes it as `data/map.json` under `bun dev`. The
  Docker image builds both trees ahead of time into `data/built/`
  (`bun server/worldMap.ts --prebuild data world.json world-staging.json`).
  That image is built on a GitHub runner by `.github/workflows/image.yml`;
  Coolify deploys `Dockerfile.pull`, which only pulls it.
- `bun run build:world` — build `data/map.json` from `data/world.json` the way
  the server does at start, for the `verify` checks and benches that read
  `data/map.json` without a server running. CI runs it before them
- `bun run generate:island` — write Rune Isle to `data/map.json` from
  `scripts/island/`: the reference generator's height, lakes and rivers inside
  the coastline of `docs/lore-map.webp`, terraces and ramps, roads and bridges,
  the towns, the camp, the inn, the lighthouse, the harbour ruins and the
  wreck, what grows on each kind of ground, and the caves under it
  (`scripts/island/caves.ts`). It also writes
  `data/map-staging.json`, a corner of the same island for the staging world,
  and `docs/map.md`, the table of who lives and works where. It replaces the
  map rather than adding to it; `--seed` and `--scale` change the island
- `bun run preview:island` — draw the island top-down to a PNG, one pixel a
  cell, and print its cell count per level and each road's length in cells and
  seconds. `--plan` draws the sites, ramps and bridges as well; `--scale` tries
  another size without writing a map
- `bun run raise:hills` — raise hills and mountains out of the open country in
  `data/map.json` and put ramps on them, then walk the map with the game's own
  movement rules and refuse to write it if a cell a player could walk to before
  can no longer be walked to. The shape of the relief is the `HILLS` block at
  the top of the script; `--dry-run` reports without writing
- `bun run carve:hill-caves` — dig caves into the rock `raise:hills` left
  inside hills two or more levels tall, each with a tunnel out to a cliff face,
  stalagmites and bats, then walk the map with the game's own movement rules
  and bake its light, and refuse to write it if a carved cell cannot be walked
  to, a cell that could be walked to before no longer can, or daylight reaches
  the back of a cave. What to dig is the `CAVES` block at the top of the
  script; `--dry-run` reports without writing
- `bun run slope:hills` — turn the vertical cliffs `raise:hills` built into
  slopes: the `half-stone` fill becomes `hill-wall`, the ground at every
  drop becomes a brink, and each tunnel `carve:hill-caves` dug comes out
  through a `hill-cave-mouth`. It walks the map before and after and refuses to write
  it if the cells a player can walk to are not the same. Run it after
  `raise:hills` and `carve:hill-caves`; `--dry-run` reports without writing
- `bun run grow:mushrooms` — put mushroom patches, about a quarter of them
  blue, on the bare floor of every cave, a few to a cluster, and inside the
  flower ring round every wisp, on cells a player can walk to. A picked patch
  grows back where it was, so these are the only places mushrooms grow. How
  many is the `MUSHROOMS` block at the top of the script; `--dry-run` reports
  without writing
- `bun run thin:forests` — fell trees at the edge of every wood outside the
  town, in ragged bays, keeping lone trees and every gap two cells wide, then
  walk the map with the game's own movement rules and refuse to write it if it
  strands anybody. It prints reachable cells, dead ends and detour before and
  after. It runs once; `--dry-run` reports without writing
- `bun run thin:bushes` — remove 60% of the bushes outside the town, crowded
  ones first, and refuse to write the map if it strands anybody. It runs once;
  `--dry-run` reports without writing
- `bun run ramp:hills` — lay ramps up the sloped hills: onto hilltops nobody
  can walk onto, and as shortcuts where the walk round from the foot of a
  cliff to its top is long. It walks the map with the game's own movement
  rules, undoes any ramp that strands anybody, and prints each ramp. It runs
  once; `--dry-run` reports without writing
- `bun run verify landscape` — check the ground of `data/map.json`: rivers
  that join only at a corner, rivers through grass whose bed or banks are
  grassed, mud by water,
  rivers on the wrong ground, a river spilling south or east over a cliff
  with no waterfall, snow below level 3, specks of ground, borders drawn
  straight, and deserts or snowfields too crowded. `generate:island` runs it too and
  writes nothing when it fails. CI runs it
- `bun run verify stranded` — walk `data/map.json` from where a player starts,
  drops off ledges included, and list every place they could get to and not
  leave. `--image <file.png>` draws the map with those places in red. CI runs
  it and, when it fails, uploads the picture as the `stranded` artifact
- `bun run generate:grass` — draw `data/tilesets/grass.png` and write the
  `grass` autotile: grass with a ragged edge and a translucent shadow on its
  south and east, in six columns of edges the renderer picks between by
  position. `generate:island` lays it over sand or snow; a path is where it
  is not
- `bun run generate:ledges` — draw `data/tilesets/ledges.png` and write the
  `grass-ledge`, `sand-ledge` and `snow-ledge` tiles: the tufted rim `raise:hills` lays on
  the ground wherever it stops at a drop, so two levels of the same grass do
  not read as one
- `bun run generate:brinks` — draw `data/tilesets/brinks.png` and write the
  `grass-brink`, `sand-brink` and `snow-brink` tiles: the ground cut to the outline
  `hill-wall` has at its ceiling, which `slope:hills` lays over the edge of
  every hill
- `bun run generate:stalagmites` — draw `data/tilesets/stalagmites.png` and
  write the `stalagmite`, `stalagmite-grey` and `ice-spike` tiles: four
  clusters of tapered cones, in the colours of `cave-wall`, of
  `cave-wall-grey` and of `ice`, cast through
  the game's projection the way the swamp trees are
- `bun run generate:corpse` — draw `data/tilesets/corpse.png` and write the
  `human-corpse` tile a player becomes when they die and the `human-skeleton`
  it rots into, both drawn by hand at the scale of the `player` sprite
- `bun run generate:bear` — draw `data/tilesets/bear.png` and write the `bear`
  tile: a 3D model cast through the game's projection by
  `scripts/model-caster.ts`, once for each facing and walking pose.
  `PREVIEW=<dir>` writes the sheet enlarged and each facing cast six times
  larger instead of touching `data/`. The brain and battler in the script are
  only what a new tile starts with; a re-run leaves the ones in `tiles.json`
  alone
- `bun run generate:bog-imp` — draw `data/tilesets/bog-imp.png` and point the
  `bog-imp` tile at it, cast through `scripts/quadruped-caster.ts` from
  `scripts/bog-imp-model.ts`: a short lime goblin, mostly head, in a two-cell
  frame, standing and in a four-frame stride. Only the drawing is generated,
  and its brain, battler and spells stay as authored. `PREVIEW=<dir>` writes
  the sheet enlarged instead
- `bun run generate:cyclops` — draw `data/tilesets/cyclops.png` and point the
  `cyclops` tile at it, cast through `scripts/quadruped-caster.ts` from
  `scripts/cyclops-model.ts`: a hunched one-eyed cave giant whose arms and
  legs are jointed limbs, in a six-cell frame, standing and in a four-frame
  stride. Only the drawing is generated, and its brain, battler and spells
  stay as authored. `PREVIEW=<dir>` writes the sheet enlarged instead; a full
  cast takes about a second
- `bun run generate:deer` — draw `data/tilesets/deer.png` and point the `deer`
  tile at it, cast through `scripts/quadruped-caster.ts` from
  `scripts/deer-model.ts`: a stag with the wolf's kind of jointed legs and
  four-frame trot in a five-cell frame, and antlers drawn as outlined lines
  one pixel wide over the cast. Only the drawing is generated, and its brain and battler stay
  as authored. `PREVIEW=<dir>` writes the sheet enlarged instead; a full cast
  takes under a second. `scripts/scenes/deer.json` shows every facing
  beside the wolf, the boar and the rabbit
- `bun run generate:sheep` — draw `data/tilesets/sheep.png` and write the
  `sheep` tile's drawing, cast through `scripts/quadruped-caster.ts` from
  `scripts/sheep-model.ts`: a lumpy white fleece on short grey-brown legs
  with a dark face. Its brain, battler and respawn are authored in
  `tiles.json` and survive a re-run. `PREVIEW=<dir>` writes the sheet enlarged instead.
  `scripts/scenes/sheep.json` shows every facing beside the deer and a flock
- `bun run generate:wyvern` — draw `data/tilesets/wyvern.png` and write the
  `green-wyvern`, `red-wyvern` and `grey-wyvern` tiles, cast through
  `scripts/quadruped-caster.ts` from `scripts/wyvern-model.ts`: a wyvern
  hovering in a seven-cell frame, its body pitched head up and its two legs
  hanging, in a four-frame wing beat that plays standing still and moving.
  The wing membranes are the caster's `sheets` and their fold lines its
  one-pixel `strokes`. The model is cast once in codes and painted in each
  colourway's palette. Only the drawing is generated: each tile's brain,
  battler, spells and respawn are authored in `tiles.json` and survive a
  re-run. `PREVIEW=<dir>` writes the sheet enlarged instead; a full cast
  takes about ten seconds. `scripts/scenes/wyvern.json` shows every
  facing of all three beside the cyclops, the player and the wolf
- `bun run generate:trolls` — draw `data/tilesets/trolls.png` and point the
  `cave-troll`, `troll`, `river-troll` and `moss-troll` tiles at it, cast
  through `scripts/quadruped-caster.ts` from `scripts/troll-model.ts`: one
  stooped, long-armed troll body in four kinds, the cave troll (fire), the
  plain troll, the river troll (water) and the moss troll (nature), each
  standing and in a four-frame stride. Only the drawing is generated, and
  each troll's brain, battler and spells stay as authored. `PREVIEW=<dir>`
  writes the sheet enlarged instead; a full cast takes about ten seconds
- `bun run generate:forest-beasts` — draw `data/tilesets/forest-beasts.png`
  and write the `boar`, `raccoon` and `wolf` tiles, cast the way the bear is
  from one four-legged model in `scripts/quadruped-caster.ts` with a part list
  each: the boar's bristled ridge and snout, the raccoon's mask and ringed
  tail. The wolf has more: legs jointed at stifle and hock or elbow and wrist,
  a four-frame trot, a body drawn half as long again facing south and east,
  where it walks towards the viewer and the projection lays its length over
  its height, and the yeti's kind of line wherever its tail or a leg is seen
  against another piece well behind it. `PREVIEW=<dir>` writes the sheet
  enlarged instead of touching `data/`, and `LARGE=1` with it also casts each
  facing six times larger. As with the bear, the brain
  and battler in the script are only what a new tile starts with
- `bun run generate:snake` — draw `data/tilesets/snake.png` and write the
  `snake`, `cobra` and `anaconda` tiles, cast through
  `scripts/quadruped-caster.ts` from `scripts/snake-model.ts`: a body with no
  legs, swept as a tube along an S-shaped wave under a flat head, sized and
  coloured per kind. The cobra rears higher and spreads a hood; the anaconda
  is twice as thick and keeps its head low. Four slither frames each move the
  wave a quarter on towards the tail; the standing frame holds the head up
  with the tongue out. The snake's brain and battler stay as authored, and the
  cobra's and anaconda's in the script are only what a new tile starts with.
  `PREVIEW=<dir>` writes the sheet enlarged instead
- `bun run generate:spiders` — draw `data/tilesets/spiders.png` and write the
  `spider`, `giant-spider`, `spider-web` and `web-shot` tiles. The two spiders
  are cast through `scripts/quadruped-caster.ts` from `scripts/spider-model.ts`:
  a head and abdomen with eight legs swept as tubes, walking on alternate sets
  of four. The giant has a five-cell frame. The web and the web-shot are drawn by
  hand. As with the bear, the brains and battlers in the script are only what
  a new tile starts with. `PREVIEW=<dir>` writes the sheet enlarged instead; a
  full cast takes about two seconds. `scripts/scenes/spiders.json` shows every
  facing beside a slime and a snake, with webs on grass and dirt
- `bun run generate:shore-beasts` — draw `data/tilesets/shore-beasts.png` and
  write the `wreck-crab`, `surf-eel`, `crate-mimic` and `drowned-sailor`
  tiles, cast through `scripts/quadruped-caster.ts` from
  `scripts/shore-beasts-model.ts`. The eel's body runs under the ground plane,
  which the cast never draws, so only its reared neck and the crests of its
  coils show. The mimic's frames are put together by `scripts/mimic-art.ts`
  from `wooden-box`'s own art: up on cast legs, gnawing standing and walking,
  its lid the box's top swung open on its hinge and drawn by casting each
  pixel back onto it. Shut, it is the box on legs. The script also writes
  `mimic-crate`, a copy of `wooden-box` whose Open turns it into the mimic.
  The crab is modelled claws-forward and turned a quarter, because it walks
  sideways. Frames of different sizes are stacked down the sheet by
  `scripts/beast-sheet.ts`. The brains and battlers in the script are only
  what a new tile starts with. `PREVIEW=<dir>` writes the sheet
  enlarged instead
- `bun run generate:fire-beasts` — draw `data/tilesets/fire-beasts.png` and
  write the `dune-vulture`, `cinder-toad`, `salamander-matriarch`,
  `salamander-hatchling` and `salamander-egg` tiles, from
  `scripts/fire-beasts-model.ts` the same way. The vulture hovers and beats
  its wings standing still as well as moving; the hatchling is the matriarch's
  model at half her size and in the egg's orange. The egg is cast by
  `scripts/model-caster.ts`. `PREVIEW=<dir>` as above
- `bun run generate:mountain-beasts` — draw
  `data/tilesets/mountain-beasts.png` and write the `ridge-goat` tile from
  `scripts/goat-model.ts`, on the deer's frame and legs, coloured like a
  Valais blackneck. Its horns and beard are outlined one-pixel lines, as the
  deer's antlers are.
  `PREVIEW=<dir>` as above
- `bun run generate:wild-beasts` — draw `data/tilesets/wild-beasts.png` and
  write the `reed-heron`, `glass-scorpion`, `frost-moth`, `peat-man` and
  `cave-olm` tiles from `scripts/wild-beasts-model.ts`, with the leg and pose
  helpers `scripts/shore-beasts-model.ts` exports. The heron keeps to water
  (`movesOn`); the olm swims but crawls cave floors, since in water the wade
  cut hides a body that low; the moth hovers, beating its wings standing still as
  well, and gives off a cold light on every frame. `PREVIEW=<dir>` as above
- `bun run generate:slimes` — draw `data/tilesets/slimes.png` and rewrite
  the art of the six slimes, cast through `scripts/quadruped-caster.ts` from
  `scripts/slime-model.ts`: a glossy dome of jelly that squashes, hops and
  lands, with a ball floating in it that shows through the jelly (`core`),
  and a crown for its element: a drop of water, flames, or a sprout. The
  small slimes are the same model smaller, with no ball. Only the art is
  written; brains and battlers stay as authored. `PREVIEW=<dir>` as above
- `bun run generate:bat` — draw `data/tilesets/bat.png` and rewrite the
  `bat`'s art from `scripts/bat-model.ts`: membrane wings scalloped between
  three long fingers, beating in four frames standing or moving
- `bun run generate:training-dummy` — draw `data/tilesets/training-dummy.png`
  and rewrite the `training-dummy`'s art from `scripts/training-dummy-model.ts`,
  cast side-on, facing east: a stuffed burlap man on a post with a target on its
  chest and a plain sack for a head
- `bun run preview:beast <model.ts> <EXPORT> [--on <ground tile>] [--out <dir>] [--scale <n>]`
  — cast one `Beast` a model module exports, every facing and pose, and
  write `<dir>/<id>.png` enlarged on the commonest colour of the ground tile's
  art (`grass-2` unless `--on` names another), with a line between frames.
  For judging a creature on the ground it lives on; `data/` is not touched
- `bun run guide:cast <guides.ts> [--out <file.png>] [--scale <n>]` — cast
  the `Guide` a module exports by default, solids built from `box`, `rotate`
  and `union` in `scripts/guide-cast.ts`, and write its frames as one sheet:
  where a hinged lid's or a wing's edge falls at each angle, to hold hand-made
  art against
- `bun run generate:gold` — draw `data/tilesets/gold.png` and write the money:
  `gold`, worth 1, and `gold-bar`, worth 100, both piling to 100. Drawn by
  hand, a coin from above and the bar as a 2 px box
- `bun run generate:mushrooms` — draw `data/tilesets/mushrooms.png` and write
  the mushrooms: the `mushroom` item, a short meal, and `blue-mushroom`, a
  poisonous one that looks like it, both piling to 32; and for each, the patch
  it is picked from and the picked patch that grows back into it, in three
  faces. The sprites are 3D models cast through the game's projection by
  `scripts/model-caster.ts`; `PREVIEW=<dir>` also writes each face cast four
  times larger
- `bun run generate:cauldron` — write `cauldron` from the full cauldron in
  the Ultima VI sheet (`ultima-vi.png`, 240,336), recoloured to our palette,
  with bubbles rising and popping on the stew over four frames. Its steam is a
  particle emitter authored on the tile
- `bun run generate:smithy-forge` — draw `data/tilesets/smithy-forge.png` and
  write `smithy-forge`, the blacksmith's forge a smithy stands beside its
  anvil: a squat stone hearth with coals sunk into its top and an arched mouth
  on its south face, after the Ultima VI forge, glowing over four frames. It is
  cast by `scripts/model-caster.ts`; `PREVIEW=<dir>` also writes each frame
  cast four times larger
- `bun run generate:lanterns` — draw `data/tilesets/lanterns.png` and write
  `lantern` and `candle`, each with its unlit tile and a `switch` between the
  two. A lantern is an iron-framed glass box lit from inside, short enough to
  lift onto a wall with a placement's foot; a candle is a taper on a brass dish
  whose flame is a particle emitter on the lit tile. The sprites are 3D models cast by
  `scripts/model-caster.ts`; `PREVIEW=<dir>` also writes each frame cast four
  times larger
- `bun run generate:bookshelves` — draw `data/tilesets/bookshelves.png` and
  write the bookshelves: `bookshelf`, `bookshelf-sparse` and `bookshelf-tomes`,
  each facing four ways, with its back to the edge of the cell behind it. Each
  is a container of 8 nobody can carry off, so books are shelved in it and
  read from their cards. The shelf and its books are voxels cast through the
  game's projection by `scripts/model-caster.ts`, edged as `table` and
  `chair` are; `PREVIEW=<dir>` also writes each facing cast four times larger
- `bun run generate:runes` — draw `data/tilesets/runes.png` and point every
  `rune-*` item at it, write the three blank runes, and draw the three
  essences into `data/tilesets/essences.png`. A rune is a slab in its material
  (bone, crystal or obsidian) with a 5×6 mark carved into it, coloured by its
  element; an essence is a twinkling, floating star in its element's colours,
  faded with stepped opacity like the wisps, and lit in that colour. The
  glyphs, materials and colours are tables at the top of the script
- `bun run generate:spoils` — draw `data/tilesets/spoils.png` and write the
  parts a creature leaves when it dies: `rat-tail`, `bat-wing`, `bear-claw`,
  the three slime jellies, the three wisp leavings and the rest. Each is an
  8×8 drawing lying flat on the ground, given as rows of letters with a
  palette index per letter, with a dark edge under every pixel that has
  nothing below it. Their drop chances and prices are authored, not generated
- `bun run generate:rune-temple` — draw `data/tilesets/rune-temple.png` and
  write the rune temple's props: `rune-forge`, which is a basin from
  `tiny-ranch-tiles.png` recoloured, with its basin filled flat and a shimmer sweeping across it; two
  mineable `obsidian-vein` faces; and the `obsidian-shard` item they drop. The veins
  and the item are cast by `scripts/model-caster.ts`; `PREVIEW=<dir>` also
  writes each cast four times larger
- `bun run generate:lighthouse` — draw `data/tilesets/lighthouse.png` and
  write the lighthouse's tiles: rubble and limewashed tower walls with their
  diagonal corners, arrow slits and doorways, the stone arcade, crenellated
  parapet and setback ledge autotiles, a pedestal that works as a pressure
  plate, the 3×3 stone roof and `wyrd`, the rune on its plinth at the top. All are cast
  through the game's projection by `scripts/model-caster.ts`; `PREVIEW=<dir>`
  also writes the small ones cast four times larger
- `bun run seed` — copy `data/` into the `blob` table of the database in
  `DATA_DIR`. The server has to be stopped, since it holds the file, and the
  world keeps its checkpoint. Rarely needed: every deploy already does this
  through `POST /api/seed`, which also rebuilds the world's board, and `bun dev`
  reads `data/` directly
- `bun run bench:server` — tick the world headless against `data/map.json`
  with players standing in a few scenarios, and print what a tick costs and
  how many bytes it puts on the wire. `--scenario <name>` for one,
  `--seconds <n>` for a shorter run, `--scale <n>` to put `n` of every resident
  on the map, each copy on a nearby cell with the same floor, `--weather rain`
  (or `fog`) to tick it under that sky everywhere
- `bun run bench:respawn` — take respawning items off their cells on
  `data/map.json`, one per checkpoint, and print what each checkpoint costs
  and how many bytes it writes
- `bun run bench:realm` — fill a fresh database to production's size
  (`--characters` 560) and time the two reads a realm
  refresh makes, each `--rounds` (20) times
- `bun run bench:idle` — load `data/map.json` into a real `GameServer`, seat
  one player and let them leave, then print how many ticks the empty world
  runs over `--seconds <n>` (20) and the CPU they cost. A world at rest runs
  none
- `bun run bench:walk` — build the world from `data/world.json` into a real
  ticking `GameServer`, seat one player at the spawn and move them a cell
  every 200ms along a line (`--cells` 150, `--dx` 0, `--dy` -1, north), then
  print what a tick cost, how much of the slowest was putting chunks back on
  the board, and how late ticks started. Runs differ by several milliseconds
  at the tail, so compare a few of each
- `bun run bench:crowd` — seat a crowd of walking players on a real
  `GameServer` against `data/map.json`, and print the tick rate the world
  keeps, what a tick costs and which parts of it cost that. `--players <n>`
  (1000), `--clustered` to seat everybody at the spawn, `--idle` to have
  nobody walk, `--deflate` to pay for compression too, `--sample <file>` to keep one player's frames,
  `--profile <file>` for a CPU profile of the measured window alone. It exits
  1 if the server refuses any of the players, since its figures are then for a
  smaller crowd. Run it with `BUN_OPTIONS=` empty if your shell sets `--smol`,
  which collects garbage far more often than production does. `docs/notes.md`,
  "A thousand players, profiled", has what it measured and how to compare runs
- `bun run bots --qty 10 --url runeisle.com` — play `--qty` bots
  against the world at `--url` (`https://` is assumed when no scheme is
  given; the default is `http://localhost:3000`). Each signs in as a player,
  with a name from the game's name generator and an account created the first
  time, and plays the tutorial and then for gear: hunting, gathering, picking
  things up and trading with NPCs. With `OPENAI_API_KEY` set, a model
  (`gpt-5-nano`) also answers players who talk to them and can change their
  goals. They run in one process over worker
  threads; ten took about 70% of one core and 650 MB. `BOT_PASSWORD` sets the
  accounts' password, and `STAPES_ORIGIN` the origin they claim, which
  defaults to the URL. What they learn of where NPCs stand is kept in
  `BOT_MEMORY_DIR` (default `.dev/bots`), one SQLite file per world. A server started with `BOTS=n` (`bun dev`, `bun run
  start`) runs `n` of them itself. `docs/notes.md`, "A bot is a player in
  another process", has how it works
- `bun run bench:bots --b <ref>` — compare how bots play under two versions
  of the code, A (`--a`, default `origin/main`) and B (`--b`, default `HEAD`).
  Each version is checked out into a temporary worktree and plays `--bots`
  bots (6) for `--hours` game-hours (1) on a real `GameServer` with a virtual
  clock, once per seed for `--seeds` seeds (8), the LLM off. Both versions
  play the same map file, `--map` (`data/map.json` of the checkout you run
  it from), on the same seeds, and the runs are measured by this checkout's
  code. It prints a Markdown table of deaths and kills per bot-hour, the
  gold, gear worth and top mastery a bot ends with, the share of time spent
  recovering, and walks back to a death bag made and abandoned per bot-hour:
  each side's mean with a 95% interval, and B−A over paired seeds, marked
  significant when its interval leaves out zero. `--jobs` (one fewer than
  the cores) runs that many at once. A run of six bots for a game-hour took
  about 55 minutes with eleven at once on a 12-core Mac, so the defaults take
  two hours there; each run prints its progress to stderr every ten
  game-minutes. The `bot-bench` skill says when to run it
- `bun scripts/dump-quads.ts <x0> <x1> <y0> <y1> <zMin> <zMax>` — print, as
  JSON, the sprite quads the renderer would build for that box of cells in
  `data/map.json`, with their depth boxes, to work out draw order without a GPU.
  An optional seventh argument stacks extra tiles first, as
  `x,y,z,tileId[,direction]` separated by `;`. It re-derives the renderer's
  placement rather than calling it, so the two can disagree
- `bun run verify <command>` — run the game's own code on this checkout and
  print what it did, as evidence that a change does what its PR says. It needs
  no server, database or account, and CI runs `content --strict`, `caves` and
  `stranded`. Every command prints
  the commit it ran on, and `--json` prints one JSON object on stdout instead
  of a table. `bun run verify --help` lists the commands; the `verify` skill in
  `.agents/skills/` says which one goes with which kind of change
  - `content` loads every tile, status, brain and dialog in `data/` with the
    game's own resolvers, then checks every id they name and every sprite
    against its sheet. It exits 1 on an error in tiles, statuses or tilesets;
    what it finds in `data/map.json` is a warning, and `--strict` exits 1 on
    a warning too, which is how CI runs it. `--data <dir>` checks another copy
  - `caves` checks every dirt floor on levels -1 to -3 for open sky, daylight
    bright enough to read as a hole, headroom, and a way to walk in, and every
    ramp for somewhere to climb. A deliberate problem is listed in
    `data/verify-exceptions.json` by kind and area, a box from one `x,y,z`
    corner to the other, with a reason; an area with no such problem left in
    it is reported as stale. Failing or stale exits 1
  - `battle <a> <b>` fights two sides through the Arena's `Duel` for every
    seed, both ways round, and reports wins, losses, draws and undecided
    fights with a 95% interval, time to kill, damage per second each way,
    each hand's hit, miss, dodge and absorbed rates, and status uptime, with
    the closed-form figures from `combatMetrics.ts` beside the sampled ones.
    A side is a battler tile id, optionally with masteries and equipment by
    slot: `player:sharp=15,agility=15,toughness=15,weapon=knights-sword`.
    `--seeds`, `--seed`, `--statuses on|off`, `--kit rolled|none` and
    `--max-seconds` change what is fought, and `--trace <seed>` prints one
    fight blow by blow instead. `battle --matrix` fights every creature
    against a player at rungs 10, 15 and 33, holding that rung's sword, as
    one table. `--against <ref>` runs the same fights on another commit, in
    a temporary git worktree that borrows this checkout's `node_modules`,
    and prints the change in each figure: the balance evidence a content PR
    attaches
  - `ratings` bisects, for every creature, the level at which a player with
    Sharp, Toughness and Agility at that level and that level's sword wins at
    least as often as it loses, and prints it beside the rating the creature
    shows and whether that rating is authored. It also prints the creature's
    heaviest blow and its share of the hit points of a player of the
    creature's rating. It is the figure to compare a creature's rating
    against. The Arena casts no spells, so a caster is harder than its even
    level
  - `prices` lists every item's price, whether it was computed from the
    item's stats or authored, beside what the dialog shops charge for it
    today, and names the items with no price, which no merchant trades.
    `--category <name>` shows one category
- `bun run scene <scene.json> --out <file.png>` — draw a few hand-written cells
  with the game's own renderer and no game behind it, and screenshot them. A
  scene lists tile stacks by cell, each tile with an optional facing, plus the
  time of day, zoom and the cell to centre on (`Scene` in `app/lib/scene.ts`;
  `scripts/scenes/` has examples). It starts `bun dev` on free ports for the
  shot unless `--url` names one already running; `--size` and `--scale` set
  the viewport and pixel ratio. The page it drives is `/admin/scene`
- `bun run record:spawn --url <client origin>` — record the landing page's
  background into `app/components/site/media/spawn.{webm,mp4,jpg}`: the island
  around the `player` tile in `data/world.json`, drawn through `/admin/scene`
  for one loop of the waves and foam (70.4 s at 25 fps), so it repeats without
  a seam. Creatures are left out. Needs `bun dev` running and `ffmpeg`, and
  takes about fifteen minutes; run it again when the beach at the spawn changes
- `bun scripts/anchor-tiles.ts` — a one-shot, already run: rewrote
  `data/tiles.json` into the anchored sprite encoding, where a tile names its
  sheet once and every rect is measured from `TileDef.anchor`. `--check` says
  what would change. `normalizeTileDef` still migrates the old encoding on load,
  so this only exists to keep the file readable
- `scripts/cap-previews.sh` and `scripts/prune-preview-volumes.sh` — run by cron
  on the preview server, not here. SETUP.md, "Previews, on their own box",
  installs them

Deploying is in [SETUP.md](SETUP.md).

## Multiplayer

`/online` is one world shared by everybody connected. A new character starts
where the map's `player` tile is placed, and a returning one where it left.
Players see each other and can push the same objects.

**Two words, kept apart everywhere.** You *sign in* and *sign out* of an
**account**; a **character** *enters* and *leaves* the world. An account holds
up to three characters, nobody else can play yours, and a character's name is
typed once and never changes.

Each of those is its own route, and each asks one question: `/sign-in`,
`/sign-up`, `/characters`, `/characters/new`, `/account/password`, and `/online`
for the world. They share one layout, which fetches the catalogues and decodes the
tilesets once per tab — while you are still typing — so splitting them up costs
nothing on the way in.

The account's own controls, Sign out and Change password, are reachable from the
character chooser and from nowhere else; the game's menu has neither. What it
has is **Leave world**: it closes the socket and puts the chooser back, leaving
the session alone, so coming back to that character is the same body standing
where you left it. It warns first only when you are in a fight, because a body
in a fight stays in the world, standing still, until it has gone a minute
without fighting — a swing, a hit or a harmful spell involving it — and for
fifteen minutes at most.

Which character you are is a query parameter on the socket, checked against the
signed session cookie — so naming somebody else's character is a refusal, not a
way into their body.

Deploying the server also restarts the world, and that is announced: the page
shows that the world is updating, and puts you back where you were standing a
couple of seconds later. Deploying the *client* restarts nothing — CI posts the
build to the running server, which stores it beside the world and flips a
pointer. Nobody is disconnected, and a later server deploy does not undo it.

Two tabs in one browser share the session, but not the character: which one a
tab is playing lives in its own `sessionStorage`, so two tabs can be two of your
three at once. Two tabs on the *same* character are the same player, and the
newest connection wins. To test two accounts locally, open one on `localhost`
and one on `127.0.0.1` — different hosts, different cookie jars.

## Data

Authored content is `data/`:

- `tilesets/*.png` + `tilesets.json`
- `tiles.json` — tile definitions
- `statuses.json` — status definitions
- `map.json` — sparse stacked map (levels -64..+64, `MIN_LEVEL` and `MAX_LEVEL`)

It has two homes behind one interface (`app/lib/dataStore.ts`):

- **In dev, `data/` on disk is the source of truth.** A tileset edited in an
  external tool is live on the next request, and the editors write straight
  back to it — the map, the tiles, the statuses and the tilesets alike — so
  changes show up in `git diff` and stay reviewable.
- **Deployed, the `blob` table** in `stapes.db`, at keys mirroring the same
  paths. A fresh deployment fills it from the `data/` in its image on first
  boot, and every deploy copies that `data/` over it again with
  `POST /api/seed`.

Map edits are in-memory until you hit **Save** (or Cmd/Ctrl+S). Tile and status
edits save immediately.

`serializeMap` round-trips byte-for-byte, so saving an unmodified map leaves
`git status` clean rather than reformatting the file.

**The world people are in plays the authored map.** Every start replaces its
board with the map `data/world.json` builds, so the map changes only through
version control. What players dropped, picked or opened on the board lasts
until the next start; each player's kit, tags, masteries, statuses, health,
depot and position carry over, and a position the new map has no room or floor
for moves to the nearest free cell or to the spawn. Besides a start, three
things replace the board:

- **Every deploy**, through `POST /api/seed`, when the image's content differs
  from the store's. Tiles, statuses and tilesets saved in a deployed editor
  since the last deploy are overwritten by `data/`.
- **Save in `/admin/compose`** on a dev server. The server builds the map from
  the saved tree and replaces the world's board with it, unless it came out the
  same. Players keep their kit and stay where they are standing.
- **`POST /api/reset`**, with the `ADMIN_SECRET` bearer token, which also
  destroys every position, kit, reward and mastery.

To keep players out without a deploy — for a fix, a reset, or an alpha that is
only open some hours — use maintenance mode: `POST /api/maintenance` with the
`ADMIN_SECRET` bearer token, or **Close world** at `/admin/actions` for an
`ADMIN` account. Administrators can still enter. See [SETUP.md](SETUP.md).

Accounts and characters are a fourth, and none of the above touches them. They
are their own tables rather than keys in the world's checkpoint, so a reset
hands everybody a fresh body under the name they already have.

A deployment keeps all of this in one directory on one volume: `stapes.db` and
its write-ahead log, plus `clients/`, the last few client builds.

`POST /api/review-setup`, with the `ADMIN_SECRET` bearer token, saves
administrator commands that the seeded `admin` account's character runs the
next time it enters, and gives that account a character named Reviewer if it has
none. A PR preview sends its description's `review-setup` block there.

`POST /api/backup` snapshots the database into `BACKUP_DIR`, and every deploy
calls it before replacing the server.

## TypeScript

Three configs, because the code spans three places:

- `tsconfig.json` — `app/`, typed for a browser tab. No Node types
- `tsconfig.server.json` — `server/`, plus the modules it shares with `app/`
- `tsconfig.node.json` — `scripts/`, `e2e/`, `lint/` and the `*.config.ts` files

## Third-party assets

- **NF Pixels** by Steve Gigou, in `public/fonts/` under the SIL Open Font
  License 1.1 — the licence sits beside it, which is what the OFL asks for.
  Subset to printable ASCII. It draws the names, speech and damage over the
  world, in the DOM rather than in the canvas, and it is used at **multiples of
  10px**: its em is 10 design pixels, so those are the sizes that put every
  stroke on a whole pixel. IBM Plex Mono, loaded from Google in `app/root.tsx`,
  is the separate typeface the editor's chrome is set in.
