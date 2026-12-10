import { useMemo, useRef, useEffect } from 'react'
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { OrbitControls, Stars } from '@react-three/drei'
import { EffectComposer, Bloom, Vignette } from '@react-three/postprocessing'
import * as THREE from 'three'
import type { OrbitControls as OrbitImpl } from 'three-stdlib'
import type { Galaxy as GalaxyT, Star } from '../lib/layout'
import type { Note } from '../lib/db'
import { useNebula } from '../store/nebula'
import { related } from '../lib/notes'

// ── textures ──────────────────────────────────────────────────────────────
function radialTexture(stops: [number, string][], size = 128) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const g = c.getContext('2d')!
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  stops.forEach(([o, col]) => grad.addColorStop(o, col))
  g.fillStyle = grad
  g.fillRect(0, 0, size, size)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

function cloudTexture(seed: number, size = 256) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const g = c.getContext('2d')!
  let s = seed
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647)
  for (let i = 0; i < 26; i++) {
    const x = size / 2 + (r() - 0.5) * size * 0.5
    const y = size / 2 + (r() - 0.5) * size * 0.5
    const rad = size * (0.12 + r() * 0.3)
    const grad = g.createRadialGradient(x, y, 0, x, y, rad)
    grad.addColorStop(0, `rgba(255,255,255,${0.07 + r() * 0.08})`)
    grad.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = grad
    g.fillRect(0, 0, size, size)
  }
  // fade to transparent at the edges so sprites never show their square bounds
  g.globalCompositeOperation = 'destination-in'
  const mask = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  mask.addColorStop(0, 'rgba(0,0,0,1)')
  mask.addColorStop(0.6, 'rgba(0,0,0,0.6)')
  mask.addColorStop(1, 'rgba(0,0,0,0)')
  g.fillStyle = mask
  g.fillRect(0, 0, size, size)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

const GLOW = radialTexture([
  [0, 'rgba(255,255,255,1)'],
  [0.12, 'rgba(255,255,255,0.85)'],
  [0.3, 'rgba(255,255,255,0.25)'],
  [1, 'rgba(255,255,255,0)'],
])
const RING = (() => {
  const size = 128
  const c = document.createElement('canvas')
  c.width = c.height = size
  const g = c.getContext('2d')!
  g.strokeStyle = 'rgba(255,255,255,0.9)'
  g.lineWidth = 3
  g.beginPath()
  g.arc(size / 2, size / 2, size / 2 - 6, 0, Math.PI * 2)
  g.stroke()
  return new THREE.CanvasTexture(c)
})()

