# Dead Crew

**Play it now: https://dead-crew.netlify.app** (nothing to install, with touch controls for phones)

A browser game in ten short levels. The Landlord owns the whole beach town, and you take it back one place at a
time. Every life you lose comes back as a ghost that helps you.

Made by Aung Naing Oo for the Starfield Labs Ultimate AI Game Hackathon.

There are ten levels, chosen on the title screen. The last one is locked until the other nine are beaten:

- **The Landlord:** the fight.
- **The Key Office:** four puzzle rooms with no shooting. A door stays open only while someone stands on its
  button, so you leave ghosts behind to hold them and walk on. You have two; leaving a third calls the first back.
- **Night Shift:** three floors of guards with torches. Leave a ghost where a guard will see it, slip past while
  they stare, take the deed and get out. You can be caught twice; the third time the floor starts over.
- **The Getaway:** a jet-ski chase in three parts. Dodge rocks, jump over buoys or onto boats, and sink the Landlord's
  speedboat before it reaches the harbour. A ski you lose rides on as a ghost in the lane where it sank, and you carry on.
- **Moving Day:** carry boxes across a busy road. Carts stop for a ghost, so leave one in the road to make a gap.
- **The Rooftops:** run and jump to the water tower. Leave a ghost in mid-air and it throws you up again.
- **The Laundromat:** throw clothes onto the belts. Three of a colour touching get washed, and a ghost is a sheet that matches everything.
- **High Tide:** the boards sink after you step on them, and waves roll over the pier. Boards near a ghost stay up.
- **Block Party:** be on the glowing tile when the ring closes. Your ghost keeps dancing the part you just danced, until the whole song plays.
- **The Showdown:** three rounds, one against one, on the Landlord's own doorstep, with a mop and a broom instead of guns. A sign over his hat shows what is coming: step back to block a punch, jump a coin, run from a leap. Then hit him while his lid is open, or hold the button to send a ghost crashing into him. A level finished by skipping doesn't count towards opening it.

The crew and the boss react to how you really played. Between lives an AI writes
their lines and picks the boss's next plan, which you are told about before you start.

## Run it

```bash
npm install
npm run dev
```

Then open http://localhost:5191. The game is complete without any AI: written lines and
simple rules take over whenever the AI is off, slow or wrong. The online version has the live AI, with a daily limit.

