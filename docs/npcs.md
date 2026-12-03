# The cast of Rune Isle

The non-player characters of Rune Isle: who they are, where they live, what they
trade and when, what their lives were before Wyrd, and how they talk. It follows
the canon in `docs/lore.md` on the lore redesign branch, and replaces every NPC the game ships today. None of those names, roles or lines
carry over.

Each profile ends with a **Game support** note. It names the mechanisms the
character needs (dialog scripts, trades, crafts, brain states, time of day) and
says plainly where the game cannot yet do what the profile describes. The gaps
are collected in *What the game cannot do yet* at the end.

## Ground rules for the cast

- **Nobody in the cast is a castaway.** Every NPC lived on the island before
  Wyrd took hold. Only players come ashore from a wreck, and to the islanders
  they are the only new faces since Wyrd.
- **Wyrd took hold about 130 years ago.** Since then nobody has aged, died or
  had a child. Everyone looks the age they were that night. Nobody in the cast
  was a child then, so there are no children on the island.
- **Dying costs memory.** People who have died often are missing things: a
  trade they once knew, a face, a name. They talk about it the way people
  elsewhere talk about growing old.
- **People talk about it openly.** Every character will tell the player, without
  being asked twice, how old they were when the island stopped, what they did
  before, how often they have died and what killed them. A troll is the death
  everybody agrees is the worst.
- **Everyone knew Halvard, and knew Maren while she was alive.** The island
  was small. Characters disagree about him, and most of them remember her
  kindly.
- **In the game a character is labelled by trade and first name**: "Hunter
  Tove", "Blacksmith Brannoc". That label is the tile's `name` in
  `data/tiles.json`; the full names here are for writing their lines.
- **Gold is the only money.** Towns buy bones, animal skulls, leather and the
  spoils of the hunt. Nobody buys a human skull.
- **The cast is awake at every hour.** The profiles say where each character
  sleeps and when, and their beds are placed, but nobody in the game goes to
  bed: waiting for a shop to open was tedious, so no character calls
  `keeps-hours`. The beds and the hours stay as who they are, and the trait
  is still there for one character who should sleep.

## How the cast talks

Each profile's **Voice** says how the character speaks, the habits that mark
it, and why they speak that way. The dialog scripts in `data/tiles.json` are
written to it. Not everybody has a strong voice, on purpose: a town where every
person has a catchphrase sounds like a pantomime, and the plain voices make the
strong ones stand out.

- **Strong**: Idris Kaya, Ifeoma Nwachukwu, Wenna Pascoe, Jory Thistlewood,
  Pell Marrow, Mina Dross, Fen Achterberg, Ragna Holt, Mateo Ferran, Rodrigo
  Vela, Morwen Teague, Hamid Sarraf, Yeva Kostenko.
- **Marked**: Tove Arnesdatter, Peregrine Voss, Iolanthe Sarno, Hesper Vaun,
  Dagny Rook, Amaru Quispe, Noor Halabi, Casimir Wren, Rosalind Peake, Orrin
  Fask, Absalom Grieve, Selin Arslan, Halina Brzeska, Bertha Oyelaran, Magda
  Fenwick, Tobiah Marsh, Rukmini Desai, Gideon Okafor, Margit Oslund, Kofi
  Asante, Anselm Quaye, Mirela Dobos, Abel Strand.
- **Plain**: Suvi Kallio, Taavi Kask, Nadia Ferreira, Brannoc Hale, Edda Kell,
  Aurelio Benedetti, Sigrun Halde, Liv Sandvik, Runa Hask.

A few rules keep the voices readable:

- **A line does not read out the price tag.** The choice label and the trade
  window show what a thing costs, and an `{item:…}` in a line shows its card
  with every stat on hover. A shopkeeper talks about the thing itself: who
  made it, what it is good against, what it is like to wear. Reciting
  "two points, four against blunt, fifty gold" is what makes a line sound
  like a catalogue. A price stays in a line only where nothing else shows it,
  such as Hesper's carving fees, or where saying it is how the person talks,
  such as Kofi's "three gold a mug".
- **The repeated lines are voiced too.** "Anything else?" after a trade is the
  line a player hears most, so each shopkeeper says it their own way.
