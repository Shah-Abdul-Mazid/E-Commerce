import { useLayoutEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import { Menu, ShoppingCart, UserRound, type LucideIcon } from 'lucide-react'
import { translations, type LanguageOption } from '../translations'
import type { User } from '../types'
import { NavigationDrawer } from './NavigationDrawer'
import { StoreBrand } from './StoreBrand'
import { StoreSearch, type SearchProps } from './StoreSearch'

export interface StoreLink {
  label: string
  icon: LucideIcon
  active: boolean
  action: () => void
  footerLabel?: string
  footerAction?: () => void
}

interface HeaderProps {
  links: StoreLink[]
  search: SearchProps
  language: LanguageOption
  menuOpen: boolean
  setMenuOpen: Dispatch<SetStateAction<boolean>>
  user: User | null
  cartCount: number
  cartAmount: number
  onHome: () => void
  onAccount: () => void
  onSignIn: () => void
  onLogout: () => void
  onCart: () => void
}

export function StoreHeader({
  links, search, language, menuOpen, setMenuOpen, user, cartCount, cartAmount,
  onHome, onAccount, onSignIn, onLogout, onCart,
}: HeaderProps) {
  const row = useRef<HTMLDivElement>(null)
  const brand = useRef<HTMLButtonElement>(null)
  const navigation = useRef<HTMLElement>(null)
  const actions = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const [inline, setInline] = useState(false)
  const t = translations[language.code].nav

  useLayoutEffect(() => {
    const bar = row.current!
    const home = brand.current!
    const links = navigation.current!
    const controls = actions.current!

    // Observe intrinsic widths, including font loads, translations and cart changes.
    function measure() {
      const gap = parseFloat(getComputedStyle(bar).columnGap)
      const required = [home, links, controls].reduce(
        (sum, element) => sum + element.getBoundingClientRect().width, 2 * gap,
      )
      const fits = bar.clientWidth >= 640 && Math.ceil(required) <= bar.clientWidth
      setInline(fits)
      if (fits) setMenuOpen(false)
    }

    const observer = new ResizeObserver(measure)
    for (const element of [bar, home, links, controls]) observer.observe(element)
    measure()
    return () => observer.disconnect()
  }, [setMenuOpen])

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-line bg-panel pt-[var(--safe-top)] shadow-xs">
        <div className="site-width">
          <div ref={row} className="flex h-16 items-center justify-between gap-1 sm:gap-4 2xl:gap-5">
            {!inline && (
              <button
                ref={trigger}
                aria-label="Open navigation menu"
                aria-haspopup="dialog"
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen(true)}
                className="grid size-11 shrink-0 place-items-center rounded-xl border border-line hover:bg-tint"
              >
                <Menu size={22} />
              </button>
            )}
            <button ref={brand} onClick={onHome} className={`min-w-0 sm:shrink-0 ${inline ? '' : 'sm:me-auto'}`}>
              <StoreBrand />
            </button>
            <div className={inline ? 'shrink-0' : 'nav-measure'} inert={!inline}>
              <nav ref={navigation} aria-label="Main navigation" className="flex w-max items-center gap-4 whitespace-nowrap text-[13px] font-bold text-muted 2xl:gap-6">
                {links.map(({ label, action, active }) => (
                  <button
                    key={label}
                    onClick={action}
                    aria-current={active ? 'page' : undefined}
                    className="h-16 border-b-[3px] border-transparent pt-[3px] hover:text-accent aria-[current=page]:border-accent aria-[current=page]:text-accent"
                  >
                    {label}
                  </button>
                ))}
              </nav>
            </div>
            <div ref={actions} className="flex shrink-0 items-center gap-3 text-[13px] font-bold">
              <div className="hidden w-[clamp(10rem,13vw,16rem)] font-normal md:block">
                <StoreSearch {...search} />
              </div>
              <button onClick={onAccount} aria-label={user ? `${t.account} (${user.full_name})` : t.account}
                className="hidden min-h-11 min-w-11 items-center justify-center gap-1.5 hover:text-accent sm:flex">
                <UserRound size={19} className="text-accent" />
                <span className="hidden max-w-24 truncate lg:inline">{user?.full_name.split(' ')[0] || t.account}</span>
              </button>
              {user && (
                <button onClick={onLogout} className="hidden min-h-11 text-rose-700 hover:underline lg:block dark:text-rose-300">
                  {t.logout}
                </button>
              )}
              <button
                onClick={onCart}
                aria-label={cartCount ? `${t.cart} (${cartCount})` : t.cart}
                className="flex h-11 min-w-11 items-center justify-center gap-2 rounded-xl bg-[#004c36] text-white hover:bg-emerald-900 sm:px-4 dark:bg-emerald-800"
              >
                <span className="relative">
                  <ShoppingCart size={19} />
                  {cartCount > 0 && (
                    <span className="absolute -end-2.5 -top-2.5 grid h-4 min-w-4 place-items-center rounded-full bg-amber-300 px-1 text-[10px] font-extrabold text-slate-900">
                      {cartCount}
                    </span>
                  )}
                </span>
                <span className="hidden sm:inline">{cartCount ? `৳ ${cartAmount}` : t.cart}</span>
              </button>
            </div>
          </div>
        </div>
      </header>
      {menuOpen && (
        <NavigationDrawer
          trigger={trigger}
          direction={language.dir}
          links={links}
          search={search}
          onClose={() => setMenuOpen(false)}
          onAccount={user ? onLogout : onSignIn}
          logoutLabel={user ? t.logout : undefined}
        />
      )}
    </>
  )
}
