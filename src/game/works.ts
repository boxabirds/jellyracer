import { factory, feed, footprint, liftX, splitZ } from './candy.ts'
import { clamp, distance, mix, mod, smooth, type XZ } from './math.ts'
import type { Obstacle } from './collision.ts'

// Everything on the production floor shares metres in world space, including
// the floor map, the lane survey, moving machinery and room collision tests.
export const coatTime = 1.65
// The last metres of this aisle are flat and merge directly onto the lift.
export const liftMouth = { x: liftX + 14, z: 1326, heading: -Math.PI / 2 }
export const floorY = factory.floor + 0.08
export const flavours = [0xff3475, 0x25e9bf, 0xffa02e, 0xa16aff, 0x53cfff]
export const floorPoint = (x: number, z: number) =>
  footprint({ x, z }) &&
  x > factory.west + 2 &&
  x < factory.east - 2 &&
  z > factory.north + 2 &&
  z < factory.south - 2
export const vats = [
  { x: 884, z: 1326, r: 38, axis: 0, dye: 0, rate: 0.53 },
  { x: 884, z: 1406, r: 32, axis: Math.PI / 2, dye: 1, rate: -0.61 },
  { x: 832, z: 1182, r: 27, axis: 0, dye: 2, rate: 0.76 },
]
export type Kettle = (typeof vats)[number]
export const gapRadius = 13
export const armWidth = 5.7
export function arm(vat: Kettle, time: number) {
  // Geneva drive. Dwell at each transfer while the next batch pours.
  const phase = (time * Math.abs(vat.rate)) / Math.PI + vat.dye * 0.34
  return (
    vat.axis +
    Math.sign(vat.rate) * Math.PI * (Math.floor(phase) + smooth(((((phase % 1) + 1) % 1) - 0.38) / 0.62))
  )
}
export function bridge(vat: Kettle, p: XZ, time: number) {
  const dx = p.x - vat.x,
    dz = p.z - vat.z
  const along = vat.axis ? dz : dx,
    across = vat.axis ? dx : dz
  if (Math.abs(along) >= gapRadius - 0.2 && Math.abs(across) < 9.24) return 'apron'
  const a = arm(vat, time)
  if (
    Math.abs(dz * Math.cos(a) - dx * Math.sin(a)) < armWidth &&
    Math.abs(dx * Math.cos(a) + dz * Math.sin(a)) < gapRadius + 1
  )
    return 'arm'
  return 'syrup'
}
export function docked(vat: Kettle, time: number) {
  return Math.abs(Math.sin(arm(vat, time) - vat.axis)) < 0.27
}
export const rollHeight = (x: number, z: number) => {
  const wave = (px: number, pz: number, w: number, h: number, peak: number) => {
    const d = ((x - px) / w) ** 2 + ((z - pz) / h) ** 2
    return d >= 1 ? 0 : peak * (1 - d) ** 2
  }
  return (
    wave(796, 1386, 28, 49, 1.65) +
    wave(964, 1192, 55, 24, 1.35) +
    wave(1145, 1348, 20, 40, 1.55) +
    wave(901, 1504, 48, 14, 0.74)
  )
}
export const floorHeight = (x: number, z: number) => (footprint({ x, z }) ? floorY + rollHeight(x, z) : 0)
export const islands: (Obstacle & {
  kind: 'rack' | 'tank' | 'packer' | 'bin' | 'boiler' | 'pillar'
  dye: number
})[] = []
function add(
  kind: (typeof islands)[number]['kind'],
  x: number,
  z: number,
  hw: number,
  hd: number,
  r: number,
  dye: number,
) {
  islands.push({ x, z, hw, hd, r, kind, dye })
}
// Double-sided pallet racks have end aisles and gaps for cut-throughs.
for (const [i, [x, z, w, d]] of [
  [798, 1507, 42, 4],
  [942, 1505, 31, 5],
  [820, 1426, 5, 16],
  [743, 1391, 6, 34],
  [953, 1408, 6, 24],
  [983, 1270, 5, 19],
  [862, 1259, 20, 4],
  [928, 1170, 26, 5],
  [1015, 1166, 15, 5],
  [1041, 1412, 5, 27],
  [1086, 1420, 5, 24],
  [1142, 1405, 5, 20],
  [1179, 1331, 5, 15],
  [1160, 1504, 20, 4],
  [1055, 1504, 22, 4],
  [763, 1184, 5, 19],
  [1177, 1290, 8, 6],
].entries())
  add('rack', x, z, w, d, 1.3, i % 5)
for (const [i, [x, z, r]] of [
  [777, 1365, 11],
  [772, 1420, 10],
  [968, 1442, 8],
  [960, 1364, 10],
  [938, 1253, 10],
  [862, 1284, 7],
  [790, 1262, 8],
  [1022, 1212, 10],
  [1055, 1328, 10],
  [1127, 1300, 9],
  [1048, 1467, 9],
].entries())
  add('tank', x, z, r, r, r, i % 5)
