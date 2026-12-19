import * as THREE from 'three'

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

function finalizeTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 16
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.needsUpdate = true
  return tex
}

export interface AccountSlabTextureOpts {
  title: string
  subtitle: string
  amount: string
  badgeText?: string
  badgeBg?: string
  badgeColor?: string
  iconBg: string
  iconColor: string
  iconType: 'networth' | 'bank' | 'savings' | 'shield'
  featured?: boolean
}

export function createAccountSlabTexture(opts: AccountSlabTextureOpts): THREE.CanvasTexture {
  const W = 1440
  const H = 360
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')!

  const isFeatured = !!opts.featured
  ctx.fillStyle = isFeatured ? '#19211e' : '#151a1e'
  roundRect(ctx, 0, 0, W, H, 36)
  ctx.fill()

  ctx.strokeStyle = isFeatured
    ? 'rgba(76, 195, 138, 0.28)'
    : 'rgba(235, 240, 238, 0.09)'
  ctx.lineWidth = 4
  roundRect(ctx, 2, 2, W - 4, H - 4, 34)
  ctx.stroke()

  // Quiet icon box (nested radius)
  const iconX = 64
  const iconY = 96
  const iconS = 168
  ctx.fillStyle = opts.iconBg
  roundRect(ctx, iconX, iconY, iconS, iconS, 24)
  ctx.fill()

  ctx.strokeStyle = opts.iconColor
  ctx.fillStyle = opts.iconColor
  ctx.lineWidth = 7
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  const cx = iconX + iconS / 2
  const cy = iconY + iconS / 2

  if (opts.iconType === 'bank') {
    ctx.beginPath()
    ctx.moveTo(cx - 38, cy - 14)
    ctx.lineTo(cx, cy - 38)
    ctx.lineTo(cx + 38, cy - 14)
    ctx.closePath()
    ctx.stroke()
    for (const dx of [-22, 0, 22]) {
      ctx.beginPath()
      ctx.moveTo(cx + dx, cy - 8)
      ctx.lineTo(cx + dx, cy + 22)
      ctx.stroke()
    }
    ctx.beginPath()
    ctx.moveTo(cx - 40, cy + 30)
    ctx.lineTo(cx + 40, cy + 30)
    ctx.stroke()
  } else if (opts.iconType === 'savings') {
    ctx.beginPath()
    ctx.moveTo(cx - 34, cy + 20)
    ctx.lineTo(cx - 8, cy - 6)
    ctx.lineTo(cx + 12, cy + 10)
    ctx.lineTo(cx + 34, cy - 20)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(cx + 14, cy - 20)
    ctx.lineTo(cx + 34, cy - 20)
    ctx.lineTo(cx + 34, cy)
    ctx.stroke()
  } else if (opts.iconType === 'shield') {
    ctx.beginPath()
    ctx.moveTo(cx, cy - 36)
    ctx.lineTo(cx + 32, cy - 22)
    ctx.lineTo(cx + 32, cy + 8)
    ctx.quadraticCurveTo(cx + 32, cy + 32, cx, cy + 40)
    ctx.quadraticCurveTo(cx - 32, cy + 32, cx - 32, cy + 8)
    ctx.lineTo(cx - 32, cy - 22)
    ctx.closePath()
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(cx - 12, cy + 2)
    ctx.lineTo(cx - 2, cy + 12)
    ctx.lineTo(cx + 16, cy - 8)
    ctx.stroke()
  } else {
    ctx.beginPath()
    ctx.arc(cx, cy, 32, 0, Math.PI * 2)
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(cx, cy, 12, 0, Math.PI * 2)
    ctx.fill()
  }

  // Weight 500 typography + JetBrains Mono figures
  ctx.fillStyle = '#ebf0ee'
  ctx.font = "500 54px 'Inter', -apple-system, sans-serif"
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'left'
  ctx.fillText(opts.title, 276, 144)

  ctx.fillStyle = '#76827c'
  ctx.font = "400 36px 'Inter', -apple-system, sans-serif"
  ctx.fillText(opts.subtitle, 276, 218)

  ctx.textAlign = 'right'
  ctx.fillStyle = isFeatured ? '#4cc38a' : '#ebf0ee'
  ctx.font = "500 58px 'JetBrains Mono', monospace"
  ctx.fillText(opts.amount, W - 64, opts.badgeText ? 136 : 180)

  if (opts.badgeText) {
    ctx.font = "400 32px 'JetBrains Mono', monospace"
    const textW = ctx.measureText(opts.badgeText).width
    const pillW = textW + 44
    const pillH = 52
    const pillX = W - 64 - pillW
    const pillY = 196

    ctx.fillStyle = opts.badgeBg || 'rgba(76, 195, 138, 0.12)'
    roundRect(ctx, pillX, pillY, pillW, pillH, 12)
    ctx.fill()

    ctx.fillStyle = opts.badgeColor || '#4cc38a'
    ctx.textAlign = 'center'
    ctx.fillText(opts.badgeText, pillX + pillW / 2, pillY + pillH / 2 + 1)
  }

  return finalizeTexture(canvas)
}

