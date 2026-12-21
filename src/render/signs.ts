import { random, TAU } from '../game/math.ts'
import { countryName, skyway } from '../game/skyway.ts'
import { artTexture, canvas2d } from './gpu.ts'
type Paint = CanvasRenderingContext2D
type Hues = [string, string, string]
export type Tile = [number, number, number, number]
const ink = '#1a1039'
const flavors: Hues[] = [
  ['#f31b74', '#ffafcc', '#ffe16d'],
  ['#075acf', '#21fce2', '#faff9a'],
  ['#ff6331', '#ffde45', '#ffffd2'],
  ['#5720bb', '#d76efb', '#ffb4e3'],
  ['#072188', '#6950fb', '#69fdfa'],
  ['#ff0c5f', '#fc6f52', '#5d154f'],
  ['#057888', '#76ffc1', '#fff655'],
  ['#422162', '#f858ab', '#ffe9a1'],
]
const shops = [
  ['うさぎ', 'USAGI'],
  ['ミント', 'MINT LAB'],
  ['たこ焼', 'TAKO • 8'],
  ['星空', 'STAR BAR'],
  ['ゲーム', 'PIXEL CLUB'],
  ['いちご', 'ICHIGO'],
  ['喫茶店', 'MATCHA'],
  ['ナイト', 'NIGHT FM'],
  ['さくら', 'SAKURA'],
  ['スパ', 'SODA SPA'],
  ['ラーメン', 'RAMEN'],
  ['もちもち', 'MOCHI'],
  ['電気', 'DENKI'],
  ['ゼリー', 'JELLY CO.'],
  ['ホテル', 'HOTEL'],
  ['プリン', 'PURIN'],
]
const rnd = random(752156)
const font = 'Arial Black, Hiragino Sans, sans-serif'
const label = (
  g: Paint,
  text: string,
  x: number,
  y: number,
  size: number,
  w: number,
  color = 'white',
  outline = 0,
) => {
  g.fillStyle = color
  g.font = '900 ' + size + 'px ' + font
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  if (outline) {
    g.strokeStyle = ink
    g.lineWidth = outline
    g.lineJoin = 'round'
    g.strokeText(text, x, y, w)
  }
  g.fillText(text, x, y, w)
}
const oval = (g: Paint, x: number, y: number, w: number, h: number, col: string, tilt = 0) => {
  g.fillStyle = col
  g.beginPath()
  g.ellipse(x, y, w, h, tilt, 0, TAU)
  g.fill()
}
function star(g: Paint, x: number, y: number, r: number, c: string) {
  g.fillStyle = c
  g.beginPath()
  for (let i = 0; i < 8; i++) {
    const a = (i * TAU) / 8
    const k = i % 2 ? r * 0.323 : r
    g.lineTo(x + k * Math.cos(a), y + k * Math.sin(a))
  }
  g.closePath()
  g.fill()
}

function fade(g: Paint, w: number, h: number, a: string, b: string) {
  const grad = g.createLinearGradient(0, 0, w * 0.28, h)
  grad.addColorStop(0, a)
  grad.addColorStop(1, b)
  g.fillStyle = grad
  g.fillRect(0, 0, w, h)
}

// An original cast of illustrated mascots for the city's luminous hoardings.
export function mochi(g: Paint, x: number, y: number, scale: number, style: number, color: string) {
  g.save()
  g.translate(x, y)
  g.scale(scale, scale)
  g.rotate(-0.08)
  g.lineJoin = 'round'
  g.lineCap = 'round'
  for (const s of [-1, 1]) {
    const ear = style % 4
    if (ear === 0 || ear === 1) {
      oval(g, 69 * s, ear === 1 ? -92 : -68, ear === 1 ? 26 : 32, ear === 1 ? 73 : 43, ink, s * 0.33)
      oval(g, 69 * s, ear === 1 ? -94 : -68, ear === 1 ? 19 : 25, ear === 1 ? 62 : 36, color, s * 0.33)
      oval(g, 69 * s, ear === 1 ? -102 : -75, 10, ear === 1 ? 48 : 17, '#ff78a3', s * 0.33)
    } else oval(g, s * 83, -56, 39, 32, color)
  }
  const c = g.createLinearGradient(0, -86, 0, 72)
  c.addColorStop(0, 'white')
  c.addColorStop(0.22, color)
  c.addColorStop(0.97, color)
  c.addColorStop(1, 'white')
  g.fillStyle = c
  g.strokeStyle = ink
  g.lineWidth = 7
  g.beginPath()
  g.moveTo(-119, 42)
  g.bezierCurveTo(-106, -36, -91, -97, 0, -97)
  g.bezierCurveTo(87, -97, 109, -34, 119, 42)
  g.bezierCurveTo(135, 107, -135, 107, -119, 42)
  g.closePath()
  g.fill()
  g.stroke()
  for (const s of [-1, 1]) {
    oval(g, 59 * s, 82, 28, 16, ink)
    oval(g, 59 * s, 80, 21, 12, color)
    oval(g, 73 * s, 28, 21, 11, '#ff7295')
    if (style % 2 && s > 0) {
      g.strokeStyle = ink
      g.lineWidth = 9
      g.beginPath()
      g.moveTo(62, -21)
      g.lineTo(31, -4)
      g.lineTo(60, 9)
      g.stroke()
    } else {
      oval(g, 44 * s, -4, 16, 25, ink)
      oval(g, 44 * s, 7, 10, 8, '#7050ec')
      oval(g, 44 * s - 5, -14, 6, 8, '#fff')
      oval(g, 44 * s + 6, 5, 3, 3, '#fff')
    }
  }
  g.fillStyle = ink
  g.beginPath()
  g.arc(0, 14, 17, 0, Math.PI)
  g.fill()
  oval(g, 0, 24, 9, 4, '#ff7097')
  oval(g, -51, -60, 26, 11, 'white', -0.52)
  oval(g, -77, -34, 7, 9, 'white', 0.46)
  g.restore()
}

