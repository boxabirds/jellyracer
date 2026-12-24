# Jellyracer handoff

**24 December 2026** · [Repository](https://github.com/boxabirds/jellyracer) · [Play](https://jellyracer.away.software/) · [City & surrounds](https://jellyracer.away.software/?view=city) · [Driver’s guide](drivers-guide.md) · [Engineering guide](engineering.md)

## Where things stand

[Version 1.23.1](https://github.com/boxabirds/jellyracer/tree/v1.23.1) fixes disappearing crew and camera jolts on the Candyworks floor. [Try Factory Tag](https://jellyracer.away.software/?mode=tag&area=factory&car=ramune), clip an open crate and press **E**. The blades clear sticky syrup and restore the previous view sooner. [The course check](../scripts/candyworks.mjs) follows a worker and helmet in the WebGPU scene through a collision. [The room check](../scripts/factory.mjs) tests the keyboard and phone wipers with two clients and a reconnect.

[Version 1.23.0](https://github.com/boxabirds/jellyracer/tree/v1.23.0) opens the Candyworks production floor for [Tag](https://jellyracer.away.software/?mode=tag&area=factory), [Sugar Rush](https://jellyracer.away.software/?map=candyworks&view=city&rounds=1) and Free Roam. The [factory guide](engineering.md#candyworks) covers the moving bridges, crew shifts, temporary cockpit view, floor gates and shared crate collisions.

[Version 1.22.1](https://github.com/boxabirds/jellyracer/tree/v1.22.1) adds a three-second countdown before a tag-back and prevents a frozen chaser from passing IT in both Tag locations. A fresh bump after thaw can score during the 2.5 seconds of protection from repeat Ice Blasts. [Ramune RS](https://jellyracer.away.software/?car=ramune) now reaches 100 km/h in 1.98 seconds on dry asphalt with the same 234 km/h top speed. Keep this tuning common to all modes. Check it with `npm run handling`.

[Version 1.22.0](https://github.com/boxabirds/jellyracer/tree/v1.22.0) gives the Ramune RS the quickest launch in every mode. [Mochi Mall only](https://jellyracer.away.software/?mode=tag&area=mall&car=ramune) joins **Whole city** as a Tag location for solo and online play. Four barriers close the mall exits, the AI uses the indoor aisles and all four power-ups are available to collect. The host can change the location before everyone is ready.

If all sockets drop in a race, Tag or Free Roam, the [room](../worker/src/room.ts) holds the game for five minutes. Keep the original tab open. Reconnecting reuses the existing simulation and retries unconfirmed events in order. A reload in the same tab can restore the last saved position, lap progress, inventory and nitro timer. The clock keeps running, including the Tag buzzer. [Recovery tests](../tests/reconnect.test.ts) cover hibernation, Worker restart and seat expiry.

[Version 1.21.1](https://github.com/boxabirds/jellyracer/tree/v1.21.1) keeps [Tag](https://jellyracer.away.software/?mode=tag) on city streets, including the plazas and Mochi Mall. All four power-ups are available as pickups. Each driver starts empty. Six barriers block outbound ramps for Tag only. Try solo or host a room for two to four drivers. The driver who is IT at zero loses. Keep the room clock authoritative and preserve the [bumper and rematch rules](engineering.md#tag). Check both [Tag physics](../tests/tag.test.ts) and [multiplayer](../tests/multiplayer.test.ts) when changing the contact model.

[Version 1.20.1](https://github.com/boxabirds/jellyracer/tree/v1.20.1) halves the width of oil slicks to 3.45 m and keeps their length at 9.2 m. Cars retain 45% grip and get a sideways kick of up to 4 m/s. The slick lasts 12 seconds and the tyres take 2.25 seconds to clear after leaving it. All four cars can dodge a centred slick on either side of the railway.

[Version 1.20.0](https://github.com/boxabirds/jellyracer/tree/v1.20.0) gives the driver full control of speed on the railway. Brake for the second crossing. On Switch Hill or Freight Summit, take the high side of the bank to avoid the windmill blades. Bridge supports follow the road banking. Cruise has full rails, Sport has partial protection and Pro relies on camber. Red no-entry signs mark closed routes. Glue holds the tyres down over a crest or through a slow loop. Both result screens show seconds and metres behind the winner at the flag.

[Version 1.19.3](https://github.com/boxabirds/jellyracer/tree/v1.19.3) smooths the camera on both bridges, including landings on Sakura Return. Start [Railroad Peril](https://jellyracer.away.software/?map=railroad&view=city&rounds=1) and drive straight. At the 40 m marker, the lit ramp should be visible across the water. At the first crossing, slow to about 45 km/h and turn right over the first rail. The view should turn continuously with the car.

[Version 1.19.0](https://github.com/boxabirds/jellyracer/tree/v1.19.0) added [Free Roam with friends](drivers-guide.md#free-roam-with-friends). Press **J** in the garage and choose **Free roam**. Two to four friends can explore separate districts, pin individual routes and find one another on the live city map. Drivers can join or leave mid-drive. The same code works again after the room empties.

[Railroad Peril](engineering.md#railroad-peril) starts at Sakura Quay and returns through the market **on every lap**. Turn right at the first crossing to save 2 km. Straight ahead is the longer waterfront road. Both routes rejoin at the second crossing. Stationary bells hold pitch. The moving five-chime horns have Doppler shift. Check the full width of both approaches for waterfront geometry when changing the city.

Cars stay where they stop. There is no automatic lane centring. [Crest jumps](engineering.md#crest-jumps) use the car’s momentum and the grade of the road. Use nitro on Signal Bridge for a quick check. Landing should compress the suspension, and peers should see the same flight.

Version 1.23.1 includes 346 Node tests. Run `node scripts/tag.mjs` against the local Worker to check a desktop and a touch client in the same room. Set `FULL=1` to check the three-minute buzzer and rematch as well. The [geometry tests](../tests/rail-clearance.test.mjs) check the banked deck against the triangles of each trestle and keep the train corridor clear of safety rails. The [railway check](../scripts/railroad.mjs) measures clearance across both ramps and confirms the car keeps moving through the turn. The wider browser checks cover the host menu, an active drive with late arrivals, a lost socket and rejoin, the full city map, course tabs with trophies and both routes through the railway district. Compare the [local release fingerprint](../scripts/release.mjs) with [production health](https://jellyracer.away.software/api/health) after deploying.

## First five minutes

Use Node.js 24, npm and hardware-accelerated Chrome. The game requires **WebGPU** on HTTPS or loopback. From the repository root, check for work already in progress and set up a local session.

```sh
git status --short --branch
git log -3 --oneline --decorate
mkdir -p .work
export TMPDIR="$PWD/.work" TMP="$PWD/.work" TEMP="$PWD/.work"
npm ci  # On a fresh checkout or after the lockfile changes
npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

If the port is busy, check the existing process first. A Vite preview on 5173 serves the last build from `dist/`. The dev server on the same port serves your edits. Use another port for development if necessary and pass the matching `URL` to browser scripts. On 8787, [local health](http://127.0.0.1:8787/api/health) should report `environment` as `local` when the Worker is running.

Open [the local course map](http://127.0.0.1:5173/?view=city&map=skyline&rounds=1). Select **Cruise** and race. The first gesture unlocks sound. Use WASD or arrows to drive, either Shift to drift, Space for nitro, Tab for the cockpit and E for wipers. From the garage, G opens the map and F starts free roam. See [all controls](drivers-guide.md#controls).

- **Give Julian a playable checkpoint early.** Share the URL, course, difficulty, action to try and expected result as soon as it works. Say whether it’s local or live.
- **Keep temporary work under `.work/<task>/`.** Disk space is limited and this machine regularly clears `/tmp`. Use [workDir](../scripts/work.mjs) for scripted staging. Clean up your own intermediates. Never rely on ignored files being present in a fresh clone.
- **Preserve the published reels.** The local originals are `captures/showreel/Jellyracer-landscape.mp4` and `captures/showreel/Jellyracer-portrait.mp4`. Git ignores `captures/`. Keep [the generation scripts](../scripts/reel/) and read the [showreel guide](showreel.md) before rebuilding.

## How the game fits together

[main.ts](../src/main.ts) loads the scene, connects game events to effects and sound, then runs the render loop. [Game](../src/game/game.ts) owns garage, countdown, race, roam and results. Follow `frame → tick → advance` for the 120 Hz simulation. Keep physics independent of draw rate. Once `#boot` is hidden, inspect `window.game`, `window.car`, `window.stage` and `window.sound` in DevTools.

| Change | Start here | Check for regressions |
| --- | --- | --- |
| Steering, suspension, drift and impacts | [physics.ts](../src/game/physics.ts), [ride.ts](../src/game/ride.ts), [collision.ts](../src/game/collision.ts), [jelly.ts](../src/game/jelly.ts) | Try street and banked turns. The body should settle after a hit, at rest and on the results screen. |
| Routes, scoring and recovery | [circuit.ts](../src/game/circuit.ts), [world.ts](../src/game/world.ts), [skyway.ts](../src/game/skyway.ts), [rejoin.ts](../src/game/rejoin.ts), [atlas.ts](../src/game/atlas.ts) | Check the first camera frame, both ends of each ramp, the minimap and gate order across laps. |
| AI, nitro and items | [rivals.ts](../src/game/rivals.ts), [cars.ts](../src/game/cars.ts), [nitro.ts](../src/game/nitro.ts), [powers.ts](../src/game/powers.ts) | Compare lap times and peak speeds across all difficulties. Check pre-held Space, pickups and the cockpit mirror. |
| Graphics and weather | [stage.ts](../src/render/stage.ts), [gpu.ts](../src/render/gpu.ts), [car.ts](../src/render/car.ts), [weather.ts](../src/game/weather.ts), [puddles.ts](../src/game/puddles.ts) | Inspect daylight, night, wet roads and heavy rain in chase and cockpit. Check GPU warnings and frame times. |
| Menus, HUD and input | [view.ts](../src/ui/view.ts), [interface.ts](../src/ui/interface.ts), [controls.ts](../src/ui/controls.ts), [tilt.ts](../src/ui/tilt.ts) | Check touch overlap in portrait and landscape, simultaneous steering and gas, and tilt on real hardware when available. |
| Engine and Jelly FM | [powertrain.ts](../src/game/powertrain.ts), [motor.js](../src/audio/motor.js), [sound.ts](../src/audio/sound.ts), [radio.ts](../src/audio/radio.ts) | Listen for throttle, gear changes and tunnel reflections. Verify music from first interaction through grid, race and results. |
| Multiplayer | [friends.ts](../src/ui/friends.ts), [duel.ts](../src/net/duel.ts), [protocol.ts](../src/net/protocol.ts), [room.ts](../worker/src/room.ts) | Exercise late arrivals and host departure in Free Roam. Check rematch, a hidden tab, reconnect and the final crossing in a race. |

## Decisions to preserve

**One connected world.** [All nine courses](engineering.md#one-city-nine-courses) are always present. Only Mall Chase routes through Mochi Mall. The car’s current road governs contact, lighting and acoustics. Only the selected course awards gates. Check road identity and height anywhere two roads overlap.

| Course ID | Name | `?map=` | Landmark |
| --- | --- | --- | --- |
| 0 | Neon Loop | `neon` | City sprint |
| 1 | Harbour Run | `harbour` | Waterfront straights |
| 2 | Sugar Rush | `sugar` | Packing, storage, syrup jump and twin conveyors at Candyworks |
| 3 | Skyline Rush | `skyline` | Harbour jump, loops and rolls |
| 4 | Mall Chase | `mall` | Northwest arcade and shoppers |
| 5 | Spire Dive | `tower` | Rooftop jump into the shaft and tunnel |
| 6 | Meadow Run | `country` | River bridges and grass that slows the car |
| 7 | Alpine Escape | `alpine` | Snow, summit and hairpins |
| 8 | Railroad Peril | `railroad` | Sakura Quay, Fizzy Junction, two crossings and a 2 km shortcut |

`candyworks` and `spire` are URL aliases. Keep numeric IDs stable across saved progress, rooms and test scripts. Change the shared survey first when moving a road, then check scenery, collisions, navigation and the atlas together. If a redesign invalidates lap times, [records.ts](../src/game/records.ts) shows how to preserve trophies while starting fresh splits for a course.

**Racing.** The round selector sets 1–10 continuous laps. The first driver through the last gate of the final lap wins. Solo races have three distinct rivals, Mochi, Tora and Sumi. They drive, boost and collect bottles. All drivers start with empty item slots. Keys 1, 2, 3 and 4 use glue, oil, smoke and Ice Blast respectively. Oil overrides glue. Standard nitro is 2× for 5 seconds with a 20-second recharge. Boba Jet trades base speed for 3× over 7.5 seconds with a 15-second recharge.

**Multiplayer.** Two to four drivers share a reusable six-digit room. `/012345` and `/012-345` resolve to the same room. Clients simulate their cars and predict peers from roughly 20 updates per second. The Durable Object validates gates and inventory and decides the winner. Settings, lost focus and switching tabs leave the race live. Preserve `continueOnline()`, background braking and the absence of online pause and reset. See [room behaviour](engineering.md#online-races-for-two-to-four-players).

**Art and credits.** Keep the rounded, translucent silhouettes, lit edges and squash and rebound on impact. Use [Sculta model sources](../models/) and original procedural scenery. Rebuild changed models with a targeted command such as `npm run models -- sakura wheel` and include the resulting GLBs from `public/models/`. Keep Julian Harris’s [music](../music/), the menu links to [Scott Sun’s Jelly Baby](https://github.com/scottstts/Jelly-Baby) and GitHub, and the Settings credits and source link. The project uses [GPL-3.0-only](../LICENSE). Preserve [the notices](../NOTICE.md).

## How to verify a change

Run `npm run check`, `npm test` and `npm run format:check` for code changes. The [verification guide](engineering.md#verification) lists targeted tests. `npm run test:browser`, `npm run test:traffic`, `npm run test:races` and `npm run test:performance` build and start their own preview using installed Chrome through Playwright. Check frame times on the actual device before claiming 60 fps.

For standalone graphics checks, stop the dev server on 5173 and run `npm run build && npm run preview -- --host 127.0.0.1 --port 5173 --strictPort`. In another terminal, pick the relevant command.

```sh
export URL=http://127.0.0.1:5173/
COURSE=3 LIGHT=1 OUT=.work/check/nova node scripts/skyline.mjs
COURSE=5 LIGHT=3 OUT=.work/check/spire node scripts/skyline.mjs
TOUCH=1 OUT=.work/check/junction node scripts/railroad.mjs
OUT=.work/check/skyline node scripts/splashdown.mjs
MAP=candyworks TOUCH=1 OUT=.work/check/portrait node scripts/splashdown.mjs
SWEEP=1 OUT=.work/check/factory node scripts/candyworks.mjs
OUT=.work/check/world node scripts/shared-city.mjs
```

- **Harbour landings, v1.17.4.** The splashdown script is separate from `test:browser`. For a manual check, let the other cars pass and take the first Skyline jump at about 40 km/h. Expect one splash, a short float and a return to the approach without a free gate. Dry landings should stay dry. [Ride](../src/game/ride.ts) detects the crossing, [harbour.ts](../src/game/harbour.ts) handles buoyancy, [seawater.ts](../src/game/seawater.ts) simulates the wake at 60 Hz and [splashdown.ts](../src/render/splashdown.ts) renders up to four impacts. Street puddles use a separate system.
- **Candyworks, v1.17.3.** A Windows 11 Chrome report described red or blue flicker from before the factory door until the exit. Keep signed conveyor data out of HDR colour. [Check both lines](engineering.md#candyworks) from the approach through the merge. A native Windows retest is still valuable. Cruise has full rails, Sport low kerbs and Pro relies on banking and grip. A Pro edge departure can end the race.

For multiplayer, run `npm run build && npm run stack` to serve `dist/` and the local Worker on [127.0.0.1:8787](http://127.0.0.1:8787/). Rebuild after client changes. Vite alone cannot host rooms. In a second terminal, point the scripts at the Worker explicitly.

```sh
export URL=http://127.0.0.1:8787/
npm run test:online
node scripts/rail-online.mjs
COURSE=2 LAP=1 LAPS=2 OUT=.work/check/party node scripts/party.mjs
node scripts/live-tabs.mjs
node scripts/reconnect.mjs
MODE=mall node scripts/reconnect.mjs
MODE=mall node scripts/tag.mjs
OUT=.work/check/factory-tag node scripts/factory.mjs
```

## When releasing

1. Follow [the release procedure](engineering.md#deployment). For a changed game build, choose a fresh version in `package.json` and `package-lock.json`. Run `npm run deploy -- --dry-run` to test, build and bundle locally.
2. Push the reviewed source commit and matching `v<version>` tag before publishing. Settings and the portable game link to that exact tag.
3. With the appropriate Cloudflare account, `npm run deploy` publishes the Worker, Durable Object code and assets together. Edit [worker/wrangler.toml](../worker/wrangler.toml). The [deploy script](../scripts/deploy) generates the production config and records uploads locally.
4. Check [the custom domain](https://jellyracer.away.software/) and [the workers.dev host](https://jellyracer.julian-harris.workers.dev/). If upload succeeded but verification failed, keep the same `dist/` and rerun `npm run verify:deploy` before attempting another upload. It checks redirects, health, invite paths and file contents. Smoke-test the changed feature separately.
