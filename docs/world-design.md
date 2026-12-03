# How the world leads a player

## Guided freedom

The world is laid out the way a metroidvania is: a player may go anywhere they
can reach, and the terrain decides what they can reach. Hills, cliffs, water and
roads steer a player through a designed order of places without an invisible
wall or a locked gate. A player who looks for another way out may find one, for
example by wading along a shore, and that is allowed; the obvious way is the
designed one.

Two consequences for anyone editing the map:

- **The start is short and the adventure comes after it.** The walk from the
  wreck to the first camp is a minute or two. The long walks are from the camp
  to the towns, the dungeons and the coast.
- **A barrier is terrain a player can see.** A player cannot climb even one
  level without a ramp, so a hill with no `ramps` is a barrier however its
  levels are stepped: sheer (`terrace` 0 or 1) or in ragged terraces like the
  valley's hills.

## The guided start

In `data/world.json`:

- **The wreck** (`shipwreck`) wakes every new player on the first sand beside
  the sea, with a `flame` a knight's move inland (its `castaway` and `fire`
  props): off every straight and diagonal line from the waking cell, so a
  player who walks straight off in any direction does not step into it.
  The `flame` never burns out; a `campfire` decays and is put out by rain.
  Tove Arnesdatter (`wreck-tove`) stands on the cell west of the flame, with
  her bedroll just south of her (`wreck-tove-bedroll`); her `at` is fixed in the tree,
  so a change that moves the flame has to move her too. She calls "Another
  one off the wreck! Over here, by the fire." to
  any player who has not talked to her yet, and tells the player to follow
  the road. Nobody in the cast keeps hours, so she is awake at every hour:
  a player who joins at night still gets the guided start. Her first lesson
  is cooking: she gives two `raw-meat` and ends the conversation, sending the
  player to the flame beside her to Cook it, and only goes on to the road
  north once they come back carrying `cooked-meat` (or carrying no meat at
  all, so a player who ate it raw or dropped it is not stuck). That is why
  she must stay next to the flame. She does not trade, so a new player's
  first conversation is about the island and the only reason to stay on the
  beach is to listen. She shoots any
  hostile creature she sees within seven cells while she is near her spot, so
  the waking spot is safe.
- **The valley.** `wreck-west-hill` and `wreck-east-hill` are hills with no
  ramps either side of the road (`beach-path`) from the wreck to the camp,
  stepped in ragged terraces three cells wide (`terrace` 3, `roughness` 70)
  and tallest toward the sea. Their tops carry a few trees and pebbles
  (`wreck-hills-trees`, and `rubble` in `wreck-hills-rocks`) and sandy patches
  (`wreck-hills-sand-*`, whose fill lays `sand` with `grass` on it along its
  `edge`, so grass fades into the sand on every side). A ring of `grass` laid
  by a separate layer through an inner mask comes apart into small pieces,
  and the `grass` component drops pieces under 16 cells, so the rim belongs
  to the fill. A patch must sit on one level and keep a cell off any brink,
  or the landscape check finds it in pieces or the sand meets the brink with
  no rim; a small frame draws its oval mask as a near-square unless
  `raggedScale` is small, so the masks use `ragged` 90 and `raggedScale` 3.
  The patches are masked out of `shore-slimes`, which reads any sand as
  shore. The west hill
  runs down to the sea, so the beach does not lead west; `wreck-shallows-ribs`
  stands in the shallows at its foot so that wading along the shore does not
  either. The east side ends at the bay. The valley opens only at its north
  end, beside the camp.