// ── a single note-star ────────────────────────────────────────────────────
function StarSprite({ star, color, rank }: { star: Star; color: string; rank: number }) {
  const ref = useRef<THREE.Sprite>(null!)
  const ringRef = useRef<THREE.Sprite>(null!)
  const groupRef = useRef<THREE.Group>(null!)
  const home = useMemo(() => new THREE.Vector3(...star.pos), [star.pos])
  const phase = useMemo(() => Math.random() * Math.PI * 2, [])
  const col = useMemo(() => new THREE.Color(color), [color])
  useEffect(() => {
    liveStars.set(star.id, groupRef.current)
    return () => void liveStars.delete(star.id)
  }, [star.id])

  useFrame(({ clock }) => {
    const s = useNebula.getState()
    const hl = s.highlights[star.id]
    const anyHl = Object.keys(s.highlights).length > 0
    const selected = s.selectedId === star.id
    const hovered = s.hoverId === star.id
    const dimByCluster = s.activeCluster !== null && s.activeCluster !== star.cluster
    // glide to new layout positions instead of teleporting when the galaxy re-forms
    groupRef.current.position.lerp(home, 0.06)
    const t = clock.elapsedTime
    const twinkle = 1 + Math.sin(t * 1.7 + phase) * 0.08
    // notes you know well (quiz) burn a little bigger and steadier
    const known = s.mastery[star.id] ?? 0
    let scale = star.size * 1.25 * twinkle * (1 + known * 0.35)
    let opacity = 0.85 + known * 0.15
    if (anyHl) {
      opacity = hl !== undefined ? 1 : 0.18
      if (hl !== undefined) scale *= 1.1 + hl * 0.45 + Math.sin(t * 4 + phase) * 0.06
    }
    if (dimByCluster) opacity *= 0.25
    if (hovered) scale *= 1.6
    if (selected) scale *= 1.5
    // time-lapse: unborn stars stay dark; the newest one flares as it appears
    if (s.reveal !== null) {
      if (rank >= s.reveal) scale = 0.001
      else if (rank === s.reveal - 1) scale *= 2.2
    }
    const sp = ref.current
    sp.scale.setScalar(THREE.MathUtils.lerp(sp.scale.x, scale, 0.15))
    ;(sp.material as THREE.SpriteMaterial).opacity = THREE.MathUtils.lerp((sp.material as THREE.SpriteMaterial).opacity, opacity, 0.12)

    const ring = ringRef.current
    const showRing = (selected || (hl !== undefined && hl > 0.5)) && (s.reveal === null || rank < s.reveal)
    const target = showRing ? Math.min(scale * 1.1, 3) + Math.sin(t * 3) * 0.06 : 0.001
    ring.scale.setScalar(THREE.MathUtils.lerp(ring.scale.x, target, 0.15))
    ring.material.rotation = t * 0.4
  })

  const onOver = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation()
    useNebula.setState({ hoverId: star.id })
    document.body.style.cursor = 'pointer'
  }
  const onOut = () => {
    if (useNebula.getState().hoverId === star.id) useNebula.setState({ hoverId: null })
    document.body.style.cursor = ''
  }
  const onClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation()
    useNebula.getState().select(star.id)
  }

  return (
    <group ref={groupRef}>
      <sprite ref={ref} onPointerOver={onOver} onPointerOut={onOut} onClick={onClick} scale={0.01}>
        <spriteMaterial map={GLOW} color={col} transparent depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </sprite>
      <sprite ref={ringRef} scale={0.001}>
        <spriteMaterial map={RING} color={col} transparent depthWrite={false} opacity={0.8} blending={THREE.AdditiveBlending} toneMapped={false} />
      </sprite>
    </group>
  )
}

// ── nebula clouds per cluster ─────────────────────────────────────────────
function Nebula({ center, color, count, seed, ranks }: { center: [number, number, number]; color: string; count: number; seed: number; ranks: number[] }) {
  const group = useRef<THREE.Group>(null!)
  const clouds = useMemo(() => {
    let s = seed * 9301 + 49297
    const r = () => ((s = (s * 9301 + 49297) % 233280) / 233280)
    const n = 3 + Math.min(4, Math.floor(count / 3))
    return Array.from({ length: n }, (_, i) => ({
      tex: cloudTexture(seed * 31 + i + 1),
      pos: [(r() - 0.5) * 5, (r() - 0.5) * 2, (r() - 0.5) * 5] as [number, number, number],
      scale: 6 + r() * 5 + count * 0.2,
      rot: r() * Math.PI,
    }))
  }, [seed, count])
  useFrame((_, dt) => {
    group.current.children.forEach((c, i) => {
      const m = (c as THREE.Sprite).material as THREE.SpriteMaterial
      m.rotation += dt * 0.02 * (i % 2 ? 1 : -1)
      const { activeCluster: active, reveal } = useNebula.getState()
      let target = active === null || active === seed ? 0.16 : 0.035
      if (reveal !== null) target *= ranks.filter((r) => r < reveal).length / ranks.length
      m.opacity = THREE.MathUtils.lerp(m.opacity, target, 0.05)
    })
  })
  return (
    <group ref={group} position={center}>
      {clouds.map((c, i) => (
        <sprite key={i} position={c.pos} scale={c.scale}>
          <spriteMaterial map={c.tex} color={color} transparent depthWrite={false} opacity={0} rotation={c.rot} blending={THREE.AdditiveBlending} />
        </sprite>
      ))}
    </group>
  )
}