for (const [i, [x, z, hw, hd]] of [
  [779, 1453, 52, 4.4],
  [779, 1487, 52, 4.4],
  [819, 1364, 11, 6],
  [954, 1220, 21, 6],
  [1080, 1260, 14, 5],
  [1134, 1458, 11, 6],
].entries())
  add('packer', x, z, hw, hd, 2, i % 5)
for (const [i, [x, z, w, d]] of [
  [1071, 1166, 9, 5],
  [1099, 1201, 10, 5],
  [1150, 1171, 13, 6],
  [1177, 1211, 6, 7],
  [1055, 1208, 5, 9],
].entries())
  add('bin', x, z, w, d, 1.5, (i + 2) % 5)
// Fixed equipment shared with the overhead confectionery lines.
export const fixedKettles = [
  { x: 1116, z: 1252, r: 22, h: 25, c: 0xff8d38 },
  { x: 1171, z: 1370, r: 20, h: 30, c: 0x20ffe0 },
  { x: 895, z: splitZ, r: 8.33, h: 27.2, c: 0xff8d38 },
  { x: 1037, z: 1271, r: 9, h: 24, c: 0xff438a },
  { x: 1097.5, z: 1361, r: 9, h: 31, c: 0xffea59 },
  { x: 1166, z: 1446, r: 18, h: 43, c: 0xb085ff },
]
for (const { x, z, r } of fixedKettles) add('boiler', x, z, r, r, r, 0)
for (const [x, z, r] of [
  [880, 1178, 14.1],
  [1068, 1188, 12.9],
  [966, 1165.5, 9],
  [966, 1288.5, 9],
  [1053, 1487, 9],
  [1163, 1487, 9],
])
  add('pillar', x, z, r, r, r, 0)
const walls: Obstacle[] = [
  { x: factory.west, z: 1336, hw: 4, hd: 200, r: 1 },
  { x: factory.east, z: 1336, hw: 4, hd: 200, r: 1 },
  { x: 960, z: factory.north, hw: 244, hd: 4, r: 1 },
  { x: 960, z: factory.south, hw: 244, hd: 4, r: 1 },
]
// The ascending half of the hairpin is solid. Leave an underpass once
// the underside clears the tallest car and chase camera.
export const liftBases = Array.from({ length: 17 }, (_, i) => {
  const a = Math.PI / 2 + i * 0.125
  return { x: liftX + Math.cos(a) * 48, z: 1278 + Math.sin(a) * 48, hw: 8.8, hd: 8.8, r: 8.8 }
})
export const floorObstacles = [...islands, ...walls, ...liftBases]
export const floorNodes: XZ[] = []
for (const x of [738, 757, 794, 818, 841, 884, 928, 948, 982, 1008, 1024, 1062, 1096, 1125, 1145, 1183])
  for (const z of [1158, 1194, 1214, 1247, 1277, 1301, 1326, 1350, 1379, 1404, 1436, feed, 1492, 1517])
    if (
      floorObstacles.every(
        (b) =>
          Math.hypot(
            Math.max(0, Math.abs(x - b.x) - b.hw + b.r),
            Math.max(0, Math.abs(z - b.z) - b.hd + b.r),
          ) >
          b.r + 4.1,
      ) &&
      vats.every((v) => distance(v, { x, z }) > v.r + 2)
    )
      floorNodes.push({ x, z })

// The narrow turning aisle west of the cold store has room for only
// one rig. Include both ends so route finding can see around the rack.
floorNodes.push({ x: 898, z: 1158 }, { x: 898, z: 1183 })
// The pink crossing already lines up with a row. Connect both ends of
// the other two spans to nearby aisles, leaving the pickups on dry land.
export const aisleNodes = [
  ...floorNodes,
  { x: 884, z: 1369 },
  { x: 884, z: 1445 },
  { x: 798, z: 1182 },
  { x: 862, z: 1182 },
]