function poster(g: Paint, i: number) {
  const [base, hi, gold] = flavors[i]
  fade(g, 512, 768, base, hi)
  g.fillStyle = '#ffffff27'
  for (let j = 0; j < 18; j++) {
    g.save()
    g.translate(256, 372)
    g.rotate((j * TAU) / 18)
    g.beginPath()
    g.lineTo(-49, -540)
    g.lineTo(49, -540)
    g.lineTo(0, 0)
    g.fill()
    g.restore()
  }
  for (let j = 0; j < 31; j++) star(g, rnd() * 512, rnd() * 768, 6 + rnd() * 28, j % 2 ? 'white' : gold)
  oval(g, 256, 380, 216, 214, '#ffffff5b')
  g.save()
  g.translate(256, 375)
  g.rotate(0.03 * (i - 3))
  mochi(g, 0, 0, 1.743, (i + 1) % 4, [hi, gold, '#ff83ae', '#49ffea'][i % 4])
  g.restore()
  g.save()
  g.translate(256, 111)
  g.rotate(-0.09)
  label(g, shops[i][0], 0, 0, 103, 473, '#fff', 19)
  g.restore()
  g.fillStyle = ink
  g.fillRect(0, 623, 512, 145)
  label(g, shops[i][1], 255, 680, 84, 455, gold)
  label(
    g,
    [
      'SUGAR  •  POP',
      'REFRESH!',
      'HOT & FRESH',
      'OPEN TILL 5',
      '1F  /  2F  /  3F',
      'EVERY DAY',
      '100% MOCHI',
      'FM  88.3',
    ][i],
    256,
    741,
    25,
    416,
  )
}
function vertical(g: Paint, i: number) {
  const [base, hi, gold] = flavors[i % 8]
  const dark = i % 3 === 1
  fade(g, 256, 896, dark ? ink : base, dark ? '#061469' : hi)
  g.strokeStyle = dark ? hi : '#fff8d8'
  g.lineWidth = 8
  g.beginPath()
  g.roundRect(10, 9, 236, 877, 39)
  g.stroke()
  if (i % 2) mochi(g, 128, 122, 0.613, i, hi)
  else star(g, 128, 105, 68, gold)
  const title = shops[i][0]
  for (let j = 0; j < title.length; j++)
    label(
      g,
      title[j],
      128,
      205 + (552 * (j + 0.5)) / title.length,
      155,
      202,
      dark ? gold : 'white',
      dark ? 0 : 11,
    )
  label(g, shops[i][1], 128, 823, 49, 203, dark ? hi : ink)
}
function strip(g: Paint, i: number) {
  const [base, hi, gold] = flavors[i % 8]
  const dark = i % 3 === 1
  fade(g, 768, 192, dark ? ink : hi, dark ? '#001b44' : base)
  const names = shops[i]
  if (i % 2 === 0) mochi(g, 94, 105, 0.633, i, gold)
  else star(g, 86, 94, 67, hi)
  label(g, names[i % 4 === 0 ? 0 : 1], 438, 91, 115, 538, dark ? hi : 'white', !dark ? 9 : 0)
  g.fillStyle = gold
  g.fillRect(7, 176, 754, 8)
}
function lozenge(g: Paint, x: number, y: number, w: number, h: number, r: number, col: string) {
  g.fillStyle = col
  g.beginPath()
  g.roundRect(x, y, w, h, r)
  g.fill()
}