// ── constellation lines (minimum spanning tree per cluster) ───────────────
function mst(points: [number, number, number][]) {
  const n = points.length
  if (n < 2) return [] as [number, number][]
  const inTree = new Array(n).fill(false)
  const best = new Array(n).fill(Infinity)
  const parent = new Array(n).fill(-1)
  best[0] = 0
  const edges: [number, number][] = []
  for (let it = 0; it < n; it++) {
    let u = -1
    for (let i = 0; i < n; i++) if (!inTree[i] && (u === -1 || best[i] < best[u])) u = i
    inTree[u] = true
    if (parent[u] >= 0) edges.push([parent[u], u])
    for (let v = 0; v < n; v++) {
      if (inTree[v]) continue
      const d = Math.hypot(points[u][0] - points[v][0], points[u][1] - points[v][1], points[u][2] - points[v][2])
      if (d < best[v]) (best[v] = d), (parent[v] = u)
    }
  }
  return edges
}

function Constellations({ galaxy }: { galaxy: GalaxyT }) {
  const geo = useMemo(() => {
    const positions: number[] = []
    const colors: number[] = []
    galaxy.clusters.forEach((c) => {
      const pts = c.ids.map((id) => galaxy.byId.get(id)!.pos)
      const col = new THREE.Color(c.color)
      mst(pts).forEach(([a, b]) => {
        positions.push(...pts[a], ...pts[b])
        colors.push(col.r, col.g, col.b, col.r, col.g, col.b)
      })
    })
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
    return g
  }, [galaxy])
  const mat = useRef<THREE.LineBasicMaterial>(null!)
  useFrame(() => {
    const s = useNebula.getState()
    const target = s.reveal !== null ? 0 : Object.keys(s.highlights).length ? 0.06 : 0.22
    mat.current.opacity = THREE.MathUtils.lerp(mat.current.opacity, target, s.reveal !== null ? 0.15 : 0.02)
  })
  return (
    <lineSegments geometry={geo}>
      <lineBasicMaterial ref={mat} vertexColors transparent opacity={0} depthWrite={false} blending={THREE.AdditiveBlending} />
    </lineSegments>
  )
}

/** bright threads from the selected note to its nearest neighbours */
function Threads({ galaxy, notes }: { galaxy: GalaxyT; notes: Note[] }) {
  const selectedId = useNebula((s) => s.selectedId)
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry()
    const note = notes.find((n) => n.id === selectedId)
    const from = note && galaxy.byId.get(note.id)
    const pos: number[] = []
    if (note && from)
      related(note, notes, 5).forEach(({ note: r }) => {
        const to = galaxy.byId.get(r.id)
        if (to) pos.push(...from.pos, ...to.pos)
      })
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    return g
  }, [selectedId, galaxy, notes])
  const mat = useRef<THREE.LineDashedMaterial>(null!)
  const lines = useRef<THREE.LineSegments>(null!)
  useEffect(() => {
    if (geo.getAttribute('position')?.count) lines.current?.computeLineDistances()
  }, [geo])
  useFrame((_, dt) => {
    if (mat.current) (mat.current as any).dashOffset = ((mat.current as any).dashOffset ?? 0) - dt * 2
  })
  return (
    <lineSegments ref={lines} geometry={geo}>
      <lineDashedMaterial ref={mat} color="#ffffff" dashSize={0.35} gapSize={0.2} transparent opacity={0.75} depthWrite={false} blending={THREE.AdditiveBlending} />
    </lineSegments>
  )
}

