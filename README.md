# Jellyracer

**[Play Jellyracer](https://jellyracer.away.software/)** · [City & surrounds](https://jellyracer.away.software/?view=city) · [Driver’s guide](docs/drivers-guide.md) · [Run locally](#run-locally) · [How it works](docs/engineering.md) · [Credits](#credits)

Race a translucent jelly car through neon streets, up a skyscraper and out into the hills. Clip a lamp post and it springs back. Hit a puddle and the tyres lose grip. Miss the landing on Spire Dive and your car bounces back to the roof for another try.

![The Sakura GT in the Jellyracer garage, with the city reflected in the wet road](docs/garage.jpg)

Choose one of four cars and race [**Mochi, Tora and Sumi**](docs/drivers-guide.md#meet-your-rivals) over **1–10 continuous laps**. All three rivals use nitro and collect power-ups. Mochi saves glue for corners, Tora sprints on straights and Sumi changes lanes for bottles to defend a lead. All three get quicker as you move from Cruise to Sport to Pro. The first driver to complete the full distance wins.

**[Play Tag](https://jellyracer.away.software/?mode=tag)** across the city, through [Mochi Mall](https://jellyracer.away.software/?mode=tag&area=mall) or inside [Candyworks](https://jellyracer.away.software/?mode=tag&area=factory&car=ramune). In the factory, topple a stack of crates across an aisle to block the chaser. Escape over a bubbling vat on a rotating bridge or jump the gap at speed. Collect Glue, Oil, Smoke and Ice Blast to help you chase or escape. The glowing driver is IT. Bump another car to pass it on, then use the three-second head start to get away. Whoever is IT after three minutes loses. Play solo against the three rivals or invite friends.

For **2–4 players**, select **Play against a friend** and choose **Host race**, **Host Tag** or **Free roam**. Share the link or six-digit room code. In Free Roam you can join friends mid-drive, explore separate districts and find each other on the city map. **Recent games** takes you back to the same room. If everyone loses connection, keep your tabs open. The game retries automatically and holds the room for five minutes.

## Credits

- **[Julian Harris](https://github.com/boxabirds)** created Jellyracer and composed the original music, including the seven [Jelly FM tracks](music/in-game) and the garage, starting grid and finish cues.
- **[Scott Sun’s Jelly Baby](https://github.com/scottstts/Jelly-Baby)** inspired the translucent jelly look and the way the cars and characters squash, wobble and bounce.
- The cars, residents and scenery were modelled with **[Sculta](https://github.com/wrong-nebula/sculta)**. The [modelling scripts](models) and [generated models](public/models) are included.
- **[Three.js](https://github.com/mrdoob/three.js)** provides the WebGPU renderer. Jellyracer’s [WGSL shaders](src/render) handle the jelly surfaces, reflections and lighting. The rain and puddle simulation adapts Julian’s [Block Cities weather editor](https://github.com/boxabirds/blockcities/blob/main/weather.html).
- The garage uses the GitHub mark from **[Octicons](https://github.com/primer/octicons)**.

## Pick a circuit

All nine courses share one city. Open [**City & surrounds**](https://jellyracer.away.software/?view=city) or press **G** in the garage to see where they overlap. Choose a numbered route, zoom into **City** or select **Fit course**. The chequered flag marks the grid and broken lines trace tunnels.

[![The nine courses around Sakura City, with Pearl Spire to the north, Nova City to the south, Candyworks to the southeast, Meadow Run to the west and Alpine Escape to the east](docs/city-and-surrounds.jpg)](https://jellyracer.away.software/?view=city)

Try a road trip in **Free roam**. Head northwest to [Mochi Mall](https://jellyracer.away.software/?view=city&map=mall) and drive under the giant shopkeeper. The middle exit takes you back towards Mint Station. Head east to the boulevard and turn north for Pearl Spire. After the tunnel, turn east towards Glacier Bridge for Alpine Escape. Come back down, keep going west to Meadow Run, then head south for the loops in Nova City. From there, head to Sugar Pier and follow the striped gantry to Candyworks. Press **G**, select **City map**, choose a course and press **Drive there** for directions from your current position.

Click a circuit to open it in the garage. Press **Space** to race or **F** to explore. Use a browser with WebGPU and hardware acceleration enabled.

| Circuit | Distance | What to look for |
| --- | ---: | --- |
| [Neon Loop](https://jellyracer.away.software/?map=neon) | 1.82 km | A short city sprint with a sharp first right |
| [Harbour Run](https://jellyracer.away.software/?map=harbour) | 3.02 km | Long straights by the waterfront |
| [Sugar Rush](https://jellyracer.away.software/?map=sugar) | 5.45–5.53 km | Dodge forklifts, jump the syrup vat and choose a conveyor in [Candyworks](docs/drivers-guide.md#sugar-rush-at-candyworks) before climbing 100 m above Nova City |
| [Skyline Rush](https://jellyracer.away.software/?map=skyline) | 4.85 km | Vertical loops, barrel rolls and a tunnel through a hotel |
| [Mall Chase](https://jellyracer.away.software/?map=mall) | 2.52 km | The only race through Mochi Mall, with stacks of shoppers to dodge |
| [Spire Dive](https://jellyracer.away.software/?map=spire) | 4.74 km | A spiral climb and a rooftop jump into a tunnel |
| [Meadow Run](https://jellyracer.away.software/?map=country) | 4.13 km | Two bridges, orchards and grass that slows your car |
| [Railroad Peril](https://jellyracer.away.software/?map=railroad&view=city&rounds=5) | 4.98 or 6.98 km | Drive straight for waterfront power-ups, or turn right at the crossing to save 2 km on the rails |
| [Alpine Escape](https://jellyracer.away.software/?map=alpine) | 13.86 km | A 448 m summit, snow patches and ten hairpins |

[![The Sakura GT descending towards Meadow Run and the city on Alpine Escape](public/circuits/alpine.jpg)](https://jellyracer.away.software/?map=alpine)

## Controls

| Action | Keyboard |
| --- | --- |
| Choose a car in the garage | **1** to **4** |
| Steer, accelerate and brake | **WASD** or arrow keys |
| Nitro | **Space** while driving, or hold through the countdown |
| Drift | **Left Shift** or **Right Shift** while steering |
| Glue for five seconds | **1** while driving |
| Drop an oil slick | **2** while driving |
| Smoke exhaust for five seconds | **3** while driving |
| Ice Blast freezes cars and oil up to 100 m ahead | **4** while driving |
| Switch between chase and cockpit | **Tab** |
| Toggle windscreen wipers | **E** |
| Open map or return to the track | **G** for the map, **R** to recover in solo play |
| Change weather or lighting | **T** or **L** |
| Skip a song or mute | **N** or **M** |

Every driver starts with empty [power-up](docs/drivers-guide.md#power-ups) slots. Drive through jelly bottles to collect glue, oil, smoke and Ice Blast. Cruise has the most bottles. Saved charges carry over the line and the bottles return each lap. Check the cockpit mirror to see what's behind you.

In multiplayer the clock keeps running while you open Settings or switch tabs. To pause solo play, press **Esc** or **P**.

Phones support touch and tilt steering. See the [full controls](docs/drivers-guide.md#controls) for gamepads, camera views and photo mode.

## Run locally

Use Node.js 24 and npm. The repository includes the generated Sculta models and the music, so you can start with a clean checkout.

```sh
git clone https://github.com/boxabirds/jellyracer.git
cd jellyracer
npm ci
npm run dev -- --host 127.0.0.1
```

Open the address Vite prints. The first click, tap or keypress enables audio. The local game and the hosted game keep separate saves.

Packaging, showreel checks and background-tab tests stage temporary files in the Git-ignored `.work/` directory. These scripts clean up their own folders when they finish. Completed exports go in `captures/`.

For multiplayer, run the following commands from the project directory. Open [localhost on port 8787](http://127.0.0.1:8787/) in two browser windows. Cloudflare’s local Worker runs the room logic with Durable Objects and WebSockets.

```sh
npm run build
npm run stack
```

Run `npm test` for the simulation and room tests. The [engineering guide](docs/engineering.md) covers model generation, browser testing, [deployment](docs/engineering.md#deployment) and offline packages. The [showreel guide](docs/showreel.md) covers recording and editing the game footage.

## License

Copyright © 2026 Julian Harris. Jellyracer is free software under the [GNU General Public License, version 3 only](LICENSE) (`GPL-3.0-only`). It comes without warranty.

Open **Settings → Source code** in the game for the source of the version you’re playing. See the [project notices](NOTICE.md) for the weather adaptations and the separate licenses for Three.js and Octicons.