On your own computer the live AI is an open model with no account, key or cost. Install
[Ollama](https://ollama.com), then get the model once (16 GB, and it needs about 18 GB of free memory):

```bash
ollama pull gemma4:26b
```

Live lines are spoken too, on a Mac with an Apple chip and [uv](https://docs.astral.sh/uv) installed. That voice model
downloads itself once (about 4.5 GB) and needs about 5 GB more memory. Without it, live lines appear as text only.

To use another model, or a host that runs open models, put these in `.env.local`, which git ignores. Any
server that speaks the OpenAI chat format works. The key stays on the server and never reaches the browser.

| Setting | Without it |
|---|---|
| `AI_URL` | `http://localhost:11434/v1` (Ollama) |
| `AI_MODEL` | `gemma4:26b` |
| `AI_KEY` | none |

| | Keyboard and mouse | Touch |
|---|---|---|
| Move | WASD or arrow keys | Drag anywhere |
| Dash (nothing can hurt you) | Space or Shift | Dash button, or tap with a second finger |
| Shoot | Automatic, or hold the mouse to aim | Automatic |
| Pick a character | Click, or 1 / 2 | Tap |
| Leave a ghost (Key Office, Night Shift, Moving Day, High Tide) | Hold Space or Shift | Hold the ghost button |
| Jump (Getaway, and Rooftops: press again in the air for a ghost) | Space or Shift | Jump button, or tap with a second finger |
| Throw (Laundromat: hold to throw a ghost) | Space or Shift | Throw button |
| Start the room, floor or part over | R, or the button | The button |
| Pause | Esc or P | |

## Check it

```bash
npm test             # rules, balance, AI server and model file
npx playwright install chromium   # once, before the browser tests
npm run test:e2e     # plays the game in a real browser
npm run voices       # records lines that have no recording yet. Needs a Mac with an Apple chip, uv and ffmpeg
npm run build        # type check and production build
npm run balance      # win rates for bots of different skill
npm run balance:levels   # the same for the six newest levels, or add one: -- duel
npm run film -- shots --lives juno,mika --from 17 --for 2 --every 1   # with npm run dev running
```

The film tool skips the how-to-play cards. For the Key Office, use `npm run film -- shots --office 2 --ghosts 1 --from 1 --for 2`. For Night Shift, use `--night 2 --from 5 --for 2`.
For the Getaway, use `--chase 2 --sink 1 --from 5 --for 2`, and add `--ending` to jump to how a part ends.
For the five newest, use `--town street --room 2 --from 5 --for 2` (or `roofs`, `laundry`, `tide`, `party`).
The film tool has a bot play, then saves the frames you ask for into a folder (here `shots`). Use it to look for
flicker frame by frame, and to take pictures for the submission.

## How AI is used

**In the game.** The AI reacts to how you really played in every level, and changes what happens next:

| Level | What the AI decides | What the game decides |
|---|---|---|
| The Landlord | The boss's plan for your next life, and the lines | What each plan does |
| The Getaway | His next trick: barrels, swans, ropes or a double ram | Which tricks are on offer. After losing, only the milder ones |
| Night Shift | The guards' orders: faster, harder to fool, or tired | If you keep getting caught, only "tired" is on offer |
| Moving Day, The Rooftops, The Laundromat, High Tide, Block Party | His next trick, such as faster carts, giant fans, odd socks, rotten boards or a blackout | Two harder tricks for a clean run, and only an easier one if you are struggling |
| The Showdown | How he fights the next round: more punches, coins or leaps, or out of breath | A harder style if you are doing well, and only the easier one if you are struggling |
| The Key Office | How to word a hint, and the Landlord's remarks | The hint itself. A solver works out the true next step |

In the fight, when a life ends, the game sends a short report: numbers and fixed words only, such as
what knocked you out, how far you stayed from the boss and whether you ever dashed. The server turns it into
plain sentences (`server/facts.ts`), because open models invent things when they are handed bare numbers. Gemma 4 26B
sends back the crew's banter, lines for later moments, and one boss plan.

- **It can't break the game.** It picks from a fixed list of plans. Bots play every plan to check it can be beaten.
- **It can't be unfair.** `src/ai/plans.ts` chooses what is on offer, so somebody who is struggling never gets something harder.
- **It can't make you wait.** You can start the next life at any time. The other levels ask a little early, while you finish a room. If the answer is late, the written lines and a simple rule step in.
- **It can't be talked into things.** Players never send it text, and the server rejects any report that doesn't fit.
- **It can't be rude.** Answers with insults or anything grim are thrown away on the server.
- **It can't run up a bill.** Online, all players together get 250 answers and 1,800 spoken lines a day, and each visitor a few a minute. After that, the written lines take over. On your own computer it allows 40 requests a minute and 2,000 a day.
- **It can't talk nonsense.** Answers with scraps of code in them are thrown away too.

**The voices.** An open voice model, Qwen3-TTS, acts every line. Each character has five or six short performances in
`art/voices/takes`, one for each mood, such as cheering, warning, dry or sulking. We designed them from written
descriptions, so no real person was copied. A new line copies the performance for its mood, so the
acting changes while the character stays the same. `art/voices/directions.json` says how each written line is acted.
The recorder makes four takes of each and keeps the one with the right words, the closest voice and the liveliest pitch.

All 309 written lines are recorded beforehand in `public/voices`, so they work with no server at all. Live lines
are spoken by the server moments after the AI writes them. It only speaks lines it has just written, so nobody can
make the characters say something of their own. Online, the same voice model runs at DeepInfra, with the same
performances (`art/voices/online.json` holds their names there). A test fails if a written line has no recording or no direction.

**What we used**

| Tool | What it did | Licence | When |
|---|---|---|---|
| Gemma 4 26B, run by Ollama, and online through Netlify's AI Gateway | Live lines and the boss's plans | Apache 2.0 | December 2026 |
| Qwen3-TTS 1.7B, run by mlx-audio, and online by DeepInfra | All voices. VoiceDesign made the performances, Base speaks the lines | Apache 2.0 | December 2026 |
| Whisper large v3 turbo | Checks that each recording says the right words. Not part of the game | MIT | December 2026 |
| Claude Code | Code, model scripts and tests | Paid plan | December 2026 |

**In making it.** Code, models and tests were made with Claude Code. The models are Python scripts that Blender runs.

## How it fits together

| Folder | Job |
|---|---|
| `src/sim` | The rules. No drawing, sound or browser code, and the same inputs always give the same result |
| `src/game` | Lives, ghosts carried between lives, and saved progress |
| `src/ai` | What the AI is told, what it may answer, and the written lines used without it |
| `server` | Talks to the AI model and speaks its lines |
| `netlify/functions` | The same server for the online version, with its limits |
| `public/voices` | The recorded lines, made by `npm run voices` |
| `art` | Python scripts that build the models in Blender, and the voices' performances and directions |
| `src/view` | Draws the world with three.js. It never changes the game |
| `src/input`, `src/sound`, `src/ui` | Controls, sounds and music made in code, voices, and menus. `src/ui/guides.ts` holds the animated how-to-play cards shown before the first stage of each level, and `src/sound/backing.ts` the tune under the Landlord's voice |
| `tools` | The film tool, which saves exact frames of a real game |

Inside `src/view`, `stage.ts` runs the show. `actors.ts` poses the cast, `camera.ts` frames them, `effects.ts` draws
hits and smoke, `materials.ts` holds the shading, and `ground.ts`, `deck.ts`, `sky.ts` and `scenery.ts` build the beach.
`office.ts`, `night.ts` and `chase.ts` each draw one of the other levels, and `sea.ts` is the water.
`street.ts`, `roofs.ts`, `laundry.ts`, `tide.ts` and `party.ts` draw the five newest, on a shared base in `town.ts`.

- **New puzzle room:** draw it as text in `src/sim/office/rooms.ts` and add its answer to `tests/unit/office-walk.ts`. The tests check that it can be solved, and that it can't be done with fewer ghosts than you say.
- **New floor for Night Shift:** draw it and its guards' rounds in `src/sim/night/floors.ts`. The tests prove that it can't be crossed without a ghost, and a planner finds a clean way through for both characters.
- **New water for the Getaway:** draw a stretch in `src/sim/chase/course.ts` and add its name to a part. The tests send clumsy and careful riders down every part.
- **New stage for the five newest levels:** add to `streets.ts`, `roofs-map.ts`, `loads.ts`, `piers.ts` or `songs.ts` in that level's folder in `src/sim`. The tests send bots of different skill through every stage with every trick.
- **Testing the Showdown:** open `http://localhost:5191/?unlock` to play it without beating the other nine. It works only in `npm run dev`.
- **The Showdown:** his rounds are in `src/sim/duel/rounds.ts` and every number is in `DUEL` in `src/sim/duel/duel.ts`.
- **Tuning:** the fight's numbers are in `src/sim/config.ts`, the other levels' are in `src/sim/office/office.ts`, `src/sim/night/night.ts` and `src/sim/chase/chase.ts`, and robot arrivals are in `src/sim/waves.ts`.
- **New robot:** add its numbers to `ENEMIES`, its behaviour to `BRAINS` in `robots.ts`, and its look to `art/build_cast.py`.
- **New trick or guards' orders:** add it to `CHASE_PLANS` or `NIGHT_PLANS`, then to `src/ai/plans.ts`, `room-script.ts`, `schema.ts` and the prompt in `server/director.ts`.
- **New boss plan:** add it to `TACTICS` in `config.ts`, `PLANS` in `src/ai/schema.ts` and `director.ts`, and the prompt in `server/director.ts`.
- **Models:** edit `art/build_cast.py`, then run `npm run art`. This needs Blender, and the path in `package.json` is for a Mac.
- **Ghosts:** they repeat the old movement exactly. Automatic shots pick a new target, because robots may be elsewhere this time. Hand-aimed shots repeat the old angle. Ghosts can't be hurt, robots chase them, and they block shots.

## Playtest

Hand it over without explaining anything, then watch:

1. Do they know what to do within 30 seconds?
2. Do they understand that the ghost is their last life?
3. Do they start again without being asked?
4. What do they say out loud when they lose?

## Made with

Code written with Claude Code. Libraries: three.js, Zod, Vite, TypeScript, Vitest, Playwright.
Models are original and built in Blender from our own scripts. Sounds and music are made in code. Voices are made with Qwen3-TTS. No outside art or audio.

## Hosting

`npm run build` makes a static site in `dist`, with the recorded voices. `netlify.toml` holds the settings for Netlify.
The live AI runs in `npm run dev` and `npm run preview`, and online in `netlify/functions`. Netlify pays for the lines
from the site's own credits and needs no key. For voices, put a DeepInfra key in the site's settings as
`DEEPINFRA_API_KEY`, then run `node tools/online-voices.mjs` once with the same key to copy the performances there.
`AI_PER_DAY` and `VOICES_PER_DAY` change the limits. Without any of this, the written lines are used.