// ── wormhole: a glowing tube through the chain of notes, with comets running along it ──
const COMET_COLORS = ['#7FE3F0', '#F2A7C3', '#F4F1FF']
function WormholePath({ galaxy }: { galaxy: GalaxyT }) {
  const ids = useNebula((s) => s.wormhole?.ids)
  const curve = useMemo(() => {
    const pts = (ids ?? []).map((id) => galaxy.byId.get(id)?.pos).filter(Boolean) as [number, number, number][]
    if (pts.length < 2) return null
    // lift each hop into a gentle arc so the path reads as a jump between stars, not a straight edge
    const out: THREE.Vector3[] = []
    pts.forEach((p, i) => {
      const a = new THREE.Vector3(...p)
      out.push(a)
      if (i < pts.length - 1) {
        const b = new THREE.Vector3(...pts[i + 1])
        out.push(a.clone().lerp(b, 0.5).add(new THREE.Vector3(0, a.distanceTo(b) * 0.18, 0)))
      }
    })
    return new THREE.CatmullRomCurve3(out, false, 'centripetal')
  }, [ids, galaxy])
  const geo = useMemo(() => (curve ? new THREE.TubeGeometry(curve, 240, 0.055, 8, false) : null), [curve])
  const born = useRef(0)
  const comets = useRef<THREE.Sprite[]>([])
  useEffect(() => {
    born.current = 0
    return () => geo?.dispose()
  }, [geo])
  useFrame(({ clock }, dt) => {
    if (!geo || !curve) return
    // draw the tube in from the start note to the destination
    born.current = Math.min(1, born.current + dt * 0.7)
    geo.setDrawRange(0, Math.floor((geo.index?.count ?? 0) * born.current / 6) * 6)
    comets.current.forEach((c, i) => {
      if (!c) return
      const u = (clock.elapsedTime * 0.12 + i / COMET_COLORS.length) % 1
      c.position.copy(curve.getPointAt(Math.min(u, born.current)))
      c.scale.setScalar(0.9 + Math.sin(clock.elapsedTime * 6 + i) * 0.15)
    })
  })
  if (!geo) return null
  return (
    <group>
      <mesh geometry={geo}>
        <meshBasicMaterial color="#B6A6FF" transparent opacity={0.55} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </mesh>
      {COMET_COLORS.map((c, i) => (
        <sprite key={i} ref={(el) => void (comets.current[i] = el!)} scale={0.001}>
          <spriteMaterial map={GLOW} color={c} transparent depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
        </sprite>
      ))}
    </group>
  )
}

// ── dark matter: slow vortexes in the empty space between related constellations ──
const VORTEX = cloudTexture(4242)
/** soft round shadow: opaque in the middle, fully transparent at the edge */
const HOLE = (() => {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')!
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64)
  grad.addColorStop(0, 'rgba(255,255,255,1)')
  grad.addColorStop(0.45, 'rgba(255,255,255,0.75)')
  grad.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = grad
  g.fillRect(0, 0, 128, 128)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
})()
function DarkMatter() {
  const spots = useNebula((s) => s.darkSpots)
  const group = useRef<THREE.Group>(null!)
  useFrame(({ clock }) => {
    group.current?.children.forEach((g, i) => {
      const [hole, swirl, ring] = g.children as THREE.Sprite[]
      const t = clock.elapsedTime
      const active = spots[i]?.active
      const hm = hole.material as THREE.SpriteMaterial
      const sm = swirl.material as THREE.SpriteMaterial
      hm.opacity = THREE.MathUtils.lerp(hm.opacity, active ? 0.85 : 0.6, 0.05)
      sm.rotation = t * 0.12 * (i % 2 ? 1 : -1)
      sm.opacity = THREE.MathUtils.lerp(sm.opacity, active ? 0.5 : 0.22, 0.05)
      ;(ring.material as THREE.SpriteMaterial).opacity = active ? 0.35 + Math.sin(t * 2) * 0.12 : 0.15
      ring.scale.setScalar(3.4 + Math.sin(t * 1.3 + i) * 0.2)
    })
  })
  return (
    <group ref={group}>
      {spots.map((sp, i) => (
        <group key={i} position={sp.pos}>
          {/* a patch of darkness the nebula light doesn't reach */}
          <sprite scale={5.5} renderOrder={-1}>
            <spriteMaterial map={HOLE} color="#020108" transparent opacity={0} depthWrite={false} />
          </sprite>
          <sprite scale={8}>
            <spriteMaterial map={VORTEX} color="#5B4BC4" transparent opacity={0} depthWrite={false} blending={THREE.AdditiveBlending} />
          </sprite>
          <sprite scale={3.4}>
            <spriteMaterial map={RING} color="#B6A6FF" transparent opacity={0.15} depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
          </sprite>
        </group>
      ))}
    </group>
  )
}