// Cargo placed at the edge of an aisle falls INTO it. The four pieces
// retain their own resting centres and can catch a following car.
export const stacks = [
  [834, 1475, 0, -1],
  [909, 1464, 0, 1],
  [980, 1451, -1, -1],
  [1002, 1403, 1, 0],
  [927, 1332, 0, -1],
  [831, 1320, 0, 1],
  [836, 1417, -1, 0],
  [792, 1350, 0, 1],
  [771, 1501, 0, -1],
  [870, 1500, 0, 1],
  [944, 1374, -1, 0],
  [1024, 1473, 1, 0],
  [1062, 1398, 1, 0],
  [1097, 1440, 1, 0],
  [1141, 1376, -1, 0],
  [1073, 1322, 0, -1],
  [1176, 1266, -1, 0],
  [1102, 1189, 0, -1],
  [1150, 1203, -1, 0],
  [1059, 1230, -1, 0],
  [998, 1203, 0, 1],
  [897, 1206, 1, 0],
  [837, 1277, -1, 0],
  [754, 1346, -1, 0],
  [933, 1514, 0, -1],
  [1095, 1488, 1, 0],
  [1055, 1450, 1, 0],
  [1138, 1319, 0, 1],
  [973, 1303, -1, 0],
  [957, 1435, -1, 0],
].map(([x, z, dx, dz], id) => ({
  id,
  x,
  z,
  open: id % 3 === 0,
  dx: dx / Math.hypot(dx, dz),
  dz: dz / Math.hypot(dx, dz),
  dye: id % 5,
}))
export type Topple = { id: number; at: number; by: number }
export const resetAfter = 8
export const tippedAt = (events: readonly Topple[], id: number, time: number) => {
  const event = events.find((t) => t.id === id)
  return event && time >= event.at && time - event.at < resetAfter ? time - event.at : -1
}
export function domino(p: (typeof stacks)[number], i: number, age: number) {
  const drop = age < 0 ? 0 : smooth((age - 0.03 * i) / 0.58)
  const angle = drop * Math.PI * 0.5
  const lag = Math.max(0, age - 0.58 - i * 0.03)
  const offset = (1.85 * i + 0.68) * Math.sin(angle) + drop * (i % 2) * 0.38
  const y =
    0.82 +
    1.74 * i * Math.cos(angle) +
    Math.abs(Math.sin(lag * 12)) * Math.exp(-lag * 4.5) * (0.35 + i * 0.38)
  return {
    x: p.x + offset * p.dx,
    z: p.z + offset * p.dz,
    y,
    angle,
    scale: age < 0 ? 1 : smooth((resetAfter - age) / 0.59),
  }
}
export function stackContact(x: number, z: number, heading: number, half: number) {
  const s = Math.sin(heading),
    c = Math.cos(heading)
  return stacks.find((p) => {
    if (Math.abs(p.x - x) > 4.3 || Math.abs(p.z - z) > 4.3) return false
    const m = clamp((p.x - x) * s - (p.z - z) * c, 1 - half, half - 1)
    return (x + s * m - p.x) ** 2 + (z - c * m - p.z) ** 2 < 2.17 ** 2
  })
}
// No random positions per client. Loads stop at both docks, changing
// height while the forks pick up the pallet and set it down.
export const shuttles = [
  [858, 1446, 858, 1510, 11.6],
  [936, 1495, 936, 1301, 27.5],
  [981, 1373, 1088, 1373, 16.3],
  [1024, 1432, 1024, 1315, 17.5],
  [1069, 1302, 1069, 1476, 24.1],
  [1101, 1468, 1101, 1380, 15.2],
  [981, 1191, 1041, 1191, 13.7],
  [1119, 1176, 1119, 1218, 10.9],
  [799, 1340, 799, 1440, 17.8],
  [823, 1304, 830, 1216, 16.5],
  [1071, 1480, 1135, 1480, 11.8],
  [968, 1305, 968, 1348, 9.8],
].map(([x, z, x1, z1, period], i) => ({ x, z, x1, z1, period, dye: i % 5 }))
const handoff = 0.446
export const forkReach = 2.67
export const carryReach = 1.56
export const shiftTime = (i: number, time: number) => mod(time / shuttles[i].period + 0.21 + i * 0.317, 1)
export function dispatch(line: (typeof shuttles)[number], i: number, time: number) {
  const t = shiftTime(i, time)
  const forward = t < 0.5,
    u = mod(t, 0.5) * 2
  const d = smooth((u - 0.09) / 0.73),
    f = forward ? d : 1 - d
  const bearing = Math.atan2(line.x1 - line.x, line.z1 - line.z)
  const turn = smooth((u - (forward ? 0.9 : 0.82)) / 0.097)
  const loaded = t < handoff
  return {
    x: mix(line.x, line.x1, f),
    z: mix(line.z, line.z1, f),
    yaw: bearing + Math.PI * (+!forward + turn),
    lift: loaded ? smooth(u / 0.11) * smooth((handoff - t) / 0.05) : 0,
    loaded,
  }
}

