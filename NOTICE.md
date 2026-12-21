# Jellyracer

Copyright © 2026 Julian Harris

Jellyracer is free software. You can redistribute it and modify it under the
GNU General Public License, version 3 only (GPL-3.0-only). It comes without
warranty. See [LICENSE](LICENSE) for the terms.

## Credits and changes

Scott Sun’s [Jelly Baby](https://github.com/scottstts/Jelly-Baby) inspired the
translucent materials and soft collisions. Jelly Baby uses GPL-3.0-only.

Julian Harris adapted the [Block Cities weather editor](https://github.com/boxabirds/blockcities/blob/main/weather.html)
for Jellyracer. The adaptations published on 20 December 2026 connect
the puddle field to tyre grip and reflections in `src/game/puddles.ts` and
`src/render/surface-water.wgsl`. The rain shader in `src/render/glass.wgsl`
puts drops on the windscreen and clears them along the wiper paths.
See the [Block Cities notices](https://github.com/boxabirds/blockcities/blob/main/NOTICE.md)
for its GPL-3.0-only license and credits.

Julian Harris composed the music and used [Sculta](https://github.com/wrong-nebula/sculta)
to model the cars, characters and scenery.

## Included components

[Three.js](https://github.com/mrdoob/three.js) and the GitHub mark from
[Octicons](https://github.com/primer/octicons) retain their MIT licenses.
Their notices are in [three-LICENSE.txt](public/three-LICENSE.txt) and
[octicons-LICENSE.txt](public/octicons-LICENSE.txt) in the source tree.
Both files sit beside LICENSE.txt in the built game.