/** live star objects (they glide), so labels follow the animated position */
const liveStars = new Map<string, THREE.Object3D>()

/**
 * One plain DOM layer for every label, positioned by projecting 3D points each frame.
 * Cheaper than a React root per label and immune to mount/unmount churn.
 */
function LabelLayer({ galaxy, notes, overlay, ranks }: { galaxy: GalaxyT; notes: Note[]; overlay: React.RefObject<HTMLDivElement | null>; ranks: Map<string, number> }) {
  const { camera, size } = useThree()
  const pool = useRef(new Map<string, HTMLDivElement>())
  const titles = useMemo(() => new Map(notes.map((n) => [n.id, n.title])), [notes])
  const v = useMemo(() => new THREE.Vector3(), [])

  // drop labels whose star or cluster is gone
  useEffect(() => {
    const valid = new Set([...galaxy.stars.map((st) => 's' + st.id), ...galaxy.clusters.map((c) => 'c' + c.index)])
    pool.current.forEach((el, key) => {
      if (!valid.has(key)) {
        el.remove()
        pool.current.delete(key)
      }
    })
  }, [galaxy])
  useEffect(() => () => pool.current.forEach((el) => el.remove()), [])

  const get = (key: string, cls: string) => {
    let el = pool.current.get(key)
    if (!el && overlay.current) {
      el = document.createElement('div')
      el.className = cls
      el.style.cssText = 'position:absolute;left:0;top:0;will-change:transform,opacity;transition:opacity .25s;opacity:0'
      overlay.current.appendChild(el)
      pool.current.set(key, el)
    }
    return el
  }
  const place = (el: HTMLDivElement, p: THREE.Vector3, dy: number, visible: boolean) => {
    v.copy(p).project(camera)
    const onScreen = v.z < 1 && Math.abs(v.x) < 1.2 && Math.abs(v.y) < 1.2
    const x = (v.x * 0.5 + 0.5) * size.width
    const y = (-v.y * 0.5 + 0.5) * size.height + dy
    el.style.transform = `translate(-50%, -50%) translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`
    el.style.opacity = visible && onScreen ? el.dataset.op ?? '1' : '0'
  }

  useFrame(() => {
    const s = useNebula.getState()
    for (const c of galaxy.clusters) {
      const el = get('c' + c.index, 'cluster-label')
      if (!el) continue
      if (el.textContent !== c.label) el.textContent = c.label
      el.style.color = c.color
      el.dataset.op = s.activeCluster === null || s.activeCluster === c.index ? '1' : '0.25'
      const born = s.reveal === null || c.ids.some((id) => (ranks.get(id) ?? 0) < s.reveal!)
      place(el, v.set(c.center[0], c.center[1] + 3.2, c.center[2]), 0, born)
    }
    for (const st of galaxy.stars) {
      const rank = ranks.get(st.id) ?? 0
      const show =
        s.reveal !== null
          ? rank === s.reveal - 1
          : s.hoverId === st.id || s.selectedId === st.id || (s.highlights[st.id] ?? 0) > 0.55
      const key = 's' + st.id
      if (!show && !pool.current.has(key)) continue
      const el = get(key, 'star-label')
      const obj = liveStars.get(st.id)
      if (!el || !obj) continue
      const title = titles.get(st.id) ?? ''
      if (el.textContent !== title) el.textContent = title
      place(el, obj.position, -22, show)
    }
  })
  return null
}

// ── poster capture: re-render the sky at high resolution and grab the frame ──
export type PosterFrame = { image: HTMLCanvasElement; labels: { text: string; color: string; x: number; y: number }[]; scale: number; stars: number; clusters: number }
let posterCapture: ((width: number) => Promise<PosterFrame>) | null = null
export const capturePoster = (width: number) => (posterCapture ? posterCapture(width) : Promise.reject(new Error('The sky is not ready yet')))

