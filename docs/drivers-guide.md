# Jellyracer driver’s guide

[Play Jellyracer](https://jellyracer.away.software/) · [Choose a car](#choose-your-car) · [Rivals](#meet-your-rivals) · [Circuits](#race-or-explore) · [Multiplayer](#play-against-a-friend) · [Controls](#controls) · [Credits](../README.md#credits)

## A first lap

Press **2** for the turquoise rally hatch. Hold **E** to rev it in the garage. Click **Play** or press **Enter**. Swipe through the previews or use the left and right arrows to choose **Neon Loop**. Pick a difficulty and click **Start race** or press **Enter** again. You can hold the throttle during the countdown.

Watch for a red braking cue before each turn. It accounts for speed, grip and the water on the road. The tyres now hold a much tighter line through 90° turns. Ease off the brake as you turn in and feed the throttle back in on the exit. Hold either **Shift** key while steering for a deliberate slide.

On the next straight, keep accelerating and tap **Space** once. The camera pulls wider as you speed up. The Sakura, Ramune and Yuzu get **2× speed for 5 seconds** and recharge in **20 seconds**. The lightning gauge shows the time left in the burst, then the recharge countdown. Each driver has a separate tank in races and free roam. Recovering the car ends a burst and starts the recharge.

![Sakura GT using nitro on a straight](nitro.jpg)

### Choose your car

Press **4** in the garage or [open Boba Jet](https://jellyracer.away.software/?car=boba) to try the grape jelly compact. It has the gentlest launch and the lowest unboosted top speed. Its three exhausts light up for **7.5 seconds at 3× speed** and the tank recharges in **15 seconds**. Try it on the approach to the first ramp in [Skyline Rush](https://jellyracer.away.software/?map=skyline&car=boba).

To boost off the grid, hold **Space**, gamepad **A** or the lightning button through the countdown. The gauge reads **Armed** until Go. Release early to save your tank. Holding the button will only spend one tank.

![Boba Jet in the garage with its three exhausts and nitro specifications](boba-jet.jpg)

| Car | Powertrain | Power | Base top speed | Handling |
| --- | --- | ---: | ---: | --- |
| 1 · Sakura GT | Rear-biased AWD, turbo inline-six | 351 kW | 268 km/h | Strong launch and balanced cornering |
| 2 · Ramune RS | AWD, turbo inline-four | 490 kW | 234 km/h | Quickest launch and strongest acceleration out of tight corners. A good choice for Tag. |
| 3 · Yuzu R | Rear drive, V10 | 536 kW | 318 km/h | Strongest at speed, needs a lighter throttle on wet exits |
| 4 · Boba Jet | AWD, turbo inline-four | 184 kW | 205 km/h | Short wheelbase, slower launch and the strongest nitro |

Top speeds are the gearing and governor targets. The table below compares standing starts and stops in the game. Each car accelerates through the gears on the starting straight, then brakes at 100 km/h. For the exact conditions and results, run `npm run handling`.

| Engine sample | Dry 0–100 km/h | Wet 0–100 km/h | Dry braking | Wet braking |
| --- | ---: | ---: | ---: | ---: |
| [Sakura GT](sakura-gt.wav) | 3.02 s | 3.11 s | 31.4 m | 34.2 m |
| [Ramune RS](ramune-rs.wav) | 1.98 s | 2.02 s | 29.9 m | 32.7 m |
| [Yuzu R](yuzu-r.wav) | 3.82 s | 4.49 s | 35.0 m | 37.7 m |
| [Boba Jet](boba-jet.wav) | 4.69 s | 4.80 s | 30.1 m | 32.5 m |

To hear the gear changes, accelerate in the Ramune to 130 km/h, lift off and brake into a bend. Listen for the short throttle blips as the clutch disengages on the way down through the gears. The game generates these sounds live from the engine and exhaust model. The clips above are recordings of four repeatable test drives.

## Try a drift

[Watch the Sakura take the first right](drift.mp4) or try it from the garage with **1** and **F**. Start with Dynamic weather.

1. Hold **W** until the speedometer shows about 90 km/h. Lift off and tap **S** briefly.
2. Hold **D** and either **Shift** key together to turn into the street beyond the train. Release **Shift** after about half a second.
3. Keep steering right with the throttle closed. As the nose points down the new street, release **D** and press **W** to drive out of the slide.

The HUD shows how far you slid. The Sakura recorded 21.37 metres in this run. The exact distance depends on your timing, standing water and the residents at the crossing.

[![Two jelly residents bouncing over the sliding Sakura GT](drift.jpg)](drift.mp4)

## Jumping a rise

Use nitro on the climb to Signal Bridge to get airborne over the crest. At lower speed the tyres stay on the road. Line up before take-off, since steering and brakes need tyre contact. On landing, let the suspension settle before a sharp turn. Active glue holds the tyres down.

## Railroad Peril

[Start a five-lap race](https://jellyracer.away.software/?map=railroad&view=city&rounds=5) at Sakura Quay. Every lap starts and finishes in the city. Cross Signal Bridge to reach Fizzy Junction. Drive straight across the tracks for a 6.98 km waterfront lap. Flashing red lights and a steady-pitched bell warn of trains. Listen for the horn rising on approach and dropping in pitch as it passes. The minimap marks the front of each train in yellow.

The waterfront road has extra bottles every lap. There are 32 on Cruise, 24 on Sport and 16 on Pro, with glue, oil, smoke and Ice Blast in rotation. Use a charge when both slots for that power are full to make room for the next bottle. You can save charges for a shortcut on the next lap.

For the **4.98 km rail lap**, slow to about 40–50 km/h as you reach the first crossing. Turn right (**D** or **→**) as you drive over the first rail, then straighten up when you’re facing along the tracks. On a phone, use the right arrow and Gas. You can take the turn without stopping. If you come in too fast, take the waterfront route and try the turn next lap.

You can switch tracks to dodge a train. The rails have the same drag as the road. **Brake for right** is a warning. You control the brakes, even on Cruise. Steer right at the second crossing to rejoin the road. A hit on the rails sends you back before the first crossing. A hit on the road sends you back along the approach to that crossing. After both routes merge, go straight at the Sakura Quay sign. Follow the arrows through the market and cross the line for the next lap.

Watch the windmills on Switch Hill and Freight Summit. The blades sweep low enough to hit your roof. Take the high side of the bank or time your pass between blades. On Cruise the guardrails keep you on the road. Sport catches a gentle brush, but you can fly off in a fast slide. On Pro you have only the camber. Red discs with a white bar mark closed routes.

In free roam, take the southwest ramp from Sakura. Go straight at the north junction to return to the city or steer right there for another loop.

## Power-ups

Everyone starts empty, including all three AI drivers. Drive through a glowing bottle to collect one charge. The two bars under each button show how many charges you carry. You can save up to two of each. Press the matching number or tap its button to use one.

| Key | Power | How to use it |
| --- | --- | --- |
| **1** | Green glue | Take a wet corner or snowy hairpin at speed. For five seconds, the tyres stick to the road over rises and around loops. Glue overrides drift. Gaps in the road still require a jump. |
| **2** | Amber oil | Drop a 3.45 m wide slick for 12 seconds. Your own slick is safe to cross. Rivals skid sideways and keep 45% of their grip. Oil overrides glue for 2.25 seconds after they leave the slick. |
| **3** | Purple smoke | Pour smoke from the exhaust for five seconds. The trail lingers briefly behind you and hides your name from drivers who lose sight of your car. |
| **4** | Ice Blast | Freeze the cars up to 100 m ahead for two seconds. They slide without steering or boost. Frozen oil turns pale blue and becomes safe to cross. |

On [Neon Loop](https://jellyracer.away.software/?map=neon), stay in the starting lane to collect the first glue bottle. Press **1** before the first right turn and keep the throttle down. After picking up an amber bottle, save **2** for a rival closing in behind you.

![A green glue bottle above the road and three empty power-up slots](refill.jpg)

Every driver gets their own bottles. On Neon Loop there are 18 on Cruise, 11 on Sport and seven on Pro. Each bottle returns on your next lap. In free roam it returns after 30 seconds. Rivals back off in thick smoke and can slip on your oil. Drop a slick near a corner to give them less room to avoid it.

Press **Tab** or tap the steering wheel to switch to the cockpit. The rear-view mirror shows bottles you passed, oil slicks, smoke and a rival’s green glue glow. In portrait and on small screens, look just below your race position.

## Meet your rivals

![Four cars lined up on Harbour Run, with a portrait over each rival](rivals.jpg)

Every solo race has four drivers. Look for the portraits above the cars and the matching colours on the minimap. Tap the map and then the portraits to see each driver’s tactics. You have first pick of the cars. If you choose a rival’s usual car, that driver takes the Sakura GT.

| Rival | Usual car | Watch for |
| --- | --- | --- |
| **Mochi** · mint rabbit | Ramune RS | Looks for glue and carries speed through tight turns. Save a boost for the exit. |
| **Tora** · amber tiger | Yuzu R | First to launch. Uses nitro on clear straights and can drop smoke when you close in. |
| **Sumi** · violet cat | Boba Jet | Changes lanes to chase bottles and saves the Boba’s long boost for a pass. Can use smoke on Sport and Pro, and oil on Pro. |

All three drivers collect their own bottles and use nitro on every difficulty. **Cruise** gives you time to recover from missed turns. Rivals brake early and leave their oil and smoke unused. **Sport** brings later braking and defensive smoke. On **Pro**, expect nitro launches on longer straights, faster turns, fewer bottles and drivers who look farther ahead for oil slicks. The standings show the highest speed each driver reached during the race.

On Pro, a driver who falls over an open edge is out of the race. Retired rivals appear as **DNF** below the active drivers. Keep going to the finish even if you’re the only one left.

Mochi keeps you company in solo Free Roam. Friend rooms only include the people who joined.

## Race or explore

The results show the winning time and each other driver’s gap when the winner crossed the line. For example, **+5.60 s** and **85 m** mean the winner passed that driver’s position 5.60 seconds earlier and the driver was 85 metres behind on the course. Solo and multiplayer races use the same timing. **DNF** means the driver retired.

Open the [**City & surrounds** map](https://jellyracer.away.software/?view=city) with **G** in the garage or choose **City map** above the course previews. All eight courses use the same streets. The flag marks the start, arrows show the direction of travel and broken lines show tunnels.

[![The nine courses on one map of the city and surrounds](city-and-surrounds.jpg)](https://jellyracer.away.software/?view=city)

Tap a numbered marker or a course name to highlight a route. **City** zooms in on the downtown streets. **Fit course** frames your selection. Drag to pan and use the mouse wheel or pinch to zoom. On a keyboard, press **1–9** to select a course, **C** for the city, **Z** to fit your route and **0** to see every course again. Difficulty and lap count carry across to the previews.

Neon Loop and Harbour Run start in Sakura Central. Mall Chase starts on the northwest quay. Sugar Rush takes the eastbound ramp at Sugar Pier to Candyworks. Drive north to Pearl Spire, south into Nova City for Skyline Rush, west over Sundew Bridge for Meadow Run or east over Glacier Bridge for Alpine Escape.

The chase camera shows every occupied lane at the start of the countdown. Look for the yellow **You** label. The camera settles behind your car before the lights change. If you chose the cockpit view, you start behind the wheel.

![Meadow Run in the circuit picker with three laps selected](circuits.jpg)

Choose **Laps** beside Difficulty to set a race of one to ten laps. The circuit card shows the total distance. Your browser remembers your choice for quick races.

Drive through every gate in order and keep going across the stripe. **Next lap** changes to **Finish** on your last lap. Speed, nitro, music and unused charges carry through. The first driver to complete the full distance wins. Solo records track your quickest complete lap. A trophy requires winning the race. **Restart** takes you back to the start of lap one.

Every circuit is open from the start. Beat all three rivals on a circuit to put a trophy beside its name. Choose **Next** on the results screen to highlight the next circuit you have yet to win. **Rematch** keeps the current circuit. Press **Space** in the garage to skip straight to the selected race.

| Circuit | Length | Gates |
| --- | ---: | ---: |
| Neon Loop | 1.82 km | 9 |
| Harbour Run | 3.02 km | 9 |
| Sugar Rush | 5.45–5.53 km | 15 |
| [Skyline Rush](https://jellyracer.away.software/?map=skyline) | 4.85 km | 14 |
| [Mall Chase](https://jellyracer.away.software/?map=mall) | 2.52 km | 11 |
| [Spire Dive](https://jellyracer.away.software/?map=tower) | 4.74 km | 15 |
| [Meadow Run](https://jellyracer.away.software/?map=country) | 4.13 km | 15 |
| [Alpine Escape](https://jellyracer.away.software/?map=alpine) | 13.86 km | 27 |
| [Railroad Peril](#railroad-peril) | 4.98–6.98 km | 10 |

The map marks your next gate in pink. The circuit picker remembers your best time and your highest trophy independently. The pacing options are **Cruise**, **Sport** and **Pro**. If you change pace mid-race, the lowest setting used counts for the trophy.

Gate messages show your gap to the leading rival until you set a personal best. Subsequent runs show the difference against your own splits. If you miss a turn, the cyan arrows and the minimap show the way to the next gate. Press **G** to see the whole detour. On Skyline Rush, follow the cyan line to the ramp if you missed the entrance. In solo play, press **R** or tap **Back to track**. You keep your completed gates and the clock keeps running. In multiplayer, drive back to the route using the arrows. Manual resets are disabled. A missed jump still bounces the car upright and returns it to the approach.

![Cyan arrows and a turn distance guide the driver from a side street back to Neon Loop](rejoin.jpg)

### Sugar Rush at Candyworks

[Start at Sugar Pier](https://jellyracer.away.software/?view=city&map=candyworks&rounds=1). Climb the ramp and save a tank of nitro for the **600 m straight**. Brake for the left turn through Candyworks’ striped loading door. Follow the painted arrows between the gummy presses and take two left bends through storage. Leave room for the loaders. A red circle on the floor warns that a crate is about to drop.

**At the pink vat**, aim down the middle. Green lamps mean the rotating arm lines up with the road. If the arm is moving, hit the striped launch pad at **70 km/h or more** to jump. You can also wait for green. Drop into syrup and you’ll bounce back out with a coated windscreen.

**Press E to clear syrup.** You can also click the left stick or tap the windscreen button on a phone. Open crates, loaded forklifts and falling cargo can splash your car and switch you into the cockpit. Keep steering as the drops run down the glass. Your previous view returns after five seconds, or in about two seconds if you start wiping straight away.

[![Wipers clearing a path through strawberry syrup in Candyworks](candyworks-syrup.jpg)](https://jellyracer.away.software/?mode=tag&area=factory&car=ramune)

Brake to about **85 km/h** for the right hairpin up the Sugar Lift. On the short straight at the top, steer left for mint or right for pink. You can choose again every lap. In Free Roam, explore the factory and its outdoor scrap yard. Tap the minimap or press **G** for a route back to the lift.

The edge rules apply to the whole raised road, including both belts inside the factory.

- **Cruise** has full rails. You’ll bounce back onto the road if you run wide.
- **Sport** has low kerbs. They catch glancing hits. If you go over at speed, you’ll bounce and rejoin a short distance back.
- **Pro** leaves the edges open. Brake before the turn and steer with the bank. Nothing pulls you back to the centre. A fall ends your race.

| Belt | Distance | Surface motion | Bank | When to take it |
| --- | ---: | ---: | ---: | --- |
| **Left · Mint** | 320 m | +9 m/s | 49° | Recover speed after a bump or a slow corner |
| **Right · Pink** | 240 m | −6 m/s | 43° | Carry speed through the shorter curve |

At a steady 120 km/h relative to the belt, mint saves about 1.2 seconds. At 240 km/h, pink saves about a quarter of a second. They break even near 184 km/h. That comparison assumes a clear road and constant wheel speed. Your speedometer shows speed over the ground. Oil moves with the belt, and cars on the other belt stay clear of it.

[![A Yuzu R dodging a forklift and the loading crew on the Candyworks floor](../public/circuits/sugar.jpg)](https://jellyracer.away.software/?view=city&map=candyworks)

Both belts stay indoors and dry. Watch the other lane as the wrapped sweets pass overhead. Merge at the dispatch door and be ready for a wet Taffy Bend if it’s raining. The return climbs over the factory roof and reaches 100 m above Nova City. Brake before the ramp meets the street and take **two left turns** back to the finish at Sugar Pier. Medals from the original street layout stay in your collection. The conveyor layout has its own times and splits.

### Mall Chase

Only Mall Chase takes you inside Mochi Mall. The race starts 93 metres from the giant shopkeeper on the northwest quay. Enter through the west doors, turn right at the end of the aisle and follow the route across the back of the mall. You’ll leave through the middle doors after 748 metres indoors.

The indoor tiles reflect the signs and your headlights, even when the road outside is dry. Watch the moving stacks of shoppers. A taller stack throws you further off line and costs more speed. The pink dots on the minimap show where the stacks are crossing.

If you raced the earlier, shorter Mall Chase course, you keep your trophy. Your first lap on the quay sets a fresh time for this layout.

![Two cars dodging a stack of three shoppers in Mochi Mall](../public/circuits/mall.jpg)

### Spire Dive

Brake for Pearl Spire and hold about 130 km/h around the two banked spirals. Accelerate along the roof. Aim for 155–195 km/h at take-off. The circle marks where you'll land and turns green inside the opening. Steer left or right in flight and use the brake to shorten the jump. Miss the shaft and your car bounces back to the roof for another go. The tunnel drops 96 metres below the city.

![The Sakura diving towards the shaft in Nova City](../public/circuits/tower.jpg)

On the way back, the round tunnel opens into a lit underpass beneath the waterfront. Stay on the rising lane between the pink and mint rails. After the expansion joint, the ramp levels out onto Peach Heights. The ramp is exit only. Drivers coming from the city see red bollards and can cross above the tunnel on the waterfront road.

Both [`?map=tower`](https://jellyracer.away.software/?map=tower) and [`?map=spire`](https://jellyracer.away.software/?map=spire) select Spire Dive in the garage.

### Meadow Run

[Try a morning run in the Boba Jet](https://jellyracer.away.software/?map=country&car=boba&time=morning). Cross Sundew Bridge and brake before the cherry trees at Blossom Bend. The route winds through the apricot orchard and climbs among the firs. Watch for the yellow chevrons on the tight turn at Sundew Pass.

Save nitro for the straight past the windmills. After Plum Village, the mint arches of Rainbow Bridge point you back towards the city.

![Boba Jet on Windmill Ridge under a rabbit balloon](../public/circuits/country.jpg)

Listen for a rumble on the side that leaves the road. Each tyre in the grass slows the car, and the rear wheels cut tracks and throw dirt. The faster you enter the verge, the harder it pulls you back. Ease off and steer gently back onto the asphalt.

![The right wheels kick up dirt and cut a track into the verge on Windmill Ridge](verge.jpg)

### Alpine Escape

[Take the Ramune RS up the mountain at sunrise](https://jellyracer.away.software/?map=alpine&car=ramune&time=morning). Cross Glacier Bridge and turn left along the river. The chevrons lead up to ten hairpins, five on the climb and five on the descent.

1. Accelerate along the straights. Brake on the dark asphalt before each **Drift Zone** arch. Snow reaches into the road from either shoulder and reduces steering and braking grip.
2. Aim for about 105 km/h at the first hairpin. When the road starts to turn, steer right and hold either **Shift** key or the on-screen **Drift** button. Balance the throttle to keep the slide going.
3. Release Drift as the chevrons end. Straighten up and use nitro when the road opens out.

At 448 m, turn round the summit and look to the right on Skyline Vista. The road drops towards the city with the windmills and orchards of Meadow Run below. Look for the gondolas on the way back to Rainbow Bridge.

![A snowy road overlooking the city from Alpine Escape](../public/circuits/alpine.jpg)

### Skyline Rush

From the garage, press **Q** and choose **Skyline Rush**. Keep the throttle open on the harbour climb. The display shows the recommended entry speed for each stunt. A clean launch carries you across the gap to the first vertical loop. If you land short in the harbour, your car splashes down, bobs to the surface and returns to the approach. You still need to clear the jump. Lose speed inside the loop and a jelly cushion catches your car as it tumbles.

![The first vertical loop above the city](skyline.jpg)

The route cuts through the Orbit Hotel, rolls over the skyline and dives into the Midnight tube. Listen for the exhaust echoes underground. The second loop and roll bring you back to the original streets. Brake before the banks. Cruise keeps the guardrails up. On Sport you can slide off a raised edge and recover. On Pro, going over an open edge costs you the race.

### Tag

Choose **[Tag](https://jellyracer.away.software/?mode=tag)** in the garage, pick a location, then choose **Play solo** or **Host Tag**. You have three minutes. **Whoever is IT when the clock hits zero loses.** Everyone else escapes.

- **Whole city** lets you cut through the plazas and duck into Mochi Mall. Six barriers close the outbound ramps.
- **[Mochi Mall only](https://jellyracer.away.software/?mode=tag&area=mall&car=ramune)** starts in the middle aisle. Circle the shops, dodge the stacks of jelly shoppers and watch for dead ends at the four doors. The Ramune RS has the quickest launch in every game mode.
- **[Candyworks](https://jellyracer.away.software/?mode=tag&area=factory&car=ramune)** closes the receiving door and Sugar Lift. Knock stacks of crates across aisles to slow a pursuer for up to eight seconds. Watch for the red lines on the map. They mark fallen stacks. Cut through the scrap yard, duck behind a rack or [jump a vat](#sugar-rush-at-candyworks) to break away.

In a friends room, the host can change the location before pressing **Ready**. Everyone confirms the new location before the game starts.

The chaser glows gold and has an arrow above the roof. The top of the screen tells you who is IT. If you’re running, the compass shows the direction and distance to the chaser. If you’re IT, it points to the nearest driver you can catch. Tap the minimap or press **G** to see everyone.

Bump another car to pass IT. You get **3 seconds** to get clear before that driver can tag you back. Both of you see the countdown. They can chase the other runners in the meantime. If you’re still touching at zero, separate and bump again. Nitro works as usual. Your power-up slots start empty. Drive through a bottle to collect it, then use **1** for Glue, **2** for Oil, **3** for Smoke or **4** for Ice Blast. You can also tap the matching button. Each bottle returns for you after 30 seconds. The city has 94 bottles on Cruise, 67 on Sport and 45 on Pro. The mall has 19, 15 and 10 respectively. Candyworks has 58, 36 and 26.

**Freeze the chaser to slip past.** A frozen driver can still be tagged, but can’t pass IT for the two seconds they’re frozen. The compass turns blue and shows the time left. If you’re touching another car when you thaw, separate and bump it again to make the tag count.

You start as IT in solo play. A friends room picks the first chaser at random. In a rematch, the last driver caught starts as IT. The tag counts on the results screen are for bragging rights.

### Play against a friend

Choose **Play against a friend** or press **J** in the garage.

1. Choose **Host race**, **Host Tag** or **Free roam**. For a specific race you can also choose **Race a friend** on the course carousel. Set **Wait for** to two, three or four drivers. Only races have **Laps**. Changing the lap count clears ready checks so everyone can confirm the new length.
2. **Share** the link or read out the six digits. The code looks like `012-345` and the link looks like `jellyracer.away.software/012345`. Tap the code to copy the link.
3. **Join** by opening the link or by entering the code under **Play against a friend**. The dash is automatic. You can paste the link there too.
4. Choose a name and car, then press **Ready**. Everyone can pick the same car. Names must be distinct and pass a basic profanity check. Once the group reaches the requested size and everyone is ready, a race or Tag counts down. Free Roam starts immediately.

![Four online drivers lining up for Meadow Run, facing west toward Sundew Bridge](grid.jpg)

Stay on the throttle across the line between laps. After the finish, choose **Rematch** for a fresh race on the same link. You can change your selection while waiting.

The clock keeps running in multiplayer. The gear opens **Settings**. Your car brakes while the menu is open or the tab is hidden. Friends can overtake you and finish while you're away. If **Reconnecting…** appears, stay in the same tab. The game retries automatically. You can also press **Retry now**. If everyone drops at once, the room holds the match for five minutes. Tag’s clock still runs and you can come back to the results if time ran out.

Refreshing the same tab can restore your car at its last saved position with the same gates and inventory. Nitro keeps recharging while you reconnect. Keep the tab open so the browser retains your private seat. Sharing the code lets friends find the lobby. Choosing **Leave** gives up your seat immediately.

Coming back another day? Open **Recent games** in the garage. This browser keeps the last six rooms with your name and car. The × removes an entry from this device. Anyone with the original link or code can reopen the same circuit, lap count, difficulty, weather and lighting.

The map, name tags and results use the same colour for each driver. The room decides the order, keeping the previous positions for gaps under 30 cm between gates. The first valid finish wins. On Sugar Rush and Skyline Rush in Pro, leaving an open edge eliminates that driver. In a multi-lap race the last driver still has to finish all the laps. In a one-lap race the last driver left on the track wins when every other driver falls off. Choosing **Leave race** with just two drivers returns the other driver to the lobby. Switching tabs keeps the race live.

Five seconds into a live Skyline Rush race, Sora edges ahead on the way to the harbour jump.

| Nova · Ramune RS · 2nd | Sora · Sakura GT · 1st |
| --- | --- |
| [![Nova sees Sora just ahead on the right](duel-nova.jpg)](duel-nova.jpg) | [![Sora sees Nova alongside on the left](duel-sora.jpg)](duel-sora.jpg) |

### Free roam with friends

Start together in Sakura Central. Drive anywhere, jump off a crest or collect power-ups. There are no laps, rankings or finish line. Coloured arrows on the minimap point towards distant friends. Press **G** or tap the minimap, then choose **City map** to see names and positions. Each driver can pin their own route.

Use **Invite** on the driving screen or **Settings → Share drive** to invite another driver. They choose a name and car, then select **Join drive**. They start in the city and everyone else keeps driving. **Settings → Leave drive** returns you to the garage. The session stays open while anyone is connected, even if the host leaves. When everyone has left, the same link opens a fresh lobby.

### Explore the city

For solo **Free roam**, press **F**. You can visit the mall on the northwest quay, take any of the five district roads and come back to the city without leaving the session. Tap the minimap or press **G**, then open **City map**. Choose a course and select **Drive there** for directions to the ramp, the mall entrance or the first turn of a street race. Select it again and press **Clear route** to remove the directions.

To hunt for stars, press **G**, select a numbered destination on the [star map](map.jpg) and follow the gold chevrons. In solo play, Mochi plans a separate route and waits beside the star if they arrive first. Only you can collect it. For a quick first stop, choose [Neon Loop](https://jellyracer.away.software/?map=neon), press **F**, pin [Central Line](central-line.jpg) and drive straight ahead under the train.

Collect all eight jelly stars in any order. Tap a selected stop again to clear your route. The stars, records and preferences are stored locally in this browser. Choosing **Collect again** resets only the stars.

![Moonlit rain in a race against Mochi](rain.jpg)

Try a slow nudge at a crossing. Each resident squashes in the direction of the bump, tumbles and springs back onto the pavement. More speed sends them farther. A hit on a car compresses the nearest part of its body, and the wobble travels through the rest of the jelly.

![The six original resident designs lined up in Sakura Central](residents.png)

From left to right, look for **Nori** with the bell, **Ume** with rabbit ears, **Soda** with headphones, **Mizu** with twin bunches, **Yoru** the festival fox and **Momo** with the cherries. Their colours change across the city.

## Controls

| Action | Keyboard or mouse | Standard controller |
| --- | --- | --- |
| Change car | 1–4 or left / right | LB / RB |
| Open circuit picker | Play, Enter, Q or click circuit name | A or Y in garage |
| Browse circuits | ← / → or A / D | D-pad left / right or LB / RB |
| Play against a friend | J or click in garage | Click right stick in garage |
| Start race or confirm selection | Enter | A |
| Quick race in garage | Space | |
| Free roam | F or W in garage | X in garage |
| Accelerate and brake / reverse | W / S or ↑ / ↓ | RT / LT |
| Steer | A / D or ← / → | Left stick |
| [Nitro](#choose-your-car) | Space while driving | A |
| Handbrake drift | Either Shift key while steering | X |
| Glue | 1 while driving | LB + D-pad left |
| Drop oil | 2 while driving | LB + D-pad down |
| Smoke exhaust | 3 while driving | LB + D-pad right |
| Ice Blast | 4 while driving | LB + D-pad up |
| Start race from solo free roam | Enter | LB + A |
| Driver view / previous exterior view | Tab | Y cycles cameras |
| Chase, wide or cockpit / look back | C / hold V | Y / hold LB |
| Windscreen wipers | E or B | Click left stick |
| Next Jelly FM song | N or click Jelly FM | Click right stick |
| City map | G or click minimap | View |
| Recover in solo play | R | D-pad up |
| Weather | T | D-pad down |
| Lighting | L | Settings |
| Mute | M | D-pad right |
| Controls | ? | View in garage, D-pad left while driving |
| Pause / resume in solo play | Esc or P | Menu or B |
| Photo mode | H | RB when driving |

Drag the car in the garage to rotate it. Tap the shell to wobble the jelly or hold to rev. On a touch screen, hold the steering and pedal buttons together. Tap the lightning bolt for nitro or hold **Drift** while steering. Tap the map, pause, camera and recovery controls as needed. In controller menus, move up or down to focus, left or right to adjust, A to choose and B to close.

On a phone, turn on **Tilt steering** in Settings and allow motion access. Hold the phone at a comfortable angle and tap **Recenter**. Turn it like a steering wheel. The steering buttons take priority while held. If motion access is unavailable the buttons still work.

![Landscape touch controls on the way to Central Line](touch.jpg)

**Photo mode** freezes the simulation and hides the HUD, gates and navigation. Drag or use the arrow keys to orbit. Scroll, pinch or use + and − to zoom. Adjust exposure, then press Enter or choose **Save PNG**. With a controller, use the stick, triggers, D-pad left / right and A. Esc returns to the same instant.

The mouse pointer hides at the countdown, at the start of a race and in free roam. Move the mouse to bring it back. It hides again after 1.8 seconds without movement. Menus, the route guide, photo mode and the results screen keep the pointer visible.

## Weather and cockpit

Weather is on by default. **T** cycles through Dynamic, After rain, Rain and Clear. Settings can turn weather off. The road dries gradually. In heavy rain, mist shortens the view.

**Random** picks a new time of day at the start of each race or free drive. Friends in one room share the same sky. Use **L** or Settings to choose Sunrise, Midday, Sunset, Moonlight, Cycle or Random. Try looking along the eastbound streets in the morning or driving north in the evening. Towers briefly block the sun and lens flare at each intersection. Add `&time=morning`, `&time=midday`, `&time=evening` or `&time=night` to a circuit link for a specific view.

Try **After rain** on the starting straight. Look for bright reflections in low spots between patches of rough asphalt. The tyres throw up water on the side that crosses a puddle. Braking takes longer and the car can pull towards the deeper water. The loss of grip increases with speed.

![A splash from the left tyres as the Sakura GT passes through a puddle](puddle.jpg)

Press **Tab** or tap the steering wheel near the top right of the phone screen to enter the cockpit. Do it again to return to your previous view. In Cruise and Sport the wipers start automatically in rain. On Pro you start them manually. Press **E**, click the left stick or tap the windscreen button to switch them on or off. Switching them off lets the blades finish their sweep and park.

![Two wipers clearing rain from the windscreen](wipers.jpg)

Settings also includes an FPS counter, controller vibration, motion blur and graphics quality. Auto adjusts internal resolution. Performance reduces it further.

## Jelly FM

Original music by Julian Harris. Jelly FM is on by default. Your first click, tap or keypress starts playback. Your music and mute preferences carry over to the next visit. The garage, starting line and results use `music/menu.mp3`, `music/starting-line.mp3` and `music/end-of-game.mp3`. Driving shuffles all seven MP3 and M4A tracks in `music/in-game/` before repeating. Add new recordings to that directory and rebuild to include them.

Click Jelly FM in the garage to toggle music. On the road, press **N** or tap the station to skip a track. Settings has **Background music**, **Music volume** and a separate **Game sounds** slider. **M** mutes everything.

## Watch the highlights

[Watch the first turn in rain](rally.mp4) or [see a jelly collision at quarter speed](jelly-impact.mp4). The [23-second lap preview](detour.mp4) follows the Ramune RS through a puddle, into the cockpit and back to the racing line. Listen for **Lounge** by Julian Harris on Jelly FM.

The [showreel guide](showreel.md) explains how to render the landscape and portrait edits from the game.

## Offline play

**Offline play** is available through `npm run pack:game` on a system with the `zip` command. Extract `captures/Jellyracer.zip`, open the resulting Jellyracer directory in a terminal and run `node play.mjs`. The portable copy needs only Node.js 24 and a WebGPU browser. Keep the terminal open while you play. **Race online** opens the hosted game in a new tab for multiplayer.
