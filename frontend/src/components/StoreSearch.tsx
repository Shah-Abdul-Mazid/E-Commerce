import { useRef } from 'react'
import { Search, X } from 'lucide-react'

export interface SearchProps {
  value: string
  onChange: (value: string) => void
  onSubmit: () => void
  placeholder: string
}

export function StoreSearch({ value, onChange, onSubmit, placeholder }: SearchProps) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <form
      role="search"
      onSubmit={event => {
        event.preventDefault()
        if (value.trim()) onSubmit()
      }}
      className="flex h-11 items-center rounded-xl border border-line bg-page text-muted focus-within:border-accent focus-within:ring-1 focus-within:ring-accent"
    >
      <button aria-label="Search catalog" className="grid size-11 shrink-0 place-items-center">
        <Search size={18} />
      </button>
      <input
        ref={input}
        aria-label="Search courses and tools"
        enterKeyHint="search"
        className="min-w-0 flex-1 bg-transparent pe-2 text-base text-ink outline-none placeholder:text-sm placeholder:text-muted"
        placeholder={placeholder}
        value={value}
        onChange={event => onChange(event.target.value)}
      />
      {value && (
        <button
          type="button"
          aria-label="Clear search"
          className="grid size-11 shrink-0 place-items-center"
          onClick={() => {
            onChange('')
            input.current?.focus()
          }}
        >
          <X size={17} />
        </button>
      )}
    </form>
  )
}