function PosterBridge({ galaxy }: { galaxy: GalaxyT }) {
  const { gl, camera, size, setDpr, viewport } = useThree()
  const pending = useRef<((c: HTMLCanvasElement) => void) | null>(null)
  const frames = useRef(0)
  // runs after the effect composer (priority 1), while the drawing buffer still holds this frame
  useFrame(() => {
    if (!pending.current || --frames.current > 0) return
    const src = gl.domElement
    const copy = document.createElement('canvas')
    copy.width = src.width
    copy.height = src.height
    copy.getContext('2d')!.drawImage(src, 0, 0)
    pending.current(copy)
    pending.current = null
  }, 2)
  useEffect(() => {
    posterCapture = async (width) => {
      const prev = viewport.dpr
      const max = gl.capabilities.maxTextureSize
      const dpr = Math.min(width / size.width, max / Math.max(size.width, size.height), 6)
      setDpr(dpr)
      // give the composer a few frames to resize its buffers at the new resolution
      const image = await new Promise<HTMLCanvasElement>((res) => {
        frames.current = 4
        pending.current = res
      })
      setDpr(prev)
      const v = new THREE.Vector3()
      const s = useNebula.getState()
      const labels = galaxy.clusters
        .filter((c) => s.activeCluster === null || s.activeCluster === c.index)
        .map((c) => {
          v.set(c.center[0], c.center[1] + 3.2, c.center[2]).project(camera)
          return { text: c.label, color: c.color, x: (v.x * 0.5 + 0.5) * image.width, y: (-v.y * 0.5 + 0.5) * image.height, z: v.z }
        })
        .filter((l) => l.z < 1 && l.x > 0 && l.x < image.width && l.y > 0 && l.y < image.height)
      return { image, labels, scale: image.width / size.width, stars: galaxy.stars.length, clusters: galaxy.clusters.length }
    }
    return () => void (posterCapture = null)
  }, [gl, camera, size, setDpr, viewport.dpr, galaxy])
  return null
}

// ── camera flights ────────────────────────────────────────────────────────
function CameraRig({ galaxy }: { galaxy: GalaxyT }) {
  const controls = useRef<OrbitImpl>(null!)
  const { camera } = useThree()
  const flight = useRef<{ target: THREE.Vector3; pos: THREE.Vector3; t: number } | null>(null)
  const flyTick = useNebula((s) => s.flyTick)
  const activeCluster = useNebula((s) => s.activeCluster)

  const flyTo = (p: THREE.Vector3, dist: number) => {
    const dir = camera.position.clone().sub(controls.current.target).normalize()
    if (dir.lengthSq() < 0.01) dir.set(0, 0.4, 1).normalize()
    flight.current = { target: p.clone(), pos: p.clone().add(dir.multiplyScalar(dist)), t: 0 }
  }

  // a fly request can arrive before the rebuilt galaxy (new / edited note) does:
  // keep it pending until the star exists at its new position
  // (and an edited note moves once the layout re-fits, so re-target for a moment)
  const pendingFly = useRef<{ id: string; until: number } | null>(null)
  useEffect(() => {
    const id = useNebula.getState().selectedId
    pendingFly.current = id ? { id, until: performance.now() + 2500 } : null
  }, [flyTick])
  useEffect(() => {
    const p = pendingFly.current
    if (!p) return
    if (performance.now() > p.until) return void (pendingFly.current = null)
    const star = galaxy.byId.get(p.id)
    if (star) flyTo(new THREE.Vector3(...star.pos), 15)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flyTick, galaxy])

  useEffect(() => {
    if (activeCluster === null) return
    const c = galaxy.clusters.find((c) => c.index === activeCluster)
    if (c) flyTo(new THREE.Vector3(...c.center), 16)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeCluster])

  // any panel can ask the camera to look at a point (dark matter gaps)
  const focusTick = useNebula((s) => s.focusTick)
  useEffect(() => {
    const p = useNebula.getState().focusPoint
    if (p) flyTo(new THREE.Vector3(...p), 26)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusTick])

  // wormhole: frame the whole path when it opens, then hop from star to star during the tour
  const wormIds = useNebula((s) => s.wormhole?.ids)
  const wormStep = useNebula((s) => s.wormhole?.step)
  useEffect(() => {
    if (!wormIds || wormIds.length < 2) return
    const pts = wormIds.map((id) => galaxy.byId.get(id)).filter(Boolean).map((st) => new THREE.Vector3(...st!.pos))
    if (wormStep !== null && wormStep !== undefined && pts[wormStep]) return flyTo(pts[wormStep], 11)
    const center = pts.reduce((a, p) => a.add(p), new THREE.Vector3()).multiplyScalar(1 / pts.length)
    const radius = Math.max(...pts.map((p) => p.distanceTo(center)))
    flyTo(center, radius * 2.1 + 8)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wormIds, wormStep])

  useFrame((_, dt) => {
    const f = flight.current
    const ctl = controls.current
    if (f) {
      f.t = Math.min(1, f.t + dt * 0.9)
      const k = 1 - Math.pow(1 - f.t, 3)
      ctl.target.lerp(f.target, k * 0.2)
      camera.position.lerp(f.pos, k * 0.12)
      if (f.t >= 1 && camera.position.distanceTo(f.pos) < 0.05) flight.current = null
    }
    const s = useNebula.getState()
    ctl.autoRotate = !s.selectedId && !s.hoverId && !f && !s.wormhole?.ids.length && !s.darkSpots.length
    ctl.update()
  })

  return (
    <OrbitControls
      ref={controls as any}
      enableDamping
      dampingFactor={0.06}
      autoRotateSpeed={0.25}
      minDistance={3}
      maxDistance={70}
      onStart={() => (flight.current = null)}
    />
  )
}

