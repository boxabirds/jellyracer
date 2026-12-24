import { Showroom } from './render/showroom.ts'
import { buildFloor } from './render/shop.ts'
import { buildCandyworks } from './render/candyworks.ts'
import { buildMall } from './render/mall.ts'
import { closures } from './render/access.ts'
import { railwayRails } from './render/railroad.ts'
import { buildSkyline } from './render/skyline.ts'
import { loadValley } from './render/valley.ts'
import { makeCabin } from './render/cabin.ts'
import { jellyMaterial, makeTour } from './render/tour.ts'
import { makePowers } from './render/powers.ts'
import { stops } from './game/tour.ts'
import { celebration } from './render/confetti.ts'
import { Effects } from './render/effects.ts'
import { RaceLine } from './render/route.ts'
import { Interface } from './ui/interface.ts'
import { prepareSound } from './ui/preferences.ts'
import { Stage, initGPU } from './render/stage.ts'
import { loadGarage, Vehicle, syncCar } from './render/car.ts'
import { ground } from './render/road.ts'
import { metropolis } from './render/city.ts'
import { residents, wardrobe, type Visitor } from './render/crowd.ts'
import { sculta } from './render/mesh.ts'
import { Chase } from './render/camera.ts'
import { cars } from './game/cars.ts'
import { highways, railroadTrack } from './game/skyway.ts'
import { courses } from './game/circuit.ts'
import { Game } from './game/game.ts'
import { powers } from './game/pickups.ts'
import { roomId } from './net/protocol.ts'
import { clamp, distance, smooth } from './game/math.ts'
import { snowLine } from './game/snow.ts'
const el = document.querySelector<HTMLElement>('#boot')!
let failed = false
function fail(message: string) {
  if (failed) return
  el.querySelector('i')?.remove()
  el.querySelector('span')!.textContent = message
  el.hidden = false
  failed = true
  console.error(message)
}
async function main() {
  const sound = prepareSound()
  const [renderer, garage] = await Promise.all([
    initGPU(document.querySelector('#world')!, fail),
    loadGarage(),
  ])
  const stage = new Stage(renderer)
  const cabinReady = makeCabin(stage)
  const landscape = loadValley()
  const taxi = sculta('citrus')
  const visitors: Visitor[] = []
  const crowd = await residents(stage, visitors)
  const surface = ground(stage)
  const world = await metropolis(stage)
  const mall = buildMall(stage, world.mat, world.tiles)
  const jelly = jellyMaterial(stage)
  const [displayTour, displayPowers, candyworks, shopFloor] = await Promise.all([
    makeTour(stage, jelly),
    makePowers(stage, jelly),
    buildCandyworks(stage, world.mat, jelly, world.tiles),
    buildFloor(stage, world.mat, jelly, visitors),
  ])
  const cabin = await cabinReady
  const valley = await landscape
  const assets = { cab: await taxi, visitors }
  const districts = highways.map((road) =>
    buildSkyline(stage, world.mat, world.tiles, road.railroad ? railroadTrack : road, valley, assets),
  )
  const entrySigns = closures(stage.scene, world.mat)
  const railwayEdges = railwayRails(stage.scene, world.mat)
  stage.bake()
  const sprinkle = celebration(stage)
  const effects = new Effects(stage)
  const marker = new RaceLine(stage)
  const chase = new Chase(stage.camera)
  const visuals = garage.map((model) => new Vehicle(stage, model))
  const fleet = visuals.slice()
  const game = new Game()
  const params = new URL(location.href).searchParams
  const map = params.get('map')
  const mapIndex = courses.findIndex(
    (course) =>
      course.key ===
      (map === 'rail' ? 'railroad' : map === 'spire' ? 'tower' : map === 'candyworks' ? 'sugar' : map),
  )
  if (mapIndex >= 0) game.route(mapIndex)
  const carId = params.get('car')
  const selected = cars.findIndex((spec) => spec.id === carId)
  if (selected !== -1) game.select(selected)
  // Preserve the host's chosen circuit and car when leaving a portable
  // copy to create a live room. Only the room ID goes in the shared link.
  if (roomId(new URL(location.href))) {
    const course = params.get('course')
    if (course && /^\d+$/.test(course) && courses[+course]) game.route(Number(course))
    if (carId && /^\d$/.test(carId) && cars[+carId]) game.select(+carId)
  }
  game.obstacles = world.arcade(mall.walls)
  game.tour.bind(game.obstacles)
  const { player: car, weather } = game
  const ui = new Interface(game, chase, stage, sound)
  const timeName = params.get('time')
  if (timeName) {
    const period = ['evening', 'night', 'cycle', 'morning', 'midday', 'random'].indexOf(timeName)
    if (period >= 0) {
      weather.lighting = period
      weather.night = +(period === 1)
    }
  }
  const showroom = new Showroom(renderer.domElement, stage.camera, visuals, game, sound)
  game.onEvent = (event, param, source, second) => {
    if (event === 'start' || event === 'finish') ui.updateCursor()
    if (event === 'start') {
      // Draw the grid on the next refresh even under GPU back pressure.
      stage.dirty = true
      effects.clear()
      sound.radio.sync(game.mode, game.paused, true)
    }
    if (event === 'start' || event === 'reset') chase.step(car, 0, true)
    if (event === 'tag' && game.tag) {
      const mine = game.tag.it === game.slot
      const passed = game.tag.previous === game.slot
      sound.chime(mine ? 370 : passed ? 1245 : 740)
      if (mine || passed) ui.pad.pulse(mine ? 0.7 : 0.28, 0.78, 205)
      // The chaser already sees “You’re IT” above the countdown. Keep
      // the view down to the car's marker clear on short screens.
      if (!mine)
        ui.note(
          passed ? 'Tagged ' + game.driverName(game.tag.it) + '!' : game.driverName(game.tag.it) + ' is IT',
        )
    }
    if (event === 'gate') {
      sound.chime(840)
      ui.gate(param)
    }
    if (event === 'lap') {
      sound.chime(game.lap.finalLap ? 1319 : 1046)
      ui.newLap()
    }
    if (event === 'count') sound.chime(param === 0 ? 935 : 498)
    if (event === 'nitro') ui.pad.pulse(0.42, 0.68, 210)
    if (event === 'pickup') {
      sound.chime([1245, 1397, 1568, 1865][param])
      ui.note(powers[param] + '  +1')
      ui.pad.pulse(0.04, 0.36, 68)
    }
    if (event === 'power') {
      sound.pop(0.52)
      ui.pad.pulse(0.13, 0.54, 113)
      if (param === 1) ui.note('Oil slick dropped')
    }
    if (event === 'ice' && source) {
      const own = source === car
      if (own || car.frozen || Math.hypot(source.x - car.x, source.z - car.z) < 90)
        sound.ice(own || !!car.frozen)
      if (own) {
        const oil = game.powers.blasts.at(-1)?.oil
        ui.note(param ? 'Frozen ×' + param : oil ? 'Oil frozen!' : 'Ice Blast!')
      } else if (car.frozen) {
        ui.note('Frozen! · Sliding')
        ui.pad.pulse(0.56, 0.73, 240)
      }
    }
    if (event === 'slick') {
      sound.pop(0.76)
      ui.note(car.glue ? 'Oil overrides glue!' : 'Oil slick!')
      ui.pad.pulse(0.42, 0.74, 293)
    }
    if (event === 'bump' && source) {
      sound.pop(1)
      effects.jelly.splash(source, wardrobe[param])
      ui.pad.pulse(0.13, 0.34, 84)
    }
    if (event === 'splash' && source) {
      const hit = source.ride?.air?.water
      const eye = game.viewCar
      if (hit) {
        const dx = hit.x - eye.x,
          dz = hit.z - eye.z
        const metres = Math.hypot(dx, eye.elevation, dz)
        if (metres < 210) effects.sea.splash(hit, game.time)
        const power = clamp(hit.impactSpeed / 32, 0.21, 1)
        const pan = (dx * Math.cos(eye.heading) + dz * Math.sin(eye.heading)) / Math.max(6, metres)
        if (metres < 106) sound.splash(power / (1 + (metres / 22) ** 2), pan)
        if (source === eye) chase.shake = power * 0.39
        if (source === car) ui.pad.pulse(0.65 * power, 0.41 * power, 247)
      }
    }
    if (event === 'train' && source === car) {
      ui.note(car.ride?.outside ? 'Train hit! · Back to crossing' : 'Train hit! · Back to junction')
      ui.pad.pulse(0.9, 0.72, 375)
    }
    if (event === 'impact' && source) {
      sound.hit(param)
      if (source === car) ui.pad.pulse(param / 24, param / 38, Math.min(305, 62 + param * 8))
      chase.shake = Math.min(1, param / 23)
      if (param > 3.45) effects.jelly.splash(source)
      if (second) effects.jelly.splash(second)
    }
    if (event === 'star') {
      effects.burst(stops[param].x, stops[param].z, 34)
      sound.chime(game.tour.complete ? 1568 : 1047)
      sound.pop(0.62)
      ui.pad.pulse(0.07, 0.48, 154)
      ui.star(param)
    }
    if (event === 'finish') sound.fanfare(!!param)
    if (event === 'fall' && car.ride?.track.dive && param === 2) ui.note('Missed the shaft · Relaunching')
    else if (event === 'fall')
      ui.note(param === 1 ? 'Off the edge!' : param === 2 ? 'More speed for the jump' : 'Too slow to stay on')
  }
  window.addEventListener('resize', () => stage.resize())
  let last = 0,
    frozen = false
  let hiddenTimer: number | undefined
  const { queue } = (renderer.backend as typeof renderer.backend & { device: GPUDevice }).device
  let submitted = 0
  const completed = () => {
    submitted--
  }
  document.addEventListener('visibilitychange', () => {
    last = 0
    window.clearInterval(hiddenTimer)
    game.continueOnline()
    if (document.hidden && game.onlineActive)
      hiddenTimer = window.setInterval(() => game.continueOnline(), 100)
  })
  function frame(t: number) {
    if (failed) return
    // Avoid rendering old steering inputs far ahead of the display. The
    // next draw includes the elapsed time, including any skipped refresh.
    // Offline capture owns its own clock and explicitly drains its queue.
    const live = !!renderer.getAnimationLoop() && !document.hidden && !game.paused && !ui.photo.active
    if (live && submitted >= 3 && !stage.dirty && last && t - last < 66) return
    const elapsed = last ? Math.max(0, (t - last) * 0.001) : 0
    const dt = Math.min(0.066, elapsed)
    last = t
    if (game.onlineActive && document.hidden) {
      game.continueOnline()
      return
    }
    const input = ui.poll(dt)
    showroom.step(dt)
    const { photo } = ui
    if (photo.active) photo.keys(ui.input, dt)
    // Continue to poll controls so a paused game can be resumed using a
    // controller. A visible dialog needs just one still frame per resize.
    if (game.paused && frozen && !stage.dirty) return
    if (!game.paused && frozen) ui.resumeTimer(t)
    ui.prepareFrame(t)
    frozen = game.paused
    input.rev = game.mode === 'garage' && (showroom.rev || ui.input.held('KeyE') || input.gas > 0.1)
    if (game.onlineActive && elapsed > 0.25) game.continueOnline()
    else game.frame(input, document.hidden ? dt : elapsed)
    sound.radio.sync(game.mode, game.paused)
    const ready = game.mode === 'garage'
    const car = game.viewCar
    // Use the closest opponent for the spatial engine channel and main
    // headlamp pass. Every vehicle still participates in the mirror pass.
    const nearby = game.drivers.filter((driver) => driver !== car)
    if (nearby.length > 1) nearby.sort((a, b) => distance(car, a) - distance(car, b))
    const rival = nearby[0]
    const track = car.ride?.track
    const localZ = track ? track.approach.toLocal(car).z : car.z
    const cover = game.roof(car)
    // Nova's island and closed tunnels obscure the flat harbour plane.
    // Its planar reflection is only used by the lower city and open sea.
    const emerging = !!track?.dive && !!car.ride && car.ride.s > track.exit - 230
    stage.planar = surface.visible =
      emerging ||
      (!car.ride && !car.onFloor) ||
      !!car.ride?.air?.water ||
      (cover < 0.64 && (!!track?.candy || localZ > -838 || photo.active))
    stage.probeHeight = car.elevation
    chase.coated = car.syrup > 0 && (game.mode === 'race' || game.mode === 'roam')
    chase.rear = !chase.coated && (ui.input.held('KeyV') || ui.pad.rear)
    const results = game.mode === 'results'
    if (!results && stage.camera.view?.enabled) stage.camera.clearViewOffset()
    if (photo.active) photo.pose()
    else if (results) chase.podium(car, game.celebration, innerWidth, innerHeight)
    else if (!ready) {
      chase.step(car, game.paused ? 0 : dt, false, !!game.rejoin.cause)
      if (game.countdown > 0 && !game.tag) chase.grid(game.circuit.points[0], game.drivers, game.countdown)
    } else {
      stage.camera.up.set(0, 1, 0)
      stage.camera.position.set(car.x, 1.64, car.z + 7.32 + Math.max(0, 1.4 - stage.camera.aspect) * 3.82)
      const aspect = stage.camera.aspect
      const lift =
        aspect < 1 ? Math.max(0, 820 - innerHeight) * 0.006 : Math.max(0, 530 - innerHeight) * 0.0031
      stage.camera.lookAt(car.x, 1.375 - lift, car.z)
      stage.camera.fov = 44 + Math.max(0, 1 - stage.camera.aspect) * 27
      stage.camera.updateProjectionMatrix()
    }
    const inside = !ready && !results && !photo.active && chase.inside && !car.ride?.air
    stage.aimRear(inside)
    visitors.length = 0
    for (const draw of districts) draw(game)
    candyworks(game.time, chase.inside, game.difficulty)
    shopFloor(game)
    const inValley = !!track?.rural && localZ < -526
    const inAlps = !!track?.alpine && inValley
    stage.panoramic = inAlps
    if (stage.sunlight.valley !== inValley || stage.sunlight.alpine !== inAlps) {
      stage.sunlight.valley = inValley
      stage.sunlight.alpine = inAlps
      stage.bake()
    }
    // Each copy needs its own elastic lattice and suspension, even when
    // all four drivers choose the same model. Reuse them on rematch.
    for (const v of fleet) v.root.visible = false
    for (const driver of game.drivers) {
      if (inside && driver === car) continue
      if (inAlps && driver !== car && distance(driver, car) > 380) continue
      let v = fleet.find((v) => !v.root.visible && v.spec === driver.spec)
      if (!v) {
        v = new Vehicle(
          stage,
          garage.find((m) => m.spec === driver.spec)!,
        )
        fleet.push(v)
      }
      v.root.visible = true
      syncCar(v, driver, weather.beads, driver === game.tagCar ? 0.79 + 0.2 * Math.sin(game.time * 5) : 0)
    }
    crowd(game.crowd, ready)
    mall.update(stage.camera.position)
    entrySigns(car.ride?.track, !!game.tag, game.mallOnly)
    railwayEdges(stage.camera.position, game.difficulty)
    world.update(game.time, game.railTime)
    marker.draw(game, photo.active || !!game.tag)
    displayTour(game, photo.active)
    sprinkle(game)
    effects.update(stage, game)
    stage.light.player.value.set(car.x, car.z, car.heading, car.brake)
    stage.light.heights.value.set(car.elevation, rival?.elevation ?? 0)
    stage.light.playerPaint.value.set(car.spec.paint)
    if (rival) {
      stage.light.rival.value.set(rival.x, rival.z, rival.heading, rival.brake)
      stage.light.rivalPaint.value.set(rival.spec.paint)
    } else stage.light.rival.value.x = 9999
    for (let i = 0; i < 2; i++) {
      const driver = nearby[i + 1]
      const lights = stage.light.extra[i]
      if (driver) {
        lights.pose.value.set(driver.x, driver.z, driver.heading, driver.brake)
        lights.paint.value.set(driver.spec.paint)
      } else lights.pose.value.x = 9999
    }
    // Rain freezes into flakes and the high pass clears the storm deck.
    // The particle system still samples the full precipitation rate.
    const snowfall = inAlps ? snowLine(car.elevation) : 0
    const aboveClouds = inAlps && weather.climate === 0 ? smooth((car.elevation - 220) / 150) : 0
    const cloud = weather.cover * (1 - 0.79 * aboveClouds)
    const rainfall = weather.rain * (1 - cover) * (1 - 0.74 * snowfall)
    stage.light.weather.value.set(
      game.time,
      rainfall,
      weather.water * (1 - 0.85 * snowfall),
      Math.max(cloud, cover),
    )
    stage.light.night.value = weather.night
    const arc = Math.cos(weather.elevation)
    stage.light.sun.value.set(
      Math.sin(weather.azimuth) * arc,
      Math.sin(weather.elevation),
      -Math.cos(weather.azimuth) * arc,
    )
    stage.light.tone.value.set(1 - 0.171 * cloud, 1 - 0.068 * cloud, 1 + 0.052 * cloud)
    if (!ready && [0, 2, 3].includes(weather.period)) {
      const gold =
        Math.max(0, 1 - Math.abs(weather.elevation - 0.216) * 3.3) * (1 - weather.night) * (1 - cloud)
      stage.light.tone.value.x *= 1 + 0.28 * gold
      stage.light.tone.value.y *= 1 + 0.08 * gold
      stage.light.tone.value.z *= 1 - 0.245 * gold
    }
    if (photo.active) stage.light.tone.value.multiplyScalar(2 ** photo.exposure)
    sound.cabin = inside
    sound.tunnel = cover * (track?.candy || car.onFloor ? 0.76 : car.ride ? 1 : 0.56)
    sound.wipe = game.wipers.phase > 0 ? Math.sin(2 * Math.PI * game.wipers.phase) : 0
    sound.update(
      car,
      rival ?? null,
      rainfall,
      weather.water * (1 - cover) * (1 - 0.85 * snowfall),
      document.hidden || game.paused ? 0 : ready || results ? 0.55 : 1,
      game.time,
      game.railTime,
    )
    cabin(
      game,
      inside,
      sound.radio.playing ? (sound.radio.current?.title ?? '') : '',
      displayPowers,
      ui.mirror,
    )
    displayPowers(game, stage.camera, photo.active)
    stage.render(!t)
    if (live) {
      submitted++
      queue.onSubmittedWorkDone().then(completed, completed)
    }
    if (photo.active) {
      photo.afterFrame(car)
      return
    }
    ui.draw(t)
  }
  game.tick({ gas: 0, brake: 0, turn: 0, drift: false })
  frame(0)
  effects.sea.prepare(stage).catch((e) => fail(e.message))
  Object.assign(window, { stage, car, sound, game })
  if (!failed) el.hidden = true
  renderer.setAnimationLoop(frame)
}
main().catch((e) => fail(e.message))
