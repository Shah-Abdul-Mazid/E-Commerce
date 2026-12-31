import { useRef } from 'react'
import { ArrowLeft, ChevronDown, Globe, Monitor, Moon, Phone, Sun } from 'lucide-react'
import { LANGUAGES, translations, type Language, type LanguageOption } from '../translations'
import { useTheme } from '../useTheme'
import { WHATSAPP_URL } from '../config/storefront'
import { WhatsAppIcon } from './StoreBrand'

interface UtilityProps {
  language: LanguageOption
  onLanguage: (value: Language) => void
  onExplore: () => void
}

export function UtilityStrip({ language, onLanguage, onExplore }: UtilityProps) {
  const { mode, systemMode, setMode } = useTheme()
  const Icon = mode === 'auto' ? Monitor : mode === 'night' ? Moon : Sun
  const autoLabel = systemMode === 'night' ? 'Auto (Night)' : 'Auto (Light)'
  const appearance = mode === 'auto' ? autoLabel : mode === 'night' ? 'Night' : 'Light'
  const t = translations[language.code].topBar
  const firstNumber = useRef<HTMLAnchorElement>(null)
  const phoneButton = useRef<HTMLButtonElement>(null)

  return (
    <div className="bg-strip text-white">
      <div
        role="region"
        aria-label="Store preferences and helpline"
        className="utility-strip site-width flex snap-x snap-mandatory items-center justify-between gap-8 overflow-x-auto whitespace-nowrap text-xs font-semibold"
      >
        <div className="flex shrink-0 snap-center items-center gap-1.5 text-[11px] text-emerald-50 max-sm:min-w-full max-sm:justify-between sm:gap-2 sm:text-xs" dir="ltr">
          <button aria-label="Back to preferences" onClick={() => phoneButton.current?.focus()}
            className="grid size-9 place-items-center sm:hidden">
            <ArrowLeft size={16} />
          </button>
          <Phone size={14} className="hidden text-emerald-300 sm:block" />
          Helpline:
          <a ref={firstNumber} href="tel:01531329222" className="py-3 hover:underline">01531329222</a>
          /
          <a href="tel:01560024587" className="py-3 hover:underline">01560024587</a>
          <a href={WHATSAPP_URL} target="_blank" rel="noopener noreferrer"
            className="ms-2 hidden items-center gap-2 border-s border-white/25 ps-4 hover:underline lg:flex">
            <WhatsAppIcon className="size-4 text-emerald-300" />
            WhatsApp: +8801531329222
          </a>
        </div>
        <div className="hidden items-center gap-2 min-[1400px]:flex">
          {t.announcement}
          <button onClick={onExplore} className="py-2 text-amber-200 underline underline-offset-2">
            {t.explore4Years}
          </button>
        </div>
        <div className="order-first flex min-h-10 shrink-0 snap-center items-center gap-2 max-sm:min-w-full max-sm:justify-between sm:order-last sm:gap-4">
          <span className="rounded-md border border-emerald-200/25 px-2 py-1 text-[11px] text-emerald-100">
            BDT (৳)
          </span>
          <label className="relative flex h-10 items-center gap-1.5 focus-within:ring-2 focus-within:ring-emerald-200">
            <Icon size={15} className="text-emerald-200" />
            <span>{appearance}</span>
            <ChevronDown size={13} />
            <select aria-label="Theme" value={mode} className="absolute inset-0 size-full text-base opacity-0"
              onChange={event => setMode(event.target.value as typeof mode)}>
              <option value="auto">{autoLabel}</option>
              <option value="light">Light</option>
              <option value="night">Night</option>
            </select>
          </label>
          <label className="relative flex h-10 items-center gap-1.5 focus-within:ring-2 focus-within:ring-emerald-200">
            <Globe size={15} className="text-emerald-200" />
            {language.nativeName}
            <ChevronDown size={13} />
            <select aria-label="Language" value={language.code} className="absolute inset-0 size-full text-base opacity-0"
              onChange={event => onLanguage(event.target.value as Language)}>
              {LANGUAGES.map(item => <option key={item.code} value={item.code}>{item.nativeName}</option>)}
            </select>
          </label>
          <button ref={phoneButton} aria-label="Show helpline numbers" onClick={() => firstNumber.current?.focus()}
            className="grid h-10 w-9 place-items-center rounded-lg text-emerald-100 hover:bg-white/10 sm:hidden">
            <Phone size={16} />
          </button>
        </div>
      </div>
    </div>
  )
}