export interface MicroChipTextureOpts {
  eyebrow: string
  value: string
  tag: string
  accent: string
  featured?: boolean
}

export function createMicroChipTexture(opts: MicroChipTextureOpts): THREE.CanvasTexture {
  const W = 820
  const H = 256
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')!

  const isFeatured = !!opts.featured
  ctx.fillStyle = isFeatured ? '#19211e' : '#151a1e'
  roundRect(ctx, 0, 0, W, H, 32)
  ctx.fill()

  ctx.strokeStyle = isFeatured
    ? 'rgba(76, 195, 138, 0.28)'
    : 'rgba(235, 240, 238, 0.09)'
  ctx.lineWidth = 4
  roundRect(ctx, 2, 2, W - 4, H - 4, 30)
  ctx.stroke()

  // Signature 6px dot (scaled)
  ctx.fillStyle = opts.accent
  ctx.beginPath()
  ctx.arc(58, 76, 10, 0, Math.PI * 2)
  ctx.fill()

  ctx.fillStyle = '#9ba6a1'
  ctx.font = "400 34px 'Inter', -apple-system, sans-serif"
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText(opts.eyebrow, 86, 76)

  ctx.fillStyle = '#ebf0ee'
  ctx.font = "500 60px 'JetBrains Mono', monospace"
  ctx.fillText(opts.value, 48, 172)

  ctx.font = "400 30px 'JetBrains Mono', monospace"
  const tw = ctx.measureText(opts.tag).width
  const pw = tw + 40
  const ph = 52
  const px = W - 48 - pw
  const py = 146
  ctx.fillStyle =
    opts.accent === '#d9a036'
      ? 'rgba(217, 160, 54, 0.14)'
      : 'rgba(76, 195, 138, 0.12)'
  roundRect(ctx, px, py, pw, ph, 12)
  ctx.fill()

  ctx.fillStyle = opts.accent
  ctx.textAlign = 'center'
  ctx.fillText(opts.tag, px + pw / 2, py + ph / 2 + 1)

  return finalizeTexture(canvas)
}

export function createPlaqueTexture(
  title: string,
  amountLine: string,
  tag: string,
  tone: 'emerald' | 'coral' | 'locked' | 'neutral'
): THREE.CanvasTexture {
  const W = 720
  const H = 304
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')!

  const isCoral = tone === 'coral'
  const isEmerald = tone === 'emerald'
  const isLocked = tone === 'locked'

  ctx.fillStyle = isEmerald ? '#19211e' : '#151a1e'
  roundRect(ctx, 0, 0, W, H, 32)
  ctx.fill()

  ctx.strokeStyle = isCoral
    ? 'rgba(229, 83, 75, 0.45)'
    : isEmerald
      ? 'rgba(76, 195, 138, 0.32)'
      : isLocked
        ? 'rgba(217, 160, 54, 0.28)'
        : 'rgba(235, 240, 238, 0.09)'
  ctx.lineWidth = 4
  roundRect(ctx, 2, 2, W - 4, H - 4, 30)
  ctx.stroke()

  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'

  ctx.fillStyle = '#ebf0ee'
  ctx.font = "500 48px 'Inter', -apple-system, sans-serif"
  ctx.fillText(title, W / 2, 76)

  ctx.fillStyle = isCoral ? '#e5534b' : '#9ba6a1'
  ctx.font = "500 40px 'JetBrains Mono', monospace"
  ctx.fillText(amountLine, W / 2, 150)

  const pillBg = isCoral
    ? 'rgba(229, 83, 75, 0.14)'
    : isEmerald
      ? 'rgba(76, 195, 138, 0.12)'
      : isLocked
        ? 'rgba(217, 160, 54, 0.14)'
        : 'rgba(235, 240, 238, 0.06)'
  const pillFg = isCoral
    ? '#e5534b'
    : isEmerald
      ? '#4cc38a'
      : isLocked
        ? '#d9a036'
        : '#9ba6a1'

  ctx.font = "400 32px 'JetBrains Mono', monospace"
  const tw = ctx.measureText(tag).width
  const pw = tw + 48
  const ph = 52
  roundRect(ctx, (W - pw) / 2, 206, pw, ph, 12)
  ctx.fillStyle = pillBg
  ctx.fill()
  ctx.fillStyle = pillFg
  ctx.fillText(tag, W / 2, 233)

  return finalizeTexture(canvas)
}
