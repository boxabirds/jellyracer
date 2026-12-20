// All type, vector marks and animation are rendered at delivery resolution.
// The wordmark is the same hand-built SVG used by the game itself.
export async function graphics({ shot, vertical: v, slot, logo }) {
  const id = shot.id,
    split = !!shot.split
  const w = v ? 1080 : split ? 960 : 1920,
    h = v ? (split ? 960 : 1920) : 1080
  const scale = innerWidth / w
  const native = shot.hud && id !== 'rush'
  const style = document.createElement('style')
  style.textContent = [
    '#ui{pointer-events:none!important}',
    '#ui>:not(#hud),#hud>*{visibility:hidden!important}',
    native ? '#gauge,#mapWrap{visibility:visible!important}' : '',
    id === 'drift' ? '#drift{visibility:visible!important}' : '',
    id === 'downpour' ? '#rival{visibility:visible!important}' : '',
    '#gauge,#mapWrap{bottom:' + (v ? 16.75 : 5) + 'vh!important}',
    '#gauge{right:' +
      (v ? 12.5 : 4.5) +
      'vw!important;width:' +
      Math.round(scale * (v ? 232 : 248)) +
      'px!important}',
    '#mapWrap{left:' +
      (v ? 5 : 4.5) +
      'vw!important;width:' +
      Math.round(scale * (v ? 197 : 218)) +
      'px!important}',
    '#district{font-size:' + Math.round(14 * scale) + 'px!important}',
    '#drift{bottom:' +
      (v ? 20 : 8) +
      'vh!important;top:auto!important;font-size:' +
      Math.round(scale * (v ? 42 : 38)) +
      'px!important}',
  ].join('\n')
  document.head.append(style)
  const canvas = document.createElement('canvas')
  canvas.width = innerWidth
  canvas.height = innerHeight
  Object.assign(canvas.style, {
    position: 'fixed',
    inset: 0,
    width: '100vw',
    height: '100dvh',
    pointerEvents: 'none',
    zIndex: '101',
  })
  document.body.append(canvas)
  const g = canvas.getContext('2d')
  const brand = new Image()
  brand.src =
    'data:image/svg+xml;charset=utf-8,' +
    encodeURIComponent(logo.replace('<svg ', '<svg width="2180" height="512" '))
  await brand.decode()
  const ink = '#180c36',
    pink = '#ff3c8b',
    mint = '#7bffef',
    lemon = '#f6ff5c',
    white = '#fffaff'
  const font = '"Avenir Next", "Arial Black", system-ui, sans-serif'
  const fat = '"Arial Black", "Avenir Next", system-ui, sans-serif'
  const clip = (x) => Math.max(0, Math.min(1, x))
  const ease = (x) => clip(x) ** 2 * (3 - 2 * clip(x))
  const pill = (x, y, width, height, r, fill, stroke, line = 2) => {
    g.beginPath()
    g.roundRect(x, y, width, height, r)
    g.fillStyle = fill
    g.fill()
    if (stroke) {
      g.strokeStyle = stroke
      g.lineWidth = line
      g.stroke()
    }
  }
  const type = (txt, x, y, size, color, face = fat, align = 'center', weight = 900) => {
    g.textAlign = align
    g.textBaseline = 'middle'
    g.font = weight + ' ' + size + 'px ' + face
    g.fillStyle = color
    g.fillText(txt, x, y)
  }
  const stripe = (x, y, full, color, depth) => {
    g.save()
    g.translate(x, y)
    g.transform(1, 0, -0.32, 1, 0, 0)
    pill(0, 0, full, depth, depth * 0.45, color)
    g.restore()
  }
  const headline = (txt, x, y, size, color, align = 'center', face = fat) => {
    g.save()
    g.translate(x, y)
    g.transform(1, 0, -0.167, 1, 0, 0)
    g.lineJoin = 'round'
    g.font = '900 ' + size + 'px ' + face
    g.letterSpacing = -0.042 * size + 'px'
    g.textAlign = align
    g.textBaseline = 'middle'
    g.lineWidth = size * 0.159
    g.strokeStyle = ink
    g.strokeText(txt, 0, size * 0.056)
    g.strokeText(txt, 0, 0)
    g.fillStyle = pink
    g.fillText(txt, 0, size * 0.064)
    g.fillStyle = color
    g.fillText(txt, 0, 0)
    g.restore()
  }
  const logoAt = (x, y, width, angle, ripple) => {
    g.save()
    g.translate(x, y)
    g.rotate(angle)
    g.scale(1 + ripple, 1 - ripple)
    g.shadowColor = '#15093397'
    g.shadowBlur = 27 * scale
    g.shadowOffsetY = 11 * scale
    const b = (width * 128) / 545
    g.drawImage(brand, -width / 2, -b / 2, width, b)
    g.restore()
  }
  const fade = (y, opacity) => {
    const a = g.createLinearGradient(0, 0, 0, y)
    a.addColorStop(0, 'rgba(13,5,38,' + opacity + ')')
    a.addColorStop(1, 'rgba(13,5,38,0)')
    g.fillStyle = a
    g.fillRect(0, 0, w, y)
  }
  const chip = (x, y, txt, accent) => {
    g.save()
    g.translate(x, y)
    g.font = '900 32px ' + font
    const len = g.measureText(txt).width + 81
    pill(0, 0, len, 65, 32.5, '#14082eec', '#fff5')
    for (let i = 0; i < 3; i++) stripe(19 + i * 10, 19, 7, i === 0 ? white : accent, 26)
    type(txt, 56, 34, 32, white, font, 'left')
    g.restore()
  }
  const station = (f, x, y) => {
    g.save()
    g.translate(x, y)
    pill(0, 0, 364, 98, 31, '#10082deb', '#fff5')
    for (let i = 0; i < 6; i++) {
      const amp =
        (11 + (22 + 0.5 * Math.sin(f * 0.28)) * Math.abs(Math.sin(0.137 * f + i * 0.806))) *
        (i < 2 || i > 3 ? 0.81 : 1)
      pill(23 + 11 * i, 49 - amp, 7, 2 * amp, 3, mint)
    }
    g.letterSpacing = '3px'
    type('JELLY FM', 107, 31, 22, mint, font, 'left')
    g.letterSpacing = '0px'
    type('Solaar Power', 106, 66, 33, white, font, 'left', 800)
    g.restore()
  }
  window.titles = (cut, n, name) => {
    g.setTransform(scale, 0, 0, scale, 0, 0)
    g.clearRect(0, 0, w, h)
    const f = cut.start + n
    if (f < 160) {
      const decay = ease((f - 112) / 41)
      const kick = 0.069 * Math.sin(0.232 * f) * Math.exp(-f * 0.056)
      const entrance = 0.88 + 0.12 * ease((f + 1) / 8)
      fade(h * 0.39, 0.26 * (1 - decay))
      g.save()
      g.globalAlpha = 1 - decay
      logoAt(
        w * 0.493 + w * 0.31 * decay,
        h * (v ? 0.224 : 0.192) - decay * h * 0.056,
        (v ? 852 : 767) * entrance * (1 - 0.092 * ease(f / 82)),
        -0.055,
        kick,
      )
      g.restore()
    }
    if (cut.display && id !== 'end') {
      const accent = [pink, mint, '#ffcb29'][cut.car]
      const title = ['Sakura GT', 'Ramune RS', 'Yuzu R'][cut.car]
      const x = v ? w * 0.5 : 99,
        y = v ? h * 0.227 : 147
      fade(y + 160, 0.283)
      g.save()
      g.translate(x - 42 * (1 - ease((n + 3) / 10)), y)
      g.rotate(-0.046)
      headline(title, 0, 0, v ? 96 : 85, white, v ? 'center' : 'left')
      const sx = v ? -134 : 1
      for (let i = 0; i < 3; i++)
        stripe(sx + 89 * i, 62, 78, i === cut.car ? lemon : accent, i === cut.car ? 14 : 10)
      g.restore()
    }
    if (id === 'drift') chip(v ? 67 : 97, v ? 235 : 69, 'FREE ROAM', mint)
    if (id === 'downpour' || id === 'wipers') {
      const j = f - 600,
        exit = ease((j - 241) / 16)
      g.save()
      g.globalAlpha = 1 - exit
      station(f, (v ? 66 : 87) - 422 * (1 - ease((j + 2) / 12) + exit), v ? 233 : 78)
      g.restore()
    }
    if (id === 'versus') {
      fade(h * 0.429, 0.47)
      const slide = (1 - ease((n + 2) / 11)) * 96
      if (v) {
        headline('Play against', w * 0.5 - slide, h * 0.203, 97, white)
        headline('a friend', w * 0.5 + slide, h * 0.27, 121, lemon)
      } else headline('Play against a friend', w * 0.5 - slide, h * 0.189, 96, white)
    }
    if (split) {
      const accent = slot === 0 ? mint : pink
      const x = v ? w * 0.091 : 77,
        y = v ? (slot ? 106 : 197) : 96
      const line = 4
      if (v) {
        g.fillStyle = ink
        g.fillRect(0, slot ? 0 : h - 9, w, 9)
        g.fillStyle = accent
        g.fillRect(0, slot ? 6 : h - 9, w, line)
      } else {
        g.fillStyle = ink
        g.fillRect(slot ? 0 : w - 9, 0, 9, h)
        g.fillStyle = accent
        g.fillRect(slot ? 6 : w - 9, 0, line, h)
      }
      g.save()
      g.translate(x, y)
      g.transform(1, 0, -0.132, 1, 0, 0)
      pill(-12, -17, 251, 84, 22, ink)
      pill(-5, -10, 87, 70, 16, accent)
      type('P' + (slot + 1), 38, 26, 40, ink, font)
      type(name, 157, 27, 41, white, font)
      g.restore()
      const vx = v ? w / 2 : slot ? 0 : w,
        vy = v ? (slot ? 0 : h) : h * 0.5
      pill(vx - 64, vy - 64, 128, 128, 64, ink)
      pill(vx - 55, vy - 55, 110, 110, 55, lemon)
      g.save()
      g.translate(vx, vy)
      g.rotate(-0.105)
      g.transform(1, 0, -0.18, 1, 0, 0)
      type('VS', 0, 3, 53, ink)
      g.restore()
    }
    if (id === 'loop') chip(v ? 67 : 97, v ? 235 : 69, 'SKYLINE RUSH', lemon)
    if (id === 'end') {
      const y = h * (v ? 0.238 : 0.179)
      const squeeze = 0.063 * Math.sin(0.232 * n) * Math.exp(-n * 0.059)
      const width = (v ? 879 : 885) * (0.93 + 0.07 * ease(n / 11))
      fade(h * 0.55, 0.46)
      logoAt(w * 0.49, y, width, -0.061, squeeze)
      const dy = y + (v ? 152 : 139) + 20 * (1 - ease(n / 12))
      g.save()
      g.translate(w * 0.5, dy)
      g.globalAlpha = ease((n + 4) / 14)
      const size = v ? 51 : 47
      g.font = '800 ' + size + 'px ' + font
      const url = 'jellyracer.away.software'
      const span = g.measureText(url).width + 82
      pill(-span / 2, -44, span, 88, 44, '#160b35f5', mint, 3)
      type(url, 0, 0, size, white, font, 'center', 800)
      g.restore()
    }
  }
}
