// Runs inside an actual game page. Keep the renderer and all visual effects,
// and supply 120 Hz driver inputs independently of the frame encoder's speed.
export async function prepare({ shot, vertical, slot, take }) {
  const { game: g, car: c, stage, sound } = window
  const { renderer } = stage
  const frame = renderer.getAnimationLoop()
  await renderer.setAnimationLoop(null)
  const id = shot.id
  const go = g.tick.bind(g)
  const idle = { gas: 0, brake: 0, turn: 0, drift: false }
  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x))
  const ease = (x) => clamp(x) ** 2 * (3 - 2 * clamp(x))
  const lerp = (a, b, f) => a + (b - a) * f
  const packets = []
  sound.worklet.port.postMessage = (packet) => packets.push(packet)
  sound.volume = 0.76
  // Playback is carried by the continuous stereo master. Set the actual
  // dashboard to that deck while the offline clock is running.
  const radio = sound.radio
  radio.sync = () => {}
  radio.mode = 'race'
  radio.select(radio.rotation.songs.find((s) => s.title === 'Solaar Power'))
  await radio.active.audio.play()
  radio.active.audio.currentTime = (640 + shot.start) / 60
  radio.active.audio.pause()
  radio.running = true
  radio.onChange()
  g.select(shot.trace ? take.room.players[slot].car : shot.car)
  g.route(shot.course || 0)
  g.weather.lighting = shot.light
  g.weather.preset = shot.trace ? take.room.weather : shot.rain ? 2 : 1
  g.weather.night = +(shot.light === 1)
  g.weather.water = shot.rain ? 0.993 : 0.893
  g.weather.rain = shot.rain ? 0.94 : 0
  g.weather.cover = shot.rain ? 0.9 : 0.083
  g.weather.azimuth = shot.light === 3 ? 0.095 : -0.078
  g.weather.elevation = shot.light === 3 ? 0.25 : 0.23
  g.weather.clock = 0
  g.time = g.crowd.time = 0
  let walker, lost
  if (!shot.display) g.start(!shot.roam && !shot.trace)
  else {
    g.time = g.crowd.time = 1.55
    c.gel.press(-0.845, 1.535)
    sound.pop(0.85)
  }
  const rival = g.rival
  if (shot.trace) {
    // Game.select pairs each model with its successor. Get the precise
    // model chosen in the shared room, even when both choose the same one.
    const other = new g.constructor()
    other.select(take.room.players[1 - slot].car)
    rival.spec = other.player.spec
  }
  const pilot = new g.pilot.constructor(g.circuit)
  const advance = () => {
    let control = idle
    if (shot.display) control = { ...idle, rev: true }
    else if (g.mode === 'race') {
      control = pilot.drive(c, rival, g.weather.water, shot.pace || 0.966)
      // Arrive at the first loop below the speed needed to stay on.
      // The quicker field can bump us from behind during the run-up.
      if (shot.fall && !lost && c.ride?.s > 644) {
        control = {
          ...idle,
          gas: c.ride.s < 790 && c.ride.v < 20 ? 0.78 : 0,
          brake: +(c.ride.v > 22),
        }
      }
    } else if (id === 'drift') {
      const f = Math.round(g.timer * 60)
      control = {
        gas: +(f < 162 || f >= 310),
        brake: +(f >= 162 && f < 172),
        turn: +(f >= 172 && f < 310),
        drift: f >= 172 && f < 200,
      }
    } else if (id === 'walkers') control = { ...idle, gas: 0.184 }
    go(control)
    if (c.ride?.air) lost = c.ride.air
  }
  if (shot.roam) {
    if (id === 'squash') {
      g.time = g.crowd.time = 0.28
      c.place(-5.48, -6, Math.PI / 2)
      rival.place(5.92, -6, -Math.PI / 2)
      c.vx = 12
      rival.vx = -14
      g.companion.drive = () => idle
    } else if (id === 'walkers') {
      g.time = g.crowd.time = 0.36
      c.place(-3.63, -34.3, 0)
      c.vz = -18.33
      rival.place(3, 16, 0)
      walker = g.crowd.all.find((p) => p.originZ === -46.27)
      g.companion.drive = () => idle
    } else g.time = g.crowd.time = 20
  }
  if (!shot.display && !shot.trace) {
    const waiting = () =>
      g.mode === 'countdown' ||
      (shot.fall ? !lost || lost.age < shot.fall : shot.s ? g.lap.s < shot.s : g.timer < (shot.from || 0))
    let n = 0
    while (waiting() && n++ < 23000 && g.mode !== 'results') advance()
    if (waiting()) throw Error('Did not reach ' + id + ' - ' + g.mode + ' at ' + g.lap.s)
  }
  const approach = g.circuit.track?.approach
  // The bundled race predates the district rotation. Keep its timing and
  // suspension and map the original local coordinates onto the south grid.
  const legacy = take?.coordinates !== 'world' && approach
  // Reconstruct the two clients' original views, including the actual remote
  // prediction. Interpolate only the recorded sample times onto 60 Hz frames.
  const pose = (car, a, b, f) => {
    const m = (k) => lerp(a[k], b[k], f)
    car.x = m(0)
    car.z = m(1)
    car.heading = m(2)
    car.vx = m(3)
    car.vz = m(4)
    if (legacy) {
      const pos = legacy.point(car.x, car.z)
      const velocity = legacy.axis({ x: car.vx, y: 0, z: car.vz })
      car.x = pos.x
      car.z = pos.z
      car.vx = velocity.x
      car.vz = velocity.z
      car.heading += legacy.heading
    }
    car.yaw = m(5)
    car.engine.rpm = m(6)
    car.engine.gear = f < 0.5 ? a[7] : b[7]
    car.throttle = m(8)
    car.engine.load = car.throttle * 0.95
    car.engine.boost = car.throttle * 0.8
    car.brake = m(9)
    car.steer = m(10)
    car.slip = m(11)
    car.height = m(12)
    car.roll = m(13)
    car.pitch = m(14)
    for (let j = 0; j < 4; j++) {
      car.spin[j] = m(15 + j)
      car.wheelY[j] = m(19 + j)
    }
    car.speed = Math.hypot(car.vx, car.vz)
    car.lateral = car.vx * Math.cos(car.heading) + car.vz * Math.sin(car.heading)
  }
  let sample = 0
  const replay = (time) => {
    const seq = take.frames
    if (time > seq.at(-1)[0]) throw Error('Replay ended')
    while (sample < seq.length - 2 && seq[sample + 1][0] <= time) sample++
    const a = seq[sample],
      b = seq[sample + 1]
    const f = clamp((time - a[0]) / (b[0] - a[0] || 1 / 60))
    g.mode = 'race'
    g.countdown = -time
    g.timer = time
    g.time = time + 3.5
    g.lap.next = a[1]
    g.aiLap.next = a[2]
    g.lap.s = lerp(a[3], b[3], f)
    g.aiLap.s = lerp(a[4], b[4], f)
    pose(c, a[5], b[5], f)
    pose(rival, a[6], b[6], f)
    g.crowd.tick(1 / 60, c, rival, true, () => sound.pop(1), g.obstacles)
    g.weather.tick(1 / 60)
  }
  if (shot.trace) {
    for (let j = 0; j < 210; j++) g.weather.tick(1 / 60)
    g.crowd.time = 3.5 + shot.from
    for (let j = 0; j < Math.round(shot.from * 60); j++) g.weather.tick(1 / 60)
    replay(shot.from)
  }
  g.onEvent('reset', 1)
  g.tick = () => {}
  const camera = stage.camera
  const draw = stage.render.bind(stage)
  let i = 0
  // The trackside plans use the original local survey. Rotate each
  // moving camera into the district along with the road and cars.
  const local = (p) => (approach ? { ...approach.toLocal(p), y: p.y } : p)
  let chaseZ = Math.max(local(c).z, local(rival).z)
  const playerName = take?.room.players[slot].name
  const otherName = take?.room.players[1 - slot].name
  const shotCam = (x, y, z, tx, ty, tz, fov) => {
    camera.up.set(0, 1, 0)
    const from = approach?.point(x, z) ?? { x, z }
    const aim = approach?.point(tx, tz) ?? { x: tx, z: tz }
    camera.position.set(from.x, y, from.z)
    camera.lookAt(aim.x, ty, aim.z)
    camera.fov = fov
    camera.updateProjectionMatrix()
  }
  // These are real moving world cameras. Portrait takes have different
  // camera arms and sight lines, rather than cropping the landscape frame.
  function director(t) {
    const v = vertical
    if (shot.display) {
      const end = id === 'end'
      const angle = end
        ? -0.27 + 0.474 * t
        : id === 'sakura'
          ? -0.66 + 0.46 * t
          : id === 'ramune'
            ? 0.66 + 0.57 * t
            : -2.2 - 0.683 * t
      const distance = v ? (end ? 9.42 : 8.14) : end ? 7.81 : 5.39
      const height = end ? 1.503 + 0.197 * t : 1.084 + 0.371 * t
      const focus = end ? (v ? 1.57 : 1.64) : 0.953
      shotCam(
        c.x + Math.sin(angle) * distance,
        height,
        c.z + Math.cos(angle) * distance,
        c.x,
        focus,
        c.z,
        v ? (end ? 62 : 68) : end ? 39 : 40,
      )
    } else if (id === 'flight') {
      const p = local(c.ride.pos)
      const h = v ? 3.21 : 2.63
      const dist = v ? 10.93 : 8.57
      const theta = -0.92 + 0.489 * t
      shotCam(
        p.x + Math.sin(theta) * dist,
        p.y + h + 0.7 * t,
        p.z + Math.cos(theta) * dist,
        p.x + (v ? 0.19 : 0.99),
        p.y + 0.884,
        p.z - 0.21,
        v ? 60 : 44,
      )
    } else if (id === 'loop') {
      // Move from a chasing arm to the outside of the loop. A level horizon
      // shows the inversion even when a portrait screen hides the skyline.
      const p = local(c.ride.pos)
      const u = { y: c.ride.up.y, z: c.ride.up.z * approach.cos - c.ride.up.x * approach.sin }
      const side = ease((i - 13) / 98) * (1 - ease((i - 225) / 100))
      const distance = lerp(v ? 9 : 7.5, v ? 12.76 : 12, side)
      const h = lerp(v ? 3.02 : 2.39, v ? 3.86 : 3.55, side)
      const angle = 0.06 + side * (1.226 + t * 0.37)
      const back = Math.cos(angle) * distance
      // Keep the wing clear of the left edge as the car comes down.
      const exit = v ? ease((i - 230) / 38) * (1 - ease((i - 279) / 32)) : 0
      const lead = lerp(v ? 1.52 : 2.15, 0.3, side) - 1.04 * exit
      const focus = lerp(v ? 2.32 : 1.62, 0.75, side)
      shotCam(
        p.x + Math.sin(angle) * distance,
        p.y + u.y * h - u.z * back,
        p.z + u.z * h + u.y * back,
        p.x,
        p.y + focus * u.y + lead * u.z,
        p.z + focus * u.z - lead * u.y,
        lerp(v ? 69 : 60, v ? 61 : 43, side),
      )
    } else if (id === 'walkers') {
      const t0 = ease(t * 0.994)
      const x = walker.x,
        y = walker.y,
        z = walker.z
      // Stay on the near side of the second walker in the crossing.
      const r = 0.91
      shotCam(
        x + (6.23 - 0.43 * t) * r,
        0.926 + 0.78 * t + 0.431 * y,
        z + (3.25 - 7.07 * t0) * r,
        x - 0.12,
        0.997 + y * 0.78,
        z - 0.25,
        v ? 70 : 43,
      )
    } else if (id === 'squash') {
      const time = g.timer
      const approach = 1 - ease(time / 0.306)
      const recoil = ease((time - 0.389) / 0.75)
      const radius = v ? 11.9 + 8.04 * approach + 12.3 * recoil : 7.7 + 2.11 * approach + 8.1 * recoil
      shotCam(
        0.898 - 2.26 * time,
        1.12 + time * 0.66,
        -6 + radius,
        (c.x + rival.x) * 0.5,
        1.019,
        -6,
        v ? 58 : 35,
      )
    } else if (id === 'versus') {
      const x = (local(rival).x + local(c).x) * 0.5,
        z = (local(rival).z + local(c).z) * 0.5
      shotCam(x + 0.72 - 1.44 * t, 1.014 + 1.18 * t, z - (v ? 12.83 : 7.34), x, 1.34, z, v ? 67 : 42)
    } else if (id === 'duel') {
      const side = slot === 0 ? -1 : 1
      const mid = (local(c).x + local(rival).x) * 0.5
      const near = Math.max(local(c).z, local(rival).z)
      chaseZ = Math.abs(near - chaseZ) > 7 ? near : lerp(chaseZ, near, 0.51)
      const boom = slot === 0 ? 9.26 : 10.27
      shotCam(
        mid + side * 1.75,
        slot === 0 ? 2.85 : 4.59,
        chaseZ + boom,
        mid - side * 0.69,
        0.97,
        chaseZ - 4.87,
        v ? 55 : 61,
      )
    } else if (id === 'drop' || id === 'bounce') {
      const p = local(c.ride.pos)
      // Keep the same orbit through the rebound and lift the framing as
      // the nose touches the gel to keep the entire car visible.
      const phase = (i / shot.frames + (id === 'bounce' ? 1 : 0)) / 2
      const distance = v ? 11.6 : 10.232
      // Aim back into the loop from its outside edge, clear of the deck.
      const a = 1.69 - 0.677 * ease(phase * 1.342)
      const y = lost.floor + 2.15
      const focus = y + 0.5 * (p.y + 0.28 - y + Math.hypot(p.y + 0.28 - y, 0.652))
      shotCam(
        p.x + distance * Math.sin(a),
        focus + 3.53 - 2.18 * phase - 4 * (1 - ease(phase * 3.5)),
        p.z + distance * Math.cos(a),
        p.x,
        focus,
        p.z,
        v ? 53 : 40,
      )
    } else if (id === 'rush') {
      const turn = c.heading + 0.773 - 0.628 * t
      const distance = v ? 9.64 : 5.98
      shotCam(
        c.x - Math.sin(turn) * distance,
        0.94 + 1.44 * t,
        c.z + Math.cos(turn) * distance,
        c.x,
        0.94,
        c.z - 1.23,
        v ? 62 : 45,
      )
    } else if (id === 'neon') {
      // Tilt with the local track normal during the entry to Cloud roll.
      camera.position.lerp(camera.position.clone().set(c.x, c.elevation, c.z), 0.126)
    }
    if (
      v &&
      !shot.inside &&
      !shot.split &&
      !shot.display &&
      !['flight', 'versus', 'squash', 'walkers', 'rush', 'drop', 'bounce', 'loop'].includes(id)
    ) {
      camera.fov *= 0.916
      camera.setViewOffset(innerWidth, innerHeight, 0, innerHeight * 0.066, innerWidth, innerHeight)
      camera.updateProjectionMatrix()
    }
  }
  let first = true
  stage.render = () => {
    director(i / Math.max(1, shot.frames - 1))
    draw(first)
    first = false
  }
  stage.motionBlur = !['squash', 'walkers', 'bounce', 'drop'].includes(id)
  const clock = performance.now() + 64
  let next = 0,
    ticks = 0
  const render = async (n, pre = false) => {
    i = n
    if (!pre) {
      if (shot.trace) {
        while (next < n) {
          next++
          replay(shot.from + next / 60)
        }
      } else {
        const target = Math.round((n + 1) * 2 * (shot.rate || 1))
        while (ticks < target) {
          advance()
          ticks++
        }
      }
    }
    renderer.info.reset()
    renderer._nodes.nodeFrame.update()
    frame(clock + (1000 * n) / 60)
    if (shot.trace) {
      document.querySelector('#rivalName').textContent = otherName
    }
    for (const a of document.getAnimations()) {
      a.pause()
      a.currentTime = ((shot.start + n) / 60) * 1000
    }
    if (window.titles) window.titles(shot, n, playerName)
    await renderer.backend.device.queue.onSubmittedWorkDone()
    const state = {
      f: n,
      t: g.timer,
      s: g.lap.s,
      v: c.groundSpeed,
      x: c.x,
      z: c.z,
      y: c.elevation,
      alt: rival.elevation,
      drift: g.driftBest,
      bumps: g.playerBumps,
      shake: Math.max(...c.gel.points.map(Math.abs)),
      wiper: g.wipers.phase,
      tunnel: c.ride?.tube || 0,
      up: c.ride?.up.y ?? 1,
      bounces: lost?.bounces || 0,
      radio: radio.current.title,
      walker: walker ? [walker.x, walker.y, walker.z] : undefined,
    }
    return { state, packets: packets.splice(0) }
  }
  // Build all pipelines and settle the chase before the first retained frame.
  for (let n = -7; n < 0; n++) await render(n, true)
  window.renderTake = render
  return {
    scene: id,
    viewport: [innerWidth, innerHeight],
    canvas: [renderer.domElement.width, renderer.domElement.height],
    radio: radio.current?.title,
  }
}
