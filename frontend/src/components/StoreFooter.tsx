import { Heart, Mail, Phone } from 'lucide-react'
import { STORE_NAME, WHATSAPP_URL } from '../config/storefront'
import { StoreBrand, WhatsAppIcon } from './StoreBrand'
import type { StoreLink } from './StoreHeader'

const policies = [
  ['privacy', 'Privacy Policy'],
  ['refund', 'Refund Policy'],
  ['terms', 'Terms of Service'],
] as const
const badges = ['SSLCommerz', 'bKash', 'Nagad', 'Rocket', 'NexusPay', 'Cards']
const email = 'info@ezopymarttech.com'

interface FooterProps {
  links: StoreLink[]
  onLegal: (policy: typeof policies[number][0]) => void
}

export function StoreFooter({ links, onLegal }: FooterProps) {
  return (
    <footer dir="ltr" className="border-t border-white/10 bg-footer text-[13px] leading-relaxed text-slate-300 [--accent:#6ee7b7] [--muted:#cbd5e1]">
      <div className="site-width pt-10">
        <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
          <div className="min-w-0 space-y-4">
            <div className="text-white lg:max-xl:[--brand-size:16px]"><StoreBrand /></div>
            <p>{STORE_NAME} provides premium AI and learning tools at the most affordable prices in Bangladesh.</p>
            <div className="inline-flex max-w-full items-start gap-2 rounded-2xl border border-emerald-300/20 bg-emerald-300/5 px-3 py-2.5 text-xs leading-relaxed text-emerald-100">
              <Heart className="mt-0.5 size-4 shrink-0 fill-rose-300 text-rose-300" />
              <span className="min-w-0 wrap-anywhere">Dedicated to Jannat Farhana Popy • Curated by Shah Abdul Mazid</span>
            </div>
          </div>
          <nav aria-label="Quick links" className="min-w-0 lg:ps-6">
            <h2 className="mb-3 text-sm font-extrabold text-white">Quick Links</h2>
            {links.map(({ label, footerLabel, footerAction, action }) => (
              <button
                key={label}
                onClick={() => {
                  if (footerAction) return footerAction()
                  action()
                  window.scrollTo({ top: 0, behavior: 'instant' })
                }}
                className="block min-h-9 text-start hover:text-emerald-200 hover:underline"
              >
                {footerLabel || label}
              </button>
            ))}
          </nav>
          <nav aria-label="Legal and support" className="min-w-0">
            <h2 className="mb-3 text-sm font-extrabold text-white">Legal &amp; Support</h2>
            {policies.map(([id, label]) => (
              <button key={id} onClick={() => onLegal(id)} className="block min-h-9 hover:text-emerald-200 hover:underline">
                {label}
              </button>
            ))}
            <a href={`mailto:${email}`} className="inline-block py-2 hover:text-emerald-200 hover:underline">Contact Support</a>
          </nav>
          <div className="min-w-0">
            <h2 className="mb-3 text-sm font-extrabold text-white">Contact Us</h2>
            <address className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-2.5 gap-y-2 not-italic">
              <Phone size={16} className="mt-1.5 text-emerald-300" />
              <div>
                <a className="block py-1 hover:underline" href="tel:+8801531329222">+8801531329222</a>
                <a className="block py-1 hover:underline" href="tel:+8801560024587">+8801560024587</a>
              </div>
              <WhatsAppIcon className="mt-1 size-4 text-emerald-300" />
              <a className="wrap-anywhere hover:underline" href={WHATSAPP_URL} target="_blank" rel="noopener noreferrer">
                +8801531329222 (WhatsApp)
              </a>
              <Mail size={16} className="mt-1 text-emerald-300" />
              <a href={`mailto:${email}`} className="wrap-anywhere hover:underline">{email}</a>
            </address>
            <h3 className="mt-5 mb-2 text-[11px] font-bold tracking-wider">WE ACCEPT:</h3>
            <ul aria-label="Payment methods" className="flex flex-wrap gap-1.5">
              {badges.map(badge => (
                <li key={badge} className="rounded-md border border-white/15 bg-white/5 px-2 py-1 text-[11px] font-bold text-slate-100">
                  {badge}
                </li>
              ))}
            </ul>
          </div>
        </div>
        <p className="mt-8 border-t border-white/15 pt-6 pr-16 pb-[calc(2rem+var(--safe-bottom))] text-xs leading-relaxed">
          © 2026 <strong className="text-white">{STORE_NAME}</strong>. Developed by Shah Abdul Mazid. All rights reserved.
        </p>
      </div>
    </footer>
  )
}

export function WhatsAppButton() {
  return (
    <a
      href={WHATSAPP_URL}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Chat on WhatsApp"
      className="fixed right-[calc(1rem+var(--safe-right))] bottom-[calc(1rem+var(--safe-bottom))] z-30 grid size-12 place-items-center rounded-full bg-[#25D366] text-white shadow-lg ring-2 ring-white/80 hover:bg-[#159b4c] sm:size-14"
    >
      <WhatsAppIcon className="size-7" />
    </a>
  )
}