// Two painted depth planes per shop, seen through the three-dimensional
// window recesses. Alpha in the counter plane leaves space around objects.
function shopkeeper(g: Paint, x: number, y: number, scale: number, i: number, c: string) {
  g.save()
  g.translate(x, y)
  g.scale(0.53, 1)
  mochi(g, 0, 0, scale, i, c)
  g.restore()
}
function shop(g: Paint, i: number) {
  const [a, b, c] = flavors[i % 8]
  g.scale(512 / 768, 384 / 512)
  const warm = i % 2 === 0
  fade(g, 768, 512, ink, warm ? '#ae592e' : a)
  g.fillStyle = b + '40'
  for (let j = 0; j < 24; j++) g.fillRect(j * 34, 0, 7, 512)
  if ([2, 3, 6, 8, 10, 11, 15].includes(i)) {
    // Menus and wood panelling in the izakaya and tea rooms.
    for (let j = 0; j < 8; j++) {
      const x = j * 94 + 19
      lozenge(g, x, 108, 69, 184, 3, j % 2 ? ink : '#ffe1a5')
      const menu = ['うどん', 'みそ', 'たこ', '珈琲', '抹茶', 'すし', '茶', '大福'][j]
      for (let k = 0; k < menu.length; k++) label(g, menu[k], x + 35, 140 + k * 44, 32, 42, j % 2 ? c : ink)
      label(g, String(400 - j * 20), x + 34, 270, 18, 50, a)
    }
    for (let j = 0; j < 7; j++) {
      const x = 17 + 112 * j
      lozenge(g, x, 361, 93, 19, 8, ink)
      lozenge(g, x + 35, 380, 16, 110, 4, ink)
      lozenge(g, x, 361, 93, 5, 2, b)
    }
  } else if ([4, 7, 12].includes(i)) {
    // A row of jelly arcade cabinets.
    for (let j = 0; j < 6; j++) {
      const x = j * 128
      lozenge(g, x, 93, 122, 369, 13, ink)
      lozenge(g, x + 5, 101, 112, 47, 9, j % 2 ? b : a)
      label(g, j % 2 ? 'JELLY' : 'GO!', x + 60, 126, 31, 96, c, 4)
      lozenge(g, x + 8, 169, 106, 116, 14, j % 2 ? a : b)
      shopkeeper(g, x + 61, 227, 0.419, j, c)
      lozenge(g, x, 302, 122, 8, 2, b)
      for (let k = 0; k < 4; k++) oval(g, x + 17 + 29 * k, 321, 7, 4, k % 2 ? b : c)
      lozenge(g, x + 43, 351, 34, 49, 5, '#030829')
      lozenge(g, x + 48, 367, 24, 6, 2, a)
    }
  } else {
    for (let shelf = 0; shelf < 4; shelf++) {
      const y = 154 + shelf * 76
      for (let j = 0; j < 24; j++) {
        const x = j * 33 - 11
        const col = [a, b, c, '#ffd6ae', '#f87499'][Math.floor(rnd() * 5)]
        const h = rnd() * 29 + 34
        lozenge(g, x, y - h, 24, h, 5, col)
        lozenge(g, x + 6, y - h - 5, 12, 6, 2, c)
        lozenge(g, x + 3, y - 22, 18, 14, 2, '#fff9d3')
        lozenge(g, x + 4, y - 17, 16, 5, 2, a)
      }
      g.fillStyle = ink
      g.fillRect(0, y, 768, 13)
      g.fillStyle = c
      g.fillRect(0, y, 768, 4)
    }
  }
  g.fillStyle = '#1a103985'
  g.fillRect(0, 0, 768, 512)
  for (let lamp = 0; lamp < 4; lamp++) {
    const x = 96 + lamp * 182
    const light = g.createRadialGradient(x, 102, 1, x, 102, 184)
    light.addColorStop(0, warm ? '#ffae44ba' : b + 'c9')
    light.addColorStop(1, '#00000000')
    g.fillStyle = light
    g.fillRect(x - 189, 0, 378, 319)
    g.fillStyle = ink
    g.fillRect(x - 2, 0, 4, 73)
    oval(g, x, 75, 18, 25, c)
    oval(g, x, 76, 10, 18, 'white')
  }
  g.fillStyle = ink
  g.fillRect(0, 452, 768, 60)
}