// ── scene ─────────────────────────────────────────────────────────────────
export default function Galaxy({ galaxy, notes }: { galaxy: GalaxyT; notes: Note[] }) {
  const byNote = useMemo(() => new Map(notes.map((n) => [n.id, n])), [notes])
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const narrow = window.innerWidth < 700
  const overlay = useRef<HTMLDivElement>(null)
  // creation order, for the time-lapse
  const ranks = useMemo(() => new Map([...notes].sort((a, b) => a.createdAt - b.createdAt).map((n, i) => [n.id, i])), [notes])
  return (
    <div className="relative h-full w-full">
    <Canvas
      camera={{ position: narrow ? [0, 20, 52] : [0, 14, 34], fov: 50, near: 0.1, far: 400 }}
      dpr={[1, 2]}
      gl={{ antialias: false, powerPreference: 'high-performance' }}
      onPointerMissed={() => useNebula.getState().select(null)}
    >
      <color attach="background" args={['#0A0820']} />
      <fog attach="fog" args={['#0A0820', 40, 120]} />
      <Stars radius={120} depth={60} count={5000} factor={3.2} saturation={0.6} fade speed={reduced ? 0 : 0.6} />
      {galaxy.clusters.map((c) => (
        <Nebula key={c.index} center={c.center} color={c.color} count={c.ids.length} seed={c.index} ranks={c.ids.map((id) => ranks.get(id) ?? 0)} />
      ))}
      <Constellations galaxy={galaxy} />
      <Threads galaxy={galaxy} notes={notes} />
      <WormholePath galaxy={galaxy} />
      <DarkMatter />
      {galaxy.stars.map((s) => {
        const note = byNote.get(s.id)
        const cl = galaxy.clusters.find((c) => c.index === s.cluster)
        return note && cl ? <StarSprite key={s.id} star={s} rank={ranks.get(s.id) ?? 0} color={cl.color} /> : null
      })}
      <LabelLayer galaxy={galaxy} notes={notes} overlay={overlay} ranks={ranks} />
      <CameraRig galaxy={galaxy} />
      <PosterBridge galaxy={galaxy} />
      <EffectComposer>
        <Bloom mipmapBlur intensity={0.9} luminanceThreshold={0.3} luminanceSmoothing={0.4} radius={0.75} />
        <Vignette offset={0.25} darkness={0.75} />
      </EffectComposer>
    </Canvas>
    <div ref={overlay} className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden />
    </div>
  )
}