- **Dialect is light.** A word or two of it (Wenna's "my 'andsome", Ifeoma's
  "o", Jory's "squire") marks a voice; respelling whole sentences makes them
  hard to read.
- **Noises are written as the noise.** Gideon's hum is "Mm-mm-hmm", not
  `*hums*`, and Rodrigo's hiccup is "Hic.", not `*hic*`, by the same rule as
  creature noises in `docs/notes.md`.

## The island before Wyrd

What the cast remembers, which a player learns from them a piece at a time.
This is new detail, offered as a proposal for `docs/lore.md`.

- **The island was a port.** There was a harbour town on Wreckers' Bay, below
  the lighthouse, and ships came and went. Traders and sailors from many
  countries settled there, which is why the islanders' names come from so many
  places. Some of the cast were born on the island; others had settled years
  before Wyrd.
- **Halvard built the lighthouse to bring ships into that harbour.** Islanders
  built its lower floors for him. Its light is now Wyrd, and it brings ships
  onto the rocks instead.
- **The harbour town is abandoned.** After Wyrd the storms broke every ship in
  the bay and flooded the waterfront. People moved inland. In the first decades
  they split over runes: those who kept carving built the druids' town round
  the rune temple, and those who refused walked east and built the warriors'
  town.
- **The camp is the islanders' answer to the wrecks.** Ships still come in on
  the storm, and the only people who walk out of them are the castaways. The
  camp was put up near the wreck beach to meet them.
  *(Why the castaways survive the wrecks, and what happens to everybody else
  aboard, is left open.)*

## The whole cast

| Name | Place | Role |
| --- | --- | --- |
| Tove Arnesdatter | The camp | The hunter; finds castaways on the beach |
| Idris Kaya | The camp | Leatherworker; trades leather for basic gear |
| Ifeoma Nwachukwu | The camp | Camp cook; sells stew, buys raw meat; owns the cat Biscuit |
| Peregrine Voss | The camp | Trapmaker |
| Wenna Pascoe | The camp | Salvager of the wrecks |
| Jory Thistlewood | The camp | Rag-and-bone man; buys small spoils |
| Runa Hask | The camp | Archer; keeps animals off the camp |
| Iolanthe Sarno | Druids' town, council house | Speaker of the council; leads the town |
| Hesper Vaun | Druids' town, rune temple | The runemaster |
| Dagny Rook | Druids' town, rune temple | Temple clerk; sells neutral runes |
| Amaru Quispe | Druids' town, weaving house | Weaver of caster's robes |
| Noor Halabi | Druids' town, apothecary | Buys jellies and wisp spoils; sells potions |
| Pell Marrow | Druids' town, bakehouse | Baker |
| Suvi Kallio | Druids' town, garden plots | Grower; sells fruit and greens |
| Casimir Wren | Druids' town, streets | Lamplighter |
| Mina Dross | Druids' town, granary | Granary keeper; owns the cat Soot |
| Rosalind Peake | Druids' town, the ledger house | Keeps the ledger of deaths |
| Orrin Fask | Druids' town, the long house | Builder |
| Fen Achterberg | Druids' town, temple steps | Retired adventurer |
| Taavi Kask | Druids' town, temple door | Day warden (guard) |
| Nadia Ferreira | Druids' town, streets at night | Night warden (guard) |
| Mirela Dobos | Druids' town, the depot | Keeps the depot, day and night |
| Abel Strand | Druids' town, the depot | The collector; buys every spoil at the shops' prices |
| Ragna Holt | Warriors' town, longhall | Chief; leads the town |
| Absalom Grieve | Warriors' town, drill yard | Drillmaster; second to Ragna |
| Brannoc Hale | Warriors' town, smithy | Blacksmith; swords, axes and maces |
| Selin Arslan | Warriors' town, bowyer's shop | Bowyer and fletcher |
| Mateo Ferran | Warriors' town, spear shed | Spear-maker; buys and sells used weapons |
| Halina Brzeska | Warriors' town, armoury | Armourer; makes gear that resists magic |
| Bertha Oyelaran | Warriors' town, smokehouse | Butcher; buys raw meat, sells smoked meat |
| Magda Fenwick | Warriors' town, trophy shed | Buys claws, tusks, furs and animal skulls |
| Tobiah Marsh | Warriors' town, streets | Lamplighter |
| Rukmini Desai | Warriors' town, storehouse | Storekeeper; owns the cat Ghee |
| Edda Kell | Warriors' town, north gate | Gatekeeper (guard) |
| Aurelio Benedetti | Warriors' town, cooperage | Cooper; a carver who left the temple |
| Sigrun Halde | Warriors' town, drill yard bench | Retired adventurer |
| Gideon Okafor | Warriors' town, east gate | Gate guard |
| Liv Sandvik | Warriors' town, walls at night | Night watch (guard) |
| Margit Oslund | The roadside inn | Innkeeper; ale, stew and beds; owns the cat Captain |
| Kofi Asante | The roadside inn | Brewer and cook |
| Rodrigo Vela | The roadside inn | Retired adventurer who drinks there every night |
| Morwen Teague | The witch's house, edge of the bog | The witch; owns the cat Nettle |
| Anselm Quaye | The roads | Pilgrim walking the island |
| Hamid Sarraf | The roads | Pedlar between the towns |
| Yeva Kostenko | The roads | Courier between the towns |

That is 46 characters: 7 at the camp, 16 in the druids' town, 16 in the
warriors' town, 3 at the inn, 1 at the witch's house and 3 on the roads. Each
town has a leader (Iolanthe Sarno and Ragna Holt) and guards (Taavi Kask and
Nadia Ferreira for the druids; Edda Kell, Gideon Okafor and Liv Sandvik for the
warriors). Five characters own cats.

## The camp

The camp sits on the path up from the wreck beach. It is the first place a
castaway trades, and the people here are the first to explain the island and to
point the way to both towns. They chose to live here, near the wrecks, rather
than in either town.

Each of them has a tent and a bedroll. The one building is the pub, a bar
with tables downstairs and rooms upstairs, and it holds the camp's rune chest,
the only depot outside the druids' town. When it rains, everyone at the camp
goes into the pub, each to their own place, and back to their post when it
stops. In the game that is `shelters-at` with a `shelter` spot on each
placement.

### Tove Arnesdatter

- **Where**: the camp. Her lean-to is at the beach end of the camp.
- **What she does**: the hunter. At dawn she walks the wreck beach looking for
  castaways, and she is the first person a player meets. She teaches that
  eating heals, gives raw meat and has them cook it at the fire, and points to
  the camp. By day she hunts
  deer and rabbits around the camp; at dusk she cooks at Ifeoma's fire. She
  never sleeps: she is the island's tutorial, and a player who wakes on the
  wreck in the night needs her as much as one who wakes at noon. She does not
  trade: she sends players up to the camp for that. She shoots any hostile
  creature that comes near her spot on the beach. She tells a new player what
  the islanders know: ships are pulled onto the rocks by the light, nobody has
  died for good since the night it changed, the man who built it went to the
  top that night and never came down, the camp is up the road to the north,
  and the island has two towns.
- **Before Wyrd**: aged 34. Born on the island, the daughter of a whaler who
  settled there. She worked the harbour's whaleboats as a harpooner.
- **Backstory**: when the harbour flooded she went into the hills and learned to
  hunt. When the first survivors started walking out of wrecks, she was the one
  who found them, and she has met every castaway since. She has died about
  forty times, mostly to wolves in the first decade, and once to a troll in the
  bear caves, which she still will not go near. She has lost most of what she
  knew about whaling; she knows she once could throw a harpoon and no longer
  knows how.
- **Ties**: Brannoc Hale is her elder brother; she visits him when she sells
  skins in the warriors' town. Fen Achterberg rowed in her whaleboat and climbed
  the lighthouse with her once. She eats at Ifeoma's fire every evening.
- **Voice**: short sentences, practical, kind without being soft. She ends most
  things with an instruction (eat, sit, keep something in your hand), and
  reaches for the sea when she explains: dying is the tide taking a bit of the
  beach. She has met every castaway for a century and says the same things to
  each of them, so her lines are worn smooth, with nothing extra. She no longer
  remembers how to throw a harpoon, but still talks like the whaleboat crew she
  threw one with.
  - "You're awake. Good. Eat this first, talk after."
  - "Food is what mends you here. Hungry, you stay hurt. Fed, you heal."
  - "You won't die here. Nobody does. You'll wake up, and it will hurt, and
    you'll have lost something. Usually something small."
  - "The light out there is what brought your ship in. Halvard built it to
    bring ships home. It still does, in its way."
  - "Wolves I can live with. If anyone tells you a troll is not so bad, they
    have not met one."
- **Game support**: dialog script. Teaching that eating heals is a `say` line
  plus a free `request_trade` that gives a cooked meal once, remembered with a
  `tag`. "Another one off the wreck! Over here, by the fire." is `greets-newcomers`: she says it every 10 to 20
  seconds while a player who has not talked to her is in sight, and the first
  line of her dialog tags the player `tove-met`. Guarding the beach is `guards-the-town`: she goes for any foe rated no more
  than 20 above her within eight cells of her spot, runs from anything stronger, and a fight state that
  shoots with `attack_range` and strikes with `attack`. Her dawn walk to the beach is a brain state
  gated on `time_of_day`. Finding a *new* castaway on her own needs a trigger on
  a player who has just woken for the first time; nothing like that exists, so
  for now she stands on the beach by the waking spot all day and all night,
  with no `keeps-hours`.

### Idris Kaya

- **Where**: the camp, under a canvas awning beside the path.
- **What he does**: leatherworker. He trades skins for the first set of gear: a
  cap and boots for five skins each, and an iron helm and hobnailed boots for
  skins and gold. He buys skins for gold, and sends everything else to Jory or
  the collector in the druids' depot.
  He works through the day and sleeps under the awning.
- **Before Wyrd**: aged 41. He came to the island as a young saddler on a
  trading ship and stayed for a woman who later left him. He kept a saddlery on
  the harbour front.
- **Backstory**: there were no horses after the harbour went, so he made boots
  and jerkins instead. He moved to the camp because castaways arrive with
  nothing and he wanted to be the first to sell them something. He has died six
  times: four times to wolves, once to a fall in the bat cave and once to a
  snake. He counts himself lucky.
- **Ties**: he and Magda Fenwick were partners in the saddlery and fell out over
  money; they do not speak. He buys the skins Tove brings in.
- **Voice**: a trader's patter, warm, always counting. He calls everyone "my
  friend", doubles his words when he is pleased ("good, good", "as you like, as
  you like"), states the price inside the pitch, and turns every death count
  into a boast. He came to the island to sell and never stopped; a bazaar habit
  of talking a customer round, kept up for a hundred and thirty years with only
  castaways to practise on.
  - "Five skins and that cap is yours. Not one less, I have to eat too."
  - "Six deaths in a hundred and thirty years. That's a good record here. Ask
    Tove hers."
  - "You came in on a ship. I came in on one too, once, when ships could leave
    again."
  - "Wolves first go for the legs. Boots before anything else."
- **Game support**: a shop dialog with racks of trades paid in `skin`, as the
  tanner's shop is built today.

### Ifeoma Nwachukwu

- **Where**: the camp, at the cookfire in its middle.
- **What she does**: the camp cook. She sells stew and bread and buys raw meat
  and rabbit. She cooks all day and keeps the fire going at night. In the rain
  she cooks behind the pub's bar instead. Her cat
  Biscuit keeps the rats out of the food store.
- **Before Wyrd**: aged 52. She came from abroad twenty years before Wyrd and
  ran the busiest eating house on the harbour.
- **Backstory**: she lost the eating house to the flood and cooked for the
  people walking inland. She came to the camp because castaways are always
  hungry and always grateful. She has died twice, once to rats in the first
  year, which she finds funny now, and once to a wolf on the road east, which
  she does not.
- **Ties**: Biscuit, a ginger cat. Kofi Asante learned to cook in her kitchen,
  and she still thinks his stew is too thin. Tove eats at her fire every
  evening.
- **Voice**: busy, motherly in manner, teasing. She talks while she works, gives
  orders about the pot and the heat, calls people "my dear", and ends a warm or
  scolding line with the West African "o" or "ehn" that never left her speech.
  She ran a loud eating house full of sailors, and still talks to everybody as
  if they had sat down at one of her tables.
  - "Sit. Eat. You look like the sea chewed you."
  - "Rats killed me once. Rats! Biscuit was not with me then."
  - "My sister is across the water. She will be old by now, or gone. I am
    fifty-two, and I will stay fifty-two."
  - "Bring me meat and I will pay you. Bring me rats and Biscuit will pay you
    back."
- **Game support**: food shop dialog. Biscuit is a cat tile with a
  `hunts-on-sight` rule naming the rat; see *Cats* under the gaps.

### Peregrine Voss

- **Where**: the camp, at a bench of rope and nails near the salvage pile.
- **What he does**: trapmaker. He makes traps from the wrecks' rope and nails,
  and sells them, or makes one if a player brings the salvage. By day he works
  the bench; at night he checks his own traps along the camp's edge.
- **Before Wyrd**: aged 60, one of the oldest-looking people on the island. Born
  on the island. A fisherman and net-mender all his life.
- **Backstory**: traps are nets on land, he says. He has died eleven times, nine
  of them to the same thing: he walks into his own traps in the dark. The other
  two were a bear and the sea. Most of his memory of his own boat's crew is
  gone; he relies on Margit at the inn to remind him who they were.
- **Ties**: Margit Oslund and Rodrigo Vela fished from his boat. Wenna brings him
  salvage.
- **Voice**: slow, dry, self-mocking. He leaves a pause ("...Mm.") before the
  punchline, which is usually at his own expense. A net-mender's patience, and a
  man who has walked into his own traps nine times and decided the only
  dignified answer is to find it funny.
  - "Rope from your own ship, nails from your own ship. Fitting, I think."
  - "Nine times my own traps. I keep making them better, so it keeps hurting
    more."
  - "I had a wife. She died the winter before Halvard's rune, the old way, in
    her bed. I think she was lucky. Her name went about my fifth death."
- **Game support**: sells `trap` for 10 gold. A craft taking salvage tiles
  (rope and nails) and giving a trap is still open.

### Wenna Pascoe

- **Where**: the camp, at the salvage pile, and on the wreck beach.
- **What she does**: salvager. She works the latest wreck at dawn and dusk and
  sorts what she finds at the camp during the day. She buys salvage from players
  and sells rope, nails, planks and oddments.
- **Before Wyrd**: aged 29. Born on the island. A shipwright's apprentice in the
  harbour yards.
- **Backstory**: she never finished her apprenticeship, because nobody needs a
  ship that cannot leave. She took them apart instead. She has died three times
  in the last ten years, all to the sea while working a wreck. She says drowning
  is the worst death that is not a troll.
- **Ties**: Orrin Fask's niece, the only family he has left on the island. She
  supplies Peregrine.
- **Voice**: fast, cheerful, slightly greedy. She keeps the harbour's Cornish:
  "my 'andsome", "proper", "dreckly" (some time, maybe), "see". Everything is a
  deal, and she makes the deal sound like a favour. She was born in the harbour
  yards and is the youngest voice at the camp; she talks the way the quay talked
  before it drowned.
  - "Whatever was in your hold is mine now, unless you want to buy it back."
  - "Drowning's the bad one. Second worst on the island, they tell me."
  - "I was going to build ships. Now I take them apart. Same tools."
- **Game support**: a shop dialog selling a `hand-lantern` and a
  `simple-hammer` and `simple-axe` (15 gold each, under Brannoc's 20 for new
  ones). She sells no bags: a player always wakes with a `basic-bag`, and a
  `sack` cannot be carried in one. Her two-place routine is brain states on
  `time_of_day` with `step_toward` a marker tile at each place.

### Jory Thistlewood

- **Where**: the camp, by a barrow at the path's fork towards the two towns.
- **What he does**: rag-and-bone man. He buys the small spoils of the first hunts:
  rat tails, bat wings, rabbit feet, raccoon tails, snake fangs, boar tusks,
  slime jelly and wisp dust: what lives round the camp. He says the towns pay
  more; they pay the same. By day he sits at the barrow; at night he sleeps in a lean-to behind it.
- **Before Wyrd**: aged 23. Born on the island. A harbour pickpocket.
- **Backstory**: he likes the island now, because nobody can hang him. He has
  died fourteen times, more than anyone else at the camp, because he once tried
  to rob the warriors' smithy and Brannoc Hale killed him for it, more than
  once.
- **Ties**: Hamid Sarraf taught him to trade. He is scared of Brannoc and polite
  to him.
- **Voice**: quick, cheeky, honest about being dishonest. He calls the player
  "squire", says "honest" when he means the opposite, and owns up to the joke
  before anybody can catch him in it. A harbour pickpocket's patter: keep the
  mark laughing so they don't watch your hands. He is afraid of exactly one
  person, and very polite about him.
  - "Rat tails, bat wings, slime jelly. I pay a little. The towns pay more, but
    the towns are a long way off."
  - "Brannoc killed me four times for one stolen knife. Fair, I suppose."
  - "Twenty-three for a hundred and thirty years. My mother said I'd never grow
    up. She was right."
  - "Human skull? Put that away. Somebody here knew them."
- **Game support**: a buy-only shop dialog (player gives spoils, receives gold).
  A line refusing a human skull needs an `if` on whether the player carries one,
  which the dialog `if` cannot ask; see the gaps.

### Runa Hask

- **Where**: the camp, at its south edge, by the fire.
- **What she does**: the camp's archer. She stands at the camp's edge and
  shoots anything with teeth that comes too close, and tells new players how to
  learn the bow. She sells her old `simple-bow` once, for 10 gold, and sends
  the buyer after the deer and rabbits round the camp (tag `runa-old-bow`).
- **Before Wyrd**: her dialog says she walked off a wreck "three winters back"
  and that Tove put a bow in her hands. That makes her a castaway, which breaks
  the first ground rule above; see *Open points against the canon*.
- **Voice**: plain, watchful, a little protective. Short instructions with the
  distance in them ("keep two cells between you"), said while she watches the
  treeline rather than the player. She learned to shoot from Tove, and talks as
  Tove does, with fewer words.
- **Game support**: Edda Kell's brain with a hunting bow (`attack_range`), and a
  dialog.

## The druids' town

Built round the rune temple, on the road from the camp to the deep woods. Every
druid is expected to be able to manifest a flame to cook, light a room or warm
water; they talk about runes as tools.

The druids live with the elements rather than against them, and the town shows
it. In place of a stone wall a ring of trees and bramble grows round it, three
cells deep, open only where the four streets go out. Every house is thatched.
Trees line the streets, apple trees stand in the yards, ivy climbs the house
walls, and two old trees shade the temple square. A brook rises in the woods to
the north, runs down the east side of the square and out past the south gate
into a lake, and the main street and three lanes cross it on wooden bridges.
The north-east corner of the town is a level higher than the rest, and its lane
climbs to it by stone stairs from the main street.

The four streets run from the gaps in the ring to the temple square in the
middle. The rune temple, which is the druids' guild, stands on the square, and
the shops face it: the council house, the wardens' house and the depot on the
west side, the weaving house and the ledger house on the east across the
brook, and the bakehouse and the apothecary on the south, either side of the
south street. Hesper's cell, Dagny's house and the granary are behind the
temple. The long house and Orrin's builder's yard are at the east end of the
main street, with the long house's door on the yard. The garden plots and
orchard fill the south-west corner, and the rest of the town is cottages. Each
shop has a sign at its door.
The depot is a house with its north-east corner open: two `mask` children take
the wall and window tiles out of the east half of the north wall and the north
half of the east wall, and the corner cell keeps its wall as a lone post under
the roof. Mirela Dobos stands behind a counter in the north-west of the room,
and Abel Strand stands in the open corner facing the square, with his sign
beside him, so the first person a player meets coming in from the square is
the one who buys their spoils.
Its three rune chests stand in booths open to the south, a row in from the
south wall, so a player opens one from the cell south of it, facing the front
the sprite draws; a chest set against a south wall would have nowhere to stand
in front of it. All three carry the tag `druid-town`, so each opens the same
stash, and players at one chest do not get in each other's way. The fourth
rune chest on the island is in the camp's pub, with the same tag, so it opens
on the same stash.

### Iolanthe Sarno

- **Where**: the druids' town, the council house on the temple square. She sleeps
  in the rooms above the council chamber.
- **What she does**: speaker of the druids' council, and the town's leader. She
  hears complaints in the morning, sits with the council in the afternoon and
  walks the town at dusk. She sells nothing. She tells players what the town
  expects of them and pays a bounty in gold for wolves killed near the garden
  plots. She fights with runes if the town is attacked.
- **Before Wyrd**: aged 61. Born on the island. The harbour town's magistrate.
- **Backstory**: when the harbour flooded she led its people inland. That first
  winter Hesper's runes kept them warm and fed, and Iolanthe has backed the
  craft ever since. When Absalom, who had been her captain of the watch, took
  the people who refused runes east, she let them go rather than fight. She
  does not want Wyrd broken until somebody can say what happens to a person
  who should have died of age a hundred years ago. She has died twelve times,
  three of them in the fights before the split.
- **Ties**: Absalom Grieve was her captain of the watch, and she still calls him
  Captain. Hesper Vaun sits on her council. Ragna Holt leads the warriors; the two
  of them meet at the roadside inn twice a year, and Margit keeps the back room
  free for it. Taavi Kask, her day warden, was one of Absalom's watchmen.
- **Voice**: measured, formal, used to being listened to. No contractions; she
  speaks for "the council", says "may" and "may not" like a ruling, and closes
  with "Is there anything further?" as a magistrate closes a hearing. She was
  the harbour's magistrate, and she has never stopped sounding like the person
  who decides.
  - "Welcome to the temple town. Carve what you like. Don't carve it at anyone."
  - "I led these people up from the harbour. I'm still leading them, a hundred
    and thirty years later. Nobody else has had the chance to try."
  - "Break Wyrd, and Morwen is seventy and Peregrine is sixty, and both of them
    are a hundred and thirty years late. Somebody should think about that before
    they climb."
  - "Twelve deaths. Three of them were our own people, in the year before the
    split. Those are the ones I remember."
- **Game support**: a dialog with a bounty trade (wolf spoils for gold). She
  fights with spells the way Lord Corvin does today: single-target spells only,
  because an area spell would hit the townsfolk round her.

### Hesper Vaun

- **Where**: the druids' town, the rune temple, at the carving table between the
  three forges.
- **What she does**: the runemaster, and an elder of the temple. She is the only
  person who carves runes. A player shapes a blank at one of the forges; she
  takes the blank and an essence and carves the mark, and which rune comes out
  is chance. She also teaches how each forge works and which material it takes.
  She carves through the day; at night she sleeps in a cell behind the temple.
- **Before Wyrd**: aged 58. Born on the island. She was Halvard's pupil, one of
  the few people he taught before Maren's sickness took all his time.
- **Backstory**: she was in the lighthouse kitchen the night Maren died and the
  light at the top changed colour. Since then she has carved for everybody and
  taught the temple the craft as he taught it to her, without the parts she
  thinks he got wrong. She has died seven times, each time to something she
  went to fetch: crystal in the frost caves, mostly. What she has lost frightens
  her more than it does other people, because she is afraid of losing the
  carving.
- **Ties**: she and Edda Kell were friends until the towns split, and no longer
  speak. Dagny Rook is her clerk. Aurelio Benedetti was her best pupil before he
  left.
- **Voice**: precise, patient, a teacher. She numbers things (first forge,
  second, third), tells the player which part to remember, and asks for it to be
  said back. She calls Halvard by his name when nobody else in the town will.
  The pupil of the best carver who ever lived, afraid of losing the craft to her
  next death; she repeats the counts to fix them in other people as much as in
  herself.
  - "Bring me the blank and the essence. What the mark becomes is not up to
    either of us."
  - "Bone takes the first forge, crystal the second, deep ore the third. Shape it
    there, and bring it here."
  - "Halvard was the best carver who ever lived. He cut one rune too deep, and
    we are all still inside it."
  - "I remember people growing old. I don't miss it, and I would give it back
    tomorrow."
  - "Seven deaths. Each time I check my hands afterwards, to see if they still
    know the marks."
- **Game support**: a dialog that teaches the forges and essences, and a Carve
  craft on her tile that takes a blank, an essence or none, and a fee, and
  gives a rune picked at random from that blank's and essence's pool (see
  `docs/notes.md`, *The runemaster carves a blank into a random rune*).

### Dagny Rook

- **Where**: the druids' town, the rune temple, at the clerk's desk by the door.
- **What she does**: temple clerk. She sells crude neutral runes the temple keeps
  ready-carved (Light, Spark and the like), and buys bone and crystal for the
  forges. The temple never closes, and her desk is never empty.
- **Before Wyrd**: aged 26. Born on the island. A clerk in the harbour master's
  office.
- **Backstory**: she took to runes faster than anyone in the temple's history and
  is impatient to carve, which Hesper will not allow. She has died once, to a
  bog imp, and is ashamed of how little it was.
- **Ties**: she shares a house with Mina Dross. Hesper's clerk. Her father was
  the harbour master, and she will tell anyone who asks that he would have
  hated the lighthouse.
- **Voice**: brisk, eager, a little superior. Clerk's habits: things are
  "entered", "noted", "in the book", the rate is the rate, and the next customer
  is "Next?". She adds "for the record" to anything that makes her look good.
  The harbour master's daughter and his clerk, impatient to carve and not
  allowed to; she makes the most of the one desk she does run.
  - "Light and Spark are ready-carved. Anything stronger, bring a blank."
  - "One death in a hundred and thirty years. A bog imp. I'd rather not talk
    about it."
  - "Some of the warriors have had a century to learn and still can't light a
    pipe without a flint."
- **Game support**: a shop dialog with racks of runes and a buy rack for bone and
  crystal.

### Amaru Quispe

- **Where**: the druids' town, the weaving house on the temple square.
- **What he does**: weaves caster's robes, hoods and gloves, the gear that helps
  a caster rather than stopping a blade. He also sells the town's armour (a
  gambeson, a jerkin, the knight's helm, steel sabatons and the leather
  backpack, stitched over Idris's leather) and the druids' wolfskin set. He
  buys wool. By
  day he weaves at the window; at night he sleeps upstairs.
- **Before Wyrd**: aged 37. He came from a mountain country across the sea and
  had a sailcloth loom on the harbour.
- **Backstory**: he wove his first robe from the last bolt of sailcloth on the
  island. He has died twelve times, eight of them in the frost caves, where he
  goes for the white moss he dyes with.
- **Ties**: Halina Brzeska makes the gear that stops his customers' spells, and
  the two of them argue about it whenever they meet at the inn.
- **Voice**: soft, unhurried, proud of his work. He uses diminutives ("a little
  ring", "the little white moss"), asks people to slow down and to touch the
  cloth gently, and describes colour by what it was dyed with. He grew up in a
  mountain country whose speech softens everything it names, and he talks about
  cloth the way other people talk about animals.
  - "This one holds a spell better. That one is warmer. You can't have both."
  - "The frost caves killed me eight times. The moss is worth it."
  - "Halina makes coats that stop my customers' spells. I tell her she is
    weaving against me."
- **Game support**: a shop dialog with racks by slot, as armour is racked today.

### Noor Halabi

- **Where**: the druids' town, the apothecary beside the bakehouse.
- **What she does**: apothecary. She buys slime jelly, wisp ash, dew and spores,
  and imp horn, and sells potions. Open day and evening; she sleeps in the back.
- **Before Wyrd**: aged 45. She came from abroad as a spice merchant's buyer and
  stayed to run his warehouse on the harbour.
- **Backstory**: she could tell a cargo's worth by smell, and turned the same
  nose to wisp spoils. She has died nineteen times, mostly by poisoning herself
  testing a brew; she keeps notes because each death takes some of what she
  worked out.
- **Ties**: Pell Marrow is her husband. Rosalind Peake keeps a copy of her notes
  in the ledger house. She and Morwen Teague trade bog plants, and neither will
  say so in town.
- **Voice**: dry, exact, quick to correct. She corrects the player's words ("not
  'dust'"), gives exact figures ("exactly an hour; I timed it"), and says
  "please" in the way that means "do it properly". A buyer who could price a
  cargo by smell, and an apothecary who has poisoned herself nineteen times;
  being imprecise is how she died.
  - "Jelly from a slime, ash from a fire wisp, dew from a water one. Bring them
    separately, please."
  - "Nineteen deaths and most of them my own fault. A poison you've tasted is a
    poison you understand."
  - "I write everything down. The next time I die, I'll need it."
- **Game support**: a shop dialog, buying spoils for cash and selling potions, as
  the potion shop works today.

### Pell Marrow

- **Where**: the druids' town, the bakehouse on the temple square.
- **What he does**: baker. He bakes with a fire rune instead of wood, and sells
  bread, pies and honey cakes. He bakes before dawn, sells through the morning,
  and sleeps in the afternoon. He buys flour, berries and honey.
- **Before Wyrd**: aged 31. Born on the island. He baked ship's biscuit for the
  harbour.
- **Backstory**: he was one of the first people outside Halvard's pupils to learn
  runes, so that he could bake without hauling wood. He has died four times,
  which is few, because he rarely leaves the town; one was a troll on the road,
  which he describes in more detail than anybody wants.
- **Ties**: Noor Halabi's husband. He sends bread to the inn every morning with
  Yeva.
- **Voice**: cheerful, talkative, loves describing food. His sentences run on
  with "and" (the slice is generous, and the apples are Suvi's, and the pastry
  flakes), he reports textures and sounds, and he tells his one bad death in
  more detail than anybody asked for. He bakes alone before dawn and has nobody
  to talk to until the first customer, who then gets all of it.
  - "Baked on a Flame rune, not wood. Tastes cleaner. Don't tell the warriors."
  - "A troll killed me on the road once. It took a long time. I don't walk that
    road any more; Yeva carries my bread."
  - "Four deaths in a hundred and thirty years. I'm careful. I bake."
- **Game support**: a food shop dialog. His afternoon sleep is a brain state on
  `time_of_day` walking to a bed; his dialog cannot change by time of day, so he
  cannot say "come back in the morning" only in the afternoon.

### Suvi Kallio

- **Where**: the druids' town, the garden plots in the town's south-west corner.
- **What she does**: grower. She raises vegetables and fruit trees with nature
  runes and sells apples, greens and roots. She works the plots by day and sits
  on her doorstep in the evening. She pays for rabbit feet, which she buries in
  the plots for luck.
- **Before Wyrd**: aged 48. She came from the cold north as a fisherman's wife;
  he drowned years before Wyrd.
- **Backstory**: she had never grown anything and took it up because she was
  sick of fish. She has died nine times, five of them to the wolves that come
  to the edge of the plots from the deep woods.
- **Ties**: Margit Oslund is her closest friend; she visits the inn on market
  days. Orrin Fask built her house.
- **Voice**: plain, practical, a bit sharp. One of the plain voices on purpose:
  short statements, no greeting, no softening, and an unasked-for fact about
  wolves. She came from the cold north, where you do not spend words you do not
  need, and she has had a hundred years of nobody making her.
  - "Apples are a gold. Rabbit feet buy you one free."
  - "I haven't eaten a fish in a hundred years. Good."
  - "The wolves come out of the woods at night. Five times now. They take the
    throat first, if you want to know."
- **Game support**: a food shop dialog.

### Casimir Wren

- **Where**: the druids' town, its streets. He lives in a room over the
  apothecary.
- **What he does**: lamplighter. At dusk he walks the town lighting each lamp post
  with a flick of a Spark rune; at dawn he puts them out. Between rounds he sits
  outside the bakehouse.
- **Before Wyrd**: aged 63. He came to the island as a ship's boy fifty years
  before Wyrd and lit the harbour lamps for most of his life.
- **Backstory**: he lit the lamps on the quay the night Wyrd took hold, and says
  he watched the lighthouse light turn from yellow to white. He has died three
  times, all in the first year, and has hardly left the town since.
- **Ties**: Tobiah Marsh is the warriors' lamplighter and was his apprentice on
  the quay; they meet at the inn once a month and argue over whose lamps burn
  longer.
- **Voice**: gentle, a little proud, likes a joke. He calls younger people
  "young one" (which, to him, is everyone), makes small jokes about light, and
  blesses Tobiah while telling you he is wrong. The oldest-sounding man in the
  druids' town; fifty years of lighting a quay and chatting to whoever was on
  it.
  - "Evening. The lamps don't light themselves. Well, they nearly do."
  - "Tobiah over in the warriors' town uses a taper. I taught him that. I've
    learned better since."
  - "The light on the lighthouse is the only lamp on this island I'd put out if
    I could."
- **Game support**: the lamplighter brain that exists today (light at dusk, put
  out at dawn, `switch` on lamp posts). He lights from 18:00 and puts the lamps
  out from 05:00, the sunrise in `app/lib/clock.ts`, and sleeps from 09:00 to
  17:00. He walks at 750 ms a step, so a round of the town's twelve posts takes
  him about three game hours; a post added to the town lengthens both rounds,
  and a morning round that runs past his bedtime leaves lamps burning all day.

### Mina Dross

- **Where**: the druids' town, the granary behind the temple.
- **What she does**: granary keeper. She stores and sells grain and flour, and
  buys rat tails, because she pays a bounty on rats. Her cat Soot hunts the
  granary at night. By day she weighs sacks; at night she sleeps in the granary
  loft.
- **Before Wyrd**: aged 38. Born on the island. The miller's wife.
- **Backstory**: her husband went across the sea to buy millstones a month before
  Wyrd and never came back, because nothing comes back. She has never died, which
  makes her an oddity, and she is anxious about the first time.
- **Ties**: Soot, a black cat. She shares a house with Dagny Rook. She sends flour
  to Pell Marrow.
- **Voice**: nervous, kind, asks the player questions. Nearly every line ends in
  a question, often several, and she asks for reassurance ("Is that all right?",
  "Promise?"). She talks to her cat. She has never died, so she is the only
  person on the island for whom it is still an unknown, and she asks every new
  face what it is like.
  - "You've died? What was it like? Everyone says it's bad but nobody says how."
  - "Soot does the rats. I pay you a copper for each tail you bring me anyway."
  - "A hundred and thirty years and not once. I keep thinking it is going to be
    today."
  - "Did you come from across the water? Is there a man there who sells
    millstones? Is he old?"
- **Game support**: a shop dialog. Soot is a cat tile hunting rats.

### Rosalind Peake

- **Where**: the druids' town, the ledger house on the temple square.
- **What she does**: keeps the ledger of deaths. Anybody may come and tell her how
  they died and what they think they lost, and she writes it down, so that after
  the next death they can read what they no longer remember. She will write a
  player's entry for them. She works by day and reads by lamp at night.
- **Before Wyrd**: aged 44. Born on the island. A copyist in the harbour's
  counting houses.
- **Backstory**: she started the ledger in the second year, when she found she
  could not remember her mother's face. It is now forty volumes. She has died
  twenty-eight times, and reads her own entry every morning.
- **Ties**: Anselm Quaye is her brother. Noor Halabi's notes are kept on her
  shelves. Fen Achterberg visits every week to read about himself.
- **Voice**: calm, careful, asks people to repeat details. She speaks as if
  dictating: one fact to a sentence, then a read-back ("I'll read it back: is
  that right?"). She has died twenty-eight times and reads her own entry every
  morning; she checks every detail because she knows she will not remember it.
  - "Tell me how it happened. Slowly. I'll read it back to you."
  - "Twenty-eight deaths. I have read about every one of them, and remember
    almost none."
  - "I have the entries of everyone who has climbed to Maren. They're short."
- **Game support**: a dialog. Writing a player's own deaths into the ledger would
  need the dialog to read the player's death records (the server keeps a
  `death` row per death); it cannot today. A first version can `tag` that the
  player has an entry and say a fixed line.

### Orrin Fask

- **Where**: the druids' town, the long house at the end of the main street.
- **What he does**: builder. He grows timber with nature runes and builds houses
  with it. He sells planks and pays for logs. By day he works on whatever house
  is going up; at night he sits by the long house fire.
- **Before Wyrd**: aged 52. Born on the island. A mason.
- **Backstory**: with his father he built the lower floors of Halvard's
  lighthouse. He remembers Maren bringing them food on the scaffolding. He has
  died sixteen times; a fall from a roof accounts for half of them.
- **Ties**: Wenna Pascoe is his niece. He is on good terms with both towns and
  with Morwen Teague. He built Suvi Kallio's house.
- **Voice**: slow, warm, given to long memories. He opens with "Now then", and a
  question about the present turns into a memory of his father, the scaffolding,
  or Maren. A mason who built the lighthouse's lower floors and does not know
  how he feels about it; he prefers to talk about the summer they built it.
  - "I laid the stones of the lighthouse's first floor. I didn't know what it
    would be for. Nobody did."
  - "Maren used to bring us bread and sit on the stones while we ate. She laughed
    a lot. I'd rather remember her like that."
  - "People died of age here, once. My father did, the year before."
- **Game support**: a shop dialog.

### Fen Achterberg

- **Where**: the druids' town, on the rune temple's steps by day; he sleeps in a
  room in the ledger house.
- **What he does**: retired adventurer. He sits on the temple steps and tells
  anyone who will listen how to reach Maren's floor of the lighthouse. He sells
  old weapons: the second rung of sword, axe, mace and bow, fifty gold each,
  because Rosalind tells him to charge. He gave away his rusty sword long ago,
  and gives it away again to anyone who asks.
- **Before Wyrd**: aged 27. He came from abroad as a deckhand and was rowing in
  Tove's whaleboat that year.
- **Backstory**: he has climbed the lighthouse more times than anyone, and
  reached Maren eleven times. He has died more than three hundred times and has
  forgotten almost everything about his life before; he knows he was a deckhand
  because Tove tells him. He stopped climbing when he could no longer remember
  why he had started.
- **Ties**: Tove's old crewmate. He reads his own life at Rosalind's ledger every
  week. Rodrigo Vela at the inn climbed with him.
- **Voice**: friendly, scattered, repeats himself, clear about the lighthouse.
  He asks whether he has already told you, loses the end of a thought, repeats a
  number to make sure ("Four. Did I say four? Four."), and accepts what other
  people tell him about his own life. More than three hundred deaths have taken
  nearly everything except the climb; that part is still sharp.
  - "Have I told you about Maren? I've told someone. Probably you."
  - "Three hundred and some. I lost count, and then I lost the count."
  - "You can't climb it alone. The upper floors need four of you, and four who
    trust each other."
  - "She doesn't speak. She looks at you as if she is trying to remember your
    name. I know how that is."
- **Game support**: a dialog. Repeating himself across visits can be a `tag` that
  changes which lines he says.

### Taavi Kask

- **Where**: the druids' town, at the rune temple's door by day. He sleeps in the
  wardens' house beside the council house.
- **What he does**: day warden. He stands at the temple door from dawn to dusk,
  fights anyone who attacks a townsperson, and goes after wolves and bog imps
  that come into the town. He fights with Thorns and Ember runes and a staff.
  He sells nothing; he gives directions round the town.
- **Before Wyrd**: aged 33. Born on the island. A watchman in the harbour watch
  under Absalom Grieve.
- **Backstory**: he stayed with the temple when the watch split, because the
  runes were what fed his mother that first winter. His old watchmates in the
  warriors' town have not forgiven him. He has died twenty-seven times, most of
  them to wolves from the deep woods, and twice to Absalom in the fights before
  the split.
- **Ties**: Iolanthe Sarno's warden. He served with Mateo Ferran and Tobiah Marsh
  under Absalom; Tobiah still talks to him at the inn, Mateo does not.
  Nadia Ferreira takes the town from him at dusk.
- **Voice**: steady, polite, a little sad. A plain voice: directions first, then
  the facts of the split, said without complaint. He was a watchman, and he
  still reports rather than talks.
  - "Temple's open. Forges are inside, the runemaster's at the back."
  - "I was in the watch with half the men in the warriors' town. I chose the
    runes. They chose the drill yard."
  - "Twenty-seven times. Two of those were Absalom. He was right to; it was a bad
    year."
- **Game support**: a dialog and a guard's brain: `keeps-the-peace` and
  `raises-the-alarm` over the town's list, and `guards-the-town`, which fights
  any foe rated up to 20 above it and runs from anything stronger. Casting single-target spells as Lord Corvin does. "Where is
  everything?" in his dialog says which shop sells what and where it stands, so
  it changes when a shop moves.

### Nadia Ferreira

- **Where**: the druids' town, its streets at night. She sleeps by day in the
  wardens' house.
- **What she does**: night warden. From dusk to dawn she walks the town with a
  Light rune burning over her head, checking doors and the garden plots. She
  fights anyone who attacks a townsperson and anything that comes out of the
  woods. She sells nothing.
- **Before Wyrd**: aged 28. She came from abroad as a sailor and worked the
  harbour's night boats.
- **Backstory**: she took the night watch because she was used to being awake
  at night and could not get unused to it. She has died eighteen times, nine
  of them to wolves at the plots. She lost the name of the ship that brought her
  to the island about her tenth death, and asks Rosalind to read it to her now
  and then.
- **Ties**: she and Casimir Wren cross paths every dusk and dawn; he lights the
  lamps she walks past. She guards Suvi Kallio's plots. She takes the town from
  Taavi at dusk.
- **Voice**: quiet, wry, wide awake. Few words, and a dry answer at the end of
  them. She uses a sailor's sense of the night ("middle watch"), because the
  night boats are where she learned to stay awake, and she never learned to
  stop.
  - "Late to be walking. Stay under the lamps."
  - "I carry my own light. Casimir says it makes his lamps look bad."
  - "The wolves come to the plots after midnight. Eighteen deaths, and they
    were half of them."
- **Game support**: a guard's brain with a night patrol on `time_of_day` and a
  day's sleep in a bed. Her Light rune is a carried light, which an NPC can
  hold.

### Mirela Dobos

- **Where**: the druids' town, behind the counter in the depot, west of the
  temple square. She never leaves it.
- **What she does**: keeps the depot. She explains how it works to anybody
  who asks: Hesper cut the runes on its chests, and each one opens on a room
  only the opener's hands can reach, the same room from every rune chest,
  including the one in the camp's pub. What is left in it survives a death,
  and nothing in it spoils. She sells nothing. She does not sleep, so the
  depot is never shut.
- **Before Wyrd**: aged 54. She came from abroad as a customs clerk and kept the
  bonded warehouse on the harbour, where every crate off a ship waited until its
  duty was paid.
- **Backstory**: the bonded warehouse never shut, and she never learned to. When
  the harbour flooded she carried its ledgers inland before anything else.
- **Ties**: Noor Halabi ran the spice warehouse next door to hers on the quay.
- **Voice**: precise and dry, with the patience of somebody who has explained
  the same rule ten thousand times. She closes on practical advice ("Mind your
  bag on the road").
  - "Lift a lid and you are not looking into a box. You are looking into a
    room that only your own hands can reach."
  - "That is the room showing through the cuts, Hesper says. I say it saves me
    a candle."
  - "Bread you leave today is bread in a hundred years. I would know."
- **Game support**: a dialog and a brain that holds her post. She has no
  `keeps-hours`, no `potters` and no bed: the counter pens her in, and
  `returns-home` brings her back to her cell if anything moves her. Asked
  where to sell spoils, she sends the player to Abel Strand.

### Abel Strand

- **Where**: the druids' town, in the open north-east corner of the depot,
  facing the temple square, beside a sign that reads "The collector". He
  never leaves it. In the game he is "Collector Abel".
- **What he does**: buys everything any other character buys for gold, at the
  price the shops pay: small spoils, trophies, jellies and wisp leavings, used
  weapons and armour, and food. A player who does not know which shop wants a rat tail or
  a troll tusk sells it here. He sells nothing.
- **Before Wyrd**: ran the auction house on the quay. Whatever a ship left
  behind, an unclaimed cargo or a dead sailor's chest, went under his hammer by
  the afternoon.
- **Backstory**: no ships come in to sell from, so he buys from the castaways
  instead. He has died three times: twice to wolves, once in a fall from the
  granary roof, which he will not explain.
- **Ties**: Mirela Dobos's bonded warehouse fed his auctions, and the two
  shared the quay's paperwork for twenty years.
- **Voice**: an auctioneer's patter, quick and cheerful. Everything is a "lot",
  a sale is "Sold!", and he says goodbye as a hammer falls.
  - "Spoils, trophies, old blades! I buy the lot!"
  - "Going, going, gone. Bring me more."
- **Game support**: a sell-only shop dialog in eight menus, a brain that holds
  his post, and `calls-out`. Where a shop pays more than another for the same
  thing, he pays Idris Kaya's rate, so the council's wolf-skin bounty still
  pays more. `app/game/collector.test.ts` fails when another character buys
  something he does not, so a new spoil needs a row in his dialog too.

## The warriors' town

On the east side of the island, at the edge of the Red Waste, on the road from the
camp to the lighthouse and the ember deeps. Nobody here touches a rune. They
light fires with flint, train every morning in the drill yard and make gear that
holds off magic.

### Ragna Holt

- **Where**: the warriors' town, the longhall on the main square. She sleeps in
  the room at its far end.
- **What she does**: chief of the warriors' town. She holds the longhall in the
  morning, hears disputes, and sets the watch rota with Absalom. In the
  afternoon she trains with the greataxe. In the evening she eats in the
  longhall with whoever is there. She sells nothing. She keeps the list of
  players who want to climb the lighthouse and tells them who else is looking
  for a group.
- **Before Wyrd**: aged 49. Born on the island. She ran the harbour's ropewalk
  and the forty people who worked it.
- **Backstory**: Absalom led the people east, and Ragna built the town. When it
  was done the town asked her to lead it, and Absalom agreed; he says he can
  train people or run them, not both. She wants Wyrd broken, and has decided
  that it will be done by a group, not by one hero, so she spends her time
  putting people together. She has died thirty-eight times, eleven of them on
  the lighthouse.
- **Ties**: Absalom Grieve is her drillmaster and second. Edda Kell sits at her
  table every night. She meets Iolanthe Sarno at the roadside inn twice a year.
  Gideon Okafor worked in her ropewalk.
- **Voice**: loud, direct, warm with her own people. She laughs ("Ha!") before
  she answers, uses exclamations, says "nobody" twice, and remembers a name the
  first time she hears it. She ran a ropewalk of forty people by shouting down
  its length, and she talks about the town and the tower as a rope: many strands
  pulling the same way.
  - "You want the tower? Good. You can't climb it alone. Nobody can. Give me your
    name and I'll find you three more."
  - "Absalom brought us here. I built the walls. We each did the part we were good
    at."
  - "Eleven times on the tower. Every one of them because somebody behind me ran."
  - "Iolanthe thinks we should wait and see what breaking it does. I've waited a
    hundred and thirty years. I've seen."
- **Game support**: a dialog. She fights with a greataxe and the
  `townsfolk-fight` trait. Her list of climbers may be possible with what the
  game has now, for example a `tag` for each player who signs up. If telling
  a player who else is on the list needs more than that, it is a new feature
  to add later.

### Absalom Grieve

- **Where**: the warriors' town, the drill yard, and the house beside it.
- **What he does**: drillmaster, and second to Ragna Holt. He drills the town at
  dawn, trains anyone who asks, and sets the watch rota in the afternoon. He sells
  nothing, but a player can spar with him. At night he walks the walls.
- **Before Wyrd**: aged 46. Born on the island. Captain of the harbour watch.
- **Backstory**: in the first decades, when the arguments over runes turned to
  fights, he led those who refused them east and built the town. He has died
  forty-four times, many of them deliberately, to test himself against the
  lighthouse. He wants Wyrd broken and says so.
- **Ties**: Ragna Holt is the town's chief; he is her second. Iolanthe Sarno was
  his magistrate. Mateo Ferran and Tobiah Marsh served in his watch, and so did
  Taavi Kask, who stayed with the temple. Edda Kell is his
  sister. He dislikes that the inn's cat is called Captain.
- **Voice**: clipped, formal, never raises his voice. No contractions, orders in
  two or three words ("Dawn. Drill yard."), and "That is the arrangement" for
  anything settled. A captain of the watch who has died forty-four times on
  purpose to learn something; he speaks as he drills.
  - "Up at dawn. A body is the one thing on this island no rune made. Train it."
  - "Forty-four times. I learn something every time. Mostly what not to do."
  - "Break the rune at the top of the tower and we all go back to dying once.
    That seems right to me."
  - "The druids are not wicked. They are using the same knife that cut us."
- **Game support**: a dialog. Sparring needs a fight a player starts from dialog
  that stops at a health threshold; brain `health` conditions allow a break-off,
  but starting such a duel from dialog does not exist.

### Brannoc Hale

- **Where**: the warriors' town, the smithy on the main square.
- **What he does**: blacksmith. He forges and sells swords, axes and maces, and
  buys iron ore and bone. He works the forge from dawn to dusk and sleeps above
  the smithy.
- **Before Wyrd**: aged 39. Born on the island. He forged harpoons and anchor
  chain for the harbour.
- **Backstory**: when the warriors went east he went with them, because he would
  not work beside a forge that needed a rune. He has died twenty-two times,
  mostly on the road to the ember deeps hauling ore. He has killed Jory
  Thistlewood four times for one stolen knife, and does not regret it.
- **Ties**: Tove Arnesdatter's elder brother. He buys charcoal from Aurelio.
- **Voice**: few words, heavy, sincere. A grunt ("Hm.") where other people say
  hello, and short descriptions of his weapons that are all fact. One of the
  plain voices: a smith who says what the iron does and nothing about himself
  unless asked twice.
  - "Swords there. Axes there. Don't touch the hot ones."
  - "Iron doesn't care what you believe. That's why I like it."
  - "Jory? He knows. He's very polite now."
  - "Twenty-two times on that road. The waste is hot and the things in it are
    worse."
- **Game support**: a shop dialog with racks by weapon family, as the
  blacksmith's shop is built today.

### Selin Arslan

- **Where**: the warriors' town, the bowyer's shop by the east gate.
- **What she does**: bowyer and fletcher. She sells bows, crossbows and arrows and
  buys feathers and wood. She makes arrows through the day and hunts at dusk on
  the edge of the waste.
- **Before Wyrd**: aged 30. She came from a horse country across the sea, as a
  merchant's guard, and stayed.
- **Backstory**: she has died eight times; a cyclops in the waste killed her
  three times in one week, and she is still angry about it.
- **Ties**: Halina Brzeska's closest friend in town. She and Mateo Ferran argue
  over whether a spear or a bow is the better first weapon.
- **Voice**: direct, competitive, enjoys a challenge. She turns anything into a
  contest or a bet ("Want to bet on which time this is?", "Go on, ask him"), and
  every death story ends with how the next attempt will go. A merchant's guard
  from a horse country who measured herself against every rider she met; now it
  is a cyclops and Mateo.
  - "If you can see it you can hit it. Most of the time."
  - "A cyclops, three times in a week. The third time I nearly had it."
  - "Mateo says start with a spear. Mateo is wrong."
- **Game support**: a shop dialog.

### Mateo Ferran

- **Where**: the warriors' town, the spear shed by the drill yard.
- **What he does**: spear-maker, and the town's trader in used weapons. He makes
  spears and halberds, and buys any weapon a player no longer wants, for less
  than Brannoc charges new. Works by day, drills at dawn, drinks at the town
  hall at night.
- **Before Wyrd**: aged 24. He came from abroad as a sailor and joined the
  harbour watch.
- **Backstory**: the spear was the only weapon he knew how to make. He has died
  thirty-one times and has lost his first language; he speaks only the
  island's.
- **Ties**: served under Absalom in the watch, with Tobiah. Rival of Selin.
- **Voice**: loud, friendly, haggles for fun. He performs the haggle ("You wound
  me!", "You robbed me!"), says "Hey!" and "Ay" from a language he no longer
  has, and stops mid-sentence when he reaches for a word in it that is gone. He
  has lost his first language to his deaths, and makes up for it by using the
  second one as loudly as he can.
  - "Old sword? I'll give you something for it. Not much. Something."
  - "I used to dream in another language. Lost it about my twentieth death."
  - "A spear keeps them a step away. Out here a step is everything."
- **Game support**: a shop dialog that sells spears and buys every weapon a shop
  sells, at 40% of its cheapest price. A buy rack is one `request_trade` per weapon; there is no "buy any
  weapon" trade, so the list has to be written out.

### Halina Brzeska

- **Where**: the warriors' town, the armoury on the main square.
- **What she does**: armourer. She makes armour and cloaks that resist magic:
  plate quenched in salt from the waste, and coats lined with troll hide. She
  sells by slot, and buys back used hats, boots, body armour, shields and
  charms to strip and sell again. She works by day and sleeps
  above the armoury.
- **Before Wyrd**: aged 42. She came from abroad and ran a sailmaker's loft.
- **Backstory**: she learned what resists a spell by having spells cast at her,
  which the druids were happy to do for a fee. She has died fifteen times, six
  of them to druid spells in those tests. She says it was worth it.
- **Ties**: she argues with Amaru at the inn, and buys him a drink afterwards.
  Selin's closest friend.
- **Voice**: technical, confident, slightly amused. She gives the numbers first,
  names what each piece is good and bad against, and mentions that she tested it
  on herself. A sailmaker who learned armour by paying druids to burn her; she
  finds that funnier than anyone else does.
  - "This coat takes a fire spell and gives back half of it as heat. You'll be
    warm and alive."
  - "Six times the druids burned me to test a lining. I paid them for it."
  - "Amaru makes robes that cast better. I make coats that make them miss. We're
    in the same business."
- **Game support**: a shop dialog with racks by slot, and three Sell racks
  that pay 40% of the cheapest shop price. Resistance to magic is already a
  property of worn armour.

### Bertha Oyelaran

- **Where**: the warriors' town, the smokehouse by the south gate.
- **What she does**: butcher. She buys raw meat, rabbit and venison, and sells
  smoked meat and sausages. She smokes meat all day over wood fires and sleeps
  in the house beside the smokehouse.
- **Before Wyrd**: aged 35. She came from abroad as a ship's provisioner and
  stayed to supply the harbour.
- **Backstory**: she fed the ships, and now feeds a town. She has died nine
  times, once to a troll that came out of the gorge, which she calls the worst
  hour of her life, and once by choking, which she considers embarrassing.
- **Ties**: she sells smoked meat to Margit at the inn. Sigrun Halde lodges with
  her.
- **Voice**: hearty, blunt, bossy. Orders before greetings ("shut that door"),
  food as something you take before work rather than enjoy, and a "Hmph" for
  anyone who refuses. A ship's provisioner who fed crews before they sailed; she
  still sends people into the waste the way she sent ships out.
  - "Raw meat in, smoked meat out. Two gold a slab."
  - "A troll. It held me down and took its time. Ask anyone. Nothing worse."
  - "Eat before you go into the waste. A full belly mends you on the way."
- **Game support**: a food shop dialog.

### Magda Fenwick

- **Where**: the warriors' town, the trophy shed outside the north gate.
- **What she does**: buys the spoils of battle: claws, tusks, fangs, furs, eyes
  and animal skulls. She pays the best prices on the island for the hard ones.
  She refuses human skulls with real anger. Open from mid-morning to dusk; she
  sleeps in the shed.
- **Before Wyrd**: aged 33. Born on the island. Idris Kaya's partner in the
  saddlery, and, on the side, a grave robber.
- **Backstory**: she will not touch a human bone now, and is clear about why:
  they belong to people who are standing up somewhere. She has died seven
  times, twice to bears she was skinning that were not as dead as she thought.
- **Ties**: she and Idris do not speak; she says he cheated her. She sells furs to
  Halina.
- **Voice**: sharp, businesslike, a dark sense of humour. Jokes about the dead
  and the not-quite-dead ("Rest in pieces", "if it twitches, tell me first"),
  and real anger only for a human skull. A former grave robber in a world where
  the dead get up again; the joke is on her, and she tells it first.
  - "Bear claw, troll tusk, yeti fur. Whatever you killed, I'll buy a piece."
  - "That's a person's skull. Take it back to where they woke up and give it to
    them."
  - "I dug up the dead for a living. Then the dead stopped staying put."
- **Game support**: a buy-only shop dialog. Animal skulls do not exist as items
  yet; see the gaps.

### Tobiah Marsh

- **Where**: the warriors' town, its streets. He lives by the south gate.
- **What he does**: lamplighter. At dusk he lights each lamp post with a taper he
  carries lit from the smithy; at dawn he puts them out. During the day he mends
  lamps.
- **Before Wyrd**: aged 19. Born on the island. Casimir Wren's apprentice on the
  quay, and a junior in the harbour watch.
- **Backstory**: he has never held a rune and says he never will. He has died
  five times, twice falling from a lamp post, which he finds funny.
- **Ties**: Casimir Wren is his old master, his rival and his friend; they meet
  at the inn once a month. Served under Absalom.
- **Voice**: cheerful, quick, proud of doing it by hand. Exclamation marks,
  boasts about his lamps, and jibes at Casimir that he takes back and then
  doesn't. He looks nineteen and has for a century, and he talks a little louder
  so that somebody will take him seriously.
  - "Every lamp in this town lit with a real flame. Casimir uses a rune. Cheat."
  - "Fell off a lamp post twice. Woke up at the bottom of it both times."
  - "A hundred and thirty years and I still look nineteen. Nobody takes me
    seriously."
- **Game support**: the existing lamplighter brain, as for Casimir.

### Rukmini Desai

- **Where**: the warriors' town, the storehouse by the drill yard.
- **What she does**: storekeeper. She sells rope, torches, flint, bags and oil, and
  buys leather and wood. Her cat Ghee keeps the storehouse clear of rats. Open
  by day; she sleeps in the back room.
- **Before Wyrd**: aged 44. She came from abroad and kept a ship's chandlery on
  the harbour.
- **Backstory**: she chose the warriors' town because she distrusts anything she
  cannot count. She has died twice, both times to wolves on the road, and now
  pays Yeva to walk the road for her.
- **Ties**: Ghee, a fat cream-coloured cat. She writes to Mina Dross weekly by
  Yeva.
- **Voice**: precise, orderly, polite. She thanks people for coming in,
  describes stock as counted, labelled and shelved, and tells you what a sack is
  for in exactly one sentence. A ship's chandler who chose the warriors' town
  because she trusts what she can count; her courtesy is part of the order.
  - "Rope, flint, oil, torches. Everything you need and nothing you don't."
  - "Ghee caught nine rats last week. He gets a share of the bounty."
  - "Two deaths, both wolves, both on that road. I don't walk it now."
- **Game support**: a shop dialog. Ghee is a cat tile hunting rats.

### Edda Kell

- **Where**: the warriors' town, the north gate, and the gatehouse beside it.
- **What she does**: gatekeeper. She watches the gate from dawn to dusk and tells
  newcomers what the town is and is not. At night she sleeps in the gatehouse.
  She fights anyone who attacks a townsperson.
- **Before Wyrd**: aged 40. Born on the island. She kept the lighthouse's lower
  door and the stores for Halvard and Maren.
- **Backstory**: she was the first to find a ship broken on the rocks after Wyrd,
  and the first to see that the light had brought it there. She had been
  Hesper Vaun's friend, and broke with her when Hesper went on carving. She has
  died fifty-three times.
- **Ties**: Absalom Grieve's sister. She has not spoken to Hesper in a hundred
  years.
- **Voice**: hard, steady, does not waste words. One of the plain voices, and
  the hardest: rules, then a reason only if asked, then nothing. She kept
  Halvard's door and watched the island stop from the bottom of his stairs, and
  she has been saying no at a gate ever since.
  - "No runes past this gate. Not in your pack, not in your pocket."
  - "I kept Halvard's door. I watched the island stop from the bottom of his
    stairs."
  - "Hesper and I were friends. She still carves. So, no."
  - "Fifty-three. You stop counting what it takes. You start counting what's
    left."
- **Game support**: a dialog and a fighting brain. Turning a player away for
  carrying runes needs the dialog to ask what the player carries, which it
  cannot; see the gaps.

### Aurelio Benedetti

- **Where**: the warriors' town, the cooperage by the smokehouse.
- **What he does**: cooper. He makes barrels and buckets and burns charcoal, which
  he sells to Brannoc. He buys logs and staves. He works by day; at dusk he goes
  to the drill yard and trains, badly.
- **Before Wyrd**: aged 33. He came from abroad as a ship's carpenter and settled.
- **Backstory**: he became the temple's best carver after Hesper. Some years ago
  a rune he had shaped burst in his hand and burned a woman at the forge; she
  woke, but he left the temple that week and walked east. He has died twenty
  times, and says the death that took his carving is the one he is gladdest of.
- **Ties**: Noor Halabi still writes to him. Hesper does not mention him. Edda
  Kell vouched for him at the gate.
- **Voice**: quiet, regretful, careful with words. He stops himself when he has
  said too much, and apologises for it. A plain voice with one crack in it: he
  left the temple because of what a rune did in his hand, and he talks as
  carefully as he once carved.
  - "I can still tell you how a mark is cut. I can't do it any more. I'm glad."
  - "The druids aren't wrong. I just found out I couldn't be trusted with it."
  - "Barrels don't burst."
- **Game support**: a shop dialog.

### Sigrun Halde

- **Where**: the warriors' town, on a bench at the drill yard by day; she sleeps
  in a room at Bertha's.
- **What she does**: retired adventurer. She watches the drills and corrects
  stances. She tells players about the bear caves and the trolls, and gives a
  free lesson to anyone who has never fought.
- **Before Wyrd**: aged 30. Born on the island. A lookout on the harbour wall.
- **Backstory**: she became the best troll hunter the island has had. She has been
  killed by trolls nine times, and after the ninth she stopped. She has died
  about a hundred times in total.
- **Ties**: she and Tove do not agree about whether the lighthouse is worth
  climbing. She lodges with Bertha.
- **Voice**: slow, grim, generous. A plain voice: short advice, repeated, and no
  stories she has not been asked for. She was a lookout before she was a troll
  hunter, and she still reports only what matters.
  - "Nine trolls. Every one of them took longer than you'd think."
  - "Keep your feet under you. It's the only thing out there you can trust."
  - "They say you get used to dying. You don't. You just get used to being
    afraid."
- **Game support**: a dialog.

### Gideon Okafor

- **Where**: the warriors' town, the east gate, facing the Red Waste. He sleeps
  in the gatehouse there.
- **What he does**: east gate guard. He watches the road to the ember deeps from
  dawn to dusk and fights whatever comes out of the waste: fire creatures, and
  now and then a troll from the gorge. He fights anyone who attacks a
  townsperson. He sells nothing, but tells players what has come out of the
  waste that day.
- **Before Wyrd**: aged 37. He came from abroad as a stevedore and worked in
  Ragna Holt's ropewalk.
- **Backstory**: he asked for the east gate because nobody else wanted it. He has
  died forty-one times, more than any other guard, and six of those were trolls.
  He has lost most of the language he grew up speaking, and sings in it anyway,
  in the words he still has.
- **Ties**: worked for Ragna in the ropewalk. Selin Arslan's shop is beside his
  gate, and she shoots at whatever he is fighting. Edda Kell keeps the north
  gate.
- **Voice**: calm, big-voiced, unhurried. He hums before he speaks and laughs
  after a joke at his own expense; his goodbye promises that he will be singing.
  He has lost most of the language he grew up in and sings in what is left of
  it, and the humming is the tune without the words he has lost.
  - "Waste is quiet today. That means nothing."
  - "Forty-one. Six trolls. You never stop hearing the troll ones."
  - "Selin shoots past my ear. She hasn't hit me yet. Twice."
- **Game support**: a guard's brain: `keeps-the-peace`, `raises-the-alarm` and
  `guards-the-town`, with a leash to the gate.

### Liv Sandvik

- **Where**: the warriors' town, on the walls at night. She sleeps by day in the
  barracks by the drill yard.
- **What she does**: night watch. From dusk to dawn she walks the top of the
  walls with a lantern and a spear, and comes down to fight anyone who attacks
  a townsperson. At dawn she drills with Absalom before she sleeps. She sells
  nothing.
- **Before Wyrd**: aged 25. Born on the island. An apprentice in Halina Brzeska's
  sailmaker's loft.
- **Backstory**: she joined the walk east because Halina did. She has died
  fifteen times, three of them falling from the walls in the dark, which is why
  she carries a lantern and not a torch.
- **Ties**: Halina's old apprentice, and still close to her. She walks the walls
  with Absalom on the nights he takes a turn. Tobiah Marsh lights her lantern
  at dusk.
- **Voice**: alert, short, a little dry. A plain voice: a challenge in the dark,
  then the facts. She learned on the walls that talking makes you look away from
  your feet.
  - "Who's that? Oh. Go on, then."
  - "Fifteen. Three of them were the walls. Watch your step up here."
  - "From up here you can see the light on the lighthouse all night. I don't look
    at it much."
- **Game support**: a guard's brain with a night patrol on `time_of_day` and a
  day's sleep. Walking the top of the walls needs stairs the brain can route
  over (see the two-leg note on stairs in `docs/notes.md`).

## The roadside inn

The inn stands halfway along the road between the two towns, on the north shore
of the lake. People from both towns drink there, and a player can rent a bed for
the night.

### Margit Oslund

- **Where**: the roadside inn. She has the room behind the bar.
- **What she does**: innkeeper. She sells ale, stew and smoked meat, and rents
  beds for the night. She is behind the bar from noon to the small hours. Her
  cat Captain keeps the cellar clear.
- **Before Wyrd**: aged 50. Born on the island. She fished from Peregrine Voss's
  boat and kept its accounts.
- **Backstory**: she built the inn halfway between the towns so that both could
  drink in one room. She has died eight times, four of them breaking up fights
  between druids and warriors.
- **Ties**: Captain, a grey tabby. Suvi Kallio is her closest friend. She reminds
  Peregrine who his crew were. Kofi is her brewer. Bertha sells her meat and
  Pell sends her bread.
- **Voice**: warm, tired, firm. She calls everyone "love", tells you where the
  food comes from (Bertha's meat, Pell's bread, Kofi's ale), and repeats the
  house rule about fighting. An innkeeper who built one room for two towns to
  drink in; she knows everyone, and she has had a long night every night for a
  century.
  - "Ale's a gold. A bed's five. Fight outside."
  - "Druids at that end, warriors at this end. Everybody drinks the same ale."
  - "A hundred and thirty years, and I've buried nobody. I've just watched them
    all come back through that door."
- **Game support**: a food shop dialog. Renting a bed as a place to wake is
  outside canon (only the towns and the camp have one); it is offered as a
  proposal. Without that, the bed is only somewhere to stand.

### Kofi Asante

- **Where**: the roadside inn, in the kitchen and cellar. He sleeps in the loft.
- **What he does**: brewer and cook. He brews the ale, cooks the stew, and buys
  honey, grain and raw meat. He works the kitchen through the evening and the
  cellar in the morning.
- **Before Wyrd**: aged 28. He came from abroad as a cabin hand and stayed to cook
  in Ifeoma's eating house.
- **Backstory**: he brewed the first ale after the harbour's breweries flooded,
  from wild grain. He has died eleven times; the last was a wolf at the inn
  door, which he has not forgiven the wolves for.
- **Ties**: Ifeoma taught him to cook. He buys Mina's grain.
- **Voice**: easy-going, funny. He jokes against his own prices, says "Cheers!"
  when he is paid, and is still indignant about the wolf that got him at the
  door. He learned to cook in Ifeoma's loud kitchen, and kept her habit of
  talking to customers as friends.
  - "Best ale on the island. Only ale on the island, but still."
  - "Eleven times. A wolf at the door, last. At the door!"
  - "Druids heat my ale with a rune if I let them. I don't let them."
- **Game support**: a food shop dialog.

### Rodrigo Vela

- **Where**: the roadside inn, at the same table every night; he rents the room
  over the stable.
- **What he does**: retired adventurer and drinker. He arrives at dusk, drinks ale
  until late, sleeps in his room and walks the lakeshore by day. He tells
  stories for a drink and sells old maps of the dungeons, marked with where he
  died.
- **Before Wyrd**: aged 36. He came from abroad as a fisherman and crewed for
  Peregrine Voss.
- **Backstory**: nobody needed fish after the harbour went, so he went into the
  caves. He climbed the lighthouse with Fen Achterberg, mapped the barrow and the
  bear caves, and has died a hundred and sixty times. He stopped when he noticed
  he had forgotten the names of the people he climbed with.
- **Ties**: crewed with Margit for Peregrine. Climbed with Fen.
- **Voice**: expansive, sentimental, slightly drunk. He hiccups ("Hic."),
  toasts the person he is talking to, blesses his old maps, and loses the names
  of the people he climbed with in the middle of the sentence about them. He
  stopped climbing when he noticed the names were going, and drinks so that he
  does not notice what else is.
  - "Buy me an ale and I'll tell you how I got past the first floor."
  - "A hundred and sixty. Each map has a little cross where it happened."
  - "Maren looked at me. That was the worst of it. Not the dying."
- **Game support**: a shop dialog for maps. His dusk-to-dawn drinking and night's
  sleep are brain states on `time_of_day`, walking to his table and to a bed
  (see the two-leg note on stairs in `docs/notes.md`).

## The witch's house

A house on stilts at the edge of the bog, in the Greenwood, away from both towns
and from the road.

### Morwen Teague

- **Where**: the witch's house at the bog's edge.
- **What she does**: the witch. She uses no runes. She brews from bog plants, imp
  horn and the things she catches in the reeds, and sells remedies and brews
  that neither town makes. She buys imp horns and bog plants. She gathers in the
  bog by night and sleeps by day. Her cat Nettle hunts the frogs and rats round
  the stilts.
- **Before Wyrd**: aged 70, the oldest-looking person a player will meet. Born on
  the island. She was its healer before runes.
- **Backstory**: she nursed Maren through her sickness, and was with her the night
  she died, before Halvard came down. She believes Maren knew she was dying and
  was ready, and that Halvard took that from her. She left the harbour soon
  after and has lived alone since. She has died thirty times, mostly to the bog
  itself.
- **Ties**: Nettle, a thin black and white cat. Orrin Fask visits her. Noor
  Halabi buys her plants in secret. She will not let Anselm Quaye in.
- **Voice**: old-fashioned, blunt, unnerving, not unkind. She calls the player
  "child", says "anything more" instead of "anything else", talks of the bog as
  "she", and of mending "the old way", before runes. The island's healer before
  runes, seventy, alone in the bog since Maren died; she speaks as the island
  spoke before Halvard.
  - "I sat with Maren while she went. She went well. Then he brought her back."
  - "No runes in this house. Wipe your feet."
  - "Thirty times the bog has had me. It gives me back every time, a bit less."
  - "On a still night you can hear her from here, up in the tower. She sings.
    She doesn't know the words."
- **Game support**: a shop dialog. Her nocturnal routine is brain states on
  `time_of_day`.

## The roads

Travellers on the roads between the camp, the two towns, the inn and the
lighthouse. Each walks a fixed route.

### Anselm Quaye

- **What he does**: a pilgrim. He walks a circuit of the island's roads, camp to
  druids to inn to warriors and back, and stops at each place to pray. He sells
  nothing. He gives a blessing and a piece of bread, and asks castaways the
  name of their ship so he can add it to his prayers.
- **Before Wyrd**: aged 55. Born on the island. The harbour chapel's lay brother.
- **Backstory**: the chapel flooded with the harbour. He decided the whole island
  is his chapel now. He has died sixty times on the roads, mostly to wolves, and
  once to the cyclops when he walked into the waste to pray for it. He wants to
  climb the lighthouse to pray for Maren, and nobody will take him.
- **Ties**: Rosalind Peake's brother. Morwen Teague will not let him in.
- **Voice**: mild, sincere, unhurried. Blessings and the cadence of the chapel
  ("Go in peace", "May the road be kind"), and a promise to say your name at the
  next stop. A lay brother whose chapel flooded; he decided the whole island is
  his chapel, so he talks on the road as he talked in it, and prays for every
  stranger.
  - "Which ship was yours? I'll pray for her."
  - "Sixty times on these roads. I keep walking them."
  - "I married Halvard and Maren, in the old chapel. Somebody should pray for
    her. She's had nobody but him."
- **Game support**: see *Travellers* under the gaps.

### Hamid Sarraf

- **What he does**: a pedlar who walks between the two towns and the camp with a
  pack. He sells small things from one town in the other: druids' honey cakes in
  the warriors' town, warriors' flint in the druids' town. He buys anything
  small. He walks by day and sleeps at the inn.
- **Before Wyrd**: aged 47. He came from abroad as a market trader and kept a
  stall on the quay.
- **Backstory**: he chose the road because it lets him belong to neither town. He
  has died twenty-five times, all on the road, and knows every place a wolf
  waits.
- **Ties**: he taught Jory Thistlewood to trade. He and Yeva share the road and
  the gossip.
- **Voice**: smooth, gossipy, a salesman. He greets a new face like an old
  friend, drops a piece of gossip into every price ("between you and me"), and
  asks you to bring him news. A market trader who chose the road so as to belong
  to neither town; gossip is the other thing he carries between them.
  - "Honey cakes from the druids. Flint from the warriors. Same price either
    way."
  - "Twenty-five times on this road. There's a bend after the lake. Walk wide."
  - "Neither town is wrong. I tell both of them so, and sell to both of them."
- **Game support**: a shop dialog; see *Travellers* under the gaps.

### Yeva Kostenko

- **What she does**: courier. She runs letters and parcels between the camp, the
  two towns and the inn: Pell's bread to the inn, Rukmini's letters to Mina. A
  player can give her a parcel to carry, or carry one for her for gold. She runs
  by day and sleeps at whichever end she reaches at dusk.
- **Before Wyrd**: aged 22. She came from abroad on a mail packet and ran messages
  for the harbour master.
- **Backstory**: she has died five times on the road, once to a troll that had
  come out of the bear caves, and she runs faster since.
- **Ties**: she carries letters between Rukmini and Mina. Shares the road with
  Hamid.
- **Voice**: breathless, quick, cheerful. Run-on lines with the commas left out,
  apologies for not standing still, and an exit before you have finished saying
  goodbye. A courier who has run since the mail packet and runs faster since the
  troll; she talks at the pace she runs.
  - "Letter for the druids? Give it here, I'm going that way."
  - "A troll, on the road. I've run faster ever since."
  - "A hundred and thirty years and my legs still think they're twenty-two.
    That part I don't mind."
- **Game support**: carrying a parcel is a `tag` set by one NPC's dialog and read
  by another's `if`, which the dialog supports today. Her running is a
  traveller's route; see the gaps.

## What the game cannot do yet

What the profiles above ask for that the game does not support today, and what
each would need.

- **Townsfolk drop their kit.** A killed townsperson wakes again after 30 to 60
  minutes (`respawn`), but drops their whole kit as well as their skull. The
  canon says they drop only the skull.
- **An NPC's dialog cannot change by time of day.** The dialog `if` asks only
  about the player (a tag, a channel, a rating). A different line at night, or
  "come back in the morning", needs a `time_of_day` leaf in dialog conditions.
- **An NPC's dialog cannot ask what the player carries.** Refusing a human skull
  (Jory, Magda) or turning a rune-carrier away at the gate (Edda) needs a
  `carrying` leaf in dialog conditions. Brains already have `carrying`.
- **An NPC cannot remember its own deaths.** Lines about how many times a
  character has died are fixed text. If the count should rise when a player
  kills them, the dialog needs to read the NPC's own death count.
- **Rosalind cannot read a player's deaths.** The server keeps a `death` row for
  each character death, but dialog cannot see it.
- **Cats.** Each named cat is its own tile, copied from the shared cat and drawn
  in one of the coats from `bun run generate:cats`: Biscuit in the shared cat's
  ginger, Soot black, Ghee cream, Captain grey and Nettle tuxedo.
- **Travellers.** A brain finds a goal only as far as its furthest distance
  (`brainReach`), and the towns are about 340 cells apart by road. A traveller needs a
  chain of spots along the road on its placement (`PlacedTile.spots`), with a
  brain state per leg, each leg short enough for a planned route (4,096
  nodes), or a new action that follows a named route.
- **Animal skulls do not exist.** No creature drops a skull today. Magda's trade
  needs a skull spoil per animal, or one generic `animal-skull`.
- **Sparring.** Absalom offering a fight from dialog that stops before death does
  not exist.
- **Ragna's list of climbers** may need a new feature if it has to tell a player
  who else signed up; a `tag` per player may be enough.
- **Waking at the inn.** Only the towns and the camp are places to wake in the
  canon. A bed at the inn as a place to wake is a proposal.
- **A sprite per character.** Every named NPC is a tile and needs its own sprite;
  see `.agents/skills/sprite-design/`.

## Open points against the canon

- **Why castaways survive the wrecks**, and what happens to everybody else on the
  ships, is left open. No character explains it.
- **The old harbour town** on Wreckers' Bay, the lighthouse built to guide ships
  into it, and the split of its people into the two towns are new facts,
  offered as proposals.
- **How long Wyrd has held.** This doc uses about 130 years.
- **Halvard and Maren's life before Wyrd.** Hesper Vaun as his pupil, Orrin Fask
  building the lower floors, Edda Kell keeping the door, Morwen Teague nursing
  Maren and Anselm Quaye marrying them are new facts. Whether Halvard was born
  on the island is left open.
- **Runa Hask is a castaway.** Her dialog says she walked off a wreck three
  winters ago, which breaks the rule that nobody in the cast is a castaway,
  and "three winters" sits oddly in a world where nobody ages. Either the rule
  gets an exception for her, or her line changes.
- **Nobody was a child when Wyrd took hold.** The cast assumes this so that the
  canon's "no children on the island" holds.
