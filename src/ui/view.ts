import { icon, type Icon } from './icons.ts'
import { faces, profiles } from './rivals.ts'
import { gauge } from './map.ts'
import { tagGrace } from '../game/tag.ts'
import { cars, type CarSpec } from '../game/cars.ts'
import { MAX_ROUNDS } from '../game/rounds.ts'
import { powerBar } from './power-bar.ts'
import brand from './brand.svg?raw'
import { version } from '../../package.json'

export const candyEdges = ['Full rails', 'Low kerbs', 'Open edges']

export function nitroStats({ nitro }: CarSpec) {
  return `${nitro.multiplier}× nitro · ${nitro.duration}s · ${nitro.recharge}s recharge`
}

export function roundPicker(id: string) {
  return `<div class="roundPicker">
    <label for="${id}">Laps</label>
    <select id="${id}" title="Laps in one continuous race">
      ${Array.from({ length: MAX_ROUNDS }, (_, i) => `<option>${i + 1}</option>`).join('')}
    </select>
  </div>`
}

function circle(action: string, glyph: Icon, title: string, extra = '') {
  return `<button id="${action}" class="circle ${extra}" type="button" aria-label="${title}" title="${title}">${icon(glyph)}</button>`
}
function action(id: string, caption: string, glyph: Icon, extra = '') {
  return `<button id="${id}" class="action ${extra}" type="button">${icon(glyph)}<span>${caption}</span></button>`
}
const keys = [
  ['Play against a friend', 'J'],
  ['Accelerate', 'W', '↑'],
  ['Brake / reverse', 'S', '↓'],
  ['Steer', 'A D', '← →'],
  ['Nitro', 'Space'],
  ['Handbrake drift', 'Shift'],
  ['Glue · 5 seconds', '1'],
  ['Drop an oil slick', '2'],
  ['Smoke exhaust · 5 seconds', '3'],
  ['Fire Ice Blast', '4'],
  ['Driver view', 'Tab'],
  ['Cycle cameras', 'C'],
  ['Wipers', 'E', 'B'],
  ['Look back', 'V'],
  ['Photo mode', 'H'],
  ['City map', 'G'],
  ['Recover car', 'R'],
  ['Weather', 'T'],
  ['Lighting', 'L'],
  ['Next song', 'N'],
  ['Mute all sound', 'M'],
  ['Pause', 'Esc'],
]
export const view = `
<header id="buttons">
  <a id="github" class="circle" href="https://github.com/boxabirds/jellyracer" target="_blank" rel="noopener noreferrer"
    aria-label="View Jellyracer on GitHub (opens in a new tab)" title="View Jellyracer on GitHub">${icon('github')}</a>
  <button id="radio" type="button" aria-label="Play Jelly FM">
    <span class="signal" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>
    <span class="station"><span>Jelly FM</span><strong id="nowPlaying" hidden></strong></span>
    <span id="radioAction">${icon('play')}</span>
  </button>
  ${circle('audio', 'sound', 'Mute sound (M)')}
  ${circle('keys', 'keys', 'Controls (?)')}
  ${circle('settings', 'gear', 'Settings (Esc)')}
</header>
<div id="radioToast" role="status" hidden></div>
<section id="garage" aria-label="Car selection">
  <div class="identity">
    <h1 aria-label="Jellyracer">${brand}</h1>
    <a id="credit" href="https://github.com/scottstts/Jelly-Baby" target="_blank" rel="noopener noreferrer">Jelly tech by <u>Scott Sun’s Jelly Baby</u> ↗</a>
  </div>
  <div id="selection">
    <div class="selector">
      <div class="dots" role="group" aria-label="Choose a car">
        ${cars.map(({ name }, i) => `<button class="dot" data-id="${i}" aria-label="${name}" title="${name} (${i + 1})"></button>`).join('')}
      </div>
      <div class="namebar">
        ${circle('prev', 'arrow', 'Previous car', 'flip')}
        <h2 id="model"></h2>
        ${circle('next', 'arrow', 'Next car')}
      </div>
      <div class="specInfo eyebrow">
        <div id="specs"></div>
        <div class="nitroStats">${icon('bolt')}<span id="garageNitro"></span></div>
      </div>
    </div>
    <div id="launch">
      <div class="courseRow">
        <button id="browseCity" type="button" title="City and surrounds (G)">${icon('map')}City map</button>
        <button id="course" class="course" title="Choose circuit (Q)" type="button"><span id="courseName"></span><small id="length"></small>${icon('down')}</button>
      </div>
      <div class="row">
        ${action('roam', 'Free roam', 'compass')}
        ${action('tag', 'Tag', 'tag')}
        ${action('race', 'Play', 'play', 'primary')}
      </div>
      <div id="onlineActions">
        ${action('friends', 'Play against a friend', 'friends')}
        ${action('recentGames', 'Recent games', 'history')}
      </div>
    </div>
  </div>
</section>
<section id="hud" aria-label="Driving" hidden>
  <div id="landingAim" hidden aria-hidden="true"></div>
  <section id="rank">
    <div id="tagInfo" hidden>
      <span class="eyebrow">${icon('tag')} Tag</span>
      <time id="tagClock">3:00</time>
    </div>
    <div id="raceInfo">
      <div class="standing"><strong id="place"></strong><em id="fieldSize">/ 4</em></div>
      <div class="splits"><div id="roundInfo" class="eyebrow" hidden></div><span id="gates" class="eyebrow"></span><div id="time"></div></div>
    </div>
    <div id="roamInfo">
      <span class="eyebrow">${icon('compass')} Free roam</span>
      <div class="tripline"><span id="trip"></span><button id="stars" title="City map (G)" aria-label="Jelly stars and city map">${icon('star')}<span id="starTotal"></span></button></div>
      <button id="challenge">${icon('flag')} Race rivals</button>
    </div>
    <div id="mirrorMount" aria-hidden="true"></div>
  </section>
  <div id="navigation">
    <div id="tagHUD" hidden>
      <div id="tagCompass"><svg viewBox="0 0 32 32" aria-hidden="true"><path d="M16 2L29 29L16 23L3 29Z" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg></div>
      <div><strong id="tagStatus" role="status" aria-atomic="true"><span id="tagWho"></span><span id="tagRole"></span></strong><small id="tagHint"></small></div>
      <div id="tagBack" role="timer" hidden><span id="tagBackLabel"></span><b id="tagBackCount"></b></div>
    </div>
    <div id="guidance"></div>
    <div id="nextTurn"></div>
    <button hidden id="regain" title="Return to the last safe point (R)">${icon('reset')} Back to track <kbd id="recoverKey">R</kbd></button>
  </div>
  ${['', '2', '3'].map((i, index) => `<div class="driverTag" id="rival${i}" hidden><span>${faces[index]}<b id="rivalName${i}"></b></span>${icon('down')}</div>`).join('')}
  <div id="ownTag" class="driverTag" hidden><span id="ownName">You</span>${icon('down')}</div>
  <div id="count"></div>
  <div id="drift"></div>
  ${powerBar()}
  <button id="mapWrap" aria-label="City map" title="City map (G)"><canvas id="map" aria-label="Street map"></canvas><div class="eyebrow" id="district"></div></button>
  <div id="gauge">
    ${gauge()}<div id="gear"></div><strong id="speed">0</strong>
    <span class="eyebrow">km/h</span>
    <div id="revInfo"></div>
    <button type="button" id="nitro" data-hold="Space" data-state="ready" aria-label="Activate nitro (Space)" aria-keyshortcuts="Space">
      ${icon('bolt')}<span id="nitroLabel">Nitro</span><span id="nitroTime">Space</span>
      <i><b id="charge"></b></i>
    </button>
  </div>
  <div id="touch">
    <div class="row"><button data-hold="KeyA" aria-label="Steer left">${icon('arrow', 'flip')}</button><button data-hold="KeyD" aria-label="Steer right">${icon('arrow')}</button></div>
    <div class="row"><button data-hold="ShiftLeft">Drift</button><button data-hold="KeyS">Brake</button><button data-hold="KeyW" class="accelerate">Gas</button></div>
    <div id="drivingTools">
      ${circle('changeView', 'wheel', 'Driver view (Tab)')}
      ${circle('wipe', 'wiper', 'Windscreen wipers (E)')}
      ${circle('reset', 'reset', 'Recover car')}
    </div>
  </div>
</section>
<div id="note" role="status" hidden></div>
<div id="connection" role="status" hidden><span>Reconnecting…</span><button id="retryConnection" type="button">Retry now</button></div>
<div id="shade" hidden>
  <section id="panel" role="dialog" aria-modal="true" aria-labelledby="title">
    <div id="titlebar"><h2 id="title"></h2>
      <button id="openAtlas" class="atlasSwitch" type="button" hidden title="Browse all courses (G)">${icon('map')}<span>City map</span></button>
      <button id="previews" class="atlasSwitch" type="button" hidden>${icon('view')}<span>Previews</span></button>
      <button id="photo" type="button" title="Photo mode (H)">${icon('camera')} Photo</button>${circle('close', 'close', 'Close')}</div>
    <div id="tagPane" hidden>
      <div class="tagHero">
        <div class="tagBadge">${icon('tag')} IT</div>
        <div><strong>Don’t be IT at zero.</strong><p id="tagVenue">3 minutes · City streets</p></div>
      </div>
      <div id="tagArea" role="group" aria-label="Tag location">
        <button type="button" id="tagCity" aria-pressed="true">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 21h20M3 21V9h6m0 12V3h8v18m0-10h4v10M6 13v1m0 3v1m6-11h2m-2 4h2m-2 4h2"/></svg>
          Whole city
        </button>
        <button type="button" id="tagMall" aria-pressed="false">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 3h16l2 6a3.34 3.34 0 0 1-6.67 0 3.33 3.33 0 0 1-6.66 0A3.34 3.34 0 0 1 2 9ZM4 12v9h16v-9M9 21v-6h6v6"/></svg>
          Mochi Mall
        </button>
        <button type="button" id="tagFactory" aria-pressed="false">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 21V10l6-4v5l6-5v5h2l1-8h3l2 18ZM6 16h2m3 0h2m3 0h2"/></svg>
          Candyworks
        </button>
      </div>
      <p id="tagRules">The glowing car is IT. Bump a driver to pass IT. No tagging while frozen. No tag-backs for ${tagGrace} seconds.</p>
      <div class="row">
        ${action('tagFriends', 'Host Tag', 'friends')}
        ${action('startTag', 'Play solo', 'play', 'primary')}
      </div>
    </div>
    <div id="recentPane" hidden>
      <label class="eyebrow" for="inviteCode">Enter a 6-digit code</label>
      <form id="joinGame">
        <input id="inviteCode" type="text" inputmode="numeric" enterkeyhint="go" placeholder="123-456" autocomplete="off" spellcheck="false" autocapitalize="none" aria-describedby="codeError">
        <button class="action primary" id="joinCode" type="submit">Join</button>
      </form>
      <p id="codeError" role="status" hidden></p>
      <div id="hostModes">
        <button class="action" id="createRoom" type="button">${icon('flag')}<span>Host race</span><small id="hostCourse"></small></button>
        <button class="action" id="createTag" type="button">${icon('tag')}<span>Host Tag</span><small>3 min chase</small></button>
        <button class="action" id="createRoam" type="button">${icon('compass')}<span>Free roam</span><small>Explore together</small></button>
      </div>
      <div id="previousRooms" hidden>
        <h3 class="eyebrow">Recent games</h3>
        <div id="recentList"></div>
      </div>
    </div>
    <div id="friendsPane" hidden>
      <div id="roomBar">
        <div id="roomCourse" class="eyebrow"></div>
        ${roundPicker('roomRounds')}
        <select id="roomArea" aria-label="Tag location" hidden>
          <option value="city">Whole city</option>
          <option value="mall">Mall only</option><option value="factory">Candyworks</option>
        </select>
        <div id="waitFor" role="group" aria-label="Minimum number of drivers">
          <span>Wait for</span>
          ${[2, 3, 4].map((n) => `<button type="button" data-count="${n}" aria-label="Wait for ${n} drivers">${n}</button>`).join('')}
        </div>
      </div>
      <div class="invitation">
        <input type="text" aria-label="Game invitation URL" id="friendURL" readonly>
        <button type="button" id="copyLink" title="Copy invite link" hidden>
          <small>Room code</small><strong id="roomKey"></strong>
        </button>
        <button type="button" id="share">${icon('share')} Share</button>
      </div>
      <div class="formLine"><label for="driverName">Your name</label><small id="copyNote" role="status"></small></div>
      <input id="driverName" type="text" autocomplete="off" autocapitalize="words" maxlength="16" placeholder="Driver name">
      <div class="formLine" id="carLabel">Your car<span id="roomNitro" aria-live="polite"></span></div>
      <div id="roomCars" role="group" aria-labelledby="carLabel"></div>
      <div id="friendStatus">${icon('friends')} <span id="otherDriver">Waiting for a friend</span></div>
      <div id="roomMessage" role="status"></div>
      ${action('ready', 'Ready', 'flag', 'primary')}
    </div>
    <div id="settingsPane" hidden>
      <p id="liveNotice" hidden></p>
      <button id="shareDrive" type="button" class="action" hidden>${icon('share')}<span>Share drive</span><strong id="driveKey"></strong></button>
      <div id="tiltSettings" hidden>
        <div class="setting"><label for="tilt">Tilt steering</label><button type="button" id="recenter" hidden>Recenter</button><input type="checkbox" role="switch" id="tilt" aria-describedby="tiltHelp"></div>
        <div id="tiltHelp" role="status">Turn your phone like a steering wheel.</div>
      </div>
      <div class="setting"><label for="volume">Game sounds</label><input type="range" id="volume" min="0" max="100" step="1"></div>
      <div class="setting"><label for="music">Background music</label><input type="checkbox" role="switch" id="music" aria-describedby="composer"></div>
      <p id="composer">Original music by Julian Harris</p>
      <div class="setting"><label for="musicVolume">Music volume <output id="musicLevel" for="musicVolume"></output></label><input type="range" id="musicVolume" min="0" max="100" step="1"></div>
      <div class="setting"><label for="weatherOn">Weather</label><input type="checkbox" role="switch" id="weatherOn" checked></div>
      <div class="setting"><label for="climate">Conditions</label><select id="climate"></select></div>
      <div class="setting"><label for="lighting">Lighting</label><select id="lighting"></select></div>
      <div class="setting"><label for="level">Difficulty</label><select id="level"></select></div>
      <div class="setting"><label for="camera">Camera</label><select id="camera"><option>Chase</option><option>Wide</option><option>Cockpit</option></select></div>
      <div class="setting"><label for="quality">Graphics</label><select id="quality"><option>Auto</option><option>Performance</option><option>High</option><option>Ultra</option></select></div>
      <div class="setting"><label for="motion">Motion blur</label><input type="checkbox" id="motion"></div>
      <div class="setting" id="rumble"><label for="vibration">Controller vibration</label><input type="checkbox" id="vibration"></div>
      <div class="setting"><label for="monitor">Show FPS</label><input type="checkbox" id="monitor"></div>
      <div id="pauseBtns"><div class="row">${action('restart', 'Restart', 'reset')}${action('home', 'Garage', 'garage')}</div>
      ${action('resume', 'Resume', 'play', 'primary')}</div>
      <footer id="notices">
        © 2026 Julian Harris · No warranty
        <div>
          <a href="/NOTICE.txt" target="_blank" rel="noopener noreferrer">Credits</a>
          <a href="/LICENSE.txt" target="_blank" rel="noopener noreferrer">GPLv3 only</a>
          <a href="https://github.com/boxabirds/jellyracer/tree/v${version}" target="_blank" rel="noopener noreferrer">Source code</a>
        </div>
      </footer>
    </div>
    <div id="helpPane" hidden>
      <p>Choose 1–${MAX_ROUNDS} laps. Drive straight through the line each lap. The clock keeps running and the first driver to complete every lap wins. In multiplayer the host chooses the distance.</p>
      <section data-solo class="rivalProfiles"><h3>Meet your rivals</h3>${profiles}</section>
      <p>Hold Space, the lightning bolt or gamepad A through the countdown to boost at Go. Release before Go to save it. During the race, tap to boost. Hold either Shift key as you steer to drift.</p>
      <p>Standard nitro gives 2× speed for 5 seconds and recharges in 20 seconds. Boba Jet has the lowest base speed but gets 3× speed for 7.5 seconds and recharges in 15 seconds.</p>
      <p>Press 1 for five seconds of glue, 2 to drop an oil slick or 3 for five seconds of smoke. Oil lasts 12 seconds and overrides glue.</p>
      <p>Press 4 for Ice Blast. Freeze cars up to 100 m ahead for two seconds and make oil safe to cross. Tap the matching buttons on a phone. On a controller, hold LB and press D-pad left, down, right or up, respectively.</p>
      <p>You start empty. Drive through glowing bottles to collect up to two charges of each power. Everyone gets their own bottles each lap. Look for more on Cruise and fewer on Pro.</p>
      <p>Press Tab or tap the steering wheel for the driver's view. Use E or the windscreen button to switch the wipers on or off. They start automatically in rain on Cruise and Sport. On Pro you control them manually.</p>
      ${keys.map(([label, ...buttons]) => `<div class="keyrow" ${['R', 'Esc', 'H', 'L', 'T'].includes(buttons[0]) ? 'data-solo' : ''}><span>${label}</span><div>${buttons.map((b) => '<kbd>' + b + '</kbd>').join('')}</div></div>`).join('')}
      <p>In the garage, press G to see every course across the city. Choose a route with 1–9, press Z to fit it, C for the city or 0 for the whole region. Drag to pan and pinch or scroll to zoom.</p>
      <p>Press 1–${cars.length} to choose a car. Press Enter to browse circuits, use the arrows to choose one and press Enter to race. Space starts a quick race. F opens free roam. Drag to turn the car, tap to wobble or hold E to rev.</p>
      <p>Press J in the garage to host a race, explore together in Free roam or enter a friend’s six-digit code. Set Wait for to start with three or four drivers. Friends can join a drive already in progress. Recent games reopens the same room.</p>
      <p><strong>Tag</strong> gives you three minutes on city streets. Collect power-ups to help you chase or escape. Bump another driver to pass IT. The arrow points to the chaser or, if you’re IT, to your nearest target. Wait ${tagGrace} seconds before tagging the last chaser back. You can still tag other runners. A frozen driver can be tagged, but can’t pass IT until they thaw. Whoever is IT at zero loses.</p>
      <p>Pass through every gate in order. If you miss a turn, follow the cyan arrows back to the course. <span data-solo>In solo play, press R or tap Back to track to return to your last safe position. In free roam, open the map to find all eight jelly stars or practise drifting in the plazas.</span></p>
      <p>Tap Jelly FM in the garage to switch music on or off. On the road, tap it or press N to skip to the next song. Click the right stick on a gamepad.</p>
      <p>On a gamepad, use the left stick to steer, RT for gas, LT to brake, A for nitro, X to drift, Y to switch camera and LB to look back. Press View for the map and Menu for settings. <span data-solo>LB + A starts a race from free roam. RB opens photo mode. Press D-pad up to recover.</span></p>
    </div>
    <div id="guidePane" hidden></div>
    <div id="atlasPane" hidden></div>
    <div id="tracksPane" hidden></div>
    <div id="resultsPane" hidden>
      <div id="resultTime"></div>
      <div id="resultMeta"></div>
      ${action('nextCircuit', 'Next circuit', 'arrow', 'primary')}
      <div class="row">${action('back', 'Garage', 'garage')}${action('again', 'Rematch', 'flag', 'primary')}</div>
    </div>
  </section>
</div>
<div id="fps" hidden></div>
<section id="photoUI" aria-label="Photo mode" hidden>
  <header><h2>${icon('camera')} Photo mode</h2>${circle('exitPhoto', 'close', 'Exit photo mode (Esc)')}</header>
  <div id="cameraTools">
    <div class="eyebrow" id="photoHint" role="status">Drag to orbit · Scroll or pinch to zoom</div>
    <div class="row">
      <button id="wider" class="circle" aria-label="Zoom out">−</button>
      <button id="closer" class="circle" aria-label="Zoom in">+</button>
      <label for="exposure" title="Exposure" aria-label="Exposure">${icon('sun')}</label>
      <input type="range" id="exposure" aria-label="Exposure" min="-16" max="16" step="1" value="0">
      ${action('savePhoto', 'Save PNG', 'camera', 'primary')}
    </div>
  </div>
</section>
`