function counter(g: Paint, i: number) {
  const [a, b, c] = flavors[i % 8]
  g.scale(512 / 768, 384 / 512)
  // Above the serving hatch
  lozenge(g, 0, 0, 768, 27, 4, ink)
  lozenge(g, 0, 13, 768, 4, 1, b)
  if ([2, 3, 6, 8, 10, 11].includes(i)) {
    for (let j = 0; j < 5; j++) {
      const x = 44 + j * 167
      lozenge(g, x, 21, 3, 98, 1, ink)
      oval(g, x, 115, 16, 40, a)
      oval(g, x - 5, 115, 7, 34, b)
      lozenge(g, x - 11, 76, 22, 8, 3, ink)
      lozenge(g, x - 11, 149, 22, 8, 3, ink)
    }
  } else {
    for (const x of [101, 648]) {
      lozenge(g, x, 13, 4, 75, 1, ink)
      lozenge(g, x - 69, 83, 138, 59, 11, ink)
      label(g, x === 101 ? 'OPEN' : shops[i][0], x, 113, 32, 116, x === 101 ? c : b)
    }
  }
  // Large windows with small tables, a register and the shopkeeper.
  const clerk = i % 2 === 0 ? 229 : 565
  shopkeeper(g, clerk, 260, 0.803, i + 1, b)
  lozenge(g, clerk - 192, 307, 375, 196, 12, ink)
  lozenge(g, clerk - 192, 307, 375, 16, 5, c)
  lozenge(g, clerk - 192, 330, 375, 5, 2, b)
  lozenge(g, clerk - 151, 249, 91, 58, 6, '#181130')
  lozenge(g, clerk - 146, 254, 81, 43, 4, b)
  label(g, shops[i][1], clerk - 6, 395, 44, 16 * shops[i][1].length, b)
  for (let j = 0; j < 4; j++) {
    const x = clerk + 67 + j * 30
    if (i === 1 || i === 4 || i === 7) {
      lozenge(g, x - 11, 262, 23, 45, 6, j % 2 ? a : b)
      lozenge(g, x - 10, 274, 21, 14, 4, c)
    } else {
      oval(g, x, 293, 16, 14, j % 2 ? b : c)
      oval(g, x - 6, 287, 5, 3, 'white')
    }
  }
  const side = i % 2 === 0 ? 611 : 154
  lozenge(g, side - 93, 374, 186, 16, 4, b)
  lozenge(g, side - 8, 389, 16, 118, 5, ink)
  shopkeeper(g, side + 37, 323, 0.662, (i + 3) % 4, c)
  lozenge(g, side - 56, 339, 26, 35, 5, a)
  lozenge(g, side - 54, 345, 22, 9, 3, c)
  lozenge(g, 0, 475, 768, 37, 2, ink)
}

function wayfinding(g: Paint, i: number) {
  const hue = ['#84ffef', '#ffe673', '#ffec9d', '#ff93c5', '#82ffee', '#eee5ff', '#ff9c9a', '#8cffee'][i]
  const bright = i === 1 || i === 2
  const title = [
    'ORBIT HOTEL',
    'NOVA CITY',
    'SKY LOOP',
    'SUN LOOP',
    'CLOUD ROLL',
    'NOVA ROLL',
    'JUMP',
    'SUBWAY',
  ][i]
  const part = skyway.sections.find((s) => s.name.toUpperCase() === (i === 6 ? 'HARBOUR JUMP' : title))
  fade(g, 512, 128, bright ? '#3f224c' : '#201647', '#070c28')
  lozenge(g, 5, 5, 502, 118, 18, hue)
  lozenge(g, 9, 9, 494, 110, 16, bright ? '#331f46' : '#121437')
  if (part?.min) {
    label(g, title, 145, 65, 56, 238, 'white')
    lozenge(g, 274, 17, 217, 94, 13, hue)
    label(g, String(part.min) + '+', 358, 67, 65, 146, ink)
    label(g, 'KM/H', 458, 65, 27, 58, ink)
  } else {
    if (i === 0) {
      oval(g, 69, 66, 32, 32, hue)
      oval(g, 82, 57, 30, 29, '#121437')
      star(g, 89, 50, 16, '#ffe686')
    } else mochi(g, 69, 70, 0.38, i, hue)
    label(g, title, 301, 66, 76, 363, hue)
  }
}

