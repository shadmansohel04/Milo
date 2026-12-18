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
  ctx.fillStyle = isFeatured ? '#10241d' : '#151c22'
  roundRect(ctx, 0, 0, W, H, 48)
  ctx.fill()

  ctx.strokeStyle = isFeatured ? 'rgba(78, 222, 163, 0.34)' : 'rgba(228, 232, 236, 0.10)'
  ctx.lineWidth = 5
  roundRect(ctx, 3, 3, W - 6, H - 6, 45)
  ctx.stroke()

  // Icon squircle
  const iconX = 68
  const iconY = 92
  const iconS = 176
  ctx.fillStyle = opts.iconBg
  roundRect(ctx, iconX, iconY, iconS, iconS, 42)
  ctx.fill()

  ctx.strokeStyle = opts.iconColor
  ctx.fillStyle = opts.iconColor
  ctx.lineWidth = 9
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  const cx = iconX + iconS / 2
  const cy = iconY + iconS / 2

  if (opts.iconType === 'bank') {
    ctx.beginPath()
    ctx.moveTo(cx - 42, cy - 16)
    ctx.lineTo(cx, cy - 42)
    ctx.lineTo(cx + 42, cy - 16)
    ctx.closePath()
    ctx.stroke()
    for (const dx of [-26, 0, 26]) {
      ctx.beginPath()
      ctx.moveTo(cx + dx, cy - 10)
      ctx.lineTo(cx + dx, cy + 24)
      ctx.stroke()
    }
    ctx.beginPath()
    ctx.moveTo(cx - 44, cy + 32)
    ctx.lineTo(cx + 44, cy + 32)
    ctx.stroke()
  } else if (opts.iconType === 'savings') {
    ctx.beginPath()
    ctx.moveTo(cx - 38, cy + 24)
    ctx.lineTo(cx - 10, cy - 6)
    ctx.lineTo(cx + 12, cy + 12)
    ctx.lineTo(cx + 38, cy - 22)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(cx + 16, cy - 22)
    ctx.lineTo(cx + 38, cy - 22)
    ctx.lineTo(cx + 38, cy)
    ctx.stroke()
  } else if (opts.iconType === 'shield') {
    ctx.beginPath()
    ctx.moveTo(cx, cy - 40)
    ctx.lineTo(cx + 36, cy - 24)
    ctx.lineTo(cx + 36, cy + 8)
    ctx.quadraticCurveTo(cx + 36, cy + 34, cx, cy + 44)
    ctx.quadraticCurveTo(cx - 36, cy + 34, cx - 36, cy + 8)
    ctx.lineTo(cx - 36, cy - 24)
    ctx.closePath()
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(cx - 14, cy + 2)
    ctx.lineTo(cx - 2, cy + 14)
    ctx.lineTo(cx + 18, cy - 10)
    ctx.stroke()
  } else {
    ctx.beginPath()
    ctx.arc(cx, cy, 36, 0, Math.PI * 2)
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(cx, cy, 16, 0, Math.PI * 2)
    ctx.fill()
  }

  // Soft, high-contrast studio typography (never harsh pure white)
  ctx.fillStyle = '#e4e8ec'
  ctx.font = "700 56px 'Inter', -apple-system, sans-serif"
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'left'
  ctx.fillText(opts.title, 286, 142)

  ctx.fillStyle = '#92a39b'
  ctx.font = "600 38px 'Inter', -apple-system, sans-serif"
  ctx.fillText(opts.subtitle, 286, 222)

  ctx.textAlign = 'right'
  ctx.fillStyle = isFeatured ? '#4edea3' : '#e4e8ec'
  ctx.font = "800 62px 'Inter', -apple-system, sans-serif"
  ctx.fillText(opts.amount, W - 70, opts.badgeText ? 134 : 180)

  if (opts.badgeText) {
    ctx.font = "700 34px 'Inter', -apple-system, sans-serif"
    const textW = ctx.measureText(opts.badgeText).width
    const pillW = textW + 56
    const pillH = 60
    const pillX = W - 70 - pillW
    const pillY = 194

    ctx.fillStyle = opts.badgeBg || 'rgba(78, 222, 163, 0.16)'
    roundRect(ctx, pillX, pillY, pillW, pillH, 30)
    ctx.fill()

    ctx.fillStyle = opts.badgeColor || '#4edea3'
    ctx.textAlign = 'center'
    ctx.fillText(opts.badgeText, pillX + pillW / 2, pillY + pillH / 2 + 2)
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
  const H = 260
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')!

  const isFeatured = !!opts.featured
  ctx.fillStyle = isFeatured ? '#10241d' : '#151c22'
  roundRect(ctx, 0, 0, W, H, 46)
  ctx.fill()

  ctx.strokeStyle = isFeatured ? 'rgba(78, 222, 163, 0.34)' : 'rgba(228, 232, 236, 0.11)'
  ctx.lineWidth = 5
  roundRect(ctx, 3, 3, W - 6, H - 6, 43)
  ctx.stroke()

  ctx.fillStyle = opts.accent
  ctx.beginPath()
  ctx.arc(62, 76, 13, 0, Math.PI * 2)
  ctx.fill()

  ctx.fillStyle = '#92a39b'
  ctx.font = "600 35px 'Inter', -apple-system, sans-serif"
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText(opts.eyebrow, 92, 76)

  ctx.fillStyle = '#e4e8ec'
  ctx.font = "800 64px 'Inter', -apple-system, sans-serif"
  ctx.fillText(opts.value, 48, 174)

  ctx.font = "700 33px 'Inter', -apple-system, sans-serif"
  const tw = ctx.measureText(opts.tag).width
  const pw = tw + 52
  const ph = 60
  const px = W - 46 - pw
  const py = 142
  ctx.fillStyle =
    opts.accent === '#fbbf24'
      ? 'rgba(251, 191, 36, 0.16)'
      : 'rgba(78, 222, 163, 0.15)'
  roundRect(ctx, px, py, pw, ph, 30)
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
  const H = 310
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')!

  const isCoral = tone === 'coral'
  const isEmerald = tone === 'emerald'
  const isLocked = tone === 'locked'

  ctx.fillStyle = isEmerald ? '#10241d' : '#151c22'
  roundRect(ctx, 0, 0, W, H, 44)
  ctx.fill()

  ctx.strokeStyle = isCoral
    ? 'rgba(255, 137, 125, 0.6)'
    : isEmerald
      ? 'rgba(78, 222, 163, 0.45)'
      : isLocked
        ? 'rgba(251, 191, 36, 0.35)'
        : 'rgba(228, 232, 236, 0.12)'
  ctx.lineWidth = 6
  roundRect(ctx, 4, 4, W - 8, H - 8, 40)
  ctx.stroke()

  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'

  ctx.fillStyle = '#e4e8ec'
  ctx.font = "800 52px 'Inter', -apple-system, sans-serif"
  ctx.fillText(title, W / 2, 76)

  ctx.fillStyle = isCoral ? '#ff897d' : '#9eb0a7'
  ctx.font = "700 42px 'Inter', -apple-system, sans-serif"
  ctx.fillText(amountLine, W / 2, 154)

  const pillBg = isCoral
    ? 'rgba(255, 137, 125, 0.18)'
    : isEmerald
      ? 'rgba(78, 222, 163, 0.16)'
      : isLocked
        ? 'rgba(251, 191, 36, 0.16)'
        : 'rgba(228, 232, 236, 0.08)'
  const pillFg = isCoral
    ? '#ff897d'
    : isEmerald
      ? '#4edea3'
      : isLocked
        ? '#fbbf24'
        : '#a8b6ad'

  ctx.font = "800 35px 'Inter', -apple-system, sans-serif"
  const tw = ctx.measureText(tag).width
  const pw = tw + 64
  const ph = 62
  roundRect(ctx, (W - pw) / 2, 208, pw, ph, 31)
  ctx.fillStyle = pillBg
  ctx.fill()
  ctx.fillStyle = pillFg
  ctx.fillText(tag, W / 2, 240)

  return finalizeTexture(canvas)
}
