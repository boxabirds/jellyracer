import { execFileSync } from 'node:child_process'
import { copyFileSync, cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { workDir } from './work.mjs'
import { basename, join, resolve } from 'node:path'
import pkg from '../package.json' with { type: 'json' }

const stage = workDir('jellyracer-export-')
const title = join(stage, 'Jellyracer')
const file = resolve('captures/Jellyracer.zip')
try {
  mkdirSync('captures', { recursive: true })
  cpSync('dist', join(title, 'web'), {
    recursive: true,
    filter: (path) => !['_headers', '.DS_Store'].includes(basename(path)),
  })
  copyFileSync('scripts/play-local.mjs', join(title, 'play.mjs'))
  writeFileSync(
    join(title, 'Play Jellyracer.txt'),
    `JELLYRACER

Extract the entire folder. In this folder, run

    node play.mjs

Open the printed address in a WebGPU browser with hardware acceleration.
Use Node.js 24. No installation of game packages or internet connection
is needed. Leave the terminal open while playing. Use Ctrl+C to stop.
Records and preferences are local to the browser and port.

1 to 4      Select a car in the garage
Enter / Q   Open the circuit picker, then arrow keys to browse
Enter       Start the selected race or accept the focused action
Space       Quick race in the garage
J           Play against a friend online (requires internet)
F           Explore
G           City & surrounds in the garage, route and stars while driving
1 to 8      Pick a course on the city map
C / Z / 0   On the map, show the city, fit the route or see all courses
W A S D     Drive, steer, brake and reverse
Space       Nitro while driving
L/R Shift   Handbrake drift while steering
1           Glue for five seconds while driving
2           Drop an oil slick behind your car
3           Smoke exhaust for five seconds
4           Ice Blast freezes cars and oil up to 100 metres ahead
R           Back to track in solo play
Tab         Driver view or return to your last chase view
C / V       Chase, wide or cockpit view / hold to look back
E           Switch wipers on or off (manual on Pro)
T / L       Change weather or lighting
E           Hold in the garage to rev
N           Next Jelly FM track when driving
M           Mute music and game sounds
H           Photo mode
Esc         Pause and settings in solo play
?           Show all controls

Jelly FM starts on the first click or tap. Original music by Julian Harris.
Use Settings to switch music off or adjust its volume.
Driving hides the pointer. Move your mouse to show it again.

Tap Space or the lightning bolt to use one full tank on a straight.
Hold through the countdown for a boosted start. Release early to cancel.
Cars 1–3 get 2× speed for 5 seconds and recharge in 20 seconds.
Press 4 for Boba Jet. It has the lowest base speed and the strongest
nitro, with 3× speed for 7.5 seconds and a 15-second recharge.

In a solo race, watch for Mochi on the bends, Tora on the straights
and Sumi at the bottles. Start on Cruise to learn a circuit. Sport and
Pro make all three quicker and more aggressive with power-ups.

Choose 1 to 10 laps beside Difficulty. Keep driving across the stripe.
The first driver to finish all laps wins. Your speed, nitro and saved
charges carry through. Rematch starts a new race.

Everyone starts empty. Drive through jelly bottles to collect up to two
charges of each power. Bottles return every lap. Cruise has the most.
Check the rear-view mirror in the cockpit for oil and smoke. An oil slick
lasts 12 seconds and overrides glue. On a gamepad, hold LB and use
D-pad left for glue, down for oil, right for smoke or up for Ice Blast.

All nine courses run through one city. In free roam, press G, open
City map, choose a course and select Drive there for directions.
Head northwest to visit Mochi Mall or north to climb Pearl Spire.
Drive south for Nova City, west for Meadow Run or east for Alpine Escape.
At Sugar Pier in the southeast, the eastbound ramp leads to Candyworks.

Take the southwest ramp to Fizzy Junction. In Railroad Peril, stay on the
waterfront road for extra power-ups. To save 2 km, brake to a full stop at
the first crossing, steer right while stopped, then accelerate onto the tracks.

For a first run try the Ramune RS on Neon Loop. Pin Central Line in free roam
and drive straight ahead. Mochi will meet you beside the star.
For a slide, tap either Shift key while steering, then feed in the gas.
In Sugar Rush, use nitro on the 600 m straight. Turn left through the
Candyworks loading door. Take mint on the left for a boost or pink on
the right for the shorter line. Merge under the wrapped sweets and
watch for rain on the way out. You can choose again each lap.
Cruise rails catch you. Sport has low kerbs and lets you recover from a fall.
On Pro, brake early and steer with the bank. The edges are open and a
fall ends your race, even inside the factory.
Choose Skyline Rush to race through the towers. Stay on the throttle
up the jump and vertical loops. Follow the cyan arrows if you miss a turn.
In Mall Chase, watch out for stacks of shoppers. In Spire Dive, aim
for the shaft and follow the tunnel uphill to Peach Heights. In
Meadow Run, keep the tyres off the grass to avoid losing speed.
Alpine Escape has ten hairpins. Brake on clear asphalt, steer into
the bend and hold Shift to drift. Release it as the road straightens.

Race online opens the live Cloudflare game in a separate browser tab.
There, pick your name and car and share the link or six-digit code with
up to three friends. They can enter the code under Play against a friend.
Choose Recent games to return to a previous room. Manual reset is
disabled in multiplayer.

Copyright © 2026 Julian Harris. Jellyracer is free software under the
GNU General Public License, version 3 only, and comes without warranty.
See web/LICENSE.txt and web/NOTICE.txt for license terms and credits.
Source code for this version of Jellyracer
https://github.com/boxabirds/jellyracer/tree/v${pkg.version}
`,
  )
  execFileSync('zip', ['-q', '-r', '-9', 'Jellyracer.zip', 'Jellyracer'], { cwd: stage })
  copyFileSync(join(stage, 'Jellyracer.zip'), file)
  console.log('Wrote', file)
} finally {
  rmSync(stage, { recursive: true, force: true })
}