- **The camp** (`camp`) is at the head of the valley, about 100 cells of road from the
  wreck. It is one house, `camp-pub`, and six decorative tents round the
  fire, each with a few things in front of it and a `bedroll`. Every
  townsfolk there has a `bed` spot on its own bedroll, so nobody walks
  indoors to sleep; nobody calls `keeps-hours` today, so the bedrolls are
  scenery and a player who lands at night can trade at once. The pub is a
  pub downstairs (a counter, barrels behind it, tables, two `lantern`s) and
  rooms upstairs, and it holds the camp's one rune chest
  (`camp-pub-rune-chest`), a depot with the same `druid-town` tag as the
  three in the druids' town, so a new player can store things before the
  first long walk. It stands in front of the east end of the bar with open
  floor south of it, because a player opens a chest from the side its
  sprite faces. When it rains each of them walks to a `shelter` spot of
  their own inside the pub (`shelters-at`) and back to their post once it
  stops. The `bed` and `shelter` spots are in map coordinates and go stale
  if the camp or the pub moves. The pub stocks a fifth of the usual food
  and nothing else (`foodOnly`, `stockPercent: 20`), and the loose barrel
  and box hold a bite each: gear is found or bought further on.
- **The camp crossroads** (`camp-crossroads`) is a few cells north of the
  camp, and `camp-lane` joins the camp to it. The road to the druids' town,
  the road to the inn and the `west-stones-trail` all start there, so a
  player who leaves the camp meets every way on at one place. One sign
  stands there listing every direction, a line each, and the sign at the
  roadside inn lists its directions the same way. The directions are written
  in the inscription by hand, so moving a place or a road can leave them
  wrong.
- **Every place a road leads to has a sign with its name** where the road
  arrives, in `road-signs`. The text is the sign's `inscription`, which the
  game shows as a label to a player standing near it, keeping its line
  breaks. `road-signs` is the last node on the island so that no later layer
  builds over a sign; three signs went missing when they sat inside
  `camp-crossroads`.
- **A safe haven.** Runa Hask stands at the camp's south edge, where the
  road comes up, and shoots any hostile creature that comes within nine
  cells of her post. Rabbits and deer are left for players.
- **The old harbour** (`old-harbour`) is a short walk east of the camp. Its
  warehouse cellar is the first small dungeon: four rats and a nature slime,
  and a sixth of a storage cellar's food (`stockPercent: 15`).
- **The valley wood.** `wreck-valley-wood` is a forest of the plain `tree`
  only, thick against the hill cliffs and thinning to loose trees beside the
  road, round the ruin and toward the beach (its `opensTo`). Its weeding
  clears the berry bushes the meadows lay in it, so the walk to the camp
  holds little food.
- **Creatures on the way** are sized for about ten players levelling at once
  without clearing the valley: `wreck-valley-game` scatters rats, rabbits
  and deer with `spacing` and no `clumping`, `wreck-valley-slimes` puts a
  few small nature slimes only where trees stand thick (`among`), two snakes
  stand off at the valley's edges well away from the road, and five bats live
  in `wreck-cave`, which opens on the valley side of the west hill. Nothing
  stronger is placed between the wreck and the camp.
- **Something to look at.** `wreck-valley-ruin`, a small ruined temple, stands
  beside the road halfway up.

- **A secret.** `secret-cave` is dug into the east hill's sea cliff. Its
  only way in is a `flooded` mouth that opens onto the shallows at the foot
  of the cliff, reached by wading north from the wreck beach; the sea runs a
  few cells into the tunnel (`seep`). Inside are
  three bats, a skeleton in the neck before the back chamber, and a
  `quest-chest` of 20 gold that each player can open once
  (`rewardTag: secret-cave-gold`).

A `tile` node's `at.z` counts levels above the raised ground under it, so a
creature placed on a hill cave's floor at level 0 needs `z` of minus the
hill's height there; with `z: 0` it lands on the hilltop.

Moving the camp, the road or either hill changes all of this at once; check
from the castaway's cell that the only dry way out of the valley is past the
camp.

## The lake

`mountain-road` crosses `mirror-lake` from the inn to the frost caves by way
of `lake-islet-south`, `lake-isle` and `lake-islet-north`, which it names as
`via` points. A road lays one straight bridge per stretch of water and gives
up on one longer than 48 cells, so every gap between islets has to stay under
that, and each islet has to sit across the line the bridge runs on. Moving an
islet or the road can leave a bridge that misses the islet beside it, or a
road that stops on an island.

## Raido Hollow