export function makeSigns() {
  const size = 4096
  const c = canvas2d(size, size)
  const tiles: Record<string, Tile[]> = {}
  function series(
    name: string,
    start: number,
    w: number,
    h: number,
    columns: number,
    count: number,
    render: (g: Paint, i: number) => void,
  ) {
    tiles[name] = []
    for (let i = 0; i < count; i++) {
      const x = (i % columns) * w + (name === 'arcade' ? 768 : name === 'travel' ? 3840 : 0),
        y = start + Math.floor(i / columns) * h
      c.save()
      c.translate(x, y)
      c.beginPath()
      c.rect(0, 0, w, h)
      c.clip()
      render(c, i)
      c.restore()
      tiles[name].push([(x + 3) / size, (y + 3) / size, (x + w - 3) / size, (y + h - 3) / size])
    }
  }
  series('poster', 0, 512, 768, 8, 8, poster)
  series('blade', 768, 256, 896, 16, 16, vertical)
  // Four shorter rows leave a 128px strip for the factory wayfinding.
  // Keep the existing artwork coordinates and the travel tiles at right.
  series('banner', 1664, 768, 160, 5, 16, (g, i) => {
    g.scale(1, 160 / 192)
    strip(g, i)
  })
  // The last banner occupies only the first slot in this atlas row.
  series('arcade', 2144, 768, 160, 4, 4, (g, i) => {
    g.scale(1, 160 / 192)
    const colors = ['#ff2471', '#643fff', '#031445', '#e24a12']
    const texts = ['MOCHI MALL', 'SODA ARCADE', 'CITY EXIT', 'FOOD COURT']
    fade(g, 768, 192, colors[i], ['#c51595', '#0cc1cc', '#00687c', '#f32255'][i])
    for (const x of [74, 694]) {
      star(g, x, 63, 26, '#ffeb7f')
      star(g, x - 11, 124, 12, 'white')
    }
    label(g, texts[i], 384, 80, 94, 564, 'white', 9)
    label(
      g,
      [
        'モチ・モール    ★    01',
        'ゲームセンター    ★    02',
        '出口    ↓    EXIT',
        'フードコート    ★    03',
      ][i],
      384,
      153,
      34,
      547,
      '#fff6b9',
    )
  })
  series('works', 2304, 480, 128, 8, 8, (g, i) => {
    const title = ['CANDYWORKS', 'FAST', 'SHORT', 'SUGAR PIER', 'TAFFY BEND', 'THE WRAP', '600 M', 'MERGE'][i]
    const accent = ['#ffdf4c', '#48ffe9', '#ff4b8d', '#ffd64d', '#fd6ba7', '#fbbe61', '#fff072', '#ffe388'][i]
    const belt = i === 1 || i === 2
    fade(g, 480, 128, belt ? '#100f37' : '#43068e', i === 1 ? '#03556c' : '#bd155d')
    for (const y of [5, 119]) lozenge(g, 0, y, 480, 4, 2, accent)
    if (belt) {
      const left = i === 1
      g.save()
      g.translate(left ? 62 : 418, 64)
      g.rotate(left ? 0.74 : -0.74)
      g.fillStyle = accent
      g.beginPath()
      for (const [x, y] of [
        [-12, -42],
        [12, -42],
        [12, 2],
        [31, 2],
        [0, 36],
        [-31, 2],
        [-12, 2],
      ])
        g.lineTo(x, y)
      g.closePath()
      g.fill()
      g.restore()
      const center = left ? 284 : 196
      label(g, title, center, 46, 68, 355, accent)
      label(g, left ? '320 m    +9 m/s' : '240 m    −6 m/s', center, 97, 34, 338, 'white')
    } else {
      mochi(g, 65, 75, 0.404, i % 4, accent)
      label(g, title, 291, 68, i === 6 ? 88 : 62, 341, 'white', 6)
      star(g, 122, 38, 10, '#ffec91')
    }
  })
  series('shop', 2432, 512, 384, 8, 16, shop)
  series('counter', 3200, 512, 384, 8, 16, counter)
  series('sky', 3968, 512, 128, 8, 8, wayfinding)
  series('travel', 1664, 256, 64, 1, 12, (g, i) => {
    const names = [
      'PEARL SPIRE',
      'SPIRE DIVE',
      'AIM FOR ◎',
      'CITY RETURN',
      countryName.toUpperCase(),
      'RIVER PASS',
      'ORCHARD',
      'MEADOWS',
      'JELLY BAY',
      'ALPINE ESCAPE',
      'DRIFT ZONE',
      'SUMMIT 448 M',
    ]
    fade(
      g,
      256,
      64,
      i >= 9 ? '#3f1d86' : i < 4 ? '#32138b' : '#055680',
      i >= 9 ? '#de2057' : i < 4 ? '#dd1972' : '#0aa483',
    )
    label(g, names[i], 128, 34, 37, 232, '#fff2c7', 4)
  })
  const map = artTexture(c)
  map.flipY = false
  map.anisotropy = 4
  return { tiles, map }
}
