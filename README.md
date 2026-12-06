# Neon Protocol: Relic Hunters

A Next.js prototype. It began as a starter for the Reactor-hosted Visko Orbis
API and now has four parts:

- **Neon Protocol: Relic Hunters** (`/`): it opens as NOVA, an AI shopping
  assistant that really looks up merchant offers. Partway through the first
  request something appears that is not a coupon, and the page itself becomes
  a portal into an action-adventure game, where the same NOVA is a small robot
  at your shoulder and goes on with your shopping while you play.
- **Midnight Holiday Boulevard** (`/boulevard`): a holiday shopping street that
  personalises itself around a shopping intent. Storefronts light up where
  relevant offers were found, products are revealed in place, and a bag keeps
  a live potential-savings total.
- **Scene Director** (`/director`): the interactive film the starter shipped
  with. The player picks actions, an AI director decides what happens next,
  and the video is steered to match.
- **Studio** (`/studio`): the original starter's manual controls. It
  demonstrates server-side token minting, WebRTC video and audio,
  text-to-video, optional image-to-video, live prompt steering, delivery
  resolution, pause, resume, and a foldable Nano Banana-to-Orbis livestreaming
  example.

## Neon Protocol: Relic Hunters

### The opening: two realities

The site opens in **Reality Mode**: a page called NOVA with an animated orb
and one question, "What are we looking for?". It is a working shopping
assistant, not a front for the game:

- A request is read by the same planner the game uses, which picks merchants;
  each is then looked up through the commerce layer. The status lines on the
  page are those real requests (which merchant is being asked, what came
  back), and offers appear as they arrive and can be saved.