`raido-hollow` is a group in the deep woods north-west of the druids' town, between
the coast and `tower-hill`, and it is the only place the Raido rune is found.
Its `hollow-terrain` is a hill drawn with a `plan` (see `docs/notes.md`), and
each part of the climb depends on heights that are easy to change by accident:

- **The stair needs Isa.** Four tiers of the stair rise one storey each
  from the yard to the peak, and none has a ramp. The ice cube is half a
  storey, so it climbs one storey and no more; the tiers are four cells deep so
  a caster can stand back from the next cliff and raise the cube on the tier
  they are on. The broken pillars and the sign at the foot, and the two on the
  peak, are what tells a player there is something up there.
- **The hollow is two storeys below the peak and ringed two storeys high.** A
  player drops from the peak into the hollow and nothing in it climbs back out:
  one cube is half a storey short of a two-storey wall. Several casters can
  stack cubes into a staircase, which is allowed.
- **The way out is the ridge, and only the Raido crosses it.** A notch in the
  rim's west side opens onto a ledge over `hollow-mere`, and five stepping
  stones run south from it, each a cell of water apart, all at the hollow's
  floor. The water round them is `deep-water` (`hollow-mere-deep`), which no
  body steps into or drops into, so without the Raido a player cannot leave the
  hollow at all. Shallow `water` there would let a player drop off the ledge
  and wade out without the rune. The last stone is the only one beside dry
  ground, and dropping off it leaves the hollow. The ledge and the stones are
  their own hill, `hollow-stones`, built of `marble-block` under flagstone,
  the stone the temples are built of, so the way out reads as made rather
  than grown.
- **The chest and a rune forge stand in the ruined temple** in the hollow, so
  the rune can go on the belt where it is found. The chest is a `relic-chest`
  and gives each player the rune and nothing else, once: a legendary rune
  takes one bag slot, where a gold pile and essence beside it took three. A
  player who gives theirs away and drops in again is shut in until they die,
  as at the white peak's pit.
