import type { ReactNode } from 'react'
import { motion } from 'motion/react'
import { X } from 'lucide-react'
import { useNebula } from '../store/nebula'

export default function Panel({ children, title, accent, onClose }: { children: ReactNode; title?: ReactNode; accent?: string; onClose?: () => void }) {
  const close = onClose ?? (() => useNebula.setState({ panel: null, selectedId: null }))
  return (
    <motion.aside
      initial={{ opacity: 0, x: 40, filter: 'blur(8px)' }}
      animate={{ opacity: 1, x: 0, filter: 'blur(0px)' }}
      exit={{ opacity: 0, x: 40, filter: 'blur(8px)' }}
      transition={{ type: 'spring', stiffness: 260, damping: 30 }}
      className="glass absolute bottom-28 right-4 top-20 z-30 flex w-[min(440px,calc(100vw-2rem))] flex-col overflow-hidden rounded-3xl sm:right-5"
      style={accent ? { boxShadow: `inset 0 1px 0 rgb(255 255 255 / .06), 0 0 80px -30px ${accent}` } : undefined}
    >
      <div className="flex items-start justify-between gap-3 px-6 pb-2 pt-5">
        <div className="min-w-0 flex-1">{title}</div>
        <button onClick={close} aria-label="Close panel" className="-mr-2 grid h-8 w-8 shrink-0 place-items-center rounded-full text-muted transition hover:bg-white/10 hover:text-starlight">
          <X size={16} />
        </button>
      </div>
      {children}
    </motion.aside>
  )
}
