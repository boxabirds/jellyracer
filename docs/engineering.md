# Inside Jellyracer

The game uses TypeScript, Three.js r185, native WGSL and the Web Audio API. Vite builds the application and the separate AudioWorklet. The game ships its geometry, shaders, original recordings, effects and circuit data from one origin. The screenshots, WAVs and videos in this folder are captures for the reader.

Jellyracer uses the Three.js `WebGPURenderer` with its own scene and shaders. The game needs a WebGPU adapter and a secure context. Local development works on localhost.

## Model sources

The modelling language is [Sculta](https://github.com/wrong-nebula/sculta). The project pins the Rust WebAssembly kernel through `sculta-3d`. The scripts in `models/` construct Sculta programs with reusable functions in `kit.mjs`. The vehicle bodies use lofts, rounded solids and wheel openings. The model generator and renderer read the same axle, track, tail and exhaust positions from `src/game/cars.ts`. The 37 models include four chassis, a common wheel, cockpit parts, six original residents, trees, street furniture, power-up bottles, transit and festival scenery.

- `npm run models` runs the kernel in strict mode and rejects failed evaluations and approximate boolean operations. It writes `public/models/*.glb`, with editable generated programs and four-view previews in `captures/sculta/`.
- `npm run models -- sakura ramune yuzu boba wheel` rebuilds just that selection.
- `npm run models -- fir orchard cottage windmill sails lamb blossoms bunny` rebuilds the eight Sculta models for Meadow Run.
- `npm run models -- spruce gondola snowpal` rebuilds the snow-covered fir, cable car and snow figure for Alpine Escape.
- `npm run models -- refill` rebuilds the Sculta jelly bottle. The dashboard and the bottle label share the same vector paths.
- Streets, architecture, shop signs, the sky and the race fixtures are made at runtime. Blocks batch their geometry by material. A local canvas atlas draws shop fronts, interior layers, illustrated posters and signage. The menu links to [Scott Sun’s Jelly Baby](https://github.com/scottstts/Jelly-Baby).

## The simulation

`src/game/game.ts` advances gameplay at 120 Hz. Rendering has its own clock. Solo pause and photo mode freeze the simulation. In a solo race or free roam the simulation keeps up to 250 ms of elapsed time and catches up by up to eight fixed steps per draw. This keeps individual collisions on the same 120 Hz clock after a short rendering stall. Online frames can catch up by 250 ms in a single update. When rendering stops, the game releases the inputs and brakes on the room clock. WebSocket packets and a timer drive hidden tabs. After a full suspension the game catches up on return, limiting the work to 30 seconds of tyre simulation. This covers even the longest nitro cycle. The race clock still advances by the entire absence.

- **Driving.** A two-axle tyre model resolves slip angles and combined longitudinal and lateral demand. The four damped springs sample road height separately. Their loads affect tyre grip. Each wheel samples the same depressions and standing water as the asphalt shader. Tyre grip drops with local water depth and speed. The resistance to expelling water acts at each contact patch. A puddle under just one side creates a small yaw moment. Brake balance follows load transfer, with a limited stabilising moment under trail braking. Pulling the handbrake reduces rear grip and releases the assist.
- **City corners.** Both axles get additional lateral grip with steering input and speed. The extra force tapers off in water and releases for a handbrake slide. Straight-line acceleration and stopping distance depend on the selected car and surface conditions. Hold either Shift key while steering to break the rear loose.
- **Nitro.** A single press spends one tank. The standard cars get 2× speed for 5 seconds and recharge in 20 seconds. Boba Jet gets 3× speed for 7.5 seconds and recharges in 15 seconds. Each burst includes a 300 ms rise and a 420 ms release. Only the forward component of velocity scales with the drive ratio. Wheels, travel, collision checks and checkpoint timing use actual ground speed. The engine runs at the corresponding input speed. Both timers use simulation time and stop when paused. Recovering interrupts an active burst and starts a full recharge. Road speed opens the camera lens, and the exhaust jets, valve noise and HUD follow the same boost level.
- **Engine.** The powertrain integrates flywheel speed, turbo response, clutch slip, gear ratios, ignition cuts and engine braking. On downshifts the throttle opens with the clutch disengaged to match the input shaft speed. The four cars differ in mass, axle placement, steering, torque split, tyre grip, spring rates, power and rev range.
- **Ramune RS.** Its clutch limits launch torque to the angular momentum available above the target engine speed. Under power the soft tyres taper back to standard grip between 18 and 32 m/s at the drivetrain. Braking, handbrake slides and oil disable the additional grip. These settings apply to players and AI in every mode.
- **Wheelspin.** A backward Euler step models the longitudinal slip speed of each axle. A bounded iteration solves for wheel speed and clutch torque together. Each tyre pair has an equivalent rotational mass and limits for braking and traction control. The resulting slip drives the tachometer through the gearbox, wheel rotation, tyre noise, spray and rubber marks.
- **Contact.** A spatial index narrows the city to nearby obstacles. Rounded footprints and three overlapping circles on each car supply contact points. A spring and damper act on the compressed region over time. The force falls to zero as the cars separate. Car-to-car impulses include rotational leverage and conserve total linear momentum. A coupled 3 × 5 lattice transports the local displacement across each shell. The wheel hubs follow the arch displacement.
- **Residents.** The shared city has 780 street residents and 98 shoppers in the mall. Nearby walkers steer around one another, parked cars and scenery. Bumps drive an impulse, squash, spin, damped bounces and a return to walking. The city uses six character meshes with varied colours, scale and gestures.
- **Solo races.** [Three drivers](../src/game/rivals.ts) each have a car, steering controller, gate history, nitro tank and independent power-up inventory. They use the player’s tyre, engine and collision models. Difficulty sets launch delay, throttle, braking and target speeds on straights and bends. Each driver measures traffic ahead and behind independently, taking the road level into account. A stranded rival can only recover to previously verified progress.
- **Driving styles.** Every rival looks for glue, steers toward bottles and uses the same nitro tank as the player. Tora also seeks smoke and Sumi chases all three types. They look ahead for a bend, jump or inversion and check braking distance before committing a tank. On Sport and Pro, they avoid visible slicks and can deploy smoke. Sumi checks for a closing driver before dropping oil on Pro.
- **Shared destinations.** In free roam, selecting a star dispatches Mochi from their current position. The driver chooses wide approaches, checks turning clearance on departure and replans after braking for a U-turn. If the destination appears inside the stopping distance, the driver can reverse through a clear gap. Mochi leaves room for you to collect the star, then merges back onto the circuit. The rival cannot take a star from the player.
- **Race and tour.** Gates only count in order in the intended direction. A recovery cannot award a missed gate. The free-roam guide computes shortest paths over junctions and plaza entrances, checks line segments against the actual street geometry and updates the connection as you drive. In a race, `src/game/rejoin.ts` uses the same graph to approach the next gate from the correct side. If the next gate is over the harbour, it routes to the ramp entrance. One path drives the HUD instructions, road arrows and both maps.
- **Circuit picker.** Play opens a swipeable carousel with a route drawn from the same centreline and gates that the scorer uses. The game stores best splits and the highest trophy separately. The next-circuit button looks for the next unclaimed trophy and wraps around the list. Run `npm run covers` to render the circuit posters from fixed game cameras. Rebuild to include the updated JPEGs in the production bundle.

## One city, nine courses

Mochi Mall on the northwest quay, Pearl Spire, Nova City, Candyworks, the western countryside and the eastern mountains are present in the same scene. The outer roads share a local survey convention. Each district in [world.ts](../src/game/world.ts) has a quarter-turn and a translation that place its roads, cars, rail crossings and scenery on the central grid. The start camera uses the first point and tangent of the selected circuit. The two outside cars determine the centre and width of the shot. It frames the occupied lanes from the first draw and eases into the driver's chase view by 120 ms before the signal.

| District road | Grid facing | Entry in metres (x, z) | Return (x, z) |
| --- | --- | --- | --- |
| Sugar Rush | East from Sugar Pier | 370, 420 | 370, 300 |
| Spire Dive | North | 0, −348 | 240, −348 |
| Skyline Rush | South | 0, 348 | −240, 348 |
| Meadow Run | West | −288, 180 | −288, −60 |
| Alpine Escape | East | 288, −60 | 288, 180 |
| Railroad Peril | South from Fizzy Junction | −370, 420 | −370, 300 |

When a car reaches a ramp, the simulation projects its velocity onto the deck tangent and lateral axis. The car's current road determines the suspension, lighting, spray, tunnel acoustics and contact with other cars. Only the selected course awards gates. The low part of each bridge has a solid base in the street collision field. Routing uses that same field to find a clear approach.

[The course map](../src/game/atlas.ts) samples the driving centrelines, tunnel sections and gates. It separates overlapping route colours on shared straights and eases the offsets back towards the turns. **Drive there** plans a path from the current street to the approach side of a ramp, the arcade or the first turn of the two central street courses. Each destination is distinct even where starting lines coincide. Switching routes preserves the car, crowd, power-ups and elapsed time.

The browser checks in [grid-camera.mjs](../scripts/grid-camera.mjs), [atlas.mjs](../scripts/atlas.mjs) and [shared-city.mjs](../scripts/shared-city.mjs) run as part of `npm run test:browser`. They project the cars through the actual camera, exercise touch and keyboard controls, and drive a continuous 32 km trip through Mochi Mall and all five districts. The road trip uses steering, throttle and braking to get back to Sakura Central and checks for resets and position jumps.

## Crest jumps

[Ride](../src/game/ride.ts) checks the normal force needed to follow a convex rise. Once gravity and aerodynamic downforce can no longer hold the car to the road, it carries its world velocity into free flight. Only a landing or a physical collision restores contact. Steering and braking require tyre grip. The dedicated Skyline jump and Spire shaft keep their own trajectories. Deck pose modes 4 and 5 carry crest flights on the main road and the outside branch. [Crest tests](../tests/crests.test.ts) cover take-off speed, landing response, suspension, input and delayed peer prediction.

On Railroad Peril, [the camera](../src/render/aerial.ts) uses the distance to the road and the rate of descent to ease the view onto the landing slope. The car keeps its ballistic trajectory until the tyres touch down.

## Railroad Peril

Railroad Peril leaves Sakura Quay on Signal Bridge and returns through the market on every lap. The race survey combines the two free-roam access roads with the southern part of the station loop. The rail route measures 4.98 km and the waterfront route measures 6.98 km. Both advance through the same ten gates. Only free roam turns back toward the station at the northern junction. Keep physical travel in metres separate from the shared lap station when working on oil, steering or network prediction. The train survey in [railroad.ts](../src/game/railroad.ts) also drives impacts, signals, horns and map markers. The room clock keeps the timetable running across all laps.

The closed station loop sits 96 m above the quay. Use the entry and exit of `railRace` for the bridge foundations in [skyline.ts](../src/render/skyline.ts). The race route follows both ramps down to street level. The [railway check](../scripts/railroad.mjs) compares the rendered supports to the road surface on both ramps and captures the view 40 m before Signal Bridge.

The through road and the rails share one level crossing. A driver can turn right while rolling over the tracks. The first straight uses the waterfront branch until the car turns out of the road. [Ride.crossTracks](../src/game/ride.ts) integrates steering, speed and tyre grip on the flat surface. As the car reaches the sleepers, its position and velocity are expressed along the railway. The railway and the through road use perpendicular axes, so [the camera](../src/render/aerial.ts) follows the car’s world heading and ground speed through the junction.

The straight uses ordinary drivetrain resistance. The exit braking plan lives in `skyPilot`. The player sees a speed-dependent braking cue and retains pedal control. The 8 m radius arcs describe the course on the map. Only the through road has asphalt between the two junctions. The shortcut uses the railway sleepers and rails. Keep both routes, the rolling right turn and frame-by-frame camera continuity covered in [the railway tests](../tests/railroad.test.ts).

The kerb height and the seam between each straight and turn come from `railEdge` in [railroad.ts](../src/game/railroad.ts). Keep those transitions level in the track frames as well as the mesh. The bonus bottles belong to the waterfront branch. Place them by distance travelled and check the branch in both the client and the Worker.

[Windmill placement and collision](../src/game/windmills.ts) share the banked road frame and race clock with the rendered sails. To change the model, check both the swept radius and the cloth corner in [Sculta](../models/valley.mjs). The trestle crossheads follow both bank and gradient. [Clearance tests](../tests/rail-clearance.test.mjs) check their triangles across the full deck.

Run `node scripts/railroad.mjs` against the preview to test both routes, clearance around moving trains and the four waterfront pickups. To check Ice Blast and a waterfront oil pickup with four seats, point `URL` at a local Worker and run `node scripts/rail-online.mjs`.

## Skyline Rush

`src/game/skyway.ts` samples a continuous 4,852 metre centreline and stores tangent, right and up vectors along it. The baked frames keep the tyres, deck, road signs, chase camera and second player's car aligned even at vertical pitch. The route crosses from Sakura Central into the other city over a gap. Two vertical loops have radii of 31 and 36 metres. Two corkscrews wrap around the direction of travel. An elevated tube passes through the Orbit Hotel, and the lower tube goes 25 metres below sea level.

`src/game/ride.ts` runs the tyre, engine and suspension step on the local road plane. The chassis gains or loses speed on grades. Curvature, gravity, tyre grip and bank angle determine lateral acceleration and whether the road can keep supporting the car. Open edges rise on a rounded chamfer. On Sport and Pro, a sufficiently fast sideways slide can leave the track. A Pro edge departure ends a race. Insufficient speed in a loop instead releases the car into a gravity-driven fall. The jelly cushion deforms around the impact and the car tumbles, rebounds and rights itself.

On the last descent each rival checks the return bends and works backwards from the street handover. The driver budgets braking distance from the current drive ratio and difficulty. This leaves steering grip for uneven standing water on the first street.

### Offshore streets

[The street layout](../src/game/boulevards.ts) places shops, rooftop gardens, crossings, pedestrians and cabs on the same 62 × 61 m grid. Nova City is rotated 180° in the scene. Pearl Spire faces north. At Fizzy Junction, the station and two piers use world coordinates on the elevated quay. Keep the rail sight lines clear when adding buildings. The neighbouring course, support columns, landing pads and subway ramps also need clearance.

[Street rendering](../src/render/boulevards.ts) reuses the main city's shop atlas and the six Sculta residents. The street and hover cabs share [one Sculta model](../models/transit.mjs). The chase camera, rear-view mirror and wet-road reflection share the visible instances. The raised spectators and walkers outside the playable roads are scenery. The main street and mall crowds keep their existing collision physics.

[The subway openings](../src/render/underpass.ts) follow the tube profile where it meets the pavement. Daybreak passes under Cloud Roll. Keep the split in `cushionBands` and the landing height in `cloudLanding` consistent when changing that slope. [Geometry tests](../tests/boulevards.test.ts) cast rays through both portals and drop a car onto each landing surface. [The browser check](../scripts/skyline.mjs) also counts visible shops, cabs and jelly residents during both dives.

### Harbour landings

A falling car can hit sea level between two 120 Hz physics steps. [Ride](../src/game/ride.ts) finds that crossing, checks the harbour shoreline and saves the incoming velocity before water drag slows the car. [WaterEntry](../src/game/harbour.ts) models each jelly car as a rounded, buoyant body. Pitch and roll change its submerged footprint. Displacement lifts it back towards the surface and drag damps the rocking. The usual course rules still decide whether the driver rejoins or retires.

The Pacific splashdown in Moonlander inspired [the local wave solver](../src/game/seawater.ts). It samples the submerged footprint on an 85 × 85 grid at 60 Hz. The change in volume pushes waves outwards. Airborne droplets carry away part of that water and return it where they land. [WebGPU](../src/render/splashdown.ts) draws the reflected surface, breaking sheet and spray for up to four concurrent impacts. The patches stop updating after 3.5 seconds. Rivals use the same simulation from the existing multiplayer poses.

## Mall Chase

Only Mall Chase passes through Mochi Mall. The mall stays open throughout Free Roam and every race. Three streets on the northwest quay extend the grid one block beyond the old seawall. The starting line is at (−360, −228). Drivers cross the west threshold at 93 m and leave through the middle doors at 841 m. The roof and all seven other courses have at least 21 m of centreline clearance. [The mall tests](../tests/mall.test.ts) check the full road width. A separate record key keeps the new splits and best time independent of the previous course while carrying over any trophy.

The shop fronts and the vehicle and pedestrian collision fields use the same aisle coordinates. All 35 moving towers are built from the existing Sculta residents. A strike conserves a separate position, spin and bounce for every tier. The roof attenuates road water, wipers, weather and sound independently of the planar reflection pass. The dry tile shader still reflects vehicles and signs.

[Mochi Mall at night](https://jellyracer.away.software/?map=mall&view=city&time=night&rounds=1) stays illuminated across all modes, including Free Roam. The [gallery lighting](../src/render/mall-light.ts) uses the same bay spacing as the pendant fixtures and the same world coordinates for the main view, reflections, cars and shoppers. The shop windows and signs stay lit when the waterfront dims. The [raised Spire paving](../src/render/spire.ts) stops at the back of the pier to keep the north aisle reflective.

## Candyworks

Sugar Rush covers 5,448 m on the pink line or 5,528 m on mint. The 15 gates include two on the factory floor. The approach takes the same car from the raised road to the open floor and back onto the Sugar Lift. [The route](../src/game/candy.ts) records both boundaries. The local lap tracker and the room accept ground poses only at the two floor gates within the raised section. On the return to the lift the controller preserves lateral speed and heading. A new record key retains existing trophies and starts fresh times and splits. The right hairpin ends with a 28 m straight for choosing a belt. Rivals save nitro for clear straights. In Tag they can cross all three vats and wait for an aligned arm when the runner stops on the pivot.

[The production floor](../src/game/works.ts) defines the aisles, solid equipment, rolling floor height, vats and work shifts. The [simulation](../src/game/factory.ts), [renderer](../src/render/shop.ts) and [floor map](../src/ui/factory-map.ts) sample the same clock. Each rotary transfer pauses so a slow car can cross. A car on the arm inherits its angular displacement. A fast approach to an open gap triggers a speed-dependent launch. Missing the arm ejects the car and coats it in syrup. The cockpit override preserves the chosen camera.

The [glass shader](../src/render/glass.wgsl) and [car shader](../src/render/gel.wgsl) share [drop sites and trails](../src/render/drops.wgsl). A single impact feeds large, merging drops and smaller beads. A dry windscreen takes five seconds to drain. [Wipers](../src/game/wipers.ts) count crank turns since impact to find blade passes at each pixel. Each radian of actual blade movement sheds an extra 0.6 seconds of coating, including the return to park. Elapsed time drives the drop motion separately so turning on the wipers keeps the drips moving at the same speed.

[Factory workers](../src/game/factory.ts) rebound into the clear side of the aisle. Each helmet uses its wearer's pose, compression and near-camera fade. The [chase camera](../src/render/headroom.ts) measures continuous clearance along its whole length under the conveyors. Against racks and walls it uses the distance to the rounded obstacle faces to shorten the view smoothly.

The room checks swept contact with each upright stack and shares the first driver's slot, stack ID and match-relative strike time. The four crate positions then follow the same fall, bounce and eight-second reset on every client. The room saves this list with the match for reconnects. Optional pose data carries height above the floor, coating time and flavour. High jumps clear both crates and other drivers' bumpers.

[The factory survey](../src/game/candy.ts) uses city coordinates. The fork and merge have symmetric Bézier approaches. Two circular conveyors sweep the same quarter turn at different radii. Both use the inside line’s distance for station numbers. One metre on the outside arc therefore advances the station by 0.75 m. The shared gate just after the two lines meet keeps lap scoring and split times comparable.

The tyres, clutch and nitro operate relative to the moving surface. The suspension, centripetal force, odometer and speed display use ground velocity. The WebGPU shader moves the treads at the same signed speeds as the two belts. Mode 3 in a deck packet means the outside line and is valid only within the fork. Prediction, contact, recovery and oil slicks all use the selected line.

Both versions of each [road mesh](../src/render/skyline.ts) carry the same two lane flags across the whole cross section. The [shader](../src/render/skyway.wgsl) gets distance from the road UV and speed from the physics constants. This keeps signed numbers out of the gel colour, including on triangles at the rounded lip. The fork comes into view at the top of the lift. Test from the approach and check the resolved HDR pixels before the bloom filter spreads a bad value across the screen.

Cruise keeps the full rails. Sport uses the same speed and side-slip limits as Skyline Rush. Pro removes automatic cornering once the car is moving. The bank, tyres, steering and rounded lip determine whether the car stays on the road. The rivals steer against the same forces and brake before the reverse bends. Across an overlapping fork or merge the car transfers to the other road with its world velocity preserved. Off the road, mode 2 reports the fall in world space and cannot earn a gate.

The [factory shell](../src/render/factory.ts) encloses the west loading door, both bends and the merge at the south dispatch door. The roof is 56 m above the water with a real opening over the scrap yard. A [clearance survey](../src/render/headroom.ts) limits equipment height beneath both banks and lowers the chase camera under the conveyors. The covered stations control rain, tyre grip, automatic wipers and engine reflections. On the return the road passes over the same footprint in open air. The renderer checks the camera height separately so a driver can see inside through either doorway and look down at the roof from above.

The chef, wrapped sweets, gummy bear and forklift are [Sculta models](../models/candyworks.mjs). Regenerate them with `npm run models -- bonbon confectioner gummy forklift`. [Four moulding lines](../src/game/moulds.ts) share a 1.72 second cycle with staggered starts. Each tray catches a drop and moves through a press. The audio worklet receives the level at each ear after the travel time from each press to the car. The glassy syrup domes and rising bubbles share instanced geometry by flavour. The city chart, guide and minimap use the same branch points as the road.

## Elevated roads and Spire Dive

Each elevated course owns its path, stations, checkpoints and covers. The server uses the room's course to compare the reported station with the gate elevation. This matters where the two spirals share the same horizontal position. During Spire Dive the car follows gravity, aerodynamic drag, braking and lateral controls. A nominal parabola supplies progress along the map. The actual world-space intercept decides whether the car enters the elliptical opening. A street update carries 14 numbers. A car on the selected deck sends 24. A car on a different deck appends its course number so the other clients can draw the detour. The room checks the district bounds and rejects gate or bottle claims from a different road.

Random lighting chooses one of the four fixed sun positions at race start. The server timestamp determines the shared choice for a room. The manual cycle is independent. Radiance at the projected disc controls how much flare survives behind the skyline.

[Pearl Spire](../src/render/spire.ts) has twelve shared columns on the inside of the two turns. Four more carry Pearl Bridge and four stand clear of the lower road beneath the launch straight. Each column starts below the waterfront in world space. Paired braces follow the bank only at the crossbeam under the deck. The [clearance test](../tests/spire-clearance.test.mjs) follows the connections from the deck to each foundation and checks the triangles against the full road width and 6.5 metres of headroom.

The Spire return tunnel passes under the street at the waterfront. The asphalt mesh in `src/render/underpass.ts` follows the final climb through a 62 metre opening. Its cross sections use the same arc length lookup as the tyre model. There is still a flat roadway over the covered portion. The retaining walls extend into the round bore, and the camera adjusts to the roof height before blending into street view over the last 30 metres. `tests/underpass.test.ts` casts rays at the road surface and checks the full camera transition for both aspect ratios and all three views.

## Meadow Run

The 4,129 metre route starts facing west on the city grid and returns across Rainbow Bridge. Two bridges connect the riverfront to eight banked rural bends. The centreline follows the hills before the game measures distance, so steering, suspension, progress, camera, online gate checks and the minimap agree on the slope. At the highest point the road is 68 metres above the city.

The terrain sampler cuts a banked bed 23 cm below the road and blends into the fields. Tests check the actual triangle interpolation at the road edges and across both lanes. The traction model adds rolling resistance on the verge. The outside rails deflect a car back onto the road. The stunt circuit still allows falls from its exposed edges.

Trees, sheep, cottages and flowering hedges share buffers by model and colour. Each batch fits 192 transforms into a 12 KiB uniform buffer. The sun sees all of them, including those outside the driving view. The road and river use the camera frustum and its reflection across the water. The rear-view mirror and local cube probe share a separate set of nearby objects in all directions. The terrain and road share the same shadow map. Wind, grazing, turning sails and drifting festival balloons animate independently of the physics step.

The cockpit and shadow pass use different layer numbers. Keep all layer declarations in `src/render/gpu.ts`. The tests in `tests/visibility.test.ts` cover these layers, the reflected view of a tree above the frame, off-camera shadows and the last partial instance batch.

## Alpine Escape

The ascent and descent meet at 448 m. Each side has five 180° hairpins. The different radii and traverse lengths have matching sums so that the pass finishes exactly on the return street. The game uses the 3D arc length for progress, gear changes, checkpoints and online poses. On the approach to a hairpin the driver can turn in with the handbrake. The car yaws into the corner, carries a controlled slide and regains straight-line drive as the steering unwinds.

`src/game/snow.ts` builds a single-channel snow map indexed by station and lateral offset. The shader and four tyre contacts sample the same values. Snow reduces both tyre force and the available cornering force. On Meadow Run each tyre on grass contributes rolling drag and the rear wheels throw clods of dirt.

The eastern mountains face across Sakura City towards Meadow Run. Distant tiles use fewer triangles while sharing every edge vertex. Skyline Vista overlooks the actual city and the western hills. The distant city uses the same tower footprints and heights as the street view.

## Power-ups

`src/game/pickups.ts` lays out bottles every 130, 220 or 365 metres from the 100 m mark. It skips jumps and inversions. The race simulation and the Worker share the pickup test. The road coordinate and lane offset separate different levels of a spiral. Every driver starts with zero charges. All three AI drivers, human players and the room use the same collection rules. Each driver's bitset of collected bottles clears at the line. The stock of up to two charges per type carries over until the end of the race.

Ice Blast uses a 100 m forward cone from the nose, computed in the road frame by [ice.ts](../src/game/ice.ts). The room resolves hits from poses and sends the same list to all drivers. Frozen cars coast at 7.5 percent grip for two seconds, then have 2.5 seconds of immunity. Frozen oil remains harmless for the rest of its lifetime. Run `node scripts/ice.mjs` to check the shell, blast, oil and thaw.

`src/game/powers.ts` simulates the oil and smoke at the same fixed step as the tyres. Glue rotates the velocity along the steered heading on streets. On a banked road it supplies the lateral force required by the bend. An oil slick is 3.45 m wide and 9.2 m long. Oil overrides glue, adds up to 4 m/s of sideways velocity on first contact and leaves 45 percent of the available tyre force for 2.25 seconds after the car clears the slick. The remaining charge time keeps counting down.

Oil meshes follow the actual camber, elevation and curved road surface. A WebGPU shader combines the local reflection probe with a thin-film colour pattern. Smoke uses instanced quads with a procedural density texture. Individual exhaust jets bridge the distance between smoke samples at high speed. The cockpit mirror draws the bottle labels, oil, glue highlights and smoke from its own camera. The stage then reorients the effects for the main camera.

## WebGPU rendering

`src/render/stage.ts` checks adapter availability before initialising `WebGPURenderer`, disables its fallback and verifies the active backend. The map and interface use DOM, SVG and Canvas 2D. All 3D rendering requires WebGPU.

1. An orthographic depth pass captures the static city from the light. The cache refreshes as the sun moves. A local cube probe captures the skyline and shop lighting. After camera cuts all six faces refresh together. During normal driving the renderer amortises updates over successive frames.
2. The deformed car back faces supply exit normals and depth. The main shell estimates the transmission path using that data, Snell refraction, thickness-dependent Beer–Lambert absorption, Fresnel reflection and internal air bubbles. The material also carries rain beads and running streaks.
3. A camera mirrored about the road plane renders a second view of the city, vehicles and walkers. The road and bay shaders project the reflection and perturb it with aggregate roughness, water depth, moving waves and rain rings.
4. The sky integrates a wind-advected 3D cloud density field. The HDR scene includes shadowed atmospheric scattering, local light pools, night headlamp beams, rain and tyre spray. Bloom, tone mapping and a short depth-reprojected shutter finish the frame.
5. Auto quality adjusts internal resolution before the frame is drawn so that changing the canvas size preserves the completed image. The road reflection, exit surface and bloom use smaller buffers. Full-scene multisampling, partial probe updates, instancing and visibility ranges keep the work bounded.

These are real-time approximations. Objects outside a screen-space refraction buffer use probe or thickness estimates. The mirror is planar. Elevated and curved tracks sample the probe. Moving lights and contact shadows are approximated. The driving and jelly models are designed for responsive play. The specifications are fictional, and springs approximate how jelly deforms.

The rain implementation adapts the Blockcities weather editor from `weather.html`, `src/render/rain.ts` and `src/render/puddle-field.ts`. The game samples an asphalt height field and a grid of deeper pools in `src/game/puddles.ts` and `src/render/surface-water.wgsl`. Low spots fill first. Their boundaries follow the asphalt grain, and rough, raised areas scatter the reflected light. On the raised track water runs off steep sections, and tunnels shelter the deck. Each moving tyre emits a sheet with its own launch velocity. The vertices travel under gravity and drag, with foam, mist, discrete droplets and fading ripples on the road.

The windscreen port in `src/render/glass.wgsl` uses clinging drops, moving columns and wet trails. Each blade's pivot, throw and crank phase determine the last time it passed over a point. Water builds up again after the sweep. The same crank drives the animated arms and the wiper sound.

## Sound

`src/audio/motor.js` runs sample by sample on the audio thread. Crank angle drives four-stroke valve events. A slider-crank volume model, adiabatic expansion and compressible flow through an effective valve opening drive pressure pulses through unequal exhaust primaries. Delayed pipe reflections and damped resonances colour the intake and tailpipes. Turbo bypass, residual charge on lift-off, gear noise, tyre wash and rain have separate paths.

Boba Jet has a separate turbo inline-four with a 6,950 rpm redline. The centre pipe runs straight from the collector, so its pressure waves arrive earlier than the two side branches. A separate instance handles a nearby Jet.

The opposing engine uses an interpolated propagation delay, accounting for the source position when the sound left the exhaust, stereo ear spacing and partial wall occlusion. Early reflections use the distances to the two sides of the street. Trains excite deck and rail resonances at the bogie spacing of the rendered models. This is a reduced-order acoustic model, tuned using signal and integration tests. No engine recordings are played.

Cabin mode changes the engine filter and adds direct drops, rubber and linkage noise. The cover function for the Orbit Hotel and the Midnight tube also fades the rain and blends the engine into a separate tunnel reverberator.

Jelly FM uses two local media elements, crossfades, per-song loudness trims and a separate music fader. A shuffle bag draws every driving track before a repeat. Julian Harris wrote the seven driving tracks and the menu, starting line and finish cues. The garage cue preloads before the WebGPU scene is built. The first user gesture unlocks the audio context, subject to the saved music and mute settings. The Worker and portable server support byte ranges for seeking. The game waits for a user gesture on browsers that block playback.

## Tag

[Tag](../src/game/tag.ts) shares its 180-second clock, bumper checks and three-second tag-back protection between solo play and the room. The [Tag pilots](../src/game/tag-pilot.ts) plan intercepts and escape routes using the Free Roam street graph. Street contact uses the same three circles as the car collision solver. [Six barriers](../src/game/tag.ts) close the outbound ramps during Whole city Tag. Mochi Mall only uses the same shop geometry, closes all four mall doors, and limits the grid and AI to the indoor aisles. Candyworks uses a separate graph of production aisles on the same map. The Worker checks street poses against the selected area. The host sets the area before readying up. A change clears all ready checks. The [city pickup layout](../src/game/pickups.ts) is independent of the selected race course. Players and rivals each start empty and get their own 30-second refill timers.

The Worker compares overlapping sections of timestamped pose histories to catch fast passes between updates. Both drivers see a three-second countdown. Even a late packet must describe a fresh contact after the countdown for a tag-back to count. It checks the chaser’s Ice Blast timer at the moment the bumpers meet. A frozen chaser keeps IT. That contact still counts as a touch, so remaining against a runner through thaw cannot score a tag. The 2.5 seconds of protection from another blast do not block tagging. Clients send their usual steering and position packets. Only the room can change the chaser. A Durable Object alarm ends the game even if both clients are idle. The final chaser loses, so the room has no single race winner. A rematch resets the clock, contact history and tag counts while retaining the last chaser.

## Online races for two to four players

[RaceTiming](../src/game/timing.ts) records the first time a driver passes each five-metre interval of course progress. When the winner finishes, it interpolates the winning run at each rival’s position. The resulting seconds and metres are fixed at that instant, even if a solo player finishes later. Forks use the same progress scale as scoring. The room computes all multiplayer gaps once from validated gates and the latest positions. Rematches clear the gaps and splits.

Each six-digit code identifies a Cloudflare Durable Object bound as `ROOMS`. The UI groups the digits in threes. Both `/012345` and `/012-345` load the same game and resolve to the same object. Old `?room=` links still work. The host requests a fresh code and retries on a collision. Guests entering an unknown numeric code return to the entry form. Codes are shareable identifiers. Anyone with the code can join an open lobby.

The object stores the game mode, circuit, lap count, pace, weather and lighting for a future visit. Older codes open races and a missing lap count defaults to one. WebSocket attachments preserve each live connection’s slot and public room state across hibernation. A separate, short-lived match record protects every driver if all sockets disappear. The browser stores its six most recent rooms, including the local name, car and other driver names, under `jellyracer.rooms.v1`. Removing a recent entry affects only that browser.

A Free Roam room uses the same invitation, minimum group size and private reconnect tickets. It starts immediately at the city grid. Drivers may join after the start. Only ready seats appear on the road. Joining or leaving changes the active chassis in `Game.syncGrid()` without changing the clock, inventories or pinned routes of other drivers. A dropped connection reserves its place for five minutes. After that a new driver can take the seat if the room is full. The last connected driver can stay on the road. After everyone explicitly leaves, the code opens a new lobby in the same mode.

Each driver can choose a different route in Free Roam. Elevated road poses always include the physical road ID, including the three separate railway surfaces. The Worker ignores gate claims and skips the race order. The power-up layout covers all districts, with a 30-second refill per driver. The room saves the expiry times with each driver’s inventory. Test live joins, phone controls, map labels and reuse of empty rooms with `node scripts/friends-roam.mjs` against the local Worker.

The circuit selector sets one to ten continuous laps. Each car sends a cumulative gate count and its distance within the current lap. The Worker checks crossings in order through the last gate of the final lap. Gate zero of a new lap follows the last gate of the previous lap with no change of race clock or driver state. Solo records store the splits for the quickest completed lap. The game awards trophies only at the final result.

The host sets the minimum grid size from two to four. The server checks driver names and schedules the start 3.5 seconds ahead when every connected driver is ready and the minimum is met. A race in progress is closed to new entries. The host role passes to another driver on disconnect. Rematch reuses the connection, code and selections. Each car returns to the grid with a full nitro tank and empty power-up slots.

Each round assigns a new private ticket to each tab. The browser retains its own ticket in memory and session storage, and presents it in the WebSocket handshake. The share link, public roster and Recent games contain no tickets. On a transient disconnect the browser continues simulating the same car while it retries. The **Retry now** button and browser online event can retry sooner. A page reload uses the private recovery packet to restore the last reported chassis position, gate splits, inventory, refill timers and nitro recharge deadline. Peers brake a car after 400 ms without a pose. A disconnected player cannot block a finish or a rematch once the required grid size is met.

The Durable Object saves a match checkpoint when a round starts, a driver joins or disconnects, a gate is crossed, IT changes, inventory changes or the game ends. It also samples motion at 15-second intervals as a fallback for sudden Worker loss. Gate, retirement and power events carry per-seat sequence numbers. The tab keeps unconfirmed events, reconciles the last receipt on rejoin and resends outstanding events in order. The room ignores repeats. If all connections vanish, tickets can still reclaim the same match for five minutes. The room alarm handles both expiry and the original Tag buzzer. Explicit Leave and rematch invalidate the relevant tickets immediately.

Each browser simulates its own car, estimates the server clock with round trips and publishes motion at about 20 Hz, plus immediate gate crossings. Each peer predicts up to three opponents independently. On a loop it uses track distance and local angles. During a fall it follows world coordinates. Every car has its own shell, suspension, nitro, spray, lights and map marker. A driver sends a normalised boost level. Peers apply the selected car’s multiplier and the Worker checks the speed against the same car’s boosted limit on the elevated circuit. The nearest rival supplies the spatial engine channel.

The Worker validates ordered crossings and compares progress at a common time. At 200 km/h a car covers 2.8 metres in the 50 ms between updates. Using a common time stops that delay from favouring a more recent packet. Positions hold for differences below 30 cm. The first valid final crossing received by the room wins. A Pro edge departure removes that driver from the running order and allows them to watch the remaining drivers. These are friendly races with client-side physics.

Power actions carry the car pose and race start time. The room checks the active grid, race clock, pose, current gate and available charges. It confirms pickup proximity before updating the driver's socket attachment. Only a spent charge is relayed to the other drivers. They place the slick at the original position and adjust effect timers for transit time.

## Deployment

Cloudflare serves [Jellyracer](https://jellyracer.away.software/) from the `jellyracer` Worker and its static assets. Its alternate address is [jellyracer.julian-harris.workers.dev](https://jellyracer.julian-harris.workers.dev/). The deployment uses the same Vite and Wrangler workflow as Jellyland. Cloudflare manages the DNS record and TLS certificate through the Worker's custom domain. Records, preferences and collected stars stay in the browser.

Run `npm ci` with Node.js 24. To test the Worker locally, run `npm run build` and then `npm run stack`. Open [the local Worker](http://127.0.0.1:8787/).

The **Source code** link in Settings and the portable game guide point to the GitHub tag `v<version>` from `package.json`. Before publishing a build, push the matching source commit and tag. For example, version `1.10.4` uses `v1.10.4`. Give each changed build a fresh version so existing players can still get the source for their copy. Vite includes the root license and notices in the game as `LICENSE.txt` and `NOTICE.txt`.

| Command | Purpose |
| --- | --- |
| `npm run deploy -- --dry-run` | Run the tests, build the game and check Wrangler's bundle without uploading |
| `npm run deploy` | Publish using the Cloudflare account that manages `away.software`, then verify the public site |
| `npm run verify:deploy` | Recheck the HTTP redirect, production version, build fingerprint, both invite formats and every file in `dist/` over HTTPS on both public hosts |

Use `npx wrangler login` if the machine needs Cloudflare access. The deploy script generates `worker/wrangler.production.toml` and records successful uploads in `deploys.csv`. The [health endpoint](https://jellyracer.away.software/api/health) returns the release timestamp, version and a fingerprint derived from the Worker source, base configuration and built files.

When attaching a new domain, publish before looking up the hostname. A resolver can [cache an earlier missing record](https://developers.cloudflare.com/dns/troubleshooting/dns-issues/#newly-created-record-still-does-not-resolve). If verification fails after an upload, rerun `npm run verify:deploy` with the same build to check the normal DNS and HTTPS path without another upload.

## Verification

Use Node.js 24. Browser tests use the installed Google Chrome through `playwright-core`, with a hardware WebGPU adapter. The browser, traffic and timed race suites start and close their own preview. The mobile and room scripts require a running Worker. Set `URL` to override the default of `http://127.0.0.1:8787/`.

| Command | Coverage |
| --- | --- |
| `npm run check` | Strict TypeScript check |
| `npm run format:check` | Source formatting |
| `npm test` | Physics, collisions, walkers, routes, weather, records, pressure pulses, stereo propagation, worklet stability and Worker request handling |
| `npm run test:browser` | Production UI, WebGPU failures, adaptive resolution, keyboard, touch and controller emulation, audio, photo export, weather, wipers, scenery, Skyline Rush, loop recovery, map and records. Includes the Chrome checks below |
| `node scripts/startup.mjs` | Tap while the app script or city models are delayed. Confirm the garage music starts under Chrome’s media activation rules. Set `WEBKIT=1` to repeat in WebKit |
| `node scripts/carousel.mjs` | Swipe through circuit previews in both directions, select a difficulty and test Tab, E and their touch equivalents |
| `node scripts/records.mjs` | Win all eight races, follow each next-circuit prompt, check the results on small screens and verify trophies and split times after reload |
| `node scripts/cursor.mjs` | Check the pointer during free roam, countdown, racing, mouse movement, inactivity, pause, photo mode, route guidance and results. Use `WEBKIT=1` to repeat in WebKit |
| `node scripts/splashdown.mjs` | Miss the Skyline jump, check one splash, inspect the HDR image, and verify recovery and wake cleanup. Try `MAP=candyworks` or `MAP=tower`, with `TOUCH=1` for portrait. Frames go in `.work/splashdown/shots` |
| `node scripts/puddles.mjs` | Drive the same line twice with different water levels and check tyre contact and visible splash particles |
| `node scripts/factory.mjs` | Host Candyworks Tag on a local Worker with desktop and touch clients. Tip a stack, interrupt the connection, hit the same blockade, jump the vat and transfer IT. |
| `node scripts/candyworks.mjs` | Drive both conveyors in WebGPU and check steering, belt speed, merges and all 15 gates. Use `TOUCH=1` for two simultaneous touches on Gas and steering. Use `LINE=mint` or `LINE=pink` for one run. |
| `SWEEP=1 node scripts/candyworks.mjs` | Read the HDR scene at every simulated 60 Hz frame from 230 m before the factory to 90 m beyond the exit. Check both lines and the finish screen |
| `SWIFTSHADER=1 node scripts/candyworks.mjs` | Run the shorter graphics regression on Chrome’s software WebGPU adapter. The test checks the adapter identity and uses the same game shaders as hardware |
| `COURSE=2 LAP=1 LAPS=2 node scripts/party.mjs` | Run four clients over two laps against the local Worker. Check that every client sees the same two drivers on each belt. |
| `node scripts/mall.mjs` | Complete all 11 Mall Chase gates in rain at sunrise. Check impacts, door crossings, automatic wipers and shop lighting |
| `NIGHT=1 node scripts/mall.mjs` | Check both rows of illuminated shops in the entrance and north galleries before bloom. Add `COCKPIT=1 TOUCH=1` for a phone-sized cockpit run |
| `node scripts/rejoin.mjs` | Recover from a wrong turn, a missed gate and a missed ramp. Check 3,186 paths from 59 junctions against the buildings and solid street props |
| `node scripts/radio.mjs` | Measure decoded audio on both decks through every race state, shuffle, mute and reload. Set `WEBKIT=1` for a separate WebKit run |
| `npm run test:traffic` | Clean laps, digital inputs, difficulty combinations, 128 companion trips and 172 accelerated races with city obstacles |
| `npm run test:races` | Eight real-time browser races with frame timing, gate screenshots and a rematch check |
| `npm run test:performance` | Measure night rain on the city streets, in Nova City, in the cockpit and at Candyworks. Repeat the Skyline chase with frame limiting disabled |
| `npm run test:all` | Unit and browser suites, including traffic and real-time races |
| `node scripts/nitro.mjs` | Four cars, both boost profiles, camera response, cooldown, pause, held keys, both Shift keys and release of one while holding the other |
| `node scripts/rivals.mjs` | Race all three AI drivers through eight circuits in rain, then compare their finish times on Cruise, Sport and Pro. Set `CAR=1` through `CAR=4` to reserve a car, `WEATHER=3` for clear weather or `COURSE=0` through `COURSE=7` to run one circuit. |
| `PACE=1.68 node scripts/competition.mjs` | Test a driver using nitro and collected glue in every car on both central street courses and Sugar Rush. Compare circuits at all difficulties |
| `node scripts/solo-grid.mjs` | Four unique cars, seven viewport sizes, live placings, a two-lap AI win, results order and a clean rematch and Pro eliminations |
| `node scripts/rounds.mjs` | Three continuous laps, split times, a single podium and the saved lap selector |
| `node scripts/mirror.mjs` | Compare rear-view pixels for bottles, slicks, glue and smoke on desktop and touch layouts |
| `node scripts/reconnect.mjs` | Disconnect and reload both WebGPU clients, check gate replay and pickup use, then leave deliberately. Set `MODE=tag`, `MODE=mall` or `MODE=roam` to test other rooms |
| `node scripts/live-tabs.mjs` | Switch and freeze a real Chrome tab with a second WebSocket driver, then verify reconnection, the race clock and controls. Use the local Worker on port 8787 |
| `node scripts/laps-online.mjs` | Race four simulated drivers through two laps on the Worker, check the leader change and rematch in the same room |
| `npm run test:online` | Run with the local Worker on port 8787. Exercise the lobby, two touch clients, four drivers, typed codes, direct links, a rematch and recent games |
| `LAP=1 node scripts/party.mjs` | Four WebGPU clients race through a full lap and compare results before a rematch |
| `COURSE=3 LAP=1 node scripts/party.mjs` | Check each of the four cars on each client during a loop inversion and tunnel traversal |
| `COURSE=5 LAP=1 node scripts/party.mjs` | Follow all four cars from the Spire roof into the underpass |
| `COURSE=6 LAP=1 node scripts/party.mjs` | Check every driver's elevation on Sundew Bridge and Windmill Ridge on all four clients |
| `COURSE=5 WIDE=1 VERTICAL=1 node scripts/skyline.mjs` | Capture the tunnel mouth and city merge from the wide portrait camera |
| `COURSE=6 COCKPIT=1 LIGHT=1 RAIN=2 node scripts/skyline.mjs` | Check the full country course in heavy rain from the cockpit |
| `node scripts/alpine.mjs` | Inspect the Alpine Escape climb, hairpins, snow, night driving and valley views |
| `node scripts/powers.mjs` | Drive through a refill, trigger all three powers and inspect oil, smoke, the cockpit and the results screen |
| `COURSE=7 LAP=1 node scripts/party.mjs` | Race four cars over the mountain and check that each client sees all three powers on Skyline Vista |
| `COURSE=7 CAR=2 NAME=alpine-run node scripts/race.mjs` | Race all three rivals over the pass and verify all 27 gates |
| `COURSE=6 node scripts/sections.mjs` | Measure GPU queue time, draw calls and triangle counts at fixed stations with an uncapped browser |
| `npm run soundcheck` | Ten-second stereo WAV renders of all four engines in `captures/audio/` |
| `npm run handling` | Standing start, peak slip and braking distance in the dry and wet |
| `npm run pack:game` | Local game package in `captures/Jellyracer.zip` with a Node.js server |
| `npm run test:package` | Extract and compare the package, then verify local loading, first-gesture music, the carousel, camera, wipers, a pickup and a saved star with a keyboard and simulated touch |
| `node scripts/mobile.mjs` | Chrome touch layouts, lobby selection and readiness, permission handling, motion calibration and multi-touch input |
| `WEBKIT=1 node scripts/mobile.mjs` | WebKit layout and motion cases, with a local Playwright WebKit browser |
| `node scripts/friends-touch.mjs` | Pair 568 × 320 and 320 × 568 touch browsers in a room. Check the countdown, cockpit, wipers and both position displays as the drivers pass one another twice |
| `COURSE=3 LAP=1 node scripts/friends.mjs` | Two WebGPU clients, live room, name checks, start, gates, inversions, results, rematch and disconnect |
| `COURSE=3 OFF=1 node scripts/friends.mjs` | A Pro driver leaves the track and both clients receive the result |
| `COURSE=2 OFF=1 node scripts/friends.mjs` | Both players see a fall on the first unguarded Sugar Rush bend, agree on the DNF and start a rematch |
| `FALL=1 node scripts/skyline.mjs` | Deliberate loss of loop speed, impact, bounce and automatic righting |
| `npm run reel` | [Render the two social edits](showreel.md) |
| `npm run test:reel` | Validate the shots, audio, dimensions, timecodes and covers of both exports |
| `npm run reel:short` | Produce and test the 14.67 s edits from the full-resolution shots |
| `npm run pack:reel` | Verify and bundle all four videos, covers, captions, post text and the offline preview, then test the extracted kit in Chrome |
| `npm run pack:source` | Package project sources, music, generated models and the recorded test drives |

The handling test uses the grid, a one-second settling period and constant surface water settings of zero and one. It applies full throttle until the car first reaches 100 km/h, then holds the brakes to 0.35 m/s, where the shared pedal can engage reverse. Timing resolution is 1/120 s. The test omits traffic and reaction time. All four cars use the same driving model.

The real-time race harness supplies controls to the player's car using a second driver. Both cars pass through the normal simulation, crowd and weather systems. The map and records tests accelerate or isolate parts of the scene for repeatability. Results in `captures/` are ignored by version control.

The companion test keeps the player parked while Mochi drives, places the player on the star after Mochi arrives and watches the return to the circuit. It checks that the player car moves less than 10 cm from either parked position. Test multiple starting positions by setting `DELAY` in seconds before running `node scripts/meet.mjs`. Set `CANCEL=1` to have the player cancel the destination instead of collecting it.

The separate package test uses the system `zip` and `unzip` commands. Fresh desktop and touch contexts reject non-local game requests and check the actual output of the AudioWorklet. The portable server marks its garage so an explicit online selection opens the public game in a separate tab. Only the room identifier goes into the friend's URL.

Mobile tests use 13 browser sizes from 320 × 568 to 1024 × 768 and cover both orientations. The input harness simulates motion events and permission responses. A separate iOS simulator run checked layout, but the simulator could not supply a WebGPU adapter. Physical phone performance, accelerometer response and controller vibration remain hardware checks.

### Live multiplayer checks

Four independent Chrome sessions raced Alpine Escape on Pro on the local Cloudflare Worker. Each saw all four cars cross Sundew Bridge and climb above 440 m. All four registered glue, oil and smoke on Skyline Vista, then agreed on the finishing order and the winning time of 6:05.550.

For Meadow Run, four separate Chrome sessions raced on the local Cloudflare Worker using all four cars. Each session saw all four cars cross Sundew Bridge and climb Windmill Ridge. The clients agreed on the order and finishing time of 1:52.214. The same room accepted a rematch, two departures and a new three-driver race after reload. The fixed-input timing test in `tests/multiplayer.test.ts` compares a 60 Hz frame schedule with 12, 8, 5 and 4 Hz schedules for the same start, nitro and gate crossing.

Independent Chrome sessions connected to the public 1.6.0 Worker, build `78138d51973daaab`. The tests used WebSockets and separate scripted inputs on one Mac. They exercise the deployed room and client code. The results do not measure long-distance latency.

| Scenario | Result |
| --- | --- |
| Four cars on Neon Loop | Nova won in 1:16.393. All four browsers agreed on the time and order of Nova, Sora, Kai and Mira. |
| Four cars on Skyline Rush | Nova won in 1:46.481. All four browsers reported all four cars inverted and in tunnel cover during the race. Each received the same order and checkpoint totals. |
| Four identical cars on Skyline Rush | The fourth seat passed the field with nitro. Every browser agreed on the winner after the other three reported Pro departures. The group rematched and the grid dropped from four to three to two as drivers left. |
| Reopening a room | After all drivers left, a new browser opened the shared link. The first host returned through Recent games with their original name and car. The room kept Skyline Rush on Pro and respected a new minimum of three drivers. |
| Skyline Rush with Nova and Sora | Nova won in 1:47.574. Each client followed both the local and remote car upside down. |
| Pro edge departure | Nova launched the race from the carousel and left the track at 24.238 seconds. Sora won. Both drivers rejoined the grid for a rematch. |
| Two touch layouts | The position displays went from 1st and 2nd to 2nd and 1st and back again. The portrait driver switched to the cockpit and used the wipers. |

To repeat these checks against the hosted game, run the following commands one at a time.

```sh
URL=https://jellyracer.away.software/ npm run test:online
URL=https://jellyracer.away.software/ LAP=1 node scripts/party.mjs
URL=https://jellyracer.away.software/ COURSE=3 LAP=1 node scripts/party.mjs
URL=https://jellyracer.away.software/ COURSE=3 LAP=1 node scripts/friends.mjs
URL=https://jellyracer.away.software/ COURSE=3 OFF=1 node scripts/friends.mjs
```

### Capturing a drive

To make fresh captures, start a local server and set `URL` to its address. The two video scripts require FFmpeg with H.264 support. `scripts/rebound.mjs` sets up a head-on approach, coasts both cars and records one 120 Hz simulation step per 30 fps video frame. `scripts/driveclip.mjs` drives the Ramune with scripted inputs and captures the WebGPU frame and HUD at fixed 60 Hz intervals. It sends the captured worklet messages to the same pressure model for 800 stereo samples per frame. Both recordings use controlled starting conditions. They are independent of the real-time performance measurements.

```sh
export URL=http://127.0.0.1:5173
node scripts/gallery.mjs
node scripts/profile.mjs
node scripts/throughput.mjs
VSYNC=1 SECONDS_TO_RUN=22 node scripts/throughput.mjs
node scripts/rebound.mjs
node scripts/driveclip.mjs
DRIFT=1 node scripts/driveclip.mjs
DETOUR=1 node scripts/driveclip.mjs
```

The rally recording starts on the grid with Jelly FM and switches to the dashboard between seconds five and nine. Its mix uses the in-game faders at 37% game sound and 96% music. `TRACK` selects the first song after the start cue and defaults to Limelight. Normal races shuffle the playlist. The drift recording uses normal keyboard events with the crowd clock set to 20 seconds before starting. It runs eight seconds from the grid at 60 frames per second. The verification checks that the Sakura slides for more than 18 metres, bumps a resident, regains grip and accelerates past 100 km/h along the exit street.

The 22.6-second detour recording follows a Ramune RS from the garage through circuit selection and the first gate of Neon Loop. It uses the Pro setting, plays **Lounge** by Julian Harris, changes the weather to Rain and switches to the cockpit before operating the wipers. The driver deliberately misses the turn. The recording checks that the cyan recovery prompt appears, resets through the R key and crosses the correct gate. The output is `captures/detour/detour.mp4` at 1920 × 1080 and 60 fps.

## Measurements

### Candyworks production floor in 1.23.0

All 144 [AI laps](../scripts/rivals.mjs) finished without a recovery. Each driver got faster with every difficulty step. Each row includes all four player car choices, all four weather settings and the three rivals.

| Difficulty | Laps | Finish range in seconds | Peak km/h including nitro |
| --- | ---: | ---: | ---: |
| Cruise | 48 | 179.22–195.23 | 455 |
| Sport | 48 | 150.87–165.57 | 494 |
| Pro | 48 | 114.19–125.86 | 542 |

On an Apple M2, headless Chrome rendered the Ramune RS in heavy night rain at 1881 × 1222 with three rivals and audio active. The 32-second VSync run started 28 seconds into the race. It averaged **59.97 FPS** with 16.6 ms median and 18.5 ms 95th-percentile frame times. A separate 23-second run with frame limiting off averaged **70.51 FPS** with a 30.1 ms 95th percentile. These figures describe this machine and this stretch of the course.

The [rendering check](../scripts/candyworks.mjs) sampled 5,523 frames on the two approaches through the hall and both belts. All scene channels stayed within the HDR limits. The [four-player check](../scripts/party.mjs) confirmed that every screen saw two cars on each belt and agreed on the finish order and gaps.

To repeat the performance run and the rendering check, start the local Worker with `npm run stack` after building the game. Keep screenshots and measurements in the ignored working directory.

```sh
mkdir -p .work/check
URL=http://127.0.0.1:8787/ COURSE=2 VSYNC=1 START_TIME=28 SECONDS_TO_RUN=32 OUT=.work/check/floor.json node scripts/throughput.mjs
URL=http://127.0.0.1:8787/ SWEEP=1 RAIN=2 W=960 H=540 ONLY=entry,packing,storage,arm,belt,lift,choice OUT=.work/check/conveyors node scripts/candyworks.mjs
```

### Sugar Rush at Candyworks in 1.17.0

[The clearance test](../tests/candy-clearance.test.mjs) checks the factory triangles and both ramp foundations against 1,670 overlapping boxes along the two lines. Each box follows the road banking and spans 16.4 m across the road, from 12 cm above the surface to 5.9 m above it. The test includes the moving sweets, bubbles and chefs at three sample times.

Each row below covers 12 AI laps. The player’s four car choices leave different cars for Mochi, Tora and Sumi. For example, `CAR=1 WEATHER=2 COURSE=2 node scripts/rivals.mjs` reserves the Sakura GT and tests all three difficulty levels in rain. The player stays off the racing line.

| Conditions | Difficulty | Finish range in seconds | Peak km/h | Bottles collected | Nitro tanks spent |
| --- | --- | ---: | ---: | ---: | ---: |
| Rain | Cruise | 146.39–156.49 | 392 | 84 | 12 |
| Rain | Sport | 125.38–134.48 | 419 | 66 | 9 |
| Rain | Pro | 93.31–100.73 | 490 | 54 | 12 |
| Clear | Cruise | 145.69–156.92 | 394 | 84 | 8 |
| Clear | Sport | 124.83–132.31 | 425 | 62 | 12 |
| Clear | Pro | 91.58–101.65 | 498 | 53 | 12 |

All 72 laps finished without a recovery. Every driver improved from Cruise to Sport and again from Sport to Pro in the same car and weather. The [Free Roam drive](../scripts/shared-city.mjs) covered 32.3 km in one continuous trip through the mall and all five outer districts.

A 26.02 s WebGPU run on an Apple M2 averaged **59.87 FPS** at night in heavy rain. Headless Chrome rendered 1,558 frames with VSync, the radio, engine sound and three rivals active. The median frame interval was 16.6 ms and the 95th percentile was 18.9 ms. Automatic quality varied the render size from 1777 × 1155 to 1881 × 1222. The 1280 × 832 browser viewport used a device pixel ratio of 2. This run covers the approach, both sides of the fork in view and the merge. Other devices and workloads will differ.

To repeat with a local production preview, run

```sh
URL=http://127.0.0.1:5173/ COURSE=2 VSYNC=1 SECONDS_TO_RUN=26 node scripts/throughput.mjs
URL=http://127.0.0.1:5173/ COCKPIT=1 RAIN=2 TOUCH=1 node scripts/candyworks.mjs
```

### Shared city in 1.16.0

The WebGPU renderer tracks pending frames using `GPUQueue.onSubmittedWorkDone()`. When three draws are outstanding, it can skip a refresh to keep the displayed pose close to the current steering input. It still draws when the scene changes, the viewport changes or 66 ms elapse. Offline captures run on their own clock.

One run of `npm run test:performance` on Apple M2 in headless Chrome produced the following 25-second samples. The Ramune RS raced in heavy rain at night with sound enabled. The display-synchronised samples used 1881 × 1222 pixels. The uncapped run used adaptive resolution. The harness drains the GPU queue at the start and end. The last column is the absolute difference between game time and wall time over the sample.

| Course and view | Mean FPS | 95th percentile frame | Clock difference |
| --- | ---: | ---: | ---: |
| Neon Loop, chase | 59.94 | 17.7 ms | 7.8 ms |
| Skyline Rush, chase | 60.00 | 17.7 ms | 1.7 ms |
| Skyline Rush, cockpit | 60.00 | 18.0 ms | 2.1 ms |
| Skyline Rush, chase, uncapped | 73.68 | 20.6 ms | 17.3 ms |

Frame rates depend on the GPU, resolution and other workloads. The 27 km Free roam integration test runs independently of the rendering benchmark. It drives the four outer roads in a single session, checks the junctions and returns to the city without resetting the car.

### Rivals on the shared roads in 1.16.0

For each car choice, `scripts/rivals.mjs` ran all eight courses on Cruise, Sport and Pro in Rain and After rain. The test parked the player clear of the start and timed the three rivals against one another. All 576 rival entries finished the 192 races. Every driver improved at both difficulty steps for the same car choice, weather and course. Median lap times fell by 11.1% from Cruise to Sport and by 25.4% from Sport to Pro, measured across matched runs.

The field picked up 4,702 bottles and used 1,763 nitro tanks. All drivers collected at least one bottle in each run. One Sport entry on Skyline Rush completed the lap without using nitro. One Pro entry on Mall Chase needed a checkpoint recovery. The highest speed was 596 km/h.

```sh
for car in 1 2 3 4; do
  for weather in 2 1; do
    CAR=$car WEATHER=$weather node scripts/rivals.mjs
  done
done
```

### Solo pace in 1.15.1

`CAR=1 WEATHER=2 COURSE=0 node scripts/rivals.mjs` parks the Sakura GT clear of the grid. Each line shows race times in seconds and three telemetry columns. Each column lists recoveries, seconds in a fall, peak km/h without and with boost, seconds at 200 km/h or more, bottles collected, nitro tanks spent and the kinds of power-up used. The simulation runs the real suspension, collisions, weather, crowd and controller for each rival.

| Wet Neon Loop | Cruise | Sport | Pro |
| --- | ---: | ---: | ---: |
| Mochi | 88.18 s | 70.77 s | 47.41 s |
| Tora | 83.81 s | 75.05 s | 46.93 s |
| Sumi | 87.22 s | 77.18 s | 52.31 s |

In this Sport run, the three drivers collected seven, seven and five bottles and spent two tanks each. Peak speeds were 260, 243 and 265 km/h. On Skyline Rush in Pro, Sumi reached 595 km/h in the Boba Jet. The results screen measures each car’s peak from its simulated velocity, including the player’s car. Traffic and conditions affect these results.

### Solo field in 1.15.0

The three rivals raced each other on all eight circuits with the test car parked clear of the finish. The test reserved each of the four models for the player in turn and used the Rain and Clear presets. This produced 192 races and 576 AI finishes. All three drivers improved on both difficulty steps in every combination. No rival needed a checkpoint recovery in these runs.

| AI lap time on Neon Loop in rain, with the Sakura GT reserved | Cruise | Sport | Pro |
| --- | ---: | ---: | ---: |
| Mochi | 109.32 s | 88.63 s | 76.35 s |
| Tora | 122.42 s | 98.45 s | 85.81 s |
| Sumi | 117.69 s | 93.62 s | 82.13 s |

Across the full set, the median reduction in lap time was 17.8% from Cruise to Sport and 13.3% from Sport to Pro. Each comparison holds the driver, player car, circuit and weather preset constant. Repeat a combination with `CAR=1 COURSE=0 WEATHER=2 node scripts/rivals.mjs`.

In another 108 races, a scripted player took part using all four cars on Neon Loop, Harbour Run and Sugar Rush. The pace value scales the test driver’s target speeds. The script uses no nitro or items. The table counts wins out of 12 races per cell. It measures how the opponents respond to difficulty in a repeatable scenario. A human driver can choose different lines, use nitro and time power-ups.

| Player pace | Cruise | Sport | Pro |
| --- | ---: | ---: | ---: |
| 0.87 | 12 | 9 | 0 |
| 0.91 | 12 | 11 | 0 |
| 1.00 | 12 | 12 | 2 |

A separate real-time run used `COURSE=1 CAR=1 LIGHTING=3 node scripts/race.mjs` in headless Chrome on an Apple M2. The Sakura GT completed all nine Harbour Run gates in 108.49 seconds on Sport with all three rivals racing. The browser recorded 6,508 frames at 59.99 FPS, with a 16.8 ms 99th percentile frame interval. Adaptive rendering ended the race at 1,881 × 1,222 pixels. Other machines, browsers and weather conditions will vary.

### Alpine Escape

In a 15-second test on Apple M2, the Ramune RS activated all three power-ups six seconds into a night race in heavy rain. Headless Chrome rendered 900 frames in 15.014 seconds at 1881 × 1222 with audio enabled. The mean was 59.95 FPS. Frame intervals were 17.8 ms at the 95th percentile and 18.6 ms at the 99th percentile.

```sh
URL=http://127.0.0.1:5173/ VSYNC=1 POWERS=1 COURSE=7 START_TIME=6 SECONDS_TO_RUN=15 node scripts/throughput.mjs
```

On a local 1.12.0 build, the Ramune RS completed all 27 gates in 369.725 seconds with no barrier hits. The test used headless Chrome on Apple M2 with a 1280 × 832 viewport at 2×, automatic render resolution, dynamic weather, sound and an AI rival. The final buffers measured 1881 × 1222 pixels. Across 22,182 animation callbacks the mean rate was 60.00 FPS, the 95th percentile interval was 16.7 ms and the 99th percentile was 16.8 ms. This measures the browser callback rate on one machine.

```sh
URL=http://127.0.0.1:5173/ COURSE=7 LIGHTING=3 CAR=2 NAME=alpine-run node scripts/race.mjs
```

### Meadow Run

At 1,840 m on Meadow Run, each car coasted for 0.3 seconds on dry asphalt, then repeated the test with two tyres in the grass. At 190.8 km/h the grass cost an extra 13.8–16.1 km/h across the four cars. At 79.2 km/h it cost an extra 1.1–3.1 km/h. The test in `tests/valley.test.ts` covers both sides of the road and checks that the bridge stays clear of the effect.

On the Apple M2, `scripts/sections.mjs` measured the same ten fixed views at 1280 × 832 before and after the scenery changes in 1.10.2. The camera follows the Ramune RS in midday light. Each sample includes the road reflection where it is visible. The harness waits for the GPU every four frames. These measurements cover rendering only. They exclude physics, audio and the HUD.

| Position along the course | Draw calls before | Draw calls after | Triangles before | Triangles after |
| --- | ---: | ---: | ---: | ---: |
| City grid, 14 m | 426 | 215 | 4.26 million | 3.06 million |
| Sundew Bridge, 480 m | 520 | 210 | 2.98 million | 1.63 million |
| Blossom Bend, 820 m | 246 | 152 | 1.70 million | 1.32 million |
| Orchard Rise, 1,210 m | 242 | 99 | 1.16 million | 595,000 |
| Windmill Ridge, 1,820 m | 222 | 91 | 1.06 million | 524,000 |

In a separate heavy-rain driving test, the Ramune crossed Sundew Bridge at night with the AI, sound and HUD active. With Chrome's frame limiter disabled, the public 1.10.2 build completed 1,108 frames in 17.10 seconds. Auto quality stepped from 1241 × 806 up to 1380 × 897. The average throughput was 64.8 frames per second. The median frame interval was 14.6 ms and the 95th percentile was 22.2 ms. A separate run of the local candidate reached 104.8 frames per second. Load and power conditions varied. On battery the same browser limited animation callbacks to 30 Hz even on an empty page. The uncapped test measures how fast the loop can run. It cannot establish a sustained 60 Hz presentation rate.

To repeat, run these commands separately with the production preview on port 5173.

```sh
URL=http://127.0.0.1:5173/ COURSE=6 COUNT=40 node scripts/sections.mjs
URL=http://127.0.0.1:5173/ COURSE=6 START_TIME=5 SECONDS_TO_RUN=17 VSYNC=0 OUT=captures/valley-throughput.json node scripts/throughput.mjs
```

### Earlier city circuits

Four real-time races on 1.6.0 used a MacBook Air with Apple M2 graphics. Headless Chrome ran at 60 Hz with a 1280 × 832 browser viewport and a 2× device pixel ratio. Auto quality adjusted the render resolution. At the finish the buffers measured 1881 × 1222 pixels. Sound, dynamic weather, walkers, reflections, the AI opponent and the HUD were active.

| Car and circuit | Lighting | Finish | Gates | Frames | Mean FPS | 99th percentile frame interval |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Sakura GT · Neon Loop | Sunset | 1:19.292 | 9/9 | 4,756 | 59.98 | 16.8 ms |
| Ramune RS · Harbour Run | Moonlight | 1:47.108 | 9/9 | 6,425 | 59.98 | 16.8 ms |
| Yuzu R · Sugar Rush | Cycle | 1:39.733 | 13/13 | 5,983 | 59.99 | 16.8 ms |
| Sakura GT · Skyline Rush | Sunrise | 1:47.208 | 14/14 | 6,386 | 59.56 | 16.8 ms |

The race intervals use animation callbacks from start to finish. Both drivers use the game controls and the normal 120 Hz simulation. Each race finished without browser warnings or errors and passed the rematch check.

### Grip and boost

In 1.7.0 the suspension stops discard velocity into the travel limit and the springs continue settling at the finish. In 48 left and right turn trials with four cars, the largest angle from the road bank 0.6 seconds after straightening was 0.279°. The same test previously reached 8.465°. The driver can release a held boost before the green light to cancel it. The Boba Jet's 3× drive ratio, 7.5 second duration and 15 second recharge use the same car data as the HUD and the room validator.

The 36 cornering cases in `tests/nitro.test.ts` cover three cars, both directions, coasting and accelerating, and water settings of 0, 0.8 and 1. Each car starts turning 24 m before the middle of a junction at 90 km/h. Steering returns to centre at 1.45 radians and the driver accelerates for 0.6 seconds. Across all cases, the peak sideslip angle fell from 12.34° in 1.5.1 to 2.61° in 1.6.0. All 36 exit directions were between 88.41° and 92.29°.

On the straight, the test compares two copies of each car after the same four-second launch. It measures speed and distance during the steady portion of the burst. The browser test also checks the wider lens, cockpit view, pause, recharge, a held Space key and drifting with either Shift key.

### Heavy rain at night

The Ramune RS ran the same 25-second test in the street and high-rise districts on 1.6.0. The test waited for the GPU queue to finish before and after the measurement. The last three columns give the time from the start of rendering to the GPU completion callback, including JavaScript and callback scheduling.

| Location and camera | Frames | Elapsed | Mean FPS | Median | 95th percentile | 99th percentile |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Neon Loop · chase | 1,501 | 25.02 s | 59.99 | 13.0 ms | 17.6 ms | 19.7 ms |
| Skyline Rush · chase | 1,501 | 25.01 s | 60.01 | 13.2 ms | 17.9 ms | 19.6 ms |
| Skyline Rush · cockpit | 1,501 | 25.02 s | 60.00 | 11.8 ms | 16.9 ms | 19.3 ms |

With frame limiting disabled, the Skyline chase averaged 165.3 frames per second over 25.21 seconds. Frame delivery was less even in this run. The median interval between submissions was 5.0 ms and the 95th percentile was 22.0 ms. The display refresh rate limits how many frames appear on screen.

Performance depends on the GPU, browser, quality and other work running on the machine. With additional browser work on the same Mac, earlier tests of 1.4.1 measured 56.3 FPS on the streets and 56.7 FPS on Skyline Rush. [View the measurements and render resolutions](measurements.json).

## Traffic and free roam

Before the move to three AI opponents in 1.15.0, the accelerated street test drove the three original circuits with all three cars at three start offsets. The offset changes where the residents are when the cars arrive. With two drivers using the usual controls and full city collision geometry, the test completed all 108 races and crossed 1,116 gates. The pace parameter scales the test driver's corner speed and target speed. These are scripted matchups, so the counts do not predict a human driver's chances.

| Mochi setting | Player driver pace | Player wins | Mochi wins |
| --- | ---: | ---: | ---: |
| Cruise | 0.965 | 27 | 0 |
| Sport | 0.880 | 18 | 9 |
| Sport | 0.965 | 27 | 0 |
| Pro | 0.965 | 6 | 21 |

All three cars also completed Skyline Rush with traffic starting at four offsets (0.3, 1, 6 and 12 seconds). Those 12 runs accounted for another 168 gates. A separate browser test deliberately braked on the first loop, checked for at least two bounces and verified that the car rejoined the route upright.

In free roam, 96 browser tests covered all eight destinations, all three cars and four selection times (0, 6, 12 and 25 seconds). Mochi reached each destination, waited 6.57–7.55 metres from the star and returned to the circuit. The parked player stayed in place through every departure. These tests leave the crowd active. On the road a moving player can still bump Mochi or block a path.
