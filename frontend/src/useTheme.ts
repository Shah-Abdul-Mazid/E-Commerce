import { useLayoutEffect, useSyncExternalStore } from 'react'

type ThemeMode = 'auto' | 'light' | 'night'
const key = 'ezopy_theme'
const query = '(prefers-color-scheme: dark)'
let sessionMode: ThemeMode | undefined

export function readStorage(name: string) {
  try {
    return window.localStorage.getItem(name)
  } catch {
    return null
  }
}

function getMode(): ThemeMode {
  if (sessionMode) return sessionMode
  const saved = readStorage(key)
  return saved === 'light' || saved === 'night' ? saved : 'auto'
}

function subscribeMode(notify: () => void) {
  const sync = (event: StorageEvent) => {
    if (event.key === key || event.key === null) {
      sessionMode = undefined
      notify()
    }
  }
  window.addEventListener('storage', sync)
  window.addEventListener('ezopy:theme', notify)
  return () => {
    window.removeEventListener('storage', sync)
    window.removeEventListener('ezopy:theme', notify)
  }
}

function setMode(mode: ThemeMode) {
  try {
    localStorage.setItem(key, mode)
    sessionMode = undefined
  } catch {
    sessionMode = mode
  }
  window.dispatchEvent(new Event('ezopy:theme'))
}

function subscribeScheme(notify: () => void) {
  const media = window.matchMedia?.(query)
  media?.addEventListener('change', notify)
  return () => media?.removeEventListener('change', notify)
}

export function useTheme() {
  const mode = useSyncExternalStore(subscribeMode, getMode, (): ThemeMode => 'auto')
  const prefersDark = useSyncExternalStore(subscribeScheme, () => !!window.matchMedia?.(query).matches, () => false)
  const dark = mode === 'night' || (mode === 'auto' && prefersDark)

  useLayoutEffect(() => {
    const root = document.documentElement
    root.classList.toggle('dark', dark)
    root.dataset.theme = dark ? 'dark' : 'light'
    root.style.colorScheme = root.dataset.theme
  }, [dark])

  return { mode, dark, prefersDark, setMode }
}
