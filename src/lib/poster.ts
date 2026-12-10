import { capturePoster } from '../components/Galaxy'

/**
 * Save the current view of the sky as a large PNG: the 3D render at high resolution,
 * constellation names where they sit in the view, and a small caption in the corner.
 */
export async function savePoster(width = 3840) {
  await document.fonts.ready
  const { image, labels, scale, stars, clusters: n } = await capturePoster(width)
  const out = document.createElement('canvas')
  out.width = image.width
  out.height = image.height
  const ctx = out.getContext('2d')!
  ctx.drawImage(image, 0, 0)

  // constellation names, with the same soft glow as on screen
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = `700 ${Math.round(15 * scale)}px 'Syne Variable', system-ui, sans-serif`
  for (const l of labels) {
    ctx.shadowColor = l.color
    ctx.shadowBlur = 14 * scale
    ctx.fillStyle = l.color
    ctx.fillText(l.text, l.x, l.y)
  }

  // caption, bottom left
  const pad = 28 * scale
  ctx.shadowBlur = 0
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = 'rgba(244, 241, 255, 0.92)'
  ctx.font = `700 ${Math.round(22 * scale)}px 'Syne Variable', system-ui, sans-serif`
  ctx.fillText(`${stars} notes in ${n} constellation${n === 1 ? '' : 's'}`, pad, out.height - pad - 20 * scale)
  ctx.fillStyle = 'rgba(244, 241, 255, 0.55)'
  ctx.font = `500 ${Math.round(13 * scale)}px 'Manrope Variable', system-ui, sans-serif`
  const date = new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })
  ctx.fillText(`Mapped by Nebula, ${date}`, pad, out.height - pad)

  const blob = await new Promise<Blob | null>((r) => out.toBlob(r, 'image/png'))
  if (!blob) throw new Error('Could not encode the image')
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `nebula-${new Date().toISOString().slice(0, 10)}.png`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
  return { width: out.width, height: out.height, bytes: blob.size }
}