- **Opening the chest wakes the hollow.** A `relic-chest` creaks loudly when
  taken from, the noise the moss trolls and anacondas walk towards
  (`investigates-noises`, and the moss troll's own `investigating` state).
  Without it a player could walk in past them: a moss troll sees two cells.
  The white peak's temple chest is a `relic-chest` too.
- **No road may cross its frame.** A road that crosses a cliff lays its own
  ramp, which would climb the stair without Isa. `shrine-trail` passes
  south-west of the frame.

`bun run verify stranded` does not list the hollow: nobody can reach it
without a spell, so nobody is stranded there.

## The Kenaz shrine

`kenaz-shrine` is a group on the basalt rim of the lava gorge, west of the
chasm of `obsidian-deeps`, and it is the only place the Kenaz rune
(`rune-flame`) is found. Its `kenaz-terrain` is a hill drawn with a `plan`
in `marble-block` under flagstone, the way Raido Hollow's stones are. The
group sits in the tree after `obsidian-deeps`, whose chasm it ends at, and
before the desert's creature scatters, which place only on sand and so leave
its stone and basalt empty. Heights below are levels above the rim, which is
level 0.

- **The way in starts with Raido.** Ramps climb from the sand to a ledge on
  level 4 on the west side of a hall of lava on level 0. Temple pillars stand
  in the lava on a lattice two cells apart, so every pillar is one cell of
  open air from the next. Exactly one pillar stands one cell from the
  ledge's edge. The pillars are a `pillars` node of marble pillar
  segments, not part of the hill. Whole pillars end in a `marble-pillar-top`
  on level 4, which can be stood on, and lead through a maze with three dead
  ends. Broken pillars end in `marble-pillar-broken` on level 3, a storey
  down, which cannot be stood on, so a dash at one falls short into the lava.
- **The pillars stand four storeys above the lava**, so no cube raised on
  the floor reaches one, and a cube raised over a gap falls into the lava
  and melts.
- **The hall is open to the desert.** Lava can be fallen into (`wade`). It
  fills the hall up to a row of basalt on its north and south edges, with
  sand beyond, and no wall stands round it: the pillars are four storeys above
  the sand, so nothing outside the hall reaches them. A player who misses a
  dash wades out, burning, and climbs the ramps again.
- **One slab needs Isa.** The first maze ends on two whole pillars side by
  side on level 4. The second maze stands on level 5, one storey up: a step or a
  dash landing climbs half a storey (`MAX_CLIMB_HEIGHT`), so Raido alone
  cannot get there, and a player on an Isa cube at the slab's edge stands half
  a storey up and can. No other dry ground on level 4 is within two cells of
  a level-5 pillar.
- **The shrine is reached only by dropping into it.** The last pillar on
  level 5 stands in the shrine's west wall, and the shrine floor is on level
  2, three storeys under it, so even three casters stacking cubes cannot climb
  back to the pillars. The shrine's walls are on level 5, three storeys
  above its floor, and its west wall, a cell of air from the level-5
  pillars, is on level 6 so nobody steps from a pillar onto it. The walls
  are no higher than that so the shrine stays in view. The shrine holds a
  `relic-chest` with Kenaz and nothing else, a `rune-forge` and three
  salamander matriarchs, in a ruined `temple`. The chest creaks when it is
  opened, and the matriarchs hear it (`investigates-noises`) and see a player
  six cells off.
- **The way out needs Kenaz.** The east wall holds a `metal-door-closed` on
  the channel `kenaz-door`, which no hand opens. Three `kenaz-roots` on the
  same channel grow in a recess in the north wall. A player's Kenaz with
  nobody targeted lands in the cell they face, so the player faces the roots
  and casts. A tile cannot be targeted, and a fire spreads only one cell, so
  the roots cannot be lit from further off. Burning roots
  (`kenaz-roots-burning`) emit `on` and turn back into roots after a minute,
  so the door shuts again for the next player. The closed door is not
  `walkable`, so a cube in front of it does not get anybody over it.
- **Only Kenaz burns the roots.** No player stone but Kenaz changes a tile,
  since none of the others has `groundMs` (see "A bolt can put its statuses
  on the ground where it lands" in `docs/notes.md`).
- **The door leads out over the chasm.** A passage on level 2 runs east from
  the door to the rim, and stepping off its end drops onto the chasm's first
  ledge on level −1, three storeys down, from where the deeps lead back up.
  Nothing climbs three storeys, so nobody gets back in that way. Raising the
  shrine, the passage or the chasm's west ledges changes that count.

`bun run verify stranded` walks the lava floor and the ramps; it cannot see
the pillars or the shrine, which nobody reaches without a spell.

## Rating zones

A player's journey runs through five zones, each sized for what the player
carries by the time they reach it. A zone's number is the player rating it
expects, read as the **even level** that `bun run verify ratings` prints for
a creature: the level at which a player with Sharp, Toughness and Agility all
at that level, holding that level's sword, wins as often as it loses. A
player's rating is about that level. The creature's own ⭐ rating is roughly
twice its even level, so do not place by the star.

| zone | player rating | where | kit on arrival | hostiles (even level) |
| ---- | ------------- | ----- | -------------- | --------------------- |
| 0 | 1–5 | the wreck valley, the camp, the old harbour cellar, `wreck-cave` | none | rat 1, bat 1, small slimes 1–2, two snakes 8 off the road |
| 1 | 5–15 | the roads between the camp, the inn and both towns, and the land beside them: `camp-heath`, `meadow-pests`, `lake-shore`, `south-shore`, `south-downs`, `west-shore`, `woodland-wilds` | bow, hammer or axe, cap and boots (requirement 5) | rats, raccoons 4, wreck crabs 4 on the south beaches (`bay-crabs`, `south-shore-crabs`), reed herons 10 in the shallow ring round the lake (`lake-herons`), kept to the water, snakes 8, boars 11, nature, water and fire slimes 5, and moss and tide wisps by night |
| 2 | 15–50 | the deep woods off the roads (`wood-wolves`), `north-wilds`, `west-wilds`, the bog, the desert, `sunken-crypt`, `spider-hollow`, `bat-cave`, `bear-den` | the towns' second tier (requirement 10–15), then the third (22–33) | wolf 15, bog imp 14, skeleton 24, snow wolf 28, cobra 33 in the desert, bear 35, anaconda 34 in the bog and a few in the deep woods, troll 33 in `north-wilds-trolls` and `west-wilds-trolls`, moss troll 35 in `deep-woods-moss-trolls`, river troll 35 on the banks of `westwater`, spider 15 on every floor of `spider-hollow`, most of them in its nest at L-3, and the giant spider 45 there, cinder toad 10 and dune vulture 14 in the desert (`desert-scavengers`), glass scorpion 16 in the desert too (`desert-scorpions`), frost moths 6 in swarms over the snow below the peak (`snow-moths`), peat men 15 in the bog (`bog-peat-men`), cave olms 12 in the cavern under the sunken crypt at L-3 (`crypt-olms`), ridge goat 14 in herds on the peak's shoulders (`peak-goats`), and round the Wyrd lighthouse the drowned sailor 15 on its beach, the surf eel 22 in its shallows (`bay-eels`) and the crate mimic 15 among the landing's cargo, with one more in the desert ruin, with zone-1 kinds among them |
| 3 | 50+ | the peak, `ice-caves` | third tier | snow wolf 28 on the way, the yeti 65 for a party |
| 4 | 65+ | `obsidian-deeps`, the lava gorge, the Kenaz shrine | — | cave troll 35, and on the gorge floor two salamander matriarchs 33, each with two hatchlings 3 and an egg, and three more in the Kenaz shrine; the zone has no creature at 65 yet |

Rules that follow from the table:

- **A zone-1 road has no zone-2 hostile within reach of it.** Wolves and bog
  imps walk up to 10 and 18 cells from where they were placed before their
  home leash turns them back, and a wolf notices a player 9 cells off at
  night. Snakes, slimes and skeletons keep to the leash of their `predator`
  trait (10, 12 and 14 cells), so a skeleton reaches at most 22 cells from
  its home including its 8-cell sight. A wolf outpaces a player (a step in 140 ms against 200 ms), so one
  that notices a new player kills them. `wood-wolves` therefore carries a
  subtract mask `from` each of `camp-to-druids`, `druids-to-inn` and
  `hamlet-road`, and from `druid-town`, grown 24 cells; `bog-imps` carries
  one from `witch-path`. A grown mask steps to four neighbours, so 24 steps
  reach about 17 cells along a diagonal and the nearest wolf home is 24
  cells from those roads. A road that is moved keeps its mask, because the
  mask follows the road's own cells.
- **A creature that keeps to water is met only at the water's edge.** The
  surf eel moves on water alone (`movesOn`), and deep water is a wall to
  every body, so it lives in the shallows round the Wyrd lighthouse and
  reaches a player only one who walks or wades beside them.
- **A mimic is placed only in zone 2 or beyond**, among real wooden boxes
  with something in them, so opening boxes is worth the risk: a mimic at
  even level 15 would kill a player still in zone 0.
- **A dangerous creature beside a road is in a den.** The bear sits inside
  `bear-den` on its hill, near `hamlet-road`, and a player meets it only by
  walking in. That is the one kind of danger a zone-1 road may pass.
- **A scatter of hostiles is a few packs, not a carpet.** At `density` 1 the
  deep woods held about 1,090 wolves joined into chains of up to 56, and the
  snowfield 386 snow wolves within sight of one another. `wood-wolves` is at
  0.15 and `peak-beasts` at 0.3, both with `clumping` 100, which leaves about
  120 wolves and 67 snow wolves, mostly alone or in twos and threes.
  `bog-imps` is at 0.6 and `desert-slimes` at 0.3.
- **Every stretch of land has something on it, and more than one kind.** Each
  zone-1 and zone-2 area has its own scatter mixing three to six kinds, with
  `spacing` so they are spread rather than clumped, at about one creature per
  800 cells. Only the camp's ring (Runa Hask's post) and the wreck valley's
  hilltops are left empty on purpose. A zone-2 scatter carries a subtract mask
  `from` each zone-1 road and town it borders, grown 24 cells; a zone-1 scatter
  needs only to stay off the towns' streets.