// The loaders stand one arm's reach to either side of the pallet. Their
// walking paths, handoffs and the fork carriage use the same clock.
export const workers = shuttles.flatMap(({ x, z, x1, z1 }, i) => {
  const dx = x1 - x,
    dz = z1 - z,
    len = Math.hypot(dx, dz)
  const fx = dx / len,
    fz = dz / len
  const a = x + fx * forkReach,
    b = z + fz * forkReach
  const c = x1 + fx * forkReach,
    d = z1 + fz * forkReach
  return [
    [a + fz * carryReach, b - fx * carryReach, a + 8 * fz, b - 8 * fx],
    [c - fz * carryReach, d + fx * carryReach, c - 8 * fz, d + 8 * fx],
    [x + dx * 0.58 + fz * 8, z + dz * 0.58 - fx * 8, x + dx * 0.58 - fz * 8, z + dz * 0.58 + fx * 8],
    [x + dx * 0.76 + fz * 5, z + dz * 0.76 - fx * 5, x + dx * 0.9 + fz * 5, z + dz * 0.9 - fx * 5],
  ].map(([a, b, c, d], job) => ({ x: a, z: b, x1: c, z1: d, job, line: i }))
})
// Inspectors at the moulds and mixers, runners between the racks and a
// smaller crew sorting rejects in the yard.
for (const [x, z, x1, z1] of [
  [746, 1459, 758, 1459],
  [750, 1480, 769, 1480],
  [778, 1460, 805, 1460],
  [782, 1480, 796, 1480],
  [809, 1481, 822, 1481],
  [812, 1459, 829, 1459],
  [846, 1450, 846, 1479],
  [873, 1456, 902, 1456],
  [886, 1481, 915, 1481],
  [908, 1458, 926, 1434],
  [919, 1418, 919, 1398],
  [916, 1359, 944, 1359],
  [967, 1416, 993, 1416],
  [972, 1396, 995, 1396],
  [984, 1424, 1005, 1452],
  [999, 1373, 1019, 1373],
  [1031, 1398, 1031, 1433],
  [1050, 1389, 1050, 1421],
  [1050, 1431, 1074, 1431],
  [1095, 1388, 1095, 1412],
  [1112, 1436, 1129, 1413],
  [1133, 1386, 1133, 1420],
  [1171, 1398, 1171, 1425],
  [1067, 1269, 1067, 1291],
  [984, 1339, 1007, 1320],
  [956, 1312, 933, 1312],
  [871, 1283, 884, 1283],
  [850, 1348, 850, 1371],
  [785, 1377, 785, 1411],
  [793, 1174, 793, 1215],
  [904, 1180, 919, 1180],
  [950, 1186, 958, 1208],
  [1084, 1171, 1111, 1161],
  [1134, 1186, 1165, 1186],
  [1083, 1199, 1083, 1213],
  [1157, 1201, 1164, 1216],
])
  workers.push({ x, z, x1, z1, job: 4, line: workers.length % shuttles.length })

export function shift(worker: (typeof workers)[number], i: number, time: number) {
  const { job, line } = worker
  const facing = Math.atan2(worker.x - worker.x1, worker.z - worker.z1)
  if (job < 2) {
    const t = shiftTime(line, time)
    const dt = mod(t + (job === 0 ? 0 : -handoff) + 0.5, 1) - 0.5
    const reaching = smooth((Math.abs(dt) - 0.017) / 0.18)
    const carrying = job === 0 ? dt < 0 && dt > -0.239 : dt >= 0 && dt < 0.239
    const waiting =
      job === 0 ? +(dt <= -0.239) * smooth((dt + 0.5) * 9) : +(dt >= 0.239) * smooth((0.5 - dt) * 9)
    const lift = smooth(Math.abs(dt) * 16) * smooth((0.239 - Math.abs(dt)) * 16)
    const yaw = facing + Math.PI * smooth((Math.abs(dt) - 0.263) / 0.114)
    return {
      x: mix(worker.x, worker.x1, reaching),
      z: mix(worker.z, worker.z1, reaching),
      yaw,
      lift,
      carrying,
      waiting,
    }
  }
  const phase = time * (0.36 + (i % 7) * 0.025) + i
  const d = 0.5 - 0.5 * Math.cos(phase)
  return {
    x: mix(worker.x, worker.x1, d),
    z: mix(worker.z, worker.z1, d),
    yaw: facing + Math.PI * smooth(0.5 + Math.sin(phase) * 2.7),
    lift: 0,
    carrying: false,
    waiting: 0,
  }
}
export const chutes = [
  [874, 1470, 6.8],
  [1008, 1392, 8.3],
  [825, 1326, 7.1],
  [1063, 1356, 6.3],
  [1066, 1480, 6.9],
  [1122, 1201, 5.8],
  [789, 1387, 8],
  [835, 1264, 9],
].map(([x, z, period], i) => ({ x, z, period, dye: (i + 2) % 5 }))
export function dropAt(p: (typeof chutes)[number], time: number) {
  const t = mod(time + p.x * 0.063, p.period)
  return { age: t, warning: t > p.period - 1.42, height: Math.max(0, 12.5 - 11 * t * t) }
}
