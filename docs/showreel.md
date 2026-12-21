# Jellyracer showreel

Both edits have separate landscape (1920 × 1080) and portrait (1080 × 1920) compositions. Every file uses 60 fps H.264, BT.709 colour and 48 kHz stereo AAC in a fast-start MP4.

| Edit | Duration | Video files | Sound captions |
| --- | ---: | --- | --- |
| Full | 42.67 s | `Jellyracer-landscape.mp4` and `Jellyracer-portrait.mp4` | `Jellyracer.srt` |
| Short | 14.67 s | `Jellyracer-landscape-short.mp4` and `Jellyracer-portrait-short.mp4` | `Jellyracer-short.srt` |

The [rendering commands](#rebuild) generate these files locally. The source checkout includes the scripts and game assets.

## Share

Extract `captures/showreel/Jellyracer-social.zip` and open `Preview.html` in a browser. It works offline with the four MP4s in the same folder. Choose **Full** or **Short**, then **Compare** to watch the two compositions together on a large screen. Switch between landscape and portrait without losing your place. Use the chapter buttons to jump to a highlight. **CC** turns on sound captions. The arrow keys skip three seconds and holding **Shift** steps by one frame.

Upload the chosen MP4 directly. The matching JPG is a suggested cover for either length. Each optional SRT file describes the soundtrack in both orientations. `Post.txt` has three sample captions and a description for each edit.

The release files are written to `captures/showreel/`. The ZIP contains the preview, all four videos, both covers, both SRT files and the draft text. Large editing intermediates stay in the `plates-*` and `masters` directories.

## Highlights

The short edit opens on the harbour jump, cuts to the cockpit at 0:01.33 and shows both players from 0:04.00. At 0:06.67 the camera swings alongside the Sakura as it drives around the loop. The closing shot gives the game URL from 0:12.00. The table below follows the full edit.

| Start | Action |
| --- | --- |
| 0:00 | Harbour jump and the approach to Cloud roll |
| 0:02.67 | Sakura GT, Ramune RS and Yuzu R |
| 0:05.33 | A free-roam drift and a crossing full of jelly residents |
| 0:10.00 | Jelly FM in the rain, then four seconds behind the windscreen |
| 0:15.33 | Nova and Sora start a two-player race |
| 0:20.67 | The cars squash together and spring apart |
| 0:22.67 | Orbit Hotel and Midnight tube |
| 0:26.67 | Nova barrel roll over the towers |
| 0:29.33 | A missed loop and a jelly rebound |
| 0:32.00 | A continuous pass around the Sky loop |
| 0:37.33 | Sunrise drive, garage and game URL |

## How it was made

Chrome runs the game's WebGPU renderer, models, weather, vehicle simulation and HUD. The capture driver steps the simulation at 120 Hz and requests the completed frames at fixed intervals. Some scenes use scripted driving, custom starting positions, moving cameras and slow motion. The portrait render changes camera placement, field of view and text positions to keep the action and titles visible. Each view in the two-player segment comes from its own client in the same Cloudflare race. The split screen is an edit for the film. Players use separate browsers during play.

The full edit spans 64 beats and the short edit spans 22 beats of **Solaar Power** at 90 BPM. Each beat spans 40 frames. The mix uses the actual control messages sent to the game's engine, wiper, rain and tunnel sound processor. The offline audio render generates 800 stereo frames for every video frame. Each edit has its own mix, with the final bar taken from the song's own ending.

## Rebuild

Use Node.js 24 with a WebGPU-capable Chrome, FFmpeg with libx264, FFprobe, zip and unzip. Run these commands in the project root. The source package keeps both drivers' recorded motion in `replay/`. You can rebuild the films with an empty `captures/` directory.

To keep the published MP4s intact, use a separate output folder for new edits. For example, run `export ROOT="$PWD/.work/next-reel"` before the commands below. This puts the shots, previews, masters and final files under that folder. Copy out the edits you want to keep before removing it. Without `ROOT`, a full render replaces the files in `captures/showreel/`.

```sh
npm ci
npm run reel
npm run pack:reel
```

`npm run reel` builds the game and starts its own preview. It records both compositions and then checks their frame clocks, full decodes, audio levels, poster dimensions and game telemetry. Use `RESUME=1 npm run reel` to keep completed shots after interruption. `BOARD=1 npm run reel` makes five small review frames per shot. To rerender a pair of shots after changing a camera, use `SHOT=drop,bounce npm run reel` with all other plates already present. `npm run test:reel` needs the shot telemetry and covers alongside both finished videos. Run it before clearing intermediates.

`npm run pack:reel` checks the full videos, produces both short edits from the original shots and prepares the ZIP. It then runs `node scripts/reel/review.mjs` in Chrome with networking disabled. That test compares every extracted file with the original, plays both lengths, skips to the highlights and checks the controls at eight screen sizes. With Playwright WebKit installed, use `WEBKIT=1 node scripts/reel/review.mjs` to repeat those checks there. To rebuild only the short edits, use `npm run reel:short`.

To record a different two-player take, start the local Worker with `npm run build && npm run stack`. In a second terminal run these commands.

```sh
COURSE=3 TRACE=1 LAP=1 OUT=captures/new-race node scripts/friends.mjs
RACE=captures/new-race npm run reel
```

The garage, drift, rain and stunt cameras are in `scripts/reel/drive.mjs`. The timing, graphics, sound and final encoding are in `cuts.mjs`, `titles.mjs`, `mix.mjs`, `finish.mjs` and `short.mjs` in the same directory. The public game preview image in `public/share.jpg` is a still from the landscape jump.
