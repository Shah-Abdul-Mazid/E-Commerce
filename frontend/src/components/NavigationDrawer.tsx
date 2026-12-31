import { useLayoutEffect, useRef, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { ArrowRight, ChevronRight, UserRound, X } from 'lucide-react'
import { StoreBrand } from './StoreBrand'
import type { StoreLink } from './StoreHeader'
import { StoreSearch, type SearchProps } from './StoreSearch'

interface DrawerProps {
  trigger: RefObject<HTMLButtonElement | null>
  direction: 'ltr' | 'rtl'
  links: StoreLink[]
  search: SearchProps
  onClose: () => void
  onAccount: () => void
  logoutLabel?: string
}

export function NavigationDrawer({ trigger, direction, links, search, onClose, onAccount, logoutLabel }: DrawerProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const closeButton = useRef<HTMLButtonElement>(null)
  const accountButton = useRef<HTMLButtonElement>(null)

  useLayoutEffect(() => {
    const modal = dialog.current!
    const opener = trigger.current
    const { body } = document
    const background = document.getElementById('root')!
    const wasInert = background.inert
    const { position, top, width } = body.style
    const { scrollX, scrollY } = window

    // A fixed body keeps the page still during iOS touch scrolling.
    body.style.position = 'fixed'
    body.style.top = `-${scrollY}px`
    body.style.width = '100%'
    modal.showModal()
    background.inert = true
    closeButton.current?.focus({ preventScroll: true })
    return () => {
      background.inert = wasInert
      modal.close()
      Object.assign(body.style, { position, top, width })
      window.scrollTo({ left: scrollX, top: scrollY, behavior: 'instant' })
      opener?.focus({ preventScroll: true })
    }
  }, [trigger])

  function activate(action: () => void) {
    onClose()
    action()
  }

  return createPortal(
    <dialog
      ref={dialog}
      dir={direction}
      role="dialog"
      aria-modal="true"
      aria-labelledby="menu-title"
      className="menu-dialog fixed inset-0 m-0 w-full max-w-none bg-transparent p-0 text-ink"
      onCancel={event => {
        event.preventDefault()
        onClose()
      }}
      onClick={event => {
        if (event.target === event.currentTarget) onClose()
      }}
      onKeyDown={event => {
        if (event.key !== 'Tab') return
        const first = closeButton.current
        const last = accountButton.current
        if (event.shiftKey && event.target === first) {
          event.preventDefault()
          last?.focus()
        } else if (!event.shiftKey && event.target === last) {
          event.preventDefault()
          first?.focus()
        }
      }}
    >
      <div className="menu-panel flex h-full w-[min(90%,23rem)] flex-col bg-panel shadow-2xl">
        <div className="flex shrink-0 items-center justify-between gap-2 px-4 py-3">
          <h2 id="menu-title" className="min-w-0">
            <span className="sr-only">Navigation menu for </span>
            <StoreBrand />
          </h2>
          <button ref={closeButton} onClick={onClose} aria-label="Close navigation menu"
            className="grid size-11 shrink-0 place-items-center rounded-xl bg-page hover:bg-tint">
            <X size={21} />
          </button>
        </div>
        <div className="shrink-0 border-b border-line px-4 pb-4">
          <StoreSearch {...search} onSubmit={() => activate(search.onSubmit)} />
        </div>
        <nav aria-label="Main menu" className="min-h-0 flex-1 space-y-1 overflow-y-auto overscroll-contain p-3">
          {links.map(({ label, icon: Icon, active, action }) => (
            <button
              key={label}
              onClick={() => activate(action)}
              aria-current={active ? 'page' : undefined}
              className="flex min-h-12 w-full items-center gap-3 rounded-xl border-s-[3px] border-transparent px-3 text-start text-sm font-bold hover:bg-page aria-[current=page]:border-accent aria-[current=page]:bg-tint aria-[current=page]:text-accent"
            >
              <Icon size={19} className="shrink-0 text-accent" />
              {label}
              <ChevronRight size={16} className="ms-auto shrink-0 text-muted rtl:rotate-180" />
            </button>
          ))}
        </nav>
        <div className="shrink-0 border-t border-line p-4 pb-[calc(1rem+var(--safe-bottom))]">
          <button
            ref={accountButton}
            onClick={() => activate(onAccount)}
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-800 px-2 py-2 text-sm font-bold text-white hover:bg-emerald-900"
          >
            <UserRound size={18} />
            {logoutLabel || 'Sign In / Create Account'}
            <ArrowRight size={17} className="rtl:rotate-180" />
          </button>
        </div>
      </div>
    </dialog>,
    document.body,
  )
}