- A request that names people ("gifts for my girlfriend, my parents and my
  brother, $400 in all") also produces a **gift list**: each person, their
  interests, a share of the budget and the merchants looked into for them.
  The shares are divided in code, so they always add up to the total; they
  are a plan, not prices.

A few seconds into the first request of a first visit, **the anomaly**
happens: the orb stops, a gold mote appears in it, the Echo Shard unfolds
beside it and an unknown voice asks whether anyone is there. This is fiction and is scripted in
`lib/reality/narrative.ts`. It runs on its own timer and never reads a
commerce result, so nothing a merchant source returns (or fails to return)
can cause it or be confused with it. The user is offered **Investigate the
anomaly** or **Continue shopping**; continuing leaves the Shard in the
corner to come back to, and the game is never forced.

Investigating plays the crossing: a gold pulse, the page lifting and breaking
into motes that spiral into a portal showing the city, and a tunnel of light
that then **destabilises**: it twists, gold breaks through, and the voice
says they are drifting. The game has been loading behind the page all along.

**The Unexpected Arrival** is the first thing played (`game/relic/scene.ts`,
`game/relic/escape.ts`):

1. **The Forgotten Transit District.** The hunter lands beside an abandoned
   hovercraft; NOVA's robot body assembles; the vehicle powers up by itself.
2. **The ambush.** A scanner sweeps them, a security system identifies a
   "legacy intelligence signature", and they are surrounded: gunships
   overhead, containment units and drones landing on every side and closing
   in, all of them firing. None of it can be fought. Shots land all around,
   marked shots land where the hunter stands (they hurt, but never finish
   the hunter off), and the only thing to do is reach the hovercraft.
3. **The escape.** A side-scrolling run in four sections (transit yard,
   commercial avenue, pursuit, the golden beacon). The hovercraft holds one
   speed: `W`/`S` steer, and a click sends it all the way across to that part
   of the road. It has two cannons, with faint aim lines that brighten when
   something is lined up: `A` (or `←`) fires behind, `D` (or `→`) fires ahead,
   and the forward one also clears a barrier or spores in its lane. `Space`
   (or `Shift`) is a short boost that goes through barriers and leaves
   pursuers further behind. Barriers block lanes, drones
   overhead mark shots on the road, and the city sends five kinds of pursuer
   (`game/relic/escape.ts`):
   - **Riders** on motorcycles sit on the tail, show where they are about to
     cut across and lunge. Change lane and they miss.
   - **Motes**, small knots of tissue grown round a metal shell, come in
     swarms, follow the hovercraft across the road and dart along their lane.
   - **The graft**, a towering mass of machinery that tissue has grown
     through, keeps behind, lights up the lane it is about to strike along
     and lashes down it, shaking a mote loose each time. Four shots.
   - **The bloom**, a huge drifting cluster of membranes and spore sacs,
     floats ahead and seeds the road with green patches to steer round (one
     lane is always left clear). It has to come down behind the hovercraft to
     regrow, which is the only time the cannon reaches it. Two shots.
   - **The juggernaut**, an armoured truck two lanes wide, closes slowly and
     rams, going straight through barriers. Three shots, each knocking it back.

   Anything in a cannon's line is hit. Whatever
   is wrecked **throws treasure** (see below). Each section is a checkpoint
   and mends the hovercraft a little. A gold barrier stops everything at the end.
4. **The plaza.** The hovercraft parks, the title appears (THE FORGOTTEN
   FESTIVAL), and the Keeper of Echoes meets them.
5. **The tribunal.** The city's security intelligence, **the Auditor**,
   thinks NOVA tells shoppers what they want to hear. It first speaks during
   the scan, sends everything after them, and, unable to cross the
   plaza's boundary, projects itself in to argue. NOVA and the Auditor then
   debate which offer to use, and the shopper judges each exchange. See
   "The tribunal" below.

**Skip to the plaza** is offered from the arrival onward. The security
machines are fiction and have nothing to do with any commerce source; the
only lines about shopping in this chapter are chosen from the real state of
the lookups, and are left unsaid if there is nothing true to say.

After that the two sides are one place seen two ways. **Return to NOVA** in
the game goes back to the shopping page; **Enter Neon City** on the page goes
back to the game by a short crossing. Requests, offers found, saved offers,
the gift list and the expedition are shared, and lookups keep running across
the crossing. A later visit opens on the shopping page with no anomaly;
`?intro=1` plays the opening again.

### The treasures are about the request

Each treasure taken in the chase asks one thing about what is being shopped
for, so that NOVA learns more about the job in hand. When the request is a
gift, the first three rounds are about the person it is for, named as the
player named them ("What is your brother into?", "Which shop is more him?",
"What would he reach for?"); the last two are about the player, who is
paying (how a saving should arrive, what matters most in a coupon). The kind
of thing chosen in the first round becomes what the truth graph is asked
about, and the person the treasures were about is the one the tribunal
argues over. With more than one person on the gift list, the first is used.

### The tribunal: two models, one set of evidence

`lib/relic/debate.ts`, `app/api/relic/debate`, `components/relic/tribunal.tsx`.

- **The case is worked out in code.** NOVA stands for the offer that best
  fits what the shopper chose in the chase (never one whose end date has
  passed, if a current one exists). The Auditor stands for whichever offer
  is most thoroughly proven at checkout (verified, recently, with the best
  success rate), or for relying on no code if nothing beats hers.
- **Both sides get the same evidence pack**, each item with an id, its
  source tool and a weight from 1 to 3 for how recently and thoroughly it
  was tested: store checkout records (`get_merchant_verification`), the two
  offers (`get_merchant_codes`), category rules (`axioms_consult`) and the
  shopper's own choices.
- **Two separate Claude calls per round**, with opposed briefs. Neither sees
  the other's instructions, only what the other has said aloud. Each
  statement must cite one evidence id.
- **Every statement is checked in code before it is shown**: the cited
  evidence must exist, and it may contain no number that is not in the
  evidence. One that fails, or does not arrive in time, is replaced by a
  plain reading of the evidence and is marked as such on screen. (The check
  catches invented figures, not every possible misreading in words.)
- **It happens in the Hall of Judgement.** The Auditor makes its challenge in
  the plaza, and everyone is taken in a flash of gold to a formal arena: a
  floor inlaid with golden scales, a cyan dais for NOVA and a red one for
  the Auditor. What each says appears over its head, with the evidence it
  rests on, and the statements follow one another by themselves.
- **They attack as they speak**, each in its own manner: NOVA throws arcs of
  cyan light, the Auditor forked red lightning from its open palm. An attack
  lands as hard as the evidence behind the statement is solid (its weight,
  1 to 3), and the other is rocked by it. After the ruling everyone is
  returned to the plaza.
- **The shopper rules on each exchange** (`1` NOVA, `2` the Auditor). The side with more rounds wins; an even split goes to the
  better-proven position. The winner's offer is shown with Save and "Get me
  to checkout", or, if the Auditor wins with no offer, the screen says that
  no code is recommended and nothing is made up in its place.
- Three rounds normally, two in the demo cut. With no offers found there is
  nothing to argue and the Auditor withdraws.

### The demo cut

The opening plays in about two and a half minutes by default (`?full=1`
plays it at full length; `?demo=1` or `?intro=1` starts it over): the same
stages with fewer lines, the chase opening on the avenue and cutting ahead
to the beacon after a stretch (about 30 seconds plus treasures), and a
two-round tribunal as the ending. Measured with a scripted player on 6 Dec
2026: request at 0:00, ambush 0:37, chase 0:43 to 1:12, tribunal 1:21, each
statement about ten seconds when spoken.

### NOVA's voice

With `ELEVEN_API_KEY` in `.env.local`, NOVA speaks her lines, on the shopping
page and in the game, through ElevenLabs (`app/api/relic/voice`). Without the
key she is subtitles only, and nothing else changes.

- The default voice is "Lily": British, measured, a little dry. Set
  `ELEVEN_VOICE_ID` to change it; from the standard voices, "Alice"
  (`Xb7hH8MSUJpSbSDYk0k2`, British, clear), "Sarah" (`EXAVITQu4vr4xnSDxMaL`,
  American, reassuring) and "Jessica" (`cgSgspJ2msm6clMCkdW9`, American,
  playful) are the nearest alternatives. `ELEVEN_MODEL` sets the model.
- Every line is kept on disk (`node_modules/.cache/nova-voice`) after it is
  first spoken, so each line is paid for once. The opening's script is about
  900 characters; the free allowance is 10,000 a month.
- Lines are fetched one at a time. Asking for many at once made the service
  refuse them all as "unusual activity".
- A scripted line stays on screen until she has finished saying it.
- The text of NOVA's lines is sent to ElevenLabs. Her lines can name
  merchants and what is being shopped for.
- "Voice on/off" is on the shopping page and in the pause panel. Browsers do
  not allow sound before the first click or key press, so her greeting may be
  silent on a fresh page.

### The game

You arrive in the Midnight Festival plaza, with NOVA, a small floating robot,
at your shoulder. The gold portal starts the expedition: **The Sonic
Phantom** if you asked for nothing, or one themed to your request. The door
beside it leads to the Guild hall, where the expedition board, the Relic
Vault and the Guildmaster are.

| Key | Does |
|---|---|
| Click the floor | Walk there; hold the button to keep walking toward the pointer |
| Click a portal, door, person or object | Walk to it and use it |
| Click an enemy | Walk to it and strike with the Energy Blade; hold to keep striking |
| `W` `A` `S` `D` or arrows, `J` | Move and strike from the keyboard instead |
| `Space` | Phase Dash: a short burst that passes through hazards and blows |
| `Q` | Relic Vision: shows hidden things and marks what can be used |
| `F` | NOVA's ability: she flies to a switch you cannot reach |
| `M` `V` `O` | Expedition board, Relic Vault, Offers |
| `Esc` | Pause, or close a panel |

The expedition, after the plaza and Guild, is three rooms:

1. **The plaza and the Guild.** The plaza has the gold portal; the Guild hall
   has the expedition board, the Vault door and the Guildmaster.
2. **The Forgotten Laboratory.** A patrol drone, a wall of steam to dash
   through, the first energy node, and a data shard that only Relic Vision
   shows.
3. **The Power Room.** The second node is out of reach; NOVA activates it.
   With both nodes live the power returns and the sealed door opens.
4. **The Relic Chamber.** The Sentinel Guardian. A red circle shows where it
   will strike; dash clear, then hit it while it recovers. Its defeat wakes
   the pedestal, and taking the relic opens the treasure reveal.

Being defeated restarts the room at full health and keeps everything saved.

### Treasure in the escape: NOVA learns how you shop

Whatever the player wrecks in the escape throws treasure. It flies to the
hovercraft, the chase holds still, and **three cards come up on screen**
(`TrovePanel` in `components/relic/panels.tsx`). Pick one with a click or
`1` `2` `3`: it glows, the other two fade, "Shopping intelligence +1" shows,
and the chase goes on. A meter under the route bar counts the five. "Leave it
for now" or `Esc` puts the cards away, and the next wreck brings the same
three back. Once the five rounds are done, wrecks throw loose gold (credits)
instead.

There are five comparisons, always of these kinds: what draws you (a
category), whose door you would walk through (a merchant), what kind of thing
you reach for (a quality), how you like a saving to arrive (a percentage,
money off, free shipping), and what matters most in a coupon (known to work,
no minimum spend, the biggest saving).

- **Claude writes each comparison from the ones before it**
  (`lib/server/relic/attunement.ts`, `app/api/relic/attune`): which three to
  show, what to call them, and what NOVA says about the last choice. It is
  given the choices so far, what was passed over, the shopping request if
  there is one, and the list of merchants. It is told nothing about offers.
- **What a choice means is fixed in code.** Every option carries one of the
  values that round allows; merchants come from the commerce layer's list and
  keep their own names; text with a digit, a percent or a currency sign is
  thrown out. A round that breaks a rule, or does not arrive in nine seconds,
  is replaced by a scripted one, which is also what plays with no
  `ANTHROPIC_API_KEY`.
- **What is learned is used in code** (`lib/relic/taste.ts`): the Game Master
  is told the player's tastes when it picks merchants for a request; a
  merchant whose treasure was taken comes first among equals; and of a merchant's
  offers, the one that suits how the player likes to save is shown first,
  marked "Suits you" with reasons read from the offer's own fields. Nothing
  about an offer is changed, hidden or invented.
- Each choice is kept as it is made, in localStorage only, so a crash loses
  nothing and another escape refines the first. In the plaza afterwards a
  panel shows what NOVA learned; **Offers** shows it too and has a button to
  forget it. The choices and the shopping request are sent to Anthropic to
  write the next three.

### Where the game ends and the shopping begins

The fiction is entertainment. Commerce facts come only from the commerce
layer in `lib/server/relic/commerce`, never from a model or a picture.

- A request that is about shopping makes NOVA look into up to four merchants
  while you play. The lookups start when the expedition is accepted, so they
  are finished long before the relic.
- The treasure reveal keeps two things apart: **Guild rewards** (the relic,
  XP, Neon Credits: all fictional, no cash value) and **Real-world
  intelligence** (merchant offers, shown exactly as the source stated them).
- An expedition with no shopping in it, or one where no offer was found,
  completes just the same. NOVA says so and nothing is invented.
- **Offers** (`O`) lists the same offers with no game at all.
- A relic's rarity describes the game's artifact only, never an offer.

**Demo mode is the default.** Merchants are fictional and codes start with
`SAMPLE-`; the HUD shows "Simulated offers" and every offer says it is
simulated. **Live mode** needs `NEON_COMMERCE_SOURCE=simplycodes` and
`AXIOMS_API_KEY` in `.env.local`. One Axioms key serves two MCP servers
(`lib/server/relic/axioms.ts`), and a person creates it at
<https://console.axioms.ai/account/keys>:

- **SimplyCodes Verified Deals**, `https://mcp.axioms.ai/mcp/deals`
  (`commerce/simplycodes-provider.ts`). Each merchant is first scanned with
  `get_merchant_verification`, which does not count toward the daily promo
  cap, and `get_merchant_codes` is only asked when the scan does not say
  nothing is working. Event keys are reveal-only: an offer links to its
  SimplyCodes page (`reveal_url`) and carries no code. Every answer is shown
  with SimplyCodes named as the verifier, its own citable sentence, the date
  of the last checkout test and how many tested codes work. Refusals
  (`merchant_not_found`, `rate_capped`, `rate_limited`, access pending) are
  shown as what they are, never replaced with simulated data.
- **The Axioms truth graph**, `https://mcp.axioms.ai/mcp`
  (`lib/server/relic/truth.ts`, `app/api/relic/truth`). `axioms_consult` is
  asked what actually matters when choosing what the player is shopping for.
  The graph covers mainline product categories, so it is asked about the
  product the planner read out of the request (never the whole request,
  which may name people); if that is not covered, about one well-known kind
  of thing in the leading merchant's category; and with no request, about
  the category whose treasure they took. The rules it returns are used in
  three places. Each treasure picked in the escape turns up one rule as the
  shopping intelligence gained; Claude is given the rules when it writes the
  "what do you reach for" cards, so the three options are real trade-offs;
  and the shopping page, **Offers** and the plaza panel list them under
  "What actually matters", marked verified or probable, with the date. They
  are category rules, never prices or offers, and a category Axioms does not
  cover is shown as not covered. It is used whenever the key is set,
  whichever commerce source is chosen.

- **Checkout**, `axioms_resolve_checkout` on the SimplyCodes server
  (`lib/server/relic/checkout.ts`, `app/api/relic/checkout`). With the live
  source every offer card has **Get me to checkout**: the merchant's exact
  storefront domain is sent, and the `checkout_link` that comes back is
  passed on unchanged, labelled as a code's reveal page or the store page,
  with SimplyCodes' capsule. The tool's `price` is always null, and the card
  says so: totals and savings are confirmed only at the merchant's checkout.
  It is called only when the button is pressed and kept for ten minutes,
  since it carries a codes lookup. Run live on 6 Dec 2026 for bose.com.

- **Narrowing, turn by turn.** `axioms_consult` is asked again after each
  treasure the player chooses in the chase, with the same product and their
  choices so far as the question (what kind of thing they reach for, whose
  things they like; never how they like to save, which is about coupons).
  The rules shown are replaced by the narrowed ones, with the choices that
  narrowed them and any word the graph had no rule for. A follow-up that
  fails leaves the rules already shown in place.
- **Checking a claim**, `axioms_check` (`lib/server/relic/claims.ts`,
  `app/api/relic/check`, `components/relic/claim-check.tsx`). The shopping
  page has **Is that claim real?**: something an ad, label or review said
  is graded against the truth graph. Grading is a job that is polled (about
  20 seconds); while it is pending no verdict is shown. The state, the plain
  truth, the condition and what it rests on are the graph's own words.
- **The process, on the page.** "How NOVA works this out" lists the six
  steps with the tool behind each and what it has done so far: Claude reads
  the request and states no facts; everything about a product, a store or a
  code is from the tool named beside it.

All five tools in use (`axioms_consult`, `axioms_check`,
`get_merchant_verification`, `get_merchant_codes`, `axioms_resolve_checkout`)
were run live through the app on 6 Dec 2026. `node --env-file=.env.local scripts/check-axioms.mjs` calls
both servers and prints the raw answers, to compare with `toOffer()`,
`toVerification()` and `toPack()`. Because that service
answers about one named merchant at a time and has no products or prices:

- live expeditions draw on a list of well-known merchants in `merchants.ts`;
- no dollar saving is ever shown, only what an offer states;
- on the free tier a link to reveal the code is shown, passed on unchanged;
- a failure is shown as a failure, and live mode never falls back to
  simulated data.

### How it is built

- **Phaser 3 runs the world** (`game/relic`): movement, collision, enemies,
  abilities, hazards, lighting, particles and the camera. It is created once,
  in the browser, and React never re-creates it.
- **React draws the interface** over the canvas (`components/relic`): HUD,
  NOVA's dialogue box, the board, the reveal, the Vault.
- **They talk through** a zustand store and a typed event bus (`lib/relic`).
  Movement never passes through React.
- **Rooms are data** (`game/relic/rooms.ts`): one painting each, plus the
  outline of the floor, what stands on it and what can be used. Everything
  is drawn feet-first and sorted by depth, so the hunter passes behind
  pillars. `?debug=rooms` draws that data over the painting and prints the
  point under each click.
- **The Game Master** (`lib/server/relic/game-master.ts`, Claude, with a
  keyword fallback) writes each expedition's title, story and NOVA's briefing
  and picks merchants. Every expedition is played on the one template the
  game has, so it cannot ask for a room or enemy that does not exist, and it
  is told nothing about offers.
- **Progress, rewards and NOVA's lines about offers** are worked out in code
  (`lib/relic/store.ts`, `lines.ts`).
- **The opening** is a state machine (`lib/reality/narrative.ts`) run by the
  shell (`components/relic/relic-hunters.tsx`). The orb, the Rift Fragment
  and the crossing are drawn on canvases (`components/reality`), with no
  video and no 3D library.
- **Sound** is synthesised in the browser; there are no audio files.
- Relics, saved offers, XP, credits and settings are kept in localStorage.

### The art

`scripts/generate-relic-assets.mjs` makes the five room paintings
(`public/relic/rooms`) and the sprites (`public/relic/sprites`): the hunter
in four poses, NOVA in six, the drone, the Sentinel, the Guildmaster, props
and relics. Poses of one character are drawn from a reference picture of it,
and each sprite is cut out of its background with the subject mask built
into macOS 14 and later (`scripts/cutout.swift`).

```bash
node --env-file=.env.local scripts/generate-relic-assets.mjs            # everything missing
node --env-file=.env.local scripts/generate-relic-assets.mjs lab-a --force
```

The hunter walks with real frames. `scripts/generate-walk-cycles.mjs` puts
each still pose on a plain background, has Veo animate it walking on the spot
(the same picture as first and last frame, so it loops), and
`scripts/walk-sheet.swift` cuts the character out of 48 frames and packs
them into `hunter-walk-down`, `-up` and `-side` (left is the side sheet
mirrored). The clips are kept in `images/relic/walk`, so a sheet can be cut
again without paying for the video. Everything else is a single pose moved in
code (hover, bob, dash afterimages, the blade's arc). A sprite that is
missing is drawn as a labelled box, and the game still runs. Room data was
placed by eye on the current paintings and must be placed again if one is
regenerated.

### Not built yet

The five other worlds (shown as dormant on the board), a second relic to
find, an expedition for each person on the gift list, the Guild decorating as
the list is worked through, voice, controller and touch controls, spending
Neon Credits, product prices, and any use of live Orbis video in the game.

## Midnight Holiday Boulevard

Type who you are shopping for, or pick an example. The concierge reads the
intent against the catalogue, the boulevard opens, and the storefronts that
suit the shopper and have offers light up. Step into a storefront, open a
product to see its merchant, price, offer and estimated saving, and add it to
the bag. After the first item, the concierge suggests a related discovery in
another storefront. The prompt bar at the bottom takes directions in plain
words: "take me to the beauty atelier", "show me the camera", "make the snow
heavier", "something under $100". `Esc` closes a card and steps back to the
street, and `/` jumps to the prompt bar.

### Sample data, for now

Phase 1 does not call the SimplyCodes MCP. Every merchant, product, price and
offer comes from `lib/server/commerce/sample-catalog.json` and is fictional.
The HUD shows a **Sample data** chip, and every promo code starts with
`SAMPLE-`, so nothing can pass for a real offer.

All commerce data reaches the app through one server-side interface,
`CommerceProvider` in `lib/server/commerce/provider.ts`. To connect real data,
write a provider that calls the SimplyCodes MCP at `mcp.axioms.ai` for offers
and verification and a product source for products, prices and images, then
select it in `lib/server/commerce/index.ts` with `COMMERCE_SOURCE`. The UI
does not change. Keep the MCP credentials in server-side environment
variables. Promo codes leave the server only through
`POST /api/commerce/reveal`, when the shopper asks for one.

The concierge (`POST /api/concierge`) may only choose among products the
provider returned. Its answer is checked in `lib/server/concierge.ts`: unknown
product ids are dropped and picks over the budget are removed. It uses Claude
(`claude-opus-5-5`) when `ANTHROPIC_API_KEY` is set, Gemini
(`gemini-3.5-flash`) otherwise, and a keyword matcher if neither answers.

### The world: a still with a live layer

Each of the six scenes starts from one image in `images/`. The still shows at
once, with falling snow drawn over it. The live Orbis video is started from
the same image and fades in on top.

Orbis does not hold the start framing for long: in testing the camera walked
off down the street within about five seconds, in every scene, and the
hotspots stopped lining up with their storefronts. So the live layer is shown
only while its frames match the still (`components/boulevard/world-stage.tsx`
compares them every 0.8 seconds). When they stop matching, the layer fades
back to the still and the run restarts from the image once; after that the
run is paused and the HUD shows **Live world settled**. Click that chip to
play it again. The effect is that each scene comes alive for a few seconds
when you arrive and then settles.

- Add `?still=1` to the URL to run without Orbis. Nothing else changes.
- Add `?debug=hotspots` to see hotspot coordinates and click to read a
  position. Scenes and hotspots are defined in `lib/boulevard/world.ts`.
- When every Orbis server is busy, the app tries the other Orbis model, waits
  eight seconds, tries both again, and otherwise stays on the still.

### The companion fox

A small white fox lives in the scene and guides the shopper
(`components/boulevard/companion.tsx`):

- On the boulevard it flies to the lit storefronts in turn, best first, and
  points at each. Inside a storefront it points at the concierge's top pick.
  Clicking the fox goes where it is pointing.
- It says the concierge's line in a bubble, in place of a caption.
- It gets excited when a promo code is revealed and celebrates, with a burst
  of gold sparks, when the bag gains savings.
- The concierge returns a `mood` with each turn (`happy`, `excited`,
  `curious`, `celebrate` or none), which the fox acts out. Where it goes is
  decided by the app, so it moves at once without waiting on a model.

The six poses are transparent PNGs in `public/companion`. They are drawn by
the image model from `images/companion-fox.png`, so they stay the same
character, then cut out of their backgrounds with the subject mask built
into macOS 14 and later (`scripts/cutout.swift`):

```bash
node --env-file=.env.local scripts/generate-companion-poses.mjs            # all six
node --env-file=.env.local scripts/generate-companion-poses.mjs point --force
```

### Stepping into a storefront

Clicking a storefront plays a short clip of the camera gliding from the
boulevard to that storefront, then shows the storefront. The clips are made
ahead of time and saved in `public/glides`, listed in `manifest.json`, so a
click plays at once and nothing depends on a model being free mid-demo.

**Walk-in clips (Veo).** These are what the Boulevard uses when they exist.
Veo is given the boulevard image as the first frame and the storefront image
as the last, so each clip starts on the street the shopper is looking at and
ends exactly on the storefront still. Generate them with:

```bash
node --env-file=.env.local scripts/generate-walkin-clips.mjs            # all five
node --env-file=.env.local scripts/generate-walkin-clips.mjs travel --force
```

It needs `VERTEX_PROJECT` and `gcloud auth application-default login`, takes
about two minutes a clip, and skips clips that already exist. The default is
`veo-3.1-fast-generate-001`, eight seconds at 1080p; `VEO_MODEL`,
`VEO_SECONDS` and `VEO_RESOLUTION` change that. On macOS each clip is
re-encoded from about 50 MB to under 10 MB. The Boulevard plays them at 1.4
times speed. These clips are Veo output, not Orbis.

The street windows and the storefront images do not show the same
architecture, so Veo gets from one to the other by melting the window into
the storefront partway through, and sometimes walks past the window first.
Each manifest entry can therefore carry an `end` (the second at which the
camera has reached the right window) and a `focus` (where that window is in
the frame then, as `x` and `y` in percent). The clip stops there and the
Boulevard pushes in on the window and dissolves to the storefront. An entry
with no `end` plays through to its last frame. The current values were chosen
by eye for the current clips; a regenerated clip needs its own. The Curated
Gift Room has no entry because its clip never heads for the right window, so
the Boulevard zooms into that window on the image instead.

**Orbis recordings.** <http://localhost:3000/capture> (development only)
records a few seconds of live Orbis from the boulevard image for each
storefront. In testing Orbis moved slowly, drifted the same way whatever
window it was told to head for, and never reached one, so the Boulevard
pushes in on the doorway itself while such a clip plays. `manifest.orbis.json`
lists the Orbis recordings; copy it over `manifest.json` to use them instead.
`?only=travel,gifts` records some of them, `?model=stable` uses Orbis Stable,
and `?steer=1` also sends a short steering prompt as each recording starts.

A storefront with no clip gets a push into its doorway on the still image.

### Product photos

The sample product photos in `public/products/` were generated once with:

```bash
node --env-file=.env.local scripts/generate-product-images.mjs
```

It skips photos that already exist, so it is safe to run again to fill in any
that failed. It uses Vertex AI when `VERTEX_PROJECT` is set, otherwise
`GEMINI_API_KEY`, which needs a paid tier for the image model. A product
without a photo shows its initial instead.

## Requirements

- Node.js 20.9 or newer
- A Reactor API key with access to Visko Orbis Stable, and to Visko Orbis
  Dynamic for the Sky run film
- A Google Gemini API key with access to Nano Banana
- Optionally, an Anthropic API key

Everything runs on the Gemini key alone. When `ANTHROPIC_API_KEY` is also set,
Claude takes over the text and vision work: directing the film, checking video
frames, and writing Studio prompts. Nano Banana image editing always uses
Gemini. The director's instructions and the committed cache were written and
tested with Claude.

## Run locally

```bash
cp .env.example .env.local
# Add your API keys to .env.local.
npm install
npm run dev
```

Open <http://localhost:3000> for Relic Hunters,
<http://localhost:3000/boulevard> for the Boulevard,
<http://localhost:3000/director> for the Scene Director, or
<http://localhost:3000/studio> for the manual controls. If port 3000 is taken,
pass another: `npm run dev -- -p 3100`.

`npm run dev` starts Next.js through a small session-cleanup wrapper. While in
development, sessions created by this starter are recorded in the gitignored
`.reactor-dev-sessions.json` file. It contains session IDs and metadata, but no
API keys or JWTs. The wrapper uses the server-only `REACTOR_API_KEY` to delete
recorded sessions before startup and again on `Ctrl+C`/`SIGTERM`, so restarting
the dev server cannot silently leave a previous Orbis session consuming
capacity. If a startup sweep cannot delete a recorded session, the wrapper
refuses to start another dev server and reports the session ID.

Set the keys in `.env.local`:

```dotenv
REACTOR_API_KEY=your_reactor_api_key
GEMINI_API_KEY=your_gemini_api_key
# Optional. Leave it out to use Gemini throughout.
ANTHROPIC_API_KEY=your_anthropic_api_key
```

Keep all keys server-side. The browser receives only the short-lived Reactor
JWT, the director's turns, and the image returned by the Nano Banana route.

## Scene Director

Choose a film, click **Begin scene**, and direct it. Each turn you pick one
action from three categories (Investigate, Manipulate, Intervene) or type a
custom direction. The keys `1`–`3` choose, `Esc` goes back, `R` brings the
camera back to the lead, and `/` jumps to the custom direction box.

### The two scenes

The **Scene** buttons above the video switch between two films. They are two
parts of one story with the same cast: Kade, a replicant hunter; Iris, the
fugitive he was sent to retire, who used to be his partner; and Captain Voss,
his commander. Each film is one Orbis session, which is capped at 5 minutes.
Both are defined in `lib/scenarios.ts`.

| | Night market | Sky run |
|---|---|---|
| Story | Kade hunts Iris through a rain-soaked market on foot, finds her, and has to choose between his orders and his old partner. | Kade and Iris are in his craft with the proof against Voss, running for the off-world transport at the harbor. |
| You control | The district's cameras, drones, lights, and weather | Air control, the tower guns, and the weather grid |
| Voss is | A voice in Kade's earpiece | A voice on the radio, with interceptors |
| Camera | Behind Kade at street level, moving in to a two-shot when he and Iris meet | Alongside the craft, which stays large in the frame |
| Start image | `market.png` | `craft.png` |
| Orbis model | Stable, which moves in for close shots of two people | Dynamic, which holds the start image's composition |

Sky run is the sequel. Play at least one turn of Night market and then switch
to Sky run, and the story carries over: the choices you made, the events that
happened, and how far each character trusts you. The story is held in the
browser, so reloading the page in between loses it. Start Sky run on its own
and it opens from its default state, in which Kade and Iris have already
escaped together. Night market always starts fresh.

Switching scenes ends the one that is running.

### How a turn works

1. The browser sends the story state and the chosen action to
   `POST /api/director`. The state is plain JSON held in the browser; there is
   no database.
2. The director model returns one turn as structured JSON: what happens, the
   dialogue, updated characters and threat level, the next six choices, and
   two Orbis prompts. The model is Gemini (`gemini-3.5-flash`) by default, or
   Claude (`claude-opus-5-5`) when `ANTHROPIC_API_KEY` is set.
3. The change prompt is sent to Orbis straight away with `set_prompt`. It
   describes only the next visible change.
4. The hand-back prompt follows once the change has been seen on screen. It
   names everything that should stay in the shot, because Orbis shows only what
   its latest prompt describes.
5. `POST /api/scene-check` sends a frame of the live video to the same
   provider to decide when that has happened: whether the change is visible, whether a second
   character has arrived, and whether the lead is still in frame. Dialogue
   between two characters is held until both are on screen.

Each film's rules for writing Orbis prompts live in its `orbisBrief` in
`lib/scenarios.ts`. Most of them record what did and did not work in live
tests, so read them before changing a prompt. `lib/story.ts` then applies
safeguards to every turn, for example keeping both people in the shot during a
conversation. An opening choice can also carry fixed, tested prompts in the
scenario's `openingPrompts`, which replace the director's.

A director turn takes about 13 seconds with Claude. Sessions are capped at 5 minutes, and
`lib/orbis-limits.ts` keeps session starts and steering prompts inside
Reactor's rate limits.

### Director cache

Every turn is saved as a Markdown file in `director-cache/<film>/`, so a branch
that has been played before answers instantly with no model call. The file name
carries a hash of the film, the director's instructions, the story state, and
the action. Changing a brief or the opening story therefore makes the earlier
files for that film unreachable; delete them and warm the cache again.

To fill the cache ahead of time, run the dev server and play every choice from
the start of each film:

```bash
curl -X POST localhost:3000/api/director/prewarm \
  -H 'Content-Type: application/json' -d '{"depth": 2}'
```

Depth 1 is 6 turns per film, depth 2 is 42, and depth 3 is 258. Turns that are
already cached cost nothing, so it is safe to run again. Add
`"scenario": "market"` or `"scenario": "craft"` to warm one film. The route
only works in development. The committed cache covers depth 2 for both films.

Custom directions are cached too, but only for the exact words typed.

### Testing prompts against Orbis

Open <http://localhost:3000/director?raw=1> to send the custom direction box straight
to Orbis as typed, with no director. This is the quickest way to find wording
Orbis will actually render.

## Studio

`/studio` keeps the starter's manual controls: choose a start image, write the
prompt, pick a resolution, and steer the running video. It adds:

- **Write prompt**: `POST /api/write-prompt` writes an Orbis prompt from a
  short idea and the start image. Gemini (`gemini-3.5-flash`) writes it by
  default; Claude writes it instead when `ANTHROPIC_API_KEY` is set.
- **Direction HUD**: preset camera, weather, movement, and event directions
  from `lib/director-actions.ts`, each sent as a single steering prompt.

`components/hand-flight-control.tsx` steers with a hand in front of the webcam,
using MediaPipe hand tracking in the browser. It is not mounted at the moment;
the HUD buttons direct the scene instead.

## Nano Banana kickoff example

In the Studio, connect to Orbis, expand **Livestreaming example**, and click
**Edit and start stream**. The bundled `dog.png` is displayed as the source
image. The server sends it with the displayed image-editing prompt to
`gemini-2.5-flash-image`. Gemini then analyzes the edited image with the user
prompt and returns a plain-text, image-grounded prompt. The
edited output is previewed, uploaded as the Orbis start image, and used with
that grounded prompt to begin the stream.

The two starting prompts are exported from `lib/nano-banana.ts`.
`NANO_BANANA_PROMPT` controls the image edit, while `ORBIS_KICKOFF_PROMPT`
describes the requested motion. The final Gemini-grounded prompt is displayed
before it is sent to Orbis.

## API flow

1. `POST /api/token` requests a scoped session JWT from
   `https://api.reactor.inc/tokens`.
2. `ReactorProvider` connects to `reactor/visko-orbis-stable` (or
   `reactor/visko-orbis-dynamic` for the Sky run film) with the recv-only
   `main_video` and `main_audio` tracks.
3. The model sends a `state` snapshot. Its `state.available_resolutions` list
   replaces the starter's initial documented resolution choices.
4. If supplied, the reference image is uploaded and passed to `set_image`
   before `start`.
5. If selected, `set_resolution` stages a delivery tier for the next `start`.
   Omitting it keeps the model's current setting; the documented default is
   `2k`.
6. `set_prompt` supplies the required prompt, then `start` begins generation.
7. Sending another `set_prompt` while running steers the video at the next
   chunk boundary.

## Documented model behavior

- A prompt is required before `start`; the reference image is optional.
- A 16:9 reference image works best. Other aspect ratios are resized without
  cropping and may appear distorted.
- The starter initially shows the currently documented `1080p`, `2k`, and `4k`
  tiers. After connection, treat `state.available_resolutions` as authoritative
  and send the selected value exactly as given.
- `set_resolution` applies from the next `start`, not during the active run.
- Orbis emits chunks about every 1.8 seconds. The first chunk emits no frames
  while the upscaler primes; this is expected.
- Commands are asynchronous. Use model events such as `state`,
  `prompt_accepted`, `resolution_accepted`, `generation_started`,
  `chunk_complete`, and `command_error` as the source of truth.
- `pause` takes effect after the current chunk. `resume` continues the same
  generation, and `reset` clears the current prompt and image.

## Project files

Midnight Holiday Boulevard:

- `app/page.tsx` and `app/boulevard.css` are the page and its styles.
- `components/boulevard/boulevard.tsx` runs the experience: the intent, scene
  changes, the live Orbis layer and the bag.
- `components/boulevard/world-stage.tsx` and `snow.tsx` draw the world.
- `components/boulevard/hotspots.tsx`, `hud.tsx`, `panels.tsx` and
  `intent-gate.tsx` are the storefront and product markers, the HUD, the
  product card and bag, and the opening screen.
- `lib/boulevard/world.ts` defines the scenes, their Orbis prompts and
  hotspots. `savings.ts` holds the savings maths and storefront emphasis,
  `store.ts` the browser state, and `types.ts` the shared types.
- `lib/server/commerce/` is the commerce provider seam and the sample
  catalogue. `app/api/commerce/search` and `app/api/commerce/reveal` serve it.
- `app/api/concierge/route.ts` and `lib/server/concierge.ts` are the concierge.
- `lib/server/google-image-client.ts` chooses Vertex AI or the Gemini key for
  image generation.
- `scripts/generate-product-images.mjs` generates the sample product photos.
- `scripts/generate-walkin-clips.mjs` generates the Veo walk-in clips into
  `public/glides`.
- `app/capture/page.tsx`, `components/boulevard/glide-capture.tsx` and
  `app/api/dev/glide/route.ts` record Orbis clips into the same folder.
- `images/` holds the six start images.

Scene Director:

- `app/director/page.tsx` and `components/scene-director.tsx` are the Scene
  Director page: the video, the action menu, the cast, and the event log.
- `app/api/director/route.ts` asks the director model for one turn and caches
  it.
- `app/api/director/prewarm/route.ts` fills the director cache in development.
- `app/api/scene-check/route.ts` asks whether something is visible in a frame
  of the live video.
- `lib/scenarios.ts` defines the films: start image, cast, story, opening
  choices, and the director's instructions.
- `lib/story.ts` contains the story state types and the prompt safeguards.
- `lib/server/director-cache.ts` reads and writes the cached turns.
- `director-cache/` holds the cached turns.
- `market.png` and `craft.png` are the films' start images.

Shared:

- `app/api/token/route.ts` performs the server-side token exchange.
- `app/api/session-cleanup/route.ts` performs best-effort session deletion when
  the browser page exits.
- `app/api/session-registry/route.ts` records verified development sessions for
  startup and shutdown cleanup.
- `scripts/dev-with-session-cleanup.mjs` wraps `next dev` with the development
  cleanup sweeps.
- `components/orbis-shell.tsx` connects a subtree to Orbis: it mints tokens and
  sets up the Reactor provider.
- `hooks/use-orbis-session.ts` contains the reusable Orbis command sequence and
  session state.
- `lib/orbis.ts` contains the public model configuration and message helpers.
- `lib/orbis-limits.ts` limits how often sessions start and prompts are sent.
- `.env.example` documents the required environment variables.

Studio:

- `app/studio/page.tsx` and `components/orbis-demo.tsx` compose the player,
  controls, and demo.
- `app/api/nano-banana/route.ts` performs the server-side image edit.
- `app/api/orbis-prompt/route.ts` creates the image-grounded video prompt.
- `app/api/write-prompt/route.ts` writes an Orbis prompt with Gemini, or with
  Claude when an Anthropic key is set.
- `components/orbis-player.tsx` renders the streamed video and audio.
- `components/orbis-controls.tsx` renders the session controls.
- `components/prompt-writer.tsx` is the Write prompt control.
- `components/scene-hud.tsx` and `lib/director-actions.ts` are the direction
  HUD and its preset prompts.
- `components/hand-flight-control.tsx` is the webcam hand steering, currently
  not mounted.
- `components/nano-banana-example.tsx` owns the kickoff example and source image.
- `dog.png` is the Nano Banana source image.
- `lib/orbis-prompt.ts` contains the plain-text Gemini grounding instruction.
- `lib/nano-banana.ts` contains the model and kickoff prompt.

For the complete command parameters, message schemas, tracks, and current model
behavior, use the public Reactor documentation:

- [Visko Orbis Stable API](https://www.reactor.inc/models/visko-orbis-stable/api)
- [Visko Orbis Dynamic API](https://www.reactor.inc/models/visko-orbis-dynamic/api)
- [Gemini image generation and editing](https://ai.google.dev/gemini-api/docs/image-generation)
- [Claude API](https://platform.claude.com/docs)
