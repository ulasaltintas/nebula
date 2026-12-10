/**
 * PDF -> sections, in the browser. pdf.js gives positioned text runs; lines in a larger font
 * than the body text are treated as headings and start a new section. Long sections are split
 * at paragraph breaks, so each star holds one readable piece with the pages it came from.
 */
type Line = { text: string; size: number; page: number; gap: number }
export type PdfSection = { title: string; body: string; source: string }

const MAX_CHARS = 1400
const MIN_CHARS = 250
/** sections shorter than this are folded into the one before */
const TINY = 120
const MAX_SECTIONS = 80

async function readLines(file: File) {
  const pdfjs = await import('pdfjs-dist')
  const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) })
  const doc = await task.promise
  const meta = await doc.getMetadata().catch(() => null)
  const lines: Line[] = []
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p)
    const content = await page.getTextContent()
    let cur: Line | null = null
    let lastY = NaN
    for (const item of content.items) {
      if (!('str' in item)) continue
      const y = item.transform[5]
      const size = Math.hypot(item.transform[2], item.transform[3]) || item.height
      if (!cur || Math.abs(y - lastY) > size * 0.5) {
        if (cur?.text.trim()) lines.push(cur)
        cur = { text: '', size, page: p, gap: isNaN(lastY) ? 0 : Math.abs(lastY - y) / (size || 1) }
        lastY = y
      }
      cur.text += item.str
      cur.size = Math.max(cur.size, size)
      if (item.hasEOL) {
        if (cur.text.trim()) lines.push(cur)
        cur = null
      }
    }
    if (cur?.text.trim()) lines.push(cur)
    page.cleanup()
  }
  const title = ((meta?.info as Record<string, unknown> | undefined)?.Title as string | undefined)?.trim()
  await task.destroy()
  return { lines, title }
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b)
  return s[Math.floor(s.length / 2)] ?? 0
}

export async function pdfToSections(file: File): Promise<PdfSection[]> {
  const { lines, title: metaTitle } = await readLines(file)
  if (!lines.length) return []
  // body size = median size weighted by text length
  const body = median(lines.flatMap((l) => Array(Math.min(20, Math.ceil(l.text.length / 20))).fill(l.size)))
  const isHeading = (l: Line) => l.size > body * 1.15 && l.text.trim().length < 90 && /[a-z]/i.test(l.text) && !/^\d+$/.test(l.text.trim())
  const docTitle =
    (metaTitle && metaTitle.length > 3 && !/^untitled|\.(docx?|tex|pdf)$/i.test(metaTitle) ? metaTitle : null) ??
    lines.filter((l) => l.page === 1).sort((a, b) => b.size - a.size)[0]?.text.trim() ??
    file.name.replace(/\.pdf$/i, '')

  // group into sections at headings
  type Sec = { heading: string; paras: string[]; from: number; to: number }
  const secs: Sec[] = []
  let sec: Sec = { heading: '', paras: [''], from: 1, to: 1 }
  for (const l of lines) {
    const t = l.text.replace(/\s+/g, ' ').trim()
    if (!t || /^(\d+|page \d+( of \d+)?)$/i.test(t)) continue // page numbers
    if (t === docTitle && l.page === 1) continue
    if (isHeading(l)) {
      if (sec.paras.join('').trim()) secs.push(sec)
      sec = { heading: t, paras: [''], from: l.page, to: l.page }
      continue
    }
    sec.to = l.page
    if (l.gap > 1.8 && sec.paras.at(-1)) sec.paras.push('') // a blank line means a new paragraph
    const last = sec.paras.length - 1
    // join hyphenated line breaks
    sec.paras[last] = sec.paras[last].endsWith('-') ? sec.paras[last].slice(0, -1) + t : (sec.paras[last] ? sec.paras[last] + ' ' : '') + t
  }
  if (sec.paras.join('').trim()) secs.push(sec)

  // split long sections at paragraphs, merge tiny ones into the previous
  const out: { heading: string; text: string; from: number; to: number }[] = []
  for (const s of secs) {
    let buf = ''
    let part = 0
    const flush = () => {
      if (!buf.trim()) return
      out.push({ heading: s.heading + (part++ ? ' (cont.)' : ''), text: buf.trim(), from: s.from, to: s.to })
      buf = ''
    }
    for (const p of s.paras.filter(Boolean)) {
      if (buf.length + p.length > MAX_CHARS && buf.length > MIN_CHARS) flush()
      buf += (buf ? '\n\n' : '') + p
    }
    flush()
  }
  const merged: typeof out = []
  for (const c of out) {
    const prev = merged.at(-1)
    if (prev && c.text.length < TINY && prev.text.length + c.text.length < MAX_CHARS * 1.3) {
      prev.text += `\n\n${c.heading ? `**${c.heading}**\n\n` : ''}${c.text}`
      prev.to = c.to
    } else merged.push({ ...c })
  }

  const pages = (a: number, b: number) => (a === b ? `p. ${a}` : `pp. ${a}–${b}`)
  return merged.slice(0, MAX_SECTIONS).map((c) => ({
    title: `${c.heading || docTitle}, ${pages(c.from, c.to)}`,
    body: c.heading ? `From *${docTitle}*\n\n${c.text}` : c.text,
    source: `${file.name}, ${pages(c.from, c.to)}`,
  }))
}
