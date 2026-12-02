import { motion, useReducedMotion } from 'framer-motion'
import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import type { PageId } from '../../pages'
import { useGDSS } from '../../state/GDSSContext'
import type { EvaluatorId } from '../../types'
import { Button } from '../ui/Button'
import { Modal } from '../ui/Modal'
import { Header } from './Header'
import { Sidebar } from './Sidebar'

interface MainLayoutProps {
  activePage: PageId
  children: ReactNode
  evaluatorId: EvaluatorId
  onNavigate: (page: Exclude<PageId, 'logout'>) => void
  onLogout?: () => void
}

export function MainLayout({ activePage, children, evaluatorId, onNavigate, onLogout }: MainLayoutProps) {
  const { syncError, refreshing, refreshState, clearSyncError } = useGDSS()
  const [menuOpen, setMenuOpen] = useState(false)
  const reduceMotion = useReducedMotion()

  useEffect(() => {
    if (!menuOpen) return
    const wideViewport = window.matchMedia('(min-width: 1024px)')
    const closeOnDesktop = (event: MediaQueryListEvent) => {
      if (event.matches) setMenuOpen(false)
    }

    wideViewport.addEventListener('change', closeOnDesktop)
    return () => wideViewport.removeEventListener('change', closeOnDesktop)
  }, [menuOpen])

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[16rem_minmax(0,1fr)]">
      <a
        href="#konten-utama"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded focus:bg-white focus:p-3"
      >
        Lompat ke konten utama
      </a>
      <aside className="sticky top-0 hidden h-dvh flex-col self-start bg-navy-950 lg:flex">
        <Sidebar evaluatorId={evaluatorId} activePage={activePage} onNavigate={onNavigate} onLogout={onLogout} />
      </aside>
      <div className="min-w-0">
        <Header
          evaluatorId={evaluatorId}
          menuOpen={menuOpen}
          onOpenMenu={() => setMenuOpen(true)}
          onOpenProfile={() => onNavigate('profil')}
          onNavigate={onNavigate}
        />
        <main id="konten-utama" tabIndex={-1} className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {syncError && (
            <div role="alert" className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-orange-200 bg-orange-50 p-4 text-sm text-orange-950">
              <p>{syncError}</p>
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" className="min-h-9 px-3 py-1.5 text-xs" disabled={refreshing} onClick={() => void refreshState()}>
                  {refreshing ? 'Menyinkronkan...' : 'Coba Lagi'}
                </Button>
                <Button variant="ghost" className="min-h-9 px-3 py-1.5 text-xs" onClick={clearSyncError}>
                  Tutup
                </Button>
              </div>
            </div>
          )}
          <motion.div
            key={activePage}
            initial={reduceMotion ? false : { opacity: 0, y: 5 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18 }}
          >
            {children}
          </motion.div>
        </main>
      </div>
      <Modal id="mobile-navigation" open={menuOpen} onClose={() => setMenuOpen(false)} drawer title="Menu">
        <Sidebar
          evaluatorId={evaluatorId}
          activePage={activePage}
          onNavigate={(page) => {
            setMenuOpen(false)
            onNavigate(page)
          }}
          onLogout={onLogout && (() => {
            setMenuOpen(false)
            onLogout()
          })}
        />
      </Modal>
    </div>
  )
}
